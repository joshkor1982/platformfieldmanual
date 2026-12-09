---
title: Kafka Field Guide
description: "Kafka for the field: what it is, a minimal single-node KRaft setup, the things that bite, and when to pick it (usually at the hub, not the edge)."
sidebar:
  order: 5
  badge: { text: 'solid', variant: 'success' }
---

Apache Kafka is a distributed, partitioned, replicated **log**. Producers append records to
topics; each topic is split into partitions; consumers read at their own pace and track their
own offsets, so ten pipelines can read the same data at ten speeds and any of them can rewind.
That replay is the reason to run it. The price is a stateful cluster with disks, partitions,
and rebalances to operate.

Current as of late 2026: **Kafka 4.4**. Since 4.0, Kafka runs **only in KRaft mode**; ZooKeeper
is gone, and a cluster still on ZooKeeper must migrate on a 3.x bridge release before
upgrading. **Redpanda 26.2** speaks the Kafka API from a single C++ binary with no JVM, which
changes the footprint math considerably for smaller sites.

## The model in five lines

- **Topic** is a named log, split into **partitions**. Order is guaranteed only within a
  partition.
- The record **key** picks the partition (hash of the key). Key by entity ID (track, device)
  to keep each entity's events in order.
- A **consumer group** splits partitions among its members. Parallelism is capped at the
  partition count: the fifth consumer on a four-partition topic sits idle.
- **Retention** is by time or size, per topic, independent of whether anyone has read the data.
  **Compaction** keeps only the latest record per key (a changelog, a key-value snapshot).
- **Replication factor** and `min.insync.replicas` with `acks=all` decide what survives a broker
  loss. Durability needs three brokers; one broker is a development box.

## Minimal working setup

Run a single-node KRaft broker from the official image:

```sh
docker run -d --name kafka -p 9092:9092 apache/kafka:4.4.0
```

Create a topic with an explicit partition count:

```sh
docker exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic site-a.tracks --partitions 6
```

Produce a few records (type lines, then Ctrl-D):

```sh
docker exec -it kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic site-a.tracks
```

Consume from the beginning as a named group:

```sh
docker exec -it kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.tracks --group archive --from-beginning
```

Check the group's position and lag, the single most useful Kafka command:

```sh
docker exec kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive
```

For a bare-metal install, the upstream quickstart is three steps: generate a cluster ID with
`bin/kafka-storage.sh random-uuid`, format storage with
`bin/kafka-storage.sh format --standalone -t <cluster-id> -c config/server.properties`, and
start with `bin/kafka-server-start.sh config/server.properties`. Run it under systemd with a
dedicated user and a dedicated data volume.

For production on three nodes: replication factor 3, `min.insync.replicas=2`, producers with
`acks=all` and idempotence on (the default in current clients), and TLS plus SASL (SCRAM or
mTLS) on every listener that leaves the host.

## What bites you

:::danger[The four that cost hours]
- **`advertised.listeners` is the address clients are told to use, and it is wrong by
  default for anyone not on the broker.** A client bootstraps successfully, receives metadata
  pointing at `localhost` or an internal address, and then every produce times out. The
  symptom is "connects, then hangs." Set a listener per network the clients live on (internal,
  mesh, external), each advertising the address that network can reach. This is the same
  problem that makes Kafka on Kubernetes painful; see
  [Pub/Sub on Kubernetes](/manual/data-engineering/pubsub-on-kubernetes/).
- **Partition count is a one-way door.** You can add partitions but not remove them, and
  adding them remaps keys to partitions, breaking per-key ordering for in-flight entities.
  Pick the count for the consumer parallelism you will need in a year, and over-provision
  modestly.
- **Retention is a disk budget, and the disk does not care about your SLA.** Time-based
  retention on a topic whose rate tripled fills the volume, and a broker with a full log
  directory goes offline. Set `retention.bytes` as well as `retention.ms` on high-rate topics,
  and alarm on disk at 70 percent, not 95.
- **Rebalances stall consumers.** A consumer that takes longer than `max.poll.interval.ms` to
  process a batch is kicked from the group, triggering a rebalance that pauses everyone, and the
  slow consumer rejoins and repeats. Process in smaller batches, move slow work off the poll
  thread, and use the newer consumer group protocol (`group.protocol=consumer`, KIP-848,
  generally available since 4.0) which rebalances incrementally instead of stopping the world.
:::

Also worth knowing:

- **Lag is the health signal.** A consumer process that is up and not advancing is the common
  failure. Alarm on lag growth per group, not on process liveness.
- **Exactly once stops at Kafka's edge.** Transactions give exactly once from topic to topic.
  A consumer that writes to a database or calls an API is at least once and must be
  idempotent.
- **Flapping links and Kafka disagree.** Producers and consumers expect a stable network to
  the brokers. Across a link that drops for minutes, put a local buffer (a site broker, a
  file spool, an outbox) on the near side and let a bridge forward to Kafka when the link is up.

## When to pick Kafka

Pick it at the **regional hub or the core**, where there is power, disk, and staff, and when
the log is the product: archive, audit, reprocessing, CDC from databases (Debezium), stream
processing, or many independent consumer groups. Pick Redpanda when you want the Kafka API at
a smaller site or without operating a JVM. Do not put Kafka on the tactical node or across a
flapping WAN; use Zenoh, MQTT, or NATS with JetStream at the edge and bridge into Kafka at the
hub. See [Choosing a Transport](/manual/data-engineering/choosing-a-transport/).

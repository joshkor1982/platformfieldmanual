---
title: "Kafka Field Manual"
description: "KRaft setup, topics and partitions, consumer group lag, access control, and the failures that cost the most hours."
sidebar:
  label: "Kafka"
  order: 50
---

## About This Manual

This manual covers running and operating Apache Kafka from a shell: a minimal KRaft broker, topic and partition design, producing and consuming, consumer group health, and the failures you hit most. It was written against **Kafka 4.4.0** (current stable, released 22 October 2026). Since Kafka 4.0, every cluster runs in **KRaft mode only**; ZooKeeper coordination was removed, and a cluster still on ZooKeeper must pass through a 3.x bridge release before it can upgrade further.

Every command was checked against the official Kafka documentation on 2026-12-09. Sample output appears only where it is deterministic; most Kafka output is not, so entries show the command alone.

## What It Is

Kafka is a distributed, partitioned, replicated log. Producers append records to topics, consumers read at their own pace and track their own offset, and any consumer can rewind to an earlier offset and replay. That replay is the reason teams choose it over a plain message queue; the price is a stateful cluster with disks, partitions, and rebalances to operate.

## The Model in Five Lines

- A **topic** is a named log, split into **partitions**. Order is guaranteed only within a partition.
- The record **key** picks the partition, by hashing the key. Key by entity ID to keep one entity's events in order.
- A **consumer group** splits a topic's partitions among its members. Parallelism tops out at the partition count: a fifth consumer on a four-partition topic sits idle.
- **Retention** is time- or size-based, per topic, independent of whether anything has read the data. **Compaction** keeps only the latest record per key instead, turning the topic into a changelog.
- **Replication factor** plus `min.insync.replicas` and `acks=all` decide what survives a broker loss. Durability needs three brokers; one broker is a development box, not a cluster.

## Quick Start: Single-Node KRaft Broker

This stands up one broker with no ZooKeeper and no second node. Run every step from the Kafka install directory.

Generate a cluster ID:

```sh
KAFKA_CLUSTER_ID="$(bin/kafka-storage.sh random-uuid)"
```

Format the storage directories for standalone (single-node) KRaft:

```sh
bin/kafka-storage.sh format --standalone -t "$KAFKA_CLUSTER_ID" -c config/server.properties
```

Start the broker in the foreground:

```sh
bin/kafka-server-start.sh config/server.properties
```

In a second terminal, create a topic with an explicit partition count:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic site-a.readings --partitions 6
```

Produce a few records (type lines, then Ctrl-D):

```sh
bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic site-a.readings
```

Consume from the beginning as a named group:

```sh
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --group archive --from-beginning
```

Equivalent setup from the official container image, for a throwaway lab:

```sh
docker run -d --name kafka -p 9092:9092 apache/kafka:4.4.0
```

Run the broker under systemd with a dedicated user and a dedicated data volume for anything past a lab. For a production cluster: three or more nodes, replication factor 3, `min.insync.replicas=2`, producers with `acks=all` and idempotence on (the default in current clients), and TLS plus SASL (SCRAM or mTLS) on every listener that leaves the host.

## Topics and Partitions

List every topic:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

Describe a topic: partition count, replicas, and the in-sync replica set per partition:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic site-a.readings
```

Add partitions to an existing topic. This is one-way: partitions can be added but never removed:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --alter --topic site-a.readings --partitions 12
```

:::caution
Adding partitions remaps keys to partitions. In-flight per-key ordering breaks at the moment you add them, because the same key can land on a different partition before and after. Size partitions for the parallelism you expect in a year, and over-provision modestly, instead of growing later.
:::

Delete a topic (only takes effect if `delete.topic.enable=true` on the broker, the default since Kafka 1.0):

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --delete --topic site-a.readings
```

Read a topic's current configuration overrides:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --describe
```

Set size-based retention alongside time-based retention, so a traffic spike cannot fill the disk:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --alter --add-config retention.bytes=10737418240,retention.ms=604800000
```

Switch a topic to compaction, keeping only the latest record per key:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --alter --add-config cleanup.policy=compact
```

## Producing and Consuming

Produce with an explicit key (`key:value` lines, `Ctrl-D` to end):

```sh
bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic site-a.readings --property parse.key=true --property key.separator=:
```

Consume with keys and timestamps printed alongside each record:

```sh
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --property print.key=true --property print.timestamp=true
```

Read only one partition, from the earliest offset still retained:

```sh
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --partition 0 --offset earliest
```

Fetch the earliest and latest available offsets per partition, without consuming anything:

```sh
bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic site-a.readings --time -2
bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic site-a.readings --time -1
```

`--time -2` asks for the earliest offset, `--time -1` for the latest (next offset to be written).

## Consumer Groups and Lag

This is the single most useful Kafka command. It shows, per partition, the group's current offset, the log end offset, and the lag between them:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive
```

List every consumer group known to the cluster:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list
```

Reset a group's offsets to the earliest retained record, for a group that is not currently running:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group archive --topic site-a.readings --reset-offsets --to-earliest --execute
```

Dry-run an offset reset first; without `--execute` the command only prints what it would do:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group archive --topic site-a.readings --reset-offsets --to-earliest
```

Alarm on **lag growth per group**, not on process liveness. A consumer process that is up and simply not advancing is the common failure, and a liveness check will not see it.

## Access Control

KRaft clusters authorize with the `StandardAuthorizer`, set on every broker and controller:

```properties
authorizer.class.name=org.apache.kafka.metadata.authorizer.StandardAuthorizer
```

Grant a principal read and write on a topic:

```sh
bin/kafka-acls.sh --bootstrap-server localhost:9092 --command-config admin.properties --add --allow-principal User:app-1 --operation Read --operation Write --topic site-a.readings
```

List the ACLs on a topic:

```sh
bin/kafka-acls.sh --bootstrap-server localhost:9092 --command-config admin.properties --list --topic site-a.readings
```

Quote any wildcard you pass to `--topic` or `--group`, or the shell expands it before Kafka sees it. A resource with no ACL attached is reachable only by configured super users, so grant access explicitly rather than assuming an open default.

## Quotas

Cap one client's throughput so a runaway producer cannot starve the rest of the cluster:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type clients --entity-name app-1 --alter --add-config 'producer_byte_rate=1048576,consumer_byte_rate=2097152'
```

Read the quota back:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type clients --entity-name app-1 --describe
```

Rates are bytes per second, per client ID, enforced per broker, not cluster-wide.

## When It Breaks

### Connects, Then Every Produce Times Out

Symptom: a client bootstraps against the broker successfully, metadata comes back, and then every produce or fetch hangs or times out.

Cause: `advertised.listeners` is the address the broker tells clients to use for the real connection, and the default is wrong for anyone not on the broker itself (it advertises `localhost` or an internal address). The client dials that address next and gets nothing back.

Check what the broker is advertising:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type brokers --entity-name 0 --describe --all
```

Fix it in `server.properties`, with one listener per network the clients actually live on:

```properties
listeners=INTERNAL://0.0.0.0:9092,EXTERNAL://0.0.0.0:9093
advertised.listeners=INTERNAL://broker-01.internal.example.com:9092,EXTERNAL://broker-01.example.com:9093
listener.security.protocol.map=INTERNAL:PLAINTEXT,EXTERNAL:SASL_SSL
```

### Broker Goes Offline With a Full Disk

Symptom: the broker log shows no space left on device, or the broker stops accepting produce requests on one or more partitions.

Cause: time-based retention does not bound disk use on its own. A topic whose rate triples fills the log directory regardless of `retention.ms`.

Check disk use under the log directory:

```sh
df -h "$(bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type brokers --entity-name 0 --describe | grep -o 'log.dirs=[^,]*' | cut -d= -f2)"
```

Set `retention.bytes` alongside `retention.ms` on every high-rate topic (see Topics and Partitions above), and alert on disk at 70 percent, not 95.

### Consumer Group Stuck Rebalancing

Symptom: throughput drops to near zero and recovers in bursts; broker logs show a group repeatedly entering `PreparingRebalance` and `CompletingRebalance`.

Cause: a consumer that takes longer than `max.poll.interval.ms` to process a batch gets evicted from the group, which rebalances every member, and the slow consumer rejoins only to repeat it.

Confirm it with the describe command, watching the group's state and member count change between runs:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive --members --verbose
```

Fix by processing in smaller batches, moving slow work off the poll thread, or raising `max.poll.interval.ms`. On Kafka 4.0 and later, set `group.protocol=consumer` to use the newer consumer group protocol (KIP-848), which rebalances incrementally instead of stopping every member at once.

### Partition Count Cannot Be Lowered

Symptom: a topic was over-provisioned with partitions and now needs fewer, and `kafka-topics.sh --alter` refuses to go below the current count.

Cause: Kafka has no operation to remove partitions from a live topic; the ordering guarantees inside existing segments do not survive a partition merge.

There is no in-place fix. Create a new topic with the right partition count, have producers switch to it, and drain or expire the old topic on its retention schedule:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic site-a.readings.v2 --partitions 6
```

### Reassignment Looks Stuck

Symptom: a partition reassignment to rebalance brokers has been running far longer than expected.

Check progress; the command reports in-progress and completed partitions separately:

```sh
bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --verify
```

Throttle reassignment traffic if it is saturating the inter-broker network, then raise the throttle once confirmed safe:

```sh
bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --execute --throttle 50000000
```

### Controller Quorum Looks Unhealthy

Symptom: metadata changes (topic creates, config changes, reassignments) stall or time out, though brokers otherwise respond to produce and fetch requests.

Cause: in KRaft, a set of controller nodes run the metadata quorum, and one of them is the active controller. If that quorum cannot elect or keep a leader, metadata writes stop even though data planes keep working.

Check quorum status, leader, and follower lag:

```sh
bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
```

A `LeaderId` of `-1` means no controller currently holds leadership. Check connectivity between controller nodes first; a quorum needs a majority of controllers reachable to elect a leader.

## Exactly Once Stops at Kafka's Edge

Kafka transactions give exactly-once delivery from topic to topic. A consumer that writes the result to a database or calls an external API is at least once from that point on, and that downstream write must be idempotent on its own terms (an upsert keyed on the record, not a blind insert).

## Flapping Links

Producers and consumers both expect a stable path to the brokers. Across a link that drops for minutes at a time, do not point a producer at a remote cluster directly. Put a local buffer on the near side (a local broker, a file spool, an outbox table) and bridge to the remote cluster when the link is up.

## Cheat Sheet

| Task | Command |
| --- | --- |
| List topics | `kafka-topics.sh --bootstrap-server <host:port> --list` |
| Describe a topic | `kafka-topics.sh --bootstrap-server <host:port> --describe --topic <name>` |
| Create a topic | `kafka-topics.sh --bootstrap-server <host:port> --create --topic <name> --partitions <n>` |
| Add partitions | `kafka-topics.sh --bootstrap-server <host:port> --alter --topic <name> --partitions <n>` |
| Set retention | `kafka-configs.sh --bootstrap-server <host:port> --entity-type topics --entity-name <name> --alter --add-config retention.bytes=<n>` |
| Group lag | `kafka-consumer-groups.sh --bootstrap-server <host:port> --describe --group <group>` |
| List groups | `kafka-consumer-groups.sh --bootstrap-server <host:port> --list` |
| Reset offsets | `kafka-consumer-groups.sh --bootstrap-server <host:port> --group <group> --reset-offsets --to-earliest --execute` |
| Earliest/latest offset | `kafka-get-offsets.sh --bootstrap-server <host:port> --topic <name> --time -2` (earliest) / `-1` (latest) |
| Verify a reassignment | `kafka-reassign-partitions.sh --bootstrap-server <host:port> --reassignment-json-file <file> --verify` |
| Grant an ACL | `kafka-acls.sh --bootstrap-server <host:port> --command-config <file> --add --allow-principal User:<name> --operation Read --topic <name>` |
| Set a client quota | `kafka-configs.sh --bootstrap-server <host:port> --entity-type clients --entity-name <id> --alter --add-config 'producer_byte_rate=<n>'` |
| Controller quorum status | `kafka-metadata-quorum.sh --bootstrap-server <host:port> describe --status` |

## Choosing Kafka

Pick Kafka at a regional hub or a core site with power, disk, and staff to operate it, and when the log itself is the product: archive, audit, reprocessing, change-data-capture from a database, stream processing, or many independent consumer groups reading the same data at their own pace. Pick Redpanda (current stable 26.3) when you want the Kafka wire protocol without running a JVM, especially at a smaller site. Avoid Kafka on a constrained node or across a flapping WAN link; use MQTT, Zenoh, or NATS with JetStream there, and bridge into Kafka at the hub.

## Sources

- Apache Kafka downloads and release notes: [https://kafka.apache.org/downloads](https://kafka.apache.org/downloads)
- Quickstart (KRaft commands): [https://kafka.apache.org/quickstart](https://kafka.apache.org/quickstart)
- Operations guide: [https://kafka.apache.org/documentation/#operations](https://kafka.apache.org/documentation/#operations)
- Consumer group CLI reference: [https://kafka.apache.org/documentation/#basic_ops_consumer_group](https://kafka.apache.org/documentation/#basic_ops_consumer_group)

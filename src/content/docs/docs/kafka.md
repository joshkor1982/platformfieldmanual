---
title: "Kafka Field Manual"
description: "Run Apache Kafka 4.4 in KRaft mode: a working broker, topic and partition design, consumer lag, access control, quotas, and the failures that cost the most hours."
sidebar:
  label: "Kafka"
  order: 51
---

Download the [Kafka PDF](/field-manuals/kafka.pdf) for offline use, the [EPUB](/field-manuals/epub/kafka.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kafka-field-manual).

## About This Manual

This manual covers running and operating Apache Kafka from a shell: a minimal single-node broker, topic and partition design, producing and consuming, consumer group health, access control, quotas, and the failures you hit most. It is for an engineer who has to stand up or keep alive a Kafka cluster and needs the exact commands. It does not cover Kafka Streams, Kafka Connect or client application code. You need a Linux shell, Java 17 or later, and a working idea of TCP ports and DNS; [the Networking manual](/docs/networking/) and [the Linux and systemd manual](/docs/linux_systemd/) cover both.

The manual was written against **Apache Kafka 4.4.0**, released 2026-10-22, and checked against the official Kafka documentation on 2026-12-09. Since Kafka 4.0, every cluster runs in KRaft mode only: ZooKeeper support was removed, so a cluster still on ZooKeeper must migrate to KRaft on a 3.x release before it can upgrade to 4.x.

## What It Is

Kafka is a distributed, partitioned, replicated log. A **log** here means an append-only list of records on disk, each record numbered by its position, called its **offset**. Producers append records to the end; consumers read from any offset they choose and record how far they got. Reading does not delete anything, so a consumer can rewind to an earlier offset and replay.

A concrete example: a fleet of sensors sends readings into a topic called `site-a.readings`. An archiving service reads every record and writes it to object storage. A dashboard reads the same records independently, at its own pace. When you ship a bug fix to the archiver, you rewind its offset by a day and it reprocesses yesterday's data, while the dashboard is unaffected.

That replay is why teams choose Kafka over a plain message queue. The price is a stateful cluster with disks, partitions and rebalances to operate. Kafka sits in the middle of a platform, between the systems that produce events and the systems that consume them; [the Event-Driven Architecture manual](/docs/event_driven/) explains where a log fits among the other messaging models.

Two kinds of server process make up a cluster. A **broker** stores partitions and serves producers and consumers. A **controller** keeps the cluster's metadata (which topics exist, which broker leads each partition). In **KRaft mode** (Kafka Raft), the controllers form a quorum using the Raft consensus protocol and elect one active controller among themselves. A single process can run both roles, which is what the quick start below does.

## The Model in Five Lines

These five ideas explain almost every design decision and most failures in the rest of this manual.

- A **topic** is a named log, split into **partitions**. Order is guaranteed only within a partition.
- The record **key** picks the partition, by hashing the key. Key by entity ID to keep one entity's events in order.
- A **consumer group** is a set of consumers sharing one name that split a topic's partitions among themselves. Parallelism tops out at the partition count: a fifth consumer on a four-partition topic sits idle.
- **Retention** is time-based or size-based, per topic, independent of whether anything has read the data. **Compaction** instead keeps only the latest record per key, turning the topic into a changelog.
- The **replication factor** is how many brokers hold a copy of each partition. The copies that are caught up with the leader form the **in-sync replica set** (ISR). The replication factor, the topic setting `min.insync.replicas` (how many in-sync copies a write needs) and the producer setting `acks=all` together decide what survives a broker loss. Durability needs three brokers; one broker is a development box, not a cluster.

## Quick Start: Single-Node KRaft Broker

This section stands up one process that acts as both broker and controller, with nothing else to install but Java. Use it to learn the commands; the end of the section lists what a production cluster needs on top.

Download the release from the Apache archive:

```sh
curl -fLO https://archive.apache.org/dist/kafka/4.4.0/kafka_2.13-4.4.0.tgz
```

Download its detached signature:

```sh
curl -fLO https://archive.apache.org/dist/kafka/4.4.0/kafka_2.13-4.4.0.tgz.asc
```

Import the Kafka release signing keys:

```sh
curl -fsSL https://downloads.apache.org/kafka/KEYS | gpg --import
```

Verify the signature. Look for `Good signature` in the output, and stop if you see `BAD signature`:

```sh
gpg --verify kafka_2.13-4.4.0.tgz.asc kafka_2.13-4.4.0.tgz
```

Extract the release and change into it. Run every later command in this manual from this directory:

```sh
tar -xzf kafka_2.13-4.4.0.tgz && cd kafka_2.13-4.4.0
```

The shipped `config/server.properties` stores data in `log.dirs=/tmp/kraft-combined-logs`. Many systems empty `/tmp` at boot, which deletes every topic. For anything you want to keep past a reboot, edit `log.dirs` to point at a dedicated data directory before the next step.

Generate a cluster ID:

```sh
KAFKA_CLUSTER_ID="$(bin/kafka-storage.sh random-uuid)"
```

Format the storage directory for a standalone (single-controller) KRaft quorum:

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

Produce a few records. Type one record per line, then press Ctrl-C to stop:

```sh
bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic site-a.readings
```

Consume from the beginning as a named consumer group:

```sh
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --group archive --from-beginning
```

For a throwaway lab, the official container image runs the same single-node setup in one command:

```sh
docker run -d --name kafka -p 9092:9092 apache/kafka:4.4.0
```

A production cluster needs more than this. Run three or more controllers and three or more brokers, under systemd with a dedicated user and a dedicated data volume. Set replication factor 3 and `min.insync.replicas=2` on important topics. Producers need `acks=all` and idempotence, both the default in current Java clients. Every listener that leaves the host needs TLS plus authentication, either SASL/SCRAM (username and password) or mutual TLS; [the TLS Certificates manual](/docs/tls_certificates/) and [the mTLS and X.509 manual](/docs/mtls_x509/) cover the certificate side.

## Topics and Partitions

With a broker running, most day-to-day work is creating topics and setting their limits. Partition count and retention are the two decisions that are expensive to get wrong.

List every topic:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

Describe a topic, which shows the partition count, the replicas and the in-sync replica set per partition:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic site-a.readings
```

Add partitions to an existing topic. This is one way: Kafka can add partitions but never remove them:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --alter --topic site-a.readings --partitions 12
```

:::caution
Adding partitions changes which partition each key hashes to, so per-key ordering breaks at the moment you add them. Consumers that start with `auto.offset.reset=latest` can also skip records written to the new partitions before they notice them. Size partitions for the parallelism you expect in a year, and over-provision modestly, instead of growing later.
:::

Delete a topic. Deletion is allowed by default (`delete.topic.enable=true`) and removes every record in the topic:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --delete --topic site-a.readings
```

Read a topic's configuration overrides:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --describe
```

Time-based retention defaults to seven days (`retention.ms=604800000`) with no size limit. Add a size limit so a traffic spike cannot fill the disk. `retention.bytes` applies **per partition**, so the topic's total is this value times the partition count: 10 GiB on a six-partition topic allows up to 60 GiB per replica. Set both limits on the topic:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --alter --add-config retention.bytes=10737418240,retention.ms=604800000
```

Switch a topic to compaction, keeping only the latest record per key:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --alter --add-config cleanup.policy=compact
```

## Producing and Consuming

The console producer and consumer are the quickest way to check that data flows and to see what a topic holds. Since Kafka 4.2, they take message reader and formatter settings through `--reader-property` and `--formatter-property`. The older `--property` flag still works in 4.4 but prints a deprecation warning and will be removed.

Produce with an explicit key. Type `key:value` lines, then press Ctrl-C to stop:

```sh
bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic site-a.readings --reader-property parse.key=true --reader-property key.separator=:
```

Consume with each record's key and timestamp printed beside it:

```sh
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --from-beginning --formatter-property print.key=true --formatter-property print.timestamp=true
```

Read only one partition, from the earliest offset still retained:

```sh
bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --partition 0 --offset earliest
```

Show the earliest offset still retained in each partition, without consuming anything:

```sh
bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic site-a.readings --time earliest
```

Show the latest offset in each partition, which is the offset the next record will get:

```sh
bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic site-a.readings --time latest
```

`--time` also accepts the older numeric forms `-2` (earliest) and `-1` (latest), which you will see in older runbooks.

## Consumer Groups and Lag

A consumer group commits the offset it has processed up to, and **lag** is the gap between that committed offset and the end of the log. Lag is the number that tells you whether consumers keep up.

Describe a group. For each partition, the output shows the group's current offset, the log end offset and the lag between them:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive
```

List every consumer group known to the cluster:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list
```

Resetting offsets only works on a group with no running members, so stop the consumers first. Preview a reset to the earliest retained record. `--dry-run` is the default; it prints the new offsets and changes nothing:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group archive --topic site-a.readings --reset-offsets --to-earliest --dry-run
```

Apply the reset. This rewinds the group, so it reprocesses every retained record:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group archive --topic site-a.readings --reset-offsets --to-earliest --execute
```

Alert on **lag growth per group**, not on process liveness. A consumer process that is up but not advancing is the common failure, and a liveness check does not see it. [The Prometheus manual](/docs/prometheus/) covers turning lag into an alert.

## Access Control

Once clients authenticate, Kafka can authorize each one with **ACLs** (access control lists): rules that allow or deny a principal an operation on a resource. ACLs need an authenticated listener (SASL or mutual TLS); on the plaintext quick start listener, every client is anonymous.

KRaft clusters authorize with the `StandardAuthorizer`. Set it on every broker and controller, and name at least one super user that bypasses ACLs for administration:

```properties
authorizer.class.name=org.apache.kafka.metadata.authorizer.StandardAuthorizer
super.users=User:admin
```

With the authorizer on, a resource that has no ACL is reachable only by super users. Kafka keeps that closed default unless you set `allow.everyone.if.no.acl.found=true`, which the documentation advises against in production. Grant access explicitly.

The ACL commands below connect as an administrator. `admin.properties` holds that client's security settings, such as `security.protocol`, the SASL mechanism and credentials.

Grant a producer write access to a topic. `--producer` adds the Write, Describe and Create permissions a producer needs:

```sh
bin/kafka-acls.sh --bootstrap-server localhost:9092 --command-config admin.properties --add --allow-principal User:app-1 --producer --topic site-a.readings
```

Grant a consumer read access. A consumer needs Read on the topic **and** on its consumer group; `--consumer` with `--group` grants both:

```sh
bin/kafka-acls.sh --bootstrap-server localhost:9092 --command-config admin.properties --add --allow-principal User:app-2 --consumer --topic site-a.readings --group archive
```

List the ACLs on a topic:

```sh
bin/kafka-acls.sh --bootstrap-server localhost:9092 --command-config admin.properties --list --topic site-a.readings
```

Quote any `*` wildcard you pass to `--topic` or `--group` (`--topic '*'`), or the shell expands it before Kafka sees it.

## Quotas

Kafka can cap how fast each client produces or consumes, so a runaway producer cannot starve the rest of the cluster. By default, clients have no quota.

Set a byte-rate quota for one client ID:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type clients --entity-name app-1 --alter --add-config 'producer_byte_rate=1048576,consumer_byte_rate=2097152'
```

Read the quota back:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type clients --entity-name app-1 --describe
```

Rates are bytes per second and apply **per broker**, not across the cluster. A client that talks to three brokers can reach three times the configured rate in total. Quotas can also apply per authenticated user, or per user and client ID together.

## Delivery Guarantees and Unreliable Links

Two design limits catch teams after the cluster is running: how far Kafka's exactly-once guarantee reaches, and how badly clients behave across a link that drops.

Kafka transactions give exactly-once processing from Kafka topic to Kafka topic. A consumer that writes its result to a database or calls an external API is at least once from that point on. That downstream write must be idempotent on its own terms: an upsert keyed on the record, not a blind insert. [The Event-Driven Architecture manual](/docs/event_driven/) covers the transactional outbox and idempotent consumer patterns.

Producers and consumers both expect a stable path to the brokers. Across a link that drops for minutes at a time, do not point a producer at a remote cluster directly. Put a local buffer on the near side (a local broker, a file spool, an outbox table) and forward to the remote cluster when the link is up. At small or disconnected sites, a lighter transport such as [MQTT](/docs/mqtt/), [NATS](/docs/nats/) or [Zenoh](/docs/zenoh/) usually does that job better, with a bridge into Kafka at the hub.

## When It Breaks

Each entry below starts with what you see, then the likely cause, the command that confirms it and the fix.

### Broker Will Not Start: No meta.properties Found

Symptom: `kafka-server-start.sh` exits at startup with ``No `meta.properties` found in <dir> (have you run `kafka-storage.sh` to format the directory?)``.

Causes, most likely first: the storage directory was never formatted; `/tmp` was emptied at reboot and the default `log.dirs` went with it; or `log.dirs` was changed to a new, empty path.

Check which directory the broker uses:

```sh
grep '^log.dirs' config/server.properties
```

On a new single-node lab, format the directory as in the quick start. On a broker that held data, find out where the data went before formatting anything: formatting a fresh directory creates an empty broker, and on a multi-node cluster you must reuse the original cluster ID. Since 4.4, the broker must also be the same version as, or newer than, the `kafka-storage.sh` that formatted its directory.

### Connects, Then Every Produce Times Out

Symptom: a client bootstraps against the broker, metadata comes back, and then every produce or fetch hangs or times out.

Cause: the bootstrap connection only fetches metadata. The client then connects to the address in the broker's `advertised.listeners`. The shipped configuration advertises `localhost`, which is wrong for any client not on the broker host, so the client dials itself and gets nothing.

Check what the broker advertises. The quick start broker has `node.id=1`:

```sh
bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type brokers --entity-name 1 --describe --all | grep advertised.listeners
```

Fix it in `server.properties`, with one listener per network the clients live on. On a combined broker and controller, keep the controller listener in both lists and name the inter-broker listener:

```properties
listeners=INTERNAL://:9092,EXTERNAL://:9094,CONTROLLER://:9093
advertised.listeners=INTERNAL://broker-01.internal.example.com:9092,EXTERNAL://broker-01.example.com:9094,CONTROLLER://broker-01.internal.example.com:9093
inter.broker.listener.name=INTERNAL
controller.listener.names=CONTROLLER
listener.security.protocol.map=INTERNAL:PLAINTEXT,EXTERNAL:SASL_SSL,CONTROLLER:PLAINTEXT
```

Restart the broker after the change. Every advertised name must resolve from the clients that use it.

### Broker Goes Offline With a Full Disk

Symptom: the broker log shows `No space left on device`, or the broker stops accepting produce requests on one or more partitions.

Cause: time-based retention does not bound disk use on its own. A topic whose rate triples fills the log directory regardless of `retention.ms`.

Find the log directory from `log.dirs` as in the first entry, then check free space on it:

```sh
df -h <log-dir>
```

See which partitions use the space, per broker and directory:

```sh
bin/kafka-log-dirs.sh --bootstrap-server localhost:9092 --describe --topic-list site-a.readings
```

Set `retention.bytes` alongside `retention.ms` on every high-rate topic (see Topics and Partitions above), remembering that it is per partition. Alert on disk use well before it is full, for example at 70 percent.

### Consumer Group Stuck Rebalancing

Symptom: throughput drops to near zero and recovers in bursts. The group's state keeps returning to `PreparingRebalance` or `CompletingRebalance`.

Cause: a consumer that takes longer than `max.poll.interval.ms` (default five minutes) between polls is evicted from the group. That triggers a rebalance, and with the classic protocol every member stops while partitions are reassigned. The slow consumer rejoins and the cycle repeats.

Watch the group's state and members change between runs:

```sh
bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive --members --verbose
```

Fix it by processing smaller batches (`max.poll.records`), moving slow work off the poll thread, or raising `max.poll.interval.ms`. The newer consumer group protocol (KIP-848), fully supported by the Java client since Kafka 4.0, reassigns partitions incrementally on the server instead of stopping every member. Clients still default to the classic protocol in 4.4; set `group.protocol=consumer` on the consumer to opt in.

### Partition Count Cannot Be Lowered

Symptom: a topic was over-provisioned with partitions and now needs fewer, and `kafka-topics.sh --alter` refuses to go below the current count.

Cause: Kafka has no operation to remove partitions from a topic.

There is no in-place fix. Create a new topic with the right partition count, switch producers to it, drain the consumers from the old topic, and delete it once its retention has expired:

```sh
bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic site-a.readings.v2 --partitions 6
```

### Reassignment Looks Stuck

Symptom: a partition reassignment, started to move partitions between brokers, has been running far longer than expected.

Check progress. The command reports each partition as completed, failed or in progress, and removes the replication throttle once every partition has completed:

```sh
bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --verify
```

If the copy saturates the network between brokers, or crawls because the throttle is too low, change the throttle on the running reassignment. `--additional` modifies the in-progress reassignment instead of starting a new one; the value is bytes per second:

```sh
bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --additional --execute --throttle 50000000
```

Run `--verify` again after the reassignment finishes. A throttle left in place keeps limiting replication long after you have forgotten about it.

### Metadata Changes Stall

Symptom: topic creates, configuration changes and reassignments stall or time out, while brokers keep serving produce and fetch requests.

Cause: the controller quorum has lost its leader or cannot keep one. A quorum needs a majority of its controllers (two of three, three of five) reachable to elect and keep an active controller. Without one, metadata writes stop while data traffic continues.

Check quorum status: the leader ID, its epoch and the voters:

```sh
bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
```

Check how far each controller and broker lags behind the metadata log:

```sh
bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --replication
```

If the command itself times out, or `LeaderEpoch` keeps climbing between runs, controllers cannot agree on a leader. Check that each controller is running and that the controller listener port is reachable between them before you look anywhere else.

## Choosing Kafka

Choose Kafka at a regional hub or a core site with power, disk and staff to operate it, when the log itself is the product: archive, audit, reprocessing, change data capture from a database, stream processing, or many independent consumer groups reading the same data at their own pace. Redpanda is an alternative that speaks the Kafka wire protocol without a JVM. Avoid Kafka on a constrained node or across a flapping link; use [MQTT](/docs/mqtt/), [Zenoh](/docs/zenoh/) or [NATS with JetStream](/docs/nats/) there, and bridge into Kafka at the hub. [The Event-Driven Architecture manual](/docs/event_driven/) compares the options side by side.

## Quick Reference

| Task | Command |
| --- | --- |
| Format storage, single node | `kafka-storage.sh format --standalone -t <cluster-id> -c <server.properties>` |
| List topics | `kafka-topics.sh --bootstrap-server <host:port> --list` |
| Describe a topic | `kafka-topics.sh --bootstrap-server <host:port> --describe --topic <name>` |
| Create a topic | `kafka-topics.sh --bootstrap-server <host:port> --create --topic <name> --partitions <n>` |
| Add partitions | `kafka-topics.sh --bootstrap-server <host:port> --alter --topic <name> --partitions <n>` |
| Set retention (per partition) | `kafka-configs.sh --bootstrap-server <host:port> --entity-type topics --entity-name <name> --alter --add-config retention.bytes=<n>` |
| Earliest or latest offset | `kafka-get-offsets.sh --bootstrap-server <host:port> --topic <name> --time earliest` (or `latest`) |
| Group lag | `kafka-consumer-groups.sh --bootstrap-server <host:port> --describe --group <group>` |
| List groups | `kafka-consumer-groups.sh --bootstrap-server <host:port> --list` |
| Reset offsets (group stopped) | `kafka-consumer-groups.sh --bootstrap-server <host:port> --group <group> --topic <name> --reset-offsets --to-earliest --execute` |
| Grant a consumer | `kafka-acls.sh --bootstrap-server <host:port> --command-config <file> --add --allow-principal User:<name> --consumer --topic <name> --group <group>` |
| Set a client quota | `kafka-configs.sh --bootstrap-server <host:port> --entity-type clients --entity-name <id> --alter --add-config 'producer_byte_rate=<n>'` |
| Disk use per partition | `kafka-log-dirs.sh --bootstrap-server <host:port> --describe --topic-list <name>` |
| Verify a reassignment | `kafka-reassign-partitions.sh --bootstrap-server <host:port> --reassignment-json-file <file> --verify` |
| Controller quorum status | `kafka-metadata-quorum.sh --bootstrap-server <host:port> describe --status` |

| Setting | Default | Where |
| --- | --- | --- |
| `retention.ms` | 604800000 (7 days) | Topic |
| `retention.bytes` | -1 (no limit), per partition | Topic |
| `max.poll.interval.ms` | 300000 (5 minutes) | Consumer |
| `group.protocol` | `classic` | Consumer |
| `enable.idempotence` | `true` | Producer |
| `delete.topic.enable` | `true` | Broker |

## Sources

- [Apache Kafka downloads](https://kafka.apache.org/community/downloads/): the 4.4.0 release, its 22 October 2026 date, container image names and signature files.
- [Kafka 4.4 quickstart](https://kafka.apache.org/44/getting-started/quickstart/): the Java 17 requirement and the KRaft format and start commands.
- [Kafka 4.4 upgrade notes](https://kafka.apache.org/44/getting-started/upgrade/): ZooKeeper removal, the storage-format compatibility rule and other 4.4 changes.
- [Basic Kafka operations](https://kafka.apache.org/44/operations/basic-kafka-operations/): topic, consumer group, reassignment, throttle and quota commands.
- [Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/): KIP-848 status and the `group.protocol` setting.
- [KRaft operations](https://kafka.apache.org/44/operations/kraft/): standalone formatting and `kafka-metadata-quorum.sh`.
- [Authorization and ACLs](https://kafka.apache.org/44/security/authorization-and-acls/): `StandardAuthorizer`, super users, the closed default and the `--producer` and `--consumer` options.
- [Topic configuration reference](https://kafka.apache.org/44/configuration/topic-configs/): `retention.bytes` per-partition behavior and retention defaults.
- [Consumer configuration reference](https://kafka.apache.org/44/configuration/consumer-configs/): `max.poll.interval.ms` and `group.protocol` defaults.
- [Kafka source at tag 4.4.0](https://github.com/apache/kafka/tree/4.4.0/tools/src/main/java/org/apache/kafka/tools): console producer and consumer options, including the `--property` deprecation, and `kafka-get-offsets.sh` time specifiers.

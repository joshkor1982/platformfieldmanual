---
title: "Kafka Field Manual"
description: "Run Apache Kafka 4.4 in KRaft mode: a working broker, topic and partition design, consumer lag, access control, quotas, and the failures that cost the most hours."
sidebar:
  label: "Kafka"
  order: 75
---

Download the [Kafka PDF](/field-manuals/kafka.pdf) for offline use, the [EPUB](/field-manuals/epub/kafka.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kafka-field-manual).

## About This Manual

This manual covers running and operating Apache Kafka from a shell: a minimal single-node broker, topic and partition design, producing and consuming, consumer group health, access control, quotas, and the failures you hit most. It is for an engineer who has to stand up or keep alive a Kafka cluster and needs the exact commands. It does not cover Kafka Streams, Kafka Connect or client application code. You need a Linux shell, Java 17 or later, and a working idea of TCP ports and DNS; [the Networking manual](/docs/networking/) and [the Linux and systemd manual](/docs/linux_systemd/) cover both.

The manual was written against **Apache Kafka 4.4.0**, released 2026-10-22, and checked against the official Kafka documentation on 2026-12-12. Since Kafka 4.0, every cluster runs in KRaft mode only: ZooKeeper support was removed, so a cluster still on ZooKeeper must migrate to KRaft on a 3.x release before it can upgrade to 4.x. The Kubernetes deployment path uses the Strimzi Kafka Operator, whose current release supports Kafka 4.3.2 rather than 4.4.0; [Deploy Kafka](#deploy-kafka) explains the gap.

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

For a throwaway lab, [With Docker Compose](#with-docker-compose) in the next section runs this same single-node setup in one container, with no Java install needed.

A production cluster needs more than this. Run three or more controllers and three or more brokers, under systemd with a dedicated user and a dedicated data volume. Set replication factor 3 and `min.insync.replicas=2` on important topics. Producers need `acks=all` and idempotence, both the default in current Java clients. Every listener that leaves the host needs TLS plus authentication, either SASL/SCRAM (username and password) or mutual TLS; [the TLS Certificates manual](/docs/tls_certificates/) and [the mTLS and X.509 manual](/docs/mtls_x509/) cover the certificate side.

## Deploy Kafka

Kafka runs as an ordinary stateful server process, so every method here applies, each suited to a different setting: Helm and plain manifests for a cluster you operate on Kubernetes, Docker Compose for a single host or a local lab. Kafka itself publishes no Helm chart and no operator. Almost every Kubernetes deployment runs on the Strimzi Kafka Operator instead, a project that owns broker and controller lifecycle, certificate rotation and rolling upgrades, so both Kubernetes paths below install Strimzi rather than a hand written broker StatefulSet, which would reimplement what the operator already does, worse.

Strimzi's current stable release, **1.3.1** (released 2026-11-04), supports Apache Kafka **4.2.0 through 4.2.2 and 4.3.0 through 4.3.2**. It does not yet support the 4.4.0 release this manual is otherwise written against, so the custom resources below pin Kafka to **4.3.2**, the newest version Strimzi 1.3.1 actually supports.

### On Kubernetes With Helm

Choose Helm when you already manage the cluster's other operators with Helm and want Strimzi's install, upgrade and removal to go through the same tool. Strimzi publishes the official chart, [`strimzi-kafka-operator` on Artifact Hub](https://artifacthub.io/packages/helm/strimzi/strimzi-kafka-operator). The chart is distributed as an OCI (Open Container Initiative) artifact on Quay.io rather than through a classic Helm chart repository, so there is no `helm repo add` step: reference it directly by its registry address.

A values file lets you keep the operator watching only the namespace you install Kafka into, instead of every namespace in the cluster. Save this as `values.yaml`:

```yaml
# Restrict the operator to this namespace instead of watching the whole cluster.
watchNamespaces:
  - kafka
```

Install the operator, pinned to the chart version you verified, into a dedicated namespace:

```console
$ helm install strimzi-cluster-operator oci://quay.io/strimzi-helm/strimzi-kafka-operator --version 1.3.1 --namespace kafka --create-namespace -f values.yaml
```

The chart installs its CustomResourceDefinitions (CRDs) along with the operator, so wait for the operator pod before applying a Kafka cluster:

```console
$ kubectl get pods -n kafka
```

Strimzi runs Kafka in KRaft mode with two custom resources: a `KafkaNodePool`, which defines a set of nodes and the roles they hold, and a `Kafka` resource, which defines the cluster those nodes join. For a single-node lab, one node holds both the `controller` and `broker` roles. Save this as `kafka-single-node.yaml`, matching Strimzi's own KRaft quick start shape:

```yaml
apiVersion: kafka.strimzi.io/v1
kind: KafkaNodePool
metadata:
  name: dual-role
  labels:
    strimzi.io/cluster: lab
spec:
  replicas: 1
  roles:
    - controller
    - broker
  storage:
    type: jbod
    volumes:
      - id: 0
        type: persistent-claim
        size: 10Gi
        kraftMetadata: shared
---
apiVersion: kafka.strimzi.io/v1
kind: Kafka
metadata:
  name: lab
spec:
  kafka:
    version: 4.3.2
    metadataVersion: 4.3-IV0
    listeners:
      - name: plain
        port: 9092
        type: internal
        tls: false
    config:
      offsets.topic.replication.factor: 1
      transaction.state.log.replication.factor: 1
      transaction.state.log.min.isr: 1
      default.replication.factor: 1
      min.insync.replicas: 1
  entityOperator:
    topicOperator: {}
    userOperator: {}
```

Apply it:

```console
$ kubectl apply -n kafka -f kafka-single-node.yaml
```

Watch the broker and controller pod come up:

```console
$ kubectl get pods -n kafka
```

Check the cluster's own status, which the operator fills in once the broker is ready:

```console
$ kubectl get kafka -n kafka
```

### On Kubernetes With Manifests

Choose plain manifests when you do not want Helm in the cluster, or you want to review every object before it lands. Strimzi publishes a plain installation bundle alongside its chart, as an alternative to Helm, so use that instead of writing a broker StatefulSet by hand. Download the bundle for the same version you verified:

```console
$ curl -fLO https://github.com/strimzi/strimzi-kafka-operator/releases/download/1.3.1/strimzi-cluster-operator-1.3.1.yaml
```

The bundle hardcodes its namespace as `myproject` inside its RoleBindings, so point it at the namespace you intend to use before applying it:

```console
$ sed -i 's/namespace: myproject/namespace: kafka/' strimzi-cluster-operator-1.3.1.yaml
```

Create the namespace:

```console
$ kubectl create namespace kafka
```

Apply the bundle. It carries the CRDs, the operator's Deployment, and its RBAC:

```console
$ kubectl apply -n kafka -f strimzi-cluster-operator-1.3.1.yaml
```

Apply the same `KafkaNodePool` and `Kafka` resources shown in the Helm path above:

```console
$ kubectl apply -n kafka -f kafka-single-node.yaml
```

Prove it the same way:

```console
$ kubectl get pods -n kafka
```

```console
$ kubectl get kafka -n kafka
```

### With Docker Compose

Choose Compose for a single host or a local lab where a full Kubernetes cluster is not worth running. The official image is `apache/kafka`, maintained by the Apache Software Foundation; it needs no Java installation on the host, unlike the quick start above. Save this as `compose.yaml`:

```yaml
services:
  kafka:
    image: apache/kafka:4.4.0
    hostname: kafka
    restart: unless-stopped
    ports:
      - "9092:9092"
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: "broker,controller"
      KAFKA_LISTENERS: "PLAINTEXT://:9092,CONTROLLER://:9093"
      KAFKA_ADVERTISED_LISTENERS: "PLAINTEXT://localhost:9092"
      KAFKA_CONTROLLER_LISTENER_NAMES: "CONTROLLER"
      KAFKA_INTER_BROKER_LISTENER_NAME: "PLAINTEXT"
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: "CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT"
      KAFKA_CONTROLLER_QUORUM_VOTERS: "1@kafka:9093"
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: 1
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
      KAFKA_LOG_DIRS: "/var/lib/kafka/data/kraft-combined-logs"
      CLUSTER_ID: "zavpQ1JzTJu1C31UGeLEtw"
    volumes:
      - kafka-data:/var/lib/kafka/data
    healthcheck:
      test: ["CMD", "/opt/kafka/bin/kafka-broker-api-versions.sh", "--bootstrap-server", "localhost:9092"]
      interval: 10s
      timeout: 10s
      retries: 6
      start_period: 30s

volumes:
  kafka-data:
```

There is no HTTP health endpoint to poll, so the healthcheck runs the broker's own `kafka-broker-api-versions.sh` script against the bootstrap address; it exits zero only once the broker answers. Generate your own `CLUSTER_ID` instead of reusing the one above, the same way the quick start generates one, but through the image itself:

```console
$ docker run --rm apache/kafka:4.4.0 /opt/kafka/bin/kafka-storage.sh random-uuid
```

Start the broker:

```console
$ docker compose up -d
```

Confirm it reports healthy:

```console
$ docker compose ps
```

Prove the broker answers, using the CLI scripts baked into the image instead of the extracted tarball path the quick start uses:

```console
$ docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

These steps are a lab starting point, not a production design. For production, scale the `KafkaNodePool` to three or more replicas, add a TLS listener and SASL or mutual TLS authentication, and keep the entity operator's topic and user operators on so Strimzi manages topics and ACLs declaratively instead of by hand; [the TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover the certificate and credential side. The Compose file above has no authentication at all, so keep it off any network you do not control.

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

### Compose Container Restarts in a Loop

Symptom: the `apache/kafka` container in [Deploy Kafka](#deploy-kafka) exits seconds after starting, and `docker compose up` keeps restarting it.

Cause: `KAFKA_CONTROLLER_QUORUM_VOTERS` names a node ID or address that does not match `KAFKA_NODE_ID` or the service's own hostname, so the controller quorum can never form. A stale `KAFKA_LOG_DIRS` volume formatted under an old `CLUSTER_ID` causes the same failure.

Read the broker's own error, which names the mismatch directly:

```console
$ docker compose logs kafka
```

Fix the voter entry so it matches `KAFKA_NODE_ID` and the service name in `KAFKA_LISTENERS`. If the data is disposable, this command deletes the named volume and every topic in it:

```console
$ docker compose down -v
```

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
| Install Strimzi (Helm) | `helm install strimzi-cluster-operator oci://quay.io/strimzi-helm/strimzi-kafka-operator --version <chart-version> --namespace <ns> --create-namespace -f values.yaml` |
| Install Strimzi (manifests) | `kubectl apply -n <ns> -f strimzi-cluster-operator-<version>.yaml` |
| Apply the lab Kafka cluster | `kubectl apply -n <ns> -f kafka-single-node.yaml` |
| Check the Strimzi-managed cluster | `kubectl get kafka -n <ns>` |
| Start the Compose broker | `docker compose up -d` |
| List topics in the Compose broker | `docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list` |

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
- [`apache/kafka` on Docker Hub](https://hub.docker.com/r/apache/kafka): the official image, its tags, and the `KAFKA_`-prefixed environment variables for KRaft mode.
- [Kafka Docker image examples](https://github.com/apache/kafka/tree/trunk/docker/examples): the project's own single-node KRaft Compose file, the source for the environment variables this manual uses.
- [`strimzi-kafka-operator` on Artifact Hub](https://artifacthub.io/packages/helm/strimzi/strimzi-kafka-operator): the Strimzi Helm chart, its version and its OCI install reference.
- [Strimzi downloads](https://strimzi.io/downloads/): the current release, its supported Kafka versions, and the plain manifest installation bundle.
- [Strimzi deploying guide](https://strimzi.io/docs/operators/latest/deploying): the `KafkaNodePool` and `Kafka` custom resource fields, and KRaft deployment in Strimzi.

---
title: "Kafka Field Manual"
description: "Run Apache Kafka 4.4 in KRaft mode: a working broker, topic and partition design, consumer lag, access control, quotas, and the failures you hit most often."
sidebar:
  label: "Kafka"
  order: 92
---

Download the [Kafka PDF](/field-manuals/kafka.pdf) for offline use, the [EPUB](/field-manuals/epub/kafka.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kafka-field-manual).

## About This Manual

This manual covers running and operating Apache Kafka from a shell: a minimal single-node broker, topic and partition design, producing and consuming, consumer group health, access control, quotas, moving partitions between brokers, and the failures you hit most. It is for an engineer who has to set up or keep running a Kafka cluster and needs the exact commands. It does not cover Kafka Streams, Kafka Connect or client application code. You need a Linux shell, Java 17 or later, and a basic understanding of TCP ports and DNS; [the Networking manual](/docs/networking/) and [the Linux and systemd manual](/docs/linux_systemd/) cover both. To learn Kafka, start at [Purpose and Scope](#purpose-and-scope) and run the [quick start](#quick-start-single-node-kraft-broker). To check whether consumers keep up, go to [Consumer Groups and Lag](#consumer-groups-and-lag). When something fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

The manual was checked against the official Kafka documentation on 2026-12-12. It was written against **Apache Kafka 4.4.0**, released 2026-10-22. Since Kafka 4.0, every cluster runs in KRaft mode only: ZooKeeper support was removed, so a cluster still on ZooKeeper must migrate to KRaft on a 3.x release before it can upgrade to 4.x. The Kubernetes deployment path uses the Strimzi Kafka Operator, whose current release supports Kafka 4.3.2 rather than 4.4.0; [Deploy Kafka](#deploy-kafka) explains the gap.

## Purpose and Scope

Kafka is a distributed, partitioned, replicated log. A **log** here means an append-only list of records on disk, each record numbered by its position, called its **offset**. Producers append records to the end; consumers read from any offset they choose and record how far they got. Reading does not delete anything, so a consumer can rewind to an earlier offset and replay.

A concrete example: several sensors send readings into a topic (a named log) called `site-a.readings`. An archiving service reads every record and writes it to object storage. A dashboard reads the same records independently, at its own pace. When you deploy a bug fix to the archiver, you rewind its offset by a day and it reprocesses yesterday's data. The dashboard is not affected.

That replay is why teams choose Kafka over a plain message queue, which deletes a message once a consumer takes it. The cost is that you operate a stateful cluster, with disks to size and partitions to manage. Kafka sits in the middle of a platform, between the systems that produce events and the systems that consume them; [the Event-Driven Architecture manual](/docs/event_driven/) explains where a log fits among the other messaging models.

Two kinds of server process make up a cluster. A **broker** stores partitions and serves producers and consumers. A **controller** keeps the cluster's metadata (which topics exist, which broker leads each partition). In **KRaft mode** (Kafka Raft), the controllers form a quorum using the Raft consensus protocol and elect one active controller among themselves. A single process can run both roles, which is what the quick start below does. The figure shows a three-broker cluster and who connects to whom for one partition.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/kafka-light.svg" alt="A three-broker Kafka cluster in KRaft mode, following one partition, P0, of the topic site-a.readings, in three lanes: the producers, the cluster, and the consumers. The sensors, the producers, append records to broker 2, the leader of P0, on port 9092; the record key, the sensor ID, picks the partition. Brokers 1 and 3 hold follower copies of P0 and fetch new records from the leader. Every broker connects to the controllers, a KRaft quorum, on port 9093 for cluster metadata, such as which broker leads each partition. Two consumer groups, archive and dashboard, fetch from the same leader on port 9092. Each group keeps its own committed offset, archive at 1,200 and dashboard at 1,500, so they read the same records at their own pace and reading deletes nothing." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/kafka-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The producer and both consumer groups connect to the leader of partition P0, broker 2, and the two followers copy from it. Each group keeps its own offset, so the dashboard and the archive read the same records independently.</figcaption>
</figure>

## The Five Ideas Behind Every Kafka Design

These five ideas explain almost every design decision and most failures in the rest of this manual.

- A **topic** is a named log, split into **partitions**. Order is guaranteed only within a partition.
- The record **key** picks the partition, by hashing the key. Key by entity ID (for example, the sensor ID) to keep one entity's events in order.
- A **consumer group** is a set of consumers sharing one name that split a topic's partitions among themselves. Each partition goes to one consumer in the group, so parallelism stops at the partition count: a fifth consumer on a four-partition topic gets no partition and does no work. When members join or leave, the group moves partitions between them; this is a **rebalance**.
- **Retention** sets how long a topic keeps records, or how many bytes of records it keeps. It applies per topic and does not depend on whether anything has read the data. **Compaction** instead keeps only the latest record per key, so the topic holds the current value of each key.
- The **replication factor** is how many brokers hold a copy (a replica) of each partition. One replica is the **leader**, which takes all writes; the others are followers that copy from it. The replicas that are caught up with the leader form the **in-sync replica set** (ISR). The replication factor, the topic setting `min.insync.replicas` (how many in-sync copies a write needs) and the producer setting `acks=all` together decide what survives a broker loss. With three brokers, replication factor 3 and `min.insync.replicas=2`, the cluster keeps accepting `acks=all` writes after one broker fails, and loses no write it has confirmed. One broker is for development only.

## Quick Start: Single-Node KRaft Broker

This section starts one process that acts as both broker and controller. You install nothing except Java. Use it to learn the commands; the end of the section lists what a production cluster needs in addition.

Download the release from the Apache archive:

```console
$ curl -fLO https://archive.apache.org/dist/kafka/4.4.0/kafka_2.13-4.4.0.tgz
```

Download its detached signature, a separate file that proves the archive came from the Kafka release managers:

```console
$ curl -fLO https://archive.apache.org/dist/kafka/4.4.0/kafka_2.13-4.4.0.tgz.asc
```

Import the Kafka release signing keys:

```console
$ curl -fsSL https://downloads.apache.org/kafka/KEYS | gpg --import
```

Verify the signature. Look for `Good signature` in the output, and stop if you see `BAD signature`:

```console
$ gpg --verify kafka_2.13-4.4.0.tgz.asc kafka_2.13-4.4.0.tgz
```

Extract the release and change into it. Run every later command in this manual from this directory:

```console
$ tar -xzf kafka_2.13-4.4.0.tgz && cd kafka_2.13-4.4.0
```

The shipped `config/server.properties` stores data in `log.dirs=/tmp/kraft-combined-logs`. Many systems empty `/tmp` at boot, which deletes every topic. For anything you want to keep past a reboot, edit `log.dirs` to point at a dedicated data directory before the next step.

Generate a cluster ID, a random identifier that every node of one cluster shares. The command stores it in a shell variable for the next step:

```console
$ KAFKA_CLUSTER_ID="$(bin/kafka-storage.sh random-uuid)"
```

Format the storage directory for a standalone (single-controller) KRaft quorum. Formatting writes the cluster ID and a `meta.properties` file into `log.dirs`; the broker refuses to start on an unformatted directory:

```console
$ bin/kafka-storage.sh format --standalone -t "$KAFKA_CLUSTER_ID" -c config/server.properties
```

Start the broker in the foreground. It logs to this terminal and stops when you press Ctrl-C:

```console
$ bin/kafka-server-start.sh config/server.properties
```

In a second terminal, create a topic with an explicit partition count. The command prints `Created topic site-a.readings.` when it succeeds:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic site-a.readings --partitions 6
```

Produce a few records. The producer shows a `>` prompt. Type one record per line, then press Ctrl-C to stop:

```console
$ bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic site-a.readings
```

Consume from the beginning as a named consumer group. The consumer prints each record you typed and then waits for more; press Ctrl-C to stop it:

```console
$ bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --group archive --from-beginning
```

For a temporary lab, [With Docker Compose](#with-docker-compose) in the next section runs this same single-node setup in one container, with no Java install needed.

A production cluster needs more than this. Run three or more controllers and three or more brokers, under systemd with a dedicated user and a dedicated data volume. Set replication factor 3 and `min.insync.replicas=2` on important topics. Producers need `acks=all` (the leader confirms a write only after every in-sync replica has it) and idempotence (the producer numbers its writes so that a retry does not store a duplicate). Both are the default in current Java clients. Every listener that leaves the host needs TLS plus authentication. Use either SASL/SCRAM (Simple Authentication and Security Layer with the Salted Challenge Response Authentication Mechanism, a username and password scheme) or mutual TLS, where each client presents its own certificate; [the TLS Certificates manual](/docs/tls_certificates/) and [the mTLS and X.509 manual](/docs/mtls_x509/) cover the certificate side.

## Deploy Kafka

The quick start runs Kafka by hand. This section runs the same single-node lab in a managed way, with three methods for three settings: Helm or plain manifests for a cluster you operate on Kubernetes, and Docker Compose for a single host or a local lab.

Kafka itself publishes no Helm chart and no Kubernetes operator (a controller that runs inside the cluster and manages an application for you). This manual uses the Strimzi Kafka Operator instead. Strimzi creates and upgrades brokers and controllers, rotates their certificates and restarts them one at a time during an upgrade. Both Kubernetes paths below install Strimzi. Do not write your own broker StatefulSet: you would have to rebuild all of that operator logic yourself. [The Kubernetes manual](/docs/kubernetes/) covers the Kubernetes objects this section uses.

Strimzi's current stable release, **1.3.1** (released 2026-11-04), supports Apache Kafka **4.2.0 through 4.2.2 and 4.3.0 through 4.3.2**. It does not yet support the 4.4.0 release that the rest of this manual uses, so the custom resources below pin Kafka to **4.3.2**, the newest version Strimzi 1.3.1 supports. The `kafka-*.sh` commands in later sections work the same against a 4.3.2 cluster, except where a section names a 4.4 change.

### On Kubernetes With Helm

Choose Helm when you already manage the cluster's other operators with Helm and want Strimzi's install, upgrade and removal to go through the same tool. Strimzi publishes the official chart, [`strimzi-kafka-operator` on Artifact Hub](https://artifacthub.io/packages/helm/strimzi/strimzi-kafka-operator). The chart is distributed as an OCI (Open Container Initiative) artifact on Quay.io rather than through a classic Helm chart repository. There is no `helm repo add` step: you reference the chart by its registry address. [The Helm manual](/docs/helm/) covers OCI charts in general.

The `watchNamespaces` value lists the namespaces where the operator manages Kafka clusters. The chart always adds the operator's own namespace to that list, and `watchAnyNamespace` (cluster-wide watching) is off by default. The values file below names the namespace explicitly, so you can see where to add more namespaces later. Save this as `values.yaml`:

```yaml
# Namespaces where the operator manages Kafka resources. The chart also adds
# its own release namespace to this list.
watchNamespaces:
  - kafka
```

Install the operator into a dedicated namespace, with the chart version pinned so that a later install gets the same operator:

```console
$ helm install strimzi-cluster-operator oci://quay.io/strimzi-helm/strimzi-kafka-operator --version 1.3.1 --namespace kafka --create-namespace -f values.yaml
```

The chart installs its CustomResourceDefinitions (CRDs, the Kubernetes extensions that add the `Kafka` and `KafkaNodePool` object types) along with the operator. Wait until the `strimzi-cluster-operator` pod shows `Running` and `1/1` ready before you apply a Kafka cluster:

```console
$ kubectl get pods -n kafka
```

Strimzi runs Kafka in KRaft mode with two custom resources: a `KafkaNodePool`, which defines a set of nodes and the roles they hold, and a `Kafka` resource, which defines the cluster those nodes join. For a single-node lab, one node holds both the `controller` and `broker` roles.

In the file below, `storage.type: jbod` (JBOD, "just a bunch of disks") lets a node use a list of volumes, and `kraftMetadata: shared` puts the KRaft metadata log on that same volume. `metadataVersion` sets the metadata format the cluster uses; `4.3-IV0` is a format that Kafka 4.3 supports. Every replication and in-sync replica setting is 1 because there is only one node. The `entityOperator` block runs Strimzi's topic and user operators, which let you declare topics and users as `KafkaTopic` and `KafkaUser` resources. Save this as `kafka-single-node.yaml`, which follows the shape of Strimzi's own KRaft quick start:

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

Watch the combined broker and controller pod start. Strimzi names it after the cluster and the node pool, for example `lab-dual-role-0`:

```console
$ kubectl get pods -n kafka
```

Check the cluster's own status. The operator reports the cluster as ready once the broker accepts connections:

```console
$ kubectl get kafka -n kafka
```

### On Kubernetes With Manifests

Choose plain manifests when you do not want Helm in the cluster, or you want to review every object before you apply it. Strimzi publishes a plain installation bundle alongside its chart. Download the bundle for the same Strimzi version as the Helm path:

```console
$ curl -fLO https://github.com/strimzi/strimzi-kafka-operator/releases/download/1.3.1/strimzi-cluster-operator-1.3.1.yaml
```

The bundle hardcodes the namespace `myproject` inside its RoleBindings, so change it to the namespace you use before you apply it. This is GNU `sed`; on macOS, use `sed -i ''` instead of `sed -i`:

```console
$ sed -i 's/namespace: myproject/namespace: kafka/' strimzi-cluster-operator-1.3.1.yaml
```

Create the namespace:

```console
$ kubectl create namespace kafka
```

Apply the bundle. It holds the CRDs, the operator's Deployment, and its RBAC (role-based access control) objects:

```console
$ kubectl apply -n kafka -f strimzi-cluster-operator-1.3.1.yaml
```

Apply the same `KafkaNodePool` and `Kafka` resources shown in the Helm path above:

```console
$ kubectl apply -n kafka -f kafka-single-node.yaml
```

Check the pods and the cluster status the same way as in the Helm path:

```console
$ kubectl get pods -n kafka
```

```console
$ kubectl get kafka -n kafka
```

### With Docker Compose

Choose Compose for a single host or a local lab where you do not want to run a Kubernetes cluster. The official image is `apache/kafka`, maintained by the Apache Software Foundation. Unlike the quick start, it needs no Java installation on the host. [The Docker manual](/docs/docker/) covers Compose itself. The environment variables below are `server.properties` settings: the image takes the setting name, replaces each dot with an underscore, changes it to upper case and adds a `KAFKA_` prefix. For example, `KAFKA_LOG_DIRS` sets `log.dirs`. Save this as `compose.yaml`:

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

Kafka has no HTTP health endpoint, so the healthcheck runs the broker's own `kafka-broker-api-versions.sh` script against the bootstrap address. The script exits zero only when the broker answers. Do not reuse the `CLUSTER_ID` above. Generate your own with the image, the same way the quick start does, and paste the output into `compose.yaml`:

```console
$ docker run --rm apache/kafka:4.4.0 /opt/kafka/bin/kafka-storage.sh random-uuid
```

Start the broker:

```console
$ docker compose up -d
```

Confirm it reports healthy. After the start period, the `STATUS` column shows `(healthy)`:

```console
$ docker compose ps
```

Check that the broker answers. The image holds the same CLI scripts as the tarball, under `/opt/kafka/bin/`:

```console
$ docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

These steps are a lab starting point, not a production design. For production on Strimzi, scale the `KafkaNodePool` to three or more replicas and add a TLS listener with SASL or mutual TLS authentication. Then carry the three-copy design from [Purpose and Scope](#purpose-and-scope) into the configuration: in `spec.kafka.config`, set `default.replication.factor: 3`, `min.insync.replicas: 2`, `offsets.topic.replication.factor: 3`, `transaction.state.log.replication.factor: 3` and `transaction.state.log.min.isr: 2`. Those settings are defaults for topics created afterward. Topics that already exist, including Kafka's internal offsets and transaction topics, keep one copy per partition until you reassign each partition to three brokers with a plan that lists three replicas, as in [Move Partitions Between Brokers](#move-partitions-between-brokers), and set `min.insync.replicas=2` on each topic. More brokers alone do not add copies. Keep the entity operator's topic and user operators on, so that Strimzi manages topics and access rules ([Access Control](#access-control) explains them) from files in Git instead of by hand; [the TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover the certificate and credential side. The Compose file above has no authentication at all, so keep it off any network you do not control.

## Topics and Partitions

With a broker running, most daily work is creating topics and setting their limits. Partition count and retention are the two decisions that are expensive to change later.

The commands in this and later sections run from the extracted tarball directory, as in the quick start. In the Compose lab, run the same scripts with `docker compose exec kafka /opt/kafka/bin/<script>`. On Strimzi, run them from a pod inside the cluster and use the bootstrap Service, `lab-kafka-bootstrap:9092`, instead of `localhost:9092`.

List every topic:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

Describe a topic, which shows the partition count, the replicas and the in-sync replica set per partition:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic site-a.readings
```

Read a topic's configuration overrides, the settings that differ from the broker defaults:

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --describe
```

Time-based retention defaults to seven days (`retention.ms=604800000`) with no size limit. Add a size limit to bound the retained log approximately. `retention.bytes` applies **per partition** and only under the `delete` cleanup policy, and Kafka deletes whole segments, so it is a cleanup threshold, not a disk quota. On a six-partition topic, 10 GiB targets about 60 GiB of retained log per replica; budget extra for the active segments, cleanup delay, indexes and other topics, and monitor disk headroom separately. Set both limits on the topic:

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --alter --add-config retention.bytes=10737418240,retention.ms=604800000
```

Switch a topic to compaction, which keeps only the latest record per key. This replaces the `delete` policy, so the size and time limits above stop applying, and a compact-only topic keeps growing as the number of distinct keys grows. Use `cleanup.policy=compact,delete` only when time or size expiry fits the data contract. Warning: compaction permanently removes older records that share a key with a newer one:

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name site-a.readings --alter --add-config cleanup.policy=compact
```

Add partitions to an existing topic. This change goes in one direction only: Kafka can add partitions but never remove them:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --alter --topic site-a.readings --partitions 12
```

:::caution
Adding partitions changes which partition each key hashes to, so per-key ordering breaks at the moment you add them. Consumers that start with `auto.offset.reset=latest` can also skip records written to the new partitions before they notice them. Size partitions for the parallelism you expect in a year, plus some extra, instead of adding partitions later.
:::

Delete a topic. Deletion is allowed by default (`delete.topic.enable=true`). Warning: this deletes the topic and every record in it:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --delete --topic site-a.readings
```

## Producing and Consuming

Once a topic exists, the next job is to check that records flow through it. The console producer and consumer are the fastest way to send test records and to see what a topic holds. Since Kafka 4.2, they take message reader and formatter settings through `--reader-property` and `--formatter-property`. The older `--property` flag still works in 4.4 but prints a deprecation warning and will be removed.

Produce with an explicit key. Type `key:value` lines, then press Ctrl-C to stop:

```console
$ bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic site-a.readings --reader-property parse.key=true --reader-property key.separator=:
```

Consume with each record's key and timestamp printed beside it:

```console
$ bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --from-beginning --formatter-property print.key=true --formatter-property print.timestamp=true
```

Read only one partition, from the earliest offset still retained:

```console
$ bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic site-a.readings --partition 0 --offset earliest
```

Show the earliest offset still retained in each partition, without consuming anything:

```console
$ bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic site-a.readings --time earliest
```

Show the latest offset in each partition, which is the offset the next record will get:

```console
$ bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic site-a.readings --time latest
```

`--time` also accepts the older numeric forms `-2` (earliest) and `-1` (latest), which you will see in older runbooks. The difference between the latest and earliest offsets in a partition is roughly how many records it holds; on a compacted topic it is an upper limit.

## Consumer Groups and Lag

Each consumer group stores, per partition, the offset it has processed up to; this is the **committed offset**. **Lag** is the gap between that committed offset and the end of the log. For example, if a partition's latest offset is 1,500 and the group committed 1,200, the lag is 300 records. Lag is the number that tells you whether consumers keep up.

Describe a group. The output has one row per partition. `CURRENT-OFFSET` is the committed offset, `LOG-END-OFFSET` is the end of the log, and `LAG` is the gap between them. `CONSUMER-ID` shows which member owns the partition, or `-` when no member is running:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive
```

List every consumer group known to the cluster:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list
```

Resetting offsets only works on a group with no running members, so stop the consumers first. Preview a reset to the earliest retained record. `--dry-run` is the default; it prints the new offsets and changes nothing:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group archive --topic site-a.readings --reset-offsets --to-earliest --dry-run
```

Apply the reset. This rewinds the group, so it reprocesses every retained record:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group archive --topic site-a.readings --reset-offsets --to-earliest --execute
```

To rewind by a time period instead, as in the archiver example in [Purpose and Scope](#purpose-and-scope), use `--by-duration` with an ISO 8601 duration. `P1D` means one day before now. Preview first, then repeat with `--execute`:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group archive --topic site-a.readings --reset-offsets --by-duration P1D --dry-run
```

Alert on **lag growth per group**, not on process liveness (a check that only asks whether the process runs). A consumer process that runs but does not advance is the common failure, and a liveness check does not see it. [The Prometheus manual](/docs/prometheus/) covers turning lag into an alert.

## Access Control

The quick start lets any client read and write any topic. Access control fixes that in two steps: authentication proves who a client is, and authorization decides what it may do. Kafka authorizes with **ACLs** (access control lists): rules that allow or deny a **principal** (an authenticated identity, written `User:<name>`) an operation on a resource such as a topic or a consumer group. ACLs need an authenticated listener (SASL or mutual TLS); on the plaintext quick start listener, every client is anonymous.

Set up authentication first. It is configured on the broker's listeners. For SASL/SCRAM, the broker needs a `SASL_SSL` listener, such as the `EXTERNAL` listener on port 9094 in [Connects, Then Every Produce Times Out](#connects-then-every-produce-times-out), and `sasl.enabled.mechanisms=SCRAM-SHA-256`. [Authentication using SASL](https://kafka.apache.org/44/security/authentication-using-sasl/) gives the full broker configuration. Brokers and controllers also connect to each other, and once the authorizer is on, those connections need a principal that is a super user or holds the cluster ACLs it needs. On a plaintext listener that principal is `User:ANONYMOUS`, so secure the inter-broker and controller listeners before you enable the authorizer, or the cluster denies its own traffic.

KRaft clusters authorize with the `StandardAuthorizer`. Set it on every broker and controller, and name at least one super user that bypasses ACLs for administration:

```properties
authorizer.class.name=org.apache.kafka.metadata.authorizer.StandardAuthorizer
super.users=User:admin
```

With the authorizer on, a resource that has no ACL is reachable only by super users. Kafka keeps that closed default unless you set `allow.everyone.if.no.acl.found=true`, which the documentation advises against in production. Grant access explicitly.

The commands below connect as an administrator to the authenticated listener, `broker-01.example.com:9094` in the example configuration, and pass `--command-config admin.properties`. On the lab's unauthenticated `localhost:9092` listener, the same commands work without `--command-config`, but only because every client is anonymous there. `admin.properties` holds the administrator's security settings. For a SASL/SCRAM listener with TLS, it looks like this:

```properties
security.protocol=SASL_SSL
sasl.mechanism=SCRAM-SHA-256
sasl.jaas.config=org.apache.kafka.common.security.scram.ScramLoginModule required username="admin" password="<admin-password>";
```

When the broker certificate comes from a private certificate authority, also set `ssl.truststore.location` to a truststore that holds that authority's certificate. Keep this file readable only by the administrator, because it holds a password.

Create SCRAM credentials for an application user. Credentials apply to new connections without a broker restart:

```console
$ bin/kafka-configs.sh --bootstrap-server broker-01.example.com:9094 --command-config admin.properties --alter --add-config 'SCRAM-SHA-256=[iterations=8192,password=<app-password>]' --entity-type users --entity-name app-1
```

Credentials that brokers use to talk to each other must exist before the brokers start. Add them when you format storage, with the `--add-scram` option of `kafka-storage.sh format`, for example `--add-scram 'SCRAM-SHA-256=[name="admin",password="<admin-password>"]'`.

Grant a producer write access to a topic. `--producer` adds the Write, Describe and Create permissions a producer needs:

```console
$ bin/kafka-acls.sh --bootstrap-server broker-01.example.com:9094 --command-config admin.properties --add --allow-principal User:app-1 --producer --topic site-a.readings
```

Grant a consumer read access. A consumer needs Read on the topic **and** on its consumer group; `--consumer` with `--group` grants both:

```console
$ bin/kafka-acls.sh --bootstrap-server broker-01.example.com:9094 --command-config admin.properties --add --allow-principal User:app-2 --consumer --topic site-a.readings --group archive
```

List the ACLs on a topic:

```console
$ bin/kafka-acls.sh --bootstrap-server broker-01.example.com:9094 --command-config admin.properties --list --topic site-a.readings
```

Quote any `*` wildcard you pass to `--topic` or `--group` (`--topic '*'`), or the shell expands it before Kafka sees it.

## Quotas

Even with access control in place, one authorized client can send so fast that every other client slows down. Kafka can cap how fast each client produces or consumes. By default, clients have no quota. A client ID is the `client.id` setting each client sends; it names the application, not the user.

The quota and reassignment commands below use the lab listener. On a secured cluster, run them against the authenticated listener with `--command-config admin.properties`, as in [Access Control](#access-control). Set a byte-rate quota for one client ID:

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type clients --entity-name app-1 --alter --add-config 'producer_byte_rate=1048576,consumer_byte_rate=2097152'
```

Read the quota back:

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type clients --entity-name app-1 --describe
```

Rates are bytes per second and apply **per broker**, not across the cluster. A client that talks to three brokers can reach three times the configured rate in total. Quotas can also apply per authenticated user, or per user and client ID together. A client that goes over its quota gets no error: the broker delays its responses until the client's rate falls back under the limit.

## Move Partitions Between Brokers

When you add a broker, it holds no partitions until you move some to it. When you retire a broker, you must move its partitions away first. `kafka-reassign-partitions.sh` does both, in three steps: generate a plan, run it with a throttle, and verify it.

As with quotas, run these commands against the authenticated listener with `--command-config admin.properties` on a secured cluster. List the topics to move in a file called `topics.json`:

```json
{
  "topics": [
    { "topic": "site-a.readings" }
  ],
  "version": 1
}
```

Generate a plan that spreads those topics over brokers 1, 2 and 3. The command changes nothing, and it keeps each partition's current replica count; to raise the replication factor, edit `reassign.json` so each partition lists the new number of brokers. It prints the current assignment, which you save as a rollback file, and a proposed assignment, which you save as `reassign.json`:

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --topics-to-move-json-file topics.json --broker-list "1,2,3" --generate
```

Start the move. `--throttle` limits the copy traffic between brokers, in bytes per second, so the move does not take bandwidth from producers and consumers. 50000000 is about 50 MB per second:

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --execute --throttle 50000000
```

Check progress. Each partition reports `is completed` or `is still in progress`. Run it until every partition has completed; the run that sees them all complete also removes the throttle:

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --verify
```

If a move takes too long, see [Reassignment Looks Stuck](#reassignment-looks-stuck).

## Delivery Guarantees and Unreliable Links

With the cluster running, two design limits cause problems that no setting fixes: how far Kafka's exactly-once guarantee reaches, and how clients behave across a network link that drops.

Exactly-once processing (each record affects the result one time, even after retries) depends on commit order. For Kafka-to-Kafka processing, use a transaction that commits the output records and the consumed offsets atomically, and read the output with `isolation.level=read_committed` consumers. For a write to a database or an external API, the order of the two commits decides what a crash does. Committing the external effect before the Kafka offset permits replay after a crash, so the same record can be processed again; committing the offset first can lose the effect. Commit the effect first and make that write idempotent, which means writing it twice gives the same result as writing it once, or store the offset in the same destination transaction as the effect. Use an upsert (insert, or update if the row exists) keyed on the record, not a plain insert. [The Event-Driven Architecture manual](/docs/event_driven/) covers the transactional outbox and idempotent consumer patterns.

Producers and consumers both expect a stable path to the brokers. Across a link that drops for minutes at a time, do not point a producer at a remote cluster directly. Put a local buffer on the producer's side (a local broker, a file spool, an outbox table) and forward to the remote cluster when the link is up. [Choosing Kafka](#choosing-kafka) covers when a lighter transport at the site, bridged into Kafka at the central site, fits better.

## Failure Modes and Fixes

Each entry below starts with what you see, then the likely cause, the command that confirms it and the fix.

### Broker Will Not Start: No `meta.properties` Found

Symptom: `kafka-server-start.sh` exits at startup with ``No `meta.properties` found in <dir> (have you run `kafka-storage.sh` to format the directory?)``.

Causes, most likely first: the storage directory was never formatted; the system emptied `/tmp` at reboot and deleted the default `log.dirs` with it; or someone changed `log.dirs` to a new, empty path.

Check which directory the broker uses:

```console
$ grep '^log.dirs' config/server.properties
```

On a new single-node lab, format the directory as in the quick start. On a broker that held data, find out where the data went before formatting anything: formatting a fresh directory creates an empty broker, and on a multi-node cluster you must reuse the original cluster ID. Since 4.4, the broker must also be the same version as, or newer than, the `kafka-storage.sh` that formatted its directory.

### Connects, Then Every Produce Times Out

Symptom: a client connects to the bootstrap address, metadata comes back, and then every produce or fetch hangs or times out.

Cause: the bootstrap connection only fetches metadata. The client then connects to the address in the broker's `advertised.listeners`. The shipped configuration advertises `localhost`, which is wrong for any client not on the broker host, so the client connects to its own host and finds no broker there.

Check what the broker advertises. The quick start broker has `node.id=1`:

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type brokers --entity-name 1 --describe --all | grep advertised.listeners
```

Fix it in `server.properties`, with one listener per network the clients live on. On a combined broker and controller, keep the controller listener in both lists and name the inter-broker listener:

```properties
listeners=INTERNAL://:9092,EXTERNAL://:9094,CONTROLLER://:9093
advertised.listeners=INTERNAL://broker-01.internal.example.com:9092,EXTERNAL://broker-01.example.com:9094,CONTROLLER://broker-01.internal.example.com:9093
inter.broker.listener.name=INTERNAL
controller.listener.names=CONTROLLER
listener.security.protocol.map=INTERNAL:PLAINTEXT,EXTERNAL:SASL_SSL,CONTROLLER:PLAINTEXT
```

Restart the broker after the change. Every advertised name must resolve in DNS from the clients that use it. In the Compose lab, the same rule applies to `KAFKA_ADVERTISED_LISTENERS`.

### Producers Fail With NotEnoughReplicasException

Symptom: producers that use `acks=all` log `NotEnoughReplicasException` with the message `Messages are rejected since there are fewer in-sync replicas than required.` Producers with `acks=1` still succeed on the same topic.

Cause: the partition has fewer in-sync replicas than its `min.insync.replicas`. A broker is down, or a follower has fallen behind the leader and dropped out of the ISR. Kafka refuses the write instead of storing it on too few copies.

List the partitions below their `min.insync.replicas`:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-min-isr-partitions
```

List every partition that has lost at least one in-sync replica, which shows the problem before writes start to fail:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-replicated-partitions
```

Compare the `Replicas` and `Isr` columns: the broker IDs missing from `Isr` are the ones to check. Start the missing broker, or fix its disk or network, and the follower rejoins the ISR once it catches up. Do not lower `min.insync.replicas` or switch producers to `acks=1` to make the error go away; that trades the error for possible data loss.

### Client Gets an Authorization Error

Symptom: after you turn on the authorizer, a client fails with `TopicAuthorizationException` (`Topic authorization failed.`) or `GroupAuthorizationException` (`Group authorization failed.`).

Causes, most likely first: the client has no ACL for the topic; a consumer has Read on the topic but not on its consumer group; or the client authenticates as a different principal than the one in the ACL.

List the ACLs on the topic, and check the principal names exactly, including case:

```console
$ bin/kafka-acls.sh --bootstrap-server broker-01.example.com:9094 --command-config admin.properties --list --topic site-a.readings
```

A `GroupAuthorizationException` means the group ACL is missing. Grant it with `--consumer --group`, as in [Access Control](#access-control). If the ACLs look right, confirm which user name the client sends in its `sasl.jaas.config`, or which subject its TLS certificate carries.

### Broker Goes Offline With a Full Disk

Symptom: the broker log shows `No space left on device`, or the broker stops accepting produce requests on one or more partitions.

Cause: time-based retention does not limit disk use on its own. A topic whose rate triples fills the log directory regardless of `retention.ms`.

Find the log directory from `log.dirs` as in the first entry, then check free space on it:

```console
$ df -h <log-dir>
```

See which partitions use the space, per broker and directory. The output is JSON, with a `size` in bytes for each partition:

```console
$ bin/kafka-log-dirs.sh --bootstrap-server localhost:9092 --describe --topic-list site-a.readings
```

Set `retention.bytes` alongside `retention.ms` on every high-rate topic that uses the `delete` policy, as in [Topics and Partitions](#topics-and-partitions), and remember that it applies per partition and only approximately bounds the log. Compacted topics need their own headroom. Alert on disk use well before it is full, for example at 70 percent.

### Consumer Lag Keeps Growing

Symptom: the `LAG` column in `kafka-consumer-groups.sh --describe` rises run after run, even though the consumer processes appear to run.

Causes, most likely first: consumers process records slower than producers write them; the group has fewer consumers than partitions it could use; or some partitions show no owner because consumers crashed or stopped.

Describe the group and read three columns: `LAG` per partition, `CONSUMER-ID` (a `-` means no member owns the partition), and how many distinct consumer IDs appear:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive
```

If lag grows on every partition evenly, the consumers are too slow: add consumers up to the partition count, or make each one process faster. If lag grows on only a few partitions, a few keys carry most of the traffic, and more consumers do not help; change the key so records spread more evenly. If partitions have no owner, restart the consumers and check their logs. If lag grows and the group keeps changing members, see the next entry.

### Consumer Group Stuck Rebalancing

Symptom: throughput drops to near zero and recovers in bursts. The group's state keeps returning to `PreparingRebalance` or `CompletingRebalance`.

Cause: a consumer that takes longer than `max.poll.interval.ms` (default five minutes) between polls is removed from the group. That triggers a rebalance, and with the classic protocol every member stops while partitions are reassigned. The slow consumer rejoins and the cycle repeats.

Show the group's state. Run it a few times; a state that keeps changing confirms the cycle:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive --state
```

Show the members and their partitions. A member that disappears and returns between runs is the slow consumer:

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group archive --members --verbose
```

Fix it by processing smaller batches (`max.poll.records`), moving slow work off the poll thread, or raising `max.poll.interval.ms`. The newer consumer group protocol, defined in KIP-848 (KIP means Kafka Improvement Proposal), has been fully supported by the Java client since Kafka 4.0. It reassigns partitions in small steps on the broker instead of stopping every member. Clients still default to the classic protocol in 4.4; set `group.protocol=consumer` on the consumer to use the new one.

### Partition Count Cannot Be Lowered

Symptom: a topic has more partitions than it needs, and `kafka-topics.sh --alter` refuses to go below the current count.

Cause: Kafka has no operation to remove partitions from a topic.

There is no in-place fix. Create a new topic with the right partition count:

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic site-a.readings.v2 --partitions 6
```

Then switch producers to the new topic, let consumers finish reading the old topic until its lag is zero, and delete the old topic once nothing reads it.

### Reassignment Looks Stuck

Symptom: a partition reassignment, started as in [Move Partitions Between Brokers](#move-partitions-between-brokers), has been running far longer than expected.

Check progress. The command reports each partition as completed, failed or in progress, and removes the replication throttle once every partition has completed:

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --verify
```

If the copy fills the network between brokers, or runs very slowly because the throttle is too low, change the throttle on the running reassignment. `--additional` modifies the reassignment in progress instead of starting a new one; the value is bytes per second:

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file reassign.json --additional --execute --throttle 50000000
```

Run `--verify` again after the reassignment finishes. A throttle left in place keeps limiting replication, including the catch-up after a later broker restart.

### Metadata Changes Stall

Symptom: topic creates, configuration changes and reassignments stall or time out, while brokers keep serving produce and fetch requests.

Cause: the controller quorum has lost its leader or cannot keep one. A quorum needs a majority of its controllers (two of three, three of five) reachable to elect and keep an active controller. Without one, metadata writes stop while data traffic continues.

Check quorum status: the leader ID, its epoch (a counter that rises by one at each new election) and the voters:

```console
$ bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
```

Check how far each controller and broker lags behind the metadata log:

```console
$ bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --replication
```

If the command itself times out, or `LeaderEpoch` keeps rising between runs, controllers cannot agree on a leader. Check that each controller is running and that the controller listener port is reachable between them before you look anywhere else.

### Compose Container Restarts in a Loop

Symptom: the `apache/kafka` container from [With Docker Compose](#with-docker-compose) exits seconds after starting, and Docker keeps restarting it.

Causes: `KAFKA_CONTROLLER_QUORUM_VOTERS` names a node ID, host name or port that does not match `KAFKA_NODE_ID`, the service's `hostname`, or the `CONTROLLER` port in `KAFKA_LISTENERS`, so the controller quorum can never form. A data volume formatted under an old `CLUSTER_ID` causes the same failure.

Read the broker's own error, which names the mismatch:

```console
$ docker compose logs kafka
```

Fix the voter entry so that it matches. In the file above, `1@kafka:9093` means node 1, host `kafka`, port 9093. If the data is disposable, start over with an empty volume. Warning: this command deletes the named volume and every topic in it:

```console
$ docker compose down -v
```

## Choosing Kafka

Kafka is one of several messaging systems this library covers, and the choice depends on where it runs and what you need from it. Choose Kafka at a central or regional site with the power, disk and staff to operate it, when you need the stored log itself: archive, audit, reprocessing, change data capture (streaming every change from a database as records), stream processing, or many independent consumer groups reading the same data at their own pace. Redpanda is an alternative that speaks the Kafka wire protocol without a JVM (Java Virtual Machine). At a small or disconnected site, decide by four criteria: the memory and disk the site can give a broker, how long the link stays down, whether the site itself needs to replay stored data, and the operational budget for running a cluster there. When the site has little storage, no local replay need and no staff to run brokers, a lighter transport such as [MQTT](/docs/mqtt/), [Zenoh](/docs/zenoh/) or [NATS with JetStream](/docs/nats/) can carry the data to the hub (the central site that runs the Kafka cluster), bridged into Kafka there, with a local buffer sized for the longest outage as [Delivery Guarantees and Unreliable Links](#delivery-guarantees-and-unreliable-links) describes. [The Event-Driven Architecture manual](/docs/event_driven/) compares the options side by side.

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
| Rewind one day (group stopped) | `kafka-consumer-groups.sh --bootstrap-server <host:port> --group <group> --topic <name> --reset-offsets --by-duration P1D --execute` |
| Group state | `kafka-consumer-groups.sh --bootstrap-server <host:port> --describe --group <group> --state` |
| Create a SCRAM user | `kafka-configs.sh --bootstrap-server <host:port> --command-config <file> --alter --add-config 'SCRAM-SHA-256=[iterations=8192,password=<password>]' --entity-type users --entity-name <user>` |
| Grant a producer | `kafka-acls.sh --bootstrap-server <host:port> --command-config <file> --add --allow-principal User:<name> --producer --topic <name>` |
| Grant a consumer | `kafka-acls.sh --bootstrap-server <host:port> --command-config <file> --add --allow-principal User:<name> --consumer --topic <name> --group <group>` |
| Set a client quota | `kafka-configs.sh --bootstrap-server <host:port> --entity-type clients --entity-name <id> --alter --add-config 'producer_byte_rate=<n>'` |
| Disk use per partition | `kafka-log-dirs.sh --bootstrap-server <host:port> --describe --topic-list <name>` |
| Partitions below `min.insync.replicas` | `kafka-topics.sh --bootstrap-server <host:port> --describe --under-min-isr-partitions` |
| Under-replicated partitions | `kafka-topics.sh --bootstrap-server <host:port> --describe --under-replicated-partitions` |
| Plan a reassignment | `kafka-reassign-partitions.sh --bootstrap-server <host:port> --topics-to-move-json-file <file> --broker-list "<ids>" --generate` |
| Start a reassignment | `kafka-reassign-partitions.sh --bootstrap-server <host:port> --reassignment-json-file <file> --execute --throttle <bytes-per-second>` |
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
| `cleanup.policy` | `delete` | Topic |
| `min.insync.replicas` | 1 | Topic or broker |
| `max.poll.interval.ms` | 300000 (5 minutes) | Consumer |
| `group.protocol` | `classic` | Consumer |
| `acks` | `all` | Producer |
| `enable.idempotence` | `true` | Producer |
| `delete.topic.enable` | `true` | Broker |

## Sources

- [Apache Kafka downloads](https://kafka.apache.org/community/downloads/): the 4.4.0 release, its 22 October 2026 date, container image names and signature files.
- [Kafka 4.4 quickstart](https://kafka.apache.org/44/getting-started/quickstart/): the Java 17 requirement and the KRaft format and start commands.
- [Kafka 4.4 upgrade notes](https://kafka.apache.org/44/getting-started/upgrade/): ZooKeeper removal, the storage-format compatibility rule and other 4.4 changes.
- [Basic Kafka operations](https://kafka.apache.org/44/operations/basic-kafka-operations/): topic, consumer group, reassignment, throttle and quota commands.
- [Consumer rebalance protocol](https://kafka.apache.org/44/operations/consumer-rebalance-protocol/): KIP-848 status and the `group.protocol` setting.
- [KRaft operations](https://kafka.apache.org/44/operations/kraft/): standalone formatting and `kafka-metadata-quorum.sh`.
- [Authentication using SASL](https://kafka.apache.org/44/security/authentication-using-sasl/): SCRAM client properties, creating SCRAM credentials with `kafka-configs.sh`, and `--add-scram` at format time.
- [Authorization and ACLs](https://kafka.apache.org/44/security/authorization-and-acls/): `StandardAuthorizer`, super users, the closed default and the `--producer` and `--consumer` options.
- [Topic configuration reference](https://kafka.apache.org/44/configuration/topic-configs/): `retention.bytes` per-partition behavior and retention defaults.
- [Consumer configuration reference](https://kafka.apache.org/44/configuration/consumer-configs/): `max.poll.interval.ms` and `group.protocol` defaults.
- [Kafka source at tag 4.4.0](https://github.com/apache/kafka/tree/4.4.0/tools/src/main/java/org/apache/kafka/tools): console producer and consumer options, including the `--property` deprecation, and `kafka-get-offsets.sh` time specifiers.
- [`apache/kafka` on Docker Hub](https://hub.docker.com/r/apache/kafka): the official image, its tags, and the `KAFKA_`-prefixed environment variables for KRaft mode.
- [Kafka Docker image examples](https://github.com/apache/kafka/tree/trunk/docker/examples): the project's own single-node KRaft Compose file, the source for the environment variables this manual uses.
- [`strimzi-kafka-operator` on Artifact Hub](https://artifacthub.io/packages/helm/strimzi/strimzi-kafka-operator): the Strimzi Helm chart, its version and its OCI install reference.
- [Strimzi downloads](https://strimzi.io/downloads/): the current release, its supported Kafka versions, and the plain manifest installation bundle.
- [Strimzi deploying guide](https://strimzi.io/docs/operators/latest/deploying): the `KafkaNodePool` and `Kafka` custom resource fields, and KRaft deployment in Strimzi.

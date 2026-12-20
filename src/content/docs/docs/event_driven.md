---
title: "Event-Driven Architecture Field Manual"
description: "Queues, pub/sub, logs and key-value watches; delivery guarantees and idempotent consumers; event contracts; the outbox, CDC, event sourcing and saga patterns; choosing a transport; and running brokers on Kubernetes or a single node."
sidebar:
  label: "Event-Driven Architecture"
  order: 96
---

Download the [Event-Driven Architecture PDF](/field-manuals/event_driven.pdf) for offline use, the [EPUB](/field-manuals/epub/event_driven.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#event-driven-architecture-field-manual).

## About This Manual

This manual covers the ideas that apply to every broker: the four messaging models, delivery guarantees and idempotent consumers, event contracts, the patterns that keep an event-driven system correct, how to choose a transport, and how to run brokers on Kubernetes or on a single node. It is for an engineer who designs or operates a system where services exchange events. It helps you choose and operate a transport; the individual broker manuals own installation and product-specific detail. You need a working idea of TCP and DNS, which [the Networking manual](/docs/networking/) covers. Read [the Kubernetes manual](/docs/kubernetes/) before the cluster examples.

This is a concept manual with no single version. The transport comparison and the operator details were checked on 2026-12-09 against each project's own release notes and documentation. Releases current on that date: Zenoh 1.10.2, Mosquitto 2.1.4, EMQX Enterprise 6.3.3, Apache Kafka 4.4.0, Redpanda 26.3.2, NATS Server 2.15.3 with NATS CLI 0.5.2, RabbitMQ 4.4.1, Apache Pulsar 5.0.1, the Strimzi Kafka operator 1.3.1, KEDA 2.21.1, the CloudEvents specification 1.0.2 and the AsyncAPI specification 3.1.0.

:::note[Related manuals and common jobs]
[The Kafka manual](/docs/kafka/), [the NATS manual](/docs/nats/), [the MQTT manual](/docs/mqtt/) and [the Zenoh manual](/docs/zenoh/) own their systems, and [the CloudEvents manual](/docs/cloudevents/) owns the event envelope specification. To pick a broker, go to [Choosing a Transport](#choosing-a-transport). When a database change must publish an event, see [Transactional Outbox](#transactional-outbox); when an event is processed twice, [Idempotent Consumers](#idempotent-consumers); when messages are late, missing, duplicated or out of order, [Failure Modes and Fixes](#failure-modes-and-fixes).
:::

## Purpose and Scope

An **event** is a record that something happened: an order was placed, a sensor crossed a threshold, a file finished uploading. In an event-driven system, the service where it happened (the **producer**) publishes the event, and every service that cares (each a **consumer**) receives it and decides what to do. A **broker** is the server in between. It accepts events from producers and delivers them to consumers. Producers and consumers name a **topic** (also called a subject, key or channel) instead of naming each other.

A concrete example: an order service publishes `order.placed`. Billing charges the card, shipping books a courier and analytics updates a dashboard, each from its own subscription. To add a fraud check later, you add a consumer. You do not change the order service. The figure shows this example.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/event_driven-light.svg" alt="One event in an event-driven system. 1: the order service, the producer, publishes the event order.placed to the broker. The broker stores it under the topic order.placed. 2: the broker delivers a copy to every subscription on that topic: billing charges the card, shipping books a courier and analytics updates a dashboard. A fraud check is added later by subscribing to the same topic. The order service names only the topic. It never calls a consumer and does not know which consumers exist, so adding the fraud check changes nothing in the order service." width="760" height="439" loading="lazy" />
  <img class="fig-d" src="/diagrams/event_driven-dark.svg" alt="" aria-hidden="true" width="760" height="439" loading="lazy" />
  <figcaption>The order service publishes once and has no line to any consumer. Each consumer gets its own copy from the broker, so the fraud check joins without a change to the producer.</figcaption>
</figure>

This design gives you three benefits. Producers and consumers do not depend on each other (decoupling). One event reaches many consumers (fan-out). A slow or stopped consumer does not stop the producer. It also has three costs: a stateful broker to operate, a message ordering problem, and a failure where nothing reports an error and nothing arrives.

The table compares events with request/response, where one service calls another and waits for the answer, as in an HTTP API call.

| | Request/response | Events |
| --- | --- | --- |
| Coupling | Caller knows the callee, its address and its API | Producer knows a topic; consumers are unknown to it |
| Timing | Both sides must be up at the same moment | A consumer may be down, slow or not yet written |
| Failure signal | Loud and local: timeout, 5xx, connection refused | Often silent: published, delivered nowhere |
| Fan-out | n calls, n failure modes, written by the caller | Handled by the broker |
| Answer | You get one | You get none unless you build a reply path |
| Debugging | `curl`, `tcpdump`, a stack trace | Broker metrics and per-topic counters you built yourself |

Use request/response when the caller needs an answer to continue: a query, a validation, or a command that must be accepted or refused now. A **command** asks a service to do something and can be refused; an event reports something that already happened. Use events when the producer should not care who is listening, when consumers come and go, when a slow consumer must not stall the producer, or when one fact feeds several independent jobs. Most real systems use both: commands come in as requests, and the results go out as events.

## The Four Messaging Models

Every broker implements one or more of four messaging models. The model decides what a consumer can get back after the fact: one copy of a message, only live messages, full history, or the latest value. Pick the model first and the product second.

### Queue: Point to Point, Competing Consumers

Each message goes to exactly one consumer in a group, and the broker removes it once that consumer **acknowledges** it (confirms it was processed). This is work distribution, not broadcast. RabbitMQ classic and quorum queues, NATS JetStream (the persistence layer built into the NATS server) with work-queue retention, and Amazon SQS (Simple Queue Service) all implement it.

Use a queue for jobs and tasks, where doing the work twice is the failure you want to avoid. The limits: you cannot replay a message once it is acknowledged, and a **poison message** (one that fails every time it is processed) is retried forever unless you configure a **dead-letter queue**, a separate queue where the broker parks messages that failed too many times.

### Pub/Sub: Fan-Out, Usually Not Stored

In publish/subscribe (pub/sub), the transport routes each publication to every matching subscription. In a volatile configuration, only subscribers connected at that moment receive it, and a subscriber that is not connected misses it. Core NATS (the NATS server without JetStream) and Redis pub/sub always work this way. MQTT at QoS 0 (Quality of Service level 0, sent once with no acknowledgment) without retained messages or persistent sessions, Zenoh without storages, and DDS (Data Distribution Service, the publish/subscribe standard that ROS 2 robotics software uses) with volatile durability work this way too.

Use pub/sub for live telemetry and position updates, where the newest value replaces the old one. The limits of a volatile configuration: a subscriber that joins late sees nothing until the next publish, and a disconnected subscriber loses every message sent while it was away. Retained values, persistent sessions and durability settings can serve late or reconnecting subscribers, and each has its own retention limits.

### Log: Append-Only, Consumer-Tracked Offsets

Messages append to a durable, ordered log. A topic is split into **partitions**, each an ordered log of its own, so several brokers and consumers can share the load. Each consumer tracks its own position in each partition (its **offset**) and can rewind to read again. A **consumer group** is a set of consumer processes that share one subscription. Kafka consumer groups assign each partition to one member of the group at a time. Other systems use different sharing and acknowledgment models; a Pulsar Shared subscription, for example, distributes individual messages among its consumers. Choose the subscription model as well as the storage model. Kafka, Redpanda, Pulsar, NATS JetStream with limits retention, and Redis Streams implement this model.

Use a log for replay, audit, rebuilding derived state, and feeding several independent pipelines that read at different speeds. The limits: order holds only within one partition, retention uses disk that you must size and watch, and a log broker needs more memory and disk than one small machine usually has.

### Key-Value With Watch: Latest State, Change Notification

The store holds the current value for each key and pushes each change to every client that watches the key. etcd, NATS KV, Consul and Zenoh storages all do this. MQTT retained messages are a minimal form of it: the broker keeps one stored message per topic and sends it to each new subscriber.

Use key-value with watch for configuration, desired state, presence, and "what is the current value of this." The limit: watch semantics vary. etcd delivers every change in order, as long as the revision a watcher resumes from is still in its retained history; a watcher that falls behind compaction must read the current state again and start a new watch. Other systems keep only the current value, as MQTT retained messages do, or coalesce rapid updates. Latest value is correct for state and wrong for an audit trail, so check the watch API you choose before you use it as a change log.

:::tip[Pick by the question the consumer asks]
"Do this once" is a queue. "Tell me as it happens" is pub/sub. "Show me everything since Tuesday" is a log. "What is it right now" is key-value with watch. A design that needs two of these usually needs two mechanisms, not one mechanism forced to do both jobs.
:::

## Delivery Guarantees

Once you know the model, the next question is what happens to a message when something fails between producer and consumer. A **delivery guarantee** states how many times a message can arrive. Every transport offers some mix of the three below, and each guarantee holds across only one **hop** (one connection, such as producer to broker or broker to consumer) unless you build more.

**At most once.** The sender sends once and does not retry. It is fast, can lose messages, and never duplicates them. It is correct for high-rate telemetry where the next sample replaces a lost one.

**At least once.** The sender retries until it gets an acknowledgment. Nothing is lost across the hop, but every retry can produce a duplicate. This is the realistic default for any data you cannot afford to lose.

**Exactly once.** Exists only inside a boundary that one system controls end to end. An example is a Kafka transaction, which reads from one Kafka topic and writes to another as one atomic step. As soon as a side effect leaves that boundary (a database write, an HTTP call, a message to a different system), you are back to at least once, and you need idempotent consumers.

### Idempotent Consumers

A consumer is **idempotent** when processing the same event twice has the same effect as processing it once. Design for at least once delivery and make every consumer idempotent. Then a duplicate does no harm.

1. Give each event a stable, unique ID at the source, and keep the same ID on every retry.
2. In the consumer, record each processed ID in the same database transaction as the side effect. When a duplicate arrives, the consumer finds its ID already recorded and skips it.
3. Where the side effect is naturally idempotent (an upsert on an order ID, setting a status) and every repeated side effect is safe, you may not need the ID table. For state updates, also reject stale entity versions, so a delayed duplicate cannot overwrite a newer status; an upsert key alone does not give that protection. [Events Arrive Out of Order](#events-arrive-out-of-order) shows the version check.
4. Pass the ID to every downstream call that accepts an idempotency key, such as a payment API.

For example, a `processed_events` table with the event ID as its primary key works for step 2. The consumer inserts the ID and applies the change in one transaction. A duplicate fails the insert, the transaction rolls back, and the consumer acknowledges the message and moves on.

Brokers have their own duplicate controls. Kafka's **idempotent producer** numbers each record so the broker discards a retried copy. JetStream's **duplicate window** is a period during which the server drops a second message with the same message ID. MQTT QoS 2 delivers each message exactly once between two parties. Each broker manual covers its own control, and each of these protects one hop. Your consumer still needs its own check.

### Ordering and Freshness

Two more properties matter as much as the delivery guarantee:

- **Ordering.** A single global order across all events is rarely needed and does not scale. Order per entity (per device, per account, per order) usually is needed. Partition or key every event by its entity ID, so every event for one entity lands in one ordered partition.
- **Freshness versus completeness.** A ledger needs every event. A live dashboard needs the newest event and nothing old. After a reconnect, a replayed backlog of old state can show a situation that had already changed before the data arrived. Decide this for each stream, and set retention, time-to-live and replay policy to match.

## Event Contracts

An event lives longer than the code that produced it. Consumers you have never met read it, and a log may replay it years later. The event's shape is therefore a contract, and it needs the same care as an API.

**CloudEvents** is a specification from the CNCF (Cloud Native Computing Foundation) for the envelope around an event, with bindings for HTTP, Kafka, MQTT, AMQP (Advanced Message Queuing Protocol, the protocol RabbitMQ speaks) and NATS. Every CloudEvent carries four required attributes: `id`, `source` (who produced it), `specversion` (`1.0`) and `type` (what happened). The specification requires that `source` plus `id` be unique for each distinct event, and it allows consumers to treat two events with the same pair as duplicates. That makes the pair a ready-made idempotency key. [The CloudEvents manual](/docs/cloudevents/) covers the full specification.

```json
{
  "specversion": "1.0",
  "id": "4f6c1a2e-7b1d-4c11-9d0e-5a3b2c1d0e9f",
  "source": "/orders/service",
  "type": "com.example.order.placed",
  "time": "2026-12-09T10:15:00Z",
  "datacontenttype": "application/json",
  "data": { "orderId": "A-1001", "total": "42.00" }
}
```

**AsyncAPI** does for event-driven interfaces what OpenAPI does for HTTP: it is a machine-readable document that lists the channels, the operations on them and the message schemas. Version 3.1.0 is current. Keep the document in the producer's repository, and generate documentation or contract tests from it.

These rules keep a contract change from breaking consumers:

- Change schemas only by adding: add optional fields, and never rename or remove a field in place.
- Make consumers ignore fields they do not know.
- For a breaking change, publish a new event type or version beside the old one. Retire the old one only after every consumer has moved.
- Keep events small and factual. A consumer that needs more detail fetches it from the service that owns the data.

## Patterns That Keep Events Correct

The models and guarantees describe what the broker does. These patterns describe what your services do around the broker, so the system stays correct when a process crashes in the middle of a task.

### Transactional Outbox

**Problem.** Your service must update its database and publish an event. Doing both atomically needs a distributed transaction, which you do not have. If you write and then publish, a crash between the two loses the event. If you publish and then write, a crash announces a change that never happened.

**Pattern.** In the same local transaction as the state change, insert the event into an `outbox` table. A separate relay process reads the outbox, publishes each row, and marks the row as sent. The relay delivers at least once, so consumers deduplicate on the event ID.

The outbox is also a durable local queue. If the network path to the broker is down, events wait in the table, and the relay sends them when the broker is reachable again.

### Change Data Capture

**Problem.** You need events from a system whose code you cannot change, or you want the outbox pattern without writing a relay yourself.

**Pattern.** **Change data capture** (CDC) reads the database's own replication log (PostgreSQL logical decoding, the MySQL binlog) and turns row changes into events. Debezium is a widely used open source CDC platform. Its outbox event router reads an outbox table and routes each row to a topic, so you can combine the two patterns.

The risk: on PostgreSQL, a stopped CDC consumer leaves its **replication slot** (the server's bookmark for that consumer) in place. The slot keeps write-ahead log (WAL, the database's record of every change) on disk until the volume fills. Treat slot lag as a disk alarm. Set `max_slot_wal_keep_size` to bound the WAL a slot can hold. PostgreSQL applies the limit at checkpoints, so leave headroom for WAL written between checkpoints and for anything else on the volume, and alert on disk space and slot progress as well. The limit has a cost: once PostgreSQL removes WAL that the slot still needs, CDC cannot resume from its old position, and you follow the connector's resnapshot or recovery procedure. [The Databases manual](/docs/databases/#check-replication-lag-and-slots) covers replication slots on PostgreSQL.

### Event Sourcing

**Problem.** You need full history, an audit trail, and the ability to rebuild state as of any point in time.

**Pattern.** The event log is the source of truth. Current state is a **projection**: a view computed by applying the events in order. A **snapshot** saves a projection at one point, so a rebuild starts from the snapshot instead of from the first event.

The costs: you must evolve the schema of events that are years old, separate projections can drift apart, and teams are tempted to query the log as if it were a database. Use event sourcing where the history itself is the product, such as a ledger or a chain of custody, not as a default.

### Sagas

**Problem.** A business operation spans several services, each with its own database, and no distributed transaction spans them.

**Pattern.** A **saga** is a sequence of local transactions. Each step publishes an event that triggers the next step. Decide for each step how it recovers from a failure, and find the point where the operation becomes irreversible (the **pivot**, such as shipping the goods). Steps before the pivot need a **compensating action**: a new business action that offsets the step, such as a refund. A compensation does not necessarily restore the original state. Steps after the pivot cannot be undone, so make them idempotent and retry them, or send them to manual recovery. There are two ways to run a saga. In **choreography**, each service reacts to the previous event, with no coordinator. In **orchestration**, a coordinator service sends each command and records the saga's current step.

Prefer orchestration. With choreography, the flow exists only as the sum of every service's subscriptions, so during an incident no single place shows where a saga stopped.

### Dead Letters, Claim Checks and Store and Forward

These smaller patterns appear in almost every event-driven system:

- **Dead-letter queue.** After a set number of failed attempts, park the message with its error so the rest of the stream keeps moving. Alert on dead-letter queue depth.
- **Idempotency key.** The event ID, carried from end to end and checked before every side effect.
- **Claim check.** Put a large payload in object storage and publish a reference to it. Brokers are built for small messages. [The Object Storage manual](/docs/object_storage/) covers the storage side.
- **Store and forward.** Write each event to local storage first, and forward it when the link returns. This is the outbox pattern applied to any producer.

:::danger[Designs that fail in production]
- **Events used as remote procedure calls.** Publishing a command and waiting for its completion event is request/response with worse failure behavior. If you need the answer now, call the service directly.
- **The silent publish.** A publish call that returns success locally does not prove that any consumer processed the event. A dead session, a policy denial or an unroutable message can arrive nowhere. Check protocol acknowledgments, authorization errors and unroutable-message notifications where the transport offers them, and build expected-versus-actual counters per topic, at the subscriber, before you depend on the transport.
- **Unbounded queues.** A buffer with no limit fails later instead of now: the disk fills, the process is killed for using too much memory, or a large backlog replays old data for an hour. Give every queue a size or age limit and an explicit drop policy.
- **Large events that tie every consumer to one schema.** Every consumer breaks when the producer changes a field. Publish versioned, minimal events, as in [Event Contracts](#event-contracts).
- **A shared database behind the events.** Two services that exchange events and also read each other's tables depend on each other twice. Use one or the other.
- **Global ordering assumptions.** A consumer that assumes event B always follows event A across partitions or topics fails under load, retries and reconnects.
- **The broker in the data capture path.** If a broker outage stops data capture, the broker has become part of your data source. Read the data, write it to a local queue, and let a separate task own the broker connection. A broker outage then delays data instead of losing it.
:::

## Choosing a Transport

With the model and patterns settled, choose the system that implements them. This section compares eight systems that cover most requirements. Their feature lists overlap, but they differ a great deal in operation: what they keep when a consumer is gone, how much hardware they need, and how many stateful parts you must keep running.

| System | Model | Delivery | Replay | Footprint | Ops weight |
| --- | --- | --- | --- | --- | --- |
| **Zenoh** | Pub/sub, query, storage; peer, client or routed | Best effort or reliable per hop; nothing stored by default | Latest value via storages; history via the InfluxDB backend or a publisher-side cache | Small router binary; `zenoh-pico` runs on microcontrollers | Low to medium |
| **MQTT** (Mosquitto, EMQX) | Pub/sub through a broker, retained last value | QoS 0, 1, 2 per hop; persistent sessions | Retained message only (last value per topic) | Mosquitto: one small process. EMQX: a cluster | Low (Mosquitto) to medium (EMQX) |
| **Kafka** (and Redpanda) | Partitioned durable log | At least once; exactly once inside a Kafka transaction | Full, by offset or time, within retention | Heavy: JVM, disks, three brokers for real durability. Redpanda: no JVM | High |
| **NATS** (Core and JetStream) | Core: pub/sub, request/reply. JetStream: streams, KV, object store | Core: at most once. JetStream: at least once, duplicate window | JetStream: full, by sequence or time | Small: one Go binary | Low to medium |
| **RabbitMQ** | Queues and exchanges; streams since 3.9 | At least once with publisher confirms and acks | Streams only; queues delete on ack | Medium: Erlang VM; quorum queues want three nodes | Medium |
| **Pulsar** | Log plus queue semantics, tiered storage | At least once; effectively once with deduplication | Full, with tiered offload to object storage | Heavy: brokers, BookKeeper, a metadata store | Very high |
| **DDS** (including ROS 2) | Data-centric pub/sub with typed topics and QoS | Best effort or reliable; durability QoS for late joiners | Transient-local durability for recent history | Small per node; no broker | Medium |
| **Redis Streams** | Append-only log with consumer groups | At least once with explicit `XACK` | Full, within `MAXLEN` trimming | Small if Redis is already there | Low, until memory or persistence limits are reached |

Terms in the table: JVM is the Java virtual machine that Kafka runs on. An **exchange** is RabbitMQ's routing object, which copies each message into the queues bound to it. A **persistent session** is MQTT's way to keep a disconnected client's subscriptions and its queued QoS 1 and 2 messages until it reconnects. **Publisher confirms** are RabbitMQ's acknowledgment from broker to producer. **Quorum queues** are RabbitMQ's replicated queue type. BookKeeper is the storage service under Pulsar. **Tiered storage** moves older log segments to object storage. **Transient-local durability** is a DDS setting that keeps recent samples for subscribers that join late. `XACK` acknowledges a Redis Streams entry, and `MAXLEN` caps a stream's length.

How to read the columns: replay decides most choices. If an offline consumer must see what it missed, you need a log, or a storage layer beside a pub/sub transport. Footprint and ops weight are costs you pay every week, not only at install time. Count the stateful tiers you will run.

### Messaging Transport Selection by Use Case

**Zenoh** when the data is live telemetry over unreliable links, nodes should talk directly on a LAN and through routers across a WAN, and you want one transport from a small device to a datacenter. Add storage only where replay is required. See [the Zenoh manual](/docs/zenoh/).

**MQTT** when you have many small devices, a hub-and-spoke layout, and devices or tools that already speak MQTT. Use Mosquitto for one site, and EMQX when you need clustering and a management interface. See [the MQTT manual](/docs/mqtt/).

**Kafka** when the log itself is the product: audit, replay, many independent pipelines at different speeds, stream processing, and CDC from databases. Use Redpanda when you want Kafka's wire protocol without a JVM. See [the Kafka manual](/docs/kafka/).

**NATS** when you want one small binary that does pub/sub, request/reply, durable streams and key-value, and disconnected sites must catch up when the link returns. It fits a hub with many edge sites well. See [the NATS manual](/docs/nats/).

**RabbitMQ** for task queues with flexible routing, per-message acknowledgment, dead-lettering and priorities. Use quorum queues for replicated data; RabbitMQ 4.0 removed classic queue mirroring.

**Pulsar** for multi-tenant, geo-replicated logs at large scale with tiered storage, when you have a team to run it.

**DDS** inside a robotics or vehicle system on one LAN, with typed data and strict QoS needs. Bridge it to other networks with a different transport; do not extend DDS multicast discovery across a WAN.

**Redis Streams** when Redis is already in the stack, volume is modest, and you want a log without adding a system. Use it for convenience, not as the main event backbone of a platform.

:::caution[What a successful publish does not prove]
A successful local publish call does not prove that the intended consumer processed the event. Where the transport supports them, read protocol acknowledgments, authorization errors and unroutable-message notifications: MQTT 5 acknowledgment reason codes can report an authorization failure or no matching subscribers, and RabbitMQ returns an unroutable message that was published as mandatory. Then monitor consumer progress or application acknowledgments. Per-topic expected-versus-actual counters at the consumer side catch what those signals miss.
:::

### Choose in Five Questions

Answer the first four questions in order, and stop at the first "yes." Then make the check in step 5 before you commit to the answer.

1. Does a consumer need history from a time when it was not connected? Yes: a log (Kafka, Redpanda, JetStream, Pulsar, Redis Streams). No: continue.
2. Must each message be processed by exactly one of several workers? Yes: a queue (RabbitMQ, JetStream work queue). No: continue.
3. Does it need to run on small hardware over unreliable links? Yes: Zenoh, MQTT, or NATS with leaf nodes (a NATS server at a remote site that connects to a hub and keeps serving local clients while the link is down). No: continue.
4. Is it a typed robotics or vehicle bus on one LAN? Yes: DDS. No: NATS or MQTT, whichever your devices already speak.
5. Before you commit, count the stateful tiers you will operate, and confirm that someone on the team can debug each one with the network down.

## Run Brokers on Kubernetes

Once you have chosen a transport, you deploy it. Brokers need storage that survives a restart, and their clients depend on stable network addresses, so choose storage and addressing to match the broker. A Deployment can mount a PersistentVolumeClaim and sit behind a stable Service, which suits a single broker such as Mosquitto. A replicated broker that needs a distinct identity and volume for each member usually needs a StatefulSet, or an operator that manages one. You also need a plan for how clients outside the cluster reach each broker; without one, clients follow a broker's internal address, which changes when Kubernetes reschedules it.

### Manage Each Broker With Its Operator

An **operator** is a controller that runs inside the cluster and manages a broker from custom resources. It handles the upgrades, certificates and scaling you would otherwise script yourself. It is useful automation, not a prerequisite for every broker.

| System | Operator or chart | What it manages |
| --- | --- | --- |
| Kafka | Strimzi (CNCF) | `Kafka`, `KafkaNodePool`, `KafkaTopic`, `KafkaUser`, Connect, MirrorMaker 2 |
| Redpanda | Redpanda Operator or Helm chart | Clusters, topics, users |
| NATS | Official Helm chart plus NACK (NATS Controllers for Kubernetes) | Server StatefulSet; `Stream`, `Consumer` and `KeyValue` resources |
| RabbitMQ | Cluster Operator plus Messaging Topology Operator | `RabbitmqCluster`; queues, exchanges, bindings, users, policies |
| MQTT | EMQX Operator for EMQX; a plain Deployment for Mosquitto | EMQX clusters |
| Pulsar | Apache Pulsar Helm chart | Brokers, BookKeeper, metadata store, proxy |
| Zenoh | No official operator; a Deployment or StatefulSet with a ConfigMap | Routers |
| Redis Streams | Your existing Redis operator or chart | Redis |

After you install an operator, check that it reconciles your resources. These two examples use Strimzi in a `messaging` namespace.

List the Kafka clusters Strimzi manages and their readiness:

```console
$ kubectl get kafka -n messaging
```

Describe a topic the operator reconciles, including its status conditions:

```console
$ kubectl describe kafkatopic <topic> -n messaging
```

Whatever the system, apply these four rules:

- In a disconnected environment, pin chart and image versions by digest.
- Set PodDisruptionBudgets (limits on how many pods a voluntary disruption, such as a node drain, may stop at once) so a drain never takes a broker cluster below quorum.
- Use storage you have tested with a node loss.
- Spread replicas across nodes with topology spread constraints.

### Reach Brokers From Outside the Cluster

Inside the cluster, clients reach brokers by Service DNS name, and connections work. Problems start when producers live outside the cluster: edge nodes, devices on a site LAN, or another organization's network.

Partitioned logs advertise an address for each broker. A Kafka or Redpanda client first connects to one **bootstrap** address. It receives metadata that lists each broker's **advertised address**, and then it connects directly to the broker that owns each partition. Every broker needs an address that the client can reach, so one load balancer in front of the cluster is not enough. On bare metal there is a second problem: a Service of type `LoadBalancer` stays `Pending` until something in the cluster implements load balancers. [The Kafka manual](/docs/kafka/#connects-then-every-produce-times-out) shows how to read what a broker advertises.

Try these options in this order:

- **MetalLB (or kube-vip) plus one LoadBalancer Service per broker.** MetalLB is a load-balancer implementation for bare-metal clusters. It hands out addresses from a pool on the site LAN, or announces them over BGP (Border Gateway Protocol, the protocol routers use to learn routes). Strimzi's `type: loadbalancer` listener creates one Service per broker plus a bootstrap Service. This is the simplest option on bare metal.
- **NodePort listeners.** Strimzi's `type: nodeport` listener advertises each broker as a node address plus a port. It works without MetalLB. When a broker pod moves to another node, clients follow the new metadata, so your firewall must allow every node and every port. When a node's default address is not the one clients can reach, set the address with `advertisedHost` entries under the listener's `configuration.brokers`, or with an `advertisedHostTemplate`.
- **Gateway API with TLS passthrough.** Gateway API is the newer Kubernetes routing API. A TLSRoute routes an encrypted connection by the server name the client requests, without decrypting it. Strimzi's `type: tlsroute` listener creates a TLSRoute for each broker. It needs a Gateway API implementation that supports TLSRoute. Strimzi's older `type: ingress` listener is deprecated, because the Ingress NGINX controller it depends on was archived in March 2026.
- **Single-address protocols need less.** MQTT, NATS, RabbitMQ and Zenoh clients can connect to any node, and the cluster routes internally, so one LoadBalancer Service is enough. Only partitioned logs need an address for each broker.

If a client outside the cluster connects and then every produce times out, the cause is almost always an advertised address the client cannot reach. [Clients Outside the Cluster Connect, Then Every Produce Times Out](#clients-outside-the-cluster-connect-then-every-produce-times-out) gives the checks.

### Scale Consumers on Backlog With KEDA

When one consumer cannot keep up, you add replicas. CPU alone is the wrong signal for a consumer: a consumer that falls behind is often idle on CPU while its backlog grows. The Horizontal Pod Autoscaler (HPA) supports custom and external metrics as well as CPU and memory, but it needs a metrics adapter to read a broker's backlog. **KEDA** (Kubernetes Event-Driven Autoscaling) supplies that integration and broker-specific scalers, so you scale on the backlog itself: Kafka consumer group lag, NATS JetStream pending messages, RabbitMQ queue length, Redis Streams pending entries and Pulsar backlog, among others. KEDA creates and drives an HPA for you. [The KEDA manual](/docs/keda/) covers installation and tuning in depth.

A `ScaledObject` is the KEDA resource that names the workload to scale and the trigger to scale on. This one scales the `order-archiver` Deployment on Kafka lag. With `lagThreshold: "500"`, KEDA aims for about 500 messages of lag per replica:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: order-archiver
  namespace: messaging
spec:
  scaleTargetRef:
    name: order-archiver
  minReplicaCount: 1
  maxReplicaCount: 6
  triggers:
    - type: kafka
      metadata:
        bootstrapServers: example-kafka-bootstrap.messaging.svc:9092
        consumerGroup: archive
        topic: orders.events
        lagThreshold: "500"
```

Apply it:

```console
$ kubectl apply -f scaledobject.yaml
```

Read the HPA that KEDA creates. Its `TARGETS` column shows the current lag per replica against the target:

```console
$ kubectl get hpa -n messaging
```

These rules keep scaling stable:

- **Partitions limit useful replicas.** On a six-partition topic, a seventh consumer gets no partition and sits idle. KEDA's Kafka scaler stops at the partition count unless you set `allowIdleConsumers`. Leave it unset.
- **Scaling triggers rebalances.** A **rebalance** is the broker reassigning partitions among the members of a consumer group, and every scale event causes one. Set a scale-down stabilization window under `advanced.horizontalPodAutoscalerConfig.behavior` and a modest `maxReplicaCount`. Otherwise the autoscaler and the rebalances can push the replica count up and down repeatedly.
- **Scale to zero only for batch work.** For a live stream, `minReplicaCount: 1` avoids a cold start on the first message after a quiet period.
- **Use `TriggerAuthentication`** for broker credentials. Never put them inline in the `ScaledObject`.

### Broker Deployment Outside Kubernetes

Kubernetes is not always the right place for a broker. In these cases, consider running the broker directly on the host, as the next section shows.

:::caution[Consider running the broker outside Kubernetes when]
- **The site is a single node.** A single-node cluster gives no node-failure tolerance, and you still pay for the control plane's memory, certificates and datastore. For a small standalone site, prefer a host service or Quadlet unless Kubernetes' lifecycle and deployment features justify that cost, for example because your team already operates every site as a cluster.
- **The hardware is constrained.** A small board that runs a broker and a capture process has no spare capacity for a control plane, a CNI plugin (the network plugin that gives pods their addresses) and an ingress controller. Mosquitto or a Zenoh router needs a few megabytes; the platform under it should not need hundreds.
- **The site is disconnected for long periods.** Expiring certificates, image pulls and operator reconciliation all need attention during a long offline period. A broker under systemd with a local configuration file has fewer of these parts. Whichever design you choose, test it for the intended offline period, including certificate validity, local images, storage growth and recovery.
- **The path is latency-critical.** Overlay networking, service routing and pod rescheduling can add jitter, and a pod that moves can leave a gap of several seconds. Measure the path under load; if it misses its budget, move it to host networking, a fixed node or outside the cluster.
- **The broker is the bridge between networks.** A router that connects a site LAN and an overlay network needs stable interfaces and addresses on both. Host networking on a pinned pod works; weigh whether the extra layers earn their place over a systemd service.
:::

### Run a Single-Node Broker With Quadlet

For a single node, run the broker as a container under systemd with Quadlet, Podman's tool that turns a short container file into a systemd service. You keep image-based delivery and pinned versions, and systemd owns boot order, restarts and logs. Quadlet needs Podman 4.4 or later. [The Podman manual](/docs/podman/#run-containers-at-boot-with-quadlet) covers Quadlet in depth, and [the Linux and systemd manual](/docs/linux_systemd/) covers systemd itself. This example runs NATS with JetStream.

Create the configuration and data directories:

```console
$ sudo mkdir -p /etc/nats /var/lib/nats
```

Create `/etc/nats/nats.conf`. JetStream stores its data in `/var/lib/nats`, and the size limits stop it from filling the disk. Size the limits from your own retention needs:

```text
server_name: edge-1
port: 4222
http: 127.0.0.1:8222
jetstream {
  store_dir: /var/lib/nats
  max_memory_store: 256MB
  max_file_store: 10GB
}
```

The server listens for clients on port 4222 on every interface, and this file has no client authentication. Add credentials and TLS before any untrusted host can reach the node. [The NATS manual](/docs/nats/) covers both.

Create `/etc/containers/systemd/nats.container`:

```ini
[Unit]
Description=NATS server with JetStream
After=network-online.target
Wants=network-online.target

[Container]
Image=docker.io/library/nats:2.15.3
Exec=-c /etc/nats/nats.conf
Volume=/etc/nats:/etc/nats:ro,Z
Volume=/var/lib/nats:/var/lib/nats:Z
Network=host

[Service]
Restart=always
TimeoutStartSec=120

[Install]
WantedBy=multi-user.target
```

`Network=host` is deliberate for a broker on an edge node. The broker binds directly to the site LAN and any overlay interface, so no address translation sits between the broker and the address it advertises.

Reload systemd. Quadlet runs during the reload and writes `nats.service` from the `.container` file:

```console
$ sudo systemctl daemon-reload
```

Start it:

```console
$ sudo systemctl start nats.service
```

You do not run `systemctl enable` on a Quadlet service. The `[Install]` section in the `.container` file already makes it start at boot. If systemd reports that `nats.service` is not found, see [the Podman manual](/docs/podman/#quadlet-service-is-not-found).

Check that the server is healthy. A healthy server returns `{"status":"ok"}`:

```console
$ curl --fail http://127.0.0.1:8222/healthz
```

Test the restart policy by killing the container's main process. Quadlet names the container `systemd-nats`:

```console
$ sudo podman kill --signal KILL systemd-nats
```

Confirm that it came back. The status shows `active (running)` with a new start time:

```console
$ sudo systemctl status nats.service
```

## Failure Modes and Fixes

These are the failures event-driven systems hit most, named by what you see. Failures of one broker (a broker that will not start, a refused connection) are in that broker's manual.

### The Same Event Is Processed Twice

Symptom: a customer is charged twice, a row appears twice, or a counter is too high after a restart or rebalance.

Likely causes, in order:

1. A consumer crashed or was rebalanced after it did the work but before it acknowledged the message or committed its offset, so the broker delivered the message again.
2. A producer retried after a timeout, but the original send had succeeded.
3. The outbox relay published a row twice after a crash.

All three are at-least-once delivery working as designed. To confirm, compare the event IDs of the two copies in your consumer logs or database. The same ID on both copies means a redelivery that the consumer did not deduplicate. Different IDs for the same business fact mean the producer creates a new ID on each retry, which breaks deduplication at the source.

Fix it in the consumer, not the broker: record processed event IDs in the same transaction as the side effect, as in [Idempotent Consumers](#idempotent-consumers). If the IDs differ, fix the producer so it assigns the ID once and keeps it on every retry. Then test the fix: replay a batch of events and confirm that nothing changes.

### Consumer Lag Keeps Growing

Symptom: **lag** (the number of messages published but not yet processed) climbs on one consumer group while CPU on its pods looks idle.

Read the group's lag per partition on Kafka:

```console
$ kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>
```

Ask the same question with Redpanda's own tool:

```console
$ rpk group describe <group>
```

Read pending and unacknowledged counts on a NATS JetStream consumer:

```console
$ nats consumer info <stream> <consumer>
```

Read the backlog of each subscription on a Pulsar topic. The `msgBacklog` field shows the count:

```console
$ pulsar-admin topics stats <topic>
```

Likely causes, in order:

1. A slow downstream call inside the consumer, such as a database write or an HTTP request.
2. A poison message that is retried instead of dead-lettered. See [One Bad Message Stops a Consumer](#one-bad-message-stops-a-consumer).
3. Fewer partitions than replicas, so the extra replicas sit idle.

If the lag is high on only one or two partitions, look for a slow or stuck consumer, or a key that receives most of the traffic. If the lag is spread evenly and some replicas show no assigned partitions, the partition count is the limit. Adding partitions is not a transparent fix for a keyed stream: Kafka maps keys across the new partition count, while existing records stay in their old partitions, so events for one entity can span two partitions during the transition and lose their order. Plan the expansion, or a migration to a new topic, before you add consumers, and check how your consumers discover new partitions and where they start reading them. [The Kafka manual](/docs/kafka/) and [the NATS manual](/docs/nats/) cover lag on each system in depth.

### Messages Published, Nothing Arrives

Symptom: the producer logs success and no consumer ever sees the message.

First confirm the broker received it. On Kafka or Redpanda, read the topic's partition end offsets. Publish again and check that an end offset increases:

```console
$ rpk topic describe <topic> -p
```

On NATS JetStream, read the stream's message count and last sequence number:

```console
$ nats stream info <stream>
```

On RabbitMQ, read queue depth directly:

```console
$ rabbitmqctl list_queues name messages consumers
```

On MQTT, subscribe to the exact topic filter from a second terminal:

```console
$ mosquitto_sub -h <host> -t '<topic>' -v
```

Then publish a known test message from the first terminal and watch for it in the second:

```console
$ mosquitto_pub -h <host> -t '<topic>' -m '<message>'
```

If the broker never receives the message, the producer is publishing to a different broker, topic or account than you think, or its session is dead. If the message reaches the broker but never the consumer, the likely causes are:

1. An access policy denial. Check the policy on each system; a quiet log does not prove access was allowed.
2. A topic name mismatch. Wildcard rules and case sensitivity differ between systems.
3. Another member of the consumer group, such as a forgotten test process, holds the partition, so the consumer you watch never receives its messages.

[The MQTT manual](/docs/mqtt/#a-publish-succeeds-but-nothing-arrives) and [the Zenoh manual](/docs/zenoh/) each walk through this failure on their system.

### One Bad Message Stops a Consumer

Symptom: a consumer restarts in a loop, or its lag grows behind one offset that never advances.

Cause: a poison message, such as a malformed payload or an event for a record that no longer exists. The consumer fails, does not acknowledge, receives the same message again and fails again.

To confirm on Kafka, run `kafka-consumer-groups.sh --describe` twice, a minute apart: a `CURRENT-OFFSET` that stays the same on one partition while `LAG` grows points to one stuck message. On NATS JetStream, `nats consumer info <stream> <consumer>` shows a redelivered count that keeps rising. The consumer's own log usually shows the same error with the same offset or message ID each time.

Limit retries, then move the message to a dead-letter queue or topic together with its error, and continue. RabbitMQ quorum queues enforce a delivery limit (20 deliveries by default since RabbitMQ 4.0); configure a dead-letter exchange so the message is kept instead of dropped when it reaches that limit. Alert on dead-letter depth, and assign someone to read and clear it.

### Events Arrive Out of Order

Symptom: a consumer applies "order shipped" before "order placed", or a status changes back to an older value.

Likely causes, in order:

1. Events for one entity were published with different partition keys, so they landed in different partitions.
2. The consumer processes one partition with several threads.
3. A producer retried a failed send after a later send had succeeded.

On Kafka, print each record's key and partition to check the first cause. Every event for one entity must show the same key and the same partition:

```console
$ kafka-console-consumer.sh --bootstrap-server <host:9092> --topic <topic> --from-beginning --formatter-property print.key=true --formatter-property print.partition=true
```

Key every event by its entity ID, process each partition in sequence, and on Kafka keep the idempotent producer turned on, so retries cannot reorder a partition. Where order can still break, put a version or sequence number per entity in the event, and have the consumer ignore any event older than the version it already applied.

### Consumers Keep Rebalancing

Symptom: throughput drops to near zero and recovers in bursts, and consumer logs show partitions being revoked and assigned again every few minutes.

Likely causes, in order:

1. A consumer takes longer than `max.poll.interval.ms` (five minutes by default) to process one batch, so Kafka removes it from the group, and it rejoins after the batch.
2. The autoscaler changes the replica count often, and each change causes a rebalance.
3. Pods restart, from failed health checks or memory limits.

List the group's members. Run it a few times; a member that disappears and returns between runs is the consumer that is removed from the group:

```console
$ kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group> --members
```

Check whether the replica count is changing:

```console
$ kubectl get hpa -n <namespace>
```

If the members change while the replica count stays the same, the cause is slow batches: process smaller batches (`max.poll.records`) or move slow work off the polling thread. If the replica count changes often, add a scale-down stabilization window as in [Scale Consumers on Backlog With KEDA](#scale-consumers-on-backlog-with-keda). [The Kafka manual](/docs/kafka/#consumer-group-stuck-rebalancing) covers the newer consumer group protocol, which reduces the cost of each rebalance.

### A Saga Stops Halfway

Symptom: an order stays in a pending state with no end. The payment went through, but no shipment was booked, and no compensating action ran.

Cause: one step's event was lost, or its consumer was down, and nothing was watching the saga as a whole. This is the usual failure of choreography.

To find stuck sagas, query the orchestrator's saga records for sagas whose current step is older than its deadline. With choreography, there is no such record, which is one reason to prefer orchestration.

Give every saga step a deadline. With an orchestrator, record each saga's current step, and run a periodic job that finds sagas past their deadline and either retries the step or starts compensation. Alert on the count of stuck sagas.

### A Broker or Database Disk Keeps Filling

Symptom: a Kafka, Redpanda or Pulsar broker's data volume approaches full, or a free-space alert fires. Or the database disk fills on a system that feeds CDC.

On the broker, check retention settings against actual volume, not against what you meant to set:

```console
$ kafka-configs.sh --bootstrap-server <host:9092> --entity-type topics --entity-name <topic> --describe
```

The usual causes: a topic with unlimited or very long retention that nobody reviewed, or a log that grows faster than the retention you sized for. Set a size limit (`retention.bytes` on Kafka) as well as a time limit, and alert on disk use well before the volume is full. [The Kafka manual](/docs/kafka/#broker-goes-offline-with-a-full-disk) shows how to find which partitions use the space.

When the disk that fills is the database's rather than the broker's, check for a stalled CDC slot on PostgreSQL:

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained FROM pg_replication_slots;"
```

An inactive slot with a large `retained` value is holding WAL for a consumer that stopped. Restart the consumer, or drop the slot if the consumer is gone for good. Then set `max_slot_wal_keep_size` to bound the WAL a slot can hold, as [Change Data Capture](#change-data-capture) describes, and alert on slot progress. A consumer whose slot passes that limit loses WAL it needs and must resnapshot.

### A Queue Backs Up and Workers Sit Idle

Symptom: RabbitMQ queue depth rises while every declared consumer shows as connected and idle.

Read the queue's depth and consumer count:

```console
$ rabbitmqctl list_queues name messages consumers
```

Check for unacknowledged messages that fill each channel's prefetch window. The **prefetch window** is the number of unacknowledged messages RabbitMQ sends to a consumer before it waits for acknowledgments:

```console
$ rabbitmqctl list_channels name messages_unacknowledged
```

A consumer that received messages and never acknowledged them holds its whole prefetch window, and the broker sends it nothing more. Find the consumer that stopped acknowledging and fix it. Reject or requeue its messages explicitly; a restart alone does not fix the cause, and the problem returns.

### Clients Outside the Cluster Connect, Then Every Produce Times Out

Symptom: a Kafka or Redpanda client outside the Kubernetes cluster connects to the bootstrap address, and then every produce or fetch hangs or times out. Clients inside the cluster work.

Likely causes, in order:

1. Each broker advertises an address that only works inside the cluster, such as a pod name or a node's internal address.
2. The per-broker LoadBalancer Services are still `Pending`, because nothing in the cluster implements load balancers.
3. A firewall blocks the node ports or load-balancer addresses of some brokers.

Check whether the broker Services have external addresses. An `EXTERNAL-IP` of `<pending>` means no load-balancer implementation, such as MetalLB, is installed:

```console
$ kubectl get svc -n messaging
```

From the client machine, list the address each broker advertises. Each output line starts with one broker's advertised address. A line that shows `-> ERROR:` and an error message names a broker the client machine cannot reach, and that address is the cause:

```console
$ kafka-broker-api-versions.sh --bootstrap-server <bootstrap-address:9094>
```

Fix the listener as in [Reach Brokers From Outside the Cluster](#reach-brokers-from-outside-the-cluster): install MetalLB for a `loadbalancer` listener, or set `advertisedHost` entries on a `nodeport` listener to addresses the clients can reach. Open the firewall for every broker, not only the bootstrap address. [The Kafka manual](/docs/kafka/#connects-then-every-produce-times-out) covers the same failure on a broker outside Kubernetes.

## Quick Reference

The commands from this manual, by the question each one answers:

| Question | Command |
| --- | --- |
| Kafka consumer lag | `kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>` |
| Kafka consumer group members | `kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group> --members` |
| Kafka record keys and partitions | `kafka-console-consumer.sh --bootstrap-server <host:9092> --topic <topic> --from-beginning --formatter-property print.key=true --formatter-property print.partition=true` |
| Kafka topic retention | `kafka-configs.sh --bootstrap-server <host:9092> --entity-type topics --entity-name <topic> --describe` |
| Kafka advertised broker addresses | `kafka-broker-api-versions.sh --bootstrap-server <bootstrap-address:9094>` |
| Redpanda consumer lag | `rpk group describe <group>` |
| Redpanda partition end offsets | `rpk topic describe <topic> -p` |
| NATS JetStream consumer state | `nats consumer info <stream> <consumer>` |
| NATS JetStream stream state | `nats stream info <stream>` |
| NATS server health | `curl --fail http://127.0.0.1:8222/healthz` |
| RabbitMQ queue depth | `rabbitmqctl list_queues name messages consumers` |
| RabbitMQ unacknowledged messages | `rabbitmqctl list_channels name messages_unacknowledged` |
| MQTT subscribe test | `mosquitto_sub -h <host> -t '<topic>' -v` |
| MQTT publish test | `mosquitto_pub -h <host> -t '<topic>' -m '<message>'` |
| Pulsar subscription backlog | `pulsar-admin topics stats <topic>` |
| PostgreSQL CDC slot retained WAL | `psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained FROM pg_replication_slots;"` |
| Strimzi Kafka status | `kubectl get kafka -n <namespace>` |
| Broker Service external addresses | `kubectl get svc -n <namespace>` |
| KEDA-created HPA state | `kubectl get hpa -n <namespace>` |

The settings this manual tells you to set or check:

| Setting | System | What it controls |
| --- | --- | --- |
| `max_slot_wal_keep_size` | PostgreSQL | Bounds the WAL a replication slot can hold, applied at checkpoints; past it, the CDC consumer loses WAL it needs and must resnapshot |
| `retention.bytes` | Kafka topic | Size limit for a partition's log, set beside the time limit |
| `max.poll.interval.ms` | Kafka consumer | Longest time between polls before Kafka removes the consumer from its group; 300000 (five minutes) by default |
| `max.poll.records` | Kafka consumer | Records returned per poll; lower it when slow batches cause rebalances |
| `lagThreshold` | KEDA Kafka scaler | Target lag per replica |
| `allowIdleConsumers` | KEDA Kafka scaler | Allows more replicas than partitions; leave it unset |
| `minReplicaCount`, `maxReplicaCount` | KEDA `ScaledObject` | Replica floor and ceiling; keep the floor at 1 for a live stream |
| Delivery limit | RabbitMQ quorum queue | Deliveries before a message is dropped or dead-lettered; 20 by default since RabbitMQ 4.0 |

Use this design checklist before a new event stream goes live:

- [ ] Each stream has a named model: queue, pub/sub, log or key-value with watch.
- [ ] Every event carries a unique ID from the source, and every consumer is idempotent on it.
- [ ] Events are keyed by entity ID wherever order matters.
- [ ] Database changes that must emit events use an outbox or CDC, never write then publish.
- [ ] Event schemas change only by adding fields, and the contract is written down.
- [ ] Every queue has a size or age limit and a dead-letter path.
- [ ] Every saga step has a deadline and a failure policy: a compensating action, an idempotent retry or manual recovery.
- [ ] Each topic has an expected-versus-actual counter at the consumer.

## Sources

- [CloudEvents specification 1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/spec.md): required attributes and the `source` plus `id` uniqueness rule.
- [AsyncAPI specification 3.1.0](https://www.asyncapi.com/docs/reference/specification/v3.1.0): the format for describing channels, operations and messages.
- [Apache Kafka documentation](https://kafka.apache.org/documentation/#semantics): delivery semantics, transactions and the idempotent producer.
- [NATS JetStream](https://docs.nats.io/nats-concepts/jetstream): streams, retention policies, consumers and the duplicate window.
- [MQTT 5.0 specification (OASIS)](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html): QoS levels and retained messages.
- [RabbitMQ 4.0.1 release notes](https://github.com/rabbitmq/rabbitmq-server/releases/tag/v4.0.1): removal of classic queue mirroring.
- [RabbitMQ quorum queues](https://www.rabbitmq.com/docs/quorum-queues): the replicated queue type and its default delivery limit.
- [Kafka consumer configuration](https://kafka.apache.org/documentation/#consumerconfigs): `max.poll.interval.ms` and `max.poll.records`.
- [Kafka 4.4 basic operations](https://kafka.apache.org/44/operations/basic-kafka-operations/): adding partitions changes the key-to-partition mapping and does not move existing data.
- [etcd API guarantees](https://etcd.io/docs/v3.7/learning/api_guarantees/): ordered, reliable watch events within the history window that compaction limits.
- [Kubernetes Horizontal Pod Autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/): resource, custom and external metrics through the metrics APIs.
- [podman-systemd.unit(5)](https://docs.podman.io/en/latest/markdown/podman-systemd.unit.5.html): Quadlet `.container` keys, the `systemd-<name>` container name, and boot start through `[Install]`.
- [NATS server configuration](https://docs.nats.io/running-a-nats-service/configuration) and [NATS monitoring](https://docs.nats.io/running-a-nats-service/nats_admin/monitoring): the `jetstream` block, the `http` monitoring port and `/healthz`.
- [Debezium outbox event router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html): CDC from an outbox table.
- [PostgreSQL replication settings](https://www.postgresql.org/docs/current/runtime-config-replication.html): `max_slot_wal_keep_size` and replication slot behavior.
- [Strimzi deploying and managing guide](https://strimzi.io/docs/operators/latest/deploying): listener types, the `tlsroute` listener and the `ingress` deprecation.
- [KEDA Apache Kafka scaler](https://keda.sh/docs/2.21/scalers/apache-kafka/): `lagThreshold`, `allowIdleConsumers` and the partition cap.
- [Strimzi releases](https://github.com/strimzi/strimzi-kafka-operator/releases), [KEDA releases](https://github.com/kedacore/keda/releases), [Apache Pulsar releases](https://github.com/apache/pulsar/releases) and [Zenoh releases](https://github.com/eclipse-zenoh/zenoh/releases): current versions.
- [Redpanda release notes](https://docs.redpanda.com/streaming/current/reference/releases/redpanda/) and [EMQX Enterprise 6 changes](https://docs.emqx.com/en/emqx/latest/changes/changes-ee-v6.html): current versions.

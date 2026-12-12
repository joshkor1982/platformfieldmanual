---
title: "Event-Driven Architecture Field Manual"
description: "Queues, pub/sub, logs and key-value watches; delivery guarantees and idempotent consumers; event contracts; the outbox, CDC, event sourcing and saga patterns; choosing a transport; and running brokers on Kubernetes or a single node."
sidebar:
  label: "Event-Driven Architecture"
  order: 74
---

Download the [Event-Driven Architecture PDF](/field-manuals/event_driven.pdf) for offline use, the [EPUB](/field-manuals/epub/event_driven.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#event-driven-architecture-field-manual).

## About This Manual

This manual covers the ideas that sit above any one broker: the four messaging models, delivery guarantees and idempotent consumers, event contracts, the patterns that keep an event-driven system correct, how to choose a transport, and how to run brokers on Kubernetes or on a single node. It is for an engineer designing or operating a system where services exchange events. It does not teach any one broker in depth; [the Kafka manual](/docs/kafka/), [the NATS manual](/docs/nats/), [the MQTT manual](/docs/mqtt/) and [the Zenoh manual](/docs/zenoh/) own their systems, and this manual summarizes and links them. You need a working idea of TCP and DNS, which [the Networking manual](/docs/networking/) covers, and for the Kubernetes sections, [the Kubernetes manual](/docs/kubernetes/).

This is a concept manual with no single version. The transport comparison and the operator details were checked on 2026-12-09 against each project's own release notes and documentation. Releases current on that date: Zenoh 1.10.2, Mosquitto 2.1.4, EMQX Enterprise 6.3.3, Apache Kafka 4.4.0, Redpanda 26.3.2, NATS Server 2.15.3 with NATS CLI 0.5.2, RabbitMQ 4.4.1, Apache Pulsar 5.0.1, the Strimzi Kafka operator 1.3.1, KEDA 2.21.1, the CloudEvents specification 1.0.2 and the AsyncAPI specification 3.1.0.

## What It Is

An **event** is a record that something happened: an order was placed, a sensor crossed a threshold, a file finished uploading. In an event-driven system, the service where it happened (the **producer**) publishes the event, and every service that cares (each a **consumer**) receives it and decides what to do. A **broker** is the server in between that accepts events from producers and delivers them to consumers; producers and consumers name a **topic** (also called a subject, key or channel) instead of naming each other.

A concrete example: an order service publishes `order.placed`. Billing charges the card, shipping books a courier and analytics updates a dashboard, each from its own subscription. Adding a fraud check later means adding a consumer, not changing the order service.

That one inversion buys decoupling, fan-out, and tolerance of a slow or absent consumer. It also costs a stateful broker to operate, an ordering problem, and a failure mode where nothing errors and nothing arrives.

| | Request/response | Events |
| --- | --- | --- |
| Coupling | Caller knows the callee, its address and its API | Producer knows a topic; consumers are unknown to it |
| Timing | Both sides must be up at the same moment | A consumer may be down, slow or not yet written |
| Failure signal | Loud and local: timeout, 5xx, connection refused | Often silent: published, delivered nowhere |
| Fan-out | n calls, n failure modes, written by the caller | Handled by the broker |
| Answer | You get one | You get none unless you build a reply path |
| Debugging | `curl`, `tcpdump`, a stack trace | Broker metrics and per-topic counters you built yourself |

Use request/response when the caller needs an answer to proceed: a query, a validation, a command that must be accepted or refused now. Use events when the producer should not care who is listening, when consumers come and go, when a slow consumer must not stall the producer, or when one fact feeds several independent jobs. Most real systems are both: commands in, events out.

## The Four Messaging Models

Every broker implements one or more of four models, and the model decides what a consumer can and cannot get back. Pick the model first and the product second.

### Queue: Point to Point, Competing Consumers

Each message goes to exactly one consumer in a group and is removed once that consumer **acknowledges** it (confirms it was processed). This is work distribution, not broadcast. RabbitMQ classic and quorum queues, NATS JetStream with work-queue retention, and Amazon SQS all implement it.

Good for jobs and tasks, anything where doing the work twice is the failure you are avoiding. The catch: no replay once a message is acknowledged, and a **poison message** (one that fails every time it is processed) loops forever until you configure a dead-letter path.

### Pub/Sub: Fan-Out, Usually Ephemeral

Each message goes to every subscriber connected right now. A subscriber that is not connected misses it. MQTT at QoS 0, Core NATS, Zenoh, DDS and Redis pub/sub all work this way.

Good for live telemetry and position updates, anything where the newest value supersedes the old one. The catch: a late joiner sees nothing until the next publish, and a disconnected subscriber loses the gap unless something else stores it.

### Log: Append-Only, Consumer-Tracked Offsets

Messages append to a durable, ordered, partitioned log. Each consumer tracks its own position (its **offset**) and can rewind. Kafka, Redpanda, Pulsar, NATS JetStream with limits retention, and Redis Streams implement this.

Good for replay, audit, rebuilding derived state, and feeding several independent pipelines at different speeds. The catch: ordering holds only within one partition, retention is a disk budget you will eventually exceed, and a log is heavy to run on one small machine.

### Key-Value With Watch: Latest State, Change Notification

The store holds the current value per key and pushes changes to anyone watching. etcd, NATS KV, Consul and Zenoh storages all do this; MQTT retained messages are a minimal form of it, one stored message per topic.

Good for configuration, desired state, presence, "what is the current value of this." The catch: intermediate values are coalesced away, which is correct for state and wrong for an audit trail.

:::tip[Pick by the question the consumer asks]
"Do this once" is a queue. "Tell me as it happens" is pub/sub. "Show me everything since Tuesday" is a log. "What is it right now" is key-value with watch. A design that needs two of these usually wants two mechanisms, not one mechanism stretched to cover both.
:::

## Delivery Guarantees

Once you know the model, the next question is what happens to a message when something fails between producer and consumer. Every transport offers some mix of three guarantees, and each holds only across one hop unless you build more.

**At most once.** Fire and forget: fast, lossy, no duplicates. Correct for high-rate telemetry where the next sample replaces the lost one.

**At least once.** The sender retries until it gets an acknowledgment. Nothing is lost across the hop, but every retry can produce a duplicate. This is the realistic default for anything you care about.

**Exactly once.** Exists only inside a boundary one system controls end to end, such as a Kafka transaction that reads from one topic and writes to another. The moment a side effect leaves that boundary (a database write, an HTTP call, a message to a different system), you are back to at least once plus idempotent consumers.

### Idempotent Consumers

A consumer is **idempotent** when processing the same event twice has the same effect as processing it once. Design for at least once and make every consumer idempotent, and a duplicate becomes harmless.

1. Give each event a stable, unique ID at the source, and keep it on every retry.
2. In the consumer, record the IDs you processed in the same database transaction as the side effect. A duplicate finds its ID already recorded and is skipped.
3. Where the side effect is naturally keyed (an upsert on an order ID, setting a status), you may not need the ID table at all.
4. Carry the ID into every downstream call that accepts an idempotency key, such as a payment API.

The broker manuals cover their own duplicate controls: Kafka's idempotent producer, JetStream's duplicate window and MQTT QoS 2. Each protects one hop. Your consumer still needs its own check.

### Ordering and Freshness

Two more properties matter as much as the delivery guarantee itself:

- **Ordering.** Global order rarely matters and does not scale. Order per entity (per device, per account, per order) usually does. Partition or key by entity ID so every event for one entity lands in one ordered lane.
- **Freshness versus completeness.** A ledger wants every event. A live dashboard wants the newest event and nothing stale. Replaying a backlog of old state after a reconnect can paint a picture that was already wrong by the time it arrives. Decide per stream, and set retention, time-to-live and replay policy to match.

## Event Contracts

An event outlives the code that produced it: consumers you have never met read it, and a log may replay it years later. The event's shape is therefore a contract, and it needs the same care as an API.

**CloudEvents** is a CNCF specification for the envelope around an event, with bindings for HTTP, Kafka, MQTT, AMQP and NATS. Every CloudEvent carries four required attributes: `id`, `source` (who produced it), `specversion` (`1.0`) and `type` (what happened). The specification requires that `source` plus `id` be unique for each distinct event and allows consumers to treat two events with the same pair as duplicates, which makes the pair a ready-made idempotency key.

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

**AsyncAPI** does for event-driven interfaces what OpenAPI does for HTTP: a machine-readable document listing the channels, the operations on them and the message schemas. Version 3.1.0 is current. Keep the document in the producer's repository and generate documentation or contract tests from it.

Rules that keep contracts from breaking consumers:

- Change schemas additively: add optional fields, never rename or remove one in place.
- Make consumers ignore fields they do not know.
- For a breaking change, publish a new event type or version alongside the old one, and retire the old one only after every consumer has moved.
- Keep events small and factual. Consumers that need more detail fetch it from the owning service.

## The Core Patterns

The models and guarantees describe what the broker does. These patterns describe what your services do around it so the system stays correct when a process crashes halfway.

### Transactional Outbox

**Problem.** You must update your database and publish an event, and doing both atomically is a distributed transaction you do not have. Write then publish loses the event on a crash. Publish then write announces something that never happened.

**Pattern.** In the same local transaction as the state change, insert the event into an `outbox` table. A separate relay process reads the outbox and publishes, marking rows sent. The relay is at least once, so consumers deduplicate on event ID.

The outbox is also a durable local queue that survives a dead network path: the relay drains it when the broker comes back.

### Change Data Capture

**Problem.** You need events from a system you cannot change, or you want the outbox pattern without writing a relay yourself.

**Pattern.** **Change data capture** (CDC) tails the database's own replication log (PostgreSQL logical decoding, the MySQL binlog) and turns row changes into events. Debezium is the standard open source tool. Its outbox event router reads an outbox table and routes each row to a topic, so the two patterns combine.

The catch: on PostgreSQL, a stalled CDC consumer leaves its **replication slot** (the server's bookmark for that consumer) in place, and the slot keeps write-ahead log on disk until the volume fills. Monitor slot lag as a disk alarm, not a data alarm, and set `max_slot_wal_keep_size` so a dead consumer loses its slot instead of taking the database down. [The Databases manual](/docs/databases/) covers PostgreSQL operations.

### Event Sourcing

**Problem.** You need full history, an audit trail, and the ability to rebuild state as of any point in time.

**Pattern.** The event log is the source of truth. Current state is a **projection** computed by applying the events in order. Snapshots bound how long a rebuild takes.

The catch: schema evolution of years-old events, projections that drift from each other, and the temptation to query the log as if it were a database. Use this where the history itself is the product, such as a ledger or a chain of custody, not as a default.

### Sagas

**Problem.** A business operation spans several services, each with its own database, and no distributed transaction spans them.

**Pattern.** A **saga** is a sequence of local transactions, each publishing an event that triggers the next, with a **compensating action** (an undo step, such as a refund) defined for every step. Choreography has each service react to the previous event with no coordinator. Orchestration has a coordinator issue commands and track state.

Prefer orchestration. A choreographed saga looks elegant on a whiteboard and is untraceable during an incident, because the flow exists only as the sum of every service's subscriptions.

### Supporting Patterns

- **Dead-letter queue.** After n failed attempts, park the message with its error so the stream keeps moving. Alert on dead-letter queue depth.
- **Idempotency key.** The event ID, carried end to end and checked at every side effect.
- **Claim check.** Put a large payload in object storage and publish a reference to it; brokers are for small messages. [The Object Storage manual](/docs/object_storage/) covers the storage side.
- **Store and forward.** Append locally first, forward when the link returns. The outbox pattern, generalized to any producer.

:::danger[The anti-patterns that cost the most hours]
- **Events as remote procedure calls.** Publishing a command and waiting for its completion event is request/response with worse failure semantics. If you need the answer now, call something directly.
- **The silent publish.** A publish call that returns success into a dead session, or a message a broker policy quietly refuses, arrives nowhere and logs nowhere. Build expected-versus-actual counters per topic, at the subscriber, before you trust the fabric.
- **Unbounded queues.** A buffer with no limit is an outage scheduled for later: the disk fills, the process is killed for memory, or the backlog replays stale data for an hour. Every queue gets a size or age bound and an explicit drop policy.
- **Fat events coupling everyone to one schema.** Every consumer breaks when the producer changes a field. Publish versioned, minimal events, as in [Event Contracts](#event-contracts).
- **The shared database behind the events.** Two services exchanging events while also reading each other's tables are coupled twice. Pick one.
- **Global ordering assumptions.** A consumer that assumes event B always follows event A across partitions or topics will be wrong under load, retries and reconnects.
- **The broker in the hot path of capture.** If a broker outage stops data capture, the broker has become part of your data source. Read, enqueue locally, and let a separate task own the broker connection, so a broker outage becomes latency, not loss.
:::

## Choosing a Transport

With the model and patterns settled, choose the system that implements them. Eight systems cover almost every requirement. They overlap in feature lists and diverge sharply in operation: what they keep when a consumer is gone, how much hardware they want, and how many things can break overnight.

| System | Model | Delivery | Replay | Footprint | Ops weight |
| --- | --- | --- | --- | --- | --- |
| **Zenoh** | Pub/sub, query, storage; peer, client or routed | Best effort or reliable per hop; nothing stored by default | Latest value via storages; history via the InfluxDB backend or a publisher-side cache | Small router binary; `zenoh-pico` runs on microcontrollers | Low to medium |
| **MQTT** (Mosquitto, EMQX) | Pub/sub through a broker, retained last value | QoS 0, 1, 2 per hop; persistent sessions | Retained message only (last value per topic) | Mosquitto: one small process. EMQX: a cluster | Low (Mosquitto) to medium (EMQX) |
| **Kafka** (and Redpanda) | Partitioned durable log | At least once; exactly once inside a Kafka transaction | Full, by offset or time, within retention | Heavy: JVM, disks, three brokers for real durability. Redpanda: no JVM | High |
| **NATS** (Core and JetStream) | Core: pub/sub, request/reply. JetStream: streams, KV, object store | Core: at most once. JetStream: at least once, duplicate window | JetStream: full, by sequence or time | Small: one Go binary | Low to medium |
| **RabbitMQ** | Queues and exchanges; streams since 3.9 | At least once with publisher confirms and acks | Streams only; queues delete on ack | Medium: Erlang VM; quorum queues want three nodes | Medium |
| **Pulsar** | Log plus queue semantics, tiered storage | At least once; effectively once with deduplication | Full, with tiered offload to object storage | Heavy: brokers, BookKeeper, a metadata store | Very high |
| **DDS** (including ROS 2) | Data-centric pub/sub with typed topics and QoS | Best effort or reliable; durability QoS for late joiners | Transient-local durability for recent history | Small per node; no broker | Medium |
| **Redis Streams** | Append-only log with consumer groups | At least once with explicit `XACK` | Full, within `MAXLEN` trimming | Small if Redis is already there | Low, until memory or persistence bites |

Reading the columns: replay decides most arguments. If an offline consumer must see what it missed, you need a log, or a storage layer beside a pub/sub fabric. Footprint and ops weight are what you pay every week, not on day one: count the stateful tiers.

### Pick This When

**Zenoh** when the data is live telemetry over unreliable links, nodes should talk directly on a LAN and through routers across a WAN, and you want one fabric from a small device to a datacenter. Add storage only where replay is required. See [the Zenoh manual](/docs/zenoh/).

**MQTT** with many small devices, a hub-and-spoke shape and existing tooling expectations. Mosquitto for one site; EMQX when you need clustering and a management plane. See [the MQTT manual](/docs/mqtt/).

**Kafka** when the log is the product: audit, replay, many independent pipelines at different speeds, stream processing, CDC from databases. Redpanda when you want Kafka's wire protocol without a JVM. See [the Kafka manual](/docs/kafka/).

**NATS** when you want one small binary that does pub/sub, request/reply, durable streams and key-value, and disconnected sites must catch up when the link returns. A strong general answer for a hub with many edge sites. See [the NATS manual](/docs/nats/).

**RabbitMQ** for task queues with rich routing, per-message acknowledgment, dead-lettering and priorities. Use quorum queues for replicated data; classic queue mirroring was removed in RabbitMQ 4.0.

**Pulsar** for multi-tenant, geo-replicated logs at large scale with tiered storage, when you have a team to run it.

**DDS** inside a robotics or vehicle stack on one LAN, with typed data and hard QoS needs. Bridge it out with something else; do not stretch DDS multicast discovery across a WAN.

**Redis Streams** when Redis is already in the stack, volume is modest, and you want a log without adding a system. Treat it as a convenience, not a backbone.

:::caution[What none of them do for you]
None of these transports tell you that a subscriber silently received nothing. Access policy denials, dead sessions and mismatched topic names all look like success at the publisher. Whichever you pick, build per-topic expected-versus-actual counters at the consumer side.
:::

### Decision Path

1. Does a consumer need history it was not connected for? Yes: a log (Kafka, Redpanda, JetStream, Pulsar, Redis Streams). No: continue.
2. Must each message be processed by exactly one of several workers? Yes: a queue (RabbitMQ, JetStream work queue). No: continue.
3. Does it need to run on small hardware over unreliable links? Yes: Zenoh, MQTT, or NATS with leaf nodes. No: continue.
4. Is it a typed robotics or vehicle bus on one LAN? Yes: DDS. No: NATS or MQTT, whichever your devices already speak.
5. Before committing, count the stateful tiers you will operate, and confirm someone on the team can debug each one with the network down.

## Running Brokers on Kubernetes

Brokers are stateful services whose clients care about stable network identity, the class of workload Kubernetes handles least gracefully by default. They run well on Kubernetes with an operator, stable storage, and a deliberate plan for how clients outside the cluster reach each broker. Without those three, you have moved a working broker onto a platform that will reschedule it, renumber it and hide it behind address translation.

### Use the Operator

An **operator** is a controller that runs inside the cluster and manages a broker from custom resources, handling the upgrades, certificates and scaling you would otherwise script.

| System | Operator or chart | What it manages |
| --- | --- | --- |
| Kafka | Strimzi (CNCF) | `Kafka`, `KafkaNodePool`, `KafkaTopic`, `KafkaUser`, Connect, MirrorMaker 2 |
| Redpanda | Redpanda Operator or Helm chart | Clusters, topics, users |
| NATS | Official Helm chart plus NACK | Server StatefulSet; `Stream`, `Consumer` and `KeyValue` resources |
| RabbitMQ | Cluster Operator plus Messaging Topology Operator | `RabbitmqCluster`; queues, exchanges, bindings, users, policies |
| MQTT | EMQX Operator for EMQX; a plain Deployment for Mosquitto | EMQX clusters |
| Pulsar | Apache Pulsar Helm chart | Brokers, BookKeeper, metadata store, proxy |
| Zenoh | No official operator; a Deployment or StatefulSet with a ConfigMap | Routers |
| Redis Streams | Your existing Redis operator or chart | Redis |

List the Kafka clusters Strimzi manages and their readiness:

```console
$ kubectl get kafka -n messaging
```

Describe a topic the operator reconciles, including its status conditions:

```console
$ kubectl describe kafkatopic <topic> -n messaging
```

Whatever the system: pin chart and image versions by digest in a disconnected environment, set PodDisruptionBudgets so a node drain never takes quorum, use storage you have tested a node loss with, and spread replicas with topology spread constraints.

### Reach Brokers From Outside the Cluster

Inside the cluster, clients reach brokers by Service DNS and everything works. The trouble starts when producers live outside the cluster: edge nodes, devices on a site LAN, another organization's network.

Partitioned logs advertise per-broker addresses. A Kafka or Redpanda client bootstraps from one address, receives metadata listing each broker's **advertised address**, and then connects directly to the broker that owns each partition. Every broker needs an address the client can reach, so one load balancer in front of the cluster is not enough. Bare metal compounds this: a Service of type `LoadBalancer` stays `Pending` until something implements it. [The Kafka manual](/docs/kafka/) shows how to read what a broker advertises.

The options, in the order to try them:

- **MetalLB (or kube-vip) plus per-broker LoadBalancer Services.** MetalLB hands out addresses from a pool on the site LAN or announces them over BGP. Strimzi's `type: loadbalancer` listener creates one Service per broker plus a bootstrap Service. This is the cleanest bare-metal answer.
- **NodePort listeners.** Strimzi's `type: nodeport` advertises each broker as a node address plus a port. It works without MetalLB, but when a broker pod moves, clients follow the new metadata, and your firewall must allow every node and port. Pin addresses with `advertisedHost` entries under the listener's `configuration.brokers`, or an `advertisedHostTemplate`, when a node's default address is not the one clients can reach.
- **Gateway API with TLS passthrough.** Strimzi's `type: tlsroute` listener creates a TLSRoute per broker and routes by server name, for clusters with a Gateway API implementation that supports TLSRoute. Strimzi's older `type: ingress` listener is deprecated, because the Ingress NGINX controller it depends on was archived in March 2026.
- **Single-address protocols are easier.** MQTT, NATS, RabbitMQ and Zenoh clients can talk to any node and the cluster routes internally, so one LoadBalancer Service is enough. Only partitioned logs need per-broker addressing.

:::caution[The symptom]
"The client connects, then every produce times out" is almost always an advertised address the client cannot reach. Check what the broker advertises before you check anything else.
:::

### Scale Consumers With KEDA

The Horizontal Pod Autoscaler scales on CPU and memory, the wrong signal for a consumer: a consumer falling behind is often idle on CPU while its backlog grows. **KEDA** (Kubernetes Event-Driven Autoscaling) scales on the backlog itself: Kafka consumer group lag, NATS JetStream pending messages, RabbitMQ queue length, Redis Streams pending entries and Pulsar backlog, among others. It does this by creating and driving an HPA for you.

A `ScaledObject` that scales on Kafka lag:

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

Read the HPA that KEDA creates:

```console
$ kubectl get hpa -n messaging
```

Rules that keep it stable:

- **Partitions cap useful replicas.** On a six-partition topic, a seventh consumer sits idle. KEDA's Kafka scaler stops at the partition count unless you set `allowIdleConsumers`. Leave it unset.
- **Scaling triggers rebalances.** Every scale event rebalances the consumer group. Set a scale-down stabilization window under `advanced.horizontalPodAutoscalerConfig.behavior` and a modest `maxReplicaCount`, or the autoscaler and the rebalance protocol oscillate.
- **Scale to zero only for batch work.** For a live stream, `minReplicaCount: 1` avoids a cold start on the first message after a quiet period.
- **Use `TriggerAuthentication`** for broker credentials. Never put them inline in the `ScaledObject`.

### When Not to Use Kubernetes

:::danger[The explicit list]
- **The site is a single node.** Kubernetes schedules across machines; with one machine there is nothing to schedule, and you pay for the control plane's memory, certificates and datastore with no failover.
- **The hardware is constrained.** A small board running a broker and a capture process has no headroom for a control plane, a CNI plugin and an ingress controller. Mosquitto or a Zenoh router needs a few megabytes; the platform under it should not need hundreds.
- **The site is disconnected for long periods.** Expiring certificates, image pulls and operator reconciliation all assume someone is watching. A broker under systemd with a local configuration file keeps running for a year without anyone.
- **The path is latency-critical.** Overlay networking, service routing and pod rescheduling add jitter and the occasional multi-second gap. A path measured in milliseconds belongs on host networking, a fixed node or off the cluster.
- **The broker is the bridge between networks.** A router that straddles a site LAN and an overlay network needs stable interfaces and addresses on both. Host networking on a pinned pod works, but at that point it is a systemd service wearing a pod.
:::

### Run a Single-Node Broker Under systemd

For a single node, run the broker as a container under systemd with Quadlet, Podman's systemd generator. You keep image-based delivery and pinned versions, and the init system owns boot order, restarts and logs. [The Podman manual](/docs/podman/) covers Quadlet in depth; this example runs NATS.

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

Generate the unit:

```console
$ sudo systemctl daemon-reload
```

Start it:

```console
$ sudo systemctl start nats.service
```

Prove the restart policy by killing the container's main process:

```console
$ sudo podman kill --signal KILL systemd-nats
```

Confirm it came back:

```console
$ sudo systemctl status nats.service
```

`Network=host` is deliberate for a broker on an edge node: it binds to the site LAN and any overlay interface directly, with no address translation between the broker and the address it advertises.

## When It Breaks

These are the failures event-driven systems hit most, named by what you see. Broker-specific failures (a broker that will not start, a refused connection) live in each broker's manual.

### The Same Event Is Processed Twice

Symptom: a customer is charged twice, a row appears twice, or a counter runs high after a restart or rebalance.

Likely causes, in order: a consumer crashed or was rebalanced after doing the work but before acknowledging or committing its offset, so the broker redelivered; a producer retried after a timeout whose original send had succeeded; the outbox relay published a row twice after a crash. All three are at-least-once delivery working as designed.

Fix it in the consumer, not the broker: record processed event IDs in the same transaction as the side effect, as in [Idempotent Consumers](#idempotent-consumers). Then test it on purpose by replaying a batch of events and confirming nothing changes.

### Consumer Lag Keeps Growing

Symptom: lag climbs on one consumer group while CPU on its pods looks idle.

Read the group's lag per partition on Kafka:

```console
$ kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>
```

The same question on Redpanda's own tool:

```console
$ rpk group describe <group>
```

Read pending and unacknowledged counts on a NATS JetStream consumer:

```console
$ nats consumer info <stream> <consumer>
```

The usual causes: a slow downstream call inside the consumer, a poison message being retried instead of dead-lettered, or fewer partitions than the replica count you scaled to. Fix the partition count before adding a seventh replica to a six-partition topic; it will sit idle. [The Kafka manual](/docs/kafka/) and [the NATS manual](/docs/nats/) cover lag on each system in depth.

### Messages Published, Nothing Arrives

Symptom: the producer logs success and no consumer ever sees the message.

First confirm the broker received it. On Kafka or Redpanda, read the topic's partition end offsets:

```console
$ rpk topic describe <topic> -p
```

On RabbitMQ, read queue depth directly:

```console
$ rabbitmqctl list_queues name messages consumers
```

On MQTT, subscribe to the exact topic filter from a second terminal, then publish a known test message:

```console
$ mosquitto_sub -h <host> -t '<topic>' -v
```

If the message reaches the broker but never the consumer, suspect an access policy denial (check it per system, never assume it from a quiet log), a topic name mismatch (wildcards and case sensitivity differ by system), or a consumer group where another member holds the partition. [The MQTT manual](/docs/mqtt/) and [the Zenoh manual](/docs/zenoh/) each walk through this failure on their system.

### One Bad Message Stops a Consumer

Symptom: a consumer restarts in a loop, or its lag grows behind one offset that never advances.

Cause: a poison message, such as a malformed payload or an event for a record that no longer exists. The consumer fails, does not acknowledge, receives the same message again and fails again.

Bound retries, then move the message to a dead-letter queue or topic with its error and move on. Alert on dead-letter depth, and give someone the job of reading it.

### Events Arrive Out of Order

Symptom: a consumer applies "order shipped" before "order placed", or a status flips back to an older value.

Likely causes, in order: events for one entity were published with different partition keys, so they landed in different ordered lanes; the consumer processes a partition with several threads; a producer retried a failed send after a later one succeeded.

Key every event by its entity ID, process each partition sequentially, and on Kafka keep the idempotent producer on so retries cannot reorder a partition. Where order can still break, carry a version or sequence number per entity in the event and have the consumer ignore anything older than what it already applied.

### A Saga Stops Halfway

Symptom: an order sits in a pending state forever: the payment went through but no shipment was booked, and nothing compensated.

Cause: a step's event was lost or its consumer was down, and nothing was watching the saga as a whole. This is the usual failure of choreography.

Give every saga step a deadline. With an orchestrator, record each saga's current step and run a periodic query for sagas past their deadline that either retries the step or starts compensation. Alert on the count of stuck sagas.

### Disk Filling on a Log-Based Broker

Symptom: a Kafka, Redpanda or Pulsar broker's data volume approaches full, or a free-space alert fires.

Check retention settings against actual volume, not against what you meant to set:

```console
$ kafka-configs.sh --bootstrap-server <host:9092> --entity-type topics --entity-name <topic> --describe
```

The usual causes: a topic with unbounded or very long retention that nobody revisited, or a log that grows faster than the retention you sized for. When the disk that fills is the database's rather than the broker's, check for a stalled CDC slot on PostgreSQL:

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained FROM pg_replication_slots;"
```

An inactive slot with a large `retained` value is holding write-ahead log for a consumer that stopped. Restart the consumer, or drop the slot if the consumer is gone for good, and set `max_slot_wal_keep_size` so it cannot happen again.

### A Queue Backs Up and Workers Sit Idle

Symptom: RabbitMQ queue depth rises while every declared consumer shows as connected and idle.

Read the queue's depth and consumer count:

```console
$ rabbitmqctl list_queues name messages consumers
```

Check for unacknowledged messages holding each channel's prefetch window:

```console
$ rabbitmqctl list_channels name messages_unacknowledged
```

A consumer that received messages and never acknowledged them holds its whole prefetch window, and the broker sends it nothing more. Find the consumer that stopped acknowledging, fix it, and reject or requeue its messages explicitly rather than restarting it and hoping.

## Quick Reference

| Question | Command |
| --- | --- |
| Kafka consumer lag | `kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>` |
| Kafka topic retention | `kafka-configs.sh --bootstrap-server <host:9092> --entity-type topics --entity-name <topic> --describe` |
| Redpanda consumer lag | `rpk group describe <group>` |
| Redpanda partition end offsets | `rpk topic describe <topic> -p` |
| NATS JetStream consumer state | `nats consumer info <stream> <consumer>` |
| NATS JetStream stream state | `nats stream info <stream>` |
| RabbitMQ queue depth | `rabbitmqctl list_queues name messages consumers` |
| RabbitMQ unacknowledged messages | `rabbitmqctl list_channels name messages_unacknowledged` |
| MQTT subscribe test | `mosquitto_sub -h <host> -t '<topic>' -v` |
| MQTT publish test | `mosquitto_pub -h <host> -t '<topic>' -m '<message>'` |
| Pulsar topic stats | `pulsar-admin topics stats <topic>` |
| PostgreSQL CDC slot lag | `psql -c "SELECT slot_name, active, restart_lsn FROM pg_replication_slots;"` |
| Strimzi Kafka status | `kubectl get kafka -n <namespace>` |
| KEDA-created HPA state | `kubectl get hpa -n <namespace>` |

Design checklist:

- [ ] Each stream has a named model: queue, pub/sub, log or key-value with watch.
- [ ] Every event carries a unique ID from the source, and every consumer is idempotent on it.
- [ ] Events are keyed by entity ID wherever order matters.
- [ ] Database changes that must emit events use an outbox or CDC, never write then publish.
- [ ] Event schemas change additively, and the contract is written down.
- [ ] Every queue has a size or age bound and a dead-letter path.
- [ ] Every saga step has a deadline and a compensating action.
- [ ] Each topic has an expected-versus-actual counter at the consumer.

## Sources

- [CloudEvents specification 1.0.2](https://github.com/cloudevents/spec/blob/v1.0.2/cloudevents/spec.md): required attributes and the `source` plus `id` uniqueness rule.
- [AsyncAPI specification 3.1.0](https://www.asyncapi.com/docs/reference/specification/v3.1.0): the format for describing channels, operations and messages.
- [Apache Kafka documentation](https://kafka.apache.org/documentation/#semantics): delivery semantics, transactions and the idempotent producer.
- [NATS JetStream](https://docs.nats.io/nats-concepts/jetstream): streams, retention policies, consumers and the duplicate window.
- [MQTT 5.0 specification (OASIS)](https://docs.oasis-open.org/mqtt/mqtt/v5.0/mqtt-v5.0.html): QoS levels and retained messages.
- [RabbitMQ 4.0.1 release notes](https://github.com/rabbitmq/rabbitmq-server/releases/tag/v4.0.1): removal of classic queue mirroring.
- [RabbitMQ quorum queues](https://www.rabbitmq.com/docs/quorum-queues): the replicated queue type.
- [Debezium outbox event router](https://debezium.io/documentation/reference/stable/transformations/outbox-event-router.html): CDC from an outbox table.
- [PostgreSQL replication settings](https://www.postgresql.org/docs/current/runtime-config-replication.html): `max_slot_wal_keep_size` and replication slot behavior.
- [Strimzi deploying and managing guide](https://strimzi.io/docs/operators/latest/deploying): listener types, the `tlsroute` listener and the `ingress` deprecation.
- [KEDA Apache Kafka scaler](https://keda.sh/docs/2.21/scalers/apache-kafka/): `lagThreshold`, `allowIdleConsumers` and the partition cap.
- [Strimzi releases](https://github.com/strimzi/strimzi-kafka-operator/releases), [KEDA releases](https://github.com/kedacore/keda/releases), [Apache Pulsar releases](https://github.com/apache/pulsar/releases) and [Zenoh releases](https://github.com/eclipse-zenoh/zenoh/releases): current versions.
- [Redpanda release notes](https://docs.redpanda.com/streaming/current/reference/releases/redpanda/) and [EMQX Enterprise 6 changes](https://docs.emqx.com/en/emqx/latest/changes/changes-ee-v6.html): current versions.

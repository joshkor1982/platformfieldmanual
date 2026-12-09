---
title: "Event-Driven Architecture Field Manual"
description: "Queue, pub/sub, log and key-value models; delivery guarantees; the outbox, CDC, event sourcing and saga patterns; a transport decision table; and running brokers on Kubernetes."
sidebar:
  label: "Event-Driven Architecture"
  order: 50
---

## About This Manual

This is a soft-topic manual: there is no single binary to run `-version` against. It covers
the messaging models, the delivery guarantees, the patterns that keep an event-driven system
correct, and a comparison of the transports you actually choose between in the field.

The transport comparisons and the Kubernetes operator details were checked on 9 December
2026 against each project's own release notes and documentation. Versions current on that
date: Zenoh 1.10, Mosquitto 2.1, EMQX 6.3, Apache Kafka 4.4, Redpanda 26.3, NATS Server 2.15,
RabbitMQ 4.4, Apache Pulsar 5.0, the Strimzi Kafka operator 1.2, and KEDA 2.21. Every CLI
command shown is a real, current command for the project named; where a flag could not be
confirmed against current documentation, it was left out rather than guessed.

## Request/Response or Events

An event-driven system tells the rest of the world what happened and lets each consumer
decide what to do about it. That one inversion buys decoupling, fan-out, and tolerance of a
slow or absent consumer. It also costs you a stateful broker to operate, an ordering problem,
and a failure mode where nothing errors and nothing arrives.

| | Request/response | Events |
| --- | --- | --- |
| Coupling | Caller knows the callee, its address, and its API | Producer knows a topic; consumers are unknown to it |
| Timing | Both sides must be up at the same moment | A consumer may be down, slow, or not yet written |
| Failure signal | Loud and local: timeout, 5xx, connection refused | Often silent: published, delivered nowhere |
| Fan-out | n calls, n failure modes, written by the caller | Free at the broker |
| Answer | You get one | You get none unless you build a reply path |
| Debugging | `curl`, `tcpdump`, a stack trace | Broker metrics and per-topic counters you built yourself |

Use request/response when the caller needs an answer to proceed: a query, a validation, a
command that must be accepted or refused right now. Use events when the producer should not
care who is listening, when consumers come and go, when a slow consumer must not stall the
producer, or when one fact feeds several independent downstream jobs. Most real systems are
both: commands in, events out.

## Pick a Starting Point

If you already know the model you need, skip to its section. If not, work this list in order.

| Question | Answer Routes To |
| --- | --- |
| Does a consumer need history it was not connected for? | [The Four Messaging Models](#the-four-messaging-models), log |
| Must each message be handled exactly once by one of several workers? | [The Four Messaging Models](#the-four-messaging-models), queue |
| Does the data need to reach every current listener, nothing more? | [The Four Messaging Models](#the-four-messaging-models), pub/sub |
| Do you need the current value of something, pushed on change? | [The Four Messaging Models](#the-four-messaging-models), key-value with watch |
| You know the model, now which system? | [Choosing a Transport](#choosing-a-transport) |
| You have a transport, now where does it run? | [Running Brokers on Kubernetes](#running-brokers-on-kubernetes) |

## The Four Messaging Models

### Queue: Point to Point, Competing Consumers

Each message goes to exactly one consumer in a group and is removed on acknowledgment. This
is work distribution, not broadcast. RabbitMQ classic and quorum queues, NATS JetStream with
work-queue retention, and SQS all implement it.

Good for jobs and tasks, anything where doing the work twice is the failure you are avoiding.
The bite: no replay once a message is acknowledged, and a poison message loops forever until
you configure a dead-letter path.

### Pub/Sub: Fan-Out, Usually Ephemeral

Each message goes to every subscriber connected right now. A subscriber that is not connected
misses it. MQTT at QoS 0, core NATS, Zenoh, DDS, and Redis pub/sub all work this way.

Good for live telemetry and position updates, anything where the newest value supersedes the
old one. The bite: a late joiner sees nothing until the next publish, and a disconnected
subscriber loses the gap unless something else stores it.

### Log: Append-Only, Consumer-Tracked Offsets

Messages append to a durable, ordered, partitioned log. Consumers track their own position
and can rewind. Kafka, Redpanda, Pulsar, NATS JetStream with limits retention, and Redis
Streams all implement this.

Good for replay, audit, rebuilding derived state, and feeding several independent pipelines at
different speeds. The bite: ordering holds only within one partition, retention is a disk
budget you will eventually exceed, and a log is heavy to run on one small box.

### Key-Value With Watch: Latest State, Change Notification

The store holds the current value per key and pushes changes to anyone watching. etcd, NATS
KV, Consul, and Zenoh storages with queryables all do this; MQTT retained messages are a
degenerate form of it.

Good for configuration, desired state, presence, "what is the current value of this." The
bite: intermediate values are coalesced away, which is correct for state and wrong for an
audit trail.

:::tip[Pick by the question the consumer asks]
"Do this once" is a queue. "Tell me as it happens" is pub/sub. "Show me everything since
Tuesday" is a log. "What is it right now" is key-value with watch. A design that needs two of
these usually wants two mechanisms, not one mechanism stretched to cover both.
:::

## Delivery Semantics

**At most once.** Fire and forget: fast, lossy, no duplicates. Correct for high-rate telemetry
where the next sample replaces the lost one.

**At least once.** The sender retries until acknowledged. Nothing is lost across the hop, but
every retry can produce a duplicate. This is the realistic default for anything you care
about.

**Exactly once.** Exists only inside a boundary one system controls end to end, such as a
Kafka transaction from topic to topic. The moment a side effect leaves that boundary (a
database write, an HTTP call, a message to a different system), you are back to at least once
plus idempotent consumers.

The working rule: design for at least once, and make every consumer idempotent. Give each
event a stable ID at the source, store processed IDs or use a natural upsert keyed on that ID,
and a duplicate becomes a no-op.

Two more properties matter as much as the delivery guarantee itself:

- **Ordering.** Global order rarely matters and does not scale. Order per entity, per device,
  per account, usually does. Partition or key by entity ID so every event for one entity lands
  in one ordered lane.
- **Freshness versus completeness.** A ledger wants every event. A live dashboard wants the
  newest event and nothing stale. Replaying a backlog of old state after a reconnect can paint
  a picture that was already wrong by the time it arrives. Decide per stream, and set
  retention, TTL, and replay policy to match.

## The Core Patterns

### Transactional Outbox

**Problem.** You must update your database and publish an event, and doing both atomically is
a distributed transaction you do not have. Write then publish loses the event on a crash.
Publish then write announces something that never happened.

**Pattern.** In the same local transaction as the state change, insert the event into an
`outbox` table. A separate relay process reads the outbox and publishes, marking rows sent.
The relay is at least once, so consumers dedupe on event ID.

This fits almost any deployment: the outbox is a durable local queue that survives a dead
network path, and the relay drains it when the broker comes back.

### Change Data Capture

**Problem.** You need events from a system you cannot change, or you want the outbox pattern
without writing a relay yourself.

**Pattern.** Tail the database's own replication log (Postgres logical decoding, MySQL
binlog) and turn row changes into events. Debezium is the standard tool for this; paired with
the outbox pattern, it reads the outbox table and routes rows to topics.

The bite: a stalled CDC consumer holds a Postgres replication slot open, and the slot holds
WAL on disk until the volume fills. Monitor slot lag as a disk alarm, not a data alarm.

### Event Sourcing

**Problem.** You need full history, an audit trail, and the ability to rebuild state as of any
point in time.

**Pattern.** The event log is the source of truth. Current state is a projection computed by
folding the events. Snapshots bound how long a rebuild takes.

The bite: schema evolution of years-old events, projections that drift from each other, and
the temptation to query the log as if it were a database. Use this where the history itself is
the product, such as a ledger or a custody chain, not as a default choice.

### Sagas

**Problem.** A business operation spans several services, each with its own database, and
there is no distributed transaction to span them.

**Pattern.** A sequence of local transactions, each publishing an event that triggers the
next, with a compensating action defined for every step. Choreography has each service react
to the previous event, with no coordinator. Orchestration has a coordinator issue commands
and track state.

Prefer orchestration. A choreographed saga looks elegant on a whiteboard and is untraceable at
2 a.m., because the flow exists only as the sum of every service's subscriptions.

### Supporting Patterns

- **Dead-letter queue.** After n failed attempts, park the message with its error so the
  stream keeps moving. Alert on DLQ depth.
- **Idempotency key.** The event ID, carried end to end and checked at every side effect.
- **Claim check.** Put a large payload in object storage and publish a reference to it.
  Brokers are for small messages.
- **Store and forward.** Append locally first, forward when the link returns. The outbox
  pattern, generalized to any producer.

:::danger[The anti-patterns that cost the most hours]
- **Events as remote procedure calls.** Publishing a command and waiting for its completion
  event is request/response with worse failure semantics. If you need the answer now, call
  something directly.
- **The silent publish.** A publish call that returns success into a dead session, or a
  message a broker policy quietly refuses, arrives nowhere and logs nowhere. Build expected
  versus actual counters per topic, at the subscriber, before you trust the fabric.
- **Unbounded queues.** A buffer with no limit is an outage scheduled for later: the disk
  fills, the process is killed for memory, or the backlog replays stale data for an hour.
  Every queue gets a size or age bound and an explicit drop policy.
- **Fat events coupling everyone to one schema.** Every consumer breaks when the producer
  changes a field. Publish versioned, minimal events and let consumers fetch detail they
  need.
- **The shared database behind the events.** Two services exchanging events while also reading
  each other's tables are coupled twice. Pick one.
- **Global ordering assumptions.** A consumer that assumes event B always follows event A
  across partitions or topics will be wrong under load, retries, and reconnects.
- **The fabric as a dependency of the hot path.** If a broker outage stops data capture, the
  broker has become part of your sensor. Read, enqueue locally, and let a separate task own
  the broker connection, so a fabric outage becomes latency, not loss.
:::

## Choosing a Transport

Eight systems cover almost every messaging requirement you will meet. They overlap at the
brochure level and diverge sharply in the field: what they keep when a consumer is gone, how
much hardware they want, and how many things can break overnight.

| System | Model | Delivery | Replay | Footprint | Ops weight |
| --- | --- | --- | --- | --- | --- |
| **Zenoh** | Pub/sub, query, storage; peer, client, or routed | Best effort or reliable per hop; no broker-side persistence by default | Only via storage plugins or application queryables | Tiny: single binary router, runs on microcontrollers | Low to medium |
| **MQTT** (Mosquitto, EMQX) | Pub/sub through a broker, retained last value | QoS 0, 1, 2 per hop; persistent sessions | Retained message only (last value per topic) | Mosquitto: a few MB of RAM. EMQX: a cluster | Low (Mosquitto) to medium (EMQX) |
| **Kafka** (and Redpanda) | Partitioned durable log | At least once; exactly once inside a Kafka transaction | Full, by offset or time, within retention | Heavy: JVM, disks, three brokers for real durability. Redpanda is lighter, no JVM | High |
| **NATS** (core and JetStream) | Core: pub/sub, request/reply. JetStream: streams, KV, object store | Core: at most once. JetStream: at least once, dedupe window | JetStream: full, by sequence or time | Small: single Go binary | Low to medium |
| **RabbitMQ** | Queues and exchanges; streams since 3.9 | At least once with publisher confirms and acks | Streams only; classic and quorum queues delete on ack | Medium: Erlang VM, quorum queues want three nodes | Medium |
| **Pulsar** | Log plus queue semantics, tiered storage | At least once; effectively once with dedup | Full, with tiered offload to object storage | Heavy: brokers, BookKeeper, a metadata store | Very high |
| **DDS** (incl. ROS 2) | Data-centric pub/sub with typed topics and QoS | Best effort or reliable; durability QoS for late joiners | Durability QoS (transient local) for recent history | Small per node; no broker | Medium |
| **Redis Streams** | Append-only log with consumer groups | At least once with explicit `XACK` | Full, within `MAXLEN` trimming | Small if Redis is already there | Low, until memory or persistence bites |

Reading the columns: replay decides most arguments. If an offline consumer must see what it
missed, you need a log or a storage layer beside a pub/sub fabric. Footprint and ops weight are
what you pay every week, not on day one: count the stateful tiers.

### Pick This When

**Zenoh** when the data is live telemetry over unreliable links, nodes should talk directly on
a LAN and through routers across a WAN, and you want one fabric from a small device to a
datacenter. Add a storage only where replay is required.

**MQTT** with many small devices, a hub-and-spoke shape, and existing tooling expectations.
Mosquitto for one site; EMQX when you need clustering and a management plane.

**Kafka** when the log is the product: audit, replay, many independent pipelines at different
speeds, stream processing, CDC from databases. Redpanda when you want Kafka's wire protocol
with one binary and no JVM.

**NATS** when you want one small binary that does pub/sub, request/reply, durable streams, and
key-value, and disconnected sites must catch up when the link returns. The best general answer
for a hub with many edge sites.

**RabbitMQ** for task queues with rich routing, per-message acknowledgment, dead-lettering, and
priorities. Use quorum queues, not classic mirrored queues.

**Pulsar** for multi-tenant, geo-replicated logs at large scale with tiered storage, and you
have a team to run it.

**DDS** inside a robotics or vehicle stack on one LAN, with typed data and hard QoS needs.
Bridge it out with something else; do not stretch DDS multicast discovery across a WAN.

**Redis Streams** when Redis is already in the stack, volume is modest, and you want a log
without adding a system. Treat it as a convenience, not a backbone.

:::caution[What none of them do for you]
None of these transports tell you that a subscriber silently received nothing. Access-policy
denials, dead sessions, and mismatched topic names all look like success at the publisher.
Whichever you pick, build per-topic expected versus actual counters at the consumer side.
:::

### Decision Path

1. Does a consumer need history it was not connected for? Yes: a log (Kafka, Redpanda,
   JetStream, Pulsar, Redis Streams). No: continue.
2. Must each message be processed exactly once by one of several workers? Yes: a queue
   (RabbitMQ, JetStream work queue). No: continue.
3. Does it need to run on small hardware over unreliable links? Yes: Zenoh, MQTT, or NATS with
   leaf nodes. No: continue.
4. Is it a typed robotics or vehicle bus on one LAN? Yes: DDS. No: NATS or MQTT, whichever
   your devices already speak.
5. Before committing: count the stateful tiers you will operate, and confirm someone on the
   team can debug each one with the network down.

## Running Brokers on Kubernetes

Brokers are stateful, network-identity-sensitive services, exactly the class of workload
Kubernetes handles least gracefully by default. They run well on Kubernetes with an operator,
stable storage, and a deliberate plan for how clients outside the cluster reach each broker.
Without those three, you have moved a working broker onto a platform that will reschedule it,
renumber it, and hide it behind a NAT.

### Use the Operator

| System | Operator or Chart | What It Manages |
| --- | --- | --- |
| Kafka | Strimzi (CNCF, 1.2 current) | `Kafka`, `KafkaNodePool`, `KafkaTopic`, `KafkaUser`, Connect, MirrorMaker 2 |
| Redpanda | Redpanda Operator / Helm chart | Clusters, topics, users |
| NATS | Official Helm chart plus NACK | Server StatefulSet; `Stream`, `Consumer`, `KeyValue` resources declaratively |
| RabbitMQ | Cluster Operator plus Messaging Topology Operator | `RabbitmqCluster`; queues, exchanges, bindings, users, policies |
| MQTT | EMQX Operator for EMQX; plain Deployment for Mosquitto | EMQX clusters |
| Pulsar | Apache Pulsar Helm chart | Brokers, BookKeeper, metadata store, proxy |
| Zenoh | No official operator; Deployment or StatefulSet with a config map | Routers |
| Redis Streams | Your existing Redis operator or chart | Redis |

List a running Strimzi-managed cluster's status:

```console
$ kubectl get kafka -n messaging
```

Describe a KafkaTopic the operator reconciles:

```console
$ kubectl describe kafkatopic <topic> -n messaging
```

Whatever the system: pin chart and image versions by digest in a disconnected environment, set
`PodDisruptionBudgets` so a node drain never takes quorum, use storage you have actually tested
a node loss with, and spread replicas with topology spread constraints.

### The External-Listener Problem

Inside the cluster, clients reach brokers by Service DNS and everything works. The pain starts
when producers live outside the cluster: edge nodes, sensors on a site LAN, a partner network.

Partitioned brokers advertise per-broker addresses: a Kafka or Redpanda client bootstraps from
one address, receives metadata listing each broker's advertised address, and then connects
directly to the broker that owns each partition. Every broker needs an address the client can
reach, so a single load balancer in front of the cluster is not enough. Bare metal compounds
this: a `Service` of type `LoadBalancer` stays `Pending` forever unless something implements
it.

The options, in the order to try them:

- **MetalLB (or kube-vip) plus per-broker LoadBalancer Services.** MetalLB hands out addresses
  from a pool on the site LAN or announces them over BGP. Strimzi's `type: loadbalancer`
  listener creates one Service per broker plus a bootstrap Service. This is the cleanest
  bare-metal answer.
- **NodePort listeners.** Strimzi's `type: nodeport` advertises each broker as a node address
  plus a port. Works without MetalLB, but the advertised address is the node the broker pod
  runs on; when the pod moves, clients follow the new metadata, and your firewall rules must
  allow every node and port. Pin addresses with per-broker `advertisedHost` overrides when a
  node's default address is not the one clients can reach.
- **Ingress with TLS passthrough** when you already run an ingress controller that supports SNI
  passthrough. Adds a hop and a dependency.
- **Single-address protocols are easier.** MQTT, NATS, RabbitMQ, and Zenoh clients talk to any
  node and the cluster routes internally, so one LoadBalancer Service is enough. Only
  partitioned logs need per-broker addressing.

:::caution[The symptom]
"The client connects, then every produce times out" is almost always an advertised address the
client cannot reach. Check what the broker advertises before you check anything else.
:::

### Scaling Consumers With KEDA

The Horizontal Pod Autoscaler scales on CPU and memory, the wrong signal for a consumer. A
consumer falling behind is idle on CPU while lag grows. KEDA (2.21 current) scales on the
backlog itself: Kafka consumer group lag, NATS JetStream consumer pending, RabbitMQ queue
length, Redis Streams pending entries, and Pulsar backlog, among others.

A Kafka-lag `ScaledObject`:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: track-archiver
spec:
  scaleTargetRef:
    name: track-archiver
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

Read the HPA KEDA creates behind the scenes:

```console
$ kubectl get hpa -n messaging
```

Rules that keep it sane:

- **Partitions cap useful replicas.** On a six-partition topic, a seventh consumer sits idle.
  KEDA's Kafka scaler stops at the partition count unless you set `allowIdleConsumers`. Do
  not set it.
- **Scaling triggers rebalances.** Every scale event rebalances the consumer group. Set a
  scale-down stabilization window under `advanced.horizontalPodAutoscalerConfig.behavior` and
  a modest `maxReplicaCount`, or the autoscaler and the rebalance protocol will oscillate.
- **Scale to zero only for batch work.** For a live stream, `minReplicaCount: 1` avoids a
  cold-start delay on the first message after a quiet period.
- **Use `TriggerAuthentication`** for broker credentials. Never inline them in the
  `ScaledObject`.

### Do Not Put It on Kubernetes When

:::danger[The explicit list]
- **The site is a single node.** Kubernetes schedules across machines; with one machine there
  is nothing to schedule, and you pay the control plane's memory, certificates, and datastore
  for no failover.
- **The hardware is constrained.** A small board running a broker and a capture process has
  no headroom for a control plane, a CNI, and an ingress controller. Mosquitto or a Zenoh
  router needs a few megabytes; the platform under it should not need hundreds.
- **The site is disconnected for long periods.** Expiring certificates, image pulls, and
  operator reconciliation all assume someone is watching. A broker under systemd with a local
  config file keeps running for a year without anyone.
- **The path is latency-critical.** Overlay networking, service routing, and pod rescheduling
  add jitter and the occasional multi-second gap. A path measured in milliseconds belongs on
  host networking, a fixed node, or off the cluster entirely.
- **The broker is the bridge between networks.** A router that straddles a site LAN and a mesh
  needs stable interfaces and addresses on both. Host networking on a pinned pod works, but at
  that point it is a systemd service wearing a pod.
:::

### The systemd Alternative

For a single node, run the broker as a container under systemd with Quadlet. You keep
image-based delivery and pinned versions, and the init system owns boot order, restarts, and
logs.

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

`Network=host` is deliberate for a broker on an edge node: it binds to the site LAN and any
overlay interface directly, with no NAT between the broker and the address it advertises.

## When It Breaks

### Consumer Lag Keeps Growing

Symptom: a dashboard shows lag climbing on one consumer group while CPU on its pods looks
idle.

Read the group's lag per partition on Kafka or Redpanda:

```console
$ kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>
```

The same question on Redpanda's own tool:

```console
$ rpk group describe <group>
```

Read pending and ack-pending counts on a NATS JetStream consumer:

```console
$ nats consumer info <stream> <consumer>
```

The usual causes: too few partitions for the replica count you scaled to, a slow downstream
call inside the consumer, or a poison message the consumer keeps retrying instead of
dead-lettering. Fix the partition count before adding a seventh replica to a six-partition
topic; it will sit idle.

### Messages Published, Nothing Arrives

Symptom: the producer logs success and no consumer ever sees the message.

Confirm the topic actually received it. On Kafka or Redpanda, read the log end offset:

```console
$ rpk topic describe <topic> -p
```

On RabbitMQ, read queue depth directly:

```console
$ rabbitmqctl list_queues name messages consumers
```

On MQTT, subscribe to the exact topic filter from a second terminal and publish a known test
message:

```console
$ mosquitto_sub -h <host> -t '<topic>' -v
```

If the message shows up in the broker but never at the consumer, suspect an access policy
denial (checked separately per system, never assumed from a quiet log), a topic name mismatch
(wildcards and case sensitivity differ by system), or a consumer group that already has
another member holding the partition.

### Disk Filling on a Log-Based Broker

Symptom: a Kafka, Redpanda, or Pulsar broker's data volume is approaching full, or an alert
fires on free space.

Check retention settings against actual volume, not against what you intended to set:

```console
$ kafka-configs.sh --bootstrap-server <host:9092> --entity-type topics --entity-name <topic> --describe
```

The usual causes: a topic with unbounded or very long retention that nobody revisited, a CDC
consumer holding a database replication slot open (which is a database disk problem dressed as
a broker problem), or a consumer group that stopped committing offsets, which some systems
read as "never delete, nobody has read it yet."

### A Queue Backs Up and Workers Sit Idle

Symptom: RabbitMQ queue depth rises while all declared consumers show as connected and idle.

Read the queue's consumer count and whether any consumer has it exclusively locked:

```console
$ rabbitmqctl list_queues name messages consumers
```

Check for a stuck unacknowledged message holding the prefetch window:

```console
$ rabbitmqctl list_channels name messages_unacknowledged
```

A single unacknowledged message can stall an entire prefetch window on some client
configurations. Requeue or reject it explicitly rather than restarting the consumer and hoping.

## Cheat Sheet

| Question | Command |
| --- | --- |
| Kafka/Redpanda consumer lag | `kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>` |
| Redpanda consumer lag, native tool | `rpk group describe <group>` |
| Redpanda topic end offsets | `rpk topic describe <topic> -p` |
| NATS JetStream consumer state | `nats consumer info <stream> <consumer>` |
| NATS JetStream stream state | `nats stream info <stream>` |
| RabbitMQ queue depth | `rabbitmqctl list_queues name messages consumers` |
| RabbitMQ unacked messages | `rabbitmqctl list_channels name messages_unacknowledged` |
| MQTT manual subscribe test | `mosquitto_sub -h <host> -t '<topic>' -v` |
| MQTT manual publish test | `mosquitto_pub -h <host> -t '<topic>' -m '<message>'` |
| Pulsar topic stats | `pulsar-admin topics stats <topic>` |
| Strimzi-managed Kafka status | `kubectl get kafka -n <namespace>` |
| Strimzi topic status | `kubectl describe kafkatopic <topic> -n <namespace>` |
| KEDA-created HPA state | `kubectl get hpa -n <namespace>` |

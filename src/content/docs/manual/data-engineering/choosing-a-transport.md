---
title: Choosing a Transport
description: "Zenoh, MQTT, Kafka, NATS, RabbitMQ, Pulsar, DDS, and Redis Streams compared on model, delivery, replay, footprint, edge fit, and operational weight, with verdicts and scenario calls."
sidebar:
  order: 2
  badge: { text: 'solid', variant: 'success' }
---

Eight systems cover almost every messaging requirement you will meet. They overlap at the
brochure level and diverge sharply in the field: what they keep when a consumer is gone, how
much hardware they want, and how many things can break at 2am. This page is the comparison
and the call. Read [Event-Driven Architecture](/manual/data-engineering/event-driven-architecture/)
first if the models (queue, pub/sub, log, key-value with watch) are not yet second nature.

Versions current as of late 2026: Zenoh 1.10, Mosquitto 2.1, EMQX 6.3, Kafka 4.4 (KRaft only),
Redpanda 26.2, NATS server 2.15, RabbitMQ 4.4, Pulsar 5.0.

## The table

| System | Model | Delivery | Replay | Footprint | Edge fit | Ops weight |
|---|---|---|---|---|---|---|
| **Zenoh** | Pub/sub, query, storage; peer, client, or routed | Best effort or reliable per hop; no broker-side persistence by default | Only via storage plugins or app-level queryables | Tiny: single binary router, runs on microcontrollers (zenoh-pico) | Excellent: peer-to-peer, survives partition, low overhead on thin links | Low to medium: simple to start, routing and ACLs need care |
| **MQTT** (Mosquitto, EMQX, HiveMQ) | Pub/sub through a broker, retained last value | QoS 0, 1, 2 per hop; persistent sessions | Retained message only (last value per topic) | Mosquitto: a few MB of RAM. EMQX: a cluster | Excellent: designed for unreliable links and small devices | Low (Mosquitto) to medium (EMQX cluster) |
| **Kafka** (and Redpanda) | Partitioned durable log | At least once; exactly once inside Kafka transactions | Full, by offset or time, within retention | Heavy: JVM, disks, three brokers for real durability. Redpanda is lighter, no JVM | Poor at the tactical edge; fine at a regional hub | High: partitions, rebalances, retention, upgrades |
| **NATS** (core and JetStream) | Core: pub/sub, request/reply. JetStream: streams, KV, object store | Core: at most once. JetStream: at least once, dedupe window | JetStream: full, by sequence or time | Small: single Go binary, ~20 MB | Very good: leaf nodes bridge disconnected sites to a hub | Low to medium: clustering and JetStream need planning |
| **RabbitMQ** | Queues and exchanges (routing); streams since 3.9 | At least once with publisher confirms and acks | Streams only; classic and quorum queues delete on ack | Medium: Erlang VM, quorum queues want three nodes | Fair: shovel and federation bridge sites | Medium: Erlang clustering, partitions, memory alarms |
| **Pulsar** | Log plus queue semantics (shared subscriptions), tiered storage | At least once; effectively once with dedup | Full, with tiered offload to object storage | Heavy: brokers, BookKeeper, metadata store | Poor at the edge; geo-replication is its strength | Very high: three distinct stateful tiers |
| **DDS** (incl. ROS 2) | Data-centric pub/sub with typed topics and QoS policies | Best effort or reliable; durability QoS for late joiners | Durability QoS (transient local) for recent history | Small per node; no broker | Good on a LAN; multicast discovery struggles over WAN and VPN | Medium: QoS matching and discovery are subtle |
| **Redis Streams** | Append-only log with consumer groups | At least once with explicit `XACK` | Full, within `MAXLEN` trimming | Small if Redis is already there | Fair: one process, memory-bound | Low, until memory or persistence bites |

Reading the columns:

- **Replay** is the column that decides most arguments. If a consumer that was offline for
  an hour must see that hour, you need a log (Kafka, JetStream, Pulsar, Redis Streams,
  RabbitMQ streams) or you need to build storage beside a pub/sub fabric.
- **Edge fit** means: runs on a single small box, tolerates a link that drops for minutes or
  days, and keeps working locally while partitioned.
- **Ops weight** is what you pay every week, not on day one. Count the stateful tiers.

## Pick this when

**Zenoh** when the data is live telemetry crossing unreliable links, nodes should talk
directly on a LAN and through routers across the WAN, and you want one fabric from a
microcontroller to a datacenter. Add a storage only where replay is required. See the
[Zenoh field guide](/manual/data-engineering/zenoh-field-guide/).

**MQTT** when you have many small devices, a hub-and-spoke shape, and existing tooling
expectations (industrial, IoT, vendor kit that already speaks it). Mosquitto for one site;
EMQX or HiveMQ when you need clustering and a management plane. See the
[MQTT field guide](/manual/data-engineering/mqtt-field-guide/).

**Kafka** when the log is the product: audit, replay, many independent pipelines at
different speeds, stream processing, and CDC from databases. Put it at the regional hub or
the core, never on the tactical node. Redpanda when you want Kafka's API with one binary and
no JVM. See the [Kafka field guide](/manual/data-engineering/kafka-field-guide/).

**NATS** when you want one small binary that does pub/sub, request/reply, durable streams,
and KV, and you need disconnected sites that catch up when the link returns (leaf nodes plus
JetStream). The best general-purpose answer for a hub with many edge sites. See the
[NATS field guide](/manual/data-engineering/nats-field-guide/).

**RabbitMQ** when the requirement is task queues with rich routing, per-message
acknowledgment, dead-lettering, and priorities: classic work distribution. Use quorum queues,
not classic mirrored queues.

**Pulsar** when you need multi-tenant, geo-replicated logs at large scale with tiered
storage, and you have a team to run it. Rarely the field answer.

**DDS** when you are inside a robotics or vehicle stack (ROS 2), on a LAN, with typed data
and hard QoS needs. Bridge it out with something else; do not stretch DDS discovery across a
WAN.

**Redis Streams** when Redis is already in the stack, the volume is modest, and you want a
log without adding a system. Treat it as a convenience, not a backbone.

:::caution[What none of them do for you]
None of these will tell you that a subscriber silently received nothing. Access-policy
denials, dead sessions, and mismatched topic names all look like success at the publisher.
Whichever you pick, build per-topic expected versus actual counters at the consumer side.
:::

## Scenario calls

**1. A sensor network at a disconnected range, ten nodes, links that drop for hours.**
Zenoh routers at each site, peers on the local segment, storage only on the node that must
answer "what happened while we were cut off." Alternative: NATS with a leaf node per site and
a JetStream stream with a short `max-age` for the backfill. Not Kafka: the footprint and the
rebalance behavior under flapping links will cost more than they return.

**2. A regional hub collecting from fifty edge sites for archive and analytics.**
Kafka or Redpanda at the hub, fed by a bridge from whatever the edge speaks (MQTT, Zenoh,
NATS). The hub has power, disks, and staff; the log's replay and multiple consumer groups are
exactly what archive, analytics, and reprocessing need.

**3. A coalition partner who cannot join your mesh needs your fused picture.**
None of the fabrics should span the trust boundary. Publish from a gateway on your side,
one-way out, in a format they already ingest (a standard protocol over TCP, MQTT to a broker
they run, or files). Keep your fabric's ACLs and topology private. See
[One Way Out](/blog/one-way-data-release/).

**4. Job dispatch: a ground station queues processing tasks for three workers.**
RabbitMQ quorum queue, or a NATS JetStream stream with work-queue retention. Each task runs
once, failures dead-letter, workers scale by count. A pub/sub fabric is wrong here because
every worker would get every job.

**5. A vehicle with a ROS 2 stack that must report to a ground control system.**
DDS stays inside the vehicle. A bridge (Zenoh has a mature ROS 2 bridge and is a supported
ROS 2 middleware) carries selected topics over the radio link, with rate limits per topic.
Do not let DDS multicast discovery onto the radio.

**6. One producer, one consumer, both yours, on the same network.**
None of the above. A TCP socket or HTTP with reconnect and a bounded local queue, per
[Choose Boring Transports](/blog/choose-boring-transports/). Escalate to a fabric only when a
second and third consumer, or discovery, actually appear.

## Decision path

1. Does any consumer need history it was not connected for? **Yes:** log (Kafka, JetStream,
   Pulsar, Redis Streams). **No:** continue.
2. Must each message be processed exactly once by one of several workers? **Yes:** queue
   (RabbitMQ, JetStream work queue). **No:** continue.
3. Does it run on small hardware over unreliable links? **Yes:** Zenoh, MQTT, or NATS with
   leaf nodes. **No:** continue.
4. Is it a typed robotics or vehicle bus on one LAN? **Yes:** DDS. **No:** NATS or MQTT,
   whichever your devices already speak.
5. Before committing: count the stateful tiers you will operate, and confirm someone on the
   team can debug each one with the network down.

## See also

- [Pub/Sub on Kubernetes](/manual/data-engineering/pubsub-on-kubernetes/): where to run them
- [Building a Mesh](/manual/platform-engineering/building-a-mesh/): the network these run over

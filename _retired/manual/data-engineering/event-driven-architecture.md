---
title: Event-Driven Architecture
description: "Request/response versus events, the four messaging models, delivery semantics, the core patterns (outbox, CDC, event sourcing, sagas), and the anti-patterns that hurt at the edge."
sidebar:
  order: 1
  badge: { text: 'solid', variant: 'success' }
---

An event-driven system tells the rest of the world **what happened** and lets each consumer
decide what to do about it. That one inversion buys decoupling, fan-out, and tolerance of
slow or absent consumers. It also costs you a stateful broker to operate, an ordering
problem, and a class of failure where nothing errors and nothing arrives. Know which of
those you are buying before you draw the first arrow.

## Request/response or events

| | Request/response | Events |
|---|---|---|
| Coupling | Caller knows the callee, its address, and its API | Producer knows a topic; consumers are unknown to it |
| Time | Both sides up at the same moment | Consumer may be down, slow, or not yet written |
| Failure signal | Loud and local: timeout, 5xx, refused | Often silent: published, delivered nowhere |
| Fan-out | n calls, n failure modes, written by the caller | Free at the broker |
| Answer | You get one | You get none unless you build a reply path |
| Debugging | `curl`, `tcpdump`, a stack trace | Broker metrics, consumer lag, per-topic counters you built |

**Use request/response** when the caller needs an answer to proceed (a query, a validation,
an authorization), when there is one consumer, or when the interaction is a command that must
be accepted or refused now.

**Use events** when the producer should not care who listens, when consumers come and go,
when a slow consumer must not stall the producer, or when the same fact feeds many
downstream jobs (track picture, archive, alerting, analytics).

Most real systems are both: commands in, events out. A sensor gateway accepts a
configuration command over HTTP and publishes its detections as events.

## The four messaging models

### Queue (point-to-point, competing consumers)
Each message is delivered to **one** consumer in a group and removed on acknowledgment.
Work distribution, not broadcast. RabbitMQ classic and quorum queues, NATS JetStream
work-queue retention, SQS.
- Good for: jobs, tasks, anything where doing it twice is the failure.
- Bites: no replay once acked; poison messages loop until you configure a dead-letter path.

### Pub/sub (fan-out, usually ephemeral)
Each message goes to **every** current subscriber. Subscribers that are not connected miss it.
MQTT (QoS 0), core NATS, Zenoh, DDS, Redis pub/sub.
- Good for: live telemetry, position updates, anything where the newest value supersedes the
  old one.
- Bites: a late joiner sees nothing until the next publish; a disconnected subscriber loses
  the gap unless something stores it.

### Log (append-only, consumer-tracked offsets)
Messages are appended to a durable, ordered, partitioned log. Consumers track their own
position and can rewind. Kafka, Redpanda, Pulsar, NATS JetStream with limits retention,
Redis Streams.
- Good for: replay, audit, rebuilding derived state, feeding several independent pipelines
  at different speeds.
- Bites: ordering is per partition only; retention is a disk budget you will exceed; a log
  is heavy to run on one small box.

### Key-value with watch (latest state, change notification)
The store holds the **current** value per key and pushes changes to watchers. etcd, NATS KV,
Consul, Zenoh storages with queryables, MQTT retained messages (a degenerate form).
- Good for: configuration, desired state, presence, "what is the latest position of each
  track."
- Bites: intermediate values are coalesced away, which is correct for state and wrong for an
  audit trail.

:::tip[Pick by the question the consumer asks]
"Do this once" is a queue. "Tell me as it happens" is pub/sub. "Show me everything since
Tuesday" is a log. "What is it now" is key-value with watch. A design that needs two of
these usually wants two mechanisms, not one stretched to cover both.
:::

## Delivery semantics

- **At most once.** Fire and forget. Fast, lossy, no duplicates. Correct for high-rate
  telemetry where the next sample replaces the lost one.
- **At least once.** The sender retries until acknowledged. No loss across the hop, but
  duplicates on every retry. This is the realistic default for anything you care about.
- **Exactly once.** Exists only inside a boundary that one system controls end to end (Kafka
  transactions from topic to topic, for example). The moment a side effect leaves that
  boundary (a database write, an HTTP call, a radio transmission), you are back to at least
  once plus **idempotent consumers**.

The working rule: **design for at least once and make every consumer idempotent.** Give each
event a stable ID at the source, store processed IDs (or use natural upserts keyed on that
ID), and a duplicate becomes a no-op.

Two more properties matter as much as the delivery guarantee:

- **Ordering.** Global order does not scale and rarely matters. Order **per entity** (per
  track, per device, per account) usually does. Partition or key by entity ID so all events
  for one entity land in one ordered lane.
- **Freshness versus completeness.** A ledger wants every event. A live picture wants the
  newest event and nothing older than a few seconds. Replaying a backlog of stale positions
  after a reconnect paints ghosts. Decide per stream, and set retention, TTL, and replay
  policy to match.

## The core patterns

### Transactional outbox
**Problem:** you must update your database and publish an event, and doing both is a
distributed transaction you do not have. Write then publish loses the event on a crash.
Publish then write announces something that never happened.

**Pattern:** in the **same local transaction** as the state change, insert the event into an
`outbox` table. A separate relay reads the outbox and publishes, marking rows sent. The
relay is at least once, so consumers dedupe on event ID.

**Field fit:** excellent. The outbox is a durable local queue that survives a dead uplink. The
relay drains it when the broker returns.

### Change data capture (CDC)
**Problem:** you need events from a system you cannot change, or you want the outbox without
writing a relay.

**Pattern:** tail the database's own replication log (Postgres logical decoding, MySQL
binlog) and turn row changes into events. Debezium is the standard tool; with the outbox
pattern it reads the outbox table and routes rows to topics.

**Bites:** a stalled CDC consumer holds a Postgres replication slot, and the slot holds WAL
on disk until the volume fills. Monitor slot lag as a disk alarm, not a data alarm.

### Event sourcing
**Problem:** you need full history, audit, and the ability to rebuild state as of any moment.

**Pattern:** the event log **is** the source of truth. Current state is a projection computed
by folding the events. Snapshots bound rebuild time.

**Bites:** schema evolution of years-old events, projections that drift from each other, and
the temptation to query the log as if it were a database. Use it where the history is the
product (ledgers, mission logs, custody chains), not as a default.

### Sagas
**Problem:** a business operation spans several services, each with its own database, and
there is no distributed transaction.

**Pattern:** a sequence of local transactions, each publishing an event that triggers the
next, with a **compensating action** defined for every step. **Choreography**: each service
reacts to the previous event, with no coordinator. **Orchestration**: a coordinator issues
commands and tracks state.

**Field call:** prefer orchestration. Choreographed sagas are elegant on a whiteboard and
untraceable at 2am, because the flow exists only as the sum of every service's subscriptions.

### Supporting patterns
- **Dead-letter queue.** After n failed attempts, park the message with its error so the
  stream keeps moving. Alert on DLQ depth.
- **Idempotency key.** The event ID, carried end to end and checked at every side effect.
- **Claim check.** Put the large payload (imagery, a file) in object storage and publish a
  reference. Brokers are for small messages.
- **Store and forward.** At the edge: append locally first, forward when the link is up. The
  outbox, generalized.

## Anti-patterns

:::danger[These cost the most hours]
- **Events as remote procedure calls.** Publishing `PleaseComputeX` and waiting for
  `XComputed` is request/response with worse failure semantics. If you need the answer now,
  call something.
- **The silent publish.** A publish call that returns success into a dead session, or a
  message refused by broker access policy, arrives nowhere and logs nowhere. Build
  **expected versus actual** counters per topic, at the subscriber, before you trust the
  fabric.
- **Unbounded queues.** A buffer with no limit is an outage scheduled for later: the disk
  fills, the process is OOM-killed, or the backlog replays stale data for an hour. Every
  queue gets a size or age bound and an explicit drop policy (drop oldest for telemetry,
  refuse new for commands).
- **Fat events coupling everyone to one schema.** Every consumer now breaks when the producer
  changes a field. Publish versioned, minimal events and let consumers fetch detail they need.
- **The shared database behind the events.** Two services exchanging events while reading
  each other's tables are coupled twice. Pick one.
- **Global ordering assumptions.** Consumers that assume event B always follows event A
  across partitions or topics will be wrong under load, retries, and reconnects.
- **The fabric as a dependency of the hot path.** If a broker outage stops data capture, you
  have made the broker part of the sensor. Read, enqueue locally, and let a separate task own
  the connection, so a fabric outage is latency, not loss.
- **Event sourcing everything.** The log as source of truth is a commitment measured in years.
  Most services want an outbox, not an event store.
:::

## Field checklist

1. Each stream has a written answer to: who consumes it, which model, which delivery
   guarantee, which ordering key, and freshness or completeness.
2. Every event carries a stable ID, a source timestamp, and a schema version.
3. Every consumer is idempotent and has been tested with duplicates.
4. Every queue and log has a bound and a drop policy.
5. Per-topic expected versus actual counters exist at the subscriber.
6. The producer keeps working, and buffers locally, when the broker is unreachable.

## See also

- [Choosing a Transport](/manual/data-engineering/choosing-a-transport/): which system for
  which model
- [Choose Boring Transports](/blog/choose-boring-transports/): when not to use a fabric at all
- [One Way Out](/blog/one-way-data-release/): direction of flow as a design constraint

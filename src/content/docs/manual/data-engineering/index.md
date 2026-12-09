---
title: Data Engineering
description: Modeling, storage internals, batch & stream, pipelines, formats, warehouses, CDC, edge/real-time.
sidebar:
  order: 0
---

Moving data from where it's produced to where it's useful: reliably, at rate, and under
partition. Weighted toward **real-time sensor data at the edge**: pub/sub fabrics, compact
wire formats, and pipelines that keep meaning through a disconnect.

## In this section

- Fundamentals: the data-engineering role vs data science/analytics _(in progress)_
- Data modeling: relational, dimensional/Kimball, data vault _(in progress)_
- Storage internals: row vs columnar, OLTP vs OLAP, LSM vs B-tree _(in progress)_
- Relational deep (Postgres): MVCC, planning, replication _(in progress)_
- Distributed data & consistency: CAP/PACELC, CRDTs (see
  [Software · Distributed Systems](/manual/software-engineering/)) _(in progress)_
- **[Event-driven architecture](/manual/data-engineering/event-driven-architecture/)**:
  request/response vs events, messaging models, delivery semantics, outbox, CDC, sagas 🟢
- **[Choosing a transport](/manual/data-engineering/choosing-a-transport/)**: Zenoh, MQTT,
  Kafka, NATS, RabbitMQ, Pulsar, DDS, Redis Streams compared, with scenario calls 🟢
- **[Zenoh field guide](/manual/data-engineering/zenoh-field-guide/)**: routers, peers,
  key expressions, mTLS and ACLs, **pub/sub at the edge** 🟢
- **[MQTT field guide](/manual/data-engineering/mqtt-field-guide/)**: Mosquitto setup, QoS,
  sessions, and the quiet failures 🟢
- **[Kafka field guide](/manual/data-engineering/kafka-field-guide/)**: KRaft, partitions,
  advertised listeners, lag 🟢
- **[NATS field guide](/manual/data-engineering/nats-field-guide/)**: JetStream and leaf
  nodes for disconnected sites 🟢
- **[Pub/sub on Kubernetes](/manual/data-engineering/pubsub-on-kubernetes/)**: operators,
  external listeners, KEDA, and when to use systemd instead 🟢
- Batch & stream: Spark; Flink _(in progress)_
- Pipelines & orchestration: Airflow/Dagster _(in progress)_
- **Formats & serialization**: Parquet/Arrow/Avro/**Protobuf**/CBOR (ties into
  [Tactical Data Links](/manual/tactical-data-links/)) _(in progress)_
- Warehouses & lakehouses: Iceberg/Delta; DuckDB at the edge _(in progress)_
- Ingestion & CDC: Debezium, logical decoding _(in progress)_
- Data quality, governance & security _(in progress)_

:::note
Pages are distilled from a larger private set of working notes and marked for maturity
(🟢 solid · 🟡 in progress · 🔴 outline).
:::

---
title: "Databases Field Manual"
description: "Choose the right database family, then run PostgreSQL like an operator: triage, connections, locks, slow queries, vacuum, replication and pgBackRest, plus safe SQLite backups."
sidebar:
  label: "Databases"
  order: 87
---

Download the [Databases PDF](/field-manuals/databases.pdf) for offline use, the [EPUB](/field-manuals/epub/databases.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#databases-field-manual).

## About This Manual

Use this manual to choose a database family for a new system, then to run PostgreSQL day to day: deploy it, diagnose it, replicate it, back it up, restore it and upgrade it. A short final section covers safe live backups of SQLite. You need a Linux shell ([the Linux and systemd manual](/docs/linux_systemd/)) and `psql` access to a PostgreSQL server. If a database is misbehaving right now, go straight to [Triage a Misbehaving Database](#triage-a-misbehaving-database). The manual leaves out schema design, SQL tuning beyond `EXPLAIN`, and managed cloud databases ([the AWS manual](/docs/aws/) maps those services). Backup principles such as the 3-2-1 rule, recovery objectives and restore drills belong to [the Backup and Recovery manual](/docs/backup_recovery/).

Versions, defaults and commands were checked against each project's official documentation on 2026-12-12. The manual was written against **PostgreSQL 19** (19.0, released 2026-11-19) and **PostgreSQL 18** (18.7), **pgBackRest 2.60.1**, **PgBouncer 1.26.1** and **SQLite 3.55.0**. The deploy section was checked against **CloudNativePG 1.31.0** (Helm chart `cloudnative-pg` version 0.30.0) and the `postgres:19` Docker Hub image. Every `psql` query shown works on PostgreSQL 15 through 19 unless a version is named inline. Placeholders sit in angle brackets: `<db>` is a database name, `<pid>` a backend process ID, `<table>` a table name, `<stanza>` a pgBackRest stanza name.

## Purpose and Scope

A database is the system of record for state that must survive a crash: orders, accounts, configuration, anything an application cannot recompute. It gives you three guarantees a plain file does not. A **transaction** groups several changes so they all happen or none do; moving money between two accounts never leaves one debited and the other not credited. **Durability** means a committed change survives a power cut. **Concurrency control** means two users editing the same row at once get a defined result instead of a corrupt one.

PostgreSQL delivers durability with a **write-ahead log (WAL)**: every change is written to a sequential log and flushed to disk before the data files change, so after a crash the server replays the log to a consistent state. The same log feeds two other features in this manual. **Streaming replication** ships WAL to **standby** servers that follow the **primary** (the one server that accepts writes). **Point-in-time recovery (PITR)** replays archived WAL on top of a backup to reach any chosen moment. The figure shows the one log feeding all three.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/databases-light.svg" alt="How one write-ahead log does three jobs in PostgreSQL. 1: an application sends a COMMIT and the primary flushes the change to the write-ahead log (WAL) in pg_wal before the commit returns. 2: the primary writes the change into the data files later, at a checkpoint, so after a crash it replays the WAL to reach a consistent state. The same WAL streams to a standby server, which replays it to stay a copy of the primary, and archive_command pushes each finished WAL segment to a pgBackRest repository that also holds full and incremental backups. To recover, a restore takes a backup from the repository and replays archived WAL on top of it up to any chosen moment: point-in-time recovery." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/databases-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Every change reaches the WAL before the data files, and the standby and the backup repository both copy that same log. Notice that the standby replays every change, mistakes included, while the archived WAL lets a restore stop at any moment you choose.</figcaption>
</figure>

Two ideas from the backup manual apply throughout. The **recovery point objective (RPO)** is how much recent data you can afford to lose, and the **recovery time objective (RTO)** is how long the restore may take. Replication and backups answer different questions: replication keeps you running when a machine dies, and a backup brings data back after someone deletes it. [The Backup and Recovery manual](/docs/backup_recovery/) explains both in full.

## The Storage Landscape

Before you choose a product, name the one requirement that matters most for the data, then pick the family that serves it. Do not start from the product you already know. Each row names the family, what it is for, the systems to evaluate first, and the condition under which picking it would be a mistake.

| Family | What It's For | Systems to Evaluate | When Not To Use It |
| --- | --- | --- | --- |
| Relational | Structured data with relationships, invariants that must hold under concurrency, queries that will change over time | PostgreSQL | Access pattern is a single key at memory speed, or write volume will outgrow what one primary server can accept |
| Key-value | Point lookups at memory speed: caches, sessions, rate limits, leaderboards | Valkey (or Redis, license permitting) | You need queries by field, joins, or any data you cannot afford to lose on a failover |
| Document | Self-contained, nested, variably shaped records read and written as whole units | MongoDB (or PostgreSQL `jsonb` for a payload column) | The data is relational in practice: records reference each other everywhere and you join them in application code |
| Wide-column | Write volume beyond one primary, data that partitions naturally by key plus time, multi-datacenter | Apache Cassandra | Scale is modest, queries are ad hoc, or the team cannot staff ongoing repair and compaction |
| Time-series | Timestamped metrics and telemetry, range reads over recent time, retention by dropping old data | Prometheus for operational metrics; TimescaleDB when it must join relational data | You store high-cardinality identifiers (values with millions of distinct entries, such as user IDs) as labels, or the data is really events and logs, not metrics |
| Search | Ranked text retrieval, faceted discovery, log and event search at scale | OpenSearch (or Elasticsearch) | You want it as the system of record. Prefer a rebuildable index when another store owns the records, and check the engine's durability and recovery model before you make it authoritative |
| Graph | Deep or variable-length traversals over relationship-rich data as the primary, recurring workload | Neo4j Community (or Apache AGE inside PostgreSQL) | The traversal has a small, fixed depth; try SQL joins over foreign keys first, then benchmark your real workload before you add a graph store |
| Vector | Nearest-neighbor similarity search over embeddings (lists of numbers a model produces to represent text or images) for retrieval-augmented generation (RAG), semantic search, deduplication | pgvector inside PostgreSQL | You have not yet counted your chunks (the pieces of text you embed); many document collections fit in a single PostgreSQL table |
| Distributed SQL | SQL plus ACID transactions across nodes or regions with no data loss on a node failure | TiDB or YugabyteDB (Apache 2.0 cores); CockroachDB where its license fits | The real problem is "the database is slow" or "we might grow"; measure what schema, query and single-server capacity changes give you before you accept the extra cost of running a distributed database |

ACID in the last row is shorthand for the guarantees in [Purpose and Scope](#purpose-and-scope): atomic, consistent, isolated and durable transactions. Streaming and queueing systems have their own manuals ([Kafka](/docs/kafka/), [NATS](/docs/nats/), [MQTT](/docs/mqtt/)), as does [object storage](/docs/object_storage/); this table stops at the database boundary. For a MySQL workload that outgrows one primary server, [the Vitess manual](/docs/vitess/) covers sharding MySQL.

### Database Version and License Summary

Versions and licenses change faster than the families above, so confirm them before a design review.

| Pick | Current Line (checked 2026-12-09) | License |
| --- | --- | --- |
| PostgreSQL | 19 (released 2026-11-19); 18 | PostgreSQL License (permissive) |
| Valkey | 9.2 | BSD-3-Clause (Linux Foundation) |
| MongoDB | 9.0 (released 2026-09-28) | SSPL (Server Side Public License; source-available, not OSI open source) |
| Apache Cassandra | 5.0.x | Apache 2.0 |
| Prometheus | 3.x | Apache 2.0 |
| TimescaleDB | 2.32 extension | Apache 2.0 core; Timescale License for compression and continuous aggregates |
| OpenSearch | 3.x | Apache 2.0 (Linux Foundation) |
| Neo4j Community | Calendar versions (2026.x) | GPLv3; clustering is Enterprise-only |
| pgvector | 1.0 (released 2026-12-08) | PostgreSQL License |
| TiDB | 8.5 LTS | Apache 2.0 |
| YugabyteDB | 2025.2 LTS (2026.1 is a short-term release) | Apache 2.0 core |
| CockroachDB | 26.x | CockroachDB Software License (source-available) |

:::note
"Open source" and "source-available" are different claims. Open source here means a license approved by the Open Source Initiative (OSI). MongoDB (SSPL), Neo4j Enterprise (commercial) and CockroachDB (CockroachDB Software License, for every release from 24.3.0 onward) are source-available: you can read the code, but the license restricts how you use it. Use the right term in a procurement conversation.
:::

## Choose a Supported PostgreSQL Version

The rest of this manual uses PostgreSQL, so pick the version you deploy before you deploy it. PostgreSQL ships one major version a year and supports each for five years, so five majors are supported at any time. PostgreSQL 14 reached end of life on 2026-11-12 and receives no more fixes; PostgreSQL 15 follows on 2027-11-11. Deploy a current major, plan one major upgrade a year, and you never run unsupported software. [Upgrade to a New Major Version](#upgrade-to-a-new-major-version) covers the upgrade itself.

Check which version a running server has:

```console
$ psql -c "SHOW server_version;"
```

## Deploy PostgreSQL

With a version chosen, you need a running server. This manual shows three ways to get one. On Kubernetes, install the CloudNativePG **operator**: a controller that runs in the cluster, watches for `Cluster` objects, and creates, fails over and upgrades the PostgreSQL instances behind them. You install it with Helm or with CloudNativePG's own install manifest. Either path gives you the same operator and the same `Cluster` custom resource, a new kind of Kubernetes object that the operator adds through a CustomResourceDefinition (CRD). You never write a StatefulSet by hand. On a single machine or for a quick lab, Docker Compose runs the official `postgres` image directly. [The Kubernetes manual](/docs/kubernetes/), [the Helm manual](/docs/helm/) and [the Docker manual](/docs/docker/) cover the tools themselves.

### On Kubernetes With Helm

Choose this when you already manage other cluster add-ons with Helm and want the operator's lifecycle, upgrades and values tracked the same way. CloudNativePG publishes the official chart, [`cloudnative-pg/cloudnative-pg` on Artifact Hub](https://artifacthub.io/packages/helm/cloudnative-pg/cloudnative-pg). Chart 0.30.0 installs operator version 1.31.0, the current release as of this check, which added support for PostgreSQL 19.

Add the chart repository:

```console
$ helm repo add cnpg https://cloudnative-pg.github.io/charts
```

Pull the current chart index:

```console
$ helm repo update cnpg
```

Save the settings you want to change from the chart defaults as `values.yaml`. The defaults set no resource requests or limits for the operator pod, so on a shared lab cluster set a cap:

```yaml
# Resource requests and limits for the operator's own controller pod.
# The chart ships with none set.
resources:
  requests:
    cpu: 100m
    memory: 200Mi
  limits:
    cpu: 500m
    memory: 500Mi
```

Install the operator, pinned to the chart version you verified, into its own namespace:

```console
$ helm upgrade --install cnpg cnpg/cloudnative-pg --version 0.30.0 --namespace cnpg-system --create-namespace -f values.yaml
```

Confirm the controller pod is running:

```console
$ kubectl get pods -n cnpg-system
```

The operator is running but has not started a database yet. Create a `Cluster` to get one. Save this as `cluster.yaml`. It names the exact PostgreSQL image instead of relying on the operator's default, so the major version cannot change without an edit to this file:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: postgres-lab
---
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: pg-lab
  namespace: postgres-lab
spec:
  instances: 1
  imageName: ghcr.io/cloudnative-pg/postgresql:19.0-system-trixie
  storage:
    size: 1Gi
```

Apply it:

```console
$ kubectl apply -f cluster.yaml
```

Watch the instance pod come up:

```console
$ kubectl get pods -n postgres-lab
```

Check the cluster object itself. Its `STATUS` column reports `Cluster in healthy state` once the primary is ready:

```console
$ kubectl get cluster -n postgres-lab
```

For more detail, `kubectl cnpg status pg-lab -n postgres-lab` adds replication slot status, backup configuration and per-instance roles. It needs the separate `cnpg` kubectl plugin (installed from Krew, Homebrew or CloudNativePG's install script), so it is optional; `kubectl get cluster` is enough to confirm health.

### On Kubernetes With Manifests

Choose this when you do not use Helm. CloudNativePG ships an official static install manifest as a release asset on GitHub, which installs the same operator. Download and apply the manifest for the version you verified. CloudNativePG's install instructions require `--server-side` for this apply; client-side apply is not supported for this manifest:

```console
$ kubectl apply --server-side -f https://raw.githubusercontent.com/cloudnative-pg/cloudnative-pg/release-1.31/releases/cnpg-1.31.0.yaml
```

Confirm the controller pod is running, the same check as the Helm path:

```console
$ kubectl get pods -n cnpg-system
```

This is the same operator and the same `Cluster` CRD as the Helm installation, applied as a single bundle instead of a chart release. Create the cluster from the `cluster.yaml` in [On Kubernetes With Helm](#on-kubernetes-with-helm):

```console
$ kubectl apply -f cluster.yaml
```

Confirm it reaches a healthy state:

```console
$ kubectl get cluster -n postgres-lab
```

### With Docker Compose

Choose this for a single-node PostgreSQL on your own machine or CI runner, with no Kubernetes involved. PostgreSQL 19 (19.0) has a stable `postgres:19` tag on the official Docker Hub image as of this check. Save this as `compose.yaml`. Images from PostgreSQL 18 onward store data under a major-version subdirectory, so the named volume mounts the parent directory, `/var/lib/postgresql`, not the old `/var/lib/postgresql/data` path. If you mount the old path, the entrypoint finds a stray `data` directory and refuses to start:

```yaml
services:
  postgres:
    image: postgres:19
    environment:
      POSTGRES_PASSWORD: changeme
    ports:
      - "5432:5432"
    volumes:
      - pg-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 10s
      timeout: 5s
      retries: 5
    restart: unless-stopped

volumes:
  pg-data:
```

Start it:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Confirm PostgreSQL itself answers:

```console
$ docker compose exec postgres pg_isready -U postgres
```

```text
/var/run/postgresql:5432 - accepting connections
```

These steps are a lab starting point, not a production design. A production cluster needs more than one instance with CloudNativePG managing failover, TLS between the application and the database (see [the TLS Certificates manual](/docs/tls_certificates/)), the database password and connection string kept out of the manifest (see [the Secrets manual](/docs/secrets/)), and the pgBackRest backups in [Backup: `pg_dump` Versus pgBackRest, in Brief](#backup-pg_dump-versus-pgbackrest-in-brief) instead of the single data volume shown here.

## Triage a Misbehaving Database

When a PostgreSQL database misbehaves and you know nothing yet, run these four checks in order. Each one rules out a whole class of problem, and the table after them sends you to the section that fixes what you found.

Confirm you can connect, and to which server. If this fails, go to [Clients Cannot Connect](#clients-cannot-connect-connection-refused-or-authentication-failed):

```console
$ psql "host=<host> dbname=<db> user=<user>" -c '\conninfo'
```

Check how many client sessions are open against the `max_connections` ceiling. The query counts only `client backend` rows, because `pg_stat_activity` also lists background workers and auxiliary processes. Ordinary clients cannot use every slot: `superuser_reserved_connections` (default 3) and, on PostgreSQL 16 and later, `reserved_connections` hold some back, and per-role or per-database limits can apply first. A count close to the usable ceiling signals pressure; `too many clients` errors in the server log confirm that clients are being refused:

```console
$ psql -c "SELECT count(*), max_conn FROM pg_stat_activity, (SELECT setting::int AS max_conn FROM pg_settings WHERE name = 'max_connections') s WHERE backend_type = 'client backend' GROUP BY max_conn;"
```

Check for any session waiting on a lock right now. Any row here is a session that cannot proceed:

```console
$ psql -c "SELECT pid, wait_event_type, wait_event, query FROM pg_stat_activity WHERE wait_event_type = 'Lock';"
```

Check replication lag if this node has standbys. Lag values that keep growing mean a standby is falling behind:

```console
$ psql -c "SELECT application_name, state, write_lag, flush_lag, replay_lag FROM pg_stat_replication;"
```

| Symptom | Go To |
| --- | --- |
| `Connection refused` or an authentication error | [Clients Cannot Connect](#clients-cannot-connect-connection-refused-or-authentication-failed) |
| `too many clients` or new connections hang | [Find and Free Connections](#find-and-free-connections) |
| A query or deploy hangs | [Find What Is Blocking a Query](#find-what-is-blocking-a-query) |
| A specific query got slower over time | [Slow Queries and EXPLAIN](#slow-queries-and-explain) |
| Table bigger than expected, disk filling | [Vacuum, Bloat and Wraparound](#vacuum-bloat-and-wraparound) |
| Standby falling behind, or WAL disk filling on the primary | [Check Replication Lag and Slots](#check-replication-lag-and-slots) |

## Find and Free Connections

Connection trouble is the most common first symptom, so start here. PostgreSQL starts one server process per connection. That makes each connection expensive in memory, and it makes `max_connections` a hard ceiling: the next client past it is refused.

See the ceiling:

```console
$ psql -c "SHOW max_connections;"
```

Break current connections down by state and database. The `state` column shows `active` (running a query), `idle` (connected, doing nothing) or `idle in transaction` (inside an open transaction, doing nothing). Rows with an empty `datname` are background processes such as the autovacuum launcher; the `backend_type` column names them:

```console
$ psql -c "SELECT datname, state, count(*) FROM pg_stat_activity GROUP BY datname, state ORDER BY count(*) DESC;"
```

Find the connections that have been idle longest. Each one holds a slot without doing work:

```console
$ psql -c "SELECT pid, usename, datname, state, now() - state_change AS idle_for FROM pg_stat_activity WHERE state = 'idle' ORDER BY idle_for DESC LIMIT 20;"
```

Cancel the running query of one backend and leave its session connected. Try this first:

```console
$ psql -c "SELECT pg_cancel_backend(<pid>);"
```

Terminate the whole session when cancelling is not enough:

```console
$ psql -c "SELECT pg_terminate_backend(<pid>);"
```

:::caution
`pg_terminate_backend` ends the session and rolls back its open transaction. Try `pg_cancel_backend` first.
:::

Fewer server connections usually do more work than many. A server with tens of active connections typically outperforms the same server with thousands, because each extra process competes for CPU, memory and locks. So when clients run out of connections, put a **connection pooler** in front instead of raising `max_connections` to match the client count. PgBouncer is the standard choice. In transaction pooling mode it lends a server connection to a client for one transaction at a time, so a few dozen server connections serve thousands of clients. The cost is session state: `SET`, session-level advisory locks (application-defined locks held until the session ends) and SQL-level `PREPARE` do not follow the client between transactions. Protocol-level prepared statements, the kind most drivers use, do work, because PgBouncer tracks them (`max_prepared_statements`, default 200).

Check what PgBouncer itself sees, from its admin console on its default port, 6432. The user must be listed in `admin_users` or `stats_users`:

```console
$ psql -h <pgbouncer-host> -p 6432 -U <admin-user> pgbouncer -c "SHOW POOLS;"
```

## Find What Is Blocking a Query

When a deploy hangs or one query stalls the application, the cause is usually a lock. Every write takes a lock, and a session that needs a lock another session holds waits until that session finishes.

See every lock currently held or waited for. `granted = false` marks a waiting request:

```console
$ psql -c "SELECT pid, locktype, relation::regclass, mode, granted FROM pg_locks ORDER BY relation;"
```

Find exactly who is blocking whom. `pg_blocking_pids()` asks the lock manager directly. It is more reliable than joining `pg_locks` by hand, especially for row locks, which appear as `transactionid` waits with no relation:

```console
$ psql -c "SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event, left(query, 60) AS query FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;"
```

Each row is a waiting session, and `blocked_by` lists the process IDs holding it up. Cancel or terminate the blocker with the commands from [Find and Free Connections](#find-and-free-connections).

Set a lock timeout at the start of a migration so it does not wait forever behind a lock it cannot get. With this setting it fails after five seconds instead, and you retry later:

```sql
SET lock_timeout = '5s';
```

Three causes produce most long blocks. The first is a transaction that an application opened and never committed or rolled back, shown as `idle in transaction` in `pg_stat_activity`; it keeps every lock it took. The second is `CREATE INDEX` without `CONCURRENTLY`, which blocks writes to the table until the index is built. The third is an `ALTER TABLE` that rewrites the whole table. Find idle-in-transaction sessions, oldest first:

```console
$ psql -c "SELECT pid, usename, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE state = 'idle in transaction' ORDER BY xact_age DESC;"
```

## Slow Queries and EXPLAIN

When a query is slow but nothing is blocked, measure which queries cost the most before you change anything. The `pg_stat_statements` extension records every query's call count and timing. It must be loaded at server start, so add it to `postgresql.conf` and restart PostgreSQL once:

```ini
shared_preload_libraries = 'pg_stat_statements'
```

Then create the extension in each database you want to inspect:

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
```

List the queries costing the most total time, the first place to look:

```console
$ psql -c "SELECT query, calls, total_exec_time, mean_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;"
```

Ask the planner (the part of PostgreSQL that decides how to run a query) what it will do and, with `ANALYZE`, what it did. `ANALYZE` runs the statement for real, so wrap data-changing statements in a transaction you roll back:

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 20;
```

Read the plan from the innermost node outward; the most indented node runs first. Two things matter most. The first is the gap between the planner's estimated rows and the actual rows: a wide gap shows the planner misjudged the data. Check that statistics are fresh first, then look at sampling, skewed values, correlated columns and the expressions in the query; a fresh `ANALYZE` often helps but does not fix every case. The second is a `Seq Scan` (a read of the whole table) where you expected an index.

Build the index the query needs without blocking writes on the table:

```sql
CREATE INDEX CONCURRENTLY orders_customer_created_idx ON orders (customer_id, created_at DESC);
```

Rerun the `EXPLAIN` and confirm the sequential scan became an index scan. Refresh statistics when you suspect the planner is working from old numbers:

```sql
ANALYZE orders;
```

Every index costs storage and slows writes, because inserts and most updates must maintain it too. Some updates skip that work through PostgreSQL's heap-only tuple (HOT) optimization, which applies when no indexed column changes and the page has room for the new row version. Weigh the real write cost against what the index gives reads and integrity. Check whether an index is ever used:

```console
$ psql -c "SELECT indexrelname, idx_scan FROM pg_stat_user_indexes WHERE relname = 'orders';"
```

An index with `idx_scan` near zero on a table that has served traffic for weeks is a candidate to investigate, not proof it is useless. Before you propose dropping it, check whether it enforces a unique or other constraint or serves as a replica identity, how long the counters have been collecting, and whether a rare but important job (a month-end report, for example) uses it. These counters are per server, so check the primary and every standby that serves reads. Test the drop and keep the `CREATE INDEX` statement ready to roll it back.

## Vacuum, Bloat and Wraparound

A table that grows with no new data, or a database that warns about wraparound, points at vacuum. PostgreSQL never overwrites a row in place. An `UPDATE` writes a new row version and marks the old one dead; a `DELETE` marks the existing version dead without writing a replacement. Old versions stay visible to transactions whose snapshots still need them, and they take up space until `VACUUM` reclaims it once no transaction can see them. That leftover space is **bloat**. `VACUUM` also **freezes** old rows so their transaction IDs can be reused, which prevents **transaction ID wraparound**: transaction IDs are 32-bit counters, and a database that runs out stops accepting writes. The background `autovacuum` workers do all of this automatically and are almost always the right default; your job is to confirm they keep up.

Find tables with the most dead rows waiting to be reclaimed:

```console
$ psql -c "SELECT relname, n_live_tup, n_dead_tup, round(n_dead_tup::numeric / GREATEST(n_live_tup, 1) * 100, 1) AS dead_pct, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;"
```

Autovacuum vacuums a table once dead rows exceed 20 percent of it (`autovacuum_vacuum_scale_factor`, default 0.2) plus a small threshold. A `dead_pct` well past 20 with a stale or empty `last_autovacuum` means autovacuum is not keeping up. There are three usual causes. The table changes too fast for the default settings. Cost-based throttling, which pauses autovacuum after a set amount of I/O to protect other work on the disk, is too strict for the table's size. Or a long-running transaction holds back the cleanup horizon: vacuum cannot remove a row that any open transaction might still see.

Find the oldest open transactions:

```console
$ psql -c "SELECT pid, usename, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE xact_start IS NOT NULL ORDER BY xact_age DESC LIMIT 5;"
```

Check how close each database is to wraparound:

```console
$ psql -c "SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY age(datfrozenxid) DESC;"
```

Autovacuum forces a freezing vacuum on any table whose age passes `autovacuum_freeze_max_age` (default 200 million), so ages around that number are normal. Ages climbing well past it mean freezing is failing. The server warns as it nears the limit (40 million transactions before wraparound through PostgreSQL 18, 100 million on PostgreSQL 19) and refuses new transaction IDs once fewer than three million remain.

Run a manual vacuum on one table when autovacuum is behind and you cannot wait:

```sql
VACUUM (VERBOSE, ANALYZE) orders;
```

Plain `VACUUM` makes dead space reusable but rarely returns it to the operating system. Shrinking a bloated table means rewriting it. `VACUUM FULL` does that but holds an exclusive lock that blocks reads and writes for the whole rewrite. PostgreSQL 19 adds `REPACK`, which replaces `VACUUM FULL` and `CLUSTER` (both still work), and `REPACK (CONCURRENTLY)` lets ordinary reads and writes continue during most of the rewrite. It still takes an `ACCESS EXCLUSIVE` lock for the final swap, so a long-running query on the table makes it wait, and everything queued behind that lock waits too. Before you run it, check the documented requirements: the table needs a primary key or an index-based replica identity, `max_repack_replication_slots` must allow one more replication slot, and the disk needs free space for a full copy of the table and its indexes. The concurrent form is not MVCC-safe: a transaction still using a snapshot taken before the repack started sees the table as empty after it commits. Rehearse it under representative load. On older versions, the `pg_repack` extension does a similar job online.

Rebuild a bloated table on PostgreSQL 19 while it stays in use for most of the rewrite:

```sql
REPACK (CONCURRENTLY) orders;
```

:::caution
Never use a rewrite to fight wraparound. The PostgreSQL documentation recommends `VACUUM` for that, because a rewrite takes far longer and can fail late on a busy table.
:::

Tune autovacuum per table when one busy table needs more frequent vacuums than the database-wide defaults give it. This example vacuums `orders` once 5 percent of its rows are dead:

```sql
ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.05);
```

## Check Replication Lag and Slots

Once a database runs well on one server, replication keeps a copy on standbys. Streaming replication ships WAL from the primary to standbys. It is asynchronous by default, which means a failover can lose the last few committed writes; that possible loss is your RPO. Synchronous replication (`synchronous_standby_names`) can keep every acknowledged commit through a failover, at the cost of extra latency on every commit, but only under three conditions: the effective `synchronous_commit` setting waits for the standby to flush (`on` or `remote_apply`, not `remote_write` or `local`, and a session or transaction can override it), and the failover promotes a standby that holds those commits. Naming standbys alone does not guarantee zero loss.

Positions in the WAL are called **log sequence numbers (LSNs)**. Subtracting two LSNs gives the number of bytes between them, which is how the next query measures lag. Check every standby's lag from the primary, in bytes not yet replayed and in time:

```console
$ psql -c "SELECT application_name, client_addr, state, sync_state, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)) AS replay_bytes, write_lag, flush_lag, replay_lag FROM pg_stat_replication;"
```

The `*_lag` columns are time intervals: for recent WAL, the time between the primary flushing it locally and the standby reporting that it wrote, flushed or applied it. After the standby catches up they stay nonzero briefly, then become NULL when the primary is idle. Read them together with the byte difference. Check lag from the standby's own point of view by running this on the standby:

```console
$ psql -c "SELECT now() - pg_last_xact_replay_timestamp() AS replay_delay;"
```

On an idle primary this number grows even when nothing is wrong, because no new transactions arrive to replay. Read it together with the byte figure.

A **replication slot** makes the primary keep WAL until a named consumer (a standby or a logical replication subscriber) has received it. List slots and how much WAL each is holding:

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained_wal FROM pg_replication_slots;"
```

:::caution
A standby that is stopped, crashed or gone leaves its slot `active = false` while the primary keeps accumulating WAL for it until the disk fills. If a consumer is gone for good, drop its slot. Setting `max_slot_wal_keep_size` caps how much WAL any slot may hold, at the cost of breaking a slot that falls too far behind.
:::

Drop an abandoned slot. Its consumer can no longer resume from where it stopped:

```console
$ psql -c "SELECT pg_drop_replication_slot('<slot_name>');"
```

Replication is not high availability by itself; something has to detect a failed primary and promote a standby. On virtual machines the standard tool is Patroni, which uses etcd or Consul to agree on which server is primary (see [the etcd manual](/docs/etcd/)). On Kubernetes, CloudNativePG manages failover for you; [Deploy PostgreSQL](#deploy-postgresql) covers installing it. Whichever you run, rehearse a failover on purpose before you need one.

Replication is also not backup. A standby replays a `DROP TABLE` within milliseconds, which is why the next section exists.

## Backup: `pg_dump` Versus pgBackRest, in Brief

[The Backup and Recovery manual](/docs/backup_recovery/) owns the principles: keep three copies on two kinds of storage with one offsite and one immutable, set an RPO and RTO, and count a backup only once you have restored from it. It also explains WAL archiving. This section covers the two PostgreSQL tools that put those principles into practice. They give different recovery points, so most production databases use pgBackRest as the main backup and `pg_dump` for specific jobs.

### Logical Dumps With `pg_dump`

**`pg_dump`** exports a consistent logical copy of one database (the SQL objects and rows, not the data files), portable across PostgreSQL versions and CPU architectures. Your RPO equals your dump interval, and a restore rebuilds every index from scratch, so it does not scale as the main strategy for large databases. Use it for migrations, for a known-good copy of specific tables, and for small databases where a nightly dump is enough.

Take a dump in the compressed custom format:

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

Restore it into an existing database, dropping and recreating every object the dump contains:

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

Restore it as a new database instead. `-C` creates the database named in the dump, and `-d postgres` is only the database to connect to first:

```console
$ pg_restore -C -d postgres backup.dump
```

### Set Up pgBackRest

**pgBackRest** takes physical backups (full, differential and incremental copies of the data files) and archives WAL continuously. Together these give point-in-time recovery: replay to the moment before a bad deploy, not back to last night's dump. It compresses, encrypts, runs in parallel, and writes to local disk, SFTP or an S3-compatible bucket. A **stanza** is pgBackRest's name for one PostgreSQL cluster and its backup configuration. pgBackRest runs as the `postgres` operating system user.

The pgBackRest steps below are not a continuation of the deployment labs above. They assume a self-managed Linux host that runs PostgreSQL directly, with the `pgbackrest` package installed from your distribution or the PostgreSQL project's package repository, and a repository directory the `postgres` user can write. Adjust every path to that host. For a CloudNativePG cluster, configure backups through the operator instead, as its [backup documentation](https://cloudnative-pg.io/docs/1.31/backup/) describes.

pgBackRest reads `/etc/pgbackrest/pgbackrest.conf`. This minimal example keeps backups on local disk under `/var/lib/pgbackrest`, keeps two full backups, and points the stanza at the PostgreSQL data directory. Set `pg1-path` to your real data directory, which `SHOW data_directory;` prints:

```ini
[global]
repo1-path=/var/lib/pgbackrest
repo1-retention-full=2

[<stanza>]
pg1-path=/var/lib/postgresql/19/main
```

PostgreSQL must hand each finished WAL segment to pgBackRest. Set these in `postgresql.conf` and restart PostgreSQL, because `archive_mode` takes effect only at server start:

```ini
archive_mode = on
archive_command = 'pgbackrest --stanza=<stanza> archive-push %p'
```

Initialize the stanza, which creates its directories in the repository:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> stanza-create
```

Confirm that archiving and backups are configured correctly. `check` validates `archive_command` and confirms that WAL segments reach the repository, so it catches the misconfiguration that silently produces incomplete backups:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> check
```

### Back Up and Restore With pgBackRest

With the stanza set up, take backups on a schedule and check them. Take a full backup:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --type=full backup
```

Show backups and the archived WAL range for every stanza:

```console
$ sudo -u postgres pgbackrest info
```

Verify that the backups and WAL already in the repository are intact, without restoring them:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> verify
```

A restore writes into the data directory, so stop PostgreSQL first. By default pgBackRest expects that directory to be empty. `--delta` lets it restore over the existing files, using checksums to keep the ones that already match, which is much faster on a large cluster.

:::caution
A restore replaces the current contents of the data directory. Restore to a scratch server first unless you are recovering this one on purpose.
:::

Restore the latest backup and replay all archived WAL:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --delta restore
```

Restore to an exact timestamp instead, which is point-in-time recovery. `--target-action=promote` opens the server for writes when it reaches the target; the default, `pause`, waits for you to inspect it first:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --delta --type=time "--target=2026-12-09 14:03:00+00" --target-action=promote restore
```

Start PostgreSQL afterward and confirm the data is what you expected. Then schedule the same restore to a scratch server and time it, as [the Backup and Recovery manual](/docs/backup_recovery/) describes.

## Upgrade to a New Major Version

A tested backup is the prerequisite for a major upgrade, which is the yearly job [Choose a Supported PostgreSQL Version](#choose-a-supported-postgresql-version) asks you to plan. A major upgrade (18 to 19, for example) changes the on-disk format, so the new server cannot open the old data directory as is. Minor releases (19.0 to 19.1) need only a package update and a restart.

There are three paths:

- `pg_dumpall` and restore: dump every database with the new version's client tools and load them into a new server. It is the slowest path, but the simplest.
- `pg_upgrade`: rewrites the system catalog (PostgreSQL's internal tables that describe every object) and reuses the data files. It is the fast path for large clusters.
- Logical replication into a new server: copy data continuously to a server on the new version, then switch clients over. It gives the shortest downtime, at the cost of the most setup.

Read the "Migration" section of the target release's notes first. PostgreSQL 19, for example, always runs with `standard_conforming_strings` on, so make dumps for it with the PostgreSQL 19 `pg_dump`, not the old server's copy. It also raises the default `max_locks_per_transaction` from 64 to 128 and turns JIT compilation (compiling parts of a query to machine code at run time) off by default.

For `pg_upgrade`, install the new version beside the old one and create an empty data directory for it with `initdb`. Then run a check pass. `--check` reports incompatibilities and changes no data. The paths below are the Debian and Ubuntu package layout; use your distribution's binary directories:

```console
$ sudo -u postgres pg_upgrade --old-bindir=/usr/lib/postgresql/18/bin --new-bindir=/usr/lib/postgresql/19/bin --old-datadir=<old-data-dir> --new-datadir=<new-data-dir> --check
```

When the check passes, stop both servers and run the same command without `--check` to perform the upgrade. Then start the new server. `pg_upgrade` transfers most planner statistics, but not all. At the end of the run it tells you which `vacuumdb` commands regenerate the rest, starting with `vacuumdb --all --analyze-in-stages --missing-stats-only`. Run them before you send full traffic to the new server.

On CloudNativePG you do not run `pg_upgrade` yourself. Change `imageName` in the `Cluster` to an image of the new major version and apply the file. The operator shuts down every instance, runs `pg_upgrade` in place and starts the cluster again. The whole cluster, replicas included, is unavailable while this runs, so schedule a maintenance window.

## Backing Up SQLite

PostgreSQL is a server; SQLite is the other database engine readers meet most often on platforms, and it is backed up differently. SQLite is a database engine in a library: the whole database is one file that the application opens directly, with no server. It is common in edge devices, single-node tools and test setups. The file looks safe to copy, but it is not. A copy taken while a transaction is writing can contain half old and half new pages, and a database in WAL mode keeps recent commits in a separate `-wal` file beside the main file. Never `cp` a live SQLite database.

Make a consistent copy of a live database with the `sqlite3` shell's `.backup` command, which uses SQLite's backup API:

```console
$ sqlite3 /var/lib/app/app.db ".backup '/backups/app.db'"
```

Or write a compacted copy with `VACUUM INTO`. SQLite's documentation accepts a target that does not exist or is an empty file, and some builds refuse any existing file, so give it a new file name:

```console
$ sqlite3 /var/lib/app/app.db "VACUUM INTO '/backups/app-compact.db';"
```

Check the copy before trusting it; a healthy database prints `ok`:

```console
$ sqlite3 /backups/app.db "PRAGMA integrity_check;"
```

```text
ok
```

To copy a live database to another host over SSH, use `sqlite3_rsync`, included with SQLite 3.47.0 and later, which transfers only the changed pages.

## Failure Modes and Fixes

Each entry below is named for what you see. It gives the likely causes in order, the command that tells them apart, and the fix.

### Clients Cannot Connect: Connection Refused or Authentication Failed

Symptom: `psql` or the application reports one of these:

- `Connection refused` with "Is the server running on that host and accepting TCP/IP connections?"
- `FATAL: no pg_hba.conf entry for host "<address>", user "<user>", database "<db>"`
- `FATAL: password authentication failed for user "<user>"`

Each message has its own cause. `Connection refused` means nothing is listening at that address and port: the server is down, `listen_addresses` is still the default `localhost` so remote clients cannot reach it, or a firewall blocks port 5432. Test from the client side whether the server accepts connections:

```console
$ pg_isready -h <host> -p 5432
```

If the server runs, check what addresses it listens on. Changing `listen_addresses` needs a restart:

```console
$ psql -c "SHOW listen_addresses;"
```

`no pg_hba.conf entry` means the server is reachable but no line in `pg_hba.conf`, the client authentication file, allows this host, user and database. Show the current contents of `pg_hba.conf`, with any parse errors. This view reads the file as it is on disk now, which is not necessarily what the server last loaded:

```console
$ psql -c "SELECT line_number, type, database, user_name, address, auth_method, error FROM pg_hba_file_rules;"
```

Add a line for the client's network, then reload the configuration; a reload is enough for `pg_hba.conf`. Afterward, check the server log for a message that the file was rejected, and test with a new connection:

```console
$ psql -c "SELECT pg_reload_conf();"
```

`password authentication failed` means a rule matched but the password is wrong, or the role does not exist. PostgreSQL sends the client the same message for both, so it does not reveal which roles exist. The server log names the real reason in a `DETAIL` line. As a superuser in `psql`, set a new password with `\password <user>`, which prompts for it and keeps it out of shell history and server logs.

### CloudNativePG Cluster Never Reports a Healthy State

Symptom: after installing CloudNativePG and applying a `Cluster`, `kubectl get cluster -n postgres-lab` keeps reporting a status other than `Cluster in healthy state`, and `kubectl get pods -n postgres-lab` shows the instance pod stuck.

Likely causes, in order. The instance pod is `Pending` because its PersistentVolumeClaim (PVC, the pod's request for a disk) has nothing to bind to; this happens on a lab cluster with no default `StorageClass` (the setting that tells Kubernetes how to create disks). The operator pod in `cnpg-system` is not ready yet, so its validating webhook rejects the `Cluster`. Or the pinned PostgreSQL image failed to pull. Check the PVC first, since it is the most common cause on a new lab cluster:

```console
$ kubectl get pvc -n postgres-lab
```

A PVC stuck `Pending` points at storage; read its events with `kubectl describe pvc -n postgres-lab` to confirm the cause. Set `spec.storage.storageClass` in the `Cluster` to a class that exists on your cluster, or mark a `StorageClass` as the default, before retrying. [The Kubernetes manual](/docs/kubernetes/) covers PVCs that stay pending. If the PVC is bound, check the operator itself:

```console
$ kubectl get pods -n cnpg-system
```

Fix a not-ready operator pod before touching the `Cluster` again; its logs name the failure (webhook certificate, image pull or resource limits).

### The `postgres` Container Exits Right After Start

Symptom: `docker compose ps` shows the `postgres` service restarting or exited, and `pg_isready` never succeeds.

Read the container's log first; it names the cause:

```console
$ docker compose logs postgres
```

Likely causes, in order. `Database is uninitialized and superuser password is not specified` means the volume is empty and `POSTGRES_PASSWORD` is not set; set it in `compose.yaml`. A message that the data directory was initialized by an older PostgreSQL version means the volume holds data from a previous major version and the new image cannot open it; pin the image back to the old major, then upgrade as in [Upgrade to a New Major Version](#upgrade-to-a-new-major-version). A message about data under `/var/lib/postgresql/data` means the volume is mounted at the pre-18 path; mount `/var/lib/postgresql` as shown in [With Docker Compose](#with-docker-compose).

### Connections Rejected With Too Many Clients

Symptom: `FATAL: sorry, too many clients already`, or `FATAL: too many connections for role "<role>"` when a per-role limit is set.

Confirm current client usage against the ceiling from `SHOW max_connections;`, remembering that reserved slots are not available to ordinary roles. Count client sessions only, since background processes also appear in the view:

```console
$ psql -c "SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend';"
```

Find what is holding connections open without doing anything. Many `idle` rows point at an application pool that is too large; many `idle in transaction` rows point at code that never commits:

```console
$ psql -c "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;"
```

Put PgBouncer in transaction pooling mode in front of the application instead of raising `max_connections` again. Raising the ceiling moves the exhaustion point later and costs memory for every extra backend. `max_connections` also needs a restart to change.

### A Query or Deploy Hangs on a Lock

Symptom: a migration, a single `UPDATE` or a whole deploy sits with no progress.

Find the blocker with the `pg_blocking_pids` query from [Find What Is Blocking a Query](#find-what-is-blocking-a-query), then cancel the blocking query:

```console
$ psql -c "SELECT pg_cancel_backend(<blocking_pid>);"
```

If the blocker is `idle in transaction`, it has no running query to cancel, so terminate it with `pg_terminate_backend` instead. The application opened a transaction and never committed or rolled back. Fix the connection handling, and set a timeout so the server ends such sessions automatically:

```console
$ psql -c "ALTER DATABASE <db> SET idle_in_transaction_session_timeout = '10min';"
```

### `pg_stat_statements` Reports It Must Be Loaded

Symptom: `ERROR: pg_stat_statements must be loaded via shared_preload_libraries`.

The extension exists in the database but the module was not loaded at server start. Check what the server loaded:

```console
$ psql -c "SHOW shared_preload_libraries;"
```

If `pg_stat_statements` is missing, add it to `shared_preload_libraries` as shown in [Slow Queries and EXPLAIN](#slow-queries-and-explain) and restart PostgreSQL; a reload is not enough. If it is listed but the error persists, the server has not restarted since the change.

### The Primary's Disk Fills With WAL

Symptom: disk usage on the primary climbs steadily with no matching table growth, and the `pg_wal` directory is what is growing. If that file system fills, the server shuts down.

There are two common causes. First, check replication slots with the slot query from [Check Replication Lag and Slots](#check-replication-lag-and-slots) and look for `active = false` with large retained WAL; drop the slot if its consumer is gone, or fix the consumer and let it catch up. Then check that WAL archiving is succeeding, because PostgreSQL keeps every segment that `archive_command` fails to copy:

```console
$ psql -c "SELECT archived_count, last_archived_wal, failed_count, last_failed_time FROM pg_stat_archiver;"
```

A rising `failed_count` or a recent `last_failed_time` means archiving is failing. Fix the archive destination; `pgbackrest check` names the problem when pgBackRest does the archiving.

### A Standby Falls Further and Further Behind

Symptom: `replay_lag` in `pg_stat_replication` keeps growing, or reads from a standby return old data.

Compare the three lag columns from [Check Replication Lag and Slots](#check-replication-lag-and-slots) on the primary. A large `write_lag` means WAL takes long to reach the standby and be written there: check the network between them, and also the standby's disk and load, since `write_lag` alone does not prove a network fault. A small `write_lag` and `flush_lag` with a large `replay_lag` means the standby receives WAL but applies it slowly: its disk is too slow, or replay is paused or waiting behind long queries on the standby. Check on the standby whether replay is paused:

```console
$ psql -c "SELECT pg_is_wal_replay_paused();"
```

If it returns `t`, resume replay with `SELECT pg_wal_replay_resume();`. If it returns `f`, look for long-running queries on the standby with the oldest-transaction query from [Vacuum, Bloat and Wraparound](#vacuum-bloat-and-wraparound), and move long reports to a standby that is not used for failover.

### Logs Warn a Database Must Be Vacuumed

Symptom: `age(datfrozenxid)` climbing far past 200 million, then log warnings that a database "must be vacuumed within" a number of transactions.

Autovacuum cannot freeze old rows because something holds the cleanup horizon back. The three causes are an old open transaction, an inactive replication slot, or a forgotten prepared transaction (a transaction left half-finished by two-phase commit, which survives restarts). Check for the first with the oldest-transaction query from [Vacuum, Bloat and Wraparound](#vacuum-bloat-and-wraparound), and for the second with the slot query from [Check Replication Lag and Slots](#check-replication-lag-and-slots). List prepared transactions:

```console
$ psql -c "SELECT gid, prepared, owner, database FROM pg_prepared_xacts ORDER BY prepared;"
```

End a stuck ordinary transaction with `pg_terminate_backend`. For a prepared transaction, find its owner and the transaction manager that coordinates it, recover the outcome that manager recorded, and run the matching `COMMIT PREPARED '<gid>'` or `ROLLBACK PREPARED '<gid>'`; its age alone does not tell you which one is correct. Drop a slot only once you confirm it is abandoned, then run `VACUUM` on the oldest tables while you fix the root cause.

### A Query Scans the Whole Table Instead of Using an Index

Symptom: `EXPLAIN` shows a `Seq Scan` on a query that should use an index.

The usual causes are stale statistics, a missing index on the filtered columns, or a predicate that matches so much of the table that a full scan is cheaper. Refresh the statistics first:

```sql
ANALYZE <table>;
```

Then list the indexes on the table and check that one covers the filtered columns:

```console
$ psql -c "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = '<table>';"
```

If an index exists and statistics are fresh, check how many rows the predicate matches. A sequential scan on a predicate matching 40 percent of rows is often the correct plan, not a bug.

### pgBackRest Check or Backup Fails

Symptom: `pgbackrest backup` exits nonzero, or `pgbackrest check` reports an error.

Run the check command first; it names the failure (an archive timeout, a permission problem, an unreachable repository) so you do not have to guess:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> check
```

The most common root cause is a gap in WAL archiving: `archive_command` failed for a period and the repository is missing segments that a restore needs. Confirm with the `pg_stat_archiver` query in [The Primary's Disk Fills With WAL](#the-primarys-disk-fills-with-wal) that archiving is succeeding, not only configured, and run `pgbackrest verify` before trusting older backups. A stanza that was never initialized fails every command; run `stanza-create` as in [Set Up pgBackRest](#set-up-pgbackrest).

## Quick Reference

The commands below repeat the body in short form. The `SELECT` and `SHOW` statements run inside `psql`, or with `psql -c "<statement>"`.

| Task | Command |
| --- | --- |
| Install CloudNativePG with Helm | `helm upgrade --install cnpg cnpg/cloudnative-pg --version 0.30.0 --namespace cnpg-system --create-namespace -f values.yaml` |
| Install CloudNativePG from the official manifest | `kubectl apply --server-side -f https://raw.githubusercontent.com/cloudnative-pg/cloudnative-pg/release-1.31/releases/cnpg-1.31.0.yaml` |
| Create a PostgreSQL cluster | `kubectl apply -f cluster.yaml` |
| Verify the operator is running | `kubectl get pods -n cnpg-system` |
| Verify a cluster is healthy | `kubectl get cluster -n postgres-lab` |
| Start a lab PostgreSQL with Compose | `docker compose up -d` |
| Verify the Compose container | `docker compose ps` |
| Verify PostgreSQL answers | `docker compose exec postgres pg_isready -U postgres` |
| Server version | `SHOW server_version;` |
| Connection info | `psql -c '\conninfo'` |
| Test a remote server | `pg_isready -h <host> -p 5432` |
| Current `pg_hba.conf` contents | `SELECT line_number, type, database, user_name, address, auth_method, error FROM pg_hba_file_rules;` |
| Reload configuration | `SELECT pg_reload_conf();` |
| Connections by state | `SELECT datname, state, count(*) FROM pg_stat_activity GROUP BY datname, state;` |
| Cancel one query | `SELECT pg_cancel_backend(<pid>);` |
| End one session | `SELECT pg_terminate_backend(<pid>);` |
| Who blocks whom | `SELECT pid, pg_blocking_pids(pid) FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;` |
| Fail fast on locks | `SET lock_timeout = '5s';` |
| End idle transactions automatically | `ALTER DATABASE <db> SET idle_in_transaction_session_timeout = '10min';` |
| Top queries by total time | `SELECT query, total_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;` |
| Explain with real numbers | `EXPLAIN (ANALYZE, BUFFERS) <query>;` |
| Build an index without blocking writes | `CREATE INDEX CONCURRENTLY ...;` |
| Dead rows by table | `SELECT relname, n_dead_tup FROM pg_stat_user_tables ORDER BY n_dead_tup DESC;` |
| Wraparound distance | `SELECT datname, age(datfrozenxid) FROM pg_database;` |
| Manual vacuum | `VACUUM (VERBOSE, ANALYZE) <table>;` |
| Rewrite a bloated table online (19) | `REPACK (CONCURRENTLY) <table>;` |
| Replication lag | `SELECT application_name, replay_lag FROM pg_stat_replication;` |
| Replay paused on a standby | `SELECT pg_is_wal_replay_paused();` |
| Slots and retained WAL | `SELECT slot_name, active, restart_lsn FROM pg_replication_slots;` |
| Drop a slot | `SELECT pg_drop_replication_slot('<slot>');` |
| Archiving health | `SELECT failed_count, last_archived_wal FROM pg_stat_archiver;` |
| Logical dump | `pg_dump -Fc -d <db> -f backup.dump` |
| Restore into an existing database | `pg_restore -d <db> --clean --if-exists backup.dump` |
| Restore as a new database | `pg_restore -C -d postgres backup.dump` |
| pgBackRest stanza setup | `pgbackrest --stanza=<s> stanza-create` |
| pgBackRest status | `pgbackrest info` |
| pgBackRest archiving check | `pgbackrest --stanza=<s> check` |
| pgBackRest full backup | `pgbackrest --stanza=<s> --type=full backup` |
| pgBackRest repository verify | `pgbackrest --stanza=<s> verify` |
| pgBackRest restore latest | `pgbackrest --stanza=<s> --delta restore` |
| pgBackRest point-in-time restore | `pgbackrest --stanza=<s> --delta --type=time "--target=<timestamp>" --target-action=promote restore` |
| Major upgrade check pass | `pg_upgrade --old-bindir=<old> --new-bindir=<new> --old-datadir=<old-data> --new-datadir=<new-data> --check` |
| SQLite live backup | `sqlite3 <db> ".backup '<file>'"` |
| SQLite integrity check | `sqlite3 <db> "PRAGMA integrity_check;"` |

## Sources

- [`cloudnative-pg/cloudnative-pg` Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/cloudnative-pg/cloudnative-pg): the official chart, its current version and the operator version it installs.
- [CloudNativePG PostgreSQL upgrades](https://cloudnative-pg.io/docs/1.31/postgres_upgrades/): major upgrades by changing `imageName`.
- [CloudNativePG installation and upgrades](https://cloudnative-pg.io/docs/1.31/installation_upgrade/) and [CloudNativePG 1.31 release notes](https://cloudnative-pg.io/docs/1.31/release_notes/v1.31/): the manifest install command and PostgreSQL 19 support.
- [Official `postgres` Docker image](https://hub.docker.com/_/postgres): supported tags, environment variables and the PostgreSQL 18+ data directory layout.
- [PostgreSQL versioning policy](https://www.postgresql.org/support/versioning/): five-year support, current minor releases and end-of-life dates.
- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html): release date, `REPACK`, and the migration incompatibilities.
- [pg_upgrade](https://www.postgresql.org/docs/current/pgupgrade.html): option names, the `--check` pass and statistics regeneration after an upgrade.
- [PostgreSQL client authentication](https://www.postgresql.org/docs/current/client-authentication.html) and [the pg_hba_file_rules view](https://www.postgresql.org/docs/current/view-pg-hba-file-rules.html): `pg_hba.conf` rules, reloads and authentication failures.
- [PostgreSQL cumulative statistics views](https://www.postgresql.org/docs/current/monitoring-stats.html): `pg_stat_activity`, `pg_stat_replication`, `pg_stat_archiver` and the lag columns.
- [PostgreSQL routine vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html): dead rows, freezing and wraparound warnings and limits.
- [PostgreSQL autovacuum settings](https://www.postgresql.org/docs/current/runtime-config-vacuum.html): `autovacuum_freeze_max_age` and `autovacuum_vacuum_scale_factor` defaults.
- [PostgreSQL REPACK](https://www.postgresql.org/docs/19/sql-repack.html): online table rewrites in PostgreSQL 19.
- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html): loading through `shared_preload_libraries` and the statistics columns.
- [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) and [pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html): logical dump and restore options.
- [pgBackRest user guide](https://pgbackrest.org/user-guide.html) and [command reference](https://pgbackrest.org/command.html): configuration file, `archive_command`, stanzas, `check`, `verify`, delta and point-in-time restore.
- [PgBouncer configuration](https://www.pgbouncer.org/config.html): default port, admin users and `max_prepared_statements`.
- [SQLite: How To Corrupt An SQLite Database File](https://www.sqlite.org/howtocorrupt.html): why live copies corrupt and which backup methods are safe.
- [SQLite VACUUM INTO](https://www.sqlite.org/lang_vacuum.html) and [the sqlite3 shell](https://www.sqlite.org/cli.html): `.backup` and compacted copies.
- [YugabyteDB releases](https://docs.yugabyte.com/preview/releases/ybdb-releases/), [MongoDB 9.0 release notes](https://www.mongodb.com/docs/manual/release-notes/9.0/) and [CockroachDB licensing FAQ](https://www.cockroachlabs.com/docs/stable/licensing-faqs): landscape table versions and licenses.

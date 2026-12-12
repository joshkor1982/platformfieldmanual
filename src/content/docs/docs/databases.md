---
title: "Databases Field Manual"
description: "Choose the right database family, then run PostgreSQL like an operator: triage, connections, locks, slow queries, vacuum, replication and pgBackRest, plus safe SQLite backups."
sidebar:
  label: "Databases"
  order: 65
---

Download the [Databases PDF](/field-manuals/databases.pdf) for offline use, the [EPUB](/field-manuals/epub/databases.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#databases-field-manual).

## About This Manual

This manual covers two things. First, the database landscape as decision tables: nine families, what each one is for, the leading open-source pick in each, and when not to reach for it. Second, PostgreSQL as the worked example for operating a database: triage, connections, locks, slow queries, vacuum, replication and physical backups with pgBackRest, followed by a short section on backing up SQLite safely. It leaves out schema design, SQL tuning beyond `EXPLAIN`, and managed cloud databases ([the AWS manual](/docs/aws/) maps those services). Backup principles such as the 3-2-1 rule, recovery objectives and restore drills belong to [the Backup and Recovery manual](/docs/backup_recovery/). You need a Linux shell ([the Linux and systemd manual](/docs/linux_systemd/)) and `psql` access to a PostgreSQL server.

Versions, defaults and commands were checked against each project's official documentation on 2026-12-12. The manual was written against **PostgreSQL 19** (19.0, released 2026-11-19) and **PostgreSQL 18** (18.7), **pgBackRest 2.60.1**, **PgBouncer 1.26.1** and **SQLite 3.55.0**. The deploy section was checked against **CloudNativePG 1.31.0** (Helm chart `cloudnative-pg` version 0.30.0) and the `postgres:19` Docker Hub image. Every `psql` query shown works on PostgreSQL 15 through 19 unless a version is named inline. Placeholders sit in angle brackets: `<db>` is a database name, `<pid>` a backend process ID, `<table>` a table name.

## What It Is

A database is the system of record for state that must survive a crash: orders, accounts, configuration, anything an application cannot recompute. It gives you three guarantees a plain file does not. A **transaction** groups several changes so they all happen or none do; moving money between two accounts never leaves one debited and the other not credited. **Durability** means a committed change survives a power cut. **Concurrency control** means two users editing the same row at once get a defined result instead of a corrupt one.

PostgreSQL delivers durability with a **write-ahead log (WAL)**: every change is written to a sequential log and flushed to disk before the data files change, so after a crash the server replays the log to a consistent state. The same log feeds two other features in this manual. **Streaming replication** ships WAL to **standby** servers that follow the **primary** (the one server that accepts writes). **Point-in-time recovery (PITR)** replays archived WAL on top of a backup to reach any chosen moment.

Two ideas from the backup manual apply throughout. The **recovery point objective (RPO)** is how much recent data you can afford to lose, and the **recovery time objective (RTO)** is how long the restore may take. Replication and backups answer different questions: replication keeps you running when a machine dies, and a backup brings data back after someone deletes it. [The Backup and Recovery manual](/docs/backup_recovery/) explains both in full.

## The Storage Landscape

Start from the dominant requirement, not the product you already know. Each row names the family, what it buys you, the leading open-source system to evaluate first, and the condition under which picking it would be a mistake.

| Family | What It's For | Leading Open-Source Pick | When Not To Use It |
| --- | --- | --- | --- |
| Relational | Structured data with relationships, invariants that must hold under concurrency, queries that will evolve | PostgreSQL | Access pattern is a single key at memory speed, or you need write throughput beyond one primary with no ceiling in sight |
| Key-value | Point lookups at memory speed: caches, sessions, rate limits, leaderboards | Valkey (or Redis, license permitting) | You need queries by field, joins, or any data you cannot afford to lose on a failover |
| Document | Self-contained, nested, variably shaped records read and written as whole units | MongoDB (or PostgreSQL `jsonb` for a payload column) | The data is secretly relational: you are referencing everywhere and joining in application code |
| Wide-column | Write volume beyond one primary, data that partitions naturally by key plus time, multi-datacenter | Apache Cassandra | Scale is modest, queries are ad hoc, or the team cannot staff ongoing repair and compaction |
| Time-series | Timestamped metrics and telemetry, range reads over recent time, retention by dropping old data | Prometheus for operational metrics; TimescaleDB when it must join relational data | You are storing high-cardinality identifiers as labels, or the data is really events and logs, not metrics |
| Search | Ranked text retrieval, faceted discovery, log and event search at scale | OpenSearch (or Elasticsearch) | You are tempted to make it the system of record; it is a rebuildable index, never the only copy |
| Graph | Deep or variable-length traversals over relationship-rich data as the primary, recurring workload | Neo4j Community (or Apache AGE inside PostgreSQL) | The traversal is one to three fixed hops; a foreign key and a join already do this |
| Vector | Nearest-neighbor similarity search over embeddings for retrieval-augmented generation (RAG), semantic search, deduplication | pgvector inside PostgreSQL | You have not counted your chunks yet; many corpora fit comfortably in a single PostgreSQL table |
| Distributed SQL | SQL plus ACID transactions across nodes or regions with no data loss on a node failure | TiDB or YugabyteDB (Apache 2.0 cores); CockroachDB where its license fits | The real problem is "the database is slow" or "we might grow"; a bigger machine or a better schema fixes that cheaper |

ACID in the last row is shorthand for the guarantees in [What It Is](#what-it-is): atomic, consistent, isolated and durable transactions. Streaming and queueing systems have their own manuals ([Kafka](/docs/kafka/), [NATS](/docs/nats/), [MQTT](/docs/mqtt/)), as does [object storage](/docs/object_storage/); this table stops at the database boundary.

### Current Line and License, at a Glance

Versions and licenses drift faster than the model above, so confirm them before a design review.

| Pick | Current Line (checked 2026-12-09) | License |
| --- | --- | --- |
| PostgreSQL | 19 (released 2026-11-19); 18 | PostgreSQL License (permissive) |
| Valkey | 9.2 | BSD-3-Clause (Linux Foundation) |
| MongoDB | 9.0 (released 2026-09-28) | SSPL (source-available, not OSI open source) |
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
"Open source" and "source-available" are different claims. MongoDB (SSPL), Neo4j Enterprise (commercial) and CockroachDB (CockroachDB Software License, for every release from 24.3.0 onward) are source-available, not OSI open source. Use the right word in a procurement conversation.
:::

## PostgreSQL Versions and Upgrades

PostgreSQL ships one major version a year and supports each for five years, so five majors are supported at any time. PostgreSQL 14 reached end of life on 2026-11-12 and receives no more fixes; PostgreSQL 15 follows on 2027-11-11. Plan one major upgrade a year and you never run unsupported software.

Check which version a server runs:

```console
$ psql -c "SHOW server_version;"
```

A major upgrade needs one of three paths: `pg_dumpall` and restore, `pg_upgrade` (which rewrites the catalog in place and is the fast path for large clusters), or logical replication into a new server. Read the "Migration" section of the target release's notes first. PostgreSQL 19, for example, always runs with `standard_conforming_strings` on, so make dumps for it with the PostgreSQL 19 `pg_dump`, not the old server's copy. It also raises the default `max_locks_per_transaction` from 64 to 128 and turns JIT compilation off by default.

## Deploy PostgreSQL

PostgreSQL runs as an ordinary server process, so all three deployment methods in this manual apply. On Kubernetes, install it through the CloudNativePG operator, with Helm or with CloudNativePG's own install manifest; either path gives you the same operator and the same `Cluster` custom resource (CRD, the schema Kubernetes uses to recognize a new kind of object), never a hand-written StatefulSet. On a single machine or for a quick lab, Docker Compose runs the official `postgres` image directly.

### On Kubernetes With Helm

Choose this when you already manage other cluster add-ons with Helm and want the operator's lifecycle, upgrades and values tracked the same way. CloudNativePG publishes the official chart, [`cloudnative-pg/cloudnative-pg` on Artifact Hub](https://artifacthub.io/packages/helm/cloudnative-pg/cloudnative-pg), which installs the CloudNativePG operator: the controller that watches for `Cluster` objects and creates, fails over and upgrades the PostgreSQL instances behind them. Chart 0.30.0 installs operator version 1.31.0, the current release as of this check, which added support for PostgreSQL 19.

Add the chart repository:

```console
$ helm repo add cnpg https://cloudnative-pg.github.io/charts
```

Pull the current chart index:

```console
$ helm repo update cnpg
```

Save the settings worth changing from the chart defaults as `values.yaml`. The defaults have no resource requests, so a shared lab cluster benefits from a cap:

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

The operator is running but has not started a database yet. Create a `Cluster` to get one. Save this as `cluster.yaml`. It pins the PostgreSQL major version explicitly rather than relying on the operator's default, in keeping with the immutable infrastructure practice of always naming the exact image a cluster runs:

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

Check the cluster object itself. Its `STATUS` column reports `Cluster in healthy state` once the primary is ready, with no extra tooling required:

```console
$ kubectl get cluster -n postgres-lab
```

For deeper detail, the `kubectl cnpg status pg-lab -n postgres-lab` command adds replication slot status, backup configuration and per-instance roles, but it needs the separate `cnpg` kubectl plugin (installed from Krew, Homebrew or CloudNativePG's install script), so treat it as optional beyond the `kubectl get cluster` check above.

### On Kubernetes With Manifests

CloudNativePG also ships an official static install manifest as a release asset on GitHub, so you can install the same operator without Helm. Download and apply the manifest for the version you verified. CloudNativePG's own install instructions require `--server-side` for this apply; client-side apply is not supported for this manifest:

```console
$ kubectl apply --server-side -f https://raw.githubusercontent.com/cloudnative-pg/cloudnative-pg/release-1.31/releases/cnpg-1.31.0.yaml
```

Confirm the controller pod is running, the same check as the Helm path:

```console
$ kubectl get pods -n cnpg-system
```

This is the same operator and the same `Cluster` CRD as the Helm installation, only applied as a single bundle instead of a chart release. Create the same cluster:

```console
$ kubectl apply -f cluster.yaml
```

Confirm it reaches a healthy state:

```console
$ kubectl get cluster -n postgres-lab
```

### With Docker Compose

Choose this for a single-node PostgreSQL on your own machine or CI runner, with no Kubernetes involved. PostgreSQL 19 (19.0) has a stable `postgres:19` tag on the official Docker Hub image as of this check. Save this as `compose.yaml`. Images from PostgreSQL 18 onward store data under a major-version subdirectory, so the named volume mounts the parent directory, `/var/lib/postgresql`, not the old `/var/lib/postgresql/data` path; mounting the old path directly leaves a stray `data` directory that the entrypoint refuses to start against:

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

These steps are a lab starting point, not a production design. A production cluster needs more than one instance with CloudNativePG managing failover, TLS between the application and the database (see [the TLS Certificates manual](/docs/tls_certificates/)), the database password and connection string kept out of the manifest (see [the Secrets manual](/docs/secrets/)), and the pgBackRest backup strategy this manual covers later in [Backup: `pg_dump` Versus pgBackRest, in Brief](#backup-pg_dump-versus-pgbackrest-in-brief) rather than the single data volume shown here.

## Triage Order

When a PostgreSQL database misbehaves and you know nothing yet, run these four checks in order. Each one rules out a whole class of problem.

Confirm you can connect, and to which server:

```console
$ psql "host=<host> dbname=<db> user=<user>" -c '\conninfo'
```

Check for connection saturation:

```console
$ psql -c "SELECT count(*), max_conn FROM pg_stat_activity, (SELECT setting::int AS max_conn FROM pg_settings WHERE name = 'max_connections') s GROUP BY max_conn;"
```

Check for anything waiting on a lock right now:

```console
$ psql -c "SELECT pid, wait_event_type, wait_event, query FROM pg_stat_activity WHERE wait_event_type = 'Lock';"
```

Check replication lag if this node has standbys:

```console
$ psql -c "SELECT application_name, state, write_lag, flush_lag, replay_lag FROM pg_stat_replication;"
```

| Symptom | Go To |
| --- | --- |
| `too many connections` or new connections hang | [Connections](#connections) |
| A query or deploy hangs | [Locks](#locks) |
| A specific query got slower over time | [Slow Queries and EXPLAIN](#slow-queries-and-explain) |
| Table bigger than expected, disk filling | [Vacuum and Bloat](#vacuum-and-bloat) |
| Standby falling behind, or WAL disk filling on the primary | [Replication Status](#replication-status) |

## Connections

Connection trouble is the most common first symptom, so start here. PostgreSQL starts one server process per connection, which makes connections expensive and `max_connections` a hard ceiling, not a soft target.

See the ceiling:

```console
$ psql -c "SHOW max_connections;"
```

Break current connections down by state and database:

```console
$ psql -c "SELECT datname, state, count(*) FROM pg_stat_activity GROUP BY datname, state ORDER BY count(*) DESC;"
```

Find the longest-idle connections holding a slot for no reason:

```console
$ psql -c "SELECT pid, usename, datname, state, now() - state_change AS idle_for FROM pg_stat_activity WHERE state = 'idle' ORDER BY idle_for DESC LIMIT 20;"
```

Cancel the running query of one backend and leave its session alive, the gentle option:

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

The sizing rule that surprises people: a database does more work with fewer active server connections than client-side intuition expects. Tens of server connections usually beat thousands. Put a **connection pooler** in front rather than raising `max_connections` to match the client count. PgBouncer is the standard choice. In transaction pooling mode it lends a server connection to a client for one transaction at a time, so a few dozen server connections serve thousands of clients. The cost is session state: `SET`, session-level advisory locks and SQL-level `PREPARE` do not follow the client between transactions. Protocol-level prepared statements, the kind most drivers use, do work, because PgBouncer tracks them (`max_prepared_statements`, default 200).

Check what PgBouncer itself sees, from its admin console on its default port, 6432. The user must be listed in `admin_users` or `stats_users`:

```console
$ psql -h <pgbouncer-host> -p 6432 -U <admin-user> pgbouncer -c "SHOW POOLS;"
```

## Locks

Every write takes a lock, and the lock graph is where "the deploy is hanging" and "one query took down the app" both live.

See every lock currently held or waited for:

```console
$ psql -c "SELECT pid, locktype, relation::regclass, mode, granted FROM pg_locks ORDER BY relation;"
```

Find exactly who is blocking whom. `pg_blocking_pids()` asks the lock manager directly, which is more reliable than joining `pg_locks` by hand, especially for row locks, which appear as `transactionid` waits with no relation:

```console
$ psql -c "SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event, left(query, 60) AS query FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;"
```

Each row is a waiting session, and `blocked_by` lists the process IDs holding it up. Cancel or terminate the blocker with the commands from [Connections](#connections).

Protect a migration from queueing forever behind a lock it cannot get; it fails after five seconds instead, and you retry later:

```sql
SET lock_timeout = '5s';
```

The usual causes of a long block are an open transaction left idle mid-edit (`idle in transaction` in `pg_stat_activity`), `CREATE INDEX` without `CONCURRENTLY` taking a lock that blocks writes, and an `ALTER TABLE` that rewrites the table. Find idle-in-transaction sessions, the silent lock holders nobody notices:

```console
$ psql -c "SELECT pid, usename, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE state = 'idle in transaction' ORDER BY xact_age DESC;"
```

## Slow Queries and EXPLAIN

Find out what is slow before guessing. The `pg_stat_statements` extension records every query's call count and timing. It must be loaded at server start, so add it to `postgresql.conf` and restart PostgreSQL once:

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

Ask the planner what it will do and, with `ANALYZE`, what it did. `ANALYZE` runs the statement for real, so wrap data-changing statements in a transaction you roll back:

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 20;
```

Read the plan from the innermost node outward; the most indented node runs first. Two things matter most: the gap between the planner's estimated rows and the actual rows (a wide gap means stale statistics), and a `Seq Scan` (a read of the whole table) where you expected an index.

Build the index the query needs without blocking writes on the table:

```sql
CREATE INDEX CONCURRENTLY orders_customer_created_idx ON orders (customer_id, created_at DESC);
```

Rerun the `EXPLAIN` and confirm the sequential scan became an index scan. Refresh statistics when you suspect the planner is working from old numbers:

```sql
ANALYZE orders;
```

Check whether an index is ever used before trusting that it earns its write cost:

```console
$ psql -c "SELECT indexrelname, idx_scan FROM pg_stat_user_indexes WHERE relname = 'orders';"
```

An index with `idx_scan` near zero on a mature table slows every write and helps no read. Confirm it is unused on standbys too, because these counters are per server, then drop it.

## Vacuum and Bloat

PostgreSQL never overwrites a row in place. An `UPDATE` or `DELETE` marks the old row version dead and writes a new one, and the dead versions take up space until `VACUUM` reclaims it. That leftover space is **bloat**. `VACUUM` also **freezes** old rows so their transaction IDs can be reused, which prevents **transaction ID wraparound**: transaction IDs are 32-bit counters, and a database that runs out stops accepting writes. The background `autovacuum` workers do all of this automatically and are almost always the right default; your job is watching them keep up.

Find tables with the most dead rows waiting to be reclaimed:

```console
$ psql -c "SELECT relname, n_live_tup, n_dead_tup, round(n_dead_tup::numeric / GREATEST(n_live_tup, 1) * 100, 1) AS dead_pct, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;"
```

Autovacuum vacuums a table once dead rows exceed 20 percent of it (`autovacuum_vacuum_scale_factor`, default 0.2) plus a small threshold. A `dead_pct` well past 20 with a stale or empty `last_autovacuum` means autovacuum is not keeping up. The usual causes are a table too hot for the default settings, cost-based throttling that is too conservative for its size, or a long-running transaction holding back the cleanup horizon (vacuum cannot remove rows that any open transaction might still see).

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

Plain `VACUUM` makes dead space reusable but rarely returns it to the operating system. Shrinking a bloated table means rewriting it. `VACUUM FULL` does that but holds an exclusive lock that blocks reads and writes for the whole rewrite. PostgreSQL 19 adds `REPACK`, which replaces `VACUUM FULL` and `CLUSTER` (both still work), and `REPACK (CONCURRENTLY)` rewrites the table while it stays readable and writable. On older versions, the `pg_repack` extension does the same job online.

Rebuild a bloated table on PostgreSQL 19 without blocking the application:

```sql
REPACK (CONCURRENTLY) orders;
```

:::caution
Never use a rewrite to fight wraparound. The PostgreSQL documentation recommends `VACUUM` for that, because a rewrite takes far longer and can fail late on a busy table.
:::

Tune autovacuum per table when one hot table needs more attention than the database-wide defaults give it:

```sql
ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.05);
```

## Replication Status

Streaming replication ships WAL from the primary to standbys. It is asynchronous by default, which means a failover can lose the last moments of committed writes; that loss is your RPO. Synchronous standbys (`synchronous_standby_names`) buy zero loss at a latency cost on every commit.

Check every standby's lag from the primary, in bytes not yet replayed and in time:

```console
$ psql -c "SELECT application_name, client_addr, state, sync_state, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)) AS replay_bytes, write_lag, flush_lag, replay_lag FROM pg_stat_replication;"
```

The `*_lag` columns are time intervals: how long ago the primary flushed WAL that the standby has written, flushed or applied. Check lag from the standby's own point of view:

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

Drop an abandoned slot:

```console
$ psql -c "SELECT pg_drop_replication_slot('<slot_name>');"
```

Replication is not high availability by itself; something has to detect a failed primary and promote a standby. Patroni (with etcd or Consul as its consensus store, see [the etcd manual](/docs/etcd/)) is the standard answer on virtual machines, and CloudNativePG is the Kubernetes operator that manages the whole lifecycle declaratively; [Deploy PostgreSQL](#deploy-postgresql) covers installing it. Whichever you run, rehearse a failover on purpose before you need one.

Replication is also not backup. A standby replays a `DROP TABLE` within milliseconds.

## Backup: `pg_dump` Versus pgBackRest, in Brief

[The Backup and Recovery manual](/docs/backup_recovery/) owns the principles: keep three copies on two kinds of storage with one offsite and one immutable, set an RPO and RTO, and count a backup only once you have restored from it. It also explains WAL archiving. This section covers the two PostgreSQL tools that put those principles into practice, because they answer different recovery points.

**`pg_dump`** exports a consistent logical copy of one database, portable across PostgreSQL versions and CPU architectures. Your RPO equals your dump interval, and a restore rebuilds every index from scratch, so it does not scale as the main strategy for large databases. Use it for migrations, for a known-good copy of specific tables, and for small databases where a nightly dump is enough.

Take a dump in the compressed custom format:

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

Restore it into an existing database, dropping and recreating every object the dump contains:

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

Restore it as a new database instead: `-C` creates the database named in the dump, and `-d postgres` is only the database to connect to first:

```console
$ pg_restore -C -d postgres backup.dump
```

**pgBackRest** takes physical backups (full, differential and incremental copies of the data files) and archives WAL continuously, which is what buys point-in-time recovery: replay to the moment before a bad deploy, not back to last night's dump. It compresses, encrypts, runs in parallel, and writes to local disk, SFTP or an S3-compatible bucket. A **stanza** is pgBackRest's name for one PostgreSQL cluster and its backup configuration. pgBackRest runs as the `postgres` operating system user.

Show backups and the archived WAL range for every stanza:

```console
$ sudo -u postgres pgbackrest info
```

Confirm that archiving and backups are configured correctly. `check` validates `archive_command` and confirms that WAL segments reach the repository, so it catches the misconfiguration that silently produces incomplete backups:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> check
```

Take a full backup:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --type=full backup
```

Verify that the backups and WAL already in the repository are intact, without restoring them:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> verify
```

A restore writes into the data directory, so stop PostgreSQL first. By default pgBackRest expects that directory to be empty; `--delta` lets it restore over the existing files, using checksums to keep the ones that already match, which is much faster on a large cluster.

:::caution
A restore replaces the current contents of the data directory. Restore to a scratch server first unless you are recovering this one on purpose.
:::

Restore the latest backup and replay all archived WAL:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --delta restore
```

Restore to an exact timestamp, the point-in-time recovery that justifies running pgBackRest. `--target-action=promote` opens the server for writes when it reaches the target; the default, `pause`, waits for you to inspect it first:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --delta --type=time "--target=2026-12-09 14:03:00+00" --target-action=promote restore
```

Start PostgreSQL afterward and confirm the data is what you expected. Then schedule the same restore to a scratch server and time it, as [the Backup and Recovery manual](/docs/backup_recovery/) describes.

## Backing Up SQLite

SQLite is a database engine in a library: the whole database is one file that the application opens directly, with no server. It is common in edge devices, single-node tools and test setups. Its trap is that the file looks safe to copy and is not. A copy taken while a transaction is writing can contain half old and half new pages, and a database in WAL mode keeps recent commits in a separate `-wal` file beside the main file. Never `cp` a live SQLite database.

Make a consistent copy of a live database with the `sqlite3` shell's `.backup` command, which uses SQLite's backup API:

```console
$ sqlite3 /var/lib/app/app.db ".backup '/backups/app.db'"
```

Or write a compacted copy with `VACUUM INTO`. The target file must not exist yet:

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

For copying a live database to another host over SSH, SQLite 3.47.0 and later include `sqlite3_rsync`, which transfers only the changed pages.

## When It Breaks

### The Cluster Never Reaches Healthy State

Symptom: after installing CloudNativePG and applying a `Cluster`, `kubectl get cluster -n postgres-lab` keeps reporting a status other than `Cluster in healthy state`, and `kubectl get pods -n postgres-lab` shows the instance pod stuck.

Likely causes, in order: the instance pod is `Pending` because its PersistentVolumeClaim has nothing to bind to, which happens on a lab cluster with no default `StorageClass`; the operator pod in `cnpg-system` is not ready yet, so its validating webhook rejects the `Cluster`; or the pinned PostgreSQL image failed to pull. Check the PVC first, since it is the most common cause on a fresh lab cluster:

```console
$ kubectl get pvc -n postgres-lab
```

A PVC stuck `Pending` confirms the storage cause; set `storage.storageClassName` in the `Cluster` to a class that exists on your cluster, or enable a default `StorageClass` before retrying. If the PVC is bound, check the operator itself:

```console
$ kubectl get pods -n cnpg-system
```

Fix a not-ready operator pod before touching the `Cluster` again; its logs name the failure (webhook certificate, image pull or resource limits).

### Connections Exhausted

Symptom: `FATAL: sorry, too many clients already`, or `FATAL: too many connections for role "<role>"` when a per-role limit is set.

Confirm current usage against the ceiling:

```console
$ psql -c "SELECT count(*) FROM pg_stat_activity;"
```

Find what is holding connections open without doing anything:

```console
$ psql -c "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;"
```

Put PgBouncer in transaction pooling mode in front of the application rather than raising `max_connections` again. Raising the ceiling moves the exhaustion point later and costs memory for every extra backend. `max_connections` also needs a restart to change.

### Query or Deploy Hangs on a Lock

Symptom: a migration, a single `UPDATE` or a whole deploy sits with no progress.

Find the blocker with the `pg_blocking_pids` query from [Locks](#locks), then cancel the blocking query:

```console
$ psql -c "SELECT pg_cancel_backend(<blocking_pid>);"
```

If the blocker is `idle in transaction`, the application opened a transaction and never committed or rolled back. Fix the connection handling, and set a timeout so it cannot happen silently again:

```console
$ psql -c "ALTER DATABASE <db> SET idle_in_transaction_session_timeout = '10min';"
```

### `pg_stat_statements` Reports It Must Be Loaded

Symptom: `ERROR: pg_stat_statements must be loaded via shared_preload_libraries`.

The extension exists in the database but the module was not loaded at server start. Add it to `shared_preload_libraries` as shown in [Slow Queries and EXPLAIN](#slow-queries-and-explain) and restart PostgreSQL; a reload is not enough.

### WAL Filling the Primary's Disk

Symptom: disk usage on the primary climbs steadily with no matching table growth, and the `pg_wal` directory is what is growing.

There are two common causes. Check replication slots with the slot query from [Replication Status](#replication-status) and look for `active = false` with large retained WAL; drop the slot if its consumer is gone, or fix the consumer and let it catch up. Then check that WAL archiving is succeeding, because PostgreSQL keeps every segment that `archive_command` fails to copy:

```console
$ psql -c "SELECT archived_count, last_archived_wal, failed_count, last_failed_time FROM pg_stat_archiver;"
```

### Autovacuum Falling Behind, Approaching Wraparound

Symptom: `age(datfrozenxid)` climbing far past 200 million, then log warnings that a database "must be vacuumed within" a number of transactions.

Find what holds the cleanup horizon back: an old transaction from the query in [Vacuum and Bloat](#vacuum-and-bloat), an inactive replication slot, or a forgotten prepared transaction. List prepared transactions:

```console
$ psql -c "SELECT gid, prepared, owner, database FROM pg_prepared_xacts ORDER BY prepared;"
```

End the stuck transaction (`pg_terminate_backend`, or `ROLLBACK PREPARED '<gid>'` for a prepared one), then run `VACUUM` on the oldest tables while you fix the root cause.

### EXPLAIN Shows a Sequential Scan You Did Not Expect

Symptom: a query that should use an index scans the whole table instead.

Refresh the statistics first:

```sql
ANALYZE <table>;
```

Then check whether an index exists on the filtered columns at all, and whether the predicate matches a large share of the table. A sequential scan on a predicate matching 40 percent of rows is often the correct plan, not a bug.

### pgBackRest Check or Backup Fails

Symptom: `pgbackrest backup` exits nonzero, or `pgbackrest check` reports an error.

Run the check command first; it names the failure (an archive timeout, a permission problem, an unreachable repository) instead of making you guess:

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> check
```

The most common root cause is a gap in WAL archiving: `archive_command` failed for a period and the repository is missing segments that a restore needs. Confirm with `pg_stat_archiver` (query above) that archiving is succeeding, not only configured, and run `pgbackrest verify` before trusting older backups.

## Quick Reference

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
| Connections by state | `SELECT datname, state, count(*) FROM pg_stat_activity GROUP BY datname, state;` |
| Cancel one query | `SELECT pg_cancel_backend(<pid>);` |
| End one session | `SELECT pg_terminate_backend(<pid>);` |
| Who blocks whom | `SELECT pid, pg_blocking_pids(pid) FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0;` |
| Top queries by total time | `SELECT query, total_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;` |
| Explain with real numbers | `EXPLAIN (ANALYZE, BUFFERS) <query>;` |
| Build an index without blocking writes | `CREATE INDEX CONCURRENTLY ...;` |
| Dead rows by table | `SELECT relname, n_dead_tup FROM pg_stat_user_tables ORDER BY n_dead_tup DESC;` |
| Wraparound distance | `SELECT datname, age(datfrozenxid) FROM pg_database;` |
| Manual vacuum | `VACUUM (VERBOSE, ANALYZE) <table>;` |
| Rewrite a bloated table online (19) | `REPACK (CONCURRENTLY) <table>;` |
| Replication lag | `SELECT application_name, replay_lag FROM pg_stat_replication;` |
| Slots and retained WAL | `SELECT slot_name, active, restart_lsn FROM pg_replication_slots;` |
| Drop a slot | `SELECT pg_drop_replication_slot('<slot>');` |
| Archiving health | `SELECT failed_count, last_archived_wal FROM pg_stat_archiver;` |
| Logical dump | `pg_dump -Fc -d <db> -f backup.dump` |
| Restore into an existing database | `pg_restore -d <db> --clean --if-exists backup.dump` |
| Restore as a new database | `pg_restore -C -d postgres backup.dump` |
| pgBackRest status | `pgbackrest info` |
| pgBackRest archiving check | `pgbackrest --stanza=<s> check` |
| pgBackRest full backup | `pgbackrest --stanza=<s> --type=full backup` |
| pgBackRest repository verify | `pgbackrest --stanza=<s> verify` |
| pgBackRest point-in-time restore | `pgbackrest --stanza=<s> --delta --type=time "--target=<timestamp>" --target-action=promote restore` |
| SQLite live backup | `sqlite3 <db> ".backup '<file>'"` |
| SQLite integrity check | `sqlite3 <db> "PRAGMA integrity_check;"` |

## Sources

- [`cloudnative-pg/cloudnative-pg` Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/cloudnative-pg/cloudnative-pg): the official chart, its current version and the operator version it installs.
- [CloudNativePG installation and upgrades](https://cloudnative-pg.io/docs/1.31/installation_upgrade/) and [CloudNativePG 1.31 release notes](https://cloudnative-pg.io/docs/1.31/release_notes/v1.31/): the manifest install command and PostgreSQL 19 support.
- [Official `postgres` Docker image](https://hub.docker.com/_/postgres): supported tags, environment variables and the PostgreSQL 18+ data directory layout.
- [PostgreSQL versioning policy](https://www.postgresql.org/support/versioning/): five-year support, current minor releases and end-of-life dates.
- [PostgreSQL 19 release notes](https://www.postgresql.org/docs/19/release-19.html): release date, `REPACK`, and the migration incompatibilities.
- [PostgreSQL cumulative statistics views](https://www.postgresql.org/docs/current/monitoring-stats.html): `pg_stat_activity`, `pg_stat_replication`, `pg_stat_archiver` and the lag columns.
- [PostgreSQL routine vacuuming](https://www.postgresql.org/docs/current/routine-vacuuming.html): dead rows, freezing and wraparound warnings and limits.
- [PostgreSQL autovacuum settings](https://www.postgresql.org/docs/current/runtime-config-vacuum.html): `autovacuum_freeze_max_age` and `autovacuum_vacuum_scale_factor` defaults.
- [PostgreSQL REPACK](https://www.postgresql.org/docs/19/sql-repack.html): online table rewrites in PostgreSQL 19.
- [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html): loading through `shared_preload_libraries` and the statistics columns.
- [pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html) and [pg_restore](https://www.postgresql.org/docs/current/app-pgrestore.html): logical dump and restore options.
- [pgBackRest user guide](https://pgbackrest.org/user-guide.html) and [command reference](https://pgbackrest.org/command.html): stanzas, `check`, `verify`, delta and point-in-time restore.
- [PgBouncer configuration](https://www.pgbouncer.org/config.html): default port, admin users and `max_prepared_statements`.
- [SQLite: How To Corrupt An SQLite Database File](https://www.sqlite.org/howtocorrupt.html): why live copies corrupt and which backup methods are safe.
- [SQLite VACUUM INTO](https://www.sqlite.org/lang_vacuum.html) and [the sqlite3 shell](https://www.sqlite.org/cli.html): `.backup` and compacted copies.
- [YugabyteDB releases](https://docs.yugabyte.com/preview/releases/ybdb-releases/), [MongoDB 9.0 release notes](https://www.mongodb.com/docs/manual/release-notes/9.0/) and [CockroachDB licensing FAQ](https://www.cockroachlabs.com/docs/stable/licensing-faqs): landscape table versions and licenses.

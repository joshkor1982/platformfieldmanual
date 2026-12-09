---
title: "Databases Field Manual"
description: "The storage landscape as decision tables, then operator-grade PostgreSQL: triage, locks, slow queries, vacuum, replication, backup."
sidebar:
  label: "Databases"
  order: 53
---

## About This Manual

This manual covers two things. First, the database landscape as decision tables: nine families, what each one is for, the leading open-source pick in each, and when not to reach for it. Second, PostgreSQL as the worked example for operator-grade database triage, because it is the default choice in most of those tables and the one you will run the most.

The landscape tables were checked against each project's own documentation and release notes on 2026-12-09. PostgreSQL's current major release is **PostgreSQL 19**, which went GA on 2026-11-19. PostgreSQL 18 remains fully supported and widely deployed; both are current production choices. PostgreSQL 14 reached end of life on 2026-11-12 and no longer receives fixes; if you operate it, you are already overdue for an upgrade. Five majors are supported at a time, each for five years, so plan one major upgrade a year and you never run end-of-life software.

Every `psql` command here is unchanged across PostgreSQL 14 through 19 unless flagged inline. Sample output appears only where it is deterministic; most of these queries return numbers specific to your database, so the shape of the output is shown instead.

Placeholders sit in angle brackets. `<db>` is a database name, `<pid>` a backend process ID, `<table>` a table name.

## The Storage Landscape

Start from the dominant requirement, not the product you already know. Each row names the family, what it actually buys you, the leading open-source system to evaluate first, and the condition under which picking it would be a mistake.

| Family | What It's For | Leading Open-Source Pick | When Not To Use It |
| --- | --- | --- | --- |
| Relational | Structured data with relationships, invariants that must hold under concurrency, queries that will evolve | PostgreSQL | Access pattern is a single key at memory speed, or you need write throughput beyond one primary with no ceiling in sight |
| Key-value | Point lookups at memory speed: caches, sessions, rate limits, leaderboards | Valkey (or Redis, license permitting) | You need queries by field, joins, or any data you cannot afford to lose on a failover |
| Document | Self-contained, nested, variably shaped records read and written as whole units | MongoDB (or PostgreSQL `jsonb` for a payload column) | The data is secretly relational: you are referencing everywhere and joining in application code |
| Wide-column | Write volume beyond one primary, data that partitions naturally by key plus time, multi-datacenter | Apache Cassandra | Scale is modest, queries are ad hoc, or the team cannot staff ongoing repair and compaction |
| Time-series | Timestamped metrics and telemetry, range reads over recent time, retention by dropping old data | Prometheus for operational metrics; TimescaleDB when it must join relational data | You are storing high-cardinality identifiers as labels, or the data is really events and logs, not metrics |
| Search | Ranked text retrieval, faceted discovery, log and event search at scale | OpenSearch (or Elasticsearch) | You are tempted to make it the system of record; it is a rebuildable index, never the only copy |
| Graph | Deep or variable-length traversals over relationship-rich data as the primary, recurring workload | Neo4j Community (or Apache AGE inside PostgreSQL) | The traversal is one to three fixed hops; a foreign key and a join already do this |
| Vector | Nearest-neighbor similarity search over embeddings for RAG, semantic search, deduplication | pgvector inside PostgreSQL | You have not counted your chunks yet; most corpora never leave the range a single Postgres table serves comfortably |
| Distributed SQL | SQL plus ACID transactions across nodes or regions with zero data loss on a node failure | TiDB or YugabyteDB (Apache 2.0 cores); CockroachDB where its license fits | The real problem is "the database is slow" or "we might grow"; a bigger machine or a better schema fixes that cheaper |

Streaming and queueing (Kafka, NATS, MQTT) and object storage (S3-compatible stores) are their own manuals; this table stops at the database boundary.

### Current Line and License, at a Glance

Pin these before a design review, because version and license drift faster than the model above.

| Pick | Current Line (checked 2026-12-09) | License |
| --- | --- | --- |
| PostgreSQL | 19 (GA 2026-11-19); 18 supported | PostgreSQL License (permissive) |
| Valkey | 9.x | BSD-3-Clause (Linux Foundation) |
| MongoDB | 8.x | SSPL (source-available, not OSI open source) |
| Apache Cassandra | 5.0.x | Apache 2.0 |
| Prometheus | 3.x | Apache 2.0 |
| TimescaleDB | 2.3x extension | Apache 2.0 core; Timescale License for compression and continuous aggregates |
| OpenSearch | 3.x | Apache 2.0 (Linux Foundation) |
| Neo4j Community | CalVer (2026.xx) | GPLv3; clustering is Enterprise-only |
| pgvector | 0.8.x | PostgreSQL License |
| TiDB | 8.5 LTS | Apache 2.0 |
| YugabyteDB | 2025.2 LTS core | Apache 2.0 |
| CockroachDB | 26.x | CockroachDB Software License (source-available; free under $10M annual revenue) |

:::note
"Open source" and "source-available" are not the same claim. MongoDB (SSPL), Neo4j Enterprise (commercial), and CockroachDB (CockroachDB Software License since v24.3) are source-available, not OSI open source. Say the right word in a procurement conversation.
:::

## Triage Order

When a PostgreSQL database is misbehaving and you know nothing yet, run these four in order.

Confirm you can even connect, and to what:

```console
$ psql "host=<host> dbname=<db> user=<user>" -c '\conninfo'
```

Check for connection saturation:

```console
$ psql -c "SELECT count(*), max_conn FROM pg_stat_activity, (SELECT setting::int AS max_conn FROM pg_settings WHERE name = 'max_connections') s GROUP BY max_conn;"
```

Check for anything blocked right now:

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

PostgreSQL forks a backend process per connection, so connections are expensive and `max_connections` is a hard ceiling, not a soft target.

See the ceiling and how close you are to it:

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

Terminate one connection by PID when it is safe to do so:

```console
$ psql -c "SELECT pg_terminate_backend(<pid>);"
```

:::caution
`pg_terminate_backend` kills the backend's current transaction abruptly. Prefer `pg_cancel_backend(<pid>)` first, which cancels only the running query and leaves the session alive.
:::

The sizing rule that surprises people: a database does more work with fewer active server connections than client-side intuition expects. Tens of server connections usually beat thousands. Put a pooler in front rather than raising `max_connections` to match client count. PgBouncer is the standard sidecar; in transaction pooling mode it multiplies capacity by assigning a server connection per transaction instead of per client, at the cost of session state (prepared statements, `SET`, and advisory locks need pool-aware handling).

Check what PgBouncer itself thinks is happening, from its admin console:

```console
$ psql -h <pgbouncer-host> -p 6432 pgbouncer -c "SHOW POOLS;"
```

## Locks

Every write takes a lock, and the lock graph is where "the deploy is hanging" and "one query took down the app" both live.

See every lock currently held or waited for:

```console
$ psql -c "SELECT pid, locktype, relation::regclass, mode, granted FROM pg_locks ORDER BY relation;"
```

Find exactly who is blocking whom, the question that actually matters:

```console
$ psql -c "SELECT blocked.pid AS blocked_pid, blocked.query AS blocked_query, blocking.pid AS blocking_pid, blocking.query AS blocking_query FROM pg_stat_activity AS blocked JOIN pg_locks AS bl ON bl.pid = blocked.pid AND NOT bl.granted JOIN pg_locks AS kl ON kl.locktype = bl.locktype AND kl.database IS NOT DISTINCT FROM bl.database AND kl.relation IS NOT DISTINCT FROM bl.relation AND kl.granted JOIN pg_stat_activity AS blocking ON blocking.pid = kl.pid;"
```

Once you have the blocking PID, cancel its query or terminate its session with the commands from [Connections](#connections).

Protect migrations from queueing forever behind a lock they cannot get:

```sql
SET lock_timeout = '5s';
```

The usual causes of a long block: an open transaction left idle mid-edit (`idle in transaction` in `pg_stat_activity`), `CREATE INDEX` without `CONCURRENTLY` taking a lock that blocks writes, and an `ALTER TABLE` that rewrites the table. Find idle-in-transaction sessions, the silent lock holder nobody notices:

```console
$ psql -c "SELECT pid, usename, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE state = 'idle in transaction' ORDER BY xact_age DESC;"
```

## Slow Queries and EXPLAIN

Find out what is actually slow before guessing. Enable `pg_stat_statements` once per database:

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
```

List the queries costing the most total time, the source of truth for where to look first:

```console
$ psql -c "SELECT query, calls, total_exec_time, mean_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;"
```

Ask the planner what it will do, and, with `ANALYZE`, what it actually did:

```sql
EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM orders WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 20;
```

Read it bottom to top: the innermost node runs first. The two numbers that matter most are the gap between the planner's row estimate and the actual row count (a wide gap means stale statistics), and whether the plan says `Seq Scan` on a table where you expected an index.

Build the index the query is asking for, without blocking writes on the table:

```sql
CREATE INDEX CONCURRENTLY orders_customer_created_idx ON orders (customer_id, created_at DESC);
```

Rerun the `EXPLAIN` and confirm a sequential scan became an index scan. Refresh stale statistics directly when you suspect the planner is working from old numbers:

```sql
ANALYZE orders;
```

Check whether an index is ever used before trusting it is worth its write cost:

```console
$ psql -c "SELECT indexrelname, idx_scan FROM pg_stat_user_indexes WHERE relname = 'orders';"
```

An index with `idx_scan` near zero on a mature table is a tax with no benefit. Drop it.

## Vacuum and Bloat

PostgreSQL never overwrites a row in place on `UPDATE` or `DELETE`; it marks the old version dead and writes a new one. `VACUUM` reclaims that space and, critically, prevents transaction ID wraparound, which is a hard outage if it is ever allowed to happen. `autovacuum` runs this automatically and is almost always the right default; the operator's job is watching it keep up, not replacing it.

Find tables with the most dead rows waiting to be reclaimed:

```console
$ psql -c "SELECT relname, n_live_tup, n_dead_tup, round(n_dead_tup::numeric / GREATEST(n_live_tup, 1) * 100, 1) AS dead_pct, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 10;"
```

A `dead_pct` climbing past 20 with a stale or absent `last_autovacuum` means autovacuum is not keeping up, usually because the table is too hot, autovacuum's cost-based throttling is too conservative for its size, or a long-running transaction is holding back the cleanup horizon.

Find the transaction holding back vacuum's cleanup horizon:

```console
$ psql -c "SELECT pid, usename, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE xact_start IS NOT NULL ORDER BY xact_age DESC LIMIT 5;"
```

Check how close the whole database is to transaction ID wraparound, the failure that stops all writes:

```console
$ psql -c "SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY age(datfrozenxid) DESC;"
```

An `age` climbing into the hundreds of millions deserves attention; PostgreSQL forces a shutdown of writes well before 2 billion. Run a manual vacuum on a specific table when autovacuum is behind and you cannot wait:

```sql
VACUUM (VERBOSE, ANALYZE) orders;
```

:::caution
`VACUUM FULL` reclaims bloat completely but rewrites the whole table and takes an exclusive lock for the duration. Do not run it on a live table during business hours. For an online rebuild, use `pg_repack` instead, which rewrites the table into a copy and swaps it with only a brief lock at the end.
:::

Tune autovacuum per table when one hot table needs more attention than the database-wide defaults give it:

```sql
ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.05);
```

## Replication Status

Streaming replication ships WAL (write-ahead log) bytes to standbys. It is asynchronous by default, which means a failover can lose the last instants of committed writes; that is your RPO question, and synchronous standbys buy zero loss at a latency cost.

Check every standby's lag from the primary, in both bytes and time:

```console
$ psql -c "SELECT application_name, client_addr, state, sync_state, write_lag, flush_lag, replay_lag FROM pg_stat_replication;"
```

Check lag from the standby's own point of view:

```console
$ psql -c "SELECT now() - pg_last_xact_replay_timestamp() AS replay_delay;"
```

List replication slots and how much WAL each is retaining:

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained_wal FROM pg_replication_slots;"
```

:::caution
A replication slot holds WAL on the primary until its standby catches up and consumes it. A standby that is stopped, crashed, or disconnected leaves its slot `active = false` while the primary keeps accumulating WAL for it. An abandoned slot has filled more production disks than almost any other single PostgreSQL mistake. If a standby is gone for good, drop its slot.
:::

Drop an abandoned slot:

```console
$ psql -c "SELECT pg_drop_replication_slot('<slot_name>');"
```

Replication is not high availability by itself; something has to manage failover. Patroni (with etcd or Consul underneath) is the standard VM-world answer; CloudNativePG is the Kubernetes operator that owns the whole lifecycle declaratively. Whichever you run, rehearse the failover on purpose before you need it for real; a cluster where reelection has never been tested is a cluster where it has never worked.

Replication is also not backup. A standby faithfully replicates a `DROP TABLE` in milliseconds.

## Backup: pg_dump Versus pgBackRest, in Brief

Two different tools for two different recovery points.

**`pg_dump` / `pg_restore`** export a consistent logical snapshot, one database at a time, portable across PostgreSQL versions and architectures. Your RPO equals your dump interval, and restore time includes rebuilding every index from scratch, so this does not scale to large databases as a primary strategy. Use it for migrations, for a known-good copy of a specific table, and for small databases where a nightly dump is genuinely enough.

Take a compressed, restorable dump:

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

Restore it into a fresh (empty) database:

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

**pgBackRest** takes physical backups (full, differential, incremental) and continuously archives WAL, which is what buys point-in-time recovery: replay to the exact moment before a bad deploy, not just back to last night's dump. It compresses, encrypts, parallelizes, and writes directly to local disk or an S3-compatible bucket. This is the right tool once a database matters enough to need minutes of RPO instead of a day.

Check backup status and retention across the configured stanza:

```console
$ pgbackrest info
```

Take a full backup:

```console
$ pgbackrest --stanza=<stanza> --type=full backup
```

Restore to the latest consistent point:

```console
$ pgbackrest --stanza=<stanza> restore
```

Restore to an exact timestamp, the point-in-time recovery command that justifies running pgBackRest at all:

```console
$ pgbackrest --stanza=<stanza> --type=time --target="2026-12-09 14:03:00" restore
```

Verify repository integrity without doing a full restore:

```console
$ pgbackrest --stanza=<stanza> check
```

The rule that makes either tool meaningful: a backup exists when you have restored from it, not before. Schedule a restore to a scratch instance, not just the backup job, and time it.

## When It Breaks

### Connections Exhausted

Symptom: `FATAL: too many connections for role` or `sorry, too many clients already`.

Confirm the ceiling and current usage:

```console
$ psql -c "SELECT count(*) FROM pg_stat_activity;"
```

Find what is holding connections open without doing anything:

```console
$ psql -c "SELECT state, count(*) FROM pg_stat_activity GROUP BY state;"
```

Put PgBouncer in transaction pooling mode in front of the application rather than raising `max_connections` indefinitely; raising the ceiling just moves the exhaustion point later, at the cost of more memory per backend.

### Query or Deploy Hangs on a Lock

Symptom: a migration, a single `UPDATE`, or an entire deploy sits with no progress.

Find the blocking chain with the query from [Locks](#locks), then cancel the blocking query:

```console
$ psql -c "SELECT pg_cancel_backend(<blocking_pid>);"
```

If the blocker is `idle in transaction`, the application left a transaction open without committing or rolling back; fix the connection handling, and set `idle_in_transaction_session_timeout` so it cannot happen silently again.

### Replication Slot Filling the Disk

Symptom: disk usage on the primary climbs steadily with no matching table growth; `pg_wal` directory is the culprit.

Confirm with the slot query from [Replication Status](#replication-status); look for `active = false` on a slot with large retained WAL. Drop the slot if its consumer is gone for good, or fix the consumer and let it catch up.

### Autovacuum Falling Behind, Approaching Wraparound

Symptom: `age(datfrozenxid)` climbing steadily; eventually PostgreSQL logs wraparound warnings and, left unattended, stops accepting writes.

Find the long-running transaction holding the cleanup horizon back with the query from [Vacuum and Bloat](#vacuum-and-bloat); terminate it if it is stuck, and run a manual `VACUUM` on the worst tables while you fix the root cause (usually a forgotten long transaction, a replication slot, or a prepared transaction never committed).

### EXPLAIN Shows a Sequential Scan You Did Not Expect

Symptom: a query that should hit an index instead scans the whole table.

Check whether statistics are stale:

```sql
ANALYZE <table>;
```

Check whether an index exists on the filtered columns at all, and whether the planner thinks the predicate matches too large a fraction of the table to bother with one; a sequential scan on a predicate matching 40 percent of rows is often the correct plan, not a bug.

### pgBackRest Backup or Restore Fails

Symptom: `pgbackrest backup` exits nonzero, or `pgbackrest check` reports a repository problem.

Run the check command first; it names the specific failure (archive gap, permission, connectivity to the repository) rather than making you guess:

```console
$ pgbackrest --stanza=<stanza> check
```

The most common root cause is a gap in WAL archiving: `archive_command` failed silently for a period, and the archive is missing segments the restore needs. Confirm continuous archiving is actually succeeding, not just configured, before trusting any backup it produced.

## Command Cheat Sheet

| Task | Command |
| --- | --- |
| Connection info | `psql -c '\conninfo'` |
| Connections by state | `SELECT datname, state, count(*) FROM pg_stat_activity GROUP BY datname, state;` |
| Kill one backend | `SELECT pg_terminate_backend(<pid>);` |
| Cancel one query | `SELECT pg_cancel_backend(<pid>);` |
| Blocking chain | query in [Locks](#locks) |
| Top queries by total time | `SELECT query, total_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;` |
| Explain with real numbers | `EXPLAIN (ANALYZE, BUFFERS) <query>;` |
| Build index without locking writes | `CREATE INDEX CONCURRENTLY ...;` |
| Dead tuples by table | `SELECT relname, n_dead_tup FROM pg_stat_user_tables ORDER BY n_dead_tup DESC;` |
| Wraparound distance | `SELECT datname, age(datfrozenxid) FROM pg_database;` |
| Manual vacuum | `VACUUM (VERBOSE, ANALYZE) <table>;` |
| Replication lag | `SELECT application_name, replay_lag FROM pg_stat_replication;` |
| Replication slots and retained WAL | `SELECT slot_name, active, restart_lsn FROM pg_replication_slots;` |
| Drop a slot | `SELECT pg_drop_replication_slot('<slot>');` |
| Logical dump | `pg_dump -Fc -d <db> -f backup.dump` |
| Logical restore | `pg_restore -d <db> --clean --if-exists backup.dump` |
| pgBackRest status | `pgbackrest info` |
| pgBackRest full backup | `pgbackrest --stanza=<s> --type=full backup` |
| pgBackRest point-in-time restore | `pgbackrest --stanza=<s> --type=time --target="<timestamp>" restore` |

## Sources

- PostgreSQL 19 release and current supported versions: [https://www.postgresql.org/](https://www.postgresql.org/) (checked 2026-12-09)
- PostgreSQL system views reference (`pg_stat_activity`, `pg_locks`, `pg_stat_replication`, `pg_stat_user_tables`): [https://www.postgresql.org/docs/current/monitoring-stats.html](https://www.postgresql.org/docs/current/monitoring-stats.html)
- `VACUUM` and transaction ID wraparound: [https://www.postgresql.org/docs/current/routine-vacuuming.html](https://www.postgresql.org/docs/current/routine-vacuuming.html)
- `pg_dump` / `pg_restore` reference: [https://www.postgresql.org/docs/current/app-pgdump.html](https://www.postgresql.org/docs/current/app-pgdump.html)
- pgBackRest user guide: [https://pgbackrest.org/user-guide.html](https://pgbackrest.org/user-guide.html)
- PgBouncer documentation: [https://www.pgbouncer.org/](https://www.pgbouncer.org/)

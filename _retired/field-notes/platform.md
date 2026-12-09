---
title: Platform
description: Field lessons about services on the box, SQLite write-ahead logs, health checks, and stateful restarts.
sidebar:
  order: 1
  badge: { text: 'solid', variant: 'success' }
---

Lessons from running stateful services on hardware nobody can reach. Symptom first, then the
mechanism, then the fix.

### Check the WAL size before you check anything else

**Symptom.** A SQLite-backed service goes strange in slow motion: reads stall, surfaces go
blank, deploys that touch it fail, and the database file's mtime has not moved in days.

**Cause.** Write-ahead log checkpoint starvation. A held read transaction fences the
checkpoint, so every write appends to the WAL forever. A WAL in this state can grow past
100 GB in three days while the main database file stays frozen. A common fence is a
boot-time migration read that never ends its transaction.

**Fix.** List the sidecar files before you build theories:

```sh
ls -la /var/lib/service/data.db*
```

A large `-wal` is a reason to investigate checkpoint progress, not a complete diagnosis.
Look for long-lived read transactions, checkpoint configuration, write volume, and large
transactions. Audit boot-time readers and ensure transactions are ended. A connection that
is merely idle is different from one holding an active read transaction.
[Source: SQLite WAL growth and checkpoint starvation](https://sqlite.org/wal.html#avoiding_excessively_large_wal_files).

This one is told at full length in
[Watch the Write-Ahead Log](/blog/watch-the-write-ahead-log/).

### Never copy a live WAL-mode SQLite database

**Symptom.** A backup or migration made with `cp` on a running database restores cleanly and
is missing recent data. A copy like this can be dozens of records short of live, and acting
on it deletes the difference.

**Cause.** In WAL mode the recent writes live in the `-wal` file, not the base file. `cp` on
the base file alone hands you a stale snapshot with no error.

**Fix.** Use a [supported online backup mechanism](https://sqlite.org/backup.html), or
quiesce all database users before taking a coherent cold copy. Opening the live database
read-only is not a backup. Verify recovery from the copy before relying on it.

### A per-message write pattern is a WAL bomb

**Symptom.** Disk usage grows at hundreds of gigabytes per day on a box that ingests a
high-rate stream, and almost all of it is the WAL.

**Cause.** Two autocommit upserts per observed message. Every message pays full transaction
overhead, and under a fenced checkpoint every transaction is appended, forever. Measured on
one incident: the per-message pattern was about 92 percent of the growth.

**Fix.** Consider bounded batches, and commit the consumer cursor with the corresponding
database changes in one transaction. Measure the effect on write volume and latency.
This can make that database update and cursor advance atomic; it does not by itself prove
end-to-end exactly-once processing. Replay identifiers, duplicate handling, upstream
acknowledgements, and external side effects still need explicit design and failure tests.

### Never restart a service onto a huge WAL

**Symptom.** You deploy the fix for a WAL problem, the service restarts, hangs for minutes,
and the health probe marks it down and restarts it again. The loop never ends.

**Cause.** On open, SQLite scans the entire WAL to rebuild the WAL index. On 100 GB that scan
takes minutes, which is longer than any default health probe tolerates.

**Fix.** Drain offline first: stop the service, cold-copy the three files as your recovery
point, run an offline `PRAGMA wal_checkpoint(TRUNCATE);`, and only then start the new
version. A deploy that restarts the process must check the WAL size before it restarts the
process.

### A TCP connect probe reports healthy through a total freeze

**Symptom.** Every thread of a service is parked and no request has completed for an hour.
The health check is green the whole time.

**Cause.** The kernel accepts TCP connections on the listener's behalf even when every
userspace thread is stuck in `futex_wait`. A connect-only probe tests the kernel, not the
service.

**Fix.** Make the health check exercise the path that seizes: a real request through the real
lock, for example an HTTP GET that touches the same data structures as production traffic.
If the write API cannot fail, find a signal that can, such as a connected-peer count or an
exported progress metric.

The full story is in [Build Health Checks That Can Actually Fail](/blog/health-checks-that-can-fail/).

### Admin-plane reads can seize the data plane

**Symptom.** A router or broker freezes solid, and the trigger was somebody opening a status
dashboard, not any change to traffic.

**Cause.** A "list everything" admin query walked roughly a thousand internal objects while
holding a blocking lock that the routing path also needs. Admin walk, plus real traffic, plus
worker starvation equals a terminal deadlock.

**Fix.** Treat admin-plane queries as load, because they are. Bind admin endpoints to their
one legitimate consumer instead of the whole LAN; an unauthenticated admin surface is an
outage trigger before it is a security finding, because any stray scanner can pull the
deadlock leg.

### Restarting a stateful service into load re-wedges it

**Symptom.** You restart the frozen service and it freezes again during startup, before it
ever goes healthy.

**Cause.** Reopening large state takes minutes, and peers plus health checks pile onto the
half-open process and re-trigger the same contention mid-startup.

**Fix.** Give the unit a generous start period before probes count, add a watchdog that acts
on sustained unhealthy rather than one bad check, and shield the restart from peer and admin
load until the service reports ready.

### A container restart policy is only honored while the engine runs

**Symptom.** After a reboot, a container with `--restart unless-stopped` sits in Exited and
nothing restarts it.

**Cause.** A restart policy is enforced by the container engine while it is running. Podman's
boot-time restart unit only starts containers whose policy is exactly `always`, and nothing
guarantees your ad hoc `podman run` container is wired to boot at all.

**Fix.** Make every long-running container a systemd unit. With Podman that means a Quadlet
`.container` file, which gives you dependency ordering, restart policy, and journal logging
from the init system that actually owns boot. The build is in
[Containers as Systemd Services](/tutorials/podman-quadlet-services/). Related gotcha from
the same migration: Docker creates a missing bind-mount source directory, Podman refuses with
`statfs ... no such file or directory`, so a ported deployment must create every bind-mount
source first.

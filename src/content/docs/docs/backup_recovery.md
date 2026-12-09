---
title: "Backup and Recovery Field Manual"
description: "3-2-1 in plain words, RPO and RTO, restic end to end, pg_dump and WAL archiving, volume snapshots, and testing restores on a schedule."
sidebar:
  label: "Backup and Recovery"
  order: 55
---

## About This Manual

This manual covers the rules that make a backup policy mean something, then the tools: restic as the worked example for host-level backup, `pg_dump`/`pg_restore` and WAL archiving in brief for databases, LVM and ZFS snapshots in brief, and where Kubernetes state fits.

It was written against **restic 0.19.1** (released 2026-07-05), the current stable line, with commands checked against the official documentation on 2026-12-09. Everything shown is unchanged behavior across the 0.18 and 0.19 lines unless flagged inline.

One sentence carries the whole manual: a backup exists when you have restored from it, and not before. Everything below either builds toward that restore or measures it.

## The Rules First

### 3-2-1, in Plain Words

Keep three copies of the data, on two different kinds of storage, with one copy offsite. That is the whole rule, and it encodes three independent failure assumptions: a bad copy, a bad system, and a bad site. It still holds, with one addition the ransomware era forced: at least one copy should be offline or immutable, meaning no credential in normal daily use can modify or delete it before a retention clock expires. Shorthand for the full version: 3-2-1-1-0, three copies, two media types, one offsite, one offline or immutable, zero restore errors, where the zero is earned by actually running the drills later in this manual.

### Backup Versus Replication Versus Snapshot

These three all produce "another copy," and conflating them is how estates die in the gaps between them.

| | Replication | Snapshot | Backup |
| --- | --- | --- | --- |
| What it is | A live second copy, synchronized continuously | A point-in-time image, usually copy-on-write, stored with or near the original | An independent copy on separate infrastructure, with its own retention history |
| Protects against | Hardware loss, node loss, zone loss | Fat fingers and bad deploys, within the snapshot's lifetime | Everything else: deletion, corruption, ransomware, site loss, account compromise |
| Does not protect against | Anything you do: a `DELETE` or an attacker's encryption replicates perfectly, in milliseconds | Loss of the system holding it; a snapshot on the same array dies with the array | Nothing, if restores are rehearsed; everything, if they are not |

Say the short version out loud in every design review: replication is availability, snapshots are convenience, backups are survival. A database with replication factor three and no backups is one bad `WHERE` clause from extinction, replicated perfectly three times.

### RPO and RTO, One Line Each

**RPO (recovery point objective):** the most data you can afford to lose, measured in time. An RPO of one hour means losing up to the last hour is survivable; a nightly dump cannot deliver that, continuous WAL archiving can.

**RTO (recovery time objective):** the most time you can afford to be down before service is restored. Restoring 10 TB from a deep archive tier cannot deliver a four-hour RTO; a warm standby can.

Write both numbers per dataset, not per estate. The production database and the build cache do not share an RPO, and pretending they do either overspends on the cache or endangers the database.

### Restore Is the Product

A schedule that runs, a green dashboard, and a checksummed upload are evidence that a process executed, not that recovery works. The only proof is a rehearsed restore: timed, documented, and repeated on a calendar. Everything in this manual below exists to make that restore possible and fast; nothing in it matters if you have never actually done one.

## restic End to End

restic is a free, open-source backup tool that encrypts and deduplicates every backup into a content-addressed repository. It backs up to local disk, SFTP, its own `rest-server`, or any S3-compatible bucket, and every snapshot is incremental by content, so twenty nightly backups of a mostly static host cost barely more than one.

### Init

Initialize a repository. The example below targets an S3-compatible bucket; set the endpoint and credentials as environment variables first:

```console
$ export RESTIC_REPOSITORY=s3:https://s3.example.test/example-bucket/restic-repo
$ export AWS_ACCESS_KEY_ID=<access-key>
$ export AWS_SECRET_ACCESS_KEY=<secret-key>
$ export RESTIC_PASSWORD=<repository-password>
$ restic init
```

:::caution
The repository password encrypts everything in it and is never stored anywhere restic controls. Losing it means losing every backup in the repository. Put it in escrow before you run a single backup; see [Testing Restores on a Schedule](#testing-restores-on-a-schedule) for what escrow means in practice.
:::

### Backup

Back up a directory tree:

```console
$ restic backup /etc /home /var/lib/app
```

Tag a backup so you can find it by purpose later, not just by date:

```console
$ restic backup /var/lib/app --tag pre-upgrade
```

### Snapshots

List every snapshot in the repository:

```console
$ restic snapshots
```

List only the snapshots carrying a tag:

```console
$ restic snapshots --tag pre-upgrade
```

See exactly which files changed between two snapshots, the fastest way to answer "did this backup actually capture my change":

```console
$ restic diff <snapshot-id-1> <snapshot-id-2>
```

### Check

Verify repository integrity on a schedule, not only when something looks wrong:

```console
$ restic check
```

Run the slower, thorough pass that reads every data block back from storage, periodically, for the paranoid case where corruption happened silently at the storage layer:

```console
$ restic check --read-data
```

### Restore

Restore an entire snapshot to a target directory:

```console
$ restic restore latest --target /tmp/restore-test
```

Restore a single file from an older snapshot to an alternate path, without touching anything else:

```console
$ restic restore <snapshot-id> --target /tmp/restore-test --include /etc/app.conf
```

Mount the repository as a browsable filesystem when you need to look before you restore (requires FUSE):

```console
$ restic mount /mnt/restic-browse
```

### Forget and Prune

Apply a retention policy, keeping a sensible ladder of recent and older snapshots:

```console
$ restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6
```

`forget` alone only removes snapshot references; the underlying data blocks they pointed to stay in the repository until you reclaim the space:

```console
$ restic prune
```

Do both together in normal operation, since `forget` without `prune` never actually shrinks the repository:

```console
$ restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
```

Put `backup`, `check`, and `forget --prune` on the same schedule. An unpruned repository grows forever; an unchecked one is a backup you are merely hoping still works.

## pg_dump/pg_restore and WAL Archiving, in Brief

Databases cannot be backed up by copying their live data files; you will capture a torn, mid-write state. Say it plainly in reviews: never copy a live data directory and call it a backup.

**`pg_dump`** exports a consistent logical snapshot of one database, portable across PostgreSQL versions:

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

Logical dumps are right for small databases, migrations, and belt-and-suspenders copies of specific critical tables. They do not scale to large databases as a primary strategy: dump and restore of terabytes takes hours, rebuilding every index takes more, and your RPO equals your dump interval exactly.

**WAL archiving** is the mechanism that turns "last night's dump" into "any moment in the last week." PostgreSQL writes every change to its write-ahead log before applying it; continuously archiving those segments alongside periodic base backups lets you replay to any point inside the archived window, which is point-in-time recovery (PITR). This is what a tool like pgBackRest automates in full: scheduled base backups, continuous WAL archiving to object storage, and a restore command that can target an exact timestamp instead of only "the most recent backup." See the [Databases Field Manual](/docs/databases#backup-pg_dump-versus-pgbackrest-in-brief) for the pgBackRest command set.

## Volume Snapshots, in Brief

One layer below the database, storage snapshots capture a whole volume at an instant. Two qualifiers decide whether a snapshot is a useful backup ingredient or a trap.

**Crash consistency versus application consistency.** A bare snapshot of a running database's volume is equivalent to pulling the power cord: usually recoverable through WAL replay, never guaranteed. Coordinating with the application first (telling PostgreSQL to enter backup mode, or freezing the filesystem) upgrades a crash-consistent snapshot to an application-consistent one.

**Locality.** A snapshot stored on the same array, pool, or cluster it protects dies with that array, pool, or cluster. A snapshot only becomes a backup once it is sent somewhere independent.

**LVM** snapshots a logical volume as a copy-on-write point in time:

```console
$ lvcreate --size 10G --snapshot --name app-snap /dev/vg0/app-data
```

Mount the snapshot read-only to back it up without touching the live volume:

```console
$ mount -o ro /dev/vg0/app-snap /mnt/snap
```

**ZFS** snapshots are native and nearly free to take; `zfs send`/`receive` is what turns one into a real, independent copy:

```console
$ zfs snapshot tank/app@2026-12-09
```

Send it to another pool or host over SSH, the step that makes it offsite:

```console
$ zfs send tank/app@2026-12-09 | ssh backup-host zfs receive backup/app
```

Send only the incremental change since the last snapshot, for a daily routine that does not resend the whole dataset:

```console
$ zfs send -i tank/app@2026-12-08 tank/app@2026-12-09 | ssh backup-host zfs receive backup/app
```

Snapshots shine as the fast local-rollback tier (a checkpoint before an upgrade, fat-finger recovery in minutes) and as the quiesced source from which a slower, real backup is taken without stopping the service. They are never a substitute for an independent, offsite backup.

## Kubernetes State

A Kubernetes cluster adds a layer nothing above this section covers: the API objects themselves, Deployments, Services, ConfigMaps, and everything that defines the cluster's configuration reality, not just its data. Velero is the standard tool for backing up and restoring that layer, including triggering volume snapshots and moving their data into object storage so a backup survives the cluster it came from.

This manual does not duplicate that material. See the [Velero Field Manual](/docs/velero) for the full command set. The division of labor to remember: Velero is excellent for cluster state and ordinary volumes, and your databases still deserve their own database-native backups from this manual, running through their own operator rather than relying on Velero to understand their internals.

## Testing Restores on a Schedule

A restore drill is a scheduled, scoped rehearsal, not an ad hoc check. Pick a dataset, declare a scenario ("the primary host is gone," "someone deleted the reports prefix an hour ago"), and execute the actual runbook on clean infrastructure, timing every step, until the result is verified good. Then write down the timing and whatever the runbook got wrong, while it is still fresh.

Five rules keep drills honest:

**Restore to clean ground.** A restore onto the surviving primary only proves half the path. Use a fresh host, an empty bucket, and escrow keys only, never the live credentials already sitting on the box you are testing against.

**Verify like a skeptic.** Row counts, checksums against known references, an application smoke test, a PITR landing on the exact pre-incident timestamp. "It mounted" is not verification.

**Time everything, publish the number.** The measured wall clock is your real RTO. Put it beside the objective you wrote down and reconcile the gap in writing when they disagree.

**Rotate scenarios and operators.** Alternate full-loss, point-in-time, single-file, and host-level drills, and have someone other than the usual owner run from the written runbook alone. A procedure only one person can execute is a bus-factor incident report waiting to happen.

**Calendar it like patching.** Quarterly per critical dataset is a defensible floor; monthly where the data is the business. The drill that gets skipped in a busy quarter is the one that would have caught the broken `archive_command` or the expired bucket credential.

Key escrow deserves its own drill discipline, because it is the single point of failure hiding inside every encrypted backup: every backup encryption key or repository password needs at least two offline, offsite copies under explicit, recorded custody, and the escrow itself needs testing by performing a restore using only the escrowed materials, on hardware that has never held the key.

## When It Breaks

### restic Says the Repository Is Locked

Symptom: `unable to create lock` or a stale lock blocking a new operation after a backup job was killed mid-run.

List current locks:

```console
$ restic list locks
```

Remove a stale lock once you have confirmed no other process is actually running against the repository:

```console
$ restic unlock
```

### restic check Reports Errors

Symptom: `restic check` reports pack or index errors instead of a clean pass.

Run the read-data pass to confirm whether the corruption is in the index or in the actual stored data:

```console
$ restic check --read-data
```

An index-only problem can sometimes be repaired by rebuilding the index; data corruption in the backend means the affected snapshots are compromised and you should restore from an earlier, verified-good snapshot instead of trusting a partial repair.

### Restore Is Much Slower Than the Backup Was

Symptom: backups complete quickly but a full restore takes far longer than expected, breaking the RTO you wrote down.

This is the single most common gap between a written RPO/RTO and reality, because nobody measures restore time until the drill. Time a real restore of the actual dataset size, not a small sample, and update the written RTO (or the restore architecture) to match what you measured, not what you hoped.

### WAL Archiving Gap Breaks Point-in-Time Recovery

Symptom: a PITR restore fails or stops short of the target timestamp with a message about a missing WAL segment.

The `archive_command` on the primary failed silently for some period, leaving a gap in the archive the restore needs to replay through. Confirm continuous archiving is actually succeeding right now, not just configured, before trusting any backup built on top of it; a backup tool that reports success on the base backup says nothing about whether the WAL stream feeding PITR has a hole in it.

### Immutable or Locked Backup Won't Delete (On Purpose)

Symptom: an attempt to delete a backup object fails even with credentials that normally have delete permission.

If the object sits under object lock in compliance mode, this is correct behavior, not a bug: compliance mode has no override, not for an administrator, not for the storage provider's own support staff, until the retention date passes. Governance mode can be overridden by a principal explicitly granted bypass permission; check which mode protects the object before assuming something is broken. Test retention settings in governance mode on a throwaway bucket before ever setting compliance mode on real data, because a mistaken ten-year retention is ten years of storage bills nobody can waive.

### Snapshot-Based Backup Restores to a Torn State

Symptom: a database restored from a volume snapshot shows corruption or fails to start cleanly, where a logical dump of the same data would not have.

The snapshot was crash-consistent, not application-consistent: it captured the volume mid-write with no coordination from the database. Recovery through the database's own crash-recovery mechanism (WAL replay on startup) is the expected and often sufficient path; if it is not enough, the snapshot process needs to quiesce the application (freeze writes or enter a backup mode) before the snapshot is taken, not after.

## Command Cheat Sheet

| Task | Command |
| --- | --- |
| Initialize a repository | `restic init` |
| Back up a path | `restic backup <path>` |
| List snapshots | `restic snapshots` |
| Diff two snapshots | `restic diff <id1> <id2>` |
| Verify repository | `restic check` |
| Deep verify (reads all data) | `restic check --read-data` |
| Restore latest snapshot | `restic restore latest --target <dir>` |
| Restore one file | `restic restore <id> --target <dir> --include <path>` |
| Apply retention and reclaim space | `restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune` |
| List and clear a stale lock | `restic list locks` then `restic unlock` |
| Postgres logical dump | `pg_dump -Fc -d <db> -f backup.dump` |
| Postgres logical restore | `pg_restore -d <db> --clean --if-exists backup.dump` |
| LVM snapshot | `lvcreate --size <size> --snapshot --name <name> <lv-path>` |
| ZFS snapshot | `zfs snapshot <pool>/<dataset>@<label>` |
| ZFS send full copy offsite | `zfs send <pool>/<dataset>@<label> \| ssh <host> zfs receive <pool>/<dataset>` |
| ZFS send incremental | `zfs send -i <prev> <current> \| ssh <host> zfs receive <pool>/<dataset>` |

## Sources

- restic documentation: [https://restic.readthedocs.io](https://restic.readthedocs.io)
- restic 0.19.1 release notes: [https://restic.net/blog/2026-07-05/restic-0.19.1-released/](https://restic.net/blog/2026-07-05/restic-0.19.1-released/)
- PostgreSQL `pg_dump` reference: [https://www.postgresql.org/docs/current/app-pgdump.html](https://www.postgresql.org/docs/current/app-pgdump.html)
- pgBackRest user guide: [https://pgbackrest.org/user-guide.html](https://pgbackrest.org/user-guide.html)
- OpenZFS `zfs-send` reference: [https://openzfs.github.io/openzfs-docs/man/master/8/zfs-send.8.html](https://openzfs.github.io/openzfs-docs/man/master/8/zfs-send.8.html)
- Velero documentation: [https://velero.io/docs/](https://velero.io/docs/)
- AWS S3 Object Lock: [https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html)

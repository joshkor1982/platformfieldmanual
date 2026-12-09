---
title: "Backup and Recovery Field Manual"
description: "The rules that make backups real (3-2-1, RPO and RTO, restore drills), with restic, PostgreSQL dumps and WAL archiving, and LVM and ZFS snapshots worked end to end."
sidebar:
  label: "Backup and Recovery"
  order: 49
---

Download the [Backup and Recovery PDF](/field-manuals/backup_recovery.pdf) for offline use, the [EPUB](/field-manuals/epub/backup_recovery.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#backup-and-recovery-field-manual).

## About This Manual

This manual covers the rules that make a backup policy mean something, then the tools: restic as the worked example for host-level backup, `pg_dump`, `pg_restore` and WAL archiving for PostgreSQL, LVM and ZFS snapshots, and where Kubernetes fits. It owns backup principles for the series: the 3-2-1 rule, recovery objectives and restore drills. Kubernetes objects and volumes belong to [the Velero manual](/docs/velero/), Longhorn volume backups to [the Longhorn manual](/docs/longhorn/), etcd snapshots to [the etcd manual](/docs/etcd/), and pgBackRest to [the Databases manual](/docs/databases/). You need a Linux shell ([the Linux and systemd manual](/docs/linux_systemd/)) and, for the object storage examples, an S3-compatible bucket ([the Object Storage manual](/docs/object_storage/)).

It was written against **restic 0.20.0**, released 2026-11-19, and PostgreSQL 19, released 2026-11-19. Every restic command shown also works on the 0.18 and 0.19 lines. Commands and defaults were checked against the official documentation on 2026-12-09.

## What It Is

A backup is an independent copy of data that you can restore after the original is lost, damaged or encrypted by an attacker. Recovery is the process of getting a working service back from that copy, and it is the part that counts. For example, a nightly copy of a database to a bucket in another region is a backup; restoring it onto a clean server, starting the application and confirming last night's orders are present is recovery.

One sentence carries this whole manual: a backup exists when you have restored from it, and not before. Everything below either builds toward that restore or measures it.

## The Rules

These rules apply to every tool in the series. Settle them before you choose software.

### 3-2-1, in Plain Words

Keep three copies of the data, on two different kinds of storage, with one copy offsite. The rule encodes three independent failure assumptions: a bad copy, a bad system and a bad site.

Ransomware added one more requirement: keep at least one copy offline or immutable, meaning no credential in normal daily use can change or delete it before a retention date passes. Backup vendors shorten the full version to 3-2-1-1-0: three copies, two media types, one offsite, one offline or immutable, and zero errors when you test a restore. The zero is earned by running the drills later in this manual.

### Backup Versus Replication Versus Snapshot

All three produce "another copy", and confusing them leaves gaps that lose data.

| | Replication | Snapshot | Backup |
| --- | --- | --- | --- |
| What it is | A live second copy, synchronized continuously | A point-in-time image, usually copy-on-write, stored with or near the original | An independent copy on separate infrastructure, with its own retention history |
| Protects against | Hardware, node or zone loss | Bad changes you notice while the snapshot exists | Deletion, corruption, ransomware, site loss, account compromise |
| Does not protect against | Your own mistakes: a `DELETE` or an attacker's encryption replicates in milliseconds | Loss of the system holding it; a snapshot on the same array dies with the array | Nothing, if restores are rehearsed; everything, if they are not |

The short version for design reviews: replication is availability, snapshots are convenience, backups are survival. A database with three replicas and no backups is one bad `WHERE` clause from losing everything, three times over.

### RPO and RTO

The **recovery point objective (RPO)** is the most data you can afford to lose, measured in time. An RPO of one hour means losing up to the last hour is survivable. A nightly dump cannot deliver that; continuous WAL archiving can.

The **recovery time objective (RTO)** is the longest you can afford to be down before service is restored. Restoring 10 TB from a deep archive tier cannot meet a four-hour RTO; a warm standby can.

Write both numbers per dataset, not per estate. The production database and the build cache do not share an RPO, and pretending they do either overspends on the cache or endangers the database.

### Restore Is the Product

A schedule that runs, a green dashboard and a checksummed upload prove that a process executed, not that recovery works. The only proof is a rehearsed restore: timed, documented and repeated on a calendar. [Testing Restores on a Schedule](#testing-restores-on-a-schedule) shows how.

## restic End to End

With the rules set, you need a tool that makes copies cheap and restores dependable. restic is a free, open-source backup program that encrypts and deduplicates every backup into a content-addressed repository. Content-addressed means data is stored by a hash of its content, so a block already in the repository is never uploaded twice. restic backs up to local disk, SFTP, its own `rest-server`, or any S3-compatible bucket, and twenty nightly backups of a mostly static host cost little more than one.

Distribution packages often lag behind the current release. The project publishes static binaries with signed checksums on GitHub, and an official binary updates itself with `restic self-update`. Upgrade to 0.20.0 or later: it fixes two restore security issues, one of which let a crafted snapshot write outside the restore target.

### Initialize a Repository

restic reads its repository location and credentials from environment variables, which keeps secrets out of your shell history. Keep them in a file that only you can read, such as `~/.config/restic/env`:

```sh
export RESTIC_REPOSITORY=s3:https://s3.example.com/example-bucket/restic-repo
export AWS_ACCESS_KEY_ID=<access-key>
export AWS_SECRET_ACCESS_KEY=<secret-key>
export RESTIC_PASSWORD_FILE=$HOME/.config/restic/password
```

`RESTIC_PASSWORD_FILE` points at a file holding the repository password, so the password itself never appears in the environment file.

Load the settings into your shell:

```console
$ source ~/.config/restic/env
```

Create the repository:

```console
$ restic init
```

:::caution
The repository password encrypts everything in the repository, and restic stores no copy of it. Losing it means losing every backup in the repository. Put it in escrow before you run a single backup; [Testing Restores on a Schedule](#testing-restores-on-a-schedule) explains what escrow means in practice.
:::

### Back Up

Back up a set of directories:

```console
$ restic backup /etc /home /var/lib/app
```

Tag a backup so you can find it by purpose later, not only by date:

```console
$ restic backup /var/lib/app --tag pre-upgrade
```

### List and Compare Snapshots

Each `restic backup` run creates a snapshot: a record of the backed-up files at that moment. List every snapshot in the repository:

```console
$ restic snapshots
```

List only the snapshots that carry a tag:

```console
$ restic snapshots --tag pre-upgrade
```

See which files changed between two snapshots, the fastest way to confirm a backup captured your change:

```console
$ restic diff <snapshot-id-1> <snapshot-id-2>
```

### Check Repository Integrity

Verify the repository's structure on a schedule, not only when something looks wrong:

```console
$ restic check
```

Read back and verify every data block from storage. This downloads the whole repository, so run it periodically rather than nightly:

```console
$ restic check --read-data
```

Spread that cost over time by reading one fifth of the data per run, with a different fifth each night:

```console
$ restic check --read-data-subset=1/5
```

### Restore

Restore an entire snapshot to a target directory:

```console
$ restic restore latest --target /tmp/restore-test
```

Restore a single file from an older snapshot, without touching anything else:

```console
$ restic restore <snapshot-id> --target /tmp/restore-test --include /etc/app.conf
```

Mount the repository as a browsable file system when you need to look before you restore. This needs FUSE on the host:

```console
$ restic mount /mnt/restic-browse
```

### Forget and Prune

A retention policy decides which snapshots to keep. `forget` removes snapshot records according to the policy; this example keeps 14 daily, 8 weekly and 6 monthly snapshots:

```console
$ restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6
```

`forget` alone frees no space, because the data blocks those snapshots referenced stay in the repository. `prune` removes the blocks nothing references any more:

```console
$ restic prune
```

In normal operation, do both in one command:

```console
$ restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
```

Put `backup`, `check` and `forget --prune` on the same schedule. An unpruned repository grows forever; an unchecked one is a backup you are hoping still works.

## PostgreSQL Dumps and WAL Archiving

Files are the easy case. Databases cannot be backed up by copying their live data files, because the copy captures a torn, mid-write state. Never copy a live data directory and call it a backup.

**`pg_dump`** exports a consistent logical copy of one database, portable across PostgreSQL versions. Take a dump in the compressed custom format:

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

Restore it into an existing database, dropping and recreating every object the dump contains:

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

Logical dumps suit small databases, migrations and extra copies of critical tables. They do not scale as the main strategy for large databases: dumping and restoring terabytes takes hours, rebuilding every index takes more, and the RPO equals the dump interval.

**WAL archiving** turns "last night's dump" into "any moment in the last week". PostgreSQL writes every change to its write-ahead log (WAL) before applying it. Continuous archiving copies each finished WAL segment somewhere safe, and together with periodic base backups (taken with `pg_basebackup` or a backup tool) it lets you replay to any point inside the archived window. That is point-in-time recovery (PITR).

Archiving needs three settings in `postgresql.conf`: `wal_level` set to `replica` or higher, `archive_mode` set to `on`, and either `archive_command` (a shell command) or `archive_library` (a loadable module) to copy each segment. When the command fails, PostgreSQL keeps the segment and retries, so WAL piles up in `pg_wal/`; if that file system fills, the server shuts down until you free space.

Check that archiving is succeeding now, not only configured:

```console
$ psql -d <db> -c "SELECT archived_count, last_archived_wal, failed_count, last_failed_wal, last_failed_time FROM pg_stat_archiver;"
```

A rising `failed_count` or an old `last_archived_wal` means the archive has stopped advancing. pgBackRest automates base backups, WAL archiving and timestamp-targeted restores; [the Databases manual](/docs/databases/#backup-pg_dump-versus-pgbackrest-in-brief) covers its commands.

## Volume Snapshots

One layer below the database, storage snapshots capture a whole volume at one instant. Two questions decide whether a snapshot is a useful backup ingredient or a trap.

**Is it crash-consistent or application-consistent?** A plain snapshot of a running database's volume is crash-consistent: equivalent to pulling the power cord. Recovery through the database's own log replay usually works but is not guaranteed. Coordinating with the application first (putting PostgreSQL into backup mode, or freezing the file system with `fsfreeze`) makes the snapshot application-consistent.

**Where does it live?** A snapshot stored on the same array, pool or cluster it protects dies with that array, pool or cluster. A snapshot becomes a backup only when you send it somewhere independent.

**LVM** (the Linux Logical Volume Manager) creates a copy-on-write snapshot of a logical volume. The `--size` value reserves space for changes made while the snapshot exists:

```console
$ sudo lvcreate --size 10G --snapshot --name app-snap /dev/vg0/app-data
```

Mount the snapshot read-only and back it up with restic, without touching the live volume:

```console
$ sudo mount -o ro /dev/vg0/app-snap /mnt/snap
```

Remove the snapshot when the backup finishes; an LVM snapshot that fills its reserved space becomes invalid:

```console
$ sudo lvremove /dev/vg0/app-snap
```

**ZFS** snapshots are native and nearly free to take. `zfs send` and `zfs receive` turn one into an independent copy. Take a snapshot named for the date:

```console
$ sudo zfs snapshot tank/app@2026-12-09
```

Send it to a pool on another host over SSH, the step that makes it offsite. The remote account needs permission to receive, either as root or through ZFS delegation (`zfs allow`):

```console
$ sudo zfs send tank/app@2026-12-09 | ssh backup.example.com zfs receive backup/app
```

Send only the changes since the previous snapshot, for a daily routine that does not resend the whole dataset:

```console
$ sudo zfs send -i tank/app@2026-12-08 tank/app@2026-12-09 | ssh backup.example.com zfs receive backup/app
```

Snapshots are the fast local rollback tier (a checkpoint before an upgrade, recovery from a mistake in minutes) and a stable source from which a slower, real backup is taken without stopping the service. They never replace an independent, offsite backup.

## Kubernetes State

A Kubernetes cluster adds a layer the tools above do not see: the API objects themselves, such as Deployments, Services and ConfigMaps, that define what the cluster runs. Three manuals cover it:

- [The Velero manual](/docs/velero/) backs up API objects and volume data to object storage, so a backup outlives the cluster it came from.
- [The Longhorn manual](/docs/longhorn/) covers Longhorn volume snapshots and its own backup target.
- [The etcd manual](/docs/etcd/) covers snapshots of the cluster's datastore for control-plane recovery.

Databases inside Kubernetes still deserve database-native backups from this manual, usually run by their operator, rather than relying on a volume tool to understand their internals.

## Testing Restores on a Schedule

Everything so far produces copies; this section proves they work. A restore drill is a scheduled, scoped rehearsal, not an ad hoc check. Pick a dataset, declare a scenario ("the primary host is gone", "someone deleted the reports prefix an hour ago"), and run the written runbook on clean infrastructure, timing every step, until the result is verified good. Then write down the timing and whatever the runbook got wrong while it is fresh.

Five rules keep drills honest:

**Restore to clean ground.** A restore onto the surviving primary proves only half the path. Use a fresh host, an empty bucket and escrowed keys only, never the live credentials already sitting on the machine you are testing.

**Verify like a skeptic.** Use row counts, checksums against known references, an application smoke test, and a PITR that lands on the exact pre-incident timestamp. "It mounted" is not verification.

**Time everything and publish the number.** The measured wall-clock time is your real RTO. Put it beside the objective you wrote down and explain any gap in writing.

**Rotate scenarios and operators.** Alternate full-loss, point-in-time, single-file and host-level drills, and have someone other than the usual owner run from the written runbook alone. A procedure only one person can run fails when that person is away.

**Put it on the calendar like patching.** Quarterly per critical dataset is a defensible floor; monthly where the data is the business. The drill that gets skipped in a busy quarter is the one that would have caught the broken `archive_command` or the expired bucket credential.

Key escrow needs its own discipline, because it is the single point of failure inside every encrypted backup. Every backup encryption key and repository password needs at least two offline, offsite copies with recorded custody. Test the escrow itself by restoring with only the escrowed material, on hardware that has never held the key.

## When It Breaks

### restic Says the Repository Is Locked

Symptom: `unable to create lock` or a lock blocking a new operation, usually after a backup job was killed mid-run.

restic operations can be interrupted at any point without damaging the repository, but they may leave a lock behind. List the current locks:

```console
$ restic list locks
```

Remove stale locks, which restic identifies as old or belonging to a process that no longer runs:

```console
$ restic unlock
```

If a lock remains and you are certain no other restic process is using the repository, `--remove-all` removes every lock. Never use it while a backup or prune might be running.

### restic check Reports Errors

Symptom: `restic check` ends with `Fatal: repository contains errors` instead of a clean pass.

Stop scheduled `forget` and `prune` runs first; they can remove data you need for repair. Run the full check and keep its output:

```console
$ restic check --read-data
```

Copy at least the repository's `index` and `snapshots` directories before changing anything, so you can roll back a failed repair. Then follow the instructions `check` prints: it names `restic repair packs` for damaged pack files and `restic repair snapshots` for unreadable snapshots. If it names neither, rebuild the index:

```console
$ restic repair index
```

`ciphertext verification failed` errors usually point at failing hardware; fix the hardware before repairing, or the damage returns. After any repair, restore from an affected snapshot and verify the files before trusting it.

### Restore Is Much Slower Than the Backup Was

Symptom: backups finish quickly but a full restore takes far longer than expected, breaking the RTO you wrote down.

Incremental backups upload only changes; a full restore downloads everything, often from a slower storage tier. This is the most common gap between a written RTO and reality, because nobody measures restore time until the drill. Time a restore of the full dataset, not a small sample, and change the written RTO or the restore architecture (a closer copy, a warmer tier, a standby) to match what you measured.

### WAL Archiving Gap Breaks Point-in-Time Recovery

Symptom: a PITR restore fails or stops short of the target time with a message about a missing WAL segment.

PostgreSQL does not skip segments when `archive_command` fails; it retries. A gap therefore means the command reported success without storing the segment (for example, a script that swallows errors), or segments were deleted from the archive afterwards by a lifecycle rule or a cleanup job. Check `pg_stat_archiver` as shown in [PostgreSQL Dumps and WAL Archiving](#postgresql-dumps-and-wal-archiving), make sure the archive command returns non-zero on any failure, and take a fresh base backup so new restores do not need the missing range. A backup tool that reports a successful base backup says nothing about whether the WAL stream after it is complete; pgBackRest's `check` command tests that path.

### Immutable Backup Will Not Delete

Symptom: deleting a backup object fails with `403 Forbidden`, even with credentials that normally can delete.

If the object version is under S3 Object Lock in compliance mode, this is correct behavior: no user, including the account's root user, can delete it or shorten its retention until the retain-until date passes. Governance mode can be overridden by a principal with the `s3:BypassGovernanceRetention` permission that sends the bypass header. Check which mode protects the object before assuming something is broken. A delete without a version ID does succeed, but it only adds a delete marker; the locked version and its storage cost remain.

Test retention settings in governance mode on a throwaway bucket before setting compliance mode on real data. A mistaken ten-year compliance retention is ten years of storage bills nobody can waive.

### Snapshot-Based Backup Restores to a Torn State

Symptom: a database restored from a volume snapshot shows corruption or fails to start, where a logical dump of the same data would not.

The snapshot was crash-consistent: it captured the volume mid-write with no coordination from the database. The database's own crash recovery (WAL replay on startup) is the expected and often sufficient path. If it is not enough, quiesce the application (freeze writes or enter backup mode) before the snapshot is taken, not after.

## Quick Reference

| Policy Check | Target |
| --- | --- |
| Copies | Three, on two kinds of storage, one offsite, one offline or immutable |
| Objectives | RPO and RTO written per dataset |
| Integrity | `restic check` on every backup run; `--read-data` or a subset periodically |
| Drills | Quarterly per critical dataset at minimum; restored to clean ground and timed |
| Keys | Two offline, offsite escrow copies of every key and password, tested by a restore |
| Databases | Native dumps or WAL archiving, never a copy of the live data directory |

| Task | Command |
| --- | --- |
| Initialize a repository | `restic init` |
| Back up a path | `restic backup <path>` |
| List snapshots | `restic snapshots` |
| Diff two snapshots | `restic diff <id1> <id2>` |
| Verify repository | `restic check` |
| Verify all data | `restic check --read-data` |
| Verify a fifth of the data | `restic check --read-data-subset=1/5` |
| Restore latest snapshot | `restic restore latest --target <dir>` |
| Restore one file | `restic restore <id> --target <dir> --include <path>` |
| Apply retention and reclaim space | `restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune` |
| List locks | `restic list locks` |
| Remove stale locks | `restic unlock` |
| Rebuild the index | `restic repair index` |
| PostgreSQL logical dump | `pg_dump -Fc -d <db> -f backup.dump` |
| PostgreSQL logical restore | `pg_restore -d <db> --clean --if-exists backup.dump` |
| WAL archiver status | `psql -c "SELECT * FROM pg_stat_archiver;"` |
| LVM snapshot | `sudo lvcreate --size <size> --snapshot --name <name> <lv-path>` |
| ZFS snapshot | `sudo zfs snapshot <pool>/<dataset>@<label>` |
| ZFS send offsite | `sudo zfs send <pool>/<dataset>@<label> \| ssh <host> zfs receive <pool>/<dataset>` |
| ZFS send incremental | `sudo zfs send -i <previous> <current> \| ssh <host> zfs receive <pool>/<dataset>` |

## Sources

- [restic documentation](https://restic.readthedocs.io): repository setup, backup, check, restore, forget and prune.
- [restic 0.20.0 release](https://github.com/restic/restic/releases/tag/v0.20.0): release date and the two restore security fixes.
- [restic troubleshooting guide](https://restic.readthedocs.io/en/stable/077_troubleshooting.html): interrupted operations, `repair index`, `repair packs` and `repair snapshots`.
- [PostgreSQL continuous archiving and PITR](https://www.postgresql.org/docs/current/continuous-archiving.html): archive settings, retry behavior, `pg_basebackup`.
- [PostgreSQL `pg_dump` reference](https://www.postgresql.org/docs/current/app-pgdump.html) and [versioning policy](https://www.postgresql.org/support/versioning/): dump formats and the PostgreSQL 19 release date.
- [pgBackRest user guide](https://pgbackrest.org/user-guide.html): physical backups and WAL archiving.
- [LVM `lvcreate` manual page](https://man7.org/linux/man-pages/man8/lvcreate.8.html): snapshot creation and size.
- [OpenZFS `zfs-send` reference](https://openzfs.github.io/openzfs-docs/man/master/8/zfs-send.8.html): full and incremental sends.
- [AWS S3 Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html): compliance and governance modes, delete markers.
- [Velero documentation](https://velero.io/docs/): Kubernetes backup, covered in the Velero manual.

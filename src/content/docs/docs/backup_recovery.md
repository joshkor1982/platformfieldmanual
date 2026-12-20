---
title: "Backup and Recovery Field Manual"
description: "The rules that make backups real (3-2-1, RPO and RTO, restore drills), with restic, PostgreSQL dumps and WAL archiving, and LVM and ZFS snapshots worked end to end."
sidebar:
  label: "Backup and Recovery"
  order: 89
---

Download the [Backup and Recovery PDF](/field-manuals/backup_recovery.pdf) for offline use, the [EPUB](/field-manuals/epub/backup_recovery.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#backup-and-recovery-field-manual).

## About This Manual

This manual covers the rules that make a backup policy mean something, then the tools: restic as the worked example for host-level backup, `pg_dump`, `pg_restore` and WAL archiving for PostgreSQL, LVM and ZFS snapshots, and where Kubernetes fits. It owns backup principles for the series: the 3-2-1 rule, recovery objectives and restore drills. Kubernetes objects and volumes belong to [the Velero manual](/docs/velero/), Longhorn volume backups to [the Longhorn manual](/docs/longhorn/), etcd snapshots to [the etcd manual](/docs/etcd/), and pgBackRest to [the Databases manual](/docs/databases/). You need a Linux shell ([the Linux and systemd manual](/docs/linux_systemd/)) and, for the object storage examples, an S3-compatible bucket ([the Object Storage manual](/docs/object_storage/)).

It was written against **restic 0.20.0**, released 2026-11-19, and PostgreSQL 19, released 2026-11-19. Every restic command shown also works on the 0.18 and 0.19 lines. Commands and defaults were checked against the official documentation on 2026-12-09. To back up a host, start at [restic End to End](#restic-end-to-end). To prove a backup works, go to [Testing Restores on a Schedule](#testing-restores-on-a-schedule). When a backup or restore fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

## Purpose and Scope

A backup is an independent copy of data that you can restore after the original is lost, damaged or encrypted by an attacker. Recovery is the process of getting a working service back from that copy, and it is the part that counts. For example, a nightly copy of a database to a bucket in another region is a backup. Restoring it onto a clean server, starting the application and confirming last night's orders are present is recovery.

The rule behind this whole manual: a backup exists only after you have restored from it. Every section below either builds toward that restore or measures it.

## The Rules

These rules apply to every tool in the series. Settle them before you choose software, because they decide what the software must do.

### Keep Three Copies: The 3-2-1 Rule

Keep three copies of the data, on two different kinds of storage, with one copy offsite (in a different building or region from the original). Each part of the rule covers a different failure: one copy goes bad, one storage system fails, or one site is lost.

For example, a production database lives on the server's disks (copy one). A nightly restic backup goes to a storage server in the same building (copy two, a different kind of storage). A second restic repository sits in an object storage bucket in another region (copy three, offsite). The figure below shows this layout, with the restore drill that proves it.

Ransomware (malware that encrypts or deletes data and demands payment) added one more requirement: keep at least one copy offline or immutable. Immutable means no credential in normal daily use can change or delete the copy before a retention date passes. S3 Object Lock is one way to get this; [Immutable Backup Will Not Delete](#immutable-backup-will-not-delete) explains its two modes. Backup vendors write the full version as 3-2-1-1-0: three copies, two media types, one offsite, one offline or immutable, and zero errors when you test a restore. You earn the zero by running the drills in [Testing Restores on a Schedule](#testing-restores-on-a-schedule).

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/backup_recovery-light.svg" alt="The 3-2-1 rule in three lanes: the main site, offsite, and the restore drill. In the main site, the production server holds the live data on its own disks, copy one. restic on that server backs up to a storage server in the same building, copy two on a different kind of storage, and to a second restic repository in an S3 bucket in another region, copy three, offsite and protected by S3 Object Lock so no credential in daily use can delete it. In the restore drill, a clean host that has never held the live credentials restores from the offsite bucket, using the repository location, a read credential for the bucket and the repository password, all recovered from offline escrow. The backups count only once that restore is timed and the data is verified." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/backup_recovery-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Each copy sits on a different system, and the offsite copy is locked against deletion. The drill restores from the offsite copy onto a clean host using only what sits in escrow: the repository location, a bucket read credential and the repository password. That restore is what proves the other copies are worth keeping.</figcaption>
</figure>

### Backup Versus Replication Versus Snapshot

All three produce "another copy", and confusing them leaves gaps that lose data.

| | Replication | Snapshot | Backup |
| --- | --- | --- | --- |
| What it is | A live second copy, synchronized continuously | A point-in-time image, usually copy-on-write, stored with or near the original | An independent copy on separate infrastructure, with its own retention history |
| Protects against | Hardware, node or zone loss | Bad changes you notice while the snapshot exists | Deletion, corruption, ransomware, site loss, account compromise |
| Does not protect against | Your own mistakes: a `DELETE` or an attacker's encryption replicates in milliseconds | Loss of the system holding it; a snapshot on the same array dies with the array | Changes after the last recoverable point; damage older than the oldest retained copy; loss of every independent copy or a required key |

Copy-on-write means the snapshot shares blocks with the original and stores a block of its own only when the original changes, which is why it is fast to take and small at first.

Replication keeps the service available, snapshots give fast local rollback, and backups let you recover from loss, provided a rehearsed restore shows the retained copies meet your recovery objectives. A database with three replicas and no backup loses all three copies to one `DELETE` with a wrong `WHERE` clause, because every replica applies the same delete.

### RPO and RTO

The **recovery point objective (RPO)** is the most data you can afford to lose, measured in time. An RPO of one hour means losing up to the last hour of changes is acceptable. A nightly dump cannot meet that. Continuous WAL archiving can, provided segment switching and transfer lag keep the newest archived change within the hour; [Continuous WAL Archiving](#continuous-wal-archiving) shows the setting that bounds it.

The **recovery time objective (RTO)** is the longest you can afford to be down before service is restored. Restoring 10 TB from a deep archive tier cannot meet a four-hour RTO; a warm standby can.

Write both numbers for each dataset, not one pair for everything. For example:

| Dataset | RPO | RTO |
| --- | --- | --- |
| Orders database | 5 minutes | 1 hour |
| User file uploads | 24 hours | 8 hours |
| Build cache | 1 week | 2 days |

Giving the build cache the orders database's objectives wastes money on the cache. Giving the orders database the cache's objectives puts the business at risk.

### Escrow Every Key and Password

Most backup tools encrypt their data, so the key or password is the one thing every restore needs. Escrow means storing a copy of that key somewhere separate from the systems it protects, under recorded control: for example, a sealed envelope in a safe at another site, or an entry in a password manager that the backup hosts cannot reach.

Every backup encryption key and repository password needs at least two offline, offsite copies, with a record of who holds each one. If the only copy of the password lives on the server you are backing up, losing the server loses the backups too. Escrow what it takes to reach the repository as well: its location, a read credential for the storage (or a documented way to issue one), and any key-management access or certificate the restore depends on. The repository password decrypts the backup; it does not authorize a read from the bucket. [Testing Restores on a Schedule](#testing-restores-on-a-schedule) shows how to test the escrow.

### A Backup Counts Only After a Restore

A schedule that runs, a green dashboard and a checksummed upload prove that a process ran, not that recovery works. The only proof is a rehearsed restore: timed, written down and repeated on a calendar. [Testing Restores on a Schedule](#testing-restores-on-a-schedule) shows how.

## restic End to End

With the rules set, you need a tool that makes copies cheap and restores dependable. restic is a free, open-source backup program that encrypts and deduplicates every backup into a content-addressed repository. Content-addressed means data is stored by a hash of its content, so a block already in the repository is never uploaded twice. restic backs up to local disk, SFTP, its own `rest-server`, or any S3-compatible bucket. Because of deduplication, twenty nightly backups of a mostly static host cost little more than one.

### Install restic

Distribution packages often lag behind the current release. The project publishes static binaries with signed checksums on GitHub, and an official binary updates itself with `restic self-update`. Upgrade to 0.20.0 or later: it fixes two restore security issues. One let a crafted snapshot write outside the restore target through a symbolic link; the other could create files owned by root when `--ownership-by-name` could not resolve a user name.

On Debian and Ubuntu, install the distribution package:

```console
$ sudo apt install restic
```

On a host that runs an official binary from GitHub, update it in place:

```console
$ sudo restic self-update
```

Confirm which version you run before you rely on any behavior in this manual:

```console
$ restic version
```

### Initialize a Repository

A repository is the place restic stores all backups for one or more hosts. restic reads the repository location and credentials from environment variables, which keeps secrets out of your shell history. Keep them in a file that only you can read.

Create the directory for the settings:

```console
$ mkdir -p ~/.config/restic
```

Generate a long random repository password into its own file:

```console
$ openssl rand -base64 32 > ~/.config/restic/password
```

Write the settings to `~/.config/restic/env`:

```sh
export RESTIC_REPOSITORY=s3:https://s3.example.com/example-bucket/restic-repo
export AWS_ACCESS_KEY_ID=<access-key>
export AWS_SECRET_ACCESS_KEY=<secret-key>
export RESTIC_PASSWORD_FILE=$HOME/.config/restic/password
```

`RESTIC_PASSWORD_FILE` points at the file that holds the repository password, so the password itself never appears in the environment file.

Make both files readable only by you:

```console
$ chmod 600 ~/.config/restic/env ~/.config/restic/password
```

Load the settings into your shell:

```console
$ source ~/.config/restic/env
```

Create the repository:

```console
$ restic init
```

restic prints the new repository ID and warns that losing the password means losing the data.

:::caution
The repository password encrypts everything in the repository, and restic stores no copy of it. Losing it means losing every backup in the repository. Put it in escrow before you run a single backup, as [Escrow Every Key and Password](#escrow-every-key-and-password) describes.
:::

### Back Up

Back up a set of directories:

```console
$ restic backup /etc /home /var/lib/app
```

When the run finishes, restic prints a summary of new and changed files, how much data it added to the repository, and a line such as `snapshot 40dc1520 saved`. The first backup uploads everything; later backups upload only what changed.

Tag a backup so you can find it by purpose later, not only by date:

```console
$ restic backup /var/lib/app --tag pre-upgrade
```

`restic backup` exits with code 3 when it saved a snapshot but could not read some source files, often because of file permissions. Treat that as a failure to fix: the snapshot is incomplete.

### List and Compare Snapshots

Each `restic backup` run creates a snapshot: a record of the backed-up files at that moment. (A restic snapshot lives in the repository. It is not the same thing as an LVM or ZFS snapshot, which [Volume Snapshots](#volume-snapshots) covers.) List every snapshot in the repository:

```console
$ restic snapshots
```

List only the snapshots that carry a tag:

```console
$ restic snapshots --tag pre-upgrade
```

See which files changed between two snapshots. This is the fastest way to confirm a backup captured your change:

```console
$ restic diff <snapshot-id-1> <snapshot-id-2>
```

### Check Repository Integrity

A repository can be damaged by failing disks, a storage provider fault or an interrupted write. `restic check` finds this before a restore does. Verify the repository's structure on a schedule, not only when something looks wrong:

```console
$ restic check
```

The structure check does not read the backed-up data itself. Read all the data back on a regular cycle as well, so you find damaged blocks before a restore needs them. This command reads back and verifies every data block. It downloads the whole repository, so run it periodically rather than nightly:

```console
$ restic check --read-data
```

Or spread that cost over a week. The `n/t` form of `--read-data-subset` divides the data into `t` groups and reads group `n`. It reads the same group every time you give it the same `n`, so vary `n` by the day of the week. `date +%u` prints 1 for Monday through 7 for Sunday, so each night reads one seventh and the whole repository is read once a week:

```console
$ restic check --read-data-subset=$(date +%u)/7
```

### Restore

Restore an entire snapshot to a target directory:

```console
$ restic restore latest --target /tmp/restore-test
```

restic recreates the original paths under the target, so `/etc/app.conf` comes back as `/tmp/restore-test/etc/app.conf`. Restore a single file from an older snapshot, without touching anything else:

```console
$ restic restore <snapshot-id> --target /tmp/restore-test --include /etc/app.conf
```

Mount the repository as a browsable file system when you need to look before you restore. This needs FUSE (Filesystem in Userspace) on the host:

```console
$ restic mount /mnt/restic-browse
```

### Forget and Prune

A retention policy decides which snapshots to keep. `forget` removes snapshot records according to the policy. This example keeps 14 daily, 8 weekly and 6 monthly snapshots:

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

### Run Backups on a Schedule

A backup that depends on someone remembering to run it stops when that person is busy. Put `backup`, `forget --prune` and `check` on the same schedule. An unpruned repository grows without limit, and an unchecked one may already be damaged without anyone knowing. This example uses a systemd timer; [the Linux and systemd manual](/docs/linux_systemd/#schedule-jobs-with-timers) explains timers in general.

A system service cannot read your shell's settings, so give it its own settings in a directory owned by root. Create the directory:

```console
$ sudo mkdir -p /etc/restic
```

Write the environment file, `/etc/restic/env`. systemd reads plain `NAME=value` lines and does not expand `$HOME`, so the file uses no `export` and only absolute paths:

```ini
RESTIC_REPOSITORY=s3:https://s3.example.com/example-bucket/restic-repo
AWS_ACCESS_KEY_ID=<access-key>
AWS_SECRET_ACCESS_KEY=<secret-key>
RESTIC_PASSWORD_FILE=/etc/restic/password
RESTIC_CACHE_DIR=/var/cache/restic
```

Copy the repository password next to it:

```console
$ sudo cp ~/.config/restic/password /etc/restic/password
```

Make both files readable only by root:

```console
$ sudo chmod 600 /etc/restic/env /etc/restic/password
```

The service, `/etc/systemd/system/restic-backup.service`, runs the backup, then retention, then the structure check. The `ExecStartPost` lines run only if the backup succeeded, and any failing step marks the unit as failed. If `command -v restic` shows a path other than `/usr/bin/restic`, use that path in the unit:

```ini
[Unit]
Description=restic backup
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
EnvironmentFile=/etc/restic/env
ExecStart=/usr/bin/restic backup /etc /home /var/lib/app
ExecStartPost=/usr/bin/restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
ExecStartPost=/usr/bin/restic check
```

The timer, `/etc/systemd/system/restic-backup.timer`, starts the service every night at about 02:00. `Persistent=true` runs a missed backup when the host comes back after being off at that time:

```ini
[Unit]
Description=Nightly restic backup

[Timer]
OnCalendar=*-*-* 02:00:00
RandomizedDelaySec=30m
Persistent=true

[Install]
WantedBy=timers.target
```

Make systemd read the new files:

```console
$ sudo systemctl daemon-reload
```

Enable and start the timer:

```console
$ sudo systemctl enable --now restic-backup.timer
```

Run the first backup now instead of waiting for the timer. For a `oneshot` service, this command returns only when the backup, retention and check have finished:

```console
$ sudo systemctl start restic-backup.service
```

Confirm when the timer runs next and when it last ran:

```console
$ systemctl list-timers restic-backup.timer
```

Read the output of the last run, including any restic error:

```console
$ journalctl -u restic-backup.service -n 50
```

A failed unit is only useful if someone sees it. Connect failed units to your alerting, as [the Observability manual](/docs/observability/) describes, so you learn about a stopped backup from an alert, not during a restore.

## PostgreSQL Dumps and WAL Archiving

Files are the easy case. You cannot back up a database by copying its live data files, because the copy captures a torn, mid-write state. Never copy a live data directory and call it a backup. PostgreSQL gives you two correct methods: logical dumps and continuous WAL archiving.

### Logical Dumps With `pg_dump`

**`pg_dump`** exports a consistent logical copy of one database: the SQL objects and rows, not the files on disk. A dump moves data to a newer PostgreSQL major version, but loading it into an older major version is not guaranteed, and a `pg_dump` client refuses to dump a server newer than its own major version. Use a client at least as new as the server and test the restore on the target version. Take a dump in the compressed custom format:

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

:::caution
`--clean` drops every object in `<db>` that the dump contains before it recreates them. Run it against the wrong database and you replace that database's data.
:::

Restore it into an existing database, dropping and recreating every object the dump contains:

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

For a restore drill, restore into a new, empty database instead, so the live one is never at risk. Create the database first:

```console
$ createdb <restore-db>
```

Restore the dump into it:

```console
$ pg_restore -d <restore-db> backup.dump
```

Logical dumps suit small databases, migrations and extra copies of critical tables. They do not scale as the main strategy for large databases: dumping and restoring terabytes takes hours, rebuilding every index takes more, and the RPO equals the time between dumps.

### Continuous WAL Archiving

**WAL archiving** turns "last night's dump" into "any moment in the last week". PostgreSQL writes every change to its write-ahead log (WAL) before applying it to the data files. Continuous archiving copies each finished WAL segment (a 16 MB file by default) somewhere safe. Together with periodic base backups (full physical copies of the data directory, taken with `pg_basebackup` or a backup tool), it lets you replay changes up to any point inside the archived window. That is point-in-time recovery (PITR).

Archiving needs three settings in `postgresql.conf`: `wal_level` set to `replica` or higher, `archive_mode` set to `on`, and either `archive_command` (a shell command) or `archive_library` (a loadable module) to copy each segment. In `archive_command`, `%p` is replaced by the path of the segment to copy and `%f` by its file name. This example is adapted from the PostgreSQL documentation. It refuses to overwrite an existing file, but `cp` does not force the data to disk, so treat it as a lab starting point and use a backup tool such as pgBackRest in production:

```ini
wal_level = replica
archive_mode = on
archive_command = 'test ! -f /mnt/wal-archive/%f && cp %p /mnt/wal-archive/%f'
```

PostgreSQL archives a segment only when the segment is complete, so a quiet server can hold an hour of changes in an unfinished segment and miss a one-hour RPO. Set `archive_timeout` (in seconds) to force a segment switch at least that often, for example `archive_timeout = 300`, and remember that each forced switch archives a full-size segment. Then monitor the archiver as shown below and measure the recovered point in a restore drill.

Changing `wal_level` or `archive_mode` takes effect only after a server restart. When the command fails, PostgreSQL keeps the segment and retries, so WAL piles up in `pg_wal/`. If that file system fills, the server shuts down until you free space; [the Databases manual](/docs/databases/#the-primarys-disk-fills-with-wal) covers that failure.

Take a base backup to start the archived window. `pg_basebackup` connects with the replication protocol, so run it as a role that is a superuser or has the `REPLICATION` attribute, such as the `postgres` user, and make sure `pg_hba.conf` allows the replication connection. This command writes compressed tar files and shows progress:

```console
$ pg_basebackup -D /backup/base-2026-12-09 -Ft -z -P
```

Check that archiving is succeeding now, not only configured:

```console
$ psql -d <db> -c "SELECT archived_count, last_archived_wal, failed_count, last_failed_wal, last_failed_time FROM pg_stat_archiver;"
```

A rising `failed_count` or an old `last_archived_wal` means the archive has stopped advancing. pgBackRest automates base backups, WAL archiving and restores to a chosen timestamp; [the Databases manual](/docs/databases/#backup-pg_dump-versus-pgbackrest-in-brief) covers its commands.

## Volume Snapshots

One layer below the database, storage snapshots capture a whole volume at one instant. They are fast to take and fast to roll back, which makes them a useful first step in a backup. Two questions decide whether a snapshot helps or misleads you.

### Crash-Consistent or Application-Consistent

A plain snapshot of a running database's volume is crash-consistent: the same as pulling the power cord. Recovery through the database's own log replay works only when the snapshot captures every volume the database uses at the same instant. For PostgreSQL 19 that means the data directory, every tablespace and the WAL, and a restore from the snapshot runs crash recovery.

A file system freeze does not change that. `fsfreeze` flushes and suspends writes to one file system while the snapshot is taken, but it does not coordinate a database backup. To make the copy application-consistent, follow PostgreSQL's complete documented backup procedure (from `pg_backup_start()` through `pg_backup_stop()`, keeping the backup label it returns and the WAL archived in between) or use a database-aware backup tool such as pgBackRest. Calling `pg_backup_start()` on its own is not that procedure.

The second question is where the snapshot lives. A snapshot stored on the same array, pool or cluster it protects dies with that array, pool or cluster. A snapshot becomes a backup only when you send it somewhere independent.

### LVM Snapshots

**LVM** (the Linux Logical Volume Manager) creates a copy-on-write snapshot of a logical volume. The `--size` value reserves space for the changes made to the original while the snapshot exists:

```console
$ sudo lvcreate --size 10G --snapshot --name app-snap /dev/vg0/app-data
```

Create a mount point for the snapshot:

```console
$ sudo mkdir -p /mnt/snap
```

Mount the snapshot read-only. If the file system is XFS, use `-o ro,nouuid` instead, because the snapshot carries the same file system ID as the mounted original:

```console
$ sudo mount -o ro /dev/vg0/app-snap /mnt/snap
```

Back up the mounted snapshot with restic, as a user that can read every file in it. The live volume keeps serving the application the whole time:

```console
$ restic backup /mnt/snap --tag app-data
```

Unmount the snapshot when the backup finishes:

```console
$ sudo umount /mnt/snap
```

:::caution
`lvremove` deletes the logical volume you name. Check that the name is the snapshot (`app-snap`), not the live volume (`app-data`).
:::

Remove the snapshot. An LVM snapshot that fills its reserved space becomes invalid, so do not leave one in place:

```console
$ sudo lvremove /dev/vg0/app-snap
```

### ZFS Snapshots and Send

**ZFS** snapshots are native to the file system and take almost no time or space when created. `zfs send` and `zfs receive` turn one into an independent copy on another pool. Take a snapshot named for the date:

```console
$ sudo zfs snapshot tank/app@2026-12-09
```

Send it to a pool on another host over SSH. This step makes the copy offsite. The remote account needs permission to receive, either as root or through ZFS delegation (`zfs allow`):

```console
$ sudo zfs send tank/app@2026-12-09 | ssh backup.example.com zfs receive backup/app
```

For a daily routine, send only the changes since the previous snapshot instead of the whole dataset:

```console
$ sudo zfs send -i tank/app@2026-12-08 tank/app@2026-12-09 | ssh backup.example.com zfs receive backup/app
```

Snapshots are the fast local rollback tier: a checkpoint before an upgrade, or recovery from a mistake in minutes. They are also a stable source from which a slower, independent backup is taken without stopping the service. They never replace an independent, offsite backup.

## Kubernetes State

A Kubernetes cluster adds a layer the tools above do not see: the API objects themselves, such as Deployments, Services and ConfigMaps, that define what the cluster runs. Three manuals cover it:

- [The Velero manual](/docs/velero/) backs up API objects and volume data to object storage, so a backup outlives the cluster it came from.
- [The Longhorn manual](/docs/longhorn/) covers Longhorn volume snapshots and its own backup target.
- [The etcd manual](/docs/etcd/) covers snapshots of the cluster's datastore for control-plane recovery.

Databases inside Kubernetes still need database-native backups from this manual, usually run by their operator (the controller that manages the database). Do not rely on a volume tool to understand a database's internals.

## Testing Restores on a Schedule

Everything so far produces copies; this section proves they work. A restore drill is a scheduled, scoped rehearsal, not an occasional check. Pick a dataset and declare a scenario, such as "the primary host is gone" or "someone deleted the reports prefix an hour ago". Then run the written runbook on clean infrastructure, timing every step, until you have verified the result. Write down the timing and whatever the runbook got wrong while it is fresh.

Five rules make a drill test the real recovery path:

**Restore to a clean host.** A restore onto the surviving primary proves only half the path. Use a fresh host, an empty bucket and only what sits in escrow: the repository location, a read credential for the storage, any key-management access, and the keys or passwords. Never use the live credentials already on the machine you are testing.

**Verify the data, not the job.** Use row counts, checksums against known reference values, an application smoke test (a short check that the main functions work), and a PITR that lands on the exact pre-incident timestamp. "It mounted" is not verification.

**Time everything and publish the number.** Measure the elapsed time from the defined start of recovery to verified service. Compare that recovery time with the RTO you wrote down and explain any gap in writing.

**Rotate scenarios and operators.** Alternate full-loss, point-in-time, single-file and host-level drills. Have someone other than the usual owner run the drill from the written runbook alone. A procedure only one person can run fails when that person is away.

**Put drills on the calendar, like patching.** Quarterly for each critical dataset is a reasonable minimum; monthly where losing the data would stop the business. A skipped drill is the one that would have found the broken `archive_command` or the expired bucket credential.

Test the escrow in the same drills: restore with only the escrowed repository configuration, read credential and key or password, on hardware that has never held them.

Record each drill in the same shape so you can compare them over time:

| Field | Example |
| --- | --- |
| Dataset and scenario | Orders database, primary host lost |
| Backup used | Base backup from 02:00 plus archived WAL |
| Recovery target | 08:45, the moment before the simulated deletion |
| Start and verified-good times | 09:00 to 10:12 |
| Measured recovery time against RTO | 72 minutes against 60 minutes: missed |
| Data lost (measured RPO) | Under 1 minute |
| Runbook fixes | Step 4 used an expired credential; restore host lacked the PostgreSQL 19 packages |

## Failure Modes and Fixes

Each entry starts with what you see, then gives the likely causes, the command that tells them apart, and the fix.

### Wrong Password or Repository Not Found

Symptom: restic stops with `Fatal: wrong password or no key found`, or with a message that includes `Is there a repository at the following location?` followed by the location it tried. It often works in your shell and fails from a scheduled job.

Likely causes, most common first: the job does not load the environment file, the password file is the wrong one, or `RESTIC_REPOSITORY` has a typo. Show which settings the current shell has, without printing their values:

```console
$ for name in RESTIC_REPOSITORY RESTIC_PASSWORD RESTIC_PASSWORD_FILE AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN; do if printenv "$name" >/dev/null; then printf '%s is set\n' "$name"; else printf '%s is unset\n' "$name"; fi; done
```

An unset variable is not always an error: restic can read a password from `RESTIC_PASSWORD_FILE` instead of `RESTIC_PASSWORD`, and S3 credentials can come from another source such as a shared credentials file. Inspect non-secret values, such as the repository location in `/etc/restic/env`, separately. If the `RESTIC_` variables are all unset, load the environment file. For a systemd job, confirm the unit has `EnvironmentFile=` and that `/etc/restic/env` uses plain `NAME=value` lines with absolute paths. If the settings are present, read the repository configuration; this succeeds only with the right location and password:

```console
$ restic cat config
```

The message tells the causes apart. `Is there a repository at the following location?` (exit code 10) means the location is wrong: fix `RESTIC_REPOSITORY`. `wrong password or no key found` (exit code 12) means the location is right and the password is wrong: restore the password file from escrow. restic cannot recover a lost password.

### restic Says the Repository Is Locked

Symptom: `unable to create lock` or a lock blocking a new operation, usually after a backup job was killed mid-run.

You can interrupt restic operations at any point without damaging the repository, but they may leave a lock behind. List the current locks:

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

`ciphertext verification failed` errors usually point at failing hardware. Fix the hardware before repairing, or the damage returns. After any repair, restore from an affected snapshot and verify the files before trusting it.

### Restore Is Much Slower Than the Backup Was

Symptom: backups finish quickly but a full restore takes far longer than expected, longer than the RTO you wrote down.

Incremental backups upload only changes; a full restore downloads everything, often from a slower storage tier. This is the most common gap between a written RTO and reality, because nobody measures restore time until the drill. Time a restore of the full dataset, not a small sample:

```console
$ time restic restore latest --target /srv/restore-drill
```

Then change the written RTO or the restore design (a closer copy, a faster storage tier, a standby server) to match what you measured.

### WAL Archiving Gap Breaks Point-in-Time Recovery

Symptom: a PITR restore fails or stops short of the target time with a message about a missing WAL segment.

PostgreSQL does not skip segments when `archive_command` fails; it retries. A gap therefore has one of two causes. Either the command reported success without storing the segment (for example, a script that hides errors), or a lifecycle rule (a storage setting that deletes objects after a set age) or a cleanup job deleted segments from the archive afterwards. Check `pg_stat_archiver` as shown in [Continuous WAL Archiving](#continuous-wal-archiving), make sure the archive command returns non-zero on any failure, and take a fresh base backup so new restores do not need the missing range. A backup tool that reports a successful base backup says nothing about whether the WAL stream after it is complete; pgBackRest's `check` command tests that path.

### LVM Snapshot Becomes Invalid During a Backup

Symptom: the backup of a mounted LVM snapshot fails with input/output errors partway through, or the snapshot disappears from use.

The original volume changed more data than the snapshot's `--size` reserved, so the snapshot ran out of space and LVM marked it invalid. Show how full each snapshot is:

```console
$ sudo lvs
```

The `Data%` column shows how much of the reserved space a snapshot has used, and an `I` in the fifth character of the `Attr` column marks an invalid snapshot. An invalid snapshot cannot be repaired. Unmount and remove it, then create a new one with a larger `--size`, or take the snapshot at a quieter time so fewer blocks change during the backup.

### Immutable Backup Will Not Delete

Symptom: deleting a backup object fails with `403 Forbidden`, even with credentials that normally can delete.

If the object version is under S3 Object Lock in compliance mode, this is correct behavior: no user, including the account's root user, can delete it or shorten its retention until the retain-until date passes. In governance mode, a principal (a user or role) with the `s3:BypassGovernanceRetention` permission can override the lock by sending the bypass header. Check which mode protects the object before assuming something is broken. A delete without a version ID does succeed, but it only adds a delete marker; the locked version and its storage cost remain.

Test retention settings in governance mode on a throwaway bucket before setting compliance mode on real data. A mistaken ten-year compliance retention means ten years of storage costs that nobody can cancel.

### Snapshot-Based Backup Restores to a Torn State

Symptom: a database restored from a volume snapshot shows corruption or fails to start, where a logical dump of the same data would not.

The snapshot was crash-consistent: it captured the volume mid-write with no coordination from the database. The database's own crash recovery (WAL replay on startup) is the expected and often sufficient path. If it is not enough, make the application stop writing (freeze writes or enter backup mode) before the snapshot is taken, not after. [Crash-Consistent or Application-Consistent](#crash-consistent-or-application-consistent) explains the difference.

## Quick Reference

| Policy Check | Target |
| --- | --- |
| Copies | Three, on two kinds of storage, one offsite, one offline or immutable |
| Objectives | RPO and RTO written for each dataset |
| Integrity | `restic check` after every backup run; all data read back on a regular cycle, such as one seventh each night |
| Drills | Quarterly for each critical dataset at minimum; restored to a clean host and timed |
| Keys | Two offline, offsite escrow copies of every key and password, plus the repository location and a read credential, tested by a restore |
| Databases | Native dumps or WAL archiving, never a copy of the live data directory |

| Task | Command |
| --- | --- |
| Show restic version | `restic version` |
| Initialize a repository | `restic init` |
| Back up a path | `restic backup <path>` |
| List snapshots | `restic snapshots` |
| Diff two snapshots | `restic diff <id1> <id2>` |
| Verify repository | `restic check` |
| Verify all data | `restic check --read-data` |
| Verify one seventh of the data, all of it each week | `restic check --read-data-subset=$(date +%u)/7` |
| Restore latest snapshot | `restic restore latest --target <dir>` |
| Restore one file | `restic restore <id> --target <dir> --include <path>` |
| Apply retention and reclaim space | `restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune` |
| Read the repository configuration | `restic cat config` |
| List locks | `restic list locks` |
| Remove stale locks | `restic unlock` |
| Rebuild the index | `restic repair index` |
| Enable the nightly timer | `sudo systemctl enable --now restic-backup.timer` |
| Show the next and last run | `systemctl list-timers restic-backup.timer` |
| Read the last run's output | `journalctl -u restic-backup.service -n 50` |
| PostgreSQL logical dump | `pg_dump -Fc -d <db> -f backup.dump` |
| PostgreSQL logical restore | `pg_restore -d <db> --clean --if-exists backup.dump` |
| PostgreSQL base backup | `pg_basebackup -D <dir> -Ft -z -P` |
| WAL archiver status | `psql -d <db> -c "SELECT archived_count, last_archived_wal, failed_count, last_failed_wal, last_failed_time FROM pg_stat_archiver;"` |
| LVM snapshot | `sudo lvcreate --size <size> --snapshot --name <name> <lv-path>` |
| LVM snapshot usage | `sudo lvs` |
| ZFS snapshot | `sudo zfs snapshot <pool>/<dataset>@<label>` |
| ZFS send offsite | `sudo zfs send <pool>/<dataset>@<label> \| ssh <host> zfs receive <pool>/<dataset>` |
| ZFS send incremental | `sudo zfs send -i <previous> <current> \| ssh <host> zfs receive <pool>/<dataset>` |

## Sources

- [restic documentation](https://restic.readthedocs.io): repository setup, backup, check, restore, forget and prune.
- [restic: working with repositories](https://restic.readthedocs.io/en/stable/045_working_with_repos.html): `check --read-data-subset` and its `n/t`, percentage and size forms.
- [restic 0.20.0 release](https://github.com/restic/restic/releases/tag/v0.20.0): release date and the two restore security fixes.
- [restic troubleshooting guide](https://restic.readthedocs.io/en/stable/077_troubleshooting.html): interrupted operations, `repair index`, `repair packs` and `repair snapshots`.
- [systemd.timer manual page](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html) and [systemd.service manual page](https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html): `OnCalendar`, `Persistent`, `RandomizedDelaySec`, `Type=oneshot` and `ExecStartPost`.
- [PostgreSQL continuous archiving and PITR](https://www.postgresql.org/docs/current/continuous-archiving.html): archive settings, the example `archive_command`, retry behavior, `pg_basebackup`.
- [PostgreSQL `pg_basebackup` reference](https://www.postgresql.org/docs/current/app-pgbasebackup.html): base backup options.
- [PostgreSQL `pg_dump` reference](https://www.postgresql.org/docs/current/app-pgdump.html) and [versioning policy](https://www.postgresql.org/support/versioning/): dump formats and the PostgreSQL 19 release date.
- [pgBackRest user guide](https://pgbackrest.org/user-guide.html): physical backups and WAL archiving.
- [LVM `lvcreate` manual page](https://man7.org/linux/man-pages/man8/lvcreate.8.html): snapshot creation and size.
- [OpenZFS `zfs-send` reference](https://openzfs.github.io/openzfs-docs/man/master/8/zfs-send.8.html): full and incremental sends.
- [AWS S3 Object Lock](https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock.html): compliance and governance modes, delete markers.
- [Velero documentation](https://velero.io/docs/): Kubernetes backup, covered in the Velero manual.

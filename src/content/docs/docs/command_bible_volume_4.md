---
title: "Command Bible Volume 4 Field Manual"
description: "Command Bible Volume 4, Data, Messaging and Observability: its everyday commands, one line each under a label that says what it does."
sidebar:
  label: "Command Bible Volume 4"
  order: 142
---

Download the [Command Bible Volume 4 PDF](/field-manuals/command_bible_volume_4.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible_volume_4.epub) for an e-reader, or get the whole book from [the Command Bible](/docs/command_bible/).

## About This Manual

This is volume 4 of 5 of [the Command Bible](/docs/command_bible/), the library with the prose taken out. It holds 350 everyday commands from 22 manuals on these shelves: Data and Storage; Streaming and Messaging; Observability and Analysis. Each command sits under a short label that says what it does, and each tool's section links its full manual, which explains the why, the setup and the rare cases.

The Command Bible's first page explains how to read an entry, lists every tool by volume, and holds the commands to start with when something breaks. In short: `$ ` is the prompt, words in angle brackets such as `<pod>` are placeholders for your own values, and a warning line comes before every command that deletes or overwrites something. This volume matches the library's edition 1.12.0, verified against its manuals on 2026-12-18.

## Data and Storage

### Databases

The full [Databases manual](/docs/databases/) explains each of these.

#### Connection and Config Checks

**Check the PostgreSQL Server Version**

```console
$ psql -c "SHOW server_version;"
```

**Check the Current Connection**

```console
$ psql "host=<host> dbname=<db> user=<user>" -c '\conninfo'
```

**Check if the Server Accepts Connections**

```console
$ pg_isready -h <host> -p 5432
```

**Check What Addresses the Server Listens on**

```console
$ psql -c "SHOW listen_addresses;"
```

**Show the Connection Limit**

```console
$ psql -c "SHOW max_connections;"
```

**Reload the Configuration**

```console
$ psql -c "SELECT pg_reload_conf();"
```

#### Session and Query Inspection

**Count Connections by Database and State**

```console
$ psql -c "SELECT datname, state, count(*) FROM pg_stat_activity GROUP BY datname, state ORDER BY count(*) DESC;"
```

**Find the Longest-idle Connections**

```console
$ psql -c "SELECT pid, usename, datname, state, now() - state_change AS idle_for FROM pg_stat_activity WHERE state = 'idle' ORDER BY idle_for DESC LIMIT 20;"
```

**List Locks and Waiters**

```console
$ psql -c "SELECT pid, locktype, relation::regclass, mode, granted FROM pg_locks ORDER BY relation;"
```

**Find Idle-in-transaction Sessions**

```console
$ psql -c "SELECT pid, usename, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE state = 'idle in transaction' ORDER BY xact_age DESC;"
```

**List the Slowest Queries**

```console
$ psql -c "SELECT query, calls, total_exec_time, mean_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;"
```

#### Session Control

**Cancel a Running Query**

```console
$ psql -c "SELECT pg_cancel_backend(<pid>);"
```

**Terminate a Session**

Warning: Forcibly closes the connection and rolls back any uncommitted transaction on that backend.

```console
$ psql -c "SELECT pg_terminate_backend(<pid>);"
```

#### Replication and Database Health

**Check Replication Lag**

```console
$ psql -c "SELECT application_name, state, write_lag, flush_lag, replay_lag FROM pg_stat_replication;"
```

**Check Replication Slots and Retained WAL**

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained_wal FROM pg_replication_slots;"
```

**Check Database Age against Wraparound**

```console
$ psql -c "SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY age(datfrozenxid) DESC;"
```

#### Backup and Restore

**Take a Compressed Logical Backup**

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

**Restore a Dump into an Existing Database**

Warning: Drops and recreates every object the dump contains in the target database.

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

**Take a Full pgBackRest Backup**

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --type=full backup
```

**Show Backups and Archived WAL**

```console
$ sudo -u postgres pgbackrest info
```

**Restore the Latest pgBackRest Backup**

Warning: Overwrites the current data directory with the restored backup.

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --delta restore
```

**Back Up a SQLite Database**

```console
$ sqlite3 /var/lib/app/app.db ".backup '/backups/app.db'"
```

**Check a SQLite Database's Integrity**

```console
$ sqlite3 /backups/app.db "PRAGMA integrity_check;"
```

### Object Storage

The full [Object Storage manual](/docs/object_storage/) explains each of these.

#### Connect and Configure

**Show the Current AWS Identity**

```console
$ aws sts get-caller-identity
```

**Check the Configured Region**

```console
$ aws configure get region
```

**Register an Endpoint Alias**

```console
$ mc alias set <alias> https://s3.example.test <access-key> <secret-key>
```

**List Buckets at an Alias**

```console
$ mc ls <alias>
```

**Register an Endpoint and Prompt for Keys**

```console
$ mc alias set lab https://s3.example.test
```

**List Registered Aliases**

```console
$ mc alias list
```

**Remove an Alias**

```console
$ mc alias remove lab
```

**Check That an Endpoint Answers**

```console
$ mc ping --count 3 lab
```

**See the HTTP Requests mc Sends**

```console
$ mc ls --debug lab/<bucket>
```

#### Buckets and Objects

**Create a Bucket**

```console
$ aws s3 mb s3://<bucket> --endpoint-url https://s3.example.test
```

**Upload a File to a Bucket**

```console
$ aws s3 cp <file> s3://<bucket>/<name>/ --endpoint-url https://s3.example.test
```

**List Objects with Sizes and a Total**

```console
$ aws s3 ls s3://<bucket>/<name>/ --human-readable --summarize --endpoint-url https://s3.example.test
```

**Remove an Object**

Warning: Deletes the object; in a bucket without versioning the data is gone for good.

```console
$ aws s3 rm s3://<bucket>/<name>/<file> --endpoint-url https://s3.example.test
```

**Check an Object's Size and Checksum**

```console
$ aws s3api head-object --bucket <bucket> --key <name> --checksum-mode ENABLED --endpoint-url https://s3.example.test
```

**List Objects with the Paginated API**

```console
$ aws s3api list-objects-v2 --bucket <bucket> --prefix <name> --max-items 100 --endpoint-url https://s3.example.test
```

#### Objects With mc

**List a Prefix Recursively**

```console
$ mc ls --recursive lab/<bucket>/<prefix>/
```

**List Versions and Delete Markers**

```console
$ mc ls --recursive --versions lab/<bucket>/<prefix>/
```

**List Objects as JSON Lines**

```console
$ mc ls --recursive --json lab/<bucket>/<prefix>/
```

**Show Space Used Including Old Versions**

```console
$ mc du --versions lab/<bucket>
```

**Show One Object's Metadata**

```console
$ mc stat lab/<bucket>/<key>
```

**Print an Object**

```console
$ mc cat lab/<bucket>/<key>
```

**Upload a File**

```console
$ mc cp <file> lab/<bucket>/<prefix>/
```

**Upload a Directory**

```console
$ mc cp --recursive <dir> lab/<bucket>/<prefix>/
```

**Download an Object**

```console
$ mc cp lab/<bucket>/<key> ./
```

**Compare a Directory With a Prefix**

```console
$ mc diff <dir> lab/<bucket>/<prefix>
```

**Preview a One-Time Mirror**

```console
$ mc mirror --dry-run <dir> lab/<bucket>/<prefix>
```

**Mirror and Remove Extra Objects**

Warning: Overwrites differing objects and deletes target objects that are not in the source.

```console
$ mc mirror --overwrite --remove <dir> lab/<bucket>/<prefix>
```

**Create a One-Hour Download Link**

```console
$ mc share download --expire 1h lab/<bucket>/<key>
```

**Preview a Recursive Delete**

```console
$ mc rm --recursive --force --dry-run lab/<bucket>/<prefix>/
```

**Delete Everything Under a Prefix**

Warning: Deletes every object under the prefix; without versioning the data is gone for good.

```console
$ mc rm --recursive --force lab/<bucket>/<prefix>/
```

**Remove an Empty Bucket**

```console
$ mc rb lab/<bucket>
```

#### Bucket Rules With mc

**Create a Bucket With Object Lock**

```console
$ mc mb --with-lock lab/<bucket>
```

**Create a Bucket Only if Missing**

```console
$ mc mb --with-lock --ignore-existing lab/<bucket>
```

**Create a Versioned Bucket**

```console
$ mc mb --with-versioning lab/<bucket>
```

**Turn On Versioning**

```console
$ mc version enable lab/<bucket>
```

**Set a Default Compliance Retention**

Warning: No one can delete versions written under compliance retention until it ends.

```console
$ mc retention set --default compliance 365d lab/<bucket>
```

**Show the Default Retention**

```console
$ mc retention info --default lab/<bucket>
```

**Add an Expiry Lifecycle Rule**

```console
$ mc ilm rule add --expire-days 400 --noncurrent-expire-days 30 lab/<bucket>
```

**List Lifecycle Rules**

```console
$ mc ilm rule list lab/<bucket>
```

**Export Lifecycle Rules to a File**

```console
$ mc ilm rule export lab/<bucket> > <file>
```

**Import Lifecycle Rules From a File**

Warning: Replaces the bucket's whole lifecycle configuration.

```console
$ mc ilm rule import lab/<bucket> < <file>
```

**Remove One Lifecycle Rule**

```console
$ mc ilm rule remove --id <rule-id> lab/<bucket>
```

**Remove All Lifecycle Rules**

Warning: Removes every lifecycle rule; nothing expires on its own afterward.

```console
$ mc ilm rule remove --all --force lab/<bucket>
```

**Set a Bucket Quota**

```console
$ mc quota set lab/<bucket> --size 500GiB
```

**Show a Bucket Quota**

```console
$ mc quota info lab/<bucket>
```

#### Policies, Versioning and Sharing

**Set a Bucket Policy**

```console
$ aws s3api put-bucket-policy --bucket <bucket> --policy file://<file> --endpoint-url https://s3.example.test
```

**Read a Bucket's Policy**

```console
$ aws s3api get-bucket-policy --bucket <bucket> --endpoint-url https://s3.example.test
```

**Turn on Bucket Versioning**

```console
$ aws s3api put-bucket-versioning --bucket <bucket> --versioning-configuration Status=Enabled --endpoint-url https://s3.example.test
```

**List Object Versions and Delete Markers**

```console
$ aws s3api list-object-versions --bucket <bucket> --prefix <name> --endpoint-url https://s3.example.test
```

**Create a Presigned Download URL**

```console
$ aws s3 presign s3://<bucket>/<name> --expires-in 3600 --endpoint-url https://s3.example.test
```

#### Users and Policies With mc admin

**Show Server Health and Drives**

```console
$ mc admin info lab
```

**Add a User and Prompt for Keys**

```console
$ mc admin user add lab
```

**Create a Policy From a File**

```console
$ mc admin policy create lab <policy> <file>
```

**Attach a Policy to a User**

```console
$ mc admin policy attach lab <policy> --user <access-key>
```

**Show a User's Status and Policies**

```console
$ mc admin user info lab <access-key>
```

**List Users**

```console
$ mc admin user list lab
```

**List Policies**

```console
$ mc admin policy list lab
```

### Backup and Recovery

The full [Backup and Recovery manual](/docs/backup_recovery/) explains each of these.

#### Restic Backups

**Check the restic Version**

```console
$ restic version
```

**Initialize a restic Repository**

```console
$ restic init
```

**Back Up a Set of Directories**

```console
$ restic backup /etc /home /var/lib/app
```

**List Snapshots**

```console
$ restic snapshots
```

**Compare Two Snapshots**

```console
$ restic diff <snapshot-id-1> <snapshot-id-2>
```

**Restore the Latest Snapshot**

```console
$ restic restore latest --target <path>
```

#### Restic Maintenance

**Check Repository Integrity**

```console
$ restic check
```

**Apply a Retention Policy and Prune**

Warning: Permanently deletes snapshots and data outside the retention policy.

```console
$ restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
```

**Remove Stale Repository Locks**

```console
$ restic unlock
```

**List Repository Locks**

```console
$ restic list locks
```

#### Database and Volume Snapshots

**Take a Compressed Logical Backup**

```console
$ pg_dump -Fc -d <db> -f <file>
```

**Restore a Dump into an Existing Database**

Warning: Drops and recreates every object the dump contains in the target database.

```console
$ pg_restore -d <db> --clean --if-exists <file>
```

**Create a ZFS Snapshot**

```console
$ sudo zfs snapshot <dataset>@<snapshot>
```

**List LVM Logical Volumes**

```console
$ sudo lvs
```

### Moving Data

The full [Moving Data manual](/docs/moving_data/) explains each of these.

#### Check Versions and Connectivity

**Check the rsync Version**

```console
$ rsync --version
```

**Check the OpenSSH Version**

```console
$ ssh -V
```

**Check if a Remote Host Still Answers**

```console
$ ssh -o ConnectTimeout=5 user@dst.example.org echo ok
```

**Check Free Disk Space**

```console
$ df -h /srv/data
```

#### Rsync Transfers

**Copy a Directory Tree over SSH**

```console
$ rsync -avP src/ user@dst.example.org:/srv/data/
```

**Preview a Transfer with a Dry Run**

```console
$ rsync -avni src/ user@dst.example.org:/srv/data/
```

**Copy Using a Non-default SSH Port or Key**

```console
$ rsync -avP -e "ssh -p 2222 -i ~/.ssh/<key>" src/ user@dst.example.org:/srv/data/
```

**Mirror the Source and Delete Extra Files**

Warning: Deletes files at the destination that do not exist in the source.

```console
$ rsync -avP --delete src/ user@dst.example.org:/srv/data/
```

#### Rsync Performance Options

**Force a Full Checksum Comparison**

```console
$ rsync -avP --checksum src/ user@dst.example.org:/srv/data/
```

**Compress Data on a Slow Link**

```console
$ rsync -avP -z src/ user@dst.example.org:/srv/data/
```

**Limit Bandwidth during a Transfer**

```console
$ rsync -avP --bwlimit=2000 src/ user@dst.example.org:/srv/data/
```

**Set a Transfer Timeout**

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

#### SCP and SFTP

**Copy a File Preserving Timestamps and Permissions**

```console
$ scp -p <file> user@dst.example.org:/srv/data/
```

**Copy a Directory Recursively**

```console
$ scp -r src/ user@dst.example.org:/srv/data/
```

**Open an Interactive SFTP Session**

```console
$ sftp user@dst.example.org
```

#### Rclone Remotes

**Configure an rclone Remote**

```console
$ rclone config
```

**List a Remote's Contents**

```console
$ rclone ls remote:<bucket>
```

**Copy a Local Directory to a Remote**

```console
$ rclone copy <dir> remote:<bucket>/<name>
```

**Preview an rclone Sync**

```console
$ rclone sync --dry-run <dir> remote:<bucket>/<name>
```

**Verify Both Sides Match**

```console
$ rclone check <dir> remote:<bucket>/<name>
```

**Sync a Directory to an S3 Bucket**

```console
$ aws s3 sync <dir> s3://<bucket>/<name>
```

#### Checksums and Large Files

**Write a SHA-256 Checksum Manifest**

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

**Verify Files against a Checksum Manifest**

```console
$ sha256sum -c SHA256SUMS
```

**Split a File into Fixed-size Pieces**

```console
$ split -b 4G largefile.img largefile.part_
```

**Compress a Large File with All Cores**

```console
$ zstd -T0 -19 largefile.img -o largefile.img.zst
```

### Vitess

The full [Vitess manual](/docs/vitess/) explains each of these.

#### Connect and Inspect

**Check vtctld and vtgate Pods Are Running**

```console
$ kubectl -n <namespace> get pods -l 'planetscale.com/component in (vtctld,vtgate)'
```

**Connect to vtgate with the MySQL Client**

```console
$ mysql -h 127.0.0.1 -P 15306 -u <user>
```

**Get the VSchema for a Keyspace**

```console
$ vtctldclient --server <vtctld-address>:15999 GetVSchema <keyspace>
```

**Preview a VSchema Change with Dry Run**

```console
$ vtctldclient --server <vtctld-address>:15999 ApplyVSchema --vschema-file <file> --dry-run <keyspace>
```

#### MoveTables Migrations and VDiff

**Check MoveTables Workflow Status**

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> status
```

**Create a VDiff**

```console
$ vtctldclient --server <vtctld-address>:15999 vdiff --workflow <workflow-name> --target-keyspace <target-keyspace> create
```

**Show the Latest VDiff Result**

```console
$ vtctldclient --server <vtctld-address>:15999 vdiff --workflow <workflow-name> --target-keyspace <target-keyspace> show last
```

**Switch Traffic for a MoveTables Workflow**

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> switchtraffic
```

**Complete a MoveTables Workflow**

Warning: Drops the moved tables from the source keyspace and ends the workflow.

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> complete
```

#### Shards, Tablets and Backups

**Get a Shard's Primary Tablet**

```console
$ vtctldclient --server <vtctld-address>:15999 GetShard <keyspace>/<shard>
```

**List a Shard's Tablets**

```console
$ vtctldclient --server <vtctld-address>:15999 GetTablets --keyspace <keyspace> --shard <shard>
```

**Force a Planned Reparent to a New Primary**

```console
$ vtctldclient --server <vtctld-address>:15999 PlannedReparentShard <keyspace>/<shard> --new-primary <tablet-alias>
```

**Back Up a Shard**

```console
$ vtctldclient --server <vtctld-address>:15999 BackupShard <keyspace>/<shard>
```

**List a Shard's Backups**

```console
$ vtctldclient --server <vtctld-address>:15999 GetBackups <keyspace>/<shard>
```

**Restore a Tablet from Backup**

Warning: Stops MySQL on the tablet and replaces its data with the backup.

```console
$ vtctldclient --server <vtctld-address>:15999 RestoreFromBackup <tablet-alias>
```

## Streaming and Messaging

### Kafka

The full [Kafka manual](/docs/kafka/) explains each of these.

#### Broker Setup

**Start a Broker in the Foreground**

```console
$ bin/kafka-server-start.sh config/server.properties
```

**Find the Broker's Log Directory**

```console
$ grep '^log.dirs' config/server.properties
```

**Check a Broker's Advertised Listeners**

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type brokers --entity-name <broker-id> --describe --all | grep advertised.listeners
```

**Check KRaft Quorum Status**

```console
$ bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
```

**Read Broker Logs in Compose**

```console
$ docker compose logs kafka
```

#### Topics

**Create a Topic**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic <topic> --partitions 6
```

**List Topics**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

**Describe a Topic**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic <topic>
```

**Read a Topic's Configuration Overrides**

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name <topic> --describe
```

**Add Partitions to a Topic**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --alter --topic <topic> --partitions 12
```

**Delete a Topic**

Warning: Deletes the topic and all its retained data.

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --delete --topic <topic>
```

#### Producing and Consuming

**Produce Records from the Console**

```console
$ bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic <topic>
```

**Consume a Topic from the Beginning**

```console
$ bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic <topic> --group <group> --from-beginning
```

**Consume One Partition from the Earliest Offset**

```console
$ bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic <topic> --partition 0 --offset earliest
```

**Show the Earliest Retained Offset per Partition**

```console
$ bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic <topic> --time earliest
```

#### Consumer Groups

**Check a Consumer Group's Lag**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group <group>
```

**List Consumer Groups**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list
```

**Preview Resetting a Consumer Group's Offsets**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group <group> --topic <topic> --reset-offsets --to-earliest --dry-run
```

**Reset a Consumer Group's Offsets to Earliest**

Warning: Rewinds the consumer group so it reprocesses every retained record.

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group <group> --topic <topic> --reset-offsets --to-earliest --execute
```

**Check a Consumer Group's Rebalance State**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group <group> --state
```

#### ACLs, Reassignment and Capacity

**List ACLs on a Topic**

```console
$ bin/kafka-acls.sh --bootstrap-server broker-01.example.com:9094 --command-config admin.properties --list --topic <topic>
```

**Start a Partition Reassignment**

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file <file> --execute --throttle 50000000
```

**Check Reassignment Progress**

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file <file> --verify
```

**List Partitions Below Minimum In-Sync Replicas**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-min-isr-partitions
```

**Check Disk Space on the Log Directory**

```console
$ df -h <log-dir>
```

### NATS

The full [NATS manual](/docs/nats/) explains each of these.

#### Start, Check and Troubleshoot the Server

**Check the Server Version**

```console
$ nats-server --version
```

**Validate a Server Configuration File**

```console
$ nats-server -t -c <file>
```

**Start the Server in the Foreground**

```console
$ nats-server -c <file>
```

**Check Server Health**

```console
$ curl --fail http://127.0.0.1:8222/healthz
```

**Test the Connection to a Server**

```console
$ nats --server nats://127.0.0.1:4222 server check connection
```

**Generate a Bcrypt Password Hash**

```console
$ nats server passwd
```

**Find the Process Holding the Client Port**

```console
$ sudo ss -ltnp 'sport = :4222'
```

#### Publish and Subscribe

**Subscribe to a Subject**

```console
$ nats --server nats://127.0.0.1:4222 sub <subject>
```

**Publish a Message**

```console
$ nats --server nats://127.0.0.1:4222 pub <subject> <message>
```

#### Streams and Consumers

**List Streams**

```console
$ nats --server nats://127.0.0.1:4222 stream ls
```

**Inspect a Stream**

```console
$ nats --server nats://127.0.0.1:4222 stream info <stream>
```

**Create a Pull Consumer**

```console
$ nats --server nats://127.0.0.1:4222 consumer add <stream> <consumer> --pull --ack explicit --deliver all --filter <subject> --wait 30s --defaults
```

**Inspect a Consumer**

```console
$ nats --server nats://127.0.0.1:4222 consumer info <stream> <consumer>
```

**Back Up a Stream**

```console
$ nats --server nats://127.0.0.1:4222 backup stream <stream> <dir>
```

**Restore a Stream from Backup**

Warning: Overwrites the stream if one with the same name already exists on the server.

```console
$ nats --server <nats-url> backup restore stream <dir>
```

### MQTT

The full [MQTT manual](/docs/mqtt/) explains each of these.

#### Service Management

**Check the Installed Version**

```console
$ mosquitto -h | head -n 1
```

**Restart the Broker**

```console
$ sudo systemctl restart mosquitto
```

**Reload the Broker's Configuration**

```console
$ sudo systemctl reload mosquitto
```

#### Users and Access

**Add a User to the Password File**

```console
$ sudo mosquitto_passwd /etc/mosquitto/passwd <user>
```

**Confirm a User Exists in the Password File**

```console
$ sudo grep '^<user>:' /etc/mosquitto/passwd
```

#### Publish and Subscribe

**Subscribe to a Topic Over TLS**

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t '<topic-filter>' -v
```

**Monitor the Broker's $SYS Counters**

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t '$SYS/#' -v
```

**Read One Broker Counter and Exit**

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t '$SYS/broker/clients/connected' -C 1
```

**Publish a Message Over TLS**

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t <topic> -m '<message>' -q 1
```

**Publish a Retained Message**

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t <topic> -m '<message>' -r -q 1
```

#### Troubleshooting

**Read the Broker's Service Log**

```console
$ sudo journalctl -u mosquitto -n 50 --no-pager
```

**Check Which Ports the Broker Has Bound**

```console
$ sudo ss -tlnp | grep mosquitto
```

**Check the Broker's TLS Certificate**

```console
$ openssl s_client -connect broker.example.com:8883 -CAfile ca.pem -verify_hostname broker.example.com </dev/null
```

### Zenoh

The full [Zenoh manual](/docs/zenoh/) explains each of these.

#### Install and Service Management

**Check the Installed Version**

```console
$ zenohd --version
```

**Enable and Start the Router Service**

```console
$ sudo systemctl enable --now zenohd
```

**Restart the Router Deployment**

```console
$ kubectl rollout restart deployment/zenoh-router -n zenoh
```

#### Status and Logs

**Check the Router's Service Status**

```console
$ systemctl status zenohd --no-pager
```

**Check the Router Pod Is Ready**

```console
$ kubectl get pods -n zenoh -l app=zenoh-router
```

**Check the Router Container Status**

```console
$ docker compose ps
```

**Check When the Router Last Started**

```console
$ systemctl show zenohd -p ActiveEnterTimestamp
```

**Read the Router's Startup Log**

```console
$ sudo journalctl -u zenohd -n 50 --no-pager
```

#### Queries and Troubleshooting

**Query a Key Expression Over REST**

```console
$ curl -s 'http://127.0.0.1:8000/<key-expr>'
```

**Count Active Router Sessions**

```console
$ curl -s http://127.0.0.1:8000/@/local/router | jq '.[0].value.sessions | length'
```

**Confirm the TLS Listener Is Bound**

```console
$ sudo ss -tlnp 'sport = :7447'
```

**Test Whether the Service User Can Read the Router Key**

```console
$ sudo -u zenohd cat /etc/zenohd/tls/router.key > /dev/null
```

### Event-Driven Architecture

The full [Event-Driven Architecture manual](/docs/event_driven/) explains each of these.

#### Consumer Lag and Backlog

**Check Kafka Consumer Group Lag**

```console
$ kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>
```

**Check Redpanda Consumer Group Lag**

```console
$ rpk group describe <group>
```

**Show NATS JetStream Consumer Info**

```console
$ nats consumer info <stream> <consumer>
```

**Show Pulsar Topic Backlog Stats**

```console
$ pulsar-admin topics stats <topic>
```

**List RabbitMQ Queue Depths**

```console
$ rabbitmqctl list_queues name messages consumers
```

#### MQTT and Database Replication

**Subscribe to an MQTT Topic**

```console
$ mosquitto_sub -h <host> -t '<topic>' -v
```

**Publish a Test MQTT Message**

```console
$ mosquitto_pub -h <host> -t '<topic>' -m '<message>'
```

**Check Postgres Replication Slot Lag**

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained FROM pg_replication_slots;"
```

### CloudEvents

The full [CloudEvents manual](/docs/cloudevents/) explains each of these.

#### Message Inspection

**Print Kafka Message Headers**

```console
$ bin/kafka-console-consumer.sh --bootstrap-server <broker>:9092 --topic <topic> --from-beginning --max-messages 5 --formatter-property print.headers=true
```

**Show Kafka Topic Configuration**

```console
$ bin/kafka-configs.sh --bootstrap-server <broker>:9092 --entity-type topics --entity-name <topic> --describe
```

**Inspect MQTT 5 Properties and Payload**

```console
$ mosquitto_sub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -V 5 -t '<topic>' -F '%C | %P | %p'
```

**Subscribe to a NATS Subject**

```console
$ nats sub <subject>
```

### Aster

The full [Aster manual](/docs/aster/) explains each of these.

#### Install and Service Management

**Verify the Package Checksum**

```console
$ sha256sum ./aster_<version>_<arch>.deb
```

**Install the Aster Package**

```console
$ sudo apt install ./aster_<version>_<arch>.deb curl openssl
```

**Check the Agent Configuration**

```console
$ sudo -u aster /usr/bin/aster-agent --check-config /etc/aster/agent.json
```

**Start the Aster Agent Service**

```console
$ sudo systemctl start aster-agent.service
```

**Enable the Aster Agent at Boot**

```console
$ sudo systemctl enable aster-agent.service
```

#### Status and Troubleshooting

**Check Agent Readiness**

```console
$ curl --fail --silent --output /dev/null http://127.0.0.1:8182/readyz
```

**Check if the Agent Is Running**

```console
$ pgrep -fl aster-agent
```

**Check Node Status**

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> status
```

**List Node Subscriptions**

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> subscriptions
```

**Recover a Stalled Publication Journal**

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> publication-recover --journal <journal> --client-id <client-id>
```

## Observability and Analysis

### Observability

The full [Observability manual](/docs/observability/) explains each of these.

#### Loki Logs

**Check Loki Readiness**

```console
$ curl -s http://localhost:3100/ready
```

**Set the Loki Address Environment Variable**

```console
$ export LOKI_ADDR=http://127.0.0.1:3100
```

**Query Loki Logs for a Filter**

```console
$ logcli query '{job="<job>"} |= "error"' --since=1h --limit=100
```

**Follow a Loki Log Stream**

```console
$ logcli query --tail '{job="<job>"}'
```

**Check Loki Discarded Samples**

```console
$ curl -s "$LOKI_ADDR/metrics" | grep loki_discarded_samples_total
```

#### Alerting and Time Sync

**Test Prometheus Alerting Rules**

```console
$ promtool test rules <file>
```

**Test an Alertmanager Route**

```console
$ amtool config routes test --config.file=alertmanager.yml severity=page job=<job>
```

**Check Time Sync Status**

```console
$ chronyc tracking
```

### OpenTelemetry

The full [OpenTelemetry manual](/docs/opentelemetry/) explains each of these.

#### Install and Check Version

**Install the Collector Package**

```console
$ sudo dpkg -i otelcol-contrib_<version>_linux_amd64.deb
```

**Check the Collector Version**

```console
$ otelcol-contrib --version
```

**List Compiled Collector Components**

```console
$ otelcol-contrib components
```

#### Run and Inspect

**Validate a Collector Config File**

```console
$ otelcol-contrib validate --config=collector.yaml
```

**Run the Collector in the Foreground**

```console
$ otelcol-contrib --config=collector.yaml
```

**Check Collector Pod Status**

```console
$ kubectl -n observability get pods
```

**List Collector Services**

```console
$ kubectl -n observability get svc
```

**Check Collector Health**

```console
$ curl -s http://127.0.0.1:13133/
```

**View Collector Logs**

```console
$ docker compose logs otel-collector
```

#### Metrics and Troubleshooting

**Fetch Collector Internal Metrics**

```console
$ curl -s http://127.0.0.1:8888/metrics
```

**Check for Dropped or Failed Telemetry**

```console
$ curl -s http://127.0.0.1:8888/metrics | grep -E 'refused|send_failed|enqueue_failed|queue_(size|capacity)'
```

**Check if OTLP Ports Are Listening**

```console
$ sudo ss -ltnp | grep -E ':4317|:4318'
```

**Check Failed Span Exports**

```console
$ curl -s http://127.0.0.1:8888/metrics | grep otelcol_exporter_send_failed_spans
```

### Prometheus

The full [Prometheus manual](/docs/prometheus/) explains each of these.

#### Install and Connect

**Check Server Health and Version**

```console
$ curl -s http://localhost:9090/api/v1/status/buildinfo | jq '.data.version'
```

**List Prometheus Pods**

```console
$ kubectl -n monitoring get pods
```

**Port-Forward the Prometheus Service**

```console
$ kubectl -n monitoring port-forward svc/prometheus-kube-prometheus-prometheus 9090:9090
```

#### Configuration and Rules

**Validate a Prometheus Config File**

```console
$ promtool check config prometheus.yml
```

**Reload the Running Server**

```console
$ curl -X POST http://<host>:9090/-/reload
```

**Check Rule Files for Errors**

```console
$ promtool check rules <file>
```

**Run a PromQL Query**

```console
$ curl -s -G http://<host>:9090/api/v1/query --data-urlencode 'query=up{job="<job>"}' | jq
```

#### Alerts and Routing

**List Firing and Pending Alerts**

```console
$ curl -s http://<host>:9090/api/v1/alerts | jq
```

**Query Current Alerts via amtool**

```console
$ amtool alert query --alertmanager.url=http://<host>:9093
```

**List Active Silences**

```console
$ amtool silence query --alertmanager.url=http://<host>:9093
```

**Validate an Alertmanager Config**

```console
$ amtool check-config alertmanager.yml
```

**Test Which Route Matches an Alert**

```console
$ amtool config routes test --config.file=alertmanager.yml <label>=<value>
```

#### Troubleshooting

**Describe a Pending Prometheus Pod**

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=prometheus
```

**Show Why a Target Is Down**

```console
$ curl -s http://<host>:9090/api/v1/targets | jq '.data.activeTargets[] | select(.health=="down") | {scrapeUrl, lastError}'
```

### Grafana

The full [Grafana manual](/docs/grafana/) explains each of these.

#### Install and Check Health

**Install Grafana with Helm**

```console
$ helm upgrade --install grafana grafana-community/grafana --version 15.0.0 --namespace monitoring --create-namespace -f values.yaml
```

**Check Server Health**

```console
$ curl -s http://localhost:3000/api/health
```

**Read the Generated Admin Password**

```console
$ kubectl -n monitoring get secret grafana -o jsonpath='{.data.admin-password}' | base64 -d
```

#### Dashboards and Alert Rules

**List Dashboards and Folders via the API**

```console
$ curl -s -H "Authorization: Bearer <token>" http://<host>:3000/api/search
```

**Reload Provisioned Dashboards**

```console
$ curl -s -X POST -u admin:<password> http://<host>:3000/api/admin/provisioning/dashboards/reload
```

**Reload Provisioned Data Sources**

```console
$ curl -s -X POST -u admin:<password> http://<host>:3000/api/admin/provisioning/datasources/reload
```

**Export a Dashboard's JSON**

```console
$ curl -s -H "Authorization: Bearer <token>" http://<host>:3000/api/dashboards/uid/<uid> | jq '.dashboard'
```

**Import a Dashboard from JSON**

```console
$ curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d @dashboard.json http://<host>:3000/api/dashboards/db
```

**List Provisioned Alert Rules**

```console
$ curl -s -H "Authorization: Bearer <token>" http://<host>:3000/api/v1/provisioning/alert-rules | jq '.[] | {uid, title}'
```

#### Backup, Restore and Troubleshooting

**Back Up the SQLite Database**

```console
$ sudo sqlite3 /var/lib/grafana/grafana.db ".backup <backup-file>"
```

**Restore the SQLite Database from Backup**

Warning: Overwrites the live Grafana database with the backup file.

```console
$ sudo cp <backup-file> /var/lib/grafana/grafana.db
```

**Reset the Admin Password**

```console
$ sudo grafana cli admin reset-admin-password <new-password>
```

**Read Recent Grafana Logs**

```console
$ sudo journalctl -u grafana-server -n 50 --no-pager
```

**Describe a Pending Grafana Pod**

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=grafana
```

### Platform Triage

The full [Platform Triage manual](/docs/platform_triage/) explains each of these.

#### Cluster Context

**Check the Current kubectl Context**

```console
$ kubectl config current-context
```

**Show the Active Cluster and User**

```console
$ kubectl config view --minify
```

**Record a UTC Timestamp**

```console
$ date -u
```

#### Host Health

**Check Load and Uptime**

```console
$ uptime
```

**Check Memory Availability**

```console
$ free -h
```

**Check Filesystem Capacity**

```console
$ df -h
```

**Read Recent Kernel Messages**

```console
$ sudo journalctl -k --since -15min --no-pager
```

**List Failed systemd Units**

```console
$ systemctl --failed --no-pager
```

**Check Clock Sync Status**

```console
$ chronyc tracking
```

#### Processes and Ports

**List Listening TCP Sockets With Their Processes**

```console
$ sudo ss -ltnp
```

**Show the Socket on One Port**

```console
$ sudo ss -ltnp 'sport = :443'
```

**List Listening UDP Sockets**

```console
$ sudo ss -lunp
```

**Find the Process Listening on a Port With lsof**

```console
$ sudo lsof -nP -iTCP:443 -sTCP:LISTEN
```

**Show When a Process Started and Its Command Line**

```console
$ ps -o pid,ppid,user,lstart,args -p <pid>
```

**Show Which Binary a Process Runs**

```console
$ sudo readlink /proc/<pid>/exe
```

**Find Processes With Their Full Command Lines**

```console
$ pgrep -af <pattern>
```

**Show a Service's Main PID, Start Time and Unit Files**

```console
$ systemctl show -p MainPID,ActiveEnterTimestamp,FragmentPath,DropInPaths <service>
```

**List Containers With Images, Status and Ports**

```console
$ docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

**Show the Image a Container Runs and When It Started**

```console
$ docker inspect -f '{{.Image}} {{.State.StartedAt}}' <container>
```

**Show the Image ID a Tag Points At**

```console
$ docker image inspect -f '{{.Id}}' <image>:<tag>
```

**List the Image Digests Pods Really Run**

```console
$ kubectl -n <namespace> get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.containerStatuses[*].imageID}{"\n"}{end}'
```

**Test a TCP Port With Bash**

```console
$ timeout 3 bash -c '</dev/tcp/192.0.2.10/5432' && echo open || echo closed
```

**Test a TCP Port With netcat**

```console
$ nc -vz -w 3 192.0.2.10 5432
```

#### Nodes and Cluster Status

**List Node Status**

```console
$ kubectl get nodes -o wide
```

**Describe a Node's Conditions and Events**

```console
$ kubectl describe node <node>
```

**Check API Server Readiness**

```console
$ kubectl get --raw='/readyz?verbose'
```

#### Pods and Workloads

**List Pods with Nodes and Restart Counts**

```console
$ kubectl -n <namespace> get pods -o wide
```

**Describe a Pod's Scheduling and Events**

```console
$ kubectl -n <namespace> describe pod <pod>
```

**Read a Crashed Container's Previous Log**

```console
$ kubectl -n <namespace> logs <pod> -c <container> --previous --tail=100
```

**Read a Container's Current Log**

```console
$ kubectl -n <namespace> logs <pod> -c <container> --tail=100
```

**List Recent Events in a Namespace**

```console
$ kubectl events -n <namespace>
```

**List a Deployment's Rollout History**

```console
$ kubectl -n <namespace> rollout history deployment/<deployment>
```

**List Persistent Volume Claims**

```console
$ kubectl -n <namespace> get pvc
```

#### Services, DNS and Logs

**Read a Service Definition**

```console
$ kubectl -n <namespace> get service <service> -o yaml
```

**List a Service's Endpoints**

```console
$ kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service> -o wide
```

**Check the Local DNS Resolver**

```console
$ resolvectl status
```

**Query a DNS Server Directly**

```console
$ dig @<dns-server> <hostname> A
```

**Open a Diagnostic Database Session**

```console
$ psql 'service=<service-name>'
```

**Read One Service's Recent Log**

```console
$ journalctl -u <service> --since -15min --no-pager
```

### Incidents and Postmortems

The full [Incidents and Postmortems manual](/docs/incidents_postmortems/) explains each of these.

#### Postmortem Research

**Rebuild an Incident Timeline from Git History**

```console
$ TZ=UTC git log --since='<YYYY-MM-DD HH:MM> UTC' --until='<YYYY-MM-DD HH:MM> UTC' --date=iso-strict-local --format='%h %cd %an %s' -- <path>
```

**Find All SEV-1 Postmortems**

```console
$ grep -l '^severity: SEV-1' docs/incidents/postmortems/*.md
```

**List Open Postmortem Action Items**

```console
$ gh issue list --label postmortem-action --state open --limit 1000 --search "sort:created-asc" --json number,title,assignees,createdAt
```

**List Unowned Action Items**

```console
$ gh issue list --label postmortem-action --state open --limit 1000 --search "no:assignee"
```

**Search the Postmortem Archive for a Repeat Failure**

```console
$ grep -ril '<service-or-symptom>' docs/incidents/postmortems/
```

### Site Reliability Engineering

The full [Site Reliability Engineering manual](/docs/sre/) explains each of these.

#### Availability and Error Budget Calculations

**Calculate Error Budget Burn Rate**

```console
$ python3 -c 'print(f"{14.4 * 1 / 720:.3f} of the budget")'
```

**Calculate Composite Availability in Parallel**

```console
$ python3 -c 'print(f"{1 - (1 - 0.99) ** 2:.4f}")'
```

**Calculate Availability from MTBF and MTTR**

```console
$ python3 -c 'print(f"{720 / (720 + 2):.5f}")'
```

**Estimate the Availability Ceiling from Dependencies**

```console
$ python3 -c 'print(f"{0.9995 ** 10:.4%}")'
```

### Jaeger

The full [Jaeger manual](/docs/jaeger/) explains each of these.

#### Install with Helm

**Add the Jaeger Helm Repository**

```console
$ helm repo add jaegertracing https://jaegertracing.github.io/helm-charts
```

**Update Helm Repositories**

```console
$ helm repo update
```

**Install or Upgrade Jaeger with Helm**

```console
$ helm upgrade --install jaeger jaegertracing/jaeger --version <chart-version> --namespace <namespace> --create-namespace -f values.yaml
```

#### Run and Connect

**Start Jaeger with Docker Compose**

```console
$ docker compose up -d
```

**Check Docker Compose Status**

```console
$ docker compose ps
```

**List Jaeger Pods**

```console
$ kubectl -n <namespace> get pods -l app.kubernetes.io/name=jaeger
```

**Port Forward the Jaeger UI**

```console
$ kubectl -n <namespace> port-forward svc/jaeger 16686:16686
```

**Check Jaeger Health Status**

```console
$ curl -s http://localhost:13133/status
```

**Check the Jaeger UI Responds**

```console
$ curl --fail http://localhost:16686/
```

#### Logs and Troubleshooting

**Check Spans Received by the Collector**

```console
$ curl -s http://localhost:8888/metrics | grep otelcol_receiver_accepted_spans
```

**Read Jaeger Container Logs**

```console
$ docker logs jaeger 2>&1 | head -5
```

**Read Logs from the Previous Pod**

```console
$ kubectl -n <namespace> logs -l app.kubernetes.io/name=jaeger --previous --tail=50
```

**Describe the Jaeger Pod**

```console
$ kubectl -n <namespace> describe pod -l app.kubernetes.io/name=jaeger
```

### Tracing at the Edge

The full [Tracing at the Edge manual](/docs/tracing_edge/) explains each of these.

#### Collector Configuration and Metrics

**Validate a Collector Configuration**

```console
$ docker run --rm --tmpfs /var/lib/otelcol/queue -v "$PWD/collector.yaml:/c.yaml:ro" otel/opentelemetry-collector-contrib:0.167.0 validate --config=/c.yaml
```

**Install a Site Collector with Helm**

```console
$ helm upgrade --install site-collector open-telemetry/opentelemetry-collector --version <chart-version> --namespace <namespace> --create-namespace -f values-site.yaml
```

**Check Tail Sampling Decision Counters**

```console
$ curl -s http://127.0.0.1:18888/metrics | grep otelcol_processor_tail_sampling_count_traces_sampled
```

**Check the Exporter Queue Size Metric**

```console
$ curl -s http://127.0.0.1:18888/metrics | grep 'otelcol_exporter_queue_size.*<exporter>'
```

### Fluent Bit

The full [Fluent Bit manual](/docs/fluent_bit/) explains each of these.

#### Install and Upgrade with Helm

**Add the Fluent Helm Repository**

```console
$ helm repo add fluent https://fluent.github.io/helm-charts/
```

**Update the Fluent Helm Repository**

```console
$ helm repo update fluent
```

**Install or Upgrade Fluent Bit with Helm**

```console
$ helm upgrade --install fluent-bit-collector fluent/fluent-bit-collector --version <chart-version> -n <namespace> --create-namespace -f values.yaml
```

**Validate a Fluent Bit Configuration**

```console
$ fluent-bit --dry-run -c fluent-bit.yaml
```

**Save Current Helm Values before an Upgrade**

```console
$ helm get values fluent-bit-collector -n <namespace> -o yaml > values-known-good.yaml
```

#### Pods and Status

**Check the Fluent Bit DaemonSet**

```console
$ kubectl get daemonset -n <namespace> fluent-bit-collector
```

**List Fluent Bit Pods**

```console
$ kubectl get pods -n <namespace> -o wide
```

**Read Fluent Bit Pod Logs**

```console
$ kubectl logs -n <namespace> daemonset/fluent-bit-collector --tail=20
```

**Check Fluent Bit Health**

```console
$ curl -s http://127.0.0.1:2020/api/v1/health
```

**Port Forward to the Monitoring Port**

```console
$ kubectl port-forward -n <namespace> pod/<pod-name> 2020:2020
```

#### Metrics, Rollback and Troubleshooting

**Read Fluent Bit Metrics**

```console
$ curl -s http://127.0.0.1:2020/api/v1/metrics | python3 -m json.tool
```

**Check Fluent Bit Storage Usage**

```console
$ curl -s http://127.0.0.1:2020/api/v1/storage | python3 -m json.tool
```

**Roll Back a Fluent Bit Release**

```console
$ helm rollback fluent-bit-collector -n <namespace>
```

**Check Why a Pod Container Terminated**

```console
$ kubectl get pod -n <namespace> <pod-name> -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'
```

**Read Logs from the Previous Container**

```console
$ kubectl logs -n <namespace> <pod-name> --previous
```

## The Other Volumes

- [Volume 1: Clusters, Containers and Networks](/docs/command_bible_volume_1/): Start Here; Orchestration and Management; Runtime; Networking.
- [Volume 2: Machines, Provisioning and Identity](/docs/command_bible_volume_2/): Hardware; Provisioning; Identity and Access.
- [Volume 3: Security, Delivery and Cloud](/docs/command_bible_volume_3/): Policy and Scanning; App Definition and Delivery; Cloud Providers.
- [Volume 5: Languages, the Shell and Practice](/docs/command_bible_volume_5/): Languages and Scripting; Linux and the Shell; Engineering Practice; AI and Agents.

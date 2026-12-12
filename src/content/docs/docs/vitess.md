---
title: "Vitess Field Manual"
description: "Scale MySQL horizontally with Vitess: keyspaces, shards and VSchema, vtgate and vttablet, the topology service, resharding with MoveTables and Reshard, and backup and restore."
sidebar:
  label: "Vitess"
  order: 69
---

Download the [Vitess PDF](/field-manuals/vitess.pdf) for offline use, the [EPUB](/field-manuals/epub/vitess.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#vitess-field-manual).

## About This Manual

This manual covers Vitess as a way to scale a MySQL-compatible workload beyond what one server can hold: keyspaces and shards, the VSchema that tells Vitess how to route a query, the vtgate and vttablet components a query passes through, the topology service that holds cluster metadata, resharding with the MoveTables and Reshard workflows, and backup and restore. It leaves out MySQL administration itself and general database operating principles, which belong to [the Databases manual](/docs/databases/), and the 3-2-1 rule, recovery objectives and restore drills, which belong to [the Backup and Recovery manual](/docs/backup_recovery/). It is for an engineer who already runs MySQL and needs to split a growing database across many servers without rewriting the application's queries from scratch. Read [the Kubernetes manual](/docs/kubernetes/) first; the topology service section assumes [the etcd manual](/docs/etcd/) for what a quorum and a watch are.

It was written against **Vitess v24.0.6**, released 2026-12-02, the newest patch in the current v24.0 line; the v23.0 line also still receives patches (v23.0.9, also released 2026-12-02). Vitess supports the core features of MySQL 8.0.x and 8.4.x, and vtgate advertises itself as MySQL 8.4 by default; v24.0 is the last release line that supports MySQL 8.0, and the next major line drops it in favor of the MySQL release that follows 8.4. The Kubernetes examples use the **vitess-operator**, maintained at `planetscale/vitess-operator`, version v2.17.2 (released 2026-12-02). Vitess is a **graduated** project of the Cloud Native Computing Foundation (CNCF): accepted in 2018 at the Incubating level and moved to Graduated on 2019-11-05, per the CNCF project page. Every command and field was checked against the official Vitess documentation and the `vitessio/vitess` repository on 2026-12-12.

## What It Is

A single MySQL server can only take so many writes and hold so much data before it runs out of CPU, memory or disk, and splitting a database by hand, picking which rows go on which server and teaching every application query about that split, is its own ongoing project. Vitess does that splitting for you and hides it behind a proxy that speaks the ordinary MySQL protocol, so most queries do not change.

A **keyspace** is Vitess's logical database: the name an application connects to, playing the role a plain MySQL database name would. An **unsharded** keyspace maps directly onto one set of MySQL servers, with a single shard conventionally named `0`. A **sharded** keyspace splits its rows across several **shards**, each shard a keyrange-based partition of the data, each backed by its own primary MySQL server and replicas. Which shard a row belongs to is not arbitrary: it follows from the **VSchema**, a JSON document you write that marks a keyspace sharded or unsharded and, for a sharded table, names a **vindex**, a function that maps a column's value to a shard. Every sharded table needs exactly one **primary vindex**, which must map each value to one shard unambiguously; additional vindexes can speed up lookups by other columns without deciding placement.

A concrete example: a keyspace `customer` shards its `orders` table by hashing `customer_id` with a hash vindex. An `INSERT` naming a `customer_id` routes to exactly one shard, the one the hash points to. A `SELECT ... WHERE customer_id = ?` routes the same way and touches one shard. A `SELECT` with no filter on `customer_id` has nowhere single to route to, so Vitess scatters it to every shard and merges the results, which costs more and is worth noticing when a query plan looks slow.

Two server processes carry every query. **vtgate** is a stateless proxy between the application and the shards: it speaks the MySQL wire protocol, so most clients need no special driver, and it is what reads the VSchema to route each query. **vttablet** sits in front of one actual `mysqld` process, one vttablet per MySQL instance, and both fronts and can control that server, including its replication state. Two more processes manage the fleet rather than individual queries. **vtctld** is the administrative server, reachable by gRPC, and **vtctldclient** is the command-line tool that talks to it; nearly every administrative task in this manual is a `vtctldclient` subcommand. **vtorc**, forked from the Orchestrator project, watches replication and runs an automatic failover (a `PlannedReparentShard` or an `EmergencyReparentShard`, covered in [Automatic Failover With vtorc](#automatic-failover-with-vtorc)) when a shard's primary dies or stops answering health checks, honoring whatever durability policy you configured for that keyspace.

All of this metadata, which keyspaces and shards exist, which tablet is the current primary, the VSchema itself, lives in the **topology service**: a pluggable, distributed lock manager and key-value store, backed by etcd, ZooKeeper or Consul. [The etcd manual](/docs/etcd/) covers the quorum and watch mechanics of the most common backend in depth; this manual treats the topology service as metadata storage Vitess owns and the operator provisions for you.

## Deploy Vitess

Vitess's officially maintained path onto Kubernetes is the **vitess-operator**, an operator maintained by PlanetScale that manages a custom `VitessCluster` resource, not a Helm chart: Vitess shipped a Helm chart through version 6, marked it deprecated at version 7.0, and removed it from the repository in 2021. Nothing published under the `vitessio` or `planetscale` names on Artifact Hub replaces it today; the only listings there are unaffiliated community packages, so this manual does not use Helm. Docker Compose does not apply either, but not because Vitess cannot run that way: the project maintained an official `examples/compose` tree, removed it from the repository in February 2026, and reintroduced it on the unreleased `main` branch in April 2026, a reintroduction that was never carried back into the v24.0 release line this manual targets (the v23.0 line, which branched before the February removal, still has its own older copy). A reader on the current stable release has no supported Compose path to run; the operator is the one method this manual covers.

### On Kubernetes With Manifests

The operator is installed from one bundled manifest and configured through a `VitessCluster` custom resource, both of which this manual applies rather than reconstructs by hand. Confirm the Kubernetes cluster version you are installing against is one the Vitess Operator Compatibility Matrix in the project's documentation lists for v2.17.

Install the operator, its CRDs and its RBAC from the matching release tag:

```console
$ kubectl create namespace example
```

```console
$ kubectl apply -n example -f https://raw.githubusercontent.com/vitessio/vitess/release-24.0/examples/operator/operator.yaml
```

Confirm the operator pod is running before creating a cluster:

```console
$ kubectl -n example get pods -l app=vitess-operator
```

Save this as `vitesscluster.yaml`, a trimmed version of the project's own `101_initial_cluster.yaml` with one cell, one unsharded keyspace named `commerce`, and images pinned to the version this manual targets. It needs the `example-cluster-config` Secret the full example ships, holding the initial database users and init script:

```yaml
apiVersion: planetscale.com/v2
kind: VitessCluster
metadata:
  name: example
  namespace: example
spec:
  images:
    vtctld: vitess/lite:v24.0.6
    vtadmin: vitess/vtadmin:v24.0.6
    vtgate: vitess/lite:v24.0.6
    vttablet: vitess/lite:v24.0.6
    vtbackup: vitess/lite:v24.0.6
    vtorc: vitess/lite:v24.0.6
    mysqld:
      mysql80Compatible: vitess/lite:v24.0.6
  cells:
    - name: zone1
      gateway:
        replicas: 1
        resources:
          requests:
            cpu: 100m
            memory: 256Mi
          limits:
            memory: 256Mi
  vitessDashboard:
    cells: ["zone1"]
    replicas: 1
    resources:
      requests:
        cpu: 100m
        memory: 128Mi
      limits:
        memory: 128Mi
  keyspaces:
    - name: commerce
      durabilityPolicy: none
      turndownPolicy: Immediate
      partitionings:
        - equal:
            parts: 1
            shardTemplate:
              databaseInitScriptSecret:
                name: example-cluster-config
                key: init_db.sql
              tabletPools:
                - cell: zone1
                  type: replica
                  replicas: 2
                  vttablet:
                    extraFlags:
                      db-charset: utf8mb4
                  mysqld:
                    resources:
                      requests:
                        cpu: 100m
                        memory: 512Mi
                      limits:
                        memory: 1024Mi
                  dataVolumeClaimTemplate:
                    accessModes: ["ReadWriteOnce"]
                    resources:
                      requests:
                        storage: 10Gi
  updateStrategy:
    type: Immediate
```

The operator's own CRDs include `etcdlockservers.planetscale.com`; it provisions and runs the topology service's etcd cluster itself from this one `VitessCluster` resource, so there is no separate topology service to stand up for this install path.

Apply the cluster, after creating the `example-cluster-config` Secret the project's full example file defines (the database users and init SQL script; copy it from `101_initial_cluster.yaml` rather than inventing your own, so the bootstrap grants match what Vitess expects):

```console
$ kubectl apply -n example -f vitesscluster.yaml
```

Watch the keyspace's tablets and the dashboard come up; this can take several minutes on the first run:

```console
$ kubectl -n example get pods
```

Once vtctld is reachable, apply the keyspace's schema and VSchema, the two files the project's `create_commerce_schema.sql` and `vschema_commerce_initial.json` provide:

```console
$ vtctldclient --server <vtctld-address>:15999 ApplySchema --sql-file create_commerce_schema.sql commerce
```

```console
$ vtctldclient --server <vtctld-address>:15999 ApplyVSchema --vschema-file vschema_commerce_initial.json commerce
```

Confirm the keyspace is reachable through vtgate with an ordinary MySQL client pointed at vtgate's Service and port.

Before using this as more than a lab, add TLS to vtgate and the vtctld dashboard with [the TLS and Certificates manual](/docs/tls_certificates/), move database credentials out of a plain Secret manifest with [the Secrets manual](/docs/secrets/), and raise `replicas` and `dataVolumeClaimTemplate` storage from the lab's small defaults to match your real write volume and retention.

## Work With Keyspaces, Shards and VSchema

Every keyspace needs a VSchema before it can serve a sharded query, even an unsharded one; the unsharded case has no vindexes to define, nothing more. Read the currently applied VSchema for a keyspace:

```console
$ vtctldclient --server <vtctld-address>:15999 GetVSchema commerce
```

A sharded keyspace's VSchema names its tables and, for each one, a primary vindex. Apply a change the same way you applied the initial one, with `--vschema-file` pointing at the updated document, or with `--sql` for a single ALTER-style VSchema statement such as adding a vindex to one table. Changes a VSchema accepts are routing changes, not data moves: adding a vindex changes how new queries are routed, it does not relocate rows that already exist, which is what resharding does.

## Reshard With MoveTables and Reshard

Moving data between keyspaces or between shards is a **VReplication** workflow, run and tracked through `vtctldclient`. Two commands cover the two situations you meet: **MoveTables** moves one or more tables from one keyspace into another without changing shard boundaries, the way you would split a table out of a shared keyspace into its own; **Reshard** changes the number of shards within one keyspace, the way you would split a keyspace that outgrew its current shard count.

Start a MoveTables workflow that copies tables into a target keyspace:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> create --source-keyspace <source-keyspace> --tables <table1>,<table2>
```

Check the workflow's copy and replication lag before cutting over:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> status
```

Cut traffic over once the target is caught up:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> switchtraffic
```

Finish the workflow and drop the source copies once you have confirmed the target is correct:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> complete
```

`reversetraffic` undoes a `switchtraffic` if something looks wrong immediately after cutover, and `cancel` abandons the workflow instead of completing it; neither is available once `complete` has run.

Reshard a keyspace into a new set of shards the same way, naming the shards being split from and the shards being created:

```console
$ vtctldclient --server <vtctld-address>:15999 reshard --workflow <workflow-name> --target-keyspace <keyspace> create --source-shards "0" --target-shards "-80,80-" --cells zone1 --tablet-types replica
```

`--on-ddl` controls what happens to a schema change made on the source mid-copy (the default, `IGNORE`, drops it; `STOP` pauses the workflow instead) and `--auto-start`, true by default, begins copying immediately rather than waiting for a separate start command. Read `status` the same way as a MoveTables workflow before switching traffic, and keep the old shards around, in a read-only state, until you are confident in the new ones; deleting a shard is not part of either workflow and is a separate, deliberate step.

## Automatic Failover With vtorc

vtorc watches every shard's replication topology continuously and repairs the recovery scenarios it recognizes without a human invoking a command. The scenarios that matter most in daily operation:

| Scenario | What vtorc Does |
| --- | --- |
| `ClusterHasNoPrimary` | No primary is elected for a shard; vtorc runs `PlannedReparentShard` to elect one. |
| `DeadPrimary` | The primary is unreachable; vtorc runs `EmergencyReparentShard`, which can lose the most recent unreplicated writes. |
| `IncapacitatedPrimary` | The primary is reachable but failing health checks; vtorc tries `PlannedReparentShard` first, falling back to `EmergencyReparentShard`. |
| `StaleTopoPrimary` | The topology service still names a tablet primary after a newer primary was elected elsewhere; vtorc demotes the stale one to a read-only replica. |

Every automatic failover vtorc performs honors the keyspace's configured **durability policy**, which decides how many replicas must have a write before vtorc is allowed to treat the primary as replaceable without losing it. A durability policy of `none`, used in the lab example above, accepts data loss on an emergency failover in exchange for simplicity; choose a stricter policy once a keyspace holds data you cannot afford to lose, and test a `DeadPrimary` failover on a disposable cluster before trusting it on one that matters.

## Back Up and Restore a Tablet

A **backup engine** decides how vttablet captures a backup, set with `--backup-engine-implementation`. The documented values are `builtin`, the default, which stops MySQL and copies its data files directly, and `xtrabackup`, which uses Percona's XtraBackup to take an online backup without stopping the server, the choice the project recommends once a workload cannot tolerate `builtin`'s pause. A newer `mysqlshell` engine takes a logical, table-by-table backup instead of copying files, and needs its own direct storage access configuration rather than going through the same upload path as the other two; treat it as experimental until you have tested a restore from it.

A **backup storage implementation**, set with `--backup-storage-implementation`, decides where the backup lands: `file` for shared storage such as NFS, `gcs` for Google Cloud Storage, `s3` for Amazon S3, or `ceph` for a Ceph Object Gateway endpoint speaking the S3 API, the same endpoint [the Rook manual](/docs/rook/) can provide. There is no separate Azure implementation as of this release; a site that needs Azure Blob Storage goes through its S3-compatible gateway or a different storage path entirely, not a dedicated flag value.

Take a backup of one tablet from vtctldclient:

```console
$ vtctldclient --server <vtctld-address>:15999 BackupShard <keyspace>/<shard>
```

List the backups a keyspace and shard currently has:

```console
$ vtctldclient --server <vtctld-address>:15999 GetBackups <keyspace>/<shard>
```

Restoring is not a separate restore command you run against a live tablet; it happens when a new or replacement vttablet starts with no existing MySQL data and an `init_db_name_override`-style bootstrap pointed at the keyspace and shard, and it automatically restores from the most recent eligible backup using whatever engine created that backup. A tablet restored from a `mysqlshell` backup drops every existing database on the host before the restore loads its data, so point that engine's backups only at a clean replacement, never at a host you intend to keep anything else on. [The Backup and Recovery manual](/docs/backup_recovery/) covers setting a recovery point objective and recovery time objective before you decide which engine and storage combination to standardize on; test a real restore on a disposable tablet before trusting a backup you have never restored.

## Upgrade a Cluster

Upgrading a vitess-operator-managed cluster means changing two things that can move independently: the operator's own version, and the `images` block in the `VitessCluster` resource that names the Vitess image tags its daemons run. Each vitess-operator minor release tracks one Vitess major release and follows that release's own one-year lifecycle, so an operator far behind the cluster's Vitess version is itself a sign the cluster is overdue for attention. Confirm the Kubernetes Operator Compatibility Matrix in the project's documentation before upgrading either one, since a given operator version only supports a bounded range of Vitess and Kubernetes versions.

Apply the new operator manifest first, from the release tag you are moving to, and confirm its pod is healthy before touching the cluster's images:

```console
$ kubectl apply -n example -f https://raw.githubusercontent.com/vitessio/vitess/<new-release-branch>/examples/operator/operator.yaml
```

For an ordinary patch upgrade within the same MySQL version, update every image tag in `vitesscluster.yaml` to the new release and reapply it; the operator rolls the change out tablet pool by tablet pool. A MySQL major version bump, such as the 8.0-to-8.4 change the v23.0.0 release shipped, needs one extra step either side of the image change: add `innodb_fast_shutdown=0` to the `mysqld` extra configuration and apply it, wait for every pod to report healthy, then change the image tags and remove the setting again on a second apply. That setting forces MySQL to finish a slow, complete shutdown instead of a fast one, which matters because the two MySQL versions store InnoDB's internal state differently on disk; skipping the slow shutdown risks a tablet that cannot start cleanly on the new version. v24.0.6 already runs on MySQL 8.4, so a fresh install in this manual needs none of this; keep the procedure for the next major MySQL bump the project ships.

## Secure vtgate and vttablet Access

Vitess does not let a client use ordinary MySQL `GRANT` statements against vtgate the way it would against plain MySQL: vtgate holds its own authentication, and vttablet connects to the real `mysqld` through a small fixed pool of internal MySQL users, so authorization has to be expressed in Vitess's own configuration instead.

The simplest mechanism is **static authentication**: a JSON file, one entry per username, each holding a password hash (`MysqlNativePassword` or `CachingSha2Password`) rather than a plaintext password, loaded with `--mysql_auth_server_impl=static` and `--mysql_auth_server_static_file`. The lab cluster earlier in this manual already uses this mechanism through the `users.json` key in `example-cluster-config`. Each username maps to a `UserData` string, and that string, not the username, is what vttablet's access control checks against, which lets several usernames share one authorization identity with different credentials. Vitess supports the modern `caching_sha2_password` hash, but only completes its full authentication handshake over TLS, so pair static authentication with TLS on vtgate's MySQL listener before using it as more than a lab convenience; [the TLS and Certificates manual](/docs/tls_certificates/) covers issuing that certificate.

Reload a changed static authentication file without restarting vtgate, since the static auth server polls the file on an interval you configure with `--mysql_auth_static_reload_interval`. Store the file itself as a Secret rather than in a plain ConfigMap, following [the Secrets manual](/docs/secrets/), since it holds password hashes even though it holds no plaintext passwords.

## When It Breaks

### A Query Fails With "no vindex found" or Scatters Unexpectedly

Symptom: vtgate rejects an insert with a vindex-related error, or a query that should hit one shard touches every shard instead. Cause: the VSchema either has no primary vindex for the table, or the query filters on a column the vindex does not cover. Read the applied VSchema for the table in question:

```console
$ vtctldclient --server <vtctld-address>:15999 GetVSchema <keyspace>
```

Add the missing vindex, or rewrite the query to filter on a column the vindex covers, keeping in mind that a vindex change routes future queries differently but does not move any existing row.

### A Shard Has No Primary

Symptom: writes to one shard fail, and `vtctldclient GetShard` shows no current primary. Cause: the primary died or was partitioned and vtorc has not yet, or could not, complete a reparent. Check vtorc's own view of the shard's replication graph and its last recovery attempt, and confirm the shard's durability policy did not block an automatic failover that needed more replicas caught up than were available. Run a manual reparent if vtorc has not acted and you have confirmed which replica is safe to promote:

```console
$ vtctldclient --server <vtctld-address>:15999 PlannedReparentShard <keyspace>/<shard> --new-primary <tablet-alias>
```

Only reach for `EmergencyReparentShard` instead when the current primary is confirmed dead, since it can discard the most recent writes that never replicated.

### MoveTables or Reshard Never Finishes Copying

Symptom: a workflow's `status` keeps showing a copy phase well past the time the data size would suggest. Likely causes, in order: the source keyspace is still taking heavy write traffic the copy cannot catch up to, a long-running transaction on the source is holding back the replication stream, or an `--on-ddl` setting of `STOP` paused the workflow on a schema change nobody noticed. Read the workflow's detailed status for its current phase and any error, and check the source for long-running transactions before assuming the workflow itself is broken.

### A Restored Tablet Comes Up With the Wrong Data

Symptom: a tablet restored from backup serves data from before an expected point, or from the wrong keyspace and shard entirely. Likely causes: the restore picked an older backup than you expected because a newer one failed silently, or the tablet's keyspace and shard bootstrap parameters pointed at the wrong shard. Confirm which backup a restore actually used and whether it completed successfully:

```console
$ vtctldclient --server <vtctld-address>:15999 GetBackups <keyspace>/<shard>
```

Fix the bootstrap parameters, or take a fresh verified backup before relying on restore again if the expected one is missing or incomplete.

### Static Authentication Rejects a Known-Good Password

Symptom: a client gets `Access denied` from vtgate despite using the password you just set. Likely causes, in order: the static auth file was edited but has not been reloaded yet, the password was hashed with the wrong algorithm for what the client sends, or the client is using `caching_sha2_password` without TLS, which Vitess cannot complete. Confirm vtgate has picked up the latest file:

```console
$ kubectl -n example logs <vtgate-pod> | grep -i "auth server static"
```

Wait out the reload interval or restart vtgate if the file changed outside of a hot reload, regenerate the hash with the algorithm the client actually uses, or add TLS to the connection before relying on `caching_sha2_password`.

## Choosing Vitess

Vitess earns its operational cost once a single MySQL primary cannot take the write volume or hold the data size a workload needs, or once a schema migration on a huge single table has become too slow or too risky to run directly. It is a poor fit for a workload that fits comfortably on one well-sized server today: the keyspace, VSchema and topology service concepts in this manual are overhead a team pays whether or not it ever needs more than one shard. [The Databases manual](/docs/databases/) covers scaling a single PostgreSQL server further with read replicas and connection pooling before you reach for horizontal sharding on any engine.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the operator | `kubectl apply -n example -f operator.yaml` |
| Apply a VitessCluster | `kubectl apply -n example -f vitesscluster.yaml` |
| Read current VSchema | `vtctldclient --server <addr>:15999 GetVSchema <keyspace>` |
| Apply a VSchema | `vtctldclient --server <addr>:15999 ApplyVSchema --vschema-file <file> <keyspace>` |
| Apply a schema change | `vtctldclient --server <addr>:15999 ApplySchema --sql-file <file> <keyspace>` |
| Start a MoveTables workflow | `vtctldclient --server <addr>:15999 MoveTables --workflow <name> --target-keyspace <ks> create --source-keyspace <ks> --tables <t1>,<t2>` |
| Check a workflow's status | `vtctldclient --server <addr>:15999 MoveTables --workflow <name> --target-keyspace <ks> status` |
| Cut traffic over | `vtctldclient --server <addr>:15999 MoveTables --workflow <name> --target-keyspace <ks> switchtraffic` |
| Reshard a keyspace | `vtctldclient --server <addr>:15999 reshard --workflow <name> --target-keyspace <ks> create --source-shards <shards> --target-shards <shards>` |
| Back up a shard | `vtctldclient --server <addr>:15999 BackupShard <keyspace>/<shard>` |
| List backups | `vtctldclient --server <addr>:15999 GetBackups <keyspace>/<shard>` |
| Manual planned failover | `vtctldclient --server <addr>:15999 PlannedReparentShard <keyspace>/<shard> --new-primary <tablet-alias>` |

| Component | Role |
| --- | --- |
| vtgate | Stateless MySQL-protocol proxy; routes queries by VSchema; holds static auth config |
| vttablet | Fronts and can control one `mysqld` process; enforces ACLs by `UserData` |
| vtctld / vtctldclient | Administrative server and its CLI |
| vtorc | Automatic primary failover, honoring durability policy |
| Topology service | etcd, ZooKeeper or Consul; holds keyspace, shard, tablet and VSchema metadata |

## Sources

- [Vitess releases page](https://vitess.io/docs/releases/): the version and end-of-life matrix for every supported line.
- [Vitess releases on GitHub](https://github.com/vitessio/vitess/releases): exact v24.0.6 and v23.0.9 release dates.
- [CNCF project page for Vitess](https://www.cncf.io/projects/vitess/): acceptance and graduation dates.
- [Get started with the Vitess Operator](https://vitess.io/docs/get-started/operator/): the official operator install path this manual follows.
- [vitess-operator repository](https://github.com/planetscale/vitess-operator): operator releases and the Kubernetes compatibility matrix.
- [VSchema concepts](https://vitess.io/docs/concepts/vschema/): sharded versus unsharded keyspaces and vindexes.
- [`vtctldclient MoveTables` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_movetables/) and [`vtctldclient reshard create` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_reshard/vtctldclient_reshard_create/): the exact subcommands and flags for each workflow.
- [`vtctldclient ApplySchema` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_applyschema/) and [`vtctldclient ApplyVSchema` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_applyvschema/): exact flags for schema and VSchema changes.
- [VTOrc configuration guide](https://vitess.io/docs/user-guides/configuration-basic/vtorc/): the recovery scenarios and durability policy behavior.
- [Backup and restore overview](https://vitess.io/docs/user-guides/operating-vitess/backup-and-restore/overview/): backup engines and storage implementations.
- [File based authentication](https://vitess.io/docs/user-guides/configuration-advanced/static-auth/): static auth file format, hashing and reload behavior.
- [Announcing Vitess 23.0.0](https://vitess.io/blog/2025-11-04-announcing-vitess-23/): the MySQL 8.0-to-8.4 upgrade procedure and the `innodb_fast_shutdown` step.
- [`vitessio/vitess` repository, `examples/operator` and `examples/local`](https://github.com/vitessio/vitess/tree/release-24.0/examples): the official example manifests and scripts this manual builds on.

---
title: "Vitess Field Manual"
description: "Scale MySQL horizontally with Vitess: keyspaces, shards and VSchema, vtgate and vttablet, the topology service, resharding with MoveTables and Reshard, and backup and restore."
sidebar:
  label: "Vitess"
  order: 90
---

Download the [Vitess PDF](/field-manuals/vitess.pdf) for offline use, the [EPUB](/field-manuals/epub/vitess.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#vitess-field-manual).

## About This Manual

This manual covers Vitess as a way to scale a MySQL-compatible workload beyond what one server can hold: keyspaces and shards, the VSchema that tells Vitess how to route a query, the vtgate and vttablet components a query passes through, the topology service that holds cluster metadata, moving data with the MoveTables and Reshard workflows, automatic failover, backup and restore, upgrades and client authentication. It leaves out MySQL administration itself. General database operation (transactions, replication, connection pooling) is in [the Databases manual](/docs/databases/), which uses PostgreSQL as its worked example, and the 3-2-1 rule, recovery objectives and restore drills are in [the Backup and Recovery manual](/docs/backup_recovery/). It is for an engineer who already runs MySQL and needs to split a growing database across many servers without rewriting the application's queries. Read [the Kubernetes manual](/docs/kubernetes/) first, and [the etcd manual](/docs/etcd/) for what a quorum and a watch are. If you are new to Vitess, read [What It Is](#what-it-is) and then [Deploy Vitess](#deploy-vitess). If a cluster is already failing, go to [When It Breaks](#when-it-breaks).

It was written against **Vitess v24.0.6**, released 2026-12-02, the newest patch in the current v24.0 line; the v23.0 line also still receives patches (v23.0.9, also released 2026-12-02). Vitess supports the core features of MySQL 8.0.x and 8.4.x, and vtgate advertises itself as MySQL 8.4 by default. v24.0 is the last release line that supports MySQL 8.0; the project plans to replace 8.0 support with the next MySQL long-term release after 8.4. The Kubernetes examples use the **vitess-operator**, maintained at `planetscale/vitess-operator`, version v2.17.2 (released 2026-12-02). Vitess is a **graduated** project of the Cloud Native Computing Foundation (CNCF): accepted in 2018 at the Incubating level and moved to Graduated on 2019-11-05, per the CNCF project page. Every command and field was checked against the official Vitess documentation and the `vitessio/vitess` and `planetscale/vitess-operator` repositories on 2026-12-12.

## What It Is

One MySQL server can take only so many writes and hold only so much data before it runs out of CPU, memory or disk. You can split the data across servers by hand, but then you must decide which rows go on which server and teach every application query about that split. Vitess does the splitting for you. It hides the split behind a proxy that speaks the ordinary MySQL protocol, so most queries do not change.

### Keyspaces, Shards and the VSchema

A **keyspace** is the logical database in Vitess. The application connects to it by name, the same way it would use a plain MySQL database name. An **unsharded** keyspace keeps all its rows on one set of MySQL servers. A **sharded** keyspace splits its rows across several **shards**. Each shard holds part of the rows and has its own primary MySQL server and replicas.

Vitess decides where a row goes by computing a **keyspace ID** for it, a short binary value derived from one column. Each shard owns a range of keyspace IDs, and the shard name is that range written in hexadecimal. For example, with two shards, `-80` holds every keyspace ID below `0x80` and `80-` holds every ID from `0x80` up. A shard named `-` (or `0` in the project's local examples) owns the whole range, which is what an unsharded keyspace has.

The **VSchema** (Vitess schema) is a JSON document you write for each keyspace. It says whether the keyspace is sharded and, for each sharded table, names a **vindex**: the function that turns a column's value into a keyspace ID. Every sharded table needs exactly one **primary vindex**, which must map each value to exactly one keyspace ID. Additional vindexes can speed up lookups by other columns, but they do not decide where a row lives.

Here is a concrete example. A keyspace `customer` shards its `orders` table by hashing `customer_id` with a hash vindex. An `INSERT` that names a `customer_id` goes to exactly one shard, the one whose range contains the hash. A `SELECT ... WHERE customer_id = ?` goes to that same single shard. A `SELECT` with no filter on `customer_id` has no single shard to go to, so Vitess sends it to every shard and merges the results. This is called a **scatter** query. It costs more, so check for it when a query is slow.

### The Processes a Query Passes Through

Two server processes carry every query:

- **vtgate** is a stateless proxy between the application and the shards. It speaks the MySQL wire protocol, so most clients need no special driver. It reads the VSchema to decide where each query goes.
- **vttablet** runs beside one `mysqld` process, one vttablet per MySQL instance. It passes queries to that server and controls it, including its replication. A vttablet and its `mysqld` together are called a **tablet**.

Each tablet has a **tablet type**: `primary` (accepts writes), `replica` (a copy that can be promoted to primary) or `rdonly` (a read-only copy for batch work and backups). Each tablet also has a **tablet alias**, the name of its cell plus a number, such as `zone1-0000000100`. A **cell** is a group of servers that fail together, usually one data center or one availability zone.

Two more processes manage the whole cluster instead of individual queries:

- **vtctld** is the administrative server, reachable over gRPC. **vtctldclient** is the command-line tool that talks to it. Almost every administrative task in this manual is a `vtctldclient` subcommand.
- **vtorc** watches replication on every shard and repairs it. It started as a fork of the Orchestrator project. When a shard's primary dies or stops answering health checks, vtorc runs a **reparent**: it promotes a replica to be the new primary. See [Automatic Failover With vtorc](#automatic-failover-with-vtorc).

### The Topology Service

The cluster's metadata lives in the **topology service**: which keyspaces and shards exist, which tablet is the current primary, and the VSchema itself. The topology service is a distributed key-value store and lock service. Vitess can use etcd, ZooKeeper or Consul for it. [The etcd manual](/docs/etcd/) explains the quorum and watch mechanics of etcd, the most common choice. On Kubernetes, the vitess-operator creates and runs this etcd cluster for you.

The figure shows the path a query takes through a keyspace split into two shards.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/vitess-light.svg" alt="The path of a query through a Vitess keyspace split into two shards, -80 and 80-. 1: the application connects to vtgate over the MySQL protocol on port 3306, as it would to one MySQL server. 2: vtgate reads the VSchema and the tablet locations from the topology service, an etcd cluster. 3: vtgate sends the query over gRPC to the primary tablet of the shard whose keyspace ID range holds the row. A tablet is a vttablet beside one mysqld. Each shard also has a replica tablet, which copies the binary log from its primary." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/vitess-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>A query follows the red path: the application connects to vtgate, and vtgate sends it to the primary tablet of the one shard that holds the row, using the map it reads from the topology service. Each replica copies its primary's binary log.</figcaption>
</figure>

## Deploy Vitess

The officially maintained way to run Vitess on Kubernetes is the **vitess-operator**, a Kubernetes operator maintained by PlanetScale. You describe the whole cluster in one `VitessCluster` custom resource, and the operator creates the pods, services and topology service for it.

Two other paths do not apply to v24.0. Vitess shipped a Helm chart through version 6, marked it deprecated at version 7.0, and removed it from the repository in 2021; the only Vitess listings on Artifact Hub today are unaffiliated community packages. The project's Docker Compose example (`examples/compose`) is not in the `release-24.0` branch: it was removed in February 2026 and later added back on `main` only, and the v23.0 branch still has an older copy. This manual uses the operator.

### On Kubernetes With Manifests

This section installs the operator, starts a one-cell cluster with one unsharded keyspace named `commerce`, and connects to it with a MySQL client. It follows the project's own operator example on the `release-24.0` branch.

You need these tools on your workstation:

- `kubectl`, configured for a cluster whose Kubernetes version the vitess-operator compatibility table supports. The newest row of that table (labeled `latest`) lists Kubernetes v1.32 to v1.35.
- `vtctldclient`, from the Vitess release archive on the project's GitHub releases page. Use the same version as the cluster.
- A MySQL command-line client, `mysql`, from your operating system's packages.
- A default StorageClass in the cluster, so the tablets' PersistentVolumeClaims can bind.

Create the namespace the cluster runs in:

```console
$ kubectl create namespace example
```

Install the operator, its CustomResourceDefinitions (CRDs) and its RBAC (role-based access control) rules. Run this without `-n`, with your kubectl context's namespace left at `default`. The manifest places the operator in that namespace, binds its ClusterRole to the `vitess-operator` service account in `default`, and tells it to watch the `default` and `example` namespaces.

```console
$ kubectl apply -f https://raw.githubusercontent.com/vitessio/vitess/release-24.0/examples/operator/operator.yaml
```

Confirm the operator pod is `Running` before you create a cluster:

```console
$ kubectl get pods -n default -l app=vitess-operator
```

The cluster needs a Secret named `example-cluster-config`. It holds the vtgate user list (`users.json`) and the SQL script that creates Vitess's internal MySQL users (`init_db.sql`). Copy it from the project's example instead of writing your own, so the internal users and grants match what Vitess expects. Download the example file:

```console
$ curl -fsSLO https://raw.githubusercontent.com/vitessio/vitess/release-24.0/examples/operator/101_initial_cluster.yaml
```

The Secret is the only document in that file with `apiVersion: v1`. Save it, and everything after it, as `cluster-config.yaml`:

```console
$ sed -n '/^apiVersion: v1$/,$p' 101_initial_cluster.yaml > cluster-config.yaml
```

Apply the Secret:

```console
$ kubectl apply -n example -f cluster-config.yaml
```

The example's `users.json` defines one vtgate user, `user`, with an empty password. Replace it before the cluster holds real data; [Secure Client Access to vtgate](#secure-client-access-to-vtgate) shows the format.

Save this as `vitesscluster.yaml`. It is a shortened version of the project's `101_initial_cluster.yaml`, with one cell named `zone1`, one unsharded keyspace named `commerce`, and images pinned to the version this manual targets:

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
        authentication:
          static:
            secret:
              name: example-cluster-config
              key: users.json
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
      vitessOrchestrator:
        resources:
          requests:
            cpu: 100m
            memory: 128Mi
          limits:
            memory: 128Mi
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

A few fields need explanation:

- `vitessDashboard` is the operator's name for vtctld.
- `mysql80Compatible` is the operator's field for the MySQL 8 image family. The `vitess/lite:v24.0.6` image it names contains MySQL 8.4.
- `gateway.authentication.static` makes vtgate check client passwords against `users.json` from the Secret.
- `vitessOrchestrator` runs vtorc for the keyspace. Keep it: vtorc elects the first primary for each shard. Without vtorc, no tablet becomes primary until you run `PlannedReparentShard` yourself, and the keyspace cannot accept writes.
- `partitionings` with `parts: 1` creates one shard named `-` that covers the whole keyspace ID range. `replicas: 2` creates two tablets in that shard: vtorc makes one the primary, and the other stays a replica.
- `durabilityPolicy: none` is a lab setting; [Automatic Failover With vtorc](#automatic-failover-with-vtorc) explains what to use instead.

You do not need a separate topology service. The operator's CRDs include `etcdlockservers.planetscale.com`, and the operator creates the etcd cluster from this one `VitessCluster` resource.

Apply the cluster:

```console
$ kubectl apply -n example -f vitesscluster.yaml
```

Watch the pods come up. The first start can take several minutes. Expect three etcd pods, vtctld, vtgate, vtorc and two vttablet pods to reach `Running`:

```console
$ kubectl -n example get pods
```

The cluster's services are reachable only inside Kubernetes. Forward vtctld's gRPC port (15999) to your workstation. This command stays in the foreground, so run it in its own terminal (or a tmux window, see [the tmux manual](/docs/tmux/)):

```console
$ kubectl port-forward -n example --address localhost "$(kubectl get service -n example --selector="planetscale.com/component=vtctld" -o name | head -n1)" 15000 15999
```

In a second terminal, forward vtgate's MySQL port (3306 in the cluster) to local port 15306:

```console
$ kubectl port-forward -n example --address localhost "$(kubectl get service -n example --selector="planetscale.com/component=vtgate,!planetscale.com/cell" -o name | head -n1)" 15306:3306
```

In every `vtctldclient` command in this manual, `<vtctld-address>` is `localhost` while that port-forward runs. A port-forward stops working when the pod behind it is replaced, for example during an upgrade, so restart it after any rollout.

The keyspace still has no tables and no routing rules. The project's `create_commerce_schema.sql` (the MySQL tables) and `vschema_commerce_initial.json` (the VSchema) provide both. Download them from the same `examples/operator` directory:

```console
$ curl -fsSL -O https://raw.githubusercontent.com/vitessio/vitess/release-24.0/examples/operator/create_commerce_schema.sql -O https://raw.githubusercontent.com/vitessio/vitess/release-24.0/examples/operator/vschema_commerce_initial.json
```

Apply the schema:

```console
$ vtctldclient --server <vtctld-address>:15999 ApplySchema --sql-file create_commerce_schema.sql commerce
```

Apply the VSchema:

```console
$ vtctldclient --server <vtctld-address>:15999 ApplyVSchema --vschema-file vschema_commerce_initial.json commerce
```

Connect through vtgate with the ordinary MySQL client, as the example's `user` account:

```console
$ mysql -h 127.0.0.1 -P 15306 -u user
```

At the `mysql>` prompt, `SHOW TABLES;` lists the `commerce` tables. If the client connects but a write fails, the shard probably has no primary yet; see [A Shard Has No Primary](#a-shard-has-no-primary).

Treat this cluster as a lab starting point. Before it holds real data, add TLS to vtgate and the vtctld dashboard with [the TLS and Certificates manual](/docs/tls_certificates/), keep database credentials out of plain manifests with [the Secrets manual](/docs/secrets/), configure backups as in [Back Up and Restore a Shard](#back-up-and-restore-a-shard), choose a durability policy, and raise `replicas` and the `dataVolumeClaimTemplate` storage from these small values to match your real write volume and data size.

## Work With Keyspaces, Shards and VSchema

With the cluster running, the day-to-day job is to keep each keyspace's VSchema in step with its tables, because vtgate routes every query from the VSchema. A sharded keyspace needs a VSchema with a primary vindex for every table before vtgate can route queries to it. An unsharded keyspace needs no vindexes; its VSchema lists its tables, as `vschema_commerce_initial.json` does, so vtgate knows which keyspace owns each table.

Read the VSchema a keyspace has now:

```console
$ vtctldclient --server <vtctld-address>:15999 GetVSchema commerce
```

### Write a VSchema for a Sharded Keyspace

This is the project's VSchema for a sharded `customer` keyspace, from `vschema_customer_sharded.json`. Both tables shard by `customer_id` with an `xxhash` vindex, a hash vindex type, so a customer's orders live on the same shard as the customer:

```json
{
    "sharded": true,
    "vindexes": {
        "xxhash": {
            "type": "xxhash"
        }
    },
    "tables": {
        "customer": {
            "column_vindexes": [
                {
                    "column": "customer_id",
                    "name": "xxhash"
                }
            ],
            "auto_increment": {
                "column": "customer_id",
                "sequence": "customer_seq"
            }
        },
        "corder": {
            "column_vindexes": [
                {
                    "column": "customer_id",
                    "name": "xxhash"
                }
            ],
            "auto_increment": {
                "column": "order_id",
                "sequence": "order_seq"
            }
        }
    }
}
```

The `auto_increment` blocks matter in a sharded keyspace. MySQL's own `AUTO_INCREMENT` counts separately on each shard, so two shards would hand out the same ID. A Vitess **sequence** is a single-row table in an unsharded keyspace that hands out IDs for the whole keyspace. The project's `vschema_commerce_seq.json` declares `customer_seq` and `order_seq` in the `commerce` keyspace with `"type": "sequence"`.

### Change a VSchema

Apply a whole new VSchema document with `--vschema-file`, as in the deploy steps. For a single change, `ApplyVSchema` also accepts `--sql` with a VSchema statement such as `alter table t add vindex hash(id)`. Add `--dry-run` to print the resulting VSchema without saving it.

Preview a change before you apply it:

```console
$ vtctldclient --server <vtctld-address>:15999 ApplyVSchema --vschema-file <file> --dry-run <keyspace>
```

A VSchema change is a routing change, not a data move. Adding a vindex changes where new queries go. It does not move rows that already exist; moving rows is what the workflows in the next section do.

## Move Data With MoveTables and Reshard

When a table needs its own keyspace, or a keyspace needs more shards, you move the data with a **VReplication** workflow. VReplication copies the existing rows to the target, then keeps the target up to date by streaming changes from the source's binary log until you switch traffic over. Two commands cover the two cases:

- **MoveTables** moves one or more tables from one keyspace into another. Use it to split a table out of a shared keyspace into its own.
- **Reshard** changes the number of shards within one keyspace. Use it when a keyspace outgrows its current shards.

Both workflows follow the same steps: create, check status, verify with VDiff, switch traffic, complete. Before you create either one, the target must exist with running tablets: a target keyspace for MoveTables, and the new shards for Reshard.

### Move Tables to Another Keyspace

Start a MoveTables workflow that copies tables into a target keyspace:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> create --source-keyspace <source-keyspace> --tables <table1>,<table2>
```

Check the workflow's copy progress and replication lag:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> status
```

Before you switch traffic, compare the source and target row by row with **VDiff**, the VReplication diff tool. Start a diff:

```console
$ vtctldclient --server <vtctld-address>:15999 vdiff --workflow <workflow-name> --target-keyspace <target-keyspace> create
```

Read the result of the most recent diff. Switch traffic only when it reports no mismatched rows:

```console
$ vtctldclient --server <vtctld-address>:15999 vdiff --workflow <workflow-name> --target-keyspace <target-keyspace> show last
```

Switch traffic to the target once it is caught up. Without `--tablet-types`, this switches reads and writes together. The project's example switches `rdonly,replica` reads first and `primary` writes second, which lets you check reads on the target before you move writes. Add `--dry-run` to see the steps without running them.

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> switchtraffic
```

If something looks wrong right after the switch, `reversetraffic` sends traffic back to the source. To abandon the workflow before you switch, use `cancel`.

Warning: `complete` drops the moved tables from the source keyspace and ends the workflow. After it runs, neither `reversetraffic` nor `cancel` is available. Finish the workflow only after you confirm the target is correct:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> complete
```

### Split a Keyspace Into More Shards

On the operator, add the new shards first: add a second entry under the keyspace's `partitionings` with the new `parts` count (for example `parts: 2`, which creates `-80` and `80-`), keep the old entry, and apply the `VitessCluster`. The project's `302_new_shards.yaml` shows this. Wait until the new tablets are running.

Then create the Reshard workflow, naming the shards to split and the shards to create. On the operator, a one-shard keyspace's shard is named `-`. `vtctldclient` accepts the command name as `Reshard` or `reshard` (and `VDiff` or `vdiff`); this manual uses `reshard` and `vdiff`:

```console
$ vtctldclient --server <vtctld-address>:15999 reshard --workflow <workflow-name> --target-keyspace <keyspace> create --source-shards "-" --target-shards "-80,80-" --cells zone1 --tablet-types replica
```

Two `create` flags change how the copy behaves:

- `--on-ddl` decides what happens when a schema change (DDL) runs on the source during the workflow. The default, `IGNORE`, skips the change on the target. `STOP` pauses the workflow so you can apply the change yourself. `EXEC` and `EXEC_IGNORE` apply it to the target.
- `--auto-start`, true by default, starts copying as soon as the workflow is created.

From here, follow the same steps as MoveTables with `reshard` in place of `MoveTables`: `status`, VDiff, `switchtraffic`, then `complete`. After `complete`, remove the old shard's tablets by deleting the old `partitionings` entry and applying the `VitessCluster` again, as the project's `306_down_shard_0.yaml` does. This is a separate, deliberate step; do it only when you trust the new shards.

## Automatic Failover With vtorc

A shard's primary will fail at some point, and you want a replica promoted without waiting for a person. vtorc watches every shard's replication and repairs the problems it recognizes without anyone running a command. The recoveries that matter most in daily operation:

| Recovery | What vtorc Detects | What vtorc Does |
| --- | --- | --- |
| `ClusterHasNoPrimary` | No primary is elected for the shard. | Runs `PlannedReparentShard` to elect one. |
| `DeadPrimary` | The primary is unreachable. | Runs `EmergencyReparentShard`, which can lose the most recent writes that never reached a replica. |
| `IncapacitatedPrimary` | The primary is reachable but keeps failing health checks. | Tries `PlannedReparentShard` first, then falls back to `EmergencyReparentShard`. |
| `StaleTopoPrimary` | The topology service still lists a tablet as primary after a newer primary was elected. | Demotes the stale tablet to a read-only replica of the current primary. |

vtorc also fixes configuration drift, such as a writable replica or a replica that stopped replicating.

Every failover vtorc runs follows the keyspace's **durability policy**. The policy decides how many replicas must confirm a write before the primary reports it committed, and so which replicas vtorc may promote without losing data. The stricter policies use MySQL **semi-synchronous replication** (semi-sync): the primary waits until at least one replica has received each transaction before the commit returns to the client. The policies are:

| Policy | What It Means |
| --- | --- |
| `none` | The default. No semi-sync. An emergency failover can lose recent writes. |
| `semi_sync` | One `replica` tablet must acknowledge each write. |
| `semi_sync_with_rdonly_ack` | One `replica` or `rdonly` tablet must acknowledge each write. |
| `cross_cell` | One `replica` tablet in a different cell from the primary must acknowledge each write. |
| `cross_cell_with_rdonly_ack` | One `replica` or `rdonly` tablet in a different cell must acknowledge each write. |

On the operator, set the policy with the keyspace's `durabilityPolicy` field. The lab example uses `none`, which accepts data loss on an emergency failover. Choose `semi_sync` or a cross-cell policy once a keyspace holds data you cannot afford to lose, make sure each shard has enough replicas to acknowledge writes, and test a `DeadPrimary` failover on a disposable cluster before you trust it on one that matters.

Check which tablet a shard lists as its primary:

```console
$ vtctldclient --server <vtctld-address>:15999 GetShard <keyspace>/<shard>
```

## Back Up and Restore a Shard

Replication protects you when a server dies; a backup protects you when data is deleted or corrupted. A Vitess backup is taken from one tablet and stored outside the cluster, and new tablets restore from it.

Two choices control how backups work. The **backup engine** decides how a tablet captures its data:

- `builtin`, the default, stops MySQL on the tablet and copies its data files.
- `xtrabackup` uses Percona XtraBackup to take an online backup without stopping MySQL. Choose it once a workload cannot accept `builtin`'s pause.
- `mysqlshell` takes a logical, table-by-table dump with MySQL Shell. The project marks it experimental. A restore with it drops every existing database on the target MySQL instance first, so restore it only into a clean replacement tablet, and test a restore from it before you rely on it.

The **backup storage implementation** decides where backups land: `file` for a shared file system such as NFS, `gcs` for Google Cloud Storage, `s3` for Amazon S3, `azblob` for Azure Blob Storage, or `ceph` for a Ceph Object Gateway endpoint that speaks the S3 API, such as one [the Rook manual](/docs/rook/) sets up. For S3-compatible object stores in general, see [the Object Storage manual](/docs/object_storage/). Outside the operator, you set these on vttablet with `--backup-engine-implementation` and `--backup-storage-implementation`.

On the operator, add a `backup` block under `spec` in the `VitessCluster`. Each location holds exactly one of `gcs`, `s3`, `azblob`, `ceph` or `volume`. This block, from the project's example, uses a host path, which only works on a one-node lab cluster such as Minikube. On a real cluster, use an object store or a `persistentVolumeClaim` volume with `ReadWriteMany` access.

```yaml
  backup:
    engine: xtrabackup
    locations:
      - volume:
          hostPath:
            path: /tmp
            type: Directory
```

Back up a shard. vtctld picks the most up-to-date tablet in the shard that is not the primary and backs it up, so the primary keeps serving writes:

```console
$ vtctldclient --server <vtctld-address>:15999 BackupShard <keyspace>/<shard>
```

List the backups a shard has:

```console
$ vtctldclient --server <vtctld-address>:15999 GetBackups <keyspace>/<shard>
```

For regular backups, the operator's `backup.schedules` field creates scheduled backup jobs; the project's `401_scheduled_backups.yaml` shows the format.

There are two ways to restore:

- **A new tablet restores automatically.** When backups are configured, the operator starts each new vttablet with `--restore-from-backup`. A tablet that starts with an empty data directory restores the most recent backup for its keyspace and shard, using the engine that created that backup. To replace a broken tablet, let the operator create a new one.
- **An existing tablet can be restored on command** with `RestoreFromBackup`, shown below.

Warning: `RestoreFromBackup` stops MySQL on the tablet and replaces its data with the backup's. Run it only on a tablet you intend to overwrite, never on the primary. Without `--backup-timestamp`, it uses the latest backup:

```console
$ vtctldclient --server <vtctld-address>:15999 RestoreFromBackup <tablet-alias>
```

Before you choose an engine and storage, set a recovery point objective (how much recent data you can lose) and a recovery time objective (how long a restore may take) with [the Backup and Recovery manual](/docs/backup_recovery/). Test a real restore on a disposable tablet before you trust a backup you have never restored.

## Upgrade a Cluster

Each Vitess major release is maintained for one year, so you upgrade regularly. On the operator, an upgrade changes two things that can move separately: the operator's own version, and the image tags in the `VitessCluster`'s `images` block. Each vitess-operator minor release is paired with one Vitess major release (v2.17 with v24.0, v2.16 with v23.0), and a given operator version supports only a limited range of Vitess and Kubernetes versions. Check the compatibility table in the vitess-operator README before you upgrade either one.

Upgrade the operator first. Apply the operator manifest from the release branch you are moving to, without `-n`, and confirm its pod is healthy before you change the cluster's images:

```console
$ kubectl apply -f https://raw.githubusercontent.com/vitessio/vitess/<new-release-branch>/examples/operator/operator.yaml
```

For an ordinary upgrade that keeps the same MySQL version, change every image tag in `vitesscluster.yaml` to the new release and apply it again. The operator rolls the change out one tablet pool at a time. Restart your port-forwards afterward, because the pods behind them are replaced.

A MySQL major version change needs extra steps. Vitess v23.0.0 moved its images from MySQL 8.0 to MySQL 8.4. MySQL 8.0 and 8.4 store InnoDB's internal state differently on disk, so MySQL must finish a slow, complete shutdown before it starts on the new version; otherwise a tablet may not start cleanly. The setting `innodb_fast_shutdown=0` forces that slow shutdown. The project's procedure for the operator:

1. Add `innodb_fast_shutdown=0` to each tablet pool's `mysqld.configOverrides`, as in the snippet below, and apply the file.
2. Wait until every pod is healthy.
3. Change the image tags to the new release and apply.
4. Remove `innodb_fast_shutdown=0` and apply again.

The setting goes inside the tablet pool, beside `resources`:

```yaml
                  mysqld:
                    configOverrides: |
                      innodb_fast_shutdown=0
```

This is needed once, when you cross from 8.0 to 8.4. Moves between 8.4.x releases do not need it. The v24.0.6 images in this manual already contain MySQL 8.4, so a fresh install needs none of this; keep the procedure for the next MySQL major version change. For a backup you plan to restore onto a newer MySQL version, `BackupShard --upgrade-safe` takes the backup after the same slow shutdown.

## Secure Client Access to vtgate

You cannot manage Vitess users with MySQL `GRANT` statements sent through vtgate, as you would on a plain MySQL server. vtgate authenticates clients itself, and vttablet reaches the real `mysqld` through a small fixed set of internal MySQL users (the ones `init_db.sql` creates). You define client users in Vitess's own configuration instead.

The common mechanism is **static authentication**: a JSON file that maps each username to a list of credentials. vtgate loads it with `--mysql-auth-server-impl=static` (the default in v24) and `--mysql-auth-server-static-file`. On the operator, `gateway.authentication.static` in the deploy example sets both from the `users.json` key of the Secret.

Store a password hash, not the plain password. vtgate accepts `MysqlNativePassword` (the `mysql_native_password` hash) and `CachingSha2Password`. This `users.json` defines one user, `app`, whose password is `password`:

```json
{
  "app": [
    {
      "UserData": "app",
      "MysqlNativePassword": "*2470C0C06DEE42FD1618BB99005ADCA2EC9D1E19"
    }
  ]
}
```

To compute a `MysqlNativePassword` value, run this query in any MySQL client, then put `*` in front of the result:

```sql
SELECT UPPER(SHA1(UNHEX(SHA1("<password>")))) AS hash;
```

The `UserData` string, not the username, is what vttablet's access control rules check. Several usernames can share one `UserData` value and so get the same permissions with different passwords. A username can also list more than one credential, which lets you rotate a password: add the new entry, move the application to it, then remove the old one.

Vitess completes the `caching_sha2_password` handshake only over TLS. Turn on TLS for vtgate's MySQL listener before you use `CachingSha2Password` entries; [the TLS and Certificates manual](/docs/tls_certificates/) covers issuing the certificate. Store `users.json` in a Secret, not a ConfigMap, following [the Secrets manual](/docs/secrets/): it holds password hashes, which an attacker can test guesses against.

vtgate rereads the file when it receives the `SIGHUP` signal, and also on a timer if you set `--mysql-auth-static-reload-interval`. If neither applies, restart vtgate to load a changed file.

## When It Breaks

Start with the symptom you see. Each entry lists the likely causes in order, the command that tells them apart, and the fix.

### No Vitess Pods Appear After You Apply the VitessCluster

Symptom: `kubectl -n example get pods` shows nothing, or only some components, several minutes after you apply `vitesscluster.yaml`. Likely causes, in order: the operator is not running, the operator was installed into the wrong namespace and lacks its cluster-wide permissions, or the `VitessCluster` is in a namespace the operator does not watch (the example manifest watches only `default` and `example`). Find where the operator runs:

```console
$ kubectl get pods -A -l app=vitess-operator
```

Then read its log for `forbidden` errors or errors about your resource:

```console
$ kubectl logs -n default deployment/vitess-operator
```

If the operator runs in `example` instead of `default`, it was applied with `-n example` and its ClusterRole binding points at a service account it does not use. Apply `operator.yaml` again without `-n`, then delete the copy in `example`. Keep the `VitessCluster` in the `example` namespace, or edit `WATCH_NAMESPACE` in `operator.yaml` to include your namespace.

### Tablet Pods Stay Pending

Symptom: the vttablet pods stay `Pending`. Likely causes, in order: their PersistentVolumeClaims cannot bind because the cluster has no default StorageClass, or the nodes lack the CPU or memory the pods request. Read the scheduler's reason at the bottom of the pod description:

```console
$ kubectl -n example describe pod <vttablet-pod>
```

Check whether the claims are bound:

```console
$ kubectl -n example get pvc
```

Fix the cause the events name: set a default StorageClass or add `storageClassName` to the `dataVolumeClaimTemplate`, or add node capacity. [The Kubernetes manual](/docs/kubernetes/) covers scheduling and storage in general.

### vtctldclient or mysql Cannot Connect

Symptom: `vtctldclient` fails with a connection error, or `mysql -h 127.0.0.1 -P 15306` is refused. Likely causes, in order: the `kubectl port-forward` stopped (it does not follow a pod that is replaced during an apply or upgrade), or the vtctld or vtgate pod is not running. Check both pods:

```console
$ kubectl -n example get pods -l 'planetscale.com/component in (vtctld,vtgate)'
```

Restart both port-forward commands from [On Kubernetes With Manifests](#on-kubernetes-with-manifests) once the pods are `Running`.

### A Shard Has No Primary

Symptom: writes to one shard fail, and `GetShard` shows no primary tablet. Likely causes, in order: vtorc is not deployed for the keyspace (on the operator, the keyspace has no `vitessOrchestrator` block), the primary died and vtorc has not finished a reparent yet, or the durability policy blocked a failover because too few replicas were caught up. Check the shard's record in the topology service:

```console
$ vtctldclient --server <vtctld-address>:15999 GetShard <keyspace>/<shard>
```

List the shard's tablets and their types, to see which replicas exist:

```console
$ vtctldclient --server <vtctld-address>:15999 GetTablets --keyspace <keyspace> --shard <shard>
```

Read vtorc's log for its last detection and recovery attempt:

```console
$ kubectl -n example logs -l planetscale.com/component=vtorc --tail=100
```

If vtorc is missing, add `vitessOrchestrator` to the keyspace and apply. If vtorc has not acted and you have confirmed which replica is safe to promote, run a manual planned reparent:

```console
$ vtctldclient --server <vtctld-address>:15999 PlannedReparentShard <keyspace>/<shard> --new-primary <tablet-alias>
```

Use `EmergencyReparentShard` instead only when the current primary is confirmed dead, because it can discard the most recent writes that never reached a replica.

### A Query Fails With a Vindex Error or Scatters to Every Shard

Symptom: vtgate rejects an insert with a vindex-related error, or a query that should touch one shard touches every shard. Likely causes: the table has no primary vindex in the VSchema, or the query filters on a column no vindex covers. Read the VSchema the keyspace has now:

```console
$ vtctldclient --server <vtctld-address>:15999 GetVSchema <keyspace>
```

Add the missing vindex, or change the query to filter on a column a vindex covers. A vindex change routes future queries differently but does not move any existing row.

### MoveTables or Reshard Never Finishes Copying

Symptom: a workflow's `status` stays in the copy phase much longer than the data size suggests. Likely causes, in order: the source takes heavy write traffic the copy cannot catch up with, a long-running transaction on the source holds back the change stream, or `--on-ddl STOP` paused the workflow on a schema change nobody noticed. Read the workflow's current phase and any error:

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> status
```

For a Reshard workflow, run the same subcommand with `reshard` in place of `MoveTables`. Check the source for long-running transactions before you assume the workflow itself is broken. If DDL stopped it, apply the schema change on the target and start the workflow again with the `start` subcommand.

### A Restored Tablet Comes Up With the Wrong Data

Symptom: a restored tablet serves data older than expected, or data from the wrong keyspace or shard. Likely causes: the restore used an older backup because a newer one failed, or the tablet started with the wrong `--init-keyspace` or `--init-shard`. List the shard's backups and check that the one you expected exists and completed:

```console
$ vtctldclient --server <vtctld-address>:15999 GetBackups <keyspace>/<shard>
```

Fix the tablet's keyspace and shard settings, or take a new backup and verify it before you rely on restore again.

### Static Authentication Rejects a Known-Good Password

Symptom: a client gets `Access denied` from vtgate with the password you just set. Likely causes, in order: vtgate has not reloaded the changed file, the hash in the file does not match the password, or the client uses `caching_sha2_password` without TLS, which Vitess cannot complete. Look for read or parse errors in vtgate's log:

```console
$ kubectl -n example logs -l planetscale.com/component=vtgate --tail=200 | grep -i -E "mysql_auth_server_static|auth server config"
```

Fix any parse error in `users.json`. Then make vtgate reread the file (send it `SIGHUP`, wait for the reload interval, or restart it), recompute the hash, or turn on TLS before you rely on `caching_sha2_password`.

## Choosing Vitess

Vitess is worth its operating cost when one MySQL primary cannot take the write volume or hold the data a workload needs, or when a schema change on one very large table has become too slow or too risky to run directly. It is a poor fit for a workload that fits on one well-sized server today: keyspaces, the VSchema, vtorc and the topology service are overhead you pay whether or not you ever need a second shard. Before you shard, scale the single server with read replicas, connection pooling and query tuning. [The Databases manual](/docs/databases/) shows those techniques with PostgreSQL; the same ideas apply to MySQL.

## Quick Reference

In these commands, `<addr>` is the vtctld address (`localhost` while the port-forward runs), `<ks>` is a keyspace and `<shard>` is a shard name such as `-` or `-80`.

| Task | Command |
| --- | --- |
| Install the operator | `kubectl apply -f <operator.yaml URL>` (no `-n`) |
| Apply a VitessCluster | `kubectl apply -n example -f vitesscluster.yaml` |
| Forward vtctld | `kubectl port-forward -n example <vtctld-service> 15000 15999` |
| Forward vtgate | `kubectl port-forward -n example <vtgate-service> 15306:3306` |
| Connect through vtgate | `mysql -h 127.0.0.1 -P 15306 -u user` |
| Read current VSchema | `vtctldclient --server <addr>:15999 GetVSchema <ks>` |
| Apply a VSchema | `vtctldclient --server <addr>:15999 ApplyVSchema --vschema-file <file> <ks>` |
| Preview a VSchema change | `vtctldclient --server <addr>:15999 ApplyVSchema --vschema-file <file> --dry-run <ks>` |
| Apply a schema change | `vtctldclient --server <addr>:15999 ApplySchema --sql-file <file> <ks>` |
| Start a MoveTables workflow | `vtctldclient --server <addr>:15999 MoveTables --workflow <name> --target-keyspace <ks> create --source-keyspace <ks> --tables <t1>,<t2>` |
| Check a workflow's status | `vtctldclient --server <addr>:15999 MoveTables --workflow <name> --target-keyspace <ks> status` |
| Verify a workflow with VDiff | `vtctldclient --server <addr>:15999 vdiff --workflow <name> --target-keyspace <ks> create`, then `show last` |
| Switch traffic | `vtctldclient --server <addr>:15999 MoveTables --workflow <name> --target-keyspace <ks> switchtraffic` |
| Reshard a keyspace | `vtctldclient --server <addr>:15999 reshard --workflow <name> --target-keyspace <ks> create --source-shards <shards> --target-shards <shards>` |
| Show a shard's primary | `vtctldclient --server <addr>:15999 GetShard <ks>/<shard>` |
| List a shard's tablets | `vtctldclient --server <addr>:15999 GetTablets --keyspace <ks> --shard <shard>` |
| Manual planned failover | `vtctldclient --server <addr>:15999 PlannedReparentShard <ks>/<shard> --new-primary <tablet-alias>` |
| Back up a shard | `vtctldclient --server <addr>:15999 BackupShard <ks>/<shard>` |
| List backups | `vtctldclient --server <addr>:15999 GetBackups <ks>/<shard>` |
| Restore one tablet (overwrites it) | `vtctldclient --server <addr>:15999 RestoreFromBackup <tablet-alias>` |

| Component | Role |
| --- | --- |
| vtgate | Stateless MySQL-protocol proxy; routes queries by VSchema; checks client passwords |
| vttablet | Runs beside one `mysqld` and controls it; enforces access rules by `UserData` |
| vtctld / vtctldclient | Administrative server and its command-line client (gRPC port 15999) |
| vtorc | Detects failures and reparents shards, following the durability policy |
| Topology service | etcd, ZooKeeper or Consul; holds keyspace, shard, tablet and VSchema metadata |

| Setting | Values |
| --- | --- |
| Durability policy | `none` (default), `semi_sync`, `semi_sync_with_rdonly_ack`, `cross_cell`, `cross_cell_with_rdonly_ack` |
| Backup engine | `builtin` (default), `xtrabackup`, `mysqlshell` (experimental) |
| Backup storage | `file`, `gcs`, `s3`, `azblob`, `ceph` |
| `--on-ddl` | `IGNORE` (default), `STOP`, `EXEC`, `EXEC_IGNORE` |

## Sources

- [Vitess releases page](https://vitess.io/docs/releases/): the version and end-of-life matrix for every supported line.
- [Vitess releases on GitHub](https://github.com/vitessio/vitess/releases): exact v24.0.6 and v23.0.9 release dates.
- [Supported databases](https://vitess.io/docs/24.0/overview/supported-databases/): MySQL 8.0 and 8.4 support, vtgate's advertised version, and the plan to drop MySQL 8.0 after v24.
- [CNCF project page for Vitess](https://www.cncf.io/projects/vitess/): acceptance and graduation dates.
- [Get started with the Vitess Operator](https://vitess.io/docs/get-started/operator/): the official operator install path, port-forwards and client aliases this manual follows.
- [vitess-operator repository](https://github.com/planetscale/vitess-operator): operator releases, the Kubernetes compatibility table, and the `VitessCluster` API types (`vitessOrchestrator`, `backup`, `mysqld.configOverrides`).
- [VSchema concepts](https://vitess.io/docs/concepts/vschema/): sharded versus unsharded keyspaces and vindexes.
- [`vtctldclient MoveTables` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_movetables/) and [`vtctldclient Reshard create` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_reshard/vtctldclient_reshard_create/): the subcommands and flags for each workflow, including `--on-ddl` and `--auto-start`.
- [`vtctldclient ApplySchema` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_applyschema/) and [`vtctldclient ApplyVSchema` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_applyvschema/): flags for schema and VSchema changes, including `--sql` and `--dry-run`.
- [`vtctldclient RestoreFromBackup` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_restorefrombackup/) and [`vtctldclient BackupShard` reference](https://vitess.io/docs/reference/programs/vtctldclient/vtctldclient_backupshard/): restore on command, tablet selection for backups, and `--upgrade-safe`.
- [VTOrc configuration guide](https://vitess.io/docs/user-guides/configuration-basic/vtorc/): the recovery scenarios vtorc handles.
- [Durability policy](https://vitess.io/docs/user-guides/configuration-basic/durability_policy/): the available policies and their semi-sync behavior.
- [Backup and restore overview](https://vitess.io/docs/user-guides/operating-vitess/backup-and-restore/overview/): backup engines, storage implementations and the experimental status of the MySQL Shell engine.
- [File based authentication](https://vitess.io/docs/user-guides/configuration-advanced/static-auth/): static auth file format, password hashing and `UserData`.
- [Announcing Vitess 23.0.0](https://vitess.io/blog/2025-11-04-announcing-vitess-23/): the MySQL 8.0 to 8.4 upgrade procedure and the `innodb_fast_shutdown` step.
- [`vitessio/vitess` repository, `examples/operator`](https://github.com/vitessio/vitess/tree/release-24.0/examples/operator): the official example manifests, schema and VSchema files and `pf.sh` this manual builds on.
- [vttablet and vtgate flag lists for v24.0](https://github.com/vitessio/vitess/tree/release-24.0/go/flags/endtoend): current flag names, including the `azblob` backup flags, `--restore-from-backup` and the `--mysql-auth-*` flags.

---
title: "Velero Field Manual"
description: "Back up, restore, migrate, and drill Kubernetes workloads against any S3-compatible store."
sidebar:
  label: "Velero"
  order: 20
---

Download the [Velero PDF](/field-manuals/velero.pdf) for offline use, the [EPUB](/field-manuals/epub/velero.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#velero-field-manual).

## About This Manual

This manual covers Velero: backing up Kubernetes workloads to an S3-compatible object store, restoring them into the same or a different cluster, migrating workloads between clusters, and proving the whole loop with a drill. It also covers volume data, hooks, monitoring, disconnected installs and upgrades. It is for engineers who operate clusters and own their recovery. You need [the Kubernetes manual](/docs/kubernetes/) and a reachable bucket ([the Object Storage manual](/docs/object_storage/)). Backup principles such as the 3-2-1 rule, recovery objectives and drill cadence belong to [the Backup and Recovery manual](/docs/backup_recovery/). Snapshots of etcd, the control plane's datastore, belong to [the etcd manual](/docs/etcd/). If you are installing for the first time, start at [Deploy Velero](#deploy-velero). If something is lost right now, go to [Restore](#restore) or [Recover Into a New Cluster](#recover-into-a-new-cluster). If a backup or restore is failing, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **Velero v1.19.0**, released 2026-11-23, with `velero-plugin-for-aws` v1.15.0. Clusters staying on the v1.18 line should run v1.18.5 (2026-11-30) with plugin v1.14.x. Velero v1.19 was tested on Kubernetes 1.36 and 1.37. Commands, flags and defaults were checked against the v1.19 documentation and the source at tag `v1.19.0`, most recently on 2026-12-12. Version-dependent behavior is flagged inline.

## Purpose and Scope

Velero is an open-source tool that copies the objects in a Kubernetes cluster, and the data in its persistent volumes, to object storage outside the cluster. It runs as a server Deployment in the `velero` namespace. You drive it with the `velero` command-line client. You point the server at a bucket, back up some namespaces and their volumes, and restore that backup into any cluster that can reach the same bucket.

For example, a nightly backup of the `apps` namespace lets you rebuild that namespace, with its data, in a new cluster after the original cluster is lost.

These terms appear throughout the manual:

- **S3-compatible store**: any object store that speaks the Amazon S3 API, such as MinIO, RustFS or a cloud bucket.
- **Backup**, **Restore** and **Schedule**: Velero records each job as a Kubernetes custom resource of that kind in the `velero` namespace. The resource holds what to do and, once the job runs, its phase and results.
- **BackupStorageLocation** (BSL): names the bucket and prefix where backups go.
- **VolumeSnapshotLocation** (VSL): names where one storage provider keeps its native disk snapshots.
- **Plugin**: a container that teaches Velero one storage provider's API. S3-compatible stores, MinIO included, use the AWS plugin.
- **CSI** (Container Storage Interface): the standard API that Kubernetes storage drivers implement. A CSI snapshot is a point-in-time copy of a volume that the driver takes on request.
- **Node agent**: a DaemonSet (one pod on every node) that reads volume data from the node.
- **Kopia**: the open-source backup engine the node agent uses. It uploads volume data into a repository in the bucket and stores each unique block of data once.
- **Data mover**: copies the contents of a CSI snapshot into that Kopia repository, so the data survives the loss of the storage system.
- **File system backup** (FSB): the node agent reads files from a mounted volume and uploads them with Kopia, with no snapshot involved.

CSI snapshot support is part of Velero itself since v1.14, so there is no separate CSI plugin to install. Kopia is the only uploader. Restic, the older backup engine, was removed completely in v1.19, including restores from backups that used it (see [Old File System Backups Disappear After Upgrading to 1.19](#old-file-system-backups-disappear-after-upgrading-to-119)).

### Backup Contents and Exclusions

Velero copies two things by two different paths: Kubernetes API objects, and the data inside persistent volumes. Most surprises come from confusing the two.

API objects come from the API server. Velero filters them by namespace, resource type and label, and writes them as JSON into one gzip-compressed tar archive (a tarball) per backup. The tarball lands in the bucket under `backups/<backup-name>/`. Beside it sits `velero-backup.json`, which records the Backup resource as the server saw it, including defaults.

Volume data takes one of three routes:

- A **provider snapshot**: a cloud disk snapshot through a VolumeSnapshotter plugin, or a CSI snapshot. The data stays with the storage provider, and the bucket holds only a pointer to it.
- A **CSI snapshot with data movement**: Velero takes a CSI snapshot, then a data mover copies its contents into the bucket.
- A **file system backup**: the node agent reads the live volume and uploads it with Kopia into the bucket.

Only data movement and file system backup put volume data in the bucket.

Velero does not back up:

- Anything outside the API server: etcd itself, node configuration, container images, or data on `hostPath` volumes (a directory on the node mounted into a pod).
- A consistent point in time across objects. Objects created or edited while the backup runs may or may not be included.
- Resources labeled `velero.io/exclude-from-backup=true`, even when a selector would otherwise match them.
- Volume data, unless a snapshot path or file system backup applies to that volume. A backup in phase `Completed` can still hold no volume data.

The bucket is the source of truth. Every minute by default, the server reads the backups it finds in the bucket and creates matching Backup resources in the cluster. It also removes `Completed` Backup resources whose files are gone from the bucket. This sync is what makes a restore into a new, empty cluster possible. The figure shows both copy paths and the sync that carries a backup into a second cluster.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/velero-light.svg" alt="How a Velero backup travels from one cluster to another through a shared S3-compatible bucket. 1: in the source cluster, the Velero server, a Deployment in the velero namespace, reads the selected API objects from the API server. 2: it writes them to the bucket as one tarball per backup under backups/&lt;name&gt;/. Separately, the node agent, a DaemonSet with one pod per node, reads volume data and uploads it with Kopia into a repository in the same bucket. 3: in the target cluster, the Velero server reads the bucket every minute and creates a matching Backup resource for each backup it finds. 4: a restore writes the objects back through the target API server, while the target node agent downloads the volume data from the Kopia repository into the new volumes. The bucket is the source of truth that both clusters share." width="760" height="362" loading="lazy" />
  <img class="fig-d" src="/diagrams/velero-dark.svg" alt="" aria-hidden="true" width="760" height="362" loading="lazy" />
  <figcaption>API objects and volume data reach the bucket by separate paths: the Velero server writes the tarball, and the node agent uploads volume data with Kopia. The target cluster needs nothing from the source cluster, only the same bucket.</figcaption>
</figure>

Before you trust a finished backup, confirm what it contains:

```console
$ velero backup describe <backup-name> --details
```

## Deploy Velero

Velero's server, its custom resource definitions (CRDs) and the node agent all run inside a Kubernetes cluster and talk to its API, so Velero has no Docker Compose install. You install it with the project's Helm chart or with the `velero install` command, which generates and applies the manifests for you.

Both methods need three things:

- One bucket that already exists. Velero does not create it. [The Object Storage manual](/docs/object_storage/) shows how to create one.
- One object store plugin. MinIO and other S3-compatible stores use the AWS plugin.
- A credentials file with an access key that can list, read, write and delete in that bucket.

The examples in this manual use a MinIO server outside the cluster at `http://minio.example.test:9000`, on a lab network that needs no internet connection. Keep the object store outside the cluster it protects, and outside the `velero` namespace in particular: a store that runs inside the cluster is lost with the cluster, and `velero uninstall` deletes that namespace with everything in it. Any other S3-compatible store works the same way with its own endpoint.

### Install the CLI

You need the `velero` client for either install method. Every backup, restore and schedule command in this manual goes through it.

Install the CLI on macOS:

```console
$ brew install velero
```

On other systems, download the release tarball for your platform from [the Velero releases page](https://github.com/velero-io/velero/releases), extract it, and move the `velero` binary onto your `PATH`. Extract the tarball:

```console
$ tar -xvf velero-v1.19.0-linux-amd64.tar.gz
```

Move the binary onto your `PATH`:

```console
$ sudo mv velero-v1.19.0-linux-amd64/velero /usr/local/bin/
```

Print the CLI version to confirm it runs:

```console
$ velero version --client-only
```

Check which cluster you are about to install into:

```console
$ kubectl config current-context
```

### Write the Credentials File

The AWS plugin reads an AWS-style credentials file. Save this as `credentials-velero` in your working directory; the `velero install` commands in this manual read it from there. The profile name is `default` unless the location's config names another one.

```ini
[default]
aws_access_key_id = <minio-access-key>
aws_secret_access_key = <minio-secret-key>
```

Keep this file out of git. [The Secrets manual](/docs/secrets/) covers safe storage for it and for the Helm values below.

### On Kubernetes With Helm

Choose Helm when the cluster already manages its other applications with Helm ([the Helm manual](/docs/helm/) covers Helm itself). The Velero maintainers publish the chart, [`vmware-tanzu/velero` on Artifact Hub](https://artifacthub.io/packages/helm/vmware-tanzu/velero), from the `vmware-tanzu/helm-charts` repository. The chart has its own version numbers, separate from Velero's. The newest chart, 12.2.5, installs Velero v1.18.2 by default. Set `image.tag` to install v1.19.0, the version the rest of this manual assumes.

Add the chart repository:

```console
$ helm repo add vmware-tanzu https://vmware-tanzu.github.io/helm-charts
```

Refresh the index:

```console
$ helm repo update
```

Save this as `values.yaml`. It sets up the same MinIO and AWS plugin install as the CLI method below:

- The server image is pinned to v1.19.0.
- The AWS plugin runs as an init container that copies itself into the server pod.
- Volume snapshots are off, because MinIO cannot take them.
- The node agent is on, for file system backups.

```yaml
image:
  repository: velero/velero
  tag: v1.19.0
initContainers:
  - name: velero-plugin-for-aws
    image: velero/velero-plugin-for-aws:v1.15.0
    volumeMounts:
      - mountPath: /target
        name: plugins
configuration:
  backupStorageLocation:
    - name: default
      provider: aws
      bucket: velero
      config:
        region: minio
        s3ForcePathStyle: "true"
        s3Url: http://minio.example.test:9000
snapshotsEnabled: false
deployNodeAgent: true
credentials:
  useSecret: true
  secretContents:
    cloud: |
      [default]
      aws_access_key_id = <minio-access-key>
      aws_secret_access_key = <minio-secret-key>
```

Install the chart at a pinned chart version, into its own namespace:

```console
$ helm upgrade --install velero vmware-tanzu/velero --version 12.2.5 -n velero --create-namespace -f values.yaml
```

Go to [Confirm Velero Is Running](#confirm-velero-is-running).

### On Kubernetes With Manifests

Use `velero install` when you do not want a Helm release for this one component. It renders the manifests and applies them directly.

Install the server, the AWS plugin and the node agent, against the MinIO server outside the cluster:

```console
$ velero install --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.example.test:9000 --wait
```

Three of those flags matter most:

- `s3ForcePathStyle="true"` makes the plugin use path-style bucket addresses (`http://host/bucket`, not `http://bucket.host`), which this MinIO endpoint needs. MinIO can also serve virtual-host-style requests when its domain (`MINIO_DOMAIN`), DNS and TLS are set up for that mode.
- `--use-volume-snapshots=false` stops the install from creating a VolumeSnapshotLocation that MinIO cannot serve.
- `--use-node-agent` deploys the DaemonSet that performs file system backups and data movement. Without it, you back up objects only.

Preview this installation's manifests before applying them. The command is the same install with `--wait` replaced by `--dry-run -o yaml`, so the output includes the node agent and the MinIO location:

```console
$ velero install --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.example.test:9000 --dry-run -o yaml
```

### Confirm Velero Is Running

Check the install the same way for either method.

Confirm the server pod and one node agent pod per node are `Running`:

```console
$ kubectl get pods -n velero
```

Confirm the backup storage location passed validation:

```console
$ velero backup-location get
```

The `PHASE` column must read `Available`. `Unavailable` in the first minute is normal. `Unavailable` after that is a credentials, URL or TLS problem (see [Backup Location Shows Unavailable](#backup-location-shows-unavailable)).

Confirm the client and server versions match:

```console
$ velero version
```

Some commands download files from the bucket to your workstation: `velero backup describe --details`, `velero backup logs` and `velero backup download`. They use a signed URL built from the location's address. If the MinIO address the server uses is not reachable from your workstation, set `publicUrl` to an address you can reach:

```console
$ kubectl patch -n velero backupstoragelocation default --type merge -p '{"spec":{"config":{"publicUrl":"https://<minio-public-address>:9000"}}}'
```

Both install methods above use plain HTTP between Velero and the bucket. [The Object Storage manual](/docs/object_storage/) covers running the bucket with TLS. For a store with a private certificate authority, see the `--cacert` option in [Configure Backup and Snapshot Locations](#configure-backup-and-snapshot-locations).

### Remove Velero

Removal deletes the server and its records in the cluster. Velero does not delete backup objects during uninstall, but deleting the `velero` namespace also removes every other workload and PersistentVolumeClaim in that namespace, and a `Delete` reclaim policy then deletes the storage behind those claims. Before you uninstall, confirm where the object store runs and how long it retains data, and keep a recovery copy outside the source cluster's failure domain.

:::caution
`velero uninstall` deletes the `velero` namespace, the CRDs and the cluster role binding. Use it only for a release the CLI installed. Backup resources in the cluster disappear with the CRDs. Backup files in a store outside the namespace survive and sync back after you reinstall against the same bucket.
:::

Remove a CLI-installed release:

```console
$ velero uninstall --force
```

Remove a Helm-installed release with Helm instead. Backup files in an external store survive this too:

```console
$ helm uninstall velero -n velero
```

## Configure Backup and Snapshot Locations

The install created one backup storage location named `default`. This section shows what a location holds, and how to add a second bucket, separate credentials, or a private CA.

A **BackupStorageLocation** (BSL) names one bucket and prefix in one provider. A **VolumeSnapshotLocation** (VSL) names where one provider's native snapshots go. Every backup writes to exactly one BSL and uses at most one VSL per volume provider.

```yaml
apiVersion: velero.io/v1
kind: BackupStorageLocation
metadata:
  name: default
  namespace: velero
spec:
  provider: aws
  objectStorage:
    bucket: velero
    prefix: cluster-a
  credential:
    name: cloud-credentials
    key: cloud
  config:
    region: minio
    s3ForcePathStyle: "true"
    s3Url: http://minio.example.test:9000
  accessMode: ReadWrite
  backupSyncPeriod: 1m0s
  validationFrequency: 1m0s
```

- `provider` is the object store plugin name. MinIO and every other S3-compatible store use `aws`.
- `bucket` must already exist. Velero does not create it.
- `prefix` is optional. One bucket can hold several clusters when each cluster has its own prefix.
- `credential` names a Secret in the `velero` namespace and the key inside it. Omit it to use the Secret the install created. Since v1.19, Velero ignores the older `config.credentialsFile` field, so credentials must come from a Secret.
- `s3Url` is the endpoint for self-hosted stores. `publicUrl` goes beside it when the CLI must download through a different address.
- `accessMode` is `ReadWrite` or `ReadOnly`. A read-only location accepts no new backups and refuses deletions, which is what you want while you restore from it.

### Add a Second Location

A second location in a different bucket or site gives you a second copy of your backups.

Create a second location in a different bucket:

```console
$ velero backup-location create offsite --provider aws --bucket velero-offsite --prefix cluster-a --config region=minio,s3ForcePathStyle="true",s3Url=http://minio-offsite.example.com:9000 --access-mode ReadWrite
```

When the second store needs its own access key, first save a credentials file for it (same format as `credentials-velero`) and load it into a Secret:

```console
$ kubectl create secret generic offsite-credentials -n velero --from-file=cloud=./credentials-offsite
```

Then create the location with `--credential=<secret-name>=<key>` instead of the command above:

```console
$ velero backup-location create offsite --provider aws --bucket velero-offsite --config region=minio,s3ForcePathStyle="true",s3Url=http://minio-offsite.example.com:9000 --credential=offsite-credentials=cloud
```

Make a location the default for backups that do not name one:

```console
$ velero backup-location set offsite --default
```

You cannot copy a backup to a second location after it is written. To keep a copy in two locations, create two schedules that differ only in `--storage-location`.

### Trust a Private Certificate and Set Read-Only

Point a location at a CA bundle for a store whose certificate comes from a private certificate authority:

```console
$ velero backup-location set default --cacert ./ca.pem
```

Switch a location to read-only before restoring from it:

```console
$ kubectl patch backupstoragelocation default --namespace velero --type merge --patch '{"spec":{"accessMode":"ReadOnly"}}'
```

### Add a Snapshot Location

A snapshot location applies only to providers with native disk snapshots, such as a cloud provider's block storage. MinIO has none.

Create a snapshot location:

```console
$ velero snapshot-location create ebs-primary --provider aws --config region=<region>
```

List snapshot locations:

```console
$ velero snapshot-location get
```

Snapshots cannot move between providers, and most providers cannot snapshot into a different region. When a provider has more than one VSL, every backup must name one with `--volume-snapshot-locations`, even a backup that uses only file system backup.

### Delete a Location

:::caution
Deleting a BSL deletes nothing in the bucket. Backup resources that pointed at it can no longer be deleted or garbage collected, and the server labels them `velero.io/gc-failure=BSLNotFound`. To recover, create the location again under the same name.
:::

Delete a location:

```console
$ velero backup-location delete offsite --confirm
```

## Take a Backup

With a location `Available`, you can take backups. A Backup resource is a filter (which namespaces, resource types and labels) plus a destination (which location). The server evaluates the filter once, writes the tarball, then runs any volume work.

### Choose What to Back Up

Back up everything in the cluster, including cluster-scoped resources:

```console
$ velero backup create full-$(date +%Y%m%d) --include-cluster-resources=true --wait
```

Back up one namespace:

```console
$ velero backup create apps-backup --include-namespaces apps
```

Back up several namespaces with a glob pattern (new in v1.18):

```console
$ velero backup create team-backup --include-namespaces 'team-*'
```

Back up everything except system namespaces:

```console
$ velero backup create tenants-backup --exclude-namespaces kube-system,kube-public,kube-node-lease,velero
```

Back up only resources that carry a label:

```console
$ velero backup create web-backup --selector app=web
```

Back up resources that match any of several selectors:

```console
$ velero backup create tiers-backup --or-selector "tier=web or tier=db"
```

Back up only specific resource types, named as `resource.group`:

```console
$ velero backup create config-backup --include-namespaces apps --include-resources configmaps,secrets,deployments.apps
```

Exclude resource types:

```console
$ velero backup create apps-nosecrets --include-namespaces apps --exclude-resources secrets
```

:::note
Since v1.18, both `--include-namespaces` and `--exclude-namespaces` accept glob patterns (`*`, `?`, `[abc]`). A pattern that matches no namespace produces a warning, not a failure. The scoped filters `--include-cluster-scoped-resources`, `--exclude-cluster-scoped-resources`, `--include-namespace-scoped-resources` and `--exclude-namespace-scoped-resources` cannot be combined with `--include-resources`, `--exclude-resources` or `--include-cluster-resources`.
:::

### Set Retention, Location and Volume Options

Set how long the backup lives before garbage collection deletes it. The default is `720h0m0s`, which is 30 days:

```console
$ velero backup create apps-backup --include-namespaces apps --ttl 168h0m0s
```

Send a backup to a location other than the default:

```console
$ velero backup create apps-offsite --include-namespaces apps --storage-location offsite
```

Skip volume snapshots. Volumes annotated for file system backup are still backed up, so this is not an objects-only backup:

```console
$ velero backup create apps-objects --include-namespaces apps --snapshot-volumes=false
```

Print the Backup resource as YAML without creating it:

```console
$ velero backup create apps-backup --include-namespaces apps -o yaml
```

To include volume data, see [Back Up Volume Data](#back-up-volume-data).

### Check a Backup

List backups with phase, error and warning counts, expiry and location:

```console
$ velero backup get
```

Describe one backup, including every item backed up and every volume:

```console
$ velero backup describe apps-backup --details
```

Read the server's log for the backup. The log is available once item processing ends, from phase `WaitingForPluginOperations` onward:

```console
$ velero backup logs apps-backup
```

Download the object tarball to inspect it:

```console
$ velero backup download apps-backup
```

[Monitor Velero](#monitor-velero) lists every phase and what it means.

### Delete Backups

:::caution
Deleting a backup removes its tarball, its volume snapshots, its repository data and every Restore that referenced it. Space in the Kopia repository is released later, by the next maintenance job, not at deletion time.
:::

Delete a backup:

```console
$ velero backup delete apps-backup --confirm
```

Delete every backup that a schedule created:

```console
$ velero backup delete --selector velero.io/schedule-name=apps-daily --confirm
```

## Schedule Backups

A Schedule takes backups for you at fixed times, so recovery does not depend on someone remembering to run a command. It is a cron expression plus a Backup template. Each run creates a Backup named `<schedule>-<timestamp>` and labeled `velero.io/schedule-name=<schedule>`. `velero schedule create` accepts every backup flag from [Take a Backup](#take-a-backup).

Back up a namespace every night at 01:00 and keep each backup for a week:

```console
$ velero schedule create apps-daily --schedule="0 1 * * *" --include-namespaces apps --ttl 168h0m0s
```

Use interval notation instead of cron fields:

```console
$ velero schedule create apps-6h --schedule="@every 6h" --include-namespaces apps
```

Run a schedule in a named time zone:

```console
$ velero schedule create apps-nightly --schedule="CRON_TZ=Europe/Berlin 0 1 * * *" --include-namespaces apps
```

:::note
A schedule runs one backup at once when you create it, unless you pass `--skip-immediately` or the server runs with `--schedule-skip-immediately`. On the day daylight saving time moves the clock forward, a cron time that does not exist that day is skipped, not moved.
:::

Create a schedule that stays paused until you resume it:

```console
$ velero schedule create apps-weekly --schedule="@every 168h" --include-namespaces apps --paused
```

List schedules with their last backup time and paused state:

```console
$ velero schedule get
```

Pause a schedule during a migration or maintenance window:

```console
$ velero schedule pause apps-daily
```

Resume it:

```console
$ velero schedule unpause apps-daily
```

Run one backup from a schedule's template now:

```console
$ velero backup create --from-schedule apps-daily
```

Describe a schedule, including the template it applies to each backup:

```console
$ velero schedule describe apps-daily
```

:::caution
`--use-owner-references-in-backup` makes the Schedule the owner of its Backup resources. Deleting the Schedule then makes Kubernetes delete those Backup resources, while the stored backup data and snapshots remain. Velero's sync recreates the resources from the bucket, and Kubernetes garbage collection deletes them again. Leave the option off unless your GitOps tooling accounts for this. To delete retained recovery data, use `velero backup delete`.
:::

Delete a schedule and keep its backups:

```console
$ velero schedule delete apps-daily --confirm
```

## Restore

A restore reads one backup's tarball from the bucket and creates the objects in the current cluster, in a fixed order. By default it skips any object that already exists. Volumes come back by the same path that backed them up.

### Restore a Backup

Restore an entire backup:

```console
$ velero restore create --from-backup apps-backup --wait
```

Give the restore a name, instead of the default `<backup>-<timestamp>`:

```console
$ velero restore create apps-restore-1 --from-backup apps-backup
```

Restore from a schedule's most recent `Completed` backup:

```console
$ velero restore create --from-schedule apps-daily
```

Accept the most recent `PartiallyFailed` backup when no better backup exists:

```console
$ velero restore create --from-schedule apps-daily --allow-partially-failed
```

### Choose What to Restore

Restore into a different namespace, with `old:new` pairs:

```console
$ velero restore create --from-backup apps-backup --namespace-mappings apps:apps-restored
```

Restore only some namespaces from a backup of several:

```console
$ velero restore create --from-backup full-backup --include-namespaces apps,shared
```

Restore only specific resource types:

```console
$ velero restore create --from-backup apps-backup --include-resources persistentvolumeclaims,persistentvolumes
```

Restore only objects that match a label:

```console
$ velero restore create --from-backup apps-backup --selector app=web
```

Overwrite existing objects instead of skipping them. Velero tries to update each object, and skips it when the update fails:

```console
$ velero restore create --from-backup apps-backup --existing-resource-policy update
```

Skip restoring volumes from snapshots. This does not turn off file system restore: pods with file system backups still get their data back:

```console
$ velero restore create --from-backup apps-backup --restore-volumes=false
```

Keep the NodePort values that Services had at backup time:

```console
$ velero restore create --from-backup apps-backup --preserve-nodeports
```

Leave cluster-scoped resources out of a restore:

```console
$ velero restore create --from-backup full-backup --include-cluster-resources=false
```

### Check a Restore

Watch a restore's progress:

```console
$ velero restore get
```

Describe a restore, including warnings and errors by namespace:

```console
$ velero restore describe apps-restore-1 --details
```

Read the restore log once the restore has finished:

```console
$ velero restore logs apps-restore-1
```

`already exists` warnings are normal: Velero found the object and left it alone. Errors are not normal. Each error is an object that was not restored, and a restore with any error finishes `PartiallyFailed`.

Delete a Restore resource with its log and result files. The restored objects stay:

```console
$ velero restore delete apps-restore-1 --confirm
```

### Restore Into Existing Volumes

By default, Velero restores volume data only into volumes it creates, and leaves an existing PVC (PersistentVolumeClaim) untouched. Since v1.19, `--existing-volume-data-policy` changes that for file system backups and data mover backups:

- `full` overwrites the existing volume with the backup.
- `incremental` writes only the data that differs.

Both overwrite data in place. First stop every pod that uses the volume, and take a backup of its current contents.

Restore volume data into the existing PVCs of a stopped application:

```console
$ velero restore create --from-backup apps-backup --existing-volume-data-policy incremental
```

### Change the Restore Order

Velero restores resources in an order that puts dependencies first: CustomResourceDefinitions, Namespaces, StorageClasses, VolumeSnapshotClasses, VolumeSnapshotContents, VolumeSnapshots, DataUploads, PersistentVolumes, PersistentVolumeClaims, ClusterRoles, Roles, ServiceAccounts, ClusterRoleBindings, RoleBindings, Secrets, ConfigMaps, LimitRanges, PriorityClasses, Pods, ReplicaSets, Cluster API ClusterClasses, Endpoints, Services, then everything else alphabetically, then a short list of cluster lifecycle types. The only way to change it is to add `--restore-resource-priorities` to the `velero server` arguments in the Deployment. The change applies to every later restore.

Edit the server arguments:

```console
$ kubectl edit deployment/velero -n velero
```

## Back Up Volume Data

The backups so far copy API objects. A PVC object without its data is an empty disk after restore, so this section covers getting the bytes into the backup. Velero supports several volume paths at once and chooses one per volume, so pick the path per workload, not per cluster.

| Path | Where the Data Lives | When It Applies |
| --- | --- | --- |
| Provider snapshot | In the storage provider, outside the bucket | Same provider, same region, native plugin installed |
| CSI snapshot | In the storage provider as a VolumeSnapshotContent | Any CSI driver with v1 snapshot support, same cluster or a cluster with the same driver |
| CSI snapshot data movement | In the bucket, in a Kopia repository | Restore anywhere that reaches the bucket; `--snapshot-move-data` |
| File system backup | In the bucket, in a Kopia repository | Any volume a pod mounts; no snapshot support needed |

A snapshot is crash-consistent: it holds exactly what was on disk at one instant, as if the power had been cut. File system backup reads the live file system for as long as the upload takes, so files can change during the read. It is less consistent unless a hook quiesces the application first, which means pausing its writes (see [Backup and Restore Hooks](#backup-and-restore-hooks)).

Snapshots are fast and cheap in the provider, but they do not help in a disaster if the provider is what failed. Data movement and file system backup put the data in the bucket, beside the API objects.

### CSI Snapshots

CSI support is part of Velero since v1.14. You turn it on with a feature flag at install time.

Install with CSI support:

```console
$ velero install --features=EnableCSI --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.example.test:9000
```

Tell the CLI the feature is on, so `describe` shows CSI snapshot status:

```console
$ velero client config set features=EnableCSI
```

Velero needs a VolumeSnapshotClass (the CSI object that says how a driver takes snapshots) for each driver. When nothing more specific is set, it picks the class labeled `velero.io/csi-volumesnapshot-class="true"`. If no class carries that label, it picks the class annotated `snapshot.storage.kubernetes.io/is-default-class: "true"`. If the driver has only one class, it uses that one. Label exactly one class per driver:

```console
$ kubectl label volumesnapshotclass <class> velero.io/csi-volumesnapshot-class="true"
```

Three settings choose a class more specifically than the label. From strongest to weakest: an annotation on the PVC, a `snapshotClass` in a volume policy, and an annotation `velero.io/csi-volumesnapshot-class_<driver-name>: <class>` on the Backup or Schedule. Override the class for one PVC:

```console
$ kubectl annotate pvc <pvc> -n <namespace> velero.io/csi-volumesnapshot-class=<class>
```

Move snapshot contents into the bucket, so a restore does not depend on the provider:

```console
$ velero backup create apps-moved --include-namespaces apps --snapshot-move-data
```

Watch the data movers work, one DataUpload per volume:

```console
$ kubectl -n velero get datauploads -l velero.io/backup-name=apps-moved -w
```

Watch the matching DataDownloads during a restore:

```console
$ kubectl -n velero get datadownloads -l velero.io/restore-name=<restore-name> -w
```

CSI snapshots live only as long as the backup, whatever the VolumeSnapshotClass deletion policy says. When the backup expires or is deleted, Velero sets the VolumeSnapshotContent's deletion policy to `Delete` and deletes the VolumeSnapshot, which deletes the snapshot in the storage provider.

### File System Backup With Kopia

The node agent mounts each pod volume from the node's kubelet directory and uploads its files into a Kopia repository in the bucket, one repository per namespace. Some Kubernetes distributions need a change to the node agent first (see [File System Backups Fail on Some Kubernetes Distributions](#file-system-backups-fail-on-some-kubernetes-distributions)).

By default, a volume is included only when its pod opts in. Annotate the pod with the volume names. Use the `volumes[].name` in the pod spec, not the PVC name:

```console
$ kubectl annotate pod <pod> -n <namespace> backup.velero.io/backup-volumes=data,logs
```

Reverse the default for one backup, so every volume is included unless excluded:

```console
$ velero backup create apps-fs --include-namespaces apps --default-volumes-to-fs-backup
```

Exclude a volume from a backup that includes every volume:

```console
$ kubectl annotate pod <pod> -n <namespace> backup.velero.io/backup-volumes-excludes=cache
```

To make "include every volume" the server default, pass `--default-volumes-to-fs-backup` at install time. A volume handled by file system backup is not also snapshotted. Each volume uses one path or the other.

Check which volumes were uploaded:

```console
$ kubectl -n velero get podvolumebackups -l velero.io/backup-name=apps-fs
```

Find volumes a backup skipped:

```console
$ velero backup logs apps-fs | grep "skipped PVs"
```

List the repositories and whether each is ready:

```console
$ velero repo get
```

On restore, Velero adds a `restore-wait` init container to each pod. It holds the pod until every volume has been written, then lets the application containers start. The init container runs the Velero server image.

Know these limits before you rely on file system backup:

- `hostPath` volumes are not supported. Local PersistentVolumes are.
- A volume is reachable only while a pod mounts it, so a PVC that no pod uses is skipped.
- By default, every repository uses the same built-in encryption password, so anyone who can read the bucket can read the data. Set your own password before the first file system or data mover backup (see the command below). If you change it after the first backup, Velero can no longer read the older backups.
- When a large file changes a little, Kopia reads the whole file again to find the changed blocks.

Set your own repository password in the `repository-password` key of the `velero-repo-credentials` Secret. Run this once, after the install and before the first volume backup, and store the password where you can find it during a recovery:

```console
$ kubectl -n velero patch secret velero-repo-credentials --type merge -p '{"stringData":{"repository-password":"<repository-password>"}}'
```

A new cluster that restores from the same bucket needs the same password in the same Secret.

### Tune Node Agent Performance

Large volumes and millions of small files make the node agent slow or get it killed. The node agent installs with no CPU or memory requests or limits, so it competes with workloads on busy nodes. Velero's own tests show Kopia using more than 1 GB of memory on millions of small files, and timing out on large volumes with one CPU core. Set explicit values sized for your largest volume.

Set node agent resources at install time:

```console
$ velero install --use-node-agent --node-agent-pod-cpu-request 1 --node-agent-pod-mem-request 2Gi --node-agent-pod-cpu-limit 4 --node-agent-pod-mem-limit 4Gi --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero
```

By default, each node processes one volume at a time. To allow more, save this as `node-agent-config.json`. `globalConfig` sets the number for every node, and each `perNodeConfig` entry sets a different number for the nodes its selector matches:

```json
{
  "loadConcurrency": {
    "globalConfig": 2,
    "perNodeConfig": [
      {
        "nodeSelector": {
          "matchLabels": { "kubernetes.io/hostname": "big-node-1" }
        },
        "number": 4
      }
    ]
  }
}
```

Create the ConfigMap from it, then name the ConfigMap at install time with `--node-agent-configmap`:

```console
$ kubectl create cm node-agent-config -n velero --from-file=node-agent-config.json
```

Upload more files in parallel within one volume:

```console
$ velero backup create apps-fs --include-namespaces apps --default-volumes-to-fs-backup --parallel-files-upload=8
```

Since v1.19, at most five data mover operations wait in a preparation queue at once (`prepareQueueLength` in the same ConfigMap), so pending data mover pods cannot fill the cluster. Earlier versions had no limit.

Each volume operation times out after 240 minutes by default. Raise the timeout when volumes are large:

```console
$ velero install --use-node-agent --pod-volume-operation-timeout 8h --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero
```

## Backup and Restore Hooks

A file system backup of a busy database can capture half-written files. A hook fixes that: it runs a command inside a container at a fixed point in the backup or restore. Backup hooks pause an application's writes before its volume is read, and resume them after. Restore hooks wait for an application to start, then prepare or check its data.

### Backup Hooks

Pre hooks run before any volume work for that pod. Post hooks run after it. Declare hooks as pod annotations or in the Backup spec. When both exist, the spec wins.

The examples in this section follow one application: database pods labeled `app=db` in the `apps` namespace. Each pod runs a PostgreSQL container named `postgres` and a sidecar container named `fsfreeze`. Both mount the volume named `data`, the sidecar at `/var/lib/data`. The sidecar must run privileged (`securityContext.privileged: true`) and contain the `fsfreeze` tool, because freezing a file system needs that access on the node. Velero's nginx example with a persistent volume shows this sidecar pattern (see [Sources](#sources)).

This example uses annotations to freeze the file system before Velero reads the volume, and unfreeze it after:

```console
$ kubectl annotate pod -n apps -l app=db pre.hook.backup.velero.io/command='["/sbin/fsfreeze", "--freeze", "/var/lib/data"]' pre.hook.backup.velero.io/container=fsfreeze post.hook.backup.velero.io/command='["/sbin/fsfreeze", "--unfreeze", "/var/lib/data"]' post.hook.backup.velero.io/container=fsfreeze
```

The same hook pair in a Backup spec:

```yaml
apiVersion: velero.io/v1
kind: Backup
metadata:
  name: db-backup
  namespace: velero
spec:
  includedNamespaces:
  - apps
  defaultVolumesToFsBackup: true
  hooks:
    resources:
    - name: freeze-db
      includedNamespaces:
      - apps
      labelSelector:
        matchLabels:
          app: db
      pre:
      - exec:
          container: fsfreeze
          command:
          - /sbin/fsfreeze
          - --freeze
          - /var/lib/data
          onError: Fail
          timeout: 60s
      post:
      - exec:
          container: fsfreeze
          command:
          - /sbin/fsfreeze
          - --unfreeze
          - /var/lib/data
          onError: Continue
```

- Each entry under `resources` is one hook set for one selection of pods. Several sets can target different applications.
- `container` defaults to the pod's first container. The command runs without a shell unless you start it with one.
- `onError: Fail` records the hook failure against the backup. `Continue` logs the failure and moves on. The default is `Fail`.
- `timeout` is how long to wait for the command. The default is 30 seconds.
- While the file system is frozen, every write to it blocks. Keep the backup of a frozen volume short, and check that the post hook ran.

:::caution
A database lock or transaction that a hook opens through a client session (for example `FLUSH TABLES WITH READ LOCK`) ends when the hook's shell exits, which is before Velero reads the volume. To pause writes, use a command whose effect lasts after it exits: `fsfreeze`, a storage-level flush, or a dump that the pre hook writes into the volume. Prove it works by restoring.
:::

Check hook results after the backup:

```console
$ velero backup describe db-backup
```

Find the hook commands in the log:

```console
$ velero backup logs db-backup | grep hookCommand
```

### Restore Hooks

Restore hooks come in two kinds. An init hook adds an init container to restored pods, so you can prepare or fix a volume before the application starts. An exec hook runs a command in a restored container once the container is running.

This Restore restores `db-backup` and targets the same `app=db` pods. Its init hook mounts the `data` volume and removes stale PID files before the database starts. Its exec hook then waits in the `postgres` container until PostgreSQL accepts connections:

```yaml
apiVersion: velero.io/v1
kind: Restore
metadata:
  name: db-restore
  namespace: velero
spec:
  backupName: db-backup
  hooks:
    resources:
    - name: db-fixup
      includedNamespaces:
      - apps
      labelSelector:
        matchLabels:
          app: db
      postHooks:
      - init:
          initContainers:
          - name: restore-fixup
            image: alpine:3.20
            volumeMounts:
            - mountPath: /restores/data
              name: data
            command:
            - /bin/sh
            - -c
            - rm -f /restores/data/*.pid
      - exec:
          container: postgres
          waitForReady: true
          waitTimeout: 5m
          execTimeout: 1m
          onError: Fail
          command:
          - /bin/bash
          - -c
          - 'while ! pg_isready; do sleep 1; done'
```

- `init` hooks run before the application containers, and after the `restore-wait` init container that file system backup adds.
- `exec` hooks default to `onError: Continue`, a 30-second `execTimeout` and no `waitTimeout`. `waitForReady: true` waits for the container's readiness probe to pass, not only for the container to start.

You can also set restore hooks as annotations on the pod before it is backed up:

- Init hooks: `init.hook.restore.velero.io/container-image`, `init.hook.restore.velero.io/container-name` and `init.hook.restore.velero.io/command`.
- Exec hooks: `post.hook.restore.velero.io/container`, `post.hook.restore.velero.io/command`, `post.hook.restore.velero.io/on-error`, `post.hook.restore.velero.io/exec-timeout`, `post.hook.restore.velero.io/wait-timeout` and `post.hook.restore.velero.io/wait-for-ready`.

Save the Restore above as `db-restore.yaml` and apply it:

```console
$ kubectl apply -f db-restore.yaml
```

## Migrate a Workload Between Clusters

Migration uses the same backup and restore you already know, across two clusters. You take a backup in the source cluster and restore it in the target cluster, with both Velero installations pointed at the same bucket. The target syncs the backup from the bucket within one sync period and can then restore it.

Check these limits first:

- The target cannot run an older Kubernetes version than the source.
- Every API group version in the backup must exist in the target.
- Provider snapshots do not cross providers or regions. Volumes going to a different cloud or site need file system backup or CSI snapshot data movement.
- Both clusters must resolve and reach the same object store endpoint. The examples use `http://minio.example.test:9000`, outside both clusters. A cluster-local Service name such as `minio.velero.svc` resolves separately inside each cluster, so it reaches the source's store from the target only if you configure a route or Service for it.

A backup is a point-in-time copy. Any write the source accepts after the final backup is missing from the target. This procedure stops writes on the source before the final backup and keeps them stopped until traffic moves, so no accepted write is lost. Your downtime runs from stopping writes until the target serves traffic. If the application cannot stop writing for that long, move its data with the application's own replication and final synchronization instead, and use Velero for the Kubernetes objects.

The commands change cluster context twice. Run each one in the context its lead-in names, and check with `kubectl config current-context` when in doubt.

Switch your kubeconfig to the source cluster:

```console
$ kubectl config use-context <source-context>
```

On the source cluster, confirm the location is `Available`:

```console
$ velero backup-location get
```

On the source cluster, pause the schedules so no further backups land in the shared location during the cutover:

```console
$ velero schedule pause --all
```

On the source cluster, stop writes: put the application into its read-only or maintenance mode, or stop the clients that write to it. Do not scale the workload to zero if you use file system backup, because the node agent reads volumes through the running pods. Confirm with the application's own check that it accepts no writes before you continue.

On the source cluster, take the final backup with volume data placed in the bucket:

```console
$ velero backup create apps-migrate --include-namespaces apps --snapshot-move-data --wait
```

Or, without CSI snapshot support, use file system backup:

```console
$ velero backup create apps-migrate --include-namespaces apps --default-volumes-to-fs-backup --wait
```

On the source cluster, confirm the backup finished `Completed` with zero errors and holds volume data:

```console
$ velero backup describe apps-migrate --details
```

Switch your kubeconfig to the target cluster:

```console
$ kubectl config use-context <target-context>
```

On the target cluster, install Velero against the same endpoint, bucket and prefix that the source uses. Leave out `--prefix` if the source has none. If the store uses a private certificate authority, add the same `--cacert` bundle the source uses:

```console
$ velero install --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --prefix cluster-a --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --features=EnableCSI --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.example.test:9000 --wait
```

If the source uses its own repository password, set the same password in the target's `velero-repo-credentials` Secret now, with the command in [File System Backup With Kopia](#file-system-backup-with-kopia).

Make the target's view of the shared location read-only, so the target cannot delete or expire the source's backups:

```console
$ kubectl patch backupstoragelocation default --namespace velero --type merge --patch '{"spec":{"accessMode":"ReadOnly"}}'
```

On the target cluster, confirm the location is `Available` before you wait for the sync. `Unavailable` here means the target cannot reach or authenticate to the store (see [Backup Location Shows Unavailable](#backup-location-shows-unavailable)):

```console
$ velero backup-location get
```

Wait for the backup to appear. The default sync period is 1 minute:

```console
$ velero backup describe apps-migrate
```

Restore it:

```console
$ velero restore create --from-backup apps-migrate --wait
```

Confirm the restore finished `Completed` with zero errors:

```console
$ velero restore describe apps-migrate-<timestamp>
```

Check the workload itself, not only Velero:

```console
$ kubectl get pods,pvc -n apps
```

Validate the application on the target with a check that reads real data, then switch traffic to the target. Keep the source unable to accept writes throughout, and after the switch, scale the source workload down so it cannot take writes by mistake.

Once the target owns the workload, give its location write access and create its own schedules under a new prefix, so the two clusters never write into the same path.

## Run a Disaster Recovery Drill

You do not know a backup works until you have restored it. A drill proves the whole loop: backup present, restore clean, application working on restored data. Run this drill on a schedule, in a scratch namespace or a scratch cluster, and keep the filled-in checklist.

Confirm the schedule has been producing `Completed` backups:

```console
$ velero backup get --selector velero.io/schedule-name=apps-daily
```

Pick the newest backup and confirm it holds volume data. Look for Pod Volume Backups or CSI Snapshots in the details:

```console
$ velero backup describe apps-daily-<timestamp> --details
```

Make the location read-only, so nothing new lands and nothing expires during the drill:

```console
$ kubectl patch backupstoragelocation default --namespace velero --type merge --patch '{"spec":{"accessMode":"ReadOnly"}}'
```

Restore into a scratch namespace, not over the live one. The restore is named `drill-<date>`, for example `drill-20261212`:

```console
$ velero restore create drill-$(date +%Y%m%d) --from-backup apps-daily-<timestamp> --namespace-mappings apps:apps-drill --wait
```

Check the restore for errors:

```console
$ velero restore describe drill-<date>
```

Check that the volumes came back with data:

```console
$ kubectl -n velero get podvolumerestores -l velero.io/restore-name=drill-<date>
```

Prove the application works, with a check that reads real data:

```console
$ kubectl -n apps-drill exec deploy/<deployment> -- <read-only-health-command>
```

Return the location to read-write:

```console
$ kubectl patch backupstoragelocation default --namespace velero --type merge --patch '{"spec":{"accessMode":"ReadWrite"}}'
```

:::caution
The next command deletes the scratch namespace and everything in it. Check that the name is `apps-drill`, not `apps`.
:::

Delete the scratch namespace:

```console
$ kubectl delete namespace apps-drill
```

Record the drill:

| Check | Result |
| --- | --- |
| Backup used (name and completion time) | Fill in |
| Backup phase `Completed`, errors 0 | Yes or No |
| Volume data present in backup details | Yes or No |
| Location set `ReadOnly` before restore | Yes or No |
| Restore phase `Completed`, errors 0 | Yes or No |
| Every expected PVC bound and non-empty | Yes or No |
| Application health check passed on restored data | Yes or No |
| Time from restore create to application healthy | Fill in |
| Location returned to `ReadWrite` | Yes or No |
| Scratch namespace removed | Yes or No |

The time row is your measured recovery time. Compare it with the recovery time objective you wrote down ([the Backup and Recovery manual](/docs/backup_recovery/#rpo-and-rto) defines both recovery objectives). If it grows between drills, the data grew or the node agent lacks CPU or memory (see [Tune Node Agent Performance](#tune-node-agent-performance)).

### Recover Into a New Cluster

In a real disaster the original cluster is gone. The backups are still in the bucket only if the object store sat outside that cluster's failure domain (see [Deploy Velero](#deploy-velero)). When it did, the steps are the same as the target side of [Migrate a Workload Between Clusters](#migrate-a-workload-between-clusters):

1. Install Velero in the new cluster against the same bucket and prefix, with the same install command. If you set your own repository password, set the same one in the new cluster before you restore volume data (see [File System Backup With Kopia](#file-system-backup-with-kopia)).
2. Set the location to `ReadOnly`, so nothing in the bucket expires while you recover.
3. Wait one sync period, then confirm the backups appear with `velero backup get`.
4. Restore, then check the restore and the workload as in the drill above.

Restore the newest `Completed` backup of a schedule:

```console
$ velero restore create --from-schedule apps-daily --wait
```

When the workload is back, return the location to `ReadWrite` and confirm the schedules exist and run.

## Monitor Velero

Scheduled backups fail silently unless something watches them. The server exposes Prometheus metrics on port 8085, and records every job as a resource with a phase. Watch both. [The Prometheus manual](/docs/prometheus/) covers scraping and alert rules.

Forward a local port to the metrics endpoint:

```console
$ kubectl -n velero port-forward deploy/velero 8085:8085
```

Fetch the metrics:

```console
$ curl -s http://localhost:8085/metrics | grep '^velero_'
```

Alert on these metrics:

| Metric | Alert When |
| --- | --- |
| `velero_backup_last_successful_timestamp` | Older than one schedule interval for a schedule |
| `velero_backup_failure_total` | Increasing |
| `velero_backup_partial_failure_total` | Increasing |
| `velero_backup_last_status` | 0 for a schedule (1 is success) |
| `velero_backup_location_status_gauge` | 0 (1 is `Available`) |
| `velero_restore_failed_total` | Increasing |
| `velero_repo_maintenance_failure_total` | Increasing |
| `velero_backup_duration_seconds` | Approaching the schedule interval |

Node agent metrics carry a `podVolume_` prefix, for example `podVolume_data_upload_failure_total` and `podVolume_pod_volume_operation_latency_seconds`.

### Read Backup and Restore Phases

A backup moves through phases. Only `Completed`, `PartiallyFailed`, `Failed` and `FailedValidation` are final:

| Phase | Meaning |
| --- | --- |
| `New`, `Queued`, `ReadyToStart` | Accepted, waiting for a worker |
| `FailedValidation` | The spec was rejected; nothing ran |
| `InProgress` | Objects and volumes being processed |
| `WaitingForPluginOperations` | Objects done; snapshots or data movers still running |
| `Finalizing` | Final metadata being written |
| `Completed` | Done, no errors |
| `PartiallyFailed` | Done, but at least one item or volume failed |
| `Failed` | Did not complete |
| `Deleting` | A DeleteBackupRequest is being processed |

Restores use the same phase names, except `Queued`, `ReadyToStart` and `Deleting`. The phases `WaitingForPluginOperationsPartiallyFailed` and `FinalizingPartiallyFailed` mean errors have already occurred, and the job will end `PartiallyFailed`.

Treat `PartiallyFailed` as a failure for the items that matter. The objects it wrote are valid and restorable, but something you asked for is missing. Only the log tells you what.

### Check for Problems

Count errors and warnings across recent backups:

```console
$ velero backup get
```

List backups the garbage collector could not delete:

```console
$ kubectl -n velero get backups -l velero.io/gc-failure
```

Check the maintenance history of a repository:

```console
$ kubectl -n velero describe backuprepository <repository>
```

Collect a support bundle with server, node agent and plugin logs, plus the logs of one backup and one restore:

```console
$ velero debug --backup <backup-name> --restore <restore-name>
```

## Install Without Internet Access

In a disconnected (air-gapped) cluster, nodes cannot pull images from Docker Hub. You copy the images across on media, push them to a private registry the cluster can pull from, and point the install at that registry. The cluster must also reach an object store. The CLI never needs the internet. [The Harbor manual](/docs/harbor/) covers running a private registry.

The images for Velero v1.19.0 with the AWS plugin are `velero/velero:v1.19.0` and `velero/velero-plugin-for-aws:v1.15.0`, both on Docker Hub. The `restore-wait` init container that file system backup adds uses the server image by default, so you need no separate helper image.

On the connected machine, pull the server image for the cluster's architecture:

```console
$ docker pull --platform linux/amd64 velero/velero:v1.19.0
```

Pull the plugin:

```console
$ docker pull --platform linux/amd64 velero/velero-plugin-for-aws:v1.15.0
```

Save both images to one archive for transfer:

```console
$ docker save -o velero-images.tar velero/velero:v1.19.0 velero/velero-plugin-for-aws:v1.15.0
```

On the disconnected side, load the archive:

```console
$ docker load -i velero-images.tar
```

Tag the server image for the private registry:

```console
$ docker tag velero/velero:v1.19.0 registry.example.com/velero/velero:v1.19.0
```

Push it:

```console
$ docker push registry.example.com/velero/velero:v1.19.0
```

Tag and push the plugin image the same way. Then install, naming both images:

```console
$ velero install --image registry.example.com/velero/velero:v1.19.0 --plugins registry.example.com/velero/velero-plugin-for-aws:v1.15.0 --provider aws --bucket velero --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=https://minio.example.com:9000 --cacert ./minio-ca.pem --wait
```

`--image` sets the image for both the server Deployment and the node agent DaemonSet. `--cacert` installs the CA bundle the plugin uses to verify a MinIO certificate from a private certificate authority. The other option, `insecureSkipTLSVerify="true"` in the location config, turns off certificate checks and is for a lab only.

Confirm which images the server pod uses:

```console
$ kubectl -n velero get deploy velero -o jsonpath='{.spec.template.spec.initContainers[*].image}{"\n"}{.spec.template.spec.containers[*].image}{"\n"}'
```

### Manage Plugins

Plugins run as init containers on the server pod. Adding or removing one restarts the server, which fails any backup or restore in progress.

Add a plugin to a running install from the private registry:

```console
$ velero plugin add registry.example.com/velero/velero-plugin-for-aws:v1.15.0
```

List the plugins the server loaded:

```console
$ velero plugin get
```

Remove a plugin by its init container name or its image:

```console
$ velero plugin remove velero-plugin-for-aws
```

## Upgrade Velero

Upgrade one minor version at a time. The v1.19 upgrade procedure starts from a running v1.18.x. From an older release, follow each minor version's upgrade page first.

Before you start:

- Check the compatibility matrix for your Kubernetes version.
- Read the release's breaking changes. For v1.19 they are the Restic removal (see [Old File System Backups Disappear After Upgrading to 1.19](#old-file-system-backups-disappear-after-upgrading-to-119)), the ignored `credentialsFile` field, the data mover queue limit, and a new hashing algorithm for new Kopia repositories. Existing repositories keep their algorithm.
- Confirm no backup or restore is `InProgress`. The server restart fails any job in progress.
- Confirm the newest scheduled backup is `Completed`.

For a CLI install, install the new CLI first, then update the CRDs from it:

```console
$ velero install --crds-only --dry-run -o yaml | kubectl apply -f -
```

Set the new server and plugin images on the Deployment:

```console
$ kubectl set image deployment/velero velero=velero/velero:v1.19.0 velero-plugin-for-aws=velero/velero-plugin-for-aws:v1.15.0 --namespace velero
```

Set the new image on the node agent:

```console
$ kubectl set image daemonset/node-agent node-agent=velero/velero:v1.19.0 --namespace velero
```

For a Helm install, change `image.tag` and the plugin image in `values.yaml` instead, and run the same `helm upgrade --install` command from [On Kubernetes With Helm](#on-kubernetes-with-helm). The chart updates the CRDs during the upgrade by default (`upgradeCRDs: true` in the chart values).

Either way, confirm the client and server report the same version:

```console
$ velero version
```

In a disconnected cluster, carry the new CLI, server image and matching plugin image across together, push them to the private registry, and use the registry paths in the two `kubectl set image` commands.

## Failure Modes and Fixes

Each entry below starts from what you see. Find the matching symptom, run the command that tells the causes apart, then apply the fix.

### Backup Ends PartiallyFailed

Symptom: `velero backup get` shows `PartiallyFailed` with a non-zero `ERRORS` count. The tarball exists and is restorable, but some items or volumes are missing.

Likely causes, most common first:

1. A pre hook exited non-zero with `onError: Fail`.
2. A node agent pod was killed for memory (OOMKilled) or timed out on a large volume.
3. A snapshot failed in the storage provider.
4. A resource type in the backup needs permissions the Velero service account lacks.

Read the error summary:

```console
$ velero backup describe <backup> --details
```

Find the failing items in the log:

```console
$ velero backup logs <backup> | grep -i error
```

If the errors are pod volume backups, read their status:

```console
$ kubectl -n velero get podvolumebackups -l velero.io/backup-name=<backup> -o yaml
```

Then read the node agent log on the node that owned the volume:

```console
$ kubectl -n velero logs ds/node-agent
```

Fix the cause and take a new backup. Velero does not retry a finished backup. For memory and timeouts, see [Tune Node Agent Performance](#tune-node-agent-performance).

### Backup or Restore Stuck InProgress

Symptom: a backup or restore has been `InProgress` far longer than its data size explains, and nothing is moving.

Check whether the server is alive and still working on it:

```console
$ kubectl -n velero logs deploy/velero --since=10m
```

Check whether data movers or pod volume operations are still running:

```console
$ kubectl -n velero get datauploads,datadownloads,podvolumebackups,podvolumerestores
```

Velero cannot resume an interrupted backup or restore. When the server restarts, it marks every `InProgress` backup and restore `Failed` with the reason `found a backup with status "InProgress" during the server starting`, and cancels their data movers. If the server is healthy but a backup is stuck, delete the Backup resource.

:::caution
This deletes the Backup resource directly. It does not guarantee that the stored metadata, snapshots or repository data are reclaimed on the next sync. Confirm the job has stopped, inspect what the bucket holds for that backup, and use `velero backup delete` when the backup is eligible for deletion.
:::

Delete the stuck Backup resource:

```console
$ kubectl -n velero delete backup <backup>
```

Repository maintenance reclaims Kopia repository data on its own schedule. Check that the cleanup happened rather than treating the deletion as proof. Then run the job again.

For a stuck restore, restart the server so it marks the restore `Failed`. The restart also fails every other backup and restore in progress, so check the list first:

```console
$ kubectl -n velero rollout restart deployment/velero
```

Then run the restore again. If the same backup stops twice at the same point, the volume on that node is the problem: check the node agent log and the node's free disk.

### Restored Volumes Are Empty

Symptom: the restore reports `Completed`, PVCs are bound, and the volumes contain nothing.

Likely causes, most common first:

1. The backup never held volume data, usually because the pod lacked the opt-in annotation.
2. The backup used a snapshot that this cluster cannot reach.
3. The backup used snapshots and the restore ran with `--restore-volumes=false`.
4. The pod has not started yet and is still waiting in `restore-wait`.

Check whether the backup ever held volume data:

```console
$ velero backup describe <backup> --details
```

If the details show no Pod Volume Backups, no CSI Snapshots and no Data Uploads, the volumes were never backed up. In the default opt-in mode, a pod without the `backup.velero.io/backup-volumes` annotation contributes no volume data. Look for the skip in the log:

```console
$ velero backup logs <backup> | grep "skipped PVs"
```

If the backup did hold data, check the restore side:

```console
$ kubectl -n velero get podvolumerestores -l velero.io/restore-name=<restore>
```

For snapshot-based backups, confirm this cluster can reach the snapshot. A CSI VolumeSnapshotContent or a provider snapshot taken in another cluster, provider or region is not reachable. Only data movement or file system backup puts the data in the bucket. A pod stuck in `Init` on `restore-wait` is still waiting for its volume to be written.

Read the restore log for the volume names:

```console
$ velero restore logs <restore> | grep -i volume
```

To fix a backup that never held data, annotate the pods or use `--default-volumes-to-fs-backup` or `--snapshot-move-data` (see [Back Up Volume Data](#back-up-volume-data)), then take a new backup.

### Backup Location Shows Unavailable

Symptom: `velero backup-location get` shows `PHASE` `Unavailable`, new backups fail validation, and the sync stops.

Likely causes, most common first:

1. Wrong or missing credentials. After an upgrade to v1.19, a location that used `config.credentialsFile` has lost its credentials.
2. The bucket does not exist, or the key cannot list and write in it.
3. The `s3Url` does not resolve or is not reachable from inside the cluster.
4. The plugin's addressing mode (`s3ForcePathStyle`) does not match the endpoint, for example path style is off for a path-style MinIO endpoint.
5. The plugin does not trust the store's certificate.
6. The store rejects the checksums or signature the AWS plugin sends.

Read the location's message:

```console
$ kubectl -n velero describe backupstoragelocation <location>
```

Read what the server logs each time it validates the location:

```console
$ kubectl -n velero logs deploy/velero | grep -i "backupstoragelocation\|BackupStorageLocation"
```

Check the credentials Velero is using:

```console
$ kubectl -n velero get secret cloud-credentials -o jsonpath='{.data.cloud}' | base64 --decode
```

Match the message to the fix:

- Access denied or no credentials: correct the key in the Secret. If the location used `config.credentialsFile`, move the credentials into a Secret referenced by `spec.credential`.
- Bucket not found: create the bucket, or correct `bucket` and `prefix`.
- Connection or DNS errors: correct `s3Url` so it resolves from inside the cluster.
- Addressing or name-resolution errors: confirm that the plugin's addressing mode matches the endpoint. For failures that affect only downloads, also check the signed URL's host and whether your workstation can reach it (see `publicUrl` below).
- `SignatureDoesNotMatch`: the store wants a different signature version, or a node's clock is wrong.
- Checksum errors: some S3-compatible stores reject the checksums the AWS plugin sends by default. The plugin's README lists them. `checksumAlgorithm=""` in the location config turns the checksum off.
- Certificate errors: give the location the CA bundle, or, in a lab only, set `insecureSkipTLSVerify="true"` in its config.

Set the CA bundle on an existing location:

```console
$ velero backup-location set <location> --cacert ./ca.pem
```

If `velero backup describe` and the server work but `describe --details` or `velero backup logs` fails, the problem is `publicUrl`. The CLI downloads through a signed URL built from `publicUrl` when set, otherwise from `s3Url`, and that address must be reachable from your workstation.

### Server Says a Plugin Cannot Be Found

Symptom: the server log or a backup's errors say `unable to locate ObjectStore plugin named velero.io/<provider>`, or the same for a VolumeSnapshotter, and locations stay `Unavailable`.

Likely causes: the plugin was never added, its image did not pull, or the location's `provider` does not match the plugin name.

List the plugins the server has loaded:

```console
$ velero plugin get
```

Confirm the plugin init container is present and its image pulled:

```console
$ kubectl -n velero describe deploy velero
```

Match the location's `provider` to a plugin name in that list. MinIO and other S3-compatible stores use `aws`. If the plugin is missing, add it:

```console
$ velero plugin add velero/velero-plugin-for-aws:v1.15.0
```

Adding or removing a plugin restarts the server pod, which fails any backup in progress. In a disconnected cluster, `ImagePullBackOff` on the init container means the plugin image is not in the private registry. Copy it there as described in [Install Without Internet Access](#install-without-internet-access).

### File System Backups Fail on Some Kubernetes Distributions

Symptom: pod volume backups fail or upload nothing on every node, while object backups work. The node agent log shows errors about the pod's volume path.

Likely causes, most common first:

1. The distribution keeps pod volumes outside the default directory. The node agent mounts `/var/lib/kubelet/pods` from each node. The Velero file system backup documentation gives these replacements:
   - RancherOS: `/opt/rke/var/lib/kubelet/pods`
   - Nutanix: `/var/nutanix/var/lib/kubelet`
   - VMware Tanzu Kubernetes Grid Integrated Edition: `/var/vcap/data/kubelet/pods`, with the `Allow Privileged` option turned on in the plan
2. The node is protected by SELinux, as on OpenShift. The path is correct, but SELinux (a Linux kernel access control system) blocks an unprivileged node agent from reading it.

Check the host path the node agent mounts:

```console
$ kubectl -n velero get daemonset node-agent -o jsonpath='{.spec.template.spec.volumes[*].hostPath.path}{"\n"}'
```

Compare it with the kubelet root directory on a node. If they differ, edit the DaemonSet and change the `hostPath` `path` to the node's real pod directory:

```console
$ kubectl -n velero edit daemonset node-agent
```

On OpenShift, run the node agent in privileged mode instead. First allow the `velero` service account to use the `privileged` security context constraint (SCC, the OpenShift policy that controls what a pod may do on its node):

```console
$ oc adm policy add-scc-to-user privileged -z velero -n velero
```

Then install with `--privileged-node-agent` added to your usual `velero install` command:

```console
$ velero install --use-node-agent --privileged-node-agent --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero
```

### Backup Does Not Appear in the Other Cluster

Symptom: you took a backup in one cluster, and `velero backup get` in another cluster does not list it.

Likely causes, most common first:

1. The sync has not run yet. It runs every minute by default.
2. The second cluster's location is `Unavailable`, so the sync cannot read the bucket.
3. The two locations use a different bucket or `prefix`.
4. The backup used Restic, and v1.19 ignores Restic backups during sync.

Check the location in the second cluster:

```console
$ velero backup-location get
```

Compare its bucket and prefix with the source location:

```console
$ kubectl -n velero get backupstoragelocation default -o jsonpath='{.spec.objectStorage}{"\n"}'
```

Fix the location so both clusters use the same bucket and prefix, wait one sync period, and list backups again. For an `Unavailable` location, see [Backup Location Shows Unavailable](#backup-location-shows-unavailable). For Restic backups, see [Old File System Backups Disappear After Upgrading to 1.19](#old-file-system-backups-disappear-after-upgrading-to-119).

### Restore Completes but Existing Objects Do Not Change

Symptom: the restore finishes `Completed`, the log shows `already exists` warnings, and the objects in the cluster still hold their current values, not the backed-up ones.

Cause: by default, a restore skips any object that already exists. This is expected behavior, not an error.

Read the `already exists` warnings in the restore details:

```console
$ velero restore describe <restore> --details
```

To overwrite existing objects, restore again with `--existing-resource-policy update`. To overwrite data in existing volumes, use `--existing-volume-data-policy` (see [Restore Into Existing Volumes](#restore-into-existing-volumes)). Or delete the objects first and restore again.

### Expired Backups Are Not Deleted

Symptom: backups past their `EXPIRES` time are still listed, and the bucket keeps growing.

Find the reason the garbage collector recorded:

```console
$ kubectl -n velero get backups -L velero.io/gc-failure
```

The label value tells you the cause:

- `BSLReadOnly`: the location is read-only, and the collector does not delete from it.
- `BSLNotFound`: the location the backup names no longer exists.
- `BSLCannotGet`: the location could not be read.

Recreate the location or set it back to `ReadWrite`. The next collection pass (hourly by default) deletes the backup.

Check the deletion requests and why they failed:

```console
$ kubectl -n velero get deletebackuprequests -o yaml
```

A request fails with `cannot delete backup because backup storage location <name> is currently in read-only mode` or `is currently in Unavailable state`, or with `backup is still in progress`. Fix the location state, then request the deletion again:

```console
$ velero backup delete <backup> --confirm
```

Deletion frees bucket space in two steps. The tarball and metadata go at once, but Kopia data is released only when a maintenance job prunes the repository. Check that maintenance succeeds:

```console
$ kubectl -n velero describe backuprepository <repository>
```

To run full maintenance more often, set `"fullMaintenanceInterval"` in the repository ConfigMap named at install with `--backup-repository-configmap`: `"fastGC"` runs it every 12 hours and `"eagerGC"` every 6 hours, instead of the default 24.

### Old File System Backups Disappear After Upgrading to 1.19

Symptom: after upgrading to v1.19, older backups are missing from `velero backup get`, restoring one ends in `FailedValidation`, or deleting one fails.

Cause: Velero v1.19 removed Restic. Backup sync ignores backups whose volume data Restic wrote, so they no longer appear in a new cluster, although their files stay in the bucket. Restores from them fail validation, and deletion requests for those already in the cluster fail.

Check which uploader each pod volume backup used:

```console
$ kubectl -n velero get podvolumebackups -o custom-columns=NAME:.metadata.name,UPLOADER:.spec.uploaderType
```

Before upgrading, make sure recent backups use Kopia and that you no longer need the Restic ones. If you must restore one after upgrading, do it from a v1.18 installation pointed at the same bucket with a read-only location. Once their retention has passed, delete the old files from the bucket by hand.

## Quick Reference

| Task | Command |
| --- | --- |
| Client version | `velero version --client-only` |
| Install against MinIO (manifests) | `velero install --provider aws --plugins <plugin-image> --bucket <bucket> --secret-file <file> --use-node-agent --use-volume-snapshots=false --backup-location-config <keys>` |
| Install against MinIO (Helm) | `helm upgrade --install velero vmware-tanzu/velero --version <x.y.z> -n velero --create-namespace -f values.yaml` |
| Install with CSI | add `--features=EnableCSI` |
| Location status | `velero backup-location get` |
| Make location read-only | `kubectl patch backupstoragelocation <bsl> -n velero --type merge --patch '{"spec":{"accessMode":"ReadOnly"}}'` |
| Back up a namespace | `velero backup create <name> --include-namespaces <ns>` |
| Back up by label | `velero backup create <name> --selector <key>=<value>` |
| Back up all volumes by file system | add `--default-volumes-to-fs-backup` |
| Move CSI snapshot data to bucket | add `--snapshot-move-data` |
| Choose the snapshot class for a driver | `kubectl label volumesnapshotclass <class> velero.io/csi-volumesnapshot-class="true"` |
| Opt a pod volume into file system backup | `kubectl annotate pod <pod> -n <ns> backup.velero.io/backup-volumes=<volume>` |
| Set the repository password (before first volume backup) | `kubectl -n velero patch secret velero-repo-credentials --type merge -p '{"stringData":{"repository-password":"<repository-password>"}}'` |
| Set retention | add `--ttl 168h0m0s` |
| List backups | `velero backup get` |
| Inspect a backup | `velero backup describe <name> --details` |
| Backup log | `velero backup logs <name>` |
| Delete a backup | `velero backup delete <name> --confirm` |
| Nightly schedule | `velero schedule create <name> --schedule="0 1 * * *" --include-namespaces <ns>` |
| Pause and resume | `velero schedule pause <name>`, `velero schedule unpause <name>` |
| Pause every schedule | `velero schedule pause --all` |
| Backup from schedule now | `velero backup create --from-schedule <schedule>` |
| Full restore | `velero restore create --from-backup <backup> --wait` |
| Restore latest from schedule | `velero restore create --from-schedule <schedule>` |
| Restore to another namespace | add `--namespace-mappings <old>:<new>` |
| Restore some resources | add `--include-resources <resource.group>` |
| Overwrite existing objects | add `--existing-resource-policy update` |
| In-place volume restore | add `--existing-volume-data-policy incremental` |
| Inspect a restore | `velero restore describe <name> --details` |
| Restore log | `velero restore logs <name>` |
| Volume upload progress | `kubectl -n velero get podvolumebackups,datauploads` |
| Repositories | `velero repo get` |
| Plugins loaded | `velero plugin get` |
| Metrics | `kubectl -n velero port-forward deploy/velero 8085:8085` |
| Support bundle | `velero debug --backup <name>` |
| Upgrade CRDs | `velero install --crds-only --dry-run -o yaml \| kubectl apply -f -` |
| Uninstall | `velero uninstall --force` |

| Default | Value |
| --- | --- |
| Backup retention (`--ttl`) | `720h0m0s` (30 days) |
| Bucket sync period | 1 minute |
| Garbage collection pass | Hourly |
| Volume operation timeout | 240 minutes |
| Volumes processed at once per node | 1 |
| Data mover prepare queue (v1.19) | 5 operations |
| Backup hook timeout | 30 seconds |
| Metrics port | 8085 |
| Full repository maintenance | Every 24 hours |

## Sources

- [Velero v1.19 documentation](https://velero.io/docs/v1.19/): concepts, install options and server defaults.
- [Velero v1.19.0 release notes](https://github.com/velero-io/velero/releases/tag/v1.19.0): release date, Restic removal, `credentialsFile`, prepare queue, Kopia hashing, repository move to `velero-io`.
- [Velero releases](https://github.com/velero-io/velero/releases): v1.18.5 patch release date.
- [Upgrading to Velero 1.19](https://velero.io/docs/v1.19/upgrade-to-1.19/): upgrade steps and image tags.
- [MinIO setup](https://velero.io/docs/v1.19/contributions/minio/): `s3ForcePathStyle` and `publicUrl`.
- [MinIO configuration reference](https://github.com/minio/minio/blob/master/docs/config/README.md#domain): path-style requests by default, and `MINIO_DOMAIN` for virtual-host-style requests.
- [Resource filtering](https://velero.io/docs/v1.19/resource-filtering/) and [namespace glob patterns](https://velero.io/docs/v1.19/namespace-glob-patterns/): include, exclude and selector flags.
- [Restore reference](https://velero.io/docs/v1.19/restore-reference/) and [volume data in-place restore](https://velero.io/docs/v1.19/volume-data-inplace-restore/): restore order, existing resource and volume data policies.
- [File system backup](https://velero.io/docs/v1.19/file-system-backup/), [CSI snapshots](https://velero.io/docs/v1.19/csi/) and [CSI snapshot data movement](https://velero.io/docs/v1.19/csi-snapshot-data-movement/): volume paths, annotations, VolumeSnapshotClass selection, repository password, node agent host paths and privileged mode, Kopia repositories, DataUploads.
- [Node agent concurrency](https://velero.io/docs/v1.19/node-agent-concurrency/), [prepare queue length](https://velero.io/docs/v1.19/node-agent-prepare-queue-length/) and [performance guidance](https://velero.io/docs/v1.19/performance-guidance/): node agent tuning.
- [Backup hooks](https://velero.io/docs/v1.19/backup-hooks/) and [restore hooks](https://velero.io/docs/v1.19/restore-hooks/): hook annotations, spec fields and defaults.
- [Velero nginx example with a persistent volume](https://github.com/velero-io/velero/blob/v1.19.0/examples/nginx-app/with-pv.yaml): the privileged `fsfreeze` sidecar and its hook annotations.
- [Backup reference](https://github.com/velero-io/velero/blob/v1.19.0/site/content/docs/v1.19/backup-reference.md#backups-ownerreference-with-schedule): what `--use-owner-references-in-backup` deletes and the sync conflict it causes.
- [Cluster migration](https://velero.io/docs/v1.19/migration-case/) and [disaster recovery](https://velero.io/docs/v1.19/disaster-case/): procedures.
- [On-premises environments](https://velero.io/docs/v1.19/on-premises/) and [troubleshooting](https://velero.io/docs/v1.19/troubleshooting/): disconnected images, debug bundle, metrics port.
- [Velero source at v1.19.0](https://github.com/velero-io/velero/tree/v1.19.0/pkg/cmd): CLI flags, server defaults and metric names.
- [velero-plugin-for-aws](https://github.com/velero-io/velero-plugin-for-aws): plugin compatibility matrix and S3-compatible provider issues.
- [vmware-tanzu/velero on Artifact Hub](https://artifacthub.io/packages/helm/vmware-tanzu/velero) and [chart source](https://github.com/vmware-tanzu/helm-charts/tree/main/charts/velero): the official Helm chart used in Deploy Velero, its values, `upgradeCRDs` default and maintainers.

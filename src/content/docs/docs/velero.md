---
title: "Velero Field Manual"
description: "Back up, restore, migrate, and drill Kubernetes workloads against any S3-compatible store."
sidebar:
  label: "Velero"
  order: 13
---

Download the [Velero PDF](/field-manuals/velero.pdf) for offline use, the [EPUB](/field-manuals/epub/velero.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#velero-field-manual).

## About This Manual

This manual covers Velero for backing up Kubernetes workloads to an S3-compatible object store, restoring them into the same or a different cluster, migrating workloads between clusters, and proving the whole loop with a drill. It also covers volume data, hooks, monitoring, air-gapped installs and upgrades. It is for engineers who operate clusters and own their recovery. You need [the Kubernetes manual](/docs/kubernetes/) and a reachable bucket ([the Object Storage manual](/docs/object_storage/)). Backup principles such as the 3-2-1 rule, recovery objectives and drill cadence belong to [the Backup and Recovery manual](/docs/backup_recovery/); control-plane datastore snapshots belong to [the etcd manual](/docs/etcd/).

It was written against **Velero v1.19.0**, released 2026-11-23, with `velero-plugin-for-aws` v1.15.0. Clusters staying on the v1.18 line should run v1.18.5 (2026-11-30) with plugin v1.14.x. Velero v1.19 was tested on Kubernetes 1.36 and 1.37. Commands, flags and defaults were checked against the v1.19 documentation and the source at tag `v1.19.0`, most recently on 2026-12-12. Version-dependent behavior is flagged inline.

## What It Is

Velero is an open-source tool that backs up the objects in a Kubernetes cluster, and the data in its persistent volumes, to object storage outside the cluster. It runs as a server Deployment in the `velero` namespace and is driven by a `velero` command-line client. You point the server at a bucket, take a backup of some namespaces and their volumes, and restore that backup into any cluster that can reach the same bucket. For example, a nightly backup of the `apps` namespace lets you rebuild that namespace, with its data, in a fresh cluster after the original is lost.

A few terms recur throughout:

- A **BackupStorageLocation** (BSL) names the bucket and prefix where backups go.
- A **plugin** teaches Velero one storage provider's API. S3-compatible stores, MinIO included, use the AWS plugin.
- The **node agent** is a DaemonSet that reads volume data on each node.
- **Kopia** is the open-source backup engine the node agent uses to upload volume data into a deduplicated repository in the bucket.
- A **data mover** copies the contents of a CSI snapshot into that repository, so the data survives the loss of the storage system.

Velero has shipped CSI snapshot support in its core since v1.14, so there is no separate CSI plugin to install. Kopia is the only uploader: v1.19 removed the older Restic path completely, including restores from backups that used it (see [Old File System Backups Disappear After Upgrading to 1.19](#old-file-system-backups-disappear-after-upgrading-to-119)).

### What a Backup Contains

Velero copies Kubernetes API objects and, separately, the data in persistent volumes. The two travel different paths, and most surprises come from confusing them.

API objects are read from the API server, filtered by namespace, resource type, and label, and written as JSON into one gzip-compressed tarball per backup. That tarball lands in the object store under `backups/<backup-name>/` beside a `velero-backup.json` that records the Backup resource as the server saw it, including defaults. Volume data takes one of three routes: a provider snapshot (a cloud disk snapshot through a VolumeSnapshotter plugin or a CSI VolumeSnapshot), a CSI snapshot whose contents are then moved into the object store by a data mover, or a file system backup read from the live volume by the node agent and uploaded with Kopia. Only the data mover and file system backup put volume bytes into the bucket; a plain snapshot stays with the storage provider, and the bucket holds only a pointer to it.

Velero does not back up:

- Anything outside the API server: etcd itself, node configuration, container images, or data on `hostPath` volumes.
- A consistent point in time across objects. Objects created or edited while the backup runs may or may not be included.
- Resources labeled `velero.io/exclude-from-backup=true`, even when a selector would otherwise match them.
- Volume data unless a snapshot path or file system backup applies to that volume. A backup that is `Completed` can still carry no volume data.

The object store is the source of truth. Every minute by default the server syncs backups it finds in the bucket into the cluster as Backup resources, and removes `Completed` Backup resources whose files are gone. That sync is what makes a restore into a brand-new cluster possible.

Confirm what a finished backup actually contains before trusting it:

```console
$ velero backup describe <backup-name> --details
```

## Deploy Velero

Velero's server, its CRDs, and the node agent that reads volume data all run inside a Kubernetes cluster and talk to its API, so Docker Compose does not apply. Two methods apply: the project's official Helm chart, and the `velero install` CLI command, which is itself Velero's own manifest generator rather than a hand-written YAML file, so it stands in for a plain-manifest install. Both need one object storage bucket, one object store plugin, and a credentials file for that plugin; MinIO on the same network is the fully offline case and uses the AWS plugin, because MinIO speaks the S3 API. Any other S3-compatible store works the same way with its own endpoint.

Install the CLI on macOS. You need it either way: every backup, restore, and schedule command in the rest of this manual goes through it, regardless of how the server got installed.

```console
$ brew install velero
```

Elsewhere, download the release tarball for your platform from [the Velero releases page](https://github.com/velero-io/velero/releases), extract it, and move the `velero` binary onto your `PATH`:

```console
$ tar -xvf velero-v1.19.0-linux-amd64.tar.gz
```

Print the CLI version to confirm it runs:

```console
$ velero version --client-only
```

Check which cluster you are about to install into:

```console
$ kubectl config current-context
```

Write the credentials file the AWS plugin reads. The profile name is `default` unless the location config says otherwise:

```ini
[default]
aws_access_key_id = <minio-access-key>
aws_secret_access_key = <minio-secret-key>
```

### On Kubernetes With Helm

Choose Helm when the cluster already manages its other applications that way. The project publishes its own chart, [`vmware-tanzu/velero` on Artifact Hub](https://artifacthub.io/packages/helm/vmware-tanzu/velero), maintained by the Velero team at the `vmware-tanzu/helm-charts` repository; its maintainers in `Chart.yaml` are core Velero maintainers, so this is the project's chart, not a third-party fork. The chart's own release line lags the CLI: the newest chart, 12.2.5, defaults to Velero v1.18.2. Pin `image.tag` explicitly to install v1.19.0, the version the rest of this manual assumes.

Add the chart repository:

```console
$ helm repo add vmware-tanzu https://vmware-tanzu.github.io/helm-charts
```

Refresh the index:

```console
$ helm repo update
```

Save this as `values.yaml`. It reproduces the same MinIO and AWS-plugin setup as the CLI install below: the server image pinned to v1.19.0, the AWS plugin added as an init container, volume snapshots turned off because MinIO cannot serve them, and the node agent turned on for file system backups:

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
        s3Url: http://minio.velero.svc:9000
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

Install it, pinned to the chart version you confirmed, into its own namespace:

```console
$ helm upgrade --install velero vmware-tanzu/velero --version 12.2.5 -n velero --create-namespace -f values.yaml
```

Confirm the server and node agent are running:

```console
$ kubectl get pods -n velero
```

Confirm the backup storage location validated:

```console
$ velero backup-location get
```

The `PHASE` column must read `Available`. `Unavailable` within the first minute is normal; `Unavailable` after that is a credentials, URL, or TLS problem (see [When It Breaks](#when-it-breaks)).

### On Kubernetes With Manifests

The `velero install` command renders the same kind of manifests a chart would and applies them directly, so it is the manifest path for readers who do not want a Helm release for this one component. Install the server, the AWS plugin, and the node agent, against a MinIO service reachable inside the cluster:

```console
$ velero install --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.velero.svc:9000 --wait
```

Three of those flags matter more than they look. `s3ForcePathStyle="true"` is required for MinIO, which only serves path-style bucket addresses; without it Velero can upload but cannot download. `--use-volume-snapshots=false` stops the install from creating a VolumeSnapshotLocation that MinIO cannot serve. `--use-node-agent` deploys the DaemonSet that performs file system backups and data movement; leave it out and you have object backups only.

Review the manifests this command would apply, without applying them:

```console
$ velero install --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero --dry-run -o yaml
```

Confirm the server and node agent are running, and the backup storage location validated, the same way as the Helm install above.

### Verify Either Way

If the MinIO endpoint you gave the server is not reachable from your workstation, set `publicUrl` so `velero backup describe --details`, `velero backup logs`, and `velero backup download` can fetch files through a signed URL you can reach:

```console
$ kubectl patch -n velero backupstoragelocation default --type merge -p '{"spec":{"config":{"publicUrl":"https://<minio-public-address>:9000"}}}'
```

Confirm the client and server versions match:

```console
$ velero version
```

:::caution
`velero uninstall` deletes the `velero` namespace, the CRDs, and the cluster role binding; use it only for a release the CLI installed. Backup resources in the cluster disappear with the CRDs. Files in the bucket survive and sync back after a reinstall against the same bucket.
:::

Remove a CLI-installed release:

```console
$ velero uninstall --force
```

Remove a Helm-installed release instead with Helm, which carries the same caution about files surviving in the bucket:

```console
$ helm uninstall velero -n velero
```

Both paths above install against a MinIO service already reachable inside the cluster, with no TLS between Velero and the bucket. [The Object Storage manual](/docs/object_storage/) covers running that bucket with TLS and its own access credentials, and [the Secrets manual](/docs/secrets/) covers keeping the credentials file and the Helm values above out of git.

## Backup Storage Locations and Volume Snapshot Locations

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
    s3Url: http://minio.velero.svc:9000
  accessMode: ReadWrite
  backupSyncPeriod: 1m0s
  validationFrequency: 1m0s
```

- `provider` is the object store plugin name. MinIO and every other S3-compatible store use `aws`.
- `bucket` must already exist; Velero does not create it.
- `prefix` is optional. One bucket can hold several clusters when each has its own prefix.
- `credential` names a Secret in the `velero` namespace and the key inside it; omit it to use the Secret the install created. Since v1.19, Velero ignores the older `config.credentialsFile` field, so credentials must come from a Secret.
- `s3Url` is the explicit endpoint for self-hosted stores. `publicUrl` goes beside it when the CLI must download through a different address.
- `accessMode` is `ReadWrite` or `ReadOnly`. A read-only location accepts no new backups and refuses deletions, which is what you want while restoring from it.

Create a second location in a different bucket:

```console
$ velero backup-location create offsite --provider aws --bucket velero-offsite --prefix cluster-a --config region=minio,s3ForcePathStyle="true",s3Url=http://minio-offsite.example.com:9000 --access-mode ReadWrite
```

Create a location that uses its own credentials Secret:

```console
$ velero backup-location create offsite --provider aws --bucket velero-offsite --config region=minio,s3ForcePathStyle="true",s3Url=http://minio-offsite.example.com:9000 --credential=offsite-credentials=cloud
```

Make a location the default for backups that do not name one:

```console
$ velero backup-location set offsite --default
```

Point a location at a CA bundle for a store with a private certificate:

```console
$ velero backup-location set default --cacert ./ca.pem
```

Switch a location to read-only before restoring from it:

```console
$ kubectl patch backupstoragelocation default --namespace velero --type merge --patch '{"spec":{"accessMode":"ReadOnly"}}'
```

Create a snapshot location for a cloud provider that supports native snapshots:

```console
$ velero snapshot-location create ebs-primary --provider aws --config region=<region>
```

List snapshot locations:

```console
$ velero snapshot-location get
```

Limits to design around: a backup cannot be copied to a second BSL after the fact, so redundancy means two schedules that differ only in `--storage-location`. Cross-provider snapshots are not supported, and most providers cannot snapshot into a different region. When a provider has more than one VSL, every backup must name one with `--volume-snapshot-locations`, even if that backup only uses file system backup.

:::caution
Deleting a BSL deletes nothing in the bucket, but Backup resources that pointed at it can no longer be deleted or garbage collected, and the server labels them `velero.io/gc-failure=BSLNotFound`. Recreate the location under the same name to recover.
:::

Delete a location:

```console
$ velero backup-location delete offsite --confirm
```

## Take a Backup

A Backup resource is a filter plus a destination. The server evaluates the filter once, writes the tarball, then runs any volume work.

Back up everything in the cluster, including cluster-scoped resources:

```console
$ velero backup create full-$(date +%Y%m%d) --include-cluster-resources=true --wait
```

Back up one namespace:

```console
$ velero backup create apps-backup --include-namespaces apps
```

Back up several namespaces by glob (new in v1.18):

```console
$ velero backup create team-backup --include-namespaces 'team-*'
```

Back up everything except system namespaces:

```console
$ velero backup create tenants-backup --exclude-namespaces kube-system,kube-public,kube-node-lease,velero
```

Back up only resources carrying a label:

```console
$ velero backup create web-backup --selector app=web
```

Back up resources matching any of several selectors:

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

Set how long the backup lives before garbage collection (the default is `720h0m0s`, 30 days):

```console
$ velero backup create apps-backup --include-namespaces apps --ttl 168h0m0s
```

Send a backup to a non-default location:

```console
$ velero backup create apps-offsite --include-namespaces apps --storage-location offsite
```

Skip volume snapshots for a backup that only needs the objects:

```console
$ velero backup create apps-objects --include-namespaces apps --snapshot-volumes=false
```

Preview the Backup resource without sending it:

```console
$ velero backup create apps-backup --include-namespaces apps -o yaml
```

:::note
Since v1.18, both `--include-namespaces` and `--exclude-namespaces` accept glob patterns (`*`, `?`, `[abc]`); a pattern that matches no namespace produces a warning, not a failure. The scoped filters `--include-cluster-scoped-resources`, `--exclude-cluster-scoped-resources`, `--include-namespace-scoped-resources`, and `--exclude-namespace-scoped-resources` cannot be combined with `--include-resources`, `--exclude-resources`, or `--include-cluster-resources`.
:::

List backups with phase, error and warning counts, expiry, and location:

```console
$ velero backup get
```

Describe one backup, including every item backed up and every volume:

```console
$ velero backup describe apps-backup --details
```

Read the server's log for the backup (available once item processing ends, from `WaitingForPluginOperations` onward):

```console
$ velero backup logs apps-backup
```

Download the object tarball for inspection:

```console
$ velero backup download apps-backup
```

:::caution
Deleting a backup removes its tarball, its volume snapshots, its repository data, and every Restore that referenced it. Space in the Kopia repository is released later, by the next maintenance job, not at deletion time.
:::

Delete a backup:

```console
$ velero backup delete apps-backup --confirm
```

Delete every backup a schedule created:

```console
$ velero backup delete --selector velero.io/schedule-name=apps-daily --confirm
```

## Schedule Backups

A Schedule is a cron expression plus a Backup template. Each firing creates a Backup named `<schedule>-<timestamp>` and labeled `velero.io/schedule-name=<schedule>`. Every backup flag from the previous chapter is accepted on `velero schedule create`.

Back up a namespace every night at 01:00, keeping each backup for a week:

```console
$ velero schedule create apps-daily --schedule="0 1 * * *" --include-namespaces apps --ttl 168h0m0s
```

Use the interval notation instead of cron fields:

```console
$ velero schedule create apps-6h --schedule="@every 6h" --include-namespaces apps
```

Run a schedule in a named time zone:

```console
$ velero schedule create apps-nightly --schedule="CRON_TZ=Europe/Berlin 0 1 * * *" --include-namespaces apps
```

:::note
A schedule fires immediately on creation unless you pass `--skip-immediately` or the server runs with `--schedule-skip-immediately`. A cron time that does not exist on the day daylight saving jumps forward is skipped, not shifted.
:::

Create a schedule that stays paused until you are ready:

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

Trigger one backup from a schedule's template right now:

```console
$ velero backup create --from-schedule apps-daily
```

Describe a schedule, including the template it stamps onto each backup:

```console
$ velero schedule describe apps-daily
```

:::caution
`--use-owner-references-in-backup` makes the Schedule the owner of its backups, so deleting the schedule deletes every backup it created. Leave it off unless that is what you want.
:::

Delete a schedule and keep its backups:

```console
$ velero schedule delete apps-daily --confirm
```

## Restore

A restore reads one backup's tarball from the bucket and recreates objects in the current cluster, in a fixed order, skipping anything that already exists. Volumes are restored by the same mechanism that backed them up.

Restore an entire backup:

```console
$ velero restore create --from-backup apps-backup --wait
```

Give the restore a name instead of accepting `<backup>-<timestamp>`:

```console
$ velero restore create apps-restore-1 --from-backup apps-backup
```

Restore from a schedule's most recent `Completed` backup:

```console
$ velero restore create --from-schedule apps-daily
```

Accept the most recent `PartiallyFailed` backup when nothing better exists:

```console
$ velero restore create --from-schedule apps-daily --allow-partially-failed
```

Restore into a different namespace, mapping `old:new` pairs:

```console
$ velero restore create --from-backup apps-backup --namespace-mappings apps:apps-restored
```

Restore only some namespaces from a multi-namespace backup:

```console
$ velero restore create --from-backup full-backup --include-namespaces apps,shared
```

Restore only specific resource types:

```console
$ velero restore create --from-backup apps-backup --include-resources persistentvolumeclaims,persistentvolumes
```

Restore only objects matching a label:

```console
$ velero restore create --from-backup apps-backup --selector app=web
```

Overwrite existing objects instead of skipping them (best effort; falls back to skipping when an update fails):

```console
$ velero restore create --from-backup apps-backup --existing-resource-policy update
```

Restore objects but not volume data:

```console
$ velero restore create --from-backup apps-backup --restore-volumes=false
```

Keep the NodePort values Services had at backup time:

```console
$ velero restore create --from-backup apps-backup --preserve-nodeports
```

Leave cluster-scoped resources out of a restore:

```console
$ velero restore create --from-backup full-backup --include-cluster-resources=false
```

The default order resolves dependencies: CustomResourceDefinitions, Namespaces, StorageClasses, VolumeSnapshotClasses, VolumeSnapshotContents, VolumeSnapshots, DataUploads, PersistentVolumes, PersistentVolumeClaims, ClusterRoles, Roles, ServiceAccounts, ClusterRoleBindings, RoleBindings, Secrets, ConfigMaps, LimitRanges, PriorityClasses, Pods, ReplicaSets, Cluster API ClusterClasses, Endpoints, Services, then everything else alphabetically, then a short tail of cluster-lifecycle types. Change it only by adding `--restore-resource-priorities` to the `velero server` arguments in the Deployment; the change applies to every later restore.

Edit the server arguments:

```console
$ kubectl edit deployment/velero -n velero
```

Watch a restore's progress:

```console
$ velero restore get
```

Describe a restore, including warnings and errors by namespace:

```console
$ velero restore describe apps-restore-1 --details
```

Read the restore log once it has finished:

```console
$ velero restore logs apps-restore-1
```

`already exists` warnings are normal: Velero found the object and left it alone. Errors are not: each one is an object that was not restored, and a restore with any error finishes `PartiallyFailed`.

Velero restores volume data only into volumes it creates; an existing PVC is left untouched. Since v1.19, `--existing-volume-data-policy` changes that for file system backups and data mover backups: `full` overwrites an existing volume with the backup, and `incremental` writes only what differs. Stop every pod that uses the volume first, and take a backup of its current contents, because an in-place restore overwrites data.

Restore volume data into the existing PVCs of a stopped application:

```console
$ velero restore create --from-backup apps-backup --existing-volume-data-policy incremental
```

Delete a Restore resource and its log and result files (restored objects stay):

```console
$ velero restore delete apps-restore-1 --confirm
```

## Persistent Volumes

Pick the volume path per workload, not per cluster. Velero supports several at once and chooses per volume.

| Path | Where the Data Lives | When It Applies |
| --- | --- | --- |
| Provider snapshot | In the storage provider, outside the bucket | Same provider, same region, native plugin installed |
| CSI snapshot | In the storage provider as a VolumeSnapshotContent | Any CSI driver with v1 snapshot support, same cluster or a cluster with the same driver |
| CSI snapshot data movement | In the bucket, in a Kopia repository | Restore anywhere that reaches the bucket; `--snapshot-move-data` |
| File system backup | In the bucket, in a Kopia repository | Any volume a pod mounts; no snapshot support needed |

Snapshots are crash-consistent for the instant they are taken. File system backup reads the live file system over the time the upload takes, so it is less consistent unless a hook quiesces the application first (see [Backup and Restore Hooks](#backup-and-restore-hooks)). Snapshots are fast and cheap in the provider but worthless for disaster recovery if the provider is what failed; data movement and file system backup put the bytes where the API objects already are.

### CSI Snapshots

The CSI integration has shipped inside Velero since v1.14 and is turned on with a feature flag at install time.

Install with CSI support:

```console
$ velero install --features=EnableCSI --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.velero.svc:9000
```

Tell the CLI the feature is on so `describe` shows CSI snapshot status:

```console
$ velero client config set features=EnableCSI
```

Velero picks a VolumeSnapshotClass per driver: the class annotated `snapshot.storage.kubernetes.io/is-default-class: "true"`, otherwise the one labeled for Velero. Label exactly one class per driver:

```console
$ kubectl label volumesnapshotclass <class> velero.io/csi-volumesnapshot-class="true"
```

Override the class for one PVC:

```console
$ kubectl annotate pvc <pvc> -n <namespace> velero.io/csi-volumesnapshot-class=<class>
```

Move snapshot contents into the bucket so a restore does not depend on the provider:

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

CSI snapshots belong to the backup, not to the VolumeSnapshotClass policy: when the backup expires or is deleted, Velero deletes the VolumeSnapshot and sets the content's deletion policy to `Delete`, whatever the class said.

### File System Backup With Kopia

The node agent mounts each pod volume from the node's kubelet directory and uploads its files into a Kopia repository in the bucket, one repository per namespace.

By default a volume is only included when its pod opts in. Annotate the pod with the volume names (the `volumes[].name` in the pod spec, not the PVC name):

```console
$ kubectl annotate pod <pod> -n <namespace> backup.velero.io/backup-volumes=data,logs
```

Flip the default so every volume is included unless excluded:

```console
$ velero backup create apps-fs --include-namespaces apps --default-volumes-to-fs-backup
```

Exclude a volume from an opt-out backup:

```console
$ kubectl annotate pod <pod> -n <namespace> backup.velero.io/backup-volumes-excludes=cache
```

Make opt-out the server default at install time with `--default-volumes-to-fs-backup`. A volume handled by file system backup is not also snapshotted; the two are exclusive per volume.

Check which volumes were actually uploaded:

```console
$ kubectl -n velero get podvolumebackups -l velero.io/backup-name=apps-fs
```

Find volumes a backup skipped:

```console
$ velero backup logs apps-fs | grep "skipped PVs"
```

List the repositories and their readiness:

```console
$ velero repo get
```

On restore, Velero injects a `restore-wait` init container that holds the pod until every volume has been written, then lets the real containers start. The init container runs the Velero server image.

Limits worth knowing: `hostPath` volumes are not supported (local PersistentVolumes are); a volume is only reachable while a pod mounts it, so orphan PVCs are skipped; by default every repository uses the same static encryption key, so anyone with the bucket can read the data (set your own password in the `velero-repo-credentials` Secret before the first volume backup; changing it later cuts you off from older backups); and a large file that changed slightly is rescanned in full to find what to upload.

### Performance

The node agent installs with no CPU or memory requests or limits, so it competes freely with workloads on busy nodes. Velero's own tests show Kopia passing 1 GB of memory on millions of small files and timing out on large volumes with one CPU core. Set explicit values sized to your largest volume.

Raise node agent resources at install time:

```console
$ velero install --use-node-agent --node-agent-pod-cpu-request 1 --node-agent-pod-mem-request 2Gi --node-agent-pod-cpu-limit 4 --node-agent-pod-mem-limit 4Gi --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero
```

Each node processes one volume at a time by default. Allow more in a ConfigMap named at install with `--node-agent-configmap`:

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

Create it:

```console
$ kubectl create cm node-agent-config -n velero --from-file=node-agent-config.json
```

Upload more files in parallel within one volume:

```console
$ velero backup create apps-fs --include-namespaces apps --default-volumes-to-fs-backup --parallel-files-upload=8
```

Since v1.19, at most five data mover operations wait in a preparation queue at once (`prepareQueueLength` in the same ConfigMap), so pending data mover pods cannot flood the cluster. Earlier versions had no limit.

Raise the per-operation timeout from the default 240 minutes when volumes are large:

```console
$ velero install --use-node-agent --pod-volume-operation-timeout 8h --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --secret-file ./credentials-velero
```

## Backup and Restore Hooks

A hook runs a command inside a container at a fixed point in the backup or restore. Backup hooks quiesce an application before its volume is read and release it after. Restore hooks wait for an application to come up and then load data into it.

### Backup Hooks

Pre hooks run before any volume work for that pod, post hooks after. Declare them as pod annotations or in the Backup spec; the spec wins when both exist.

Freeze a file system before the volume is read and thaw it after, using annotations:

```console
$ kubectl annotate pod -n apps -l app=web pre.hook.backup.velero.io/command='["/sbin/fsfreeze", "--freeze", "/var/lib/data"]' pre.hook.backup.velero.io/container=fsfreeze post.hook.backup.velero.io/command='["/sbin/fsfreeze", "--unfreeze", "/var/lib/data"]' post.hook.backup.velero.io/container=fsfreeze
```

The same hooks in a Backup spec, with a database example:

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
    - name: quiesce-db
      includedNamespaces:
      - apps
      labelSelector:
        matchLabels:
          app: db
      pre:
      - exec:
          container: mysql
          command:
          - /bin/sh
          - -c
          - mysql --password=$MYSQL_ROOT_PASSWORD -e "FLUSH TABLES WITH READ LOCK"
          onError: Fail
          timeout: 60s
      post:
      - exec:
          container: mysql
          command:
          - /bin/sh
          - -c
          - mysql --password=$MYSQL_ROOT_PASSWORD -e "UNLOCK TABLES"
          onError: Continue
```

- Each entry under `resources` is one hook set for one selection of pods; several sets can target different applications.
- `container` defaults to the pod's first container. The command runs without a shell unless you start it with one.
- `onError: Fail` records the hook failure against the backup; `Continue` logs and moves on. The default is `Fail`.
- `timeout` is how long to wait for the command. The default is 30 seconds.

:::danger
A lock or transaction held by a database session ends when the hook's shell exits, which is before the volume is read. For a real quiesce, use a command that persists beyond the session (`fsfreeze`, a storage-level flush, or a dump written into the volume by the pre hook), and test it by restoring.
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

Init hooks add an init container to restored pods so you can seed or fix up a volume before the application starts. Exec hooks run a command in a restored container once it is running.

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

- `init` hooks run before the application containers, after the `restore-wait` init container that file system backup adds.
- `exec` hooks default to `onError: Continue`, a 30-second `execTimeout`, and no `waitTimeout`. `waitForReady: true` waits for the container's readiness probe rather than only its start.

The equivalent annotations are `init.hook.restore.velero.io/container-image`, `init.hook.restore.velero.io/container-name`, `init.hook.restore.velero.io/command`, and `post.hook.restore.velero.io/container`, `post.hook.restore.velero.io/command`, `post.hook.restore.velero.io/on-error`, `post.hook.restore.velero.io/exec-timeout`, `post.hook.restore.velero.io/wait-timeout`, and `post.hook.restore.velero.io/wait-for-ready`, set on the pod before it is backed up.

Apply a Restore with hooks from a file:

```console
$ kubectl apply -f db-restore.yaml
```

## Migrate a Workload Between Clusters

Migration is a backup in one cluster and a restore in another, with both Velero installations pointed at the same bucket. The target syncs the backup from the bucket within one sync period and can then restore it.

Limits first: the target cannot run an older Kubernetes version than the source, and every API group version in the backup must exist in the target. Provider snapshots do not cross providers or regions, so volumes going to a different cloud or site need file system backup or CSI snapshot data movement.

On the source cluster, confirm the location is `Available`:

```console
$ velero backup-location get
```

On the source cluster, take the backup with volume data placed in the bucket:

```console
$ velero backup create apps-migrate --include-namespaces apps --snapshot-move-data --wait
```

Or, without CSI snapshot support, use file system backup:

```console
$ velero backup create apps-migrate --include-namespaces apps --default-volumes-to-fs-backup --wait
```

Switch your kubeconfig to the target cluster:

```console
$ kubectl config use-context <target-context>
```

On the target cluster, install Velero against the same bucket and prefix, read-only so the target cannot delete the source's backups:

```console
$ velero install --provider aws --plugins velero/velero-plugin-for-aws:v1.15.0 --bucket velero --prefix cluster-a --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --features=EnableCSI --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=http://minio.velero.svc:9000 --wait
```

Make the target's view of the shared location read-only:

```console
$ kubectl patch backupstoragelocation default --namespace velero --type merge --patch '{"spec":{"accessMode":"ReadOnly"}}'
```

Wait for the backup to appear (the default sync period is 1 minute):

```console
$ velero backup describe apps-migrate
```

Restore it:

```console
$ velero restore create --from-backup apps-migrate --wait
```

Verify the restore finished `Completed` with zero errors:

```console
$ velero restore describe apps-migrate-<timestamp>
```

Verify the workload itself, not just Velero:

```console
$ kubectl get pods,pvc -n apps
```

Before the cut-over, pause the source schedules so no further backups land after the one you migrated:

```console
$ velero schedule pause --all
```

Once the target owns the workload, give its location write access and create its own schedules under a new prefix, so the two clusters never write into the same path.

## Run a Disaster Recovery Drill

A backup you have never restored is a hypothesis. Run this drill on a schedule, in a scratch namespace or a scratch cluster, and keep the filled-in checklist.

Confirm the schedule has been producing `Completed` backups:

```console
$ velero backup get --selector velero.io/schedule-name=apps-daily
```

Pick the newest and confirm it holds volume data (look for Pod Volume Backups or CSI Snapshots in the details):

```console
$ velero backup describe apps-daily-<timestamp> --details
```

Make the location read-only so nothing new lands and nothing expires during the drill:

```console
$ kubectl patch backupstoragelocation default --namespace velero --type merge --patch '{"spec":{"accessMode":"ReadOnly"}}'
```

Restore into a scratch namespace rather than over the live one:

```console
$ velero restore create drill-$(date +%Y%m%d) --from-backup apps-daily-<timestamp> --namespace-mappings apps:apps-drill --wait
```

In a real disaster against a fresh cluster, install Velero against the same bucket, wait for the sync, and restore from the schedule instead:

```console
$ velero restore create --from-schedule apps-daily --wait
```

Check the restore for errors:

```console
$ velero restore describe drill-<date>
```

Check the volumes came back with data:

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

Tear down the scratch namespace:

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

The time row is your measured recovery time; compare it with the recovery time objective you wrote down ([the Backup and Recovery manual](/docs/backup_recovery/#rpo-and-rto) defines both objectives). If it grows between drills, the data grew or the node agent is starved; see [When It Breaks](#when-it-breaks).

## Monitor Velero

The server exposes Prometheus metrics on port 8085 and records every job as a resource with a phase. Watch both.

Port-forward to the metrics endpoint:

```console
$ kubectl -n velero port-forward deploy/velero 8085:8085
```

Fetch the metrics:

```console
$ curl -s http://localhost:8085/metrics | grep '^velero_'
```

The metrics that earn an alert:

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

A backup moves through phases, and only four are terminal:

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

Restores use the same names without `Queued`, `ReadyToStart`, and `Deleting`. The `WaitingForPluginOperationsPartiallyFailed` and `FinalizingPartiallyFailed` phases mean errors have already occurred and the job ends `PartiallyFailed`.

Treat `PartiallyFailed` as a failure for the items that matter. The objects it did write are valid and restorable, but something you asked for is missing, and the only way to know what is the log.

Count errors and warnings across recent backups:

```console
$ velero backup get
```

List backups the garbage collector could not delete:

```console
$ kubectl -n velero get backups -l velero.io/gc-failure
```

Check repository maintenance history on a repository:

```console
$ kubectl -n velero describe backuprepository <repository>
```

Collect a support bundle with server, node agent, and plugin logs plus one backup's and one restore's logs:

```console
$ velero debug --backup <backup-name> --restore <restore-name>
```

## Install Air-Gapped

An air-gapped install needs every image in a registry the cluster can pull from, and an object store the cluster can reach. The CLI itself never needs the internet.

The images for Velero v1.19.0 with the AWS plugin are `velero/velero:v1.19.0` and `velero/velero-plugin-for-aws:v1.15.0`, both on Docker Hub. The `restore-wait` init container that file system backup injects uses the server image by default, so you need no separate helper image even though the on-premises page still describes one as optional.

On the connected side, pull both images for the cluster's architecture:

```console
$ docker pull --platform linux/amd64 velero/velero:v1.19.0
```

Pull the plugin:

```console
$ docker pull --platform linux/amd64 velero/velero-plugin-for-aws:v1.15.0
```

Save them to one archive for transfer:

```console
$ docker save -o velero-images.tar velero/velero:v1.19.0 velero/velero-plugin-for-aws:v1.15.0
```

On the far side, load and retag them for the private registry, then push:

```console
$ docker load -i velero-images.tar
```

Tag the server image:

```console
$ docker tag velero/velero:v1.19.0 registry.example.com/velero/velero:v1.19.0
```

Push it:

```console
$ docker push registry.example.com/velero/velero:v1.19.0
```

Repeat the tag and push for the plugin image, then install naming both:

```console
$ velero install --image registry.example.com/velero/velero:v1.19.0 --plugins registry.example.com/velero/velero-plugin-for-aws:v1.15.0 --provider aws --bucket velero --secret-file ./credentials-velero --use-node-agent --use-volume-snapshots=false --backup-location-config region=minio,s3ForcePathStyle="true",s3Url=https://minio.example.com:9000 --cacert ./minio-ca.pem --wait
```

`--image` sets both the server Deployment and the node agent DaemonSet. `--cacert` installs the CA bundle the plugin uses to verify a private MinIO certificate; the alternative, `insecureSkipTLSVerify="true"` in the location config, is for a lab only.

Confirm which images the running pods pulled:

```console
$ kubectl -n velero get deploy velero -o jsonpath='{.spec.template.spec.initContainers[*].image}{"\n"}{.spec.template.spec.containers[*].image}{"\n"}'
```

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

The v1.19 upgrade procedure starts from a running v1.18.x; from an older release, step through each minor version's upgrade page first. Check the compatibility matrix for your Kubernetes version, and read the release's breaking changes before you start. For v1.19 they are the Restic removal, the ignored `credentialsFile` field, the data mover queue limit, and a new hashing algorithm for new Kopia repositories (existing repositories keep theirs).

Install the new CLI first, then update the CRDs from it:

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

Confirm the client and server report the same version:

```console
$ velero version
```

In an air gap, carry the new CLI, server image and matching plugin image across together, push them to the private registry, and use the registry paths in the two `kubectl set image` commands.

## When It Breaks

### Backup PartiallyFailed

Symptom: `velero backup get` shows `PartiallyFailed` with a non-zero `ERRORS` count. The tarball exists and is restorable, but some items or volumes are missing.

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

Then read the node agent on the node that owned the volume:

```console
$ kubectl -n velero logs ds/node-agent
```

Common causes: a pre hook exited non-zero with `onError: Fail`; a node agent pod was OOM-killed or timed out on a large volume; a snapshot failed in the provider; or a resource type the backup includes needs permissions the Velero service account lacks. Fix the cause and take a fresh backup; Velero does not retry a finished backup.

### Backup or Restore Stuck InProgress

Symptom: a backup or restore has sat in `InProgress` far longer than its data justifies, and nothing is moving.

Check whether the server is still alive and working on it:

```console
$ kubectl -n velero logs deploy/velero --since=10m
```

Check whether data movers or pod volume operations are still running:

```console
$ kubectl -n velero get datauploads,datadownloads,podvolumebackups,podvolumerestores
```

Velero cannot resume an interrupted backup or restore. When the server restarts it marks every `InProgress` backup and restore `Failed` with the reason `found a backup with status "InProgress" during the server starting`, and cancels their data movers. If the server is healthy but the job is wedged, remove the resource:

```console
$ kubectl -n velero delete backup <backup>
```

Deleting the Backup resource directly leaves any partial files in the bucket; the next sync removes a Backup whose files are incomplete, and the next repository maintenance reclaims the space. Then rerun the job. If the same backup wedges twice at the same point, the volume on that node is the problem: check the node agent log and the node's free disk.

### PVs Restored Empty

Symptom: the restore reports `Completed`, PVCs are bound, and the volumes contain nothing.

Check whether the backup ever held volume data:

```console
$ velero backup describe <backup> --details
```

If the details show no Pod Volume Backups, no CSI Snapshots, and no Data Uploads, the volumes were never backed up. With the default opt-in mode, a pod without the `backup.velero.io/backup-volumes` annotation contributes no volume data; look for the skip in the log:

```console
$ velero backup logs <backup> | grep "skipped PVs"
```

If the backup did hold data, check the restore side:

```console
$ kubectl -n velero get podvolumerestores -l velero.io/restore-name=<restore>
```

For snapshot-based backups, confirm the snapshot is reachable from this cluster. A CSI VolumeSnapshotContent or a provider snapshot taken in another cluster, provider, or region is not; only data movement or file system backup carries bytes in the bucket. Also check that you did not pass `--restore-volumes=false`, and that the pod started: a pod stuck in `Init` on `restore-wait` is still waiting for its volume to be written.

Read the restore log for the volume names:

```console
$ velero restore logs <restore> | grep -i volume
```

### BSL Unavailable

Symptom: `velero backup-location get` shows `PHASE` `Unavailable`, new backups fail validation, and the sync stops.

Read the location's message:

```console
$ kubectl -n velero describe backupstoragelocation <location>
```

Read what the server says each time it validates:

```console
$ kubectl -n velero logs deploy/velero | grep -i "backupstoragelocation\|BackupStorageLocation"
```

Check the credentials Velero is actually using:

```console
$ kubectl -n velero get secret cloud-credentials -o jsonpath='{.data.cloud}' | base64 --decode
```

Confirm the bucket exists, the key has list and write permission, and the `s3Url` resolves from inside the cluster. For MinIO, `s3ForcePathStyle` must be `"true"`. After an upgrade to v1.19, a location that used `config.credentialsFile` loses its credentials; move them into a Secret referenced by `spec.credential`. Some S3-compatible stores reject the checksums the AWS plugin sends by default; the plugin's README lists them, and `checksumAlgorithm=""` in the location config turns the checksum off. A `SignatureDoesNotMatch` error means the store wants a different signature version or the clock on a node is wrong. A certificate error means the plugin does not trust the store's CA: set `--cacert` on the location or, in a lab only, `insecureSkipTLSVerify="true"` in its config.

Set the CA bundle on an existing location:

```console
$ velero backup-location set <location> --cacert ./ca.pem
```

Describe and logs working while `describe --details` fails points at `publicUrl`: the CLI downloads through a signed URL built from `publicUrl` when set, otherwise from `s3Url`, and that address must be reachable from your workstation.

### Plugin Not Found

Symptom: the server log or a backup's errors say `unable to locate ObjectStore plugin named velero.io/<provider>` or the equivalent for a VolumeSnapshotter, and locations stay `Unavailable`.

List the plugins the server has loaded:

```console
$ velero plugin get
```

Confirm the plugin init container is present and pulled:

```console
$ kubectl -n velero describe deploy velero
```

Match the location's `provider` to a plugin name in that list. MinIO and other S3-compatible stores use `aws`. If the plugin is missing, add it:

```console
$ velero plugin add velero/velero-plugin-for-aws:v1.15.0
```

Adding or removing a plugin restarts the server pod, which fails any backup in flight. In an air gap, an `ImagePullBackOff` on the init container means the plugin image never made it to the private registry; mirror it as described in [Install Air-Gapped](#install-air-gapped).

### Expired Backups Not Deleted

Symptom: backups past their `EXPIRES` time are still listed, and the bucket keeps growing.

Find the reason the garbage collector recorded:

```console
$ kubectl -n velero get backups -L velero.io/gc-failure
```

`BSLReadOnly` means the location is read-only; the collector will not delete from it. `BSLNotFound` means the location the backup names no longer exists, and `BSLCannotGet` means it could not be read. Recreate or re-enable the location, and the next collection pass (hourly by default) deletes the backup.

Check the deletion requests that were created and why they failed:

```console
$ kubectl -n velero get deletebackuprequests -o yaml
```

A request fails with `cannot delete backup because backup storage location <name> is currently in read-only mode` or `is currently in Unavailable state`, or with `backup is still in progress`. Fix the location state, then request again:

```console
$ velero backup delete <backup> --confirm
```

Deletion frees bucket space in two steps: the tarball and metadata go at once, but Kopia data is only released when a maintenance job prunes the repository. Check that maintenance is succeeding:

```console
$ kubectl -n velero describe backuprepository <repository>
```

Shorten the full maintenance interval through the repository ConfigMap named at install with `--backup-repository-configmap`, using `"fullMaintenanceInterval": "fastGC"` for 12 hours or `"eagerGC"` for 6 hours instead of the default 24.

### Old File System Backups Disappear After Upgrading to 1.19

Symptom: after upgrading to v1.19, older backups are missing from `velero backup get`, restoring one ends in `FailedValidation`, or deleting one fails.

Velero v1.19 removed the Restic path. Backup sync ignores backups whose volume data was written by Restic, so they no longer appear in a new cluster, although their files stay in the bucket; restores from them fail validation; and deletion requests for those already in the cluster fail. Check which uploader each pod volume backup used:

```console
$ kubectl -n velero get podvolumebackups -o custom-columns=NAME:.metadata.name,UPLOADER:.spec.uploaderType
```

Before upgrading, make sure recent backups use Kopia and that you no longer need the Restic ones. If you must restore one after upgrading, do it from a v1.18 installation pointed at the same bucket with a read-only location. Remove the old files from the bucket by hand once their retention has passed.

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
| Set retention | add `--ttl 168h0m0s` |
| List backups | `velero backup get` |
| Inspect a backup | `velero backup describe <name> --details` |
| Backup log | `velero backup logs <name>` |
| Delete a backup | `velero backup delete <name> --confirm` |
| Nightly schedule | `velero schedule create <name> --schedule="0 1 * * *" --include-namespaces <ns>` |
| Pause and resume | `velero schedule pause <name>`, `velero schedule unpause <name>` |
| Backup from schedule now | `velero backup create --from-schedule <schedule>` |
| Full restore | `velero restore create --from-backup <backup> --wait` |
| Restore latest from schedule | `velero restore create --from-schedule <schedule>` |
| Restore to another namespace | add `--namespace-mappings <old>:<new>` |
| Restore some resources | add `--include-resources <resource.group>` |
| Overwrite existing objects | add `--existing-resource-policy update` |
| Inspect a restore | `velero restore describe <name> --details` |
| Restore log | `velero restore logs <name>` |
| Volume upload progress | `kubectl -n velero get podvolumebackups,datauploads` |
| Repositories | `velero repo get` |
| Plugins loaded | `velero plugin get` |
| Metrics | `kubectl -n velero port-forward deploy/velero 8085:8085` |
| Support bundle | `velero debug --backup <name>` |
| Upgrade CRDs | `velero install --crds-only --dry-run -o yaml \| kubectl apply -f -` |
| In-place volume restore | add `--existing-volume-data-policy incremental` |
| Uninstall | `velero uninstall --force` |

## Sources

- [Velero v1.19 documentation](https://velero.io/docs/v1.19/): concepts, install options and server defaults.
- [Velero v1.19.0 release notes](https://github.com/velero-io/velero/releases/tag/v1.19.0): release date, Restic removal, `credentialsFile`, prepare queue, Kopia hashing, repository move to `velero-io`.
- [Velero releases](https://github.com/velero-io/velero/releases): v1.18.5 patch release date.
- [Upgrading to Velero 1.19](https://velero.io/docs/v1.19/upgrade-to-1.19/): upgrade steps and image tags.
- [MinIO setup](https://velero.io/docs/v1.19/contributions/minio/): `s3ForcePathStyle` and `publicUrl`.
- [Resource filtering](https://velero.io/docs/v1.19/resource-filtering/) and [namespace glob patterns](https://velero.io/docs/v1.19/namespace-glob-patterns/): include, exclude and selector flags.
- [Restore reference](https://velero.io/docs/v1.19/restore-reference/) and [volume data in-place restore](https://velero.io/docs/v1.19/volume-data-inplace-restore/): restore order, existing resource and volume data policies.
- [File system backup](https://velero.io/docs/v1.19/file-system-backup/), [CSI snapshots](https://velero.io/docs/v1.19/csi/) and [CSI snapshot data movement](https://velero.io/docs/v1.19/csi-snapshot-data-movement/): volume paths, annotations, Kopia repositories, DataUploads.
- [Node agent concurrency](https://velero.io/docs/v1.19/node-agent-concurrency/), [prepare queue length](https://velero.io/docs/v1.19/node-agent-prepare-queue-length/) and [performance guidance](https://velero.io/docs/v1.19/performance-guidance/): node agent tuning.
- [Backup hooks](https://velero.io/docs/v1.19/backup-hooks/) and [restore hooks](https://velero.io/docs/v1.19/restore-hooks/): hook annotations, spec fields and defaults.
- [Cluster migration](https://velero.io/docs/v1.19/migration-case/) and [disaster recovery](https://velero.io/docs/v1.19/disaster-case/): procedures.
- [On-premises environments](https://velero.io/docs/v1.19/on-premises/) and [troubleshooting](https://velero.io/docs/v1.19/troubleshooting/): air-gapped images, debug bundle, metrics port.
- [Velero source at v1.19.0](https://github.com/velero-io/velero/tree/v1.19.0/pkg/cmd): CLI flags, server defaults and metric names.
- [velero-plugin-for-aws](https://github.com/velero-io/velero-plugin-for-aws): plugin compatibility matrix and S3-compatible provider issues.
- [vmware-tanzu/velero on Artifact Hub](https://artifacthub.io/packages/helm/vmware-tanzu/velero) and [chart source](https://github.com/vmware-tanzu/helm-charts/tree/main/charts/velero): the official Helm chart used in Deploy Velero, its values and maintainers.

---
title: "Longhorn Field Manual"
description: "Run Longhorn block storage on Kubernetes: prepare nodes, provision replicated volumes, back up to an external target, and prove the restore."
sidebar:
  label: "Longhorn"
  order: 12
---

Download the [Longhorn PDF](/field-manuals/longhorn.pdf) for offline use, the [EPUB](/field-manuals/epub/longhorn.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#longhorn-field-manual).

## About This Manual

This manual covers Longhorn with its default V1 data engine: preparing nodes, installing with Helm, provisioning a volume, taking snapshots, sending backups to an external backup target, scheduling them, restoring into a new volume, and testing node failure, upgrades and air-gapped installs. It leaves out V2 data engine tuning and the internals of ReadWriteMany volumes. It is for engineers who run stateful workloads on clusters they operate. You need working knowledge of [the Kubernetes manual](/docs/kubernetes/), [the Helm manual](/docs/helm/) and Linux hosts ([the Linux and systemd manual](/docs/linux_systemd/)). Backup principles (the 3-2-1 rule, recovery objectives, restore drills) belong to [the Backup and Recovery manual](/docs/backup_recovery/), and backing up Kubernetes objects belongs to [the Velero manual](/docs/velero/).

Commands, settings and defaults were checked, most recently on 2026-12-12, against the documentation and Helm chart for **Longhorn v1.13.0**, the current release, published 2026-09-29. It requires Kubernetes v1.34 or later. Patch releases for older lines shipped since then: v1.12.2 on 2026-11-09 and v1.10.5 on 2026-11-27.

## What It Is

Longhorn is distributed block storage for Kubernetes, built from the local disks of your own nodes. It is a Cloud Native Computing Foundation (CNCF) project. Kubernetes asks for storage with a PersistentVolumeClaim (PVC), a StorageClass picks the provisioner, and the Container Storage Interface (CSI) driver `driver.longhorn.io` turns that request into a Longhorn volume.

Each volume has one **engine** and several **replicas**. The engine runs on the node where the pod uses the volume and presents a block device. Every write goes synchronously to every replica, and each replica lives on a different node. For example, a 10 GiB PVC with three replicas runs one engine next to the pod and keeps three 10 GiB replica directories on three nodes under `/var/lib/longhorn`. Lose one node and the volume keeps serving from the other two, then rebuilds a third replica elsewhere.

Longhorn runs as several workloads in the `longhorn-system` namespace: the `longhorn-manager` DaemonSet that owns volumes on each node, instance manager pods that run engines and replicas, the CSI plugin and its sidecars, the UI, and, new in v1.13.0, a `longhorn-global-manager` Deployment that runs cluster-wide controllers.

Three kinds of copy appear in this manual, and each covers a different failure:

| Copy | Where It Lives | Survives |
| --- | --- | --- |
| Replica | A live copy on another node, written synchronously | A node or disk failure |
| Snapshot | A point in time stored inside the volume's own replicas | A bad write or deploy you notice in time |
| Backup | A snapshot copied to a backup target outside the cluster (S3-compatible, NFS, SMB/CIFS or Azure Blob) | Loss of the volume, the nodes or the whole cluster |

A replica copies an accidental `DELETE` in milliseconds, and a snapshot dies with the replicas that hold it. Only a backup is independent of the cluster. [The Backup and Recovery manual](/docs/backup_recovery/#backup-versus-replication-versus-snapshot) explains the general rule.

Longhorn has two data engines. **V1**, the default, serves volumes over iSCSI from file-system disks. **V2** is built on the Storage Performance Development Kit (SPDK); it became generally available in v1.12.0 and needs Linux kernel 6.7 or later, huge pages, a dedicated CPU core per node and block-type disks. The two have different prerequisites and failure behavior, so do not apply V1 advice from this manual to V2 volumes.

A block-level snapshot of a running database is crash-consistent: equivalent to pulling the power cord. The database usually recovers through its own log replay, but that is not guaranteed. Use the database's native backup or quiesce it first when the data matters; [the Databases manual](/docs/databases/#backup-pg_dump-versus-pgbackrest-in-brief) covers the PostgreSQL tools.

## Prepare the Nodes

Most Longhorn installation failures are node failures: a missing package, a stopped daemon, or a disk that is not what you think it is. Prepare and check every node that will hold replicas before you install.

Each V1 storage node needs:

- `open-iscsi` installed with the `iscsid` daemon running and the `iscsi_tcp` kernel module loaded. Avoid `open-iscsi` 2.1.12; a breaking upstream change makes volume attachment fail. Versions 2.1.11 and earlier, and 2.1.13 and later, work.
- An NFSv4 client, needed for ReadWriteMany volumes and NFS backup targets.
- `bash`, `curl`, `findmnt`, `grep`, `awk`, `blkid` and `lsblk`.
- Mount propagation enabled in the container runtime and kubelet (the default on current distributions).
- An ext4 or XFS file system under the data path, `/var/lib/longhorn` by default.
- `cryptsetup` and `dmsetup` if you plan to use volume encryption.

Longhorn pods run as root with privileged access, because they manage block devices, iSCSI sessions and mounts on the host.

On Debian and Ubuntu, install the iSCSI initiator:

```console
$ sudo apt-get install open-iscsi
```

Install the NFSv4 client:

```console
$ sudo apt-get install nfs-common
```

Load the iSCSI transport module:

```console
$ sudo modprobe iscsi_tcp
```

Confirm the daemon is running:

```console
$ systemctl status iscsid
```

Other distributions use different package names (`iscsi-initiator-utils` and `nfs-utils` on RHEL-family systems); the installation requirements page lists each.

Keep replica data on a dedicated, deliberately mounted disk. A data path that silently falls back to the root file system after a failed mount fills the operating system disk. Use real failure domains: three virtual machines on the same physical disk give you three replicas and one point of failure.

### Check Nodes With longhornctl

`longhornctl` is Longhorn's command-line tool. Its preflight check runs a short-lived DaemonSet that inspects every node and reports missing packages and services.

Download the v1.13.0 binary for an AMD64 workstation:

```console
$ curl -sSfL -o longhornctl https://github.com/longhorn/cli/releases/download/v1.13.0/longhornctl-linux-amd64
```

Make it executable:

```console
$ chmod +x longhornctl
```

Check every node against the V1 requirements, using your current kubeconfig context:

```console
$ ./longhornctl check preflight
```

Each node reports `info` lines for what passed and `warn` or `error` lines for what did not. Fix every error before you install. A warning that `multipathd.service is running` matters: see [Volume Attaches but the Pod Cannot Mount It](#volume-attaches-but-the-pod-cannot-mount-it).

## Deploy Longhorn

With the nodes ready, install Longhorn. Docker Compose does not apply: Longhorn is a CSI (Container Storage Interface) driver and a set of controllers that watch the Kubernetes API, so it only runs inside a cluster. Helm is the path the project recommends and the one most of this manual assumes; the project also ships a plain manifest built from the same chart, for a cluster that manages nothing else with Helm.

### On Kubernetes With Helm

Choose Helm when the cluster already manages its other applications that way, so Longhorn's upgrades and settings go through the same values files as everything else. The project publishes the official chart, [`longhorn/longhorn` on Artifact Hub](https://artifacthub.io/packages/helm/longhorn/longhorn), at the chart repository below. Pin the chart version so every cluster gets the same release.

Confirm which cluster you are about to change:

```console
$ kubectl config current-context
```

Add the chart repository:

```console
$ helm repo add longhorn https://charts.longhorn.io
```

Refresh the local chart index:

```console
$ helm repo update
```

Install v1.13.0 into its own namespace:

```console
$ helm install longhorn longhorn/longhorn --namespace longhorn-system --create-namespace --version 1.13.0
```

Watch the pods come up; every pod should reach `Running`:

```console
$ kubectl -n longhorn-system get pods
```

List the Longhorn nodes and check that each storage node is schedulable:

```console
$ kubectl -n longhorn-system get nodes.longhorn.io
```

The chart creates a StorageClass named `longhorn`. To change defaults such as the data path or the replica count for the default class, pass a values file at install time; the chart's `defaultSettings` and `persistence` keys hold them.

### On Kubernetes With Manifests

The project renders the same chart into one plain manifest per release and publishes it alongside the source, for a cluster where adding a Helm release is not an option. Pick it up at the exact tag you install; it has no values file, so you set initial options by editing the ConfigMaps in the downloaded file before applying it.

Download the manifest for v1.13.0:

```console
$ curl -sSfLo longhorn.yaml https://raw.githubusercontent.com/longhorn/longhorn/v1.13.0/deploy/longhorn.yaml
```

Apply it. The file is large (it carries every CustomResourceDefinition Longhorn needs), so apply it server-side to avoid the client-side annotation size limit Helm's CRD handling runs into for the same reason:

```console
$ kubectl apply --server-side -f longhorn.yaml
```

Watch the pods come up, and check the nodes, the same way as the Helm install:

```console
$ kubectl -n longhorn-system get pods
```

A cluster still on Kubernetes versions before v1.25 also needs a PodSecurityPolicy manifest from the same release; the installation requirements page names it.

## Provision a Volume

A StorageClass of your own lets you set replica count and reclaim behavior per workload without changing the cluster default. The example creates a lab namespace, a class and a 1 GiB claim.

Save this as `storage.yaml`. `reclaimPolicy: Retain` keeps the Longhorn volume when its PVC is deleted, so a mistaken delete does not destroy data; it also means you clean up volumes deliberately.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-storage
---
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: pfm-longhorn
provisioner: driver.longhorn.io
allowVolumeExpansion: true
reclaimPolicy: Retain
volumeBindingMode: Immediate
parameters:
  numberOfReplicas: "3"
  fsType: "ext4"
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: evidence
  namespace: pfm-storage
spec:
  accessModes:
    - ReadWriteOnce
  storageClassName: pfm-longhorn
  resources:
    requests:
      storage: 1Gi
```

`numberOfReplicas` is the number of copies on separate nodes. `staleReplicaTimeout` is left at its default of 2880 minutes (48 hours): how long a failed replica is kept for reuse before Longhorn deletes it.

Create the namespace, class and claim:

```console
$ kubectl apply -f storage.yaml
```

Check that the claim is `Bound`:

```console
$ kubectl get pvc evidence -n pfm-storage
```

See the Longhorn volume behind it, with its state and robustness (`healthy`, `degraded` or `faulted`):

```console
$ kubectl -n longhorn-system get volumes.longhorn.io
```

If the claim stays `Pending`, see [PVC Stays Pending](#pvc-stays-pending). Do not lower the replica count as a first response; that trades away the redundancy you asked for.

## Write and Verify Test Data

To prove anything about storage you need data with a known checksum. The writer pod mounts the claim and stays running so you can write into it.

Save this as `writer.yaml`, substituting a small image you trust that provides `sh`, `sleep`, `sync` and `sha256sum`:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: writer
  namespace: pfm-storage
spec:
  restartPolicy: Never
  containers:
    - name: writer
      image: <utility-image>
      command: ["sh", "-c", "sleep 86400"]
      volumeMounts:
        - name: data
          mountPath: /data
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: evidence
```

Create the pod:

```console
$ kubectl apply -f writer.yaml
```

Wait for it to be ready:

```console
$ kubectl wait -n pfm-storage --for=condition=Ready pod/writer --timeout=180s
```

Write a test file and flush it to disk:

```console
$ kubectl exec -n pfm-storage writer -- sh -c 'printf "pfm-storage-001\n" > /data/evidence.txt && sync'
```

Record its checksum somewhere outside the volume:

```console
$ kubectl exec -n pfm-storage writer -- sha256sum /data/evidence.txt
```

Keep the digest with the PVC name, the PersistentVolume (PV) name and the Longhorn volume name. Every later test compares against it.

### Prove Reattachment

A pod restart should detach and reattach the volume with the data intact. Deleting the pod leaves the PVC and its data in place.

Delete the writer:

```console
$ kubectl delete pod writer -n pfm-storage
```

Create it again from the same manifest:

```console
$ kubectl apply -f writer.yaml
```

Wait for readiness, then run the same `sha256sum` command; the digest must match. If the new pod landed on the same node, you have proved reattachment, not failover. For a cross-node test, cordon the original node before you recreate the pod.

ReadWriteOnce is a Kubernetes access mode, not a lock the application can rely on. Never force an attachment while an old writer might still be alive on another node.

## Take Snapshots

A snapshot records the volume's state at one moment and is stored inside the volume's replicas. It costs little and lets you roll back a bad change, but it lives and dies with the volume. Longhorn also creates system snapshots of its own during replica rebuilds.

Through Kubernetes, you take a Longhorn snapshot with the CSI VolumeSnapshot API. That API needs the snapshot CRDs and the snapshot controller from the Kubernetes `external-snapshotter` project. Some distributions ship them; on others you install them yourself, at the version the Longhorn chart's snapshotter image names.

Check whether the snapshot API is present:

```console
$ kubectl get crd volumesnapshotclasses.snapshot.storage.k8s.io
```

Save this as `snapshot-classes.yaml`. The `type` parameter decides what a VolumeSnapshot means to Longhorn: `snap` makes an in-cluster snapshot, `bak` makes a backup on the backup target.

```yaml
apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshotClass
metadata:
  name: longhorn-snapshot
driver: driver.longhorn.io
deletionPolicy: Delete
parameters:
  type: snap
---
apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshotClass
metadata:
  name: longhorn-backup
driver: driver.longhorn.io
deletionPolicy: Delete
parameters:
  type: bak
```

Create both classes:

```console
$ kubectl apply -f snapshot-classes.yaml
```

A VolumeSnapshot that names `longhorn-snapshot` creates an in-cluster snapshot; the next sections use `longhorn-backup` the same way to create a backup. Restoring from a snapshot into a new PVC works through the same `dataSource` field shown in [Back Up and Restore a Volume](#back-up-and-restore-a-volume).

Each volume holds at most 250 snapshots by default (the `snapshot-max-count` setting). Snapshots also consume disk space as the volume changes, so prune them with a recurring job rather than letting them pile up.

## Configure a Backup Target

A backup target is where Longhorn stores backups outside the cluster: an S3-compatible bucket, an NFS export, an SMB/CIFS share or Azure Blob Storage. Object storage is the better choice because nothing has to be mounted on the nodes. Backups are incremental: after the first full copy, Longhorn uploads only changed blocks, 2 MiB each by default.

Longhorn manages the lifecycle of everything in the backupstore itself. Its documentation forbids retention or lifecycle rules on the bucket, because deleting objects underneath Longhorn breaks its backup chains. If you need an immutable copy, replicate the bucket to a second, locked bucket instead of locking the one Longhorn writes. [The Object Storage manual](/docs/object_storage/) covers buckets, credentials and replication.

Create the Secret that holds the bucket credentials and, for a self-hosted store, its endpoint. It must live in the `longhorn-system` namespace:

```console
$ kubectl create secret generic longhorn-backup-credentials -n longhorn-system --from-literal=AWS_ACCESS_KEY_ID=<access-key> --from-literal=AWS_SECRET_ACCESS_KEY=<secret-key> --from-literal=AWS_ENDPOINTS=https://s3.example.com:9000
```

For a store with a private certificate authority, add `--from-file=AWS_CERT=./ca.pem` to that command. For a store that wants virtual-hosted-style addresses, add the key `VIRTUAL_HOSTED_STYLE` with the value `true`.

Save the default backup target as Helm values in `backup-values.yaml`. The target URL format is `s3://<bucket>@<region>/<optional-path>`; S3-compatible stores that ignore regions still need a placeholder region.

```yaml
defaultBackupStore:
  backupTarget: s3://longhorn-backups@us-east-1/
  backupTargetCredentialSecret: longhorn-backup-credentials
  pollInterval: 300
```

`pollInterval` is how often, in seconds, Longhorn rereads the target to discover backups made elsewhere; 300 is the default.

Apply the values to the running release, keeping every value you set before:

```console
$ helm upgrade longhorn longhorn/longhorn --namespace longhorn-system --version 1.13.0 --reuse-values --values backup-values.yaml
```

Check that the target is available:

```console
$ kubectl -n longhorn-system get backuptargets.longhorn.io
```

The `default` target must show `AVAILABLE` as `true`. Since v1.8.0 Longhorn supports several backup targets; the one named `default` is used unless a volume or job names another.

## Back Up and Restore a Volume

A backup you have not restored is a hope. This section takes a backup of the test volume, restores it into a new volume and compares checksums, leaving the original untouched.

Save this as `backup.yaml`:

```yaml
apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshot
metadata:
  name: evidence-backup
  namespace: pfm-storage
spec:
  volumeSnapshotClassName: longhorn-backup
  source:
    persistentVolumeClaimName: evidence
```

Stop writes to the volume, then request the backup:

```console
$ kubectl apply -f backup.yaml
```

Wait for the upload to finish:

```console
$ kubectl -n pfm-storage wait volumesnapshot/evidence-backup --for=jsonpath='{.status.readyToUse}'=true --timeout=30m
```

See the backup as Longhorn records it, with its state and the snapshot it came from:

```console
$ kubectl -n longhorn-system get backups.longhorn.io
```

Save this as `restore.yaml`. The restored claim takes its data from the VolumeSnapshot, and its requested size must equal the size of the backed-up volume:

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: evidence-restored
  namespace: pfm-storage
spec:
  storageClassName: pfm-longhorn
  dataSource:
    name: evidence-backup
    kind: VolumeSnapshot
    apiGroup: snapshot.storage.k8s.io
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
---
apiVersion: v1
kind: Pod
metadata:
  name: reader
  namespace: pfm-storage
spec:
  restartPolicy: Never
  containers:
    - name: reader
      image: <utility-image>
      command: ["sh", "-c", "sleep 86400"]
      volumeMounts:
        - name: data
          mountPath: /data
          readOnly: true
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: evidence-restored
```

Create the restored claim and a reader pod:

```console
$ kubectl apply -f restore.yaml
```

Wait for the reader; the restore must finish before the volume attaches:

```console
$ kubectl wait -n pfm-storage --for=condition=Ready pod/reader --timeout=30m
```

Compare the checksum with the one you recorded:

```console
$ kubectl exec -n pfm-storage reader -- sha256sum /data/evidence.txt
```

The digests must match. For a real workload, repeat the exercise with the application: restore, start it and run a query that reads real data. Time the whole run from the start of recovery to a passing query; that number is your measured recovery time. [The Backup and Recovery manual](/docs/backup_recovery/#testing-restores-on-a-schedule) explains how to turn this into a scheduled drill.

To restore a backup that was not made through a VolumeSnapshot, such as one taken by a recurring job or in another cluster, you first create a VolumeSnapshotContent that points at it with the handle `bak://<backup-volume>/<backup-name>`, then a VolumeSnapshot bound to that content. The Longhorn CSI backup page shows both objects.

[Velero](/docs/velero/) can drive the same CSI snapshots when you want Kubernetes objects and Longhorn volume data captured in one backup.

## Schedule Snapshots and Backups

Manual backups prove the path; recurring jobs keep it running. A RecurringJob is a Longhorn resource with a cron schedule, a task and a retention rule, applied to volumes by group or by label.

Save this as `nightly-backup.yaml`. It backs up every volume in the `default` group at 02:00 and keeps 14 backups per volume:

```yaml
apiVersion: longhorn.io/v1beta2
kind: RecurringJob
metadata:
  name: nightly-backup
  namespace: longhorn-system
spec:
  cron: "0 2 * * *"
  task: "backup"
  groups:
    - default
  retentionPolicy: count-based
  retain: 14
  concurrency: 2
```

The `task` field takes `backup`, `snapshot`, `snapshot-cleanup`, `snapshot-delete`, `filesystem-trim` and a few variants. New in v1.13.0, `retentionPolicy: age-based` with `retainAge: 720h` keeps backups by age instead of count; durations take only `h`, `m` and `s` units. Longhorn adds a volume to the `default` group automatically when the volume has no other recurring job.

Create the job:

```console
$ kubectl apply -f nightly-backup.yaml
```

Attach a job to one specific volume with a label instead of a group:

```console
$ kubectl -n longhorn-system label volumes.longhorn.io <volume-name> recurring-job.longhorn.io/nightly-backup=enabled
```

Alert on backup age, not only on job failures. A job that silently stops running leaves the live volume healthy while the last good backup grows older every night.

## Test a Failed Storage Node

Replication only earns its cost if a node can fail without data loss. Test it on a disposable cluster, after a successful restore, before you trust it in production.

:::caution
Powering off a storage node interrupts workloads on it, and can lose data if replicas or fencing are wrong. Run this only on a disposable cluster with a verified backup.
:::

Before the test, confirm every replica of the test volume is healthy and on a different node:

```console
$ kubectl -n longhorn-system get replicas.longhorn.io
```

Power off one node through the hypervisor or lab power control, then watch what happens. Kubernetes marks the node `NotReady` after about a minute and, after about five minutes, marks its pods for deletion. Those pods then stay `Terminating`, and a ReadWriteOnce volume stays attached to the dead node, so the replacement pod waits in `ContainerCreating`. This is Kubernetes protecting you from two writers.

Longhorn can break that deadlock for you. The `nodeDownPodDeletionPolicy` setting (default `do-nothing`) can force-delete StatefulSet pods, Deployment pods or both on a node that is down, which releases the volume. Turn it on only when you are certain a node marked down cannot still write, because a node that is `NotReady` is not necessarily powered off.

Meanwhile the volume reports `degraded`. Longhorn waits up to 600 seconds (the `replica-replenishment-wait-interval` setting) for the failed replica to come back before building a new one elsewhere, because reusing old data is faster than copying all of it.

Bring the node back and wait for every volume to return to `healthy`. Then compare checksums and restore the latest backup once more. Never fail a second node while the first failure has left volumes without their full replica count.

## Plan Capacity and Rebuild Traffic

Replicas multiply disk use, and rebuilds compete with applications, so size for the bad day rather than the quiet one.

A 100 GiB volume with three replicas can consume about 300 GiB across the cluster before snapshots, plus headroom. Thin provisioning delays the allocation; it does not remove the need. By default Longhorn stops scheduling new replicas on a disk once less than 25% of it is free (`storage-minimal-available-percentage`), and allows scheduled replicas to add up to 100% of the disk's usable space (`storage-over-provisioning-percentage`).

Measure application latency while a rebuild runs. Rebuilding a large replica moves every block across the network: 100 GiB over a sustained 100 Mbit/s path takes about 2.4 hours before overhead and new writes. Longhorn recommends SSD or NVMe disks because latency, more than throughput, decides whether volumes stay stable under rebuild load.

Keep synchronous replicas inside one site. Spreading them across a link that drops or slows makes every write wait for the slowest replica. Use backups to a remote target, or the application's own replication, for remote copies.

## Run Without an Internet Connection

An air-gapped cluster needs every Longhorn image in a registry it can reach, and a backup target that does not depend on the outside world.

The v1.13.0 release lists 14 images in `longhorn-images.txt`: the Longhorn manager, engine, instance manager, share manager, backing image manager, UI and CLI, plus CSI sidecars and the support bundle kit. Use the list for the exact release you install, never one copied from another version.

On a connected machine, download the image list:

```console
$ curl -sSfLO https://raw.githubusercontent.com/longhorn/longhorn/v1.13.0/deploy/longhorn-images.txt
```

Download the save script:

```console
$ curl -sSfLO https://raw.githubusercontent.com/longhorn/longhorn/v1.13.0/scripts/save-images.sh
```

Make it executable:

```console
$ chmod +x save-images.sh
```

Pull every image and save them to one archive (set `CONTAINER_CLI=podman` to use Podman instead of Docker):

```console
$ ./save-images.sh --image-list longhorn-images.txt --images longhorn-images.tar.gz
```

Download the chart itself:

```console
$ helm pull longhorn/longhorn --version 1.13.0
```

Carry the archive, the image list, the chart and `load-images.sh` from the same release across the gap. On the far side, push the images into your registry:

```console
$ ./load-images.sh --image-list longhorn-images.txt --images longhorn-images.tar.gz --registry registry.example.com
```

Install from the local chart, pointing every image at the private registry:

```console
$ helm install longhorn ./longhorn-1.13.0.tgz --namespace longhorn-system --create-namespace --set privateRegistry.registryUrl=registry.example.com
```

Once `registryUrl` is set, Longhorn pulls only from that registry, so a missing image fails the install. Prove the bundle by provisioning on a node with an empty image cache, and by rebooting a storage node. The registry is now a dependency of storage recovery: give it durable storage, valid certificates and DNS that work during the outage you are planning for. [The Harbor manual](/docs/harbor/) covers running one.

Losing the uplink is a different test from losing the storage network. Running volumes keep working, but image pulls, remote backups and credential refresh may not. Alert on backup age during the outage, and after the link returns, confirm new backups complete and restore.

## Upgrade Safely

Longhorn enforces its upgrade path, so plan each upgrade as one minor version at a time.

Longhorn supports upgrades only from the previous minor version (for example, v1.12.x to v1.13.x) and patch upgrades within a minor version. It refuses a skipped minor version and blocks downgrades: once v1.13.0 is running, you cannot roll back to v1.12. A Helm rollback is not a storage rollback.

Before upgrading:

- Confirm the Kubernetes version meets the new release's minimum (v1.34 for v1.13.0).
- Fix any volume in the `faulted` state first; an upgrade can delete replicas Longhorn considers unusable.
- Take a Longhorn system backup, which records volumes, settings and other Longhorn resources to the backup target.
- For V2 volumes, live upgrade to v1.13.0 works only from v1.12.2 with its prerequisites met; otherwise detach every V2 volume first.
- Make sure at least one `longhorn-global-manager` pod can be scheduled; the Deployment is new in v1.13.0.

Upgrade the manager through Helm:

```console
$ helm upgrade longhorn longhorn/longhorn --namespace longhorn-system --version 1.13.0
```

The manager upgrade does not upgrade running volume engines. Upgrade them afterwards, per volume through the UI, or automatically by setting `concurrent-automatic-engine-upgrade-per-node-limit` above its default of `0`, which disables automatic engine upgrades. Wait for every volume to return to `healthy` between steps, and keep the Longhorn upgrade apart from Kubernetes, operating system and disk changes so that you can tell which one broke something.

## When It Breaks

Start with evidence, not deletion. Collect PVC events, Longhorn volume conditions and replica state before you change anything; a destructive action can remove the last good copy.

### PVC Stays Pending

Symptom: the claim stays `Pending` and no Longhorn volume appears, or the volume never becomes schedulable.

Likely causes, in order: no node has a schedulable disk with enough free space; the StorageClass name is wrong; the requested replica count is higher than the number of eligible nodes.

Read the claim's events:

```console
$ kubectl describe pvc <pvc-name> -n <namespace>
```

Check disk scheduling and free space per node:

```console
$ kubectl -n longhorn-system get nodes.longhorn.io
```

Free disk space or add a disk. Lowering the replica count makes the error go away by removing the redundancy you asked for.

### Volume Attaches but the Pod Cannot Mount It

Symptom: the pod stays in `ContainerCreating` with `MountVolume.SetUp failed` and `already mounted or mount point busy` in the events.

The usual cause is `multipathd` on the node claiming the Longhorn block device before Kubernetes can mount it. Check whether it runs:

```console
$ systemctl status multipathd
```

If you do not need multipath, stop and disable it. If you do, add a blacklist for the Longhorn devices in `/etc/multipath.conf` and restart the service, following the Longhorn knowledge base article on multipath. On SELinux-enforcing hosts, an SELinux denial produces a similar symptom; the installation requirements link to the fix.

### Volume Degraded or Faulted

Symptom: the volume shows `degraded` (fewer healthy replicas than requested) or `faulted` (no usable replica).

Read the volume's robustness and the node it runs on:

```console
$ kubectl -n longhorn-system get volumes.longhorn.io <volume-name>
```

List its replicas and where they live:

```console
$ kubectl -n longhorn-system get replicas.longhorn.io -l longhornvolume=<volume-name>
```

A degraded volume usually rebuilds by itself once a node with free space is available; check disk space and node status first. For a faulted volume, do not delete replica directories or force salvage from the UI on instinct. Follow the data recovery procedures in the Longhorn documentation, and restore from backup if no replica is trustworthy.

### Disk Fills Up

Symptom: a node's disk shows as unschedulable, or writes fail on the host.

Likely causes: accumulated snapshots, replica rebuilds landing on the disk, or a data path that fell back to the root file system. Check where `/var/lib/longhorn` is mounted:

```console
$ findmnt /var/lib/longhorn
```

Add a `snapshot-cleanup` or `snapshot-delete` recurring job, move replicas off the disk by evicting it, or add capacity. The 25% free-space floor exists so rebuilds have room; do not lower it to fix a full disk.

### Backups Stop or the Target Shows Unavailable

Symptom: no new backups appear, or the backup target's `AVAILABLE` column reads `false`.

Read the target's conditions:

```console
$ kubectl -n longhorn-system describe backuptargets.longhorn.io default
```

Likely causes: wrong credentials or endpoint in the Secret, a certificate the nodes do not trust (`AWS_CERT` missing), a path-style versus virtual-hosted-style mismatch, or a retention rule on the bucket that deleted objects Longhorn still needs. Test reachability from inside the cluster, not from your laptop. For NFS targets, confirm every node has an NFSv4 client installed.

### Pod Stuck After a Node Failure

Symptom: after a node goes down, the replacement pod sits in `ContainerCreating` and the old pod stays `Terminating`.

The ReadWriteOnce volume is still attached to the dead node. Confirm the node is really off, then force-delete the old pod:

```console
$ kubectl delete pod <pod-name> -n <namespace> --force --grace-period=0
```

To handle this automatically in future, set `nodeDownPodDeletionPolicy` as described in [Test a Failed Storage Node](#test-a-failed-storage-node).

## Choosing Longhorn

Longhorn suits clusters that have local disks on three or more nodes and need replicated block storage without a separate storage system. It is a poor fit when nodes lack the disks, network or CPU it needs, or when nobody on the team will test restores and node failures. A single local disk is simpler for disposable data, and a dedicated storage system may suit large shared workloads better. Choose from your recovery requirements, not the feature list.

## Quick Reference

| Task | Command |
| --- | --- |
| Check node prerequisites | `./longhornctl check preflight` |
| Install (Helm) | `helm install longhorn longhorn/longhorn --namespace longhorn-system --create-namespace --version 1.13.0` |
| Install (manifest) | `kubectl apply --server-side -f longhorn.yaml` |
| Longhorn pods | `kubectl -n longhorn-system get pods` |
| Nodes and disks | `kubectl -n longhorn-system get nodes.longhorn.io` |
| Volumes and robustness | `kubectl -n longhorn-system get volumes.longhorn.io` |
| Replicas | `kubectl -n longhorn-system get replicas.longhorn.io` |
| Backup target status | `kubectl -n longhorn-system get backuptargets.longhorn.io` |
| Backups | `kubectl -n longhorn-system get backups.longhorn.io` |
| Recurring jobs | `kubectl -n longhorn-system get recurringjobs.longhorn.io` |
| Wait for a CSI backup | `kubectl -n <ns> wait volumesnapshot/<name> --for=jsonpath='{.status.readyToUse}'=true` |
| Upgrade | `helm upgrade longhorn longhorn/longhorn --namespace longhorn-system --version <next-minor>` |

| Setting or Parameter | Default | Meaning |
| --- | --- | --- |
| `numberOfReplicas` (StorageClass) | `3` | Copies on separate nodes |
| `staleReplicaTimeout` (StorageClass) | `2880` minutes | How long a failed replica is kept for reuse |
| VolumeSnapshotClass `type` | none | `snap` for an in-cluster snapshot, `bak` for a backup |
| `defaultBackupStore.pollInterval` (Helm) | `300` seconds | How often Longhorn rereads the backup target |
| `snapshot-max-count` | `250` | Snapshots allowed per volume |
| `storage-minimal-available-percentage` | `25` | Free disk below which scheduling stops |
| `replica-replenishment-wait-interval` | `600` seconds | Wait before rebuilding a failed replica elsewhere |
| `nodeDownPodDeletionPolicy` (Helm) | `do-nothing` | Whether Longhorn force-deletes pods on a down node |

## Sources

- [Longhorn v1.13.0 release notes](https://github.com/longhorn/longhorn/releases/tag/v1.13.0): release date, Kubernetes v1.34 minimum, V2 data engine status, age-based retention, `longhorn-global-manager`.
- [Longhorn releases](https://github.com/longhorn/longhorn/releases): v1.12.2 and v1.10.5 patch release dates.
- [Installation requirements](https://longhorn.io/docs/1.13.0/deploy/install/): node packages, `open-iscsi` 2.1.12 warning, `longhornctl` preflight.
- [Install with Helm](https://longhorn.io/docs/1.13.0/deploy/install/install-with-helm/), [install with kubectl](https://longhorn.io/docs/1.13.0/deploy/install/install-with-kubectl/) and [air-gap installation](https://longhorn.io/docs/1.13.0/deploy/install/airgap/): chart commands, the plain manifest, image list, `privateRegistry.registryUrl`.
- [Architecture and concepts](https://longhorn.io/docs/1.13.0/concepts/): engines, replicas, snapshots and backups.
- [StorageClass parameters](https://longhorn.io/docs/1.13.0/references/storage-class-parameters/) and [settings reference](https://longhorn.io/docs/1.13.0/references/settings/): defaults quoted in Quick Reference.
- [Setting a backup target](https://longhorn.io/docs/1.13.0/snapshots-and-backups/backup-and-restore/set-backup-target/): URL format, Secret keys, the ban on backupstore retention rules.
- [CSI VolumeSnapshot associated with Longhorn backup](https://longhorn.io/docs/1.13.0/snapshots-and-backups/csi-snapshot-support/csi-volume-snapshot-associated-with-longhorn-backup/): `type: bak`, restore through `dataSource`.
- [Recurring snapshots and backups](https://longhorn.io/docs/1.13.0/snapshots-and-backups/scheduling-backups-and-snapshots/): RecurringJob fields and retention policies.
- [Node failure handling](https://longhorn.io/docs/1.13.0/high-availability/node-failure/): failure timeline and pod deletion policy.
- [Upgrade](https://longhorn.io/docs/1.13.0/deploy/upgrade/): upgrade path enforcement, downgrade prevention, manual checks.
- [Best practices](https://longhorn.io/docs/1.13.0/best-practices/): hardware guidance and disk setup.
- [Troubleshooting multipath](https://longhorn.io/kb/troubleshooting-volume-with-multipath/): the `multipathd` mount failure.

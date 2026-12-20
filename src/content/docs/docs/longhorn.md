---
title: "Longhorn Field Manual"
description: "Run Longhorn block storage on Kubernetes: prepare nodes, provision replicated volumes, back up to an external target, and prove the restore."
sidebar:
  label: "Longhorn"
  order: 19
---

Download the [Longhorn PDF](/field-manuals/longhorn.pdf) for offline use, the [EPUB](/field-manuals/epub/longhorn.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#longhorn-field-manual).

## About This Manual

This manual covers Longhorn with its default V1 data engine: preparing nodes, installing with Helm, provisioning, growing and sharing volumes, taking snapshots, sending backups to an external backup target, scheduling them, restoring into a new volume, draining nodes, and testing node failure, upgrades and air-gapped installs. It leaves out V2 data engine tuning and the internals of ReadWriteMany volumes. It is for engineers who run stateful workloads on clusters they operate. You need working knowledge of [the Kubernetes manual](/docs/kubernetes/), [the Helm manual](/docs/helm/) and Linux hosts ([the Linux and systemd manual](/docs/linux_systemd/)). Backup principles (the 3-2-1 rule, recovery objectives, restore drills) belong to [the Backup and Recovery manual](/docs/backup_recovery/), and backing up Kubernetes objects belongs to [the Velero manual](/docs/velero/).

For a new install, start at [Prepare the Nodes](#prepare-the-nodes). For a volume that is broken right now, go to [Failure Modes and Fixes](#failure-modes-and-fixes). Commands, settings and defaults were checked, most recently on 2026-12-12, against the documentation and Helm chart for **Longhorn v1.13.0**, the current release, published 2026-09-29. It requires Kubernetes v1.34 or later. Patch releases for older lines shipped since then: v1.12.2 on 2026-11-09 and v1.10.5 on 2026-11-27.

## Purpose and Scope

Longhorn is distributed block storage for Kubernetes, built from the local disks of your own nodes. It is a Cloud Native Computing Foundation (CNCF) project. Kubernetes asks for storage with a PersistentVolumeClaim (PVC), a StorageClass picks the provisioner, and the Container Storage Interface (CSI) driver `driver.longhorn.io` turns that request into a Longhorn volume. CSI is the standard plug-in interface that lets Kubernetes use a storage system without code for that system in Kubernetes itself.

Each volume has one **engine** and several **replicas**. The engine is the process that presents the volume to the pod as a block device; it runs on the node where the pod runs. A replica is a full copy of the volume's data on one node. Every write goes to every replica before the engine reports it complete (synchronous replication), and each replica lives on a different node. For example, a 10 GiB PVC with three replicas runs one engine next to the pod and keeps three 10 GiB replica directories on three nodes under `/var/lib/longhorn`. If one node fails, the volume keeps serving from the other two, then rebuilds a third replica on another node. The figure shows this volume and where its backups go.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/longhorn-light.svg" alt="One Longhorn V1 volume with three replicas, drawn as three cluster nodes and a backup target outside the cluster. On node 2 the application pod mounts its PersistentVolumeClaim as a block device served over iSCSI by the volume's engine, which runs on the same node as the pod. The engine writes every block to all three replicas, one on each node under /var/lib/longhorn, and reports the write complete only after every replica has it. Separately, a backup copies a snapshot from a replica to the backup target, an S3-compatible, NFS, SMB or Azure Blob store outside the cluster, which is the only copy that survives losing the cluster." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/longhorn-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The engine runs on the pod's node and sends every write to all three replicas, one per node, before the write counts as done. Only the backup leaves the cluster, so only the backup survives losing it.</figcaption>
</figure>

Longhorn runs as several workloads in the `longhorn-system` namespace:

- The `longhorn-manager` DaemonSet, one pod per node, which owns the volumes on that node.
- Instance manager pods, which run the engine and replica processes.
- The CSI plugin and its sidecars, which connect Kubernetes requests to Longhorn.
- The UI, a web console for the same operations.
- New in v1.13.0, the `longhorn-global-manager` Deployment, which runs cluster-wide controllers.

Three kinds of copy appear in this manual, and each covers a different failure:

| Copy | Where It Lives | Survives |
| --- | --- | --- |
| Replica | A live copy on another node, written synchronously | A node or disk failure |
| Snapshot | A point in time stored inside the volume's own replicas | A bad write or deploy you notice in time |
| Backup | A snapshot copied to a backup target outside the cluster (S3-compatible, NFS, SMB/CIFS or Azure Blob) | Loss of the volume, the nodes or the whole cluster |

A replica copies an accidental `DELETE` to every node in milliseconds, and a snapshot is lost with the replicas that hold it. Only a backup is independent of the cluster. [The Backup and Recovery manual](/docs/backup_recovery/#backup-versus-replication-versus-snapshot) explains the general rule.

Longhorn has two data engines, the code paths that move data between the pod and the disks. **V1**, the default, serves volumes over iSCSI (a protocol that carries disk commands over TCP) from disks that hold a file system. **V2** is built on the Storage Performance Development Kit (SPDK), a set of libraries that drive disks from user space; it became generally available in v1.12.0 and needs Linux kernel 6.7 or later, huge pages (large memory pages reserved at boot), a dedicated CPU core per node and block-type disks. The two have different prerequisites and failure behavior, so do not apply V1 advice from this manual to V2 volumes.

A block-level snapshot of a running database is crash-consistent: the data is in the same state as after a sudden power loss. The database usually recovers through its own log replay, but that is not guaranteed. When the data matters, use the database's native backup or pause its writes first; [the Databases manual](/docs/databases/#backup-pg_dump-versus-pgbackrest-in-brief) covers the PostgreSQL tools.

## Prepare the Nodes

Most Longhorn installation failures are node failures: a missing package, a stopped daemon, or a disk that is not what you think it is. Prepare and check every node that will hold replicas before you install.

Each V1 storage node needs:

- `open-iscsi` installed with the `iscsid` daemon running and the `iscsi_tcp` kernel module loaded. Avoid `open-iscsi` 2.1.12; a breaking upstream change makes volume attachment fail. Versions 2.1.11 and earlier, and 2.1.13 and later, work.
- An NFSv4 client, needed for ReadWriteMany volumes and NFS backup targets.
- `bash`, `curl`, `findmnt`, `grep`, `awk`, `blkid` and `lsblk`.
- Mount propagation enabled in the container runtime and kubelet (the default on current distributions). Mount propagation lets a mount made inside a privileged pod appear on the host, which is how Longhorn hands volumes to other pods.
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

Load it again at every boot, so a rebooted node can still attach volumes:

```console
$ echo iscsi_tcp | sudo tee /etc/modules-load.d/iscsi_tcp.conf
```

Confirm the daemon is running:

```console
$ systemctl status iscsid
```

If the status is not `active`, start the daemon and enable it at boot:

```console
$ sudo systemctl enable --now iscsid
```

Other distributions use different package names (`iscsi-initiator-utils` and `nfs-utils` on RHEL-family systems); the installation requirements page lists each.

Keep replica data on a dedicated, deliberately mounted disk. If the disk fails to mount at boot, the data path becomes an ordinary directory on the root file system, and replicas then fill the operating system disk. Use real failure domains, parts of the system that fail independently: three virtual machines on the same physical disk give you three replicas and one point of failure.

### Check Nodes With `longhornctl`

`longhornctl` is Longhorn's command-line tool. Its preflight check runs a short-lived DaemonSet that inspects every node and reports missing packages and services.

Download the v1.13.0 binary for an AMD64 workstation (replace `amd64` with `arm64` for an ARM machine):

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

The same tool can install the missing packages and modules on every node for you, as an alternative to the manual steps above:

```console
$ ./longhornctl --kubeconfig ~/.kube/config --image longhornio/longhorn-cli:v1.13.0 install preflight
```

Run `check preflight` again afterwards. For V2 nodes, add `--enable-spdk` to both commands so they also cover the V2 prerequisites.

## Deploy Longhorn

With the nodes ready, install Longhorn. Docker Compose does not apply: Longhorn is a CSI driver and a set of controllers that watch the Kubernetes API, so it runs only inside a cluster. Helm is the path the project recommends and the one most of this manual assumes; the project also ships a plain manifest built from the same chart, for a cluster that manages nothing else with Helm.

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

The chart creates a StorageClass named `longhorn` and marks it as the cluster's default class. It keeps 3 replicas and uses `reclaimPolicy: Delete`, so deleting a PVC that uses it also deletes the Longhorn volume and its data. To change defaults such as the data path or the replica count for the default class, pass a values file at install time; the chart's `defaultSettings` and `persistence` keys hold them. Keep that values file in version control. A later `helm upgrade` that sets any value must pass it again.

### On Kubernetes With Manifests

The project renders the same chart into one plain manifest per release and publishes it alongside the source, for a cluster where adding a Helm release is not an option. Download it at the exact tag you install. It has no values file, so you set initial options by editing the ConfigMaps in the downloaded file before you apply it.

Download the manifest for v1.13.0:

```console
$ curl -sSfLo longhorn.yaml https://raw.githubusercontent.com/longhorn/longhorn/v1.13.0/deploy/longhorn.yaml
```

Apply it with server-side apply. The project's instructions use a plain `kubectl apply -f`, which also works. Server-side apply does not copy each large CustomResourceDefinition into an annotation on the object:

```console
$ kubectl apply --server-side -f longhorn.yaml
```

Watch the pods come up, as in the Helm install:

```console
$ kubectl -n longhorn-system get pods
```

Then list the Longhorn nodes with `kubectl -n longhorn-system get nodes.longhorn.io`, also as in the Helm install.

The release also contains a `podsecuritypolicy.yaml` manifest. It is only for clusters older than Kubernetes v1.25, which v1.13.0 does not support, so you do not need it.

## Provision a Volume

With Longhorn running, you can request storage. A StorageClass of your own lets you set replica count and reclaim behavior per workload without changing the cluster default. The example creates a lab namespace, a class and a 1 GiB claim.

Save this as `storage.yaml`. `reclaimPolicy: Retain` keeps the Longhorn volume when its PVC is deleted, so a mistaken delete does not destroy data; it also means you must delete unused volumes yourself.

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

`numberOfReplicas` is the number of copies on separate nodes. `allowVolumeExpansion: true` lets you grow the volume later. `staleReplicaTimeout` is left at its default of 2880 minutes (48 hours): how long Longhorn keeps a failed replica for reuse before it deletes the replica.

Create the namespace, class and claim:

```console
$ kubectl apply -f storage.yaml
```

Check that the claim is `Bound`:

```console
$ kubectl get pvc evidence -n pfm-storage
```

See the Longhorn volume behind it. The `STATE` column shows whether it is attached, and the `ROBUSTNESS` column shows `healthy` (all replicas working), `degraded` (fewer working replicas than requested) or `faulted` (no working replica):

```console
$ kubectl -n longhorn-system get volumes.longhorn.io
```

If the claim stays `Pending`, see [PVC Stays Pending](#pvc-stays-pending). Do not lower the replica count as a first response; that removes the redundancy you asked for.

## Write and Verify Test Data

To prove anything about storage, you need data with a known checksum. The writer pod mounts the claim and keeps running so you can write into it.

Save this as `writer.yaml`. Replace `<utility-image>` with a small image you trust that provides `sh`, `sleep`, `sync` and `sha256sum`:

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

A pod restart must detach and reattach the volume with the data intact. Deleting the pod leaves the PVC and its data in place.

Delete the writer:

```console
$ kubectl delete pod writer -n pfm-storage
```

Create it again from the same manifest:

```console
$ kubectl apply -f writer.yaml
```

Wait for readiness, then run the same `sha256sum` command; the digest must match. If the new pod landed on the same node, you have proved reattachment, not failover. For a cross-node test, cordon the original node (`kubectl cordon <node-name>`) before you recreate the pod, and uncordon it afterwards.

ReadWriteOnce is a Kubernetes access mode, not a lock the application can rely on. Never force an attachment while an old writer might still be running on another node.

## Take Snapshots

Snapshots come before backups, because every Longhorn backup starts from one. A snapshot records the volume's state at one moment and is stored inside the volume's replicas. It costs little and lets you roll back a bad change, but it is lost if the volume is lost. Longhorn also creates system snapshots of its own during replica rebuilds.

Through Kubernetes, you take a Longhorn snapshot with the CSI VolumeSnapshot API. That API needs the snapshot CustomResourceDefinitions (CRDs) and the snapshot controller from the Kubernetes `external-snapshotter` project. Some distributions ship them; on others you install them yourself, at the version the Longhorn chart's snapshotter image names.

Check whether the snapshot API is present. A `NotFound` error means you must install it first:

```console
$ kubectl get crd volumesnapshotclasses.snapshot.storage.k8s.io
```

Save this as `snapshot-classes.yaml`. A VolumeSnapshotClass tells Kubernetes which driver handles a snapshot request. Its `type` parameter decides what a VolumeSnapshot means to Longhorn: `snap` makes an in-cluster snapshot, `bak` makes a backup on the backup target.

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

A VolumeSnapshot that names `longhorn-snapshot` creates an in-cluster snapshot. [Back Up and Restore a Volume](#back-up-and-restore-a-volume) uses `longhorn-backup` the same way to create a backup, and shows the `dataSource` field that restores a snapshot or a backup into a new PVC.

Each volume holds at most 250 snapshots by default (the `snapshot-max-count` setting). Snapshots also use disk space as the volume changes, so remove old ones with a recurring job (see [Schedule Snapshots and Backups](#schedule-snapshots-and-backups)) before they accumulate.

## Configure a Backup Target

A backup needs somewhere outside the cluster to go. A backup target is that place: an S3-compatible bucket, an NFS export, an SMB/CIFS share or Azure Blob Storage. Object storage is the better choice because nothing has to be mounted on the nodes. Backups are incremental: after the first full copy, Longhorn uploads only changed blocks, 2 MiB each by default.

Longhorn manages the lifecycle of everything in the backupstore (the data Longhorn writes to the target). Its documentation forbids retention or lifecycle rules on the bucket, because deleting objects without Longhorn's knowledge breaks its chains of incremental backups. If you need an immutable copy, replicate the bucket to a second, locked bucket instead of locking the bucket Longhorn writes to. [The Object Storage manual](/docs/object_storage/) covers buckets, credentials and replication.

Create the Secret that holds the bucket credentials and, for a self-hosted store, its endpoint. It must be in the `longhorn-system` namespace:

```console
$ kubectl create secret generic longhorn-backup-credentials -n longhorn-system --from-literal=AWS_ACCESS_KEY_ID=<access-key> --from-literal=AWS_SECRET_ACCESS_KEY=<secret-key> --from-literal=AWS_ENDPOINTS=https://s3.example.com:9000
```

For a store with a private certificate authority, add `--from-file=AWS_CERT=./ca.pem` to that command. For a store that requires virtual-hosted-style addresses (the bucket name in the host name, such as `longhorn-backups.s3.example.com`), add the key `VIRTUAL_HOSTED_STYLE` with the value `true`.

Save the default backup target as Helm values in `backup-values.yaml`. The target URL format is `s3://<bucket>@<region>/<optional-path>`; S3-compatible stores that ignore regions still need a placeholder region.

```yaml
defaultBackupStore:
  backupTarget: s3://longhorn-backups@us-east-1/
  backupTargetCredentialSecret: longhorn-backup-credentials
  pollInterval: 300
```

`pollInterval` is how often, in seconds, Longhorn reads the target again to discover backups made elsewhere; 300 is the default.

Apply the values to the running release, keeping every value you set before:

```console
$ helm upgrade longhorn longhorn/longhorn --namespace longhorn-system --version 1.13.0 --reuse-values --values backup-values.yaml
```

Check that the target is available:

```console
$ kubectl -n longhorn-system get backuptargets.longhorn.io
```

The `default` target must show `AVAILABLE` as `true`. Since v1.8.0 Longhorn supports several backup targets; Longhorn uses the one named `default` unless a volume or job names another. If it shows `false`, see [Backups Stop or the Target Shows Unavailable](#backups-stop-or-the-target-shows-unavailable).

## Back Up and Restore a Volume

A backup is proven only after you restore it. This section takes a backup of the test volume, restores it into a new volume and compares checksums, leaving the original untouched.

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

Wait for the reader. The restore must finish before the volume attaches, so a large volume takes longer:

```console
$ kubectl wait -n pfm-storage --for=condition=Ready pod/reader --timeout=30m
```

Compare the checksum with the one you recorded:

```console
$ kubectl exec -n pfm-storage reader -- sha256sum /data/evidence.txt
```

The digests must match. For a real workload, repeat the exercise with the application: restore, start it and run a query that reads real data. Time the whole run from the start of recovery to a passing query; that number is your measured recovery time. [The Backup and Recovery manual](/docs/backup_recovery/#testing-restores-on-a-schedule) explains how to turn this into a scheduled drill.

To restore a backup that was not made through a VolumeSnapshot, such as one taken by a recurring job or in another cluster, first create a VolumeSnapshotContent that points at it with the handle `bak://<backup-volume>/<backup-name>`, then a VolumeSnapshot bound to that content. The Longhorn CSI backup page shows both objects.

[Velero](/docs/velero/) can drive the same CSI snapshots when you want Kubernetes objects and Longhorn volume data captured in one backup.

## Schedule Snapshots and Backups

A manual backup proves the path; a recurring job runs it every day. A RecurringJob is a Longhorn resource with a cron schedule, a task and a retention rule. You apply it to volumes by group or by label.

Save this as `nightly-backup.yaml`. At 02:00 it backs up the attached volumes in the `default` group, keeps 14 backups per volume, and runs on at most 2 volumes at a time (`concurrency`):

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

The `task` field takes `backup`, `snapshot`, `snapshot-cleanup`, `snapshot-delete`, `filesystem-trim` and a few variants. New in v1.13.0, `retentionPolicy: age-based` with `retainAge: 720h` keeps backups by age instead of count; durations take only `h`, `m` and `s` units, so 30 days is `720h`. Longhorn adds a volume to the `default` group automatically when the volume has no other recurring job.

A detached volume, such as one whose workload is scaled to zero, is skipped by default, because the `allow-recurring-job-while-volume-detached` setting defaults to `false`. If detached volumes must also be protected, enable that setting deliberately. Longhorn then attaches each detached volume for the job, and a workload that starts during the job waits until the job finishes. Show the current value:

```console
$ kubectl -n longhorn-system get settings.longhorn.io allow-recurring-job-while-volume-detached
```

Create the job:

```console
$ kubectl apply -f nightly-backup.yaml
```

To attach a job to one specific volume instead of a group, label the volume:

```console
$ kubectl -n longhorn-system label volumes.longhorn.io <volume-name> recurring-job.longhorn.io/nightly-backup=enabled
```

Alert on backup age, not only on job failures. If a job stops running without an error, or skips a detached volume, the live volume stays healthy while the last good backup gets older every night. Show each volume's state beside the time of its last backup, and check detached volumes in particular:

```console
$ kubectl -n longhorn-system get volumes.longhorn.io -o custom-columns=NAME:.metadata.name,STATE:.status.state,LAST_BACKUP:.status.lastBackupAt
```

## Grow a Volume

When an application runs out of space, you grow its PVC; you do not move the data. Longhorn expands V1 volumes online, while the pod keeps running, and then grows the ext4 or XFS file system on it. Two conditions apply:

- The StorageClass must have `allowVolumeExpansion: true`, as `pfm-longhorn` does.
- The new size must be larger than the current size. You cannot shrink a volume.

Request the larger size on the claim:

```console
$ kubectl patch pvc <pvc-name> -n <namespace> -p '{"spec":{"resources":{"requests":{"storage":"2Gi"}}}}'
```

Check that the claim's `CAPACITY` column shows the new size:

```console
$ kubectl get pvc <pvc-name> -n <namespace>
```

Confirm that the file system grew, from inside the pod that mounts the claim:

```console
$ kubectl exec -n <namespace> <pod-name> -- df -h <mount-path>
```

If the claim size changes but the file system does not, read the claim's events with `kubectl describe pvc`.

## Share a Volume Between Pods

Some workloads need one volume mounted read-write by pods on several nodes, the ReadWriteMany (RWX) access mode. Longhorn provides it by running an NFSv4 server for the volume in a share manager pod, named `share-manager-<volume-name>`, in the `longhorn-system` namespace. Every node that mounts the volume needs the NFSv4 client from [Prepare the Nodes](#prepare-the-nodes), and node host names must be unique in the cluster.

Save this as `shared.yaml`. It is an ordinary claim with a different access mode:

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: shared
  namespace: pfm-storage
spec:
  accessModes:
    - ReadWriteMany
  storageClassName: pfm-longhorn
  resources:
    requests:
      storage: 1Gi
```

Create the claim:

```console
$ kubectl apply -f shared.yaml
```

When the first pod mounts the claim, Longhorn starts the share manager pod. Check that it is running:

```console
$ kubectl -n longhorn-system get pods | grep share-manager
```

The share manager is one pod on one node. If that node fails, every client waits until Longhorn starts a new share manager on another node and a 90-second lock recovery period ends. The StorageClass parameter `nfsOptions` replaces the default NFS mount options; Longhorn does not check the string, so a typing error shows up only as a failed mount. Live migration of KubeVirt virtual machines uses a different kind of RWX volume, set with `migratable: "true"` in the StorageClass and `volumeMode: Block` on the claim; [the KubeVirt manual](/docs/kubevirt/#live-migrate-a-virtual-machine) covers that workload.

## Drain a Node for Maintenance

Operating system patches and hardware work need a node empty of workloads. `kubectl drain` evicts the pods, and Longhorn decides whether to let its own instance manager pod go, based on the `node-drain-policy` setting. The default, `block-if-contains-last-replica`, blocks the drain while the node has the last healthy replica of any volume. That protects you from taking the only good copy offline.

Before you start, check each volume's robustness and its requested replica count. `healthy` means every requested replica works, so a healthy volume with one replica still has only one copy, and the default policy blocks the drain if that copy is on this node:

```console
$ kubectl -n longhorn-system get volumes.longhorn.io -o custom-columns=NAME:.metadata.name,ROBUSTNESS:.status.robustness,REPLICAS:.spec.numberOfReplicas
```

Then list where the replicas of a volume run. Make sure each volume has another healthy replica on a node that stays online:

```console
$ kubectl -n longhorn-system get replicas.longhorn.io -l longhornvolume=<volume-name>
```

Drain the node. `--ignore-daemonsets` is required, because Longhorn runs DaemonSets on every node:

```console
$ kubectl drain <node-name> --ignore-daemonsets
```

`kubectl drain` also cordons the node, and Longhorn stops scheduling new replicas on a cordoned node. Do the maintenance, reboot if needed, then let workloads return:

```console
$ kubectl uncordon <node-name>
```

After the uncordon, Longhorn reuses the existing replicas on the node where it can, which is faster than a full rebuild. Wait for every volume to show `healthy` before you drain the next node. To move replicas off a node before the drain instead, set `node-drain-policy` (Helm key `defaultSettings.nodeDrainPolicy`) to `block-for-eviction`; it is slower and copies data, but no volume runs with fewer replicas during the work. Set the policy back to the default afterwards, because `block-for-eviction` moves replicas every time a node is cordoned. If the drain does not finish, see [Node Drain Hangs on Longhorn Pods](#node-drain-hangs-on-longhorn-pods).

## Test a Failed Storage Node

A drain is a planned outage; a node failure is not. Replication is worth its cost only if a node can fail without data loss. Test it on a disposable cluster, after a successful restore, before you trust it in production.

:::caution
Powering off a storage node interrupts workloads on it, and can lose data if replicas are misplaced or fencing (the mechanism that stops a failed node from writing) is missing. Run this only on a disposable cluster with a verified backup.
:::

The `writer` pod from [Write and Verify Test Data](#write-and-verify-test-data) is a bare pod, and no controller recreates a bare pod when its node fails. Replace it with a one-replica Deployment that uses the same claim. The `Recreate` strategy stops the old pod before it starts a new one, which a ReadWriteOnce volume needs. Save this as `writer-deployment.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: writer
  namespace: pfm-storage
spec:
  replicas: 1
  strategy:
    type: Recreate
  selector:
    matchLabels:
      app: writer
  template:
    metadata:
      labels:
        app: writer
    spec:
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

Delete the bare pod. The claim and its data stay:

```console
$ kubectl delete pod writer -n pfm-storage
```

Create the Deployment:

```console
$ kubectl apply -f writer-deployment.yaml
```

Wait for it to become available:

```console
$ kubectl rollout status deployment/writer -n pfm-storage --timeout=180s
```

Record the node the pod runs on; that is the node you power off:

```console
$ kubectl get pods -n pfm-storage -l app=writer -o wide
```

Confirm the checksum still matches the one you recorded:

```console
$ kubectl exec -n pfm-storage deploy/writer -- sha256sum /data/evidence.txt
```

Confirm every replica of the test volume is healthy and on a different node:

```console
$ kubectl -n longhorn-system get replicas.longhorn.io -l longhornvolume=<volume-name>
```

Power off the writer's node through the hypervisor or lab power control, then watch what happens. Kubernetes marks the node `NotReady` after about a minute and, after about five minutes, marks its pods for deletion. Those pods then stay `Terminating`, and a ReadWriteOnce volume stays attached to the failed node, so the replacement pod waits in `ContainerCreating`. Kubernetes does this on purpose: it cannot prove the old pod stopped writing, so it does not let a second pod write to the same volume.

Longhorn can release the volume for you. The `nodeDownPodDeletionPolicy` setting (default `do-nothing`) can force-delete StatefulSet pods, Deployment pods or both on a node that is down, which releases the volume. It applies only to pods a StatefulSet or Deployment manages; a bare pod is not recreated anywhere, and you recreate it by hand after you confirm the node is off and delete the old pod. Turn it on only when you are certain a node marked down cannot still write, because a node that is `NotReady` is not necessarily powered off. It may only have lost its network.

Meanwhile the volume reports `degraded`. Longhorn waits up to 600 seconds (the `replica-replenishment-wait-interval` setting) for the failed replica to return before it builds a new one on another node, because reusing old data is faster than copying all of it.

Bring the node back and wait for every volume to return to `healthy`. Then compare checksums and restore the latest backup once more. Never fail a second node while the first failure has left volumes without their full replica count.

## Plan Capacity and Rebuild Traffic

The failure test shows rebuild traffic; this section sizes for it. Replicas multiply disk use, and rebuilds compete with applications for disk and network, so size for a node failure rather than for normal load.

A 100 GiB volume with three replicas can use about 300 GiB across the cluster before snapshots, plus free space for rebuilds. Thin provisioning (allocating disk only when data is written) delays the allocation; it does not remove the need. By default Longhorn stops scheduling new replicas on a disk once less than 25% of it is free (`storage-minimal-available-percentage`), and allows scheduled replicas to add up to 100% of the disk's usable space (`storage-over-provisioning-percentage`). [The Capacity Math manual](/docs/capacity_math/) has the general sizing formulas.

Measure application latency while a rebuild runs. Rebuilding a large replica moves every block across the network: 100 GiB over a sustained 100 Mbit/s path takes about 2.4 hours before overhead and new writes. Longhorn recommends SSD or NVMe disks because latency, more than throughput, decides whether volumes stay stable under rebuild load.

Keep synchronous replicas inside one site. Spreading them across a link that drops or slows makes every write wait for the slowest replica. Use backups to a remote target, or the application's own replication, for remote copies.

## Run Without an Internet Connection

An air-gapped cluster has no connection to the internet, so it cannot pull from public registries. It needs every Longhorn image in a registry it can reach, and a backup target that does not depend on the internet.

The v1.13.0 release lists 14 images in `longhorn-images.txt`: the Longhorn manager, engine, instance manager, share manager, backing image manager, UI and CLI, plus CSI sidecars and the support bundle kit. Use the list for the exact release you install, never one copied from another version.

On a connected machine, download the image list:

```console
$ curl -sSfLO https://raw.githubusercontent.com/longhorn/longhorn/v1.13.0/deploy/longhorn-images.txt
```

Download the save script:

```console
$ curl -sSfLO https://raw.githubusercontent.com/longhorn/longhorn/v1.13.0/scripts/save-images.sh
```

Download the load script, which you run on the disconnected side:

```console
$ curl -sSfLO https://raw.githubusercontent.com/longhorn/longhorn/v1.13.0/scripts/load-images.sh
```

Make both scripts executable:

```console
$ chmod +x save-images.sh load-images.sh
```

Pull every image and save them to one archive (set `CONTAINER_CLI=podman` to use Podman instead of Docker):

```console
$ ./save-images.sh --image-list longhorn-images.txt --images longhorn-images.tar.gz
```

Download the chart itself:

```console
$ helm pull longhorn/longhorn --version 1.13.0
```

Carry the archive, the image list, the chart and `load-images.sh` across to the disconnected network. There, push the images into your registry:

```console
$ ./load-images.sh --image-list longhorn-images.txt --images longhorn-images.tar.gz --registry registry.example.com
```

Install from the local chart, pointing every image at the private registry:

```console
$ helm install longhorn ./longhorn-1.13.0.tgz --namespace longhorn-system --create-namespace --set privateRegistry.registryUrl=registry.example.com
```

Once `registryUrl` is set, Longhorn pulls only from that registry, so a missing image fails the install. If the registry needs a login, the chart's `privateRegistry.registrySecret` key names the pull Secret. Test the bundle by provisioning on a node with an empty image cache, and by rebooting a storage node. The registry is now a dependency of storage recovery: give it durable storage, valid certificates and DNS that work during the outage you are planning for. [The Harbor manual](/docs/harbor/) covers running one.

Losing the internet link is a different test from losing the storage network. Running volumes keep working, but image pulls, remote backups and credential refresh may not. Alert on backup age during the outage, and after the link returns, confirm new backups complete and restore.

## Upgrade Safely

Longhorn enforces its upgrade path, so plan each upgrade as one minor version at a time.

Longhorn supports upgrades only from the previous minor version (for example, v1.12.x to v1.13.x) and patch upgrades within a minor version. It refuses a skipped minor version and blocks downgrades: once v1.13.0 is running, you cannot roll back to v1.12. A Helm rollback does not roll back the data or the Longhorn resources.

Before upgrading:

- Confirm the Kubernetes version meets the new release's minimum (v1.34 for v1.13.0).
- Fix any volume in the `faulted` state first; an upgrade can delete replicas Longhorn considers unusable.
- Take a Longhorn system backup, which records volumes, settings and other Longhorn resources to the backup target. The commands follow this list.
- For V2 volumes, live upgrade to v1.13.0 works only from v1.12.2 with its prerequisites met; otherwise detach every V2 volume first.
- Make sure at least one `longhorn-global-manager` pod can be scheduled; the Deployment is new in v1.13.0.

Save this as `system-backup.yaml`. `volumeBackupPolicy: if-not-present` also backs up every volume that has no backup or an outdated latest backup. The system backup needs the `default` backup target from [Configure a Backup Target](#configure-a-backup-target).

```yaml
apiVersion: longhorn.io/v1beta2
kind: SystemBackup
metadata:
  name: pre-upgrade
  namespace: longhorn-system
spec:
  volumeBackupPolicy: if-not-present
```

Create the system backup:

```console
$ kubectl create -f system-backup.yaml
```

Wait until its state reads `Ready`:

```console
$ kubectl -n longhorn-system get systembackup
```

The command below has no values flags, so Helm reuses the values of the last release. If you add any `--set` or `--values` flag, Helm drops all earlier values; in that case pass every values file you use, such as your install values and `backup-values.yaml`. [The Helm manual](/docs/helm/#values-lost-or-old-values-reappear) explains this behavior.

Upgrade the manager through Helm:

```console
$ helm upgrade longhorn longhorn/longhorn --namespace longhorn-system --version 1.13.0
```

The manager upgrade does not upgrade running volume engines. Upgrade them afterwards, per volume through the UI, or automatically by setting `concurrent-automatic-engine-upgrade-per-node-limit` above its default of `0`, which disables automatic engine upgrades. Wait for every volume to return to `healthy` between steps. Keep the Longhorn upgrade separate from Kubernetes, operating system and disk changes, so that you can tell which change caused a problem.

## Failure Modes and Fixes

Start with evidence, not deletion. Collect PVC events, Longhorn volume conditions and replica state before you change anything; a destructive action can remove the last good copy.

### PVC Stays Pending

Symptom: the claim stays `Pending` and no Longhorn volume appears, or the volume never becomes schedulable.

Likely causes, in order: no node has a schedulable disk with enough free space; the StorageClass name is wrong; no replica can be placed on any eligible node. If only some replicas can be placed, the claim does not stay `Pending`: the `allow-volume-creation-with-degraded-availability` setting defaults to `true`, so the claim binds while the Longhorn volume stays `degraded`. A `Bound` claim does not prove the requested redundancy exists, so check the volume's robustness as well as the claim's phase.

Read the claim's events:

```console
$ kubectl describe pvc <pvc-name> -n <namespace>
```

Check disk scheduling and free space per node:

```console
$ kubectl -n longhorn-system get nodes.longhorn.io
```

Check the volume's robustness and scheduling conditions:

```console
$ kubectl -n longhorn-system describe volumes.longhorn.io <volume-name>
```

Correct the StorageClass name if the events say it does not exist. Otherwise free disk space or add a disk. Lowering the replica count removes the error only by removing the redundancy you asked for.

### Volume Attaches but the Pod Cannot Mount It

Symptom: the pod stays in `ContainerCreating` with `MountVolume.SetUp failed` and `already mounted or mount point busy` in the events.

The usual cause is `multipathd`, the Linux multipath daemon, claiming the Longhorn block device before Kubernetes can mount it. Check whether it runs:

```console
$ systemctl status multipathd
```

If you do not need multipath, stop and disable it. If you do, add a blacklist for the Longhorn devices in `/etc/multipath.conf` and restart the service, following the Longhorn knowledge base article on multipath. On hosts with SELinux in enforcing mode, an SELinux denial produces a similar symptom; the installation requirements page links to the fix.

### ReadWriteMany Volume Will Not Mount

Symptom: a pod using an RWX claim stays in `ContainerCreating`, and its events mention a missing `/sbin/mount.<type>` helper program.

The node has no NFSv4 client. Read the pod's events to confirm:

```console
$ kubectl describe pod <pod-name> -n <namespace>
```

Install the NFSv4 client on that node (`nfs-common` on Debian and Ubuntu, `nfs-utils` on RHEL-family systems), as in [Prepare the Nodes](#prepare-the-nodes). If the client is present, check that the `share-manager-<volume-name>` pod is running and read its logs.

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

A degraded volume usually rebuilds by itself once a node with free space is available; check disk space and node status first. For a faulted volume, do not delete replica directories or use the UI's Salvage action (which tries to bring a faulted volume back from its remaining replicas) without a plan. Follow the data recovery procedures in the Longhorn documentation, and restore from backup if no replica is trustworthy.

### Disk Fills Up

Symptom: a node's disk shows as unschedulable, or writes fail on the host.

Likely causes: accumulated snapshots, replica rebuilds landing on the disk, or a data path that fell back to the root file system. Show which file system contains `/var/lib/longhorn`. `--target` finds the containing file system even when the path is not a mount point itself:

```console
$ findmnt --target /var/lib/longhorn --output TARGET,SOURCE,FSTYPE
```

Compare `TARGET` and `SOURCE` with the dedicated mount you configured. If `TARGET` is `/` and `SOURCE` is the root device, the data path is on the root file system and the data disk did not mount. A separate `/var` mount as `TARGET` is another possible fallback.

Add a `snapshot-cleanup` or `snapshot-delete` recurring job, move replicas off the disk by evicting it, or add capacity. The 25% free-space minimum exists so rebuilds have room; do not lower it to fix a full disk.

### Backups Stop or the Target Shows Unavailable

Symptom: no new backups appear, or the backup target's `AVAILABLE` column reads `false`.

Read the target's conditions:

```console
$ kubectl -n longhorn-system describe backuptargets.longhorn.io default
```

Likely causes: wrong credentials or endpoint in the Secret, a certificate the nodes do not trust (`AWS_CERT` missing), a path-style versus virtual-hosted-style mismatch, or a retention rule on the bucket that deleted objects Longhorn still needs. Test reachability from inside the cluster, not from your laptop. For NFS targets, confirm every node has an NFSv4 client installed.

### Node Drain Hangs on Longhorn Pods

Symptom: `kubectl drain` keeps retrying the eviction of an `instance-manager` pod in `longhorn-system` and reports that the eviction would violate the pod's disruption budget.

Likely causes, in order: the node holds the last healthy replica of a volume, either a degraded volume or a healthy volume with only one replica; a volume was attached manually through the UI rather than by a pod, so Kubernetes cannot move it. List the volumes with their robustness and requested replica count, and look for `degraded` robustness, a count of `1`, or an attachment to this node:

```console
$ kubectl -n longhorn-system get volumes.longhorn.io -o custom-columns=NAME:.metadata.name,ROBUSTNESS:.status.robustness,REPLICAS:.spec.numberOfReplicas,NODE:.status.currentNodeID
```

Let degraded volumes rebuild to `healthy` on other nodes, give single-replica volumes a second replica on another node or accept their downtime, and detach manually attached volumes, then run the drain again. Do not change `node-drain-policy` to `always-allow` to finish the drain; that setting allows data loss.

### Pod Stuck After a Node Failure

Symptom: after a node goes down, the replacement pod stays in `ContainerCreating` and the old pod stays `Terminating`.

The ReadWriteOnce volume is still attached to the failed node. Confirm the node is really powered off, then force-delete the old pod.

:::caution
Force deletion removes the pod record without waiting for the node to confirm. If the node is still running, two pods can write the same volume and corrupt it.
:::

```console
$ kubectl delete pod <pod-name> -n <namespace> --force --grace-period=0
```

To handle this automatically in future, set `nodeDownPodDeletionPolicy` as described in [Test a Failed Storage Node](#test-a-failed-storage-node).

## Choosing Longhorn

Longhorn suits clusters that have local disks on three or more nodes and need replicated block storage without a separate storage system. It is a poor fit when nodes lack the disks, network or CPU it needs, or when nobody on the team will test restores and node failures. A single local disk is simpler for disposable data. When you also need a shared file system or S3 object storage from the same disks, [the Rook manual](/docs/rook/) covers Ceph, which provides all three at a higher operating cost. Choose from your recovery requirements, not the feature list.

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
| System backups | `kubectl -n longhorn-system get systembackup` |
| Wait for a CSI backup | `kubectl -n <namespace> wait volumesnapshot/<name> --for=jsonpath='{.status.readyToUse}'=true` |
| Grow a volume | `kubectl patch pvc <pvc-name> -n <namespace> -p '{"spec":{"resources":{"requests":{"storage":"<size>"}}}}'` |
| Drain a node | `kubectl drain <node-name> --ignore-daemonsets` |
| Upgrade | `helm upgrade longhorn longhorn/longhorn --namespace longhorn-system --version <next-minor>` |

| Setting or Parameter | Default | Meaning |
| --- | --- | --- |
| `numberOfReplicas` (StorageClass) | `3` | Copies on separate nodes |
| `staleReplicaTimeout` (StorageClass) | `2880` minutes | How long a failed replica is kept for reuse |
| VolumeSnapshotClass `type` | none | `snap` for an in-cluster snapshot, `bak` for a backup |
| `defaultBackupStore.pollInterval` (Helm) | `300` seconds | How often Longhorn reads the backup target again |
| `snapshot-max-count` | `250` | Snapshots allowed per volume |
| `storage-minimal-available-percentage` | `25` | Free disk below which scheduling stops |
| `storage-over-provisioning-percentage` | `100` | How much replicas may add up to, as a share of usable disk |
| `replica-replenishment-wait-interval` | `600` seconds | Wait before rebuilding a failed replica on another node |
| `node-drain-policy` | `block-if-contains-last-replica` | Whether a drain waits for the last healthy replica |
| `nodeDownPodDeletionPolicy` (Helm) | `do-nothing` | Whether Longhorn force-deletes pods on a down node |
| `concurrent-automatic-engine-upgrade-per-node-limit` | `0` | Engines upgraded automatically per node; `0` turns it off |

## Sources

- [Longhorn v1.13.0 release notes](https://github.com/longhorn/longhorn/releases/tag/v1.13.0): release date, Kubernetes v1.34 minimum, V2 data engine status, age-based retention, `longhorn-global-manager`.
- [Longhorn releases](https://github.com/longhorn/longhorn/releases): v1.12.2 and v1.10.5 patch release dates.
- [Installation requirements](https://longhorn.io/docs/1.13.0/deploy/install/): node packages, `open-iscsi` 2.1.12 warning, `longhornctl` check and install preflight.
- [Install with Helm](https://longhorn.io/docs/1.13.0/deploy/install/install-with-helm/), [install with kubectl](https://longhorn.io/docs/1.13.0/deploy/install/install-with-kubectl/) and [air-gap installation](https://longhorn.io/docs/1.13.0/deploy/install/airgap/): chart commands, the plain manifest and the PodSecurityPolicy note, image list and scripts, `privateRegistry` keys.
- [Longhorn chart values for v1.13.0](https://github.com/longhorn/longhorn/blob/v1.13.0/chart/values.yaml): the default `longhorn` StorageClass, `defaultBackupStore`, `defaultSettings` keys.
- [Architecture and concepts](https://longhorn.io/docs/1.13.0/concepts/): engines, replicas, snapshots and backups.
- [StorageClass parameters](https://longhorn.io/docs/1.13.0/references/storage-class-parameters/) and [settings reference](https://longhorn.io/docs/1.13.0/references/settings/): defaults quoted in Quick Reference, drain and pod deletion policy options.
- [Setting a backup target](https://longhorn.io/docs/1.13.0/snapshots-and-backups/backup-and-restore/set-backup-target/): URL format, Secret keys, the ban on backupstore retention rules.
- [CSI VolumeSnapshot associated with Longhorn backup](https://longhorn.io/docs/1.13.0/snapshots-and-backups/csi-snapshot-support/csi-volume-snapshot-associated-with-longhorn-backup/): `type: bak`, restore through `dataSource`.
- [Recurring snapshots and backups](https://longhorn.io/docs/1.13.0/snapshots-and-backups/scheduling-backups-and-snapshots/): RecurringJob fields and retention policies.
- [Volume expansion](https://longhorn.io/docs/1.13.0/nodes-and-volumes/volumes/expansion/): online expansion, no shrinking, supported file systems.
- [ReadWriteMany volumes](https://longhorn.io/docs/1.13.0/nodes-and-volumes/volumes/rwx-volumes/): share manager pods, NFSv4 client requirement, `nfsOptions`, migratable volumes.
- [Node maintenance](https://longhorn.io/docs/1.13.0/maintenance/maintenance/): drain with `--ignore-daemonsets`, what blocks a drain, node drain policy.
- [Node failure handling](https://longhorn.io/docs/1.13.0/high-availability/node-failure/): failure timeline and pod deletion policy.
- [Back up the Longhorn system](https://longhorn.io/docs/1.13.0/advanced-resources/system-backup-restore/backup-longhorn-system/): the SystemBackup resource and `volumeBackupPolicy`.
- [Upgrade](https://longhorn.io/docs/1.13.0/deploy/upgrade/): upgrade path enforcement, downgrade prevention, manual checks.
- [Best practices](https://longhorn.io/docs/1.13.0/best-practices/): hardware guidance and disk setup.
- [Troubleshooting multipath](https://longhorn.io/kb/troubleshooting-volume-with-multipath/): the `multipathd` mount failure.

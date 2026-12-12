---
title: "Rook Field Manual"
description: "Run Ceph storage on Kubernetes with the Rook operator: install with Helm, provision block, shared filesystem and object storage, use the toolbox, size OSDs, and recover from failures."
sidebar:
  label: "Rook"
  order: 16
---

Download the [Rook PDF](/field-manuals/rook.pdf) for offline use, the [EPUB](/field-manuals/epub/rook.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#rook-field-manual).

## About This Manual

This manual covers running Ceph storage on Kubernetes with the Rook operator: installing the operator and a CephCluster with Helm, provisioning block storage (RBD) with a CephBlockPool, a shared filesystem (CephFS) with a CephFilesystem, and S3-compatible object storage with a CephObjectStore, reading cluster health from the toolbox pod, OSD and disk requirements, upgrades, and recovering from a lost mon or a lost OSD. It leaves out Ceph internals beyond what an operator needs day to day and Ceph cluster design for sites with no Kubernetes at all. [The Longhorn manual](/docs/longhorn/) covers a simpler replicated block store for clusters that do not need Ceph's filesystem and object storage modes; [the Object Storage manual](/docs/object_storage/) covers using an S3 endpoint, including the one Rook creates, from a client; [the Backup and Recovery manual](/docs/backup_recovery/) owns backup principles. Read [the Kubernetes manual](/docs/kubernetes/) and [the Helm manual](/docs/helm/) first. You need a Kubernetes cluster with at least three nodes, each with a raw unformatted disk Rook may consume.

It was written against **Rook v1.21.4**, released 2026-12-09, which by default runs **Ceph v20.2.4** (the Tentacle release line) in its daemon pods; Ceph's own release index also lists the newer Tentacle patch v20.2.5 and a newer major line, Umbrella v21.2.0, both active upstream on the check date, so treat the Ceph version a cluster actually runs as whatever its `cephVersion.image` tag names, not a single current number. Rook is a **graduated** project of the Cloud Native Computing Foundation (CNCF), reaching that status on 2020-10-07, as listed on the CNCF project page. Every command, Helm value and CRD field was checked against the official Rook documentation on 2026-12-12.

## What It Is

Ceph is a distributed storage system that turns the disks on many machines into one pool, then serves that pool three ways: as a block device, as a shared filesystem, and as an S3-compatible object store. It keeps multiple copies of every piece of data on separate machines, so losing one disk or one machine does not lose data. Running Ceph by hand means operating several kinds of long-lived daemon process, replacing failed disks, and upgrading each daemon type in the right order. Rook is the Kubernetes **operator** for Ceph: a controller that watches custom resources you create and drives Ceph's own deployment and day-to-day operation to match them, the same reconciliation idea [the Kubernetes manual](/docs/kubernetes/) describes for ordinary objects, applied to a stateful storage system. You declare a CephCluster, and Rook starts and supervises the Ceph daemons that implement it; you declare a CephBlockPool, and Rook creates it inside Ceph and can hand it to Kubernetes as a StorageClass.

Four daemon types appear in every diagnosis:

| Daemon | What It Does |
| --- | --- |
| mon (monitor) | Keeps the cluster map and votes on cluster state. A majority of mons, a quorum, must agree before the cluster accepts changes, the same kind of majority rule [the etcd manual](/docs/etcd/) describes for its own quorum. |
| osd (object storage daemon) | Owns one disk (or one partition or logical volume) and stores the data placed on it, replicating to peer OSDs on other hosts. |
| mgr (manager) | Runs cluster-wide services: the dashboard, metrics, and some automation modules. |
| mds (metadata server) | Tracks the directory structure for CephFS. Only needed when you use the shared filesystem. |

An RGW (RADOS Gateway) daemon is a fifth kind, started only when you create a CephObjectStore; it speaks the S3 API against the same underlying pool of disks.

A concrete example: a CephCluster asks for three mons and whatever disks match a device filter on three nodes. Rook starts three mon pods that form a quorum, finds the matching disks, and starts one OSD pod per disk. A CephBlockPool named `ceph-blockpool` with `replicated.size: 3` and `failureDomain: host` then spans those OSDs; Rook turns it into a StorageClass named `ceph-block`, and any PersistentVolumeClaim that names that StorageClass gets a block volume with three copies on three different hosts, tolerating the loss of any one host.

## Deploy Rook

Rook is a Kubernetes operator: it manages Ceph through Kubernetes custom resources and the kubelet, with no standalone mode outside a cluster, so Docker Compose does not apply. Install with the official Helm charts; they are the path Rook's own quickstart leads with, and the chart for the cluster itself (`rook-ceph-cluster`) bundles the pool, filesystem and object store definitions that this manual builds on throughout, so writing them by hand from plain manifests would only reproduce what the chart already does correctly.

### On Kubernetes With Helm

Choose Helm for every install; it is Rook's primary supported path and the only one with chart-managed upgrades. Rook publishes two official charts under the `rook/rook` Artifact Hub repository, both pinned to the Rook release they ship: [`rook-ceph` on Artifact Hub](https://artifacthub.io/packages/helm/rook/rook-ceph) installs the operator, and [`rook-ceph-cluster` on Artifact Hub](https://artifacthub.io/packages/helm/rook/rook-ceph-cluster) installs a CephCluster plus a default block pool, filesystem and object store through its values. Both are at chart version 1.21.4, matching Rook v1.21.4.

Add the chart repository:

```console
$ helm repo add rook-release https://charts.rook.io/release
```

Refresh the index:

```console
$ helm repo update rook-release
```

Save the operator's settings as `operator-values.yaml`. The defaults suit a lab; these are the two most readers change first:

```yaml
# Log level for the operator container.
logLevel: INFO
# Resource requests and limits for the operator pod.
resources:
  limits:
    memory: 512Mi
  requests:
    cpu: 200m
    memory: 128Mi
```

Install the operator, pinned to the chart version you just confirmed, into its own namespace:

```console
$ helm install rook-ceph rook-release/rook-ceph --version 1.21.4 --namespace rook-ceph --create-namespace -f operator-values.yaml
```

Confirm the operator pod is running before creating a cluster:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-operator
```

Save the cluster's settings as `cluster-values.yaml`. This picks disks explicitly instead of the chart's `useAllDevices` default, which the CephCluster CRD documentation calls unsafe outside a tightly controlled environment because it can reformat a disk that already holds data; it also turns on the toolbox pod and lists the nodes to use:

```yaml
operatorNamespace: rook-ceph

toolbox:
  enabled: true

cephClusterSpec:
  mon:
    count: 3
    allowMultiplePerNode: false
  dashboard:
    enabled: true
    ssl: true
  storage:
    useAllNodes: false
    useAllDevices: false
    # Matches disk device names such as sdb, sdc; replace with a filter
    # that matches only the disks you intend Rook to consume.
    deviceFilter: "^sd."
    nodes:
      - name: "<node-1>"
      - name: "<node-2>"
      - name: "<node-3>"
```

Install the cluster chart, with `operatorNamespace` set to match the namespace the operator runs in:

```console
$ helm install rook-ceph-cluster rook-release/rook-ceph-cluster --version 1.21.4 --namespace rook-ceph --set operatorNamespace=rook-ceph -f cluster-values.yaml
```

Watch the CephCluster reach the `Ready` phase. This can take several minutes while OSDs are prepared:

```console
$ kubectl -n rook-ceph get cephcluster -w
```

Confirm every OSD, mon and mgr pod is running:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-osd
```

With the chart's default values, this one install also creates a CephBlockPool named `ceph-blockpool` behind a StorageClass named `ceph-block`, a CephFilesystem named `ceph-filesystem`, and a CephObjectStore named `ceph-objectstore`; the rest of this manual uses those names and digs into what each one does.

### On Kubernetes With Manifests

Rook also publishes the plain manifests its quickstart used before the charts existed, and some disconnected sites still prefer mirroring raw YAML over a chart repository. Apply the CRDs, the shared RBAC and namespace resources, the operator, and then the cluster, each from the matching release tag, instead of hand-copying them:

```console
$ kubectl apply -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/crds.yaml
```

```console
$ kubectl apply -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/common.yaml
```

```console
$ kubectl apply -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/operator.yaml
```

```console
$ kubectl apply -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/cluster.yaml
```

The manifest `cluster.yaml` defaults to `useAllDevices: true` and `useAllNodes: true`; edit your local copy before applying it on anything but a disposable lab, for the same reason the Helm values above avoid that default. Do not mix a Helm install and a manifest install of the operator on the same cluster; pick one management path.

:::caution
`kubectl delete -f common.yaml` removes the CRDs and, with them, Rook's record of every CephCluster, pool, filesystem and object store. The underlying disks and their data are not wiped by this alone, but recovering the cluster afterward follows [the disaster recovery procedure](#when-it-breaks), not a plain reinstall.
:::

Before relying on either path in production, add persistence for the dashboard's TLS certificate and the object store's credentials with [the TLS and Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/), size mon count and pool replication from your real failure domains, and test the recovery drills in [When It Breaks](#when-it-breaks) before you depend on them.

## Check OSD and Disk Requirements

Before pointing a device filter at real disks, confirm each one qualifies. Rook accepts a raw unformatted block device, a raw unformatted partition, an unformatted LVM logical volume, or a PersistentVolumeClaim from a block-mode StorageClass for a PVC-based cluster. A device counts as available only when it has no filesystem; check with `lsblk -f` and look for an empty `FSTYPE` column. Rook skips `rbd`, `nbd`, `drbd` and `zram` device types automatically, since those are virtual devices, not independent disks.

Ceph's own hardware guidance gives sizing, not Rook-specific minimums: a drive under 100 GB is not effective as an OSD, and the project recommends at least 1 TB per drive for anything beyond a lab. Per-daemon memory matters as much as disk size: budget at least 4 GiB of RAM for each OSD daemon, at least 5 GB of RAM and a 100 GB disk (an SSD is strongly recommended) for each mon, and at least 8 GiB of RAM for each MDS. The quickstart's own example cluster needs at least three worker nodes, and a healthy cluster check expects at least three OSDs reported `up` and `in`, matching the default three-way replication this manual uses throughout; a single node can run Rook for experimentation, but only after relaxing `allowMultiplePerNode` and `useAllNodes`, and the quorum and replication guarantees described above no longer hold.

List the devices Rook sees as available, once the operator is running:

```console
$ kubectl -n rook-ceph exec deploy/rook-ceph-operator -- lsblk -f
```

If a device Rook should use still shows a `FSTYPE`, wipe it outside Kubernetes first; Rook will not reuse a disk with a filesystem on it. If a device never gets an OSD despite matching the filter, check the operator's log for the reason, which is usually a missing LVM2 package on the node, a disk below the effective size, or a device type Rook always skips.

## Read Cluster Health From the Toolbox

The toolbox is a pod with the Ceph and RADOS command-line tools installed, the main way you run `ceph` commands against a cluster Rook manages. Setting `toolbox.enabled: true` in the cluster chart, as the values above do, deploys it as part of the cluster install. Installed from plain manifests instead, deploy it with its own file:

```console
$ kubectl apply -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/toolbox.yaml
```

Wait for the toolbox deployment to roll out:

```console
$ kubectl -n rook-ceph rollout status deploy/rook-ceph-tools
```

Open a shell inside it:

```console
$ kubectl -n rook-ceph exec -it deploy/rook-ceph-tools -- bash
```

From inside the toolbox, the commands documented for a first health check are:

```console
$ ceph status
```

```console
$ ceph osd status
```

```console
$ ceph df
```

```console
$ rados df
```

`ceph status` reports overall health (`HEALTH_OK`, `HEALTH_WARN` or `HEALTH_ERR`), the mon quorum, and OSD counts in one screen. `ceph osd status` and the more detailed `ceph osd tree` show which OSDs are up and which host or rack each one belongs to, useful when a failure domain, not just one disk, is in question. `ceph df` and `rados df` show pool usage against raw capacity. Run these before and after any change you are unsure about; a cluster in `HEALTH_WARN` is often safe to keep operating on, but not safe to upgrade or to use as a baseline for a new failure test.

Remove the toolbox when you finish an investigation; it carries cluster-admin credentials:

```console
$ kubectl -n rook-ceph delete deploy/rook-ceph-tools
```

## Provision Block Storage With RBD

RBD (RADOS Block Device) is Ceph's block storage mode: a volume backed by objects spread across the pool, presented to a pod as an ordinary block device. A **CephBlockPool** is the Ceph pool a set of RBD volumes is carved from; the default cluster chart install already created one named `ceph-blockpool` with `failureDomain: host` and `replicated.size: 3`, meaning Ceph keeps three copies of every object, each on a different host.

Confirm the pool and its backing StorageClass exist:

```console
$ kubectl -n rook-ceph get cephblockpool ceph-blockpool
```

```console
$ kubectl get storageclass ceph-block
```

The StorageClass's `provisioner` field reads `rook-ceph.rbd.csi.ceph.com`; the `rook-ceph` prefix is the operator's namespace, so it changes if you run the operator elsewhere. Request a volume the same way you would from any CSI (Container Storage Interface) driver, with a PersistentVolumeClaim naming the StorageClass:

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: rbd-demo
  namespace: default
spec:
  accessModes: ["ReadWriteOnce"]
  storageClassName: ceph-block
  resources:
    requests:
      storage: 5Gi
```

Apply it and confirm it binds:

```console
$ kubectl apply -f rbd-demo-pvc.yaml
```

```console
$ kubectl get pvc rbd-demo
```

An RBD volume mounts on one node at a time (`ReadWriteOnce`); a pod that needs the same storage read and written from many nodes at once needs CephFS instead, covered next. To create a second pool with different settings, for example an `osd` failure domain for a single large host group instead of `host`, add another entry to the `cephBlockPools` list in `cluster-values.yaml` and run `helm upgrade` with the same command used to install it.

## Provision a Shared Filesystem With CephFS

CephFS is Ceph's POSIX-compatible shared filesystem: many pods on different nodes can mount the same volume at once (`ReadWriteMany`), which RBD cannot do. A **CephFilesystem** resource describes it; the default cluster install created one named `ceph-filesystem`, with `metadataServer.activeCount: 1` and `activeStandby: true`, meaning one active MDS and one standby holding a warm cache for faster failover. Rook starts twice the `activeCount` number of MDS pods to provide that standby capacity.

Confirm the filesystem and its MDS pods are ready before creating anything that depends on it:

```console
$ kubectl -n rook-ceph get cephfilesystem ceph-filesystem
```

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-mds
```

The matching StorageClass uses the provisioner `rook-ceph.cephfs.csi.ceph.com`. Request a shared volume the same way as the block example, naming the CephFS StorageClass instead:

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: cephfs-demo
  namespace: default
spec:
  accessModes: ["ReadWriteMany"]
  storageClassName: ceph-filesystem
  resources:
    requests:
      storage: 5Gi
```

Apply it, then mount it from two pods at once to prove the shared access mode, rather than trusting the access mode name alone:

```console
$ kubectl apply -f cephfs-demo-pvc.yaml
```

Write from one pod and read from a second pod mounting the same claim; if the second pod cannot see the first pod's write, check that both pods actually reference the same PVC name and namespace before suspecting Ceph.

## Provision Object Storage With RGW

A **CephObjectStore** runs the RGW (RADOS Gateway) daemon, which speaks the S3 API against its own pools. The default cluster install created one named `ceph-objectstore`, with its data pool erasure-coded (`dataChunks: 2`, `codingChunks: 1`, cheaper than full replication for data that tolerates slightly higher rebuild cost) and its gateway listening on port 80 with one instance.

Confirm the object store and its RGW pod are running:

```console
$ kubectl -n rook-ceph get cephobjectstore ceph-objectstore
```

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-rgw
```

Credentials come from a **CephObjectStoreUser** resource, not from the object store itself:

```yaml
apiVersion: ceph.rook.io/v1
kind: CephObjectStoreUser
metadata:
  name: demo-user
  namespace: rook-ceph
spec:
  store: ceph-objectstore
  displayName: "demo user"
```

Apply it, then read the generated keys from the Secret Rook writes, named `rook-ceph-object-user-<store>-<name>`:

```console
$ kubectl -n rook-ceph get secret rook-ceph-object-user-ceph-objectstore-demo-user -o jsonpath='{.data.AccessKey}' | base64 -d
```

Use those keys against the gateway's in-cluster Service address with any S3 client; [the Object Storage manual](/docs/object_storage/) covers the `aws s3` and `mc` command sets once you have an endpoint and credentials, including setting `--endpoint-url` to point them at Rook's gateway instead of AWS. The chart also creates a StorageClass named `ceph-bucket` for workloads that request a bucket declaratively through an ObjectBucketClaim rather than through a direct S3 client call.

## Upgrade Rook and Ceph

Rook separates two layers you upgrade differently. The **operator** image is Rook's own management code; upgrading it is a normal Kubernetes rollout. The **Ceph daemon** images are a separate version the operator rolls out to the mon, OSD, mgr, MDS and RGW pods once it detects the CephCluster asks for a new one. Update the operator first; once it is running the new Rook version, it proceeds to update the Ceph daemons to match.

Rook does not support skipping a minor version: each release's upgrade guide only documents the step from the immediately preceding minor, so a cluster several versions behind must pass through each minor release in turn, not jump straight to the newest one. A patch upgrade within the same minor, for example v1.21.0 to v1.21.4, only needs the common resources and the operator image updated.

With the Helm charts, upgrade in this order: the `rook-ceph` operator chart, then the `rook-ceph-cluster` chart if you also need to change its values, such as a new `cephVersion.image` tag:

```console
$ helm upgrade rook-ceph rook-release/rook-ceph --version <next-version> --namespace rook-ceph -f operator-values.yaml
```

```console
$ helm upgrade rook-ceph-cluster rook-release/rook-ceph-cluster --version <next-version> --namespace rook-ceph --set operatorNamespace=rook-ceph -f cluster-values.yaml
```

Watch the CephCluster condition and `ceph status` from the toolbox through the rollout; the operator upgrades one daemon at a time and waits for it to be healthy before moving to the next, which is why a cluster already in `HEALTH_WARN` before an upgrade is worth fixing first rather than upgrading through.

## When It Breaks

### A Device Never Gets an OSD

Symptom: a node has a disk matching your `deviceFilter`, but no OSD pod appears for it. Likely causes, in order: the disk still has a filesystem on it, the operator's device discovery has not run since the disk was added, or a missing package (commonly LVM2) on that node. Check what Rook sees:

```console
$ kubectl -n rook-ceph exec deploy/rook-ceph-operator -- lsblk -f
```

Then read the operator's log for the specific device:

```console
$ kubectl -n rook-ceph logs deploy/rook-ceph-operator | grep -i <device-name>
```

Wipe the disk outside Kubernetes if it has a leftover filesystem, install the missing package on the node, or restart the operator pod to force discovery to run again.

### CephCluster Stays in a Non-Ready Phase

Symptom: `kubectl get cephcluster` reports a phase other than `Ready` well after install. Likely causes: fewer than a quorum of mons came up, no OSDs matched the storage selection, or the operator cannot reach the API server. Check the mon and OSD pods together:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-mon
```

Then check overall health from the toolbox:

```console
$ ceph status
```

A quorum needs more mons running than not; fix whatever stopped the missing mon pods (commonly a scheduling constraint from `allowMultiplePerNode: false` on a cluster with too few nodes) and confirm OSDs separately with [A Device Never Gets an OSD](#a-device-never-gets-an-osd).

### A Mon Is Lost and Quorum Breaks

Symptom: `ceph status` reports `HEALTH_ERR` with mons down, and writes to the cluster stop. Cause: too many mons are unreachable for the remaining ones to form a majority. Recovery needs at least one surviving healthy mon; the Rook kubectl plugin automates reforming quorum around it:

```console
$ kubectl rook-ceph mons restore-quorum <healthy-mon-name>
```

Confirm quorum is restored and then let Rook grow the mon count back to its configured value before considering the recovery finished; a cluster running on fewer mons than configured has less tolerance for the next failure.

### An OSD Fails and Does Not Return

Symptom: `ceph osd status` shows an OSD marked `down` and `out`, and it does not come back after the pod restarts. Cause: the underlying disk failed, not the OSD process. Confirm at the device level before assuming a software problem:

```console
$ kubectl -n rook-ceph exec deploy/rook-ceph-operator -- lsblk -f
```

If the disk is gone or unreadable, remove the failed OSD from Ceph's CRUSH map following Rook's OSD management documentation, then replace the physical disk and let the device filter pick up the replacement; Rook creates a new OSD on the cleaned device rather than trying to repair the old one.

### Cluster CRDs Are Deleted by Mistake

Symptom: `kubectl get cephcluster` returns a "not found" error, but the mon, OSD and other daemon pods, and their data, are still on disk. Cause: the CRDs were removed, usually along with `common.yaml`, without removing the cluster. Scale the operator to zero before touching anything else, so it does not react to the missing resources:

```console
$ kubectl -n rook-ceph scale deployment rook-ceph-operator --replicas=0
```

Back up every Rook-related secret and configmap, reapply the CRDs and common resources, recreate the CephCluster and related resources with the same names and settings they had before, then scale the operator back up. Follow the CRD restoration steps in the disaster recovery guide exactly; recreating the resources with different settings, such as a different `dataDirHostPath`, orphans the daemons that are still running against the old path.

## Choosing Rook

Rook suits a platform that needs block, shared filesystem and S3 object storage from the same pool of disks, and that has at least three nodes to spare for mons and OSDs plus someone willing to learn Ceph operations. [Longhorn](/docs/longhorn/) is the simpler choice when all you need is replicated block storage and the team does not want to operate Ceph's extra daemon types; Rook is the choice when object storage or a shared filesystem matters as much as block volumes, or when the platform already has Ceph expertise to draw on. Neither replaces a managed cloud block or object service when one is available and the operational cost of running your own storage is not worth paying.

## Quick Reference

| Task | Command |
| --- | --- |
| Add the chart repository | `helm repo add rook-release https://charts.rook.io/release` |
| Install the operator | `helm install rook-ceph rook-release/rook-ceph --version 1.21.4 -n rook-ceph --create-namespace -f operator-values.yaml` |
| Install the cluster | `helm install rook-ceph-cluster rook-release/rook-ceph-cluster --version 1.21.4 -n rook-ceph --set operatorNamespace=rook-ceph -f cluster-values.yaml` |
| Watch cluster phase | `kubectl -n rook-ceph get cephcluster -w` |
| Deploy the toolbox (manifests) | `kubectl apply -f deploy/examples/toolbox.yaml` |
| Open the toolbox | `kubectl -n rook-ceph exec -it deploy/rook-ceph-tools -- bash` |
| Cluster health | `ceph status` |
| OSD topology and state | `ceph osd status`, `ceph osd tree` |
| Pool and raw usage | `ceph df`, `rados df` |
| List available disks | `kubectl -n rook-ceph exec deploy/rook-ceph-operator -- lsblk -f` |
| Restore mon quorum | `kubectl rook-ceph mons restore-quorum <healthy-mon-name>` |

| Resource Kind | What It Creates |
| --- | --- |
| `CephCluster` | The Ceph cluster itself: mons, mgrs and OSDs |
| `CephBlockPool` | An RBD pool, backing a StorageClass with provisioner `rook-ceph.rbd.csi.ceph.com` |
| `CephFilesystem` | A CephFS filesystem and its MDS pods, backing provisioner `rook-ceph.cephfs.csi.ceph.com` |
| `CephObjectStore` | An RGW S3-compatible endpoint |
| `CephObjectStoreUser` | S3 access and secret keys for one user, written to a Secret |

## Sources

- [Rook releases on GitHub](https://github.com/rook/rook/releases): the v1.21.4 release, its date and changes.
- [CNCF project page for Rook](https://www.cncf.io/projects/rook/): graduation date and current maturity level.
- [`rook-ceph` chart on Artifact Hub](https://artifacthub.io/packages/helm/rook/rook-ceph) and [`rook-ceph-cluster` chart on Artifact Hub](https://artifacthub.io/packages/helm/rook/rook-ceph-cluster): chart versions and values.
- [CephCluster CRD reference](https://rook.io/docs/rook/v1.21/CRDs/Cluster/ceph-cluster-crd/): mon count, storage selection, dashboard and network fields.
- [Block Storage (RBD) guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/Block-Storage-RBD/block-storage/) and the CephBlockPool CRD reference: pool and StorageClass configuration.
- [Shared Filesystem (CephFS) guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/Shared-Filesystem-CephFS/filesystem-storage/): CephFilesystem spec and MDS sizing.
- [CephObjectStore CRD reference](https://rook.io/docs/rook/v1.21/CRDs/Object-Storage/ceph-object-store-crd/) and the CephObjectStoreUser CRD reference: RGW and credentials.
- [Ceph toolbox guide](https://rook.io/docs/rook/v1.21/Troubleshooting/ceph-toolbox/): deploying the toolbox and its health commands.
- [Rook upgrade guide](https://rook.io/docs/rook/v1.21/Upgrade/rook-upgrade/): upgrade order and the no-skipped-minor-version policy.
- [Disaster recovery guide](https://rook.io/docs/rook/v1.21/Troubleshooting/disaster-recovery/): mon quorum restoration and CRD recovery.
- [Ceph hardware recommendations](https://docs.ceph.com/en/latest/start/hardware-recommendations/) and [minimum hardware guide](https://docs.ceph.com/en/latest/start/minimum-hardware/): disk and RAM sizing per daemon.

---
title: "Rook Field Manual"
description: "Run Ceph storage on Kubernetes with the Rook operator: install with Helm, provision block, shared filesystem and object storage, use the toolbox, size OSDs, and recover from failures."
sidebar:
  label: "Rook"
  order: 23
---

Download the [Rook PDF](/field-manuals/rook.pdf) for offline use, the [EPUB](/field-manuals/epub/rook.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#rook-field-manual).

## About This Manual

Use this manual to run Ceph storage on Kubernetes with the Rook operator: install it, give workloads block, shared-filesystem and S3-compatible storage, keep it healthy, upgrade it and recover it. Ceph internals beyond daily operation and Ceph clusters without Kubernetes are out of scope. Before you install, you need a Kubernetes cluster at v1.32 to v1.37 (the versions Rook v1.21 supports) with at least three nodes, each with a raw, unformatted disk that Rook may use, and working knowledge from [the Kubernetes manual](/docs/kubernetes/) and [the Helm manual](/docs/helm/). For a new install, start at [Check Nodes and Disks First](#check-nodes-and-disks-first); if something is failing, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **Rook v1.21.4**, released 2026-12-09. That release runs **Ceph v20.2.4** (the Tentacle release line) by default. Ceph's release index also lists the Tentacle patch v20.2.5 and a newer line, Umbrella v21.2.0. A cluster runs the Ceph version that its CephCluster image tag names, so check that tag instead of assuming the default. Rook is a **graduated** project of the Cloud Native Computing Foundation (CNCF) since 2020-10-07, as listed on the CNCF project page. Every command, Helm value and custom resource field was checked against the official Rook documentation on 2026-12-12.

## Purpose and Scope

Ceph is a distributed storage system. It joins the disks on many machines into one pool and serves that pool in three ways: as a block device, as a shared filesystem, and as an S3-compatible object store. It keeps several copies of every piece of data on separate machines, so the loss of one disk or one machine does not lose data. Running Ceph by hand means you operate several kinds of long-running daemon, replace failed disks, and upgrade each daemon type in the right order.

Rook is the Kubernetes **operator** for Ceph. An operator is a controller that watches custom resources you create and makes the real system match them. This is the same reconciliation idea that [the Kubernetes manual](/docs/kubernetes/) describes for ordinary objects, applied to a storage system. A **custom resource** is an object of a type that a CustomResourceDefinition (CRD) adds to the Kubernetes API, such as `CephCluster`. You create a CephCluster, and Rook starts and supervises the Ceph daemons for it. You create a CephBlockPool, and Rook creates the pool inside Ceph. PVCs reach that pool through a separate Kubernetes StorageClass that names it; the Helm cluster chart creates both for you, but the pool resource alone creates no StorageClass.

Four daemon types appear in every diagnosis:

| Daemon | What It Does |
| --- | --- |
| mon (monitor) | Keeps the cluster map and votes on cluster state. A majority of mons, called a quorum, must agree before the cluster accepts changes. This is the same majority rule that [the etcd manual](/docs/etcd/) describes. |
| osd (object storage daemon) | Owns one disk (or one partition or logical volume) and stores the data placed on it. It copies data to OSDs on other hosts. |
| mgr (manager) | Runs cluster-wide services: the dashboard, metrics, and some automation modules. |
| mds (metadata server) | Tracks the directory structure for CephFS. You need it only when you use the shared filesystem. |

A fifth daemon, RGW (RADOS Gateway), runs only when you create a CephObjectStore. It serves the S3 API from the same disks. RADOS is Ceph's underlying object layer, which every storage mode is built on.

Two more pieces sit between Ceph and your pods. The **CSI drivers** (Container Storage Interface) create volumes in Ceph when a PersistentVolumeClaim (PVC) asks for one, and mount them on the node where the pod runs. Since Rook v1.20, a separate component, the **ceph-csi-operator**, runs those drivers, so a working install has the Rook operator, the ceph-csi-operator, and the drivers.

Here is a concrete example. A CephCluster asks for three mons and for the disks that match a device filter on three nodes. Rook starts three mon pods that form a quorum, finds the matching disks, and starts one OSD pod per disk. A CephBlockPool named `ceph-blockpool` with `replicated.size: 3` and `failureDomain: host` spans those OSDs. Rook connects it to a StorageClass named `ceph-block`. Any PVC that names that StorageClass gets a block volume with three copies on three different hosts, so the volume survives the loss of any one host. The figure shows this example on three nodes.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/rook-light.svg" alt="A Rook cluster on three storage nodes, in four lanes: Kubernetes, Ceph and CSI, the workload, and the disks. You install the charts with Helm, which writes the CephCluster and CephBlockPool custom resources to the API server. The Rook operator watches the API server for those resources, starts one mon on each node and one OSD per matching disk, and runs Ceph commands against the mons to create the pool. The three mons hold the cluster map, and two of the three must agree for the cluster to accept changes. When a PVC names the ceph-block StorageClass, the RBD CSI driver asks the mons for a new volume and maps it on the node where the app pod runs. 1: the pod writes to osd.0 on node 1. 2: osd.0 copies the data to osd.1 on node 2 and osd.2 on node 3, so the volume keeps three copies on three different hosts." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/rook-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The operator only watches the API and talks to the mons; your data never passes through it. One write from the pod lands on an OSD, which copies it to OSDs on the other two nodes.</figcaption>
</figure>

## Deploy Rook

Rook runs only inside Kubernetes. It manages Ceph through custom resources and the kubelet, so it has no standalone or Docker Compose mode. Install it with the official Helm charts. Rook's quickstart leads with them, and the cluster chart already contains the pool, filesystem and object store definitions that this manual uses. Before you install, confirm that your nodes and disks qualify.

### Check Nodes and Disks First

Rook builds OSDs only on storage it can safely take over. It accepts a raw disk with no partitions or filesystem, a raw partition with no filesystem, an LVM logical volume with no filesystem, or a PVC from a block-mode StorageClass (for a cluster built on PVCs). Rook skips `rbd`, `nbd`, `drbd` and `zram` devices, because those are virtual devices, not independent disks.

On each storage node, list the disks and their filesystems:

```console
$ lsblk -f
```

A whole disk qualifies when it has no partitions and its `FSTYPE` column is empty. A partition qualifies when its own `FSTYPE` is empty. If `FSTYPE` shows a value, such as `ext4` or `LVM2_member`, Rook skips that device.

LVM2 (the Linux Logical Volume Manager tools) must be installed on every storage node when you enable OSD encryption, use a separate metadata device, or set `osdsPerDevice` above 1. Without it, OSDs start once and then fail after the node reboots. On Debian or Ubuntu nodes, install it with the package manager:

```console
$ sudo apt-get install -y lvm2
```

Check the kernel on each node as well. Ceph block volumes need the `rbd` kernel module. Load it to confirm it exists:

```console
$ sudo modprobe rbd
```

If the command reports that the module is not found, use a kernel or Linux distribution that includes it. The cluster chart and the example `cluster.yaml` also set `network.connections.requireMsgr2: true`. That setting makes every client use msgr2, Ceph's newer network protocol, which needs kernel 5.11 or newer on each node that mounts Ceph volumes. Print the kernel version:

```console
$ uname -r
```

On an older kernel, set `requireMsgr2: false` under `cephClusterSpec.network.connections` in the `cluster-values.yaml` file that the next section creates, or under `spec.network.connections` in a manifest install.

To reuse a disk that holds old data, wipe it on the node. **Warning: the next three commands destroy every partition and all data on the disk you name.** Confirm the device name with `lsblk -f` first. Clear the partition table:

```console
$ sudo sgdisk --zap-all /dev/<disk>
```

Overwrite the start of the disk to remove leftover metadata:

```console
$ sudo dd if=/dev/zero of=/dev/<disk> bs=1K count=200 oflag=direct,dsync seek=0
```

Tell the kernel the partition table changed:

```console
$ sudo partprobe /dev/<disk>
```

A disk that a previous Ceph cluster used can also hold LVM metadata deeper in the disk and device mapper entries under `/dev/mapper/ceph-*`. Rook's [cleanup guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/ceph-teardown/) gives the full set of `dd` offsets and the `dmsetup` commands for that case. On an SSD, `blkdiscard /dev/<disk>` replaces the `dd` step.

Size the disks and memory from Ceph's hardware guidance. Ceph recommends at least 1 TiB per OSD drive, because a much smaller drive spends a large part of its space on metadata. A drive under 100 GiB is not effective at all. Plan memory per daemon:

| Daemon | Minimum From Ceph's Guidance |
| --- | --- |
| Each OSD | 4 GiB of RAM |
| Each mon | 5 GB of RAM and 100 GB of disk, preferably SSD |
| Each MDS | 8 GiB of RAM |

Rook's example production cluster needs at least three worker nodes. A healthy cluster shows at least three OSDs `up` and `in`, which matches the three-copy replication this manual uses. You can run Rook on one node for experiments, but only after you set `allowMultiplePerNode: true` and change the pools' failure domain to `osd`. On one node, the loss of that node loses everything.

### On Kubernetes With Helm

Use Helm unless your site can mirror only plain YAML. Helm is Rook's primary supported path and the only one with chart-managed upgrades. A working install needs three charts, installed in this order:

| Chart | Repository | What It Installs |
| --- | --- | --- |
| `rook-ceph` | `rook-release` | The Rook operator and, as a dependency, the ceph-csi-operator |
| `ceph-csi-drivers` | `ceph-csi-operator` | The RBD and CephFS CSI drivers that create and mount volumes |
| `rook-ceph-cluster` | `rook-release` | A CephCluster plus a default block pool, filesystem and object store |

The two Rook charts are at chart version 1.21.4, matching Rook v1.21.4, on [Artifact Hub](https://artifacthub.io/packages/helm/rook/rook-ceph). The drivers chart is at 1.1.0, the same version as the ceph-csi-operator that the `rook-ceph` chart bundles.

Add the Rook chart repository:

```console
$ helm repo add rook-release https://charts.rook.io/release
```

Add the ceph-csi-operator chart repository:

```console
$ helm repo add ceph-csi-operator https://ceph.github.io/ceph-csi-operator
```

Refresh both indexes:

```console
$ helm repo update rook-release ceph-csi-operator
```

Save the operator's settings as `operator-values.yaml`. The defaults suit a lab. These are the two settings readers change first, shown at their default values:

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

Install the operator into its own namespace, pinned to the chart version:

```console
$ helm install rook-ceph rook-release/rook-ceph --version 1.21.4 --namespace rook-ceph --create-namespace -f operator-values.yaml
```

Confirm the operator pod is `Running` before you continue:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-operator
```

Install the CSI drivers with the values file that Rook publishes for its release. The drivers fail if you install them with the chart's own defaults, because Rook's values file sets the driver names that Rook's StorageClasses expect:

```console
$ helm install ceph-csi-drivers ceph-csi-operator/ceph-csi-drivers --version 1.1.0 --namespace rook-ceph -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/charts/ceph-csi-drivers/values.yaml
```

On a disconnected network, download that values file on a connected machine and pass the local copy with `-f`. If you install Rook in a namespace other than `rook-ceph`, replace every `rook-ceph` in that file with your namespace. Confirm the ceph-csi-operator accepted the driver configuration:

```console
$ kubectl -n rook-ceph get operatorconfig,driver
```

The output lists one OperatorConfig and two Driver resources, named `rook-ceph.rbd.csi.ceph.com` and `rook-ceph.cephfs.csi.ceph.com`.

Save the cluster's settings as `cluster-values.yaml`. This file names disks and nodes explicitly instead of using the chart's defaults, `useAllNodes: true` and `useAllDevices: true`. The CephCluster CRD documentation does not recommend `useAllDevices` outside a tightly controlled environment, because Rook then takes every empty disk it finds. The file also turns on the toolbox pod, which the chart leaves off by default:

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
    # "^sd." selects every device whose name starts with sd, including
    # sda. Rook skips a device that has a filesystem, but write a filter
    # that selects only the disks Rook may use, such as "^sd[b-d]".
    deviceFilter: "^sd."
    nodes:
      - name: "<node-1>"
      - name: "<node-2>"
      - name: "<node-3>"
```

Install the cluster chart in the same namespace. `operatorNamespace` must match the namespace the operator runs in:

```console
$ helm install rook-ceph-cluster rook-release/rook-ceph-cluster --version 1.21.4 --namespace rook-ceph --set operatorNamespace=rook-ceph -f cluster-values.yaml
```

Watch the CephCluster until its phase reads `Ready`. This takes several minutes while Rook prepares the OSDs:

```console
$ kubectl -n rook-ceph get cephcluster -w
```

List every pod in the namespace:

```console
$ kubectl -n rook-ceph get pods
```

A healthy three-node install shows these pods. Your pod name suffixes differ.

- `rook-ceph-operator` and `ceph-csi-controller-manager` (the ceph-csi-operator)
- three `rook-ceph-mon` pods and two `rook-ceph-mgr` pods
- one `rook-ceph-osd` pod per disk
- one `rook-ceph-osd-prepare` pod per node, in `Completed` state, which is normal
- the CSI pods `rook-ceph.rbd.csi.ceph.com-ctrlplugin` and `rook-ceph.rbd.csi.ceph.com-nodeplugin`, and the same pair for `rook-ceph.cephfs.csi.ceph.com`
- `rook-ceph-crashcollector` and `rook-ceph-exporter` pods on the nodes that run Ceph daemons
- two `rook-ceph-mds` pods and one `rook-ceph-rgw` pod, for the default filesystem and object store that the chart creates
- `rook-ceph-tools`, the toolbox that the values file turns on

With its default values, the cluster chart also creates a CephBlockPool named `ceph-blockpool` behind a StorageClass named `ceph-block`, a CephFilesystem named `ceph-filesystem`, and a CephObjectStore named `ceph-objectstore`. The rest of this manual uses those names. The CephCluster itself is named after the namespace, `rook-ceph`, unless you set `clusterName`.

### On Kubernetes With Manifests

Rook also publishes plain manifests. Some disconnected sites mirror raw YAML instead of a chart repository. Create the resources in order from the matching release tag. The CRDs come first:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/crds.yaml
```

Create the shared namespace and RBAC (role-based access control) resources:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/common.yaml
```

Create the ceph-csi-operator:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/csi-operator.yaml
```

Create the Rook operator. This file also holds the CSI driver configuration:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/operator.yaml
```

Download the release's example cluster definition so you can edit it:

```console
$ curl -LO https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/cluster.yaml
```

That file sets `useAllNodes: true` and `useAllDevices: true`. Before you use it anywhere except a disposable lab, set both to `false` and add a `deviceFilter` and a `nodes` list under `spec.storage`, as the Helm values above do. Then create the cluster from your edited copy:

```console
$ kubectl create -f cluster.yaml
```

Do not mix a Helm install and a manifest install of the operator on one cluster. Pick one management path.

The manifest path does not create the pools, filesystem, object store and StorageClasses that the cluster chart makes, so create them from the same release's examples. Create a CephBlockPool named `replicapool` and its StorageClass `rook-ceph-block`:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/csi/rbd/storageclass.yaml
```

Create a CephFilesystem named `myfs`:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/filesystem.yaml
```

Create its StorageClass, `rook-cephfs`:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/csi/cephfs/storageclass.yaml
```

Create a CephObjectStore named `my-store`:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/object.yaml
```

Create a bucket StorageClass for it, `rook-ceph-delete-bucket`:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/storageclass-bucket-delete.yaml
```

The examples use their own names and settings, which differ from the chart's. The sections below use the chart's names, so substitute as you follow them:

| Chart Name | Manifest Example Name |
| --- | --- |
| CephBlockPool `ceph-blockpool` | `replicapool` |
| StorageClass `ceph-block` | `rook-ceph-block` |
| CephFilesystem `ceph-filesystem` | `myfs` |
| StorageClass `ceph-filesystem` | `rook-cephfs` |
| CephObjectStore `ceph-objectstore` | `my-store` |
| StorageClass `ceph-bucket` | `rook-ceph-delete-bucket` |

Confirm the resources exist before you continue. Every pool, filesystem and object store should report the phase `Ready`:

```console
$ kubectl -n rook-ceph get cephblockpool,cephfilesystem,cephobjectstore
```

:::caution
Two delete commands look like cleanup but put a running cluster at risk. `kubectl delete -f crds.yaml` deletes the CRDs. Kubernetes then tries to delete every CephCluster, pool, filesystem and object store, and those resources stay stuck in a deleting state while the data still exists. Recovery follows [Ceph Resources Are Stuck Deleting](#ceph-resources-are-stuck-deleting), not a plain reinstall. `kubectl delete -f common.yaml` deletes the `rook-ceph` namespace and everything in it; Rook's disaster recovery guide has a separate procedure for a deleted namespace.
:::

Before you rely on either path in production, size the mon count and pool replication from your real failure domains, protect the dashboard and object store credentials as [the Secrets manual](/docs/secrets/) describes, and practice the recovery steps in [Failure Modes and Fixes](#failure-modes-and-fixes).

## Run Ceph Commands From the Toolbox

After the install, you check the cluster with the `ceph` command. The toolbox is a pod with the Ceph and RADOS command-line tools installed. It is the usual place to run `ceph` against a cluster that Rook manages. The `toolbox.enabled: true` value above deploys it with the cluster chart. If you installed from manifests, create it from its own file:

```console
$ kubectl create -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/examples/toolbox.yaml
```

Wait for the toolbox deployment to roll out:

```console
$ kubectl -n rook-ceph rollout status deploy/rook-ceph-tools
```

Open a shell inside it:

```console
$ kubectl -n rook-ceph exec -it deploy/rook-ceph-tools -- bash
```

Inside the toolbox, check overall health first:

```console
$ ceph status
```

`ceph status` reports overall health (`HEALTH_OK`, `HEALTH_WARN` or `HEALTH_ERR`), the mon quorum, the active mgr, and OSD counts on one screen. A healthy cluster shows all mons in quorum, one active mgr, and every OSD `up` and `in`. When health is not `HEALTH_OK`, list each problem with its explanation:

```console
$ ceph health detail
```

Show each OSD and its state:

```console
$ ceph osd status
```

Show the OSDs grouped by host, which matters when a whole host, not one disk, has failed:

```console
$ ceph osd tree
```

Show pool usage against raw capacity:

```console
$ ceph df
```

Show usage per pool as RADOS objects:

```console
$ rados df
```

Show the Ceph version each daemon type runs, which you need during upgrades:

```console
$ ceph versions
```

Run these before and after any change you are unsure about. You can often keep running a cluster in `HEALTH_WARN`, but do not upgrade it or use it as a baseline for a failure test until you fix the warning.

The toolbox holds Ceph's admin key, which gives full control of Ceph, so remove it when you finish. With Helm, set `toolbox.enabled: false` in `cluster-values.yaml` and run `helm upgrade` on the cluster chart; a deployment you delete by hand comes back at the next upgrade. With manifests, delete the deployment:

```console
$ kubectl -n rook-ceph delete deploy/rook-ceph-tools
```

### Use the kubectl Plugin Instead

Rook also ships a kubectl plugin, `kubectl rook-ceph`. It runs `ceph` commands without the toolbox, and the recovery procedures in [Failure Modes and Fixes](#failure-modes-and-fixes) use it. Install it with [krew](https://krew.sigs.k8s.io/), the kubectl plugin manager:

```console
$ kubectl krew install rook-ceph
```

Run any `ceph` command through it:

```console
$ kubectl rook-ceph ceph status
```

## Provision Block Storage With RBD

With the cluster healthy, the first storage type most workloads need is block storage. RBD (RADOS Block Device) is Ceph's block storage mode: a volume made of objects spread across a pool, presented to a pod as an ordinary disk. A **CephBlockPool** is the Ceph pool that RBD volumes come from. The cluster chart already created one named `ceph-blockpool` with `failureDomain: host` and `replicated.size: 3`. That means Ceph keeps three copies of every object, each on a different host.

Confirm the pool exists:

```console
$ kubectl -n rook-ceph get cephblockpool ceph-blockpool
```

Confirm its StorageClass exists:

```console
$ kubectl get storageclass ceph-block
```

The StorageClass's `provisioner` field reads `rook-ceph.rbd.csi.ceph.com`. The `rook-ceph` prefix is the operator's namespace, so it changes if you run the operator in another namespace. The chart marks `ceph-block` as the cluster's default StorageClass. Request a volume with a PVC that names the StorageClass. Save this as `rbd-demo-pvc.yaml`:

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

Create the claim:

```console
$ kubectl apply -f rbd-demo-pvc.yaml
```

Confirm it reaches `Bound`:

```console
$ kubectl get pvc rbd-demo
```

If it stays `Pending`, go to [A PVC Stays Pending](#a-pvc-stays-pending). This claim is an RBD filesystem volume, so it uses `ReadWriteOnce` and mounts on one node at a time. A workload that reads and writes the same files from pods on many nodes needs CephFS, covered next. RBD also supports `ReadWriteMany` in raw `Block` volume mode, for specialized applications that coordinate their own access to the device; that does not make an ordinary filesystem safe for several writers.

To create a second pool with different settings, add another entry to the `cephBlockPools` list in `cluster-values.yaml` and run `helm upgrade` with the same arguments you used to install the chart. For example, `failureDomain: osd` places copies on different disks that can share a host. Use it only for a single-node lab, because one host failure then loses every copy.

## Provision a Shared Filesystem With CephFS

Some workloads need the same files on several nodes at once, for example a web tier that serves shared uploads. CephFS is Ceph's POSIX-compatible shared filesystem. Many pods on different nodes can mount the same volume at once (`ReadWriteMany`), which an RBD filesystem volume cannot do. A **CephFilesystem** resource describes it. The cluster chart created one named `ceph-filesystem` with `metadataServer.activeCount: 1` and `activeStandby: true`. Rook starts twice the `activeCount` number of MDS pods. With `activeStandby: true`, the extra MDS keeps a warm copy of the metadata cache, so failover is faster.

Confirm the filesystem exists:

```console
$ kubectl -n rook-ceph get cephfilesystem ceph-filesystem
```

Confirm the MDS pods are running:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-mds
```

The matching StorageClass, also named `ceph-filesystem`, uses the provisioner `rook-ceph.cephfs.csi.ceph.com`. Request a shared volume the same way as the block example. Save this as `cephfs-demo-pvc.yaml`:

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

Create the claim:

```console
$ kubectl apply -f cephfs-demo-pvc.yaml
```

Prove that two pods share the volume instead of trusting the access mode name. This Deployment runs two pods, spread across nodes where possible. Each pod writes its own name into one shared file. Save it as `cephfs-demo-deploy.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: cephfs-demo
  namespace: default
spec:
  replicas: 2
  selector:
    matchLabels:
      app: cephfs-demo
  template:
    metadata:
      labels:
        app: cephfs-demo
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: ScheduleAnyway
          labelSelector:
            matchLabels:
              app: cephfs-demo
      containers:
        - name: writer
          image: busybox:1.36
          command: ["sh", "-c", "hostname >> /data/writers.txt; sleep 3600"]
          volumeMounts:
            - name: shared
              mountPath: /data
      volumes:
        - name: shared
          persistentVolumeClaim:
            claimName: cephfs-demo
```

Create the Deployment:

```console
$ kubectl apply -f cephfs-demo-deploy.yaml
```

Read the shared file from one of the pods:

```console
$ kubectl exec deploy/cephfs-demo -- cat /data/writers.txt
```

The file lists two different pod names: each pod wrote one line, and both lines appear in the same file. If you see only one name, check with `kubectl get pods -o wide` that both pods are `Running`, and that both reference the same PVC name and namespace, before you suspect Ceph.

## Provision Object Storage With RGW

Applications that store files through an S3 API, rather than a mounted volume, use object storage. A **CephObjectStore** runs the RGW daemon, which serves the S3 API from its own pools. The cluster chart created one named `ceph-objectstore` with one gateway instance on port 80. Its data pool uses erasure coding with `dataChunks: 2` and `codingChunks: 1`. Erasure coding splits each object into 2 data chunks and adds 1 parity chunk, so it survives the loss of one host while using 1.5 times the raw space instead of 3 times for three copies. The cost is more work when Ceph rebuilds lost data.

Confirm the object store exists:

```console
$ kubectl -n rook-ceph get cephobjectstore ceph-objectstore
```

Confirm the RGW pod is running:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-rgw
```

S3 credentials come from a **CephObjectStoreUser** resource, not from the object store itself. Save this as `demo-user.yaml`:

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

Create the user:

```console
$ kubectl apply -f demo-user.yaml
```

Rook writes the keys to a Secret named `rook-ceph-object-user-<store>-<user>`. Read the access key:

```console
$ kubectl -n rook-ceph get secret rook-ceph-object-user-ceph-objectstore-demo-user -o jsonpath='{.data.AccessKey}' | base64 -d
```

Read the secret key:

```console
$ kubectl -n rook-ceph get secret rook-ceph-object-user-ceph-objectstore-demo-user -o jsonpath='{.data.SecretKey}' | base64 -d
```

Inside the cluster, the gateway's address is its Service, `http://rook-ceph-rgw-ceph-objectstore.rook-ceph.svc` on port 80. Point any S3 client at that address with those keys. [The Object Storage manual](/docs/object_storage/) covers the `aws s3` and `mc` clients, including `--endpoint-url` to send requests to the gateway instead of AWS. The chart also creates a StorageClass named `ceph-bucket`. A workload can request a bucket through an ObjectBucketClaim against that StorageClass, and Rook creates the bucket and a Secret with its credentials.

## Open the Ceph Dashboard

The `dashboard.enabled: true` value starts the Ceph dashboard, a web view of health, OSDs, pools and performance in the mgr. With `ssl: true`, the dashboard listens on HTTPS port 8443 behind the Service `rook-ceph-mgr-dashboard`. Forward that port to your machine:

```console
$ kubectl -n rook-ceph port-forward svc/rook-ceph-mgr-dashboard 8443:8443
```

Open `https://localhost:8443` and sign in as `admin`. Rook generates the password and stores it in a Secret. In a second terminal, read it:

```console
$ kubectl -n rook-ceph get secret rook-ceph-dashboard-password -o jsonpath="{['data']['password']}" | base64 --decode && echo
```

The dashboard uses a self-signed certificate by default. To expose it through an Ingress with a trusted certificate, see [the TLS Certificates manual](/docs/tls_certificates/) and Rook's dashboard guide.

## Upgrade Rook and Ceph

Upgrades touch two layers that you change separately. The **operator** layer is Rook's own management code. When you upgrade it, Rook restarts each Ceph daemon in turn with updated settings, but the Ceph version stays the same. The **Ceph** layer is the version of the Ceph image that the mon, OSD, mgr, MDS and RGW pods run. It changes only when the CephCluster names a new image. Upgrade the operator first, confirm health, then upgrade Ceph.

Rook supports upgrades only from the previous minor release. The v1.21 upgrade guide covers v1.20.x to v1.21.x only, so a cluster several releases behind must step through each minor release in order. A patch upgrade within one minor release, for example v1.21.0 to v1.21.4, needs only the updated CRDs, common resources and operator image, which the charts handle.

Each minor release's upgrade guide also lists breaking changes and one-time steps. For example, the upgrade to v1.21 requires you to delete the `ceph-block` StorageClass before you upgrade the cluster chart, so that Helm can recreate it with new parameters. Read that section of the guide for your target release before you start.

Before you start, confirm `ceph status` shows `HEALTH_OK`. With Helm, upgrade the charts in the install order. In the commands below, `<next-version>` is the chart version without a `v`, for example `1.21.4`. Upgrade the operator chart first:

```console
$ helm upgrade rook-ceph rook-release/rook-ceph --version <next-version> --namespace rook-ceph -f operator-values.yaml
```

Upgrade the CSI drivers with the values file from the new Rook release tag. Set `<drivers-version>` to the ceph-csi-operator version that the new `rook-ceph` chart bundles, which its `Chart.yaml` lists as a dependency:

```console
$ helm upgrade ceph-csi-drivers ceph-csi-operator/ceph-csi-drivers --version <drivers-version> --namespace rook-ceph -f https://raw.githubusercontent.com/rook/rook/v<next-version>/deploy/charts/ceph-csi-drivers/values.yaml
```

The cluster chart sets the Ceph image from its `cephImage.tag` value, and each chart release carries a default tag. Upgrading the cluster chart can therefore upgrade Ceph at the same time. To keep the two layers separate, set `cephImage.tag` in `cluster-values.yaml` to the Ceph version you run now, for example `v20.2.4`, and change it later in its own upgrade. A manifest install sets the image in the CephCluster's `spec.cephVersion.image` field instead. Upgrade the cluster chart:

```console
$ helm upgrade rook-ceph-cluster rook-release/rook-ceph-cluster --version <next-version> --namespace rook-ceph --set operatorNamespace=rook-ceph -f cluster-values.yaml
```

Watch `ceph status` from the toolbox through the rollout. The operator replaces one daemon at a time and waits for it to be healthy before it moves to the next. That is why you fix a `HEALTH_WARN` before you upgrade, not during. When the rollout finishes, confirm every daemon reports the same version with `ceph versions`.

## Remove a Cluster and Reuse Its Disks

You tear a cluster down when you rebuild a lab or retire a platform. **Warning: this procedure permanently deletes all data in the Ceph cluster.** First delete every PVC, pod, ObjectBucketClaim and other workload that uses Ceph storage. Rook's cleanup jobs do not start while those still exist.

Tell Rook to wipe the host paths and disks when the cluster is deleted:

```console
$ kubectl -n rook-ceph patch cephcluster rook-ceph --type merge -p '{"spec":{"cleanupPolicy":{"confirmation":"yes-really-destroy-data"}}}'
```

After you set the policy, Rook blocks further changes to the CephCluster. Nothing is deleted until you delete the CephCluster, so you can still remove the policy at this point. Delete the cluster by uninstalling its chart:

```console
$ helm uninstall rook-ceph-cluster --namespace rook-ceph
```

If you installed with manifests, delete the CephCluster resource instead:

```console
$ kubectl -n rook-ceph delete cephcluster rook-ceph
```

Wait until the CephCluster is gone and the `rook-ceph-cleanup` jobs have completed on every node:

```console
$ kubectl -n rook-ceph get cephcluster,jobs
```

Keep the operator running until those jobs finish; it runs the cleanup. Then uninstall the CSI drivers chart:

```console
$ helm uninstall ceph-csi-drivers --namespace rook-ceph
```

Uninstall the operator chart last:

```console
$ helm uninstall rook-ceph --namespace rook-ceph
```

On the manifest path, once the cleanup jobs finish, remove the CSI operator resources, then `operator.yaml`, `common.yaml` and `crds.yaml`, in the order [Rook's cleanup guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/ceph-teardown/) lists.

If you did not set the cleanup policy before deleting the cluster, delete everything under `/var/lib/rook` (the default `dataDirHostPath`) on every node and wipe each disk as [Check Nodes and Disks First](#check-nodes-and-disks-first) shows. A new cluster that finds old data in that directory fails, as [Mons Crash After You Reinstall the Cluster](#mons-crash-after-you-reinstall-the-cluster) describes.

## Failure Modes and Fixes

Each entry starts with the symptom you see. Run the `ceph` commands from the toolbox or through the kubectl plugin.

### A Disk Never Gets an OSD

Symptom: a node has a disk that matches your `deviceFilter`, but no OSD pod appears for it. Likely causes, in order: the disk still has partitions or a filesystem, the filter or node list does not match the disk, or Rook has not scanned the node since you added the disk. The OSD prepare pods record why Rook used or skipped each disk. List them:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-osd-prepare
```

Read the `provision` container log of the prepare pod for that node:

```console
$ kubectl -n rook-ceph logs <osd-prepare-pod> -c provision
```

Each skipped disk has a line that names it, such as `skipping device sda that is in use`. Other reasons in that log include `LVM detected`, `Has BlueStore device label` (left over from an earlier Ceph cluster), `Insufficient space`, `locked` and `read-only`. A configured disk shows `device sdc to be configured by ceph-volume`. Wipe the disk on the node as [Check Nodes and Disks First](#check-nodes-and-disks-first) shows, or correct `deviceFilter` and `nodes` in `cluster-values.yaml` and run `helm upgrade`. Then restart the operator so it scans the disks again:

```console
$ kubectl -n rook-ceph delete pod -l app=rook-ceph-operator
```

### The CephCluster Never Reaches Ready

Symptom: `kubectl -n rook-ceph get cephcluster` reports a phase other than `Ready` long after install. Likely causes: fewer mons than a quorum came up, no OSDs matched the storage selection, or the operator cannot reach the mons. Check the mon pods first:

```console
$ kubectl -n rook-ceph get pods -l app=rook-ceph-mon
```

If mon pods are `Pending`, describe one to see why the scheduler cannot place it. With `allowMultiplePerNode: false`, three mons need three schedulable nodes. If the mons run, read the operator log for connection errors:

```console
$ kubectl -n rook-ceph logs deploy/rook-ceph-operator
```

If mons and the operator look healthy, check for OSDs as [A Disk Never Gets an OSD](#a-disk-never-gets-an-osd) describes, then check health with `ceph status`.

### Ceph Reports HEALTH_WARN

Symptom: `ceph status` shows `HEALTH_WARN` or `HEALTH_ERR`. The summary line alone rarely says enough. List every warning with its cause:

```console
$ ceph health detail
```

Each line starts with a code such as `OSD_DOWN`, `MON_CLOCK_SKEW` or `PG_DEGRADED`. A PG (placement group) is the unit Ceph uses to group and place objects on OSDs. `PG_DEGRADED` means some data has fewer copies than the pool asks for, usually while an OSD is down or Ceph is copying data to a replacement. That state clears once recovery ends. Fix down OSDs and clock skew first. The mons depend on agreed time, so every node needs working time sync. Look up any other code in Ceph's [health checks reference](https://docs.ceph.com/en/latest/rados/operations/health-checks/), which explains each one.

### A PVC Stays Pending

Symptom: a PVC that names a Ceph StorageClass stays `Pending`, and its pod never starts. Likely causes, in order: the cluster has no OSDs `up` and `in`, the CSI drivers are not running, or the pool behind the StorageClass does not exist. Read the PVC's events first:

```console
$ kubectl describe pvc <pvc-name>
```

Confirm OSDs exist with `ceph status`. Then list the pods and look for the `ceph-csi-controller-manager` pod and the `ctrlplugin` and `nodeplugin` pods named after each driver:

```console
$ kubectl -n rook-ceph get pods -o wide
```

No CSI driver pods usually means the `ceph-csi-drivers` chart is missing or was installed without Rook's values file. Install it as [On Kubernetes With Helm](#on-kubernetes-with-helm) shows. If the pods run, read the provisioner log for the RBD driver:

```console
$ kubectl -n rook-ceph logs deploy/rook-ceph.rbd.csi.ceph.com-ctrlplugin -c csi-provisioner
```

For a CephFS claim, read `deploy/rook-ceph.cephfs.csi.ceph.com-ctrlplugin` instead. An error that names a missing pool means the StorageClass points at a pool that was not created; check `kubectl -n rook-ceph get cephblockpool`.

### A Pod Stays in ContainerCreating With a Ceph Volume

Symptom: the PVC is `Bound`, but the pod that uses it stays in `ContainerCreating`. The volume exists in Ceph, but the node cannot attach or mount it. Likely causes, in order: the node's kernel is older than 5.11 while the cluster requires msgr2, the node lacks the `rbd` kernel module, or the CSI `nodeplugin` pod is not running on that node. Read the pod's events, which name the mount error:

```console
$ kubectl describe pod <pod-name>
```

Confirm that a `nodeplugin` pod for the driver runs on the same node as your pod:

```console
$ kubectl -n rook-ceph get pods -o wide
```

For a kernel problem, check the node as [Check Nodes and Disks First](#check-nodes-and-disks-first) shows: upgrade the kernel, add the `rbd` module, or set `requireMsgr2: false`.

### Writes Stop and Mons Are Down

Symptom: `ceph status` reports `HEALTH_ERR` with mons down, or does not answer at all, and writes to the cluster stop. Cause: too many mons are unreachable for the rest to form a majority. With three mons, two must be up. Recovery needs at least one healthy mon. First check whether the missing mons can return: see why their pods are not running with `kubectl -n rook-ceph get pods -l app=rook-ceph-mon`, and fix the node or scheduling problem. If the other mons are lost for good, the kubectl plugin rebuilds quorum around one healthy mon, named by its letter (for example `a`):

```console
$ kubectl rook-ceph mons restore-quorum <healthy-mon-letter>
```

Confirm quorum with `ceph status`, then let Rook add mons until it reaches the configured count. A cluster running on fewer mons than configured survives fewer further failures, so do not treat the recovery as finished until the count is back.

### An OSD Is Down and Does Not Come Back

Symptom: `ceph osd tree` shows an OSD `down`, and it stays down after its pod restarts. Likely causes: the disk failed, or the node is down. Check the node first with `kubectl get nodes`. Then read the OSD pod's log:

```console
$ kubectl -n rook-ceph logs deploy/rook-ceph-osd-<id>
```

I/O errors in that log, or errors in the node's kernel log (`dmesg`), point to a failed disk. To remove the failed OSD, stop the operator so it does not recreate the OSD while you work:

```console
$ kubectl -n rook-ceph scale deployment rook-ceph-operator --replicas=0
```

Stop the OSD's deployment:

```console
$ kubectl -n rook-ceph scale deployment rook-ceph-osd-<id> --replicas=0
```

**Warning: purging an OSD removes it and its data from Ceph for good.** Confirm `ceph status` shows the other copies are healthy first. Purge the OSD with the plugin:

```console
$ kubectl rook-ceph rook purge-osd <id> --force
```

Delete the OSD's deployment:

```console
$ kubectl -n rook-ceph delete deployment rook-ceph-osd-<id>
```

Replace the physical disk, then start the operator again:

```console
$ kubectl -n rook-ceph scale deployment rook-ceph-operator --replicas=1
```

Rook creates a new OSD on the clean disk if it matches your device filter. Ceph then copies data onto it; watch `ceph status` until all PGs show `active+clean`. Rook's OSD management guide also describes a replacement procedure for host-based OSDs that keeps the OSD's ID. Ceph then copies back only the data that was on the failed disk instead of rebalancing the whole cluster.

### Mons Crash After You Reinstall the Cluster

Symptom: after you delete a cluster and install it again, the mon pods crash or stay in `CrashLoopBackOff`, and `kubectl describe` on a mon pod shows that the keyring does not match the existing keyring. Cause: the old cluster's data is still in `/var/lib/rook` (the `dataDirHostPath`) on the nodes, so the new mons find keys from the old cluster. Describe a failing mon to confirm:

```console
$ kubectl -n rook-ceph describe pod -l app=rook-ceph-mon
```

**Warning: the fix deletes the old cluster's data for good.** Remove the new cluster as [Remove a Cluster and Reuse Its Disks](#remove-a-cluster-and-reuse-its-disks) describes, delete the contents of `/var/lib/rook` on every node, wipe the OSD disks, and install again.

### Ceph Resources Are Stuck Deleting

Symptom: the CephCluster, pools or other Ceph resources show a deletion timestamp and never go away, and Rook refuses updates or upgrades. The Ceph daemons keep running. Cause: the CRDs or the CephCluster were deleted, for example with `kubectl delete -f crds.yaml`, while the cluster still held data. Rook keeps a finalizer on each resource and refuses to remove it while data exists. A finalizer is a marker that blocks Kubernetes from deleting an object until a controller removes it. That protects the data, but Kubernetes cannot undo a deletion. Stop the operator before you change anything, so it does not act on the deletion:

```console
$ kubectl -n rook-ceph scale deployment rook-ceph-operator --replicas=0
```

Then follow the "Restoring CRDs After Deletion" steps in Rook's disaster recovery guide exactly. In short, you back up every Ceph custom resource and the Rook Secrets and ConfigMaps, remove the owner references that tie the mon, OSD and mgr resources to the CephCluster, remove the finalizer so Kubernetes completes the deletion, and recreate the CephCluster and the other resources with the same names and settings. If the CRDs themselves were deleted, create them again from the same Rook release before you recreate the resources, because Kubernetes cannot create a resource whose type does not exist. Then you scale the operator back to 1 and watch its log. Recreating a resource with different settings, such as a different `dataDirHostPath`, orphans the daemons that still run against the old settings.

## Choosing Rook

Choose Rook when a platform needs block storage, a shared filesystem and S3 object storage from the same pool of disks, has at least three nodes for mons and OSDs, and has someone willing to learn Ceph operations. [Longhorn](/docs/longhorn/) is the simpler choice when you need only replicated block storage and the team does not want to run Ceph's extra daemon types. Rook is the better fit when object storage or a shared filesystem matters as much as block volumes, or when the team already knows Ceph. Neither is worth running when a managed cloud block or object service is available and running your own storage costs more than it saves. Whichever you choose, replication is not a backup: [the Backup and Recovery manual](/docs/backup_recovery/) covers protecting the data itself.

## Quick Reference

| Task | Command |
| --- | --- |
| Add the chart repositories | `helm repo add rook-release https://charts.rook.io/release` and `helm repo add ceph-csi-operator https://ceph.github.io/ceph-csi-operator` |
| Install the operator | `helm install rook-ceph rook-release/rook-ceph --version 1.21.4 -n rook-ceph --create-namespace -f operator-values.yaml` |
| Install the CSI drivers | `helm install ceph-csi-drivers ceph-csi-operator/ceph-csi-drivers --version 1.1.0 -n rook-ceph -f https://raw.githubusercontent.com/rook/rook/v1.21.4/deploy/charts/ceph-csi-drivers/values.yaml` |
| Install the cluster | `helm install rook-ceph-cluster rook-release/rook-ceph-cluster --version 1.21.4 -n rook-ceph --set operatorNamespace=rook-ceph -f cluster-values.yaml` |
| Watch cluster phase | `kubectl -n rook-ceph get cephcluster -w` |
| Check CSI driver config | `kubectl -n rook-ceph get operatorconfig,driver` |
| Check a disk on a node | `lsblk -f` (empty `FSTYPE` means usable) |
| Check node kernel support | `sudo modprobe rbd`, `uname -r` (5.11 or newer for msgr2) |
| List OSD prepare pods | `kubectl -n rook-ceph get pods -l app=rook-ceph-osd-prepare` |
| Read why a disk was skipped | `kubectl -n rook-ceph logs <osd-prepare-pod> -c provision` |
| Open the toolbox | `kubectl -n rook-ceph exec -it deploy/rook-ceph-tools -- bash` |
| Install the kubectl plugin | `kubectl krew install rook-ceph` |
| Cluster health | `ceph status`, `ceph health detail` |
| OSD state and topology | `ceph osd status`, `ceph osd tree` |
| Pool and raw usage | `ceph df`, `rados df` |
| Daemon versions | `ceph versions` |
| Dashboard password | `kubectl -n rook-ceph get secret rook-ceph-dashboard-password -o jsonpath="{['data']['password']}" \| base64 --decode` |
| Restore mon quorum | `kubectl rook-ceph mons restore-quorum <healthy-mon-letter>` |
| Purge a failed OSD | `kubectl rook-ceph rook purge-osd <id> --force` |

| Resource Kind | What It Creates |
| --- | --- |
| `CephCluster` | The Ceph cluster itself: mons, mgrs and OSDs |
| `CephBlockPool` | An RBD pool, backing a StorageClass with provisioner `rook-ceph.rbd.csi.ceph.com` |
| `CephFilesystem` | A CephFS filesystem and its MDS pods, backing provisioner `rook-ceph.cephfs.csi.ceph.com` |
| `CephObjectStore` | An RGW S3-compatible endpoint, Service `rook-ceph-rgw-<store>` |
| `CephObjectStoreUser` | S3 access and secret keys for one user, in Secret `rook-ceph-object-user-<store>-<user>` |

| Name or Path | Default |
| --- | --- |
| Operator and cluster namespace | `rook-ceph` |
| `dataDirHostPath` on each node | `/var/lib/rook` |
| Dashboard port with `ssl: true` | 8443 |
| RGW gateway port in the cluster chart | 80 |
| Dashboard user | `admin` |

## Sources

- [Rook releases on GitHub](https://github.com/rook/rook/releases): the v1.21.4 release, its date and changes.
- [CNCF project page for Rook](https://www.cncf.io/projects/rook/): graduation date and current maturity level.
- [`rook-ceph` chart on Artifact Hub](https://artifacthub.io/packages/helm/rook/rook-ceph) and [`rook-ceph-cluster` chart on Artifact Hub](https://artifacthub.io/packages/helm/rook/rook-ceph-cluster): chart versions and values.
- [Ceph-CSI Driver Helm Chart](https://rook.io/docs/rook/v1.21/Helm-Charts/csi-drivers-chart/): the required drivers chart, its repository and Rook's values file.
- [Rook quickstart](https://rook.io/docs/rook/v1.21/Getting-Started/quickstart/): manifest order, expected pods and healthy cluster checks.
- [Rook prerequisites](https://rook.io/docs/rook/v1.21/Getting-Started/Prerequisites/prerequisites/): Kubernetes versions, accepted devices, skipped device types, `lsblk -f`, the LVM2 requirement and the `rbd` kernel module.
- [CephCluster CRD reference](https://rook.io/docs/rook/v1.21/CRDs/Cluster/ceph-cluster-crd/): mon count, storage selection, `deviceFilter`, `requireMsgr2` and its kernel requirement, dashboard and cleanup policy fields.
- [Block Storage (RBD) guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/Block-Storage-RBD/block-storage/) and the CephBlockPool CRD reference: pool and StorageClass configuration.
- [CephFilesystem CRD reference](https://rook.io/docs/rook/v1.21/CRDs/Shared-Filesystem/ceph-filesystem-crd/): `activeCount`, `activeStandby` and MDS count.
- [Object Storage guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/Object-Storage-RGW/object-storage/) and the CephObjectStoreUser CRD reference: RGW Service name, user Secret name and keys.
- [Ceph Dashboard guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/Monitoring/ceph-dashboard/): port 8443, the `admin` user and the password Secret.
- [Toolbox guide](https://rook.io/docs/rook/v1.21/Troubleshooting/ceph-toolbox/) and [kubectl plugin guide](https://rook.io/docs/rook/v1.21/Troubleshooting/kubectl-plugin/): running `ceph` commands and installing the plugin.
- [Rook upgrade guide](https://rook.io/docs/rook/v1.21/Upgrade/rook-upgrade/) and [Ceph upgrade guide](https://rook.io/docs/rook/v1.21/Upgrade/ceph-upgrade/): chart upgrade order, supported upgrade paths, v1.21 breaking changes and changing the Ceph image.
- [Ceph OSD management guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/Advanced/ceph-osd-mgmt/): removing, purging and replacing OSDs.
- [Ceph common issues](https://rook.io/docs/rook/v1.21/Troubleshooting/ceph-common-issues/): OSD prepare logs, PVCs stuck pending and keyring mismatch after reinstall.
- [Cleanup guide](https://rook.io/docs/rook/v1.21/Storage-Configuration/ceph-teardown/): cleanup policy, teardown order and disk wiping.
- [Disaster recovery guide](https://rook.io/docs/rook/v1.21/Troubleshooting/disaster-recovery/): mon quorum restoration and CRD recovery.
- [Ceph minimum hardware](https://docs.ceph.com/en/latest/start/minimum-hardware/) and [Ceph storage device guidance](https://docs.ceph.com/en/latest/start/hardware-storage-devices/): RAM per daemon and drive size.

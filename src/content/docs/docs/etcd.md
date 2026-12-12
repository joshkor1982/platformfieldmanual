---
title: "etcd Field Manual"
description: "Run, inspect, compact, back up and restore etcd with etcdctl and etcdutl, standalone or under kubeadm and k3s, and keep quorum through failures."
sidebar:
  label: "etcd"
  order: 6
---

Download the [etcd PDF](/field-manuals/etcd.pdf) for offline use, the [EPUB](/field-manuals/epub/etcd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#etcd-field-manual).

## About This Manual

This manual covers operating etcd from a shell: connecting with `etcdctl`, reading cluster health, quorum, TLS, compaction and defragmentation, the space quota alarm, snapshot backup and restore with `etcdutl`, upgrades, and the etcd that sits under a kubeadm or k3s cluster. It is for the engineer who owns a Kubernetes control plane or a standalone etcd cluster and needs to keep it healthy or bring it back. It does not cover the etcd client API for application developers, or securing the Kubernetes API in front of etcd; [the Kubernetes Security manual](/docs/kubernetes_security/) covers encryption at rest and control plane hardening, and [the Kubernetes manual](/docs/kubernetes/) covers `kubectl`. You need a Linux shell and the TLS basics in [the TLS Certificates manual](/docs/tls_certificates/).

It was written against **etcd v3.7.4**, released 2026-11-18, with notes on the v3.6 line (v3.6.17) and v3.5 line (v3.5.36), which still receive patch releases. kubeadm in Kubernetes v1.37 deploys etcd 3.7.0 by default. Commands and defaults were checked against the etcd v3.7 documentation, the etcd changelogs and the kubeadm and k3s documentation, most recently on 2026-12-12.

## What It Is

etcd is a distributed, strongly consistent key-value store. A cluster of members, usually three or five, replicates every write with the Raft consensus protocol: the members elect one leader, the leader appends each write to its log, and the write counts as committed only after a majority of members have stored it on disk. Any member can answer a read with the same consistency a single database would give you, and the cluster keeps working as long as more than half its members are up.

etcd does one job. It stores keys and values, it has no query language beyond exact keys, key ranges and prefixes, and it keeps a revision history of every change so clients can watch for updates. It is not a general-purpose database.

Kubernetes uses etcd as its single source of truth. Every object you create with `kubectl` ends up as a key under `/registry/`, and only the Kubernetes API server talks to etcd directly. Lose etcd and you lose the cluster's record of every Deployment, Secret and Service; the containers keep running for a while, but nothing can change.

Four ideas carry the rest of this manual:

- **Member**: one etcd process with its own data directory. Members talk to each other on the peer port, 2380, and to clients on the client port, 2379.
- **Quorum**: the majority of members needed to elect a leader or commit a write.
- **Revision**: a cluster-wide counter that goes up by one on every change. Old revisions stay on disk until you compact them.
- **Snapshot**: a point-in-time copy of the whole keyspace, taken from a live member, that `etcdutl` turns back into a new data directory.

## Getting etcdctl and etcdutl

etcd ships two command-line tools. `etcdctl` is a network client: it talks to a running member over the client port, so you use it for health checks, reads, writes, compaction, defragmentation and taking snapshots. `etcdutl` works directly on data files with etcd stopped: you use it to inspect and restore snapshots and to defragment an offline data directory. Since etcd v3.6, snapshot restore and snapshot status exist only in `etcdutl`.

Both tools come in the release archive with the `etcd` server binary. Download the archive for your platform from the release page:

```console
$ curl -fLO https://github.com/etcd-io/etcd/releases/download/v3.7.4/etcd-v3.7.4-linux-amd64.tar.gz
```

Download the checksum file published with the release:

```console
$ curl -fLO https://github.com/etcd-io/etcd/releases/download/v3.7.4/SHA256SUMS
```

Check the archive against it:

```console
$ sha256sum --check --ignore-missing SHA256SUMS
```

Unpack the archive:

```console
$ tar xzf etcd-v3.7.4-linux-amd64.tar.gz
```

Copy the two tools onto the path:

```console
$ sudo install -m 0755 etcd-v3.7.4-linux-amd64/etcdctl etcd-v3.7.4-linux-amd64/etcdutl /usr/local/bin/
```

Use tools from the same minor version as the cluster. On a disconnected network, carry the archive and `SHA256SUMS` in with the rest of your install media.

Print the client version:

```console
$ etcdctl version
```

`ETCDCTL_API=3` was required on etcd v3.3 and earlier. Since v3.4 the v3 API is the default, so you do not need to set it; older guides that still export it are harmless.

## Deploy etcd

Everything after this section assumes a cluster to point `etcdctl` at. The rest of the manual covers etcd running under kubeadm or k3s already; this section stands up a standalone lab cluster instead, the way you would for an application that embeds etcd directly rather than through Kubernetes.

etcd-io publishes no official Helm chart, and no official plain manifest either; the project's own install instructions cover only the binary and the container image. Both a community Helm chart and a Kubernetes manifest are still worth having, so this section gives you one of each, plus a single-container Docker Compose lab, which the etcd container image supports directly.

### On Kubernetes With Helm

Choose this only when a community chart already fits how the rest of your cluster is managed; it is not the etcd project's own chart. The most current option is [`cloudpirates/etcd`](https://github.com/CloudPirates-io/helm-charts/tree/main/charts/etcd), maintained by CloudPirates, an independent Kubernetes tooling group, not etcd-io. It is published only as an OCI chart, currently at chart version 0.9.2, which installs etcd v3.7.3, one patch behind the v3.7.4 this manual pins. [Charts Offline and OCI Registries](/docs/helm/#charts-offline-and-oci-registries) in the Helm manual covers the `oci://` addressing this chart uses; it needs no `helm repo add`.

Install it into its own namespace:

```console
$ helm install etcd-lab oci://registry-1.docker.io/cloudpirates/etcd --version 0.9.2 -n pfm-etcd --create-namespace
```

Confirm the pods come up:

```console
$ kubectl get pods -n pfm-etcd
```

Check the version it actually installed before you trust it against examples in this manual that assume v3.7.4:

```console
$ kubectl -n pfm-etcd exec etcd-lab-0 -- etcdctl version
```

### On Kubernetes With Manifests

Save this as `etcd-statefulset.yaml`. It runs a three-member cluster with one pod per member, a headless Service so each pod gets a stable DNS name, a pinned image, resource requests, and both probes:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-etcd
---
apiVersion: v1
kind: Service
metadata:
  name: etcd
  namespace: pfm-etcd
spec:
  clusterIP: None            # <1>
  selector:
    app: etcd
  ports:
    - name: client
      port: 2379
    - name: peer
      port: 2380
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: etcd
  namespace: pfm-etcd
spec:
  serviceName: etcd
  replicas: 3
  selector:
    matchLabels:
      app: etcd
  template:
    metadata:
      labels:
        app: etcd
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        fsGroup: 1000          # <2>
      containers:
        - name: etcd
          image: gcr.io/etcd-development/etcd:v3.7.4
          env:
            - name: POD_NAME
              valueFrom:
                fieldRef:
                  fieldPath: metadata.name
          command:
            - etcd
            - --name=$(POD_NAME)
            - --data-dir=/etcd-data
            - --listen-peer-urls=http://0.0.0.0:2380
            - --listen-client-urls=http://0.0.0.0:2379
            - --advertise-client-urls=http://$(POD_NAME).etcd.pfm-etcd.svc.cluster.local:2379
            - --initial-advertise-peer-urls=http://$(POD_NAME).etcd.pfm-etcd.svc.cluster.local:2380
            - --initial-cluster=etcd-0=http://etcd-0.etcd.pfm-etcd.svc.cluster.local:2380,etcd-1=http://etcd-1.etcd.pfm-etcd.svc.cluster.local:2380,etcd-2=http://etcd-2.etcd.pfm-etcd.svc.cluster.local:2380  # <3>
            - --initial-cluster-state=new
            - --initial-cluster-token=pfm-etcd-lab
          ports:
            - containerPort: 2379
              name: client
            - containerPort: 2380
              name: peer
          resources:
            requests:
              cpu: 250m
              memory: 256Mi
            limits:
              memory: 512Mi
          securityContext:
            allowPrivilegeEscalation: false
          readinessProbe:
            exec:
              command: ["etcdctl", "--endpoints=http://127.0.0.1:2379", "endpoint", "health"]
            initialDelaySeconds: 5
          livenessProbe:               # <4>
            exec:
              command: ["etcdctl", "--endpoints=http://127.0.0.1:2379", "endpoint", "health"]
            initialDelaySeconds: 15
            periodSeconds: 20
          volumeMounts:
            - name: data
              mountPath: /etcd-data
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 1Gi
```

- `<1>` A headless Service (no cluster IP) gives each pod a resolvable name, `<pod>.etcd.pfm-etcd.svc.cluster.local`, instead of load-balancing between members the way a normal Service would.
- `<2>` The etcd image has no dedicated unprivileged user, so the pod sets one explicitly and `fsGroup` makes the mounted volume writable by it.
- `<3>` `StatefulSet` pod names are predictable (`etcd-0`, `etcd-1`, `etcd-2`), so the full peer list can be written out instead of discovered.
- `<4>` Both probes reuse the same health check; a liveness failure restarts the container, so give it a longer delay and period than readiness, exactly as in [Deploy a Workload](/docs/kubernetes/#deploy-a-workload) in the Kubernetes manual.

Apply it:

```console
$ kubectl apply -f etcd-statefulset.yaml
```

Wait for all three members to be ready:

```console
$ kubectl -n pfm-etcd rollout status statefulset/etcd
```

Check cluster health from inside one member:

```console
$ kubectl -n pfm-etcd exec etcd-0 -- etcdctl --endpoints=http://127.0.0.1:2379 endpoint health --cluster
```

### With Docker Compose

A single container is enough for a disposable local lab; it is a one-member cluster, not a quorum, so never run it as anything but scratch space. Save this as `compose.yaml`:

```yaml
services:
  etcd:
    image: gcr.io/etcd-development/etcd:v3.7.4
    restart: unless-stopped
    ports:
      - "2379:2379"
    volumes:
      - etcd-data:/etcd-data
    command:
      - etcd
      - --name=lab-1
      - --data-dir=/etcd-data
      - --listen-client-urls=http://0.0.0.0:2379
      - --advertise-client-urls=http://0.0.0.0:2379
      - --listen-peer-urls=http://0.0.0.0:2380
      - --initial-advertise-peer-urls=http://etcd:2380
      - --initial-cluster=lab-1=http://etcd:2380
      - --initial-cluster-state=new
    healthcheck:
      test: ["CMD", "etcdctl", "--endpoints=http://127.0.0.1:2379", "endpoint", "health"]
      interval: 10s
      timeout: 5s
      retries: 5

volumes:
  etcd-data:
```

`--initial-advertise-peer-urls` and the matching entry in `--initial-cluster` both name the Compose service, `etcd`, rather than `0.0.0.0`; etcd otherwise advertises its container's real address and refuses to start because that address is missing from `--initial-cluster`.

Start it:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Check cluster health the same way the manifest example does:

```console
$ docker exec $(docker compose ps -q etcd) etcdctl --endpoints=http://127.0.0.1:2379 endpoint health
```

Whichever of these you use, it is a lab starting point. Add TLS before anything reaches this cluster over a real network ([TLS Flags](#tls-flags) covers the certificate flags), and move to three members with the manifest or chart, never the single-container Compose form, before you rely on it surviving a node failure.

## Connecting to a Cluster

`etcdctl` needs to know which members to talk to and, on any real cluster, which certificates to present. Point it at one or more members; a comma-separated list lets it fail over between them.

Set the endpoints for the rest of the shell session:

```console
$ export ETCDCTL_ENDPOINTS=https://192.0.2.11:2379,https://192.0.2.12:2379,https://192.0.2.13:2379
```

Or pass endpoints on one command:

```console
$ etcdctl --endpoints=https://192.0.2.11:2379 member list
```

:::note
`ETCDCTL_ENDPOINTS` and `--endpoints` take the **client** URLs (port 2379 by default), never the peer URLs (port 2380). Since v3.6, etcd does not serve client requests on the peer port at all.
:::

Every global `etcdctl` flag also reads from an environment variable: prefix the flag name with `ETCDCTL_`, write it in capitals and turn dashes into underscores. `ETCDCTL_CACERT`, `ETCDCTL_CERT` and `ETCDCTL_KEY` save you repeating the TLS flags shown in [TLS Flags](#tls-flags).

## Reading a Cluster

With a connection in place, three commands answer "what does this cluster look like right now."

List every member, its ID, and its peer and client URLs:

```console
$ etcdctl member list -w table
```

Check the health of every member:

```console
$ etcdctl endpoint health --cluster
```

Check the detailed status of every member: version, database size, whether it is the leader, Raft term and index:

```console
$ etcdctl endpoint status --cluster -w table
```

`--cluster` discovers every member from the one endpoint you gave it and queries all of them; without it, `endpoint health` and `endpoint status` check only the endpoints you listed. Run `endpoint status --cluster` first in any triage. Exactly one row should show `true` under `IS LEADER`, and a member whose `RAFT TERM` or `RAFT INDEX` lags the rest is behind or cut off from its peers.

Check the keyspace hash, which must match across every healthy member:

```console
$ etcdctl endpoint hashkv --cluster -w table
```

## Get and Put With Prefixes

The keyspace is flat: a key is a byte string, with no schema and no tables, and callers group related keys under a shared prefix. These commands are for your own test keys and for reading; the warning at the end of this section explains why you never write Kubernetes keys this way.

Write a key:

```console
$ etcdctl put /myapp/config/replicas 3
```

Read it back:

```console
$ etcdctl get /myapp/config/replicas
```

Read every key under a prefix:

```console
$ etcdctl get /myapp/config/ --prefix
```

Read only the keys under a prefix, not their values:

```console
$ etcdctl get /myapp/config/ --prefix --keys-only
```

Count the keys under a prefix without printing them:

```console
$ etcdctl get /myapp/config/ --prefix --count-only
```

Watch a prefix and print each change as it happens:

```console
$ etcdctl watch /myapp/config/ --prefix
```

:::caution
`del --prefix` deletes every key under the prefix and cannot be undone. Run the matching `get --prefix --keys-only` first and read what you are about to remove.
:::

Delete everything under a prefix:

```console
$ etcdctl del /myapp/config/ --prefix
```

Kubernetes keys live under `/registry/`, by resource type and namespace: `/registry/pods/<namespace>/<name>`, `/registry/deployments/<namespace>/<name>`, and so on. The values are binary Protocol Buffers prefixed with `k8s`, or ciphertext when encryption at rest is on, so `get` prints mostly unreadable bytes. Reading them is a last resort for debugging. Writing or deleting them behind the API server's back is how clusters get corrupted: use `kubectl` for every change.

## Quorum, In Plain Words

Quorum is the reason etcd clusters have odd sizes and the reason a cluster can be "up" yet refuse every write. A cluster needs more than half its members to agree before it can elect a leader or commit a write. That number is the quorum, `floor(n/2) + 1` for a cluster of `n` members.

| Members | Quorum | Members that can fail and the cluster still works |
| --- | --- | --- |
| 1 | 1 | 0 |
| 3 | 2 | 1 |
| 5 | 3 | 2 |
| 7 | 4 | 3 |

Two consequences follow from the table. First, an even-sized cluster buys nothing over the odd size below it: four members still tolerate only one failure, the same as three, but need one more vote for every write. Run three members, or five when you need to survive two failures; the Kubernetes documentation recommends five for production. Second, once a cluster drops below quorum it cannot elect a leader or accept writes, even when every surviving member is healthy. [Disaster Recovery Order](#disaster-recovery-order) covers that state.

## The Kubernetes Angle

Most engineers meet etcd underneath a Kubernetes cluster. kubeadm and k3s, two common ways to build one, run it differently, and the difference decides how you back it up and restore it.

### kubeadm

A kubeadm cluster runs etcd as a static pod on each control plane node: one etcd member per node, stacked beside the API server it serves. A static pod is a pod the kubelet starts from a manifest file on disk instead of from the API server.

Read the static pod manifest, the file the kubelet watches to keep etcd running:

```console
$ sudo cat /etc/kubernetes/manifests/etcd.yaml
```

The data directory it mounts from the host, by default:

```text
/var/lib/etcd
```

The certificates kubeadm generated for peer and client TLS:

```text
/etc/kubernetes/pki/etcd/
```

Check the local member's status with the node's own certificates:

```console
$ sudo etcdctl --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key endpoint status -w table
```

When `etcdctl` is not installed on the node, run it inside the etcd pod; the etcd container image includes `etcdctl`, but not every image version includes `etcdutl`, so keep `etcdutl` on the node for restores:

```console
$ kubectl -n kube-system exec etcd-<node-name> -- etcdctl --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key endpoint status -w table
```

Saving a change to `etcd.yaml` is enough to change how etcd starts: the kubelet notices the file change and recreates the static pod. There is no `kubectl apply` for a static pod.

### k3s

k3s is a single-binary Kubernetes distribution. It stores cluster state in SQLite on a single server unless you start the first server with `--cluster-init`, which switches it to embedded etcd; an HA k3s cluster of three or more servers normally uses embedded etcd. k3s manages that etcd for you, takes scheduled snapshots at 00:00 and 12:00 by default and keeps five per server.

Take an on-demand snapshot:

```console
$ sudo k3s etcd-snapshot save
```

List the snapshots k3s already has:

```console
$ sudo k3s etcd-snapshot list
```

Snapshots land under the data directory, which defaults to `/var/lib/rancher/k3s`:

```text
${data-dir}/server/db/snapshots
```

There is no separate etcd install to manage on a k3s node, and restore goes through `k3s server`, not through `etcdutl`; see [Restoring on k3s](#restoring-on-k3s).

## TLS Flags

etcd has two independent TLS boundaries, and mixing up which flags belong to which is the most common certificate failure you will see.

| Boundary | Port | Server flags | Client-side flags (etcdctl) |
| --- | --- | --- | --- |
| Client to server | 2379 | `--cert-file`, `--key-file`, `--trusted-ca-file`, `--client-cert-auth` | `--cacert`, `--cert`, `--key` |
| Member to member (peer) | 2380 | `--peer-cert-file`, `--peer-key-file`, `--peer-trusted-ca-file`, `--peer-client-cert-auth` | none; etcdctl never presents a peer certificate |

A client certificate needs the `clientAuth` extended key usage. A peer certificate needs both `serverAuth` and `clientAuth`, because every member is a server and a client to its peers at the same time.

Query a member over client TLS:

```console
$ etcdctl --endpoints=https://192.0.2.11:2379 --cacert=ca.crt --cert=client.crt --key=client.key endpoint status
```

:::caution
`x509: certificate signed by unknown authority` from etcdctl almost always means you handed it the wrong CA bundle, most often the peer CA when the server certificate came from a separate client CA, or the reverse. Confirm which CA signed the endpoint's serving certificate before you assume the cluster is broken.
:::

## Defragmentation and the Database Size Alarm

Space is the failure that stops a healthy etcd cluster. etcd's database file only grows: compacting old revisions marks space as reusable inside the file, but the file does not shrink until you defragment it, and a file that crosses the space quota stops all writes.

### Compaction First

Compaction drops every revision older than the one you name, so etcd stops keeping every version of every key. The Kubernetes API server asks etcd to compact every five minutes by default (`--etcd-compaction-interval`), so on a Kubernetes cluster you compact by hand only while clearing an alarm.

Print the current revision from the status JSON:

```console
$ etcdctl endpoint status -w json | grep -o '"revision":[0-9]*'
```

Compact up to that revision:

```console
$ etcdctl compact <revision>
```

### The Space Quota and the NOSPACE Alarm

The quota, set with `--quota-backend-bytes`, defaults to 2 GiB. The etcd documentation suggests 8 GiB as the maximum for normal environments, and etcd warns at startup if you configure more. When any member's database crosses the quota, etcd raises a cluster-wide `NOSPACE` alarm and the cluster accepts only reads and deletes until you clear it.

Check for an active alarm:

```console
$ etcdctl alarm list
```

A triggered alarm reads like this:

```text
memberID:13803658152347727308 alarm:NOSPACE
```

Raising the quota buys headroom without freeing anything. It is a mitigation, not a fix, and needs a restart of each member with the new `--quota-backend-bytes` value.

### Defragmenting

Defragmenting rewrites a member's database file without the free pages, which returns the space to the filesystem.

:::caution
Defragmenting a live member blocks it from serving reads or writes while it rebuilds its file. The request is not replicated: it runs only on the members you name. Defragment one member at a time so the others keep serving traffic.
:::

Defragment one member:

```console
$ etcdctl defrag --endpoints=https://192.0.2.11:2379
```

Defragment every member in turn:

```console
$ etcdctl defrag --cluster
```

Defragment an offline data directory, with etcd stopped:

```console
$ sudo etcdutl defrag --data-dir /var/lib/etcd
```

Clear the alarm after you have freed space:

```console
$ etcdctl alarm disarm
```

The recovery order for a `NOSPACE` alarm: read the current revision, compact to it, defragment each member, then disarm. Disarming first lets the database hit the quota again and re-raise the alarm.

## Snapshot Save and Restore, Step by Step

A snapshot is your only way back from losing quorum with damaged disks, from a bad write that replicated everywhere, or from a failed upgrade. Take them on a schedule, copy them off the node, and practice the restore before you need it. [The Backup and Recovery manual](/docs/backup_recovery/) covers schedules, retention and restore drills.

### Taking a Snapshot

Take snapshots with `etcdctl`, against exactly one endpoint:

```console
$ etcdctl --endpoints=https://127.0.0.1:2379 snapshot save /backup/etcd-snapshot.db
```

Check what a snapshot contains before you trust it:

```console
$ etcdutl snapshot status /backup/etcd-snapshot.db -w table
```

:::note
etcd v3.6 removed `etcdctl snapshot restore` and `etcdctl snapshot status`; v3.5 still has them but marks them deprecated. Keep both binaries on hand: `etcdctl` to take the snapshot, `etcdutl` to inspect and restore it.
:::

A Kubernetes snapshot holds every Secret in the cluster, encrypted only if encryption at rest was on when each was written. Store it like a root credential.

### Restoring (Generic etcd)

A restore does not start a database in place. It builds a new data directory from the snapshot and gives it a new member ID and cluster ID, so the restored member cannot accidentally rejoin the old cluster. Every member restores from the same snapshot file.

Run the restore once per member, each with its own name, data directory and peer URL. On a cluster that serves Kubernetes, add `--bump-revision` and `--mark-compacted`: they move the revision counter forward and invalidate old watches, so controllers that cached a revision newer than the snapshot refresh instead of acting on stale data. The etcd documentation suggests a bump of 1,000,000,000, which covers a week-old snapshot at under 1,500 writes per second.

Restore member `m1` of a three-member cluster:

```console
$ sudo etcdutl snapshot restore /backup/etcd-snapshot.db --name m1 --data-dir /var/lib/etcd-restored --initial-cluster m1=https://192.0.2.11:2380,m2=https://192.0.2.12:2380,m3=https://192.0.2.13:2380 --initial-cluster-token etcd-restore-1 --initial-advertise-peer-urls https://192.0.2.11:2380 --bump-revision 1000000000 --mark-compacted
```

Repeat on `m2` and `m3` with their own `--name` and `--initial-advertise-peer-urls`. Then start `etcd` on every member against the new data directory before you let any client connect.

A snapshot taken with `etcdctl snapshot save` carries an integrity hash that `etcdutl` checks during restore. A `member/snap/db` file copied out of a stopped member's data directory has no hash and restores only with `--skip-hash-check`. It can also miss writes that were still only in the write-ahead log, so prefer a real snapshot.

### Restoring on kubeadm

On kubeadm the API server must not be running while etcd is restored, or it keeps writing to the old state and caches what the restore undid. On a cluster with several control plane nodes, do steps 1 and 2 on every node before step 3.

1. Stop the API server and etcd by moving their manifests out of the static pod directory: `sudo mv /etc/kubernetes/manifests/kube-apiserver.yaml /etc/kubernetes/manifests/etcd.yaml /root/`. The kubelet stops both pods within a few seconds.
2. Restore into a new directory such as `/var/lib/etcd-restored`, as in the generic restore above. Take `--name`, `--initial-cluster` and `--initial-advertise-peer-urls` from the moved `etcd.yaml` so the new membership matches what the pod advertises.
3. Edit the moved `etcd.yaml` so the `hostPath` of the `etcd-data` volume points at the new directory, then move it back into `/etc/kubernetes/manifests/`.
4. When `etcdctl endpoint status --cluster` shows a leader, move `kube-apiserver.yaml` back.
5. Restart the kube-scheduler, kube-controller-manager and kubelet so none of them holds state from before the restore. Set `etcd.local.dataDir` to the new path in the `kubeadm-config` ConfigMap so a later `kubeadm upgrade` does not revert it.
6. Confirm with `kubectl get nodes` and `kubectl get pods -A` before you declare the cluster recovered.

### Restoring on k3s

k3s restores through its own `--cluster-reset` path, which restores the snapshot, resets membership to the current server and moves the old database aside to `${data-dir}/server/db/etcd-old-<timestamp>/`, so a bad restore is itself recoverable.

:::caution
A restore discards every change made after the snapshot. Stop clients that run outside the cluster and watch it, such as CI jobs, before you start.
:::

On every server and agent, stop k3s and the pods it runs:

```console
$ sudo k3s-killall.sh
```

On the one server that holds the snapshot, restore it:

```console
$ sudo k3s server --cluster-reset --cluster-reset-restore-path=/var/lib/rancher/k3s/server/db/snapshots/<snapshot-name>
```

Wait for the log line `Managed etcd cluster membership has been reset, restart without --cluster-reset flag now.`, then start k3s normally on that server:

```console
$ sudo systemctl start k3s
```

On each other server, the old database must go before it can rejoin. This deletes that server's copy of the cluster state; back it up first if you are unsure.

```console
$ sudo rm -rf /var/lib/rancher/k3s/server/db/
```

Start k3s on each other server so it joins the restored cluster:

```console
$ sudo systemctl start k3s
```

Start each agent:

```console
$ sudo systemctl start k3s-agent
```

## Disaster Recovery Order

A restore throws away every write since the snapshot, so it is the last resort, not the first. Work through these in order.

1. **Confirm you lost quorum.** Run `etcdctl endpoint health --cluster` and `etcdctl endpoint status --cluster -w table`. One unhealthy member in a three- or five-member cluster is not a disaster: the cluster still has quorum and still serves reads and writes. Replace or repair the bad member; do not restore anything.
2. **If quorum is lost but a majority of members still have intact disks,** bring those members back online. A live data directory is always newer than any snapshot.
3. **If quorum is lost and the surviving data directories are gone or untrustworthy,** restore every member from the same most recent known-good snapshot, at the same time. A mix of snapshots, or of restored and unrestored members, produces two clusters that disagree.
4. **Verify before you trust it:** `endpoint status --cluster`, `endpoint hashkv --cluster` (hashes must match), and for Kubernetes, `kubectl get nodes` and `kubectl get pods -A`.
5. **Only then clear any alarms** with `etcdctl alarm disarm` and resume normal traffic.

Skipping step 1 is the mistake that causes outages here: restoring from a snapshot when the cluster needed only one member replaced throws away every write since that snapshot.

## Upgrading etcd

An upgrade is a rolling restart with a new binary, one member at a time, and it is one of the few routine operations that can strand a cluster. etcd supports upgrading one minor version at a time, so a v3.5 cluster goes to v3.6 before v3.7.

Before you start:

- Take and verify a snapshot.
- Check that every member is healthy with `etcdctl endpoint health --cluster`.
- To reach v3.7, first bring every member to v3.6.11 or later.
- Remove every `--experimental-*` flag. v3.6 replaced each one with a non-experimental flag or a `--feature-gates` entry, and v3.7 removed the old names, so a v3.7 member started with one fails to start. The [v3.5 to v3.6 upgrade guide](https://etcd.io/docs/v3.6/upgrades/upgrade_3_6/) maps each old flag to its replacement.

Then replace the binary or image on one member, wait for `endpoint status --cluster` to show it healthy at the new version, and move to the next. On kubeadm, `kubeadm upgrade` does this for the stacked etcd as part of the control plane upgrade.

etcd does not start on a data directory written by a newer minor version, so you cannot roll back by swapping the old binary in. Roll back by restoring the snapshot you took first, or follow the [etcd downgrade guide](https://etcd.io/docs/v3.7/downgrades/).

## When It Breaks

### Every Write Times Out

Symptom: writes hang or fail with `context deadline exceeded`; `endpoint status --cluster` shows no member with `IS LEADER` set to `true`. The cause is almost always lost quorum: too many members down or unable to reach each other.

Check which members are reachable:

```console
$ etcdctl endpoint health --cluster
```

Count the healthy members against the [quorum table](#quorum-in-plain-words). If you are below quorum, go to [Disaster Recovery Order](#disaster-recovery-order). If enough members are up but none is leader, check that the peer port, 2380, is open between them.

### Writes Fail With "database space exceeded"

Symptom: every write fails with `etcdserver: mvcc: database space exceeded`, and `endpoint status` shows `DB SIZE` near the quota. The cluster has raised the `NOSPACE` alarm.

Confirm the alarm:

```console
$ etcdctl alarm list
```

Compact, defragment, then disarm, in that order (see [Defragmentation and the Database Size Alarm](#defragmentation-and-the-database-size-alarm)). If the database refills quickly, find what writes so much; on Kubernetes, a controller stuck updating the same object or a flood of Events is the usual cause.

### Leader Keeps Changing

Symptom: `endpoint status` shows a different leader each time, or member logs show frequent `elected leader` lines and the warning `failed to send out heartbeat on time`.

The usual cause is disk latency. etcd writes every log entry to disk with `fsync` before acknowledging it, and a leader stuck on a slow disk cannot send heartbeats in time, so its followers elect a new one. The etcd documentation asks for a 99th percentile `etcd_disk_wal_fsync_duration_seconds` below 10 ms. Put the data directory on fast local SSD storage that no other heavy workload shares, never on a network filesystem. The second cause is network latency between members; for members in different sites, tune `--heartbeat-interval` to about the round-trip time and `--election-timeout` to at least five times that.

### Members Refuse Each Other's Certificates

Symptom: `x509: certificate signed by unknown authority` or `bad certificate` in peer connections, and members cannot see each other although the network is fine.

Check which CA signed each certificate; peer and client certificates often come from different CAs on purpose (see [TLS Flags](#tls-flags)). A renewal that swapped one CA for the other on some members but not all breaks the cluster quietly. On kubeadm, `sudo kubeadm certs check-expiration` lists the etcd certificates and their expiry.

### Clock Drift Warnings

Symptom: member logs show `prober found high clock drift`.

etcd logs this when a peer's clock differs from the local clock by more than one second. Raft elections use each member's own timers, so drift does not cause elections by itself, but it breaks certificate validity checks and makes logs from different members impossible to line up during an incident. Check time synchronization on every member, as [the Linux and systemd manual](/docs/linux_systemd/) shows with `timedatectl` and `chronyc tracking`.

## Quick Reference

| Task | Command |
| --- | --- |
| Deploy a lab cluster (Compose) | `docker compose up -d` |
| Deploy a lab cluster (manifests) | `kubectl apply -f etcd-statefulset.yaml` |
| Client version | `etcdctl version` |
| Members and URLs | `etcdctl member list -w table` |
| Health of every member | `etcdctl endpoint health --cluster` |
| Leader, size, term, index | `etcdctl endpoint status --cluster -w table` |
| Data consistency across members | `etcdctl endpoint hashkv --cluster -w table` |
| Keys under a prefix | `etcdctl get <prefix> --prefix --keys-only` |
| Current revision | `etcdctl endpoint status -w json \| grep -o '"revision":[0-9]*'` |
| Compact history | `etcdctl compact <revision>` |
| Defragment, one member at a time | `etcdctl defrag --cluster` |
| Active alarms | `etcdctl alarm list` |
| Clear alarms after freeing space | `etcdctl alarm disarm` |
| Take a snapshot | `etcdctl --endpoints=<one-endpoint> snapshot save <file>` |
| Inspect a snapshot | `etcdutl snapshot status <file> -w table` |
| Restore for Kubernetes | `etcdutl snapshot restore <file> --data-dir <new-dir> --bump-revision 1000000000 --mark-compacted` plus membership flags |
| k3s snapshot | `sudo k3s etcd-snapshot save` |
| k3s restore | `sudo k3s server --cluster-reset --cluster-reset-restore-path=<file>` |

| Setting | Value |
| --- | --- |
| Client port | 2379 |
| Peer port | 2380 |
| Quorum | `floor(n/2) + 1` |
| `--quota-backend-bytes` default | 2 GiB; 8 GiB suggested maximum |
| Disk target | p99 WAL `fsync` below 10 ms |
| kubeadm data directory | `/var/lib/etcd` |
| kubeadm certificates | `/etc/kubernetes/pki/etcd/` |
| k3s snapshots | `/var/lib/rancher/k3s/server/db/snapshots` |
| Upgrade path | one minor at a time; v3.6.11 or later before v3.7 |

## Sources

- [https://etcd.io/docs/v3.7/op-guide/recovery/](https://etcd.io/docs/v3.7/op-guide/recovery/) (snapshot save, etcdutl restore, integrity hash, revision bump, restored membership)
- [https://etcd.io/docs/v3.7/op-guide/maintenance/](https://etcd.io/docs/v3.7/op-guide/maintenance/) (compaction, defragmentation, space quota, NOSPACE alarm)
- [https://etcd.io/docs/v3.7/dev-guide/limit/](https://etcd.io/docs/v3.7/dev-guide/limit/) (2 GiB default quota, 8 GiB suggested maximum)
- [https://etcd.io/docs/v3.7/op-guide/security/](https://etcd.io/docs/v3.7/op-guide/security/) (client and peer TLS flags)
- [https://etcd.io/docs/v3.7/faq/](https://etcd.io/docs/v3.7/faq/) (odd cluster sizes, disk latency and leader loss, heartbeat warnings, fsync target)
- [https://etcd.io/docs/v3.7/upgrades/upgrade_3_7/](https://etcd.io/docs/v3.7/upgrades/upgrade_3_7/) (v3.6.11 prerequisite, removed experimental flags, one minor at a time)
- [https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.7.md](https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.7.md) and [CHANGELOG-3.6.md](https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.6.md) (v3.7.4 date, removal of etcdctl snapshot restore and status, peer port no longer serving clients, newer data directories refused)
- [https://github.com/etcd-io/etcd/releases](https://github.com/etcd-io/etcd/releases) (release archives and SHA256SUMS; current v3.5, v3.6 and v3.7 patches)
- [https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/](https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/) (stopping API servers for a restore, kubeadm data directory change, five-member recommendation)
- [https://docs.k3s.io/cli/etcd-snapshot](https://docs.k3s.io/cli/etcd-snapshot) (k3s snapshot schedule and retention, cluster-reset restore steps)
- [CloudPirates etcd chart](https://github.com/CloudPirates-io/helm-charts/tree/main/charts/etcd) (the community Helm chart used in Deploy etcd, its pinned etcd version and OCI location)
- [https://etcd.io/docs/v3.7/install/](https://etcd.io/docs/v3.7/install/) (the official `gcr.io/etcd-development/etcd` container image used in the manifest and Compose examples; tags match the GitHub releases above)

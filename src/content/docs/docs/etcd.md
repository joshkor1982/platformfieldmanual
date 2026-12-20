---
title: "etcd Field Manual"
description: "Run, inspect, compact, back up and restore etcd with etcdctl and etcdutl, standalone or under kubeadm and k3s, and keep quorum through failures."
sidebar:
  label: "etcd"
  order: 12
---

Download the [etcd PDF](/field-manuals/etcd.pdf) for offline use, the [EPUB](/field-manuals/epub/etcd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#etcd-field-manual).

## About This Manual

This manual shows you how to operate and recover a standalone etcd cluster or the etcd that kubeadm and k3s manage. It covers connections, health, membership, storage maintenance, snapshots and upgrades, for the engineer who owns a Kubernetes control plane or a standalone etcd cluster. You need a Linux shell and the TLS basics in [the TLS Certificates manual](/docs/tls_certificates/).

It was written against **etcd v3.7.4**, released 2026-11-18, with notes on the v3.6 line (v3.6.17) and v3.5 line (v3.5.36), which still receive patch releases. kubeadm in Kubernetes v1.37 deploys etcd 3.7.0 by default. Commands and defaults were checked against the etcd v3.7 documentation, the etcd changelogs and the kubeadm and k3s documentation, most recently on 2026-12-12.

The manual does not cover the etcd client API for application developers, or securing the Kubernetes API in front of etcd: [the Kubernetes Security manual](/docs/kubernetes_security/) covers encryption at rest and control plane hardening, and [the Kubernetes manual](/docs/kubernetes/) covers `kubectl`. Where to start:

- If etcd is failing now, start at [Failure Modes and Fixes](#failure-modes-and-fixes).
- To take a backup, go to [Take a Snapshot](#take-a-snapshot).
- Before you restore anything, read [Disaster Recovery Order](#disaster-recovery-order).

## Purpose and Scope

etcd is a distributed, strongly consistent key-value store. By default its key-value reads are linearizable: a read observes every write that completed before the read began, no matter which member answers it, as long as the cluster can serve the request. Clients can ask for serializable reads instead, which are faster but can return stale data from the member that answers. Watch streams have their own, separate guarantees. A cluster has several members, usually three or five, and they replicate every write with the Raft consensus protocol. The members elect one leader. The leader appends each write to its write-ahead log (WAL), a file on disk that records every change before etcd applies it. The write counts as committed only after a majority of members have stored it on disk. The cluster keeps working as long as more than half its members are up. The figure shows one write in a three-member cluster with one member down.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/etcd-light.svg" alt="One write through a three-member etcd cluster. 1: the client, here the Kubernetes API server, sends a put to the leader on the client port, 2379. The leader, member 1, appends the write to its write-ahead log (WAL) on disk. If the client reaches a follower instead, the follower forwards the write to the leader. 2: the leader replicates the write to the followers on the peer port, 2380. 3: member 2 appends it to its own WAL and acknowledges. The leader and member 2 now hold the write on disk, which is 2 of 3 members, a majority, so the leader commits it and applies it to the keyspace as a new revision. 4: the client gets its answer with that revision. Member 3 is slow or down and the write does not wait for it; it catches up from the leader later." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/etcd-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>The leader answers the client as soon as 2 of the 3 members have the write in their WAL. Member 3 can be slow or down without blocking writes, but losing a second member would stop them.</figcaption>
</figure>

etcd does one job. It stores keys and values. It has no query language beyond exact keys, key ranges and prefixes. It keeps a revision history of every change so that clients can watch keys and receive each update. It is not a general-purpose database.

Kubernetes uses etcd as its single source of truth. Every object you create with `kubectl` ends up as a key under `/registry/`, and only the Kubernetes API server talks to etcd directly. If you lose etcd, you lose the cluster's record of every Deployment, Secret and Service. The containers keep running for a while, but nothing in the cluster can change.

The rest of this manual depends on five ideas:

- **Member**: one etcd process with its own data directory. Members talk to each other on the peer port, 2380, and to clients on the client port, 2379.
- **Quorum**: the majority of members needed to elect a leader or commit a write.
- **Keyspace**: the full set of keys and values the cluster stores.
- **Revision**: a cluster-wide counter that goes up by one on every change. Old revisions stay on disk until you compact them, which means telling etcd to drop the history before a given revision.
- **Snapshot**: a point-in-time copy of the whole keyspace, taken from a live member, that `etcdutl` turns back into a new data directory.

## Quorum: How Many Members Must Agree

Quorum decides how many members you run, and it explains why a cluster can be "up" yet refuse every write. A cluster needs more than half its members to agree before it can elect a leader or commit a write. That number is the quorum, `floor(n/2) + 1` for a cluster of `n` members.

| Members | Quorum | Members that can fail and the cluster still works |
| --- | --- | --- |
| 1 | 1 | 0 |
| 3 | 2 | 1 |
| 5 | 3 | 2 |
| 7 | 4 | 3 |

Two rules follow from the table. First, an even-sized cluster gives you nothing over the odd size below it. Four members still tolerate only one failure, the same as three, but every write needs one more vote. Run three members, or five when you must survive two failures; the Kubernetes documentation recommends five for production. Second, once a cluster drops below quorum it cannot elect a leader or accept writes, even when every surviving member is healthy. [Disaster Recovery Order](#disaster-recovery-order) covers that state.

## Install etcdctl and etcdutl

Two command-line tools do almost all the work in this manual. `etcdctl` is a network client: it talks to a running member over the client port, so you use it for health checks, reads, writes, membership changes, compaction, defragmentation and taking snapshots. `etcdutl` works directly on data files with etcd stopped: you use it to inspect and restore snapshots and to defragment an offline data directory. Since etcd v3.6, snapshot restore and snapshot status exist only in `etcdutl`.

Both tools come in the release archive with the `etcd` server binary. Download the archive for your platform from the release page:

```console
$ curl -fLO https://github.com/etcd-io/etcd/releases/download/v3.7.4/etcd-v3.7.4-linux-amd64.tar.gz
```

Download the checksum file published with the release:

```console
$ curl -fLO https://github.com/etcd-io/etcd/releases/download/v3.7.4/SHA256SUMS
```

Check the archive against it. The line for the archive must end in `OK`:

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

Older guides set `ETCDCTL_API=3`. That was required on etcd v3.3 and earlier. Since v3.4 the v3 API is the default, so you do not need to set it, and setting it does no harm.

## Deploy etcd

The rest of this manual needs a running cluster to point `etcdctl` at. If you already run etcd under kubeadm or k3s, skip to [Connect etcdctl to a Cluster](#connect-etcdctl-to-a-cluster). This section builds a standalone lab cluster, the kind an application uses when it stores its own data in etcd rather than through Kubernetes.

The etcd project publishes binaries, container images and a [Kubernetes StatefulSet example](https://etcd.io/docs/v3.7/op-guide/kubernetes/). It publishes no official Helm chart. This section gives you three options: a community Helm chart, a Kubernetes manifest you maintain yourself, and a single-container Docker Compose lab.

### On Kubernetes With Helm

Choose this only when a community chart fits how you already manage the rest of your cluster. It is not the etcd project's own chart. This manual uses [`cloudpirates/etcd`](https://github.com/CloudPirates-io/helm-charts/tree/main/charts/etcd), maintained by CloudPirates, an independent Kubernetes tooling group, not by etcd-io. It is published only as an OCI chart (a chart stored in a container registry), currently at chart version 0.9.2, which installs etcd v3.7.3, one patch behind the v3.7.4 this manual uses. [Charts Offline and OCI Registries](/docs/helm/#charts-offline-and-oci-registries) in the Helm manual covers the `oci://` addresses this chart uses; it needs no `helm repo add`.

Install it into its own namespace:

```console
$ helm install etcd-lab oci://registry-1.docker.io/cloudpirates/etcd --version 0.9.2 -n pfm-etcd --create-namespace
```

Confirm the pods come up:

```console
$ kubectl get pods -n pfm-etcd
```

Check the version it installed before you compare it with examples in this manual that assume v3.7.4:

```console
$ kubectl -n pfm-etcd exec etcd-lab-0 -- etcdctl version
```

### On Kubernetes With Manifests

This manifest runs a three-member cluster with one pod per member, a headless Service so each pod gets a stable DNS name, a pinned image, resource requests, and readiness and liveness probes. Save it as `etcd-statefulset.yaml`:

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
  clusterIP: None                    # <1>
  publishNotReadyAddresses: true     # <2>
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
  podManagementPolicy: Parallel      # <3>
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
        fsGroup: 1000                # <4>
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
            - --initial-cluster=etcd-0=http://etcd-0.etcd.pfm-etcd.svc.cluster.local:2380,etcd-1=http://etcd-1.etcd.pfm-etcd.svc.cluster.local:2380,etcd-2=http://etcd-2.etcd.pfm-etcd.svc.cluster.local:2380  # <5>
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
            httpGet:
              path: /readyz
              port: 2379
            initialDelaySeconds: 5
          livenessProbe:               # <6>
            httpGet:
              path: /livez
              port: 2379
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

- `<1>` A headless Service (no cluster IP) gives each pod a DNS name, `<pod>.etcd.pfm-etcd.svc.cluster.local`, instead of spreading traffic across members the way a normal Service does.
- `<2>` A pod is not ready until its member has joined a quorum, and it cannot join a quorum until its peers can find it by name. `publishNotReadyAddresses` publishes the DNS names of pods that are not ready yet, so the members can find each other during startup.
- `<3>` By default a StatefulSet creates `etcd-1` only after `etcd-0` is ready. `etcd-0` alone has no quorum and never becomes ready, so the default order waits forever. `Parallel` starts all three pods at once.
- `<4>` The etcd image has no dedicated unprivileged user, so the pod sets one, and `fsGroup` makes the mounted volume writable by that user.
- `<5>` StatefulSet pod names are predictable (`etcd-0`, `etcd-1`, `etcd-2`), so you can write out the full peer list instead of discovering it.
- `<6>` The probes ask different questions. `/readyz` reports whether this member can serve traffic, which depends on quorum. `/livez` reports whether the process itself needs a restart. Do not use a quorum-dependent check such as `etcdctl endpoint health` for liveness: when quorum is lost, it fails on every member and the kubelet restarts members that are working. This lab serves both endpoints on the plain-HTTP client port. When the client port requires client certificates, add a metrics listener with `--listen-metrics-urls` and point the probes at it. A liveness failure restarts the container, so give it a longer delay and period than readiness, as in [Deploy a Workload](/docs/kubernetes/#deploy-a-workload) in the Kubernetes manual, and tune both for your storage.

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

A single container is enough for a disposable local lab. It is a one-member cluster with no failure tolerance, so use it only as scratch space. Save this as `compose.yaml`:

```yaml
services:
  etcd:
    image: gcr.io/etcd-development/etcd:v3.7.4
    restart: unless-stopped
    ports:
      - "127.0.0.1:2379:2379"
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

The port mapping publishes the client port on the loopback address only. This etcd speaks plain HTTP with no authentication, so do not publish it on the host's network addresses. `--initial-advertise-peer-urls` and the matching entry in `--initial-cluster` both name the Compose service, `etcd`, not `0.0.0.0`. Otherwise etcd advertises its container's real address and refuses to start, because that address is missing from `--initial-cluster`.

Start it:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Check cluster health the same way as in the manifest example:

```console
$ docker exec $(docker compose ps -q etcd) etcdctl --endpoints=http://127.0.0.1:2379 endpoint health
```

All three options are lab starting points. Add TLS before anything reaches the cluster over a real network ([TLS: Client and Peer Certificates](#tls-client-and-peer-certificates) covers the flags). The single-container Compose form never survives a node failure. Three replicas alone do not survive one either, because the scheduler can place two members on the same node. Before you rely on node-failure tolerance, place the three members on separate nodes, and make sure their storage survives the failures you plan for. Add a required pod anti-affinity rule under the StatefulSet's `template.spec`. It needs three schedulable nodes; with fewer, the extra pods stay `Pending`:

```yaml
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
            - labelSelector:
                matchLabels:
                  app: etcd
              topologyKey: kubernetes.io/hostname
```

## Connect etcdctl to a Cluster

Every command in the rest of this manual needs two things: which members to talk to and, on any real cluster, which certificates to present. You can point `etcdctl` at one member or at several; with a comma-separated list, it fails over between them.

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

Every global `etcdctl` flag also reads from an environment variable. Take the flag name, write it in capitals, turn dashes into underscores and add the prefix `ETCDCTL_`. For example, `--cacert` becomes `ETCDCTL_CACERT`. Set `ETCDCTL_CACERT`, `ETCDCTL_CERT` and `ETCDCTL_KEY` once, and you no longer type the TLS flags from the next section on every command.

## TLS: Client and Peer Certificates

etcd has two separate TLS connections, and each has its own set of flags. Mixing them up is a common cause of certificate failures.

| Connection | Port | Server flags | Client-side flags (etcdctl) |
| --- | --- | --- | --- |
| Client to server | 2379 | `--cert-file`, `--key-file`, `--trusted-ca-file`, `--client-cert-auth` | `--cacert`, `--cert`, `--key` |
| Member to member (peer) | 2380 | `--peer-cert-file`, `--peer-key-file`, `--peer-trusted-ca-file`, `--peer-client-cert-auth` | none; etcdctl never presents a peer certificate |

A certificate's extended key usage field says what the certificate may be used for. A client certificate needs `clientAuth`. A peer certificate needs both `serverAuth` and `clientAuth`, because every member is a server and a client to its peers at the same time.

Query a member over client TLS:

```console
$ etcdctl --endpoints=https://192.0.2.11:2379 --cacert=ca.crt --cert=client.crt --key=client.key endpoint status
```

:::caution
`x509: certificate signed by unknown authority` from etcdctl usually means you gave it the wrong certificate authority (CA) file. The most common case is the peer CA when the server certificate came from a separate client CA, or the reverse. Confirm which CA signed the endpoint's serving certificate before you assume the cluster is broken.
:::

## Check Cluster Health

With a connection in place, four commands tell you what the cluster looks like right now.

List every member, its ID, and its peer and client URLs:

```console
$ etcdctl member list -w table
```

Check the health of every member:

```console
$ etcdctl endpoint health --cluster
```

Check the detailed status of every member: version, database size, whether it is the leader, and its Raft term and index:

```console
$ etcdctl endpoint status --cluster -w table
```

`--cluster` reads the member list from the endpoint you gave and then queries every member. Without it, `endpoint health` and `endpoint status` check only the endpoints you listed. Run `endpoint status --cluster` first in any triage. Exactly one row shows `true` under `IS LEADER`. The `RAFT TERM` counts elections, and the `RAFT INDEX` counts log entries; a member whose term or index lags the rest is behind or cut off from its peers.

Check the keyspace hash, which must match across every healthy member:

```console
$ etcdctl endpoint hashkv --cluster -w table
```

The `HASH REVISION` column shows which revision each hash covers. Under heavy write load the members hash at different revisions, so their hashes can differ without any corruption. To compare the same data on every member, add `--rev=<revision>` with a recent revision that has not been compacted, or repeat the check before you treat a mismatch as corruption.

## Read and Write Keys

The keyspace is flat. A key is a byte string, with no schema and no tables, and callers group related keys under a shared prefix such as `/myapp/config/`. Use these commands for your own test keys and for reading. The note at the end of this section explains why you never write Kubernetes keys this way.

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

Kubernetes keys live under `/registry/`, by resource type and namespace: `/registry/pods/<namespace>/<name>`, `/registry/deployments/<namespace>/<name>`, and so on. The values are binary Protocol Buffers (a compact binary format) prefixed with `k8s`, or ciphertext when encryption at rest is on, so `get` prints mostly unreadable bytes. Read them only as a last resort for debugging. Never write or delete them directly: a change the API server did not make can corrupt the cluster. Use `kubectl` for every change.

## etcd Under kubeadm and k3s

Most engineers meet etcd under a Kubernetes cluster. kubeadm and k3s, two common ways to build one, run etcd differently, and the difference decides how you back it up and restore it.

### kubeadm

A kubeadm cluster runs etcd as a static pod on each control plane node: one etcd member per node, next to the API server it serves. A static pod is a pod the kubelet starts from a manifest file on disk instead of from the API server.

Read the static pod manifest, the file the kubelet watches to keep etcd running:

```console
$ sudo cat /etc/kubernetes/manifests/etcd.yaml
```

The manifest mounts the data directory from the host, `/var/lib/etcd` by default. kubeadm generates the certificates for client and peer TLS under `/etc/kubernetes/pki/etcd/`.

Check the local member's status with the node's own certificates:

```console
$ sudo etcdctl --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key endpoint status -w table
```

When `etcdctl` is not installed on the node, run it inside the etcd pod. The etcd container image includes `etcdctl`, but not every image version includes `etcdutl`, so keep `etcdutl` on the node for restores:

```console
$ kubectl -n kube-system exec etcd-<node-name> -- etcdctl --endpoints=https://127.0.0.1:2379 --cacert=/etc/kubernetes/pki/etcd/ca.crt --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key endpoint status -w table
```

To change how etcd starts, edit `etcd.yaml` and save it. The kubelet notices the change and recreates the static pod. There is no `kubectl apply` for a static pod.

### k3s

k3s is a single-binary Kubernetes distribution. On a single server it stores cluster state in SQLite. When you start the first server with `--cluster-init`, it uses embedded etcd instead, and a high-availability (HA) k3s cluster of three or more servers normally uses embedded etcd. k3s manages that etcd for you. By default it takes scheduled snapshots at 00:00 and 12:00 and keeps five per server.

Take an on-demand snapshot:

```console
$ sudo k3s etcd-snapshot save
```

List the snapshots k3s already has:

```console
$ sudo k3s etcd-snapshot list
```

Snapshots land in `${data-dir}/server/db/snapshots`, where the data directory defaults to `/var/lib/rancher/k3s`.

A k3s node has no separate etcd install to manage, and restore goes through `k3s server`, not through `etcdutl`; see [Restore on k3s](#restore-on-k3s).

Back up the server token in `/var/lib/rancher/k3s/server/token` as part of the snapshot plan. A restore to a replacement host needs the token that was in use when the snapshot was taken, because k3s uses it to decrypt the bootstrap data inside the snapshot. A snapshot plus its token exposes every secret and the cluster CA keys, so keep the token in your secret store, recorded against the snapshot inventory, not in the same place as the snapshot files.

## Add, Remove and Replace Members

When one member's machine dies or must be rebuilt, you replace that member while the rest of the cluster keeps serving. This is a membership change, not a restore: the other members keep all their data, and the new member copies it from them.

Remove the failed member first, then add its replacement. While a dead member is still listed, it counts toward the cluster size. A three-member cluster with one dead member already has no failure tolerance. With one failed voter, adding a fourth voting member that has not started yet raises the quorum to three while only two members can vote. etcd's default strict reconfiguration check rejects this unsafe change. Follow the remove-then-add sequence below; a new member added as a learner does not count toward quorum until you promote it.

On kubeadm, let kubeadm change the membership: `kubeadm reset` on a control plane node removes its etcd member, and `kubeadm join --control-plane` on a new node adds one. Use the `etcdctl` steps below on kubeadm only to remove the member of a node that is gone and cannot run `kubeadm reset`. On k3s, the k3s server process manages membership for you.

Find the failed member's ID in the first column:

```console
$ etcdctl member list -w table
```

:::caution
`member remove` takes a member out of the cluster for good. A removed member cannot rejoin with its old data directory. Check the ID twice; removing a healthy member by mistake reduces your failure tolerance at once.
:::

Remove the failed member:

```console
$ etcdctl member remove <member-id>
```

On the new machine, make sure the data directory is empty or absent. etcd exits on startup if it finds the data directory of a removed member.

Add the new member as a learner. A learner receives the data but does not vote, so a new member that is still catching up does not count toward quorum. etcd supports learners since v3.4:

```console
$ etcdctl member add m3 --peer-urls=https://192.0.2.13:2380 --learner
```

The command prints the new member's ID and the settings it must start with. Keep this output; you need the ID to promote the member:

```text
Member 2be1eb8f84b7f63e added as learner to cluster ef37ad9dc622a7c4

ETCD_NAME="m3"
ETCD_INITIAL_CLUSTER="m1=https://192.0.2.11:2380,m2=https://192.0.2.12:2380,m3=https://192.0.2.13:2380"
ETCD_INITIAL_ADVERTISE_PEER_URLS="https://192.0.2.13:2380"
ETCD_INITIAL_CLUSTER_STATE="existing"
```

Start etcd on the new machine with these four values (as environment variables or as the matching `--name`, `--initial-cluster`, `--initial-advertise-peer-urls` and `--initial-cluster-state` flags), plus its own listen URLs, client advertise URL and TLS flags. `existing` tells etcd to join the running cluster instead of creating a new one.

Watch the new member catch up. Its row shows `true` under `IS LEARNER`, and its `RAFT INDEX` climbs toward the others:

```console
$ etcdctl endpoint status --cluster -w table
```

When the index matches the other members, promote the learner to a voting member:

```console
$ etcdctl member promote <member-id>
```

If the learner is still behind, `promote` fails with `can only promote a learner member which is in sync with leader`. Wait and run it again.

## Free Space: Compaction, Defragmentation and the Size Alarm

Running out of space is the failure that stops a cluster whose members are all healthy. etcd's database file only grows. Compacting old revisions marks space as free inside the file, but the file does not shrink until you defragment it. When the file crosses the space quota, the cluster stops all writes.

### Compaction First

Compaction drops every revision older than the one you name, so etcd stops keeping every version of every key. The Kubernetes API server asks etcd to compact every five minutes by default (`--etcd-compaction-interval`), so on a Kubernetes cluster you compact by hand only while you clear an alarm.

Print the current revision from the status JSON:

```console
$ etcdctl endpoint status -w json | grep -o '"revision":[0-9]*'
```

Compact up to that revision:

```console
$ etcdctl compact <revision>
```

### The Space Quota and the NOSPACE Alarm

The quota is the largest size etcd lets its database file reach. You set it with `--quota-backend-bytes`, and it defaults to 2 GiB. The etcd documentation suggests 8 GiB as the maximum for normal environments, and etcd warns at startup if you configure more. When any member's database crosses the quota, etcd raises a cluster-wide `NOSPACE` alarm, and the cluster accepts only reads and deletes until you clear it.

Check for an active alarm:

```console
$ etcdctl alarm list
```

A triggered alarm reads like this:

```text
memberID:13803658152347727308 alarm:NOSPACE
```

Raising the quota gives you more room but frees nothing. It is a short-term mitigation, not a fix, and it needs a restart of each member with the new `--quota-backend-bytes` value.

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

The recovery order for a `NOSPACE` alarm is: read the current revision, compact to it, defragment each member, then disarm. If you disarm first, the database hits the quota again and etcd raises the alarm again.

## Back Up and Restore With Snapshots

A snapshot is your only way back from losing quorum with damaged disks, from a bad write that replicated to every member, or from a failed upgrade. Take snapshots on a schedule, copy them off the node, and practice the restore before you need it. [The Backup and Recovery manual](/docs/backup_recovery/) covers schedules, retention and restore drills. A restore discards every write since the snapshot, so read [Disaster Recovery Order](#disaster-recovery-order) before you run one.

### Take a Snapshot

Take snapshots with `etcdctl`, against exactly one endpoint:

```console
$ etcdctl --endpoints=https://127.0.0.1:2379 snapshot save /backup/etcd-snapshot.db
```

Check what a snapshot contains before you trust it. The table shows its hash, revision, total keys and size:

```console
$ etcdutl snapshot status /backup/etcd-snapshot.db -w table
```

:::note
etcd v3.6 removed `etcdctl snapshot restore` and `etcdctl snapshot status`; v3.5 still has them but marks them deprecated. Keep both binaries on hand: `etcdctl` to take the snapshot, `etcdutl` to inspect and restore it.
:::

A Kubernetes snapshot holds every Secret in the cluster, encrypted only if encryption at rest was on when each Secret was written. Store it like a root credential.

### Restore a Standalone Cluster

A restore does not start a database in place. It builds a new data directory from the snapshot and gives it a new member ID and cluster ID, so the restored member cannot rejoin the old cluster by accident. Every member restores from the same snapshot file.

Stop etcd on every member first. Then run the restore once per member, each with its own name, data directory and peer URL. On a cluster that serves Kubernetes, add `--bump-revision` and `--mark-compacted`. They move the revision counter forward and end old watches, so controllers that cached a revision newer than the snapshot read the data again instead of acting on stale data. The etcd documentation suggests a bump of 1,000,000,000, which covers a week-old snapshot at under 1,500 writes per second.

Restore member `m1` of a three-member cluster:

```console
$ sudo etcdutl snapshot restore /backup/etcd-snapshot.db --name m1 --data-dir /var/lib/etcd-restored --initial-cluster m1=https://192.0.2.11:2380,m2=https://192.0.2.12:2380,m3=https://192.0.2.13:2380 --initial-cluster-token etcd-restore-1 --initial-advertise-peer-urls https://192.0.2.11:2380 --bump-revision 1000000000 --mark-compacted
```

Repeat on `m2` and `m3` with their own `--name` and `--initial-advertise-peer-urls`. Then start `etcd` on every member against the new data directory before you let any client connect.

A snapshot taken with `etcdctl snapshot save` carries an integrity hash that `etcdutl` checks during restore. A `member/snap/db` file copied out of a stopped member's data directory has no hash and restores only with `--skip-hash-check`. It can also miss writes that were still only in the WAL, so prefer a real snapshot.

### Restore on kubeadm

On kubeadm, the API server must not run while you restore etcd. If it runs, it keeps writing to the old state and caches data the restore removed. On a cluster with several control plane nodes, stop the API server and etcd on every node before you restore any of them.

Stop the API server and etcd by moving their manifests out of the static pod directory. The kubelet scans that directory every 20 seconds by default, so the pods stop within that interval:

```console
$ sudo mv /etc/kubernetes/manifests/kube-apiserver.yaml /etc/kubernetes/manifests/etcd.yaml /root/
```

Confirm that no `kube-apiserver` or `etcd` container is still running on this node. Repeat the check on every control plane node before you restore any of them:

```console
$ sudo crictl ps --name 'kube-apiserver|etcd'
```

Restore into a new directory such as `/var/lib/etcd-restored`, with the command from [Restore a Standalone Cluster](#restore-a-standalone-cluster). Take `--name` and `--initial-advertise-peer-urls` from this node's `/root/etcd.yaml`. Build `--initial-cluster` from the name and peer URL of every control plane node: the `--initial-cluster` value in each node's `etcd.yaml` lists only the members that existed when that node joined, so one file alone can be incomplete.

Edit `/root/etcd.yaml` so the `hostPath` of the `etcd-data` volume points at the new directory, then move it back:

```console
$ sudo mv /root/etcd.yaml /etc/kubernetes/manifests/
```

Wait until `endpoint status --cluster`, run with the node's certificates as in [kubeadm](#kubeadm), shows a leader. Then move the API server manifest back:

```console
$ sudo mv /root/kube-apiserver.yaml /etc/kubernetes/manifests/
```

Restart the kubelet so it holds no state from before the restore:

```console
$ sudo systemctl restart kubelet
```

Restart the kube-scheduler and kube-controller-manager for the same reason. Move each manifest out of `/etc/kubernetes/manifests/`, wait until `sudo crictl ps --name <component>` shows the container has stopped (allow at least the 20-second scan interval), then move the manifest back and confirm a new container starts. Moving a file out and straight back can fall between two kubelet scans and restart nothing. Then set `etcd.local.dataDir` to the new path in the `kubeadm-config` ConfigMap in `kube-system`, so a later `kubeadm upgrade` does not point etcd back at the old directory.

Confirm the nodes are back:

```console
$ kubectl get nodes
```

Confirm the pods are running before you declare the cluster recovered:

```console
$ kubectl get pods -A
```

### Restore on k3s

k3s restores through its own `--cluster-reset` option. It restores the snapshot, resets membership to the current server, and moves the old database aside to `${data-dir}/server/db/etcd-old-<timestamp>/`, so you can recover from a bad restore too.

:::caution
A restore discards every change made after the snapshot. Stop clients outside the cluster that watch or change it, such as CI jobs, before you start.
:::

On every server and agent, stop k3s and the pods it runs:

```console
$ sudo k3s-killall.sh
```

On the one server that holds the snapshot, restore it:

```console
$ sudo k3s server --cluster-reset --cluster-reset-restore-path=/var/lib/rancher/k3s/server/db/snapshots/<snapshot-name>
```

Two settings change this command. If the k3s configuration defines an S3 snapshot target, k3s pulls the snapshot from S3 and expects only the file name; to restore a local file instead, add `--etcd-s3=false` and keep the full path. On a replacement host, the restore needs the server token that was in use when the snapshot was taken: add `--token=<server-token>` or set it in the protected k3s configuration file, and confirm that any token already in that file matches it, or k3s fails to start.

Wait for the log line `Managed etcd cluster membership has been reset, restart without --cluster-reset flag now.`, then start k3s normally on that server:

```console
$ sudo systemctl start k3s
```

:::caution
The next command deletes that server's copy of the cluster state. Back up `/var/lib/rancher/k3s/server/db/` first if you are unsure.
:::

On each other server, remove the old database so the server can rejoin:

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

A restore throws away every write since the snapshot, so it is the last option, not the first. When the cluster is in trouble, work through these steps in order.

1. **Confirm you lost quorum.** Set `ETCDCTL_ENDPOINTS` to every member and run `etcdctl endpoint status -w table`. List the endpoints yourself here: `--cluster` first asks for the member list, which can fail when the cluster has no leader. One unhealthy member in a three- or five-member cluster is not a disaster: the cluster still has quorum and still serves reads and writes. Replace or repair that member as in [Add, Remove and Replace Members](#add-remove-and-replace-members), and do not restore anything.
2. **If quorum is lost but a majority of members still have intact disks,** bring those members back online. A live data directory is always newer than any snapshot.
3. **If quorum is lost and the surviving data directories are gone or untrustworthy,** restore every member from the same most recent known-good snapshot, at the same time. A mix of snapshots, or of restored and unrestored members, produces two clusters that disagree.
4. **Verify before you trust it:** `endpoint status --cluster`, `endpoint hashkv --cluster` (hashes must match), and for Kubernetes, `kubectl get nodes` and `kubectl get pods -A`.
5. **Only then clear any alarms** with `etcdctl alarm disarm` and resume normal traffic.

Skipping step 1 is the mistake that causes outages here. A restore when the cluster needed only one member replaced throws away every write since that snapshot.

## Upgrade etcd

An upgrade replaces the binary or image on one member at a time and restarts it. A mistake here can leave a member that will not start, so prepare before you begin. etcd supports upgrading one minor version at a time, so a v3.5 cluster goes to v3.6 before v3.7.

Before you start:

- Take and verify a snapshot.
- Check that every member is healthy with `etcdctl endpoint health --cluster`.
- To reach v3.7, first bring every member to v3.6.11 or later. The `VERSION` column of `etcdctl endpoint status --cluster -w table` shows each member's version.
- Remove every `--experimental-*` flag. v3.6 replaced each one with a non-experimental flag or a `--feature-gates` entry, and v3.7 removed the old names, so a v3.7 member started with one fails to start. The [v3.5 to v3.6 upgrade guide](https://etcd.io/docs/v3.6/upgrades/upgrade_3_6/) maps each old flag to its replacement.

On kubeadm, find any experimental flags in the etcd manifest:

```console
$ sudo grep -n -- '--experimental' /etc/kubernetes/manifests/etcd.yaml
```

Then replace the binary or image on one member, wait for `endpoint status --cluster` to show it healthy at the new version, and move to the next. On kubeadm, `kubeadm upgrade` does this for the stacked etcd as part of the control plane upgrade.

etcd does not start on a data directory written by a newer minor version, so you cannot roll back by putting the old binary back. Roll back by restoring the snapshot you took first, or follow the [etcd downgrade guide](https://etcd.io/docs/v3.7/downgrades/).

## Failure Modes and Fixes

### Commands Fail With "context deadline exceeded"

Symptom: `etcdctl` commands, or writes from clients, hang and then fail with `context deadline exceeded`.

The causes, most likely first:

1. `etcdctl` cannot reach or authenticate to the member: the wrong port (2380 instead of 2379), `http` instead of `https`, or missing or wrong `--cacert`, `--cert` and `--key`. `etcdctl` usually prints a warning line before the error that names the real cause, such as `connection refused` or `x509: certificate signed by unknown authority`.
2. The cluster lost quorum: too many members are down or cannot reach each other.

Ask every member for its status, with `ETCDCTL_ENDPOINTS` set to every member's client URL:

```console
$ etcdctl endpoint status -w table
```

If no endpoint answers, check both sides. Confirm the URLs and TLS flags as in [Connect etcdctl to a Cluster](#connect-etcdctl-to-a-cluster), then check whether the member processes are running and listening, and read their local logs before you change any configuration ([kubectl Fails Because etcd Is Down](#kubectl-fails-because-etcd-is-down-on-a-kubeadm-node) shows how on kubeadm). If members answer but no row shows `true` under `IS LEADER`, count the members that answered against the [quorum table](#quorum-how-many-members-must-agree). Below quorum, go to [Disaster Recovery Order](#disaster-recovery-order). If enough members answer but none is leader, check that the peer port, 2380, is open between them.

### Writes Fail With "database space exceeded"

Symptom: every write fails with `etcdserver: mvcc: database space exceeded`, and `endpoint status` shows `DB SIZE` near the quota. The cluster has raised the `NOSPACE` alarm.

Confirm the alarm:

```console
$ etcdctl alarm list
```

Compact, defragment, then disarm, in that order (see [Free Space: Compaction, Defragmentation and the Size Alarm](#free-space-compaction-defragmentation-and-the-size-alarm)). If the database fills again quickly, find what writes so much. On Kubernetes, the usual cause is a controller that updates the same object in a loop, or a flood of Events.

### Leader Keeps Changing

Symptom: `endpoint status` shows a different leader each time, or member logs show frequent `elected leader` lines and the warning `failed to send out heartbeat on time`.

The usual cause is disk latency. etcd writes every log entry to disk with `fsync` (the system call that forces data out of memory onto the disk) before it acknowledges the entry. A leader that waits on a slow disk cannot send heartbeats in time, so its followers elect a new leader. The second cause is network latency between members.

Measure the disk with the 99th percentile of WAL `fsync` time. The etcd documentation asks for less than 10 ms. With Prometheus scraping etcd ([the Prometheus manual](/docs/prometheus/) covers scraping), query:

```text
histogram_quantile(0.99, rate(etcd_disk_wal_fsync_duration_seconds_bucket[5m]))
```

Measure the network between members the same way:

```text
histogram_quantile(0.99, rate(etcd_network_peer_round_trip_time_seconds_bucket[5m]))
```

etcd serves these metrics at `/metrics` on its client URL, or on the address in `--listen-metrics-urls` when that flag is set. On kubeadm, find that address in the manifest:

```console
$ sudo grep -n -- '--listen-metrics-urls' /etc/kubernetes/manifests/etcd.yaml
```

If the disk is slow, put the data directory on fast local SSD storage that no other heavy workload shares, never on a network filesystem. If the network is slow, as it often is between members in different sites, set `--heartbeat-interval` to about the round-trip time between members and `--election-timeout` to at least 10 times the round-trip time. Use the same two values on every member.

### Members Refuse Each Other's Certificates

Symptom: `x509: certificate signed by unknown authority` or `bad certificate` in peer connections, and members cannot see each other although the network works.

Check which CA signed each certificate; peer and client certificates often come from different CAs on purpose (see [TLS: Client and Peer Certificates](#tls-client-and-peer-certificates)). A renewal that changed the CA on some members but not all breaks the cluster without an obvious error. On kubeadm, list the etcd certificates and their expiry dates:

```console
$ sudo kubeadm certs check-expiration
```

### A New or Replaced Member Will Not Join

Symptom: after `member add`, the new etcd process exits at startup, or `member list` keeps showing it as `unstarted`.

The causes, most likely first:

1. The data directory is not empty. It holds data from an earlier attempt or from a removed member, and etcd exits with `this member has been permanently removed from the cluster`.
2. The member started with `--initial-cluster-state=new` instead of `existing`, so it tried to create a second cluster.
3. Its `--initial-cluster` does not match the cluster's member list. etcd reports `member count is unequal` or `unmatched member while checking PeerURLs`.

Compare the cluster's view with the new member's flags:

```console
$ etcdctl member list -w table
```

Stop the new member, empty its data directory, and start it again with exactly the `ETCD_*` values that `member add` printed. If you no longer have them, remove the unstarted member and add it again as in [Add, Remove and Replace Members](#add-remove-and-replace-members).

### kubectl Fails Because etcd Is Down on a kubeadm Node

Symptom: `kubectl` fails or hangs, and the API server's logs show `connection refused` to `127.0.0.1:2379`. Without the API server you cannot use `kubectl` to see the etcd pod, so inspect it on the node through the container runtime with `crictl` ([the containerd manual](/docs/containerd/) covers setting it up).

The causes, most likely first: expired certificates (kubeadm certificates are valid for one year by default), a full disk under `/var/lib/etcd`, or a mistake in a hand edit of `etcd.yaml`.

Find the etcd container, including stopped ones:

```console
$ sudo crictl ps -a --name etcd
```

Read its log, using the container ID from the first column:

```console
$ sudo crictl logs <container-id>
```

The last lines name the cause. For expired certificates, run `sudo kubeadm certs check-expiration`, renew with `sudo kubeadm certs renew all`, and restart the control plane static pods so they load the new certificates: move each manifest out of `/etc/kubernetes/manifests/`, wait until its container stops, then move it back, as in [Restore on kubeadm](#restore-on-kubeadm). For a full disk, see [the Linux and systemd manual](/docs/linux_systemd/). For a bad edit, fix `etcd.yaml` and save it; the kubelet restarts the pod.

### Clock Drift Warnings

Symptom: member logs show `prober found high clock drift`.

etcd logs this when a peer's clock differs from the local clock by more than one second. Raft elections use each member's own timers, so drift does not cause elections by itself. It does break certificate validity checks, and it makes logs from different members impossible to line up during an incident. Check time synchronization on every member, as [the Linux and systemd manual](/docs/linux_systemd/) shows with `timedatectl` and `chronyc tracking`.

## Quick Reference

| Task | Command |
| --- | --- |
| Deploy a lab cluster (Compose) | `docker compose up -d` |
| Deploy a lab cluster (manifests) | `kubectl apply -f etcd-statefulset.yaml` |
| Client version | `etcdctl version` |
| Members and URLs | `etcdctl member list -w table` |
| Health of every member | `etcdctl endpoint health --cluster` |
| Leader, size, term, index, version | `etcdctl endpoint status --cluster -w table` |
| Data consistency across members | `etcdctl endpoint hashkv --cluster -w table` |
| Keys under a prefix | `etcdctl get <prefix> --prefix --keys-only` |
| Remove a failed member | `etcdctl member remove <member-id>` |
| Add a replacement as a learner | `etcdctl member add <name> --peer-urls=<peer-url> --learner` |
| Promote a learner | `etcdctl member promote <member-id>` |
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
| etcd container on a kubeadm node | `sudo crictl ps -a --name etcd` |

| Setting | Value |
| --- | --- |
| Client port | 2379 |
| Peer port | 2380 |
| Quorum | `floor(n/2) + 1` |
| `--quota-backend-bytes` default | 2 GiB; 8 GiB suggested maximum |
| Disk target | 99th percentile WAL `fsync` below 10 ms |
| Joining an existing cluster | `--initial-cluster-state=existing` |
| kubeadm data directory | `/var/lib/etcd` |
| kubeadm certificates | `/etc/kubernetes/pki/etcd/` |
| k3s snapshots | `/var/lib/rancher/k3s/server/db/snapshots` |
| Upgrade path | one minor at a time; v3.6.11 or later before v3.7 |

## Sources

- [https://etcd.io/docs/v3.7/op-guide/recovery/](https://etcd.io/docs/v3.7/op-guide/recovery/) (snapshot save, etcdutl restore, integrity hash, revision bump, restored membership)
- [https://etcd.io/docs/v3.7/op-guide/runtime-configuration/](https://etcd.io/docs/v3.7/op-guide/runtime-configuration/) (replacing a failed member, remove before add, member add output, learners and promote, join errors)
- [https://etcd.io/docs/v3.7/op-guide/maintenance/](https://etcd.io/docs/v3.7/op-guide/maintenance/) (compaction, defragmentation, space quota, NOSPACE alarm)
- [https://etcd.io/docs/v3.7/dev-guide/limit/](https://etcd.io/docs/v3.7/dev-guide/limit/) (2 GiB default quota, 8 GiB suggested maximum)
- [https://etcd.io/docs/v3.7/op-guide/security/](https://etcd.io/docs/v3.7/op-guide/security/) (client and peer TLS flags)
- [https://etcd.io/docs/v3.7/faq/](https://etcd.io/docs/v3.7/faq/) (odd cluster sizes, disk latency and leader loss, heartbeat warnings, fsync target)
- [https://etcd.io/docs/v3.7/tuning/](https://etcd.io/docs/v3.7/tuning/) (heartbeat interval near the round-trip time, election timeout at least 10 times the round-trip time, same values on every member)
- [https://etcd.io/docs/v3.7/upgrades/upgrade_3_7/](https://etcd.io/docs/v3.7/upgrades/upgrade_3_7/) (v3.6.11 prerequisite, removed experimental flags, one minor at a time)
- [https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.7.md](https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.7.md) and [CHANGELOG-3.6.md](https://github.com/etcd-io/etcd/blob/main/CHANGELOG/CHANGELOG-3.6.md) (v3.7.4 date, removal of etcdctl snapshot restore and status, peer port no longer serving clients, newer data directories refused)
- [https://github.com/etcd-io/etcd/releases](https://github.com/etcd-io/etcd/releases) (release archives and SHA256SUMS; current v3.5, v3.6 and v3.7 patches)
- [https://etcd.io/docs/v3.7/install/](https://etcd.io/docs/v3.7/install/) (the official `gcr.io/etcd-development/etcd` container image used in the manifest and Compose examples; tags match the GitHub releases above)
- [https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/](https://kubernetes.io/docs/tasks/administer-cluster/configure-upgrade-etcd/) (stopping API servers for a restore, kubeadm data directory change, restarting components, five-member recommendation)
- [https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/) (OrderedReady waits for each pod to be ready; Parallel starts all pods at once)
- [https://kubernetes.io/docs/reference/kubernetes-api/service-resources/service-v1/](https://kubernetes.io/docs/reference/kubernetes-api/service-resources/service-v1/) (`publishNotReadyAddresses` for StatefulSet peer discovery)
- [https://docs.k3s.io/cli/etcd-snapshot](https://docs.k3s.io/cli/etcd-snapshot) (k3s snapshot schedule and retention, cluster-reset restore steps, server token for restores to new hosts, `--etcd-s3=false` for local files)
- [https://etcd.io/docs/v3.7/learning/api_guarantees/](https://etcd.io/docs/v3.7/learning/api_guarantees/) (linearizable default reads, serializable reads, watch guarantees)
- [https://etcd.io/docs/v3.7/op-guide/monitoring/](https://etcd.io/docs/v3.7/op-guide/monitoring/) (`/livez` and `/readyz` health endpoints, metrics listener)
- [https://etcd.io/docs/v3.7/op-guide/kubernetes/](https://etcd.io/docs/v3.7/op-guide/kubernetes/) (the project's StatefulSet example, pod anti-affinity by hostname)
- [https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/) (static pod restart by moving manifests, 20-second kubelet file check interval)
- [CloudPirates etcd chart](https://github.com/CloudPirates-io/helm-charts/tree/main/charts/etcd) (the community Helm chart used in Deploy etcd, its pinned etcd version and OCI location)

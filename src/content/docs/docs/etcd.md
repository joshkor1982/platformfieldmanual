---
title: "etcd Field Manual"
description: "etcdctl fluency, the Kubernetes data store, snapshot recovery, and quorum math under pressure."
sidebar:
  label: "etcd"
  order: 50
---

## About This Manual

etcd is a distributed, strongly consistent key-value store. A cluster of an odd number of members replicates every write with the Raft consensus protocol, so any member can answer a read and the cluster keeps working as long as more than half its members are up. Kubernetes uses it as the single source of truth for cluster state: every object you create with `kubectl` ends up as a key in etcd.

This manual was written against **etcd v3.7.4**, the current stable release as of 2026-12-09, with notes on the still-supported v3.6 and v3.5 lines where behavior differs. Commands were checked against the official etcd documentation and the etcd GitHub repository on 2026-12-09. Sample output appears only where it is deterministic. Placeholders sit in angle brackets.

Print the client version and, against a live endpoint, the server version:

```console
$ etcdctl version
$ etcdctl --endpoints=<endpoint> endpoint status
```

`ETCDCTL_API=3` was required on etcd v3.3 and earlier. Since v3.4 the v3 API is the default, so you will not need to set it against a current cluster; older tutorials that still export it are harmless but unnecessary.

## etcd in Two Sentences

etcd stores arbitrary keys and values, replicates every write to a quorum of its members before acknowledging it, and lets any client read the result from any member with the same consistency guarantee a single database would give you. It does one job: it is not a general-purpose database, it has no query language beyond key ranges and prefixes, and almost everything that talks to it (Kubernetes included) treats it as a fact store, not an application database.

## Connecting to a Cluster

Point etcdctl at one or more members. A comma-separated list lets it fail over between them.

```console
$ export ETCDCTL_ENDPOINTS=https://10.0.0.1:2379,https://10.0.0.2:2379,https://10.0.0.3:2379
```

Or pass endpoints per command:

```console
$ etcdctl --endpoints=https://10.0.0.1:2379 member list
```

:::note
`ETCDCTL_ENDPOINTS` and `--endpoints` take the **client** URLs (port 2379 by default), never the peer URLs (port 2380). Peer URLs are for members talking to each other, not for clients.
:::

## Reading a Cluster

Three commands answer "what does this cluster look like right now."

List every member, its ID, and its peer and client URLs:

```console
$ etcdctl member list -w table
```

Check the health of every endpoint:

```console
$ etcdctl endpoint health --cluster
```

Check the detailed status of every endpoint: version, database size, whether it is the leader, Raft term and index:

```console
$ etcdctl endpoint status --cluster -w table
```

`--cluster` discovers every member from the one endpoint you gave it and queries all of them; without it, `endpoint health` and `endpoint status` only check the endpoints you listed on the command line. Run `endpoint status` with `--cluster` first on any triage: the `IS LEADER` column tells you which member to trust for the freshest read, and a member reporting a different `RAFT TERM` than the rest is behind or partitioned.

Check the keyspace hash, which must match across every healthy member:

```console
$ etcdctl endpoint hashkv --cluster -w table
```

## Get and Put With Prefixes

A key is a byte string. There is no schema and no table; everything is a flat keyspace, and prefixes are how callers group related keys.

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

Delete everything under a prefix:

```console
$ etcdctl del /myapp/config/ --prefix
```

:::caution
`del --prefix` is irreversible and has no confirmation prompt. Run the equivalent `get --prefix` first and read what you are about to remove.
:::

Watch a prefix for changes as they happen:

```console
$ etcdctl watch /myapp/config/ --prefix
```

Kubernetes keys live under `/registry/`, by object type and namespace: `/registry/pods/<namespace>/<name>`, `/registry/deployments/<namespace>/<name>`, and so on. Reading them directly is a last resort for debugging; writing to them directly is how clusters get corrupted. Use `kubectl` or the API server for anything but a read.

## Quorum, In Plain Words

A cluster needs more than half its members voting the same way to agree on anything: to elect a leader, or to commit a write. That number is the quorum, and it is `floor(n/2) + 1` for a cluster of `n` members.

| Members | Quorum | Members that can fail and the cluster still works |
| --- | --- | --- |
| 1 | 1 | 0 |
| 3 | 2 | 1 |
| 5 | 3 | 2 |
| 7 | 4 | 3 |

Two consequences follow directly from that table. First, an even-sized cluster buys you nothing over the odd size below it: a 4-member cluster still only tolerates 1 failure, the same as a 3-member cluster, but needs one more vote every time and one more member to run. Always run an odd number. Second, once a cluster drops below quorum it cannot elect a leader and cannot accept writes, even if every surviving member is perfectly healthy; this is the state that [Disaster Recovery Order](#disaster-recovery-order) below exists for.

## The Kubernetes Angle

### kubeadm

A kubeadm cluster runs etcd as a static pod on each control plane node, one etcd member per node, stacked with the API server it serves.

The static pod manifest, the thing the kubelet watches to keep etcd running:

```console
$ cat /etc/kubernetes/manifests/etcd.yaml
```

The data directory it mounts, by default:

```
/var/lib/etcd
```

The certificates it uses for peer and client TLS, generated by kubeadm at cluster creation:

```
/etc/kubernetes/pki/etcd/
```

Run etcdctl against a kubeadm member's own etcd, using its certs:

```console
$ etcdctl --endpoints=https://127.0.0.1:2379 \
    --cacert=/etc/kubernetes/pki/etcd/ca.crt \
    --cert=/etc/kubernetes/pki/etcd/server.crt \
    --key=/etc/kubernetes/pki/etcd/server.key \
    endpoint status -w table
```

Editing `etcd.yaml` and saving it is enough to change how etcd starts: the kubelet notices the file change and recreates the static pod. There is no `kubectl apply` for a static pod.

### k3s

k3s can run SQLite (the default for a single server) or embedded etcd, chosen with `--cluster-init` at install time. Embedded etcd is what you get on a k3s HA cluster of three or more servers.

Take an on-demand snapshot:

```console
$ k3s etcd-snapshot save
```

List the snapshots k3s already has:

```console
$ k3s etcd-snapshot list
```

Snapshots land under the data directory by default:

```
${data-dir}/server/db/snapshots
```

k3s wraps etcd entirely: there is no separate etcdctl install to manage on a k3s node, and restore goes through `k3s server`, not through etcdctl or etcdutl. See [Snapshot Save and Restore, Step by Step](#snapshot-save-and-restore-step-by-step) below.

## TLS Flags

etcd has two independent TLS boundaries, and mixing up which flags belong to which is the most common certificate failure you will see.

| Boundary | Port | Server flags | Client-side flags (etcdctl) |
| --- | --- | --- | --- |
| Client to server | 2379 | `--cert-file`, `--key-file`, `--trusted-ca-file`, `--client-cert-auth` | `--cacert`, `--cert`, `--key` |
| Member to member (peer) | 2380 | `--peer-cert-file`, `--peer-key-file`, `--peer-trusted-ca-file`, `--peer-client-cert-auth` | none; etcdctl never presents a peer certificate |

A client certificate needs the `clientAuth` extended key usage. A peer certificate needs both `serverAuth` and `clientAuth`, because every member is simultaneously a server and a client to its peers.

Call out to a cluster with client TLS:

```console
$ etcdctl --endpoints=https://10.0.0.1:2379 \
    --cacert=ca.crt --cert=client.crt --key=client.key \
    endpoint status
```

:::caution
`x509: certificate signed by unknown authority` from etcdctl almost always means you handed it the wrong CA bundle, most often the peer CA when the server was issued from a separate client CA, or vice versa. Confirm which CA signed the endpoint's serving certificate before you assume the cluster itself is broken.
:::

## Defragmentation and the Database Size Alarm

etcd's on-disk database file only grows; deleting and compacting old key revisions marks space as reusable inside the file, but the file itself does not shrink until you defragment it.

### Compaction First

Compaction removes old revisions of keys so etcd stops keeping every version of everything forever. Get the current revision from any member:

```console
$ etcdctl endpoint status --write-out="json" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["Status"]["header"]["revision"])'
```

Compact up to that revision:

```console
$ etcdctl compact <revision>
```

### The Space Quota and the NOSPACE Alarm

The database has a quota, `--quota-backend-bytes`, defaulting to 2 GiB; 8 GiB is the suggested practical maximum before write latency degrades. Cross the quota and etcd raises a cluster-wide `NOSPACE` alarm that puts every member into a read-and-delete-only mode: writes fail everywhere until you clear it.

Check for an active alarm:

```console
$ etcdctl alarm list
```

A triggered alarm reads like this:

```
memberID:13803658152347727308 alarm:NOSPACE
```

Clear it, after you have freed space (compact, then defragment below):

```console
$ etcdctl alarm disarm
```

Raising the quota buys headroom without freeing anything; it is a mitigation, not a fix, and still requires a restart of the member with the new `--quota-backend-bytes` value.

### Defragmenting

Defragment one member:

```console
$ etcdctl defrag --endpoints=https://10.0.0.1:2379
```

Defragment every member in the cluster, one at a time:

```console
$ etcdctl defrag --cluster
```

Defragment an offline data directory, with etcd stopped, using etcdutl:

```console
$ etcdutl defrag --data-dir /var/lib/etcd
```

:::caution
Defragmenting a live member blocks that member from serving reads or writes while it rebuilds its storage file. The operation runs locally and is not replicated: defragment members one at a time, never all at once, so the rest of the cluster keeps serving traffic.
:::

The recovery order for a NOSPACE alarm: get the current revision, compact to it, defragment the member that tripped the alarm, then disarm. Disarming before you compact and defragment just lets the database grow back to the quota and re-trip the alarm.

## Snapshot Save and Restore, Step by Step

### Taking a Snapshot

Snapshots are taken with etcdctl, against exactly one endpoint:

```console
$ etcdctl --endpoints=https://127.0.0.1:2379 snapshot save /backup/etcd-snapshot.db
```

Check what a snapshot contains before you trust it, using etcdutl:

```console
$ etcdutl snapshot status /backup/etcd-snapshot.db -w table
```

:::note
Since etcd v3.6, restore moved out of etcdctl entirely. `etcdctl snapshot restore` and `etcdctl snapshot status` now print a notice pointing you at etcdutl. Keep both binaries on hand: etcdctl to take the snapshot, etcdutl to inspect and restore it.
:::

### Restoring (Generic etcd)

Restoring does not start a database in place; it builds a brand new data directory from the snapshot's contents, with a new member and cluster identity. Run this once per member, giving each its own name, data directory, and peer URL:

```console
$ etcdutl snapshot restore /backup/etcd-snapshot.db \
    --name m1 \
    --data-dir /var/lib/etcd-restored \
    --initial-cluster m1=https://10.0.0.1:2380,m2=https://10.0.0.2:2380,m3=https://10.0.0.3:2380 \
    --initial-cluster-token etcd-restore-1 \
    --initial-advertise-peer-urls https://10.0.0.1:2380
```

Then point `etcd` at the new data directory and start it, on every member, before you let anything connect.

Restoring a snapshot that came from `etcdctl snapshot save` carries an integrity hash that etcdutl checks automatically. Restoring a raw copy of a data directory's database file instead (never do this on a live member) has no such hash, and needs:

```console
$ etcdutl snapshot restore /backup/etcd-snapshot.db --data-dir /var/lib/etcd-restored --skip-hash-check
```

For a Kubernetes cluster, bump the revision forward past where it was, so client caches (informers) that remember a higher revision than the restored database do not get confused:

```console
$ etcdutl snapshot restore /backup/etcd-snapshot.db \
    --data-dir /var/lib/etcd-restored \
    --bump-revision 1000000000 --mark-compacted
```

### Restoring on kubeadm

1. Stop the kubelet, or move `etcd.yaml` out of the static pod manifest directory, so the running etcd container stops.
2. Run `etcdutl snapshot restore` as above, with a fresh data directory such as `/var/lib/etcd-restored`.
3. Edit `/etc/kubernetes/manifests/etcd.yaml` so the `hostPath` for the etcd data volume points at the new data directory.
4. Move `etcd.yaml` back into the manifest directory, or restart the kubelet. The kubelet recreates the static pod against the restored data.
5. Confirm with `etcdctl endpoint status` and `kubectl get nodes` before declaring it recovered.

### Restoring on k3s

k3s restores through the `k3s server` command, not through etcdctl or etcdutl directly.

```console
$ systemctl stop k3s
$ k3s server --cluster-reset --cluster-reset-restore-path=/backup/etcd-snapshot.db
```

The log tells you when the reset finished and it is safe to start k3s normally again. k3s moves the old data directory aside to `${data-dir}/server/db/etcd-old/` rather than deleting it, so a bad restore is itself recoverable.

## Disaster Recovery Order

Work through these in order; do not skip ahead to a restore while an easier fix is still on the table.

1. **Confirm you actually lost quorum.** Run `etcdctl endpoint status --cluster -w table` or `etcdctl endpoint health --cluster`. A single unhealthy member in an odd-sized cluster larger than 1 is not a disaster: the cluster still has quorum and is still serving reads and writes. Replace or repair the bad member; do not restore anything.
2. **If quorum is lost but a majority of members still have intact disks,** your fastest path back is usually bringing those members back online, not restoring from a snapshot: a snapshot is always older than a live, intact data directory.
3. **If quorum is lost and the surviving data directories are gone or untrustworthy,** restore from the most recent known-good snapshot, onto every member, from the same snapshot file, at the same time. Mixed snapshots or a mix of restored and non-restored members produces two clusters that disagree with each other.
4. **After any restore, verify before you trust it:** `endpoint status --cluster`, `endpoint hashkv --cluster` (hashes must match across members), and for Kubernetes, `kubectl get nodes` and `kubectl get pods -A` to confirm the API server sees a coherent world.
5. **Only then clear any alarms** (`etcdctl alarm disarm`) and resume normal traffic.

The thing that actually causes outages here is skipping step 1: restoring from a snapshot when the cluster only needed a bad member replaced throws away every write made since that snapshot.

## When It Breaks

### Quorum Lost

Symptom: every write times out; `endpoint status` shows no member reporting `IS LEADER: true`.

Check which members are actually reachable:

```console
$ etcdctl endpoint health --cluster
```

Count the healthy members against the quorum table above. If you are below quorum, go to [Disaster Recovery Order](#disaster-recovery-order).

### NOSPACE Alarm

Symptom: every write fails with `etcdserver: mvcc: database space exceeded`; `endpoint status` shows `DB SIZE` near the quota.

```console
$ etcdctl alarm list
```

Compact, defragment, then disarm, in that order (see [Defragmentation and the Database Size Alarm](#defragmentation-and-the-database-size-alarm)).

### Member Flapping or Losing Leadership Repeatedly

Symptom: `endpoint status` shows a different leader every time you check, or a member's log shows frequent `lost leader` or `elected leader` lines.

The usual cause is disk latency: etcd must fsync every write to disk before it acknowledges it, and slow or contended disks make a healthy member look unreachable to its peers. Check for slow fsync warnings in the member's own log, and confirm the data directory sits on fast, dedicated storage, not a network filesystem or a disk shared with heavy unrelated I/O.

### Certificate Errors Between Members

Symptom: `x509: certificate signed by unknown authority` in a peer connection, or members refuse to see each other despite the network being fine.

Confirm which CA signed which certificate; peer certs and client certs are frequently issued from different CAs on purpose (see [TLS Flags](#tls-flags)), and a renewal that swaps one CA for the other without updating every member breaks the cluster quietly.

### Clock Skew

Symptom: elections happen far more often than expected, with no corresponding network or disk problem.

Raft's timing assumptions depend on members' clocks staying close together. Check NTP or chrony status on every member; a member whose clock has drifted looks like a slow or partitioned peer to the rest of the cluster.

## Sources

- [https://etcd.io/docs/v3.7/op-guide/recovery/](https://etcd.io/docs/v3.7/op-guide/recovery/) (disaster recovery, snapshot save/restore)
- [https://etcd.io/docs/v3.7/op-guide/maintenance/](https://etcd.io/docs/v3.7/op-guide/maintenance/) (defragmentation, space quota, alarms, compaction)
- [https://etcd.io/docs/v3.7/op-guide/security/](https://etcd.io/docs/v3.7/op-guide/security/) (client and peer TLS model)
- [https://etcd.io/docs/v3.7/tutorials/how-to-check-cluster-status/](https://etcd.io/docs/v3.7/tutorials/how-to-check-cluster-status/) (member list, endpoint status, endpoint health)
- [https://github.com/etcd-io/etcd/releases](https://github.com/etcd-io/etcd/releases) (current stable release)
- [https://kubernetes.io/docs/reference/setup-tools/kubeadm/generated/kubeadm_init_phase_etcd_local/](https://kubernetes.io/docs/reference/setup-tools/kubeadm/generated/kubeadm_init_phase_etcd_local/) (kubeadm etcd static pod)
- [https://docs.k3s.io/cli/etcd-snapshot](https://docs.k3s.io/cli/etcd-snapshot) (k3s embedded etcd snapshot save/restore)

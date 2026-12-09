---
title: Pub/Sub on Kubernetes
description: "Running brokers on Kubernetes or not: operators per system, the external-listener problem on bare metal, scaling consumers with KEDA, and when systemd and Quadlet are the better answer."
sidebar:
  order: 7
  badge: { text: 'solid', variant: 'success' }
---

Brokers are stateful, network-identity-sensitive services, which is exactly the class of
workload Kubernetes handles least gracefully by default. They run well on Kubernetes **with
an operator, stable storage, and a deliberate plan for how clients outside the cluster reach
each broker**. Without those three, you have moved a working broker onto a platform that will
reschedule it, renumber it, and hide it behind a NAT.

## Operators per system

Use the operator. Hand-written StatefulSets for a clustered broker reimplement, badly, the
rolling-upgrade, rebalancing, and certificate logic the operator already has.

| System | Operator or chart | What it manages | Notes |
|---|---|---|---|
| Kafka | **Strimzi** (CNCF, 1.3 current) | `Kafka`, `KafkaNodePool`, `KafkaTopic`, `KafkaUser`, Connect, MirrorMaker 2 | KRaft only; the API is `kafka.strimzi.io/v1` in the 1.x line. The reference operator. |
| Redpanda | Redpanda Operator / Helm chart | Clusters, topics, users | Lighter footprint than Kafka on the same nodes. |
| NATS | Official Helm chart plus **NACK** (JetStream controller) | Server StatefulSet via Helm; `Stream`, `Consumer`, `KeyValue` resources via NACK | The chart handles clustering and leaf nodes; NACK makes streams declarative. |
| RabbitMQ | **Cluster Operator** plus **Messaging Topology Operator** | `RabbitmqCluster`; queues, exchanges, bindings, users, policies | Use quorum queues. |
| MQTT | **EMQX Operator** for EMQX; plain Deployment for Mosquitto | EMQX clusters | Mosquitto is a single process with a PVC; no operator needed. |
| Pulsar | Apache Pulsar Helm chart | Brokers, BookKeeper, metadata store, proxy | Three stateful tiers; budget the nodes and the people. |
| Zenoh | No official operator; Deployment or StatefulSet with a config map | Routers | Usually better placed outside the cluster; see below. |
| Redis Streams | Your existing Redis operator or chart | Redis | Treat persistence settings as part of the stream's durability. |

Whatever the system: pin chart and image versions by digest in an air gap, set
`PodDisruptionBudgets` so a node drain never takes quorum, use local or replicated storage you
have tested a node loss with, and spread replicas with topology spread constraints.

## The external-listener problem

Inside the cluster, clients reach brokers by Service DNS and everything works. The pain starts
when producers live **outside** the cluster: edge nodes on a mesh, sensors on a site LAN, a
partner network. Two shapes of problem:

1. **Partitioned brokers advertise per-broker addresses.** Kafka (and Redpanda) clients
   bootstrap from one address, receive metadata listing each broker's advertised address, and
   then connect to the broker that owns each partition. Every broker needs an address the
   client can reach. A single LoadBalancer in front of the cluster is not enough.
2. **Bare metal has no cloud load balancer.** A `Service` of type `LoadBalancer` stays pending
   forever unless something implements it.

The options, in the order to try them:

- **MetalLB (or kube-vip) plus per-broker LoadBalancer Services.** MetalLB hands out addresses
  from a pool on the site LAN (L2 mode) or announces them over BGP. Strimzi's
  `type: loadbalancer` listener creates one Service per broker plus a bootstrap Service. This
  is the cleanest bare-metal answer; see
  [A k3s Cluster with MetalLB](/tutorials/k3s-cluster-metallb/) for the pool setup.
- **NodePort listeners.** Strimzi's `type: nodeport` advertises each broker as a node address
  plus a port. Works without MetalLB, but the advertised address is the node the broker pod
  runs on; when the pod moves, clients follow the metadata, and your firewall rules must allow
  every node and port. Pin addresses with the listener's per-broker `advertisedHost`
  overrides when the node's default address is not the one clients can reach (a mesh address,
  for example).
- **Ingress with TLS passthrough** (Strimzi `type: ingress`) when you already run an ingress
  controller that supports SNI passthrough. Adds a hop and a dependency.
- **Single-address protocols are easier.** MQTT, NATS, RabbitMQ, and Zenoh clients talk to any
  node and the cluster routes internally, so one LoadBalancer Service is enough. Only the
  partitioned logs need per-broker addressing.

:::caution[The symptom]
"The client connects, then every produce times out" is almost always an advertised address the
client cannot reach. Check what the broker advertises before you check anything else. On a
mesh, the reachable address is the overlay address, not the pod or node LAN address.
:::

## Scaling consumers with KEDA

The Horizontal Pod Autoscaler scales on CPU and memory, which are the wrong signals for a
consumer. A consumer falling behind is idle on CPU while lag grows. **KEDA** (2.21 current)
scales on the backlog itself: Kafka consumer group lag, NATS JetStream consumer pending,
RabbitMQ queue length, Redis Streams pending entries, and Pulsar backlog, among others.

A Kafka-lag ScaledObject:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: track-archiver
spec:
  scaleTargetRef:
    name: track-archiver
  minReplicaCount: 1
  maxReplicaCount: 6
  triggers:
    - type: kafka
      metadata:
        bootstrapServers: field-kafka-bootstrap.messaging.svc:9092
        consumerGroup: archive
        topic: site-a.tracks
        lagThreshold: "500"
```

Rules that keep it sane:

- **Partitions cap useful replicas.** On a six-partition topic, a seventh consumer is idle.
  KEDA's Kafka scaler stops at the partition count unless you set `allowIdleConsumers`. Do not.
- **Scaling triggers rebalances.** Each scale event rebalances the consumer group. Set a
  scale-down stabilization window (`advanced.horizontalPodAutoscalerConfig.behavior`) and a
  modest `maxReplicaCount`, or the autoscaler and the rebalance protocol will
  oscillate.
- **Scale to zero only for batch work.** For a live stream, `minReplicaCount: 1` avoids a
  cold-start delay on the first message after a quiet period.
- **Use `TriggerAuthentication`** for broker credentials; never inline them in the
  ScaledObject.

## Do not put it on Kubernetes when

:::danger[The explicit list]
- **The site is a single node.** Kubernetes schedules across machines; with one machine there
  is nothing to schedule, and you pay the control plane's memory, certificates, and datastore
  for no failover. See [The Single-Node Edge Box](/blog/single-node-edge-without-kubernetes/).
- **The hardware is constrained.** A small board running a broker and a capture process has
  no headroom for a control plane, a CNI, and an ingress controller. Mosquitto or a Zenoh
  router needs a few megabytes; the platform under it should not need hundreds.
- **The site is disconnected for long periods.** Expiring cluster certificates, image pulls,
  and operator reconciliation all assume someone is watching. A broker under systemd with a
  local config file keeps running for a year without anyone.
- **The path is latency-critical.** Overlay networking, kube-proxy or eBPF service routing,
  and pod rescheduling add jitter and the occasional multi-second gap. A sensor-to-fusion path
  measured in milliseconds belongs on host networking, on a fixed node, or off the cluster.
- **The broker is the bridge between networks.** A message router that straddles a site LAN
  and a mesh needs stable interfaces and addresses on both. Host networking on a pinned pod
  works, but at that point it is a systemd service wearing a pod.
:::

## The systemd and Quadlet alternative

For a single node, run the broker as a Podman container under systemd with Quadlet. You keep
image-based delivery and pinned versions, and the init system owns boot order, restarts, and
logs. The full walkthrough is in
[Containers as Systemd Services](/tutorials/podman-quadlet-services/).

Create `/etc/containers/systemd/nats.container`:

```ini
[Unit]
Description=NATS server with JetStream
After=network-online.target
Wants=network-online.target

[Container]
Image=docker.io/library/nats:2.15.2
Exec=-c /etc/nats/nats.conf
Volume=/etc/nats:/etc/nats:ro,Z
Volume=/var/lib/nats:/var/lib/nats:Z
Network=host

[Service]
Restart=always
TimeoutStartSec=120

[Install]
WantedBy=multi-user.target
```

Generate the unit:

```sh
sudo systemctl daemon-reload
```

Start it:

```sh
sudo systemctl start nats.service
```

Prove the restart policy the rude way, by killing the container's main process:

```sh
sudo podman kill --signal KILL systemd-nats
```

Then confirm it came back:

```sh
sudo systemctl status nats.service
```

`Network=host` is deliberate for a broker on an edge node: it binds to the site LAN and the
mesh interface directly, with no NAT between the broker and the addresses it advertises. The
same pattern works for Mosquitto (`eclipse-mosquitto:2.1.2-alpine`) and Zenoh
(`eclipse/zenoh:1.10.2`).

## The split that works

Edge nodes run brokers under systemd and Quadlet. The regional hub, where there are several
nodes, power, and staff, runs the heavy log (Kafka via Strimzi, or NATS via its chart) on
Kubernetes with MetalLB, and consumers scale with KEDA. Bridges (MQTT bridges, NATS leaf nodes,
Zenoh router links) carry data from one world to the other.

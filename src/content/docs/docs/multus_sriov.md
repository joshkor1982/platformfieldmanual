---
title: "Multus and SR-IOV Field Manual"
description: "Give a Kubernetes pod a second network interface on a physical VLAN with Multus, or a hardware slice of a network card with SR-IOV, on RKE2, K3s or any cluster, and find the fault when the interface does not appear."
sidebar:
  label: "Multus and SR-IOV"
  order: 36
---

Download the [Multus and SR-IOV PDF](/field-manuals/multus_sriov.pdf) for offline use, the [EPUB](/field-manuals/epub/multus_sriov.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#multus-and-sr-iov-field-manual).

## About This Manual

This manual shows how to give a Kubernetes pod more than one network interface with Multus, and how to give a pod its own hardware slice of a network card with SR-IOV, then how to secure, upgrade and troubleshoot both. It leaves out the primary cluster network, which [the Cilium manual](/docs/cilium/) covers; switch configuration, which [the Network Switches manual](/docs/network_switches/) covers; and firmware settings, which [the Servers and Out-of-Band Management manual](/docs/servers_oob/) covers. Read [the Networking manual](/docs/networking/) and [the Kubernetes manual](/docs/kubernetes/) first. Start with [Decide Whether a Pod Needs a Second Interface](#decide-whether-a-pod-needs-a-second-interface), install with [Deploy Multus and SR-IOV](#deploy-multus-and-sr-iov), or go to [Failure Modes and Fixes](#failure-modes-and-fixes) if a pod is stuck or an interface is missing.

It was written against **Multus CNI 4.3.2** (released 2026-11-05), the **CNI reference plugins 1.10.0** (2026-11-09), **Whereabouts 0.9.4** (2026-06-03) and the **SR-IOV Network Operator 1.7.0** (2026-11-26), which installs the SR-IOV device plugin 3.11.0 and SR-IOV CNI 2.10.0. The RKE2 parts use **RKE2 v1.37.3+rke2r1** (2026-12-02), which ships the `rke2-multus` chart 4.3.208; the K3s example uses `rke2-multus` and `rke2-multus-crd` 4.3.214 (2026-12-10). The CNI specification is at version 1.1.0. CNI is a CNCF incubating project; Multus, Whereabouts and the SR-IOV components come from the Kubernetes Network Plumbing Working Group (NPWG) and are not CNCF projects. Every version, flag, chart value and command was checked against the official documentation and release pages on 2026-12-12. The `$` is the shell prompt; do not type it.

## Purpose and Scope

By default, every Kubernetes pod has exactly one network interface, `eth0`, plus loopback. The cluster's network plugin creates it and connects it to the cluster network, the network that carries pod-to-pod traffic and Services. That plugin follows the CNI (Container Network Interface) specification: a contract in which the container runtime runs a plugin program and passes it a JSON configuration from `/etc/cni/net.d/` on the node. The plugin that creates `eth0` is the primary CNI, for example Cilium, Calico, Canal or Flannel.

Some workloads need a second interface that does not go through the cluster network. A radar feed arrives on VLAN 100, a storage array sits on VLAN 200, or an old controller only talks to devices on its own Ethernet segment. Multus solves this. Multus is a CNI meta-plugin: a plugin that does not build networks itself, but calls other CNI plugins. It calls the primary CNI for `eth0` as before, then calls one more plugin for each extra network the pod asks for.

Here is a concrete example. A pod named `track-reader` has two interfaces:

| Interface | Network | Address | Created By |
| --- | --- | --- | --- |
| `eth0` | Cluster network | `10.244.1.5` | The primary CNI, as in every pod |
| `net1` | Sensor network on VLAN 100 | `198.51.100.101` | Multus, which calls the macvlan plugin |

The pod reaches other pods and Services through `eth0`. It receives radar traffic directly on `net1`, as if it were a host plugged into the sensor switch.

### The Parts You Configure

You meet these four things in every task in this manual:

- **NetworkAttachmentDefinition (NAD).** A namespaced Kubernetes resource (`k8s.cni.cncf.io/v1`) that holds one CNI configuration for one extra network. The name of the NAD is the name pods use.
- **The networks annotation.** A pod asks for extra networks with the annotation `k8s.v1.cni.cncf.io/networks`, for example `k8s.v1.cni.cncf.io/networks: sensor-net`. Multus names the extra interfaces `net1`, `net2` and so on, unless you choose a name.
- **The network-status annotation.** After the pod starts, Multus writes `k8s.v1.cni.cncf.io/network-status` on the pod. It lists every interface with its addresses. This is the first thing to read when an interface is missing.
- **IPAM.** IP Address Management: the part of a CNI configuration that chooses the address for the interface. You choose an IPAM plugin per NAD.

Multus itself runs as a DaemonSet on every node. It writes its own configuration, `00-multus.conf`, into `/etc/cni/net.d/`. Because the runtime uses the first file in alphabetical order, the runtime now calls Multus, and Multus calls the primary CNI's file (for example `10-calico.conflist`) for `eth0`. The figure shows the whole chain for the `track-reader` pod, in call order.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/multus_sriov-light.svg" alt="How Multus builds the pod track-reader with two interfaces. 1: the container runtime runs the first file in /etc/cni/net.d, 00-multus.conf, so it calls Multus. 2: Multus reads the pod's networks annotation and the NetworkAttachmentDefinition sensor-net from the Kubernetes API. 3: Multus calls the primary CNI, which creates eth0 on the cluster network with address 10.244.1.5. 4: Multus calls the macvlan plugin named in the NAD, which creates net1 on VLAN 100 through the parent eth0.100 with address 198.51.100.101. 5: Multus writes the network-status annotation on the pod through the API, listing both interfaces." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/multus_sriov-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Multus builds no network itself. It calls the primary CNI for eth0 exactly as before, then calls one more plugin per NAD the pod asks for, so a missing net1 points at the NAD or that second plugin.</figcaption>
</figure>

### SR-IOV Versus Software-Based Network Sharing

macvlan and the other kernel plugins share one physical port in software, so every packet still passes through the host kernel. SR-IOV (Single Root I/O Virtualization) shares the port in hardware instead. A network card that supports SR-IOV presents its physical port as a physical function (PF), and can create many virtual functions (VFs): lightweight PCI devices with their own MAC address and queues. You hand one VF to one pod. The pod's packets then go from the card to the pod without the host's software switch, which gives near line-rate throughput and lower, steadier latency. [Configure SR-IOV Virtual Functions](#configure-sr-iov-virtual-functions) covers the details.

## Decide Whether a Pod Needs a Second Interface

A second interface adds a network that Kubernetes does not manage. Before you add one, check whether the cluster network or a Service already does the job.

| Need | Use a Secondary Interface? | Why |
| --- | --- | --- |
| The pod must sit on a physical VLAN and talk to devices there at layer 2 | Yes, macvlan or SR-IOV | Devices expect a neighbor on their segment, with its own MAC and IP address. |
| The pod must receive multicast from sensors | Yes, macvlan or SR-IOV | Most cluster networks do not carry multicast between nodes. See [Receive Multicast on a Secondary Interface](#receive-multicast-on-a-secondary-interface). |
| Storage or replication traffic must stay off the cluster network | Yes, any type | A separate VLAN keeps bulk traffic away from pod traffic. |
| The pod needs line-rate packet I/O or DPDK | Yes, SR-IOV or a dedicated NIC | SR-IOV shares one physical port among pods as VFs. A VF bound to a userspace driver such as `vfio-pci` supports DPDK, and so does a whole physical device, at the cost of dedicating the port. A VF in netdevice mode skips the node's software switching but still uses the kernel network stack inside the pod. Choose by device sharing, driver support and measured requirements. |
| Clients outside the cluster must reach a pod over TCP or HTTP | No | Use a Service of type `LoadBalancer` or `NodePort`, or an ingress. |
| The pod needs the node's own addresses | Usually no | `hostNetwork: true` is simpler, but it shares the node's ports and removes network isolation. |

Every secondary network has costs. Weigh them before you commit:

- **No NetworkPolicy.** Kubernetes NetworkPolicy and the primary CNI's policy engine apply to `eth0` only. Traffic on `net1` is not filtered unless you add something. See [Secure Secondary Networks](#secure-secondary-networks).
- **You own the addresses.** Kubernetes does not allocate or record secondary addresses. You choose and reserve a range, and you keep it free of other devices.
- **No automatic Services or DNS.** A Service's pod selector uses each pod's primary address, and Multus does not make secondary addresses Service endpoints or DNS records. When clients need discovery, manage it yourself: a Service without a selector with EndpointSlices you maintain, a headless Service that publishes those endpoints in DNS, or reserved fixed addresses. Check that the clients, and the Service data path if you use one, can actually reach the secondary network.
- **Less visibility.** Tools such as Hubble see only the cluster network. Capture on `net1` yourself, as [the Networking manual](/docs/networking/#packet-capture) shows.

## Pick a Secondary Network Type

Each NAD names one CNI plugin in its `type` field. The reference plugins from the CNI project cover most needs:

| Type | What It Does | Pick It When |
| --- | --- | --- |
| `macvlan` | Creates a virtual interface on a host interface (the parent, set by `master`), with its own MAC address. The default mode, `bridge`, lets macvlan interfaces on one parent reach each other. | The pod must look like a separate host on a physical network. This is the common choice. |
| `ipvlan` | Like macvlan, but every interface shares the parent's MAC address. The kernel picks the receiving interface by IP address. Mode `l2` (the default) keeps the interfaces on the parent's layer 2 network; `l3` and `l3s` route to them. | The switch port limits the number of MAC addresses, or you run on a cloud network that drops unknown MACs. |
| `bridge` | Connects the pod to a Linux bridge on the node. The default bridge name is `cni0`. | Pods on one node must talk to each other, or the node itself must reach them. |
| `host-device` | Moves an existing host interface, such as a spare port, into the pod. | One pod must own a whole port. |
| `vlan` | Creates an 802.1Q VLAN sub-interface for the pod on `master`, tagged with `vlanId`. | The pod must tag its own traffic on a trunk. |
| `sriov` | Gives the pod a VF of an SR-IOV card. | You need line-rate I/O or DPDK. See [Configure SR-IOV Virtual Functions](#configure-sr-iov-virtual-functions). |

Two rules apply to macvlan and ipvlan. First, the CNI plugin documentation states that one host interface cannot be the parent of both macvlan and ipvlan interfaces at the same time. Second, the node cannot reach its own pods through the parent interface. The ipvlan documentation states this, and for macvlan it is a restriction in the Linux kernel: the parent and its macvlan children do not exchange traffic. Other hosts on the VLAN reach the pods normally. [The Node Cannot Reach Its Own macvlan Pods](#the-node-cannot-reach-its-own-macvlan-pods) shows the fix.

If you use the `bridge` type, always set the `bridge` field. On a Canal or Flannel cluster, the default name `cni0` is the primary CNI's own bridge.

### Reach a VLAN From a Pod

A VLAN (virtual LAN) is a separate layer 2 network that shares physical links, identified by an 802.1Q tag from 1 to 4094. The switch port that faces the node must be a trunk that carries the VLAN; [the Network Switches manual](/docs/network_switches/#vlans-access-ports-and-trunks) covers trunks. On the node, you have two ways to put a pod on VLAN 100:

1. Create a VLAN sub-interface on the node, for example `eth0.100`, and use it as the macvlan parent (`"master": "eth0.100"`). The node does the tagging. Use this in most cases, because the sub-interface is visible in the node's network configuration and one parent serves many pods.
2. Use the `vlan` plugin with `"master": "eth0"` and `"vlanId": 100`. Each pod gets its own tagged interface. Use this when only a few pods need the VLAN.

Create the sub-interface with the node's network configuration tool (netplan, NetworkManager or systemd-networkd), so it survives a reboot. [Bridge and Tag Node Traffic on the Host](/docs/bare_metal_hypervisors/#bridge-and-tag-node-traffic-on-the-host) shows a VLAN-aware bridge if you prefer bridges.

### Pick an IPAM Plugin

The IPAM plugin decides the address on `net1`. Pick one per NAD:

| IPAM Plugin | How It Assigns | Use It When |
| --- | --- | --- |
| `static` | The address you write in the NAD, or in the pod annotation when the NAD enables the `ips` capability | One pod with a fixed, documented address. |
| `host-local` | From a range, with state in a file on each node | A single-node cluster. On several nodes, two nodes can hand out the same address. |
| `whereabouts` | From a range, with state stored in the cluster (`IPPool` resources) | Pods on several nodes share one range. This is the usual choice. |
| `dhcp` | From the DHCP server on the VLAN | The network already runs DHCP. Needs the `dhcp` daemon on every node, and works with macvlan, not ipvlan, because ipvlan interfaces share one MAC address. |

Field names differ between plugins. `host-local` uses `subnet`, `rangeStart` and `rangeEnd`. Whereabouts uses `range`, `range_start`, `range_end` and `exclude`. An optional field with the wrong spelling, such as `rangeStart` in a Whereabouts block, is ignored without an error, so check the spelling.

### Set the MTU

The MTU (maximum transmission unit) is the largest packet a link carries. A macvlan or ipvlan interface cannot have a larger MTU than its parent; the plugin's `mtu` field accepts a value up to the parent's MTU. Set the NAD's `mtu`, the node's parent interface, the switch port and every device on the VLAN to the same value. A mismatch shows up as small packets passing and large transfers stalling. [Set MTU End to End](/docs/network_switches/#set-mtu-end-to-end) covers the switch side, and [the Capacity Math manual](/docs/capacity_math/#protocol-overhead) covers overhead per packet.

## Prepare the Nodes and the Switch

Do the physical work before you install anything. Multus cannot create a network that the node and the switch do not carry. For each node that will host secondary interfaces:

- The trunk port on the switch carries every VLAN you need, with the same MTU.
- The parent interface (for example `eth0.100`) exists on the node, is up, and survives a reboot.
- The parent is not the interface the primary CNI uses to reach other nodes, unless you have tested that combination. A pod that floods its VLAN must not starve node traffic.

A node needs enough physical ports for this plan. On small edge boxes, port count is often the limit; [Size Memory, GPU and Network Ports](/docs/edge_hardware/#size-memory-gpu-and-network-ports) covers choosing them.

Confirm the parent exists and is up on each node:

```console
$ ip -d link show eth0.100
```

The output shows `state UP` and a line with `vlan protocol 802.1Q id 100`.

### Check SR-IOV Hardware and Firmware

SR-IOV needs support at three levels: the card, the firmware, and the kernel. Skip this section if you use only kernel plugins. First, turn on Intel VT-d or AMD-Vi (the IOMMU, the unit that isolates device memory access) and SR-IOV in the server firmware, as [Set the UEFI Firmware Settings That Matter](/docs/servers_oob/#set-the-uefi-firmware-settings-that-matter) describes. Then check from Linux on the node.

Confirm the IOMMU is active. A count above zero means it is:

```console
$ ls /sys/kernel/iommu_groups | wc -l
```

Read how many VFs the port can create. An error means the card or its driver does not support SR-IOV on this port:

```console
$ cat /sys/class/net/<pf>/device/sriov_totalvfs
```

Find the PCI vendor and device IDs of the card. The numbers in square brackets, such as `[8086:1593]`, are what the operator's NIC selector uses:

```console
$ lspci -nn | grep -i ethernet
```

Find the NUMA node (the CPU socket and its local memory) that the card is attached to. You need it for [Align the VF, CPUs and Memory on One NUMA Node](#align-the-vf-cpus-and-memory-on-one-numa-node):

```console
$ cat /sys/class/net/<pf>/device/numa_node
```

The SR-IOV Network Operator configures only cards on its supported list. Version 1.7.0 lists Intel X710, XXV710, X550 and the E810, E823, E825, E830 and E835 families; NVIDIA Mellanox ConnectX-4 to ConnectX-9 and BlueField-2 and BlueField-3; a QLogic QL45000 card; and several Marvell OCTEON parts. Check the exact IDs in the [supported hardware list](https://github.com/k8snetworkplumbingwg/sriov-network-operator/blob/v1.7.0/doc/supported-hardware.md) before you buy. For a card that is not listed, the chart value `supportedExtraNICs` adds it, with no guarantee that it works.

## Deploy Multus and SR-IOV

Multus, Whereabouts and the SR-IOV components are CNI plugins and Kubernetes controllers, so they run only inside a Kubernetes cluster: Docker Compose does not apply. On a plain cluster built with kubeadm, install Multus from the project's official manifests, because the Multus project does not publish a Helm chart of its own. Install Whereabouts and the SR-IOV Network Operator from their official Helm charts. On RKE2 and K3s, use the Rancher-maintained `rke2-multus` chart instead, through the distribution's own settings. Pick one path per cluster.

### Install the CNI Reference Plugins

Multus only calls plugins; it does not ship macvlan, ipvlan, bridge or the other reference plugins. RKE2 and the `rke2-multus` chart install them for you. On other clusters, check `/opt/cni/bin` on each node. If `macvlan` is missing, install the reference plugins from the CNI project or from your distribution's `containernetworking-plugins` package.

Download the release archive and its checksum on each node. This example is for Linux on AMD64; use `arm64` in both names for ARM nodes:

```console
$ curl -fsSLO https://github.com/containernetworking/plugins/releases/download/v1.10.0/cni-plugins-linux-amd64-v1.10.0.tgz{,.sha256}
```

Verify the checksum. The command prints the archive name followed by `OK`:

```console
$ sha256sum -c cni-plugins-linux-amd64-v1.10.0.tgz.sha256
```

Extract the plugins. `--skip-old-files` keeps any binary the primary CNI already installed:

```console
$ sudo tar -xzf cni-plugins-linux-amd64-v1.10.0.tgz -C /opt/cni/bin --skip-old-files
```

### On Kubernetes With Manifests

Use this path on a kubeadm or other upstream cluster. The project's recommended deployment is the thick plugin. In the thick plugin, a small binary (`multus-shim`) on each node receives the runtime's CNI call and passes it over a local socket to `multus-daemon`, which runs in the DaemonSet pod and does the work. The older thin plugin runs the whole of Multus as a binary on the node for each call; it uses fewer resources but has no metrics and no support for the dynamic networks controller.

Download the thick plugin manifest from the release tag:

```console
$ curl -fsSLO https://raw.githubusercontent.com/k8snetworkplumbingwg/multus-cni/v4.3.2/deployments/multus-daemonset-thick.yml
```

The manifest in the tag still refers to the moving `snapshot-thick` image. Pin it to the release image. On macOS, write `sed -i ''`:

```console
$ sed -i 's|multus-cni:snapshot-thick|multus-cni:v4.3.2-thick|g' multus-daemonset-thick.yml
```

Confirm both image lines now name the release:

```console
$ grep -n 'image:' multus-daemonset-thick.yml
168:          image: ghcr.io/k8snetworkplumbingwg/multus-cni:v4.3.2-thick
215:          image: ghcr.io/k8snetworkplumbingwg/multus-cni:v4.3.2-thick
```

Apply it. It creates the NAD custom resource definition, RBAC, a ConfigMap with the daemon settings, and the `kube-multus-ds` DaemonSet in `kube-system`:

```console
$ kubectl apply -f multus-daemonset-thick.yml
```

Wait until every node runs a Multus pod:

```console
$ kubectl -n kube-system rollout status ds/kube-multus-ds --timeout=240s
daemon set "kube-multus-ds" successfully rolled out
```

On any node, confirm that Multus wrote its configuration in front of the primary CNI's file:

```console
$ sudo ls /etc/cni/net.d
00-multus.conf  10-kindnet.conflist
```

The second file has your primary CNI's name. The manifest sets a memory limit of `50Mi` on the daemon container; if the Multus pods restart with `OOMKilled`, see [Multus Pods Restart With OOMKilled](#multus-pods-restart-with-oomkilled).

### On Kubernetes With Helm

Use Helm for Whereabouts and for the SR-IOV Network Operator; both projects publish official charts as OCI artifacts on GitHub Container Registry, so you do not need `helm repo add`. [The Helm manual](/docs/helm/) covers Helm itself.

**Whereabouts.** The project publishes the official chart, [`whereabouts-chart` on GitHub Container Registry](https://github.com/k8snetworkplumbingwg/whereabouts/pkgs/container/whereabouts-chart). The chart always installs into `kube-system` (its `namespaceOverride` value), so `--create-namespace` has no effect here. Install it:

```console
$ helm install whereabouts oci://ghcr.io/k8snetworkplumbingwg/whereabouts-chart --version 0.9.4 --namespace kube-system --create-namespace
```

Wait for the Whereabouts DaemonSet. The chart also starts a reconciler, which releases addresses held by pods that no longer exist:

```console
$ kubectl -n kube-system rollout status ds/whereabouts-whereabouts-chart --timeout=180s
```

**SR-IOV Network Operator.** The project publishes the official chart, [`sriov-network-operator-chart` on GitHub Container Registry](https://github.com/k8snetworkplumbingwg/sriov-network-operator/pkgs/container/sriov-network-operator-chart). Install it only on a cluster with supported hardware and with Multus already running. Save the values you change as `sriov-values.yaml`:

```yaml
# sriov-values.yaml
operator:
  resourcePrefix: "example.com"   # pods request example.com/<resourceName>; the chart default is openshift.io
sriovOperatorConfig:
  deploy: true                    # create the SriovOperatorConfig named "default", as the quick start does
  configDaemonNodeSelector:
    feature.node.kubernetes.io/network-sriov.capable: "true"   # run the config daemon only on labeled SR-IOV nodes
  disableDrain: false             # set true only on a single-node cluster
```

The operator's pods need host access, so the namespace must allow privileged pods under Pod Security Admission. Create the namespace:

```console
$ kubectl create namespace sriov-network-operator
```

Label it so Pod Security Admission allows privileged pods there. [The Kubernetes Security manual](/docs/kubernetes_security/#pod-security-standards-and-admission) explains the labels:

```console
$ kubectl label namespace sriov-network-operator pod-security.kubernetes.io/enforce=privileged
```

Render the chart first, to see what it will create:

```console
$ helm template sriov-network-operator oci://ghcr.io/k8snetworkplumbingwg/sriov-network-operator-chart --version 1.7.0 -n sriov-network-operator -f sriov-values.yaml --include-crds | grep '^kind:' | sort | uniq -c
   2 kind: ClusterRole
   2 kind: ClusterRoleBinding
   1 kind: ConfigMap
   8 kind: CustomResourceDefinition
   1 kind: Deployment
   1 kind: Job
   3 kind: Role
   2 kind: RoleBinding
   2 kind: ServiceAccount
   1 kind: SriovOperatorConfig
```

Install it:

```console
$ helm install sriov-network-operator oci://ghcr.io/k8snetworkplumbingwg/sriov-network-operator-chart --version 1.7.0 --namespace sriov-network-operator --create-namespace -f sriov-values.yaml
```

Label each SR-IOV node. The config daemon, and later the device plugin, run only on labeled nodes:

```console
$ kubectl label node <node> feature.node.kubernetes.io/network-sriov.capable=true
```

Check the operator. Expect the `sriov-network-operator` Deployment pod, plus one `sriov-network-config-daemon` pod per labeled node:

```console
$ kubectl -n sriov-network-operator get pods -o wide
```

The chart leaves its admission webhooks off by default (`operator.admissionControllers.enabled: false`). With them off, only the CRD schema checks a policy when you apply it; nothing checks it against the node's hardware first. To turn them on, set that value and give the webhooks certificates, for example from cert-manager with `operator.admissionControllers.certificates.certManager.enabled: true`; [the cert-manager manual](/docs/cert_manager/) covers issuing them.

### On RKE2

RKE2 ships Multus as a chart and turns it on through the `cni` list in its configuration file. List `multus` first, then the primary CNI (`canal`, `calico`, `cilium` or `flannel`), or `none` if you install your own primary CNI. Set this on every server node before the first start:

```yaml
# /etc/rancher/rke2/config.yaml
cni:
  - multus
  - canal
```

The `rke2-multus` chart deploys the CNI reference plugins to every node, so macvlan, ipvlan, bridge, host-device and the others are ready. Its source is in the [`rke2-charts` repository](https://github.com/rancher/rke2-charts/tree/main-source/packages/rke2-multus). By default it runs the thin plugin. To change chart values, place a HelmChartConfig file in the server's manifests directory. This file turns on the thick plugin and Whereabouts. The RKE2 documentation marks the thick plugin as experimental; it needs v1.31.11+rke2r1, v1.32.7+rke2r1, v1.33.3+rke2r1 or later:

```yaml
# /var/lib/rancher/rke2/server/manifests/rke2-multus-config.yaml
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata:
  name: rke2-multus
  namespace: kube-system
spec:
  valuesContent: |-
    thickPlugin:
      enabled: true          # run Multus as a node daemon (experimental in RKE2)
    rke2-whereabouts:
      enabled: true          # deploy Whereabouts for cluster-wide IPAM
```

Two more values are useful. `manifests.dhcpDaemonSet: true` deploys the daemon the `dhcp` IPAM plugin needs. `dynamicNetworksController.enabled: true` deploys the controller that adds and removes interfaces on running pods when you edit the networks annotation; it needs the thick plugin.

The RKE2 documentation says to write this file before you start RKE2. Setting the `cni` list at install time is the documented path. To add Multus to a running cluster, edit `config.yaml` on each server node and restart `rke2-server` one node at a time; test that change on a lab cluster first. A HelmChartConfig change on a running cluster is applied by the built-in Helm controller as a chart upgrade. Check the result:

```console
$ kubectl -n kube-system rollout status ds/rke2-multus --timeout=240s
```

With Cilium as the primary CNI, current RKE2 releases need no extra setting. Releases before v1.31.14+rke2r1, v1.32.10+rke2r1, v1.33.6+rke2r1 and v1.34.2+rke2r1 need `cni.exclusive: false` in a HelmChartConfig for `rke2-cilium`; [Run Multus Beside Cilium or Calico](#run-multus-beside-cilium-or-calico) explains why.

RKE2 no longer packages an SR-IOV chart. The `sriov` chart in the Rancher chart repository wrapped operator 1.3.0 and is absent from the current repository index; the RKE2 documentation now points to the upstream operator. Install it with the Helm steps above.

### On K3s

K3s has no `cni` switch for Multus. Install the same Rancher charts with the K3s Helm controller, which applies any HelmChart resource placed in `/var/lib/rancher/k3s/server/manifests/`. K3s keeps its CNI binaries and configuration in its own directories, so the values point there. Since chart 4.3.009 the CRDs are in a separate chart, `rke2-multus-crd`, which takes ownership of the existing CRD; use the same version for both:

```yaml
# /var/lib/rancher/k3s/server/manifests/multus.yaml
apiVersion: helm.cattle.io/v1
kind: HelmChart
metadata:
  name: multus-crd
  namespace: kube-system
spec:
  repo: https://rke2-charts.rancher.io
  chart: rke2-multus-crd
  version: 4.3.214
  targetNamespace: kube-system
  takeOwnership: true
---
apiVersion: helm.cattle.io/v1
kind: HelmChart
metadata:
  name: multus
  namespace: kube-system
spec:
  repo: https://rke2-charts.rancher.io
  chart: rke2-multus
  version: 4.3.214
  targetNamespace: kube-system
  valuesContent: |-
    config:
      fullnameOverride: multus
      cni_conf:
        confDir: /var/lib/rancher/k3s/agent/etc/cni/net.d
        binDir: /var/lib/rancher/k3s/data/cni/
        kubeconfig: /var/lib/rancher/k3s/agent/etc/cni/net.d/multus.d/multus.kubeconfig
        multusAutoconfigDir: /var/lib/rancher/k3s/agent/etc/cni/net.d
    rke2-whereabouts:
      fullnameOverride: whereabouts
      enabled: true
      cniConf:
        confDir: /var/lib/rancher/k3s/agent/etc/cni/net.d
        binDir: /var/lib/rancher/k3s/data/cni/
```

On K3s, every Whereabouts NAD also needs `"configuration_path": "/var/lib/rancher/k3s/agent/etc/cni/net.d/whereabouts.d/whereabouts.conf"` inside its `ipam` block. Check the DaemonSet:

```console
$ kubectl -n kube-system rollout status ds/multus --timeout=240s
```

### Prove It With Two Pods

Whichever path you used, prove the result with two pods on different nodes that ping each other over `net1`. Save this as `sensor-net.yaml`. It creates a namespace and a macvlan NAD with Whereabouts IPAM. Replace `eth0` with your parent interface, for example `eth0.100`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-multus
---
apiVersion: k8s.cni.cncf.io/v1
kind: NetworkAttachmentDefinition
metadata:
  name: sensor-net
  namespace: pfm-multus
spec:
  config: |
    {
      "cniVersion": "1.0.0",
      "name": "sensor-net",
      "type": "macvlan",
      "master": "eth0",
      "mode": "bridge",
      "mtu": 1500,
      "ipam": {
        "type": "whereabouts",
        "range": "192.0.2.0/24",
        "range_start": "192.0.2.10",
        "range_end": "192.0.2.50"
      }
    }
```

Save the test pods as `test-pods.yaml`. The anti-affinity rule places them on different nodes. They run as root with only the `NET_RAW` capability, because BusyBox `ping` needs a raw socket; use pods like these only for tests:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: net-a
  namespace: pfm-multus
  labels:
    app: net-test
  annotations:
    k8s.v1.cni.cncf.io/networks: sensor-net
spec:
  affinity:
    podAntiAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        - labelSelector:
            matchLabels:
              app: net-test
          topologyKey: kubernetes.io/hostname
  containers:
    - name: shell
      image: busybox:1.37.0
      command: ["sh", "-c", "sleep 3600"]
      resources:
        requests:
          cpu: 10m
          memory: 16Mi
        limits:
          memory: 32Mi
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: ["ALL"]
          add: ["NET_RAW"]
---
apiVersion: v1
kind: Pod
metadata:
  name: net-b
  namespace: pfm-multus
  labels:
    app: net-test
  annotations:
    k8s.v1.cni.cncf.io/networks: sensor-net
spec:
  affinity:
    podAntiAffinity:
      requiredDuringSchedulingIgnoredDuringExecution:
        - labelSelector:
            matchLabels:
              app: net-test
          topologyKey: kubernetes.io/hostname
  containers:
    - name: shell
      image: busybox:1.37.0
      command: ["sh", "-c", "sleep 3600"]
      resources:
        requests:
          cpu: 10m
          memory: 16Mi
        limits:
          memory: 32Mi
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: ["ALL"]
          add: ["NET_RAW"]
```

Create the namespace and the NAD:

```console
$ kubectl apply -f sensor-net.yaml
```

Create the pods:

```console
$ kubectl apply -f test-pods.yaml
```

Wait for both pods:

```console
$ kubectl -n pfm-multus wait --for=condition=Ready pod --all --timeout=180s
```

Read the network-status annotation on one pod. It lists `eth0` on the cluster network and `net1` on `sensor-net` (output trimmed):

```console
$ kubectl -n pfm-multus get pod net-a -o jsonpath='{.metadata.annotations.k8s\.v1\.cni\.cncf\.io/network-status}'
[{
    "name": "kindnet",
    "interface": "eth0",
    "ips": [ "10.244.1.3" ],
    "default": true
},{
    "name": "pfm-multus/sensor-net",
    "interface": "net1",
    "ips": [ "192.0.2.11" ]
}]
```

Find the `net1` address of the second pod:

```console
$ kubectl -n pfm-multus exec net-b -- ip -4 -o addr show net1
12: net1    inet 192.0.2.10/24 brd 192.0.2.255 scope global net1
```

Ping it from the first pod. The reply proves that the frames crossed the physical network between the two nodes:

```console
$ kubectl -n pfm-multus exec net-a -- ping -c 3 192.0.2.10
PING 192.0.2.10 (192.0.2.10): 56 data bytes
64 bytes from 192.0.2.10: seq=0 ttl=64 time=0.111 ms
64 bytes from 192.0.2.10: seq=1 ttl=64 time=0.101 ms
64 bytes from 192.0.2.10: seq=2 ttl=64 time=0.549 ms
```

Whereabouts records each address in an `IPPool` resource named after the range:

```console
$ kubectl -n kube-system get ippools.whereabouts.cni.cncf.io
NAME           AGE
192.0.2.0-24   99s
```

### Run the Lab in kind

You can run every step above, except SR-IOV, on a laptop with kind (Kubernetes in Docker). Work in an empty directory. Save this cluster configuration there as `kind-config.yaml`; it defines one control-plane node and two workers:

```yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
  - role: worker
  - role: worker
```

Create the cluster from that file, with its own kubeconfig file in the same directory, so your default context does not change:

```console
$ kind create cluster --name pfm-multus --config kind-config.yaml --kubeconfig ./kind.kubeconfig
```

Point `kubectl` and `helm` at the lab only:

```console
$ export KUBECONFIG=$PWD/kind.kubeconfig
```

kind nodes ship only a few CNI plugins (`host-local`, `loopback`, `portmap` and `ptp`), so install the reference plugins inside each node container, for example with `docker exec <node> sh -c '...'` and the commands from [Install the CNI Reference Plugins](#install-the-cni-reference-plugins). Use `eth0` as the macvlan parent: each node's `eth0` connects to the Docker bridge, and macvlan pods on different nodes reach each other across it. A VLAN sub-interface created on each node with `ip link add link eth0 name eth0.100 type vlan id 100` also works as a parent.

One behavior can differ from real hardware. On Docker Desktop, the ports of the Docker bridge run in hairpin mode, which sends frames back out the port they arrived on. A kind node there can reach its own macvlan pods, which it cannot do on a physical switch, so do not use kind to test [The Node Cannot Reach Its Own macvlan Pods](#the-node-cannot-reach-its-own-macvlan-pods). Delete the lab when you finish:

```console
$ kind delete cluster --name pfm-multus --kubeconfig ./kind.kubeconfig
```

These steps are a lab starting point. For production, reserve the address range with your network team and exclude gateways with Whereabouts `exclude`, pin every image by digest, decide who may create NADs (see [Secure Secondary Networks](#secure-secondary-networks)), and keep chart values in Git as [the Argo CD manual](/docs/argocd/) or [the Flux manual](/docs/flux/) describes.

## Attach Pods to Secondary Networks

With Multus running, every workload asks for networks through the same annotation. Put it in the pod template of a Deployment, StatefulSet or DaemonSet, under `spec.template.metadata.annotations`, not on the Deployment itself. The annotation accepts a short text form and a JSON form:

| Annotation Value | Result |
| --- | --- |
| `sensor-net` | One interface, `net1`, from the NAD `sensor-net` in the pod's namespace |
| `sensor-net,storage-net` | Two interfaces, `net1` and `net2` |
| `sensor-net@radar0` | One interface named `radar0` |
| `sensors/sensor-net` | The NAD from namespace `sensors` |
| JSON list, as below | Names, fixed addresses, MAC addresses and the default route per interface |

The JSON form gives a pod a fixed address. The NAD must use `static` IPAM and turn on the `ips` capability. Save this as `ops-net-static.yaml`:

```yaml
apiVersion: k8s.cni.cncf.io/v1
kind: NetworkAttachmentDefinition
metadata:
  name: ops-net-static
  namespace: pfm-multus
spec:
  config: |
    {
      "cniVersion": "1.0.0",
      "name": "ops-net-static",
      "plugins": [
        {
          "type": "macvlan",
          "master": "eth0",
          "mode": "bridge",
          "capabilities": { "ips": true },
          "ipam": { "type": "static" }
        }
      ]
    }
```

The pod then names its interface and asks for its address:

```yaml
metadata:
  annotations:
    k8s.v1.cni.cncf.io/networks: |
      [
        {
          "name": "ops-net-static",
          "interface": "ops0",
          "ips": ["198.51.100.20/24"]
        }
      ]
```

Inside the pod, `ip -4 -o addr show ops0` prints `inet 198.51.100.20/24`. Two pods that ask for the same static address on the same VLAN both get it, so record fixed addresses where your team keeps its address plan.

The default route stays on `eth0`. To send all traffic out of a secondary interface, add `"default-route": ["<gateway>"]` to that entry and give the NAD's IPAM a gateway. Traffic to Services and the API server still needs to reach the cluster network, so test that the pod still resolves and reaches a Service afterward.

Multus reads the annotation only when the pod starts. Changing it on a running pod does nothing, unless the dynamic networks controller is installed. Restart the workload instead:

```console
$ kubectl -n <namespace> rollout restart deployment/<name>
```

## Run Multus Beside Cilium or Calico

Multus works with any primary CNI, but the primary CNI must leave Multus's configuration file in place. Multus generates `00-multus.conf` from the first other file it finds in `/etc/cni/net.d/`, so the primary CNI's own file needs no change.

**Cilium.** The Cilium Helm value `cni.exclusive` defaults to `true`. With it on, Cilium takes ownership of `/etc/cni/net.d/` and renames every non-Cilium file to `*.cilium_bak`, including `00-multus.conf`. New pods still start, with `eth0` only, and report no error. On a Cilium cluster that is not RKE2, set the value to `false` in your Cilium values file:

```yaml
cni:
  exclusive: false   # let Multus keep 00-multus.conf
```

Apply it with your normal Cilium upgrade, as [Upgrade and Recover](/docs/cilium/#upgrade-and-recover) describes, then restart the Multus pods so they rewrite their file. Cilium policy, Hubble and kube-proxy replacement apply to `eth0` only; Cilium is not used as a secondary network.

**Calico and Canal.** No Calico setting blocks Multus. Check one thing after you add VLAN sub-interfaces to nodes: the primary CNI must still choose the node's main address. Calico picks it with its IP autodetection method, and Canal's Flannel side uses its `iface` setting. If either picks `eth0.100`, pod traffic between nodes fails. Pin the interface as the [Calico IP autodetection guide](https://docs.tigera.io/calico/latest/networking/ipam/ip-autodetection) shows.

## Receive Multicast on a Secondary Interface

Many sensors publish with IP multicast: one packet sent to a group address such as `239.1.1.1` reaches every receiver that joined the group. Most cluster networks do not carry multicast between nodes: their overlays and routes forward unicast only, so a receiver on `eth0` hears nothing from a sender on another node. A macvlan or SR-IOV interface on the sensor VLAN fixes this: the pod is on the same layer 2 segment as the sensors, so multicast frames reach it the way they reach any host.

The example below receives a group on `net1`, from a sender on another node over VLAN 100. Three settings decide whether it works:

1. **Join the group on `net1`.** A socket that joins with the address `0.0.0.0` joins on the interface of the default route, which is `eth0`, even when the socket is bound to `net1`. Join with the address of `net1`.
2. **Send on `net1` with a TTL of 1** if the group must stay on the VLAN.
3. **Let the switch forward the group.** IGMP (Internet Group Management Protocol) is how hosts announce the groups they join. A switch with IGMP snooping forwards a group only to ports that joined it, and it needs an IGMP querier on the VLAN, a switch or router that asks hosts to report their groups. Without a querier, snooping switches often stop forwarding a group a few minutes after the join. Configure IGMP snooping and a querier per VLAN on the switch.

A receiver in Python shows the join. It binds to `net1` and joins with `net1`'s address, `198.51.100.102` in this example:

```python
import socket, struct
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, b"net1")
s.bind(("", 5000))
group = socket.inet_aton("239.1.1.1")
local = socket.inet_aton("198.51.100.102")   # the address of net1
s.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, struct.pack("4s4s", group, local))
print(s.recvfrom(1500))
```

With this receiver on one node and a sender on another, the datagram arrives over `net1` and the receiver prints `(b'track-update', ('198.51.100.103', 35690))`. The same test over `eth0` on the cluster network times out. Confirm the membership inside the receiving pod. The group appears in reversed hexadecimal, so `239.1.1.1` shows as `010101EF` under `net1`:

```console
$ kubectl -n <namespace> exec <pod> -- cat /proc/net/igmp
```

With SR-IOV, a VF receives only the groups its filters allow; on Intel `ice` cards, a VF that is trusted (`trust: "on"` in the SriovNetwork) can turn on all-multicast mode. Turn on trust only for workloads you trust, because a trusted VF can also enter promiscuous mode.

## Configure SR-IOV Virtual Functions

With the operator installed and nodes labeled, you configure SR-IOV with two resources. A `SriovNetworkNodePolicy` creates VFs on matching nodes and publishes them as an extended resource: a countable device that the scheduler tracks, such as `example.com/sensorvfs`. A `SriovNetwork` turns that pool into a NAD that pods attach to. The operator runs three things on each labeled node: the config daemon, which creates VFs; the SR-IOV device plugin, which advertises them to the kubelet; and the SR-IOV CNI, which moves a VF into the pod.

### Discover the NICs

The config daemon reports every SR-IOV card it finds in a `SriovNetworkNodeState` resource named after the node. List them:

```console
$ kubectl -n sriov-network-operator get sriovnetworknodestates
```

Read one node's ports, with their vendor and device IDs, driver, PCI address and maximum VF count:

```console
$ kubectl -n sriov-network-operator get sriovnetworknodestate <node> -o jsonpath='{.status.interfaces}'
```

### Create VFs With a Node Policy

Save this policy as `sriov-policy.yaml`. It creates eight VFs on port `ens2f0` of an Intel E810-XXVDA4 card (`8086:1593`) on every labeled node:

```yaml
apiVersion: sriovnetwork.openshift.io/v1
kind: SriovNetworkNodePolicy
metadata:
  name: sensor-vfs
  namespace: sriov-network-operator
spec:
  resourceName: sensorvfs          # pods request example.com/sensorvfs
  nodeSelector:
    feature.node.kubernetes.io/network-sriov.capable: "true"
  numVfs: 8                        # VFs to create on each matching PF
  mtu: 1500
  priority: 90                     # 0 to 99; lower numbers win on overlap
  nicSelector:
    vendor: "8086"                 # PCI vendor ID from SriovNetworkNodeState
    deviceID: "1593"               # PCI device ID of the PF
    pfNames: ["ens2f0"]            # the physical port to slice
  deviceType: netdevice            # kernel driver; use vfio-pci for DPDK
```

Apply it during a maintenance window. Before the config daemon changes VFs on a node, it cordons and drains that node, unless `disableDrain` is set:

```console
$ kubectl apply -f sriov-policy.yaml
```

Watch the sync status until every node reports `Succeeded`:

```console
$ kubectl -n sriov-network-operator get sriovnetworknodestates -w
```

Confirm the node now advertises the VFs. The value is the healthy VF capacity offered to pods, including VFs already assigned to pods; [Pods Pending on an SR-IOV Resource](#pods-pending-on-an-sr-iov-resource) shows how to compare it with what is allocated:

```console
$ kubectl get node <node> -o jsonpath='{.status.allocatable.example\.com/sensorvfs}'
```

By default, the operator changes one node at a time (`maxUnavailable: 1`). A `SriovNetworkPoolConfig` with a higher `maxUnavailable` lets more nodes change at once. Some changes, such as switching RDMA mode, reboot the node.

### Publish the Network and Request a VF

The workload runs in a `sensors` namespace, and the operator creates the network's NAD there, so create that namespace first:

```console
$ kubectl create namespace sensors
```

Label it so the admission policy in [Secure Secondary Networks](#secure-secondary-networks) allows secondary networks there:

```console
$ kubectl label namespace sensors networks.example.com/secondary=allowed
```

Save the network as `sriov-network.yaml`. The operator creates a NAD with the same name in `networkNamespace`. The VF tags its traffic with VLAN 100, so the node needs no VLAN sub-interface:

```yaml
apiVersion: sriovnetwork.openshift.io/v1
kind: SriovNetwork
metadata:
  name: sensor-vlan100
  namespace: sriov-network-operator
spec:
  resourceName: sensorvfs
  networkNamespace: sensors        # the operator creates the NAD here
  vlan: 100                        # the VF tags traffic with VLAN 100
  spoofChk: "on"
  trust: "off"
  ipam: |
    {
      "type": "whereabouts",
      "range": "198.51.100.0/24",
      "range_start": "198.51.100.100",
      "range_end": "198.51.100.199"
    }
```

Apply it:

```console
$ kubectl apply -f sriov-network.yaml
```

Confirm that the operator created the NAD in `sensors` before you create a pod that uses it:

```console
$ kubectl -n sensors get network-attachment-definitions sensor-vlan100
```

A pod asks for the network in the annotation and for one VF in its resources. Requests and limits for the VF must be equal. Replace `registry.example.test/sensor-reader:1.0.0` with your own workload image:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: sensor-reader
  namespace: sensors
  annotations:
    k8s.v1.cni.cncf.io/networks: sensor-vlan100
spec:
  containers:
    - name: reader
      image: registry.example.test/sensor-reader:1.0.0
      resources:
        requests:
          cpu: "2"
          memory: 1Gi
          example.com/sensorvfs: "1"
        limits:
          cpu: "2"
          memory: 1Gi
          example.com/sensorvfs: "1"
```

The resource prefix depends on how you install. The standalone SR-IOV device plugin defaults to `intel.com`, the operator chart defaults to `openshift.io`, and the values file above sets `example.com`. The name must match on the policy, the network and the pod.

### Use DPDK With vfio-pci

DPDK (Data Plane Development Kit) is a set of libraries that read packets in user space, without the kernel network stack. For DPDK, set `deviceType: vfio-pci` in the policy. The VF is then bound to the `vfio-pci` driver and appears in the pod as a device under `/dev/vfio/`, not as `net1`. The node needs the IOMMU on and the `vfio-pci` module loaded, and the pod usually needs huge pages (requests such as `hugepages-1Gi`) and the `IPC_LOCK` capability. Check the requirements of your DPDK application; the [DPDK Linux drivers guide](https://doc.dpdk.org/guides/linux_gsg/linux_drivers.html) explains the driver binding. KubeVirt virtual machines also use `vfio-pci` VFs; [the KubeVirt manual](/docs/kubevirt/) covers VMs.

### Align the VF, CPUs and Memory on One NUMA Node

A server with two CPU sockets has two NUMA nodes. If a pod's CPUs sit on one socket and its VF on the other, every packet crosses the link between sockets, which adds latency. The kubelet can place them together. Set these fields in the kubelet configuration of SR-IOV nodes:

```yaml
cpuManagerPolicy: static                # give Guaranteed pods whole, exclusive CPUs
reservedSystemCPUs: "0,1"               # the static policy needs CPUs kept for the system
topologyManagerPolicy: single-numa-node # admit a pod only if CPUs and devices fit one NUMA node
topologyManagerScope: pod
```

Only pods in the Guaranteed QoS class with whole-number CPU requests get exclusive CPUs, which is why the example pod sets equal requests and limits. With `single-numa-node`, a pod that cannot fit on one NUMA node fails admission on that node instead of running slowly. Changing the CPU manager policy on an existing node requires draining it, deleting `/var/lib/kubelet/cpu_manager_state` and restarting the kubelet, as the Kubernetes CPU management documentation describes. [The Capacity Math manual](/docs/capacity_math/#cores-threads-and-millicores) covers CPU sizing.

### Know the SR-IOV Trade-Offs

SR-IOV gives the best data path, and you pay for it in flexibility:

- **Scheduling.** A pod can run only on a node with a free VF of the right pool. VFs are a fixed count per port.
- **Node changes.** Changing a policy drains nodes, so treat VF changes as node maintenance.
- **Moving workloads.** A pod with a VF is rescheduled like any pod, but its replacement needs a free VF elsewhere. KubeVirt virtual machines with SR-IOV interfaces can live migrate: KubeVirt unplugs the VF before migration and plugs a new one in on the target node, so the guest loses that interface during the move.
- **Hardware lock-in.** The operator supports listed cards only, and features such as switchdev offload exist on some vendors only.

## Secure Secondary Networks

A secondary interface connects a pod directly to a physical network, outside every control the cluster network gives you. Kubernetes NetworkPolicy does not apply to it. Plan four layers of control.

**Decide who may create NADs.** A NAD that names a parent interface gives every pod that uses it a presence on that VLAN. Let only platform administrators create or edit NADs, with RBAC on `network-attachment-definitions` in the `k8s.cni.cncf.io` group; [Grant Permissions With RBAC](/docs/kubernetes_security/#grant-permissions-with-rbac) covers roles.

**Keep pods on their own namespace's NADs.** By default a pod can name a NAD in any namespace with `<namespace>/<name>`. Multus can refuse that: set `"namespaceIsolation": true` in the Multus daemon configuration (the `multus-daemon-config` ConfigMap for the thick plugin), and list shared namespaces in `globalNamespaces`. Multus applies this check after it parses the annotation, so it sees the namespace however the annotation writes it. Use it rather than a text match at admission: a substring test on the annotation wrongly rejects a valid same-namespace address such as `198.51.100.20/24`, and misses a JSON namespace key written with a Unicode escape. If admission itself must judge the selection, either use a validator that parses the JSON, or allow only the short text form and reject JSON altogether.

**Gate the annotation at admission.** A ValidatingAdmissionPolicy, built into Kubernetes since v1.30, can reject pods that ask for secondary networks outside approved namespaces. This policy allows the annotation only in namespaces labeled `networks.example.com/secondary=allowed`:

```yaml
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicy
metadata:
  name: restrict-secondary-networks
spec:
  failurePolicy: Fail
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: ["v1"]
        operations: ["CREATE", "UPDATE"]
        resources: ["pods"]
  variables:
    - name: networks
      expression: >-
        has(object.metadata.annotations) &&
        'k8s.v1.cni.cncf.io/networks' in object.metadata.annotations
        ? object.metadata.annotations['k8s.v1.cni.cncf.io/networks'] : ''
  validations:
    - expression: >-
        variables.networks == '' ||
        (has(namespaceObject.metadata.labels) &&
         'networks.example.com/secondary' in namespaceObject.metadata.labels &&
         namespaceObject.metadata.labels['networks.example.com/secondary'] == 'allowed')
      message: "This namespace may not attach secondary networks."
---
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicyBinding
metadata:
  name: restrict-secondary-networks
spec:
  policyName: restrict-secondary-networks
  validationActions: ["Deny"]
```

A pod in an unlabeled namespace is then refused with `This namespace may not attach secondary networks.` Pods without the annotation are not affected. Restrict who may label namespaces, or the label proves nothing. To manage this rule with your other policies, write it as a Kyverno `ValidatingPolicy`, which uses the same CEL expressions; [the Kyverno manual](/docs/kyverno/) covers that policy kind.

**Filter traffic on the interface.** The NPWG defines `MultiNetworkPolicy` (`k8s.cni.cncf.io/v1beta1`), which has the same fields as NetworkPolicy plus the annotation `k8s.v1.cni.cncf.io/policy-for`, naming the NADs it applies to. Its iptables implementation, `multi-networkpolicy-iptables`, publishes no releases, only a `snapshot` image, and its README describes it as not yet stable. By default it enforces policy only for `macvlan` NADs (the `--network-plugins` flag adds others). Test it in a lab before you depend on it. For hard boundaries, filter on the switch or the VLAN's firewall, and keep sensitive VLANs off nodes that do not need them. [The Node Hardening manual](/docs/node_hardening/) covers host firewalls.

## Upgrade and Run Disconnected

Multus sits in the path of every new pod on the node. While its DaemonSet pod restarts, new pods on that node wait in `ContainerCreating`; running pods keep their interfaces. Upgrade it like a CNI: one node pool at a time, with a test pod after each step.

- **Upstream manifests.** Download the new release's manifest, pin its image, and compare it with your current file before you apply it. Read the release notes for configuration changes.
- **RKE2.** Multus upgrades with RKE2; the release notes list the `rke2-multus` chart version.
- **Whereabouts and the SR-IOV operator.** Run `helm upgrade` with the new `--version` and your values file. The SR-IOV chart keeps its CRDs in the `crds/` directory, which Helm does not upgrade; apply new CRDs from the chart first, as [the Helm manual](/docs/helm/) explains.
- **The primary CNI.** After every primary CNI upgrade, check that `00-multus.conf` still exists on each node and that a new test pod gets `net1`.

For a site without internet access, mirror every image to a local registry and point the manifests and values at it. The thick plugin uses one image, `ghcr.io/k8snetworkplumbingwg/multus-cni:v4.3.2-thick`; Whereabouts uses `ghcr.io/k8snetworkplumbingwg/whereabouts:v0.9.4`; the SR-IOV operator chart 1.7.0 lists its images under `images:` in its values, including the operator, config daemon, SR-IOV CNI, device plugin and webhook images. RKE2 publishes a `rke2-images-multus` archive with each release for air-gapped installs. Copy the CNI reference plugin archive and its checksum along with the images. [The Zarf manual](/docs/zarf/) and [the Harbor manual](/docs/harbor/) cover packaging and local registries.

## Failure Modes and Fixes

Start with the pod's events and its network-status annotation. Events show CNI errors; the annotation shows which interfaces Multus created.

### Pod Stuck in ContainerCreating With a Multus Error

Symptom: the pod stays in `ContainerCreating`, and its events show `FailedCreatePodSandBox` with `plugin type="multus-shim"` (thick) or `type="multus"` (thin). Read the events:

```console
$ kubectl -n <namespace> describe pod <pod>
```

The text after `ERRORED:` names the cause. The common ones, in order of likelihood:

| Message Contains | Cause | Fix |
| --- | --- | --- |
| `cannot find a network-attachment-definition (sensor-net) in namespace (<namespace>)` | The NAD does not exist in that namespace, or the name is misspelled | Create the NAD in the pod's namespace, or name it as `<namespace>/<name>`. |
| `failed to find plugin "macvlan" in path [/opt/cni/bin]` | The reference plugins are missing on this node | Install them, as [Install the CNI Reference Plugins](#install-the-cni-reference-plugins) shows. |
| `error adding container to network "sensor-net": Link not found` | The `master` interface does not exist on this node | Create the parent interface on every node, or limit the workload to nodes that have it. |
| An IPAM error from Whereabouts or `host-local` | The range is full or the IPAM configuration is invalid | See [Two Pods Got the Same Address, or the Pool Ran Out](#two-pods-got-the-same-address-or-the-pool-ran-out). |
| A connection error to the Multus daemon socket | The Multus pod on this node is not running | Find the Multus pod on that node with `kubectl -n kube-system get pods -o wide` and read its log. |

### Pod Runs but Has No net1

Symptom: the pod is `Running`, but `ip link` inside it shows only `eth0`. Read the pod's annotations first. If the pod has no `k8s.v1.cni.cncf.io/network-status` annotation at all, Multus did not run for it, usually because the primary CNI removed or renamed `00-multus.conf`. If network-status lists `eth0` only, Multus ran but the pod did not ask for a network: the annotation is on the Deployment instead of the pod template, or its key is misspelled. For the first case, check the node's CNI directory:

```console
$ sudo ls /etc/cni/net.d
```

If you see `00-multus.conf.cilium_bak` and no `00-multus.conf`, Cilium renamed it. Set `cni.exclusive: false` as [Run Multus Beside Cilium or Calico](#run-multus-beside-cilium-or-calico) shows, then delete the Multus pod on that node so the DaemonSet recreates it and it writes the file again. Restart the affected pods; they get `net1` only when they are created again.

### Two Pods Got the Same Address, or the Pool Ran Out

Symptom: two pods on different nodes answer on the same address, or new pods fail with an IPAM error. Likely causes: the NAD uses `host-local` on several nodes, which keeps its state per node; a device outside the cluster uses an address in the range; the range is full of addresses held by deleted pods. Read the NAD's IPAM type:

```console
$ kubectl -n <namespace> get network-attachment-definition <name> -o jsonpath='{.spec.config}'
```

Read the Whereabouts allocations, which name the pod that holds each address:

```console
$ kubectl -n kube-system get ippools.whereabouts.cni.cncf.io -o yaml
```

Move multi-node NADs to Whereabouts, exclude addresses used outside the cluster with `exclude`, and check that the Whereabouts reconciler is running so stale allocations are released.

### The Node Cannot Reach Its Own macvlan Pods

Symptom: other hosts on the VLAN reach the pod, but the node it runs on cannot, and the pod cannot reach that node's address on the parent interface. Cause: the Linux kernel does not pass traffic between a macvlan parent and its macvlan children. This is expected behavior, not a fault. To let the node reach its pods, give the node its own macvlan interface on the same parent. Create it:

```console
$ sudo ip link add sensor-shim link eth0.100 type macvlan mode bridge
```

Give it an unused address in the pod range:

```console
$ sudo ip addr add 198.51.100.250/24 dev sensor-shim
```

Bring it up:

```console
$ sudo ip link set sensor-shim up
```

Make the shim permanent with the node's network configuration tool. Do not also put an address from that subnet on `eth0.100`, or the node has two routes to it.

### Small Packets Pass, Large Ones Stall

Symptom: `ping` works, but file transfers or large messages on `net1` hang. Cause: an MTU mismatch between the NAD, the parent interface, the switch and the far device. From a Linux host on the same VLAN, send the largest packet that fits a 1500-byte MTU without fragmentation (1472 bytes of data plus 28 bytes of headers) to the pod's `net1` address:

```console
$ ping -M do -s 1472 -c 3 <pod-net1-address>
```

A `message too long` error or no reply, while a small `ping` works, confirms the mismatch. Set one MTU everywhere on the VLAN, as [Set the MTU](#set-the-mtu) describes.

### VFs Not Created or the VF Resource Shows 0

Symptom: `kubectl get node <node> -o jsonpath='{.status.allocatable}'` shows no SR-IOV resource, or shows `0`. Likely causes, in order: the node does not carry the label that the policy and the config daemon select; the card is not on the supported list; the IOMMU or SR-IOV is off in firmware; the policy's `nicSelector` matches nothing. Read the node state, including the sync status and the last error:

```console
$ kubectl -n sriov-network-operator get sriovnetworknodestate <node> -o jsonpath='{.status.syncStatus}{"\n"}{.status.lastSyncError}{"\n"}'
```

Find the config daemon pod on that node:

```console
$ kubectl -n sriov-network-operator get pods -o wide --field-selector spec.nodeName=<node>
```

Read its log:

```console
$ kubectl -n sriov-network-operator logs <config-daemon-pod> --tail=100
```

On the node, compare `sriov_numvfs` with `sriov_totalvfs` under `/sys/class/net/<pf>/device/`. Fix the label, the firmware setting from [Check SR-IOV Hardware and Firmware](#check-sr-iov-hardware-and-firmware), or the selector. For `vfio-pci` pools, also load the `vfio-pci` module.

### Pods Pending on an SR-IOV Resource

Symptom: the pod stays `Pending` and its events say `Insufficient example.com/sensorvfs`. Likely causes: every VF in the pool is in use; the pod's resource name does not match the policy's prefix and `resourceName`; the free VFs are on nodes that lack free CPU or memory. Compare capacity with what is allocated:

```console
$ kubectl describe node <node> | grep -A 12 'Allocated resources'
```

Raise `numVfs`, fix the resource name, or free capacity on a node with VFs. A related failure comes after scheduling: with `topologyManagerPolicy: single-numa-node`, the kubelet rejects a pod whose CPUs and VF cannot fit on one NUMA node, and the pod shows `TopologyAffinityError`. Free a VF and CPUs on the same NUMA node, or ask for fewer CPUs.

### Multicast Does Not Arrive

Symptom: the sender transmits, but the pod receives nothing on its group. Likely causes, in order: the application joined the group on `eth0`; the switch's IGMP snooping has no querier and stopped forwarding; the sender is on another VLAN and no router forwards multicast; an SR-IOV VF filters the group. Check the pod's memberships:

```console
$ kubectl -n <namespace> exec <pod> -- cat /proc/net/igmp
```

The group must appear under `net1`. Fix the join as [Receive Multicast on a Secondary Interface](#receive-multicast-on-a-secondary-interface) shows, configure an IGMP querier on the VLAN, or set `trust: "on"` on the SriovNetwork for a VF that must receive many groups.

### Multus Stops Working After a CNI Upgrade

Symptom: after an upgrade of the primary CNI or the distribution, new pods get no `net1`, or stay in `ContainerCreating`. Likely causes: the primary CNI renamed `00-multus.conf` or wrote a new configuration file that Multus has not picked up; the CNI binary directory changed (on K3s before the October 2024 releases, the directory changed with each release). Check the configuration directory on a node, then read the Multus log:

```console
$ kubectl -n kube-system logs <multus-pod> --tail=100
```

Restart the Multus DaemonSet so every node regenerates its file:

```console
$ kubectl -n kube-system rollout restart ds/kube-multus-ds
```

On RKE2 the DaemonSet is `rke2-multus`. Then create a test pod to confirm `net1` returns.

### Multus Pods Restart With OOMKilled

Symptom: the thick plugin's pods restart, and `kubectl describe` shows `OOMKilled`. New pods on that node fail while the daemon is down. Cause: the upstream manifest limits the daemon container to `50Mi` of memory, which busy nodes can exceed. Raise the memory request and limit of the `kube-multus` container in your copy of the manifest, apply it, and watch memory with your monitoring; [the Prometheus manual](/docs/prometheus/) covers container memory metrics.

## Choosing a Secondary Network Type

Pick the simplest type that meets the need, because each step down this table adds hardware or operational work:

| Need | macvlan | ipvlan | bridge | SR-IOV |
| --- | --- | --- | --- | --- |
| Pod appears as its own host on a VLAN | Yes | Yes, with the node's MAC | Only if the bridge has a physical port | Yes |
| Works where the switch limits MACs per port | No | Yes | No | Depends on the card |
| Node reaches its own pods | Needs a shim interface | No | Yes | Yes, through the card |
| DHCP from the VLAN | Yes | No | Yes | Yes |
| Line-rate I/O and DPDK | No | No | No | Yes |
| Special hardware | None | None | None | Supported SR-IOV card, IOMMU |
| Pods per node | Limited by MAC table and addresses | Limited by addresses | Limited by addresses | Limited by VFs per port |

Start with macvlan and Whereabouts. Move to ipvlan when the network limits MAC addresses, to bridge when pods and the node must share a local segment, and to SR-IOV only when you have measured that the kernel path is too slow or too variable.

## Quick Reference

| Task | Command or Setting |
| --- | --- |
| Install Multus (thick, upstream) | `kubectl apply -f multus-daemonset-thick.yml` with the image pinned to `ghcr.io/k8snetworkplumbingwg/multus-cni:v4.3.2-thick` |
| Check Multus | `kubectl -n kube-system rollout status ds/kube-multus-ds` (RKE2: `ds/rke2-multus`) |
| Install Whereabouts | `helm install whereabouts oci://ghcr.io/k8snetworkplumbingwg/whereabouts-chart --version 0.9.4 --namespace kube-system` |
| Install the SR-IOV operator | `helm install sriov-network-operator oci://ghcr.io/k8snetworkplumbingwg/sriov-network-operator-chart --version 1.7.0 --namespace sriov-network-operator -f sriov-values.yaml` |
| Turn on Multus in RKE2 | `cni: [multus, canal]` in `/etc/rancher/rke2/config.yaml` |
| RKE2 thick plugin and Whereabouts | HelmChartConfig `rke2-multus`: `thickPlugin.enabled: true`, `rke2-whereabouts.enabled: true` |
| Cilium beside Multus (not RKE2) | Helm value `cni.exclusive: false` |
| Ask for a network | Pod annotation `k8s.v1.cni.cncf.io/networks: <nad>` |
| Name the interface | `<nad>@<ifname>` |
| Read the result | `kubectl get pod <pod> -o jsonpath='{.metadata.annotations.k8s\.v1\.cni\.cncf\.io/network-status}'` |
| List NADs | `kubectl get network-attachment-definitions -A` |
| Whereabouts allocations | `kubectl -n kube-system get ippools.whereabouts.cni.cncf.io -o yaml` |
| CNI files on a node | `sudo ls /etc/cni/net.d` and `ls /opt/cni/bin` |
| SR-IOV node state | `kubectl -n sriov-network-operator get sriovnetworknodestates` |
| VF capacity on a node (free plus assigned) | `kubectl get node <node> -o jsonpath='{.status.allocatable}'` |
| VFs requested by pods on a node | `kubectl describe node <node> \| grep -A 12 'Allocated resources'` |
| VF limits on a node | `cat /sys/class/net/<pf>/device/sriov_totalvfs` |
| Multicast memberships | `cat /proc/net/igmp` inside the pod |

| Value | Default or Limit |
| --- | --- |
| macvlan `mode` | `bridge` |
| ipvlan `mode` | `l2` |
| bridge plugin `bridge` | `cni0` (always set your own name) |
| macvlan and ipvlan `mtu` | Up to the parent's MTU |
| SR-IOV operator `resourcePrefix` (chart) | `openshift.io` |
| SR-IOV device plugin `resourcePrefix` (standalone) | `intel.com` |
| SriovNetworkNodePolicy `deviceType` | `netdevice` or `vfio-pci` |
| SriovNetworkNodePolicy `priority` | 0 to 99 |
| SriovNetwork `vlan` | 0 to 4094 |
| Multus `namespaceIsolation` | `false` |
| Cilium `cni.exclusive` | `true` |

## Sources

- [Multus CNI releases](https://github.com/k8snetworkplumbingwg/multus-cni/releases) and the [v4.3.2 README](https://github.com/k8snetworkplumbingwg/multus-cni/tree/v4.3.2): version, release date, thin and thick plugins, and the recommendation of the thick plugin.
- [Multus thick plugin](https://github.com/k8snetworkplumbingwg/multus-cni/blob/v4.3.2/docs/thick-plugin.md), [usage guide](https://github.com/k8snetworkplumbingwg/multus-cni/blob/v4.3.2/docs/how-to-use.md) and [configuration reference](https://github.com/k8snetworkplumbingwg/multus-cni/blob/v4.3.2/docs/configuration.md): shim and daemon design, annotation forms, `default-route`, `namespaceIsolation` and `globalNamespaces`.
- [Kubernetes network custom resource standard](https://github.com/k8snetworkplumbingwg/multi-net-spec): the NetworkAttachmentDefinition resource and the networks and network-status annotations.
- [CNI specification 1.1.0](https://github.com/containernetworking/cni/blob/v1.3.1/SPEC.md) and the [CNCF CNI project page](https://www.cncf.io/projects/container-network-interface-cni/): the plugin contract, `cniVersion` values and CNI's incubating status.
- [CNI reference plugins 1.10.0](https://github.com/containernetworking/plugins/releases/tag/v1.10.0) and the [plugin documentation](https://www.cni.dev/plugins/current/): macvlan, ipvlan, bridge, vlan and host-device fields and defaults, and the `static`, `host-local` and `dhcp` IPAM plugins.
- [Whereabouts v0.9.4](https://github.com/k8snetworkplumbingwg/whereabouts/tree/v0.9.4) and its [chart](https://github.com/k8snetworkplumbingwg/whereabouts/pkgs/container/whereabouts-chart): IPAM fields, the reconciler and the Helm install.
- [RKE2 Multus documentation](https://docs.rke2.io/networking/multus_sriov) and [RKE2 network options](https://docs.rke2.io/networking/basic_network_options): the `cni` list, HelmChartConfig values, version gates and the Cilium setting.
- [RKE2 v1.37.3+rke2r1 release](https://github.com/rancher/rke2/releases/tag/v1.37.3%2Brke2r1) and the [`rke2-multus` chart source](https://github.com/rancher/rke2-charts/tree/main-source/packages/rke2-multus): bundled Multus, Cilium and Calico versions, chart values and the air-gap image archive.
- [K3s Multus and IPAM plugins](https://docs.k3s.io/networking/multus-ipams): K3s paths, the split CRD chart and Whereabouts `configuration_path`.
- [SR-IOV Network Operator quick start](https://github.com/k8snetworkplumbingwg/sriov-network-operator/blob/v1.7.0/doc/quickstart.md), [supported hardware](https://github.com/k8snetworkplumbingwg/sriov-network-operator/blob/v1.7.0/doc/supported-hardware.md) and [chart](https://github.com/k8snetworkplumbingwg/sriov-network-operator/pkgs/container/sriov-network-operator-chart): Helm install, Pod Security label, policy and network fields, supported cards and drivers.
- [Cilium Helm reference](https://docs.cilium.io/en/stable/helm-reference/): `cni.exclusive` and its default.
- [Calico IP autodetection](https://docs.tigera.io/calico/latest/networking/ipam/ip-autodetection): pinning the interface Calico uses for node traffic.
- [MultiNetworkPolicy API](https://github.com/k8snetworkplumbingwg/multi-networkpolicy) and [multi-networkpolicy-iptables](https://github.com/k8snetworkplumbingwg/multi-networkpolicy-iptables): API versions, the `policy-for` annotation and implementation status.
- [Linux `ice` driver documentation](https://docs.kernel.org/networking/device_drivers/ethernet/intel/ice.html) and [PCI SR-IOV how-to](https://docs.kernel.org/PCI/pci-iov-howto.html): VF trust, spoof checking, VLAN and VF limits.
- [Docker macvlan driver](https://docs.docker.com/engine/network/drivers/macvlan/): the kernel restriction between a macvlan parent and its children, and the host macvlan interface workaround.
- [Kubernetes Topology Manager](https://kubernetes.io/docs/tasks/administer-cluster/topology-manager/) and [CPU management policies](https://kubernetes.io/docs/tasks/administer-cluster/cpu-management-policies/): `single-numa-node`, `topologyManagerScope` and the static CPU policy.
- [ValidatingAdmissionPolicy](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/): the built-in admission policy used to gate the networks annotation.
- [KubeVirt interfaces and networks](https://kubevirt.io/user-guide/network/interfaces_and_networks/): Multus secondary networks for VMs and SR-IOV live migration.
- [DPDK Linux drivers guide](https://doc.dpdk.org/guides/linux_gsg/linux_drivers.html): binding whole network devices or VFs to `vfio-pci` for DPDK.
- [Kubernetes device plugins](https://kubernetes.io/docs/concepts/extend-kubernetes/compute-storage-net/device-plugins/): how a device plugin advertises healthy devices as node capacity and allocatable resources.
- [Kubernetes Services without selectors](https://kubernetes.io/docs/concepts/services-networking/service/#services-without-selectors): Services backed by EndpointSlices that you manage yourself.
- [kind configuration](https://kind.sigs.k8s.io/docs/user/configuration/): the `Cluster` configuration file and its `nodes` roles.

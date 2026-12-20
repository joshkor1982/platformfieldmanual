---
title: "Bare Metal and Hypervisors Field Manual"
description: "Choose how Kubernetes runs on servers you own, pick a hypervisor, node operating system and distribution, describe clusters as data with Cluster API and OpenTofu, and fix nodes that will not boot, join or migrate."
sidebar:
  label: "Bare Metal and Hypervisors"
  order: 45
---

Download the [Bare Metal and Hypervisors PDF](/field-manuals/bare_metal_hypervisors.pdf) for offline use, the [EPUB](/field-manuals/epub/bare_metal_hypervisors.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#bare-metal-and-hypervisors-field-manual).

## About This Manual

This manual helps you choose the layer beneath Kubernetes on hardware you own: Kubernetes directly on the servers, in virtual machines on a hypervisor, or on a hyperconverged platform. It compares the options, the node operating systems and the Kubernetes distributions that go with them, then shows how to describe clusters with Cluster API and OpenTofu and maintain the hosts beneath them. It is for platform engineers who must stand up clusters on hardware they own; read [the Networking manual](/docs/networking/) and [the Kubernetes manual](/docs/kubernetes/) first. To choose a design, start at [Choose How Kubernetes Runs on Your Hardware](#choose-how-kubernetes-runs-on-your-hardware). To build clusters from files in Git, go to [Deploy Cluster API](#deploy-cluster-api). When a node will not boot, join or move, go to [Failure Modes and Fixes](#failure-modes-and-fixes). Neighboring topics have their own manuals:

- BMCs, PXE boot and bare-metal provisioning: [the Servers and Out-of-Band Management manual](/docs/servers_oob/)
- Small devices at remote sites: [the Edge Hardware manual](/docs/edge_hardware/)
- VMs inside Kubernetes: [the KubeVirt manual](/docs/kubevirt/)
- Node hardening: [the Node and VM Hardening manual](/docs/node_hardening/)

Every version, license, price and status here was checked against official project and vendor sources on 2026-12-12, and each product's version on that date appears beside it in the sections that follow. CNCF (Cloud Native Computing Foundation) maturity levels on cncf.io that day: KubeVirt, Rook and Cilium are graduated; Metal3, Flatcar and Longhorn are incubating; Kairos, k3s, k0s, Tinkerbell, MetalLB and OpenTofu are sandbox. Talos, Proxmox VE, LXD, Incus and Harvester are not CNCF projects, and Cluster API is a Kubernetes subproject. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

Kubernetes schedules containers onto nodes, but it does not create the nodes. On a public cloud, the provider creates a node when you ask for one. On hardware you own, you build that layer yourself. It has three parts, and you choose each one:

| Part | What It Does | Examples |
| --- | --- | --- |
| Virtualization layer (optional) | Splits a physical server into virtual machines (VMs) with their own kernel, CPU and memory limits. | Proxmox VE, vSphere, Harvester, plain KVM |
| Node operating system | The Linux system on each node, physical or virtual. | Ubuntu, RHEL, Talos Linux, Flatcar |
| Kubernetes distribution | The packaged control plane, kubelet and defaults that turn machines into a cluster. | kubeadm, k3s, RKE2, k0s |

A few terms carry the rest of the manual:

- A **hypervisor** runs VMs. A type 1 hypervisor runs directly on the hardware. KVM (Kernel-based Virtual Machine) is the hypervisor built into the Linux kernel; QEMU is the program that emulates each VM's devices and uses KVM for speed. Proxmox VE, Harvester, MicroCloud, Incus and OpenStack all run VMs with KVM and QEMU. VMware ESXi is a separate, proprietary type 1 hypervisor.
- **Hyperconverged** means the same servers provide compute, storage and networking, managed as one product. For example, three servers run VMs and also pool their disks into one replicated store with Ceph, so a VM's disk survives the loss of any one server.
- **Failure scope** is how much stops when one part fails. When one server holds three control-plane VMs, the failure scope of that server is the whole control plane.
- **Declarative** means you write down the result you want, and a program compares it with what exists and makes the changes. Cluster API and OpenTofu, later in this manual, work this way.

A concrete case: you have five rack servers. Option one installs Talos Linux on all five and builds one cluster. Option two installs Proxmox VE on all five, pools their disks with Ceph, and runs three clusters as VMs: production, staging and a lab. Option three installs Harvester and creates guest clusters from its interface. Each option is valid. The next section shows what each one costs.

## Choose How Kubernetes Runs on Your Hardware

This decision sets your operations work for years, so make it first, before you pick products. The table compares the three ways for a typical small site of three to ten servers.

| Factor | Kubernetes on Bare Metal | Kubernetes in VMs on a Hypervisor | Hyperconverged Platform |
| --- | --- | --- | --- |
| What you run | A node OS and a distribution on each server | A hypervisor on each server, node VMs on top | One product that runs VMs, storage and often Kubernetes |
| Operations | Fewest layers. Node replacement means reinstalling a server. | Two layers to patch and monitor. New nodes are VM clones in minutes. | One vendor upgrade path for several layers; less choice inside it. |
| Isolation between clusters | One cluster per set of servers, or shared nodes with namespaces | Strong: each cluster has its own kernels and VMs | Strong, as on a hypervisor |
| Density | One cluster uses the whole server | Several clusters share servers; overhead per VM is a few GB of memory | As on a hypervisor, plus the platform's own control plane |
| Failure scope of one server | The nodes on that server | Every VM on that server, possibly in several clusters | As on a hypervisor; storage loses one replica |
| Hardware access (GPUs, NICs) | Direct | Needs PCI passthrough (giving one VM a physical device) or vGPU, which pins VMs to hosts | As on a hypervisor |
| Licensing | Free distributions available | Free (Proxmox VE, KVM) to per-core subscription (vSphere) | Free upstream (Harvester, MicroCloud); paid support |
| Air-gap fit | Good with an immutable OS and a local registry | Good; mirror hypervisor packages too | Good when the vendor ships offline installers |

Pick bare metal when you run one or two large clusters, need direct hardware access, or want the fewest layers. Pick a hypervisor when you need several clusters on few servers, fast node replacement, or VMs beside Kubernetes. Pick a hyperconverged platform when one team must run VMs, storage and clusters with the least integration work and accepts one vendor's choices.

Two rules apply whichever you pick. Both use quorum: the majority of voting members that must agree before a change is accepted. First, place voting members so that the loss of any one host leaves a majority. For the three-member control plane used in this manual, that means one member on each of three hosts. Second, check the same failure requirement at every layer separately: the hypervisor cluster, Ceph, etcd and your application replicas each have their own members and their own rule. The figure shows both rules on three servers that run Proxmox VE.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/bare_metal_hypervisors-light.svg" alt="Kubernetes in VMs on three physical servers that run Proxmox VE, one server per column. A management cluster runs Cluster API with the Proxmox provider, CAPMOX, and calls the Proxmox VE API on port 8006 to clone node VMs. Each server holds one control-plane VM of the production cluster and one Ceph disk, an OSD. The three control-plane VMs keep etcd in step with each other on port 2380, and Ceph copies each VM disk to the other servers. If one server fails, production loses one of three control-plane members and keeps quorum, and Ceph still holds two copies of every disk." width="760" height="437" loading="lazy" />
  <img class="fig-d" src="/diagrams/bare_metal_hypervisors-dark.svg" alt="" aria-hidden="true" width="760" height="437" loading="lazy" />
  <figcaption>Each server holds one production control-plane VM and one copy of every Ceph disk, so losing any one server leaves etcd and Ceph with two of three members.</figcaption>
</figure>

## Pick a Hypervisor or Virtualization Platform

If you chose VMs or a hyperconverged platform, this section helps you pick the product. Each entry says what it is, when to pick it, what it costs, and how Kubernetes runs on it.

### Proxmox VE

Proxmox VE is a Debian-based virtualization platform. It runs KVM virtual machines and LXC system containers (containers that run a full Linux system), stores disks on ZFS, LVM or Ceph, and joins hosts into a cluster managed from a web interface and a REST API. Version 9.3 (2026-11-25) is based on Debian 13.8 and ships kernel 7.0, QEMU 11.1, ZFS 2.4, and Ceph Tentacle 20.2.5 with Umbrella 21.2.0 as an option.

The source code is licensed under the GNU AGPL v3. Every feature works without payment. Subscriptions are sold per occupied CPU socket per year and differ only in repository access and support:

| Tier | Price per Socket per Year (net) | What It Adds |
| --- | --- | --- |
| Community | EUR 120 | Enterprise repository, forum support only |
| Basic | EUR 370 | Enterprise repository, 3 support tickets, one business day response |
| Standard | EUR 550 | Enterprise repository, 10 tickets, 4-hour response, remote SSH support |
| Premium | EUR 1,100 | Enterprise repository, unlimited tickets, 2-hour response |

Without a subscription, you use the `pve-no-subscription` repository. Proxmox describes it as suitable for testing and non-production use, because its packages are less tested than the enterprise repository's.

A Proxmox VE cluster uses Corosync to agree on membership. The documentation asks for at least three nodes for reliable quorum, and a QDevice (an external vote on a small separate machine) for two-node clusters. Corosync needs consistent low latency, so give it its own network, apart from storage and migration traffic. Proxmox Datacenter Manager 1.0 (2025-12-04) manages several clusters from one interface, and Proxmox Backup Server stores deduplicated VM backups.

Kubernetes runs on Proxmox VE as VMs cloned from a cloud-init template (a VM image that configures itself at first boot from supplied data). You create them by hand, with OpenTofu, or with the Cluster API provider for Proxmox; [Deploy Cluster API](#deploy-cluster-api) shows the last two. Run nodes as VMs, not LXC containers. A container shares the host kernel, so the kernel modules, sysctls and cgroup settings a node needs would change the host as well.

Pick Proxmox VE for a small to medium site that wants VMs and Ceph storage with no license cost and an optional support contract.

### Canonical MicroCloud and LXD

LXD is Canonical's manager for system containers and KVM virtual machines. MicroCloud is a set of snap packages (Canonical's self-contained package format) that installs LXD, MicroCeph (Ceph packaged as a snap) and MicroOVN (OVN, a software-defined network, packaged as a snap) together and joins machines into one cluster. MicroCloud 3.4 (released 2026-10-19) is an LTS release that ships with LXD 6.10 LTS. MicroCloud supports 1 to 50 machines. Production needs at least three, and Canonical recommends four for critical deployments, with two network interfaces per machine.

Canonical relicensed LXD from Apache 2.0 to AGPL-3.0 with LXD 5.20 in December 2023, and contributions require Canonical's contributor license agreement. The software is free to use; Canonical sells support through Ubuntu Pro.

Kubernetes runs on MicroCloud as LXD VMs. The Cluster API provider for Incus (CAPN, v0.9.1) also supports LXD and MicroCloud, so you can describe those VMs as Cluster API objects.

Pick MicroCloud when you run Ubuntu, want a small hyperconverged cluster set up in one guided step, and prefer Canonical support.

### Incus

Incus is a community fork of LXD, maintained by the Linux Containers project under Apache 2.0. It manages system containers and KVM VMs with the same model as LXD. Incus 7.0 LTS was released on 2026-05-01, and monthly feature releases continue (7.7.0 on 2026-11-27). It has no vendor subscription; support comes from the community or third parties. The Cluster API provider CAPN supports Incus.

Pick Incus when you want LXD's model under a permissive license, without a single vendor.

### Harvester

Harvester is SUSE's open-source hyperconverged platform, licensed under Apache 2.0, and sold with SUSE support as SUSE Virtualization. You install it from an ISO onto bare metal. It runs RKE2 (a Kubernetes distribution) underneath, KubeVirt for VMs and Longhorn for replicated storage, so every VM is a Kubernetes object, even though you manage it through Harvester's interface. The newest community release on the check date is v1.9.1 (2026-11-10).

The documented minimums for testing are 8 CPU cores with hardware virtualization, 32 GB of memory, 250 GB of SSD or NVMe disk, and 1 Gbps networking. Production needs 16 cores, 64 GB, 500 GB and 10 Gbps. Three nodes are required for high availability, replicated volumes and live migration. Harvester's supported installation target is bare-metal hardware that meets these minimums. Laptops and nested virtualization are unsupported, so evaluate it on supported hardware when you want to see the behavior you intend to run in production.

Kubernetes runs on Harvester as guest clusters: Rancher (SUSE's server for managing many clusters) creates RKE2 or k3s clusters from Harvester VMs, and the Harvester cloud provider and CSI driver (a Container Storage Interface plugin that connects Kubernetes to a storage system) give those clusters LoadBalancer Services and volumes. [The KubeVirt manual](/docs/kubevirt/) and [the Longhorn manual](/docs/longhorn/) cover the two components you debug most.

Pick Harvester when your team already runs Rancher or wants VMs managed with Kubernetes tools, and has servers that meet the minimums.

### VMware vSphere

vSphere is VMware's virtualization suite: the ESXi hypervisor and the vCenter management server. Its licensing changed after Broadcom completed its acquisition of VMware on 2023-11-22:

- On 2023-12-11, Broadcom ended the sale of perpetual licenses and of support renewals for them. Existing perpetual licenses keep working, but receive no updates once their support contract ends.
- VMware products are now sold as subscriptions in bundles, chiefly VMware Cloud Foundation (VCF) and VMware vSphere Foundation (VVF).
- The VVF product terms dated June 2026 define a per-core license with a minimum of 16 cores per processor. Every core counts, including cores disabled in firmware. A server with two 8-core processors therefore needs 32 core licenses.
- VCF 9.1, announced 2026-05-05, is the current release.

Broadcom's knowledge base also lists a free ESXi edition again from ESXi 8.0 Update 3e; read its terms before you plan around it. Kubernetes runs on vSphere as VMs created by the Cluster API provider for vSphere (CAPV, v1.17.0), or through the vSphere Kubernetes Service included in VCF.

Pick vSphere when you already run it, have staff and tooling for it, and the subscription cost fits. For a new build, price it against the alternatives first.

### Plain KVM With `libvirt`

libvirt is a library and daemon that manages KVM and QEMU VMs on one Linux host. You use it through `virsh`, `virt-install` and `virt-manager`. It has no cluster, shared storage or web interface of its own, so you add those yourself. libvirt 12.10.0 (2026-12-01) and QEMU 11.1 are current. Both are free software from the distribution's packages.

Pick plain libvirt for one or two hosts, labs and CI runners, or when you build your own tooling. List the VMs on a host:

```console
$ sudo virsh list --all
```

### OpenStack and Nutanix

Both are heavier options. OpenStack is an open-source cloud platform with many services (compute, block storage, networking, identity); its newest release is 2026.2 Hibiscus (2026-09-30). It suits large sites with a team to run it, and the Cluster API provider for OpenStack creates clusters on it. Nutanix is a commercial hyperconverged platform with its own hypervisor, AHV, sold as subscription licenses; a free Community Edition exists for evaluation. Choose either only when the scale or an existing contract justifies its operations cost.

## Pick a Node Operating System

With the machines in place, physical or virtual, each node needs an operating system. There are two families, and the choice changes how you upgrade and debug nodes. [The Node and VM Hardening manual](/docs/node_hardening/#pick-a-base-operating-system-for-nodes) compares them for security; this section compares them for building clusters.

A **general-purpose distribution** (Ubuntu, RHEL, Debian) plus a distribution such as kubeadm gives you a shell, a package manager and every familiar tool. You patch it in place, and you can install anything, so nodes drift apart over time unless configuration management such as [Ansible](/docs/ansible/) holds them in line.

An **immutable, API-managed OS** ships the whole system as one read-only image. You change it by applying a new configuration or a new image, and every node with the same configuration is identical. An A/B upgrade writes the new image to an inactive partition and reboots into it; if the boot fails, the node boots the previous image. You give up the package manager and often SSH.

| OS | Purpose and Scope | Configuration | Upgrade | License and Status |
| --- | --- | --- | --- | --- |
| Talos Linux v1.14.8 | An OS that exists only to run Kubernetes. No shell, no SSH; managed through an API with `talosctl`. | Machine configuration YAML | `talosctl upgrade`, A/B images | MPL-2.0; not CNCF |
| Kairos v4.9.1 | A meta-distribution: it turns an existing distribution (Ubuntu, Fedora, Alpine and others) into an immutable image, delivered as a container image. | `#cloud-config` YAML | `kairos-agent upgrade`, A/B with a recovery partition | Apache 2.0; CNCF sandbox since 2024-04-13 |
| Flatcar Stable 4757.2.5 | A minimal container host with a read-only `/usr`. | Ignition, written as Butane YAML | Automatic A/B updates | Apache 2.0 and BSD; CNCF incubating since 2024-08-02 |
| Fedora CoreOS 45 | Fedora's container host, the upstream of Red Hat's node OS. | Ignition, written as Butane YAML | Automatic image updates by stream | Free; Fedora project |
| Bottlerocket 1.71.0 | AWS's container OS. | TOML settings through an API | A/B images | Apache 2.0 and MIT; bare-metal Kubernetes variants are no longer supported |

Ignition is a tool that runs once at first boot and writes disks, files and users from a JSON file; Butane is the YAML form you write, which converts to Ignition JSON.

Talos is managed by Sidero Labs, which also sells Omni (v1.14.2), a management service for Talos clusters. Omni's server is under the Business Source License 1.1: free to self-host for non-production use, with a commercial license required for production. Talos itself needs no license.

Kairos runs a Kubernetes distribution (usually k3s) from the image and can also form clusters peer to peer. It also has a shell, which helps when you debug a node.

Choose Talos for nodes that run only Kubernetes and that you want identical and locked down. Choose Kairos when you want an immutable node built from a distribution your team already knows. Choose Flatcar or Fedora CoreOS for container hosts that may not run Kubernetes. Keep a general-purpose distribution when audits require vendor compliance tooling or nodes must run agents outside containers.

## Pick a Kubernetes Distribution

The distribution packages the control plane and the node agent. All of them run upstream Kubernetes components, so workloads move between them. The differences are in how you install, upgrade and back them up.

| Distribution | Purpose and Scope | Fits | Version on 2026-12-12 |
| --- | --- | --- | --- |
| kubeadm | The upstream tool that builds a cluster from packages you install. | General-purpose nodes; the default for Cluster API | Follows Kubernetes, v1.37.4 |
| k3s | One binary, small footprint; SQLite or embedded etcd. CNCF sandbox. | Edge, small clusters, Kairos | v1.37.3+k3s1 |
| RKE2 | SUSE's distribution with defaults that follow the CIS Kubernetes Benchmark (a published security checklist); embedded etcd. | Sites that need hardening guides; Harvester and Rancher | v1.37.3+rke2r1 |
| k0s | One binary with no host dependencies; started by Mirantis; CNCF sandbox since 2025-01-19. | Minimal hosts, controller and worker split | v1.37.4+k0s.0 |
| MicroK8s | Canonical's snap package; snap channels follow Kubernetes minor versions. | Ubuntu hosts, labs | Track per minor version |
| Talos | The Kubernetes distribution built into Talos Linux. | Immutable nodes | v1.14.8 defaults to Kubernetes v1.37.1 |

Kubernetes v1.38 is planned for 2026-12-16. Wait for the first patch release, and for your Cluster API and storage versions to list it as supported, before you move a production cluster. [The Kubernetes manual](/docs/kubernetes/) covers the cluster you get; [the Edge Hardware manual](/docs/edge_hardware/#join-an-edge-node-with-k3s) covers joining k3s agents.

## Describe Clusters as Data

You now know the parts. To build clusters the same way every time, describe them in files and let a program create and repair them. Two tools do this at this layer, and they work together.

**OpenTofu** (or Terraform) describes infrastructure in HCL, the HashiCorp configuration language. A provider talks to one API. The `bpg/proxmox` provider, for example, creates Proxmox VE VMs. You run `tofu plan` to see the changes and `tofu apply` to make them. It acts only when you run it. [The Terraform manual](/docs/terraform/) covers OpenTofu, which forked from Terraform in 2023 and is a CNCF sandbox project; OpenTofu 1.13.11 was current on the check date.

**Cluster API** describes Kubernetes clusters as Kubernetes objects. A **management cluster** runs the Cluster API controllers. You apply a `Cluster` object and its parts to it, and the controllers create the machines, install Kubernetes and keep the result matching the files. The cluster they create is a **workload cluster**. When a machine fails its health check, Cluster API replaces it without anyone running a command.

Cluster API splits the work among providers:

| Provider Type | Job | Examples |
| --- | --- | --- |
| Core | `Cluster`, `Machine`, `MachineDeployment` objects | `cluster-api` v1.15.0 |
| Bootstrap | Turns a machine into a Kubernetes node | kubeadm, Talos |
| Control plane | Runs and upgrades control-plane machines as a group | kubeadm (`KubeadmControlPlane`), Talos |
| Infrastructure | Creates the machine on a platform | Proxmox (CAPMOX v0.9.2), Metal3 (CAPM3 v1.14.3), vSphere (CAPV v1.17.0), Tinkerbell (CAPT v0.7.0), KubeVirt (CAPK v0.11.2), Incus and LXD (CAPN v0.9.1) |
| IPAM (IP address management) | Assigns node addresses without DHCP | in-cluster v1.1.1 |

Metal3 and Tinkerbell create machines on bare metal through the BMC; [the Servers and Out-of-Band Management manual](/docs/servers_oob/#use-a-provisioning-system) covers them. KubeVirt creates them as VMs inside another Kubernetes cluster.

Providers are released separately from the core, and each provider's README lists the core versions it was tested with. On the check date, the Proxmox provider v0.9.2 lists core v1.11 and v1.12, and v1.12 reached end of life on 2026-12-08 when v1.15.0 shipped. All of these versions speak the same `v1beta2` contract (the API version providers agree on), so `clusterctl` accepts v1.15.0 with CAPMOX v0.9.2: the controllers start and validate cluster objects. Run a full cluster build in a lab before you depend on any pair that the provider's own table does not list.

Use OpenTofu for long-lived things that change rarely: the hypervisor's networks, storage, templates and permissions. Use Cluster API for the clusters themselves, because it replaces failed machines and rolls upgrades node by node. Many teams use both: OpenTofu builds the platform, and Cluster API builds clusters on it. [The Cluster API manual](/docs/cluster_api/) covers running a fleet of those clusters: ClusterClass, upgrades, health checks, moving the management cluster and disconnected installs.

## Deploy Cluster API

This section installs Cluster API with the Proxmox provider into a management cluster, describes a workload cluster, and validates node configuration for Talos, Kairos and OpenTofu. Two methods apply: Helm through the Cluster API Operator, and manifests applied by `clusterctl`. Docker Compose does not apply, because Cluster API runs only as Kubernetes controllers. The hypervisors and node operating systems themselves install from ISO images onto hardware, which these methods do not cover; follow each vendor's installer guide for that step.

### Prepare a Management Cluster

The management cluster can be small: a single-node k3s or kind cluster works for a lab. Cluster API v1.15 supports management clusters on Kubernetes v1.34 to v1.37. Point every command at it explicitly with `--kubeconfig`, so that nothing reaches another cluster by accident. This manual uses `./mgmt.kubeconfig`.

The Proxmox provider image is published for `linux/amd64` only. A management cluster on ARM64 nodes, such as a laptop with an ARM processor, fails to pull it (see [The Provider Pod Shows ImagePullBackOff](#the-provider-pod-shows-imagepullbackoff)). Use AMD64 nodes.

The provider needs a Proxmox VE API token. On a Proxmox VE node, create a user for it:

```console
$ sudo pveum user add capmox@pve
```

The `PVEVMAdmin` role alone is not enough. Besides managing VMs, the provider reads node state, clones from a template, attaches VMs to a bridge, uploads a cloud-init ISO image and allocates disk space. The provider's least-privilege table grants each of these on the narrowest path. Do not fall back to the `Administrator` role to make provisioning work.

Create a role that holds only the `Sys.Audit` privilege:

```console
$ sudo pveum role add Sys.Audit -privs "Sys.Audit"
```

Create a role that holds only the `Datastore.AllocateSpace` privilege:

```console
$ sudo pveum role add Datastore.AllocateSpace -privs "Datastore.AllocateSpace"
```

Create a pool for the VMs the provider creates. A pool is a named group of VMs and storage that permissions can target:

```console
$ sudo pveum pool add capi
```

Create a pool for the templates the provider may clone:

```console
$ sudo pveum pool add templates
```

Grant the roles on these paths. `<iso-storage>` is a storage that accepts ISO images, where the provider uploads each VM's cloud-init ISO; give the provider a dedicated one. `<disk-storage>` is the storage that holds VM disks:

| Path | Role | Propagate | What It Allows |
| --- | --- | --- | --- |
| `/` | `Sys.Audit` | No | Read cluster state |
| `/nodes` | `Sys.Audit` | Yes | Read each node's state |
| `/pool/capi` | `PVEVMAdmin` | No | Create and manage VMs in the `capi` pool |
| `/pool/templates` | `PVETemplateUser` | No | Clone the templates in the `templates` pool |
| `/sdn/zones/localnetwork/vmbr0` | `PVESDNUser` | No | Attach VMs to the `vmbr0` bridge; append `/<vlan-id>` to allow only one VLAN |
| `/storage/<iso-storage>` | `PVEDataStoreAdmin` | No | Upload and remove cloud-init ISO images |
| `/storage/<disk-storage>` | `Datastore.AllocateSpace` | No | Allocate disk space when cloning |

Grant the first row. The other rows follow the same form, with `-propagate 1` only for `/nodes`:

```console
$ sudo pveum acl modify / -user capmox@pve -role Sys.Audit -propagate 0
```

Create the token. With `-privsep 0`, the token has exactly the user's permissions. The command prints the token secret once; store it in your secret store:

```console
$ sudo pveum user token add capmox@pve capi -privsep 0
```

Review the permissions the user ends up with on the VM pool:

```console
$ sudo pveum user permissions capmox@pve --path /pool/capi
```

You also need a VM template with cloud-init and the Kubernetes packages for the version you deploy. The provider recommends building it with the Kubernetes image-builder project's Proxmox builder. Add the template to the `templates` pool (VM ID 9000 in this manual's examples):

```console
$ sudo pveum pool modify templates --vms 9000
```

With these grants, every VM the provider creates must land in the `capi` pool. After you generate `cluster.yaml` in [Describe a Workload Cluster](#describe-a-workload-cluster), add `pool: capi` under `spec.template.spec` of both `ProxmoxMachineTemplate` objects. Build one lab cluster with the token and confirm that the machines provision before you rely on these grants; a missing permission shows up as described in [Cluster API Machines Stay in Provisioning](#cluster-api-machines-stay-in-provisioning).

The provider skips TLS verification of the Proxmox VE API by default: its `PROXMOX_INSECURE` setting defaults to `true`. Turn verification on before you give it production credentials. A private certificate authority (CA) is fine when you configure its root deliberately. After you install the provider with either method below, store the CA that signed the Proxmox VE API certificate in a Secret in the provider's namespace (`capmox-system` with `clusterctl`):

```console
$ kubectl create secret generic proxmox-root-cert -n capmox-system --from-file=root-ca.pem=./root-ca.pem --kubeconfig ./mgmt.kubeconfig
```

Save a patch for the provider's `capmox-controller-manager` Deployment that sets `PROXMOX_INSECURE` to `false`, mounts the Secret and points `--proxmox-root-cert-file` at it. The `args` list replaces the provider's own, so it repeats the default flags; keep any you changed at install. Save it as `capmox-tls.yaml`:

```yaml
spec:
  template:
    spec:
      containers:
      - name: manager
        args:
        - --leader-elect
        - --feature-gates=ClusterTopology=false
        - --diagnostics-address=:8443
        - --insecure-diagnostics=false
        - --v=0
        - --proxmox-root-cert-file=/var/lib/proxmox/certs/root-ca.pem
        env:
        - name: PROXMOX_INSECURE
          value: "false"
        volumeMounts:
        - name: proxmox-root-cert
          mountPath: /var/lib/proxmox/certs
          readOnly: true
      volumes:
      - name: proxmox-root-cert
        secret:
          secretName: proxmox-root-cert
```

Apply the patch:

```console
$ kubectl patch deployment capmox-controller-manager -n capmox-system --patch-file capmox-tls.yaml --kubeconfig ./mgmt.kubeconfig
```

With the Cluster API Operator, the operator owns the Deployment and can undo a manual patch, so carry the same change in the `InfrastructureProvider` object's `spec.manifestPatches` instead. In a lab, confirm that verification is on: with the patch applied, a Proxmox VE endpoint whose certificate the CA did not sign must fail with a certificate error in the provider logs.

### On Kubernetes With Helm

Choose Helm when a GitOps tool (a controller that applies what is in Git to a cluster) such as [Argo CD](/docs/argocd/) manages the management cluster, because the provider versions then live in a values file. The Cluster API Operator is a controller that installs and upgrades Cluster API providers from objects. The project publishes the official chart, [`capi-operator/cluster-api-operator` on Artifact Hub](https://artifacthub.io/packages/helm/capi-operator/cluster-api-operator). The [Helm manual](/docs/helm/) covers Helm itself.

The operator needs cert-manager first. Install it as [the cert-manager manual](/docs/cert_manager/#deploy-cert-manager) shows:

```console
$ helm install cert-manager oci://quay.io/jetstack/charts/cert-manager --version v1.21.3 --namespace cert-manager --create-namespace --set crds.enabled=true --kubeconfig ./mgmt.kubeconfig
```

Create the namespace for the operator:

```console
$ kubectl create namespace capi-operator-system --kubeconfig ./mgmt.kubeconfig
```

Store the Proxmox credentials in a Secret that the operator passes to the provider. Replace the values with your endpoint and token:

```console
$ kubectl create secret generic capmox-credentials -n capi-operator-system --from-literal=PROXMOX_URL=https://pve1.example.test:8006 --from-literal=PROXMOX_TOKEN='capmox@pve!capi' --from-literal=PROXMOX_SECRET=<token-secret> --kubeconfig ./mgmt.kubeconfig
```

Add the chart repository:

```console
$ helm repo add capi-operator https://kubernetes-sigs.github.io/cluster-api-operator
```

Update it:

```console
$ helm repo update capi-operator
```

Save a `values.yaml` that names each provider and pins its version:

```yaml
# values.yaml for capi-operator/cluster-api-operator 0.30.1
core:
  cluster-api:
    version: v1.15.0        # core Cluster API controllers
bootstrap:
  kubeadm:
    version: v1.15.0        # turns a Machine into a kubeadm node
controlPlane:
  kubeadm:
    version: v1.15.0        # runs control-plane machines as a group
infrastructure:
  proxmox:
    version: v0.9.2         # CAPMOX, creates VMs on Proxmox VE
ipam:
  in-cluster:
    version: v1.1.1         # assigns static node addresses
configSecret:
  name: capmox-credentials  # Secret with PROXMOX_URL, PROXMOX_TOKEN, PROXMOX_SECRET
  namespace: capi-operator-system
```

Install the chart:

```console
$ helm install capi-operator capi-operator/cluster-api-operator --version 0.30.1 --namespace capi-operator-system --create-namespace -f values.yaml --kubeconfig ./mgmt.kubeconfig
```

The operator creates one provider object per entry and installs each provider into its own namespace. Check that every provider reports its installed version and `Ready`:

```console
$ kubectl get coreproviders,bootstrapproviders,controlplaneproviders,infrastructureproviders,ipamproviders -A --kubeconfig ./mgmt.kubeconfig
```

### On Kubernetes With Manifests

Choose `clusterctl` when you manage the management cluster by hand or from a pipeline. `clusterctl init` downloads each provider's release manifests, installs cert-manager if it is missing, and applies them. Install `clusterctl` from the Cluster API release page; this example is for Linux on AMD64:

```console
$ curl -L --fail -o clusterctl https://github.com/kubernetes-sigs/cluster-api/releases/download/v1.15.0/clusterctl-linux-amd64
```

Install it into your path:

```console
$ sudo install -m 0755 clusterctl /usr/local/bin/clusterctl
```

`clusterctl` reads provider credentials from environment variables or from its `clusterctl.yaml` configuration file. Export the three Proxmox variables in your shell, reading the secret from your secret store, then initialize with every version pinned:

```console
$ clusterctl init --kubeconfig ./mgmt.kubeconfig --core cluster-api:v1.15.0 --bootstrap kubeadm:v1.15.0 --control-plane kubeadm:v1.15.0 --infrastructure proxmox:v0.9.2 --ipam in-cluster:v1.1.1
```

Confirm the controllers are running:

```console
$ kubectl get pods -A --kubeconfig ./mgmt.kubeconfig
```

To read or mirror the exact manifests `clusterctl` applies, render one provider to a file. The `--describe` flag lists its variables and images instead:

```console
$ clusterctl generate provider --infrastructure proxmox:v0.9.2 > capmox-components.yaml
```

### Describe a Workload Cluster

With the providers installed, a workload cluster is a set of objects. The provider ships templates; `clusterctl generate cluster` fills one from variables. Save the variables in `cluster-vars.yaml`. These are lab values; the address range must be free on the bridge's network:

```yaml
PROXMOX_SOURCENODE: "pve1"             # node that holds the VM template
TEMPLATE_VMID: "9000"                  # template to clone
ALLOWED_NODES: "[pve1,pve2,pve3]"      # nodes that may run cluster VMs
VM_SSH_KEYS: "ssh-ed25519 AAAA... admin@example.test"
CONTROL_PLANE_ENDPOINT_IP: "10.20.0.10" # virtual IP for the API server
NODE_IP_RANGES: "[10.20.0.20-10.20.0.60]"
GATEWAY: "10.20.0.1"
IP_PREFIX: "24"
DNS_SERVERS: "[10.20.0.2]"
BRIDGE: "vmbr0"
BOOT_VOLUME_DEVICE: "scsi0"
BOOT_VOLUME_SIZE: "50"
NUM_SOCKETS: "1"
NUM_CORES: "4"
MEMORY_MIB: "8192"
```

Generate a cluster with three control-plane VMs and two workers:

```console
$ clusterctl generate cluster lab --kubeconfig ./mgmt.kubeconfig --config cluster-vars.yaml --infrastructure proxmox:v0.9.2 --kubernetes-version v1.37.4 --control-plane-machine-count 3 --worker-machine-count 2 --target-namespace default > cluster.yaml
```

The file holds seven objects: a `Cluster`, a `ProxmoxCluster` (the endpoint and address pool), a `KubeadmControlPlane` (three control-plane machines, with kube-vip, a static pod that holds the shared API address), two `ProxmoxMachineTemplate` objects (VM size and template), a `MachineDeployment` (the workers) and a `KubeadmConfigTemplate`. The generated pod network is `192.168.0.0/16`; change `spec.clusterNetwork.pods.cidrBlocks` if that range overlaps your networks. Commit `cluster.yaml` to Git; it is now the definition of the cluster.

Ask the management cluster to validate the file without creating anything. The provider's webhooks check it, for example rejecting an address range that is not valid:

```console
$ kubectl apply --dry-run=server -f cluster.yaml --kubeconfig ./mgmt.kubeconfig
```

Every object reports `created (server dry run)` when the file is valid. Apply it:

```console
$ kubectl apply -f cluster.yaml --kubeconfig ./mgmt.kubeconfig
```

Watch the machines come up:

```console
$ clusterctl describe cluster lab --kubeconfig ./mgmt.kubeconfig
```

Write the new cluster's kubeconfig to a file:

```console
$ clusterctl get kubeconfig lab --kubeconfig ./mgmt.kubeconfig > lab.kubeconfig
```

The nodes report `NotReady` until you install a network plugin, such as [Cilium](/docs/cilium/), with `--kubeconfig ./lab.kubeconfig`.

### Validate a Talos Machine Configuration

To build nodes with Talos instead of kubeadm, you write a machine configuration and apply it to each node booted from the Talos image. Talos v1.14 generates its configuration as several YAML documents, one per concern (install disk, time servers, Kubernetes network and so on). You change it with patches that name the document kind. Save `patch.yaml`:

```yaml
apiVersion: v1alpha1
kind: UnattendedInstallConfig
provisioning:
  diskSelector:
    match: disk.dev_path == "/dev/nvme0n1"   # expression that picks the install disk
---
apiVersion: v1alpha1
kind: TimeSyncConfig
ntp:
  servers:
    - time.example.test                      # your site's time source
```

Install `talosctl` from the Talos release page. Then generate the configuration for a cluster named `lab` whose API endpoint is the virtual IP. The command also writes `talosconfig`, the client credentials:

```console
$ talosctl gen config lab https://10.20.0.10:6443 --kubernetes-version 1.37.4 --config-patch @patch.yaml --output-dir .
```

Validate the control-plane file for bare metal. `--strict` turns warnings into errors:

```console
$ talosctl validate --config controlplane.yaml --mode metal --strict
```

It prints `controlplane.yaml is valid for metal mode`. Validate `worker.yaml` the same way. A patch in the older single-document form (for example `machine.install.disk`) now conflicts with the generated documents, and `validate` names each conflict. The generated files hold the cluster's private keys, so store them as secrets, not in plain Git.

### Validate a Kairos Configuration

Kairos nodes read a cloud-config file at install. Save `cloud-config.yaml`; the first line is required:

```yaml
#cloud-config
hostname: k8s-node-{{ trunc 4 .MachineID }}
users:
  - name: kairos
    groups:
      - admin
    ssh_authorized_keys:
      - ssh-ed25519 AAAA... admin@example.test
install:
  device: auto
  reboot: true
k3s:
  enabled: true        # control-plane node; workers use the k3s-agent key
  args:
    - --disable=traefik
```

Validate it with `kairos-agent`, taken from the `kairos-agent` release archive for Linux:

```console
$ ./kairos-agent validate cloud-config.yaml
```

A valid file prints nothing and exits with status 0. A missing `#cloud-config` header, or a field of the wrong type, prints the error and exits with status 1.

### Define Proxmox VMs With OpenTofu

When you build nodes without Cluster API, describe the VMs with OpenTofu. This configuration clones three control-plane VMs from the same template onto three hosts, tags their network interface with VLAN 20, and gives each a static address. Save it as `main.tf`:

```hcl
terraform {
  required_version = ">= 1.10"
  required_providers {
    proxmox = {
      source  = "bpg/proxmox"
      version = "= 0.125.2"
    }
  }
}

# Credentials come from the environment:
# PROXMOX_VE_ENDPOINT and PROXMOX_VE_API_TOKEN.
provider "proxmox" {}

variable "nodes" {
  description = "Kubernetes node VMs to create, keyed by name."
  type = map(object({
    host    = string # Proxmox VE node that runs the VM
    vm_id   = number
    address = string # static address in CIDR form
  }))
  default = {
    "k8s-cp-1" = { host = "pve1", vm_id = 201, address = "10.20.0.21/24" }
    "k8s-cp-2" = { host = "pve2", vm_id = 202, address = "10.20.0.22/24" }
    "k8s-cp-3" = { host = "pve3", vm_id = 203, address = "10.20.0.23/24" }
  }
}

variable "ssh_public_key" {
  description = "Public key placed in the admin account of every node."
  type        = string
}

resource "proxmox_virtual_environment_vm" "node" {
  for_each  = var.nodes
  name      = each.key
  node_name = each.value.host
  vm_id     = each.value.vm_id
  tags      = ["kubernetes", "lab"]
  on_boot   = true

  clone {
    vm_id     = 9000   # cloud-init template VM
    node_name = "pve1" # node that holds the template
    full      = true
  }

  agent {
    enabled = true # needs qemu-guest-agent inside the template
  }

  cpu {
    cores = 4
    type  = "x86-64-v2-AES"
  }

  memory {
    dedicated = 8192
  }

  disk {
    datastore_id = "ceph-vm"
    interface    = "scsi0"
    size         = 50
  }

  network_device {
    bridge  = "vmbr0"
    vlan_id = 20
    model   = "virtio"
  }

  initialization {
    ip_config {
      ipv4 {
        address = each.value.address
        gateway = "10.20.0.1"
      }
    }
    dns {
      servers = ["10.20.0.2"]
    }
    user_account {
      username = "admin"
      keys     = [var.ssh_public_key]
    }
  }
}

output "node_addresses" {
  value = { for k, v in var.nodes : k => v.address }
}
```

Download the provider and write the lock file:

```console
$ tofu init
```

Check the configuration against the provider's schema. It prints `Success! The configuration is valid.`, and it names any argument the provider does not know:

```console
$ tofu validate
```

`tofu plan` and `tofu apply` then need the two `PROXMOX_VE_` variables set and a reachable Proxmox VE API. To clone across nodes, the template must be on shared storage or present on each node.

Everything in this section is a lab starting point. For production, run the management cluster with three control-plane nodes and back it up, because it now holds the definition of every cluster; keep API tokens and Talos keys in a secret store ([the Secrets manual](/docs/secrets/)); and turn on TLS verification in the Cluster API provider, which skips it by default, as [Prepare a Management Cluster](#prepare-a-management-cluster) shows ([the TLS Certificates manual](/docs/tls_certificates/) covers private certificate authorities).

## Plan Storage and Networking on Owned Hardware

A cloud gives you volumes and load balancers. On owned hardware you choose where data lives and how traffic reaches Services. Make these decisions before the first cluster, because changing them later means moving data.

### Choose Where Volumes Live

Three choices cover most sites:

| Option | Purpose and Scope | Fits | Failure Behavior |
| --- | --- | --- | --- |
| Local disks | Each volume lives on one node's disk (local path or local PV). | Databases that replicate themselves, caches, CI | Data is gone or unreachable while that node is down |
| Ceph | Replicated block, file and object storage across nodes. On a hypervisor, Ceph usually holds the VM disks; inside Kubernetes, [Rook](/docs/rook/) runs it. | VM disks, shared file systems, S3 | Survives node loss while a majority of monitors and `min_size` replicas remain |
| Longhorn | Replicated block storage that runs inside the cluster. | Block volumes without running Ceph | Survives node loss while one healthy replica remains |

On a hypervisor, decide which layer replicates. If Ceph on Proxmox VE already holds VM disks three times, running Longhorn inside those VMs with three replicas writes every byte nine times. Use one replicated layer, usually the lower one, and give pods volumes from it through its CSI driver. [The Capacity Math manual](/docs/capacity_math/#storage-redundancy) shows how to size the raw disks.

Small Ceph clusters need care. With three nodes and the default pool settings (three replicas, `min_size` 2), you can lose one node and keep writing. Lose two and writes stop until a node returns.

### Give LoadBalancer Services an Address

A Service of type `LoadBalancer` waits for something to assign it an address. On owned hardware, two common choices are:

- **MetalLB** (v0.16.2, CNCF sandbox): assigns addresses from pools you define and announces them with ARP on the local network (layer 2 mode; ARP is how hosts find the hardware address for an IP address) or with BGP (the protocol routers use to exchange routes).
- **Cilium LB-IPAM**: built into Cilium; assigns addresses from a `CiliumLoadBalancerIPPool` and announces them with BGP or layer 2 announcements. [The Cilium manual](/docs/cilium/#advertise-service-addresses-with-bgp) covers it.

Use the one that matches your network plugin. Reserve the address pool on the network so that DHCP never hands out the same addresses. On Harvester, the Harvester cloud provider fills this role for guest clusters.

### Bridge and Tag Node Traffic on the Host

On a hypervisor, each VM's network interface attaches to a Linux bridge on the host, a virtual switch that forwards frames between the VMs and a physical port. A VLAN-aware bridge carries several VLANs (separate layer 2 networks, identified by an 802.1Q tag) over one trunk port, and each VM interface sets its own tag. The switch port must allow the same VLANs. [The Network Switches manual](/docs/network_switches/#vlans-access-ports-and-trunks) covers the switch side.

On Proxmox VE, `/etc/network/interfaces` defines the bridge. This example makes `vmbr0` VLAN-aware and puts the host's own management address on VLAN 10:

```text
auto lo
iface lo inet loopback

iface eno1 inet manual

auto vmbr0
iface vmbr0 inet manual
        bridge-ports eno1
        bridge-stp off
        bridge-fd 0
        bridge-vlan-aware yes
        bridge-vids 2-4094

auto vmbr0.10
iface vmbr0.10 inet static
        address 10.10.0.11/24
        gateway 10.10.0.1
```

Keep the MTU (maximum transmission unit, the largest packet a link carries) the same on the switch, the bridge and the VM, or large transfers stall. Separate Corosync, Ceph and node traffic logically with VLANs. VLANs that share a saturated uplink still compete for its capacity, so protect Corosync latency with a dedicated physical link, or with a bandwidth and QoS (quality of service) policy that you design and test under load.

## Operate LXD and MicroCloud From the Command Line

[Canonical MicroCloud and LXD](#canonical-microcloud-and-lxd) explained what these products are. This section is the hands-on part: forming a MicroCloud, then the `lxc` commands you use every day to create, enter, snapshot and remove instances. LXD calls every guest an **instance**: a system container, which shares the host kernel, or a VM, which runs its own. Incus uses the same subcommands under the `incus` command. Run `lxc` as a member of the `lxd` group, or with `sudo`.

### Form a MicroCloud

MicroCloud installs as four snaps. Install `lxd`, `microceph`, `microovn` and `microcloud` on every machine from the channels the MicroCloud documentation lists for your release, then start the guided setup on one machine. It asks for the address that carries cluster traffic, which machines join, which disks go to local and Ceph storage, and which interface carries the uplink network:

```console
$ sudo microcloud init
```

On each other machine, start the join while `init` is waiting, and choose the cluster address the same way. The joining machine finds the initiator on the network, and `init` then lists the machines that reached out so you can pick them:

```console
$ sudo microcloud join
```

List the LXD cluster members and their state; every member should read `ONLINE`:

```console
$ lxc cluster list
```

Check the Ceph side of the cluster:

```console
$ sudo microceph status
```

Show the installed version and channel of each snap:

```console
$ snap list lxd microcloud microceph microovn
```

Snaps refresh themselves in the background by default, which the MicroCloud documentation calls undesired for MicroCloud and its components. Hold automatic refreshes right after installation, then upgrade on your own schedule as that documentation describes. Without a duration, the hold lasts until you release it:

```console
$ sudo snap refresh --hold lxd microcloud microceph microovn
```

### Create and Enter Instances

Launch an Ubuntu 24.04 VM with 4 vCPUs, 8 GiB of memory and a 100 GiB root disk. Leave out `--vm` to create a system container instead:

```console
$ lxc launch ubuntu:24.04 <name> --vm -c limits.cpu=4 -c limits.memory=8GiB -d root,size=100GiB
```

List instances with name, state, IPv4 address, type, snapshot count and the cluster member that runs each, one line per instance:

```console
$ lxc list -c ns4tSL -f compact
```

Wait for cloud-init inside the instance to finish before you install anything. On a VM, `lxc exec` works only once the LXD agent inside the guest has started, so a VM takes longer than a container to answer:

```console
$ lxc exec <name> -- cloud-init status --wait
```

Open a root shell inside the instance:

```console
$ lxc exec <name> -- bash
```

Copy a file into the instance; the destination is the instance name followed by the absolute path:

```console
$ lxc file push <local-file> <name>/root/<local-file>
```

Copy a file out of it:

```console
$ lxc file pull <name>/var/log/cloud-init-output.log .
```

When `lxc exec` cannot reach a VM, because its agent never started or its network is broken, attach to its serial console instead. Press Ctrl-a, then q, to detach:

```console
$ lxc console <name>
```

Show an instance's state, resources and the last lines of its log:

```console
$ lxc info <name> --show-log
```

### Change, Protect and Back Up Instances

Change a limit on an existing instance. Memory and CPU limits apply to a running container at once; a VM may need a restart:

```console
$ lxc config set <name> limits.memory=16GiB
```

Protect an instance that holds data from deletion; `lxc delete` then refuses until you set the key back to `false`:

```console
$ lxc config set <name> security.protection.delete=true
```

Take a snapshot before a risky change:

```console
$ lxc snapshot <name> <snapshot-name>
```

:::caution
Restoring a snapshot discards every change made to the instance since the snapshot was taken.
:::

Roll the instance back to the snapshot:

```console
$ lxc restore <name> <snapshot-name>
```

Export an instance and its snapshots to a file you can store elsewhere and import on another LXD server:

```console
$ lxc export <name> <name>-backup.tar.gz
```

:::caution
Deleting an instance destroys its root disk and snapshots. `--force` stops a running instance first.
:::

Delete an instance you no longer need:

```console
$ lxc delete --force <name>
```

### Inspect the Platform

List the storage pools:

```console
$ lxc storage list
```

Show one pool's used and total space:

```console
$ lxc storage info <pool>
```

List the networks:

```console
$ lxc network list
```

Show one network's configuration, such as its address range, NAT setting and, on MicroCloud, the uplink:

```console
$ lxc network show <network>
```

Show the default profile, which every new instance inherits unless you name another; it holds the root disk pool and the network interface:

```console
$ lxc profile show default
```

### Give Another Machine Access to LXD

To manage LXD from your workstation, the server must trust the workstation's client certificate. On a cluster member, create a one-time trust token for a named client:

```console
$ lxc config trust add --name <client-name>
```

On the workstation, add the server as a remote with that token:

```console
$ lxc remote add <remote-name> <token>
```

List instances on that remote; a remote name followed by a colon targets it in any `lxc` command:

```console
$ lxc list <remote-name>:
```

Remove access by deleting the client's entry from `lxc config trust list` when the person or machine no longer needs it.

## Run Lab VMs With `libvirt` and Multipass

Labs, CI runners and image tests need VMs on one machine, not a cluster. libvirt on a Linux host, introduced in [Plain KVM With `libvirt`](#plain-kvm-with-libvirt), and Canonical's Multipass on a laptop both boot a cloud image with your cloud-init user data in about a minute, which makes them the fastest way to test a node build before it reaches hardware.

### Manage VMs With `virsh`

Create a VM from a cloud image with `virt-install`. `backing_store` makes a new 20 GB disk that starts as a copy-on-write layer over the downloaded image, so the image stays untouched; `--cloud-init` hands the guest your user data; `--import` boots the disk instead of an installer:

```console
$ sudo virt-install --name <vm> --memory 4096 --vcpus 2 --import --disk size=20,backing_store=/var/lib/libvirt/images/<cloud-image>.qcow2 --osinfo linux2022 --cloud-init user-data=user-data --network network=default --noautoconsole
```

Show the addresses the VM took from libvirt's DHCP server:

```console
$ sudo virsh domifaddr <vm>
```

Attach to the VM's serial console. Press Ctrl-] to leave:

```console
$ sudo virsh console <vm>
```

Show the VM's state, CPU count and memory:

```console
$ sudo virsh dominfo <vm>
```

Ask the guest to shut down cleanly:

```console
$ sudo virsh shutdown <vm>
```

:::caution
`destroy` cuts the VM's power at once, like pulling the plug. It does not delete the VM, but unwritten data in the guest is lost.
:::

Force off a VM that ignores the shutdown request:

```console
$ sudo virsh destroy <vm>
```

Start it again:

```console
$ sudo virsh start <vm>
```

Start the VM whenever the host boots:

```console
$ sudo virsh autostart <vm>
```

Take a named snapshot before a risky change:

```console
$ sudo virsh snapshot-create-as <vm> <snapshot-name>
```

### Test a Node Build With Multipass

Multipass runs Ubuntu VMs on macOS, Windows and Linux with one command each. Launch Ubuntu 24.04 with your user data, the quickest test that a `user-data` file does what you meant before you write it to a card or a template:

```console
$ multipass launch 24.04 --name <name> --cpus 2 --memory 4G --disk 20G --cloud-init user-data
```

List the VMs and their addresses:

```console
$ multipass list
```

Confirm cloud-init finished cleanly inside the VM:

```console
$ multipass exec <name> -- cloud-init status --long
```

Open a shell in it:

```console
$ multipass shell <name>
```

:::caution
`--purge` deletes the VM and its disk permanently; nothing can recover them.
:::

Delete it and free its disk at once; without `--purge`, a deleted VM stays recoverable and keeps its disk:

```console
$ multipass delete --purge <name>
```

### Convert and Resize VM Disk Images

Disk images move between tools in different formats: raw images written to physical disks, QCOW2 (QEMU copy-on-write) for KVM, and others for other hypervisors. `qemu-img`, from the QEMU tools package, converts and resizes them. Show an image's format, virtual size and the space it uses on disk:

```console
$ qemu-img info <image>.qcow2
```

Convert a raw image into a QCOW2 image, which stores only the blocks in use; `-p` shows progress:

```console
$ qemu-img convert -p -f raw -O qcow2 <image>.raw <image>.qcow2
```

Convert a QCOW2 image back to raw, the form `dd` writes to a physical disk:

```console
$ qemu-img convert -p -f qcow2 -O raw <image>.qcow2 <image>.raw
```

:::caution
Never resize the image of a running VM, and never shrink an image whose filesystem still uses the space: both corrupt the guest's data.
:::

Add 20 GB to an image's virtual size, with the VM stopped:

```console
$ qemu-img resize <image>.qcow2 +20G
```

The guest sees a larger disk at its next boot, but its partition and filesystem keep their old size until you grow them, as [the Linux and systemd manual](/docs/linux_systemd/#grow-a-partition-and-its-filesystem) shows. Cloud images do that at boot through cloud-init.

## Run Day 2

Building the first cluster is the smaller job. This section covers the work that repeats: upgrading the layers under running clusters, replacing nodes, firmware, backups and running without internet access.

### Upgrade the Hypervisor Under Running Clusters

Each hypervisor upgrade reboots hosts, and every VM on a host goes with it. Prepare so that a host reboot costs each cluster at most one node:

1. Place control-plane VMs of one cluster on different hosts, and keep that rule in the platform. On Proxmox VE 9, a negative resource affinity rule keeps HA-managed VMs apart.
2. Before you upgrade a host, drain the Kubernetes nodes on it with `kubectl drain`, as [the Kubernetes manual](/docs/kubernetes/#maintain-nodes) shows.
3. Move or stop that host's VMs, upgrade and reboot it, check it, then uncordon the nodes.
4. Do one host at a time. Wait for Ceph to report `HEALTH_OK` before the next host.

On Proxmox VE, add the three control-plane VMs as HA resources, then keep them on separate hosts. Resource affinity rules are strict by default:

```console
$ sudo ha-manager rules add resource-affinity spread-lab-control-plane --affinity negative --resources vm:201,vm:202,vm:203
```

Before maintenance, check that every VM on the host has a valid destination under its affinity rules. Strict rules are mandatory: HA does not break them to place a VM. With three hosts, three strictly separated control-plane VMs cannot all run while one host is out, because the two remaining hosts each hold one already. Either add a fourth eligible host, or plan a controlled shutdown of the control-plane VM on that host and confirm that the remaining two etcd members keep quorum, as [the etcd manual](/docs/etcd/) shows.

Put the host into maintenance mode. HA moves the VMs that have a valid destination to other hosts:

```console
$ sudo ha-manager crm-command node-maintenance enable pve1
```

Maintenance mode requests the moves; it does not prove they succeeded. Check where every HA resource runs, and that none is left on `pve1` or in an error state, before you reboot the host:

```console
$ sudo ha-manager status
```

Upgrade the packages:

```console
$ sudo apt update
```

Install the upgrades:

```console
$ sudo apt full-upgrade
```

After the reboot, take the host out of maintenance mode:

```console
$ sudo ha-manager crm-command node-maintenance disable pve1
```

Major upgrades need more. For Proxmox VE 8 to 9, the upgrade guide requires the latest 8.4 first, Ceph upgraded to Squid 19.2 before the Proxmox upgrade, and a clean run of the checker script `pve8to9 --full`. Live migration from an older version to a newer one works; the reverse is not supported, so move VMs onto upgraded hosts, never back.

### Replace a Node

On a hypervisor with Cluster API, you replace a node by deleting its `Machine` object; the controller creates a new VM and joins it. With a `MachineHealthCheck`, Cluster API does this when a node stays unhealthy. Without Cluster API, drain the node, delete it from Kubernetes, remove the VM, and create a new one from the same template or OpenTofu definition. Never reuse a control-plane node's identity: remove the old etcd member and add the new one, as [the etcd manual](/docs/etcd/#add-remove-and-replace-members) shows.

On bare metal, the same rules apply, and the install is the slow step. An immutable OS shortens it: boot the image, apply the same configuration, and the node joins.

### Keep Firmware Current

Firmware (BIOS or UEFI, BMC, NIC and disk controller) sits below the hypervisor and has its own security fixes. Update it host by host, in the same drained window as a hypervisor upgrade. [The Servers and Out-of-Band Management manual](/docs/servers_oob/#update-firmware-across-a-fleet) covers the staged rollout.

### Back Up VMs and Clusters Differently

A VM backup and a cluster backup protect different things:

- **VM backups** (Proxmox Backup Server, `vzdump`, vSphere backup tools) copy whole disks. Use them for VMs that hold state outside Kubernetes, and for the management cluster.
- **Cluster backups** copy Kubernetes state: etcd snapshots ([the etcd manual](/docs/etcd/#back-up-and-restore-with-snapshots)) and namespace and volume backups with [Velero](/docs/velero/).

Do not restore one control-plane VM from a VM backup into a running cluster. Its etcd data is older than the other members' data, and it cannot rejoin as the same member. Replace it as a new member instead. Restore etcd from a snapshot only when you rebuild the whole control plane. [The Backup and Recovery manual](/docs/backup_recovery/) covers the rules for every backup.

### Run Without Internet Access

Every layer downloads something, so an air-gapped site must mirror each one:

- **Hypervisor packages.** Proxmox ships Proxmox Offline Mirror for its repositories; Ubuntu and RHEL have their own mirror tools.
- **Node images.** Mirror the Talos installer image, the Kairos image, or the VM template build inputs. A generated Talos configuration points at the public discovery service (`discovery.talos.dev`) and the public image factory (`factory.talos.dev`); point those at your own services or turn discovery off.
- **Cluster API.** `clusterctl` fetches provider manifests from GitHub. Its configuration file can point each provider at a local directory and rewrite image names to your registry.
- **Container images.** Every chart and manifest needs a local registry. [The Zarf manual](/docs/zarf/) packages them for transfer.

Test the air gap by building a cluster on a network with no route out. A build on a connected network proves nothing about offline use.

## Failure Modes and Fixes

Each entry starts from what you see. Work from the bottom layer up: hardware, hypervisor, VM, node OS, Kubernetes.

### A Node VM Cannot Reach the Cluster Network

Symptom: a new VM boots, but cannot reach its gateway or other nodes; Cluster API machines stay in `Provisioning`. Likely causes, in order: the VM's VLAN tag does not match the network, the bridge is not VLAN-aware, the switch port does not carry that VLAN, or the VM is on the wrong bridge. Check the VM's interface on Proxmox VE:

```console
$ sudo qm config <vmid> | grep ^net
```

Then list the VLANs the bridge passes on each port:

```console
$ bridge vlan show
```

The VM's tap interface (named `tap<vmid>i0`) must show the VM's VLAN, and the physical port must carry it too. Fix the tag in the VM or its template, add `bridge-vlan-aware yes` to the bridge, or add the VLAN to the switch trunk.

### VMs Go Read-Only After Losing Storage Nodes

Symptom: after one or more hosts fail, VM disks stop accepting writes, guests log I/O errors, and Linux file systems remount read-only. Cause: Ceph stopped I/O because fewer than `min_size` replicas of some data are available, or the monitors lost their majority. On a three-node cluster, losing two nodes does both. Read the cluster state:

```console
$ sudo ceph -s
```

Then name the affected placement groups (the units Ceph replicates data in) and the daemons that are down:

```console
$ sudo ceph health detail
```

Bring the failed hosts or OSDs (the Ceph daemons that store data, one per disk) back; Ceph resumes writes without other action. Do not lower `min_size` to 1 to restore writes, except as a documented last resort, because writes on one copy can be lost. After I/O resumes, reboot or remount the affected guests. [Writes Stop and Mons Are Down](/docs/rook/#writes-stop-and-mons-are-down) in the Rook manual covers the same failure inside Kubernetes.

### Proxmox VE Will Not Start or Change VMs After a Host Fails

Symptom: the web interface shows errors when you start, stop or edit a VM, and files under `/etc/pve` cannot be written. Cause: the Proxmox VE cluster lost quorum, so it makes its configuration read-only to prevent split decisions. Check quorum on a surviving node:

```console
$ sudo pvecm status
```

`Quorate: No` confirms it. Restore the failed hosts or the Corosync network. On a two-node cluster, add a QDevice so this does not recur. If the other hosts are permanently gone and you must act now, `pvecm expected 1` lowers the votes needed on this node; use it only when you are sure the other nodes are powered off, or two halves can change the same VM.

### A Talos Node Will Not Join

Symptom: a node boots Talos, but never appears in `kubectl get nodes`. Likely causes, in order: the cluster was never bootstrapped (`talosctl bootstrap` runs once, on one control-plane node), the node's configuration was generated from different secrets than the cluster's, the endpoint or virtual IP is unreachable, or the node's clock is wrong. Read the node's kernel and service messages:

```console
$ talosctl --talosconfig ./talosconfig -n <node-ip> -e <node-ip> dmesg
```

List the services and their state:

```console
$ talosctl --talosconfig ./talosconfig -n <node-ip> -e <node-ip> service
```

If `etcd` waits on every control-plane node, run `talosctl bootstrap` against one of them. If the kubelet reports certificate errors, apply the configuration from the same `gen config` run as the rest of the cluster. In an air gap, check that the node can reach the discovery service and installer image you configured.

### A Kairos Node Will Not Join

Symptom: a Kairos node installs and boots, but k3s does not start or the agent never registers. Likely causes: the cloud-config failed validation, so Kairos ignored part of it; the worker uses `k3s:` instead of `k3s-agent:`; or the server address or token is wrong. Validate the configuration you used:

```console
$ ./kairos-agent validate cloud-config.yaml
```

On the node, read the agent's log (the service is `k3s` on a server and `k3s-agent` on a worker):

```console
$ sudo journalctl -u k3s-agent --no-pager -n 100
```

Fix the key, server URL or token, and reinstall or upgrade the node with the corrected file.

### TLS Fails Because a VM's Clock Drifted

Symptom: kubelets, etcd or clients fail with `x509: certificate has expired or is not yet valid`, often after a VM was paused, restored from a snapshot or migrated. Cause: the guest clock is wrong, because nothing in the guest synchronizes time. Check the clock and synchronization state in the guest:

```console
$ timedatectl
```

On a node with chrony, read the offset from its time source:

```console
$ chronyc tracking
```

Run chrony in every guest, pointed at the site's time servers, and install the QEMU guest agent so the hypervisor can signal the guest after a pause. On Talos, set the servers with `TimeSyncConfig`, and read a node's time with `talosctl time`. [The Linux Hardening manual](/docs/linux_hardening/#time-sync-as-a-security-control) covers chrony; [the etcd manual](/docs/etcd/#clock-drift-warnings) covers etcd's clock warnings.

### Live Migration Fails

Symptom: moving a running VM to another host fails, or the VM stops on the target. Likely causes, in order: the VM uses CPU type `host` and the target CPU lacks a flag, the disk is on local storage, a PCI device is passed through, or the target runs an older hypervisor version. Read the CPU, disks and devices of the VM:

```console
$ sudo qm config <vmid>
```

Set the CPU type to the oldest model all hosts support, such as `x86-64-v2-AES`, which the Proxmox VE interface proposes for new VMs; the change takes effect at the next VM start. Move disks to shared storage, or migrate with `--with-local-disks`. VMs with passthrough devices cannot migrate live; drain the Kubernetes node and stop the VM instead. Migrate only from older to newer versions. Inside Kubernetes, [the KubeVirt manual](/docs/kubevirt/#live-migration-never-starts-or-never-completes) covers the same failure.

### KVM Is Missing Inside a VM

Symptom: inside a VM, `/dev/kvm` does not exist, so KubeVirt, a nested hypervisor lab or a VM-based CI job cannot start VMs. Cause: nested virtualization is off on the host, or the VM's CPU type hides the virtualization flags. On the host, check the KVM module (use `kvm_amd` on AMD processors):

```console
$ cat /sys/module/kvm_intel/parameters/nested
```

`Y` or `1` means it is on. Inside the VM, count the CPU virtualization flags:

```console
$ grep -cE 'vmx|svm' /proc/cpuinfo
```

To turn nesting on, set `options kvm-intel nested=Y` (or `options kvm-amd nested=1`) in a file under `/etc/modprobe.d/`, then reload the module or reboot the host with its VMs stopped. Set the VM's CPU type to `host` and restart the VM. Harvester does not support nested virtualization at all. [The KubeVirt manual](/docs/kubevirt/#virt-host-validate-fails-on-devkvm) covers the checks inside Kubernetes.

### Cluster API Machines Stay in Provisioning

Symptom: `clusterctl describe cluster` shows machines that never become ready. Likely causes, in order: the provider cannot reach or log in to the hypervisor API, the template VM ID does not exist on the source node, the address pool is exhausted, or the VM boots but cannot reach the control-plane endpoint to join. Show the condition on each object:

```console
$ clusterctl describe cluster lab --show-conditions all --kubeconfig ./mgmt.kubeconfig
```

Read the provider's log:

```console
$ kubectl logs -n capmox-system deploy/capmox-controller-manager --tail=100 --kubeconfig ./mgmt.kubeconfig
```

Fix the credentials or template ID, widen `NODE_IP_RANGES`, or fix the VM network as in [A Node VM Cannot Reach the Cluster Network](#a-node-vm-cannot-reach-the-cluster-network). If the VM exists and has an address, read its cloud-init log through the Proxmox console.

### The Provider Pod Shows ImagePullBackOff

Symptom: after `clusterctl init` or a Helm install, the `capmox-controller-manager` pod stays in `ImagePullBackOff`, and `clusterctl init --wait-providers` times out. Cause: the event says `no match for platform in manifest`, because the image is published for `linux/amd64` only and the management cluster runs on ARM64 nodes. Read the event:

```console
$ kubectl describe pod -n capmox-system -l control-plane=controller-manager --kubeconfig ./mgmt.kubeconfig
```

Run the management cluster on AMD64 nodes. On a mixed cluster, add a node selector for `kubernetes.io/arch: amd64` to the provider's Deployment.

### `lxc exec` Fails on a New VM

Symptom: right after `lxc launch --vm`, `lxc exec` fails with `LXD VM agent isn't currently running`, or the VM never shows an IPv4 address in `lxc list`.

Likely causes, in order: the VM is still booting, and the LXD agent inside it starts only late in boot; the image is not a cloud image with the agent support LXD expects; the guest's network or cloud-init configuration failed. Wait a minute and try again, then attach to the serial console to watch the boot:

```console
$ lxc console <name>
```

A login prompt with no address points at the instance's network or the profile's network device; compare it with `lxc profile show default`. A boot that stops before the login prompt points at the image or the root disk. Images from the `ubuntu:` and `images:` remotes include agent support; a custom image needs it added.

### LoadBalancer Services Stay Pending on Bare Metal

Symptom: a Service of type `LoadBalancer` shows `<pending>` in `EXTERNAL-IP`. Cause: nothing assigns addresses; bare metal has no cloud load balancer. List the Services that wait:

```console
$ kubectl get svc -A --field-selector spec.type=LoadBalancer
```

Install MetalLB or enable Cilium LB-IPAM with an address pool, as [Give LoadBalancer Services an Address](#give-loadbalancer-services-an-address) describes. If an address is assigned but unreachable, check the layer 2 or BGP announcement in [the Cilium manual](/docs/cilium/#loadbalancer-service-stays-pending).

## Choosing a Platform

Most sites fit one of these cases:

| Situation | Start With |
| --- | --- |
| One or two clusters, GPUs or fast NICs, a team that wants few layers | Bare metal with Talos or Kairos, Metal3 or Tinkerbell for provisioning |
| Several clusters on three to ten servers, no license budget | Proxmox VE with Ceph, Cluster API or OpenTofu for nodes |
| An Ubuntu shop that wants guided setup and vendor support | MicroCloud |
| A team already on Rancher that wants VMs as Kubernetes objects | Harvester |
| An existing vSphere estate with staff and contracts | vSphere with CAPV; price renewals against the others |
| One or two hosts, labs and CI | KVM with libvirt, or Incus |

Whatever you choose, place the voting members of each layer so that losing any one host leaves a majority, keep one replicated storage layer, and describe every cluster in files.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `clusterctl init --kubeconfig ./mgmt.kubeconfig --core cluster-api:v1.15.0 --bootstrap kubeadm:v1.15.0 --control-plane kubeadm:v1.15.0 --infrastructure proxmox:v0.9.2 --ipam in-cluster:v1.1.1` | Install Cluster API and the Proxmox provider |
| `helm install capi-operator capi-operator/cluster-api-operator --version 0.30.1 --namespace capi-operator-system --create-namespace -f values.yaml` | Install providers through the Cluster API Operator |
| `clusterctl generate provider --infrastructure proxmox:v0.9.2 --describe` | List a provider's variables and images |
| `clusterctl generate cluster <name> --infrastructure proxmox:v0.9.2 --kubernetes-version v1.37.4 --config cluster-vars.yaml` | Render a workload cluster |
| `kubectl apply --dry-run=server -f cluster.yaml` | Validate a cluster file against the management cluster |
| `clusterctl describe cluster <name> --show-conditions all` | Machine and condition tree |
| `clusterctl get kubeconfig <name>` | Kubeconfig for a workload cluster |
| `talosctl gen config <name> https://<vip>:6443 --config-patch @patch.yaml` | Generate Talos machine configuration |
| `talosctl validate --config controlplane.yaml --mode metal --strict` | Validate a Talos configuration |
| `talosctl -n <node-ip> -e <node-ip> service` | Talos service state on one node |
| `kairos-agent validate cloud-config.yaml` | Validate a Kairos cloud-config |
| `tofu init` then `tofu validate` | Check an OpenTofu configuration |
| `sudo pvecm status` | Proxmox VE cluster quorum |
| `sudo ha-manager crm-command node-maintenance enable <node>` | Move HA VMs off a Proxmox VE host |
| `sudo ha-manager rules add resource-affinity <rule> --affinity negative --resources vm:<id>,vm:<id>` | Keep VMs on separate hosts |
| `sudo qm config <vmid>` | A Proxmox VE VM's CPU, disks and network |
| `bridge vlan show` | VLANs on each bridge port |
| `sudo ceph -s` and `sudo ceph health detail` | Ceph state and the reason for warnings |
| `sudo virsh list --all` | VMs on a libvirt host |
| `cat /sys/module/kvm_intel/parameters/nested` | Nested virtualization on an Intel host |
| `lxc launch ubuntu:24.04 <name> --vm -c limits.cpu=4 -c limits.memory=8GiB -d root,size=100GiB` | Create an LXD VM |
| `lxc list -c ns4tSL -f compact` | Instances, addresses and cluster members |
| `lxc exec <name> -- cloud-init status --wait` | Wait for an instance's first boot |
| `lxc snapshot <name> <snap>`, `lxc restore <name> <snap>` | Snapshot and roll back an instance |
| `lxc cluster list` | MicroCloud and LXD cluster members |
| `sudo snap refresh --hold lxd microcloud microceph microovn` | Stop automatic snap refreshes on a cluster |
| `sudo virsh domifaddr <vm>` | A libvirt VM's addresses |
| `multipass launch 24.04 --name <name> --cloud-init user-data` | Test user data in a local VM |
| `qemu-img convert -p -f raw -O qcow2 <in> <out>` | Convert a disk image |

| Fact | Value on 2026-12-12 |
| --- | --- |
| Proxmox VE subscription | EUR 120 to 1,100 per socket per year; all features free under AGPL v3 |
| vSphere Foundation license | Subscription, per core, minimum 16 cores per processor |
| Harvester minimum (test) | 8 cores, 32 GB, 250 GB, 3 nodes for HA |
| MicroCloud size | 1 to 50 machines; 3 for production, 4 for critical |
| Cluster API support | Latest two minor versions (v1.15, v1.14); v1.13 in maintenance |
| Smallest size that survives one host failure | 3 hosts at every quorum layer |

## Sources

- [Proxmox VE roadmap](https://pve.proxmox.com/wiki/Roadmap): version 9.3, release date, Debian base, kernel, QEMU, ZFS and Ceph versions.
- [Proxmox VE pricing](https://www.proxmox.com/en/proxmox-virtual-environment/pricing): subscription tiers, prices per socket and what each includes.
- [Proxmox VE licensing](https://pve.proxmox.com/wiki/Licensing) and [package repositories](https://pve.proxmox.com/wiki/Package_Repositories): AGPL v3 and the no-subscription repository's intended use.
- [Proxmox VE cluster manager](https://pve.proxmox.com/pve-docs/chapter-pvecm.html): three nodes for reliable quorum, QDevice, Corosync latency and a dedicated physical network for it.
- [Proxmox VE high availability](https://pve.proxmox.com/pve-docs/chapter-ha-manager.html): maintenance mode, strict resource affinity rules and `ha-manager status`.
- [Proxmox VE virtual machines](https://pve.proxmox.com/pve-docs/chapter-qm.html): CPU types, `x86-64-v2-AES` and live migration limits.
- [Upgrade from Proxmox VE 8 to 9](https://pve.proxmox.com/wiki/Upgrade_from_8_to_9): `pve8to9`, Ceph Squid first, migration direction.
- [Nested virtualization on Proxmox VE](https://pve.proxmox.com/wiki/Nested_Virtualization): module parameter and CPU type.
- [MicroCloud requirements](https://canonical.com/microcloud/docs/latest/reference/requirements/): machine counts, disks and network interfaces.
- [MicroCloud 3.4.0 release notes](https://canonical.com/microcloud/docs/latest/reference/release-notes/release-notes-3.4.0/): LTS status of track 3.
- [LXD relicensing announcement](https://stgraber.org/2023/12/12/lxd-now-re-licensed-and-under-a-cla/): AGPL-3.0 and the contributor agreement from LXD 5.20.
- [Incus releases](https://github.com/lxc/incus/releases): 7.0 LTS and 7.7.0, Apache 2.0.
- [Harvester requirements](https://docs.harvesterhci.io/v1.9/install/requirements) and [releases](https://github.com/harvester/harvester/releases): hardware minimums, three-node HA, unsupported laptops and nested virtualization, v1.9.1.
- [Broadcom on the VMware business transformation](https://news.broadcom.com/news/vmware-by-broadcom-business-transformation): end of perpetual license sales on 2023-12-11.
- [VMware vSphere Foundation product terms, June 2026](https://ftpdocs.broadcom.com/cadocs/0/VVF_SPD_June2026.pdf): per-core subscription with a 16-core minimum per processor.
- [VMware Cloud Foundation 9.1 FAQ](https://www.vmware.com/docs/vmware-cloud-foundation-9-1-general-faqs): the current VCF release.
- [Broadcom knowledge base 399823](https://knowledge.broadcom.com/external/article/399823/vmware-esxi-80-update-3e-now-has-a-Free-Hypervisor): free ESXi edition with 8.0 Update 3e.
- [libvirt news](https://libvirt.org/news.html) and [QEMU download](https://www.qemu.org/download/): current libvirt and QEMU releases.
- [OpenStack releases](https://releases.openstack.org/): 2026.2 Hibiscus.
- [Talos CLI reference](https://docs.siderolabs.com/talos/v1.14/reference/cli/) and [releases](https://github.com/siderolabs/talos/releases): `gen config`, `validate` modes, v1.14.8.
- [Omni licensing](https://docs.siderolabs.com/omni/self-hosted/production-vs-non-production): Business Source License and production use.
- [Kairos upgrades](https://kairos.io/docs/upgrade/) and [configuration reference](https://kairos.io/docs/reference/configuration/): A/B images, recovery partition, cloud-config format.
- [CNCF projects](https://www.cncf.io/projects/): maturity levels for Kairos, Flatcar, k3s, k0s, Metal3, Tinkerbell, MetalLB, OpenTofu, KubeVirt, Longhorn, Rook and Cilium.
- [Fedora CoreOS download](https://fedoraproject.org/coreos/download?stream=stable) and [Flatcar releases](https://www.flatcar.org/releases): current stable streams.
- [Cluster API book: versions](https://cluster-api.sigs.k8s.io/reference/versions.html) and [releases](https://github.com/kubernetes-sigs/cluster-api/releases): support policy, management cluster Kubernetes versions, v1.15.0.
- [Cluster API provider for Proxmox VE](https://github.com/ionos-cloud/cluster-api-provider-proxmox): compatibility table, variables, templates and v0.9.2.
- [CAPMOX v0.9.2 advanced setups](https://github.com/ionos-cloud/cluster-api-provider-proxmox/blob/v0.9.2/docs/advanced-setups.md): least-privilege permission table, `PROXMOX_INSECURE` default and `--proxmox-root-cert-file`.
- [`pveum` manual page](https://pve.proxmox.com/pve-docs/pveum.1.html): `role add`, `pool add`, `pool modify --vms`, `acl modify` and `user permissions`.
- [Cluster API Operator chart on Artifact Hub](https://artifacthub.io/packages/helm/capi-operator/cluster-api-operator): the official chart and its values.
- [`bpg/proxmox` provider VM resource](https://github.com/bpg/terraform-provider-proxmox/blob/main/docs/resources/virtual_environment_vm.md): clone, network, disk and initialization arguments.
- [OpenTofu releases](https://github.com/opentofu/opentofu/releases): version 1.13.11.
- [MetalLB](https://metallb.io/): layer 2 and BGP modes, v0.16.2.
- [LXD documentation](https://documentation.ubuntu.com/lxd/latest/): instances, snapshots, trust tokens, `lxc` command reference.
- [MicroCloud documentation](https://documentation.ubuntu.com/microcloud/latest/microcloud/): `microcloud init` and `join`, snap channels and upgrades.
- [snap refresh holds](https://snapcraft.io/docs/managing-updates): `snap refresh --hold` for named snaps.
- [virt-install manual page](https://github.com/virt-manager/virt-manager/blob/main/man/virt-install.rst) and [virsh manual page](https://libvirt.org/manpages/virsh.html): `--cloud-init`, `backing_store`, `domifaddr`, `destroy` and snapshots.
- [Multipass documentation](https://documentation.ubuntu.com/multipass/en/latest/): `launch --cloud-init`, `exec` and `delete --purge`.
- [qemu-img documentation](https://www.qemu.org/docs/master/tools/qemu-img.html): `info`, `convert` and `resize`.

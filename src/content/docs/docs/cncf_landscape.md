---
title: "CNCF Landscape Field Manual"
description: "Every graduated and incubating CNCF project, grouped by area, with what it replaces and the first problem teams hit after they adopt it."
sidebar:
  label: "CNCF Landscape"
  order: 125
---

Download the [CNCF Landscape PDF](/field-manuals/cncf_landscape.pdf) for offline use, the [EPUB](/field-manuals/epub/cncf_landscape.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cncf-landscape-field-manual).

## About This Manual

This manual covers the open source projects that the Cloud Native Computing Foundation (CNCF) hosts: every graduated project and every incubating project, grouped by the job each one does. For each project it says what the project is, when to adopt it, what it replaces, and an operational risk to assess before adoption (the gotcha). It does not cover sandbox projects or the commercial products on the landscape map, and it does not teach any project in depth. Where the library has a manual for a project, such as [the Kubernetes manual](/docs/kubernetes/) or [the Cilium manual](/docs/cilium/), this manual links to it. [The Platform Engineering manual](/docs/platform_engineering/#build-buy-or-adopt) covers whether to adopt open source at all.

It is for engineers who choose or review a cloud native stack. To pick a default for one area, start at [Fast Picks](#fast-picks-a-default-for-each-area). To check a project before you adopt it, go to [Checking a Project Before You Adopt It](#checking-a-project-before-you-adopt-it). When an adopted project causes trouble, go to [Failure Modes and Fixes](#failure-modes-and-fixes). Project levels change several times a year, so every level here is a dated snapshot: they were checked against the CNCF project roster and the CNCF landscape data on 2026-12-09, which listed 41 graduated and 38 incubating projects.

## CNCF Governance and Scope

The CNCF is a foundation inside the Linux Foundation. It provides neutral hosting and governance arrangements for open source projects such as Kubernetes, [Prometheus](/docs/prometheus/) and [Envoy](/docs/envoy/), and holds their trademarks. It does not own their code: contributors keep the copyright in what they write and license it under the project's open source license. When you assess how much a project depends on one vendor, review its governance, license and trademark arrangements separately. A committee of elected engineers, the Technical Oversight Committee (TOC), decides which projects join and how mature each one is.

Two things are easy to confuse:

* The **landscape** (landscape.cncf.io) is a market map of well over a thousand products and projects. A vendor can add its logo by submitting it, so a place on the map says nothing about quality.
* A **hosted project** is a project the TOC accepted. It sits at one of the maturity levels in the next section. Every project in this manual is a hosted project.

### The Maturity Ladder

Each hosted project sits at one level. The criteria come from the TOC's incubation and graduation application templates. OpenSSF in the table is the Open Source Security Foundation, another Linux Foundation foundation; its Best Practices badge is a checklist of security and project-health practices.

| Level | What it requires | What it does not signal |
| --- | --- | --- |
| Sandbox | The TOC finds the idea worth developing on neutral ground | Endorsement, production readiness, or that it will ever graduate |
| Incubating | At least three independent adopters that the TOC verifies (development or test use counts), a security self-assessment, a passing OpenSSF Best Practices badge, and documented governance | That it fits your environment or your workload |
| Graduated | Production adopters that the TOC verifies, maintainers from at least two organizations, a third-party security review and a joint security assessment, and governance that no single organization controls | That it is the right tool for you, or that it has enough maintainers this year |
| Archived | The TOC has retired the project; the code stays readable, but the foundation no longer supports it | That the software stopped working, only that nobody is accountable for it |

A graduated level is a signal about governance and adoption. It is not a product review. An incubating project with a narrow scope is often a better operational choice than a graduated platform of which you would use five percent. Projects are archived when their maintainers leave: rkt in 2019 and Open Service Mesh in 2023 are two examples.

The figure shows the ladder as a path: two TOC votes move a project up, and the TOC can retire it from any level.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cncf_landscape-light.svg" alt="The CNCF maturity ladder. A product on the landscape map got there through a pull request reviewed against the map's inclusion guidelines; it had no TOC review and has no level. A hosted project enters at Sandbox when the Technical Oversight Committee (TOC) accepts it. A TOC vote moves it to Incubating once it has at least three verified adopters, a security self-assessment and documented governance. A second TOC vote moves it to Graduated once it has verified production adopters, maintainers from at least two organizations and a third-party security review. From any level, the TOC can retire a project to Archived, usually when its maintainers leave; the code stays readable but nobody is accountable for it. This manual covers the incubating and graduated projects." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/cncf_landscape-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Only a TOC vote moves a project up the ladder, and a logo on the landscape map is not on the ladder at all. Archived projects keep their code but lose foundation support.</figcaption>
</figure>

### Project Table Column Reference

Each area section below opens with a short explanation. Where two projects compete directly, a comparison table follows. Then a project table gives one row per project:

* **Project**: the name and level. A month after the level, such as "(Graduated, Nov 2026)", means the project changed level recently.
* **Purpose and Scope**: what the project does, in one or two sentences.
* **Reach For It When**: the situation in which the project is worth its cost.
* **Replaces or Extends**: the tool or practice it replaces, or the project it builds on.
* **Gotcha**: an operational risk to assess before adoption. Read this column before you adopt.

For example, the Harbor row says that Harbor is a self-hosted image registry, that you adopt it when several teams share images, and that its storage grows without limit when nobody schedules garbage collection.

### Terms Used in the Tables

The tables use these terms often. Terms that only one project uses are explained in that project's row.

| Term | Meaning |
| --- | --- |
| Control plane, data plane | The control plane decides and configures; the data plane carries the traffic or runs the work. In a service mesh, the control plane writes proxy configuration and the proxies are the data plane. |
| Controller, reconcile | A controller is a loop that compares the desired state you declared with the actual state and changes the actual state to match. That act is called reconciling. Example: you declare three replicas, one pod dies, and the controller starts a new one. |
| Custom resource, CRD | A custom resource is a new object type added to the Kubernetes API. A CustomResourceDefinition (CRD) declares it. |
| Operator | A controller that runs one specific piece of software, such as a database or a message broker, through custom resources. |
| Sidecar | An extra container in the same pod as the application that adds a feature, such as a proxy. |
| Day 1, Day 2 | Day 1 is installation. Day 2 is everything after it: upgrades, backups, scaling and failures. |
| kubelet | The agent on each Kubernetes node that starts and stops pods. |
| CNI, CRI, OCI | Container Network Interface (the contract a pod network implements), Container Runtime Interface (the API between the kubelet and the container runtime), and Open Container Initiative (the standard formats for container images and registries). |
| eBPF | A Linux kernel feature that runs small, verified programs inside the kernel. Networking, security and tracing tools use it instead of kernel modules. |
| L4, L7 | Layer 4 (TCP and UDP connections) and Layer 7 (application protocols such as HTTP and gRPC) of the network model. An L7 proxy can route by URL path or header; an L4 proxy sees only connections. |
| mTLS | Mutual TLS: both sides of a connection present certificates, so each side proves its identity. [The mTLS and X.509 manual](/docs/mtls_x509/) covers it. |
| Service mesh | Proxies beside or under every workload that add mTLS, retries and telemetry without changes to application code. |
| GitOps | A controller in the cluster pulls the desired state from Git and reconciles the cluster to match it. |
| RBAC | Role-based access control: permissions granted to roles, and roles granted to users or service accounts. |
| PKI, CA, X.509 | Public key infrastructure, the system of certificate authorities (CAs) that issue X.509 certificates. [The TLS Certificates manual](/docs/tls_certificates/) covers it. |
| OIDC, SAML, SSO, MFA | OpenID Connect and Security Assertion Markup Language are login protocols; single sign-on (SSO) uses them so one login covers many applications; multi-factor authentication (MFA) asks for a second proof such as a passkey. |
| HPA | HorizontalPodAutoscaler, the built-in Kubernetes object that changes a workload's replica count based on CPU, memory or other metrics. |
| PersistentVolume, RWX | A PersistentVolume is storage that outlives a pod. ReadWriteMany (RWX) is an access mode in which pods on many nodes mount the same volume at once. |
| Scale to zero | Run no replicas while a workload is idle, and start one when work arrives. |
| CVE | Common Vulnerabilities and Exposures, the public identifier for a known security vulnerability. |
| Airgapped | A network with no connection to the internet. Software reaches it by a controlled manual transfer. |
| OOM-killed | Stopped by the kernel because the process exceeded its memory limit (OOM means out of memory). |
| Drift | A difference between the declared state and what actually runs, usually caused by a manual change. |
| Canary, blue-green | Two ways to release a new version safely. A canary release sends a small share of traffic to the new version first and widens it only if the version behaves well. A blue-green release runs the old and new versions side by side and switches all traffic at once. |
| Provenance | A signed record of how an artifact was built, from which source and by which steps. |
| Tenant | A team or customer that shares a cluster or service with others, with its data and access kept separate. |
| Admission webhook | An HTTP service that the Kubernetes API server calls before it stores an object. The webhook can reject or change the object. |

## Fast Picks: A Default for Each Area

If you need one answer for each area, start here. Each pick is a starting default, not a rule. The area sections that follow explain each choice and describe every project named here.

| Area | Default pick | Add only when | Skip entirely when |
| --- | --- | --- | --- |
| Orchestration | [Kubernetes](/docs/kubernetes/), with no extensions | Cluster count (Karmada or Open Cluster Management), batch gang scheduling (Volcano), pod churn across a very large fleet (OpenKruise) or moving virtual machines onto the cluster ([KubeVirt](/docs/kubevirt/)) becomes the daily problem | You run a dozen containers on three hosts; systemd plus [Podman](/docs/podman/) has fewer parts that can fail |
| Runtime and hosts | [containerd](/docs/containerd/) under the kubelet | [CRI-O](/docs/cri_o/) on OpenShift or on hosts that run only Kubernetes; [Harbor](/docs/harbor/) once the registry serves many teams | Your Kubernetes distribution already chose a runtime, as most do |
| Networking | [Cilium](/docs/cilium/) as the CNI plugin | Contour or Envoy Gateway at the edge, now that ingress-nginx is retired; k8gb for failover between clusters through DNS | A very small or embedded cluster where a basic CNI plugin such as flannel is enough |
| Service mesh | No mesh | [Linkerd](/docs/linkerd/) for mTLS, retries and metrics; [Istio](/docs/istio/) in ambient mode when you need L7 policy, multiple clusters or VM workloads | You need only encryption in transit; Cilium's WireGuard mode covers that |
| Observability | [Prometheus](/docs/prometheus/) plus [OpenTelemetry](/docs/opentelemetry/) | Thanos once you need one query view and long retention across clusters | Existing telemetry already meets the platform's metrics, tracing and operational requirements |
| Security and identity | [cert-manager](/docs/cert_manager/) plus [Kyverno](/docs/kyverno/) | [SPIFFE and SPIRE](/docs/spire/) when workload identity must work across platforms; [Keycloak](/docs/keycloak/) when you must run your own SSO for people | Another policy engine already enforces the same rules |
| Supply chain | [cosign](/docs/cosign/) for artifact signing (an OpenSSF project, not CNCF), or Notary Project if you run your own PKI | in-toto provenance once a regulator will ask how an artifact was built; TUF when a mirror sits between you and the publisher | You pull everything from one trusted registry that you control, over TLS |
| Application delivery | [Helm](/docs/helm/) for packaging, [Flux](/docs/flux/) or [Argo CD](/docs/argocd/) for GitOps | Argo Rollouts for canary releases; Tekton only when CI must run inside your own network or must produce build provenance | Hosted CI meets your needs and nothing requires pipelines inside the cluster |
| Application runtime | [KEDA](/docs/keda/) for event-driven scaling | [Knative](/docs/knative/) when request-driven services with idle time are most of your services; [Dapr](/docs/dapr/) as a deliberate architecture choice for many services | A monolith or a two-service system; the extra components add cost and no benefit |
| Data and storage | Your cloud's CSI (Container Storage Interface) driver, or [Longhorn](/docs/longhorn/) on your own servers | [Rook](/docs/rook/) when a platform team offers block, file and object storage as a service; CloudNativePG for PostgreSQL; Strimzi once you have chosen [Kafka](/docs/kafka/) | You would add a stateful system that nobody on the team can debug during an outage |
| Machine learning | Nothing, until GPU utilization is a problem | HAMi first if GPUs sit idle; KServe for serving models; Kubeflow only once training volume needs shared pipelines and multi-team access | One team trains one model by logging in to one GPU server, and that still works |
| Edge and infrastructure | One independent cluster per site, managed with GitOps | KubeEdge for constrained edges with many devices; OpenYurt for edges made of small servers at many sites; [Crossplane](/docs/crossplane/) for infrastructure self-service | A few sites that can each run alone indefinitely |

## Orchestration and Scheduling

Orchestration means deciding where workloads run and keeping them running. Kubernetes is the only orchestrator in the CNCF, and every other project in this area extends it. So the decision is not which orchestrator to use, but whether you need an extension at all. Each extension adds a control plane, custom resources and an upgrade dependency to every cluster that runs it.

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Kubernetes** (Graduated) | A declarative store of desired state, backed by etcd, with controllers that keep changing the actual state to match it. | You run many services with independent lifecycles and need self-healing, declarative operations. | The base that every other project in this manual assumes. | Day 2 work never ends: etcd maintenance, certificate rotation and upgrades within the support window (the three newest minor releases) are ongoing work, not a one-time project. |
| **Karmada** (Graduated) | One control plane that sends ordinary Kubernetes manifests to many member clusters, with placement and override policies. | The number of clusters, not the number of workloads, is the daily operational problem. | Extends the Kubernetes API across clusters; competes with running GitOps separately in each cluster. | It holds placement and RBAC authority over every member cluster; do not adopt it for two clusters. |
| **Open Cluster Management** (Incubating, Nov 2026) | A hub-and-spoke manager for many clusters: a hub cluster registers managed clusters, places workloads on them by policy, and delivers manifests through an agent in each cluster. | You manage a fleet of clusters and want registration, placement and add-on delivery, without making the hub a proxy for every API call. | Competes with Karmada for the multicluster role; works with GitOps tools as a placement layer. | The hub can push work to every managed cluster, so an attacker who controls the hub controls the fleet; protect it like production. Pick Karmada or Open Cluster Management, not both. |
| **Volcano** (Incubating) | A batch scheduler for Kubernetes with gang scheduling (all pods of a job start together or none start), queues, fair sharing and preemption, built for AI training and high-performance computing (HPC). | Most of your workload is gang-shaped batch: training runs, simulation, rendering, shared accelerators. | Runs beside the default scheduler, not instead of it. | Workloads split between two schedulers can compete for the same nodes. First check whether quotas in Kueue (a Kubernetes job-queueing controller) alone solve your problem. |
| **OpenKruise** (Incubating) | Extra workload controllers (CloneSet, Advanced StatefulSet, Advanced DaemonSet, SidecarSet) that update pods in place, so an image change does not delete and reschedule the pod. | Pod churn from image-only rollouts and fleet-wide sidecar upgrades is a measured cost at tens of thousands of pods. | Extends Deployments, StatefulSets and DaemonSets. | Your manifests stop being standard Kubernetes; everyone who reads them, including new team members, must learn a second workload API. |
| **KubeVirt** (Graduated, Nov 2026) | Runs virtual machines as Kubernetes custom resources; each VM runs as a KVM and QEMU guest inside a pod. | You run Kubernetes on bare metal and have some VM workloads that you want on the same platform. | Extends the workload model to VMs and replaces a separate hypervisor platform. | Needs bare metal: nested virtualization (a VM inside a VM) is fine for labs but not for production, and live migration depends on the VM's network and storage configuration: a shared PVC normally needs ReadWriteMany access, and volume migration is a separate supported path. Check eligibility on your KubeVirt version and storage backend. |

## Runtimes, Images, and Hosts

This area covers what runs on each node: the container runtime, the tools that build and distribute images, and the host operating system. A typical host stack uses one runtime under the kubelet, builds images with a tool the teams can maintain, stores images in a registry with access and retention policy, and runs on a host OS that nobody changes by hand. The last two rows are long-term bets, not defaults: Confidential Containers changes what the runtime protects, and wasmCloud changes the unit you deploy.

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **containerd** (Graduated) | The default container runtime daemon: it pulls images, manages snapshots (the layered file systems that containers run on), and supervises containers through runc or crun, behind the CRI. | You need a runtime and have no reason to choose another; most distributions already use it. | The runtime under Docker, K3s, RKE2 and most managed clusters. | It is infrastructure, not a tool for people. The `config.toml` schema changes between major versions and breaks fleets that generate the file from a template. |
| **CRI-O** (Graduated) | A runtime built for one client, the kubelet; each CRI-O minor release matches a Kubernetes minor release. | The host runs only Kubernetes, and you want a minimal, SELinux-friendly runtime that matches your Kubernetes version. | An alternative to containerd in the same role; the runtime under OpenShift. | It has no standalone container workflow; hosts that also run containers by hand need a second tool. |
| **Buildpacks** (Graduated) | Builds OCI images from application source with no Dockerfile, using a builder image and the Cloud Native Buildpacks (CNB) lifecycle. The rebase operation swaps a patched base image under hundreds of images in seconds. | A platform team serves many application teams in mainstream languages and wants central, patchable builds. | Every application team writing and reviewing its own Dockerfile. | Anything the buildpack does not expect, such as unusual native dependencies or project layouts, is harder to handle than a ten-line Dockerfile. |
| **Dragonfly** (Graduated) | Peer-to-peer image and file distribution: an agent on each node fetches pieces from other nodes, so each cluster pulls an image from the registry once instead of once per node. | Clusters have hundreds of nodes, or edge sites sit on slow links, and image pulls slow down rollouts. | A plain registry mirror, once that mirror slows the rollout. | It is a distributed system of its own (a manager, a scheduler and a daemon on every node). Measure registry traffic and image-pull delay first, and compare the savings with the cost of operating it. |
| **Harbor** (Graduated) | A self-hosted OCI registry with RBAC, replication, built-in [Trivy](/docs/trivy/) image scanning, retention policy and robot accounts (credentials for pipelines, not people). | You host images for several teams and promote them between environments or between separated networks. | A bare registry plus separate scanning and replication scripts. | It has many components (PostgreSQL, Redis, Trivy). Schedule and monitor garbage collection, or storage grows without limit. |
| **Lima** (Incubating) | Runs Linux VMs on macOS and Linux with file sharing, port forwarding, and containerd and nerdctl preinstalled; Colima and Rancher Desktop run on it. | Developers on macOS need open, scriptable Linux containers with no license fee. | Docker Desktop, for teams that want the VM definition in a repository instead of an onboarding document. | A developer tool only, never production; x86 guests on Apple silicon run under emulation and are slow. |
| **Flatcar Container Linux** (Incubating) | A minimal, immutable Linux distribution: a read-only root file system, no package manager, and atomic A/B updates (the update writes to a second partition, and the node can boot back into the first). | You run dedicated container hosts, Kubernetes nodes or edge fleets, where configuration drift and slow patching are the main risks. | General-purpose Linux that you change in place, as the node OS. | You cannot install packages with `apt` or any other package manager; every agent and debugging tool must run as a container or as a systemd-sysext (system extension) image. |
| **Confidential Containers** (Incubating) | Runs Kubernetes pods inside hardware trusted execution environments (TEEs, CPU features such as AMD SEV-SNP and Intel TDX that encrypt a VM's memory), so the host and its administrators cannot read the workload. | A regulator, a customer or your threat model requires the infrastructure operator to sit outside the trust boundary. | Builds on Kata Containers (pods that run in lightweight VMs) plus attestation (proof to a remote verifier that the hardware and software are genuine); it does not replace ordinary runtime hardening. | It works only on specific CPU generations, and the attestation key brokers are infrastructure you must run correctly. |
| **wasmCloud** (Incubating) | Runs applications as sandboxed WebAssembly components, written in many languages, over typed WASI (WebAssembly System Interface) interfaces. The runtime supplies capabilities such as HTTP or storage, across a network of hosts called a lattice. | You have many small, event-driven units, or dense edge deployments where start time and memory footprint matter most. | A deliberate choice of the WebAssembly component model over containers; not a drop-in replacement for either. | Moving to it means rewriting code, not repackaging it; raw sockets, threads and native libraries still conflict with the sandbox. |

## Networking

Cluster networking is built in layers, and each project in this area owns one layer. The Container Network Interface (CNI) is the bottom layer: the contract that every pod network implements. Cilium is a widely used implementation of that contract, and it adds network policy and flow observability on top. Envoy is a Layer 7 proxy that many CNCF projects use as their data plane; Contour and Emissary-Ingress are two control planes that configure Envoy at the cluster edge. [The Networking manual](/docs/networking/) covers the basics under all of this.

The edge choice became urgent in March 2026, when the Kubernetes project retired ingress-nginx, its community NGINX ingress controller. Existing installs keep running, but they get no further releases, bug fixes or security patches. SIG Network (the Kubernetes networking special interest group) recommends migrating to Gateway API (the Kubernetes API that succeeds Ingress) or to another controller. If you are replacing ingress-nginx, these three Envoy-based options are the ones to compare:

| Edge Option | Data Plane | Configuration Model | Trade-off |
| --- | --- | --- | --- |
| Contour | Envoy | HTTPProxy CRD with delegation, plus Gateway API | Focused and stable; delegating routes between teams is its main strength |
| Emissary-Ingress | Envoy | Mapping CRDs, self-service gateway | Many features, but few maintainers since the company that founded it stepped back |
| Cilium Gateway API | Envoy built into Cilium | Gateway API | One fewer component if Cilium is already your CNI plugin |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Container Network Interface** (Incubating) | A specification and reference plugins, not a network: the ADD, DEL and CHECK operations that every pod network implements. | You are debugging a pod stuck in `ContainerCreating`; the kubelet log names the plugin and the error. | The contract under every pod network (Cilium, Calico, flannel). | Deliberately narrow: no Services, no policy and no choice of encapsulation; its configuration lives in files on each node. |
| **Cilium** (Graduated) | eBPF-based networking, security and observability; it can replace the CNI plugin, kube-proxy (the node component that routes Service traffic), NetworkPolicy enforcement and separate flow-observability tools at once. | You are building a new production cluster and want L7 and DNS-aware network policy, with Hubble (Cilium's flow observability tool) for flow debugging. | kube-proxy's iptables path for Services, plus separate policy and observability tools. | Features depend on the kernel version, and a Cilium bug or a bad upgrade affects the whole cluster. |
| **CoreDNS** (Graduated) | A DNS server built from a chain of plugins; the default cluster DNS that answers every Service and pod name lookup in Kubernetes ([the CoreDNS manual](/docs/coredns/)). | You rarely choose it; you size it, tune its cache and monitor it. You can also run it standalone for labs and edge zones. | The default cluster DNS; an alternative to BIND outside clusters. | The default `ndots:5` setting makes each lookup of an external name try several cluster search domains first, which multiplies queries. If CoreDNS is OOM-killed, name resolution fails across the cluster. |
| **Envoy** (Graduated) | A Layer 4 and Layer 7 proxy designed to receive its configuration from a control plane at runtime, through the xDS APIs (Envoy's family of discovery service APIs). | You are building a platform edge or a regional proxy tier and will run a control plane for it. | [NGINX](/docs/nginx/) or [HAProxy](/docs/haproxy/), when software, not a person, writes the proxy configuration. | It is hard to configure by hand at scale; adopting Envoy usually means you also adopt and maintain a control plane. |
| **Contour** (Incubating) | An ingress controller that configures Envoy, built around the HTTPProxy CRD, whose include-and-delegate model lets several teams own parts of the routing. | Several teams share clusters and need delegated, reviewable ownership of ingress routes. | One option to replace ingress-nginx after its March 2026 retirement. | Authentication integrations and global rate limits need additional services. Local rate limits are available through HTTPProxy, but each Envoy replica enforces its own allowance. |
| **Emissary-Ingress** (Incubating) | An Envoy-based API gateway with self-service Mapping CRDs that let application teams own their own routes. | You already run it; plan a migration before a security issue forces one. | An alternative to Contour and Envoy Gateway for self-service ingress. | Ambassador Labs, which created it, stopped leading it, so releases depend on community maintainers. Check the bundled Envoy version and how fast CVEs get fixed before you trust it at an internet-facing edge. |
| **k8gb** (Incubating) | A global server load balancer (GSLB) that uses only DNS to move traffic between clusters, with no proxy tier. | You need active-passive or simple active-active failover between clusters, without new data-plane infrastructure. | Cloud GSLB services (Route 53, Traffic Manager), for on-premises and hybrid environments. | Failover is only as fast as DNS TTLs (time to live) and caching resolvers allow; connections already open do not move. |
| **gRPC** (Incubating) | A contract-first remote procedure call (RPC) framework over HTTP/2, with generated clients and servers, streaming, deadlines and cancellation ([the gRPC manual](/docs/grpc/)). | You build internal service-to-service APIs, especially across many languages or with heavy streaming. | Hand-written REST for internal calls. | Long-lived HTTP/2 connections defeat the per-connection load balancing of a ClusterIP Service, so one pod gets most of the traffic unless you add L7 load balancing. |

## Service Mesh

A service mesh puts a proxy beside or under every workload, so you get mTLS, retries, traffic shifting and telemetry without changing application code. Prove you need a mesh before you adopt one. A mesh pays for its cost when you need several of these at once: mTLS everywhere, traffic shifting, uniform retries, authorization between teams, and consistent telemetry you cannot get another way. If you need only encryption in transit, Cilium's WireGuard mode costs less. If you need only telemetry, OpenTelemetry costs less. Two meshes are graduated, and no incubating project competes with them.

| Option | Data Plane | Model | Trade-off |
| --- | --- | --- | --- |
| Istio | Envoy sidecars, or ztunnel plus waypoint proxies (ambient mode) | Full-featured, built around Kubernetes, supports VMs | The most features and the most complexity; ambient mode reduces the complexity |
| Linkerd | Small sidecar proxies written in Rust for this one purpose | Deliberately minimal | The easiest mesh to run; since 2.15 (February 2024), stable releases come from vendors, mainly Buoyant, not from the open source project |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Istio** (Graduated) | The mesh with the most features: SPIFFE-compatible mTLS, detailed L7 traffic management and fine-grained authorization, in sidecar or ambient mode. In ambient mode a per-node proxy, ztunnel, handles mTLS, and optional waypoint proxies handle L7. | You need Istio's particular traffic management, authorization or VM integration. Compare the exact features and deployment mode with Linkerd, which also supports multicluster communication and authorization policy. | An alternative to Linkerd. Start new deployments in ambient mode and add waypoints only where you need L7 features. | With two data-plane modes, every existing install must decide whether to migrate, and the mesh stays complex even in ambient mode. |
| **Linkerd** (Graduated) | The minimal mesh: automatic mTLS, retries, load balancing and golden metrics (request volume, success rate and latency) from a small Rust proxy. | You need mTLS, reliability features and metrics, and simple operations matter more to you than features. | An alternative to Istio for the common case of a small platform team. | Since 2.15 the open source project publishes only edge releases, about every ten days. Versioned stable builds with CVE fixes backported come from Buoyant Enterprise for Linkerd, which is free only for small organizations. |
| **Meshery** (Incubating) | Not a mesh: a management and benchmarking tool that compares meshes on your own workloads with repeatable performance tests. | You are evaluating meshes: the same application on the same cluster with different meshes, measured. | Choosing a mesh from blog posts. | Limit the credentials it uses to deploy to clusters; a tool that can install a mesh can also remove one. |

## Observability and Chaos

Observability tools collect metrics, logs and traces so you can see what a system does; [the Observability manual](/docs/observability/) covers the practice. Each project here owns one job. Prometheus owns metrics. OpenTelemetry owns instrumentation and transport for every signal. [Jaeger](/docs/jaeger/) stores and displays traces. Fluentd and its sibling [Fluent Bit](/docs/fluent_bit/) move logs. Thanos and Cortex compete to scale Prometheus beyond the retention and reach of one server. Chaos Mesh and Litmus compete to inject failures on purpose, so you can test that alerts fire and systems recover.

| Option | Model | Components You Run | Trade-off |
| --- | --- | --- | --- |
| Thanos | Extends running Prometheus servers with a global query view and object storage | Sidecars or receivers, store gateway, compactor | Adds to what you already run; Prometheus stays in each cluster |
| Cortex | A central, multi-tenant service; each Prometheus sends its data there with remote write | Horizontally scaled microservices over object storage | Capable, but the vendor that founded it forked it into Grafana Mimir in 2022 |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Prometheus** (Graduated) | Pull-based metrics: it scrapes targets, stores time series locally, evaluates alerting rules and answers PromQL (its query language) queries. Alertmanager routes the alerts that fire. | You need a metrics system; the rest of the ecosystem assumes Prometheus. | Nothing; every other metrics project in this area extends it. | One server keeps data only locally and has no view across clusters, by design. One high-cardinality label (a label with very many distinct values, such as a user ID) can make it run out of memory. |
| **Thanos** (Incubating) | Extends running Prometheus servers with a sidecar that uploads data blocks to object storage, plus a global query layer that removes duplicate series. | You already run Prometheus in each cluster and need one query view and long retention. | Nothing; it is the simplest path to Prometheus across many clusters. | Sidecars, queriers, store gateways and the compactor each fail in their own way. Overlapping blocks can halt compaction; monitor the compactor and understand the recovery procedure. |
| **Cortex** (Incubating) | A central metrics service with built-in multi-tenancy. Prometheus servers send data to it with remote write, and it scales on object storage. | You need strict isolation between tenants and central collection, and you can staff it like a database team. | Thanos, when built-in multi-tenancy is a hard requirement. | A Cortex outage removes the central query view. Prometheus servers that use remote write can keep local storage, queries and alerts; collectors in agent mode keep no local fallback. Choose and test the outage behavior you need. |
| **OpenTelemetry** (Graduated) | The instrumentation standard: one API and SDK set, one wire protocol (OTLP, the OpenTelemetry Protocol), and a Collector for traces, metrics and logs. | You write any new instrumentation. | Vendor-specific instrumentation SDKs and agents. | Maturity differs by signal and by language; logs arrived later and profiling is still new, so check the status table for your language. |
| **Jaeger** (Graduated) | A distributed tracing backend, rebuilt in v2 on the OpenTelemetry Collector, that accepts OTLP directly. | You want a vendor-neutral, self-hosted trace backend behind OpenTelemetry, especially where data cannot leave your network. | Vendor-specific tracing agents and translation layers. | The storage tier (Cassandra or OpenSearch) is the main cost, and the sampling policy decides which traces you keep. |
| **Fluentd** (Graduated) | A log collector and router with a large plugin ecosystem; it sends logs from many sources to many destinations through one declarative pipeline. | You need its range of plugins or its aggregation features specifically. | For new deployments, its sibling Fluent Bit is the better default on each node. | Its Ruby runtime costs CPU and memory at high log volume, which is why Fluent Bit exists; most development now happens in Fluent Bit. |
| **OpenCost** (Incubating) | Measures Kubernetes resource usage and prices it with cloud billing data or on-premises rates, allocated by namespace, deployment and team. | Several teams share a cluster, and the capacity bill causes repeated disputes. | Capacity negotiation with no data. | The cost per team is an allocation, not a measurement: how you split shared and idle cost is a policy choice that you must make and defend. |
| **Chaos Mesh** (Incubating) | A chaos engineering platform that injects precise faults (pod kill, network partition, I/O faults and clock faults), defined as Kubernetes CRDs. | You want precise, declarative fault injection with little platform around it, especially for stateful systems. | Hand-written fault scripts, and incident drills that depend on what a few people remember. | A fault injector with cluster-wide privileges is itself a risk; scope its RBAC and use namespace allowlists. |
| **Litmus** (Incubating) | A chaos platform built for a repeated practice rather than single faults: a control plane, pass-fail probes and a resilience score tracked over time. | You are building a recurring chaos practice, with scores and pipeline gates, across clusters and teams. | Chaos Mesh, when you want the program features more than precise low-level faults. | Pin ChaosHub experiment versions like any other dependency; an unpinned experiment can change behavior between runs against production. |

## Security, Policy, and Identity

Security in this area is at least six separate problems, and each has its own project. Falco detects threats at runtime. Admission policy (rules that the API server checks before it stores an object) is the one problem with direct competition: Open Policy Agent against Kyverno, with the built-in ValidatingAdmissionPolicy, written in CEL (Common Expression Language), as a third option to evaluate. Machine identity splits into certificates (cert-manager) and workload identity (SPIFFE and SPIRE). Keycloak handles identity for people. Kubescape, OpenFGA and Cloud Custodian cover security posture, application permissions and cloud accounts. These projects barely overlap, so a hardened platform can run seven of them at once. [The Kubernetes Security manual](/docs/kubernetes_security/) shows how they fit together in one cluster.

| Policy Option | Language | Scope | Trade-off |
| --- | --- | --- | --- |
| Open Policy Agent, with Gatekeeper (its Kubernetes admission controller) | Rego | General purpose: admission, APIs, CI, Terraform | The most expressive and portable; Rego is a full language to learn |
| Kyverno | YAML plus CEL | Kubernetes first | A common choice for platform teams: validate, mutate and generate, with no new language |
| ValidatingAdmissionPolicy (built into Kubernetes) | CEL | Kubernetes admission validation only | No webhook to run; right for simple rules, not for a large policy set |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Falco** (Graduated) | Runtime threat detection: it watches kernel system calls through eBPF, plus events from plugin sources, and matches them against a maintained rule set ([the Falco manual](/docs/falco/)). | You need to know what workloads do at runtime, for example in regulated or multi-tenant clusters. | Nothing; once prevention fails, only detection tells you. | Detection only. Untuned Falco on a busy cluster produces many false alerts until you add exceptions, and alerts that nobody reads are worse than no detector. |
| **Open Policy Agent** (Graduated) | A general-purpose policy engine with the Rego language. You embed it in an application or run it as a sidecar, and it gates admission, CI and API authorization with one language ([the OPA manual](/docs/opa/)). | Policy covers more than Kubernetes, or your rules depend on data too much for YAML. | Separate policy logic in each system (CI gates, admission webhooks, API authorization). | Rego takes time to learn, and policy written to be clever becomes as hard to maintain as clever code. |
| **Kyverno** (Graduated) | Kubernetes policy written as Kubernetes resources: it validates, mutates and generates resources and verifies image signatures, in the same YAML format as the resources themselves. | You need the default policy engine for a Kubernetes platform team; this is the case it fits best. | OPA, when the scope stays inside Kubernetes and the team should not have to learn Rego. | It sits in the admission path, so its availability, its latency and its failure policy (what the API server does when Kyverno does not answer) affect the whole cluster. Design for them. |
| **cert-manager** (Graduated) | Automates X.509 certificate issuance and renewal from an Issuer, such as an ACME server (ACME is the protocol Let's Encrypt uses), a private CA, Vault or Venafi, and stores each certificate in a Secret that it keeps current. | Almost every cluster that terminates TLS or runs webhooks; you need a reason not to run it. | Manual certificate rotation, and outages from expired certificates. | It automates issuance, not PKI design; you still design the trust hierarchy and protect the root keys. |
| **SPIFFE** (Graduated) | A specification for workload identity: SPIFFE IDs, SVIDs (SPIFFE Verifiable Identity Documents, the credentials that carry the ID) and a Workload API that needs no bootstrap secret. | More than one platform must agree on who a workload is: mesh to mesh, cluster to VM, organization to organization. | Identity that works inside one platform only, such as cloud identity and access management (IAM) roles or mesh-internal certificates, with no way to federate it. | A specification alone does nothing; the operational work, and its problems, live in SPIRE or in a mesh. |
| **SPIRE** (Graduated) | The production implementation of SPIFFE: a server and node agents that attest nodes and workloads (prove what they are) from platform facts. | Identity must span platforms that one mesh cannot cover: mixed VMs and Kubernetes, multiple clouds, federation. | Bootstrap secrets copied to every machine as an identity mechanism. | It is infrastructure on the critical path; keeping registration entries correct at scale is ongoing work, not a one-time install. |
| **Keycloak** (Incubating) | A self-hosted IAM server for people: OIDC, OAuth 2.0, SAML, realms, LDAP and Active Directory federation, and MFA including passkeys. | You must run identity for people yourself: self-hosted or airgapped environments, or SSO consolidation without a SaaS identity provider. | A cloud identity provider, when you cannot or will not depend on one. | It is a critical stateful service that you now operate; when it is down, every login fails. |
| **Kubescape** (Incubating) | Kubernetes security posture assessment against the CIS Benchmarks and the NSA-CISA hardening guidance, with eBPF-based filtering that shows which vulnerable packages are loaded at runtime ([the Kubescape manual](/docs/kubescape/)). | You need posture visibility fast, for example before an audit or as recurring compliance evidence. | Three separate tools for configuration, image and RBAC scanning. | Assessment is not enforcement; each finding still needs an owner, and a policy engine to enforce the fix. |
| **OpenFGA** (Incubating) | Relationship-based authorization based on Zanzibar, the authorization system design that Google published: you model types and relations, store relationship tuples (such as "user A is an editor of document B"), and ask at request time whether access is allowed. | Your application's permission model has outgrown simple roles: sharing, hierarchies, organization structures. | Hand-written permission queries and scattered role checks. | You must keep the tuples in sync with your application's own data; that is ongoing engineering work. |
| **Cloud Custodian** (Incubating) | Policy as code for cloud accounts: YAML policies select resources across AWS, Azure and GCP and act on them. | You have more cloud accounts than people to watch them: cost cleanup, tag enforcement, shutting down resources outside working hours. | Manual account audits and one-off cleanup scripts. | It acts after the fact, minutes or hours after a resource exists. Add checks in the pipeline to stop problems before they reach the account. |

## Supply Chain

Supply chain security answers two questions: who built this artifact and how, and did it reach you unchanged. The three CNCF projects here are layers, not competitors. in-toto records how an artifact was produced, including the provenance format of SLSA (Supply-chain Levels for Software Artifacts, a framework that grades build integrity). The Update Framework (TUF) protects how artifacts and their metadata are distributed. The Notary Project signs and verifies individual artifacts in OCI registries.

One related tool is not a CNCF project: Sigstore, with its `cosign` command-line tool, belongs to the OpenSSF. Many CNCF projects use it in their release pipelines, and [the cosign manual](/docs/cosign/) covers it. [The Open Source Repos manual](/docs/open_source_repos/#signed-releases-and-provenance) covers signing your own releases.

| Project | What It Protects | Core Artifact | Typical Verifier |
| --- | --- | --- | --- |
| in-toto | The build process: which steps ran, in what order, on what inputs | Signed attestations, such as SLSA provenance | Pipeline gates, admission controllers |
| TUF | The distribution channel: freshness, consistency, recovery from key compromise | Signed role metadata (root, targets, snapshot, timestamp) | Update clients built on the TUF client libraries |
| Notary Project | The individual artifact: the publisher's identity on an image or file | A signature stored in the registry, with an X.509 certificate chain | `notation verify`, Kyverno, Ratify |
| cosign (OpenSSF, for comparison) | The individual artifact: keyless or key-based identity, plus a public transparency log | A signature stored in the registry, or a Sigstore bundle | `cosign verify`, policy-controller, Kyverno |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **in-toto** (Graduated) | Records how an artifact was built: a signed layout names the allowed steps, and signed link metadata records what each step consumed and produced. | A regulator or an incident responder will ask how an artifact was made. | Trusting a build pipeline on reputation alone; it is the basis of SLSA provenance and GitHub Artifact Attestations. | Producing provenance alone does not enforce a layout; define and run the verification policy you require. |
| **The Update Framework** (Graduated) | Protects distribution with four signed metadata roles (root, targets, snapshot, timestamp), so a compromised mirror cannot serve stale or substituted files. | You run a distribution channel that crosses infrastructure you do not fully control, including one-way transfers into airgapped networks. | Plain registry signing, once a mirror or a manual transfer sits between the publisher and the consumer. | There is no TUF product to install; setting up a repository is real integration work. If timestamp re-signing breaks, clients stop accepting updates when the timestamp expires. |
| **Notary Project** (Incubating) | Signs and verifies OCI artifacts with the `notation` CLI. Signatures live in the registry, and a trust store and a trust policy control verification. | Your organization already runs PKI with certificate lifecycle management and wants CA-based identity and revocation. | cosign, when you want enterprise PKI, certificate revocation lists (CRLs) and RFC 3161 timestamps instead of keyless identity from OIDC. | Most upstream projects publish cosign signatures, not Notation signatures, so Notation tends to sign what you build, not verify what you download. |

## Application Delivery

This area moves software onto clusters. Helm packages it. Flux and Argo CD apply it from Git and keep each cluster matching Git (GitOps); they are the one direct rivalry in this area. Tekton and Argo Workflows run pipelines, which [the Pipelines manual](/docs/pipelines/) covers. [Backstage](/docs/backstage/) gives developers a portal in front of all of it.

| Dimension | Flux | Argo CD |
| --- | --- | --- |
| Architecture | A toolkit of small controllers, driven through the Kubernetes API only | A product with its own API server, web UI and CLI |
| UI | None in the project; bring your own | A web UI, the project's main feature |
| Helm handling | Real Helm releases through HelmRelease objects, with remediation | Renders charts to manifests; keeps no Helm release state |
| Pick when | GitOps is platform infrastructure: many Helm releases, airgapped sites, engineers comfortable with controllers | GitOps is a product for people: adoption led by the UI, teams with mixed skills |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Helm** (Graduated) | The package manager for Kubernetes: it bundles manifests into versioned charts and manages installed releases with upgrade, rollback and history. | You package anything that is installed more than once or handed to another team. | Nothing; it is the common packaging format that almost every other project here uses. | It does not reconcile, so drift after an install stays invisible until the next upgrade. GitOps tools fill that gap. |
| **Flux** (Graduated) | A GitOps toolkit of small controllers (source, kustomize, helm, notification) that keeps cluster state matching Git, OCI artifacts, Helm repositories or S3. | GitOps is infrastructure for you: many Helm releases, airgapped delivery from a registry, platforms with many clusters. | Manual `helm upgrade` runs in CI; an alternative to Argo CD. | The project ships no UI; you observe it through kubectl, the `flux` CLI and your own monitoring. |
| **Argo** (Graduated) | One project with four subprojects: Argo CD (GitOps with a web UI), Argo Workflows (pipelines as DAGs, directed acyclic graphs of steps), Argo Rollouts (canary and blue-green releases) and Argo Events. | People are the main users of delivery: teams with mixed skills, and visual drift inspection that shortens incidents. | An alternative to Flux for the GitOps controller. | Argo CD renders Helm charts to manifests and keeps no Helm release state, so `helm rollback` and `helm history` do not work on the applications it manages. |
| **Tekton** (Incubating) | A Kubernetes-native CI/CD framework: Tasks and Pipelines are custom resources, and every step runs as a container in a pod. | CI must run inside your own network with cluster-level controls: regulated, airgapped or provenance-driven environments. | Hosted CI, when data residency or provenance requirements rule it out. | Developer experience is the cost: nontrivial pipelines written as YAML custom resources are long, and few reusable tasks exist. |
| **KubeVela** (Incubating) | An application delivery control plane based on the Open Application Model (OAM): developers describe Applications with traits, and the platform team defines what each trait means in CUE (a configuration language). | A platform team is deliberately building one standard deployment path for dozens of application teams. | Many Helm chart values and unwritten conventions for how teams deploy. | The Open Application Model never became a standard outside KubeVela; your definitions do not transfer if you leave. |
| **Operator Framework** (Incubating) | The Operator SDK for building operators, plus Operator Lifecycle Manager (OLM) for installing and upgrading them from catalogs; OLM v1 is a full redesign. | You encode real operational logic for software you own (the SDK), or you run many third-party operators across many clusters (OLM). | Hand-written install and upgrade runbooks for complex stateful software. | Know which OLM generation, v0 or v1, a cluster runs; their documentation and workflows differ. |
| **Backstage** (Incubating) | A framework for internal developer portals: a software catalog, scaffolder templates for new projects, TechDocs (documentation built from each repository) and a large plugin ecosystem. | Finding services and their owners across many teams is a real problem, and you can fund a team to run the portal. | A maintained wiki and a spreadsheet, once the organization is too large for them to stay accurate. | It is a framework, not a product. Without a funded team the catalog goes out of date, and an out-of-date catalog gives wrong answers. |
| **Artifact Hub** (Incubating) | Search across Helm charts, OLM operators, Falco rules, policies, Tekton tasks and more, with publisher verification. | You evaluate any third-party chart, operator or policy before you adopt it. | Searching GitHub, which works but finds less. | A listing is not an endorsement; anyone can publish, and the security scanning is shallow. |

## Application Runtime

These projects run beside your application code. Dapr gives application code a sidecar API for common distributed-systems tasks. Knative runs HTTP workloads as serverless services. KEDA scales workloads from event-source metrics. Dapr supplies application building blocks, while Knative and KEDA provide different scaling paths; compare them by the problem you need to solve, and combine them only where their responsibilities are distinct. NATS, [CloudEvents](/docs/cloudevents/), OpenFeature and Microcks cover messaging, event formats, feature flags and API mocks. [The Event-Driven manual](/docs/event_driven/) covers the patterns these projects support.

| Dimension | Dapr | Knative | KEDA |
| --- | --- | --- | --- |
| Core job | Building-block APIs for application code | Serverless HTTP serving and eventing | Event-driven autoscaling of any workload |
| Code impact | Applications call the Dapr HTTP or gRPC API | None required; a standard HTTP container | None; you declare scaling beside the workload |
| Scales to zero | Not its job | Yes, on request traffic | Yes, on event-source metrics |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Dapr** (Graduated) | A sidecar with one API for common distributed-systems building blocks (state, publish and subscribe, service invocation, actors, durable workflows), over backend components you can swap. | You build many services that need the same distributed-systems features, and portability across environments is a real requirement. | Linking a broker or database SDK directly into every service. | A sidecar in every pod costs memory and adds one network hop of latency. It overlaps a service mesh only on mTLS and retries, and running both doubles the sidecar cost. |
| **Knative** (Graduated) | Runs HTTP workloads as serverless services on Kubernetes: a URL, automatic revisions, traffic splitting and scale to zero based on requests. | Many request-driven services sit idle part of the time, and you want the experience of a functions platform on your own clusters. | Plain Deployments plus an HPA, for services whose traffic has real idle time. | Cold starts (the delay while the first replica starts) cannot be removed. Latency-sensitive services that are always busy gain nothing from scale to zero and should set a minimum replica count. |
| **KEDA** (Graduated) | Supplies event-source metrics (queue depth, stream lag, cron schedules, Prometheus queries) through more than 70 built-in scalers and manages an HPA for each ScaledObject, adding activation and scale to zero. Its ScaledJob path creates Jobs from events. | Workloads that consume events (queue consumers, stream processors, batch jobs) need to scale with their source. | Custom event-metric adapters and hand-built activation logic. | Scaling on source metrics can move the bottleneck to the next system downstream; you still own the capacity planning. |
| **NATS** (Graduated, Nov 2026) | A messaging system with a small core (publish, subscribe, request-reply), plus JetStream, which adds persistence, streams, and key-value and object stores ([the NATS manual](/docs/nats/)). | Service-to-service messaging and edge connectivity need one small, dependable component instead of several messaging systems. | [Kafka](/docs/kafka/), when the workload is request-reply and work queues rather than high-volume event streaming with long retention. | In 2025 Synadia, the main vendor, took steps to take NATS out of the CNCF and change the license of future server releases. The May 2025 settlement kept NATS in the CNCF under Apache 2.0 and moved the trademark to the Linux Foundation, but most contributions still come from one company. |
| **CloudEvents** (Graduated) | Not a server but a specification: a common event envelope (the metadata around an event) with exact bindings to HTTP, Kafka, AMQP, MQTT, NATS and gRPC. | Events cross team or system boundaries, especially when Knative Eventing is involved. | An in-house envelope format, which works inside one team and costs extra work at every boundary with other teams. | It standardizes the envelope, not the payload; you still version the schema of the `data` field. |
| **OpenFeature** (Incubating) | A vendor-neutral API for evaluating feature flags, with pluggable providers, so you can swap flag backends the same way OpenTelemetry lets you swap telemetry backends. | You add feature flags to code that will live for years. | Coding directly against a vendor SDK, which makes sense only if you are sure the vendor will outlast the code. | The specification is still before 1.0 (v0.9.0 in 2026), and so is the flagd backend, although the Go, Java, JavaScript and .NET SDKs reached 1.0; conformance still varies by language. |
| **Microcks** (Incubating) | Turns API specifications (OpenAPI, AsyncAPI, gRPC, GraphQL, SOAP) into live mocks and contract tests, including asynchronous APIs such as Kafka topics. | Several teams integrate through specified APIs, or a consumer needs a dependency's API before that API ships. | Hand-written mock servers for each protocol, and manual contract reviews. | Mocks are only as good as the examples in your specifications; specifications with few examples produce weak mocks. |

## Data and Storage

Stateful systems are where mistakes on Kubernetes cost the most: losing a replica can mean losing data, not only restarting a pod. Storage providers (Rook, Longhorn, CubeFS) compete for one decision: where your PersistentVolumes come from. Data systems ([etcd](/docs/etcd/), TiKV, [Vitess](/docs/vitess/), CloudNativePG, Strimzi) compete with the wider database and broker market, not with each other; [the Databases manual](/docs/databases/) covers choosing among them. Operators make Day 1 look easy, but none of them make Day 2 easy. [The Backup and Recovery manual](/docs/backup_recovery/) covers the restore drills every stateful system needs.

| Dimension | Rook (Ceph) | Longhorn | CubeFS |
| --- | --- | --- | --- |
| What it provides | Block, file system and S3-compatible object storage from one Ceph cluster | Replicated block volumes; RWX through an NFS export | A distributed POSIX file system plus S3 and HDFS (Hadoop Distributed File System) access |
| Best-fit scale | Tens to hundreds of nodes, petabytes | Small to medium clusters, including edge | Data center scale; proven at hundreds of petabytes |
| Operational weight | Heavy: you need Ceph expertise when problems occur | Light: a clear UI and a model that is easy to learn | Heavy: usually run as a separate storage system |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **etcd** (Graduated) | A strongly consistent key-value store that replicates with the Raft consensus protocol and provides ordered watch streams; the standard upstream Kubernetes backing store, used by many distributions. | You rarely choose it; you operate it well, with dedicated disks and practiced snapshot and restore drills. Check your distribution's actual datastore before applying etcd procedures; K3s, for example, defaults to SQLite and also supports external SQL databases. | Nothing; where your distribution uses it, it already runs under the cluster. | It is a coordination store, not a general database. Its practical data size limit is below 10 GB, and losing quorum (a majority of members) stops the cluster. |
| **Rook** (Graduated) | Runs Ceph (block, POSIX file system and S3-compatible object storage) on Kubernetes through an operator and CRDs. | A platform team offers several kinds of storage as a service on substantial hardware, with plans to reach petabytes. | A SAN, a NAS and an S3 service, replaced by software you control. | When Ceph has a problem, you debug it in Ceph terms; Rook does not remove the need to learn Ceph. |
| **Longhorn** (Incubating) | Distributed block storage with per-volume replication, snapshots, and backup and disaster recovery (DR), managed through CRDs and a clear UI. | You need resilient PersistentVolumes on your own servers or edge hardware, and the team has only a few hours a month for storage. | Rook, when Ceph's learning curve and hardware needs exceed what you need. | Block storage first: RWX volumes go through an NFS layer with its own failure modes, and many replica rebuilds at once after a node loss can be slow. |
| **CubeFS** (Graduated) | A distributed storage system that serves one dataset over POSIX, HDFS-compatible and S3-compatible protocols, at a scale of hundreds of petabytes. | You consolidate file, object and HDFS access for large data and AI platforms. | Three separate systems for file, object and big-data access. | Most community discussion and documentation are in Chinese-language channels. Compare protocol requirements, capacity growth and staffing with a simpler storage system before adopting it. |
| **TiKV** (Graduated) | A distributed, transactional key-value store; data is split into Raft-replicated regions, and a Placement Driver assigns them. It is the storage layer under the TiDB database and also works on its own. | You build a system that needs a scalable transactional key-value layer and would otherwise build sharding yourself. | Writing your own sharded key-value layer. | Few teams need a bare distributed key-value store; most adopters actually want TiDB on top of it. |
| **Vitess** (Graduated) | Scales MySQL horizontally and stays MySQL-compatible, with a query-routing proxy in front of many shards and live resharding. | A MySQL deployment reaches the limits of one server, and the team and its tools are built around MySQL. | Manual sharding, read replicas and partitioning in application code. | Its minimum complexity is high: one database on one server does not need Vitess, and you still choose the sharding key yourself. |
| **CloudNativePG** (Incubating, Nov 2026) | A Kubernetes operator for PostgreSQL that manages a primary and its streaming replicas directly, with failover, rolling updates, and backup and point-in-time recovery to object storage. | You want PostgreSQL on Kubernetes with failover and recovery run by an operator, instead of a hand-built StatefulSet. | Hand-managed PostgreSQL on VMs, or a managed cloud database when you cannot use one. | Object-store backup moved out of the operator: the in-tree Barman Cloud support has been deprecated since 1.26 in favor of the Barman Cloud Plugin, so start new clusters on the plugin. |
| **Strimzi** (Incubating) | Runs Apache Kafka on Kubernetes through operators that manage brokers, topics, users and MirrorMaker 2 (replication between Kafka clusters) as declarative objects. | You have already chosen self-hosted Kafka on Kubernetes; running it there without an operator is a mistake. | Hand-managed Kafka clusters, and certificate rotation done by following runbooks. | Kafka 4.0 (March 2025) removed ZooKeeper entirely, so a ZooKeeper-based cluster must migrate to KRaft (Kafka's built-in Raft metadata mode) before it can upgrade. Read the Strimzi upgrade notes before that upgrade. |
| **Fluid** (Incubating) | A data orchestration layer: a Dataset object binds remote data to pluggable caching runtimes, and pods are scheduled near data that is already cached. | Training and analytics jobs wait on remote storage, and idle GPU time is a visible cost. | Building cache plumbing yourself for each engine, or accepting the latency. | You now run cache clusters, with memory and SSD budgets, and the cache is a second place where data can be out of date. |

## Machine Learning

Three graduated or incubating CNCF projects focus on machine learning (ML), and they work together rather than compete. (Volcano and Fluid, covered earlier, also serve ML jobs.) Kubeflow is the broad platform for the ML lifecycle: data preparation, training, tuning and serving. KServe serves models. HAMi sits below both and splits physical GPUs, so the cluster does not waste its most expensive hardware. [The GenAI on Kubernetes manual](/docs/genai_kubernetes/) covers running these workloads.

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Kubeflow** (Graduated) | The ML lifecycle platform on Kubernetes: Pipelines for DAG workflows, Trainer for distributed training, Katib for tuning, Notebooks and Model Registry. | An organization runs ML as a discipline on its own Kubernetes: several teams, shared GPUs, audit requirements. | Ad hoc training scripts, with a scientist's terminal history as the only record of what ran. | The full platform is heavy; many teams run only Pipelines or only Trainer on its own, which is a valid choice. |
| **KServe** (Incubating) | Model inference as a platform, for predictive and generative models: you declare an InferenceService and get a runtime, autoscaling and canary traffic splitting. | You treat models as products: many models, many versions, canary releases, autoscaling on shared clusters. | A hand-built Flask app in front of a pickled model. | Scale to zero and cold starts work poorly with large models; loading tens of gigabytes on the first request needs deliberate design. |
| **HAMi** (Incubating) | Shares GPUs by virtualizing fractions of a device (a share of memory and a percentage of compute), so several pods can use one card with enforced isolation. | Your dashboards show low GPU utilization: shared inference clusters, notebook servers, CI jobs that use GPUs. | Allocating a whole card to a workload that uses a tenth of it. | It intercepts CUDA calls, so its isolation is weaker than hardware partitioning with NVIDIA MIG (Multi-Instance GPU), and a busy neighbor can raise your tail latency. |

## Edge, Metal, and Infrastructure

Edge computing runs workloads at many remote sites, often over slow or unreliable links; [the Edge Hardware manual](/docs/edge_hardware/) covers the devices. KubeEdge and OpenYurt both extend a cluster to edge nodes over such links, and they disagree about how much of Kubernetes to replace. metal3-io provisions the bare metal under your clusters. Crossplane works in the opposite direction: instead of putting Kubernetes on infrastructure, it manages infrastructure from inside Kubernetes.

| Dimension | KubeEdge | OpenYurt |
| --- | --- | --- |
| Approach | Replaces the node agent with EdgeCore and a cloud-to-edge message hub | Keeps the stock kubelet; adds the YurtHub caching proxy and node pools |
| IoT devices | Built in: device CRDs, protocol mappers | Not in the core; integrates EdgeX Foundry separately |
| Risk of falling behind upstream Kubernetes | The custom edge agent follows upstream Kubernetes one release at a time | Low; unmodified Kubernetes underneath |

| Project | Purpose and Scope | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **KubeEdge** (Graduated) | Extends a Kubernetes control plane to edge nodes over a dedicated cloud-to-edge channel, with device CRDs and protocol mappers for Internet of Things (IoT) devices. | Edge sites are constrained or often disconnected, and you must model and manage physical devices. | OpenYurt, when devices and long disconnections, not only distance, are the main problem. | EdgeCore is not a kubelet; some agents and CNI plugins that assume a kubelet need edge-specific handling. |
| **OpenYurt** (Incubating) | Turns a standard cluster into an edge cluster without forked components: a caching proxy runs beside the stock kubelet, and node pools group nodes by site. | Edge sites are small servers across many locations, and you want to stay close to upstream Kubernetes. | KubeEdge, when your edges run ordinary workloads rather than managing physical devices. | Site autonomy depends on the cache: a node can replay only what it has already seen, so during very long disconnections KubeEdge's local store handles more cases. |
| **metal3-io** (Incubating) | A declarative API for bare-metal servers: the BareMetalHost CRD and its operator inspect, power on and off, and install images on hardware through kubectl. | Fleets of bare-metal servers must become and stay Kubernetes clusters declaratively, especially with Cluster API (the Kubernetes project that manages clusters as objects). | PXE network-boot scripts and hand-managed server provisioning. | A management cluster must exist first, and BMCs (baseboard management controllers, the out-of-band management chips covered in [the Servers and Out-of-Band manual](/docs/servers_oob/)) behave differently across vendors. |
| **Crossplane** (Graduated) | Turns a Kubernetes cluster into a control plane for anything with an API; providers keep external resources matching their declared state. | A platform team offers infrastructure self-service through one reconciled control plane, behind one GitOps workflow. | Plan-and-apply tools such as [Terraform](/docs/terraform/), for teams that want continuous drift correction instead of periodic review. | A control plane that can delete production databases is itself critical infrastructure. Crossplane 2.0 (August 2025) made composite and managed resources namespaced, so you will find both v1-style and v2-style manifests in use. |

## Checking a Project Before You Adopt It

Every level and gotcha in this manual is a snapshot. Before you build on a project, check its current state yourself. These rules keep you from acting on an out-of-date summary, including this one:

* Check the project's level on the CNCF project roster before you commit. Levels change between KubeCon conferences, and the TOC vote can come weeks before the public announcement: the TOC approved KubeVirt and NATS in early November 2026, and the CNCF announced both on November 10.
* A graduated level means governance and adoption, not fitness for your environment. Read the Gotcha column; project marketing rarely mentions these problems.
* "On the landscape" and "hosted by the CNCF" are different claims. A landscape listing is reviewed for inclusion under the map's guidelines; it is not TOC admission, a maturity level or a product-quality endorsement.
* A project where one vendor does most of the work (Linkerd and Buoyant, NATS and Synadia, HAMi and Dynamia AI) is not disqualified, but you are trusting that company's roadmap and finances. Foundation governance and the trademark help if that company steps back, but they do not staff the project; check who else maintains it.
* When release notes announce a major rewrite (Crossplane 2.0 in August 2025, Helm 4 in November 2025, KServe's LLMInferenceService in 2026), assume the first blog posts and tutorials you find describe the old version until you check their date.

### Check a Project's Level From a Terminal

The CNCF publishes the landscape as a YAML data file, so you can check a project's level without a browser. These commands need `curl` plus `grep` or `awk`; the repository checks in the next section also need `jq`.

This command downloads the file and prints the name and level of one project. Replace `KubeVirt` with the project's name exactly as the data file spells it:

```console
$ curl -sL https://raw.githubusercontent.com/cncf/landscape/master/landscape.yml | grep -A6 'name: KubeVirt$' | grep -E 'name:|project:'
```

On 9 December 2026 it printed the following for KubeVirt:

```text
            name: KubeVirt
            project: graduated
```

The `project:` value is `sandbox`, `incubating`, `graduated` or `archived`; some entries put it in double quotes, such as `"incubating"`. If the command prints nothing, see [The Level Check Prints Nothing](#the-level-check-prints-nothing).

The same file records the date of each level change under the project's `extra` key, in the fields `accepted`, `incubating`, `graduated` and `archived`. This command prints those dates for one project. It reads from the project's `name:` line and stops at the next entry, so it never prints another project's dates:

```console
$ curl -sL https://raw.githubusercontent.com/cncf/landscape/master/landscape.yml | awk '/name: KubeVirt$/ {f=1; next} f && /- item:/ {exit} f && /^ *(accepted|incubating|graduated|archived):/'
```

For KubeVirt it prints:

```text
              accepted: '2019-09-06'
              incubating: '2022-04-19'
              graduated: '2026-11-04'
```

### Check Whether a Repository Is Still Maintained

A project's level does not tell you whether anyone still maintains it. The GitHub API reports whether a repository is archived (read-only) and when someone last pushed to it. Replace `<owner>` and `<repo>` with the project's repository:

```console
$ curl -s https://api.github.com/repos/<owner>/<repo> | jq '{archived, pushed_at}'
```

`"archived": true` means the repository is read-only and gets no more changes. A `pushed_at` date many months old means development has stopped or moved elsewhere. For example, the `kubernetes/ingress-nginx` repository reports `"archived": true` after its March 2026 retirement.

This command prints the latest release and its date, which tells you whether the project still ships:

```console
$ curl -s https://api.github.com/repos/<owner>/<repo>/releases/latest | jq '{tag_name, published_at}'
```

If either command prints `null` values, see [The Repository Check Prints `null`](#the-repository-check-prints-null).

## Failure Modes and Fixes

Adopting a CNCF project fails in a few common ways, and the checks in the previous section can fail in two ways. Each entry gives the symptom, the usual cause, how to confirm it and the fix.

### A Project You Depend On Stopped Releasing

You see no new releases for months, and known CVEs stay unfixed. The maintainers left, the sponsoring company stepped back, or the project was retired or archived, as ingress-nginx was in March 2026.

Check whether the repository is archived and when someone last pushed to it:

```console
$ curl -s https://api.github.com/repos/<owner>/<repo> | jq '{archived, pushed_at}'
```

Check the date of the latest release:

```console
$ curl -s https://api.github.com/repos/<owner>/<repo>/releases/latest | jq '{tag_name, published_at}'
```

Then check the project's level with the landscape command in [Check a Project's Level From a Terminal](#check-a-projects-level-from-a-terminal). An `archived` level or an archived repository confirms the cause. Plan a migration while the old version still runs: pick the replacement, run both side by side, and move traffic before the next CVE in the unmaintained version.

### A Tutorial's Commands Fail Against the Version You Installed

A command or a manifest from a tutorial returns an unknown-field or unknown-flag error. The tutorial describes an older major version; this is common after major changes such as Crossplane 2.0, Helm 4 and Istio's ambient mode.

For a command-line tool, check the version you run. For Helm:

```console
$ helm version --short
```

For a project that runs in the cluster, list the image versions of its Deployments:

```console
$ kubectl get deployments -n <namespace> -o 'custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

Compare that version with the tutorial's date and with the project's release notes. Work from the project's versioned documentation for the release you run, not from the first search result.

### Two Tools Fight Over the Same Job

Two policy engines reject the same object for different reasons, two schedulers compete for the same nodes, or two multicluster managers both push to the same clusters. The cause is overlapping adoption: each team picked its own tool for a job that should have one owner.

List the admission webhooks, so you can see whether more than one policy engine checks objects:

```console
$ kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations
```

List which scheduler each pod uses, so you can see whether a second scheduler places pods:

```console
$ kubectl get pods -A -o custom-columns=NAMESPACE:.metadata.namespace,NAME:.metadata.name,SCHEDULER:.spec.schedulerName
```

Write down which tool owns each job (admission policy, scheduling, multicluster placement, GitOps). Remove the duplicate and keep the tool whose scope matches the job.

### The Graduated Project Costs More to Run Than It Saves

The project's components use more CPU, memory and staff time than the problem it solves is worth. The team adopted a broad platform for a narrow need, for example a full mesh only for encryption in transit, or a developer portal for a dozen services.

Show what the project's components use right now. This command needs metrics-server in the cluster:

```console
$ kubectl top pods -n <namespace>
```

Write down the features you use and the components you run to get them. If you use a small fraction, move to the narrower tool from [Fast Picks](#fast-picks-a-default-for-each-area) or to what the platform already provides.

### The Vendor Behind a Project Changed Its Terms

Stable builds or support that you relied on now need a paid subscription, or the license of the vendor's own builds changed. This happens to projects where one vendor does most of the work; Linkerd's stable releases moved to vendors in 2024.

Check what the open source repository itself still publishes:

```console
$ curl -s https://api.github.com/repos/<owner>/<repo>/releases/latest | jq '{tag_name, published_at}'
```

Read the vendor's announcement and decide what changed: the open source code, the build artifacts, or only support. Then choose one path: pay for the vendor's distribution, build and patch releases yourself from the open source code, or plan a migration. Record the decision with a date to review it again.

### An Operator Made Day 1 Easy and Day 2 Hard

The operator installed a stateful system (Ceph, Kafka, PostgreSQL) in minutes, and the first failure needs expertise that nobody on the team has.

List the backup, restore and snapshot resource types that your installed operators offer:

```console
$ kubectl get crds -o name | grep -i -E 'backup|restore|snapshot'
```

This list identifies possible operator-managed recovery interfaces; it does not prove that backups or restore drills exist, and recovery may use database utilities or an external backup system instead. Find the actual recovery procedure and the evidence from its latest successful rehearsal. If there is none, rehearse a restore, a failover and a major upgrade in a test environment before production traffic depends on the system. If nobody can, use a managed service instead.

### The Level Check Prints Nothing

The landscape command from [Check a Project's Level From a Terminal](#check-a-projects-level-from-a-terminal) prints no lines. The usual cause is that the name you searched for is not the exact name in the data file. Some projects carry an abbreviation in parentheses, such as `Open Policy Agent (OPA)`, `Container Network Interface (CNI)` and `The Update Framework (TUF)`, and the search is case sensitive.

Search for part of the name, ignoring case:

```console
$ curl -sL https://raw.githubusercontent.com/cncf/landscape/master/landscape.yml | grep -i 'name: .*policy agent'
```

The output shows the exact name:

```text
            name: Open Policy Agent (OPA)
```

Run the level check again with the exact name that this search prints, for example `'name: Open Policy Agent (OPA)$'`. The `grep` pattern treats parentheses as plain characters, but the `awk` dates command treats them as grouping, so write `\(OPA\)` there. If the search finds the name but the level check still prints no `project:` line, the line sits further below the name; raise `-A6` to `-A15`.

### The Repository Check Prints `null`

A GitHub API command prints only `null` values, such as `"archived": null` and `"pushed_at": null`. Either the owner or repository name is wrong, you reached the GitHub API rate limit (60 requests per hour for requests without authentication), or, for the latest-release command, the project has no full GitHub release: it publishes only prereleases, or only Git tags.

Print the API's error message. For the latest-release check, add `/releases/latest` to the end of the URL:

```console
$ curl -s https://api.github.com/repos/<owner>/<repo> | jq -r '.message'
```

`Not Found` from the repository command means the owner or repository name is wrong, or the repository is private and your request is not authenticated; copy both names from the project's repository URL. `Not Found` from the latest-release command, when the repository command works, means there is no published full release. The project may publish only prereleases, which `/releases/latest` skips, or may not use GitHub releases at all; check its `/releases` list, its tags or its download page instead. A message that starts with `API rate limit exceeded` means you hit the limit. Wait for the limit to reset, or make an authenticated request with the GitHub CLI, which has a higher limit:

```console
$ gh api repos/<owner>/<repo> --jq '{archived, pushed_at}'
```

## Quick Reference

### Project Counts by Maturity Level

| Level | Count on 9 December 2026 | Meaning |
| --- | --- | --- |
| Graduated | 41 | Verified production adoption, maintainers from several organizations, third-party security review |
| Incubating | 38 | Verified adopters, security self-assessment, documented governance |
| Sandbox | 163 | Early stage, accepted for development on neutral ground |
| Archived | 28 | Retired by the TOC; no foundation support |

### Commands for Checking a Project

| Task | Command |
| --- | --- |
| Show a project's level | `curl -sL https://raw.githubusercontent.com/cncf/landscape/master/landscape.yml \| grep -A6 'name: <Project>$' \| grep -E 'name:\|project:'` |
| Show the dates of its level changes | `curl -sL https://raw.githubusercontent.com/cncf/landscape/master/landscape.yml \| awk '/name: <Project>$/ {f=1; next} f && /- item:/ {exit} f && /^ *(accepted\|incubating\|graduated\|archived):/'` |
| Find a project's exact name | `curl -sL https://raw.githubusercontent.com/cncf/landscape/master/landscape.yml \| grep -i 'name: .*<part of name>'` |
| Show whether a repository is archived | `curl -s https://api.github.com/repos/<owner>/<repo> \| jq '{archived, pushed_at}'` |
| Show the latest release | `curl -s https://api.github.com/repos/<owner>/<repo>/releases/latest \| jq '{tag_name, published_at}'` |
| Show an API error message | `curl -s https://api.github.com/repos/<owner>/<repo> \| jq -r '.message'` |

### Level Changes in 2026

The months below are the TOC approval dates recorded in the CNCF landscape data; public announcements sometimes followed weeks later. The table lists moves to incubating and graduated only; it leaves out new sandbox projects and sandbox projects archived during the year.

| Project | Change | Month approved |
| --- | --- | --- |
| Fluid | Moved to incubating | January 2026 |
| Tekton | Moved to incubating | March 2026 |
| Kyverno | Graduated | March 2026 |
| Microcks | Moved to incubating | May 2026 |
| OpenTelemetry | Graduated | May 2026 |
| HAMi | Moved to incubating | July 2026 |
| Confidential Containers | Moved to incubating | July 2026 |
| Buildpacks | Graduated | July 2026 |
| k8gb | Moved to incubating | July 2026 |
| Kubeflow | Graduated | July 2026 |
| Karmada | Graduated | September 2026 |
| Meshery | Moved to incubating | September 2026 |
| NATS | Graduated | November 2026 |
| CloudNativePG | Moved to incubating | November 2026 |
| KubeVirt | Graduated | November 2026 |
| Open Cluster Management | Moved to incubating | November 2026 |

### Graduated Projects by Area

| Area | Graduated projects |
| --- | --- |
| Orchestration | Kubernetes, Karmada, KubeVirt |
| Runtime and images | containerd, CRI-O, Buildpacks, Dragonfly, Harbor |
| Networking | Cilium, CoreDNS, Envoy |
| Service mesh | Istio, Linkerd |
| Observability | Prometheus, OpenTelemetry, Jaeger, Fluentd |
| Security and identity | Falco, Open Policy Agent, Kyverno, cert-manager, SPIFFE, SPIRE |
| Supply chain | in-toto, The Update Framework |
| Application delivery | Helm, Flux, Argo |
| Application runtime | Dapr, Knative, KEDA, NATS, CloudEvents |
| Data and storage | etcd, Rook, CubeFS, TiKV, Vitess |
| Machine learning | Kubeflow |
| Edge and infrastructure | KubeEdge, Crossplane |

### Incubating Projects by Area

| Area | Incubating projects |
| --- | --- |
| Orchestration | Open Cluster Management, Volcano, OpenKruise |
| Runtime and images | Lima, Flatcar Container Linux, Confidential Containers, wasmCloud |
| Networking | Container Network Interface, Contour, Emissary-Ingress, k8gb, gRPC |
| Service mesh | Meshery |
| Observability and chaos | Thanos, Cortex, OpenCost, Chaos Mesh, Litmus |
| Security and identity | Keycloak, Kubescape, OpenFGA, Cloud Custodian |
| Supply chain | Notary Project |
| Application delivery | Tekton, KubeVela, Operator Framework, Backstage, Artifact Hub |
| Application runtime | OpenFeature, Microcks |
| Data and storage | Longhorn, CloudNativePG, Strimzi, Fluid |
| Machine learning | KServe, HAMi |
| Edge and infrastructure | OpenYurt, metal3-io |

## Sources

- [CNCF projects](https://www.cncf.io/projects/): the roster of hosted projects and their current levels.
- [CNCF landscape data file](https://github.com/cncf/landscape/blob/master/landscape.yml): each project's level and its accepted, incubating, graduated and archived dates, used for the counts, the 2026 changes and the terminal checks.
- [CNCF landscape](https://landscape.cncf.io/): the full market map, which carries no maturity claim.
- [CNCF TOC graduation application template](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-graduation-application.md) and [incubation application template](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-incubation-application.md): the criteria for each level.
- [CNCF announces KubeVirt graduation](https://www.cncf.io/announcements/2026/11/10/cloud-native-computing-foundation-announces-kubevirt-graduation/) and [CNCF announces NATS graduation](https://www.cncf.io/announcements/2026/11/10/cncf-announces-nats-graduation-solidifying-a-production-ready-foundation-for-messaging-across-cloud-and-edge/): the November 10, 2026 announcements.
- [CNCF and Synadia align on the future of NATS](https://www.cncf.io/announcements/2025/05/01/cncf-and-synadia-align-on-securing-the-future-of-the-nats-io-project/): the 2025 settlement.
- [Kubernetes blog, "Ingress NGINX Retirement: What You Need to Know"](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/): the March 2026 retirement and the Gateway API recommendation.
- [Kubernetes releases](https://kubernetes.io/releases/): the support window of the three most recent minor releases.
- [Announcing Linkerd 2.15](https://linkerd.io/2024/02/21/announcing-linkerd-2.15/): the change to vendor-produced stable releases.
- [Linkerd telemetry and monitoring](https://linkerd.io/2-edge/features/telemetry/): the golden metrics Linkerd records.
- [Flatcar systemd-sysext documentation](https://www.flatcar.org/docs/latest/sys-ext/): extending the read-only base OS with system extension images.
- [Announcing Crossplane 2.0](https://blog.crossplane.io/announcing-crossplane-2-0/): namespaced composite and managed resources.
- [Helm 4 released](https://helm.sh/blog/helm-4-released): the November 2025 major release.
- [KServe 0.17 release](https://kserve.github.io/website/blog/kserve-0.17-release): LLMInferenceService reaching production readiness.
- [OpenFeature mid-2026 update](https://openfeature.dev/blog/openfeature-mid-2026-update): specification v0.9.0.
- [KEDA scalers](https://keda.sh/docs/latest/scalers/): the list of built-in scalers.
- [GitHub REST API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api): the 60-requests-per-hour limit for requests without authentication.

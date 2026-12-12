---
title: "CNCF Landscape Field Manual"
description: "Every graduated and must-know incubating CNCF project, grouped by area, with what it replaces and the one gotcha that bites."
sidebar:
  label: "CNCF Landscape"
  order: 105
---

Download the [CNCF Landscape PDF](/field-manuals/cncf_landscape.pdf) for offline use, the [EPUB](/field-manuals/epub/cncf_landscape.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cncf-landscape-field-manual).

## About This Manual

This manual covers the software the Cloud Native Computing Foundation (CNCF) hosts: every project at the graduated level, and every incubating project, grouped by the job it does, with what it replaces and the gotcha that bites first. It does not cover the thousand-plus sandbox projects and commercial products on the landscape map, and it does not teach any project in depth; where the library has a manual for a project, such as [the Kubernetes manual](/docs/kubernetes/) or [the Cilium manual](/docs/cilium/), this one links to it. [The Platform Engineering manual](/docs/platform_engineering/#build-buy-or-adopt) covers how to decide whether to adopt open source at all.

It is for engineers choosing or reviewing a cloud native stack. Project levels change several times a year, so treat every level here as a dated snapshot: they were checked against the CNCF project roster and the CNCF landscape data on 2026-12-09, which listed 41 graduated and 38 incubating projects. [Reading a Project Page Correctly](#reading-a-project-page-correctly) shows how to check a level yourself before you commit to it.

## What the CNCF Is

The CNCF is a foundation within the Linux Foundation that owns the trademarks, repositories and governance of open source projects such as Kubernetes, Prometheus and Envoy. Owning them in a neutral foundation means no single company can relicense the project or take it away from its users. A body of elected engineers, the Technical Oversight Committee (TOC), decides which projects join and how far each one has matured.

Two things are easy to confuse. The **landscape** (landscape.cncf.io) is a market map of well over a thousand products and projects; a vendor submitting a logo is enough to appear on it, and appearing claims nothing about quality. A **hosted project** is one the TOC accepted, and it sits at one of the maturity levels below. Everything in this manual is a hosted project.

### The Maturity Ladder

Each hosted project sits at one level. The criteria come from the TOC's incubation and graduation application templates.

| Level | What it requires | What it does not signal |
| --- | --- | --- |
| Sandbox | The TOC finds the idea worth developing in neutral territory | Endorsement, production readiness, or that it will ever graduate |
| Incubating | At least three independent adopters the TOC verifies (development or test use counts), a security self-assessment, an OpenSSF Best Practices passing badge, documented governance | Fitness for your environment or workload shape |
| Graduated | Production adopters the TOC verifies, maintainers from at least two organizations, a third-party security review and a joint security assessment, governance no single organization controls | That it is the right tool for you, or that it is well staffed this year |
| Archived | The TOC has retired the project; the code stays readable but the foundation no longer supports it | That the software stopped working, only that nobody is accountable for it |

A graduated badge is a governance and adoption signal, not a product review. An incubating project with a tight, focused scope is often a better operational choice than a graduated platform you would use five percent of. Projects do get archived when their maintainers leave: rkt in 2019 and Open Service Mesh in 2023 are two examples.

## Fast Picks

With the ladder in mind, start here if you have one question per category. Each pick is a default, not a mandate; the sections that follow give the reasoning.

| Category | Default pick | Add only when | Skip entirely when |
| --- | --- | --- | --- |
| Orchestration | [Kubernetes](/docs/kubernetes/), plain | Cluster count (Karmada or Open Cluster Management), batch gang scheduling (Volcano), huge fleet churn (OpenKruise) or VM consolidation (KubeVirt) becomes the daily problem | A dozen containers on three hosts; systemd plus [Podman](/docs/podman/) is less machine to break |
| Runtime and hosts | [containerd](/docs/containerd/) under the kubelet | CRI-O on OpenShift or hardened Kubernetes-only estates; [Harbor](/docs/harbor/) once the registry is a platform | Your distribution already chose a runtime for you, which it almost certainly did |
| Networking | [Cilium](/docs/cilium/) as CNI | Contour or Envoy Gateway at the edge, now that ingress-nginx has retired; k8gb for cross-cluster DNS failover | A tiny or embedded cluster where flannel-class simplicity is enough |
| Service mesh | No mesh | Linkerd for mTLS plus reliability plus metrics; [Istio](/docs/istio/) ambient when you need L7 policy, multicluster or VM workloads | You only need encryption in transit; Cilium's WireGuard mode covers that |
| Observability | [Prometheus](/docs/prometheus/) plus [OpenTelemetry](/docs/opentelemetry/) | Thanos once you need global query and long retention across clusters | Never; this pair is the floor for everyone |
| Security and identity | [cert-manager](/docs/cert_manager/) plus [Kyverno](/docs/kyverno/) | [SPIFFE and SPIRE](/docs/spire/) when identity must cross platform boundaries; [Keycloak](/docs/keycloak/) when you must own human SSO | You are duplicating the same rule in two policy engines at once |
| Supply chain | [cosign](/docs/cosign/) for artifact signing (OpenSSF, not CNCF), or Notary Project if you run your own PKI | in-toto provenance attestations once a regulator will ask how something was built; TUF when a mirror sits between you and your publisher | You pull everything from one trusted, TLS-authenticated registry you control |
| Application delivery | [Helm](/docs/helm/) for packaging, [Flux](/docs/flux/) or [Argo CD](/docs/argocd/) for GitOps | Argo Rollouts for canaries; Tekton only under sovereignty or provenance requirements | Hosted CI covers you and nothing forces in-cluster pipelines |
| Application runtime | KEDA for event-driven scaling | Knative when request-driven services with idle time dominate; Dapr as a deliberate architecture bet across a whole portfolio | A monolith or two-service system; the sidecar cost buys nothing |
| Data and storage | Your cloud's CSI driver, or [Longhorn](/docs/longhorn/) on your own metal | Rook when a platform team offers block, file and object as a service; CloudNativePG for PostgreSQL; Strimzi once you have committed to [Kafka](/docs/kafka/) | You are adding a stateful system nobody on the team can debug at 3 a.m. |
| Machine learning | Nothing, until you have a GPU utilization problem | HAMi first if GPUs idle; KServe for serving; Kubeflow only once training volume demands shared pipelines and tenancy | "SSH to the GPU box" still works for one team and one model |
| Edge and infrastructure | Independent per-site clusters under GitOps | KubeEdge for constrained or device-heavy edges; OpenYurt for server-shaped multi-site edges; Crossplane for infrastructure self-service | A handful of sites that can each stand alone indefinitely |

## Orchestration and Scheduling

Kubernetes is the one settled answer in this category: nothing in the foundation competes with it, and every other project here extends it rather than replacing it. The real decision is never "which one," it is "do I need this layer at all." Each extension adds a control plane, custom resources, and an upgrade dependency to every cluster that runs it.

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Kubernetes** (Graduated) | A declarative database of desired state with controllers that continuously reconcile reality toward it, backed by etcd. | You run many services with independent lifecycles and need self-healing, declarative operations. | The substrate everything else in this manual assumes. | Day 2 is the job: etcd care, certificate rotation, and upgrades across a three-minor support window are standing work, not a project. |
| **Karmada** (Graduated) | One control plane that propagates ordinary Kubernetes manifests to many member clusters with placement and override policies. | Cluster count, not workload count, is the daily operational problem. | Extends the Kubernetes API across clusters; competes with GitOps-per-cluster. | Centralizes placement and RBAC authority across every member cluster it touches; do not adopt it for two clusters. |
| **Open Cluster Management** (Incubating, Nov 2026) | A hub-and-spoke multicluster manager: a hub cluster registers managed clusters, places workloads on them by policy, and delivers manifests through per-cluster agents. | You manage a fleet of clusters and want registration, placement and add-on delivery without making the hub a proxy for every API call. | Competes with Karmada for the multicluster control slot; complements GitOps tools as a placement layer. | The hub can push work to every managed cluster, so it is a high-value target; pick one of Karmada or Open Cluster Management, not both. |
| **Volcano** (Incubating) | A batch and gang scheduler for Kubernetes with queues, fair-share, and preemption, built for AI training and HPC. | Your primary workload is gang-shaped batch: training runs, simulation, rendering, shared accelerators. | Runs alongside, not instead of, the default scheduler. | Workloads split between schedulers can race for the same nodes; check whether Kueue's quotas alone solve your problem first. |
| **OpenKruise** (Incubating) | Enhanced workload controllers (CloneSet, Advanced StatefulSet and DaemonSet, SidecarSet) adding in-place updates that skip reschedule churn. | Pod churn, image-only rollouts and fleet-wide sidecar upgrades, is a measured cost at tens of thousands of pods. | Extends Deployments, StatefulSets, and DaemonSets. | Your manifests stop being vanilla Kubernetes; every consumer of them, including new hires, learns a second workload API. |
| **KubeVirt** (Graduated, Nov 2026) | Runs virtual machines as Kubernetes custom resources, executed as KVM and QEMU guests inside pods. | You run Kubernetes on metal and carry a minority of VM workloads you want on the same platform. | Extends the workload model to KVM guests, replacing a second hypervisor platform. | Wants bare metal; nested virtualization is fine for labs, not production, and live migration needs ReadWriteMany storage. |

## Runtimes, Images, and Hosts

A realistic host stack picks one runtime under the kubelet, builds images with whatever teams can sustain, stores them in a registry with real policy, and runs on a host OS you stop logging into. The last two entries here are bets, not defaults: Confidential Containers changes what the runtime protects, and wasmCloud changes the unit of execution.

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **containerd** (Graduated) | The default container runtime daemon: pulls images, manages snapshots, and supervises containers through runc or crun under the CRI. | You are picking a runtime at all; it is the null hypothesis and most distributions already chose it. | The runtime slot under Docker, K3s, RKE2, and most managed clusters. | It is infrastructure, not a human workflow; config schema changes between major versions catch fleets that hand-template `config.toml`. |
| **CRI-O** (Graduated) | A runtime built for exactly one caller, the kubelet, version-locked to each Kubernetes minor release. | The host's only job is Kubernetes and you want a minimal, SELinux-friendly, version-matched runtime. | An alternative to containerd in the same slot; the engine under OpenShift. | No standalone container workflow; hosts that also run ad hoc containers need a second tool. |
| **Buildpacks** (Graduated) | Turns application source into OCI images with no Dockerfile, through a builder image and the CNB lifecycle; rebase swaps a patched base under hundreds of images in seconds. | A platform team serves many application teams in mainstream languages and wants centralized, patchable builds. | Dockerfile-plus-review-burden authorship by every application team. | Anything the buildpack does not anticipate (odd native deps, unusual layouts) is harder than a ten-line Dockerfile would be. |
| **Dragonfly** (Graduated) | Peer-to-peer image and file distribution: per-node agents schedule piece-level transfers so the registry seeds once per cluster, not once per node. | Node counts run into the hundreds, or edge estates sit on thin links and pull storms gate rollouts. | A plain registry mirror, once that mirror becomes the rollout's bottleneck. | It is a distributed system of its own, manager, scheduler, per-node daemons; below a few hundred nodes it is more than you need. |
| **Harbor** (Graduated) | A self-hosted OCI registry with RBAC, replication, embedded Trivy scanning, retention policy, and robot accounts. | You self-host artifacts for multiple teams with promotion between environments or enclaves. | A bare registry plus bolted-on scanning and replication scripts. | Many moving parts (Postgres, Redis, Trivy); garbage collection must be scheduled and watched or storage grows without bound. |
| **Lima** (Incubating) | Runs Linux VMs on macOS and Linux with file sharing, port forwarding, and a containerd and nerdctl toolchain preinstalled; the engine under Colima and Rancher Desktop. | Mac-based developers need open, scriptable Linux containers with no license fee. | Docker Desktop, for teams that want the VM definition in a repo instead of an onboarding document. | Developer tool only, never production; x86 guests on Apple silicon run under slow emulation. |
| **Flatcar Container Linux** (Incubating) | A minimal, immutable Linux distribution: read-only root, no package manager, atomic A/B updates with rollback. | You run dedicated container hosts, Kubernetes nodes, or edge fleets where drift and patch latency are the enemy. | Mutable general-purpose Linux as the node OS. | No `apt install`, ever; every agent and debug tool must come as a container or a systemd-run image. |
| **Confidential Containers** (Incubating) | Runs Kubernetes pods inside hardware trusted execution environments (AMD SEV-SNP, Intel TDX) so the workload is protected from the host and its administrators. | A regulator, customer, or threat model requires the infrastructure operator to sit outside the trust boundary. | Builds on Kata Containers plus attestation; not a replacement for ordinary runtime hardening. | Hardware-bound to specific CPU generations; attestation key brokers are real infrastructure you must operate correctly. |
| **wasmCloud** (Incubating) | Runs applications as sandboxed, polyglot WebAssembly components over typed WASI interfaces, with capabilities supplied at runtime across a lattice of hosts. | Large numbers of small, event-driven units, or edge density where cold starts and footprint dominate. | A deliberate bet on the component model instead of containers, not a drop-in replacement for either. | This is a rewrite, not lift-and-shift; raw sockets, threads, and native libraries still fight the sandbox. |

## Networking

Networking stacks in layers, and each project owns one. CNI is the bottom contract. Cilium is the dominant implementation of that contract, grown upward into policy and observability. Envoy is the universal Layer 7 data plane; Contour and Emissary-Ingress are two control planes driving it at the cluster edge. That edge decision became urgent for many estates in March 2026, when the Kubernetes project retired ingress-nginx, its community NGINX ingress controller: existing installs keep running, but there are no further releases, bug fixes or security patches, and SIG Network recommends migrating to Gateway API or another controller.

| Edge Option | Data Plane | Model | Honest Position |
| --- | --- | --- | --- |
| Contour | Envoy | HTTPProxy CRD with delegation, plus Gateway API | Focused, stable; multi-team delegation is the differentiator |
| Emissary-Ingress | Envoy | Mapping CRDs, self-service gateway | Feature-rich but maintainer-constrained since its founding company stepped back |
| Cilium Gateway API | Envoy embedded in Cilium | Gateway API native | One component fewer if Cilium is already your CNI |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Container Network Interface** (Incubating) | A specification and reference plugins, not a network: the ADD, DEL, CHECK contract every pod network implements. | You are debugging a node stuck in `ContainerCreating`; the kubelet log names the plugin and the error. | The contract every pod network (Cilium, Calico, flannel) implements underneath. | Deliberately narrow: no services, no policy, no opinions about encapsulation; config lives as files on nodes. |
| **Cilium** (Graduated) | eBPF-based networking, security, and observability; plausibly replaces CNI, kube-proxy, NetworkPolicy, and bolt-on flow observability at once. | You are standing up a serious new cluster and want L7 and DNS-aware policy with Hubble flow debugging. | kube-proxy's iptables service path, and separate policy and observability tooling. | Features gate on kernel version; a Cilium bug or bad upgrade is now a cluster-wide event. |
| **CoreDNS** (Graduated) | A chain-of-plugins DNS server; the default cluster DNS behind every Service and pod lookup in Kubernetes. | You rarely choose it affirmatively; you size, cache, and watch it, or deploy it standalone for labs and edge zones. | The default cluster DNS; a legitimate BIND alternative outside clusters. | Inherits `ndots:5` search-path amplification, and an OOM-killed CoreDNS takes cluster name resolution down with it. |
| **Envoy** (Graduated) | A Layer 4 and Layer 7 proxy built to be driven dynamically by a control plane through the xDS API family. | You are building a platform edge or regional proxy tier and will own a control plane. | NGINX or HAProxy, when software rather than a human needs to write the config. | Unusable hand-configured at scale; "just Envoy" quietly becomes "Envoy plus the control plane you now maintain." |
| **Contour** (Incubating) | An ingress controller driving Envoy, built around the HTTPProxy CRD's include-and-delegate model for multi-team ownership. | Multiple teams share clusters and need delegated, reviewable ingress ownership. | One contender filling the gap left by ingress-nginx's March 2026 retirement. | No built-in auth portal or rate limiting; those are wired externally. |
| **Emissary-Ingress** (Incubating) | An Envoy-based API gateway with self-service Mapping CRDs that let application teams own their own routes. | You already run it; a planned migration beats a panicked one. | Alternative to Contour and Envoy Gateway for self-service ingress. | Ambassador Labs, which created it, stepped back from leading it, so releases depend on community maintainers; check the bundled Envoy version and CVE response time before trusting it at an internet-facing edge. |
| **k8gb** (Incubating) | A global server load balancer using DNS alone to fail traffic over between clusters, with no proxy tier. | You need active-passive or coarse active-active cross-cluster failover without new data-plane infrastructure. | Cloud GSLB (Route 53, Traffic Manager) for on-prem and hybrid estates. | Failover speed is bounded by DNS TTLs and caching resolvers; sessions in flight are not moved. |
| **gRPC** (Incubating) | A contract-first RPC framework over HTTP/2 with generated clients and servers, streaming, deadlines, and cancellation. | You are building internal service-to-service APIs, especially polyglot or streaming-heavy. | Hand-rolled REST for internal calls. | Long-lived HTTP/2 connections defeat ClusterIP's per-connection balancing; you need L7 awareness or you hot-spot one pod. |

## Service Mesh

Prove you need a mesh before adopting one. The payoff shows up when you need several of mTLS everywhere, traffic shifting, uniform retries, cross-team authorization, and consistent telemetry you cannot get another way; if you only need encryption in transit, Cilium's WireGuard mode is cheaper, and if you only need telemetry, OpenTelemetry is cheaper. The category has consolidated hard: two meshes matter inside CNCF.

| Option | Data Plane | Model | Honest Position |
| --- | --- | --- | --- |
| Istio | Envoy sidecar, or ztunnel plus waypoints (ambient) | Full-featured, Kubernetes-centric, VM-capable | The feature ceiling and the complexity ceiling; ambient narrows the gap |
| Linkerd | Purpose-built Rust micro-proxy sidecars | Deliberately minimal | Easiest mesh to run; since 2.15 (February 2024) stable releases come from vendors, chiefly Buoyant, not the open source project |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Istio** (Graduated) | The deepest mesh: SPIFFE-compatible mTLS, rich L7 traffic management, fine-grained authorization, in sidecar or ambient mode. | Requirements use its depth: multicluster, strict authz policy, L7 traffic engineering, or VM integration. | Alternative to Linkerd; new deployments should start ambient and add waypoints only where L7 is actually needed. | Two data-plane modes mean every existing install carries a migration question, and complexity concentrates even after ambient. |
| **Linkerd** (Graduated) | The minimalist mesh: automatic mTLS, retries, load balancing, and golden-signal metrics from a small Rust micro-proxy. | The requirement list is mTLS, reliability, and metrics, and operational simplicity beats features. | Alternative to Istio for the common small-platform-team case. | Since 2.15 the open source project publishes only edge releases, about every ten days; versioned stable builds with CVE backports come from Buoyant Enterprise for Linkerd, which is free only for small organizations. |
| **Meshery** (Incubating) | Not a mesh, a management and benchmarking plane for comparing meshes on your own workloads with repeatable performance runs. | You are in the evaluation phase: same app, same cluster, different meshes, measured. | Blog-post-driven mesh decisions. | Scope its cluster-deploy credentials carefully; a tool that can install a mesh can also remove one. |

## Observability and Chaos

Prometheus owns metrics, OpenTelemetry owns instrumentation and transport for every signal, Jaeger stores and explores traces, and Fluentd's family moves logs. Thanos and Cortex compete directly to scale Prometheus past one server's retention and reach. Chaos Mesh and Litmus compete to break your systems on purpose so the rest of this spine can watch it happen.

| Option | Model | Operational Shape | Honest Position |
| --- | --- | --- | --- |
| Thanos | Extends running Prometheus servers; global query plus object storage | Sidecars or receivers, store gateway, compactor | The incremental path; keeps Prometheus at the edge |
| Cortex | Centralized, multi-tenant push; Prometheus remote-writes into it | Horizontally scaled microservices over object storage | Capable, but its founding vendor forked it into Grafana Mimir in 2022 |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Prometheus** (Graduated) | Pull-based metrics: scrapes targets, stores a local time series, evaluates alerting rules, answers PromQL; Alertmanager routes what fires. | You need a metrics system at all; it is the assumption the rest of the ecosystem makes. | Nothing; everything else in this category extends it. | A single server has local retention and no multi-cluster view by design; one high-cardinality label can take it down. |
| **Thanos** (Incubating) | Extends running Prometheus servers with a sidecar uploading blocks to object storage, plus a global, deduplicating query layer. | You already run per-cluster Prometheus and need global query and long retention. | Nothing; it is the lowest-friction path to multi-cluster Prometheus. | Sidecars, queriers, store gateways, and a compactor are each their own failure mode; compactor halts on overlapping blocks are a rite of passage. |
| **Cortex** (Incubating) | A centralized, natively multi-tenant metrics service that Prometheus servers remote-write into, scaling independently over object storage. | You need hard tenant isolation and central push, and can staff a database-team-sized workload. | Thanos, when native multi-tenancy is a hard requirement. | Remote write forfeits Prometheus's local self-sufficiency; the center going down blinds every edge unless you also keep local Prometheus. |
| **OpenTelemetry** (Graduated) | The instrumentation standard: one API and SDK set, one wire protocol (OTLP), and a Collector for traces, metrics, and logs. | You are writing any new instrumentation at all. | Vendor-specific instrumentation SDKs and agents. | Maturity varies by signal; logs arrived later and profiling is still emerging, so check the status matrix for your language. |
| **Jaeger** (Graduated) | A distributed tracing backend, rebuilt in v2 on the OpenTelemetry Collector framework, consuming OTLP natively. | You want a neutral, self-hosted trace backend behind OpenTelemetry, especially where data cannot leave your estate. | Vendor-specific tracing agents and translation layers. | The storage tier (Cassandra or OpenSearch) is the real cost; sampling policy decides what survives to be shown. |
| **Fluentd** (Graduated) | A collector-router with a large plugin ecosystem routing logs from many sources to many destinations through one declarative pipeline. | You need its plugin breadth or aggregation features specifically. | For new estates, its sibling Fluent Bit is the better default at the edge. | Ruby runtime cost at high throughput is exactly why Fluent Bit exists; development energy has moved to the sibling project. |
| **OpenCost** (Incubating) | Meters Kubernetes resource usage and prices it against cloud billing or on-prem rates, allocated by namespace, deployment, and team. | More than one team shares a cluster and the capacity bill is anyone's recurring argument. | Faith-based capacity negotiation. | Allocation is attribution, not truth; shared and idle cost follow policy choices you must make and defend. |
| **Chaos Mesh** (Incubating) | A chaos engineering platform injecting precise faults (pod kill, network partition, I/O and time faults) as Kubernetes CRDs. | You want precise, declarative fault injection with minimal platform around it, especially for stateful systems. | Hand-rolled fault scripts and tribal-knowledge incident drills. | A fault injector with cluster-wide privileges is itself a risk; RBAC scoping and namespace allowlists are mandatory. |
| **Litmus** (Incubating) | A chaos platform built around the program rather than the primitive: a control plane, pass-fail probes, and a trending resilience score. | You are building a recurring, scored, pipeline-gated chaos practice across clusters and teams. | Chaos Mesh, when you want the fuller program scaffolding instead of sharper low-level faults. | Pin ChaosHub experiment versions like any dependency; running unpinned chaos against production is a self-describing mistake. |

## Security, Policy, and Identity

Security here is at least six separate problems. Detection at runtime is Falco. Admission-time policy is the one direct competition: Open Policy Agent against Kyverno, with Kubernetes's own in-tree CEL admission as a third option every evaluation should include. Machine identity splits into certificates (cert-manager) and workload identity proper (SPIFFE and SPIRE). Human identity is Keycloak. The rest barely overlap; a hardened estate plausibly runs seven of these at once.

| Policy Option | Language | Scope | Honest Position |
| --- | --- | --- | --- |
| Open Policy Agent, with Gatekeeper | Rego | General purpose: admission, APIs, CI, Terraform | Most expressive and portable; Rego is a real language to learn |
| Kyverno | YAML plus CEL | Kubernetes-first | The platform-team favorite: validate, mutate, generate, no new language |
| ValidatingAdmissionPolicy (in-tree) | CEL | Kubernetes admission validation only | No webhook to run; right for simple rules, not a policy program |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Falco** (Graduated) | Runtime threat detection watching kernel syscalls through eBPF, plus plugin event sources, against a maintained rule set. | You need to know what workloads actually do at runtime: regulated or multi-tenant clusters. | Nothing; detection has no substitute once prevention has already failed. | Detection only; untuned Falco on a busy estate produces noise until exceptions are curated, and an unread detector is worse than none. |
| **Open Policy Agent** (Graduated) | A general-purpose policy engine in Rego, embeddable or run as a sidecar, gating admission, CI, and API authorization under one language. | Policy spans more than Kubernetes, or your rules are too data-driven for YAML. | Separate, bespoke policy logic per system (CI gates, admission webhooks, API authz). | Rego has a real learning curve; policy written cleverly becomes unmaintainable exactly like code. |
| **Kyverno** (Graduated) | Kubernetes policy written as Kubernetes resources: validate, mutate, generate, and verify image signatures in the resources' own grammar. | You are the default policy engine for a Kubernetes platform team; this is the sweet spot. | OPA, when scope stays inside Kubernetes and the team should not have to learn Rego. | Sits on the admission critical path; its availability, latency, and failure policy are cluster-wide facts you must engineer for. |
| **cert-manager** (Graduated) | Automates X.509 issuance and renewal from any Issuer (ACME, private CA, Vault, Venafi), storing certs in a reconciled Secret. | Effectively every cluster that terminates TLS or runs webhooks; its absence is what needs justifying. | Expiry-driven outage risk and manual certificate rotation. | Automates issuance, not PKI design; trust hierarchy and root custody are still your architecture to get right. |
| **SPIFFE** (Graduated) | A specification for workload identity: SPIFFE IDs, SVID credentials, and a Workload API with no bootstrap secret required. | More than one platform must agree on who a workload is: mesh-to-mesh, cluster-to-VM, org-to-org. | Per-platform identity (cloud IAM roles, mesh-internal certs) accepted without a federation path. | A spec alone does nothing; the operational reality, and the sharp edges, live in SPIRE or a mesh. |
| **SPIRE** (Graduated) | The production implementation of SPIFFE: a server and node agents that attest nodes and workloads from platform facts. | Identity must span platforms a single mesh cannot cover: mixed VM and Kubernetes, multi-cloud, federation. | Distributed bootstrap secrets as an identity mechanism. | Real infrastructure on the critical path; registration-entry hygiene at scale is a program, not an install. |
| **Keycloak** (Incubating) | A self-hosted IAM server for humans: OIDC, OAuth 2.0, SAML, realms, LDAP and AD federation, MFA including passkeys. | You must own human identity: self-hosted or airgapped estates, SSO consolidation without a SaaS IdP. | A cloud identity provider, when you cannot or will not depend on one. | A critical stateful service now on your pager; an identity outage is an everything outage. |
| **Kubescape** (Incubating) | Kubernetes posture assessment against CIS and NSA-CISA frameworks, with eBPF relevancy filtering for which vulnerable packages are actually loaded. | You need fast posture visibility: pre-audit hardening or recurring compliance evidence. | Assembling config, image, and RBAC scanning from three separate tools. | Assessment is not enforcement; findings still need an owner and a policy engine to make them stick. |
| **OpenFGA** (Incubating) | Relationship-based authorization in the Zanzibar lineage: model types and relations, store tuples, query access at request time. | Your application's permission model has outgrown roles: sharing, hierarchies, org structures. | Hand-rolled permission queries and ad hoc role checks. | Tuple hygiene, keeping relationships synced with your app's own data, is a standing engineering discipline. |
| **Cloud Custodian** (Incubating) | Policy-as-code for cloud accounts: YAML policies that select resources across AWS, Azure, and GCP and act on them. | Cloud accounts outnumber the people watching them: cost hygiene, tag enforcement, off-hours cleanup. | Manual account audits and one-off cleanup scripts. | Reactive by nature, correcting what exists minutes or hours later; pair it with pipeline-time checks for the preventive half. |

## Supply Chain

These three projects are layers, not competitors. in-toto attests to how an artifact was produced. The Update Framework secures how artifacts and metadata are distributed. The Notary Project signs and verifies individual artifacts in OCI registries. One name belongs here that is not a CNCF project: sigstore, with its `cosign` CLI, lives at the OpenSSF; you will meet it in many CNCF projects' release pipelines. [The cosign manual](/docs/cosign/) covers it.

| Project | What It Protects | Core Artifact | Typical Verifier |
| --- | --- | --- | --- |
| in-toto | The build process: which steps ran, in what order, on what inputs | Signed attestations (SLSA provenance) | Pipeline gates, admission controllers |
| TUF | The distribution channel: freshness, consistency, key-compromise recovery | Signed role metadata (root, targets, snapshot, timestamp) | Update clients on the TUF client libraries |
| Notary Project | The individual artifact: publisher identity on an image or blob | Registry-stored signature with X.509 chain | `notation verify`, Kyverno, Ratify |
| cosign (OpenSSF, for comparison) | The individual artifact: keyless or key-based identity, plus a transparency log | Registry-stored signature or Sigstore bundle | `cosign verify`, policy-controller, Kyverno |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **in-toto** (Graduated) | Attests to how an artifact was built: signed layouts name authorized steps, signed link metadata records what each step consumed and produced. | A regulator or incident responder will ask how an artifact came to exist. | Trusting a build pipeline on reputation alone; underlies SLSA provenance and GitHub Artifact Attestations. | Full layout verification is rarely deployed end to end; most adopters stop at emitting provenance without a layout that verifies it. |
| **The Update Framework** (Graduated) | Secures distribution across four signed metadata roles (root, targets, snapshot, timestamp) so a compromised mirror cannot feed stale or substituted files. | You operate a distribution channel crossing infrastructure you do not fully control, including one-way airgap transfers. | Plain registry signing, once a mirror or courier sits between publisher and consumer. | There is no "tuf install" product; standing up a repository is real integration engineering, and broken timestamp re-signing halts updates on a schedule. |
| **Notary Project** (Incubating) | Signs and verifies OCI artifacts via `notation`, with signatures stored in the registry and a trust store and trust policy driving verification. | Your organization already runs certificate-lifecycle PKI and wants CA-based identity and revocation. | cosign, when you want enterprise PKI, CRLs, and RFC 3161 timestamping instead of keyless OIDC identity. | Most upstream projects publish cosign signatures, not Notation ones; it tends to be the tool for what you sign, not what you consume. |

## Application Delivery

This category moves software onto clusters: Helm packages it, Flux and Argo CD reconcile it from Git in the one head-to-head rivalry in this chapter, Tekton and Argo Workflows run pipelines, and Backstage fronts the whole estate with a developer portal.

| Dimension | Flux | Argo CD |
| --- | --- | --- |
| Architecture | Toolkit of small controllers, API-only | Product with API server, UI, and its own CLI |
| UI | None in-project; bring your own | First-class web UI, the project's defining feature |
| Helm handling | Real Helm releases via HelmRelease, with remediation | Charts rendered to manifests; no Helm release state |
| Pick when | GitOps as platform plumbing: Helm-heavy, airgapped, controller-minded | GitOps as a product for people: UI-led adoption, mixed teams |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Helm** (Graduated) | The package manager for Kubernetes: bundles manifests into versioned charts and manages installed releases with upgrade, rollback, and history. | You package anything installed more than once or handed to anyone else. | Nothing; it is the lingua franca almost every other project here consumes. | No reconciliation on its own; drift after a release is invisible until the next upgrade, which is the gap GitOps tools fill. |
| **Flux** (Graduated) | A GitOps toolkit of small controllers (source, kustomize, helm, notification) reconciling cluster state continuously from Git, OCI, Helm, or S3. | GitOps is infrastructure for you: Helm-heavy estates, registry-driven airgap delivery, fleet-scale platforms. | Manual `helm upgrade` runs in CI; alternative to Argo CD. | No UI ships with the project; you observe it through kubectl, the CLI, and your own monitoring. |
| **Argo** (Graduated) | One project, four subprojects: Argo CD (GitOps with a first-class UI), Workflows (DAG pipelines), Rollouts (canary and blue-green), Events. | Humans are first-class consumers of delivery: mixed-skill teams, visual drift inspection that shortens incidents. | Alternative to Flux for the GitOps controller slot. | Argo CD renders Helm charts to manifests with no release state; "helm rollback" knowledge does not transfer. |
| **Tekton** (Incubating) | A Kubernetes-native CI and CD framework: Tasks and Pipelines are custom resources, every step runs as a container in a pod. | CI must run inside your boundary with cluster-grade controls: regulated, airgapped, or provenance-driven estates. | Hosted CI, when sovereignty or provenance requirements rule it out. | Developer experience is the cost; nontrivial pipelines in YAML CRs are verbose and the reusable-task ecosystem is thin. |
| **KubeVela** (Incubating) | An application delivery control plane on the Open Application Model: developers describe Applications with traits, platforms define what traits mean in CUE. | A platform team is deliberately building a paved road for dozens of application teams. | A pile of Helm chart values and tribal conventions for "how we deploy here." | The Open Application Model never became an industry standard beyond KubeVela; definitions do not transfer if you leave. |
| **Operator Framework** (Incubating) | The SDK for building operators, plus Operator Lifecycle Manager for installing and upgrading them from catalogs; OLM v1 is a ground-up redesign. | You encode real operational logic for software you own (the SDK), or run many third-party operators at many-cluster scale (OLM). | Hand-rolled install and upgrade runbooks for complex stateful software. | Know which OLM generation, v0 or v1, a given cluster runs; the docs and habits for each differ. |
| **Backstage** (Incubating) | A framework for internal developer portals: a software catalog, scaffolder templates, TechDocs, and a large plugin ecosystem. | Discovery and ownership across many teams is a real pain you can staff a team against. | A disciplined wiki and a spreadsheet, once the organization outgrows that being the correct engineering answer. | It is a framework, not a product; underfunded deployments rot visibly, and a stale catalog is an expensive way to show wrong answers. |
| **Artifact Hub** (Incubating) | Search and discovery across Helm charts, OLM operators, Falco rules, policies, Tekton tasks, and more, with publisher verification. | You are evaluating any third-party chart, operator, or policy before adopting it. | A GitHub search box, the honest but weaker competitor. | Listing is not endorsement; anyone can publish, and scanning is shallow. |

## Application Runtime

These projects live beside your application code at runtime. Dapr gives app code a sidecar API for distributed-systems building blocks, Knative makes HTTP workloads serverless, and KEDA scales any workload from event-source metrics; the overlap between all three is autoscaling.

| Dimension | Dapr | Knative | KEDA |
| --- | --- | --- | --- |
| Core job | Building-block APIs for app code | Serverless HTTP serving and eventing | Event-driven autoscaling of any workload |
| Code impact | Apps call Dapr HTTP or gRPC APIs | None required; standard HTTP container | None; scaling is declared beside the workload |
| Scales to zero | Not its job | Yes, on request traffic | Yes, on event-source metrics |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Dapr** (Graduated) | A uniform sidecar API for distributed-systems building blocks: state, pub/sub, service invocation, actors, durable workflows, over swappable backend components. | You build many services needing the same distributed plumbing, and portability across environments is a real requirement. | Linking a broker or database SDK directly into every service. | A sidecar per pod costs memory and a hop of latency; it overlaps a service mesh only on mTLS and retries, and running both doubles the sidecar bill. |
| **Knative** (Graduated) | Makes HTTP workloads serverless on Kubernetes: a URL, automatic revisions, traffic splitting, and request-based scale to zero. | Many request-driven services have idle periods and you want functions-platform ergonomics on your own clusters. | Plain Deployments plus an HPA, for services whose traffic has real idle time. | Cold starts are physics; always-on latency-sensitive services gain nothing from scale to zero and should set a minimum. |
| **KEDA** (Graduated) | Scales workloads on signals the built-in HPA cannot see: queue depth, stream lag, cron, Prometheus queries, through more than 70 built-in scalers. | Consumption-shaped workloads (queue consumers, stream processors, batch) need to track their sources. | The built-in HPA, for anything not CPU or memory shaped. | Scaling on source metrics can move the bottleneck downstream; you still own the capacity math. |
| **NATS** (Graduated, Nov 2026) | A small-core messaging system (publish, subscribe, request-reply) with JetStream adding persistence, streams, and KV and object stores ([the NATS manual](/docs/nats/)). | Service-to-service messaging and edge connectivity need one small, dependable component instead of a messaging estate. | Kafka, when the workload is request-reply and work queues rather than high-throughput event streaming with deep retention. | In 2025 Synadia, the lead vendor, moved to take NATS out of the CNCF and relicense future server releases; the May 2025 settlement kept it in the CNCF under Apache 2.0 with the trademark transferred to the Linux Foundation, but contributions still concentrate in one company. |
| **CloudEvents** (Graduated) | Not a server, a specification: a common event envelope with precise bindings to HTTP, Kafka, AMQP, MQTT, NATS, and gRPC. | Events cross team or system boundaries, especially with Knative Eventing in the mix. | An in-house envelope convention, which is fine inside one team and a tax everywhere else. | It standardizes the envelope, not the payload; schema versioning for `data` is still your problem. |
| **OpenFeature** (Incubating) | A vendor-neutral feature-flag evaluation API with pluggable providers, making flag backends swappable the way OpenTelemetry made telemetry backends swappable. | You introduce feature flags into code expected to live for years. | Coding directly against a vendor SDK, which is only defensible if you are certain the vendor outlives the code. | The specification is still pre-1.0 (v0.9.0 in 2026) and so is the flagd backend, although the Go, Java, JavaScript and .NET SDKs reached 1.0; conformance still varies by language. |
| **Microcks** (Incubating) | Turns API specifications (OpenAPI, AsyncAPI, gRPC, GraphQL, SOAP) into live mocks and contract tests, including async Kafka-style APIs. | Multiple teams integrate through specified APIs, or a consumer needs a dependency's API before it ships. | Hand-rolled mock servers per protocol, and manual contract reviews. | Mocks are only as good as the examples in your specs; thin specs yield thin mocks. |

## Data and Storage

Stateful systems are where Kubernetes stops being forgiving. Storage providers (Rook, Longhorn, CubeFS) compete directly for the "where do my PersistentVolumes come from" decision. Data systems (etcd, TiKV, Vitess, CloudNativePG, Strimzi) compete with the broader database and broker market, not with each other; [the Databases manual](/docs/databases/) covers choosing among them. Operators make day 1 look trivial; none of them make day 2 trivial.

| Dimension | Rook (Ceph) | Longhorn | CubeFS |
| --- | --- | --- | --- |
| What it provides | Block, filesystem, and S3 object from one Ceph cluster | Replicated block volumes, RWX via NFS export | Distributed POSIX filesystem plus S3 and HDFS access |
| Scale sweet spot | Tens to hundreds of nodes, petabytes | Small to mid clusters, edge included | Datacenter scale, hundreds of petabytes proven |
| Operational weight | Heavy: Ceph expertise required when it hurts | Light: approachable UI and model | Heavy: usually run as its own storage estate |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **etcd** (Graduated) | A strongly consistent, Raft-replicated key-value store with ordered watch streams; the database under every Kubernetes control plane. | You rarely choose it; you operate it well, with dedicated disks and rehearsed snapshot and restore drills. | Nothing; it is already running under every cluster you have. | It is a coordination store, not a database; practical dataset ceiling is single-digit gigabytes, and quorum loss is an outage. |
| **Rook** (Graduated) | Runs Ceph (block, POSIX filesystem, S3 object) on Kubernetes as an operator over CRDs. | A platform team offers multi-protocol storage as a service on substantial hardware, with real petabyte ambitions. | A SAN plus a NAS plus S3, replaced by software you control. | When Ceph hurts, it hurts in Ceph vocabulary; Rook does not exempt you from learning the system underneath. |
| **Longhorn** (Incubating) | Distributed block storage with volume-level replication, snapshots, and backup and DR, run from CRDs and a readable UI. | You need resilient PVs on your own metal or edge hardware and storage bandwidth is measured in hours per month. | Rook, when Ceph's learning curve and hardware appetite exceed the need. | Block-first; RWX arrives via an NFS layer with its own failure modes, and rebuild storms after node loss can be slow. |
| **CubeFS** (Graduated) | A distributed storage system serving one dataset over POSIX, HDFS-compatible, and S3-compatible protocols at hundreds-of-petabyte scale. | You are consolidating file, object, and HDFS access for data and AI platforms at serious scale. | Running three separate systems for file, object, and big-data access. | Community and documentation depth concentrate in Chinese-language channels; below hundreds of terabytes the machinery outweighs the benefit. |
| **TiKV** (Graduated) | A distributed, transactional key-value store with Raft-replicated regions and a Placement Driver; the storage layer under TiDB, usable standalone. | You are building a system that needs a scalable transactional KV substrate and would otherwise build sharding yourself. | Rolling your own sharded key-value layer. | Almost nobody needs a bare distributed KV; most adopters actually want TiDB running on top of it. |
| **Vitess** (Graduated) | Scales MySQL horizontally without leaving MySQL, via a query-routing proxy in front of many shards with live resharding. | A MySQL estate hits vertical limits and the team and tooling are MySQL-shaped. | Manual sharding, read replicas, and application-level partitioning. | Complexity floor is real; one database on one server does not want Vitess, and the sharding key is still entirely your decision. |
| **CloudNativePG** (Incubating, Nov 2026) | A Kubernetes operator for PostgreSQL that manages a primary and its streaming replicas directly, with failover, rolling updates, and backup and point-in-time recovery to object storage. | You want PostgreSQL on Kubernetes with operator-driven failover and recovery instead of a hand-built StatefulSet. | Hand-tended PostgreSQL on VMs, or a managed cloud database when you cannot use one. | Object-store backup moved out of the operator: the in-tree Barman Cloud support has been deprecated since 1.26 in favor of the Barman Cloud Plugin, so start new clusters on the plugin. |
| **Strimzi** (Incubating) | Runs Apache Kafka on Kubernetes as operators, reconciling brokers, topics, users, and MirrorMaker 2 as declarative objects. | You have already decided on self-hosted Kafka on Kubernetes; running it there without an operator is self-harm. | Hand-tended Kafka clusters and runbook-driven certificate rotation. | Kafka 4.0 (March 2025) removed ZooKeeper entirely, so a ZooKeeper-based cluster must migrate to KRaft before it can upgrade; read the Strimzi upgrade notes before crossing that line. |
| **Fluid** (Incubating) | A data orchestration layer with a Dataset abstraction binding remote data to pluggable caching runtimes, scheduling pods near warm data. | Training and analytics jobs are IO-bound against remote storage and GPU idle time is a visible cost. | Building cache plumbing yourself, per engine, or accepting the latency. | You now run cache clusters, with memory and SSD budgets and a second place data can go stale. |

## Machine Learning

The CNCF's ML shelf is short and complementary, with no head-to-head rivalry. Kubeflow is the broad platform for the ML lifecycle. KServe is the serving specialist. HAMi sits below both, slicing physical GPUs so nothing in the cluster wastes the most expensive hardware it owns.

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **Kubeflow** (Graduated) | The ML lifecycle platform on Kubernetes: Pipelines for DAG workflows, Trainer for distributed training, Katib for tuning, Notebooks, Model Registry. | An organization runs ML as a discipline on its own Kubernetes: multiple teams, shared GPUs, audit requirements. | Ad hoc training scripts and a scientist's terminal history standing in for tracking. | The full integrated platform is heavy; many teams quietly run only Pipelines or only Trainer standalone, which is legitimate. |
| **KServe** (Incubating) | Model inference as a platform, predictive and generative: declare an InferenceService and get a runtime, autoscaling, and canary traffic splitting. | Models are products: many models, many versions, canary discipline, autoscaling on shared clusters. | A hand-wired Flask app in front of a pickled model. | Scale-to-zero and cold starts sit badly with large models; loading tens of gigabytes on first request needs deliberate design. |
| **HAMi** (Incubating) | Shares GPUs by virtualizing device fractions (memory and compute percent) so multiple pods pack onto one card with enforced isolation. | GPU utilization dashboards embarrass you: shared inference clusters, notebook farms, GPU-touching CI. | Whole-card allocation for workloads that use a tenth of a card. | CUDA interception is clever, not magic; isolation is softer than hardware MIG, and noisy neighbors can surface in the tails. |

## Edge, Metal, and Infrastructure

KubeEdge and OpenYurt both extend a cluster to edge nodes over unreliable links and disagree about how much of Kubernetes to replace to get there. metal3-io provisions the bare metal under your clusters. Crossplane inverts the relationship: instead of putting Kubernetes on infrastructure, it manages infrastructure from inside Kubernetes.

| Dimension | KubeEdge | OpenYurt |
| --- | --- | --- |
| Approach | Replaces the node agent with EdgeCore and a cloud-edge message hub | Keeps the stock kubelet; adds YurtHub caching proxy and node pools |
| IoT devices | First class: device CRDs, protocol mappers | Out of core; integrates EdgeX Foundry separately |
| Upstream drift risk | Custom edge agent tracks upstream Kubernetes by release | Minimal; unmodified Kubernetes underneath |

| Project | What It Is | Reach For It When | Replaces or Extends | Gotcha |
| --- | --- | --- | --- | --- |
| **KubeEdge** (Graduated) | Extends a Kubernetes control plane to edge nodes over a purpose-built cloud-edge channel, with device CRDs and protocol mappers for IoT. | Edges are constrained or disconnected and physical devices must be modeled and managed. | OpenYurt, when devices and deep disconnection, not only distance, dominate the problem. | EdgeCore is not a kubelet; some ecosystem agents and CNI assumptions need edge-specific handling. |
| **OpenYurt** (Incubating) | Converts a standard cluster into an edge cluster with no forked components, via a caching proxy beside the stock kubelet plus per-site node pools. | Edges are small-server-shaped across many sites and you want to stay close to stock upstream Kubernetes. | KubeEdge, when your edges run ordinary workloads rather than managing physical devices. | Autonomy is cache-deep; it replays what it has seen, so very long disconnections have edges KubeEdge's local store handles more thoroughly. |
| **metal3-io** (Incubating) | A declarative API for bare metal servers: the BareMetalHost CRD and operator inspect, power-manage, and image hardware through kubectl. | Fleets of bare metal must become and remain Kubernetes clusters declaratively, especially under Cluster API. | PXE scripts and hand-tended server provisioning. | Needs a management cluster to exist first, and BMC fleets are notoriously inconsistent across vendors. |
| **Crossplane** (Graduated) | Turns a Kubernetes cluster into a control plane for anything with an API; providers reconcile external resources continuously. | A platform team offers infrastructure self-service with one reconciled control plane behind one GitOps front door. | Plan-and-apply tooling, for teams that actually want continuous drift correction instead of periodic review. | A control plane that can delete production databases is itself critical infrastructure; Crossplane 2.0 (August 2025) made composite and managed resources namespaced, so v1-style and v2-style manifests are both in the wild. |

## Reading a Project Page Correctly

Every level and gotcha above is a snapshot, so the habit that matters most is checking a project yourself before you bet architecture on it. A few rules keep you from being burned by a stale summary, including this one:

* Check the project's level on the CNCF project roster before you commit. Levels change between KubeCon events, and the TOC vote can come weeks before the public announcement: KubeVirt and NATS were approved in early November 2026 and announced on November 10.
* A graduated badge means governance and adoption, not fitness for your estate. The gotcha column above is the point of this manual; project marketing rarely volunteers it.
* "On the landscape" and "hosted by the CNCF" are different claims. A logo on the landscape map passed no review at all.
* Single-vendor concentration (Linkerd and Buoyant, NATS and Synadia, HAMi and Dynamia AI) is not disqualifying, but it changes what you are trusting: one company's roadmap and solvency, with CNCF ownership of the code and trademark as the backstop if that company steps back.
* When a project's release notes mention a major rewrite (Crossplane 2.0 in August 2025, Helm 4 in November 2025, KServe's LLMInferenceService in 2026), assume the first blog posts and tutorials you find describe the old version until you check their date.

The CNCF publishes the landscape as a data file, so you can check a project's level from a terminal. This command prints the name and level for one project; on 9 December 2026 it printed the following for KubeVirt:

```console
$ curl -sL https://raw.githubusercontent.com/cncf/landscape/master/landscape.yml | grep -A6 'name: KubeVirt$' | grep -E 'name:|project:'
            name: KubeVirt
            project: graduated
```

The same file records `accepted`, `incubating`, `graduated` and `archived` dates under each project's `extra` key. To see whether a project's repository has gone quiet or been archived, ask the GitHub API; replace the owner and repository with the project you are checking:

```console
$ curl -s https://api.github.com/repos/<owner>/<repo> | jq '{archived, pushed_at}'
```

## When It Breaks

Adopting a CNCF project fails in a handful of recognizable ways. Each entry names the symptom, the usual cause, how to confirm it, and the fix.

### A Project You Depend On Stopped Releasing

The maintainers left, the sponsoring company stepped back, or the project was retired or archived, as ingress-nginx was in March 2026. Check the repository's archive flag and last push with the GitHub API command above, and the project's level in the landscape data. Plan a migration while the old version still runs: pick the replacement, run both side by side, and move traffic before the next CVE lands on the unmaintained one.

### A Tutorial's Commands Fail Against the Version You Installed

The tutorial describes an older major version; this is common after major changes such as Crossplane 2.0, Helm 4 and Istio's ambient mode. Compare the tutorial's date and version with the project's release notes. Work from the project's versioned documentation for the release you run, not from the first search result.

### Two Tools Fight Over the Same Job

Two policy engines reject the same object for different reasons, two schedulers race for the same nodes, or two multicluster managers both push to the same clusters. Overlapping adoption is the cause: each team picked its own tool for a slot that should have one owner. List which tool owns each slot (admission policy, scheduling, multicluster placement, GitOps) and remove the duplicate, keeping the one whose scope matches the job.

### The Graduated Project Costs More to Run Than It Saves

The team adopted a broad platform for a narrow need, for example a full mesh for encryption in transit or a portal for a dozen services. Write down the features you use and the components you run to get them. If you use a small fraction, step down to the narrower tool from [Fast Picks](#fast-picks) or to what the platform already provides.

### The Vendor Behind a Project Changed Its Terms

A single-vendor project changed its release model or license for its own builds, as Linkerd's stable releases did in 2024. Read the announcement for what changed: the open source code, the build artifacts, or only support. Budget for the vendor's distribution, move to building and patching releases yourself, or plan a migration, and record the decision with a date to revisit it.

### An Operator Made Day 1 Easy and Day 2 Hard

The operator installed a stateful system (Ceph, Kafka, PostgreSQL) in minutes, and the first failure needs expertise nobody on the team has. Check whether anyone has run a restore, a failover or a major upgrade in a test environment. Rehearse those three before production traffic depends on the system; if nobody can, use a managed service instead.

## Quick Reference

### Levels at a Glance

| Level | Count on 9 December 2026 | Meaning |
| --- | --- | --- |
| Graduated | 41 | Verified production adoption, multi-organization maintainers, third-party security review |
| Incubating | 38 | Verified adopters, security self-assessment, documented governance |
| Sandbox | 163 | Early-stage, accepted for neutral development |
| Archived | 28 | Retired by the TOC; no foundation support |

### Level Changes in 2026

The months below are the TOC approval dates recorded in the CNCF landscape data; public announcements sometimes followed weeks later.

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

## Sources

- [CNCF projects](https://www.cncf.io/projects/): the roster of hosted projects and their current levels.
- [CNCF landscape data file](https://github.com/cncf/landscape/blob/master/landscape.yml): each project's level and its accepted, incubating, graduated and archived dates, used for the counts and the 2026 changes.
- [CNCF landscape](https://landscape.cncf.io/): the full market map, which carries no maturity claim.
- [CNCF TOC graduation application template](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-graduation-application.md) and [incubation application template](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-incubation-application.md): the criteria for each level.
- [CNCF announces KubeVirt graduation](https://www.cncf.io/announcements/2026/11/10/cloud-native-computing-foundation-announces-kubevirt-graduation/) and [CNCF announces NATS graduation](https://www.cncf.io/announcements/2026/11/10/cncf-announces-nats-graduation-solidifying-a-production-ready-foundation-for-messaging-across-cloud-and-edge/): the November 10, 2026 announcements.
- [CNCF and Synadia align on the future of NATS](https://www.cncf.io/announcements/2025/05/01/cncf-and-synadia-align-on-securing-the-future-of-the-nats-io-project/): the 2025 settlement.
- [Kubernetes blog, "Ingress NGINX Retirement: What You Need to Know"](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/): the March 2026 retirement and the Gateway API recommendation.
- [Announcing Linkerd 2.15](https://linkerd.io/2024/02/21/announcing-linkerd-2.15/): the change to vendor-produced stable releases.
- [Announcing Crossplane 2.0](https://blog.crossplane.io/announcing-crossplane-2-0/): namespaced composite and managed resources.
- [Helm 4 released](https://helm.sh/blog/helm-4-released): the November 2025 major release.
- [KServe 0.17 release](https://kserve.github.io/website/blog/kserve-0.17-release): LLMInferenceService reaching production readiness.
- [OpenFeature mid-2026 update](https://openfeature.dev/blog/openfeature-mid-2026-update): specification v0.9.0.
- [KEDA scalers](https://keda.sh/docs/latest/scalers/): the list of built-in scalers.

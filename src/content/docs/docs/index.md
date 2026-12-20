---
title: "Docs"
description: "The online edition of all 145 field manuals, one page per tool."
sidebar:
  label: "Overview"
  order: 0
---

This is the online edition of all 145 field manuals. Each page here covers one tool: commands first, with the failure modes called out. Read online when you have a connection; carry the PDF or EPUB when you will not.

Want everything in one place? [The Complete Field Manual](/docs/complete/) lists all 145 manuals in reading order, with a [PDF](/field-manuals/complete-field-manual.pdf) and an [EPUB](/field-manuals/epub/complete.epub) edition of the same set.

## Start Here

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Platform Engineering | What an internal platform is, how to run it as a product, golden paths, layering, declarative convergence, day-2 operations, build versus buy, and how to tell whether the platform is working | [Read](/docs/platform_engineering/) | [Download](/field-manuals/platform_engineering.pdf) | [Download](/field-manuals/epub/platform_engineering.epub) |
| Software Factory | What a software factory is, the stations every one needs, and the technology that staffs each function: source, CI, scan and SBOM, signing, registry, GitOps delivery, packaging, runtime, observability, policy and identity. Build it one station at a time, and know which field manual covers each | [Read](/docs/software_factory/) | [Download](/field-manuals/software_factory.pdf) | [Download](/field-manuals/epub/software_factory.epub) |
| Platform Build Checklist | A checklist for proposing and building an internal developer platform, on premises or off: the questions to ask, the decisions to make, what the proposal contains, what must be in hand before you build, the order to build in, and every part you need. Each part has its reason, common choices and the field manual that covers it | [Read](/docs/platform_build_checklist/) |  |  |
| Do You Need Kubernetes? | Decide whether a system should run on Kubernetes, on something simpler, or on a small middle ground, and write the decision down with the point at which you will choose again | [Read](/docs/need_kubernetes/) | [Download](/field-manuals/need_kubernetes.pdf) | [Download](/field-manuals/epub/need_kubernetes.epub) |
| Patterns and Anti-Patterns | Recognize the common platform anti-patterns by their symptoms, pick the pattern that replaces each one, and find the manual section that teaches it in depth | [Read](/docs/platform_patterns/) | [Download](/field-manuals/platform_patterns.pdf) | [Download](/field-manuals/epub/platform_patterns.epub) |
| ADRs and Design Docs | Record a technical decision so the next engineer knows what was decided, why, and when to decide again: write ADRs and design docs, compare options in a weighted table, supersede old decisions, and check the ADR folder in CI | [Read](/docs/adrs_design_docs/) | [Download](/field-manuals/adrs_design_docs.pdf) | [Download](/field-manuals/epub/adrs_design_docs.epub) |
| Systems Engineering | Write requirements you can test, define interfaces between teams, choose between options with a weighted trade study, find failures early with FMEA, and verify, baseline and review a platform without drowning in documents | [Read](/docs/systems_engineering/) | [Download](/field-manuals/systems_engineering.pdf) | [Download](/field-manuals/epub/systems_engineering.epub) |
| PFM CLI | Install pfm, the whole library in one offline program, then search it in plain words, read, copy and run commands, and let scripts and coding agents use it | [Read](/docs/pfm_cli/) | [Download](/field-manuals/pfm_cli.pdf) | [Download](/field-manuals/epub/pfm_cli.epub) |

## Command Bible

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Command Bible | The everyday commands from every manual in the library, one line each under a label that says what it does, grouped by shelf and tool | [Read](/docs/command_bible/) | [Download](/field-manuals/command_bible.pdf) | [Download](/field-manuals/epub/command_bible.epub) |
| Command Bible Vol 1 | Command Bible Volume 1, Clusters, Containers and Networks: its everyday commands, one line each under a label that says what it does | [Read](/docs/command_bible_volume_1/) |  |  |
| Command Bible Vol 2 | Command Bible Volume 2, Machines, Provisioning and Identity: its everyday commands, one line each under a label that says what it does | [Read](/docs/command_bible_volume_2/) |  |  |
| Command Bible Vol 3 | Command Bible Volume 3, Security, Delivery and Cloud: its everyday commands, one line each under a label that says what it does | [Read](/docs/command_bible_volume_3/) |  |  |
| Command Bible Vol 4 | Command Bible Volume 4, Data, Messaging and Observability: its everyday commands, one line each under a label that says what it does | [Read](/docs/command_bible_volume_4/) | [Download](/field-manuals/command_bible_volume_4.pdf) | [Download](/field-manuals/epub/command_bible_volume_4.epub) |
| Command Bible Vol 5 | Command Bible Volume 5, Languages, the Shell and Practice: its everyday commands, one line each under a label that says what it does | [Read](/docs/command_bible_volume_5/) |  |  |

## Orchestration and Management

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kubernetes | The core Kubernetes objects and kubectl: install, contexts, reading and changing objects, rollouts, debugging pods and nodes, and cluster triage by symptom | [Read](/docs/kubernetes/) | [Download](/field-manuals/kubernetes.pdf) | [Download](/field-manuals/epub/kubernetes.epub) |
| Kubernetes Resource Types | A catalog of the built-in Kubernetes resource types: what each one is for, when to choose it over its nearest neighbor, a minimal YAML manifest, and the command that shows its full field reference | [Read](/docs/kubernetes_resources/) |  |  |
| Kubernetes Security | Who may do what, and what a pod may do: authentication, RBAC, service accounts, Pod Security Admission, NetworkPolicy, audit logging and control plane hardening, by command | [Read](/docs/kubernetes_security/) | [Download](/field-manuals/kubernetes_security.pdf) | [Download](/field-manuals/epub/kubernetes_security.epub) |
| Multi-Tenancy | Share one Kubernetes cluster between teams or customers: build a tenant boundary from namespaces, RBAC, quotas, network policy and Pod Security, add Capsule or vCluster when namespaces are not enough, and prove that one tenant cannot see, change or starve another | [Read](/docs/multi_tenancy/) | [Download](/field-manuals/multi_tenancy.pdf) | [Download](/field-manuals/epub/multi_tenancy.epub) |
| Helm | Install, upgrade, render, roll back, and debug Helm charts and releases with the Helm 4 CLI | [Read](/docs/helm/) | [Download](/field-manuals/helm.pdf) | [Download](/field-manuals/epub/helm.epub) |
| Istio | Install Istio in sidecar or ambient mode, onboard workloads, prove mTLS, route and authorize traffic, upgrade by revision, and debug the proxies | [Read](/docs/istio/) | [Download](/field-manuals/istio.pdf) | [Download](/field-manuals/epub/istio.epub) |
| etcd | Run, inspect, compact, back up and restore etcd with etcdctl and etcdutl, standalone or under kubeadm and k3s, and keep quorum through failures | [Read](/docs/etcd/) | [Download](/field-manuals/etcd.pdf) | [Download](/field-manuals/epub/etcd.epub) |
| Linkerd | Install Linkerd, inject the proxy, prove mutual TLS by default, route and retry traffic, read the golden metrics, and choose it against Istio | [Read](/docs/linkerd/) | [Download](/field-manuals/linkerd.pdf) | [Download](/field-manuals/epub/linkerd.epub) |
| KEDA | Install KEDA, scale a Deployment on Kafka or NATS lag and a Prometheus query, run a ScaledJob per message, and read why a ScaledObject did or did not scale | [Read](/docs/keda/) | [Download](/field-manuals/keda.pdf) | [Download](/field-manuals/epub/keda.epub) |
| Cluster Autoscaling | Add and remove Kubernetes nodes automatically with Cluster Autoscaler, Karpenter or a managed cloud autoscaler, keep the right pods safe during scale-down, and find out why a node was or was not added | [Read](/docs/cluster_autoscaling/) | [Download](/field-manuals/cluster_autoscaling.pdf) | [Download](/field-manuals/epub/cluster_autoscaling.epub) |
| KubeVirt | Run virtual machines on Kubernetes with KubeVirt: install the operator, import disk images with CDI, create and access VMs with virtctl, live migrate them, and find where a VM fails to start | [Read](/docs/kubevirt/) | [Download](/field-manuals/kubevirt.pdf) | [Download](/field-manuals/epub/kubevirt.epub) |

## Runtime

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Docker | What containers and images are, and the Docker commands to build, run, network, store, ship, clean up and rescue them from the command line | [Read](/docs/docker/) | [Download](/field-manuals/docker.pdf) | [Download](/field-manuals/epub/docker.epub) |
| Podman | Daemonless, rootless containers with Podman: pods, SELinux volumes, pasta networking, Quadlet systemd units, auto-update, and the Podman machine VM on macOS and Windows | [Read](/docs/podman/) | [Download](/field-manuals/podman.pdf) | [Download](/field-manuals/epub/podman.epub) |
| Longhorn | Run Longhorn block storage on Kubernetes: prepare nodes, provision replicated volumes, back up to an external target, and prove the restore | [Read](/docs/longhorn/) | [Download](/field-manuals/longhorn.pdf) | [Download](/field-manuals/epub/longhorn.epub) |
| Velero | Back up, restore, migrate, and drill Kubernetes workloads against any S3-compatible store | [Read](/docs/velero/) | [Download](/field-manuals/velero.pdf) | [Download](/field-manuals/epub/velero.epub) |
| containerd | containerd on a Kubernetes or Docker node: ctr, crictl and nerdctl, namespaces, config.toml format 4, registry hosts.toml, image garbage collection, and ImagePullBackOff from the inside | [Read](/docs/containerd/) | [Download](/field-manuals/containerd.pdf) | [Download](/field-manuals/epub/containerd.epub) |
| CRI-O | Install and configure CRI-O as a kubeadm node's container runtime, read it with crictl, manage images and registry mirrors, and align upgrades with the Kubernetes minor version | [Read](/docs/cri_o/) | [Download](/field-manuals/cri_o.pdf) | [Download](/field-manuals/epub/cri_o.epub) |
| Rook | Run Ceph storage on Kubernetes with the Rook operator: install with Helm, provision block, shared filesystem and object storage, use the toolbox, size OSDs, and recover from failures | [Read](/docs/rook/) | [Download](/field-manuals/rook.pdf) | [Download](/field-manuals/epub/rook.epub) |

## Networking

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Networking | How a packet leaves a Linux host and why it fails: addressing, subnets, routing, DNS, the connectivity ladder, sockets, packet capture, firewalls and NAT | [Read](/docs/networking/) | [Download](/field-manuals/networking.pdf) | [Download](/field-manuals/epub/networking.epub) |
| How DNS Works | Follow a name lookup from the application to the authoritative server and back, read what dig tells you, and find which part of the path failed when a name does not resolve | [Read](/docs/how_dns_works/) | [Download](/field-manuals/how_dns_works.pdf) | [Download](/field-manuals/epub/how_dns_works.epub) |
| Unreliable Networks | Recognize the failures that appear when sites share data over slow, narrow or intermittent links, apply the fix for each, and prove it in a Docker lab that impairs a real link with tc netem | [Read](/docs/unreliable_networks/) | [Download](/field-manuals/unreliable_networks.pdf) | [Download](/field-manuals/epub/unreliable_networks.epub) |
| SSH | OpenSSH from first connection to fleet access: keys, host verification, client config, the agent, jump hosts, tunnels, server settings, certificates and debugging | [Read](/docs/ssh/) | [Download](/field-manuals/ssh.pdf) | [Download](/field-manuals/epub/ssh.epub) |
| WireGuard | Build and debug WireGuard tunnels by hand: keys, wg-quick, AllowedIPs, MTU and keepalive, a three-node mesh, and when to move to a coordinator such as Tailscale, Headscale, NetBird, Nebula or ZeroTier | [Read](/docs/wireguard/) | [Download](/field-manuals/wireguard.pdf) | [Download](/field-manuals/epub/wireguard.epub) |
| NetBird | Enroll NetBird peers, write access policies, reach private networks through routing peers, run the self-hosted management plane, and tell direct, relayed and DNS failures apart | [Read](/docs/netbird/) | [Download](/field-manuals/netbird.pdf) | [Download](/field-manuals/epub/netbird.epub) |
| CoreDNS | Corefile anatomy, the plugins that matter, Kubernetes service discovery, forwarding, and debugging a resolver with dig and the log plugin | [Read](/docs/coredns/) | [Download](/field-manuals/coredns.pdf) | [Download](/field-manuals/epub/coredns.epub) |
| nginx | Run nginx as a web server and reverse proxy: request routing, upstreams, TLS, streaming, caching, rate limits, safe reloads and the failures you meet most | [Read](/docs/nginx/) | [Download](/field-manuals/nginx.pdf) | [Download](/field-manuals/epub/nginx.epub) |
| HAProxy | Run HAProxy as a TCP and HTTP load balancer: backend pools, health checks, TLS, client addresses, rate limits, draining servers through the runtime API, and the failures you meet most | [Read](/docs/haproxy/) | [Download](/field-manuals/haproxy.pdf) | [Download](/field-manuals/epub/haproxy.epub) |
| Traefik | Run Traefik Proxy v3: install and routing configuration, the file, Docker and Kubernetes providers, certificates and ACME, mutual TLS, backend TLS, upgrades and the failures you meet most | [Read](/docs/traefik/) | [Download](/field-manuals/traefik.pdf) | [Download](/field-manuals/epub/traefik.epub) |
| Caddy | Run Caddy as a web server and reverse proxy with automatic HTTPS: write a Caddyfile, get certificates from ACME or a local CA, balance and health-check backends, deploy with Docker Compose or Kubernetes, run it disconnected, and fix the failures you meet most | [Read](/docs/caddy/) | [Download](/field-manuals/caddy.pdf) | [Download](/field-manuals/epub/caddy.epub) |
| Cilium | Install Cilium in a lab cluster, prove pod connectivity, enforce and observe network policy with Hubble, and find where packets stop | [Read](/docs/cilium/) | [Download](/field-manuals/cilium.pdf) | [Download](/field-manuals/epub/cilium.epub) |
| Multus and SR-IOV | Give a Kubernetes pod a second network interface on a physical VLAN with Multus, or a hardware slice of a network card with SR-IOV, on RKE2, K3s or any cluster, and find the fault when the interface does not appear | [Read](/docs/multus_sriov/) | [Download](/field-manuals/multus_sriov.pdf) | [Download](/field-manuals/epub/multus_sriov.epub) |
| Envoy | Configure Envoy's listeners, routes and clusters, terminate TLS, read its admin stats, deploy it standalone, and know when Envoy Gateway is the better fit | [Read](/docs/envoy/) | [Download](/field-manuals/envoy.pdf) | [Download](/field-manuals/epub/envoy.epub) |
| gRPC | Define gRPC services with Protocol Buffers, use all four call types, set deadlines and read status codes, secure connections with TLS and mTLS, and deploy a sample service with health checks behind a proxy | [Read](/docs/grpc/) | [Download](/field-manuals/grpc.pdf) | [Download](/field-manuals/epub/grpc.epub) |

## Hardware

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Edge Hardware | Choose, image, power, secure, network and recover small edge computers, from single-board computers to rugged servers, and join them to a K3s cluster that schedules work onto them on purpose | [Read](/docs/edge_hardware/) | [Download](/field-manuals/edge_hardware.pdf) | [Download](/field-manuals/epub/edge_hardware.epub) |
| Servers and Out-of-Band | Run rack servers end to end through their BMCs: power, console, virtual media and sensors over IPMI and Redfish, the firmware, storage and NIC settings that matter, bare-metal provisioning, fleet firmware updates, and hardware monitoring in Prometheus | [Read](/docs/servers_oob/) | [Download](/field-manuals/servers_oob.pdf) | [Download](/field-manuals/epub/servers_oob.epub) |
| Network Switches | Configure and operate the Ethernet switches under your clusters: VLANs, trunks, LACP and MLAG, spanning tree, MTU, LLDP and access-port protection, with NetBox and Ansible as the source of truth | [Read](/docs/network_switches/) | [Download](/field-manuals/network_switches.pdf) | [Download](/field-manuals/epub/network_switches.epub) |
| Power | Read a power label, budget a kit's power and cooling for any country, size a UPS and its runtime, keep running on generators and dirty power, shut hosts down cleanly with NUT, watch UPS health in Prometheus, and ship batteries within the rules | [Read](/docs/power/) | [Download](/field-manuals/power.pdf) | [Download](/field-manuals/epub/power.epub) |
| Capacity Math | Answer will it fit, how long will it last and how much hardware to order in minutes: units, disk and retention, storage redundancy, IOPS, memory, CPU, node counts, network transfer time, power and growth | [Read](/docs/capacity_math/) | [Download](/field-manuals/capacity_math.pdf) | [Download](/field-manuals/epub/capacity_math.epub) |

## Provisioning

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Choosing Your Automation Layer | Decide which automation tool owns each layer of a platform, from firmware to applications, connect the tools at clean hand-off points, and stop two tools from fighting over the same resource | [Read](/docs/automation_layer/) | [Download](/field-manuals/automation_layer.pdf) | [Download](/field-manuals/epub/automation_layer.epub) |
| Bare Metal and Hypervisors | Choose how Kubernetes runs on servers you own, pick a hypervisor, node operating system and distribution, describe clusters as data with Cluster API and OpenTofu, and fix nodes that will not boot, join or migrate | [Read](/docs/bare_metal_hypervisors/) | [Download](/field-manuals/bare_metal_hypervisors.pdf) | [Download](/field-manuals/epub/bare_metal_hypervisors.epub) |
| Terraform | Provision infrastructure from code with Terraform or OpenTofu: plan and apply safely, keep state healthy, adopt existing resources, and recover when a run goes wrong | [Read](/docs/terraform/) | [Download](/field-manuals/terraform.pdf) | [Download](/field-manuals/epub/terraform.epub) |
| Ansible | Configure the machines you run with Ansible: inventory, ad hoc commands, playbook runs, variables, vault, collections offline, upgrades, and the debugging flags that matter | [Read](/docs/ansible/) | [Download](/field-manuals/ansible.pdf) | [Download](/field-manuals/epub/ansible.epub) |
| Harbor | Install, secure, replicate, scan, sign, back up, and repair a private Harbor registry, on Kubernetes or a single disconnected host | [Read](/docs/harbor/) | [Download](/field-manuals/harbor.pdf) | [Download](/field-manuals/epub/harbor.epub) |
| Zarf | Package Kubernetes software on a connected network, carry one file across an air gap, and deploy, sign, verify, and upgrade it on the far side | [Read](/docs/zarf/) | [Download](/field-manuals/zarf.pdf) | [Download](/field-manuals/epub/zarf.epub) |
| Pulumi | Provision infrastructure from real code with Pulumi: projects and stacks, state backends for disconnected work, config and secrets, previews and updates, import, policy as code, and testing | [Read](/docs/pulumi/) | [Download](/field-manuals/pulumi.pdf) | [Download](/field-manuals/epub/pulumi.epub) |
| Crossplane | Turn a Kubernetes cluster into a control plane with Crossplane: install providers, manage cloud resources, build custom APIs with composite resources and composition functions, offer namespaced composite APIs to teams, and recognize legacy claims | [Read](/docs/crossplane/) | [Download](/field-manuals/crossplane.pdf) | [Download](/field-manuals/epub/crossplane.epub) |
| Cluster API | Run a fleet of Kubernetes clusters as Kubernetes objects with Cluster API: build clusters from a ClusterClass, scale them, roll upgrades, replace failed machines, retire clusters, move and upgrade the management cluster, run disconnected, and choose RKE2 and Metal3 for production | [Read](/docs/cluster_api/) | [Download](/field-manuals/cluster_api.pdf) | [Download](/field-manuals/epub/cluster_api.epub) |
| UDS | Install the uds CLI, bring up UDS Core in a lab, compose and deploy bundles of Zarf packages, plug applications into the platform with the Package resource, and fix the failures you meet | [Read](/docs/uds/) | [Download](/field-manuals/uds.pdf) | [Download](/field-manuals/epub/uds.epub) |

## Identity and Access

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Keycloak | OAuth 2.0 and OpenID Connect from zero, then running Keycloak: realms, clients, users, tokens, kcadm.sh administration and the failures you meet in production | [Read](/docs/keycloak/) | [Download](/field-manuals/keycloak.pdf) | [Download](/field-manuals/epub/keycloak.epub) |
| Ory | Run the open source Ory stack (Kratos, Hydra, Keto and Oathkeeper) as separate services: identities, OAuth 2.0 and OIDC, permissions, migrations, backup and recovery | [Read](/docs/ory/) | [Download](/field-manuals/ory.pdf) | [Download](/field-manuals/epub/ory.epub) |
| oauth2-proxy | Put an OIDC login in front of any web app: provider setup, cookies, who gets in, header trust, nginx and Traefik integration, and redirect-loop debugging | [Read](/docs/oauth2_proxy/) | [Download](/field-manuals/oauth2_proxy.pdf) | [Download](/field-manuals/epub/oauth2_proxy.epub) |
| SPIRE | Give every workload a short-lived, attested identity: run SPIRE servers and agents, register workloads, rotate SVIDs, and federate trust domains | [Read](/docs/spire/) | [Download](/field-manuals/spire.pdf) | [Download](/field-manuals/epub/spire.epub) |
| cert-manager | Install cert-manager, issue certificates from ACME and private CAs, distribute trust, renew without outages, and trace a stuck certificate to the resource that failed | [Read](/docs/cert_manager/) | [Download](/field-manuals/cert_manager.pdf) | [Download](/field-manuals/epub/cert_manager.epub) |
| TLS and Certificates | How TLS certificates work, and the openssl commands to read, issue, convert, probe and monitor them, with the trust store and lifetime rules that decide whether a connection succeeds | [Read](/docs/tls_certificates/) | [Download](/field-manuals/tls_certificates.pdf) | [Download](/field-manuals/epub/tls_certificates.epub) |
| mTLS and X.509 | Mutual TLS from design to rotation: a private CA hierarchy, separate client and server identities, enforcement at the proxy and in code, and trust rotation without an outage | [Read](/docs/mtls_x509/) | [Download](/field-manuals/mtls_x509.pdf) | [Download](/field-manuals/epub/mtls_x509.epub) |
| Secrets | Keep credentials out of git, images and logs: encrypt them in git, pull them from a store, or inject them at runtime, then rotate without an outage | [Read](/docs/secrets/) | [Download](/field-manuals/secrets.pdf) | [Download](/field-manuals/epub/secrets.epub) |
| Cryptography | What hashing, encryption and signing each prove, which algorithms to pick, how to store passwords, where randomness comes from, what post-quantum means today, and the openssl command for each | [Read](/docs/cryptography/) | [Download](/field-manuals/cryptography.pdf) | [Download](/field-manuals/epub/cryptography.epub) |

## Policy and Scanning

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kyverno | Validate, mutate, generate, and verify images at admission, then prove it with reports | [Read](/docs/kyverno/) | [Download](/field-manuals/kyverno.pdf) | [Download](/field-manuals/epub/kyverno.epub) |
| Falco | Install, tune, route, and troubleshoot runtime detection on hosts and clusters | [Read](/docs/falco/) | [Download](/field-manuals/falco.pdf) | [Download](/field-manuals/epub/falco.epub) |
| Trivy | Scan images, code, configuration, and clusters, then gate the pipeline on what you find | [Read](/docs/trivy/) | [Download](/field-manuals/trivy.pdf) | [Download](/field-manuals/epub/trivy.epub) |
| Cosign | Sign container images, attestations and files with a key or a CI identity, verify them anywhere, and enforce signatures at cluster admission | [Read](/docs/cosign/) | [Download](/field-manuals/cosign.pdf) | [Download](/field-manuals/epub/cosign.epub) |
| Linux Hardening | Lock down a Linux host that runs containers: accounts, SSH, firewall, mandatory access control, audit, updates, integrity, encryption, logging and a CIS self-check, on Ubuntu and RHEL | [Read](/docs/linux_hardening/) | [Download](/field-manuals/linux_hardening.pdf) | [Download](/field-manuals/epub/linux_hardening.epub) |
| OPA | Write and test Rego policy with Open Policy Agent, run OPA as a standalone decision service, and enforce ConstraintTemplates and Constraints on Kubernetes with Gatekeeper | [Read](/docs/opa/) | [Download](/field-manuals/opa.pdf) | [Download](/field-manuals/epub/opa.epub) |
| Kubescape | Scan clusters, manifests, and images for misconfiguration and vulnerabilities, score them against named compliance frameworks, and run the scanner continuously with the Kubescape Operator | [Read](/docs/kubescape/) | [Download](/field-manuals/kubescape.pdf) | [Download](/field-manuals/epub/kubescape.epub) |
| Pepr | Scaffold, build, and deploy Pepr modules that mutate, validate, and reconcile Kubernetes resources in TypeScript, choose their failure policy deliberately, and debug the webhook when admission misbehaves | [Read](/docs/pepr/) | [Download](/field-manuals/pepr.pdf) | [Download](/field-manuals/epub/pepr.epub) |
| Compliance | Take a system through the Risk Management Framework to an Authority to Operate: categorize it, tailor NIST SP 800-53 controls, harden and scan against STIGs, prove FIPS-validated cryptography, inherit controls from a FedRAMP-certified cloud, support a contractor's NIST SP 800-171 and CMMC assessment, and keep the evidence current as OSCAL data | [Read](/docs/compliance/) | [Download](/field-manuals/compliance.pdf) | [Download](/field-manuals/epub/compliance.epub) |
| STIGs in Practice | Get the right STIG and SCAP content, scan hosts and images with OpenSCAP, turn results into STIG Viewer checklists, apply and verify fixes, write exceptions an assessor accepts, and keep fixed findings from coming back | [Read](/docs/stigs/) | [Download](/field-manuals/stigs.pdf) | [Download](/field-manuals/epub/stigs.epub) |
| Lula | Keep compliance controls as YAML in Git and flag pull requests that touch compliance-relevant code with the current Lula, and check OSCAL component definitions against real systems with Lula 1, gating CI on the evaluate step that catches drift | [Read](/docs/lula/) | [Download](/field-manuals/lula.pdf) | [Download](/field-manuals/epub/lula.epub) |
| Container Security | Choose a hardened base image, build a non-root service on it, produce an SBOM, scan and triage it, sign it, and admit only signed images from your own registry, in connected and disconnected sites | [Read](/docs/container_security/) | [Download](/field-manuals/container_security.pdf) | [Download](/field-manuals/epub/container_security.epub) |
| Node and VM Hardening | Harden a fleet of Kubernetes nodes and virtual machines: build signed golden images, choose a node OS, automate CIS and STIG baselines, check kubelets with kube-bench, coordinate reboots, and protect disks, boot and metadata | [Read](/docs/node_hardening/) | [Download](/field-manuals/node_hardening.pdf) | [Download](/field-manuals/epub/node_hardening.epub) |

## App Definition and Delivery

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Git | Commit, branch, rebase, search history, undo mistakes, sign your work and recover lost commits with Git 2.56, offline and from the command line | [Read](/docs/git/) | [Download](/field-manuals/git.pdf) | [Download](/field-manuals/epub/git.epub) |
| GitLab | Write GitLab 19.6 pipelines, run and register runners, drive GitLab from glab and the REST API, and back up and upgrade a self-managed instance | [Read](/docs/gitlab/) | [Download](/field-manuals/gitlab.pdf) | [Download](/field-manuals/epub/gitlab.epub) |
| CI/CD Pipelines | How CI/CD pipelines work in any system, then GitHub Actions and Tekton in depth: triggers, jobs, runners, caching, secrets and OIDC, and debugging failed runs | [Read](/docs/pipelines/) | [Download](/field-manuals/pipelines.pdf) | [Download](/field-manuals/epub/pipelines.epub) |
| Delivery Discipline | The baseline below which you are not doing continuous delivery: trunk-based development, one pipeline as the only path to production, immutable artifacts, rollback on demand, and shipping each change with the test that would catch its failure. Plus how to keep the rules honest on regulated and disconnected systems | [Read](/docs/delivery_discipline/) | [Download](/field-manuals/delivery_discipline.pdf) | [Download](/field-manuals/epub/delivery_discipline.epub) |
| Golden Path to Production | Build one reusable path that takes every change from a commit to production the same safe way: build once, test, scan, sign, deploy by GitOps, promote the same digest, verify, and roll back | [Read](/docs/golden_path/) | [Download](/field-manuals/golden_path.pdf) | [Download](/field-manuals/epub/golden_path.epub) |
| Argo CD | Install Argo CD, then create, sync, diff, roll back, and debug GitOps Applications with the argocd CLI | [Read](/docs/argocd/) | [Download](/field-manuals/argocd.pdf) | [Download](/field-manuals/epub/argocd.epub) |
| Flux | Bootstrap Flux, then reconcile, suspend, trace, upgrade, and debug GitOps delivery from the flux CLI | [Read](/docs/flux/) | [Download](/field-manuals/flux.pdf) | [Download](/field-manuals/epub/flux.epub) |
| Backstage | Stand up Backstage's software catalog, scaffold a service with a template, render its docs, sign users in, and deploy, upgrade and back it up in production | [Read](/docs/backstage/) | [Download](/field-manuals/backstage.pdf) | [Download](/field-manuals/epub/backstage.epub) |
| Knative | Install Knative Serving and Eventing in a lab cluster, deploy a scale-to-zero Service, split traffic across Revisions, wire a Source through a Broker and Trigger, and find why a cold start or an event never arrives | [Read](/docs/knative/) | [Download](/field-manuals/knative.pdf) | [Download](/field-manuals/epub/knative.epub) |
| Dapr | Deploy the Dapr control plane, run an application with an injected sidecar, and use Dapr's building blocks for service invocation, state, pub/sub, bindings, secrets and resiliency | [Read](/docs/dapr/) | [Download](/field-manuals/dapr.pdf) | [Download](/field-manuals/epub/dapr.epub) |
| Carvel | Template with ytt, pin images with kbld, deploy with kapp, move bundles with imgpkg, vendor files with vendir, and reconcile with kapp-controller | [Read](/docs/carvel/) | [Download](/field-manuals/carvel.pdf) | [Download](/field-manuals/epub/carvel.epub) |

## Cloud Providers

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| AWS | AWS in plain words: how accounts, Regions and IAM fit together, the services you meet every week, the CLI, the bills that surprise you, and the same service on Google Cloud and Azure | [Read](/docs/aws/) | [Download](/field-manuals/aws.pdf) | [Download](/field-manuals/epub/aws.epub) |
| AWS CLI | Install and pin AWS CLI version 2, sign in without stored keys, keep accounts apart, shape output with --query and jq, script it safely, and read its errors | [Read](/docs/aws_cli/) | [Download](/field-manuals/aws_cli.pdf) | [Download](/field-manuals/epub/aws_cli.epub) |
| Google Cloud | Google Cloud in plain words: how projects, the resource hierarchy and IAM fit together, the services you meet every week, gcloud, the bills that surprise you, and the same service on AWS and Azure | [Read](/docs/gcp/) | [Download](/field-manuals/gcp.pdf) | [Download](/field-manuals/epub/gcp.epub) |
| Google Cloud CLI | Install and pin gcloud, sign in without keys, keep projects apart with configurations, find any command, shape output for scripts, and recognize the errors you will meet | [Read](/docs/gcloud_cli/) | [Download](/field-manuals/gcloud_cli.pdf) | [Download](/field-manuals/epub/gcloud_cli.epub) |
| Azure | Microsoft Azure in plain words: how tenants, subscriptions, resource groups and RBAC fit together, the services you meet every week, the az CLI, the bills that surprise you, and the same service on AWS and Google Cloud | [Read](/docs/azure/) | [Download](/field-manuals/azure.pdf) | [Download](/field-manuals/epub/azure.epub) |
| Azure CLI | Install, pin and sign in to the az command line, keep tenants and subscriptions apart, find any command, shape output with JMESPath for scripts, and recognize the failures you meet in a terminal and in CI | [Read](/docs/azure_cli/) | [Download](/field-manuals/azure_cli.pdf) | [Download](/field-manuals/epub/azure_cli.epub) |

## Data and Storage

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Databases | Choose the right database family, then run PostgreSQL like an operator: triage, connections, locks, slow queries, vacuum, replication and pgBackRest, plus safe SQLite backups | [Read](/docs/databases/) | [Download](/field-manuals/databases.pdf) | [Download](/field-manuals/epub/databases.epub) |
| Object Storage | The S3 object model, the aws and mc command sets against any S3-compatible store, access policies, versioning, lifecycle, presigned URLs, replication, and the state of self-hosted S3 | [Read](/docs/object_storage/) | [Download](/field-manuals/object_storage.pdf) | [Download](/field-manuals/epub/object_storage.epub) |
| Backup and Recovery | The rules that make backups real (3-2-1, RPO and RTO, restore drills), with restic, PostgreSQL dumps and WAL archiving, and LVM and ZFS snapshots worked end to end | [Read](/docs/backup_recovery/) | [Download](/field-manuals/backup_recovery.pdf) | [Download](/field-manuals/epub/backup_recovery.epub) |
| Moving Data | Move bytes reliably and prove they arrived intact: rsync as the worked example, scp and sftp, bad links, checksum manifests, object stores with rclone and s5cmd, air gaps, and big files | [Read](/docs/moving_data/) | [Download](/field-manuals/moving_data.pdf) | [Download](/field-manuals/epub/moving_data.epub) |
| Vitess | Scale MySQL horizontally with Vitess: keyspaces, shards and VSchema, vtgate and vttablet, the topology service, resharding with MoveTables and Reshard, and backup and restore | [Read](/docs/vitess/) | [Download](/field-manuals/vitess.pdf) | [Download](/field-manuals/epub/vitess.epub) |

## Streaming and Messaging

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kafka | Run Apache Kafka 4.4 in KRaft mode: a working broker, topic and partition design, consumer lag, access control, quotas, and the failures you hit most often | [Read](/docs/kafka/) | [Download](/field-manuals/kafka.pdf) | [Download](/field-manuals/epub/kafka.epub) |
| NATS | Run NATS Server 2.15 with JetStream: core and durable delivery, streams and consumers, restart and backup, sites that keep working while disconnected, and the failures you will meet | [Read](/docs/nats/) | [Download](/field-manuals/nats.pdf) | [Download](/field-manuals/epub/nats.epub) |
| MQTT | Run an authenticated Mosquitto 2.1 broker: TLS, passwords and ACLs, QoS and retained messages, bridging a site to a hub, and the failures operators meet most | [Read](/docs/mqtt/) | [Download](/field-manuals/mqtt.pdf) | [Download](/field-manuals/epub/mqtt.epub) |
| Zenoh | Install a Zenoh router, design key expressions, lock it down with mTLS and access control, add storage where replay matters, and diagnose the failures that report success | [Read](/docs/zenoh/) | [Download](/field-manuals/zenoh.pdf) | [Download](/field-manuals/epub/zenoh.epub) |
| Event-Driven Architecture | Queues, pub/sub, logs and key-value watches; delivery guarantees and idempotent consumers; event contracts; the outbox, CDC, event sourcing and saga patterns; choosing a transport; and running brokers on Kubernetes or a single node | [Read](/docs/event_driven/) | [Download](/field-manuals/event_driven.pdf) | [Download](/field-manuals/epub/event_driven.epub) |
| CloudEvents | Write portable event envelopes with the CloudEvents specification: required and optional attributes, the HTTP binary and structured modes, the Kafka, NATS and MQTT protocol bindings, official SDKs, and schema and versioning advice | [Read](/docs/cloudevents/) | [Download](/field-manuals/cloudevents.pdf) | [Download](/field-manuals/epub/cloudevents.epub) |
| Aster | Evaluate Aster, an offline-first data mesh, in a lab: build it from source, run two nodes that publish while disconnected and catch up on contact, understand its identity and protection model, and read the failures you will meet | [Read](/docs/aster/) | [Download](/field-manuals/aster.pdf) | [Download](/field-manuals/epub/aster.epub) |

## Observability and Analysis

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Observability | Choose what to measure, set SLOs and error budgets, and design alerts that page only for real user pain | [Read](/docs/observability/) | [Download](/field-manuals/observability.pdf) | [Download](/field-manuals/epub/observability.epub) |
| OpenTelemetry | Instrument services, run the Collector, and prove what happens to telemetry when the backend is unreachable | [Read](/docs/opentelemetry/) | [Download](/field-manuals/opentelemetry.pdf) | [Download](/field-manuals/epub/opentelemetry.epub) |
| Prometheus | Run Prometheus 3.x: scrape configuration, PromQL for operators, recording and alerting rules, Alertmanager routing, federation, remote write and cardinality control | [Read](/docs/prometheus/) | [Download](/field-manuals/prometheus.pdf) | [Download](/field-manuals/epub/prometheus.epub) |
| Grafana | Run Grafana 13: data sources and dashboards provisioned as code, the dashboard JSON model, variables, Grafana alerting, reverse proxy setup and database backup | [Read](/docs/grafana/) | [Download](/field-manuals/grafana.pdf) | [Download](/field-manuals/epub/grafana.epub) |
| Platform Triage | A method for the first hour of a platform failure: find the failing layer, keep the evidence, change one thing, and prove recovery | [Read](/docs/platform_triage/) | [Download](/field-manuals/platform_triage.pdf) | [Download](/field-manuals/epub/platform_triage.epub) |
| Incidents and Postmortems | Run an incident with clear roles and steady updates, keep a timeline, find contributing factors without blame, write a postmortem, and turn its action items into fixes that stop the failure from coming back | [Read](/docs/incidents_postmortems/) | [Download](/field-manuals/incidents_postmortems.pdf) | [Download](/field-manuals/epub/incidents_postmortems.epub) |
| Site Reliability Engineering | Read and compute the reliability numbers (SLIs, SLOs, SLAs, error budgets, burn rates, nines and MTTx) and use them to decide when to ship, when to fix, and what to page on | [Read](/docs/sre/) | [Download](/field-manuals/sre.pdf) | [Download](/field-manuals/epub/sre.epub) |
| Jaeger | Run Jaeger 2.x, the OpenTelemetry Collector based tracing backend, to store, search and read distributed traces, from a one container lab to a Helm deployment backed by Elasticsearch | [Read](/docs/jaeger/) | [Download](/field-manuals/jaeger.pdf) | [Download](/field-manuals/epub/jaeger.epub) |
| Tracing at the Edge | Carry trace context through Kafka, NATS, MQTT, AMQP and Zenoh messages, and run tracing at a site with a slow or broken link: sample at the site, keep payload at the site, and queue traces on disk until the link returns | [Read](/docs/tracing_edge/) | [Download](/field-manuals/tracing_edge.pdf) | [Download](/field-manuals/epub/tracing_edge.epub) |
| Fluent Bit | Deploy Fluent Bit as a Kubernetes DaemonSet or a standalone host agent, build an input-parser-filter-output pipeline that enriches logs with Kubernetes metadata, and keep it delivering when a backend goes down | [Read](/docs/fluent_bit/) | [Download](/field-manuals/fluent_bit.pdf) | [Download](/field-manuals/epub/fluent_bit.epub) |

## Languages and Scripting

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Bash | Write Bash scripts that fail safely: strict mode and its traps, quoting, parameter expansion, arrays, functions, trap, getopts, ShellCheck, bats-core tests, and running a script as a Kubernetes Job, a CronJob or a Compose service | [Read](/docs/bash/) | [Download](/field-manuals/bash.pdf) | [Download](/field-manuals/epub/bash.epub) |
| Python | Python for platform tooling: environments with uv, the idioms reviewers expect, type hints, threads and asyncio, testing with pytest, two hands-on tools, and deploying a Python service | [Read](/docs/python/) | [Download](/field-manuals/python.pdf) | [Download](/field-manuals/epub/python.epub) |
| Go | Interfaces, error values, goroutines and channels, the runtime and profiler, through a hands-on HTTP service that you build and deploy with Docker and Kubernetes | [Read](/docs/go/) | [Download](/field-manuals/go.pdf) | [Download](/field-manuals/epub/go.epub) |
| Rust | Ownership, borrowing, traits, and async with Tokio, through hands-on labs and a Zenoh codebase tour, to writing Rust a reviewer approves and deploying it | [Read](/docs/rust/) | [Download](/field-manuals/rust.pdf) | [Download](/field-manuals/epub/rust.epub) |
| Perl | Sigils and context, the regex engine, one-liners, and file processing, through hands-on log-munging labs, to writing Perl you can trust and deploying it | [Read](/docs/perl/) | [Download](/field-manuals/perl.pdf) | [Download](/field-manuals/epub/perl.epub) |
| YAML | Read and write YAML the way Kubernetes, Helm and Compose parse it: scalars and quoting, multi-line strings, anchors and merge keys, YAML 1.1 versus 1.2, indentation errors, yamllint, and schema validation | [Read](/docs/yaml/) | [Download](/field-manuals/yaml.pdf) | [Download](/field-manuals/epub/yaml.epub) |
| Regex | Syntax, flavor traps, catastrophic backtracking, and worked one-liners for grep, sed, awk, ripgrep, and jq | [Read](/docs/regex/) | [Download](/field-manuals/regex.pdf) | [Download](/field-manuals/epub/regex.epub) |
| jq and yq | Query and reshape JSON with jq and edit YAML in place with yq: the filter language, output modes, twenty expressions for kubectl output, and safe multi-document manifest edits | [Read](/docs/jq_yq/) | [Download](/field-manuals/jq_yq.pdf) | [Download](/field-manuals/epub/jq_yq.epub) |

## Linux and the Shell

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Linux and systemd | Read host state, run services and timers with systemd, query the journal, and triage disks, memory, and processes on Debian, Ubuntu, RHEL, and Fedora | [Read](/docs/linux_systemd/) | [Download](/field-manuals/linux_systemd.pdf) | [Download](/field-manuals/epub/linux_systemd.epub) |
| Shell and Coreutils | Bash and the GNU text tools: exit codes, pipes, quoting, find, grep, sed, awk, xargs, and the one-liners you type every day | [Read](/docs/shell_coreutils/) | [Download](/field-manuals/shell_coreutils.pdf) | [Download](/field-manuals/epub/shell_coreutils.epub) |
| tmux | Keep a remote shell alive through a dropped link: tmux sessions, windows, panes, copy mode, configuration and scripting, with the failures you hit most | [Read](/docs/tmux/) | [Download](/field-manuals/tmux.pdf) | [Download](/field-manuals/epub/tmux.epub) |

## Engineering Practice

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| PR Review | Review a pull request by checking its claims yourself: triage a backlog, find work that already landed, test main plus the change, and size the blast radius before you approve | [Read](/docs/pr_review/) | [Download](/field-manuals/pr_review.pdf) | [Download](/field-manuals/epub/pr_review.epub) |
| Executable Standards | Turn written engineering rules and coding-agent instructions into checks that block a bad change, and protect those checks so nobody can skip them quietly | [Read](/docs/executable_standards/) | [Download](/field-manuals/executable_standards.pdf) | [Download](/field-manuals/epub/executable_standards.epub) |
| Testing | How to test platform code so a green build means something: the test pyramid, test doubles, table-driven and property tests, coverage and mutation testing, infrastructure tests, CI gating, and flaky test triage | [Read](/docs/testing/) | [Download](/field-manuals/testing.pdf) | [Download](/field-manuals/epub/testing.epub) |
| Software Teams | Agile and XP without the ceremony: what each practice buys, Scrum versus Kanban, trunk-based development, review as teaching, the five DORA metrics, team topologies, and how team practice fails | [Read](/docs/software_teams/) | [Download](/field-manuals/software_teams.pdf) | [Download](/field-manuals/epub/software_teams.epub) |
| Open Source Repos | Run a public repository strangers can build, trust and contribute to: licenses, DCO, signed releases, SECURITY.md, repository rules, CI hardening and governance | [Read](/docs/open_source_repos/) | [Download](/field-manuals/open_source_repos.pdf) | [Download](/field-manuals/epub/open_source_repos.epub) |
| CNCF Landscape | Every graduated and incubating CNCF project, grouped by area, with what it replaces and the first problem teams hit after they adopt it | [Read](/docs/cncf_landscape/) | [Download](/field-manuals/cncf_landscape.pdf) | [Download](/field-manuals/epub/cncf_landscape.epub) |

## AI and Agents

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| LLMs and Agents | How a language model works, choosing and pinning one by evaluation, prompting, tool use and the Model Context Protocol, and running agents safely against prompt injection | [Read](/docs/llms_agents/) | [Download](/field-manuals/llms_agents.pdf) | [Download](/field-manuals/epub/llms_agents.epub) |
| Generative AI on Kubernetes | Run generative AI as a platform service on Kubernetes: schedule and share GPUs, serve models with vLLM, KServe and llm-d, autoscale on queue depth, cache and sign model weights, and operate the stack on a disconnected network | [Read](/docs/genai_kubernetes/) | [Download](/field-manuals/genai_kubernetes.pdf) | [Download](/field-manuals/epub/genai_kubernetes.epub) |
| MCP Agents | Build, test, deploy, authorize and secure Model Context Protocol servers so agents can use tools without handing them more reach than you can afford to lose | [Read](/docs/mcp_agents/) | [Download](/field-manuals/mcp_agents.pdf) | [Download](/field-manuals/epub/mcp_agents.epub) |
| Harnesses, Graphs, and Loops | Build an agent loop from zero, decide when a harness SDK, a graph framework or a durable workflow engine earns its place, and run agents in production with budgets, checkpoints, evals and traces | [Read](/docs/agent_harnesses/) | [Download](/field-manuals/agent_harnesses.pdf) | [Download](/field-manuals/epub/agent_harnesses.epub) |
| Coding Agent Teams | Run a coding agent as a gated delivery pipeline, not a clever prompt: staged artifacts with human approval, uncheatable review gates, effort-based model routing, honest evals, and the guardrails that keep an agent team under the same discipline it enforces on people | [Read](/docs/coding_agent_teams/) | [Download](/field-manuals/coding_agent_teams.pdf) | [Download](/field-manuals/epub/coding_agent_teams.epub) |

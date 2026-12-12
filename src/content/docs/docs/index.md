---
title: "Docs"
description: "The online edition of all 111 field manuals, one page per tool."
sidebar:
  label: "Overview"
  order: 0
---

This is the online edition of all 111 field manuals. Each page here covers one tool: commands first, with the failure modes called out. Read online when you have a connection; carry the PDF or EPUB when you will not.

Want everything in one place? [The Complete Field Manual](/docs/complete/) puts all 111 manuals on one page, with a [PDF](/field-manuals/complete-field-manual.pdf) and an [EPUB](/field-manuals/epub/complete.epub) edition of the same set.

## Start Here

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Platform Engineering | What an internal platform is, how to run it as a product, golden paths, layering, declarative convergence, day-2 operations, build versus buy, and how to tell whether the platform is working | [Read](/docs/platform_engineering/) |  |  |

## Orchestration and Management

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kubernetes | The core Kubernetes objects and kubectl: install, contexts, reading and changing objects, rollouts, debugging pods and nodes, and cluster triage by symptom | [Read](/docs/kubernetes/) |  |  |
| Kubernetes Security | Who may do what, and what a pod may do: authentication, RBAC, service accounts, Pod Security Admission, NetworkPolicy, audit logging and control plane hardening, by command | [Read](/docs/kubernetes_security/) |  |  |
| Helm | Install, upgrade, render, roll back, and debug Helm charts and releases with the Helm 4 CLI | [Read](/docs/helm/) |  |  |
| Istio | Install Istio in sidecar or ambient mode, onboard workloads, prove mTLS, route and authorize traffic, upgrade by revision, and debug the proxies | [Read](/docs/istio/) |  |  |
| etcd | Run, inspect, compact, back up and restore etcd with etcdctl and etcdutl, standalone or under kubeadm and k3s, and keep quorum through failures | [Read](/docs/etcd/) |  |  |
| Linkerd | Install Linkerd, inject the proxy, prove mutual TLS by default, route and retry traffic, read the golden metrics, and choose it against Istio | [Read](/docs/linkerd/) |  |  |
| KEDA | Install KEDA, scale a Deployment on Kafka or NATS lag and a Prometheus query, run a ScaledJob per message, and read why a ScaledObject did or did not scale | [Read](/docs/keda/) |  |  |
| KubeVirt | Run virtual machines on Kubernetes with KubeVirt: install the operator, import disk images with CDI, create and access VMs with virtctl, live migrate them, and find where a VM fails to start | [Read](/docs/kubevirt/) |  |  |

## Runtime

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Docker | What containers and images are, and the Docker commands to build, run, network, store, ship, clean up and rescue them from the command line | [Read](/docs/docker/) |  |  |
| Podman | Daemonless, rootless containers with Podman: pods, SELinux volumes, pasta networking, Quadlet systemd units, auto-update, and the Podman machine VM on macOS and Windows | [Read](/docs/podman/) |  |  |
| Longhorn | Run Longhorn block storage on Kubernetes: prepare nodes, provision replicated volumes, back up to an external target, and prove the restore | [Read](/docs/longhorn/) |  |  |
| Velero | Back up, restore, migrate, and drill Kubernetes workloads against any S3-compatible store | [Read](/docs/velero/) |  |  |
| containerd | containerd on a Kubernetes or Docker node: ctr, crictl and nerdctl, namespaces, config.toml version 3, registry hosts.toml, image garbage collection, and ImagePullBackOff from the inside | [Read](/docs/containerd/) |  |  |
| CRI-O | Install and configure CRI-O as a kubeadm node's container runtime, read it with crictl, manage images and registry mirrors, and align upgrades with the Kubernetes minor version | [Read](/docs/cri_o/) |  |  |
| Rook | Run Ceph storage on Kubernetes with the Rook operator: install with Helm, provision block, shared filesystem and object storage, use the toolbox, size OSDs, and recover from failures | [Read](/docs/rook/) |  |  |

## Networking

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Networking | How a packet leaves a Linux host and why it fails: addressing, subnets, routing, DNS, the connectivity ladder, sockets, packet capture, firewalls and NAT | [Read](/docs/networking/) |  |  |
| SSH | OpenSSH from first connection to fleet access: keys, host verification, client config, the agent, jump hosts, tunnels, server settings, certificates and debugging | [Read](/docs/ssh/) |  |  |
| WireGuard | Build and debug WireGuard tunnels by hand: keys, wg-quick, AllowedIPs, MTU and keepalive, a three-node mesh, and when to move to a coordinator such as Tailscale, Headscale, NetBird, Nebula or ZeroTier | [Read](/docs/wireguard/) |  |  |
| NetBird | Enroll NetBird peers, write access policies, reach private networks through routing peers, run the self-hosted management plane, and tell direct, relayed and DNS failures apart | [Read](/docs/netbird/) |  |  |
| CoreDNS | Corefile anatomy, the plugins that matter, Kubernetes service discovery, forwarding, and debugging a resolver with dig and the log plugin | [Read](/docs/coredns/) |  |  |
| nginx | Run nginx as a web server and reverse proxy: request routing, upstreams, TLS, streaming, caching, rate limits, safe reloads and the failures you meet most | [Read](/docs/nginx/) |  |  |
| HAProxy | Run HAProxy as a TCP and HTTP load balancer: backend pools, health checks, TLS, client addresses, rate limits, draining servers through the runtime API, and the failures you meet most | [Read](/docs/haproxy/) |  |  |
| Traefik | Run Traefik Proxy v3: install and routing configuration, the file, Docker and Kubernetes providers, certificates and ACME, mutual TLS, backend TLS, upgrades and the failures you meet most | [Read](/docs/traefik/) |  |  |
| Cilium | Install Cilium in a lab cluster, prove pod connectivity, enforce and observe network policy with Hubble, and find where packets stop | [Read](/docs/cilium/) |  |  |
| Envoy | Configure Envoy's listeners, routes and clusters, terminate TLS, read its admin stats, deploy it standalone, and know when Envoy Gateway is the better fit | [Read](/docs/envoy/) |  |  |
| gRPC | Define gRPC services with Protocol Buffers, use all four call types, set deadlines and read status codes, secure connections with TLS and mTLS, and deploy a sample service with health checks behind a proxy | [Read](/docs/grpc/) |  |  |

## Hardware

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Edge Hardware | Choose, image, power, secure, network and recover small edge computers, from single-board computers to rugged servers, and join them to a K3s cluster that schedules work onto them on purpose | [Read](/docs/edge_hardware/) |  |  |
| Servers and Out-of-Band | Run rack servers end to end through their BMCs: power, console, virtual media and sensors over IPMI and Redfish, the firmware, storage and NIC settings that matter, bare-metal provisioning, fleet firmware updates, and hardware monitoring in Prometheus | [Read](/docs/servers_oob/) |  |  |
| Network Switches | Configure and operate the Ethernet switches under your clusters: VLANs, trunks, LACP and MLAG, spanning tree, MTU, LLDP and access-port protection, with NetBox and Ansible as the source of truth | [Read](/docs/network_switches/) |  |  |
| Power | Read a power label, budget a kit's power and cooling for any country, size a UPS and its runtime, ride through generators and dirty power, shut hosts down cleanly with NUT, watch UPS health in Prometheus, and ship batteries within the rules | [Read](/docs/power/) |  |  |
| Capacity Math | Answer will it fit, how long will it last and how big a box to order in minutes: units, disk and retention, storage redundancy, IOPS, memory, CPU, node counts, network transfer time, power and growth | [Read](/docs/capacity_math/) |  |  |

## Provisioning

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Terraform | Provision infrastructure from code with Terraform or OpenTofu: plan and apply safely, keep state healthy, adopt existing resources, and recover when a run goes wrong | [Read](/docs/terraform/) |  |  |
| Ansible | Configure the machines you run with Ansible: inventory, ad hoc commands, playbook runs, variables, vault, collections offline, upgrades, and the debugging flags that matter | [Read](/docs/ansible/) |  |  |
| Harbor | Install, secure, replicate, scan, sign, back up, and repair a private Harbor registry, on Kubernetes or a single disconnected host | [Read](/docs/harbor/) |  |  |
| Zarf | Package Kubernetes software on a connected network, carry one file across an air gap, and deploy, sign, verify, and upgrade it on the far side | [Read](/docs/zarf/) |  |  |
| Pulumi | Provision infrastructure from real code with Pulumi: projects and stacks, state backends for disconnected work, config and secrets, previews and updates, import, policy as code, and testing | [Read](/docs/pulumi/) |  |  |
| Crossplane | Turn a Kubernetes cluster into a control plane with Crossplane: install providers, manage cloud resources, build custom APIs with composite resources and composition functions, and offer them as claims | [Read](/docs/crossplane/) |  |  |
| UDS | Install the uds CLI, bring up UDS Core in a lab, compose and deploy bundles of Zarf packages, plug applications into the platform with the Package resource, and fix the failures you meet | [Read](/docs/uds/) |  |  |

## Identity and Access

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Keycloak | OAuth 2.0 and OpenID Connect from zero, then running Keycloak: realms, clients, users, tokens, kcadm.sh administration and the failures you meet in production | [Read](/docs/keycloak/) |  |  |
| Ory | Run the open source Ory stack (Kratos, Hydra, Keto and Oathkeeper) as separate services: identities, OAuth 2.0 and OIDC, permissions, migrations, backup and recovery | [Read](/docs/ory/) |  |  |
| oauth2-proxy | Put an OIDC login in front of any web app: provider setup, cookies, who gets in, header trust, nginx and Traefik integration, and redirect-loop debugging | [Read](/docs/oauth2_proxy/) |  |  |
| SPIRE | Give every workload a short-lived, attested identity: run SPIRE servers and agents, register workloads, rotate SVIDs, and federate trust domains | [Read](/docs/spire/) |  |  |
| cert-manager | Install cert-manager, issue certificates from ACME and private CAs, distribute trust, renew without outages, and trace a stuck certificate to the resource that failed | [Read](/docs/cert_manager/) |  |  |
| TLS and Certificates | How TLS certificates work, and the openssl commands to read, issue, convert, probe and monitor them, with the trust store and lifetime rules that decide whether a connection succeeds | [Read](/docs/tls_certificates/) |  |  |
| mTLS and X.509 | Mutual TLS from design to rotation: a private CA hierarchy, separate client and server identities, enforcement at the proxy and in code, and trust rotation without an outage | [Read](/docs/mtls_x509/) |  |  |
| Secrets | Keep credentials out of git, images and logs: encrypt them in git, pull them from a store, or inject them at runtime, then rotate without an outage | [Read](/docs/secrets/) |  |  |
| Cryptography | What hashing, encryption and signing each prove, which algorithms to pick, how to store passwords, where randomness comes from, what post-quantum means today, and the openssl command for each | [Read](/docs/cryptography/) |  |  |

## Policy and Scanning

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kyverno | Validate, mutate, generate, and verify images at admission, then prove it with reports | [Read](/docs/kyverno/) |  |  |
| Falco | Install, tune, route, and troubleshoot runtime detection on hosts and clusters | [Read](/docs/falco/) |  |  |
| Trivy | Scan images, code, configuration, and clusters, then gate the pipeline on what you find | [Read](/docs/trivy/) |  |  |
| Cosign | Sign container images, attestations and files with a key or a CI identity, verify them anywhere, and enforce signatures at cluster admission | [Read](/docs/cosign/) |  |  |
| Linux Hardening | Lock down a Linux host that runs containers: accounts, SSH, firewall, mandatory access control, audit, updates, integrity, encryption, logging and a CIS self-check, on Ubuntu and RHEL | [Read](/docs/linux_hardening/) |  |  |
| OPA | Write and test Rego policy with Open Policy Agent, run OPA as a standalone decision service, and enforce ConstraintTemplates and Constraints on Kubernetes with Gatekeeper | [Read](/docs/opa/) |  |  |
| Kubescape | Scan clusters, manifests, and images for misconfiguration and vulnerabilities, score them against named compliance frameworks, and run the scanner continuously with the Kubescape Operator | [Read](/docs/kubescape/) |  |  |
| Pepr | Scaffold, build, and deploy Pepr modules that mutate, validate, and reconcile Kubernetes resources in TypeScript, choose their failure policy deliberately, and debug the webhook when admission misbehaves | [Read](/docs/pepr/) |  |  |
| Compliance | Take a system through the Risk Management Framework to an Authority to Operate: categorize it, tailor NIST SP 800-53 controls, harden and scan against STIGs, prove FIPS-validated cryptography, inherit controls from a FedRAMP-certified cloud, support a contractor's NIST SP 800-171 and CMMC assessment, and keep the evidence current as OSCAL data | [Read](/docs/compliance/) |  |  |
| STIGs in Practice | Get the right STIG and SCAP content, scan hosts and images with OpenSCAP, turn results into STIG Viewer checklists, apply and verify fixes, write exceptions an assessor accepts, and keep findings from creeping back | [Read](/docs/stigs/) |  |  |
| Lula | Keep compliance controls as YAML in Git and flag pull requests that touch compliance-relevant code with the current Lula, and check OSCAL component definitions against real systems with Lula 1, gating CI on the evaluate step that catches drift | [Read](/docs/lula/) |  |  |
| Container Security | Choose a hardened base image, build a non-root service on it, produce an SBOM, scan and triage it, sign it, and admit only signed images from your own registry, in connected and disconnected sites | [Read](/docs/container_security/) |  |  |
| Node and VM Hardening | Harden a fleet of Kubernetes nodes and virtual machines: build signed golden images, choose a node OS, automate CIS and STIG baselines, check kubelets with kube-bench, coordinate reboots, and protect disks, boot and metadata | [Read](/docs/node_hardening/) |  |  |

## App Definition and Delivery

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Git | Commit, branch, rebase, search history, undo mistakes, sign your work and recover lost commits with Git 2.56, offline and from the command line | [Read](/docs/git/) |  |  |
| GitLab | Write GitLab 19.6 pipelines, run and register runners, drive GitLab from glab and the REST API, and back up and upgrade a self-managed instance | [Read](/docs/gitlab/) |  |  |
| CI/CD Pipelines | How CI/CD pipelines work in any system, then GitHub Actions and Tekton in depth: triggers, jobs, runners, caching, secrets and OIDC, and debugging failed runs | [Read](/docs/pipelines/) |  |  |
| Argo CD | Install Argo CD, then create, sync, diff, roll back, and debug GitOps Applications with the argocd CLI | [Read](/docs/argocd/) |  |  |
| Flux | Bootstrap Flux, then reconcile, suspend, trace, upgrade, and debug GitOps delivery from the flux CLI | [Read](/docs/flux/) |  |  |
| Backstage | Stand up Backstage's software catalog, scaffold a service with a template, render its docs, sign users in, and deploy, upgrade and back it up in production | [Read](/docs/backstage/) |  |  |
| Knative | Install Knative Serving and Eventing in a lab cluster, deploy a scale-to-zero Service, split traffic across Revisions, wire a Source through a Broker and Trigger, and find why a cold start or an event never arrives | [Read](/docs/knative/) |  |  |
| Dapr | Deploy the Dapr control plane, run an application with an injected sidecar, and use Dapr's building blocks for service invocation, state, pub/sub, bindings, secrets and resiliency | [Read](/docs/dapr/) |  |  |

## Cloud Providers

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| AWS | AWS in plain words: how accounts, Regions and IAM fit together, the services you meet every week, the CLI, the bills that surprise you, and the same service on Google Cloud and Azure | [Read](/docs/aws/) |  |  |
| Google Cloud | Google Cloud in plain words: how projects, the resource hierarchy and IAM fit together, the services you meet every week, gcloud, the bills that surprise you, and the same service on AWS and Azure | [Read](/docs/gcp/) |  |  |
| Azure | Microsoft Azure in plain words: how tenants, subscriptions, resource groups and RBAC fit together, the services you meet every week, the az CLI, the bills that surprise you, and the same service on AWS and Google Cloud | [Read](/docs/azure/) |  |  |

## Data and Storage

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Databases | Choose the right database family, then run PostgreSQL like an operator: triage, connections, locks, slow queries, vacuum, replication and pgBackRest, plus safe SQLite backups | [Read](/docs/databases/) |  |  |
| Object Storage | The S3 object model, the aws and mc command sets against any S3-compatible store, access policies, versioning, lifecycle, presigned URLs, replication, and the state of self-hosted S3 | [Read](/docs/object_storage/) |  |  |
| Backup and Recovery | The rules that make backups real (3-2-1, RPO and RTO, restore drills), with restic, PostgreSQL dumps and WAL archiving, and LVM and ZFS snapshots worked end to end | [Read](/docs/backup_recovery/) |  |  |
| Moving Data | Move bytes reliably and prove they arrived intact: rsync as the worked example, scp and sftp, bad links, checksum manifests, object stores with rclone and s5cmd, air gaps, and big files | [Read](/docs/moving_data/) |  |  |
| Vitess | Scale MySQL horizontally with Vitess: keyspaces, shards and VSchema, vtgate and vttablet, the topology service, resharding with MoveTables and Reshard, and backup and restore | [Read](/docs/vitess/) |  |  |

## Streaming and Messaging

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kafka | Run Apache Kafka 4.4 in KRaft mode: a working broker, topic and partition design, consumer lag, access control, quotas, and the failures that cost the most hours | [Read](/docs/kafka/) |  |  |
| NATS | Run NATS Server 2.15 with JetStream: core and durable delivery, streams and consumers, restart and backup, sites that keep working while disconnected, and the failures you will meet | [Read](/docs/nats/) |  |  |
| MQTT | Run an authenticated Mosquitto 2.1 broker: TLS, passwords and ACLs, QoS and retained messages, bridging a site to a hub, and the failures that cost the most hours | [Read](/docs/mqtt/) |  |  |
| Zenoh | Install a Zenoh router, design key expressions, lock it down with mTLS and access control, add storage where replay matters, and diagnose the failures that report success | [Read](/docs/zenoh/) |  |  |
| Event-Driven Architecture | Queues, pub/sub, logs and key-value watches; delivery guarantees and idempotent consumers; event contracts; the outbox, CDC, event sourcing and saga patterns; choosing a transport; and running brokers on Kubernetes or a single node | [Read](/docs/event_driven/) |  |  |
| CloudEvents | Write portable event envelopes with the CloudEvents specification: required and optional attributes, the HTTP binary and structured modes, the Kafka, NATS and MQTT protocol bindings, official SDKs, and schema and versioning advice | [Read](/docs/cloudevents/) |  |  |
| Aster | Evaluate Aster, an offline-first data mesh, in a lab: build it from source, run two nodes that publish while disconnected and catch up on contact, understand its identity and protection model, and read the failures you will meet | [Read](/docs/aster/) |  |  |

## Observability and Analysis

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Observability | Choose what to measure, set SLOs and error budgets, and design alerts that page only for real user pain | [Read](/docs/observability/) |  |  |
| OpenTelemetry | Instrument services, run the Collector, and prove what happens to telemetry when the backend is unreachable | [Read](/docs/opentelemetry/) |  |  |
| Prometheus | Run Prometheus 3.x: scrape configuration, PromQL for operators, recording and alerting rules, Alertmanager routing, federation, remote write and cardinality control | [Read](/docs/prometheus/) |  |  |
| Grafana | Run Grafana 13: data sources and dashboards provisioned as code, the dashboard JSON model, variables, Grafana alerting, reverse proxy setup and database backup | [Read](/docs/grafana/) |  |  |
| Platform Triage | A method for the first hour of a platform failure: find the failing layer, keep the evidence, change one thing, and prove recovery | [Read](/docs/platform_triage/) |  |  |
| Jaeger | Run Jaeger 2.x, the OpenTelemetry Collector based tracing backend, to store, search and read distributed traces, from a one container lab to a Helm deployment backed by Elasticsearch | [Read](/docs/jaeger/) |  |  |
| Fluent Bit | Deploy Fluent Bit as a Kubernetes DaemonSet or a standalone host agent, build an input-parser-filter-output pipeline that enriches logs with Kubernetes metadata, and keep it delivering when a backend goes down | [Read](/docs/fluent_bit/) |  |  |

## Languages and Scripting

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Bash | Write Bash scripts that fail safely: strict mode and its traps, quoting, parameter expansion, arrays, functions, trap, getopts, ShellCheck, bats-core tests, and running a script as a Kubernetes Job, a CronJob or a Compose service | [Read](/docs/bash/) |  |  |
| Python | The data model, idioms, type hints, async done honestly, and testing with pytest, through two hands-on tools, to writing Python a reviewer approves and deploying it | [Read](/docs/python/) |  |  |
| Go | Interfaces, error values, goroutines and channels, the runtime and profiler, through a hands-on HTTP service, to writing Go a reviewer approves and deploying it | [Read](/docs/go/) |  |  |
| Rust | Ownership, borrowing, traits, and async with Tokio, through hands-on labs and a Zenoh codebase tour, to writing Rust a reviewer approves and deploying it | [Read](/docs/rust/) |  |  |
| Perl | Sigils and context, the regex engine, one-liners, and file processing, through hands-on log-munging labs, to writing Perl you can trust and deploying it | [Read](/docs/perl/) |  |  |
| YAML | Read and write YAML the way Kubernetes, Helm and Compose parse it: scalars and quoting, multi-line strings, anchors and merge keys, YAML 1.1 versus 1.2, indentation errors, yamllint, and schema validation | [Read](/docs/yaml/) |  |  |
| Regex | Syntax, flavor traps, catastrophic backtracking, and worked one-liners for grep, sed, awk, ripgrep, and jq | [Read](/docs/regex/) |  |  |
| jq and yq | Query and reshape JSON with jq and edit YAML in place with yq: the filter language, output modes, twenty expressions for kubectl output, and safe multi-document manifest edits | [Read](/docs/jq_yq/) |  |  |

## Linux and the Shell

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Linux and systemd | Read host state, run services and timers with systemd, query the journal, and triage disks, memory, and processes on Debian, Ubuntu, RHEL, and Fedora | [Read](/docs/linux_systemd/) |  |  |
| Shell and Coreutils | Bash and the GNU text tools: exit codes, pipes, quoting, find, grep, sed, awk, xargs, and the one-liners you type every day | [Read](/docs/shell_coreutils/) |  |  |
| tmux | Keep a remote shell alive through a dropped link: tmux sessions, windows, panes, copy mode, configuration and scripting, with the failures you hit most | [Read](/docs/tmux/) |  |  |

## Engineering Practice

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| PR Review | Review a pull request by checking its claims yourself: triage a backlog, find work that already landed, test main plus the change, and size the blast radius before you approve | [Read](/docs/pr_review/) |  |  |
| Testing | How to test platform code so a green build means something: the test pyramid, test doubles, table-driven and property tests, coverage and mutation testing, infrastructure tests, CI gating, and flaky test triage | [Read](/docs/testing/) |  |  |
| Software Teams | Agile and XP without the ceremony: what each practice buys, Scrum versus Kanban, trunk-based development, review as teaching, the five DORA metrics, team topologies, and how team practice fails | [Read](/docs/software_teams/) |  |  |
| Open Source Repos | Run a public repository strangers can build, trust and contribute to: licenses, DCO, signed releases, SECURITY.md, repository rules, CI hardening and governance | [Read](/docs/open_source_repos/) |  |  |
| CNCF Landscape | Every graduated and must-know incubating CNCF project, grouped by area, with what it replaces and the one gotcha that bites | [Read](/docs/cncf_landscape/) |  |  |

## AI and Agents

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| LLMs and Agents | How a language model works, choosing and pinning one by evaluation, prompting, tool use and the Model Context Protocol, and running agents safely against prompt injection | [Read](/docs/llms_agents/) |  |  |
| Generative AI on Kubernetes | Run generative AI as a platform service on Kubernetes: schedule and share GPUs, serve models with vLLM, KServe and llm-d, autoscale on queue depth, cache and sign model weights, and operate the stack on a disconnected network | [Read](/docs/genai_kubernetes/) |  |  |
| MCP Agents | Build, test, deploy, authorize and secure Model Context Protocol servers so agents can use tools without handing them more reach than you can afford to lose | [Read](/docs/mcp_agents/) |  |  |
| Harnesses, Graphs, and Loops | Build an agent loop from zero, decide when a harness SDK, a graph framework or a durable workflow engine earns its place, and run agents in production with budgets, checkpoints, evals and traces | [Read](/docs/agent_harnesses/) |  |  |

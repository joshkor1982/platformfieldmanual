---
title: "Docs"
description: "The online edition of all 71 field manuals, one page per tool."
sidebar:
  label: "Overview"
  order: 0
---

This is the online edition of all 71 field manuals. Each page here covers one tool: commands first, with the failure modes called out. Read online when you have a connection; carry the PDF or EPUB when you will not.

Want everything in one place? [The Complete Field Manual](/docs/complete/) puts all 71 manuals on one page, with a [PDF](/field-manuals/complete-field-manual.pdf) and an [EPUB](/field-manuals/epub/complete.epub) edition of the same set.

## Orchestration and Management

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kubernetes | kubectl fluency, object surgery, node operations, and cluster triage by command | [Read](/docs/kubernetes/) | [Download](/field-manuals/kubernetes.pdf) | [Download](/field-manuals/epub/kubernetes.epub) |
| Kubernetes Security | Who may do what, and what a pod may do: RBAC, service accounts, Pod Security, and NetworkPolicy by command | [Read](/docs/kubernetes_security/) | [Download](/field-manuals/kubernetes_security.pdf) | [Download](/field-manuals/epub/kubernetes_security.epub) |
| Helm | Install, template, diff, roll back, and debug charts and releases | [Read](/docs/helm/) | [Download](/field-manuals/helm.pdf) | [Download](/field-manuals/epub/helm.epub) |
| Istio | Install profiles, sidecar and ambient debugging, mTLS checks, and traffic rules | [Read](/docs/istio/) | [Download](/field-manuals/istio.pdf) | [Download](/field-manuals/epub/istio.epub) |
| etcd | etcdctl fluency, the Kubernetes data store, snapshot recovery, and quorum math under pressure | [Read](/docs/etcd/) | [Download](/field-manuals/etcd.pdf) | [Download](/field-manuals/epub/etcd.epub) |

## Runtime

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Docker | Build, run, inspect, clean, and rescue containers and images from the command line | [Read](/docs/docker/) | [Download](/field-manuals/docker.pdf) | [Download](/field-manuals/epub/docker.epub) |
| Podman | Rootless containers, pods, and Quadlet systemd units, daemonless and offline | [Read](/docs/podman/) | [Download](/field-manuals/podman.pdf) | [Download](/field-manuals/epub/podman.epub) |
| Longhorn | Operate persistent storage and prove that backups restore | [Read](/docs/longhorn/) | [Download](/field-manuals/longhorn.pdf) | [Download](/field-manuals/epub/longhorn.epub) |
| Velero | Back up, restore, migrate, and drill Kubernetes workloads against any S3-compatible store | [Read](/docs/velero/) | [Download](/field-manuals/velero.pdf) | [Download](/field-manuals/epub/velero.epub) |
| containerd | ctr, crictl, and nerdctl on a containerd node: images, namespaces, registries, and ImagePullBackOff from the inside | [Read](/docs/containerd/) | [Download](/field-manuals/containerd.pdf) | [Download](/field-manuals/epub/containerd.epub) |

## Networking

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Networking | Subnetting, DNS, routing, WireGuard, packet capture, and firewall triage | [Read](/docs/networking/) | [Download](/field-manuals/networking.pdf) | [Download](/field-manuals/epub/networking.epub) |
| SSH | OpenSSH keys, config, agent forwarding, jump hosts, tunnels, and the hardening and debugging that keep remote access working | [Read](/docs/ssh/) | [Download](/field-manuals/ssh.pdf) | [Download](/field-manuals/epub/ssh.epub) |
| WireGuard | Keys, wg-quick, AllowedIPs, and persistent keepalive; a hand-built three-node mesh; and a decision table across Tailscale, Headscale, NetBird, Nebula, and ZeroTier | [Read](/docs/wireguard/) | [Download](/field-manuals/wireguard.pdf) | [Download](/field-manuals/epub/wireguard.epub) |
| NetBird | Enroll peers, restrict access, and keep a mesh useful when links fail | [Read](/docs/netbird/) | [Download](/field-manuals/netbird.pdf) | [Download](/field-manuals/epub/netbird.epub) |
| CoreDNS | Corefile anatomy, the plugins that matter, Kubernetes service discovery, forwarding, and debugging a resolver with dig and the log plugin | [Read](/docs/coredns/) | [Download](/field-manuals/coredns.pdf) | [Download](/field-manuals/epub/coredns.epub) |
| nginx | Serve, proxy, cache, and diagnose HTTP with explicit trust boundaries | [Read](/docs/nginx/) | [Download](/field-manuals/nginx.pdf) | [Download](/field-manuals/epub/nginx.epub) |
| HAProxy | Balance traffic, check backends, and drain connections deliberately | [Read](/docs/haproxy/) | [Download](/field-manuals/haproxy.pdf) | [Download](/field-manuals/epub/haproxy.epub) |
| Traefik | Route services, manage certificates, and inspect dynamic configuration | [Read](/docs/traefik/) | [Download](/field-manuals/traefik.pdf) | [Download](/field-manuals/epub/traefik.epub) |
| Cilium | Follow packets, enforce policy, and diagnose broken paths | [Read](/docs/cilium/) | [Download](/field-manuals/cilium.pdf) | [Download](/field-manuals/epub/cilium.epub) |

## Provisioning

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Terraform | Init, plan, apply, state surgery, import, and getting unstuck | [Read](/docs/terraform/) | [Download](/field-manuals/terraform.pdf) | [Download](/field-manuals/epub/terraform.epub) |
| Ansible | Inventory, ad hoc strikes, playbook runs, vault, and the debugging flags that matter | [Read](/docs/ansible/) | [Download](/field-manuals/ansible.pdf) | [Download](/field-manuals/epub/ansible.epub) |
| Harbor | Install, secure, replicate, scan, sign, and repair a private registry | [Read](/docs/harbor/) | [Download](/field-manuals/harbor.pdf) | [Download](/field-manuals/epub/harbor.epub) |
| Zarf | Package, inspect, deploy, and verify airgapped delivery end to end | [Read](/docs/zarf/) | [Download](/field-manuals/zarf.pdf) | [Download](/field-manuals/epub/zarf.epub) |

## Security and Compliance

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Falco | Install, tune, route, and troubleshoot runtime detection on hosts and clusters | [Read](/docs/falco/) | [Download](/field-manuals/falco.pdf) | [Download](/field-manuals/epub/falco.epub) |
| Kyverno | Validate, mutate, generate, and verify images at admission, then prove it with reports | [Read](/docs/kyverno/) | [Download](/field-manuals/kyverno.pdf) | [Download](/field-manuals/epub/kyverno.epub) |
| Trivy | Scan images, code, configuration, and clusters, then gate the pipeline on what you find | [Read](/docs/trivy/) | [Download](/field-manuals/trivy.pdf) | [Download](/field-manuals/epub/trivy.epub) |
| Cosign | Sign, attest, and verify images and files with keys or identities, then enforce it in the cluster | [Read](/docs/cosign/) | [Download](/field-manuals/cosign.pdf) | [Download](/field-manuals/epub/cosign.epub) |
| cert-manager | Issue certificates, rotate trust, and recover failed renewals | [Read](/docs/cert_manager/) | [Download](/field-manuals/cert_manager.pdf) | [Download](/field-manuals/epub/cert_manager.epub) |
| SPIRE | Attest nodes, register workloads, issue and rotate SVIDs, and federate trust domains | [Read](/docs/spire/) | [Download](/field-manuals/spire.pdf) | [Download](/field-manuals/epub/spire.epub) |
| Secrets | Encrypt in git, pull from a store, or inject at runtime, then rotate without an outage | [Read](/docs/secrets/) | [Download](/field-manuals/secrets.pdf) | [Download](/field-manuals/epub/secrets.epub) |
| TLS and Certificates | openssl inspection, private CAs, chains, rotation, and cert-manager triage | [Read](/docs/tls_certificates/) | [Download](/field-manuals/tls_certificates.pdf) | [Download](/field-manuals/epub/tls_certificates.epub) |
| mTLS and X.509 | Issue identities, enforce mutual trust, and rotate certificates without surprises | [Read](/docs/mtls_x509/) | [Download](/field-manuals/mtls_x509.pdf) | [Download](/field-manuals/epub/mtls_x509.epub) |
| Keycloak | Realms, clients, users, OIDC flows, and kcadm.sh administration offline | [Read](/docs/keycloak/) | [Download](/field-manuals/keycloak.pdf) | [Download](/field-manuals/epub/keycloak.epub) |
| Ory | Operate identity, OAuth, access decisions, and recovery as separate services | [Read](/docs/ory/) | [Download](/field-manuals/ory.pdf) | [Download](/field-manuals/epub/ory.epub) |
| oauth2-proxy | The sidecar-auth pattern: provider config, cookies, header trust, nginx and Traefik integration, and redirect-loop debugging | [Read](/docs/oauth2_proxy/) | [Download](/field-manuals/oauth2_proxy.pdf) | [Download](/field-manuals/epub/oauth2_proxy.epub) |
| Linux Hardening | Accounts, SSH, firewall, MAC, audit, updates, and integrity on a container host | [Read](/docs/linux_hardening/) | [Download](/field-manuals/linux_hardening.pdf) | [Download](/field-manuals/epub/linux_hardening.epub) |
| Cryptography | Hashing versus encryption versus signing, symmetric and asymmetric choices, certificates, password storage, randomness, post-quantum, and the openssl command for each | [Read](/docs/cryptography/) | [Download](/field-manuals/cryptography.pdf) | [Download](/field-manuals/epub/cryptography.epub) |

## App Definition and Delivery

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Git | Branch, rebase, bisect, recover, and sign without a network or a safety net | [Read](/docs/git/) | [Download](/field-manuals/git.pdf) | [Download](/field-manuals/epub/git.epub) |
| GitLab | CI pipeline syntax, runners, the API, and repository administration by command | [Read](/docs/gitlab/) | [Download](/field-manuals/gitlab.pdf) | [Download](/field-manuals/epub/gitlab.epub) |
| CI/CD Pipelines | GitHub Actions and Tekton syntax, patterns, caching, secrets, and debugging | [Read](/docs/pipelines/) | [Download](/field-manuals/pipelines.pdf) | [Download](/field-manuals/epub/pipelines.epub) |
| Argo CD | App management, sync windows, rollbacks, and diagnosis with the argocd CLI | [Read](/docs/argocd/) | [Download](/field-manuals/argocd.pdf) | [Download](/field-manuals/epub/argocd.epub) |
| Flux | Bootstrap, reconcile, suspend, trace, and debug GitOps delivery from the CLI | [Read](/docs/flux/) | [Download](/field-manuals/flux.pdf) | [Download](/field-manuals/epub/flux.epub) |

## Cloud Providers

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| AWS | AWS terminology in a nutshell: the mental model, every service you actually meet, the CLI, and the bills that surprise you | [Read](/docs/aws/) | [Download](/field-manuals/aws.pdf) | [Download](/field-manuals/epub/aws.epub) |
| Google Cloud | Google Cloud terminology in a nutshell: the mental model, every service you actually meet, the CLI, and the bills that surprise you | [Read](/docs/gcp/) | [Download](/field-manuals/gcp.pdf) | [Download](/field-manuals/epub/gcp.epub) |
| Azure | Azure terminology in a nutshell: the mental model, every service you actually meet, the CLI, and the bills that surprise you | [Read](/docs/azure/) | [Download](/field-manuals/azure.pdf) | [Download](/field-manuals/epub/azure.epub) |

## Data and Storage

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Databases | The storage landscape as decision tables, then operator-grade PostgreSQL: triage, locks, slow queries, vacuum, replication, backup | [Read](/docs/databases/) | [Download](/field-manuals/databases.pdf) | [Download](/field-manuals/epub/databases.epub) |
| Object Storage | The S3 model, the mc and aws s3 command sets against any S3-compatible store, lifecycle, presigned URLs, and the self-hosted field | [Read](/docs/object_storage/) | [Download](/field-manuals/object_storage.pdf) | [Download](/field-manuals/epub/object_storage.epub) |
| Backup and Recovery | 3-2-1 in plain words, RPO and RTO, restic end to end, pg_dump and WAL archiving, volume snapshots, and testing restores on a schedule | [Read](/docs/backup_recovery/) | [Download](/field-manuals/backup_recovery.pdf) | [Download](/field-manuals/epub/backup_recovery.epub) |
| Moving Data | rsync as the worked example, scp and sftp, bad links, checksums end to end, object stores, air gaps, and big files | [Read](/docs/moving_data/) | [Download](/field-manuals/moving_data.pdf) | [Download](/field-manuals/epub/moving_data.epub) |

## Streaming and Messaging

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Kafka | KRaft setup, topics and partitions, consumer group lag, access control, and the failures that cost the most hours | [Read](/docs/kafka/) | [Download](/field-manuals/kafka.pdf) | [Download](/field-manuals/epub/kafka.epub) |
| NATS | Move messages between sites and prove recovery after disconnection | [Read](/docs/nats/) | [Download](/field-manuals/nats.pdf) | [Download](/field-manuals/epub/nats.epub) |
| MQTT | A minimal authenticated Mosquitto broker, QoS and retained messages, ACLs, bridging, and the failures that cost the most hours | [Read](/docs/mqtt/) | [Download](/field-manuals/mqtt.pdf) | [Download](/field-manuals/epub/mqtt.epub) |
| Zenoh | The put/get/storage model, key expressions, a minimal router with mTLS and access control, and the failures the fabric will not tell you about | [Read](/docs/zenoh/) | [Download](/field-manuals/zenoh.pdf) | [Download](/field-manuals/epub/zenoh.epub) |
| Event-Driven Architecture | Queue, pub/sub, log and key-value models; delivery guarantees; the outbox, CDC, event sourcing and saga patterns; a transport decision table; and running brokers on Kubernetes | [Read](/docs/event_driven/) | [Download](/field-manuals/event_driven.pdf) | [Download](/field-manuals/epub/event_driven.epub) |

## Observability and Analysis

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Observability | PromQL, alert rules, exporters, Loki queries, and the OpenTelemetry Collector | [Read](/docs/observability/) | [Download](/field-manuals/observability.pdf) | [Download](/field-manuals/epub/observability.epub) |
| OpenTelemetry | Instrument services and bound telemetry loss when links fail | [Read](/docs/opentelemetry/) | [Download](/field-manuals/opentelemetry.pdf) | [Download](/field-manuals/epub/opentelemetry.epub) |
| Prometheus | Scrape config, PromQL for operators, rules, Alertmanager routing, federation, remote write, and cardinality discipline | [Read](/docs/prometheus/) | [Download](/field-manuals/prometheus.pdf) | [Download](/field-manuals/epub/prometheus.epub) |
| Grafana | Provisioning as code, the dashboard JSON model, variables, alerting, reverse proxy, and backing-store backup | [Read](/docs/grafana/) | [Download](/field-manuals/grafana.pdf) | [Download](/field-manuals/epub/grafana.epub) |
| Platform Triage | Find the failing layer, preserve evidence, and verify recovery | [Read](/docs/platform_triage/) | [Download](/field-manuals/platform_triage.pdf) | [Download](/field-manuals/epub/platform_triage.epub) |

## General Platform Engineering

| Manual | Covers | Online | PDF | EPUB |
| --- | --- | --- | --- | --- |
| Linux and systemd | Units, journals, disks, processes, users, and host triage on any distribution | [Read](/docs/linux_systemd/) | [Download](/field-manuals/linux_systemd.pdf) | [Download](/field-manuals/epub/linux_systemd.epub) |
| Shell and Coreutils | Bash as the reference shell: pipes, exit codes, find, grep, sed, awk, xargs, and the one-liners you actually type | [Read](/docs/shell_coreutils/) | [Download](/field-manuals/shell_coreutils.pdf) | [Download](/field-manuals/epub/shell_coreutils.epub) |
| tmux | Sessions, windows, panes, copy mode, and the persistence that keeps a remote shell alive through a flaky link | [Read](/docs/tmux/) | [Download](/field-manuals/tmux.pdf) | [Download](/field-manuals/epub/tmux.epub) |
| jq and yq | jq filters from select to group_by, twenty expressions against kubectl output, and yq for surgical YAML edits | [Read](/docs/jq_yq/) | [Download](/field-manuals/jq_yq.pdf) | [Download](/field-manuals/epub/jq_yq.epub) |
| Regex | Syntax, flavor traps, catastrophic backtracking, and worked one-liners for grep, sed, awk, ripgrep, and jq | [Read](/docs/regex/) | [Download](/field-manuals/regex.pdf) | [Download](/field-manuals/epub/regex.epub) |
| Platform Engineering | What a platform is, the product stance, golden paths, layering, day-2 operations, and how to measure a platform | [Read](/docs/platform_engineering/) | [Download](/field-manuals/platform_engineering.pdf) | [Download](/field-manuals/epub/platform_engineering.epub) |
| Open Source Repos | Licenses, DCO, signed releases, SECURITY.md, review discipline, CI gates, and governance for a public repository | [Read](/docs/open_source_repos/) | [Download](/field-manuals/open_source_repos.pdf) | [Download](/field-manuals/epub/open_source_repos.epub) |
| PR Review | Triage a backlog, find work that already landed, test the merged tree, and check blast radius before you approve | [Read](/docs/pr_review/) | [Download](/field-manuals/pr_review.pdf) | [Download](/field-manuals/epub/pr_review.epub) |
| Testing | The pyramid, test doubles, table-driven tests, coverage as a signal, infrastructure testing, CI gating, and flaky test triage | [Read](/docs/testing/) | [Download](/field-manuals/testing.pdf) | [Download](/field-manuals/epub/testing.epub) |
| Software Teams | Agile and XP stripped of ceremony: what each practice buys, Scrum versus Kanban, trunk versus branches, the DORA four, and the anti-patterns that eat a team alive | [Read](/docs/software_teams/) | [Download](/field-manuals/software_teams.pdf) | [Download](/field-manuals/epub/software_teams.epub) |
| LLMs and Agents | How a language model actually works, choosing one by evaluation instead of vibes, MCP and tool use, and running agents safely: least privilege, injection, and when it breaks | [Read](/docs/llms_agents/) | [Download](/field-manuals/llms_agents.pdf) | [Download](/field-manuals/epub/llms_agents.epub) |
| CNCF Landscape | Every graduated and must-know incubating CNCF project, grouped by area, with what it replaces and the one gotcha that bites | [Read](/docs/cncf_landscape/) | [Download](/field-manuals/cncf_landscape.pdf) | [Download](/field-manuals/epub/cncf_landscape.epub) |

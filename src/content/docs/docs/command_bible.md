---
title: "Command Bible Field Manual"
description: "The everyday commands from every manual in the library, one line each under a label that says what it does, grouped by shelf and tool."
sidebar:
  label: "Command Bible"
  order: 131
---

Download the [Command Bible PDF](/field-manuals/command_bible.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#command-bible-field-manual).

## About This Manual

This manual is the library with the prose taken out: 4,719 everyday commands from 133 manuals, each under a short label that says what it does. It is for the moment you know what you need to do and want the exact command, whether that is pinging a host, following a pod's logs or undoing a commit. It leaves out the why, the setup and the rare cases; each tool's section links its full manual, which explains every command here and covers the rest. On the site the book is split into 5 volumes, so that each page stays small enough for a phone. The PDF and the EPUB above hold all of them.

Every command is taken from its tool's manual, which names the version it was written against and the date it was checked against the official documentation. This collection matches the library's edition 1.14.0, verified against those manuals on 2026-12-20. You need a shell; [the Shell and Coreutils manual](/docs/shell_coreutils/) covers one.

## What Each Entry Gives You

The book runs shelf, then tool, then topic. Shelves follow the library's order. Inside each tool the commands sit under topics, such as Contexts and Namespaces or Troubleshooting, and the topics run in the order you use the tool: install or connect, inspect, change, clean up, then troubleshoot. Each entry is a label that says what the command does, then the command underneath. For example:

**Ping a Host**

```console
$ ping -c 4 10.0.0.1
```

Read the commands with these conventions:

- `$ ` is the prompt. Type what follows it.
- Words in angle brackets, such as `<pod>` or `<namespace>`, are placeholders. Replace the brackets and the word with your own value.
- Commands that need root start with `sudo`.
- A warning line comes before every command that deletes or overwrites something. Read it before you run the command.
- Example names such as `example.com`, `registry.example.test` and `10.0.0.1` stand in for your own hosts and addresses.

## The Volumes

Each volume holds whole shelves of the library. Pick the volume by the kind of work you are doing, or find the tool in the list after the table.

| Volume | Shelves | Commands | Offline |
| --- | --- | --- | --- |
| [Volume 1: Clusters, Containers and Networks](/docs/command_bible_volume_1/) | Start Here; Orchestration and Management; Runtime; Networking | 1,293 | [PDF](/field-manuals/command_bible_volume_1.pdf), [EPUB](/field-manuals/epub/command_bible_volume_1.epub) |
| [Volume 2: Machines, Provisioning and Identity](/docs/command_bible_volume_2/) | Hardware; Provisioning; Identity and Access | 998 | [PDF](/field-manuals/command_bible_volume_2.pdf), [EPUB](/field-manuals/epub/command_bible_volume_2.epub) |
| [Volume 3: Security, Delivery and Cloud](/docs/command_bible_volume_3/) | Policy and Scanning; App Definition and Delivery; Cloud Providers | 1,007 | [PDF](/field-manuals/command_bible_volume_3.pdf), [EPUB](/field-manuals/epub/command_bible_volume_3.epub) |
| [Volume 4: Data, Messaging and Observability](/docs/command_bible_volume_4/) | Data and Storage; Streaming and Messaging; Observability and Analysis | 350 | [PDF](/field-manuals/command_bible_volume_4.pdf), [EPUB](/field-manuals/epub/command_bible_volume_4.epub) |
| [Volume 5: Languages, the Shell and Practice](/docs/command_bible_volume_5/) | Languages and Scripting; Linux and the Shell; Engineering Practice; AI and Agents | 1,071 | [PDF](/field-manuals/command_bible_volume_5.pdf), [EPUB](/field-manuals/epub/command_bible_volume_5.epub) |

### Find a Tool

Every tool in the book, by volume and shelf. Each name opens that tool's commands.

**Volume 1: Clusters, Containers and Networks**

- Start Here: [Platform Engineering](/docs/command_bible_volume_1/#platform-engineering), [Do You Need Kubernetes?](/docs/command_bible_volume_1/#do-you-need-kubernetes), [ADRs and Design Docs](/docs/command_bible_volume_1/#adrs-and-design-docs), [PFM CLI](/docs/command_bible_volume_1/#pfm-cli)
- Orchestration and Management: [Kubernetes](/docs/command_bible_volume_1/#kubernetes), [Kubernetes Security](/docs/command_bible_volume_1/#kubernetes-security), [Multi-Tenancy](/docs/command_bible_volume_1/#multi-tenancy), [Helm](/docs/command_bible_volume_1/#helm), [Istio](/docs/command_bible_volume_1/#istio), [etcd](/docs/command_bible_volume_1/#etcd), [Linkerd](/docs/command_bible_volume_1/#linkerd), [KEDA](/docs/command_bible_volume_1/#keda), [Cluster Autoscaling](/docs/command_bible_volume_1/#cluster-autoscaling), [KubeVirt](/docs/command_bible_volume_1/#kubevirt)
- Runtime: [Docker](/docs/command_bible_volume_1/#docker), [Podman](/docs/command_bible_volume_1/#podman), [Longhorn](/docs/command_bible_volume_1/#longhorn), [Velero](/docs/command_bible_volume_1/#velero), [containerd](/docs/command_bible_volume_1/#containerd), [CRI-O](/docs/command_bible_volume_1/#cri-o), [Rook](/docs/command_bible_volume_1/#rook)
- Networking: [Networking](/docs/command_bible_volume_1/#networking-1), [How DNS Works](/docs/command_bible_volume_1/#how-dns-works), [Unreliable Networks](/docs/command_bible_volume_1/#unreliable-networks), [SSH](/docs/command_bible_volume_1/#ssh), [WireGuard](/docs/command_bible_volume_1/#wireguard), [NetBird](/docs/command_bible_volume_1/#netbird), [CoreDNS](/docs/command_bible_volume_1/#coredns), [nginx](/docs/command_bible_volume_1/#nginx), [HAProxy](/docs/command_bible_volume_1/#haproxy), [Traefik](/docs/command_bible_volume_1/#traefik), [Caddy](/docs/command_bible_volume_1/#caddy), [Cilium](/docs/command_bible_volume_1/#cilium), [Multus and SR-IOV](/docs/command_bible_volume_1/#multus-and-sr-iov), [Envoy](/docs/command_bible_volume_1/#envoy), [gRPC](/docs/command_bible_volume_1/#grpc)

**Volume 2: Machines, Provisioning and Identity**

- Hardware: [Edge Hardware](/docs/command_bible_volume_2/#edge-hardware), [Servers and Out-of-Band](/docs/command_bible_volume_2/#servers-and-out-of-band), [Network Switches](/docs/command_bible_volume_2/#network-switches), [Power](/docs/command_bible_volume_2/#power), [Capacity Math](/docs/command_bible_volume_2/#capacity-math)
- Provisioning: [Choosing Your Automation Layer](/docs/command_bible_volume_2/#choosing-your-automation-layer), [Bare Metal and Hypervisors](/docs/command_bible_volume_2/#bare-metal-and-hypervisors), [Terraform](/docs/command_bible_volume_2/#terraform), [Ansible](/docs/command_bible_volume_2/#ansible), [Harbor](/docs/command_bible_volume_2/#harbor), [Zarf](/docs/command_bible_volume_2/#zarf), [Pulumi](/docs/command_bible_volume_2/#pulumi), [Crossplane](/docs/command_bible_volume_2/#crossplane), [Cluster API](/docs/command_bible_volume_2/#cluster-api), [UDS](/docs/command_bible_volume_2/#uds)
- Identity and Access: [Keycloak](/docs/command_bible_volume_2/#keycloak), [Ory](/docs/command_bible_volume_2/#ory), [oauth2-proxy](/docs/command_bible_volume_2/#oauth2-proxy), [SPIRE](/docs/command_bible_volume_2/#spire), [cert-manager](/docs/command_bible_volume_2/#cert-manager), [TLS and Certificates](/docs/command_bible_volume_2/#tls-and-certificates), [mTLS and X.509](/docs/command_bible_volume_2/#mtls-and-x509), [Secrets](/docs/command_bible_volume_2/#secrets), [Cryptography](/docs/command_bible_volume_2/#cryptography)

**Volume 3: Security, Delivery and Cloud**

- Policy and Scanning: [Kyverno](/docs/command_bible_volume_3/#kyverno), [Falco](/docs/command_bible_volume_3/#falco), [Trivy](/docs/command_bible_volume_3/#trivy), [Cosign](/docs/command_bible_volume_3/#cosign), [Linux Hardening](/docs/command_bible_volume_3/#linux-hardening), [OPA](/docs/command_bible_volume_3/#opa), [Kubescape](/docs/command_bible_volume_3/#kubescape), [Pepr](/docs/command_bible_volume_3/#pepr), [Compliance](/docs/command_bible_volume_3/#compliance), [STIGs in Practice](/docs/command_bible_volume_3/#stigs-in-practice), [Lula](/docs/command_bible_volume_3/#lula), [Container Security](/docs/command_bible_volume_3/#container-security), [Node and VM Hardening](/docs/command_bible_volume_3/#node-and-vm-hardening)
- App Definition and Delivery: [Git](/docs/command_bible_volume_3/#git), [GitLab](/docs/command_bible_volume_3/#gitlab), [CI/CD Pipelines](/docs/command_bible_volume_3/#cicd-pipelines), [Delivery Discipline](/docs/command_bible_volume_3/#delivery-discipline), [Golden Path to Production](/docs/command_bible_volume_3/#golden-path-to-production), [Argo CD](/docs/command_bible_volume_3/#argo-cd), [Flux](/docs/command_bible_volume_3/#flux), [Backstage](/docs/command_bible_volume_3/#backstage), [Knative](/docs/command_bible_volume_3/#knative), [Dapr](/docs/command_bible_volume_3/#dapr), [Carvel](/docs/command_bible_volume_3/#carvel)
- Cloud Providers: [AWS](/docs/command_bible_volume_3/#aws), [AWS CLI](/docs/command_bible_volume_3/#aws-cli), [Google Cloud](/docs/command_bible_volume_3/#google-cloud), [Google Cloud CLI](/docs/command_bible_volume_3/#google-cloud-cli), [Azure](/docs/command_bible_volume_3/#azure), [Azure CLI](/docs/command_bible_volume_3/#azure-cli)

**Volume 4: Data, Messaging and Observability**

- Data and Storage: [Databases](/docs/command_bible_volume_4/#databases), [Object Storage](/docs/command_bible_volume_4/#object-storage), [Backup and Recovery](/docs/command_bible_volume_4/#backup-and-recovery), [Moving Data](/docs/command_bible_volume_4/#moving-data), [Vitess](/docs/command_bible_volume_4/#vitess)
- Streaming and Messaging: [Kafka](/docs/command_bible_volume_4/#kafka), [NATS](/docs/command_bible_volume_4/#nats), [MQTT](/docs/command_bible_volume_4/#mqtt), [Zenoh](/docs/command_bible_volume_4/#zenoh), [Event-Driven Architecture](/docs/command_bible_volume_4/#event-driven-architecture), [CloudEvents](/docs/command_bible_volume_4/#cloudevents), [Aster](/docs/command_bible_volume_4/#aster)
- Observability and Analysis: [Observability](/docs/command_bible_volume_4/#observability), [OpenTelemetry](/docs/command_bible_volume_4/#opentelemetry), [Prometheus](/docs/command_bible_volume_4/#prometheus), [Grafana](/docs/command_bible_volume_4/#grafana), [Platform Triage](/docs/command_bible_volume_4/#platform-triage), [Incidents and Postmortems](/docs/command_bible_volume_4/#incidents-and-postmortems), [Site Reliability Engineering](/docs/command_bible_volume_4/#site-reliability-engineering), [Jaeger](/docs/command_bible_volume_4/#jaeger), [Tracing at the Edge](/docs/command_bible_volume_4/#tracing-at-the-edge), [Fluent Bit](/docs/command_bible_volume_4/#fluent-bit)

**Volume 5: Languages, the Shell and Practice**

- Languages and Scripting: [Bash](/docs/command_bible_volume_5/#bash), [Python](/docs/command_bible_volume_5/#python), [Go](/docs/command_bible_volume_5/#go), [Rust](/docs/command_bible_volume_5/#rust), [Perl](/docs/command_bible_volume_5/#perl), [YAML](/docs/command_bible_volume_5/#yaml), [Regex](/docs/command_bible_volume_5/#regex), [jq and yq](/docs/command_bible_volume_5/#jq-and-yq)
- Linux and the Shell: [Linux and systemd](/docs/command_bible_volume_5/#linux-and-systemd), [Shell and Coreutils](/docs/command_bible_volume_5/#shell-and-coreutils), [tmux](/docs/command_bible_volume_5/#tmux)
- Engineering Practice: [PR Review](/docs/command_bible_volume_5/#pr-review), [Executable Standards](/docs/command_bible_volume_5/#executable-standards), [Testing](/docs/command_bible_volume_5/#testing), [Software Teams](/docs/command_bible_volume_5/#software-teams), [Open Source Repos](/docs/command_bible_volume_5/#open-source-repos), [CNCF Landscape](/docs/command_bible_volume_5/#cncf-landscape)
- AI and Agents: [LLMs and Agents](/docs/command_bible_volume_5/#llms-and-agents), [Generative AI on Kubernetes](/docs/command_bible_volume_5/#generative-ai-on-kubernetes), [MCP Agents](/docs/command_bible_volume_5/#mcp-agents), [Harnesses, Graphs, and Loops](/docs/command_bible_volume_5/#harnesses-graphs-and-loops)

## When It Breaks

When something fails, start with these commands, chosen by symptom. Each one also appears in its tool's volume, and its manual explains how to read the result.

### A Host or Service Cannot Be Reached

Climb the connectivity ladder: the gateway, the route, the port, then the protocol. The first test that fails names the broken layer.

**Ping the Gateway**

```console
$ ping -c 4 10.0.0.1
```

**Show the Route to an Address**

```console
$ ip route get 10.20.30.40
```

**Test if a TCP Port Is Open**

```console
$ nc -zv 10.0.0.5 443
```

**Test an HTTPS Endpoint with curl**

```console
$ curl -v --connect-timeout 3 -o /dev/null https://portal.example.org/
```

### A Name Does Not Resolve

Check which resolver the host uses, then ask a DNS server directly, then ask the way applications do.

**Show DNS Resolver Status**

```console
$ resolvectl status
```

**Look Up an Address with dig**

```console
$ dig +short @10.0.0.53 portal.example.org
```

**Resolve a Host via the System Resolver**

```console
$ getent hosts portal.example.org
```

### A Pod Will Not Start or Keeps Restarting

The events say why the pod is stuck; the previous container's log says why it crashed.

**Describe a Pod's Scheduling and Events**

```console
$ kubectl -n <namespace> describe pod <pod>
```

**Read a Crashed Container's Previous Log**

```console
$ kubectl -n <namespace> logs <pod> -c <container> --previous --tail=100
```

**List Recent Events in a Namespace**

```console
$ kubectl events -n <namespace>
```

### A Service on a Linux Host Is Down

Find the failed unit, read its status, then read its log.

**List Failed systemd Units**

```console
$ systemctl --failed --no-pager
```

**Check a Unit's Status**

```console
$ systemctl status <unit>
```

**Follow a Unit's Logs**

```console
$ journalctl -u <unit> -n 100 -f
```

### A Disk Is Full

Find the full filesystem, then the directory that filled it.

**Check Disk Space Usage**

```console
$ df -h
```

**Find What Is Using Disk Space**

```console
$ sudo du -xh -d1 /var | sort -h
```

### A Certificate Is Rejected

See what the server sends, check the dates, then check the chain.

**Show the Full Chain a Server Sends**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

**Print a Certificate's Expiry Date**

```console
$ openssl x509 -in <cert.pem> -noout -enddate
```

**Verify a Certificate with an Intermediate**

```console
$ openssl verify -CAfile <ca.pem> -untrusted <intermediate.pem> <cert.pem>
```

### You Are Not Sure Which Cluster You Are On

Check before any change. Most cluster accidents start in the wrong context.

**Check the Current kubectl Context**

```console
$ kubectl config current-context
```

**Show the Active Cluster and User**

```console
$ kubectl config view --minify
```

## Quick Reference

The commands most engineers type every day, from the volumes:

| Task | Command | Manual |
| --- | --- | --- |
| List pods in all namespaces | `kubectl get pods -A` | [Kubernetes](/docs/kubernetes/) |
| Follow a pod's logs | `kubectl logs <pod> -f --tail=100` | [Kubernetes](/docs/kubernetes/) |
| Open a shell in a container | `kubectl exec -it <pod> -- sh` | [Kubernetes](/docs/kubernetes/) |
| Apply a manifest | `kubectl apply -f <file.yaml>` | [Kubernetes](/docs/kubernetes/) |
| Roll back a Deployment | `kubectl rollout undo deployment/<name>` | [Kubernetes](/docs/kubernetes/) |
| List releases in all namespaces | `helm list -A` | [Helm](/docs/helm/) |
| List running containers | `docker ps` | [Docker](/docs/docker/) |
| Show status with branch info | `git status -sb` | [Git](/docs/git/) |
| Push a new branch and set upstream | `git push -u origin <branch>` | [Git](/docs/git/) |
| Connect to a server | `ssh <user>@<host>` | [SSH](/docs/ssh/) |
| Test if a TCP port is open | `nc -zv 10.0.0.5 443` | [Networking](/docs/networking/) |
| List listening sockets with process names | `sudo ss -ltnp` | [Networking](/docs/networking/) |
| Follow a unit's logs | `journalctl -u <unit> -n 100 -f` | [Linux and systemd](/docs/linux_systemd/) |
| Check disk space usage | `df -h` | [Linux and systemd](/docs/linux_systemd/) |
| Print a certificate's expiry date | `openssl x509 -in <cert.pem> -noout -enddate` | [TLS and Certificates](/docs/tls_certificates/) |
| Read a value from YAML | `yq '.spec.replicas' <file>` | [jq and yq](/docs/jq_yq/) |

## Sources

Each tool's manual lists the sources for its own commands. These are the official references for the tools that fill most of this book:

- [Kubernetes: kubectl reference](https://kubernetes.io/docs/reference/kubectl/): kubectl commands and flags.
- [Git reference manual](https://git-scm.com/docs): git commands and options.
- [Docker CLI reference](https://docs.docker.com/reference/cli/docker/): docker commands.
- [Helm commands](https://helm.sh/docs/helm/): helm commands and flags.
- [The Linux man-pages project](https://man7.org/linux/man-pages/): ip, ss, ping and the other Linux networking and process tools.
- [systemd manual pages](https://www.freedesktop.org/software/systemd/man/latest/): systemctl, journalctl and resolvectl.
- [OpenSSL command documentation](https://docs.openssl.org/master/man1/): openssl x509, req, verify and s_client.
- [GNU Coreutils manual](https://www.gnu.org/software/coreutils/manual/): the core shell utilities.

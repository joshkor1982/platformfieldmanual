---
title: "CRI-O Field Manual"
description: "Install and configure CRI-O as a kubeadm node's container runtime, read it with crictl, manage images and registry mirrors, and align upgrades with the Kubernetes minor version."
sidebar:
  label: "CRI-O"
  order: 15
---

Download the [CRI-O PDF](/field-manuals/cri_o.pdf) for offline use, the [EPUB](/field-manuals/epub/cri_o.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cri-o-field-manual).

## About This Manual

This manual covers CRI-O as you meet it on a Kubernetes node: installing and configuring it for a kubeadm-built cluster, reading its state with `crictl`, managing images and registry mirrors, running sandboxed workloads under an alternate runtime, upgrading it in step with Kubernetes, and the failures you hit most. It leaves out building CRI-O from source and the internals of the OCI (Open Container Initiative) runtime specification itself. It assumes you know what a container image and a container runtime are; the [Docker Field Manual](/docs/docker/) and the [containerd Field Manual](/docs/containerd/) cover that ground and the client tools, `ctr` and `nerdctl`, that play a similar role there. You need a Linux host with `sudo`, and [the Kubernetes Field Manual](/docs/kubernetes/) for the cluster-side half of every failure in this manual.

It was written against **CRI-O 1.37.5** (released 2026-12-01) and **cri-tools 1.37.0** (the `crictl` client, released 2026-09-01), both aligned with **Kubernetes v1.37**, the version [the Kubernetes Field Manual](/docs/kubernetes/) is written against. Every command, configuration key, and default was checked against the official CRI-O documentation, the `crio.conf` reference, and kubernetes.io on 2026-12-12. CRI-O is a Cloud Native Computing Foundation (CNCF) project at the **Graduated** maturity level, a status it reached on 2023-07-19 and this manual verified on cncf.io on the same 2026-12-12 check date.

## What It Is

Kubernetes does not run containers itself. The **kubelet**, the agent on every node, delegates that work to a **container runtime** through the **CRI** (Container Runtime Interface), a gRPC API Kubernetes defines so any runtime that implements it can plug in; [the gRPC Field Manual](/docs/grpc/) covers that protocol in general. CRI-O is a container runtime built to implement exactly that interface and nothing more: it has no general-purpose client API, no built-in command to run a standalone container the way `docker run` does, and no features Kubernetes does not ask for through the CRI.

That narrow scope is the whole design. containerd, covered in [its own manual](/docs/containerd/), also implements the CRI, but it grew out of a general-purpose daemon with its own native API that Docker Engine and standalone tools such as `nerdctl` use directly. CRI-O has no equivalent native API; the kubelet's CRI calls are the only way anything drives it. In exchange, CRI-O's release cycle tracks Kubernetes directly: a CRI-O minor version exists for, and is tested against, the matching Kubernetes minor version, so a v1.37 cluster runs CRI-O 1.37.x, not some independently numbered CRI-O release.

A CRI-O installation has a few parts you meet in every diagnosis:

| Part | What It Does |
| --- | --- |
| `crio` | The daemon (`crio.service` under systemd) that receives CRI calls from the kubelet over a Unix socket, `/var/run/crio/crio.sock`. |
| `conmon` | A small monitor process CRI-O starts per container, to hold its standard streams and report its exit status back to CRI-O without CRI-O staying attached. |
| An OCI runtime | The low-level process that actually creates containers from an OCI bundle, most often `crun` or `runc`. CRI-O calls out to one of these for every container. |
| `crictl` | A command-line client, from the separate `cri-tools` project, that speaks CRI directly, for reading and debugging state the kubelet itself manages. |

Every pod the kubelet creates starts as a **pod sandbox**: an infrastructure container, running a minimal **pause image**, that holds the network namespace every container in the pod shares. CRI-O creates the sandbox first and the pod's real containers inside it, which is why a pulled pause image and a working CNI (Container Network Interface) plugin are prerequisites for any pod to leave `ContainerCreating`, not an optional extra.

## Deploy CRI-O

Of the three deployment methods this series covers, none applies in the ordinary sense. Helm installs a Kubernetes API object into a running cluster; Docker Compose runs containers on a host that already has a container engine. CRI-O is neither: it is the container runtime a node needs before it can join a cluster at all, installed as an operating system package and run as a systemd service, the same layer [containerd](/docs/containerd/) and [Docker Engine](/docs/docker/) occupy on other nodes. "Deploying" CRI-O means installing and configuring it on a node, in step with the Kubernetes version that node will run.

### Prepare the Node

CRI-O needs the same IPv4 forwarding kubeadm requires of any node. Write the sysctl setting kubernetes.io's own container runtime guide specifies:

```console
$ cat <<EOF | sudo tee /etc/sysctl.d/k8s.conf
net.ipv4.ip_forward = 1
EOF
```

Apply it without a reboot:

```console
$ sudo sysctl --system
```

Current kubeadm guidance no longer lists loading `br_netfilter` or setting `net.bridge.bridge-nf-call-iptables` as a general prerequisite; your CNI plugin's own documentation states if it needs either one. CRI-O's `overlay` storage driver (the default) needs the kernel's `overlay` module, which ships loaded on most distributions; confirm it with `lsmod | grep overlay` if image pulls fail oddly later.

### Install CRI-O From the Project's Package Repository

CRI-O's packages moved off the shared `pkgs.k8s.io` CDN to their own repository on the openSUSE Build Service, named after the Kubernetes minor version they match. Set that version first:

```console
$ export CRIO_VERSION=v1.37
```

On a Debian or Ubuntu host, fetch the repository's signing key and dearmor it into the keyring apt expects:

```console
$ curl -fsSL https://download.opensuse.org/repositories/isv:/cri-o:/stable:/$CRIO_VERSION/deb/Release.key | sudo gpg --batch --yes --dearmor -o /etc/apt/keyrings/cri-o-apt-keyring.gpg
```

Add the repository, referencing that keyring:

```console
$ echo "deb [signed-by=/etc/apt/keyrings/cri-o-apt-keyring.gpg] https://download.opensuse.org/repositories/isv:/cri-o:/stable:/$CRIO_VERSION/deb/ /" | sudo tee /etc/apt/sources.list.d/cri-o.list
```

Refresh the package index now that the new repository is configured:

```console
$ sudo apt-get update
```

Install CRI-O alongside the matching kubelet, kubeadm, and kubectl packages, from [the Kubernetes Field Manual's](/docs/kubernetes/) own `pkgs.k8s.io` repository setup:

```console
$ sudo apt-get install -y cri-o kubelet kubeadm kubectl
```

On a Fedora or RHEL-family host, the same version variable selects an `.repo` file pointed at the RPM path instead:

```console
$ cat <<EOF | sudo tee /etc/yum.repos.d/cri-o.repo
[cri-o]
name=CRI-O
baseurl=https://download.opensuse.org/repositories/isv:/cri-o:/stable:/$CRIO_VERSION/rpm/
enabled=1
gpgcheck=1
gpgkey=https://download.opensuse.org/repositories/isv:/cri-o:/stable:/$CRIO_VERSION/rpm/repodata/repomd.xml.key
EOF
```

Then install:

```console
$ sudo dnf install -y cri-o kubelet kubeadm kubectl
```

Enable and start the service:

```console
$ sudo systemctl enable --now crio
```

Confirm it is active and read its version:

```console
$ sudo crio --version
```

### Point kubeadm and kubelet at CRI-O

A node can have more than one container runtime's packages installed at once, so both kubeadm and the kubelet need to be told explicitly which socket to use; neither guesses correctly when more than one is present. CRI-O's socket path is fixed:

```text
unix:///var/run/crio/crio.sock
```

Pass it to `kubeadm init` on a new control plane node:

```console
$ sudo kubeadm init --pod-network-cidr=<cidr> --cri-socket=unix:///var/run/crio/crio.sock
```

Pass the same flag to `kubeadm join` on every other node. In a kubeadm configuration file instead of flags, the equivalent key is `nodeRegistration.criSocket`, set to the same URI.

### Verify Pods Run Under CRI-O

Confirm the node reports CRI-O as its runtime:

```console
$ kubectl get nodes -o wide
```

The `CONTAINER-RUNTIME` column reads something like `cri-o://1.37.5`. Start a pod and read it back through `crictl`, pointed at the CRI-O socket:

```console
$ sudo crictl --runtime-endpoint unix:///var/run/crio/crio.sock pods
```

Recent `crictl` releases do not fall back to a guessed socket when more than one runtime's socket exists on the host, so set the endpoint explicitly every time, or write it once to `/etc/crictl.yaml`:

```yaml
runtime-endpoint: unix:///var/run/crio/crio.sock
```

With that file in place, drop the `--runtime-endpoint` flag from every `crictl` command in the rest of this manual.

## Configure the Runtime

CRI-O reads `/etc/crio/crio.conf`, plus any files under `/etc/crio/crio.conf.d/`, which override the main file and let you ship node-specific settings without editing a package-managed file. Settings a platform engineer actually changes live in a handful of sections.

The cgroup manager must match the kubelet's. Both default to `systemd` on current releases, and both must agree, or the kubelet and CRI-O account for a container's resource usage under two different cgroup hierarchies:

```ini
[crio.runtime]
cgroup_manager = "systemd"
```

The pause image is pulled once per node and held for every pod sandbox; pin it explicitly so a registry outage does not pick a different tag than the one you tested:

```ini
[crio.image]
pause_image = "registry.k8s.io/pause:3.10.2"
```

The default OCI runtime on current CRI-O releases is `crun`, a smaller runtime than the historically more common `runc`; both are OCI-conformant and CRI-O can run either, including both at once under different [RuntimeClasses](#runtime-classes-and-sandboxed-workloads):

```ini
[crio.runtime]
default_runtime = "crun"
```

Validate a configuration file before restarting the service on it:

```console
$ sudo crio config --default > /tmp/crio.conf.check
```

Reload after any change:

```console
$ sudo systemctl restart crio
```

Restarting CRI-O does not stop already-running containers; the kubelet and CRI-O reattach to them. A change that affects already-created sandboxes, such as the cgroup manager, only takes effect for pods created after the restart, so a mismatch introduced this way survives until those pods are replaced.

## Inspect Containers and Pods With crictl

`crictl` reads exactly what the kubelet sees, which makes it the right tool when `kubectl` shows a pod as broken and you need to know what the node itself believes.

List pod sandboxes on the node:

```console
$ sudo crictl pods
```

List containers, including ones that exited:

```console
$ sudo crictl ps -a
```

Read one container's logs directly from the node, bypassing the API server:

```console
$ sudo crictl logs <container-id>
```

Inspect a container's full CRI-reported state, including its exit code and the image it ran:

```console
$ sudo crictl inspect <container-id>
```

Inspect the pod sandbox itself, including its network namespace:

```console
$ sudo crictl inspectp <pod-id>
```

Check the node's resource view the same way `kubectl describe node` does, from CRI-O's side:

```console
$ sudo crictl info
```

A container that `crictl ps` shows as `Exited` with a nonzero code failed inside the sandbox, independent of anything the Kubernetes control plane decided; read its logs and exit code before assuming a scheduling or networking problem.

## Manage Images and Registry Mirrors

CRI-O pulls images through the same `containers/image` library [Podman](/docs/podman/) uses, so registry configuration lives in the same place: `/etc/containers/registries.conf`, shared across every CRI-O and Podman tool on the host.

Pull an image manually, the same way CRI-O pulls one for a pod:

```console
$ sudo crictl pull <image>
```

List images already cached on the node:

```console
$ sudo crictl images
```

For a disconnected or air-gapped site, add a mirror registry so an image reference pointing at a public registry resolves to a local one instead:

```toml
[[registry]]
location = "docker.io"
[[registry.mirror]]
location = "registry.example.test"
```

A mirror configured this way is tried first and falls back to the original location unless you also set `insecure = true` or block the fallback explicitly; pin the pause image and every workload image to a digest or a tag you mirrored, then prove a cold pull of each one succeeds with the external network disconnected before trusting the mirror. A successful pull while the host still has a cached layer from an earlier, connected pull does not prove the same thing.

## Monitor and Log CRI-O

CRI-O's own health and the kubelet's view of a pod are different signals, and an observability stack needs the first one explicitly turned on; it is off by default.

Enable a Prometheus-compatible metrics endpoint in `crio.conf`:

```ini
[crio.metrics]
enable_metrics = true
metrics_port = 9090
metrics_host = "127.0.0.1"
```

Metrics default to binding loopback only; change `metrics_host` deliberately if [Prometheus](/docs/prometheus/) scrapes this node from elsewhere, and keep that change inside your cluster's own network rather than exposing it further than the control plane that scrapes it. Restart the service and confirm the endpoint answers:

```console
$ curl -s http://127.0.0.1:9090/metrics | head
```

`log_level` controls how much CRI-O itself logs, independent of the container logs the kubelet already collects from each pod; it accepts `fatal`, `panic`, `error`, `warn`, `info` (the default), `debug`, and `trace`, and CRI-O reloads it live from a SIGHUP without a full restart. Raise it only while chasing a specific problem; `debug` and `trace` are noisy enough to crowd out everything else in the log.

By default CRI-O writes its own daemon log through the standard systemd journal path and keeps per-container logs under `/var/log/crio/pods`; set `log_to_journald = true` explicitly in `crio.conf` if your node's logging pipeline expects every component's logs in the journal rather than split across a log directory and the journal. Container stdout and stderr, the logs `crictl logs` and `kubectl logs` both read, live separately from CRI-O's own daemon log and are rotated by the kubelet, not by CRI-O.

## Runtime Classes and Sandboxed Workloads

CRI-O can run more than one OCI runtime at once, selected per pod with a Kubernetes `RuntimeClass` object rather than a node-wide setting. This is how a cluster runs most workloads under the default runtime while isolating a specific workload, such as one that runs less trusted code, under a runtime with stronger isolation, for example Kata Containers, which runs each pod in its own lightweight virtual machine instead of sharing the host kernel.

Declare an additional runtime in `crio.conf`, naming it so a RuntimeClass can select it:

```ini
[crio.runtime.runtimes.kata]
runtime_path = "/usr/bin/kata-runtime"
runtime_type = "vm"
```

Create the matching `RuntimeClass`:

```yaml
apiVersion: node.k8s.io/v1
kind: RuntimeClass
metadata:
  name: kata
handler: kata
```

Set `spec.runtimeClassName: kata` on any pod that needs that isolation. A pod with no `runtimeClassName` uses `default_runtime` from `crio.conf`. Installing and operating Kata Containers itself is outside this manual; treat it as a separate dependency with its own version to track against CRI-O and Kubernetes.

## Upgrade CRI-O With the Cluster

Because CRI-O's minor version is tied to Kubernetes', upgrading the cluster by one minor version means upgrading CRI-O by one minor version on every node, not independently choosing a newer CRI-O release on its own schedule. Treat it as part of the same change, not a separate one.

Drain the node first, so running pods move elsewhere before you touch its runtime:

```console
$ kubectl drain <node> --ignore-daemonsets
```

Point the node's package manager at the new `CRIO_VERSION` repository, as in [Install CRI-O From the Project's Package Repository](#install-cri-o-from-the-projects-package-repository), then refresh the package index:

```console
$ sudo apt-get update
```

Upgrade the package, which restarts the service automatically:

```console
$ sudo apt-get install -y cri-o
```

Confirm the version:

```console
$ sudo crio --version
```

Confirm the service came back healthy before uncordoning:

```console
$ sudo systemctl status crio
```

Uncordon the node and confirm pods schedule back onto it:

```console
$ kubectl uncordon <node>
```

Upgrade one node at a time in a cluster with more than one, and confirm workloads tolerate losing that node's capacity before draining the next. A patch release within the same minor version (1.37.4 to 1.37.5, for example) does not need this drain and cordon dance on most clusters, but test that assumption against your own workloads before skipping it in production.

## Install on a Disconnected Node

A node with no internet access cannot reach `download.opensuse.org` any more than it can reach a public image registry, so an air-gapped build needs the CRI-O, `cri-tools`, kubelet, kubeadm, and kubectl packages staged locally before you run the install commands above. Download each `.deb` or `.rpm` for the pinned `CRIO_VERSION` on a connected machine, and mirror them into a local repository your node's package manager can reach instead of pointing at the public URL. [The Zarf Field Manual](/docs/zarf/) covers packaging a whole set of dependencies, including OS packages and container images, for a site with no outbound connection at all.

Once the packages are staged, the install and configuration steps earlier in this manual are unchanged; only the repository URL in the `apt` or `dnf` source file points at your local mirror instead of `download.opensuse.org`. Pull and mirror the pause image the same way [Manage Images and Registry Mirrors](#manage-images-and-registry-mirrors) describes, and prove a cold node join with the external network disconnected before trusting the mirror for a real site.

## Choosing CRI-O

CRI-O and [containerd](/docs/containerd/) both implement the CRI and both run on bare Linux nodes; the real difference is scope, not features Kubernetes itself needs. containerd exposes a native API beyond the CRI, which is why Docker Engine and tools such as `nerdctl` can sit on top of the same daemon a Kubernetes node uses; CRI-O has no equivalent, so nothing outside the kubelet and `crictl` talks to it directly. That narrower surface is CRI-O's whole argument: fewer code paths to audit, and a release cycle that is, by design, never ahead of or behind the Kubernetes minor version running on top of it.

[Docker Engine](/docs/docker/) is not a choice here at all for a current cluster: the kubelet has not driven Docker directly since Kubernetes 1.24 removed dockershim, so a node needs containerd or CRI-O (or another CRI implementation) regardless of whether anyone on the team also uses Docker Engine for local development.

Pick containerd by default; it is what most managed Kubernetes services provision, and its broader surface is rarely a cost on a node nothing else touches. Pick CRI-O when a platform you are already standardizing on, such as OpenShift, defaults to it, when your organization's security review specifically values the smaller CRI-only surface, or when you need per-pod RuntimeClass isolation with multiple OCI runtimes and want that scoped tightly to the CRI contract. Neither choice is permanent in the way a storage or networking decision can be: a node's container runtime is a package and a socket path, not data, so rebuilding a node pool onto the other runtime is a scheduling exercise, not a migration, provided you drain each node first and let the workloads it held come back up elsewhere.

## When It Breaks

### `kubeadm init` Cannot Find a Container Runtime

Symptom: `kubeadm init` fails early with an error about detecting the container runtime, or picks a runtime you did not intend. Cause: more than one CRI socket exists on the host (for example, a container runtime left from an earlier install attempt), and kubeadm will not guess between them. Pass the socket explicitly:

```console
$ sudo kubeadm init --cri-socket=unix:///var/run/crio/crio.sock --pod-network-cidr=<cidr>
```

Remove or stop the unused runtime's service if it should not be on the node at all.

### Pods Stay in ContainerCreating

Symptom: new pods sit in `ContainerCreating` and never progress. Likely causes, in order: the pause image failed to pull, no CNI plugin is configured yet, or the cgroup manager set in `crio.conf` does not match the kubelet's. Check CRI-O's own view of the sandbox:

```console
$ sudo crictl pods
```

Read the kubelet's log for the specific error, which names the failing step:

```console
$ sudo journalctl -u kubelet -n 100 --no-pager
```

Fix the pause image's registry access, install the CNI plugin, or align `cgroup_manager` in `crio.conf` with the kubelet's `cgroupDriver`, then restart `crio` and retry.

### `crio.service` Fails to Start

Symptom: `systemctl status crio` reports `failed` right after install or a configuration change. Likely causes: a syntax error in `crio.conf` or a file under `crio.conf.d/`, or the configured storage driver is not supported on the node's filesystem. Read the service's own startup error:

```console
$ sudo journalctl -u crio -n 100 --no-pager
```

Validate the configuration independent of the running service:

```console
$ sudo crio config --default
```

Fix the reported key or revert the most recent file under `crio.conf.d/`.

### Image Pulls Fail Only on This Node

Symptom: `crictl pull` fails on one node while the same image pulls fine elsewhere. Likely causes: that node's `registries.conf` points at a different mirror, or SELinux (on a RHEL-family host) is denying CRI-O's storage access. Check SELinux denials first on an enforcing host:

```console
$ sudo ausearch -m avc -ts recent
```

Compare `/etc/containers/registries.conf` against a working node, and confirm the `container-selinux` package installed alongside CRI-O, not a generic container policy from another runtime.

### An Image Pull Fails With an Ambiguous Short Name

Symptom: `crictl pull <image>` fails naming an ambiguous or unresolved short name, for an image reference with no registry hostname, such as `pull myapp:1.0` instead of `registry.example.test/myapp:1.0`. Cause: CRI-O's `short_name_mode` defaults to `enforcing`, which refuses to guess a registry for a short name rather than silently picking one, unlike some tools that pick the first match. Pull with the fully qualified reference instead:

```console
$ sudo crictl pull registry.example.test/myapp:1.0
```

Fix the underlying workload manifest to use fully qualified image references, since a pod spec with a short name hits the same ambiguity on every node. Changing `short_name_mode` to `disabled` is a workaround that reintroduces the ambiguity CRI-O's default avoids; prefer fixing the image references.

### `crictl` Reports No Runtime Endpoint

Symptom: `crictl` fails with an error about connecting to the runtime, or appears to hang. Cause: no `--runtime-endpoint` flag and no `/etc/crictl.yaml` on a host where `crictl` cannot infer which socket to use. Set it directly for one command:

```console
$ sudo crictl --runtime-endpoint unix:///var/run/crio/crio.sock info
```

Write `/etc/crictl.yaml` with the same endpoint so every later command works without the flag.

### The Metrics Endpoint Refuses Connections

Symptom: [Prometheus](/docs/prometheus/) or a manual `curl` against CRI-O's metrics port gets connection refused. Likely causes, in order: `enable_metrics` is still `false`, the scraper is reaching for the wrong `metrics_host` (loopback by default, not the node's routable address), or a firewall on the node blocks the port. Confirm the setting is active in the running configuration:

```console
$ sudo crio config | grep -A2 '\[crio.metrics\]'
```

Turn `enable_metrics` on, bind `metrics_host` to an address your scraper can actually reach, and open that port on the node's firewall if one runs there, then restart `crio` and retest with `curl` before pointing a scrape job at it.

## Quick Reference

| Task | Command |
| --- | --- |
| Service status | `sudo systemctl status crio` |
| Version | `sudo crio --version` |
| Validate configuration | `sudo crio config --default` |
| List pod sandboxes | `sudo crictl pods` |
| List containers, including exited | `sudo crictl ps -a` |
| Container logs | `sudo crictl logs <container-id>` |
| Inspect a container | `sudo crictl inspect <container-id>` |
| Inspect a pod sandbox | `sudo crictl inspectp <pod-id>` |
| Node info as CRI-O sees it | `sudo crictl info` |
| Pull an image | `sudo crictl pull <image>` |
| List cached images | `sudo crictl images` |
| kubeadm with CRI-O's socket | `sudo kubeadm init --cri-socket=unix:///var/run/crio/crio.sock` |

| Setting | Default | Meaning |
| --- | --- | --- |
| CRI socket | `unix:///var/run/crio/crio.sock` | What kubeadm and the kubelet must be told explicitly |
| `cgroup_manager` | `systemd` | Must match the kubelet's `cgroupDriver` |
| `default_runtime` | `crun` | The OCI runtime CRI-O calls for a pod with no RuntimeClass |
| `pause_image` | `registry.k8s.io/pause:3.10.2` | Pulled once per node, held for every sandbox |
| `storage_driver` | `overlay` | Needs the kernel's `overlay` module |
| `enable_metrics` | `false` | Turns on the Prometheus-compatible metrics endpoint |
| `short_name_mode` | `enforcing` | Refuses an ambiguous unqualified image reference instead of guessing |

## Sources

- [CRI-O](https://cri-o.io/): the project's own description of CRI-O's scope and position relative to the CRI.
- [CRI-O releases](https://github.com/cri-o/cri-o/releases): version and release dates, including the 1.37 series.
- [CRI-O packaging repository](https://github.com/cri-o/packaging): the current openSUSE Build Service repository URLs and the Kubernetes-aligned version variable.
- [`crio.conf` reference](https://github.com/cri-o/cri-o/blob/main/docs/crio.conf.5.md): every configuration key and its default, including `cgroup_manager`, `default_runtime`, and `pause_image`.
- [CRI-O kubeadm tutorial](https://github.com/cri-o/cri-o/blob/main/tutorials/kubeadm.md): the `--cri-socket` flag and the CRI-O socket path.
- [cri-tools releases](https://github.com/kubernetes-sigs/cri-tools/releases): `crictl` versions aligned to Kubernetes minors.
- [Container runtimes](https://kubernetes.io/docs/setup/production-environment/container-runtimes/): current node prerequisites, including the IPv4 forwarding sysctl.
- [Kubernetes v1.37 release](https://kubernetes.io/blog/2026/08/26/Kubernetes-v1-37-release/): the Kubernetes release this manual's versions are aligned to.
- [RuntimeClass](https://kubernetes.io/docs/concepts/containers/runtime-class/): selecting a non-default OCI runtime per pod.
- [CNCF Project: CRI-O](https://www.cncf.io/projects/cri-o/): the graduation date verified for this manual.

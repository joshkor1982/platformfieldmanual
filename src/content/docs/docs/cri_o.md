---
title: "CRI-O Field Manual"
description: "Install and configure CRI-O as a kubeadm node's container runtime, read it with crictl, manage images and registry mirrors, and align upgrades with the Kubernetes minor version."
sidebar:
  label: "CRI-O"
  order: 22
---

Download the [CRI-O PDF](/field-manuals/cri_o.pdf) for offline use, the [EPUB](/field-manuals/epub/cri_o.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cri-o-field-manual).

## About This Manual

This manual installs and operates CRI-O on a Linux node in a kubeadm cluster. It covers runtime configuration, image access, sandboxed workloads, node diagnostics and upgrades alongside Kubernetes. It leaves out building CRI-O from source and the details of the OCI (Open Container Initiative) runtime specification. You need a Linux host with `sudo` and familiarity with container images; [the Docker Field Manual](/docs/docker/) and [the containerd Field Manual](/docs/containerd/) cover those basics.

It was written against **CRI-O 1.37.5** (released 2026-12-01) and **cri-tools 1.37.0** (the package that provides `crictl`, released 2026-09-01), both aligned with **Kubernetes v1.37**, the version [the Kubernetes Field Manual](/docs/kubernetes/) uses. Commands, configuration keys and defaults were checked against the official CRI-O documentation, the `crio.conf` reference and kubernetes.io on 2026-12-12. CRI-O is a Cloud Native Computing Foundation (CNCF) project at the **Graduated** maturity level, which it reached on 2023-07-19.

- To set up a new node, start at [Deploy CRI-O](#deploy-cri-o).
- For a pod or node that is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes); [the Kubernetes Field Manual](/docs/kubernetes/) covers the cluster side of each failure.
- For the commands you use every day, see [Quick Reference](#quick-reference).

## Purpose and Scope

Kubernetes does not run containers itself. The **kubelet**, the agent on every node, gives that work to a **container runtime** through the **CRI** (Container Runtime Interface). The CRI is a gRPC API (a remote procedure call protocol, covered in [the gRPC Field Manual](/docs/grpc/)) that Kubernetes defines, so any runtime that implements it can plug in. CRI-O is a container runtime built to implement that interface and nothing more. It has no general-purpose client API, no command to run a standalone container the way `docker run` does, and no features that Kubernetes does not ask for through the CRI.

Here is a concrete example. You run `kubectl run web --image=docker.io/library/nginx`, and the scheduler places the pod on a node. The kubelet on that node calls CRI-O over the CRI: first `RunPodSandbox` to create the pod's shared environment, then `PullImage`, `CreateContainer` and `StartContainer` for the `nginx` container. CRI-O does each step and reports the result back. Nothing else on the node tells CRI-O what to do.

This narrow scope is the main difference from containerd, which [its own manual](/docs/containerd/) covers. containerd also implements the CRI, but it is a general-purpose daemon with its own native API, which Docker Engine and tools such as `nerdctl` use directly. CRI-O has no native API of that kind; only CRI clients (the kubelet and `crictl`) drive it. CRI-O's release cycle also follows Kubernetes directly. Each CRI-O minor version exists for, and is tested against, the matching Kubernetes minor version, so a v1.37 cluster runs CRI-O 1.37.x.

A CRI-O installation has a few parts you meet in every diagnosis:

| Part | What It Does |
| --- | --- |
| `crio` | The daemon (`crio.service` under systemd) that receives CRI calls from the kubelet over a Unix socket, `/var/run/crio/crio.sock`. |
| `conmon` | A small monitor process that CRI-O starts for each container. It holds the container's standard streams and reports its exit status to CRI-O, so CRI-O does not stay attached to every container. |
| An OCI runtime | The low-level program that creates a container from an OCI bundle (a directory with the container's root filesystem and its `config.json`). CRI-O calls one for every container, most often `crun` or `runc`. |
| `crictl` | A command-line client from the separate `cri-tools` project. It speaks the CRI directly, so you use it to read and debug the state that the kubelet manages. |

Every pod starts as a **pod sandbox**: an infrastructure container that runs a minimal **pause image** and holds the network namespace that all containers in the pod share. CRI-O creates the sandbox first, then the pod's real containers inside it. A pod sandbox also needs a network, which a **CNI** (Container Network Interface) plugin provides. So an ordinary pod that needs its own pod network cannot leave `ContainerCreating` until the pause image pulls and a working CNI plugin is configured. Host-network pods are the exception: CRI-O does not wait for CNI to set them up, which lets the components that bootstrap the cluster start before the pod network is ready. The figure shows those parts working together as one pod starts.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cri_o-light.svg" alt="How CRI-O starts one pod on a node. 1: the kubelet, or crictl when you debug, calls the crio daemon over the CRI on its socket, /var/run/crio/crio.sock; nothing else drives it. 2: crio pulls the pause image and the app image from a registry and keeps the layers in its image store, which uses the overlay driver. 3: crio runs a CNI plugin, configured in /etc/cni/net.d, which gives the pause container, the pod sandbox, its network namespace. 4: crio starts one conmon process per container. conmon calls the OCI runtime, crun by default, which creates the nginx container, and the nginx container joins the sandbox's network namespace. conmon, not crio, holds each container, so restarting crio leaves containers running." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/cri_o-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Only CRI clients drive crio. Notice that conmon, not crio, holds each container, and that the pod needs both a pulled pause image and the CNI plugin's network before its app container can join the sandbox.</figcaption>
</figure>

## Deploy CRI-O

You deploy CRI-O as an operating system package and run it as a systemd service, before the node joins a cluster. Helm and Docker Compose do not apply here: Helm installs objects into a running cluster, and Compose needs a host that already has a container engine. CRI-O sits at the same layer as [containerd](/docs/containerd/) and [Docker Engine](/docs/docker/): the runtime a node needs before it can run any pod. The steps below install and configure it on one node, in step with the Kubernetes version that node will run.

### Prepare the Node

Every kubeadm node needs IPv4 forwarding, so the kernel can route pod traffic between network interfaces. Write the sysctl setting from the kubernetes.io container runtime guide:

```console
$ cat <<EOF | sudo tee /etc/sysctl.d/k8s.conf
net.ipv4.ip_forward = 1
EOF
```

Apply it without a reboot:

```console
$ sudo sysctl --system
```

Confirm the value is now `1`:

```console
$ sysctl net.ipv4.ip_forward
```

Current kubeadm guidance does not list loading `br_netfilter` or setting `net.bridge.bridge-nf-call-iptables` as a general prerequisite; your CNI plugin's documentation says if it needs either one. CRI-O's default storage driver, `overlay`, needs the kernel's `overlay` module, which most distributions load by default. If image pulls fail later with storage errors, check that the module is loaded:

```console
$ lsmod | grep overlay
```

[The Kubernetes Field Manual](/docs/kubernetes/) covers the other kubeadm node prerequisites.

### Install CRI-O From the Project's Package Repository

CRI-O packages live in the project's own repository on the openSUSE Build Service, `download.opensuse.org`. The project moved them there from the shared `pkgs.k8s.io` service, so older guides that use `pkgs.k8s.io/addons:/cri-o` point at the wrong place. Each repository is named after the Kubernetes minor version it matches. Set that version first:

```console
$ export CRIO_VERSION=v1.37
```

On a Debian or Ubuntu host, fetch the repository's signing key and convert it into the keyring format that apt expects. If `/etc/apt/keyrings` does not exist yet, create it with `sudo mkdir -p -m 755 /etc/apt/keyrings` first.

```console
$ curl -fsSL https://download.opensuse.org/repositories/isv:/cri-o:/stable:/$CRIO_VERSION/deb/Release.key | sudo gpg --batch --yes --dearmor -o /etc/apt/keyrings/cri-o-apt-keyring.gpg
```

Add the repository, referencing that keyring:

```console
$ echo "deb [signed-by=/etc/apt/keyrings/cri-o-apt-keyring.gpg] https://download.opensuse.org/repositories/isv:/cri-o:/stable:/$CRIO_VERSION/deb/ /" | sudo tee /etc/apt/sources.list.d/cri-o.list
```

Refresh the package index so apt sees the new repository:

```console
$ sudo apt-get update
```

Install CRI-O together with the matching kubelet, kubeadm and kubectl packages. The Kubernetes packages come from the `pkgs.k8s.io` repository that [the Kubernetes Field Manual](/docs/kubernetes/) sets up, so add that repository first.

```console
$ sudo apt-get install -y cri-o kubelet kubeadm kubectl
```

On a Fedora or RHEL-family host, the same version variable selects a `.repo` file that points at the RPM path instead:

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

Install the SELinux policy for containers from the distribution's own repositories. Without it, SELinux (Security-Enhanced Linux, the kernel access control system on RHEL-family hosts) can block CRI-O's access to its storage.

```console
$ sudo dnf install -y container-selinux
```

Then install CRI-O and the Kubernetes packages:

```console
$ sudo dnf install -y cri-o kubelet kubeadm kubectl
```

On either family, enable and start the service:

```console
$ sudo systemctl enable --now crio
```

Confirm the service is running. The output shows `active (running)`:

```console
$ sudo systemctl status crio
```

Read the installed version:

```console
$ sudo crio --version
```

### Point kubeadm and kubelet at CRI-O

A node can have more than one container runtime installed. When kubeadm finds more than one CRI socket, it stops with an error until you name one, so tell kubeadm which socket to use. CRI-O's socket path is:

```text
unix:///var/run/crio/crio.sock
```

Pass it to `kubeadm init` on a new control plane node. Replace `<cidr>` with the pod network range your CNI plugin expects:

```console
$ sudo kubeadm init --pod-network-cidr=<cidr> --cri-socket=unix:///var/run/crio/crio.sock
```

Pass the same `--cri-socket` flag to `kubeadm join` on every other node. If you use a kubeadm configuration file instead of flags, set `nodeRegistration.criSocket` to the same URI. kubeadm records the socket for the kubelet, so you do not set it a second time.

Install a CNI plugin next; only host-network pods can start without one. [The Cilium Field Manual](/docs/cilium/) covers one common choice. For a single-node test cluster only, the CRI-O package ships a disabled `bridge` plugin configuration, `/etc/cni/net.d/10-crio-bridge.conflist.disabled`, which you can enable by removing the `.disabled` suffix. The CRI-O project recommends a different CNI plugin for production.

### Verify Pods Run Under CRI-O

Check that the node reports CRI-O as its runtime:

```console
$ kubectl get nodes -o wide
```

The `CONTAINER-RUNTIME` column reads something like `cri-o://1.37.5`. Next, start a test pod:

```console
$ kubectl run crio-test --image=docker.io/library/nginx
```

On a cluster that has only a control plane node, the pod stays `Pending` because kubeadm taints that node with `node-role.kubernetes.io/control-plane:NoSchedule`; [the Kubernetes Field Manual](/docs/kubernetes/) covers removing the taint on a test cluster. Find the node that runs the pod in the `NODE` column:

```console
$ kubectl get pod crio-test -o wide
```

On that node, list pod sandboxes through `crictl`, pointed at the CRI-O socket. The `crio-test` pod appears with the state `Ready`:

```console
$ sudo crictl --runtime-endpoint unix:///var/run/crio/crio.sock pods
```

Always give `crictl` the endpoint. Without one, `crictl` tries a fixed list of sockets in order: containerd first, then CRI-O, then cri-dockerd. If a containerd socket also exists on the host, `crictl` talks to containerd, not CRI-O. Each failed attempt also waits for a timeout, and the cri-tools project marks this fallback as deprecated. Write the endpoint once to `/etc/crictl.yaml`:

```yaml
runtime-endpoint: unix:///var/run/crio/crio.sock
```

With that file in place, you can leave out `--runtime-endpoint` in every `crictl` command in the rest of this manual. Delete the test pod when you are done:

```console
$ kubectl delete pod crio-test
```

## Configure the Runtime

With CRI-O running, the next job is to set the few options that platform engineers change. CRI-O reads `/etc/crio/crio.conf`, then every file under `/etc/crio/crio.conf.d/`. Files in the drop-in directory override the main file and apply in name order, so `01-custom.conf` wins over `00-default.conf`. Put your changes in a drop-in file instead of editing the package-managed main file.

**The cgroup manager.** A cgroup (control group) is the Linux kernel feature that limits a process's CPU and memory. The kubelet and the container runtime must manage cgroups the same way, or they keep two different views of a container's resource use. CRI-O uses `systemd` by default, and kubernetes.io recommends `systemd` on any host that boots with systemd:

```ini
[crio.runtime]
cgroup_manager = "systemd"
```

The kubelet asks CRI-O which cgroup driver it uses through the `RuntimeConfig` CRI call and follows that answer, so on a current cluster you set the driver in one place, CRI-O's configuration. Choose it before the node joins the cluster. Changing the driver on a node that already runs pods can break the re-creation of those pods' sandboxes; kubernetes.io advises replacing or reinstalling the node instead.

**The pause image.** CRI-O pulls the pause image once per node and uses it for every pod sandbox. The default is `registry.k8s.io/pause:3.10.2`. Pin the value explicitly so every node uses the tag you tested, and so you know which image to copy into a mirror for a disconnected site:

```ini
[crio.image]
pause_image = "registry.k8s.io/pause:3.10.2"
```

**The default OCI runtime.** The default on current CRI-O releases is `crun`, a smaller runtime written in C. `runc` is the older and more widely known runtime. Both follow the OCI specification, and CRI-O can run both at once under different [RuntimeClasses](#runtime-classes-and-sandboxed-workloads):

```ini
[crio.runtime]
default_runtime = "crun"
```

Check the configuration before you restart the service. This command parses `crio.conf` and the drop-in files, runs the checks that configuration generation performs, and prints the merged result. A malformed file or a rejected value makes it exit with the error. It is not a strict check for unknown keys and not a full startup test: a misspelled key can pass unnoticed, and checks that need the running daemon, such as runtime paths, wait until the service starts. The redirect hides the long output:

```console
$ sudo crio config > /dev/null
```

To confirm that a key took effect, read the merged output instead of discarding it, for example with `sudo crio config | grep default_runtime`. After the restart, check the service journal, `sudo crictl info` and a test pod.

Restart CRI-O to apply the change:

```console
$ sudo systemctl restart crio
```

Restarting CRI-O does not stop running containers, because `conmon` holds each one; CRI-O reconnects to them when it starts again. Some settings, including `log_level`, `pause_image` and `default_runtime`, support a live reload, so you can apply them without a restart. A reload sends the daemon a SIGHUP signal, and CRI-O rereads those settings:

```console
$ sudo systemctl reload crio
```

## Inspect Containers and Pods With crictl

When `kubectl` shows a pod as broken, the next question is what the node itself reports. `crictl` reads the same CRI state the kubelet sees, directly from CRI-O, without the API server in the path. [The containerd Field Manual](/docs/containerd/#client-selection-ctr-crictl-or-nerdctl) explains how `crictl` compares with the other node-level clients.

List pod sandboxes on the node:

```console
$ sudo crictl pods
```

List containers, including ones that exited:

```console
$ sudo crictl ps -a
```

Read one container's logs directly from the node, without the API server:

```console
$ sudo crictl logs <container-id>
```

Inspect a container's full state as CRI-O reports it, including its exit code and the image it ran:

```console
$ sudo crictl inspect <container-id>
```

Inspect the pod sandbox itself, including its network namespace:

```console
$ sudo crictl inspectp <pod-id>
```

Read the runtime's own status and configuration. The output includes the `RuntimeReady` and `NetworkReady` conditions, which say whether CRI-O is ready to run containers and whether a CNI plugin is configured:

```console
$ sudo crictl info
```

A container that `crictl ps -a` shows as `Exited` with a nonzero exit code terminated unsuccessfully, but the exit code alone does not say why. Read its termination reason, exit code and logs alongside the pod's events and the kubelet journal. That tells an application error apart from a failed probe, resource pressure or a requested stop.

## Manage Images and Registry Mirrors

Every pod needs its images on the node, so image handling is the next daily task. CRI-O pulls images through the `containers/image` library, the same library [Podman](/docs/podman/) uses. Registry configuration lives in the same file for both: `/etc/containers/registries.conf`.

Pull an image manually, the same way CRI-O pulls one for a pod:

```console
$ sudo crictl pull <image>
```

List images already stored on the node:

```console
$ sudo crictl images
```

Remove every image that no container uses, to free disk space. This deletes images that stopped pods may need again; the node then pulls them again on the next start, which fails at a disconnected site if the mirror does not hold them:

```console
$ sudo crictl rmi --prune
```

The kubelet also removes unused images on its own when the disk passes its image garbage collection threshold; [the containerd Field Manual](/docs/containerd/#garbage-collection-and-disk-pressure) explains those thresholds, which work the same way with CRI-O.

### Pull Through a Mirror Registry

A mirror is a second registry that holds copies of images from a public registry. For a disconnected or air-gapped site (one with no route to the internet), you configure a mirror so an image reference that names a public registry is served from a local one. This example sends `docker.io` pulls to `registry.example.test` first:

```toml
[[registry]]
location = "docker.io"
[[registry.mirror]]
location = "registry.example.test"
```

With this configuration, CRI-O tries the mirror first. If the mirror is unreachable or does not hold the image, CRI-O then tries the original location, `docker.io`. On a connected host, that fallback can hide a mirror that is missing images. To stop the fallback, remap the registry instead: set `prefix` to the public name and `location` to your registry, so every matching reference is rewritten to the local registry. CRI-O then never contacts `docker.io` for those images:

```toml
[[registry]]
prefix = "docker.io"
location = "registry.example.test/docker.io"
```

With this rule, a pull of `docker.io/library/nginx` goes to `registry.example.test/docker.io/library/nginx`, so your registry must store each image under that path. Apply a `registries.conf` change with a reload; CRI-O rereads the file on SIGHUP:

```console
$ sudo systemctl reload crio
```

Then pin the pause image and every workload image to a digest or a tag that you mirrored. Prove that a cold pull of each one succeeds with the external network disconnected before you trust the mirror. A pull that succeeds while the node still holds layers from an earlier connected pull proves nothing about the mirror.

## Monitor and Log CRI-O

Once workloads run, you want to see CRI-O's own health. The kubelet's view of a pod and CRI-O's daemon health are separate signals. CRI-O's metrics are off by default, so turn them on before you add the node to a monitoring stack.

Enable the Prometheus-compatible metrics endpoint in a drop-in file under `/etc/crio/crio.conf.d/`. These values bind the endpoint to the loopback address on port 9090, which are also the defaults:

```ini
[crio.metrics]
enable_metrics = true
metrics_port = 9090
metrics_host = "127.0.0.1"
```

Because `metrics_host` defaults to the loopback address, only processes on the node itself can reach the endpoint. If [Prometheus](/docs/prometheus/) scrapes the node from another host, set `metrics_host` to an address on your cluster's internal network, not a public one. Restart the service, then confirm the endpoint answers:

```console
$ curl -s http://127.0.0.1:9090/metrics | head
```

`log_level` sets how much CRI-O writes to its own daemon log. It accepts `fatal`, `panic`, `error`, `warn`, `info` (the default), `debug` and `trace`, and it supports a live reload with `sudo systemctl reload crio`. Raise it only while you investigate a specific problem; `debug` and `trace` produce so many lines that other messages become hard to find.

Read CRI-O's daemon log from the systemd journal:

```console
$ sudo journalctl -u crio -n 100 --no-pager
```

Container output is a separate log. The kubelet tells CRI-O where to write each container's stdout and stderr (under `/var/log/pods/` on a kubeadm node), and `kubectl logs` and `crictl logs` both read those files. The kubelet, not CRI-O, rotates them. The `log_to_journald` setting, `false` by default, also copies container output to the journal; it does not change where CRI-O's daemon log goes.

## Runtime Classes and Sandboxed Workloads

Some workloads need stronger isolation than a shared host kernel gives, for example a workload that runs less trusted code. CRI-O can run more than one runtime at once, and a pod selects one through a Kubernetes `RuntimeClass` object instead of a node-wide setting. Most pods keep the default runtime. A selected pod can run under Kata Containers, which runs each pod in its own lightweight virtual machine with its own kernel.

A runtime handler is a named entry in CRI-O's configuration that says which runtime program to call. Declare the additional handler in a drop-in file under `/etc/crio/crio.conf.d/`. A handler with `runtime_type = "vm"` must point `runtime_path` at a containerd shim v2 binary; for Kata Containers that is `containerd-shim-kata-v2`. Use the path where your Kata installation put it:

```ini
[crio.runtime.runtimes.kata]
runtime_path = "/usr/bin/containerd-shim-kata-v2"
runtime_type = "vm"
```

Restart CRI-O, then create the matching `RuntimeClass`. Its `handler` must match the name in the `crio.conf` table header, here `kata`:

```yaml
apiVersion: node.k8s.io/v1
kind: RuntimeClass
metadata:
  name: kata
handler: kata
```

Set `spec.runtimeClassName: kata` on any pod that needs that isolation. A pod with no `runtimeClassName` uses `default_runtime` from `crio.conf`. Installing and operating Kata Containers itself is outside this manual; treat it as a separate dependency with its own version to track against CRI-O and Kubernetes.

## Upgrade CRI-O With the Cluster

CRI-O's minor version follows Kubernetes, so a one-minor-version cluster upgrade includes a one-minor-version CRI-O upgrade on every node. Plan both as one change, and upgrade CRI-O in the same maintenance window as the node's kubelet; [the Kubernetes Field Manual](/docs/kubernetes/) covers the kubeadm side.

Drain the node first, so its pods move to other nodes before you change the runtime:

```console
$ kubectl drain <node> --ignore-daemonsets
```

Point the node's package manager at the new `CRIO_VERSION` repository. On Debian or Ubuntu, rerun the key and repository steps in [Install CRI-O From the Project's Package Repository](#install-cri-o-from-the-projects-package-repository) with the new version, then refresh the package index:

```console
$ sudo apt-get update
```

Upgrade the package:

```console
$ sudo apt-get install -y cri-o
```

On a Fedora or RHEL-family host, rewrite `/etc/yum.repos.d/cri-o.repo` with the new version, then upgrade the package:

```console
$ sudo dnf upgrade -y cri-o
```

Restart the service so the new binary runs:

```console
$ sudo systemctl restart crio
```

Confirm the new version:

```console
$ sudo crio --version
```

Confirm the service is `active (running)` before you return the node to service:

```console
$ sudo systemctl status crio
```

Uncordon the node so the scheduler can place pods on it again:

```console
$ kubectl uncordon <node>
```

List the pods that now run on the node, and confirm they reach `Running`:

```console
$ kubectl get pods -A -o wide --field-selector spec.nodeName=<node>
```

In a cluster with more than one node, upgrade one node at a time, and confirm your workloads can run without that node's capacity before you drain the next one. A patch release in the same minor version (1.37.4 to 1.37.5, for example) changes less. Because a restart does not stop running containers, you can choose to apply patch releases without a drain. Test that on your own workloads before you skip the drain in production.

## Install on a Disconnected Node

A node with no internet access cannot reach `download.opensuse.org` or a public image registry. For an air-gapped build, stage the CRI-O, `cri-tools`, kubelet, kubeadm and kubectl packages locally before you run the install commands. Download each `.deb` or `.rpm` for the pinned `CRIO_VERSION` on a connected machine. Then put them in a local package repository that the node's package manager can reach. [The Zarf Field Manual](/docs/zarf/) covers packaging a whole set of dependencies, including OS packages and container images, for a site with no outbound connection.

After the packages are staged, the install and configuration steps in this manual stay the same. Only the repository URL in the `apt` or `dnf` source file changes, from `download.opensuse.org` to your local repository. Copy the pause image into your local registry as [Pull Through a Mirror Registry](#pull-through-a-mirror-registry) describes. Before you trust the setup at a real site, prove that a node can join the cluster with the external network disconnected.

## Choosing CRI-O

CRI-O and [containerd](/docs/containerd/) both implement the CRI, and both run on bare Linux nodes. The real difference is scope. containerd has a native API beyond the CRI, which is why Docker Engine and tools such as `nerdctl` can use the same daemon a Kubernetes node uses. CRI-O has no such API, so only the kubelet and `crictl` talk to it. That smaller surface is the main reason to choose CRI-O: fewer code paths to audit, and a release cycle that always matches the Kubernetes minor version on the node.

[Docker Engine](/docs/docker/) does not implement the CRI itself. Kubernetes 1.24 removed dockershim, the kubelet's built-in Docker adapter, so Docker Engine now works only through the separately installed `cri-dockerd` adapter. CRI-O and containerd implement the CRI directly.

Choose containerd by default; most managed Kubernetes services provision it, and its larger surface rarely costs anything on a node that nothing else uses. Choose CRI-O when:

- A platform you already use, such as OpenShift, defaults to it.
- Your security review values the smaller, CRI-only surface.
- You want several OCI runtimes selected per pod through RuntimeClass, kept within the CRI contract.

When workloads and their data can move, replacing a disposable node pool makes a runtime change straightforward. Before you rebuild, inventory local volumes and `hostPath` mounts and preserve the data they hold, because draining a node does not move that data. Check RuntimeClasses, registry policy and security settings on a replacement node, and validate representative workloads before you retire the old pool.

## Failure Modes and Fixes

Each entry below starts with what you see. Most node-level problems show up first in `kubectl`, so read the matching entry in [the Kubernetes Field Manual](/docs/kubernetes/#failure-modes-and-fixes) for the cluster side.

### `kubeadm init` Cannot Find a Container Runtime

Symptom: `kubeadm init` or `kubeadm join` fails early with an error about the container runtime, or says it found multiple CRI endpoints. Likely causes, in order: more than one CRI socket exists on the host (for example, a containerd left from an earlier install attempt), and kubeadm does not choose between them; or CRI-O is not running, so its socket is missing. Check the service first:

```console
$ sudo systemctl status crio
```

If CRI-O is `active (running)`, pass its socket explicitly:

```console
$ sudo kubeadm init --cri-socket=unix:///var/run/crio/crio.sock --pod-network-cidr=<cidr>
```

If the other runtime should not be on the node, stop and remove its service. If CRI-O is not running, see [`crio.service` Fails to Start](#crioservice-fails-to-start).

### Node Shows NotReady

Symptom: `kubectl get nodes` shows the node as `NotReady`, often with a message that the container runtime network is not ready. Likely causes, in order: no CNI plugin is installed or configured yet, CRI-O is stopped, or CRI-O is running but not ready. Read CRI-O's own conditions:

```console
$ sudo crictl info
```

If `NetworkReady` is `false`, install or fix the CNI plugin; CRI-O reads its configuration from `/etc/cni/net.d/`. If `crictl` cannot connect, a connection error alone does not tell a stopped daemon from a wrong endpoint or denied access. Confirm that the endpoint is `unix:///var/run/crio/crio.sock` (see [`crictl` Connects to the Wrong Runtime or Hangs](#crictl-connects-to-the-wrong-runtime-or-hangs)), then check the service and the socket permissions. If the service is stopped, start it and read its log as [`crio.service` Fails to Start](#crioservice-fails-to-start) describes. [Node NotReady](/docs/kubernetes/#node-notready) in the Kubernetes manual covers causes outside the runtime.

### Pods Stay in ContainerCreating

Symptom: new pods stay in `ContainerCreating` and never progress. Likely causes, in order: the pause image failed to pull, no CNI plugin is configured yet, or the cgroup manager changed on a node that already ran pods. Check whether CRI-O created a sandbox for the pod:

```console
$ sudo crictl pods
```

If the pod is missing from the list or is `NotReady`, the sandbox step failed, which points at the pause image or the CNI plugin. Read the kubelet's log for the specific error, which names the failing step:

```console
$ sudo journalctl -u kubelet -n 100 --no-pager
```

Fix the pause image's registry access, or install the CNI plugin, then delete the pod so its controller creates a new one. If the error appeared after a `cgroup_manager` change, return the setting to its earlier value or rebuild the node, as [Configure the Runtime](#configure-the-runtime) explains.

### `crio.service` Fails to Start

Symptom: `systemctl status crio` reports `failed` right after install or a configuration change. Likely causes: a bad key or value in `crio.conf` or a file under `crio.conf.d/`, or a storage driver that the node's filesystem does not support. Read the service's own startup error:

```console
$ sudo journalctl -u crio -n 100 --no-pager
```

Check the configuration without the service. The command prints parse and configuration errors and exits; it does not catch unknown keys or failures that appear only when the daemon starts, so read the journal above as well:

```console
$ sudo crio config > /dev/null
```

Fix the reported key, or move the most recent file out of `crio.conf.d/`, then start the service again.

### Image Pulls Fail Only on This Node

Symptom: `crictl pull` fails on one node while the same image pulls on other nodes. Likely causes: this node's `registries.conf` points at a different mirror, or SELinux on a RHEL-family host is denying CRI-O access to its storage. On a host where SELinux is enforcing, check for denials first:

```console
$ sudo ausearch -m avc -ts recent
```

Compare `/etc/containers/registries.conf` with the same file on a working node. On a RHEL-family host, also confirm that the `container-selinux` package is installed.

### An Image Pull Fails With an Ambiguous Short Name

Symptom: `crictl pull` fails with an error about an ambiguous or unresolved short name. A short name is an image reference with no registry hostname, such as `myapp:1.0` instead of `registry.example.test/myapp:1.0`. Cause: CRI-O's `short_name_mode` defaults to `enforcing`, which refuses to guess a registry when more than one could match. Pull with the fully qualified reference:

```console
$ sudo crictl pull registry.example.test/myapp:1.0
```

Fix the workload manifest to use fully qualified image references. Short-name behavior can differ between nodes, because aliases and search registries in each node's `registries.conf` can differ; the enforcing mode rejects an ambiguous result, not every short name. Setting `short_name_mode` to `disabled` makes CRI-O take the first match, which brings back the ambiguity the default prevents. Prefer fixing the references.

### `crictl` Connects to the Wrong Runtime or Hangs

Symptom: `crictl` fails with an error about connecting to the runtime, waits for a long time, or lists containers that belong to a different runtime. Cause: no `--runtime-endpoint` flag and no `/etc/crictl.yaml`, so `crictl` tries its default socket list in order, starting with containerd. Set the endpoint for one command:

```console
$ sudo crictl --runtime-endpoint unix:///var/run/crio/crio.sock info
```

Write `/etc/crictl.yaml` with the same endpoint, as [Verify Pods Run Under CRI-O](#verify-pods-run-under-cri-o) shows, so later commands work without the flag.

### The Metrics Endpoint Refuses Connections

Symptom: [Prometheus](/docs/prometheus/) or a manual `curl` against CRI-O's metrics port gets "connection refused". Likely causes, in order: `enable_metrics` is still `false`, the scraper connects to the node's network address while `metrics_host` is still the loopback default, or a firewall on the node blocks the port. Read the configuration that the running daemon uses:

```console
$ sudo crio status config | grep -E 'enable_metrics|metrics_host|metrics_port'
```

Set `enable_metrics = true`, set `metrics_host` to an address your scraper can reach, and open the port on the node's firewall if one runs there. Restart `crio`, then test with `curl` before you point a scrape job at the endpoint.

## Quick Reference

These are the commands and settings from this manual that you come back to most. Each `crictl` command assumes `/etc/crictl.yaml` sets the CRI-O endpoint.

| Task | Command |
| --- | --- |
| Service status | `sudo systemctl status crio` |
| Daemon log | `sudo journalctl -u crio -n 100 --no-pager` |
| Version | `sudo crio --version` |
| Parse and merge configuration files | `sudo crio config > /dev/null` |
| Show the running configuration | `sudo crio status config` |
| Apply a reloadable change | `sudo systemctl reload crio` |
| Apply any other change | `sudo systemctl restart crio` |
| List pod sandboxes | `sudo crictl pods` |
| List containers, including exited | `sudo crictl ps -a` |
| Container logs | `sudo crictl logs <container-id>` |
| Inspect a container | `sudo crictl inspect <container-id>` |
| Inspect a pod sandbox | `sudo crictl inspectp <pod-id>` |
| Runtime and network readiness | `sudo crictl info` |
| Pull an image | `sudo crictl pull <image>` |
| List stored images | `sudo crictl images` |
| Remove unused images | `sudo crictl rmi --prune` |
| kubeadm with CRI-O's socket | `sudo kubeadm init --cri-socket=unix:///var/run/crio/crio.sock` |

| Setting | Default | Meaning |
| --- | --- | --- |
| CRI socket | `unix:///var/run/crio/crio.sock` | Give it to kubeadm and `crictl` explicitly |
| `cgroup_manager` | `systemd` | The kubelet reads it from CRI-O; choose it before the node joins |
| `default_runtime` | `crun` | The OCI runtime for a pod with no RuntimeClass |
| `pause_image` | `registry.k8s.io/pause:3.10.2` | Pulled once per node, used for every sandbox |
| `storage_driver` | `overlay` | Needs the kernel's `overlay` module |
| `enable_metrics` | `false` | Turns on the Prometheus-compatible metrics endpoint |
| `metrics_host`, `metrics_port` | `127.0.0.1`, `9090` | Where the metrics endpoint listens |
| `log_level` | `info` | Daemon log detail; reloads live |
| `log_to_journald` | `false` | Also copies container output to the journal |
| `short_name_mode` | `enforcing` | Refuses an ambiguous image reference instead of guessing |

| File | What It Holds |
| --- | --- |
| `/etc/crio/crio.conf` | Main CRI-O configuration, managed by the package |
| `/etc/crio/crio.conf.d/` | Your drop-in overrides, applied in name order |
| `/etc/containers/registries.conf` | Registries, mirrors and short-name rules |
| `/etc/crictl.yaml` | The endpoint `crictl` uses |
| `/etc/cni/net.d/` | CNI plugin configuration CRI-O loads |

## Sources

- [CRI-O](https://cri-o.io/): the project's description of CRI-O's scope and position relative to the CRI.
- [CRI-O releases](https://github.com/cri-o/cri-o/releases): versions and release dates, including the 1.37 series.
- [CRI-O packaging repository](https://github.com/cri-o/packaging): the openSUSE Build Service repository URLs, the move from `pkgs.k8s.io`, the `container-selinux` step and the disabled bridge CNI configuration.
- [`crio.conf` reference](https://github.com/cri-o/cri-o/blob/main/docs/crio.conf.5.md): every configuration key and its default, including `cgroup_manager`, `default_runtime`, `pause_image`, the metrics and logging keys, `short_name_mode` and `runtime_type`.
- [`crio` command reference](https://github.com/cri-o/cri-o/blob/main/docs/crio.8.md): the `config` and `status` subcommands, the drop-in directory order and the default socket path.
- [CRI-O kubeadm tutorial](https://github.com/cri-o/cri-o/blob/main/tutorials/kubeadm.md): the `--cri-socket` flag and the CRI-O socket path.
- [crictl user guide](https://github.com/kubernetes-sigs/cri-tools/blob/master/docs/crictl.md): endpoint configuration, the deprecated default socket order and `crictl.yaml`.
- [cri-tools releases](https://github.com/kubernetes-sigs/cri-tools/releases): `crictl` versions aligned to Kubernetes minors.
- [containers-registries.conf(5)](https://github.com/containers/image/blob/main/docs/containers-registries.conf.5.md): mirror order, fallback to the primary location, and remapping with `prefix` and `location`.
- [Container runtimes](https://kubernetes.io/docs/setup/production-environment/container-runtimes/): node prerequisites, the IPv4 forwarding sysctl, cgroup driver detection and CRI-O's reload behavior.
- [Kubernetes v1.37 release](https://kubernetes.io/blog/2026/08/26/Kubernetes-v1-37-release/): the Kubernetes release this manual's versions are aligned to.
- [RuntimeClass](https://kubernetes.io/docs/concepts/containers/runtime-class/): selecting a non-default runtime per pod.
- [CNCF Project: CRI-O](https://www.cncf.io/projects/cri-o/): the graduation date.
- [CRI-O sandbox startup at v1.37.5](https://github.com/cri-o/cri-o/blob/v1.37.5/server/sandbox_run_linux.go): CRI-O waits for the CNI plugin only for pods that do not use the host network.
- [`crio config` at v1.37.5](https://github.com/cri-o/cri-o/blob/v1.37.5/internal/criocli/config.go): the checks the command runs while generating the merged configuration.

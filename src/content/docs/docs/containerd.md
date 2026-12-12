---
title: "containerd Field Manual"
description: "containerd on a Kubernetes or Docker node: ctr, crictl and nerdctl, namespaces, config.toml version 3, registry hosts.toml, image garbage collection, and ImagePullBackOff from the inside."
sidebar:
  label: "containerd"
  order: 14
---

Download the [containerd PDF](/field-manuals/containerd.pdf) for offline use, the [EPUB](/field-manuals/epub/containerd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#containerd-field-manual).

## About This Manual

This manual covers containerd as you meet it on a node: which client to use, how containerd separates its users into namespaces, how to read images and containers the way the kubelet sees them, the `config.toml` settings that matter (the cgroup driver, the CRI plugin, registry mirrors and credentials), disk pressure, and the failures you hit most. It leaves out writing containerd plugins and the Go client API. It assumes you know what images, registries and rootless containers are; the [Docker Field Manual](/docs/docker/) explains them. For the Kubernetes side of the same failures, see the [Kubernetes Field Manual](/docs/kubernetes/).

It was written against **containerd 2.4.3** (released 2026-12-03), with the long-term-support line **2.3** (2.3.8, released the same day) in mind, and the `version = 3` configuration format introduced in containerd 2.0. Where containerd 1.7 differs in a way you still meet in the field, the difference is flagged inline. The clients covered are **crictl 1.37.0** (from cri-tools, released 2026-09-01) and **nerdctl 2.4.3** (released 2026-12-04). Commands were checked against the containerd documentation, the containerd, cri-tools and nerdctl repositories, and kubernetes.io on 2026-12-12. Sample output appears only where it is deterministic. The `$` is the shell prompt; do not type it. Placeholders sit in angle brackets.

## What It Is

containerd is the container runtime daemon that pulls and stores images, unpacks them into filesystems, and starts and supervises containers. Docker Engine and Kubernetes both sit on top of it rather than doing that work themselves, so on most Linux hosts that run containers, containerd is the process doing the work.

Several clients drive the same daemon over its socket, `/run/containerd/containerd.sock`:

| Client | How It Talks to containerd | containerd Namespace |
| --- | --- | --- |
| Kubernetes kubelet | The **CRI** (Container Runtime Interface), the gRPC API Kubernetes defines for runtimes, served by containerd's built-in CRI plugin | `k8s.io` |
| Docker Engine (`dockerd`) | containerd's native API | `moby` |
| `nerdctl` and `ctr` | containerd's native API | `default`, unless you pass `--namespace` |

The kubelet has talked to containerd directly since Kubernetes 1.24 removed **dockershim**, the adapter that let it drive Docker. A **namespace** here is containerd's own partition, not a Linux kernel namespace: each client sees only the images and containers in its namespace, so Docker's containers and Kubernetes' pods can share one containerd daemon without seeing each other.

Below containerd, each container (or each Kubernetes pod) gets a small **shim** process, `containerd-shim-runc-v2`, which calls **runc**, the low-level OCI runtime that asks the kernel to create the container's namespaces and cgroups. The shim keeps the container running and holds its exit status, which is why restarting containerd does not kill running containers.

## Install and Check

Two packagings are common, and they differ in one setting that matters for Kubernetes. The `containerd.io` DEB and RPM packages are built by Docker, include runc, and ship a `config.toml` with the CRI plugin disabled (`disabled_plugins = ["cri"]`). The containerd project's own release tarballs install under `/usr/local` and need runc and the CNI plugins (the Container Network Interface binaries that wire up pod networking) installed separately. Kubernetes distributions such as k3s and RKE2 bundle their own containerd with its own paths.

Print the installed version:

```console
$ containerd --version
```

Check that the daemon is running:

```console
$ systemctl status containerd
```

`ctr` and `crictl` need root, because the socket is owned by root. Confirm the daemon answers:

```console
$ sudo ctr version
```

## ctr, crictl, and nerdctl: Which to Use When

Three command-line clients talk to containerd, and they are not interchangeable:

| Tool | Ships With | Speaks | Use It For |
| --- | --- | --- | --- |
| `ctr` | containerd itself | containerd's native API | Low-level debugging of containerd internals: content store, snapshots, tasks. The containerd project describes it as an unsupported debug and administrative client. |
| `crictl` | cri-tools (separate install) | The CRI, the same API the kubelet uses | Debugging what Kubernetes sees: pods, containers and images, through the exact interface the kubelet uses. Works against any CRI runtime, not only containerd. Match its minor version to your Kubernetes version. |
| `nerdctl` | The containerd project (separate install) | containerd's native API, with a Docker-compatible command line | Everyday container work on a containerd host when you want `docker run`, `docker ps` and `docker compose up` habits without Docker installed. |

On a Kubernetes node, reach for `crictl` first, because it shows the same world the kubelet sees. Reach for `nerdctl` to run or build something by hand outside Kubernetes. Reach for `ctr` only when neither shows you what you need, typically something about the content store or snapshotter itself.

`crictl` needs to know which socket to use. Without a configured endpoint it tries a list of defaults in turn, which is deprecated and slow. Write the endpoint to `/etc/crictl.yaml` once:

```console
$ sudo crictl config --set runtime-endpoint=unix:///run/containerd/containerd.sock
```

## Namespaces

Because every client works in its own namespace, a listing from the wrong one looks empty. `ctr` defaults to `default`, which is why a bare `ctr images ls` on a Kubernetes node shows nothing even though the node has plenty of images.

List containerd's namespaces:

```console
$ sudo ctr namespaces ls
```

List images in the Kubernetes namespace:

```console
$ sudo ctr -n k8s.io images ls
```

List running tasks (a **task** is containerd's name for a container's running process) in the Kubernetes namespace:

```console
$ sudo ctr -n k8s.io tasks ls
```

`crictl` needs no namespace flag: it goes through the CRI plugin, which always works in `k8s.io`. `nerdctl` defaults to `default` like `ctr`, so pass `--namespace k8s.io` (or `-n k8s.io`) to see anything Kubernetes started.

## Images

Image references, tags and digests work as described in the [Docker Field Manual](/docs/docker/#image-names-tags-and-digests). Images are stored per containerd namespace: an image `crictl` pulls lands in `k8s.io`, where the kubelet uses it, while an image pulled with `nerdctl` or `ctr` without `-n k8s.io` lands in `default`, where Kubernetes never sees it.

List images the way the kubelet sees them:

```console
$ sudo crictl images
```

Pull an image directly, bypassing Kubernetes, to test whether the node itself can reach a registry:

```console
$ sudo crictl pull <image>
```

Remove one image:

```console
$ sudo crictl rmi <image>
```

Remove every image no container uses:

```console
$ sudo crictl rmi --prune
```

List the same images with `nerdctl`, if you prefer the Docker-shaped commands:

```console
$ sudo nerdctl --namespace k8s.io images
```

Import an image tar made by `docker save` into the Kubernetes namespace, for a node with no registry access:

```console
$ sudo ctr -n k8s.io images import image.tar
```

## Deploy containerd

containerd is the node's runtime daemon, not a deployment tool for an application, and it has no Helm chart or plain manifest of its own to apply: deploying an application onto an actual Kubernetes cluster goes through the kubelet and the CRI plugin this manual covers, and through Helm or `kubectl` covered in the [Kubernetes Field Manual](/docs/kubernetes/), not by reaching into containerd directly. What applies here is Docker Compose, run with `nerdctl`, the Docker-compatible client from [ctr, crictl, and nerdctl: Which to Use When](#ctr-crictl-and-nerdctl-which-to-use-when), for running an application directly on a containerd host outside Kubernetes.

### With Docker Compose

`nerdctl` implements the Compose Specification, so the same `compose.yaml` any other manual in this series writes works unchanged. This stack runs one web server with a named volume for its content, a health check, and a restart policy. Save it as `compose.yaml`:

```yaml
services:
  web:
    image: docker.io/library/nginx:1.27
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:80"
    volumes:
      - web-content:/usr/share/nginx/html:ro
    healthcheck:
      test: ["CMD", "curl", "--fail", "http://localhost/"]
      interval: 30s
      timeout: 5s
      retries: 3

volumes:
  web-content:
```

`nerdctl` defaults to the `default` namespace, as [Namespaces](#namespaces) explains, which is correct here: this stack does not run under Kubernetes, so it never needs `-n k8s.io`. Start it:

```console
$ sudo nerdctl compose up -d
```

Confirm the container reports healthy:

```console
$ sudo nerdctl compose ps
```

Prove the service answers:

```console
$ curl --fail http://127.0.0.1:8080/
```

This stack is a lab starting point. For production, put TLS in front of the service (see the [TLS Certificates manual](/docs/tls_certificates/)), pass credentials through a secrets manager rather than inline values (see the [Secrets manual](/docs/secrets/)), and decide how the named volume's data is backed up (see the [Backup and Recovery manual](/docs/backup_recovery/)). On a development machine, [Rootless containerd](#rootless-containerd) below runs the same compose file without root at all.

## Inspecting a Running Container Without Docker

These are the `docker ps`, `docker inspect` and `docker logs` equivalents on a node that has only containerd.

List running pods as the kubelet sees them:

```console
$ sudo crictl pods
```

List containers, including exited ones:

```console
$ sudo crictl ps -a
```

Show a pod's full status and configuration:

```console
$ sudo crictl inspectp <pod-id>
```

Show a container's full status and configuration:

```console
$ sudo crictl inspect <container-id>
```

Read a container's logs:

```console
$ sudo crictl logs <container-id>
```

Follow the log, starting from the last 100 lines:

```console
$ sudo crictl logs -f --tail=100 <container-id>
```

Run a command inside a running container:

```console
$ sudo crictl exec -it <container-id> sh
```

Show live resource usage per container:

```console
$ sudo crictl stats
```

For a container's process list outside the CRI's view, go to `ctr`; on a Kubernetes node the task ID is the CRI container ID:

```console
$ sudo ctr -n k8s.io task ps <container-id>
```

`ctr task ps` lists the host PIDs of the processes inside the container, which helps when `crictl exec` cannot start, for example because the image has no shell.

## The Configuration File: config.toml

containerd reads `/etc/containerd/config.toml`. Every setting has a default, so the file holds only what you change, and each setting belongs to a **plugin**, a named component such as the CRI image service or the overlayfs snapshotter.

Generate the full default as a starting point:

```console
$ containerd config default | sudo tee /etc/containerd/config.toml
```

Print the configuration containerd is running with, merged with its defaults:

```console
$ sudo containerd config dump
```

The file starts with a version header. containerd 2.x writes `version = 3`. It still reads a `version = 2` file from a 1.x install and converts it in memory, but the CRI plugin was split in two, so a setting you look for under the old name is not where you expect it:

| Setting | containerd 1.x (`version = 2`) | containerd 2.x (`version = 3`) |
| --- | --- | --- |
| Registry `config_path`, snapshotter, pinned sandbox image | `plugins."io.containerd.grpc.v1.cri".registry` and `plugins."io.containerd.grpc.v1.cri".containerd` | `plugins."io.containerd.cri.v1.images"` |
| Runtimes, `SystemdCgroup`, CNI | `plugins."io.containerd.grpc.v1.cri".containerd.runtimes` and `plugins."io.containerd.grpc.v1.cri".cni` | `plugins."io.containerd.cri.v1.runtime"` |

TOML accepts single or double quotes around the plugin names; the upstream examples use both.

### The Cgroup Driver

The **cgroup driver** decides who creates the cgroups that hold each container: the `cgroupfs` driver writes them directly, the `systemd` driver asks systemd to. containerd defaults to `cgroupfs`. On a host that boots with systemd, use the `systemd` driver, so that one manager owns the cgroup tree; Kubernetes documents that nodes running two managers can become unstable under resource pressure. The kubelet and containerd must use the same driver. With containerd 2.x, the kubelet asks containerd which driver it uses (the `RuntimeConfig` CRI call), so containerd's setting decides for both; with containerd 1.x, the kubelet falls back to its own `cgroupDriver` setting, and you set both.

Set the `systemd` driver for runc in containerd 2.x:

```toml
version = 3

[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.runc.options]
  SystemdCgroup = true
```

In containerd 1.x the same key sits under `plugins."io.containerd.grpc.v1.cri".containerd.runtimes.runc.options`; also set `cgroupDriver: systemd` in the kubelet's `KubeletConfiguration`.

:::caution
Change the cgroup driver before a node joins a cluster. On a node that already runs pods, switching drivers can break re-creation of the existing pod sandboxes, and restarting the kubelet may not fix it. Drain the node before you change it.
:::

Restart containerd after any `config.toml` change; it does not reload the file on its own. Running containers keep running through the restart:

```console
$ sudo systemctl restart containerd
```

## Registry Mirrors and Private Registries

Pulls from the CRI plugin, `ctr` and `nerdctl` all read per-registry settings from a directory of `hosts.toml` files. The old way, inline `registry.mirrors` and `registry.configs` tables in `config.toml`, is deprecated.

Point the CRI plugin at the directory in `config.toml` (containerd 2.x name shown; 1.x uses `plugins."io.containerd.grpc.v1.cri".registry`), then restart containerd once:

```toml
[plugins."io.containerd.cri.v1.images".registry]
  config_path = "/etc/containerd/certs.d"
```

Make a directory named for the registry host:

```console
$ sudo mkdir -p /etc/containerd/certs.d/docker.io
```

Write its `hosts.toml`, here sending Docker Hub pulls to a mirror first:

```toml
# /etc/containerd/certs.d/docker.io/hosts.toml
server = "https://registry-1.docker.io"

[host."https://mirror.example.test"]
  capabilities = ["pull", "resolve"]
```

Hosts listed as `[host."..."]` entries are tried in order, and containerd falls back to the `server` if they all fail. To use only the mirror and never fall back, make the mirror itself the `server`. Changes under `certs.d` take effect on the next pull, without a restart.

For a registry with a port, name the directory `registry.example.test:5000` or `registry.example.test_5000_`; containerd looks for the underscore form first and then the colon form. A directory named `_default` applies to every registry that has no directory of its own. A private CA goes in the same file as `ca = "/etc/containerd/certs.d/<host>/ca.crt"` under the host entry; the [Harbor Field Manual](/docs/harbor/) shows a full example with a pull-through cache.

For a registry that needs credentials, Kubernetes is the right place to put them: a pod's `imagePullSecrets` travels from the kubelet to the CRI plugin with every pull, and credentials passed that way take precedence over anything in `config.toml`. Node-wide credentials in `config.toml` are deprecated, store the password in plain text, and serve only pulls that arrive without credentials, such as a `crictl pull` run by hand:

```toml
[plugins."io.containerd.cri.v1.images".registry.configs."registry.example.test".auth]
  username = "<user>"
  password = "<password>"
```

## Debugging ImagePullBackOff From the Node

`kubectl describe pod` gives you the Kubernetes-side symptom (see the [Kubernetes Field Manual](/docs/kubernetes/)). These commands find out why the node itself cannot complete the pull.

Confirm the exact image reference the pod asks for:

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.containers[*].image}'
```

Reproduce the pull on the node, outside Kubernetes:

```console
$ sudo crictl pull <image>
```

A failure here is the node's own answer: a typo in the tag, a registry this node cannot reach, an untrusted certificate, or missing credentials. You can keep narrowing it down without touching Kubernetes.

A manual `crictl pull` carries no `imagePullSecrets`, so an authentication failure here is expected for a private image. Test the credential itself by passing it; `crictl` prompts for the password:

```console
$ sudo crictl pull --username <user> <image>
```

Check whether the node already has the image, which rules out the pull entirely:

```console
$ sudo crictl images | grep <image-name>
```

If `crictl pull` hangs or times out, read the daemon's log for the attempt:

```console
$ sudo journalctl -u containerd --since "10 min ago" | grep -i pull
```

## Garbage Collection and Disk Pressure

containerd removes content and snapshot layers on its own once no image or container references them. What fills a node's disk is images the kubelet still keeps, and container logs.

See how much space image content and unpacked snapshots take:

```console
$ sudo du -sh /var/lib/containerd/io.containerd.content.v1.content /var/lib/containerd/io.containerd.snapshotter.v1.overlayfs
```

The kubelet, not containerd, decides when to delete unused images, based on disk usage. These `KubeletConfiguration` fields drive it:

| Kubelet Setting | Default | Meaning |
| --- | --- | --- |
| `imageGCHighThresholdPercent` | 85 | Disk usage at which image garbage collection always runs. |
| `imageGCLowThresholdPercent` | 80 | The usage garbage collection tries to bring the disk back down to. |
| `imageMinimumGCAge` | `2m` | How long an unused image must sit before it can be removed. |
| `imageMaximumGCAge` | `0s` (off) | Remove images unused for this long, whatever the disk usage. |

The kubelet removes the least recently used images first until usage drops to the low threshold. If a node reaches the kubelet's disk eviction threshold before image garbage collection frees enough, lower `imageGCHighThresholdPercent` so collection starts earlier.

Container logs are a separate budget. The kubelet tells containerd to write each container's stdout and stderr under `/var/log/pods/`, and rotates them at `containerLogMaxSize` (default `10Mi`) keeping `containerLogMaxFiles` (default 5) per container.

Free image space by hand, outside the kubelet's cycle:

```console
$ sudo crictl rmi --prune
```

`crictl rmi --prune` removes only images no container uses. It does not evict pods and does not touch logs.

## Rootless containerd

containerd can run as an ordinary user inside a user namespace, the same model as [Docker's rootless mode](/docs/docker/#rootful-and-rootless). This suits development machines and nerdctl work, not Kubernetes nodes. The supported path is the setup tool that ships with nerdctl, run as your own user:

```console
$ containerd-rootless-setuptool.sh install
```

It creates a containerd user service and a socket under `$XDG_RUNTIME_DIR`; `nerdctl` finds it automatically when you run it without `sudo`.

## When It Breaks

### ImagePullBackOff or ErrImagePull

Follow [Debugging ImagePullBackOff From the Node](#debugging-imagepullbackoff-from-the-node) above. Check in this order: the image reference, a manual pull, the credential, then the containerd log.

### crictl or kubeadm Reports an Unknown Runtime Service

Symptom: `rpc error: code = Unimplemented desc = unknown service runtime.v1.RuntimeService` from `crictl` or from `kubeadm init` preflight checks.

The CRI plugin is not running. The usual cause is the `containerd.io` package's `config.toml`, which disables it. Check for the line:

```console
$ grep disabled_plugins /etc/containerd/config.toml
```

:::caution
Overwriting `config.toml` discards any settings you added. Copy it aside first.
:::

Replace the file with the full default, which enables CRI, then set `SystemdCgroup = true` as in [The Cgroup Driver](#the-cgroup-driver) and restart containerd:

```console
$ containerd config default | sudo tee /etc/containerd/config.toml
```

An older `crictl` reporting `unknown service runtime.v1alpha2.RuntimeService` is too old for the runtime: containerd 2.x serves only the CRI `v1` API. Upgrade `crictl` to match your Kubernetes version.

### crictl Cannot Connect to the Runtime

Symptom: `connect: connection refused`, `no such file or directory` on the socket, or a long pause while `crictl` tries its default endpoints.

Show the socket `crictl` is configured to use:

```console
$ cat /etc/crictl.yaml
```

Confirm containerd is running and listening:

```console
$ systemctl status containerd
```

A mismatched socket path is the most common cause. k3s and RKE2 run their own containerd at `/run/k3s/containerd/containerd.sock`; point `crictl` there with `crictl config --set runtime-endpoint=`.

### Container Will Not Start, No Shell to Debug With

Symptom: `crictl exec` fails with `executable file not found` on a distroless or scratch-based image.

Drop to containerd's process view instead of the CRI's:

```console
$ sudo ctr -n k8s.io task ps <container-id>
```

If the image ships no shell, you cannot exec into it at all. Attach an ephemeral debug container with `kubectl debug` instead; containerd has no equivalent on its own.

### Node Fills Up Despite Image Garbage Collection

Symptom: disk usage keeps climbing even though `crictl images` looks reasonable.

Compare containerd's storage with the pod logs; image garbage collection bounds neither the logs nor the writable layers of running containers:

```console
$ sudo du -sh /var/lib/containerd /var/log/pods
```

Large `/var/log/pods` points at log rotation settings in the kubelet. Large snapshot directories with few images point at containers writing heavily inside their own filesystem instead of to a volume.

### nerdctl Compose Cannot Create a Network

Symptom: `nerdctl compose up` fails while creating the stack's network, or the containers start with no network at all.

`nerdctl` builds container networks through the CNI (Container Network Interface) plugin binaries, the same ones a release tarball install does not provide on its own, as [Install and Check](#install-and-check) notes. Confirm they are present:

```console
$ ls /opt/cni/bin
```

Install the CNI plugin binaries from the containerd project's release, or use the `nerdctl-full` bundle, which includes them, and retry.

### Registry Mirror Silently Not Used

Symptom: pulls succeed, but traffic goes to the public registry instead of the configured mirror.

Confirm `config_path` is set in the running configuration, not only in a file you edited after the daemon last started:

```console
$ sudo containerd config dump | grep config_path
```

Confirm the `hosts.toml` directory name matches the registry host exactly, including any port. A typo in the directory name makes containerd fall through to its default behavior without an error.

## Quick Reference

| Task | Command |
| --- | --- |
| Version | `containerd --version` |
| Running configuration | `sudo containerd config dump` |
| Default configuration | `containerd config default \| sudo tee /etc/containerd/config.toml` |
| Set crictl's socket | `sudo crictl config --set runtime-endpoint=unix:///run/containerd/containerd.sock` |
| Pods and containers | `sudo crictl pods` and `sudo crictl ps -a` |
| Container details | `sudo crictl inspect <container-id>` |
| Container logs | `sudo crictl logs --tail=100 <container-id>` |
| Test a pull from the node | `sudo crictl pull <image>` |
| Remove unused images | `sudo crictl rmi --prune` |
| Namespaces | `sudo ctr namespaces ls` |
| Kubernetes images through ctr | `sudo ctr -n k8s.io images ls` |
| Import a tar for Kubernetes | `sudo ctr -n k8s.io images import image.tar` |
| Process list in a container | `sudo ctr -n k8s.io task ps <container-id>` |
| Docker-style listing | `sudo nerdctl -n k8s.io ps -a` |
| Deploy a Compose stack | `sudo nerdctl compose up -d` |

| File, Path or Setting | Purpose |
| --- | --- |
| `/etc/containerd/config.toml` | Daemon configuration; restart after changes. |
| `/run/containerd/containerd.sock` | The API socket (k3s and RKE2: `/run/k3s/containerd/containerd.sock`). |
| `/etc/containerd/certs.d/<host>/hosts.toml` | Mirrors, CA and TLS settings per registry; no restart needed. |
| `/etc/crictl.yaml` | crictl's endpoint and timeout. |
| `/var/lib/containerd` | Content store and snapshots. |
| `/var/log/pods` | Kubernetes container logs. |
| `SystemdCgroup = true` | Use the systemd cgroup driver; must match the kubelet. |
| `disabled_plugins = ["cri"]` | CRI off; remove it on a Kubernetes node. |

## Sources

- [containerd documentation](https://containerd.io/docs/): getting started, configuration and the plugin model.
- [containerd releases](https://github.com/containerd/containerd/releases) and [RELEASES.md](https://github.com/containerd/containerd/blob/main/RELEASES.md): current versions and dates, the 2.3 LTS line, support windows, and the Kubernetes compatibility table.
- [CRI plugin config guide](https://github.com/containerd/containerd/blob/main/docs/cri/config.md): config version 3, the split CRI plugin names, `SystemdCgroup` and the snapshotter.
- [Registry hosts configuration](https://github.com/containerd/containerd/blob/main/docs/hosts.md): `config_path`, `hosts.toml`, port handling, `_default`, and reload behavior.
- [CRI registry credentials](https://github.com/containerd/containerd/blob/main/docs/cri/registry.md): the deprecated `registry.configs` auth and its precedence below CRI-supplied credentials.
- [Getting started with containerd](https://github.com/containerd/containerd/blob/main/docs/getting-started.md): installation from release tarballs or `containerd.io` packages, runc and CNI.
- [Docker's containerd packaging](https://github.com/docker/containerd-packaging): the `containerd.io` default `config.toml` with CRI disabled.
- [crictl user guide](https://github.com/kubernetes-sigs/cri-tools/blob/master/docs/crictl.md) and [Debugging Kubernetes nodes with crictl](https://kubernetes.io/docs/tasks/debug/debug-cluster/crictl/): commands, endpoints and `/etc/crictl.yaml`.
- [nerdctl](https://github.com/containerd/nerdctl), its [Compose guide](https://github.com/containerd/nerdctl/blob/main/docs/compose.md) and its [rootless guide](https://github.com/containerd/nerdctl/blob/main/docs/rootless.md): the Docker-compatible client, `nerdctl compose`, and `containerd-rootless-setuptool.sh`.
- [Kubelet configuration (v1beta1)](https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/) and [Logging architecture](https://kubernetes.io/docs/concepts/cluster-administration/logging/): image garbage collection and container log rotation defaults.
- [Container runtimes](https://kubernetes.io/docs/setup/production-environment/container-runtimes/): why the kubelet and runtime must share a cgroup driver, `RuntimeConfig` detection, and changing drivers on a joined node.

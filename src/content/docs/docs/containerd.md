---
title: "containerd Field Manual"
description: "containerd on a Kubernetes or Docker node: ctr, crictl and nerdctl, namespaces, config.toml format 4, registry hosts.toml, image garbage collection, and ImagePullBackOff from the inside."
sidebar:
  label: "containerd"
  order: 21
---

Download the [containerd PDF](/field-manuals/containerd.pdf) for offline use, the [EPUB](/field-manuals/epub/containerd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#containerd-field-manual).

## About This Manual

Use this manual to inspect and configure containerd on a Linux node, including nodes without Docker. It explains which client to use, how to find the images and containers Kubernetes runs, the `config.toml` settings that matter (the cgroup driver, the CRI plugin, registry mirrors, credentials and proxies), and how to diagnose registry and disk-pressure failures. It assumes you know what images, registries and rootless containers are; the [Docker Field Manual](/docs/docker/) explains them, and the [Kubernetes Field Manual](/docs/kubernetes/) covers the cluster side of the same failures. Writing containerd plugins and the Go client API are out of scope.

- If a pod is stuck in `ImagePullBackOff`, go to [Find Why a Node Cannot Pull an Image](#find-why-a-node-cannot-pull-an-image).
- To see what runs on a node that has no Docker, go to [Inspect Running Containers Without Docker](#inspect-running-containers-without-docker).
- To prepare a new Kubernetes node, read [Install containerd and Check It Runs](#install-containerd-and-check-it-runs), then [The Configuration File: config.toml](#the-configuration-file-configtoml).

It was written against **containerd 2.4.3** (released 2026-12-03), with the long-term-support line **2.3** (2.3.8, released the same day) in mind. Both lines generate the `version = 4` configuration format. Where containerd 1.7 differs in a way you still meet in the field, the difference is noted inline. The clients covered are **crictl 1.37.0** (from cri-tools, released 2026-09-01) and **nerdctl 2.4.3** (released 2026-12-04). Commands were checked against the containerd documentation, the containerd, cri-tools and nerdctl repositories, and kubernetes.io on 2026-12-12. Sample output appears only where it is deterministic. The `$` is the shell prompt; do not type it. Placeholders sit in angle brackets.

## Purpose and Scope

containerd is a daemon (a background service) that runs containers on a Linux host. It pulls images from registries, stores them, unpacks them into filesystems, and starts and supervises containers. Docker Engine and Kubernetes both hand this work to containerd instead of doing it themselves. On most Linux hosts that run containers, containerd is the process that does the work, even when you never type its name.

Here is what happens when Kubernetes starts a pod that runs the `nginx` image on a node:

1. The **kubelet**, the Kubernetes agent on every node, asks containerd to pull `nginx`.
2. containerd downloads the image's layers and stores them as files in its **content store** under `/var/lib/containerd`.
3. A **snapshotter**, `overlayfs` by default, unpacks those layers into a filesystem the container can use.
4. containerd starts a small **shim** process for the container. The shim calls **runc**, which asks the kernel to create the container.

Each part of that chain has a job you meet again later in this manual:

- **runc** is the low-level runtime. It follows the OCI (Open Container Initiative) runtime specification, the industry standard for how a container is created. It asks the kernel for the container's Linux namespaces (its private view of processes, network and mounts) and its **cgroups** (control groups, which limit and count the CPU and memory a group of processes uses).
- The **shim**, `containerd-shim-runc-v2`, keeps the container running and holds its exit status. Because the shim, not containerd, is the container's parent, restarting containerd does not stop running containers.
- A **pod sandbox** is how Kubernetes holds a pod together. containerd starts a small `pause` container first, which owns the pod's network namespace, and the pod's other containers join it.

Several clients drive the same daemon over one socket, `/run/containerd/containerd.sock`:

| Client | How It Talks to containerd | containerd Namespace |
| --- | --- | --- |
| Kubernetes kubelet | The **CRI** (Container Runtime Interface), the API Kubernetes defines for runtimes. It uses gRPC, a remote procedure call protocol, and containerd's built-in CRI plugin serves it. | `k8s.io` |
| Docker Engine (`dockerd`) | containerd's native API | `moby` |
| `nerdctl` and `ctr` | containerd's native API | `default`, unless you pass `--namespace` |

A **namespace** in this table is containerd's own partition, not a Linux kernel namespace. Each client sees only the images and containers in its namespace. For example, Docker's containers and Kubernetes' pods can share one containerd daemon, and neither sees the other's containers. The kubelet has talked to containerd directly since Kubernetes 1.24 removed **dockershim**, the adapter that let it drive Docker.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/containerd-light.svg" alt="containerd on one Linux node, in three lanes. In the Clients lane, the kubelet talks to containerd over the CRI in the k8s.io namespace, and dockerd, nerdctl and ctr use the native API in the moby and default namespaces. All of them reach the same daemon on containerd.sock. A pod start then runs in order: 1, the kubelet asks containerd over the CRI; 2, containerd pulls the image layers into its content store under /var/lib/containerd; 3, the overlayfs snapshotter unpacks them into a filesystem; 4, containerd starts a shim, containerd-shim-runc-v2. The shim calls runc, the OCI runtime, which creates the container inside the pod, where a pause container holds the pod's network namespace. The shim, not containerd, is the container's parent, so containers keep running when containerd restarts." width="760" height="462" loading="lazy" />
  <img class="fig-d" src="/diagrams/containerd-dark.svg" alt="" aria-hidden="true" width="760" height="462" loading="lazy" />
  <figcaption>Every client reaches the same daemon through containerd.sock, each in its own namespace. The red path is a pod start in order; the shim, not containerd, stays the container's parent.</figcaption>
</figure>

## Install containerd and Check It Runs

Before you use any client, confirm that containerd is installed, running, and serving the plugins you need. Two packagings are common, and they differ in one setting that matters for Kubernetes:

- The `containerd.io` DEB and RPM packages are built by Docker. They include runc, and they ship a `config.toml` with the CRI plugin turned off (`disabled_plugins = ["cri"]`). Kubernetes cannot use containerd until you turn CRI back on.
- The containerd project's own release tarballs install under `/usr/local`. You install runc, the systemd unit file, and the CNI plugins separately. The CNI (Container Network Interface) plugins are the binaries that connect containers to a network.

Kubernetes distributions such as k3s and RKE2 bundle their own containerd, with their own paths.

Print the installed version:

```console
$ containerd --version
```

The output names the version, such as `v2.4.3`, followed by the commit it was built from.

Check that the daemon is running:

```console
$ systemctl status containerd
```

If the service is not enabled (a tarball install leaves this to you), enable it at boot and start it now:

```console
$ sudo systemctl enable --now containerd
```

`ctr` and `crictl` need root, because root owns the socket. Confirm the daemon answers. The output has a `Client` and a `Server` part; an error in place of the `Server` part means the daemon is not answering on the socket:

```console
$ sudo ctr version
```

On a Kubernetes node, confirm the CRI plugins loaded. Each row ends in a status: `ok` means the plugin loaded, `skip` means the plugin reported at startup that it does not apply, and `error` means it failed to load. A plugin listed in `disabled_plugins` does not appear at all:

```console
$ sudo ctr plugins ls | grep cri
```

The required `cri` rows must be present and show `ok`. Missing rows can mean the plugin is in `disabled_plugins`; a `skip` or `error` row needs the matching message in `sudo journalctl -u containerd`. Check both before you decide why the plugin is not running; [crictl or kubeadm Reports an Unknown Runtime Service](#crictl-or-kubeadm-reports-an-unknown-runtime-service) has the fix. A Kubernetes node also needs the systemd cgroup driver, which [The Cgroup Driver](#the-cgroup-driver) sets.

## Client Selection: `ctr`, `crictl` or `nerdctl`

With the daemon running, you need a client to talk to it. Three command-line clients exist, and they are not interchangeable:

| Tool | Ships With | Speaks | Use It For |
| --- | --- | --- | --- |
| `ctr` | containerd itself | containerd's native API | Low-level debugging of containerd internals: the content store, snapshots and tasks. The containerd project describes it as an unsupported debug and administrative client. |
| `crictl` | cri-tools (separate install) | The CRI, the same API the kubelet uses | Debugging what Kubernetes sees: pods, containers and images, through the exact interface the kubelet uses. It works against any CRI runtime, not only containerd. Match its minor version to your Kubernetes version. |
| `nerdctl` | The containerd project (separate install) | containerd's native API, with a Docker-compatible command line | Everyday container work on a containerd host when you want `docker run`, `docker ps` and `docker compose up` habits without Docker installed. |

On a Kubernetes node, use `crictl` first, because it shows the same view the kubelet has. Use `nerdctl` to run or build something by hand outside Kubernetes. Use `ctr` only when neither shows you what you need, usually something about the content store or the snapshotter.

`crictl` needs to know which socket to use. Without a configured endpoint, it tries a list of default sockets in turn, which is deprecated and slow. Write the endpoint to `/etc/crictl.yaml` once:

```console
$ sudo crictl config --set runtime-endpoint=unix:///run/containerd/containerd.sock
```

## Namespaces: Why a Listing Looks Empty

`ctr` and `nerdctl` work in the containerd namespace you give them, and both use `default` unless you say otherwise. Kubernetes keeps everything in `k8s.io`. So a bare `ctr images ls` on a Kubernetes node shows nothing, even when the node holds dozens of images.

List containerd's namespaces:

```console
$ sudo ctr namespaces ls
```

List images in the Kubernetes namespace:

```console
$ sudo ctr -n k8s.io images ls
```

List running tasks in the Kubernetes namespace. A **task** is containerd's name for a container's running process:

```console
$ sudo ctr -n k8s.io tasks ls
```

`crictl` needs no namespace flag, because it goes through the CRI plugin, which always works in `k8s.io`. For `nerdctl`, pass `--namespace k8s.io` (or `-n k8s.io`) to see anything Kubernetes started. This lists every container Kubernetes started, including exited ones:

```console
$ sudo nerdctl -n k8s.io ps -a
```

## Deploy containerd

containerd is the runtime under a node, not a tool that deploys applications. It has no Helm chart or manifest of its own. To deploy an application to a Kubernetes cluster, use Helm or `kubectl` as the [Kubernetes Field Manual](/docs/kubernetes/) shows; the kubelet then drives containerd for you. The deployment method that applies here is Docker Compose, run with `nerdctl`, for an application that runs directly on a containerd host outside Kubernetes.

### With Docker Compose

`nerdctl compose` supports many Compose workflows, but not every field. Before you reuse a stack from another manual, check the compatibility list for your `nerdctl` version, especially for remote build contexts, external secrets and configs, and mount options. You need `nerdctl` and the CNI plugins on the host; the `nerdctl-full` release bundle includes both, along with the other tools `nerdctl` uses.

This stack runs one web server with a named volume for its content, a health check, and a restart policy. Save it as `compose.yaml`:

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

`nerdctl` uses the `default` namespace, as [Namespaces: Why a Listing Looks Empty](#namespaces-why-a-listing-looks-empty) explains. That is correct here: this stack does not run under Kubernetes, so it never needs `-n k8s.io`. Start the stack in the background from the directory that holds `compose.yaml`:

```console
$ sudo nerdctl compose up -d
```

List the stack's containers and confirm that `web` is running:

```console
$ sudo nerdctl compose ps
```

Confirm the service answers:

```console
$ curl --fail http://127.0.0.1:8080/
```

When you no longer need the stack, stop and remove its containers and network. The named volume and its data stay:

```console
$ sudo nerdctl compose down
```

This stack is a lab starting point. For production, put TLS in front of the service (see the [TLS Certificates manual](/docs/tls_certificates/)), pass credentials through a secrets manager instead of inline values (see the [Secrets manual](/docs/secrets/)), and decide how you back up the named volume's data (see the [Backup and Recovery manual](/docs/backup_recovery/)). On a development machine, [Run containerd Without Root](#run-containerd-without-root) runs the same compose file without root.

## Images: List, Pull, Remove and Import

Most node work starts with one question: does this node have the image? Image references, tags and digests work as the [Docker Field Manual](/docs/docker/#image-names-tags-and-digests) describes. containerd stores images per namespace: an image `crictl` pulls lands in `k8s.io`, where the kubelet uses it. An image pulled with `nerdctl` or `ctr` without `-n k8s.io` lands in `default`, where Kubernetes never sees it.

List images the way the kubelet sees them:

```console
$ sudo crictl images
```

Pull an image directly, without Kubernetes, to test whether the node itself can reach a registry:

```console
$ sudo crictl pull <image>
```

Remove one image:

```console
$ sudo crictl rmi <image>
```

Remove every image that no container uses:

```console
$ sudo crictl rmi --prune
```

List the same images with `nerdctl`, if you prefer the Docker-style commands:

```console
$ sudo nerdctl --namespace k8s.io images
```

A node with no registry access can still get images from a tar file. Make the tar on a connected machine with `docker save`, as the [Docker Field Manual](/docs/docker/#save-and-load-for-disconnected-hosts) shows, copy it to the node, and import it into the Kubernetes namespace:

```console
$ sudo ctr -n k8s.io images import image.tar
```

## Inspect Running Containers Without Docker

A Kubernetes node often has no Docker at all. These are the `docker ps`, `docker inspect` and `docker logs` equivalents, through `crictl`.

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

To see a container's processes from outside the CRI, use `ctr`. On a Kubernetes node, the `ctr` task ID is the same as the CRI container ID:

```console
$ sudo ctr -n k8s.io task ps <container-id>
```

`ctr task ps` lists the host PIDs (process IDs) of the processes inside the container. This helps when `crictl exec` cannot start, for example because the image has no shell.

## The Configuration File: config.toml

Everything so far reads containerd's state. To change how containerd behaves, edit its configuration file, `/etc/containerd/config.toml`. The file is TOML, a simple `key = value` format with `[section]` headers. Every setting has a default, so the file needs to hold only what you change. Each setting belongs to a **plugin**, a named part of containerd such as the CRI image service or the overlayfs snapshotter.

:::caution
The next command overwrites `/etc/containerd/config.toml`. Copy any existing file aside first if it holds settings you want to keep.
:::

Write the full default configuration as a starting point:

```console
$ containerd config default | sudo tee /etc/containerd/config.toml
```

Print the effective configuration loaded from disk, with imports and defaults merged in:

```console
$ sudo containerd config dump
```

`config dump` reads the files on disk; it does not query the running daemon. It shows what this binary would load, not whether the daemon has picked up an edit. After a `config.toml` change, restart containerd, check its journal and test the operation you changed.

The file starts with a version header. containerd 2.4.3 generates `version = 4`, and migrates older formats when it loads them. Format 3 (containerd 2.0) introduced the split CRI plugin names below; format 4 keeps those names and also moves server listener settings, such as the gRPC socket, into plugins. Keep the header your generated file has, and use the schema for your installed release. A `version = 2` file from a 1.x install is still read, but the CRI plugin was split in two in 2.x, so a setting you look for under its 1.x name is in a different place:

| Setting | containerd 1.x CRI names (`version = 2`) | containerd 2.x CRI names (`version = 3` and later) |
| --- | --- | --- |
| Registry `config_path`, snapshotter, pinned sandbox image | `plugins."io.containerd.grpc.v1.cri".registry`, `plugins."io.containerd.grpc.v1.cri".containerd` and, for `sandbox_image`, `plugins."io.containerd.grpc.v1.cri"` itself | `plugins."io.containerd.cri.v1.images"` |
| Runtimes, `SystemdCgroup`, CNI | `plugins."io.containerd.grpc.v1.cri".containerd.runtimes` and `plugins."io.containerd.grpc.v1.cri".cni` | `plugins."io.containerd.cri.v1.runtime"` |

TOML accepts single or double quotes around the plugin names; the upstream examples use both.

containerd reads the file only when it starts. Restart it after any `config.toml` change. Running containers keep running through the restart, because their shims hold them:

```console
$ sudo systemctl restart containerd
```

### The Cgroup Driver

The **cgroup driver** decides who creates the cgroups that hold each container. The `cgroupfs` driver writes them directly; the `systemd` driver asks systemd to create them. containerd defaults to `cgroupfs`. On a host that boots with systemd, use the `systemd` driver, so that one manager owns the cgroup tree. Kubernetes documents that a node with two managers can become unstable under resource pressure.

The kubelet and containerd must use the same driver. With containerd 2.x, the kubelet asks containerd which driver it uses (the `RuntimeConfig` CRI call), so containerd's setting decides for both. With containerd 1.x, the kubelet uses its own `cgroupDriver` setting, so you set both.

Set the `systemd` driver for runc in containerd 2.x. Edit this section in your existing `config.toml` and keep the version header the file already has:

```toml
[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.runc.options]
  SystemdCgroup = true
```

In containerd 1.x, the same key sits under `plugins."io.containerd.grpc.v1.cri".containerd.runtimes.runc.options`. Also set `cgroupDriver: systemd` in the kubelet's `KubeletConfiguration`.

:::caution
Change the cgroup driver before a node joins a cluster. On a node that already runs pods, switching drivers can break re-creation of the existing pod sandboxes, and restarting the kubelet may not fix it. Drain the node before you change it.
:::

Restart containerd after the change, as the previous section shows.

## Registry Mirrors and Private Registries

A node often cannot or should not pull straight from a public registry. It may need a **mirror** (a registry that holds copies of another registry's images), a private registry with its own certificate authority, or credentials. containerd reads these per-registry settings from a directory of `hosts.toml` files. Each client finds the directory its own way. The CRI plugin uses the `config_path` set below. `ctr` uses the files only when you pass `--hosts-dir /etc/containerd/certs.d` to its pull. Rootful `nerdctl` reads `/etc/containerd/certs.d` by default; rootless `nerdctl` reads `~/.config/containerd/certs.d`. The clients can share one set of host files, but configuring the CRI plugin alone does not configure the others. The old way, inline `registry.mirrors` and `registry.configs` tables in `config.toml`, is deprecated.

Point the CRI plugin at the directory in `config.toml`, then restart containerd once. The containerd 2.x name is shown; 1.x uses `plugins."io.containerd.grpc.v1.cri".registry`:

```toml
[plugins."io.containerd.cri.v1.images".registry]
  config_path = "/etc/containerd/certs.d"
```

Make a directory named for the registry host:

```console
$ sudo mkdir -p /etc/containerd/certs.d/docker.io
```

Write its `hosts.toml`. This one sends Docker Hub pulls to a mirror first:

```toml
# /etc/containerd/certs.d/docker.io/hosts.toml
server = "https://registry-1.docker.io"

[host."https://mirror.example.test"]
  capabilities = ["pull", "resolve"]
```

containerd tries the `[host."..."]` entries in order, and falls back to the `server` if they all fail. To use only the mirror and never fall back, make the mirror itself the `server`. Changes under `certs.d` take effect on the next pull, without a restart.

Three naming rules cover the cases you meet most:

- For a registry with a port, name the directory `registry.example.test:5000` or `registry.example.test_5000_`. containerd looks for the underscore form first, then the colon form.
- A directory named `_default` applies to every registry that has no directory of its own.
- The directory name must match the registry host exactly. A misspelled directory gives no error; containerd ignores it.

For a registry whose certificate a private certificate authority (CA) signed, put the CA certificate in the registry's directory and point the host entry at it:

```toml
# /etc/containerd/certs.d/registry.example.test/hosts.toml
server = "https://registry.example.test"

[host."https://registry.example.test"]
  ca = "/etc/containerd/certs.d/registry.example.test/ca.crt"
```

The [Harbor Field Manual](/docs/harbor/) shows a full example with a pull-through cache, and the [TLS Certificates manual](/docs/tls_certificates/) covers making and trusting a CA.

For a registry that needs credentials, put them in Kubernetes. A pod's `imagePullSecrets` travels from the kubelet to the CRI plugin with every pull, and credentials passed that way take precedence over anything in `config.toml`. Node-wide credentials in `config.toml` are deprecated, store the password in plain text, and serve only pulls that arrive without credentials, such as a `crictl pull` you run by hand:

```toml
[plugins."io.containerd.cri.v1.images".registry.configs."registry.example.test".auth]
  username = "<user>"
  password = "<password>"
```

## Pull Images Through an HTTP Proxy

On a network where outbound traffic must go through an HTTP proxy, the containerd daemon needs the proxy settings. The daemon makes the registry connections for every pull that Kubernetes or `crictl` asks for, so setting `HTTP_PROXY` in your shell changes nothing for those pulls. Give the settings to the containerd service with a systemd drop-in file, a small file that adds to the service's unit without editing it.

Create the drop-in directory:

```console
$ sudo mkdir -p /etc/systemd/system/containerd.service.d
```

Save this as `/etc/systemd/system/containerd.service.d/http-proxy.conf`. `NO_PROXY` lists the addresses that must not go through the proxy; on a Kubernetes node, include the node, pod and Service address ranges and the cluster's internal domain names so that traffic inside the cluster stays direct:

```ini
[Service]
Environment="HTTP_PROXY=http://proxy.example.test:3128"
Environment="HTTPS_PROXY=http://proxy.example.test:3128"
Environment="NO_PROXY=localhost,127.0.0.1,10.0.0.0/8,.svc,.cluster.local,registry.example.test"
```

Tell systemd to read the new file:

```console
$ sudo systemctl daemon-reload
```

Restart containerd so it starts with the proxy settings:

```console
$ sudo systemctl restart containerd
```

Confirm the service now carries the settings:

```console
$ systemctl show containerd --property=Environment
```

## Find Why a Node Cannot Pull an Image

When a pod shows `ImagePullBackOff` or `ErrImagePull`, `kubectl describe pod` gives you the Kubernetes side of the problem (see [Image Will Not Pull](/docs/kubernetes/#image-will-not-pull-imagepullbackoff) in the Kubernetes Field Manual). The steps below find out why the node itself cannot complete the pull.

From your workstation, confirm the exact image reference the pod asks for:

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.containers[*].image}'
```

On the node, repeat the pull outside Kubernetes:

```console
$ sudo crictl pull <image>
```

A failure here is the node's own answer, and the error text names the cause:

| Error Contains | Likely Cause | Fix |
| --- | --- | --- |
| `not found` or `manifest unknown` | Wrong image name or tag, or the image does not exist for this node's CPU architecture | Correct the reference in the pod spec. |
| `x509: certificate signed by unknown authority` | The registry uses a private CA that the node does not trust | Add the CA as in [Registry Mirrors and Private Registries](#registry-mirrors-and-private-registries). |
| `401 Unauthorized`, `authorization failed` or `pull access denied` | Missing or wrong credentials | Test the credential with the next command, then fix the pod's `imagePullSecrets`. |
| `no such host`, `i/o timeout` or `connection refused` | The node cannot resolve or reach the registry: DNS, firewall or proxy | Test DNS and the route from the node; on a proxied network, see [Pull Images Through an HTTP Proxy](#pull-images-through-an-http-proxy). |
| `429 Too Many Requests` | The registry's rate limit, common on Docker Hub | Pull through a mirror. |
| `no space left on device` | The node's disk is full | See [Garbage Collection and Disk Pressure](#garbage-collection-and-disk-pressure). |

A manual `crictl pull` carries no `imagePullSecrets`, so an authentication failure here is expected for a private image. Test the credential itself by passing it; `crictl` prompts for the password:

```console
$ sudo crictl pull --username <user> <image>
```

Check whether the node already has the image. A cached copy does not rule out a pull failure: with `imagePullPolicy: Always`, the kubelet still contacts the registry, so authentication, DNS and registry errors still apply. With `IfNotPresent`, confirm the cached entry matches the requested reference and platform, and read the pod's events for the pull policy in effect:

```console
$ sudo crictl images | grep <image-name>
```

If `crictl pull` hangs or times out with no clear error, read the daemon's log for the attempt:

```console
$ sudo journalctl -u containerd --since "10 min ago" | grep -i pull
```

## Garbage Collection and Disk Pressure

A node's disk fills with images, unpacked layers and logs. **Garbage collection** is the automatic removal of data nothing uses any more. containerd removes content and snapshot layers on its own once no image or container refers to them. What fills a node's disk is images the kubelet still keeps, and container logs.

See how much space image content and unpacked snapshots take:

```console
$ sudo du -sh /var/lib/containerd/io.containerd.content.v1.content /var/lib/containerd/io.containerd.snapshotter.v1.overlayfs
```

The kubelet, not containerd, decides when to delete unused images, based on disk usage. These `KubeletConfiguration` fields control it:

| Kubelet Setting | Default | Meaning |
| --- | --- | --- |
| `imageGCHighThresholdPercent` | 85 | Disk usage at which image garbage collection always runs. |
| `imageGCLowThresholdPercent` | 80 | The usage that garbage collection tries to bring the disk back down to. |
| `imageMinimumGCAge` | `2m` | How long an unused image must sit before it can be removed. |
| `imageMaximumGCAge` | `0s` (off) | Remove images unused for this long, whatever the disk usage. |

The kubelet removes the least recently used images first, until usage drops to the low threshold. For example, with the defaults, a node at 86 percent disk usage removes unused images until it reaches 80 percent. If a node reaches the kubelet's disk eviction threshold before image garbage collection frees enough space, lower `imageGCHighThresholdPercent` so that collection starts earlier.

Container logs are a separate budget. The kubelet tells containerd to write each container's standard output and standard error under `/var/log/pods/`. It rotates each log at `containerLogMaxSize` (default `10Mi`) and keeps `containerLogMaxFiles` (default 5) per container.

Free image space by hand, outside the kubelet's cycle:

```console
$ sudo crictl rmi --prune
```

`crictl rmi --prune` removes only images that no container uses. It does not evict pods and does not touch logs.

## Run containerd Without Root

containerd can run as an ordinary user inside a user namespace, the same model as [Docker's rootless mode](/docs/docker/#rootful-and-rootless). This suits development machines and `nerdctl` work, not Kubernetes nodes. The supported path is the setup tool that ships with `nerdctl` (the `nerdctl-full` bundle includes the tools it needs). Run it as your own user, without `sudo`:

```console
$ containerd-rootless-setuptool.sh install
```

It creates a containerd user service and a socket under `$XDG_RUNTIME_DIR`. `nerdctl` finds that socket automatically when you run it without `sudo`.

## Failure Modes and Fixes

Each entry below starts from what you see, lists the likely causes, gives the command that tells them apart, and gives the fix.

### ImagePullBackOff or ErrImagePull

Symptom: a pod stays in `ImagePullBackOff` or `ErrImagePull`.

Likely causes, most common first: a wrong image name or tag, missing credentials, a registry the node cannot reach, an untrusted certificate, or a full disk. Repeat the pull on the node to see the real error:

```console
$ sudo crictl pull <image>
```

Match the error to its cause and fix in [Find Why a Node Cannot Pull an Image](#find-why-a-node-cannot-pull-an-image).

### ctr or nerdctl Shows No Images or Containers

Symptom: `ctr images ls` or `nerdctl ps` prints an empty list on a node that runs pods.

The cause is almost always the containerd namespace. `ctr` and `nerdctl` use `default`, and Kubernetes uses `k8s.io`. List the namespaces that exist:

```console
$ sudo ctr namespaces ls
```

Repeat your listing command with `-n k8s.io` for Kubernetes, or `-n moby` for Docker. For example, run `sudo ctr -n k8s.io images ls`. If the list stays empty with the right namespace, the client is talking to a different containerd: k3s and RKE2 run their own, at the socket in the next entry. Pass that socket with `ctr --address <socket>`.

### crictl Cannot Connect to the Runtime

Symptom: `connect: connection refused`, `no such file or directory` on the socket, or a long pause while `crictl` tries its default sockets.

Likely causes: containerd is not running, or `crictl` points at the wrong socket. Show the socket `crictl` is configured to use:

```console
$ cat /etc/crictl.yaml
```

Confirm containerd is running:

```console
$ systemctl status containerd
```

A mismatched socket path is the most common cause. k3s and RKE2 run their own containerd at `/run/k3s/containerd/containerd.sock`; point `crictl` there with `crictl config --set runtime-endpoint=unix:///run/k3s/containerd/containerd.sock`. If containerd is not running, read its log with `sudo journalctl -u containerd -n 50 --no-pager`. [containerd Will Not Start After a Config Change](#containerd-will-not-start-after-a-config-change) covers the most common cause.

### crictl or kubeadm Reports an Unknown Runtime Service

Symptom: `rpc error: code = Unimplemented desc = unknown service runtime.v1.RuntimeService` from `crictl`, or from the `kubeadm init` preflight checks.

The CRI plugin is not running. The usual cause is the `containerd.io` package's `config.toml`, which turns it off. Check for the line:

```console
$ grep disabled_plugins /etc/containerd/config.toml
```

If the file holds only that line, replace the file with the full default, which turns CRI on. Copy the current file aside first:

```console
$ sudo cp /etc/containerd/config.toml /etc/containerd/config.toml.bak
```

:::caution
The next command overwrites `config.toml` and discards any settings you added to it.
:::

Write the full default configuration:

```console
$ containerd config default | sudo tee /etc/containerd/config.toml
```

If the file holds settings you want to keep, remove `"cri"` from the `disabled_plugins` list instead. Then set `SystemdCgroup = true` as in [The Cgroup Driver](#the-cgroup-driver), restart containerd, and confirm the `cri` rows show `ok` in `sudo ctr plugins ls`.

An older `crictl` that reports `unknown service runtime.v1alpha2.RuntimeService` is too old for the runtime: containerd 2.x serves only the CRI `v1` API. Upgrade `crictl` to match your Kubernetes version.

### containerd Will Not Start After a Config Change

Symptom: `systemctl status containerd` shows the service failed or restarting after you edited `config.toml`.

Likely causes: a TOML syntax error (a missing quote or bracket), a value of the wrong type, or a table header repeated in the file. Read the daemon's last log lines; the error names the file position or the setting:

```console
$ sudo journalctl -u containerd -n 50 --no-pager
```

Fix the line the log names, or restore the copy you made before the edit, then restart containerd. A setting placed under its 1.x plugin name in a `version = 3` or `version = 4` file may not stop the daemon, but it does not take effect either. Compare against `sudo containerd config dump` (the merged configuration from disk) and the table in [The Configuration File: config.toml](#the-configuration-file-configtoml).

### Pods Stay in ContainerCreating on a Disconnected Node

Symptom: new pods stay in `ContainerCreating`, and their events mention the sandbox image or a failed pull of a `pause` image.

Before any pod container starts, containerd must have the `pause` image that runs the pod sandbox. On a node with no route to the public registry, that pull fails. Show which sandbox image containerd uses (2.x prints `sandbox`, 1.x prints `sandbox_image`):

```console
$ sudo containerd config dump | grep -i sandbox
```

Check whether the node has that image:

```console
$ sudo crictl images | grep pause
```

Fix it one of two ways. Import the exact image and tag into `k8s.io` with `ctr -n k8s.io images import`, as [Images: List, Pull, Remove and Import](#images-list-pull-remove-and-import) shows. Or copy the image to a registry the node can reach and point containerd at it in `config.toml` (containerd 2.x shown; 1.x uses `sandbox_image` under `plugins."io.containerd.grpc.v1.cri"`), then restart containerd:

```toml
[plugins.'io.containerd.cri.v1.images'.pinned_images]
  sandbox = 'registry.example.test/pause:<tag>'
```

### Pulls Skip the Registry Mirror

Symptom: pulls succeed, but traffic goes to the public registry instead of the configured mirror.

Likely causes: `config_path` is not set, containerd has not restarted since it was set, or the `hosts.toml` directory name does not match the registry. Confirm `config_path` is set in the configuration containerd loads from disk:

```console
$ sudo containerd config dump | grep config_path
```

This reads the file, not the running daemon. If it is empty, set it. Either way, if you edited `config.toml` after the daemon last started, restart containerd and test a pull. If it is set, confirm the `hosts.toml` directory name matches the registry host exactly, including any port. A misspelled directory name gives no error; containerd ignores it and pulls from the registry directly.

### Node Disk Keeps Filling Up

Symptom: disk usage keeps climbing even though `crictl images` lists a reasonable number of images.

Image garbage collection does not limit the logs or the writable layers of running containers. Compare containerd's storage with the pod logs:

```console
$ sudo du -sh /var/lib/containerd /var/log/pods
```

A large `/var/log/pods` points at the kubelet's log rotation settings, `containerLogMaxSize` and `containerLogMaxFiles`. Large snapshot directories with few images point at containers that write heavily inside their own filesystem instead of to a volume; move that data to a volume.

### crictl exec Fails With Executable File Not Found

Symptom: `crictl exec` fails with `executable file not found` on a distroless or scratch-based image (an image built with no shell or tools, only the application).

The image ships no shell, so there is nothing to exec into. See the container's processes from containerd's view instead:

```console
$ sudo ctr -n k8s.io task ps <container-id>
```

To get a shell next to the container, attach an ephemeral debug container (a temporary container that you add to a running pod) with `kubectl debug`, as [Debug a Pod](/docs/kubernetes/#debug-a-pod) in the Kubernetes Field Manual shows. containerd has no equivalent of its own.

### nerdctl Compose Cannot Create a Network

Symptom: `nerdctl compose up` fails while it creates the stack's network, or the containers start with no network.

`nerdctl` builds container networks with the CNI plugin binaries, which a release tarball install does not provide, as [Install containerd and Check It Runs](#install-containerd-and-check-it-runs) notes. Confirm they are present:

```console
$ ls /opt/cni/bin
```

If the directory is missing or empty, install the CNI plugin binaries, or install the `nerdctl-full` bundle, which includes them, and retry.

## Quick Reference

These are the commands and paths from the body of this manual that you come back to most.

| Task | Command |
| --- | --- |
| Version | `containerd --version` |
| Daemon answers | `sudo ctr version` |
| CRI plugin loaded | `sudo ctr plugins ls \| grep cri` |
| Merged configuration from disk | `sudo containerd config dump` |
| Default configuration (overwrites the file) | `containerd config default \| sudo tee /etc/containerd/config.toml` |
| Apply a config change | `sudo systemctl restart containerd` |
| Daemon log | `sudo journalctl -u containerd -n 50 --no-pager` |
| Set crictl's socket | `sudo crictl config --set runtime-endpoint=unix:///run/containerd/containerd.sock` |
| Pods and containers | `sudo crictl pods` and `sudo crictl ps -a` |
| Container details | `sudo crictl inspect <container-id>` |
| Container logs | `sudo crictl logs -f --tail=100 <container-id>` |
| Test a pull from the node | `sudo crictl pull <image>` |
| Remove unused images | `sudo crictl rmi --prune` |
| Namespaces | `sudo ctr namespaces ls` |
| Kubernetes images through ctr | `sudo ctr -n k8s.io images ls` |
| Import a tar for Kubernetes | `sudo ctr -n k8s.io images import image.tar` |
| Process list in a container | `sudo ctr -n k8s.io task ps <container-id>` |
| Docker-style listing | `sudo nerdctl -n k8s.io ps -a` |
| Deploy a Compose stack | `sudo nerdctl compose up -d` |
| Remove a Compose stack | `sudo nerdctl compose down` |

| File, Path or Setting | Purpose |
| --- | --- |
| `/etc/containerd/config.toml` | Daemon configuration; restart after changes. |
| `/run/containerd/containerd.sock` | The API socket (k3s and RKE2: `/run/k3s/containerd/containerd.sock`). |
| `/etc/containerd/certs.d/<host>/hosts.toml` | Mirrors, CA and TLS settings per registry; no restart needed. |
| `/etc/systemd/system/containerd.service.d/http-proxy.conf` | Proxy settings for the daemon; `daemon-reload` and restart after changes. |
| `/etc/crictl.yaml` | crictl's endpoint and timeout. |
| `/var/lib/containerd` | Content store and snapshots. |
| `/var/log/pods` | Kubernetes container logs. |
| `SystemdCgroup = true` | Use the systemd cgroup driver; must match the kubelet. |
| `disabled_plugins = ["cri"]` | CRI off; remove it on a Kubernetes node. |
| `pinned_images` `sandbox` | The pod sandbox (`pause`) image; 1.x: `sandbox_image`. |

## Sources

- [containerd documentation](https://containerd.io/docs/): getting started, configuration and the plugin model.
- [containerd releases](https://github.com/containerd/containerd/releases) and [RELEASES.md](https://github.com/containerd/containerd/blob/main/RELEASES.md): current versions and dates, the 2.3 LTS line, support windows, and the Kubernetes compatibility table.
- [containerd-config.toml(5) for v2.4.3](https://github.com/containerd/containerd/blob/v2.4.3/docs/man/containerd-config.toml.5.md) and [the v2.4.3 config dump source](https://github.com/containerd/containerd/blob/v2.4.3/cmd/containerd/command/config.go): format 4, automatic migration of older formats, server listener plugins, and `config dump` loading the file from disk.
- [CRI plugin config guide](https://github.com/containerd/containerd/blob/main/docs/cri/config.md): config version 3, the split CRI plugin names, `SystemdCgroup`, cgroup driver detection, the pinned sandbox image and the snapshotter.
- [Registry hosts configuration](https://github.com/containerd/containerd/blob/main/docs/hosts.md): `config_path`, `hosts.toml`, `ca`, port handling, `_default`, reload behavior, and `ctr --hosts-dir`.
- [CRI registry credentials](https://github.com/containerd/containerd/blob/main/docs/cri/registry.md): the deprecated `registry.configs` auth and its precedence below CRI-supplied credentials.
- [Getting started with containerd](https://github.com/containerd/containerd/blob/main/docs/getting-started.md): installation from release tarballs or `containerd.io` packages, the systemd unit, runc and CNI.
- [Docker's containerd packaging](https://github.com/docker/containerd-packaging): the `containerd.io` default `config.toml` with CRI disabled.
- [crictl user guide](https://github.com/kubernetes-sigs/cri-tools/blob/master/docs/crictl.md) and [Debugging Kubernetes nodes with crictl](https://kubernetes.io/docs/tasks/debug/debug-cluster/crictl/): commands, endpoints and `/etc/crictl.yaml`.
- [nerdctl](https://github.com/containerd/nerdctl), its [Compose guide](https://github.com/containerd/nerdctl/blob/main/docs/compose.md) its [rootless guide](https://github.com/containerd/nerdctl/blob/main/docs/rootless.md) and its [registry guide](https://github.com/containerd/nerdctl/blob/main/docs/registry.md): the Docker-compatible client, `nerdctl compose` and its unimplemented fields, `containerd-rootless-setuptool.sh`, and the rootful and rootless `certs.d` locations.
- [Kubelet configuration (v1beta1)](https://kubernetes.io/docs/reference/config-api/kubelet-config.v1beta1/) and [Logging architecture](https://kubernetes.io/docs/concepts/cluster-administration/logging/): image garbage collection and container log rotation defaults.
- [Container runtimes](https://kubernetes.io/docs/setup/production-environment/container-runtimes/): why the kubelet and runtime must share a cgroup driver, `RuntimeConfig` detection, and changing drivers on a joined node.
- [systemd.exec](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html) and [systemd.unit](https://www.freedesktop.org/software/systemd/man/latest/systemd.unit.html): `Environment=` and drop-in directories used for the proxy settings.

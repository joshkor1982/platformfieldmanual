---
title: "containerd Field Manual"
description: "ctr, crictl, and nerdctl on a containerd node: images, namespaces, registries, and ImagePullBackOff from the inside."
sidebar:
  label: "containerd"
  order: 51
---

## About This Manual

containerd is the container runtime that actually pulls images, unpacks them, and starts and supervises containers; Docker and Kubernetes both sit on top of it rather than reimplementing that work themselves. This manual covers the tools you reach for when you are on a node and need to see what containerd itself is doing, separately from whatever orchestrator is calling it.

It was written against **containerd v2.4.3**, the current stable release as of 2026-12-09, including the config schema (`version = 3`) introduced in containerd v2.0. Commands were checked against the official containerd documentation and the containerd GitHub repository on 2026-12-09. Where containerd v1.x differs in a way you are likely to still meet it in the field, that is flagged inline. Placeholders sit in angle brackets.

Print the installed version:

```console
$ containerd --version
```

## Where containerd Sits

containerd implements the Container Runtime Interface (CRI) that Kubernetes speaks directly: the kubelet talks to containerd's CRI plugin over a Unix socket, with no Docker involved at all (dockershim was removed in Kubernetes v1.24). Docker Engine also runs on containerd underneath, through a separate `docker-containerd` wiring and its own `moby` namespace, so a host can run both Docker's containers and Kubernetes' pods on the same containerd daemon without them seeing each other.

```
Kubernetes kubelet  ──CRI──▶  containerd  ──▶  runc / another OCI runtime
Docker Engine        ──┘
```

Both paths end at an OCI runtime, almost always `runc`, which is the process that actually calls into the kernel to create the container. containerd's job in between is image management, storage, and supervising that runtime.

## ctr, crictl, and nerdctl: Which to Use When

Three CLIs talk to containerd, and they are not interchangeable:

| Tool | Ships with | Speaks | Use it for |
| --- | --- | --- | --- |
| `ctr` | containerd itself | containerd's native gRPC API | Low-level debugging of containerd internals: content store, snapshots, tasks. The containerd project's own docs call it unsupported for anything else. |
| `crictl` | cri-tools (separate install) | The CRI API, the same one kubelet uses | Debugging what Kubernetes sees: pods, containers, images, through the exact interface the kubelet uses. Works the same way against any CRI runtime, not just containerd. |
| `nerdctl` | containerd community (separate install) | containerd's native API, with a Docker-compatible CLI | Everyday container work on a containerd host when you want `docker run`, `docker ps`, `docker compose up` muscle memory without Docker installed. |

In practice: reach for `crictl` first on a Kubernetes node, because it shows the same world the kubelet sees. Reach for `nerdctl` when you want to run or build something by hand, outside Kubernetes. Reach for `ctr` only when `crictl` and `nerdctl` cannot show you what you need, typically something about containerd's content store or snapshotter layer itself.

## Namespaces

containerd partitions everything it manages into namespaces, so unrelated clients never see each other's containers or images in the same listing. Kubernetes containers live in the `k8s.io` namespace. Docker's containers live in a `moby` namespace. `ctr` defaults to the empty `default` namespace, which is why a bare `ctr images ls` on a Kubernetes node looks empty even though images clearly exist.

List containerd's namespaces:

```console
$ ctr namespaces ls
```

List images in the Kubernetes namespace:

```console
$ ctr -n k8s.io images ls
```

List running tasks (the actual running processes) in the Kubernetes namespace:

```console
$ ctr -n k8s.io tasks ls
```

`crictl` and `nerdctl --namespace k8s.io` read the same `k8s.io` namespace that the kubelet uses, which is why they show you Kubernetes' containers without needing `-n` spelled out every time; `crictl` hardcodes it, `nerdctl` needs `--namespace k8s.io` explicitly for anything Kubernetes started.

## Images

List images the way the kubelet sees them:

```console
$ crictl images
```

Pull an image directly, bypassing Kubernetes, to test whether the node itself can reach a registry:

```console
$ crictl pull <image>
```

Remove one image:

```console
$ crictl rmi <image>
```

Remove every image not in use by a running container:

```console
$ crictl rmi --prune
```

The Docker-shaped equivalents with `nerdctl`, if you prefer that surface:

```console
$ nerdctl --namespace k8s.io images
$ nerdctl --namespace k8s.io pull <image>
```

## Inspecting a Running Container Without Docker

The same triage you would run with `docker inspect` and `docker logs`, using only what a containerd node gives you.

List running pods and containers as the kubelet sees them:

```console
$ crictl pods
$ crictl ps
```

Show a pod's or a container's full status and config:

```console
$ crictl inspectp <pod-id>
$ crictl inspect <container-id>
```

Read a container's logs:

```console
$ crictl logs <container-id>
```

Follow the log, tailing recent lines:

```console
$ crictl logs -f --tail=100 <container-id>
```

Run a command inside a running container:

```console
$ crictl exec -it <container-id> sh
```

Show live resource usage per container:

```console
$ crictl stats
```

For a container's low-level process state, outside the CRI's view entirely, go to `ctr`:

```console
$ ctr -n k8s.io tasks ls
$ ctr -n k8s.io task ps <container-id>
```

`ctr task ps` lists the actual OS processes inside the container's namespace, which is useful when `crictl exec` itself cannot start, for example because the container's filesystem has no shell.

## The CRI Config: config.toml

containerd's own configuration lives at `/etc/containerd/config.toml`. Generate the current default as a starting point:

```console
$ containerd config default > /etc/containerd/config.toml
```

Print the config containerd is actually running with, merged with its defaults:

```console
$ containerd config dump
```

A config.toml starts with a version header. containerd v2.0 and later default to `version = 3`; a `version = 2` file from a 1.x install is read and converted automatically, but the plugin names differ between the two, which matters the moment you go looking for a setting and cannot find it:

| Setting | containerd 1.x (`version = 2`) | containerd 2.x (`version = 3`) |
| --- | --- | --- |
| CRI image/registry config | `plugins."io.containerd.grpc.v1.cri"` | `plugins."io.containerd.cri.v1.images"` (registry) and `plugins."io.containerd.cri.v1.runtime"` (runtime) |

Restart containerd after any config.toml change; it does not hot-reload:

```console
$ systemctl restart containerd
```

## Registry Mirrors and Private Registries

The old way, inline `registry.mirrors` and `registry.configs` blocks in `config.toml`, is deprecated. The current way points containerd at a directory of per-registry `hosts.toml` files instead.

Set the config path in `config.toml` (containerd 2.x plugin name shown; see the table above for 1.x):

```toml
[plugins."io.containerd.cri.v1.images".registry]
  config_path = "/etc/containerd/certs.d"
```

Make a directory named for the registry host, and write its `hosts.toml`:

```console
$ mkdir -p /etc/containerd/certs.d/docker.io
```

```toml
# /etc/containerd/certs.d/docker.io/hosts.toml
server = "https://registry-1.docker.io"

[host."https://mirror.example.org"]
  capabilities = ["pull", "resolve"]
```

A registry with a port in its name gets an underscore-escaped directory, so `myregistry.example.org:5000` becomes `/etc/containerd/certs.d/myregistry.example.org_5000_/hosts.toml`. Changes under `certs.d` take effect immediately; they do not need a containerd restart.

A mirror listed as a `[host."..."]` entry is tried first and containerd falls back to the registry's own `server` if it fails. To force only the mirror and never fall back, set the mirror itself as `server`.

For a registry that needs credentials, Kubernetes is almost always the right place to put them: a pod's `imagePullSecrets` travels through the kubelet to containerd's CRI plugin on every pull, and that always wins over anything in `config.toml`. Set node-wide credentials only for pulls that happen outside a Kubernetes pod spec, such as a `crictl pull` run by hand:

```toml
[plugins."io.containerd.cri.v1.images".registry.configs."myregistry.example.org".auth]
  username = "<user>"
  password = "<password>"
```

## Debugging ImagePullBackOff From the Node

`kubectl describe pod` tells you the Kubernetes-side symptom. These commands tell you why the node itself cannot complete the pull.

Confirm the exact image reference the pod is asking for:

```console
$ crictl inspectp <pod-id> | grep image
```

Reproduce the pull by hand, on the node, outside Kubernetes:

```console
$ crictl pull <image>
```

A reproduced failure here is the node's own answer: a typo in the tag, a registry that is unreachable from this node specifically, or missing credentials, and you do not need to touch Kubernetes to keep narrowing it down.

Check whether the node believes it already has the image, which rules out a pull issue entirely:

```console
$ crictl images | grep <image-name>
```

If `crictl pull` itself hangs or times out, check the daemon's own logs for the attempt:

```console
$ journalctl -u containerd --since "10 min ago" | grep -i pull
```

Confirm `crictl` is even talking to the right socket; a wrong endpoint produces a generic RPC error that looks unrelated to images:

```console
$ cat /etc/crictl.yaml
```

```
runtime-endpoint: unix:///run/containerd/containerd.sock
image-endpoint: unix:///run/containerd/containerd.sock
```

:::note
If a pod's `imagePullSecrets` is correct but a manual `crictl pull` of the same image fails for lack of credentials, that is expected: `crictl pull` carries no Kubernetes secret with it. Reproducing a credential failure this way only proves the node can or cannot reach the registry network-wise; test the credential itself with `nerdctl login` or a raw `curl` against the registry's auth endpoint instead.
:::

## Garbage Collection and Disk Pressure

containerd frees content and snapshot layers it knows are unreferenced automatically when the image or container referencing them is removed; there is no separate manual "run gc" step for that layer of cleanup. What fills disks in practice is images Kubernetes is still holding onto because something, somewhere, might still use them.

See where containerd's storage actually lives:

```console
$ du -sh /var/lib/containerd/io.containerd.content.v1.content
$ du -sh /var/lib/containerd/io.containerd.snapshotter.v1.overlayfs
```

The kubelet is the thing that decides when to garbage-collect unused images, based on disk usage, not containerd itself. Two thresholds drive it:

| Kubelet Setting | Default | Meaning |
| --- | --- | --- |
| `imageGCHighThresholdPercent` | 85 | Disk usage that triggers image garbage collection. |
| `imageGCLowThresholdPercent` | 80 | The usage level garbage collection tries to bring the node back down to. |
| `imageMinimumGCAge` | 2m | How long an unused image must sit before it is eligible for removal. |

Oldest unused images go first until usage drops to the low threshold. If a node is filling up faster than the kubelet's image GC is reacting, you are likely hitting the hard eviction threshold at nearly the same moment GC starts, which is itself a sign the GC thresholds are set too close to the eviction threshold; lower `imageGCHighThresholdPercent` so garbage collection has room to work before eviction kicks in.

Force a manual prune by hand, outside the kubelet's own cycle, when you need space back immediately:

```console
$ crictl rmi --prune
```

`crictl rmi --prune` only removes images with no container referencing them; it will not touch anything a running pod still needs, and it does not evict pods or free space taken by container logs, which are a kubelet concern, not a containerd one.

## When It Breaks

### ImagePullBackOff or ErrImagePull

See [Debugging ImagePullBackOff From the Node](#debugging-imagepullbackoff-from-the-node) above.

### `crictl` Cannot Connect to the Runtime

Symptom: `FATA getting status of runtime failed: rpc error: ... unknown service runtime.v1alpha2.RuntimeService`, or a flat connection refused.

Check the socket `crictl` is configured to use against the one containerd is actually listening on:

```console
$ cat /etc/crictl.yaml
$ systemctl status containerd
```

A mismatched socket path is the most common cause, especially on a distro that moved the default, or a k3s or RKE2 node where the socket lives at a nonstandard path such as `/run/k3s/containerd/containerd.sock`.

### Container Will Not Start, No Shell to Debug With

Symptom: `crictl exec` fails with something like `exec failed: ... executable file not found`, on a distroless or scratch-based image.

Drop to the OCI runtime's own process view instead of the CRI's:

```console
$ ctr -n k8s.io task ps <container-id>
```

If the image truly ships no shell and no debug tooling, you cannot exec into it at all; attach an ephemeral debug container instead through `kubectl debug`, which the containerd layer has no equivalent for on its own.

### Node Fills Up Despite Image GC Running

Symptom: disk usage keeps climbing even though `crictl images` looks reasonable.

Check container logs and the content store separately from images; both live under `/var/lib/containerd` and neither is bounded by the kubelet's image GC thresholds:

```console
$ du -sh /var/lib/containerd/* | sort -h
```

Unbounded container stdout/stderr logs are a common culprit and are a kubelet/container-runtime logging configuration question, not an image GC one.

### Registry Mirror Silently Not Used

Symptom: pulls succeed, but traffic goes to the public registry instead of the configured mirror.

Confirm `config_path` is actually set in the running config, not just in a file you edited after the daemon last started:

```console
$ containerd config dump | grep -A2 config_path
```

Confirm the `hosts.toml` directory name matches the registry host exactly, port-escaping included; a typo in the directory name means containerd silently falls through to the default behavior instead of erroring.

## Sources

- [https://containerd.io/docs/](https://containerd.io/docs/) (containerd documentation home, config and hosts.toml)
- [https://containerd.io/docs/2.2/hosts/](https://containerd.io/docs/2.2/hosts/) (registry hosts.toml configuration)
- [https://containerd.io/docs/2.2/cri/registry/](https://containerd.io/docs/2.2/cri/registry/) (CRI image registry configuration, config.toml auth)
- [https://github.com/containerd/containerd/releases](https://github.com/containerd/containerd/releases) (current stable release)
- [https://kubernetes.io/docs/tasks/debug/debug-cluster/crictl/](https://kubernetes.io/docs/tasks/debug/debug-cluster/crictl/) (crictl usage for node debugging)
- [https://github.com/kubernetes-sigs/cri-tools/blob/master/docs/crictl.md](https://github.com/kubernetes-sigs/cri-tools/blob/master/docs/crictl.md) (crictl command reference)
- [https://kubernetes.io/docs/concepts/architecture/garbage-collection/](https://kubernetes.io/docs/concepts/architecture/garbage-collection/) (kubelet image garbage collection thresholds)

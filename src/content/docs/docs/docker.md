---
title: "Docker Field Manual"
description: "What containers and images are, and the Docker commands to build, run, network, store, ship, clean up and rescue them from the command line."
sidebar:
  label: "Docker"
  order: 17
---

Download the [Docker PDF](/field-manuals/docker.pdf) for offline use, the [EPUB](/field-manuals/epub/docker.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#docker-field-manual).

## About This Manual

Build, run and diagnose containers with Docker Engine and Compose. This manual introduces images, registries, networks and persistent storage, then covers the commands you need to operate them. It is also the series' introduction to container concepts, which the [Podman Field Manual](/docs/podman/) and the [containerd Field Manual](/docs/containerd/) build on. It leaves out Swarm (Docker's built-in clustering mode), Docker Desktop's graphical tools, and orchestrators (see the [Kubernetes Field Manual](/docs/kubernetes/)). You need a Linux shell and `sudo` access; the [Linux and systemd Field Manual](/docs/linux_systemd/) covers both.

It was written against **Docker Engine 29.10.2** (released 2026-12-10) and **Docker Compose 5.8.1** (released 2026-11-27), the `docker compose` plugin. Engine 29.0 changed several defaults, and those changes are flagged inline. Commands were checked against docs.docker.com and the Engine release notes on 2026-12-12. Sample output appears only where it is deterministic. The `$` is the shell prompt; do not type it. Placeholders sit in angle brackets, and example registries use `registry.example.test`.

## Purpose and Scope

A **container** is an ordinary Linux process that the kernel isolates: it gets its own view of the filesystem, process list, network and hostname (through kernel **namespaces**), and limits on CPU and memory (through **cgroups**, the kernel's control groups). It is not a virtual machine. It shares the host's kernel, starts in milliseconds and costs little more than the process itself.

An **image** is the packaged filesystem and settings a container starts from: the binaries, libraries and files the program needs, plus defaults such as the command to run and the user to run it as. An image is built from read-only filesystem **layers** plus configuration metadata. Build steps that change files add a layer; steps that only set metadata, such as `ENV` or `CMD`, need not add one. A container adds one thin writable layer on top. When the container is removed, that writable layer goes with it. Anything that must survive goes in a volume.

Both formats are open standards from the **Open Container Initiative (OCI)**, so an image built with Docker runs under Podman, containerd or Kubernetes unchanged.

Docker is several programs that pass work to each other. When you type `docker run nginx:1.27`:

1. The `docker` command-line interface (CLI) sends the request to the **Docker daemon** (`dockerd`) over the socket `/var/run/docker.sock`.
2. `dockerd` asks **containerd**, the runtime that manages images and container lifecycles, to pull the image if it is missing and to create the container.
3. containerd hands the container to **runc**, the low-level OCI runtime that makes the kernel calls to create the namespaces and cgroups, and then starts your process.

You rarely touch containerd or runc directly on a Docker host. They become visible on Kubernetes nodes, where the kubelet (the Kubernetes node agent) talks to containerd without Docker; the [containerd Field Manual](/docs/containerd/) covers that view.

The figure shows the same `docker run` path on one host, and where the image and your data end up.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/docker-light.svg" alt="What happens on one Linux host when you type docker run nginx:1.27, in three lanes: the inputs, the Docker Engine, and what lands on the host. 1, the docker CLI sends the request to the Docker daemon, dockerd, over the socket /var/run/docker.sock. 2, dockerd asks containerd to pull the image if it is missing and to create the container; containerd pulls the image layers from the registry into the image store. 3, containerd hands the container to runc, the OCI runtime. 4, runc asks the kernel for namespaces and cgroups and starts the process. The container runs on the read-only image layers plus one thin writable layer that is deleted with the container. Data that must survive goes in a volume, which the container mounts." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/docker-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Follow the red path: the CLI only talks to dockerd, and runc is what actually starts your process. Image layers are read-only and the writable layer is deleted with the container, so keep data that must survive in a volume.</figcaption>
</figure>

### Image Names, Tags and Digests

An image reference has up to four parts. Take `registry.example.test/team/app:1.4.2`:

| Part | Example | Meaning |
| --- | --- | --- |
| Registry | `registry.example.test` | The server that stores the image. If it is omitted, Docker uses Docker Hub (`docker.io`). |
| Repository | `team/app` | The image's name within the registry. Official Docker Hub images live under `library/`, so `nginx` means `docker.io/library/nginx`. |
| Tag | `1.4.2` | A human label. If it is omitted, Docker uses `latest`. Tags are mutable: the owner can point them at a new image at any time. |
| Digest | `@sha256:<digest>` | The SHA-256 hash of the image's manifest. A digest never changes, so it always names the same bytes. |

A **registry** is the server that stores and serves images over the OCI Distribution API: Docker Hub, GitHub Container Registry, a cloud provider's registry, or your own (the [Harbor Field Manual](/docs/harbor/) runs one). Pin production deployments by digest, or at least by an exact version tag. Never pin by `latest`, because `latest` can point at a different image tomorrow.

Since Engine 29.0, fresh installs keep images in the **containerd image store**: image data lives under `/var/lib/containerd` rather than `/var/lib/docker`, and the store can retain several platform variants of an image together with its image index. An ordinary pull still selects the host platform unless you request another with `--platform`. Before you export images for a disconnected target, check that the required platform's content is present. Hosts upgraded from earlier releases keep the older storage driver until you switch.

### Rootful and Rootless

By default `dockerd` runs as root, and anyone who can reach its socket can start a container that mounts the host's root filesystem. That is why membership in the `docker` group is root-equivalent. **Rootless mode** runs the daemon and its containers as an ordinary user inside a **user namespace**: a kernel feature that maps user ID (UID) 0 inside the namespace to your own UID outside, and maps the other container UIDs onto a block of unused host IDs listed for your user in `/etc/subuid` and `/etc/subgid` (the **subordinate ID** ranges). Because the daemon and runtime run with unprivileged host identities, a compromise of either has less impact on the host. Rootless mode does not remove the shared-kernel attack surface or guarantee containment of every exploit. [Rootless Mode](#rootless-mode) below sets it up; Podman runs this way by default (see the [Podman Field Manual](/docs/podman/)).

## Install and Check the Engine

Before you build or run anything, install Docker Engine and confirm that the `docker` client can reach the daemon. Docker publishes package repositories for Debian, Ubuntu, Fedora, RHEL and other distributions. Follow the per-distribution page under docs.docker.com/engine/install rather than installing the distribution's own `docker.io` package, which is usually older. The convenience script at `get.docker.com` is meant for test machines, not production.

On Debian and Ubuntu the service starts after installation. On Fedora and RHEL, start it and enable it at boot:

```console
$ sudo systemctl enable --now docker
```

Confirm the client and daemon versions. The output has a `Client` section and a `Server` section. If only `Client` prints, followed by an error, the client cannot reach the daemon; see [Cannot Connect to the Docker Daemon](#cannot-connect-to-the-docker-daemon).

```console
$ docker version
```

Show the daemon's configuration, including the storage driver, the cgroup version and whether it runs rootless:

```console
$ docker info
```

`version` and `info` both take a Go template with `--format`, which prints one line a script can test instead of a full report. Print only the daemon's version:

```console
$ docker version --format '{{.Server.Version}}'
```

Print the daemon's version, operating system and CPU architecture on one line, which tells you at a glance which host the CLI is talking to:

```console
$ docker info --format '{{.ServerVersion}} {{.OperatingSystem}} {{.Architecture}}'
```

Check which image store the engine uses before you move images between hosts. The containerd image store reports `overlayfs`, and the older storage driver reports `overlay2`:

```console
$ docker info --format '{{.Driver}}'
```

Run a test container that prints a message and exits:

```console
$ docker run --rm hello-world
```

Daemon settings live in `/etc/docker/daemon.json`. Most changes need a daemon restart, which stops running containers unless `"live-restore": true` is set; that setting keeps containers running while the daemon is down. The [Linux Hardening Field Manual](/docs/linux_hardening/) covers `live-restore` and other daemon defaults.

## Pull, Build and Inspect Images

With the engine running, the next job is getting images: pull one someone else built, or build your own from a Dockerfile.

Pull an image by tag:

```console
$ docker pull nginx:1.27
```

Pull by digest, so a moved tag cannot change what you get:

```console
$ docker pull nginx@sha256:<digest>
```

### Write a Dockerfile

A **Dockerfile** is a text file of instructions that `docker build` runs, top to bottom, to produce an image. Instructions that change files, such as `COPY` and `RUN`, add a filesystem layer; instructions that set metadata, such as `ENV` or `CMD`, need not add one. This example packages a small Python web application that listens on port 8000:

```dockerfile
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
USER 1000:1000
EXPOSE 8000
CMD ["python", "app.py"]
```

The instructions you use most:

| Instruction | What it does |
| --- | --- |
| `FROM` | Sets the base image to start from. Pin an exact tag or digest. |
| `WORKDIR` | Sets the working directory for later instructions and for the running container. |
| `COPY` | Copies files from the build context into the image. |
| `RUN` | Runs a command at build time and saves the result as a layer. |
| `USER` | Sets the user that later instructions and the container run as. |
| `EXPOSE` | Records the port the application listens on. It does not publish the port; `docker run -p` does that. |
| `CMD` | Sets the default command when the container starts. `docker run <image> <command>` replaces it. |
| `ENTRYPOINT` | Sets a fixed command that always runs; `CMD` then supplies its default arguments. |

Docker reuses a cached layer when the instruction and its input files have not changed, and it rebuilds every layer after the first one that changed. That is why the example copies `requirements.txt` and installs dependencies before it copies the rest of the source: a code change then rebuilds only the last layers, not the dependency install.

Write `CMD` and `ENTRYPOINT` in the JSON form shown (the **exec form**). The shell form (`CMD python app.py`) runs your program under `/bin/sh -c`, so the shell, not your program, receives the stop signal (SIGTERM) that `docker stop` sends. Your program never learns it must stop, cannot shut down cleanly, and is killed when the stop timeout ends.

The **build context** is the directory you pass to `docker build` (the `.` at the end of the build commands below). `COPY` can read only files inside it. A `.dockerignore` file in the root of the context lists files to leave out, which keeps builds fast and keeps secrets and local clutter out of the image:

```text
.git
.env
node_modules
*.log
```

For compiled languages, a **multi-stage build** compiles the program in one stage and copies only the result into a small final image. The [Container Security Field Manual](/docs/container_security/) covers multi-stage builds on a hardened base image.

### Build an Image

Build from the `Dockerfile` in the current directory and tag the result:

```console
$ docker build -t <name>:<tag> .
```

Build with a Dockerfile that has a different name:

```console
$ docker build -t <name>:<tag> -f Dockerfile.prod .
```

Pass a build argument, which the Dockerfile reads with an `ARG VERSION` instruction:

```console
$ docker build -t <name>:<tag> --build-arg VERSION=1.4.0 .
```

Build without the layer cache, when you suspect a cached layer is stale:

```console
$ docker build --no-cache -t <name>:<tag> .
```

Check the registry for a newer base image before building. Without `--pull`, Docker reuses whatever copy of the `FROM` image it already has, even when the tag has moved to a patched release:

```console
$ docker build --pull -t <name>:<tag> .
```

Build only one stage of a multi-stage Dockerfile, for example a `test` stage that runs the test suite, by naming it with `--target`:

```console
$ docker build --target test -t <name>:test .
```

Show the full output of every `RUN` step instead of the collapsed progress view. Use it when a step fails and the short view hides the error:

```console
$ docker build --progress=plain -t <name>:<tag> .
```

Build for another CPU architecture, for example an ARM image on an x86 machine:

```console
$ docker build --platform linux/arm64 -t <name>:<tag> .
```

Run the Dockerfile's build checks without building anything. The checks flag common mistakes, such as a shell-form `CMD` or a misspelled stage name, and the command exits nonzero when one fails, so it suits a CI step:

```console
$ docker build --check .
```

Never pass a password or token with `--build-arg`: build arguments stay readable in the image's history. Pass the value as a **build secret** instead. The Dockerfile reads it in one step with `RUN --mount=type=secret,id=api_token`, which mounts the file at `/run/secrets/api_token` for that step only, and no layer keeps it:

```console
$ docker build --secret id=api_token,src=token.txt -t <name>:<tag> .
```

Forward your SSH agent to the build, so a step written as `RUN --mount=type=ssh git clone <url>` can fetch a private repository without copying a key into the image:

```console
$ docker build --ssh default -t <name>:<tag> .
```

Add a second tag to an existing image:

```console
$ docker tag <name>:<tag> registry.example.test/<name>:<tag>
```

### Build Multi-Architecture Images With Buildx

A fleet that mixes x86 servers and ARM boards, such as Raspberry Pis, needs one image reference that works on both. A **multi-architecture image** is an **image index**: a small manifest that lists one image per platform, so each host pulls the variant for its own CPU. **Buildx** is Docker's build front end (the `docker build` command already runs through it), and it builds every variant in one command. On an x86 machine it builds the ARM variant under **QEMU**, a CPU emulator that the kernel calls through its `binfmt_misc` feature; emulated builds are much slower than native ones.

List your builders and the platforms each can build. The default builder that uses the Docker Engine is marked with `*` when it is in use:

```console
$ docker buildx ls
```

If `linux/arm64` or `linux/amd64` is missing from the list on a Linux host, register the QEMU emulators with the kernel. Docker Desktop ships them already.

:::caution
This runs a privileged container that registers emulators for every user and process on the host until the next reboot. Run it only on a build machine you control.
:::

Register the emulators:

```console
$ docker run --privileged --rm tonistiigi/binfmt --install all
```

Create a builder that runs BuildKit in its own container, which can build several platforms at once and push an image index, and make it the current builder:

```console
$ docker buildx create --name multiarch --driver docker-container --use --bootstrap
```

Show the current builder's driver, status and platforms, starting it first if it is stopped. Run it when a build hangs at the start or reports a missing platform:

```console
$ docker buildx inspect --bootstrap
```

Build for x86 and ARM in one command and push the image index straight to a registry. A multi-platform result goes to a registry with `--push`, because the classic image store holds one platform per tag:

```console
$ docker buildx build --platform linux/amd64,linux/arm64 -t registry.example.test/<name>:<tag> --push .
```

Build one foreign platform and load it into the local image store, for example to test an ARM image under emulation:

```console
$ docker buildx build --platform linux/arm64 -t <name>:<tag> --load .
```

Check what the registry now holds. The output lists each platform with its own digest:

```console
$ docker buildx imagetools inspect registry.example.test/<name>:<tag>
```

Run the foreign variant locally to prove it starts. The command prints `aarch64` when emulation works:

```console
$ docker run --rm --platform linux/arm64 <name>:<tag> uname -m
```

On a host that uses the containerd image store, the Engine 29 default described in [Image Names, Tags and Digests](#image-names-tags-and-digests), the local store can also hold a multi-platform image, so `docker build --platform linux/amd64,linux/arm64` works without a separate builder. Switch back to the default builder when you are done:

```console
$ docker buildx use default
```

### Share Build Cache, Attach Attestations and Bake

A CI runner usually starts with an empty build cache, so every job rebuilds every layer. Buildx can store the cache in a registry and read it back on the next run. A registry cache needs a builder that uses the `docker-container` driver, such as the `multiarch` builder above, or a daemon that uses the containerd image store. `mode=max` caches the layers of every stage, not only the final one. Build with the cache read from and written to the registry:

```console
$ docker buildx build --cache-from type=registry,ref=registry.example.test/<name>:buildcache --cache-to type=registry,ref=registry.example.test/<name>:buildcache,mode=max -t registry.example.test/<name>:<tag> --push .
```

An **attestation** is a record about the image that the registry stores next to it. A software bill of materials (SBOM) lists the packages inside the image, and **provenance** records how, where and from what source it was built, which a supply-chain policy can then check. Attach both as you push:

```console
$ docker buildx build --sbom=true --provenance=mode=max -t registry.example.test/<name>:<tag> --push .
```

Read the SBOM back from the registry, for example to confirm the attestation was pushed:

```console
$ docker buildx imagetools inspect registry.example.test/<name>:<tag> --format '{{json .SBOM}}'
```

**Bake** builds several images from one definition file instead of a long `docker buildx build` line per image. It reads `docker-bake.hcl` or a Compose file in the current directory and builds every target in its `default` group, in parallel where it can:

```console
$ docker buildx bake
```

### Inspect Images

Once you have images, these commands show what you have and what is inside.

List images with sizes. Since Engine 29.0 the list is a collapsed tree view and hides untagged images; add `--all` to see them:

```console
$ docker images
```

Print one field from an image, here the digest it has in its registry:

```console
$ docker image inspect <name>:<tag> --format '{{index .RepoDigests 0}}'
```

Show the layers and the commands that made them:

```console
$ docker history <name>:<tag>
```

Show how an image starts before you run it: the entrypoint, the default command and the user. The `json` function prints each value with its quotes and brackets, so an empty value shows as `null` instead of nothing:

```console
$ docker image inspect --format '{{json .Config.Entrypoint}} {{json .Config.Cmd}} {{json .Config.User}}' <name>:<tag>
```

Print images one per line in a form a script can read. The fields you use most are `.Repository`, `.Tag`, `.ID`, `.Size` and `.CreatedSince`:

```console
$ docker images --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}'
```

List **dangling** images, the untagged leftovers of rebuilds that a newer image with the same tag replaced:

```console
$ docker images --filter dangling=true
```

Pull the variant for another CPU architecture, for example to carry an ARM image to a board from an x86 laptop:

```console
$ docker pull --platform linux/arm64 <image>
```

Remove one image you no longer need. Docker refuses while a container, even a stopped one, still uses it:

```console
$ docker rmi <name>:<tag>
```

### Copy Files Out of an Image

Sometimes you need one file from an image, such as a compiled binary or a default configuration, without running the image's program. Create a container that never starts, copy from it, then remove it.

Create the stopped container:

```console
$ docker create --name extract <image>
```

Copy the path you need to the current directory:

```console
$ docker cp extract:<path> ./
```

Remove the temporary container:

```console
$ docker rm extract
```

Before you ship an image, scan it for known vulnerabilities with Trivy (see the [Trivy Field Manual](/docs/trivy/)) and sign it with Cosign (see the [Cosign Field Manual](/docs/cosign/)).

### Save and Load for Disconnected Hosts

A host with no registry access still takes images as files. `docker save` writes images to a tar archive; `docker load` reads it back.

Write one or more images to a tar:

```console
$ docker save -o images.tar <name>:<tag> <other>:<tag>
```

Compress the archive as you write it:

```console
$ docker save <name>:<tag> | gzip > image.tar.gz
```

Load the archive on the target host. `load` accepts the plain tar or one compressed with gzip, bzip2, xz or zstd:

```console
$ docker load -i images.tar
```

Record a checksum before you carry the file, and compare it on the far side, so a damaged copy fails loudly instead of loading half an image:

```console
$ sha256sum images.tar
```

When the target host is reachable over SSH but has no registry access, stream the image straight into its daemon with no file in between. Your SSH user on the target must be able to run `docker`:

```console
$ docker save <name>:<tag> | ssh <user>@<host> docker load
```

Confirm the image arrived on the target:

```console
$ ssh <user>@<host> "docker image inspect --format '{{.Id}}' <name>:<tag>"
```

To carry a whole Compose stack, save every image its file names into one archive. `config --images` prints the image references after variables are filled in, so the archive matches what `up` will start:

```console
$ docker save -o stack.tar $(docker compose config --images)
```

`save` keeps the repository and tag names inside the archive, so the loaded image appears under the same name. Use `save` and `load` for images. `export` and `import` are different commands: they flatten a container's filesystem and lose history and metadata. For whole application bundles carried into a disconnected cluster, see the [Zarf Field Manual](/docs/zarf/).

## Run, Stop and Remove Containers

`docker run` creates a container from an image and starts it. The flags on `docker run` set the container's name, ports, limits, restart behavior and user, so most of a container's production settings live there.

Run detached (in the background) with a name:

```console
$ docker run -d --name <name> <image>
```

Run interactively and remove the container on exit:

```console
$ docker run --rm -it <image> sh
```

The flags you set on most long-lived services:

| Flag | Effect |
| --- | --- |
| `-d` | Detach; print the container ID and return. |
| `--name <name>` | Stable name for exec, logs and DNS. |
| `--restart unless-stopped` | Restart on failure and on daemon restart, unless you stopped it. |
| `-p <host>:<ctr>` | Publish a container port on the host. |
| `-e KEY=value` | Set one environment variable. |
| `--env-file <file>` | Load environment variables from a file. |
| `--memory 512m` | Hard memory limit; the kernel kills the process above it. |
| `--cpus 1.5` | CPU quota. |
| `--user 1000:1000` | Run as this UID and group ID (GID) instead of the image default. |
| `--read-only` | Mount the root filesystem read-only. |
| `--tmpfs /tmp` | Writable scratch space in memory (tmpfs) inside a read-only container. |

Run a long-lived service with a restart policy, resource limits, a non-root user and a read-only root filesystem, published on loopback only (`127.0.0.1`, reachable only from the host itself):

```console
$ docker run -d --name <name> --restart unless-stopped \
    --memory 512m --cpus 1 --user 1000:1000 \
    --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 <image>
```

Pass one setting to the program as an environment variable, the usual way containerized programs take configuration:

```console
$ docker run -d --name <name> -e <key>=<value> <image>
```

Load many variables from a file of `KEY=value` lines instead, which keeps them out of your shell history and the process list:

```console
$ docker run -d --name <name> --env-file app.env <image>
```

Cap memory and CPU so one runaway container cannot starve the rest of the host. Above the memory limit the kernel kills the process, and `docker inspect` then reports `OOMKilled true`:

```console
$ docker run -d --name <name> --memory 512m --cpus 1 <image>
```

Add a health check when the image has none, so `docker ps` reports `healthy` or `unhealthy` instead of only `Up`. The command must exist inside the image:

```console
$ docker run -d --name <name> --health-cmd "curl --fail http://localhost:8080/ || exit 1" --health-interval 30s <image>
```

The restart policy decides what Docker does when the container's process exits or the daemon restarts:

| Policy | Behavior |
| --- | --- |
| `no` | Default. Never restart. |
| `on-failure[:N]` | Restart on a nonzero exit, at most N times. |
| `always` | Restart whenever it stops; a manual stop holds only until the daemon restarts. |
| `unless-stopped` | Like `always`, but a manual stop survives daemon restarts and reboots. |

List running containers:

```console
$ docker ps
```

List all containers, including exited ones:

```console
$ docker ps -a
```

The default table truncates and wraps on a narrow terminal. `--format` takes a Go template that names the columns you want; the word `table` at the start keeps the column headers, and `\t` separates columns. The placeholders you use most are `.ID`, `.Names`, `.Image`, `.Status`, `.Ports`, `.RunningFor` and `.Labels`.

Show only name, image, status and published ports:

```console
$ docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

Print bare names, one per line, to feed `grep` or a loop:

```console
$ docker ps --format '{{.Names}}'
```

Print one JSON object per container, for `jq`:

```console
$ docker ps --format json
```

`--filter` narrows the list on the daemon side. List the IDs of containers that have exited, the usual leftovers of failed runs:

```console
$ docker ps -aq --filter status=exited
```

List every container, running or not, that was created from one image:

```console
$ docker ps -a --filter ancestor=<image>
```

List only the containers whose health check is failing, the first thing to check when a service misbehaves on a busy host:

```console
$ docker ps --filter health=unhealthy
```

Stop a container gracefully. Docker sends SIGTERM, then sends SIGKILL (an immediate kill) after 10 seconds by default:

```console
$ docker stop <name>
```

Give a slow program more time to shut down cleanly, for example a database that flushes to disk on SIGTERM:

```console
$ docker stop -t 60 <name>
```

Start a stopped container again:

```console
$ docker start <name>
```

Restart a container, which is a stop followed by a start:

```console
$ docker restart <name>
```

Many daemons reload their configuration on the hang-up signal (SIGHUP) without a restart, Prometheus and nginx among them. Send it instead of restarting, so connections and in-memory state survive:

```console
$ docker kill -s HUP <name>
```

Change the restart policy of an existing container without recreating it:

```console
$ docker update --restart unless-stopped <name>
```

Raise the memory limit of a running container that keeps getting OOM-killed, without recreating it. Set `--memory-swap` to the same value, because Docker refuses a memory limit above the swap limit already set:

```console
$ docker update --memory 1g --memory-swap 1g <name>
```

:::caution
This stops every running container on the host.
:::

Stop all running containers, for example before host maintenance:

```console
$ docker stop $(docker ps -q)
```

:::caution
`rm -f` kills the container immediately and deletes its writable layer. Anything not in a volume is gone.
:::

Remove a container, running or not:

```console
$ docker rm -f <name>
```

A container never changes its image. To move a container to a new image version, pull the new image, remove the old container, and run a new one with the same flags. Data in volumes carries over to the new container. Compose does these steps for a whole stack (see [Deploy Docker](#deploy-docker)).

### Run a One-Off Tool Against Your Files

A container is a handy way to run a tool you do not want to install, such as a linter, a scanner or another language's toolchain. Mount the current directory, make it the working directory with `-w`, and remove the container when the tool exits:

```console
$ docker run --rm -v "$PWD":/work -w /work <image> <command>
```

Files the tool writes into `/work` belong to the container's user, often root. Run as your own UID and GID so the output stays yours:

```console
$ docker run --rm --user "$(id -u):$(id -g)" -v "$PWD":/work -w /work <image> <command>
```

Run a different program from the image than its entrypoint, for example to read a bundled tool's help:

```console
$ docker run --rm --entrypoint <command> <image> --help
```

Run with no network at all, to prove a tool works offline or to keep an untrusted input from calling out:

```console
$ docker run --rm --network none <image> <command>
```

On Linux, a container cannot reach services on the host by the name `host.docker.internal` unless you add it. The special value `host-gateway` maps the name to the host's address on the container's network:

```console
$ docker run -d --add-host host.docker.internal:host-gateway <image>
```

Label containers you start for one job, so you can find and remove exactly those later:

```console
$ docker run -d --label <key>=<value> <image>
```

:::caution
This force-removes every container, running or stopped, that carries the label.
:::

Remove every container with that label:

```console
$ docker rm -f $(docker ps -aq --filter label=<key>=<value>)
```

## Look Inside a Running Container

Once a container runs, these commands let you get a shell in it, read its logs, copy files, and watch its resource use without restarting anything.

Open a shell in a running container:

```console
$ docker exec -it <name> sh
```

Run one command as root inside a container that runs as another user:

```console
$ docker exec -u 0 <name> <command>
```

Feed a local file to a command inside the container through standard input. `-i` keeps standard input open, and `-t` is left off because a terminal would mangle the file:

```console
$ docker exec -i <name> sh -c 'cat > /tmp/config.yaml' < config.yaml
```

Start a command inside the container in the background and return at once:

```console
$ docker exec -d <name> <command>
```

List the processes running inside a container, as the host sees them:

```console
$ docker top <name>
```

Follow the log:

```console
$ docker logs -f <name>
```

Show the last 100 lines with timestamps:

```console
$ docker logs --tail 100 -t <name>
```

Show only what was logged in the last ten minutes:

```console
$ docker logs --since 10m <name>
```

`docker logs` replays the container's standard error on your standard error, so a plain pipe to `grep` misses half the lines. Merge the two streams first:

```console
$ docker logs <name> 2>&1 | grep -i error
```

Copy a file out of a container:

```console
$ docker cp <name>:<path> ./
```

Copy a file into a container:

```console
$ docker cp ./<file> <name>:<path>
```

Watch live CPU, memory and I/O per container:

```console
$ docker stats
```

Take one snapshot instead of a live screen:

```console
$ docker stats --no-stream
```

Watch daemon events, filtered to one container:

```console
$ docker events --filter container=<name>
```

Show the retained events from the last hour, such as kills and out-of-memory (OOM) kills, then exit. The daemon returns only its last 256 events, so on a busy host earlier events in that hour may already be gone; collect events or logs continuously when you need a durable incident history:

```console
$ docker events --since 1h --until "$(date +%s)"
```

Print a container's exit code:

```console
$ docker inspect --format '{{.State.ExitCode}}' <name>
```

Print its restart count and whether the kernel's OOM killer stopped it:

```console
$ docker inspect --format '{{.RestartCount}} {{.State.OOMKilled}}' <name>
```

Print the container's state and the error Docker recorded when it last failed to start, such as a missing executable or a mount that could not be made:

```console
$ docker inspect --format '{{.State.Status}} {{.State.Error}}' <name>
```

### Read Any Field With Inspect Templates

`docker inspect` prints a large JSON document, and `--format` (or its short form `-f`) pulls out the part you need with a Go template. A few pieces cover most needs:

| Template | Prints |
| --- | --- |
| `{{.State.Status}}` | One field, here `running` or `exited`. |
| `{{json .Mounts}}` | A whole object or list as JSON, ready for `jq`. |
| `{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}` | Each item of a list or map. |
| `{{index .RepoDigests 0}}` | One element of a list by position. |
| `{{index .Config.Labels "<key>"}}` | One map entry whose key has dots or dashes in it. |

Show what a container has mounted and from where:

```console
$ docker inspect --format '{{json .Mounts}}' <name>
```

Show its network mode and restart policy:

```console
$ docker inspect --format '{{.HostConfig.NetworkMode}} {{.HostConfig.RestartPolicy.Name}}' <name>
```

When a template gets long, hand the JSON to `jq` instead, which the [jq and yq manual](/docs/jq_yq/) covers. Print a container's labels:

```console
$ docker inspect <name> | jq '.[0].Config.Labels'
```

### Debug a Container With the Host's Tools

Minimal images often lack `ss`, `ip` or `tcpdump`. Every container's network lives in a namespace attached to its main process, so you can run the host's own tools inside that namespace with `nsenter`, a util-linux command. Print the main process's host process ID (PID):

```console
$ docker inspect --format '{{.State.Pid}}' <name>
```

List the container's listening sockets with the host's `ss`. `-t` names the target PID and `-n` enters only its network namespace:

```console
$ sudo nsenter -t <pid> -n ss -ltn
```

Without root on the host, join a throwaway tool container to the other container's network namespace instead. The tool container sees the same interfaces and `localhost`:

```console
$ docker run --rm -it --network container:<name> busybox sh
```

Join the process namespace as well, so `ps` in the tool container lists the target's processes. Use it on a distroless image, which has no shell for `docker exec`:

```console
$ docker run --rm -it --pid container:<name> --network container:<name> busybox sh
```

## Networks and Published Ports

Every container gets its own network namespace, so Docker connects containers to virtual networks and forwards host ports to them. Containers on the same user-defined network reach each other by container name; Docker's embedded DNS server at `127.0.0.11` resolves them. The default `bridge` network has no such DNS, which is the main reason to create your own network. The [Networking Field Manual](/docs/networking/) covers the underlying addressing and NAT (network address translation).

Create a network:

```console
$ docker network create <net>
```

Run a container on it:

```console
$ docker run -d --name <name> --network <net> <image>
```

Attach a running container to a network:

```console
$ docker network connect <net> <name>
```

List networks:

```console
$ docker network ls
```

See a network's subnet and members:

```console
$ docker network inspect <net>
```

**Publishing** a port forwards a port on the host to a port in the container. `-p 8080:80` sends traffic that arrives on host port 8080 to port 80 in the container.

Publish a port on every host interface:

```console
$ docker run -d -p 8080:80 <image>
```

Publish on loopback only, so the port cannot be reached from the network:

```console
$ docker run -d -p 127.0.0.1:8080:80 <image>
```

:::caution
Published ports bypass host firewall rules written with `ufw` or plain `INPUT` chains, because Docker's NAT rules run first. Bind to `127.0.0.1` or a specific address when a port must not be reachable from outside.
:::

Let Docker pick a free host port:

```console
$ docker run -d -p 80 <image>
```

Show what a container published:

```console
$ docker port <name>
```

Run on the host's own network stack instead of a container network, for a program that must see the host's interfaces or handle heavy multicast traffic. The container gets no network isolation, and Docker ignores `-p` because the program binds host ports directly:

```console
$ docker run -d --network host <image>
```

Test DNS from one container to another on the same network:

```console
$ docker exec <name> getent hosts <other-name>
```

Show which resolver the container asks. On a user-defined network it is Docker's embedded server, `127.0.0.11`, which answers container names and forwards everything else to the host's resolvers:

```console
$ docker exec <name> cat /etc/resolv.conf
```

Print a container's address on each network:

```console
$ docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' <name>
```

### Shape, Isolate and Tidy Networks

The defaults suit most stacks. These options cover the cases that come up in test rigs and on hosts that share address space with other networks.

List networks with their drivers, one per line:

```console
$ docker network ls --format '{{.Name}} {{.Driver}}'
```

Create an **internal** network, which has no route out of the host. Containers on it reach each other but nothing outside, which suits a test that must prove a service works without internet access:

```console
$ docker network create --internal <net>
```

Choose the subnet yourself when Docker's automatic choice collides with a network the host already routes to, such as a VPN or a site LAN:

```console
$ docker network create --subnet 172.30.0.0/24 <net>
```

Give a container an extra DNS name on one network, for example the host name a client expects in its configuration or certificate:

```console
$ docker network connect --alias <alias> <net> <name>
```

List the containers attached to a network by name:

```console
$ docker network inspect <net> --format '{{range .Containers}}{{.Name}} {{end}}'
```

Detach a container from a network without stopping it:

```console
$ docker network disconnect <net> <name>
```

Remove a network. Docker refuses while any container is still attached:

```console
$ docker network rm <net>
```

Remove every network that no container uses. The built-in `bridge`, `host` and `none` networks are never removed:

```console
$ docker network prune
```

## Keep Data in Volumes and Bind Mounts

Because a container's writable layer is deleted with the container, data that must survive goes in a mount. A named **volume** is storage Docker creates and manages, and it outlives any container that uses it. A **bind mount** maps a host path into the container; the container sees exactly what the host has, permissions included.

Create a volume:

```console
$ docker volume create <vol>
```

Run with the volume mounted. If the volume does not exist yet, Docker creates it:

```console
$ docker run -d -v <vol>:/var/lib/data <image>
```

Bind-mount a host directory read-only:

```console
$ docker run -d -v /srv/config:/etc/app:ro <image>
```

The long `--mount` form names each part explicitly and supports options that `-v` does not, so Docker recommends it. Mount a named volume with it:

```console
$ docker run -d --mount type=volume,src=<vol>,dst=/var/lib/data <image>
```

For bind mounts, `--mount` also catches typos. With `-v`, a host path that does not exist is created as an empty directory, and the container starts with no data. With `--mount type=bind`, Docker reports an error instead. Bind-mount a host directory read-only with the long form:

```console
$ docker run -d --mount type=bind,src=/srv/config,dst=/etc/app,readonly <image>
```

List volumes:

```console
$ docker volume ls
```

Find a volume's path on the host:

```console
$ docker volume inspect <vol> --format '{{.Mountpoint}}'
```

A file-copy backup is consistent only when nothing is writing to the volume, so first stop every container that writes to it. For a live database, use the database's own backup or dump tool instead; a tar of live database files is not a consistent backup (see the [Backup and Recovery Field Manual](/docs/backup_recovery/)). Then archive the volume to a tar on the host with a short-lived container:

```console
$ docker run --rm -v <vol>:/data -v "$PWD":/backup alpine tar czf /backup/<vol>.tar.gz -C /data .
```

:::caution
A restore overwrites files of the same name in the volume. Restore into a new, empty volume unless you mean to replace the data.
:::

Restore the archive into a volume, again with every writer stopped:

```console
$ docker run --rm -v <vol>:/data -v "$PWD":/backup alpine tar xzf /backup/<vol>.tar.gz -C /data
```

List a volume's files without starting the application that uses it, for example to confirm a restore landed:

```console
$ docker run --rm -v <vol>:/data alpine ls -la /data
```

Copy one volume into another, for example to rename a volume or to test an upgrade against a copy of real data. Stop every writer to the source first; `cp -a` keeps owners, permissions and timestamps:

```console
$ docker run --rm -v <src-vol>:/from -v <dst-vol>:/to alpine cp -a /from/. /to/
```

Print volume names only, one per line, for a script:

```console
$ docker volume ls -q
```

List volumes that no container uses, the candidates for cleanup:

```console
$ docker volume ls --filter dangling=true
```

:::caution
Removing a volume deletes its data permanently. Check nothing references it first.
:::

Remove a volume:

```console
$ docker volume rm <vol>
```

## Deploy Docker

Running one container by hand does not describe a real application. Most services need their own network, a volume for anything that must survive a restart, and often a second container such as a database. **Compose** describes all of that in one YAML file, `compose.yaml`, and manages the whole stack as one unit.

The series uses three deployment methods: Kubernetes with Helm, Kubernetes with plain manifests, and Docker Compose. Only Compose applies here, and this section uses it on one Docker host. Kubernetes talks to a Container Runtime Interface (CRI) runtime, commonly containerd or CRI-O; Docker Engine can also fill that role through the cri-dockerd adapter. Installing Docker alone does not give you a Kubernetes cluster (see the [containerd Field Manual](/docs/containerd/) and the [Kubernetes Field Manual](/docs/kubernetes/)).

Compose 5 is the current major version. It skipped 3 and 4 to avoid confusion with the old `version: "3"` file formats, and the command is still `docker compose`. The old Python Compose v1 is retired, but a modern standalone binary can also be installed under the name `docker-compose` (with a hyphen), so check its version with `docker-compose version` rather than inferring it from the name. This manual uses the `docker compose` plugin. The Compose Specification file has no top-level `version:` key; Compose accepts one for backward compatibility but ignores it with a warning.

### With Docker Compose

This stack runs one web server with a named volume for its content, a health check, and a restart policy: the parts a Compose file needs beyond the image itself. Save it as `compose.yaml`:

```yaml
services:
  web:
    image: nginx:1.27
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

The pinned tag (`nginx:1.27`, never `latest`) and the restart policy work the same way as in a plain `docker run`, shown in [Run, Stop and Remove Containers](#run-stop-and-remove-containers). The named volume `web-content` outlives the container, the same role a volume plays outside Compose in [Keep Data in Volumes and Bind Mounts](#keep-data-in-volumes-and-bind-mounts). The `healthcheck` block runs `curl` inside the container on the interval shown and marks it `unhealthy` after three failures in a row, so `docker compose ps` reports more than "running". The health-check command must exist inside the image; if it does not, see [Container Shows Unhealthy](#container-shows-unhealthy).

Start the stack in the background:

```console
$ docker compose up -d
```

Confirm the container reports healthy, not only running:

```console
$ docker compose ps
```

Prove the service answers:

```console
$ curl --fail http://127.0.0.1:8080/
```

Rebuild images and start:

```console
$ docker compose up -d --build
```

Pull newer images for the tags in the file:

```console
$ docker compose pull
```

Run `docker compose up -d` after a pull or after any edit to `compose.yaml`. Compose recreates only the containers whose image or configuration changed and leaves the rest running.

Stop and remove the stack's containers and networks. Named volumes stay:

```console
$ docker compose down
```

:::caution
`down --volumes` also deletes the stack's named volumes, databases included.
:::

Tear down everything including volumes:

```console
$ docker compose down --volumes
```

Follow one service's log:

```console
$ docker compose logs -f <service>
```

Restart one service:

```console
$ docker compose restart <service>
```

Open a shell in one service:

```console
$ docker compose exec <service> sh
```

Print the final merged configuration, which also validates it:

```console
$ docker compose config
```

Print the Compose version, which tells you whether a feature named in the release notes is available:

```console
$ docker compose version
```

Start the stack and wait until every service with a health check reports healthy. The command fails if one does not, which makes it a deploy step a script can trust:

```console
$ docker compose up -d --wait
```

List the service names in the file, one per line:

```console
$ docker compose config --services
```

List every image the stack uses, with variables filled in, to pull, scan or carry them ahead of a deploy:

```console
$ docker compose config --images
```

List every Compose project running on this host, with the file each came from:

```console
$ docker compose ls
```

Show the last 100 lines of one service's log, then exit:

```console
$ docker compose logs --tail 100 <service>
```

Recreate one service after you change it, and leave the services it depends on, such as its database, running as they are:

```console
$ docker compose up -d --no-deps <service>
```

Run several copies of a stateless service. Remove any fixed host port from the service first, because only one copy can hold a given host port:

```console
$ docker compose up -d --scale <service>=3
```

While you develop, rebuild or sync a service whenever its source files change. The service needs a `develop.watch` section in `compose.yaml` that names the paths to watch and the action for each:

```console
$ docker compose watch
```

This stack is a lab starting point. For production, put TLS (Transport Layer Security, the encryption behind HTTPS) in front of the service instead of publishing it in plain HTTP (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)), pass credentials through an environment file or a secrets manager rather than inline values (see the [Secrets Management Field Manual](/docs/secrets/)), and decide how the named volume's data is backed up (see the [Backup and Recovery Field Manual](/docs/backup_recovery/)).

### Run One-Off Commands in a Service

`docker compose run` starts a fresh container from a service's definition, with its image, networks, volumes and environment, runs one command and stops. Use it for database migrations, an administration client or a quick check against the stack. It starts the services that one depends on unless you add `--no-deps`.

Run one command and remove the container afterward:

```console
$ docker compose run --rm <service> <command>
```

In a script or CI job, add `-T` so Compose does not ask for a terminal, which otherwise hangs or garbles the output:

```console
$ docker compose run --rm -T <service> <command>
```

Override the service's entrypoint and user for one run, for example to read a file as root with the service's own tools:

```console
$ docker compose run --rm -T -u 0 --entrypoint <command> <service> <args>
```

Stop the stack's containers without removing them:

```console
$ docker compose stop
```

When you rename or remove a service in the file, its old container keeps running as an **orphan**. Remove orphans as you take the stack down:

```console
$ docker compose down --remove-orphans
```

### Profiles

A **profile** is a named group of optional services. A service with a `profiles:` key stays out of an ordinary `docker compose up`; use this for debug tools and one-time jobs that should not run with the normal stack. You can enable a profile explicitly, or target the service directly, as in `docker compose run <service>`. Direct targeting starts that service and the services it depends on, not every service that shares the profile.

Start the stack plus one profile's services:

```console
$ docker compose --profile debug up -d
```

Activate a profile for every command in the shell:

```console
$ export COMPOSE_PROFILES=debug
```

### Override Files

Compose merges `compose.yaml` with `compose.override.yaml` automatically. Use the override file for local-only changes and keep it out of production.

Name the files for an environment explicitly instead:

```console
$ docker compose -f compose.yaml -f compose.prod.yaml up -d
```

Compose fills `${VARIABLE}` references in the file from the shell and from a `.env` file next to it. Read the values for one environment from another file instead, so one Compose file serves every environment:

```console
$ docker compose --env-file .env.prod up -d
```

A later file does not always replace the whole earlier setting. Compose merges mappings key by key, appends most lists, and merges `ports`, `volumes`, `secrets` and `configs` by their identity, so a production override that lists a different published port keeps the original port as well. Check the merge result with `docker compose config` before you deploy it, and use the `!reset` or `!override` YAML tags when you need to remove or fully replace an earlier value.

## Push Images to a Registry

Shipping an image means pushing it to a registry under a reference that names that registry. The credentials `docker login` stores live in `~/.docker/config.json` or in the credential helper that file names; Podman, Skopeo and Trivy read the same file.

Log in to a registry:

```console
$ docker login registry.example.test
```

In a script, pass the token on standard input so it never appears in the process list or your shell history. Here it comes from a file only your user can read:

```console
$ docker login registry.example.test --username <user> --password-stdin < token.txt
```

Tag an image for it:

```console
$ docker tag <name>:<tag> registry.example.test/<project>/<name>:<tag>
```

Push:

```console
$ docker push registry.example.test/<project>/<name>:<tag>
```

Log out, removing the stored credential:

```console
$ docker logout registry.example.test
```

Push every local tag of one repository in one command, for example `1.4.2`, `1.4` and `1` after a release:

```console
$ docker push --all-tags registry.example.test/<project>/<name>
```

Add a tag to an image that is already in the registry, every platform included, without pulling it. Use it to promote a tested multi-platform build, for example from a candidate tag to a release tag:

```console
$ docker buildx imagetools create -t registry.example.test/<name>:<new-tag> registry.example.test/<name>:<tag>
```

A registry whose certificate is signed by a private certificate authority (CA) needs that CA at `/etc/docker/certs.d/<host>[:<port>]/ca.crt` on every client; the [Harbor Field Manual](/docs/harbor/) and the [TLS and Certificates Field Manual](/docs/tls_certificates/) cover the details.

### Registry-to-Registry Copies With Skopeo

**Skopeo** is a separate command-line tool that copies and inspects images in registries and archives without a daemon, which suits continuous integration (CI) jobs and transfer hosts. The [Moving Data Field Manual](/docs/moving_data/) covers carrying the files into a disconnected network.

Copy from a registry straight into a tar that `docker load` accepts:

```console
$ skopeo copy docker://nginx:1.27 docker-archive:nginx.tar:nginx:1.27
```

Copy a carried archive into the disconnected registry:

```console
$ skopeo copy docker-archive:nginx.tar docker://registry.example.test/nginx:1.27
```

Copy all architectures of a multi-architecture image between registries:

```console
$ skopeo copy --all docker://<src-image> docker://registry.example.test/<image>
```

Push to a lab registry that speaks plain HTTP:

```console
$ skopeo copy --dest-tls-verify=false docker-archive:nginx.tar \
    docker://registry.example.test:5000/nginx:1.27
```

Inspect a remote image without pulling it:

```console
$ skopeo inspect docker://nginx:1.27
```

Print only the digest, the value you pin a deployment to:

```console
$ skopeo inspect --format '{{.Digest}}' docker://nginx:1.27
```

Print the raw manifest. For a multi-architecture image this is the index, which lists each platform's digest:

```console
$ skopeo inspect --raw docker://nginx:1.27
```

Copy one foreign architecture into an archive, for example the ARM variant for a board, from an x86 machine. `--override-arch` is a global option, so it goes before `copy`:

```console
$ skopeo --override-arch arm64 copy docker://nginx:1.27 docker-archive:nginx-arm64.tar:nginx:1.27
```

Copy every tag of a repository into a folder on removable media. `--scoped` keeps the full source path in the folder names, so repositories from different registries do not collide:

```console
$ skopeo sync --src docker --dest dir --scoped registry.example.test/<repo> /media/usb
```

Skopeo signs in with the same credential file as Docker. Sign in with Skopeo itself on a host without Docker:

```console
$ skopeo login registry.example.test
```

### Registry-to-Registry Copies With Crane

**crane** is a small command-line tool from Google's `go-containerregistry` project that works directly against registries, with no daemon and no local image store. It reads the credentials that `docker login` saved. Its copy keeps every platform and the exact digest by default, which makes it a quick way to mirror an image.

Sign in on a host without Docker, reading the token from a file:

```console
$ crane auth login registry.example.test --username <user> --password-stdin < token.txt
```

Copy an image, every platform included, from one registry to another:

```console
$ crane copy <src-image> registry.example.test/<image>
```

Copy every tag of a repository:

```console
$ crane copy --all-tags <src-repo> registry.example.test/<repo>
```

List a repository's tags:

```console
$ crane ls <repo>
```

Print an image's digest:

```console
$ crane digest <image>
```

Print the manifest, piped through `jq` for reading:

```console
$ crane manifest <image> | jq .
```

Print the image configuration, which holds the entrypoint, environment and user:

```console
$ crane config <image> | jq .config
```

Pull one platform into a tar that `docker load` accepts:

```console
$ crane pull --platform linux/amd64 <image> image.tar
```

Push a tar to a registry:

```console
$ crane push image.tar registry.example.test/<image>
```

Write the image's flattened filesystem to a tar, to search its files without running it:

```console
$ crane export <image> rootfs.tar
```

## Reclaim Disk Space

Images, stopped containers, build cache and logs accumulate until the disk fills. Measure first, then remove data, starting with the least destructive command.

See what is using space, by category:

```console
$ docker system df
```

List the space per image, container and volume:

```console
$ docker system df -v
```

The table lists the prune commands and what each removes. Judge the risk by what the objects hold, not by the command: a stopped container can hold the only copy of some data, while build cache can be rebuilt.

| Command | Removes |
| --- | --- |
| `docker container prune` | Stopped containers. |
| `docker image prune` | Dangling (untagged) images only. |
| `docker image prune -a` | Every image no container uses. |
| `docker builder prune` | Build cache. |
| `docker volume prune` | Anonymous volumes no container uses; add `--all` for named ones too. |
| `docker system prune` | Stopped containers, unused networks, dangling images, build cache. |

Show each container's writable-layer size, the space you lose or gain when you remove it. A large size on a running container usually means the program writes data or logs inside the container instead of to a volume:

```console
$ docker ps -a --size
```

Remove stopped containers:

```console
$ docker container prune
```

Remove dangling images, the untagged leftovers of rebuilds. Tagged images stay:

```console
$ docker image prune
```

:::caution
`system prune` removes every stopped container, and with it any data in its writable layer.
:::

Remove stopped containers, unused networks, dangling images and build cache in one step, while keeping tagged images and all volumes:

```console
$ docker system prune
```

Remove build cache older than two days:

```console
$ docker builder prune --filter until=48h
```

Remove stopped containers created more than a day ago and keep the newer ones, which may still hold evidence of a recent failure:

```console
$ docker container prune --filter until=24h
```

:::caution
This removes every image that no container uses and that was created more than a week ago. Hosts without registry access cannot pull them back.
:::

Remove unused images older than a week:

```console
$ docker image prune -a --filter until=168h
```

:::caution
`--all` removes unused named volumes too, and with them any data they hold.
:::

Remove every volume that no container uses, named ones included:

```console
$ docker volume prune --all
```

:::caution
`system prune -a --volumes` removes stopped containers, unused networks, every unused image, build cache and unused anonymous volumes. It does not prune unused named volumes, but data in stopped containers' writable layers and in anonymous volumes is lost. Inspect the affected objects before you accept the prompt.
:::

Reclaim everything not in use right now:

```console
$ docker system prune -a --volumes
```

### Cap Container Log Growth

Docker stores each container's output in a log file on the host. The default `json-file` log driver lets that file grow without limit unless you cap it. Cap it per container:

```console
$ docker run -d --log-opt max-size=10m --log-opt max-file=3 <image>
```

Cap it for every new container in `/etc/docker/daemon.json`:

```json
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
```

Restart the daemon to apply it to containers created from now on; existing containers keep their old settings until you recreate them:

```console
$ sudo systemctl restart docker
```

Find a container's log file on the host:

```console
$ docker inspect --format '{{.LogPath}}' <name>
```

## Drive a Remote Engine Over SSH

You often need to check containers on a server or a small board without logging in to it. The `docker` CLI can send its requests over SSH to the daemon on another machine, so your local `ps`, `logs` and `compose` commands act there. The remote user must be able to run `docker` without a password prompt, and the remote host needs only the Engine.

Run one command against a remote host:

```console
$ docker -H ssh://<user>@<host> ps
```

A **context** saves an endpoint under a name, so you can switch between hosts without retyping it. Create one for the remote host:

```console
$ docker context create <context> --docker host=ssh://<user>@<host>
```

Run one command in that context without changing the default:

```console
$ docker --context <context> ps
```

Make it the current context for every later command in every terminal:

```console
$ docker context use <context>
```

List contexts. The current one is marked with `*`:

```console
$ docker context ls
```

Switch back to the local daemon:

```console
$ docker context use default
```

Compose follows the context too, so you can deploy a stack from your machine to the remote engine. Paths in bind mounts refer to the remote host's filesystem, not yours:

```console
$ docker --context <context> compose up -d
```

Because `docker context use` changes every terminal, a forgotten remote context sends your next `rm` or `prune` to the wrong host. Prefer `--context` on single commands, and check with `docker context show` before anything destructive.

## Harden a Container

A container is only as isolated as its flags allow. Each setting below removes a way for a compromised process to reach the host. Use them as a hardening starting point: test startup, health checks, normal requests and required writes with the proposed user, capabilities and filesystem permissions, and add back only the access the application needs. The [Container Security Field Manual](/docs/container_security/) covers images and runtime hardening in depth, and the [Linux Hardening Field Manual](/docs/linux_hardening/) covers the host side, including daemon-wide defaults.

Linux **capabilities** split root's power into separate privileges, such as `NET_BIND_SERVICE` for binding ports below 1024. Drop every capability and add back only what the process needs:

```console
$ docker run -d --cap-drop ALL --cap-add NET_BIND_SERVICE <image>
```

Stop the process from gaining privileges through setuid programs (programs that run with their owner's rights, such as `sudo`):

```console
$ docker run -d --security-opt no-new-privileges <image>
```

Run as a non-root user even when the image defaults to root:

```console
$ docker run -d --user 1000:1000 <image>
```

Limit the number of processes, which stops a fork bomb (a process that copies itself until the host runs out of processes) from exhausting the host:

```console
$ docker run -d --pids-limit 256 <image>
```

Mount the root filesystem read-only, so an attacker cannot drop tools or change binaries, and give the program a writable `/tmp` in memory for its scratch files:

```console
$ docker run -d --read-only --tmpfs /tmp <image>
```

Combine a read-only root, tmpfs scratch space and the flags above for any service that does not need to write its own filesystem. Never run `--privileged`, and never mount `/var/run/docker.sock` into a container you do not fully trust; whoever holds the socket holds root on the host.

Check a running container's effective user:

```console
$ docker exec <name> id
```

## Rootless Mode

Rootless mode, introduced in [Rootful and Rootless](#rootful-and-rootless), removes the root daemon entirely. Set it up as the user who will run containers. You need the `newuidmap` and `newgidmap` helpers (the `uidmap` package on Debian and Ubuntu) and at least 65,536 subordinate IDs for that user in `/etc/subuid` and `/etc/subgid`.

Check your subordinate ID range:

```console
$ grep "^$USER:" /etc/subuid /etc/subgid
```

Install the rootless extras if the setup tool is missing (Debian and Ubuntu package name shown):

```console
$ sudo apt-get install -y docker-ce-rootless-extras
```

If you followed [Install and Check the Engine](#install-and-check-the-engine), a rootful daemon is already running, and the setup tool refuses to install while your user can write to that daemon's socket. Decide whether to stop it or to keep both daemons. To keep both, add `--force` to the setup command below.

:::caution
Disabling the rootful daemon stops every container it runs.
:::

Stop and disable the rootful daemon:

```console
$ sudo systemctl disable --now docker.service docker.socket
```

Run the setup tool as your own user. It creates a `docker.service` user unit, then creates a CLI context named `rootless` and makes it the current context:

```console
$ dockerd-rootless-setuptool.sh install
```

Check which context the CLI uses:

```console
$ docker context show
```

Some tools and integrations ignore CLI contexts. Set `DOCKER_HOST` only for those:

```console
$ export DOCKER_HOST=unix://$XDG_RUNTIME_DIR/docker.sock
```

Keep your user services running after you log out and start them at boot:

```console
$ sudo loginctl enable-linger <user>
```

Confirm `rootless` appears under Security Options:

```console
$ docker info
```

Rootless mode has limits. Ports below 1024 need the `net.ipv4.ip_unprivileged_port_start` sysctl lowered, as described in the [Podman Field Manual](/docs/podman/#ports-below-1024), and container traffic passes through a user-mode network stack instead of a kernel bridge. Since Engine 29.5 the default rootless network driver is `gvisor-tap-vsock`; slirp4netns is no longer installed by Docker's packages.

## Failure Modes and Fixes

Each entry below is named for the error or symptom you see. Each gives the likely causes, the command that tells them apart, and the fix.

### Cannot Connect to the Docker Daemon

Symptom: `Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?` or `permission denied while trying to connect to the Docker daemon socket`.

Likely causes, in order: the daemon is not running; your user is not in the `docker` group; on a rootless install, the CLI points at the wrong daemon through its context or a `DOCKER_HOST` override.

Check the service:

```console
$ systemctl status docker
```

If it is not active, start it:

```console
$ sudo systemctl start docker
```

If the service fails to start, read the daemon's own log for the reason, often a syntax error in `/etc/docker/daemon.json` or a full disk:

```console
$ sudo journalctl -u docker --since "1 hour ago"
```

If the daemon runs but you get `permission denied` on the socket, your user is not in the `docker` group.

On a rootless install, check the rootless daemon's user unit instead of the system service:

```console
$ systemctl --user status docker
```

Then check which daemon the CLI targets. The setup tool normally selects the `rootless` context, and a `DOCKER_HOST` variable overrides the context, so check for one before you diagnose socket access:

```console
$ docker context show
```

Inspect the selected context's endpoint:

```console
$ docker context inspect
```

:::caution
Membership in the `docker` group is root-equivalent on that host. Grant it only to users who should have root.
:::

Add a user to the group; they must log out and back in:

```console
$ sudo usermod -aG docker <user>
```

### Client Version Is Too Old

Symptom: `client version 1.43 is too old. Minimum supported API version is 1.44, please upgrade your client to a newer version` from a tool that talks to the Docker API, after an Engine upgrade.

Engine 29.0 to 29.2 refused API versions older than 1.44 (Docker 25). Engine 29.3 lowered the minimum to 1.40 (Docker 19.03). Upgrade the Engine to the current 29.x release, then upgrade the tool or its Docker SDK (software development kit, the library the tool uses to call Docker). For a client you cannot upgrade, the `min-api-version` key in `daemon.json` (or the `DOCKER_MIN_API_VERSION` variable in the daemon's environment) lowers the minimum to as far as 1.24; the Engine source reserves it for exceptional cases, because old API versions are scheduled for removal.

Show the API versions the client and daemon speak:

```console
$ docker version
```

### Port Is Already Allocated

Symptom: `Bind for 0.0.0.0:8080 failed: port is already allocated`.

Either another container or a host process already holds the port. Find the container holding the port:

```console
$ docker ps --filter publish=8080
```

If no container holds it, find the host process:

```console
$ sudo ss -ltnp 'sport = :8080'
```

Stop whatever holds the port, or publish on another host port:

```console
$ docker run -d -p 8081:80 <image>
```

### Container Name Is Already in Use

Symptom: `Conflict. The container name "/<name>" is already in use`.

A container with that name still exists, usually an exited one from an earlier run. See it:

```console
$ docker ps -a --filter name=<name>
```

Remove it and rerun your `docker run` command:

```console
$ docker rm <name>
```

### Image Pull Fails

Symptom: `toomanyrequests: You have reached your pull rate limit` from Docker Hub, `manifest unknown` for a bad tag, or `x509: certificate signed by unknown authority` from a private registry.

The error text names the cause. For `toomanyrequests`: Docker Hub allows 100 pulls per 6 hours per IPv4 address (or IPv6 /64) without logging in, and 200 per 6 hours for a free personal account. Log in to raise the limit:

```console
$ docker login
```

For `manifest unknown`, the tag does not exist. List the tags that do:

```console
$ skopeo list-tags docker://<image>
```

For an unknown certificate authority, place the registry's CA at `/etc/docker/certs.d/<host>/ca.crt` and retry the pull. A site with many hosts runs a pull-through cache instead: a local registry that fetches each Docker Hub image once and serves it to every host (see the [Harbor Field Manual](/docs/harbor/)).

### Container Exits Immediately

Symptom: `docker ps` shows nothing; `docker ps -a` shows `Exited (N)` seconds after start.

Read the container's last output:

```console
$ docker logs <name>
```

Check the exit code and OOM flag:

```console
$ docker inspect --format '{{.State.ExitCode}} {{.State.OOMKilled}}' <name>
```

Two different exit statuses are in play when you read an exit code. The `docker run` command returns its own status when Docker cannot start the container, and `.State.ExitCode` records the status of the container's main process:

| Code | Where you see it | Meaning |
| --- | --- | --- |
| 0 | `.State.ExitCode` | The main process finished normally. |
| 125 | `docker run` status | Docker itself failed, for example a bad flag. |
| 126 | `docker run` status | The command exists but cannot be run, for example no execute permission. |
| 127 | `docker run` status | The command was not found in the image. |
| 137 | `.State.ExitCode` | Commonly SIGKILL; with `OOMKilled true`, the memory limit. |

A code above 128 commonly means a signal ended the process; subtract 128 to get the signal number (137 is signal 9, SIGKILL). An application can also return such a number explicitly, so confirm the cause with `.State.Error`, `.State.OOMKilled`, `docker events` and the kernel log before you raise `--memory`.

Bypass the entrypoint and look around:

```console
$ docker run --rm -it --entrypoint sh <image>
```

List the files the container added (`A`), changed (`C`) or deleted (`D`) in its writable layer, which shows what the program wrote before it died:

```console
$ docker diff <name>
```

Save the stopped container, writable layer included, as a new image you can open and search. The original container stays untouched as evidence:

```console
$ docker commit <name> <image>:debug
```

Open a shell in that snapshot, with the entrypoint bypassed so the crash does not repeat:

```console
$ docker run --rm -it --entrypoint sh <image>:debug
```

An exit code of 0 a few seconds after start usually means the main process moved itself to the background or finished its work. The process in `CMD` must stay in the foreground for the container to keep running.

### Exec Format Error

Symptom: the container exits at once with `exec format error`, often after the warning `The requested image's platform (linux/amd64) does not match the detected host platform`.

The image was built for a different CPU architecture than the host, for example an x86 image on an ARM board. Print the image's platform:

```console
$ docker image inspect --format '{{.Os}}/{{.Architecture}}' <image>
```

Print the host's architecture to compare:

```console
$ uname -m
```

`x86_64` matches `amd64`, and `aarch64` matches `arm64`. Pull or build an image for the host's architecture; see the `--platform` build in [Build an Image](#build-an-image). If the architectures match, check the entrypoint: a shell script without a `#!` line at the top shows the same error.

### Container Shows Unhealthy

Symptom: `docker ps` or `docker compose ps` shows `(unhealthy)` while the service seems to work.

Likely causes, in order: the health-check command does not exist in the image (for example, `curl` is missing from a slim image or a distroless image, which has no shell or package manager); the check uses the wrong port or path; the application starts slower than the check allows. Read the last check results, which include the command's output:

```console
$ docker inspect --format '{{json .State.Health}}' <name>
```

Fix the `healthcheck` test to use a tool the image contains and the port the application listens on inside the container. For a slow start, set `start_period`: failed checks during that period do not count toward `retries`.

### Build Cannot Find a File

Symptom: `docker build` fails with `failed to compute cache key` and `not found` on a `COPY` line.

`COPY` reads only from the build context, and the file is outside it or excluded by `.dockerignore`. Check which directory you passed as the context (the last argument to `docker build`) and look for the file in `.dockerignore`:

```console
$ cat .dockerignore
```

Run the build from the directory that contains the file, or remove its pattern from `.dockerignore`. Paths in `COPY` are relative to the context, not to the Dockerfile's location. See [Write a Dockerfile](#write-a-dockerfile).

### Container Cannot Resolve Host Names

Symptom: `could not resolve host` inside the container while the host resolves fine.

Test resolution from inside:

```console
$ docker exec <name> getent hosts <hostname>
```

Container-to-container names resolve only on user-defined networks; put both containers on one. For external names, point the daemon at reachable resolvers in `/etc/docker/daemon.json` (lab addresses shown):

```json
{ "dns": ["10.0.0.2", "10.0.0.3"] }
```

Restart the daemon, then recreate the container:

```console
$ sudo systemctl restart docker
```

### No Space Left on Device

Symptom: `no space left on device` on pulls or builds; the filesystem holding `/var/lib/docker` or, with the containerd image store, `/var/lib/containerd` is at 100 percent.

See where the space went:

```console
$ docker system df
```

Clear the most common cause, build cache:

```console
$ docker builder prune
```

Find the largest container logs; the files under `/var/lib/docker` are readable only by root:

```console
$ sudo du -h $(docker inspect --format '{{.LogPath}}' $(docker ps -q)) | sort -h | tail -5
```

Check which logging driver the affected container uses:

```console
$ docker inspect --format '{{.HostConfig.LogConfig.Type}}' <name>
```

Docker manages these log files itself, and editing or truncating them from outside can interfere with its logging. Instead, save the log lines you need as incident evidence to a disk with free space:

```console
$ docker logs <name> 2>&1 | gzip > <evidence-dir>/<name>.log.gz
```

Then add the `log-opts` size caps to the container's definition and recreate the container through its normal deployment procedure, keeping its data in volumes. Removing a container removes its log file. For a Compose service:

```console
$ docker compose up -d --force-recreate <service>
```

[Reclaim Disk Space](#reclaim-disk-space) lists the other prune commands and the log caps.

### Permission Denied on Bind Mounts

Symptom: the container gets `Permission denied` reading or writing a bind-mounted path that looks fine on the host.

Check who the container runs as:

```console
$ docker exec <name> id
```

The host UID that needs access depends on how the daemon maps user IDs. On a rootful daemon without user-namespace remapping, the container UID is the host UID. In rootless mode, container root maps to your own UID and container UID `n` maps into your subordinate range (the range start plus `n` minus 1); with `userns-remap`, container UID `n` maps to the remap user's range start plus `n`. Check for `rootless` or `userns` under Security Options:

```console
$ docker info --format '{{.SecurityOptions}}'
```

Work out the host UID and GID that the container user maps to, then give them only the access the application needs on its own directory:

```console
$ sudo chown -R <host-uid>:<host-gid> /srv/appdata
```

On hosts that enforce SELinux (Security-Enhanced Linux), such as Fedora and RHEL, relabel the path by adding `:z` (shared between containers) or `:Z` (private to one container) to the mount; never use either on system directories such as `/home` or `/etc`:

```console
$ docker run -d -v /srv/appdata:/data:Z <image>
```

### Compose Cannot Find a Configuration File

Symptom: `no configuration file provided: not found` from any `docker compose` command.

Compose searches the current directory and its parents for `compose.yaml`, `compose.yml`, `docker-compose.yaml` or `docker-compose.yml`, and stops at the first one it finds. The error means none exists anywhere in that chain, usually because of a typo in the file name or because the shell is in the wrong directory. Confirm the file is where you expect it:

```console
$ ls compose.yaml
```

Or name it explicitly from anywhere:

```console
$ docker compose -f /path/to/compose.yaml up -d
```

## Quick Reference

| Task | Command |
| --- | --- |
| Versions of client and daemon | `docker version` |
| Daemon configuration | `docker info` |
| Pull by digest | `docker pull <image>@sha256:<digest>` |
| Build and tag | `docker build -t <name>:<tag> .` |
| Build for another architecture | `docker build --platform linux/arm64 -t <name>:<tag> .` |
| Image digest | `docker image inspect <image> --format '{{index .RepoDigests 0}}'` |
| Save and load | `docker save -o images.tar <image>` then `docker load -i images.tar` |
| Run a service | `docker run -d --name <name> --restart unless-stopped -p 127.0.0.1:8080:8080 <image>` |
| Shell inside | `docker exec -it <name> sh` |
| Recent logs | `docker logs --since 10m <name>` |
| Exit code and OOM flag | `docker inspect --format '{{.State.ExitCode}} {{.State.OOMKilled}}' <name>` |
| Health-check results | `docker inspect --format '{{json .State.Health}}' <name>` |
| User network | `docker network create <net>` |
| Named volume | `docker run -d --mount type=volume,src=<vol>,dst=<path> <image>` |
| Stack up and down | `docker compose up -d` and `docker compose down` |
| Update a stack's images | `docker compose pull` then `docker compose up -d` |
| Compose health and status | `docker compose ps` |
| Merged Compose file | `docker compose config` |
| Push | `docker login <registry>` then `docker push <registry>/<repo>:<tag>` |
| Disk use | `docker system df -v` |
| Rootless setup | `dockerd-rootless-setuptool.sh install` |
| Containers as a short table | `docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}'` |
| Multi-architecture build and push | `docker buildx build --platform linux/amd64,linux/arm64 -t <ref> --push .` |
| Image to a host over SSH | `docker save <image> \| ssh <user>@<host> docker load` |
| Mirror an image between registries | `crane copy <src-image> <dst-image>` |
| One-off command in a service | `docker compose run --rm -T <service> <command>` |
| Command on a remote engine | `docker --context <context> ps` |
| Sockets inside a container | `sudo nsenter -t <pid> -n ss -ltn` |

| File or Setting | Purpose |
| --- | --- |
| `/etc/docker/daemon.json` | Daemon settings: log driver, DNS, `live-restore`, features. |
| `/etc/docker/certs.d/<host>/ca.crt` | CA for a private registry. |
| `~/.docker/config.json` | Registry credentials and credential helpers. |
| `.dockerignore` | Files left out of the build context. |
| `/var/lib/docker` | Data root: containers, volumes, logs, and images on the older storage driver. |
| `/var/lib/containerd` | Images and snapshots with the containerd image store. |
| `"log-opts": {"max-size": "10m", "max-file": "3"}` | Cap container logs. |
| `"features": {"containerd-snapshotter": true}` | Switch an upgraded host to the containerd image store. |

## Sources

- [Docker CLI reference](https://docs.docker.com/reference/cli/docker/): every `docker` command and flag used here.
- [Dockerfile reference](https://docs.docker.com/reference/dockerfile/): Dockerfile instructions, the exec and shell forms of `CMD` and `ENTRYPOINT`, and `.dockerignore`.
- [Build context](https://docs.docker.com/build/concepts/context/) and [Multi-stage builds](https://docs.docker.com/build/building/multi-stage/): what `COPY` can read and how stages work.
- [Docker Engine 29 release notes](https://docs.docker.com/engine/release-notes/29/) and [moby/moby releases](https://github.com/moby/moby/releases): versions, dates, the 29.0 default changes, the 29.3 API minimum and the 29.5 rootless network driver.
- [Install Docker Engine](https://docs.docker.com/engine/install/): the per-distribution package repositories and service start.
- [Running containers](https://docs.docker.com/engine/containers/run/): `docker run`, exit codes 125 to 127, restart policies and resource limits.
- [containerd image store](https://docs.docker.com/engine/storage/containerd/) and [Daemon configuration](https://docs.docker.com/engine/daemon/): the Engine 29 default, the `containerd-snapshotter` feature and the data directories.
- [Rootless mode](https://docs.docker.com/engine/security/rootless/): prerequisites, the setup tool, the socket path and lingering.
- [Networking overview](https://docs.docker.com/engine/network/): user-defined networks, the embedded DNS server and published ports.
- [Volumes](https://docs.docker.com/engine/storage/volumes/) and [Bind mounts](https://docs.docker.com/engine/storage/bind-mounts/): `-v` and `--mount`, and how each handles a missing volume or host path.
- [Docker Compose](https://docs.docker.com/compose/), the [Compose file reference](https://docs.docker.com/reference/compose-file/) and [docker/compose releases](https://github.com/docker/compose/releases): Compose commands, profiles, merge rules and the v5 release.
- [Logging drivers](https://docs.docker.com/engine/logging/): the `json-file` driver and `log-opts`.
- [Docker Hub pull usage and limits](https://docs.docker.com/docker-hub/usage/pulls/): the pull rate limits.
- [OCI Image Format](https://github.com/opencontainers/image-spec) and [OCI Distribution](https://github.com/opencontainers/distribution-spec) specifications: images, digests and the registry API.
- [skopeo copy](https://github.com/containers/skopeo/blob/main/docs/skopeo-copy.1.md): transports and flags.
- [skopeo sync](https://github.com/containers/skopeo/blob/main/docs/skopeo-sync.1.md) and [skopeo(1)](https://github.com/containers/skopeo/blob/main/docs/skopeo.1.md): copying whole repositories and the global `--override-arch` option.
- [crane command reference](https://github.com/google/go-containerregistry/blob/main/cmd/crane/doc/crane.md): `copy`, `ls`, `digest`, `manifest`, `config`, `pull`, `push` and `export`.
- [Build secrets](https://docs.docker.com/build/building/secrets/), [Cache storage backends](https://docs.docker.com/build/cache/backends/), [Build attestations](https://docs.docker.com/build/metadata/attestations/) and [Bake](https://docs.docker.com/build/bake/): secret and SSH mounts, the registry cache and its driver requirement, SBOM and provenance, and `docker buildx bake`.
- [Multi-platform builds](https://docs.docker.com/build/building/multi-platform/) and [docker buildx build](https://docs.docker.com/reference/cli/docker/buildx/build/): builders, QEMU emulation, `--push` and `--load`.
- [Format command and log output](https://docs.docker.com/go/formatting/): Go templates for `--format`.
- [Docker contexts](https://docs.docker.com/engine/manage-resources/contexts/): remote engines over SSH.

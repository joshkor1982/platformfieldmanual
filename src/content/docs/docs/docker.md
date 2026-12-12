---
title: "Docker Field Manual"
description: "What containers and images are, and the Docker commands to build, run, network, store, ship, clean up and rescue them from the command line."
sidebar:
  label: "Docker"
  order: 10
---

Download the [Docker PDF](/field-manuals/docker.pdf) for offline use, the [EPUB](/field-manuals/epub/docker.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#docker-field-manual).

## About This Manual

This manual explains what containers, images and registries are, then covers the Docker commands that carry a working day: building and running images, networks, volumes, Compose, registries, disk hygiene, a few security defaults, rootless mode, and the failures you meet most. It is also the series' introduction to container concepts: the [Podman Field Manual](/docs/podman/) and the [containerd Field Manual](/docs/containerd/) build on the ideas defined here. It leaves out Swarm, Docker Desktop's graphical tools, and running containers under an orchestrator (see the [Kubernetes Field Manual](/docs/kubernetes/)). You need a Linux shell and `sudo`; the [Linux and systemd Field Manual](/docs/linux_systemd/) covers both.

It was written against **Docker Engine 29.10.2** (released 2026-12-10) and **Docker Compose 5.8.1** (released 2026-11-27), the `docker compose` plugin. Engine 29.0 changed several defaults, and those changes are flagged inline. Commands were checked against docs.docker.com and the Engine release notes on 2026-12-12. Sample output appears only where it is deterministic. The `$` is the shell prompt; do not type it. Placeholders sit in angle brackets, and example registries use `registry.example.test`.

## What It Is

A **container** is an ordinary Linux process that the kernel fences off: it gets its own view of the filesystem, process list, network and hostname (through kernel **namespaces**), and limits on CPU and memory (through **cgroups**). It is not a virtual machine; it shares the host's kernel, starts in milliseconds and costs little more than the process itself.

An **image** is the packaged filesystem and settings a container starts from: the binaries, libraries and files the program needs, plus defaults such as the command to run and the user to run it as. An image is built in read-only **layers**, one per build step, and a container adds one thin writable layer on top. When the container is removed, that writable layer goes with it. Anything that must survive goes in a volume.

Both formats are open standards from the **Open Container Initiative (OCI)**, so an image built with Docker runs under Podman, containerd or Kubernetes unchanged.

Docker is several programs stacked on top of each other. When you type `docker run nginx:1.27`:

1. The `docker` CLI sends the request to the **Docker daemon** (`dockerd`) over the socket `/var/run/docker.sock`.
2. `dockerd` asks **containerd**, the runtime that manages images and container lifecycles, to pull the image if it is missing and to create the container.
3. containerd hands the container to **runc**, the low-level OCI runtime that makes the kernel calls to create the namespaces and cgroups, and then starts your process.

You rarely touch containerd or runc directly on a Docker host. They become visible on Kubernetes nodes, where the kubelet talks to containerd without Docker; the [containerd Field Manual](/docs/containerd/) covers that view.

### Image Names, Tags and Digests

An image reference has up to four parts. Take `registry.example.test/team/app:1.4.2`:

| Part | Example | Meaning |
| --- | --- | --- |
| Registry | `registry.example.test` | The server that stores the image. Omitted, Docker uses Docker Hub (`docker.io`). |
| Repository | `team/app` | The image's name within the registry. Official Docker Hub images live under `library/`, so `nginx` means `docker.io/library/nginx`. |
| Tag | `1.4.2` | A human label. Omitted, Docker uses `latest`. Tags are mutable: the owner can point them at a new image at any time. |
| Digest | `@sha256:<digest>` | The SHA-256 hash of the image's manifest. A digest never changes, so it always names the same bytes. |

A **registry** is the server that stores and serves images over the OCI Distribution API: Docker Hub, GitHub Container Registry, a cloud provider's registry, or your own (the [Harbor Field Manual](/docs/harbor/) runs one). Pin production deployments by digest, or at least by an exact version tag; never by `latest`.

Since Engine 29.0, fresh installs keep images in the **containerd image store**: image data lives under `/var/lib/containerd` rather than `/var/lib/docker`, and multi-platform images keep every architecture. Hosts upgraded from earlier releases keep the older storage driver until you switch.

### Rootful and Rootless

By default `dockerd` runs as root, and anyone who can reach its socket can start a container that mounts the host's root filesystem. That is why membership in the `docker` group is root-equivalent. **Rootless mode** runs the daemon and its containers as an ordinary user inside a **user namespace**: a kernel feature that maps UID 0 inside the namespace to your own UID outside, and maps the other container UIDs onto a block of unused host IDs listed for your user in `/etc/subuid` and `/etc/subgid` (the **subordinate ID** ranges). A breakout from a rootless container lands as you, not as root. [Rootless Mode](#rootless-mode) below sets it up; Podman runs this way by default (see the [Podman Field Manual](/docs/podman/)).

## Install and Check the Engine

Docker publishes package repositories for Debian, Ubuntu, Fedora, RHEL and other distributions; follow the per-distribution page under docs.docker.com/engine/install rather than the distribution's own older `docker.io` package. The convenience script at `get.docker.com` is meant for test machines, not production.

Confirm the client and daemon versions; both sections must appear, or the client cannot reach the daemon:

```console
$ docker version
```

Show the daemon's configuration, including the storage driver, the cgroup version and whether it runs rootless:

```console
$ docker info
```

Run a test container that prints a message and exits:

```console
$ docker run --rm hello-world
```

Daemon settings live in `/etc/docker/daemon.json`. Most changes need a daemon restart, which stops running containers unless `"live-restore": true` is set (the [Linux Hardening Field Manual](/docs/linux_hardening/) covers that and other daemon defaults).

## Images

With the concepts in place, these are the commands for getting, building and inspecting images.

Pull an image:

```console
$ docker pull nginx:1.27
```

Pull by digest, immune to tag moves:

```console
$ docker pull nginx@sha256:<digest>
```

Build from the `Dockerfile` in the current directory:

```console
$ docker build -t <name>:<tag> .
```

Build with a different Dockerfile:

```console
$ docker build -t <name>:<tag> -f Dockerfile.prod .
```

Pass a build argument:

```console
$ docker build -t <name>:<tag> --build-arg VERSION=1.4.0 .
```

Build without cache, for a suspected stale layer:

```console
$ docker build --no-cache -t <name>:<tag> .
```

Build for another architecture:

```console
$ docker build --platform linux/arm64 -t <name>:<tag> .
```

Add a second tag to an existing image:

```console
$ docker tag <name>:<tag> registry.example.test/<name>:<tag>
```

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

Scan an image for known vulnerabilities before you ship it with Trivy (see the [Trivy Field Manual](/docs/trivy/)), and sign it with Cosign (see the [Cosign Field Manual](/docs/cosign/)).

### Save and Load for Disconnected Hosts

A host with no registry access still takes images as files. `docker save` writes images to a tar archive; `docker load` reads it back.

Write one or more images to a tar:

```console
$ docker save -o images.tar <name>:<tag> <other>:<tag>
```

Compress on the way out:

```console
$ docker save <name>:<tag> | gzip > image.tar.gz
```

Load on the far side; `load` accepts the plain tar or one compressed with gzip, bzip2, xz or zstd:

```console
$ docker load -i images.tar
```

`save` keeps the repository and tag names inside the archive, so the loaded image appears under the same name. Use `save` and `load` for images; `export` and `import` flatten a container's filesystem and lose history and metadata. For whole application bundles carried into a disconnected cluster, see the [Zarf Field Manual](/docs/zarf/).

## Running Containers

`docker run` creates a container from an image and starts it. Most of what makes a container production-ready is in its flags.

Run detached with a name:

```console
$ docker run -d --name <name> <image>
```

Run interactively and remove the container on exit:

```console
$ docker run --rm -it <image> sh
```

The flags that matter on a serious `run`:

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
| `--user 1000:1000` | Run as this UID and GID instead of the image default. |
| `--read-only` | Mount the root filesystem read-only. |
| `--tmpfs /tmp` | Writable scratch space inside a read-only container. |

Run a hardened long-lived service:

```console
$ docker run -d --name <name> --restart unless-stopped \
    --memory 512m --cpus 1 --user 1000:1000 \
    --read-only --tmpfs /tmp -p 127.0.0.1:8080:8080 <image>
```

Restart policies:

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

Stop gracefully: Docker sends SIGTERM, then SIGKILL after 10 seconds by default:

```console
$ docker stop <name>
```

Start a stopped container again:

```console
$ docker start <name>
```

:::caution
`rm -f` kills the container immediately and deletes its writable layer. Anything not in a volume is gone.
:::

Remove a container, running or not:

```console
$ docker rm -f <name>
```

## Exec, Logs, Copy, Stats and Events

Once a container runs, these commands let you look inside it and watch it without restarting anything.

Open a shell in a running container:

```console
$ docker exec -it <name> sh
```

Run one command as root inside a container that runs as another user:

```console
$ docker exec -u 0 <name> <command>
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

Replay the events of the last hour, such as kills and OOM deaths, then exit:

```console
$ docker events --since 1h --until "$(date +%s)"
```

Print a container's exit code:

```console
$ docker inspect --format '{{.State.ExitCode}}' <name>
```

Print its restart count and whether the kernel's out-of-memory (OOM) killer stopped it:

```console
$ docker inspect --format '{{.RestartCount}} {{.State.OOMKilled}}' <name>
```

## Networking

Every container gets its own network namespace, so Docker connects containers to virtual networks and forwards host ports to them. Containers on the same user-defined network reach each other by container name; Docker's embedded DNS server at `127.0.0.11` resolves them. The default `bridge` network has no such DNS, which is the first reason to make your own. The [Networking Field Manual](/docs/networking/) covers the underlying addressing and NAT.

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

Publish a port on every host interface:

```console
$ docker run -d -p 8080:80 <image>
```

Publish on loopback only, invisible from the network:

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

Test DNS from one container to another on the same network:

```console
$ docker exec <name> getent hosts <other-name>
```

Print a container's address on each network:

```console
$ docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' <name>
```

## Volumes and Bind Mounts

Because a container's writable layer dies with it, data that must survive goes in a mount. A named **volume** is storage Docker creates and manages, and it outlives any container that uses it. A **bind mount** maps a host path into the container; the container sees exactly what the host has, permissions included.

Create a volume:

```console
$ docker volume create <vol>
```

Run with the volume mounted:

```console
$ docker run -d -v <vol>:/var/lib/data <image>
```

Bind-mount a host directory read-only:

```console
$ docker run -d -v /srv/config:/etc/app:ro <image>
```

Use the long form, which fails loudly on typos instead of creating a new empty volume:

```console
$ docker run -d --mount type=volume,src=<vol>,dst=/var/lib/data <image>
```

List volumes:

```console
$ docker volume ls
```

Find a volume's path on the host:

```console
$ docker volume inspect <vol> --format '{{.Mountpoint}}'
```

Back up a volume to a tar on the host by mounting it into a short-lived container:

```console
$ docker run --rm -v <vol>:/data -v "$PWD":/backup alpine \
    tar czf /backup/<vol>.tar.gz -C /data .
```

Stop the container that writes to the volume first, or copy from a database's own dump; a tar of live database files is not a consistent backup (see the [Backup and Recovery Field Manual](/docs/backup_recovery/)).

:::caution
Removing a volume deletes its data permanently. Check nothing references it first.
:::

Remove a volume:

```console
$ docker volume rm <vol>
```

## Deploy Docker

Running one container by hand does not describe a real application: most services need their own network, a volume for anything that must survive a restart, and often a sibling container such as a database. **Compose** describes all of that in one YAML file, `compose.yaml`, and manages the whole stack as one unit. Compose is the only one of the series' three deployment methods, Kubernetes with Helm, Kubernetes with plain manifests, or Docker Compose, that applies here: Docker runs containers on one host and has no Kubernetes integration of its own, so deploying an application onto a Kubernetes cluster goes through the kubelet and containerd instead, not through the Docker Engine (see the [containerd Field Manual](/docs/containerd/) and the [Kubernetes Field Manual](/docs/kubernetes/)).

Compose 5 is the current major version; it skipped 3 and 4 to avoid confusion with the old `version: "3"` file formats, and the command is still `docker compose`. The standalone `docker-compose` (with a hyphen) is Compose v1, which is retired. The Compose Specification file has no top-level `version:` key; Compose accepts one for backward compatibility but ignores it with a warning.

### With Docker Compose

This stack runs one web server with a named volume for its content, a health check, and a restart policy, the parts a Compose file needs beyond the image itself. Save it as `compose.yaml`:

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

The pinned tag (`nginx:1.27`, never `latest`) and the restart policy carry over from a plain `docker run` as shown in [Running Containers](#running-containers). The named volume `web-content` outlives the container, the same role a volume plays outside Compose in [Volumes and Bind Mounts](#volumes-and-bind-mounts). The `healthcheck` block runs `curl` inside the container on the interval shown and marks it `unhealthy` after three failures in a row, so `docker compose ps` reports more than "running".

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

Stop and remove the stack's containers and networks:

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

### Profiles

A service with a `profiles:` key starts only when its profile is activated; use this for debug tooling and one-shot jobs.

Start the stack plus one profile's services:

```console
$ docker compose --profile debug up -d
```

Activate a profile for every command in the shell:

```console
$ export COMPOSE_PROFILES=debug
```

### Override Files

Compose merges `compose.yaml` with `compose.override.yaml` automatically; use the override for local-only tweaks and keep it out of production.

Stack explicit files for an environment instead:

```console
$ docker compose -f compose.yaml -f compose.prod.yaml up -d
```

Later files win on conflicts. Check the merge result with `docker compose config` before trusting it.

This stack is a lab starting point. For production, put TLS in front of the service instead of publishing it in plain HTTP (see the [TLS Certificates manual](/docs/tls_certificates/)), pass credentials through an environment file or a secrets manager rather than inline values (see the [Secrets manual](/docs/secrets/)), and decide how the named volume's data is backed up (see the [Backup and Recovery manual](/docs/backup_recovery/)).

## Registry Work

Shipping an image means pushing it to a registry under a reference that names that registry. The credentials `docker login` stores live in `~/.docker/config.json` or the credential helper it names; Podman, Skopeo and Trivy read the same file.

Log in to a registry:

```console
$ docker login registry.example.test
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

A registry signed by a private certificate authority needs its CA at `/etc/docker/certs.d/<host>[:<port>]/ca.crt` on every client; the [Harbor Field Manual](/docs/harbor/) and the [TLS and Certificates Field Manual](/docs/tls_certificates/) cover the details.

### Registry-to-Registry Copies With Skopeo

**Skopeo** copies and inspects images in registries and archives without a daemon, which suits CI jobs and transfer hosts. The [Moving Data Field Manual](/docs/moving_data/) covers carrying the files across a gap.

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

## Cleanup and Disk

Images, stopped containers, build cache and logs accumulate until the disk fills. Measure first, then prune from the least destructive end.

See what is using space, by category:

```console
$ docker system df
```

Itemize it per image, container and volume:

```console
$ docker system df -v
```

The prune ladder, least to most destructive:

| Command | Removes |
| --- | --- |
| `docker container prune` | Stopped containers. |
| `docker image prune` | Dangling (untagged) images only. |
| `docker image prune -a` | Every image no container uses. |
| `docker builder prune` | Build cache. |
| `docker volume prune` | Anonymous volumes no container uses; add `--all` for named ones too. |
| `docker system prune` | Stopped containers, unused networks, dangling images, build cache. |

Remove stopped containers:

```console
$ docker container prune
```

Remove build cache older than two days:

```console
$ docker builder prune --filter until=48h
```

:::caution
`system prune -a --volumes` removes every unused image and every unused volume. On a host where a stack is temporarily down, that is the stack's images and data.
:::

Reclaim everything not in use right now:

```console
$ docker system prune -a --volumes
```

### Log Growth

The default `json-file` log driver grows without bound unless capped. Cap it per container:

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

## Security Quick Wins

A container is only as isolated as its flags allow. These defaults cost nothing for most services; the [Linux Hardening Field Manual](/docs/linux_hardening/) covers the host side, including daemon-wide defaults.

Drop every Linux capability and add back only what the process needs:

```console
$ docker run -d --cap-drop ALL --cap-add NET_BIND_SERVICE <image>
```

Forbid privilege escalation through setuid binaries:

```console
$ docker run -d --security-opt no-new-privileges <image>
```

Run as a non-root user even when the image defaults to root:

```console
$ docker run -d --user 1000:1000 <image>
```

Cap the process count against fork bombs:

```console
$ docker run -d --pids-limit 256 <image>
```

Combine a read-only root, tmpfs scratch and the flags above for any service that does not need to write its own filesystem. Never run `--privileged`, and never mount `/var/run/docker.sock` into a container you do not fully trust; whoever holds the socket holds root on the host.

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

Run the setup tool as your own user; it creates a `docker.service` user unit:

```console
$ dockerd-rootless-setuptool.sh install
```

Point the CLI at your rootless daemon's socket:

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

## When It Breaks

### Cannot Connect to the Daemon

Symptom: `Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?`

Check the service:

```console
$ systemctl status docker
```

Start it:

```console
$ sudo systemctl start docker
```

If the daemon runs but you get `permission denied` on the socket, your user is not in the `docker` group. A rootless install shows the same message when `DOCKER_HOST` is unset; export it as in [Rootless Mode](#rootless-mode).

:::caution
Membership in the `docker` group is root-equivalent on that host. Grant it deliberately.
:::

Add a user to the group; they must log out and back in:

```console
$ sudo usermod -aG docker <user>
```

### Client Version Is Too Old

Symptom: `client version 1.43 is too old. Minimum supported API version is 1.44, please upgrade your client to a newer version` from a tool that talks to the Docker API, after an Engine upgrade.

Engine 29.0 to 29.2 refused API versions older than 1.44 (Docker 25). Engine 29.3 lowered the floor to 1.40 (Docker 19.03). Upgrade the Engine to the current 29.x release, then upgrade the tool or its Docker SDK. For a client you cannot upgrade, the `min-api-version` key in `daemon.json` (or the `DOCKER_MIN_API_VERSION` variable in the daemon's environment) lowers the floor to as far as 1.24; the Engine source reserves it for exceptional cases, because old API versions are slated for removal.

Show the API versions the client and daemon speak:

```console
$ docker version
```

### Port Already Allocated

Symptom: `Bind for 0.0.0.0:8080 failed: port is already allocated`.

Find the container holding the port:

```console
$ docker ps --filter publish=8080
```

If no container holds it, find the host process:

```console
$ sudo ss -ltnp 'sport = :8080'
```

Free it or publish on another host port:

```console
$ docker run -d -p 8081:80 <image>
```

### Name Conflicts

Symptom: `Conflict. The container name "/<name>" is already in use`.

See the old container, probably exited:

```console
$ docker ps -a --filter name=<name>
```

Remove it and rerun:

```console
$ docker rm <name>
```

### Image Pull Failures and Rate Limits

Symptom: `toomanyrequests: You have reached your pull rate limit` from Docker Hub, `manifest unknown` for a bad tag, or `x509: certificate signed by unknown authority` from a private registry.

Docker Hub allows 100 pulls per 6 hours per IPv4 address (or IPv6 /64) without logging in, and 200 per 6 hours for a free personal account. Log in to raise the limit:

```console
$ docker login
```

For `manifest unknown`, list the tags that exist:

```console
$ skopeo list-tags docker://<image>
```

For an unknown certificate authority, place the registry's CA at `/etc/docker/certs.d/<host>/ca.crt` and retry the pull. A busy site puts a pull-through cache in front of Docker Hub instead (see the [Harbor Field Manual](/docs/harbor/)).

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

Read the exit code:

| Code | Meaning |
| --- | --- |
| 125 | Docker itself failed, for example a bad flag. |
| 126 | The command exists but cannot be run, for example no execute permission. |
| 127 | The command was not found in the image. |
| 137 | Killed by SIGKILL; with `OOMKilled true`, the memory limit. Raise `--memory`. |

Bypass the entrypoint and look around:

```console
$ docker run --rm -it --entrypoint sh <image>
```

A container also exits cleanly when its main process daemonizes or finishes; the process in `CMD` must stay in the foreground.

### DNS Failures Inside Containers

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

### Disk Full

Symptom: `no space left on device` on pulls or builds; the filesystem holding `/var/lib/docker` or, with the containerd image store, `/var/lib/containerd` is at 100 percent.

See where the space went:

```console
$ docker system df
```

Clear the usual offender, build cache:

```console
$ docker builder prune
```

Find any runaway container log; the files under `/var/lib/docker` are readable only by root:

```console
$ sudo du -h $(docker inspect --format '{{.LogPath}}' $(docker ps -q)) | sort -h | tail -5
```

:::caution
Truncating a log loses its history. Cap sizes with `log-opts` afterward so it does not regrow.
:::

Truncate the worst one in place:

```console
$ sudo truncate -s 0 <log-path>
```

### Permission Denied on Bind Mounts

Symptom: the container gets `Permission denied` reading or writing a bind-mounted path that looks fine on the host.

Check who the container runs as:

```console
$ docker exec <name> id
```

The container's UID must have access to the host path. Fix ownership on the host:

```console
$ sudo chown -R 1000:1000 /srv/appdata
```

On SELinux hosts (Fedora, RHEL), relabel by adding `:z` (shared between containers) or `:Z` (private to one container) to the mount; never use either on system directories such as `/home` or `/etc`:

```console
$ docker run -d -v /srv/appdata:/data:Z <image>
```

### Compose Cannot Find a Configuration File

Symptom: `no configuration file provided: not found` from any `docker compose` command.

Compose searches the current directory and its parents for `compose.yaml`, `compose.yml`, `docker-compose.yaml` or `docker-compose.yml`, and stops at the first one it finds. The error means none exists anywhere in that chain, usually a typo in the file name or a shell sitting in the wrong directory tree. Confirm the file is where you expect it:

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
| Image digest | `docker image inspect <image> --format '{{index .RepoDigests 0}}'` |
| Save and load | `docker save -o images.tar <image>` then `docker load -i images.tar` |
| Run a service | `docker run -d --name <name> --restart unless-stopped -p 127.0.0.1:8080:8080 <image>` |
| Shell inside | `docker exec -it <name> sh` |
| Recent logs | `docker logs --since 10m <name>` |
| Exit code and OOM flag | `docker inspect --format '{{.State.ExitCode}} {{.State.OOMKilled}}' <name>` |
| User network | `docker network create <net>` |
| Named volume | `docker run -d --mount type=volume,src=<vol>,dst=<path> <image>` |
| Stack up and down | `docker compose up -d` and `docker compose down` |
| Compose health and status | `docker compose ps` |
| Merged Compose file | `docker compose config` |
| Push | `docker login <registry>` then `docker push <registry>/<repo>:<tag>` |
| Disk use | `docker system df -v` |
| Rootless setup | `dockerd-rootless-setuptool.sh install` |

| File or Setting | Purpose |
| --- | --- |
| `/etc/docker/daemon.json` | Daemon settings: log driver, DNS, `live-restore`, features. |
| `/etc/docker/certs.d/<host>/ca.crt` | CA for a private registry. |
| `~/.docker/config.json` | Registry credentials and credential helpers. |
| `/var/lib/docker` | Data root: containers, volumes, logs, and images on the older storage driver. |
| `/var/lib/containerd` | Images and snapshots with the containerd image store. |
| `"log-opts": {"max-size": "10m", "max-file": "3"}` | Cap container logs. |
| `"features": {"containerd-snapshotter": true}` | Switch an upgraded host to the containerd image store. |

## Sources

- [Docker CLI reference](https://docs.docker.com/reference/cli/docker/): every `docker` command and flag used here.
- [Docker Engine 29 release notes](https://docs.docker.com/engine/release-notes/29/) and [moby/moby releases](https://github.com/moby/moby/releases): versions, dates, the 29.0 default changes, the 29.3 API floor and the 29.5 rootless network driver.
- [Running containers](https://docs.docker.com/engine/containers/run/): `docker run`, exit codes 125 to 127, restart policies and resource limits.
- [containerd image store](https://docs.docker.com/engine/storage/containerd/) and [Daemon configuration](https://docs.docker.com/engine/daemon/): the Engine 29 default, the `containerd-snapshotter` feature and the data directories.
- [Rootless mode](https://docs.docker.com/engine/security/rootless/): prerequisites, the setup tool, the socket path and lingering.
- [Networking overview](https://docs.docker.com/engine/network/): user-defined networks, the embedded DNS server and published ports.
- [Storage](https://docs.docker.com/engine/storage/): volumes and bind mounts.
- [Docker Compose](https://docs.docker.com/compose/), the [Compose file reference](https://docs.docker.com/reference/compose-file/) and [docker/compose releases](https://github.com/docker/compose/releases): Compose commands, profiles, merge rules and the v5 release.
- [Logging drivers](https://docs.docker.com/engine/logging/): the `json-file` driver and `log-opts`.
- [Docker Hub pull usage and limits](https://docs.docker.com/docker-hub/usage/pulls/): the pull rate limits.
- [OCI Image Format](https://github.com/opencontainers/image-spec) and [OCI Distribution](https://github.com/opencontainers/distribution-spec) specifications: images, digests and the registry API.
- [skopeo copy](https://github.com/containers/skopeo/blob/main/docs/skopeo-copy.1.md): transports and flags.

---
title: "Podman Field Manual"
description: "Daemonless, rootless containers with Podman: pods, SELinux volumes, pasta networking, Quadlet systemd units, auto-update, and the Podman machine VM on macOS and Windows."
sidebar:
  label: "Podman"
  order: 11
---

Download the [Podman PDF](/field-manuals/podman.pdf) for offline use, the [EPUB](/field-manuals/epub/podman.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#podman-field-manual).

## About This Manual

This manual covers daemonless containers with Podman: rootless operation, images, pods, SELinux-labeled volumes, networking, Quadlet units under systemd, secrets, Kubernetes YAML, the Podman machine VM, and the places Podman differs from Docker enough to bite. It assumes you know what a container, an image and a registry are; the [Docker Field Manual](/docs/docker/) explains them, and most of its `docker` commands work unchanged as `podman`. It leaves out Podman Desktop and the remote API in depth. The [Linux and systemd Field Manual](/docs/linux_systemd/) covers the systemd basics Quadlet builds on.

It was written against **Podman 6.2.1** (released 2026-11-24). Podman 6.0 (released 2026-06-24) removed cgroups v1, iptables, CNI and slirp4netns support, and these removals are flagged inline. The 5.8 line (5.8.11, released the same day as 6.2.1) is still patched for Intel Macs and Windows 10, which Podman 6 no longer supports; where 5.x behaves differently, a one-line note says so. Commands were checked against docs.podman.io and the Podman release notes on 2026-12-12. Sample output appears only where it is deterministic. The `$` is the shell prompt; do not type it. Placeholders sit in angle brackets.

## What It Is

Podman runs the same OCI images and containers as Docker, with the same command line, but without a central daemon. Each `podman` command does its work and exits; a small monitor process called **conmon** stays behind to watch each running container and collect its exit code. There is no root-owned socket that every container depends on, so a non-root user's containers belong to that user and nobody else.

Three consequences shape the rest of this manual:

- **Rootless is the normal case.** Run `podman` as an ordinary user and it runs containers inside a user namespace mapped onto your subordinate UID range, the model the [Docker Field Manual](/docs/docker/#rootful-and-rootless) explains. Run it with `sudo` and you get a separate, rootful set of images and containers.
- **systemd supervises long-lived containers.** With no daemon to restart them, Podman hands services to systemd through **Quadlet**, a generator that turns short unit files into ordinary systemd services.
- **Pods are built in.** A **pod** groups containers that share one network namespace, the same idea as a Kubernetes pod, and Podman reads and writes Kubernetes YAML.

Podman's siblings share its storage and configuration: **Buildah** builds images (`podman build` uses it), and **Skopeo** copies images between registries and archives. Image references and registries work as in Docker with one difference: Podman does not assume Docker Hub. A short name such as `nginx` is resolved through the `unqualified-search-registries` list in `/etc/containers/registries.conf`, and depending on `short-name-mode` Podman prompts you to choose, tries each registry in turn, or refuses. Use fully qualified names such as `docker.io/library/nginx:1.27` in scripts and unit files.

## Install and Check

On Linux, Podman comes from the distribution's packages; Fedora and RHEL ship it by default. On macOS and Windows, Podman runs a Linux VM, covered in [Podman Machine on macOS and Windows](#podman-machine-on-macos-and-windows).

Install on Fedora or RHEL:

```console
$ sudo dnf install podman
```

Install on Debian or Ubuntu:

```console
$ sudo apt-get install podman
```

Print the version; distribution packages often lag the upstream release, so check it before you rely on a 6.x feature:

```console
$ podman version
```

Confirm you are running rootless:

```console
$ podman info --format '{{.Host.Security.Rootless}}'
```

Podman 6 runs only on cgroups v2. Confirm the host before upgrading from 5.x:

```console
$ podman info --format '{{.Host.CgroupsVersion}}'
```

## The Docker-to-Podman Reflex

The command line is intentionally compatible: most `docker` commands work as `podman` verbatim.

Alias it for your shell:

```console
$ alias docker=podman
```

Or install the compatibility package, which provides a `docker` command that runs Podman. It prints an emulation notice on every call until you create `/etc/containers/nodocker`:

```console
$ sudo dnf install podman-docker
```

Tools that need the Docker API socket get one from systemd, with no daemon running between requests.

Start the rootless API socket:

```console
$ systemctl --user enable --now podman.socket
```

Point Docker-API clients at it:

```console
$ export DOCKER_HOST=unix://$XDG_RUNTIME_DIR/podman/podman.sock
```

Print the socket path Podman reports:

```console
$ podman info --format '{{.Host.RemoteSocket.Path}}'
```

`podman compose` is a thin wrapper: it runs an external Compose provider (`docker-compose` or `podman-compose`, whichever is installed) against the Podman socket. Install one of them first, then run a Compose stack:

```console
$ podman compose up -d
```

## Rootless Essentials

Rootless Podman maps your user to root inside the container and maps the container's other UIDs onto your subordinate ID ranges in `/etc/subuid` and `/etc/subgid` (the [Docker Field Manual](/docs/docker/#rootful-and-rootless) explains the model). Most distributions create a range when they create the user; older accounts and directory-service users may have none.

Check your subordinate ID ranges:

```console
$ grep "^$USER:" /etc/subuid /etc/subgid
```

Grant ranges if missing:

```console
$ sudo usermod --add-subuids 100000-165535 --add-subgids 100000-165535 <user>
```

Apply the new mapping to Podman's storage:

```console
$ podman system migrate
```

Show the active mapping from inside the user namespace:

```console
$ podman unshare cat /proc/self/uid_map
```

`podman unshare` runs any command inside your user namespace. It is how you fix ownership on rootless volume content, because those files belong to mapped IDs your normal shell cannot `chown`.

Change ownership of volume content as the mapped user:

```console
$ podman unshare chown -R 100:100 <dir>
```

Keep your own UID identical inside the container, which suits bind mounts of your own files:

```console
$ podman run --rm --userns=keep-id -v "$PWD":/work:Z <image> id
```

### Ports Below 1024

An unprivileged user cannot bind host ports below 1024, so publishing 80 or 443 rootless fails until the kernel threshold is lowered.

Lower it for this boot:

```console
$ sudo sysctl net.ipv4.ip_unprivileged_port_start=80
```

Persist it:

```console
$ printf 'net.ipv4.ip_unprivileged_port_start=80\n' | sudo tee /etc/sysctl.d/50-rootless-ports.conf
```

Or publish a high port and let a reverse proxy or firewall redirect to it:

```console
$ podman run -d -p 8080:80 <image>
```

## Images and Builds

Images, tags and digests work exactly as in Docker; this section covers the commands and the Podman-only transfer tools.

Build from a `Containerfile` or `Dockerfile` in the current directory:

```console
$ podman build -t <name>:<tag> .
```

Pull with a fully qualified name:

```console
$ podman pull docker.io/library/nginx:1.27
```

List images:

```console
$ podman images
```

Log in to a registry; credentials go to `$XDG_RUNTIME_DIR/containers/auth.json`, and Podman also reads `~/.docker/config.json`:

```console
$ podman login registry.example.test
```

Mirrors, insecure registries and private CA trust live in `/etc/containers/registries.conf` and `/etc/containers/certs.d/`; the [Harbor Field Manual](/docs/harbor/) shows both.

Save an image to a tar for a disconnected host:

```console
$ podman save -o image.tar <name>:<tag>
```

Load it on the far side:

```console
$ podman load -i image.tar
```

Copy an image straight to another host over SSH, with no tar file in between:

```console
$ podman image scp <name>:<tag> <user>@<host>::
```

Copy an image from root's storage into a user's storage on the same machine:

```console
$ sudo podman image scp root@localhost::<name>:<tag> <user>@localhost::
```

### Buildah One-Liners

Buildah builds images step by step without a Containerfile when you need surgical control.

Start a working container from a base image:

```console
$ buildah from docker.io/library/alpine:3.20
```

It prints the working container's name, `alpine-working-container` by default. Run a command in it:

```console
$ buildah run alpine-working-container apk add --no-cache curl
```

Copy a file in:

```console
$ buildah copy alpine-working-container ./app /usr/local/bin/app
```

Set the entrypoint:

```console
$ buildah config --entrypoint '["/usr/local/bin/app"]' alpine-working-container
```

Commit it as an image:

```console
$ buildah commit alpine-working-container <name>:<tag>
```

## Running Containers and Pods

Running a single container is the same as in Docker. Pods are where Podman adds something.

Run detached with a name and a published port:

```console
$ podman run -d --name <name> -p 8080:8080 <image>
```

Run interactively and remove on exit:

```console
$ podman run --rm -it <image> sh
```

List running containers:

```console
$ podman ps
```

Follow a log:

```console
$ podman logs -f <name>
```

Open a shell inside:

```console
$ podman exec -it <name> sh
```

### Pods

A pod groups containers behind one shared network namespace, as in Kubernetes: they share `localhost` and the pod's published ports.

Create a pod with its ports; ports belong to the pod, not the members:

```console
$ podman pod create --name <pod> -p 8080:8080
```

Run a container inside it:

```console
$ podman run -d --pod <pod> --name <name> <image>
```

Run a second container that reaches the first through `localhost`:

```console
$ podman run -d --pod <pod> --name <other> <image>
```

List pods with their container counts:

```console
$ podman pod ps
```

Stop a whole pod:

```console
$ podman pod stop <pod>
```

:::caution
Removing a pod removes every container in it.
:::

Remove a pod and its containers:

```console
$ podman pod rm -f <pod>
```

## Volumes on SELinux Hosts

Volumes and bind mounts behave as in Docker. On Fedora, RHEL and their relatives, SELinux also blocks containers from host content that is not labeled for container use, and the mount suffix does the relabeling.

| Suffix | Effect |
| --- | --- |
| `:z` | Relabel shared; several containers may use the path. |
| `:Z` | Relabel private; only this container may use the path. |
| `:U` | Change ownership of the content to the container's effective user. |
| `:ro` | Read-only; combines with the others, comma-separated. |

Mount a host directory privately labeled for one container:

```console
$ podman run -d -v /srv/appdata:/data:Z <image>
```

Mount shared between containers and read-only:

```console
$ podman run -d -v /srv/config:/etc/app:ro,z <image>
```

Fix ownership for a non-root container user at mount time:

```console
$ podman run -d -v /srv/appdata:/data:Z,U <image>
```

:::caution
`:z` and `:Z` rewrite SELinux labels on the host path recursively. Never use them on system directories such as `/home`, `/usr` or `/etc`; relabeling those can break the host.
:::

Named volumes need none of this; Podman labels them correctly on creation:

```console
$ podman volume create <vol>
```

Show where a volume lives:

```console
$ podman volume inspect <vol> --format '{{.Mountpoint}}'
```

Since Podman 6.0, `podman volume prune` removes only unused anonymous volumes, matching Docker; add `--all` to include named ones.

## Networking

Podman uses **netavark** to create networks, **aardvark-dns** to resolve container names, and nftables for firewall rules. Podman 6 removed CNI and iptables support; on a 5.x host still configured for CNI, move to netavark before upgrading. As in Docker, containers resolve each other by name only on a user-defined network, not on the default one.

Create a network:

```console
$ podman network create <net>
```

Run a container on it, and repeat for a second container:

```console
$ podman run -d --name <name> --network <net> <image>
```

Test name resolution between them:

```console
$ podman exec <name> getent hosts <other-name>
```

List networks:

```console
$ podman network ls
```

Show a network's subnet and members:

```console
$ podman network inspect <net>
```

### Rootless Networking and pasta

A rootless user cannot create bridges on the host, so rootless containers get their network from a user-mode stack. **pasta** is the only one in Podman 6; slirp4netns was removed in 6.0 (5.x still accepts `--network slirp4netns`). By default pasta copies the host's addresses into the container's namespace, so the container sees the host's IP rather than a private address.

Publish a port rootless; Podman handles the forwarding:

```console
$ podman run -d -p 8080:80 <image>
```

Select the network mode explicitly when debugging a difference:

```console
$ podman run -d --network pasta -p 8080:80 <image>
```

Reach the host itself from inside a container:

```console
$ podman exec <name> getent hosts host.containers.internal
```

## Deploy Podman

A single `podman run` does not describe a real application, and Podman has no cluster of its own to deploy onto, so two of the series' three deployment methods, Kubernetes with Helm and Kubernetes with plain manifests, do not apply here: deploying onto an actual Kubernetes cluster goes through the kubelet and its container runtime, covered in the [Kubernetes Field Manual](/docs/kubernetes/), not through Podman on a workstation or edge host. What applies instead is Docker Compose, through an external provider, and two Podman-native paths this manual covers separately: Quadlet, which hands a container to systemd, right after this section, and `podman kube play`, which replays a Kubernetes-shaped manifest locally with no cluster at all, in [Generate Kube and Play Kube](#generate-kube-and-play-kube).

### With Docker Compose

Podman ships no Compose engine of its own; `podman compose` is the thin wrapper described in [The Docker-to-Podman Reflex](#the-docker-to-podman-reflex), and it needs `docker-compose` or `podman-compose` installed to do the work. Install one, then this stack runs exactly as it would under Docker: one web server with a named volume for its content, a health check, and a restart policy. Save it as `compose.yaml`:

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

The image name is fully qualified, as [What It Is](#what-it-is) recommends for anything that is not typed interactively. Start the stack:

```console
$ podman compose up -d
```

Confirm the container reports healthy:

```console
$ podman compose ps
```

Prove the service answers:

```console
$ curl --fail http://127.0.0.1:8080/
```

This stack is a lab starting point. For production, put TLS in front of the service (see the [TLS Certificates manual](/docs/tls_certificates/)), pass credentials through a [Podman secret](#secrets) or a secrets manager rather than inline values (see the [Secrets manual](/docs/secrets/)), and decide how the named volume's data is backed up (see the [Backup and Recovery manual](/docs/backup_recovery/)). A host that must restart the stack on boot without a login session is better served by Quadlet, below, than by a Compose file and a cron job.

## Quadlet: Containers Under systemd

Because Podman has no daemon to restart containers, systemd does that job. **Quadlet** is a systemd generator: at every `daemon-reload` it reads small declarative files and writes full systemd services from them. It is the supported way to run Podman containers at boot; the older `podman generate systemd` is deprecated and receives only urgent fixes.

Where the files live, highest precedence first:

| Scope | Directories |
| --- | --- |
| System | `/run/containers/systemd/`, `/etc/containers/systemd/`, `/usr/share/containers/systemd/` |
| User | `$XDG_RUNTIME_DIR/containers/systemd/`, `~/.config/containers/systemd/` |
| User, provided by the administrator | `/etc/containers/systemd/users/<uid>/`, `/etc/containers/systemd/users/` |
| User, shipped by the distribution (6.0 and later) | `/usr/share/containers/systemd/users/<uid>/`, `/usr/share/containers/systemd/users/` |

A web service, `~/.config/containers/systemd/web.container`:

```ini
[Unit]
Description=Web application

[Container]
Image=quay.io/<project>/web:1.4.0
PublishPort=8080:8080
Volume=web-data.volume:/var/lib/data
Network=app.network
AutoUpdate=registry
HealthCmd=/usr/bin/curl -fsS http://localhost:8080/health
Notify=healthy

[Service]
Restart=always

[Install]
WantedBy=default.target
```

`web.container` generates `web.service`, which runs a container named `systemd-web`. `Notify=healthy` holds the service in its starting state until the health check passes. It references a named volume and a network, each defined in its own unit file.

A volume, `web-data.volume`, which becomes the Podman volume `systemd-web-data`:

```ini
[Volume]
```

A network, `app.network`, which becomes the Podman network `systemd-app`:

```ini
[Network]
Subnet=10.89.10.0/24
Gateway=10.89.10.1
```

A pod, `app.pod`, whose members carry `Pod=app.pod` in their `[Container]` section:

```ini
[Pod]
PodName=app
PublishPort=8080:8080

[Install]
WantedBy=default.target
```

The pod file `app.pod` generates `app-pod.service`. Generated units cannot be enabled with `systemctl enable`; the `[Install]` section does that job at generation time.

An OCI artifact, `app-config.artifact`, pulled before a container mounts it with `Mount=type=artifact,source=app-config.artifact,destination=/etc/app`. The `.artifact` unit type is experimental, and its keys may change between releases:

```ini
[Artifact]
Artifact=quay.io/<project>/app-config:1.0
```

Regenerate units after adding or editing files:

```console
$ systemctl --user daemon-reload
```

Start the service:

```console
$ systemctl --user start web.service
```

Let your user services run at boot without a login session:

```console
$ sudo loginctl enable-linger <user>
```

For system scope, put the files in `/etc/containers/systemd/` and use `sudo systemctl` without `--user`.

List the Quadlets Podman knows about for your user, with their status:

```console
$ podman quadlet list
```

### Auto-Update and Rollback

`AutoUpdate=registry` requires a fully qualified image reference. Podman compares the local digest with the registry's and restarts the unit when they differ.

Preview what would update, without pulling anything:

```console
$ podman auto-update --dry-run
```

Update now:

```console
$ podman auto-update
```

Turn on the daily timer:

```console
$ systemctl --user enable --now podman-auto-update.timer
```

Rollback is on by default: if the restarted unit fails, Podman reverts to the previous image and restarts it again. Failure detection is only as good as your readiness signal, so give the container a `HealthCmd` and `Notify=healthy`, or have the application send systemd readiness notification itself; without one of those, a container that dies shortly after starting can pass as a successful update.

## Secrets

Secrets keep credentials out of images, environment listings and unit files. The [Secrets Field Manual](/docs/secrets/) covers where the values should come from; this section covers getting them into a container.

Create a secret from a file:

```console
$ podman secret create db_password ./password.txt
```

Create one from standard input:

```console
$ printf '<value>' | podman secret create db_password -
```

List secrets:

```console
$ podman secret ls
```

Mount one into a container, where it appears at `/run/secrets/db_password`:

```console
$ podman run -d --secret db_password <image>
```

Expose it as an environment variable instead:

```console
$ podman run -d --secret source=db_password,type=env,target=DB_PASSWORD <image>
```

Mount with explicit ownership and mode:

```console
$ podman run -d --secret source=db_password,type=mount,uid=1001,gid=1001,mode=440 <image>
```

In a Quadlet `[Container]` section, the same options go on a `Secret=` line.

Remove a secret that is no longer referenced:

```console
$ podman secret rm db_password
```

## Generate Kube and Play Kube

Podman speaks Kubernetes YAML in both directions: it captures running workloads as manifests, and it runs manifests without a cluster. This suits developing a pod locally before it goes to the cluster described in the [Kubernetes Field Manual](/docs/kubernetes/).

Write a running container or pod as Kubernetes YAML:

```console
$ podman kube generate <name> -f app.yaml
```

Run a Kubernetes manifest locally:

```console
$ podman kube play app.yaml
```

Replace a running stack with the current file contents:

```console
$ podman kube play --replace app.yaml
```

Tear down what a manifest created:

```console
$ podman kube down app.yaml
```

Quadlet runs manifests at boot too: a `.kube` unit file whose `[Kube]` section has `Yaml=/path/to/app.yaml` turns the manifest into a systemd service.

## Podman Machine on macOS and Windows

Containers need a Linux kernel, so on macOS and Windows Podman runs a lightweight Linux VM and the `podman` command talks to it over SSH. On macOS, Podman 6 runs on Apple silicon only, and the default provider is **libkrun**, with Apple's hypervisor (**applehv**) as the alternative; on 5.x the Mac default was applehv. On Windows, the providers are WSL and Hyper-V, and Podman 6 no longer supports Windows 10. Since 6.0 every `podman machine` command manages machines from any provider, so existing applehv machines stay usable.

Create the VM with explicit resources (memory in MiB, disk in GiB):

```console
$ podman machine init --cpus 4 --memory 4096 --disk-size 100
```

Create one on applehv instead of the default provider:

```console
$ podman machine init --provider applehv
```

Make applehv the default for new machines in `~/.config/containers/containers.conf`:

```toml
[machine]
provider = "applehv"
```

Start the machine:

```console
$ podman machine start
```

List machines with their state, and their provider in the `VM TYPE` column:

```console
$ podman machine list
```

Restart a machine in one step (6.1 and later; on earlier releases, stop then start):

```console
$ podman machine restart
```

Open a shell on the VM when you need the Linux side:

```console
$ podman machine ssh
```

Containers inside the VM run rootless by default; ports below 1024 need rootful mode. Stop the machine before changing mode:

```console
$ podman machine stop
```

Switch the machine to rootful:

```console
$ podman machine set --rootful
```

Start it again:

```console
$ podman machine start
```

Show which connection the CLI is using:

```console
$ podman system connection list
```

Remove a machine you are done with:

```console
$ podman machine rm
```

:::caution
`podman machine reset` deletes every machine and every image, container and volume inside them.
:::

Wipe all machines and start clean:

```console
$ podman machine reset
```

## When It Breaks

### Rootless Port Errors

Symptom: `rootlessport cannot expose privileged port 80` or a plain bind permission error when publishing a port below 1024 rootless.

Check the current threshold:

```console
$ sysctl net.ipv4.ip_unprivileged_port_start
```

Lower it to cover your port:

```console
$ sudo sysctl net.ipv4.ip_unprivileged_port_start=80
```

Persist it as in [Ports Below 1024](#ports-below-1024), or publish above 1024 and redirect in front.

### Subuid Misconfiguration

Symptom: `potentially insufficient UIDs or GIDs available in user namespace` or `no subuid ranges found for user` when pulling or running.

Check both map files:

```console
$ grep "^$USER:" /etc/subuid /etc/subgid
```

Grant the ranges:

```console
$ sudo usermod --add-subuids 100000-165535 --add-subgids 100000-165535 <user>
```

Tell Podman the mapping changed:

```console
$ podman system migrate
```

### Short Name Did Not Resolve

Symptom: `short-name "nginx" did not resolve to an alias and no unqualified-search registries are defined in "/etc/containers/registries.conf"`, or a prompt asking which registry to use that blocks a script.

The image name lacks a registry. Use the fully qualified name, for example `docker.io/library/nginx:1.27`. To make a short name work everywhere, add the registry to `unqualified-search-registries` in `/etc/containers/registries.conf`.

### SELinux Denials on Volumes

Symptom: `Permission denied` inside the container on a bind mount that the host user can read, on a Fedora or RHEL family host.

Confirm SELinux is the blocker:

```console
$ sudo ausearch -m avc -ts recent
```

Relabel the mount by rerunning with `:Z` (private) or `:z` (shared):

```console
$ podman run -d -v /srv/appdata:/data:Z <image>
```

As a last resort for one container, disable labeling instead of relabeling the host path:

```console
$ podman run -d --security-opt label=disable -v /srv/appdata:/data <image>
```

### Quadlet Unit Not Generated

Symptom: `Failed to start web.service: Unit web.service not found.` after you wrote the `.container` file and reloaded.

Run the generator by hand and read its complaint; drop `--user` for system scope:

```console
$ /usr/lib/systemd/system-generators/podman-system-generator --user --dryrun
```

The dry run prints each generated unit or the exact parse error. A typo in a key, a file in the wrong directory, or an option from a newer Podman is the usual cause. Fix the file, then reload:

```console
$ systemctl --user daemon-reload
```

Verify one unit end to end:

```console
$ systemd-analyze --user --generators=true verify web.service
```

### Machine Connection Failures on macOS

Symptom: `Cannot connect to Podman` or a connection-refused error on any `podman` command on a Mac.

Check whether the VM is running:

```console
$ podman machine list
```

Start it if not:

```console
$ podman machine start
```

If it claims to run but connections fail, check which connection is the default:

```console
$ podman system connection list
```

Restart the machine (on 5.x, run `podman machine stop` then `podman machine start`):

```console
$ podman machine restart
```

:::caution
Removing the machine deletes the images, containers and volumes inside it.
:::

If the VM is still wedged, remove it and create a new one with `podman machine init`:

```console
$ podman machine rm
```

### Compose Has No Provider to Run

Symptom: `podman compose` fails immediately, reporting that it cannot find a compose provider.

`podman compose` only wraps `docker-compose` or `podman-compose`; Podman ships neither. Check whether one is on the `PATH`:

```console
$ command -v docker-compose podman-compose
```

Install one, then run the stack again. If both are present and the wrong one wins, override the provider for one run:

```console
$ PODMAN_COMPOSE_PROVIDER=podman-compose podman compose up -d
```

Set `compose_providers` in the `[engine]` table of `containers.conf` to make the choice permanent.

### Storage Corruption

Symptom: `layer not known`, `image not known`, or storage errors naming paths under `containers/storage`, often after a full disk or a power cut.

Check storage consistency (5.0 and later):

```console
$ podman system check
```

Let it remove damaged images that no container uses:

```console
$ podman system check --repair
```

Escalate to removing containers that depend on damaged images, and those images:

```console
$ podman system check --repair --force
```

:::caution
`podman system reset` deletes all containers, images, volumes, networks and machines for this user. It is the factory wipe, not a repair.
:::

When the store is beyond repair, reset it:

```console
$ podman system reset
```

## Quick Reference

| Task | Command |
| --- | --- |
| Am I rootless? | `podman info --format '{{.Host.Security.Rootless}}'` |
| cgroups version | `podman info --format '{{.Host.CgroupsVersion}}'` |
| Subordinate IDs | `grep "^$USER:" /etc/subuid /etc/subgid` |
| Apply new ID ranges | `podman system migrate` |
| Fix rootless file ownership | `podman unshare chown -R <uid>:<gid> <dir>` |
| Docker API socket | `systemctl --user enable --now podman.socket` |
| Deploy a Compose stack | `podman compose up -d` |
| Pull fully qualified | `podman pull docker.io/library/<image>:<tag>` |
| Image to another host | `podman image scp <image> <user>@<host>::` |
| Pod with a port | `podman pod create --name <pod> -p 8080:8080` |
| SELinux private mount | `podman run -v <host-path>:<path>:Z <image>` |
| Regenerate Quadlet units | `systemctl --user daemon-reload` |
| Debug Quadlet | `/usr/lib/systemd/system-generators/podman-system-generator --user --dryrun` |
| Services survive logout | `sudo loginctl enable-linger <user>` |
| Preview updates | `podman auto-update --dry-run` |
| Manifest from a container | `podman kube generate <name> -f app.yaml` |
| Run a manifest | `podman kube play app.yaml` |
| Storage check | `podman system check` |

| File or Directory | Purpose |
| --- | --- |
| `/etc/subuid`, `/etc/subgid` | Subordinate ID ranges per user. |
| `/etc/containers/registries.conf` | Short-name search list, mirrors, insecure registries. |
| `/etc/containers/certs.d/<host>/ca.crt` | CA for a private registry (rootless: `~/.config/containers/certs.d/`). |
| `~/.config/containers/containers.conf` | Per-user defaults, including the machine provider. |
| `~/.config/containers/systemd/` | User Quadlet files. |
| `/etc/containers/systemd/` | System Quadlet files. |

## Sources

- [Podman documentation](https://docs.podman.io/en/latest/): the command reference for every `podman` command used here.
- [Podman releases](https://github.com/podman-container-tools/podman/releases) and [release notes](https://github.com/podman-container-tools/podman/blob/main/RELEASE_NOTES.md): versions and dates, the 6.0 removals, the macOS default provider, `podman machine restart` in 6.1, and the volume prune change.
- [podman-systemd.unit(5)](https://docs.podman.io/en/latest/markdown/podman-systemd.unit.5.html) and [podman-container.unit(5)](https://docs.podman.io/en/latest/markdown/podman-container.unit.5.html): Quadlet search paths, unit types, the experimental `.artifact` unit, naming, and the dry-run generator.
- [podman-auto-update(1)](https://docs.podman.io/en/latest/markdown/podman-auto-update.1.html): auto-update policies, the timer and rollback.
- [podman-generate-systemd(1)](https://docs.podman.io/en/latest/markdown/podman-generate-systemd.1.html): the deprecation in favor of Quadlet.
- [podman-compose(1)](https://docs.podman.io/en/latest/markdown/podman-compose.1.html): the external Compose provider.
- [podman-image-scp(1)](https://docs.podman.io/en/latest/markdown/podman-image-scp.1.html): image transfer over SSH.
- [podman-secret-create(1)](https://docs.podman.io/en/latest/markdown/podman-secret-create.1.html) and the `--secret` option in [podman-run(1)](https://docs.podman.io/en/latest/markdown/podman-run.1.html): secrets, and the `--network` modes including pasta.
- [podman-kube-play(1)](https://docs.podman.io/en/latest/markdown/podman-kube-play.1.html): Kubernetes YAML in and out.
- [podman-machine(1)](https://docs.podman.io/en/latest/markdown/podman-machine.1.html) and [podman-machine-init(1)](https://docs.podman.io/en/latest/markdown/podman-machine-init.1.html): the VM and its providers.
- [podman-system-check(1)](https://docs.podman.io/en/latest/markdown/podman-system-check.1.html): storage checks and repair.
- [containers.conf(5)](https://github.com/podman-container-tools/container-libs/blob/main/common/docs/containers.conf.5.md) and [containers-registries.conf(5)](https://github.com/podman-container-tools/container-libs/blob/main/image/docs/containers-registries.conf.5.md): the machine provider setting, short-name resolution and `short-name-mode`.
- [Rootless tutorial](https://github.com/podman-container-tools/podman/blob/main/docs/tutorials/rootless_tutorial.md): subordinate IDs and rootless setup.

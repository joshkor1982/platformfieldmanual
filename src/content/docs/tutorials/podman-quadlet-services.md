---
title: Containers as Systemd Services
description: Run Podman containers as first-class systemd units with Quadlet, so boot, ordering, restarts, and logs all belong to the init system.
sidebar:
  order: 3
  badge: { text: 'solid', variant: 'success' }
---

On a single-node box, the init system is the orchestrator. Quadlet (built into Podman) turns
a small unit file into a generated systemd service that runs a container, which gets you boot
ordering, restart policy, journald logging, and dependency management without a daemon or a
cluster. This is the posture argued for in
[The Single-Node Edge Box](/blog/single-node-edge-without-kubernetes/); here is the build.

## Prerequisites

- A Linux box with systemd and Podman 4.4 or newer (`podman --version`).
- Root access. This build runs the service rootful for simplicity; the rootless variant is
  noted at the end.
- A reachable registry for the image pull, or the image already loaded locally (the airgap
  case).

One concept up front: a Quadlet file named `app.container` generates a service named
`app.service`, and the running container is named `systemd-app` unless you override it. You
manage the service, never the container directly.

## Step 1: Write the unit

Create `/etc/containers/systemd/whoami.container`:

```ini
[Unit]
Description=Demo web service
After=network-online.target
Wants=network-online.target

[Container]
Image=ghcr.io/traefik/whoami:v1.11.0
PublishPort=127.0.0.1:8080:80
Environment=WHOAMI_NAME=node-01.example.test

[Service]
Restart=always

[Install]
WantedBy=multi-user.target
```

Three choices worth noticing. The image is fully qualified and pinned to a version, never
`latest`, because a tag you cannot name is software you cannot name. The port binds to
loopback until something deliberately exposes it. And `Restart=always` is a plain systemd
directive: the restart logic belongs to the init system that survives reboots, not to a
container engine flag that does not.

## Step 2: Generate and start the service

Tell systemd to run the generators, which turns the `.container` file into a unit:

```sh
sudo systemctl daemon-reload
```

Start it:

```sh
sudo systemctl start whoami.service
```

Verify through systemd first, because that is the interface you will use at 2am:

```sh
sudo systemctl status whoami.service
```

You want `active (running)`. Then verify the service actually serves:

```sh
curl http://127.0.0.1:8080
```

If the unit fails to appear at all, the generator rejected your file; check its complaints
with `/usr/lib/systemd/system-generators/podman-system-generator --dryrun` run as root, which
prints what Quadlet would generate and why it refused.

Note you did not run `systemctl enable`: Quadlet applies the `[Install]` section at
generation time, so the unit is already wanted by `multi-user.target`.

## Step 3: Prove the restart policy

Kill the container the rude way:

```sh
sudo podman kill systemd-whoami
```

Watch systemd bring it back:

```sh
sudo systemctl status whoami.service
```

The status shows a restart, and the `curl` from step 2 works again. This is the per-unit
liveness that replaces an orchestrator at this scale: a thing that is dead restarts because
it is dead, with no central loop reaching across the system to fix it.

## Step 4: Prove the reboot

The reboot test is the acceptance test for this whole posture, and it is cheap here:

```sh
sudo reboot
```

After the box returns, confirm the service came back without you:

```sh
systemctl status whoami.service
```

This is exactly the step that catches the classic migration trap: a container started once
with `podman run --restart unless-stopped` does not come back after a reboot, because a
restart policy is only honored while the engine runs. The unit file is what owns boot. The
field note is
[A container restart policy is only honored while the engine runs](/field-notes/platform/#a-container-restart-policy-is-only-honored-while-the-engine-runs).

## Step 5: Read the logs where everything else logs

Journald owns the output, with the same tools and retention as every other unit:

```sh
sudo journalctl -u whoami.service -n 50
```

Bound your journal size in `/etc/systemd/journald.conf` (`SystemMaxUse=`) on any box that
runs unattended: a process that logs one line per dropped item can fill a disk, and disk-full
takes the whole appliance down.

## Step 6: Add a second container that depends on the first

Dependencies are plain systemd. In a second unit's `[Unit]` section:

```ini
After=whoami.service
Requires=whoami.service
```

Reload and start the second unit, then stop `whoami.service` and verify systemd stops the
dependent too. Ordering, which an orchestrator expresses as init containers and readiness
gates, is two lines here.

## What you now have

A container that boots with the machine, restarts when it dies, logs to the journal, declares
its dependencies, and is described by a small text file you can keep in Git and deliver with
your config management. Multiply by the handful of services a single-node box runs and you
have the whole argument of [The Single-Node Edge Box](/blog/single-node-edge-without-kubernetes/).

**Rootless note.** The same unit file placed in `~/.config/containers/systemd/` runs as a
user service; manage it with `systemctl --user`, and run `loginctl enable-linger <user>` so
it starts at boot without a login.

**Airgap note.** Replace the registry pull with an image loaded from a delivered file
(`podman load` from your bundle), and pin by digest in `Image=`. The delivery chain is
[Package an App for the Airgap with Zarf](/tutorials/zarf-airgap-delivery/).

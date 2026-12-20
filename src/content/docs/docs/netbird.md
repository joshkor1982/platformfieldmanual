---
title: "NetBird Field Manual"
description: "Enroll NetBird peers, write access policies, reach private networks through routing peers, run the self-hosted management plane, and tell direct, relayed and DNS failures apart."
sidebar:
  label: "NetBird"
  order: 29
---

Download the [NetBird PDF](/field-manuals/netbird.pdf) for offline use, the [EPUB](/field-manuals/epub/netbird.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#netbird-field-manual).

## About This Manual

This manual teaches you to run a NetBird mesh on Linux: install and enroll peers, limit what
they can reach, publish private networks through routing peers, operate a self-hosted
management plane, and find where the path between an application and its destination fails.
It does not re-teach the WireGuard tunnel underneath; [the WireGuard manual](/docs/wireguard/)
owns keys, `AllowedIPs`, MTU and NAT traversal. Read [the Networking manual](/docs/networking/)
first if routes and NAT (network address translation) are new to you. To follow along you
need administrator access to a test account and two disposable Linux machines.

It was written against **NetBird v0.85.0**, released on 7 December 2026, with the
`netbirdio/dashboard:v2.35.0` image and the community `netbird` Helm chart 0.1.1, and checked
against the official documentation on 2026-12-12. Where to start: to add a machine, go to
[Install the Linux Client](#install-the-linux-client); to fix a failure, go to
[Failure Modes and Fixes](#failure-modes-and-fixes); to run your own control plane, go to
[Deploy NetBird](#deploy-netbird); before you upgrade, read
[Upgrade Without Losing the Recovery Path](#upgrade-without-losing-the-recovery-path).
Names under `example.com` and the documentation address ranges describe a lab, not a
reachable service.

## Purpose and Scope

NetBird is an open-source mesh VPN (virtual private network). It puts a client on each
machine, connects every pair of machines that policy allows with a direct encrypted
WireGuard tunnel, and manages keys, addresses, access rules and DNS from one central
service. You can use the hosted service at `api.netbird.io` or run the same software
yourself.

Example: a developer's laptop and a database server both run the NetBird client. Each gets
an overlay address from `100.64.0.0/10`, the shared address space NetBird draws from. (An
overlay address is an address that exists only inside the mesh.) A policy lets the
`developers` group reach the `databases` group on TCP 5432. When the laptop connects to the
server's overlay address, the packets travel through a WireGuard tunnel between the two
machines, not through a central gateway.

The pieces and what each one does:

- **Client (peer).** Each machine running the `netbird` client is a peer. The client
  generates the machine's WireGuard key pair, keeps the private key on the machine, receives
  its configuration, and builds tunnels. On Linux the tunnel interface is `wt0`.
- **Management.** The central service and its dashboard. It registers and authenticates
  peers, assigns overlay addresses, stores groups, policies, DNS and network settings, and
  sends each peer the list of peers it may reach (its network map).
- **Signal.** A broker that passes connection offers between two peers so they can find a
  direct path. It stores nothing and carries no peer traffic. The peers encrypt the messages
  end to end, so Signal cannot read them.
- **Relay.** A fallback path when two peers cannot connect directly, for example behind
  strict NAT or with UDP blocked. Traffic through a relay stays WireGuard encrypted. Older
  self-hosted setups used a TURN (Traversal Using Relays around NAT) server, coturn, for
  this; current releases use NetBird's own relay.
- **Identity provider.** The system people log in through. A self-hosted install includes
  an embedded provider; you can also connect an external single sign-on provider.

Peers find each other with ICE (Interactive Connectivity Establishment), the technique
WebRTC uses. Each side gathers candidate addresses, including its public address as reported
by a STUN (Session Traversal Utilities for NAT) server. The two sides exchange the candidates
through Signal and try them in pairs. NetBird prefers a direct path and uses the relay when
no direct path works. The NAT traversal section of
[the WireGuard manual](/docs/wireguard/#nat-traversal-and-relays-in-plain-terms) explains
hole punching and relays in more depth.

The figure shows who dials whom: both peers call out to the NetBird services, and the
traffic itself takes the direct tunnel between them.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/netbird-light.svg" alt="Who dials whom in a NetBird mesh, in three lanes: the control plane, the peers, and the fallback. A laptop at overlay address 100.64.0.10 and a database server at 100.64.0.20 are the peers. 1: each peer dials out to management and signal on TCP 443, for its keys, address, policy and network map, and to exchange connection offers with the other peer. 2: the laptop reaches the database server through a direct WireGuard tunnel over UDP that passes through no central service. Only when no direct path works do both peers dial the relay, which also runs STUN on UDP 3478 and carries the still encrypted WireGuard traffic between them. No arrow points at a peer, so no peer needs an inbound port." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/netbird-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Every arrow to a NetBird service starts at a peer, so no peer needs an inbound port. The red tunnel carries the application traffic; management and signal only coordinate, and the relay is used only when the direct path fails.</figcaption>
</figure>

Four more terms appear throughout:

- **Group:** a label on peers. Policies, DNS settings and networks apply to groups, not to
  individual machines.
- **Policy:** a rule that lets a source group reach a destination group on a protocol and
  port. NetBird denies anything no policy allows.
- **Setup key:** a secret that enrolls a machine without a browser login.
- **Routing peer:** a peer that forwards traffic to machines without the client, such as a
  LAN or a cloud subnet.

The control plane (management, signal and the identity provider) and the data (the tunnels
between peers) travel separately, so you prove three things separately. A successful
login proves enrollment. A connected peer proves a tunnel. An application response proves
the service is reachable. One does not prove the next.

## Deploy NetBird

Skip this section if you use the hosted service; everything after it works the same against
either. Self-hosting puts management, signal, relay, the dashboard and the identity provider
under your control. That matters for a site that must keep working without internet access.
NetBird's official self-hosting path is Docker Compose. This manual covers that official
Compose installer and, for Kubernetes, a community Helm chart.

### On Kubernetes With Helm

NetBird does not publish an official chart that runs its control plane. Its own Kubernetes
integration, the [`netbird-operator`
chart](https://docs.netbird.io/manage/integrations/kubernetes), does a different job: it lets
a NetBird network reach a cluster's Services. A community chart runs the control plane
instead: [`netbird` in KitStream/helms](https://github.com/KitStream/helms), maintained by
KitStream, not the NetBird project. It packages the same management, signal, dashboard and
relay components that the Compose path installs. For Helm itself, see
[the Helm manual](/docs/helm/).

Install it from its OCI registry (a container registry that also stores Helm charts), pinned
to a chart version, into a named namespace. `my-values.yaml` is your own values file, written
from the chart's README:

```console
$ helm install netbird oci://ghcr.io/kitstream/helms/netbird --version 0.1.1 --namespace netbird --create-namespace -f my-values.yaml
```

The chart is a third-party package of a project that releases often. Before you rely on it,
check in its README which NetBird release it pins.

Confirm the pods are running:

```console
$ kubectl -n netbird get pods
```

### With Docker Compose

The official installer is a script that asks a few questions and then writes its own Compose
file and configuration. Use it rather than assembling a stack from unrelated examples.

Prepare these first:

- A Linux VM with at least 1 CPU and 2 GB of memory.
- TCP 443 and UDP 3478 reachable from the internet. Port 80 must be free on the VM, because
  the bundled Traefik reverse proxy binds it.
- A public domain name, such as `netbird.example.com`, that already resolves to the VM.
- Docker with the Compose plugin, `jq` and `curl`.

Run the installer in a new, empty directory:

```console
$ curl -fsSL https://github.com/netbirdio/netbird/releases/latest/download/getting-started.sh | bash
```

The `latest` URL downloads the newest installer script. A release URL, such as
`download/v0.85.0` in place of `latest/download`, fixes only the script version. In both cases
the script writes the `latest` image tags, `netbirdio/netbird-server:latest` and
`netbirdio/dashboard:latest`, so you get the newest server and dashboard on the day you
install.

The script asks for the domain and the reverse proxy. The default, Traefik (marked
`recommended`), runs inside the Compose project and gets TLS certificates from Let's Encrypt
automatically; for it, the script also asks for an email address for Let's Encrypt. It then
offers optional add-ons, the NetBird Proxy service and CrowdSec (a service that blocks
addresses with a bad reputation). This manual does not cover them, and the default answer,
No, leaves them out. Finally, the script writes `docker-compose.yml`, `config.yaml` (the combined
management, signal, relay and STUN configuration) and `dashboard.env` into the current
directory, and starts the services. Identity comes from an embedded provider based on Dex,
an open-source identity service; you can add an external single sign-on provider later in
the dashboard.

For an unattended install, such as from cloud-init or a pipeline, set the answers in
environment variables instead: `NETBIRD_DOMAIN`, `NETBIRD_LETSENCRYPT_EMAIL` and
`NETBIRD_NON_INTERACTIVE=true`. Set them for `bash`, after the pipe, not for `curl`. The
script refuses to overwrite an existing `config.yaml`, so a rerun is not an upgrade.

The install creates no users. Open `https://netbird.example.com` in a browser. It redirects
to the `/setup` page, where you create the first administrator account with an email address
and a password. The `/setup` page works only while no users exist.

If a reverse proxy already runs elsewhere, choose one of the external proxy options. The
script then produces a Compose file close to this shape. This example pins the server and
dashboard images to the versions this manual covers, where the script writes `latest`:

```yaml
services:
  dashboard:
    image: netbirdio/dashboard:v2.35.0
    restart: unless-stopped
    env_file: ./dashboard.env
    ports:
      - "127.0.0.1:8080:80"
    networks:
      - netbird

  netbird-server:
    image: netbirdio/netbird-server:0.85.0
    restart: unless-stopped
    command: ["--config", "/etc/netbird/config.yaml"]
    ports:
      - "127.0.0.1:8081:80"
      - "3478:3478/udp"
    volumes:
      - netbird_data:/var/lib/netbird
      - ./config.yaml:/etc/netbird/config.yaml:ro
    healthcheck:
      test: ["CMD", "bash", "-c", "exec 3<>/dev/tcp/127.0.0.1/80"]
      interval: 30s
      timeout: 3s
      retries: 3

networks:
  netbird:

volumes:
  netbird_data:
```

The dashboard image has its own version numbers, separate from the NetBird release;
`v2.35.0` was the current dashboard release on the check date. The server image has no `curl`
or `wget`, so the healthcheck opens a TCP connection to the management API with `bash`'s
`/dev/tcp` instead of requesting a path. Do not hand-write `config.yaml` or `dashboard.env`.
The installer generates them, and they hold account-specific secrets and identity provider
settings.

After the install, replace both `latest` tags in `docker-compose.yml` with the fixed versions
that were newest on the install day, as the example does. With `latest`, any later
`docker compose pull` upgrades the server without a plan or a backup.

Record the image tags or digests, the database type, the volume names, the public URLs and
how you recover a lost administrator login. For Compose itself, see
[the Docker manual](/docs/docker/). In the deployment directory, list the services:

```console
$ docker compose ps
```

Validate the Compose file without printing the expanded configuration, which can reveal
secrets:

```console
$ docker compose config --quiet
```

Treat each deployment path here as a lab starting point. For production, store
`config.yaml`, `dashboard.env` and the store encryption key as
[the Secrets manual](/docs/secrets/) describes, not in plain files on disk. Prove a restore with
[Back Up and Restore the Self-Hosted Plane](#back-up-and-restore-the-self-hosted-plane) before
you depend on this instance.

## Install the Linux Client

With a management plane to connect to, hosted or your own, the next step is the client on
each machine. Install it from the signed package repository so updates come through your
normal patching. For a disconnected site, mirror the repository, or carry the package, its
signature and the previous version (for rollback) together. Do not depend on a remote install
script during an incident.

Add the repository signing key on Debian or Ubuntu:

```console
$ curl -sSL https://pkgs.netbird.io/debian/public.key | sudo gpg --dearmor --output /usr/share/keyrings/netbird-archive-keyring.gpg
```

Add the repository:

```console
$ echo 'deb [signed-by=/usr/share/keyrings/netbird-archive-keyring.gpg] https://pkgs.netbird.io/debian stable main' | sudo tee /etc/apt/sources.list.d/netbird.list
```

Refresh the package index:

```console
$ sudo apt update
```

Install the client. The `netbird` package is the CLI and the daemon; `netbird-ui` adds the
desktop app:

```console
$ sudo apt install netbird
```

Fedora, RHEL and Amazon Linux use the RPM repository at `https://pkgs.netbird.io/yum/`; the
Linux install page has the repository file.

Print the installed version:

```console
$ netbird version
```

Check the service the package installed before you add another:

```console
$ systemctl status netbird --no-pager
```

`systemctl cat netbird` prints the unit file and any local overrides, which tells you what
starts the daemon and with which options.

If you installed the standalone binary from a GitHub release instead, the daemon is not
registered yet. The CLI registers it.

:::caution
Installing a service changes host startup behavior. Do not overwrite a package-managed unit
without preserving its configuration.
:::

Register the daemon as a service:

```console
$ sudo netbird service install
```

Start it:

```console
$ sudo netbird service start
```

The same `service` command runs the daemon's life cycle on any install. Show whether the service is installed and running:

```console
$ sudo netbird service status
```

Restart the daemon with its saved settings, for example after a configuration change or when the CLI stops getting answers:

```console
$ sudo netbird service restart
```

:::caution
Stopping the service removes the `wt0` interface and every mesh path through it. Do not stop it over a session that runs through the mesh.
:::

Stop the daemon:

```console
$ sudo netbird service stop
```

### Decide Who May Control the Daemon

The daemon runs as root, and by default any local user can connect to its socket. Since
v0.83.0 each client
profile (a saved connection configuration) has an owner, and the daemon accepts commands only
for profiles the caller owns. Root can act on every profile.

- **Servers managed only by administrators.** Connect as root with `sudo netbird up`. The
  default profile then has no owner, so you use `sudo` for every command that changes the
  connection, such as `sudo netbird down`.
- **One non-root user controls the connection.** Give that user the default profile with
  `sudo netbird profile claim default --owner <user>`, then run `netbird up` as that user.
- **Only members of one group may use the daemon.** Install the service with
  `sudo netbird service install --allow-group <group>`.

Detailed status and debug bundles need the owner of the active, connected profile, or root.
On a server connected as root, run `sudo netbird status --detail`.

Check the journal if the CLI cannot reach the daemon:

```console
$ sudo journalctl -u netbird -n 100 --no-pager
```

The client also writes `/var/log/netbird/client.log`. Do not delete a profile to repair a
socket permission error. First find out whether the daemon runs and whether your user may
reach it.

## Enroll a Human-Operated Peer

With the client installed, the next step is to join it to an account. Interactive enrollment
ties the device to a person's single sign-on identity. Confirm the management URL and the
account first. The browser must reach the identity provider, and a network that allows
management traffic may still block login.

:::caution
Connecting changes the machine's network and DNS configuration. Keep an independent
management path, such as a console, when you work on a remote host.
:::

Enroll against a self-hosted management service. For the hosted service, leave out
`--management-url`; the default is `https://api.netbird.io:443`:

```console
$ sudo netbird up --management-url https://netbird.example.com
```

Complete the login in the browser. On a machine without a browser, the command prints a login
URL that you open on another device. Then find the peer in the dashboard and match it to this
machine. Similar host names do not tell a replacement device from an old one.

Read the resulting state:

```console
$ netbird status
```

Expect `Management: Connected`, `Signal: Connected` and a `NetBird IP` from `100.64.0.0/10`.
[Read the Connection State](#read-the-connection-state) explains every field.

Test an allowed application separately. Replace `<peer-address>` with the remote peer's
overlay address from the dashboard:

```console
$ nc -vz <peer-address> 443
```

A TCP connection does not check TLS or the application's authorization. Follow it with the
application's normal health check.

### Undo a Lab Connection

Disconnecting the client does not delete the peer record. Remove disposable peers in the
dashboard after the lab.

:::caution
The next command removes this machine's mesh connectivity and can end the session you are
using. Use the independent access path.
:::

Disconnect the client:

```console
$ sudo netbird down
```

## Enroll an Unattended Machine

Servers and appliances cannot complete a browser login, so they enroll with a setup key. A
setup key is one-off (one machine) or reusable (a number of machines). Reusable keys have no
usage limit unless you set one, and the dashboard proposes a seven-day expiry. Groups
assigned to a key apply to every machine enrolled with it, at the moment it enrolls.

Create the key with the narrowest groups, a usage limit and a short lifetime. Deliver it to
the machine through your secret-delivery process, never inside a golden image (a machine
image you copy to many hosts). This example expects the key in `/run/netbird-setup-key`,
readable only by root. See [the Secrets manual](/docs/secrets/) for delivery patterns.

:::caution
The next command registers and connects this machine. Confirm the management URL, the key's
groups and your independent recovery path.
:::

Enroll with the key file:

```console
$ sudo netbird up --management-url https://netbird.example.com --setup-key-file /run/netbird-setup-key
```

Since v0.84.0, `--setup-key`, `--setup-key-file` and `--hostname` are accepted only by
`netbird up` and `netbird login`. Older scripts that pass them to other commands fail.

Delete the key file once enrollment is confirmed. Revoking or expiring a setup key stops
further enrollment, but machines already enrolled with it stay connected. Remove unwanted
peers separately.

### Plan the Machine's Lifetime

A setup key can also be ephemeral: NetBird deletes peers enrolled with it after more than 10
minutes offline. That suits containers and autoscaled instances. It does not suit an
appliance that may spend hours disconnected, which would have to re-enroll every time.

For reusable keys, record how many machines should enroll and compare that with the peer
inventory. Rotation is complete only when the replacement key works, the old key is revoked,
and you can explain every unexpected enrollment.

:::caution
The next command deletes this machine's peer record from management. The machine loses its
mesh address and needs a new enrollment to come back.
:::

When you retire a machine, remove its peer record from the machine itself, so no stale record
stays behind in the dashboard:

```console
$ sudo netbird deregister
```

## Switch Between Accounts With Profiles

An engineer often belongs to more than one mesh, for example a test account and a production
account, each with its own management URL. A **profile** is one saved connection
configuration: the management URL, the machine's key for that account and its settings. One
client keeps several profiles and connects with one at a time. The rules in
[Decide Who May Control the Daemon](#decide-who-may-control-the-daemon) apply: on a server
where root runs the connection, put `sudo` in front of these commands.

List the profiles and see which one is active:

```console
$ netbird profile list
```

Add a profile for a second account:

```console
$ netbird profile add <profile-name>
```

Connect with that profile. The first connection enrolls it against its management server, the
same way as in [Enroll a Human-Operated Peer](#enroll-a-human-operated-peer):

```console
$ netbird up --profile <profile-name> --management-url https://netbird.example.com
```

Switching profiles moves the machine to a different mesh, so disconnect the current one first:

```console
$ netbird down
```

Select the other profile as the active one:

```console
$ netbird profile select <profile-name>
```

Then connect with it:

```console
$ netbird up
```

Confirm that the client uses the profile you selected, on its `Profile` line, and that
`Management` shows `Connected`:

```console
$ netbird status
```

:::caution
Removing a profile deletes its saved configuration and its machine key for that account. The
peer record stays in that account's dashboard until you delete it there.
:::

Remove a profile you no longer need:

```console
$ netbird profile remove <profile-name>
```

## Read the Connection State

With two peers enrolled, you can see a real tunnel. Every change in the rest of this manual
starts and ends with the same observation, so learn it now.

Ask the daemon for detailed connection information. Use `sudo` if root started the
connection:

```console
$ netbird status --detail
```

Read these fields:

- `Management` and `Signal`: whether the client reaches the control plane.
- `Relays`: each STUN and relay server and whether the client can reach it (`Available`).
- `NetBird IP`: this peer's overlay address.
- `Peers count`: how many peers are connected out of how many this peer may reach, for
  example `2/3 Connected`.
- For each peer, `Connection type`: `P2P` for a direct tunnel or `Relayed`. The
  `ICE candidate (Local/Remote)` field shows which kind of address each side used, such as
  `host` for a local address. `Last Wireguard handshake` shows when the two peers last
  completed a WireGuard handshake; a recent time means the tunnel is alive.

Confirm the tunnel interface holds the overlay address:

```console
$ ip addr show wt0
```

A disconnected, unrelated peer is not evidence that your service is broken. A connected
summary does not prove that policy allows the target port.

Run the same observation on both ends. If one person records an IP address while the other
tests a DNS name, they may be examining different paths.

### Narrow the Status to the Peers You Care About

On a large mesh the detailed status runs long, with a block for every peer. The `--filter-by-*` flags cut
it down, and you can combine them. Show only the peers that are connected:

```console
$ netbird status --detail --filter-by-status connected
```

Show one peer by its name, as the dashboard lists it:

```console
$ netbird status --detail --filter-by-names <peer-name>
```

Show one peer by its overlay address:

```console
$ netbird status --detail --filter-by-ips 100.64.0.12
```

Show only the peers that go through a relay, to find the paths that may be slow:

```console
$ netbird status --detail --filter-by-connection-type Relayed
```

Hide addresses and private domain names before you paste the status into a ticket or a chat.
`--anonymize` replaces them with stand-in values:

```console
$ netbird status --detail --anonymize
```

### Use the Status in Scripts

Scripts need values, not a report. Print only this peer's overlay IPv4 address:

```console
$ netbird status --ipv4
```

Print the full status as JSON, for a monitoring tool or `jq`:

```console
$ netbird status --json
```

Run a health probe that prints nothing and sets the exit code: 0 when it passes, 1 when it
fails. `live` passes when the daemon answers, `ready` when the client is idle, connecting or
connected rather than waiting for a login, and `startup` when management and signal are
connected and at least one configured relay is available:

```console
$ netbird status --check startup
```

Wait for the mesh after a boot or a `netbird up`, before a script uses it:

```console
$ until netbird status --check startup; do sleep 5; done
```

### See the Routes and the Tunnel From Linux

The client changes the host's routing, and those changes explain many "connected but cannot
reach it" cases. NetBird can install its routes in a routing table of its own, so `ip route
show` alone may not list them. Print the routes from every table that use the tunnel:

```console
$ ip route show table all | grep wt0
```

Then ask which path one destination takes, as in
[the Networking manual](/docs/networking/#routing):

```console
$ ip route get 100.64.0.12
```

The `Interface type` field of `netbird status --detail` says whether the tunnel runs in the
kernel's WireGuard module or in user space. With the kernel module, `wg` from the
`wireguard-tools` package reads the same interface, with each peer's endpoint, last handshake and transfer
counters:

```console
$ sudo wg show wt0
```

## Build Access Policies Before Removing the Default

Enrolled peers can talk only where policy allows. NetBird denies traffic that no policy
allows, but a new account includes a Default policy that lets the `All` group reach the `All`
group on every protocol. Policies add to each other, so adding a narrow policy does not cancel
that broad one. You must remove it.

A policy names a source group, a destination group, a protocol (`ALL`, `TCP`, `UDP` or
`ICMP`) and optional ports. Between peers it can be one-way or both ways; return traffic for
an allowed connection is always allowed. For a lab, create `operators` and `web-servers`
groups and a policy that lets `operators` reach `web-servers` on TCP 443. Keep device
ownership separate from group membership: the person who repairs a machine does not need it
to reach every other machine.

:::caution
Removing the Default policy can cut off administrative access. Create the replacement
policies and keep an independent access path before you remove it.
:::

Use this validation sequence:

1. Add the narrow policy and confirm group membership.
2. Confirm the intended source reaches TCP 443.
3. Remove the Default policy in the test account.
4. Repeat the allowed connection.
5. Test a port the policy does not allow, and a source outside the allowed group.
6. Record both outcomes and the policy change.

If the forbidden connection still works, look for another policy that allows it before you
touch the host firewall. Test denial against a port where a service listens. A closed port
cannot tell policy denial from a missing application.

### Add Posture Checks One at a Time

Posture checks make a policy conditional on device properties, such as client version,
operating system version or location. For example, a check that requires client v0.85.0 or
later denies every older client, so if you attach it before the clients upgrade, they lose
access. First prove the groups and ports are right. Then attach the check and compare
an eligible device with a lab device that you made ineligible on purpose.

## Reach a Network Behind a Routing Peer

Policies so far cover machines that run the client. To reach machines that do not, such as a
printer, a database appliance or a cloud subnet, you publish them through a routing peer: a
peer inside that network that forwards overlay traffic to it. The routing peer becomes a
dependency, so its health includes forwarding and return traffic, not only enrollment.

NetBird models this as **Networks**. A network contains resources (a single address, a CIDR
range such as `192.0.2.0/24`, a domain or a wildcard domain) and one or more routing peers. A
policy grants a source group access to the resources. The older model, **Network Routes**, is
still documented and is now needed only for exit nodes. An exit node is a peer that carries a
group's internet traffic. Do not mix a Networks recipe with a Network Routes example.

Before you create a network, record:

- The destination resource. Prefer single addresses over broad ranges.
- The routing peers. With several, NetBird uses one as primary and fails over to the next; it
  does not load balance.
- Which source group may use it, and on which protocols and ports.
- Whether the routing peer masquerades, and how responses return.

Masquerading (a form of source NAT) is on by default: the routing peer replaces the source address with its own LAN
address, so the destination network needs no route back to the overlay. You can turn it off
only on Linux routing peers. The destination network then needs a return route to
`100.64.0.0/10` through the routing peer.

Use `192.0.2.0/24` as the lab destination range. Replace it with a real lab subnet that does
not overlap the client's LAN.

On the routing peer, read the route it would use for a destination:

```console
$ ip route get 192.0.2.10
```

Create the network in the dashboard only after the routing peer reaches the destination
itself. Then test from an authorized remote client. A test on the routing peer alone skips
the forwarding path you need to prove.

### Select Networks on the Client

The client can select and deselect networks locally, so a resource published in management
may still be off on a given machine.

List the networks this client knows about and whether each is selected:

```console
$ netbird networks list
```

Select one by name:

```console
$ netbird networks select <network-name>
```

`select` replaces the current selection by default. Add one network to the selection and keep
the others with `-a` (append):

```console
$ netbird networks select -a <network-name>
```

Turn one network off on this client:

```console
$ netbird networks deselect <network-name>
```

Clear every local choice and accept all networks, including ones that management publishes
later:

```console
$ netbird networks select all
```

The older `netbird routes` command still works as an alias. Be careful with exit nodes:
selecting one changes the machine's default route, so all its internet traffic moves into the
mesh.

### Find Where the Return Path Fails

With masquerading, the destination sees the routing peer as the source. Without it, the
destination network needs a route back to the overlay. A request that reaches the server with
no response is a different problem from one that never reaches the routing peer.

Capture only the test flow, on the routing peer, and only with authorization to inspect it:

```console
$ sudo tcpdump -ni any host 192.0.2.10 and port 443
```

Requests with no replies point at the return route or the destination's firewall. No
requests at all point at the client side: network selection, policy or a local route. Keep
the capture short and protect any saved file, because it can contain application data. See
[the Networking manual](/docs/networking/#packet-capture) for capture technique.

## Resolve Names Through NetBird DNS

Once traffic flows by address, names come next. DNS supplies names; it does not authorize a
connection. A peer can resolve a name and still be denied by policy, or have a working route
while it asks the wrong resolver.

NetBird distributes DNS through **nameserver groups**. Each group names one or more resolvers
and the peer groups that should use them (its distribution groups). A nameserver group with
**match domains**, such as `example.com`, handles only those domains and their subdomains.
One without match domains is a **primary** and handles everything else. A peer without a
primary keeps its original DNS. If the resolver sits on a private network, the clients also
need a network resource for its address and a policy that allows both UDP 53 and TCP 53 to
that address only, or they cannot reach it. DNS falls back to TCP for large answers, so a
UDP-only policy can pass a simple test and still fail.

Check the resolver choices on a systemd-resolved host:

```console
$ resolvectl status
```

Ask through the host's normal resolution path:

```console
$ resolvectl query app.example.com
```

Ask the lab resolver directly:

```console
$ dig @192.0.2.53 app.example.com A
```

Ask it again over TCP, so a UDP-only success does not hide a missing TCP 53 allowance:

```console
$ dig +tcp @192.0.2.53 app.example.com A
```

If the direct query succeeds but normal resolution fails, check the match domains and the
host's resolver integration. If both fail, check that the client can reach the resolver and
that the zone holds the record before you change the application. Do not leave a hosts-file
entry as the repair: it hides a broken DNS path and pins an address that may change. For how
Linux resolves names, see
[the Networking manual](/docs/networking/#name-resolution); for running resolvers, see
[the CoreDNS manual](/docs/coredns/).

## Tell Direct From Relayed Connections

DNS resolves the destination, policy controls access, and the connection type shows whether
the tunnel is direct or relayed.
A relayed connection is a working path, not a failed policy. Restricted NAT or blocked UDP
prevents a direct tunnel, and the relay still carries encrypted traffic.

The client needs no inbound ports. It dials out to management, signal and relay on TCP 443,
reaches STUN over UDP, and uses UDP 51820 locally for WireGuard. If outbound UDP is blocked,
peers fall back to the relay over TCP 443 and stay connected, only slower. The
[Ports and Firewalls page](https://docs.netbird.io/about-netbird/ports-and-firewalls) lists
the hosted endpoints to allow.

Record the connection type before any performance test:

```console
$ netbird status --detail
```

Compare latency and throughput on the same path. Otherwise a change from direct to relayed
looks like an application regression. Since v0.85.0, `netbird up --force-relay` saves
relay-only mode in the profile, which lets you test the relay path on purpose. If a path is
relayed when you expect it to be direct, check outbound UDP, NAT behavior and relay
reachability. Do not turn off the whole firewall to test.

## Query the Management API Without Exposing the Token

With peers, policies and networks in place, you need an inventory you can audit. The REST API
gives you one faster than the dashboard. It accepts a personal access token (a long-lived
secret tied to one user) in an `Authorization: Token <token>` header. For automation, use the
token of a service user (a non-human account you create in the dashboard), not a person's.
Keep the token in a curl configuration file, not on the command line, where shell history and
process listings record it.

The file `/run/netbird-api.curl`, delivered by your secret process and readable only by you,
holds one line:

```text
header = "Authorization: Token <token>"
```

List peer records:

```console
$ curl --fail --silent --show-error --config /run/netbird-api.curl https://netbird.example.com/api/peers
```

List setup-key metadata for an audit:

```console
$ curl --fail --silent --show-error --config /run/netbird-api.curl https://netbird.example.com/api/setup-keys
```

Treat both responses as sensitive inventory. Identify records by their ID, not their display
name. The hosted API is `https://api.netbird.io` and is rate limited.

## Back Up and Restore the Self-Hosted Plane

A self-hosted server that loses its data loses every account, peer, policy and setup key, and
every client must enroll again. This section applies to the Compose install.

A restore needs three things:

- The `netbird_data` volume, mounted at `/var/lib/netbird`. It holds the management database
  (SQLite by default) and its keys.
- The configuration files from the install directory: `docker-compose.yml`, `config.yaml`,
  `dashboard.env`, and `.env` if it exists.
- The store encryption key and the auth secret. They live in `config.yaml` unless you moved
  them to `.env` or a secret store as `NB_STORE_ENCRYPTION_KEY` and `NB_AUTH_SECRET`. Without
  the encryption key, nobody can read the restored database.

If you moved the database to PostgreSQL or MySQL, back that server up separately with its own
tools.

Run these commands from the install directory. Stop the services for a consistent copy:

```console
$ docker compose stop
```

Create a backup directory that only your user can read:

```console
$ mkdir -m 700 backup
```

Copy the configuration files. Copy `.env` as well if it exists:

```console
$ cp docker-compose.yml config.yaml dashboard.env backup/
```

Copy the data volume out of the stopped container. This creates `backup/netbird/`:

```console
$ docker compose cp -a netbird-server:/var/lib/netbird/ backup/
```

Start the services again:

```console
$ docker compose start
```

Move the backup off the server and treat it like a private key: it holds every secret of the
deployment.

To restore, prepare a new server with Docker and the same open ports. Copy the backup to it as
a directory named `backup`, and create an empty install directory beside it, such as
`netbird`. Run the remaining commands from the install directory.

Copy the configuration files back. Copy `.env` as well if you backed it up:

```console
$ cp ../backup/docker-compose.yml ../backup/config.yaml ../backup/dashboard.env .
```

If the secrets live in a secret store, make them available now, because a container's
environment is fixed when it is created. Then create the container without starting it,
which also creates its empty volume:

```console
$ docker compose create netbird-server
```

Copy the data into the new volume:

```console
$ docker compose cp -a ../backup/netbird/. netbird-server:/var/lib/netbird/
```

Start everything:

```console
$ docker compose up -d
```

The restored server must use the same domain. Once DNS points at it, clients reconnect
without enrolling again.

Practice the restore in an isolated network with disposable clients, never connected to
production peers. Check login, existing peer identities, groups, policies, DNS settings and
networks before you call the backup usable. A restore also brings back peers and policies
removed since the backup, so plan a step to remove them again.
[The Backup and Recovery manual](/docs/backup_recovery/) covers restore testing in general.

## Test What Works When Management Is Down

A self-hosted plane raises the next question: what keeps working when it is unreachable?
Existing tunnels and new enrollments depend on different services, and the documentation does
not promise that peers stay connected indefinitely without management. Reboots, address
changes, DNS, login expiry and relay loss can all change the result, so measure it.

Build a lab with an already-connected pair and a fresh client, and test each case
separately:

1. Cut management while keeping the peer data path.
2. Repeat an established application transaction.
3. Attempt enrollment from the fresh client.
4. Restart one existing client and repeat the transaction.
5. Remove the relay path if the pair depends on it.
6. Restore connectivity and measure how long the configuration takes to catch up.

Record the results against exact server and client versions. Use them to decide which of
management, identity, DNS and relay must run inside an isolated site.

## Upgrade Without Losing the Recovery Path

Recent releases changed client behavior in ways that break scripts, so read the release
notes for every version you skip. The changes that matter most at v0.85.0:

| Release | Change | What to Do |
| --- | --- | --- |
| v0.83.0 | Profiles have owners; the daemon refuses commands for profiles the caller does not own, and refuses TCP daemon sockets | On headless machines, connect as root with `sudo netbird up` or claim the profile for one user; move off `--daemon-addr tcp://` before upgrading |
| v0.84.0 | CLI cleanup: setup-key and host-name flags only on `up` and `login`, `--config` only on `run`, `install` and `reconfigure`, debug uploads need `--upload-bundle`, `--admin-url` removed | Fix scripts and unit files before upgrading |
| v0.84.0 | Rosenpass (an add-on that strengthens the WireGuard key exchange against quantum computers) deprecated | Do not enable it on new deployments |
| v0.85.0 | Opt-in post-quantum key exchange (ML-KEM, a key-exchange algorithm designed to resist quantum computers) for the WireGuard pre-shared key, off by default and turned on with `netbird up --enable-pq-mlkem`; force relay saved in the profile | Both peers need v0.85.0 or later. Turn on strict mode (`--pq-mlkem-strict`, which blocks traffic to any peer without the post-quantum key) only when every peer it must reach runs ML-KEM |

For clients, start with one noncritical machine on a representative network. Keep the old
package. Then test enrollment, allowed and denied access, DNS, network selection and
reconnection after a restart.

For self-hosted management, back up first. Then edit the `image:` tags in
`docker-compose.yml` to the target release; `docker compose pull` downloads the tags you
configured and does not change them. Pull the new images:

```console
$ docker compose pull netbird-server dashboard
```

Recreate the containers on the new images:

```console
$ docker compose up -d --force-recreate netbird-server dashboard
```

:::caution
Never run `docker compose down -v` during an upgrade; it deletes the data volume.
:::

Changing an image tag back does not undo a database migration. To roll back, restore the
pre-upgrade backup with the older image.

Do not upgrade every routing peer at once. Prove that another routing peer carries the
traffic, move the traffic off the first one, upgrade it, and test before you continue.

## Failure Modes and Fixes

Use one symptom to pick the next observation, and keep the failing state long enough to tell
a cause from a temporary recovery. Start every case with `netbird status --detail` on both
ends.

### NetBird Commands Fail With a Permission Error

Since v0.83.0 the daemon refuses commands for a profile the caller does not own, and refuses
every request on a TCP socket. Likely causes, in order: root started the connection and you
ran the command without `sudo`; another user owns the profile; the service was installed with
`--allow-group` and you are not in that group; a script still uses `--daemon-addr tcp://`.

Show who owns each profile:

```console
$ sudo netbird profile list --show-owner
```

Use `sudo`, or give the profile to the right user with
`sudo netbird profile claim <profile> --owner <user>`. Do not delete the profile.

### Connected, but the Application Does Not Answer

A connected peer proves only the tunnel. Check, in order: that you test the peer's overlay
address or the correct network resource; that a service listens on the target port; that a
policy allows this source group to reach that destination and port; then the application's
own authorization.

On the destination, confirm something listens on the port:

```console
$ ss -ltn 'sport = :443'
```

If it listens and `nc -vz <peer-address> 443` from the source still fails, look at the
policies for the two groups.

### A Forbidden Connection Still Works

Another policy allows it. The usual one is the Default policy (`All` to `All`), which stays
until you remove it. In the dashboard, list every policy whose source and destination groups
include the two peers, and remove or narrow the one that allows the traffic. Change the host
firewall only after you rule out policy.

### Peers Connect Through a Relay Instead of Directly

Compare `Connection type` and `ICE candidate (Local/Remote)` on both peers. The usual causes
are blocked outbound UDP, symmetric or carrier-grade NAT (see
[the Networking manual](/docs/networking/#detecting-carrier-grade-nat)), or an unreachable
STUN service. The connection works as it is; fix it only if latency or relay capacity
matters.

### A Name Does Not Resolve

Compare normal resolution with a direct query to the resolver. First ask through the host's
normal path:

```console
$ resolvectl query app.example.com
```

Then ask the resolver directly:

```console
$ dig @192.0.2.53 app.example.com A
```

Repeat the direct query over TCP:

```console
$ dig +tcp @192.0.2.53 app.example.com A
```

A direct success points at match domains or the host's resolver integration. A direct failure
points at resolver reachability (a missing network resource, or a policy without UDP 53 or
TCP 53) or the zone itself. A success over UDP with a failure over TCP means the policy lacks
TCP 53.

### A Routed Resource Is Unreachable

Confirm the network is selected on the client with `netbird networks list`. Then check that
the client's group has a policy for the resource, that no local route overlaps the prefix, and
that the routing peer reaches the destination itself. Then capture on the routing peer, as in
[Find Where the Return Path Fails](#find-where-the-return-path-fails), to see whether requests
arrive and responses return.

### Status Shows Management Disconnected

Check DNS for the management domain, TLS on port 443, and the management service itself. On a
self-hosted plane, list the services in the deployment directory:

```console
$ docker compose ps
```

Established tunnels may keep working for a while. Test them before you assume they will.

### A Setup Key Is Rejected

Confirm the management URL points at the right account. Then check the key's expiry, usage
limit and revocation state in the dashboard. Confirm that the key file holds the intended key
and nothing else besides whitespace; this client version strips a normal trailing newline. The
wrong key copied produces the same error, so compare it with the dashboard value through your
secret process before you replace the key.

### The Client Connects to the Wrong Account

The machine joins a mesh, but not the one you expected: the peers, networks and names belong to
another account. The client keeps one profile per account, and `netbird up` connects the active
one. Show which profile is active:

```console
$ netbird profile list
```

Disconnect, select the right profile with `netbird profile select <profile-name>`, and connect
again, as in [Switch Between Accounts With Profiles](#switch-between-accounts-with-profiles).

### The Dashboard Shows Two Peers for One Machine

A reinstalled client with a fresh profile registers as a new peer with a new key, and the old
record remains. Compare peer IDs and last-seen times, and delete the stale record.

### None of These Fit: Capture a Support Bundle

When you need NetBird's own diagnostics, create a bundle with anonymized addresses and system
information:

```console
$ netbird debug bundle --anonymize --system-info
```

For an intermittent fault, raise logging to debug and collect a bundle covering the next five
minutes:

```console
$ netbird debug for 5m --system-info
```

Review the bundle before you share it. Logs, addresses, host names and configuration identify
systems, and anonymization does not replace that review. Uploading requires the explicit
`--upload-bundle` flag.

To read the logs yourself instead, raise the daemon's log level for the current session. The
level returns to the configured default when the daemon restarts:

```console
$ netbird debug log level debug
```

Follow the client log while you reproduce the fault:

```console
$ sudo tail -f /var/log/netbird/client.log
```

Follow the service's journal at the same time, which also holds start and stop messages:

```console
$ sudo journalctl -u netbird -f
```

Set the level back when you are done:

```console
$ netbird debug log level info
```

On macOS and Windows, the client filters packets in user space, and `debug trace` runs a
simulated packet through that filter and prints the verdict of each stage. Use `self` for this
peer's own address. On Linux the kernel firewall does the filtering by default, so the trace
helps less there. Test whether an inbound SSH connection from another peer would pass:

```console
$ netbird debug trace in 100.64.0.12 self -p tcp --dport 22 --syn
```

## Quick Reference

These commands show which layer to inspect next. Commands that change enrollment, network
selection or service state need the preparation in their sections.

| Question | Command |
| --- | --- |
| Which client version? | `netbird version` |
| Is the daemon connected? | `netbird status` |
| Direct or relayed, per peer? | `netbird status --detail` |
| Who owns each profile? | `sudo netbird profile list --show-owner` |
| Give a profile to one user | `sudo netbird profile claim <profile> --owner <user>` |
| Connect this machine | `sudo netbird up --management-url https://netbird.example.com` |
| Disconnect this machine | `sudo netbird down` |
| Which profile is active? | `netbird profile list` |
| Switch to another account | `netbird down`, `netbird profile select <profile-name>`, `netbird up` |
| Only the connected peers | `netbird status --detail --filter-by-status connected` |
| One peer only | `netbird status --detail --filter-by-names <peer-name>` |
| This peer's overlay address, for a script | `netbird status --ipv4` |
| Is the client up, as an exit code? | `netbird status --check startup` |
| Which routes use the tunnel? | `ip route show table all \| grep wt0` |
| Which networks are selected? | `netbird networks list` |
| Add a network without dropping others | `netbird networks select -a <network-name>` |
| Restart the daemon | `sudo netbird service restart` |
| Raise the log level for this session | `netbird debug log level debug` |
| Select a network | `netbird networks select <network-name>` |
| Which unit starts it? | `systemctl cat netbird` |
| Why did it stop? | `sudo journalctl -u netbird -n 100 --no-pager` |
| Tunnel interface present? | `ip addr show wt0` |
| Which Linux route? | `ip route get 192.0.2.10` |
| Which resolver? | `resolvectl status` |
| Support bundle? | `netbird debug bundle --anonymize --system-info` |
| Self-hosted services up? | `docker compose ps` |
| Copy the self-hosted data out (services stopped) | `docker compose cp -a netbird-server:/var/lib/netbird/ backup/` |
| Run the official self-hosting installer | `curl -fsSL https://github.com/netbirdio/netbird/releases/latest/download/getting-started.sh \| bash` |
| Deploy the community Helm chart | `helm install netbird oci://ghcr.io/kitstream/helms/netbird --version 0.1.1 --namespace netbird --create-namespace -f my-values.yaml` |

| Fact | Value |
| --- | --- |
| Overlay range | `100.64.0.0/10` |
| Linux tunnel interface | `wt0` |
| Hosted management URL | `https://api.netbird.io:443` |
| Client inbound ports | None required |
| Self-hosted inbound ports | TCP 443, UDP 3478 (port 80 free for the bundled Traefik) |
| Self-hosted data volume | `netbird_data` at `/var/lib/netbird` |
| Ephemeral peer removal | After more than 10 minutes offline |
| Default setup-key expiry in the dashboard | 7 days |
| API authorization header | `Authorization: Token <token>` |

## Sources

- [NetBird v0.85.0 release](https://github.com/netbirdio/netbird/releases/tag/v0.85.0): the
  release baseline, post-quantum option and force-relay change; earlier release notes cover
  the v0.83.0 and v0.84.0 changes.
- [How NetBird works](https://docs.netbird.io/about-netbird/how-netbird-works): client,
  management, signal and relay roles, ICE, and the overlay range.
- [NetBird on Kubernetes](https://docs.netbird.io/manage/integrations/kubernetes): the official
  `netbird-operator` chart, which connects a cluster to a network rather than self-hosting the
  control plane.
- [KitStream/helms](https://github.com/KitStream/helms): the community `netbird` chart used in
  [On Kubernetes With Helm](#on-kubernetes-with-helm), its version and install command.
- [CLI reference](https://docs.netbird.io/get-started/cli): `up`, `status`, `networks`,
  `service` and `debug` commands, flags and status fields.
- [Linux installation](https://docs.netbird.io/get-started/install/linux): package
  repositories and service registration.
- [Profile ownership](https://docs.netbird.io/client/profile-ownership): headless setup,
  profile claims, `--allow-group` and daemon access levels since v0.83.0.
- [Setup keys](https://docs.netbird.io/manage/peers/register-machines-using-setup-keys):
  key types, expiry, ephemeral peers and revocation.
- [Access control](https://docs.netbird.io/manage/access-control): the Default policy,
  protocols and direction.
- [Networks](https://docs.netbird.io/manage/networks): resources, routing peers,
  masquerading, high availability and the exit-node exception.
- [Internal DNS servers](https://docs.netbird.io/manage/dns/internal-dns-servers): nameserver
  groups, match domains and resolver reachability.
- [Implement zero trust: DNS for routed networks](https://docs.netbird.io/use-cases/security/implement-zero-trust#53-dns-for-routed-networks):
  resolver access over both UDP and TCP 53.
- [Setup key file loader at v0.85.0](https://github.com/netbirdio/netbird/blob/v0.85.0/client/cmd/root.go#L458):
  the client trims whitespace from a setup key file.
- [Ports and firewalls](https://docs.netbird.io/about-netbird/ports-and-firewalls): client
  egress and relay fallback.
- [Self-hosted quickstart](https://docs.netbird.io/selfhosted/selfhosted-quickstart):
  requirements, installer prompts, generated files, unattended install, first-user setup and
  the embedded identity provider.
- [Self-hosted backup](https://docs.netbird.io/selfhosted/maintenance/backup) and
  [upgrade](https://docs.netbird.io/selfhosted/maintenance/upgrade): what to back up, the
  encryption key, restore steps, image tags and migration rollback.
- [API authentication](https://docs.netbird.io/api/guides/authentication): the `Token`
  header and service users.
- [Client troubleshooting](https://docs.netbird.io/help/troubleshooting-client): logs,
  connection types and debug bundles.

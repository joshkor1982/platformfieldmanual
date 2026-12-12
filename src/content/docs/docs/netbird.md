---
title: "NetBird Field Manual"
description: "Enroll NetBird peers, write access policies, reach private networks through routing peers, run the self-hosted management plane, and tell direct, relayed and DNS failures apart."
sidebar:
  label: "NetBird"
  order: 20
---

Download the [NetBird PDF](/field-manuals/netbird.pdf) for offline use, the [EPUB](/field-manuals/epub/netbird.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#netbird-field-manual).

## About This Manual

This manual teaches you to run a NetBird mesh on Linux: install and enroll peers, limit what
they can reach, publish private networks through routing peers, operate a self-hosted
management plane, and diagnose the path between an application and its destination. It
does not re-teach the WireGuard tunnel underneath; [the WireGuard manual](/docs/wireguard/)
owns keys, `AllowedIPs`, MTU and NAT traversal. Read [the Networking manual](/docs/networking/)
first if routes and NAT (network address translation) are new to you. To follow along you
need administrator access to a test account and two disposable Linux machines.

It was written against **NetBird v0.85.0**, released on 7 December 2026, and checked against
the official documentation on 2026-12-12. NetBird ships often, and v0.83.0 and v0.84.0
both changed client behavior; [Upgrade Without Losing the Recovery Path](#upgrade-without-losing-the-recovery-path)
lists what changed. Names under `example.com` and the documentation address ranges describe
a lab, not a reachable service. [Deploy NetBird](#deploy-netbird) pins `netbirdio/netbird-server:0.85.0`
and `netbirdio/dashboard:v2.35.0` in its Compose example, and names the community `netbird`
chart in KitStream/helms, version 0.1.1, for the Kubernetes option.

## What It Is

NetBird is an open-source mesh VPN (virtual private network). It puts a client on each
machine, connects every pair of machines that policy allows with a direct encrypted
WireGuard tunnel, and manages keys, addresses, access rules and DNS from one central
service. You can use the hosted service at `api.netbird.io` or run the same software
yourself.

Example: a developer's laptop and a database server both run the NetBird client. Each gets
an overlay address from `100.64.0.0/10`, the shared address space NetBird draws from. A
policy lets the `developers` group reach the `databases` group on TCP 5432. When the laptop
connects to the server's overlay address, the packets travel through a WireGuard tunnel
between the two machines, not through a central gateway.

The pieces and what each one does:

- **Client (peer).** Each machine running the `netbird` client is a peer. The client
  generates the machine's WireGuard key pair, keeps the private key on the machine, receives
  its configuration, and builds tunnels. On Linux the tunnel interface is `wt0`.
- **Management.** The central service and its dashboard. It registers and authenticates
  peers, assigns overlay addresses, stores groups, policies, DNS and network settings, and
  pushes each peer the list of peers it may reach (its network map).
- **Signal.** A broker that passes connection offers between two peers so they can find a
  direct path. It stores nothing, carries no peer traffic, and the messages are encrypted
  end to end between the peers.
- **Relay.** A fallback path when two peers cannot connect directly, for example behind
  strict NAT or with UDP blocked. Traffic through a relay stays WireGuard encrypted. Older
  self-hosted setups used a TURN (Traversal Using Relays around NAT) server, coturn, for
  this; current releases use NetBird's
  own relay.
- **Identity provider.** The system people log in through. A self-hosted quickstart
  includes an embedded provider; you can also connect an external single sign-on provider.

Peers find each other with ICE (Interactive Connectivity Establishment), the technique
WebRTC uses: each side gathers candidate addresses, including its public address as reported
by a STUN (Session Traversal Utilities for NAT) server, exchanges them through Signal, and tries them in pairs. A direct path is
preferred; the relay is used when none works. The NAT traversal section of
[the WireGuard manual](/docs/wireguard/#nat-traversal-and-relays-in-plain-terms) explains
hole punching and relays in more depth.

Four more terms appear throughout:

- **Group:** a label on peers. Policies, DNS settings and networks apply to groups, not to
  individual machines.
- **Policy:** a rule that lets a source group reach a destination group on a protocol and
  port. NetBird denies anything no policy allows.
- **Setup key:** a secret that enrolls a machine without a browser login.
- **Routing peer:** a peer that forwards traffic to machines without the client, such as a
  LAN or a cloud subnet.

This separation of control and data gives you three distinct tests. A successful login
proves enrollment. A connected peer proves a tunnel. An application response proves the
service is reachable. None substitutes for the next.

## Install the Linux Client

Install the client from the signed package repository so updates come through your normal
patching. For a disconnected site, mirror the repository or carry the package, its
signature and the previous version (for rollback) together; do not depend on a remote
install script during an incident.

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

Install the client (the `netbird` package is the CLI and daemon; `netbird-ui` adds the
desktop app):

```console
$ sudo apt install netbird
```

Fedora, RHEL and Amazon Linux use the RPM repository at `https://pkgs.netbird.io/yum/`; the
Linux install page has the repository file.

Print the installed version:

```console
$ netbird version
```

Inspect the service the package installed before you add another:

```console
$ systemctl status netbird --no-pager
```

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

Since v0.83.0 each client profile has an owner, and the daemon only accepts commands for
profiles the caller owns. On a headless server, run `sudo netbird up` once so root owns the
default profile; ordinary users then need `sudo` for `netbird` commands. To let a group of
users control the daemon, install the service with `--allow-group <group>`.

Check the journal if the CLI cannot reach the daemon:

```console
$ sudo journalctl -u netbird -n 100 --no-pager
```

The client also writes `/var/log/netbird/client.log`. Do not delete a profile to repair a
socket permission error; first establish whether the daemon runs and whether your user may
reach it.

## Read the State Before Changing It

Every change in the rest of this manual starts and ends with the same observation, so learn
it first.

Ask the daemon for detailed connection information:

```console
$ netbird status --detail
```

Record management and signal reachability, the relays the client can reach, and for each
peer its connection type: `P2P` for a direct tunnel or `Relayed`. A disconnected unrelated
peer is not evidence that your service is broken, and a connected summary does not prove the
target port is allowed.

Run the same observation on both ends. If one operator records an IP address while the other
tests a DNS name, they may be examining different paths.

## Enroll a Human-Operated Peer

With the client installed, the next step is to join it to an account. Interactive enrollment
ties the device to a person's single sign-on identity. Confirm the management URL and the
account first. The browser must reach the identity provider, and a network that permits
management traffic may still block login.

:::caution
Connecting changes the machine's network and DNS configuration. Keep an independent
management path, such as a console, when working on a remote host.
:::

Enroll against a self-hosted management service. For the hosted service, leave out
`--management-url`; the default is `https://api.netbird.io:443`:

```console
$ sudo netbird up --management-url https://netbird.example.com
```

Complete the browser flow. Then find the peer in the dashboard and match it to this machine.
Similar host names do not distinguish a replacement device from an old one.

Read the resulting state:

```console
$ netbird status
```

Test an approved application separately. Replace `<peer-address>` with the remote peer's
overlay address from the dashboard:

```console
$ nc -vz <peer-address> 443
```

A TCP connection does not validate TLS or the application's authorization. Follow it with
the application's normal health check.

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
the machine through your secret-delivery process, never inside a golden image; this example
expects it in `/run/netbird-setup-key`, readable only by root. See
[the Secrets manual](/docs/secrets/) for delivery patterns.

:::caution
The next command registers and connects this machine. Confirm the management URL, the key's
groups and your independent recovery path.
:::

Enroll with the key file:

```console
$ sudo netbird up --management-url https://netbird.example.com --setup-key-file /run/netbird-setup-key
```

Since v0.84.0, `--setup-key`, `--setup-key-file` and `--hostname` are accepted only by
`netbird up` and `netbird login`; older scripts that pass them to other commands fail.

Delete the key file once enrollment is confirmed. Revoking or expiring a setup key stops
further enrollment, but machines already enrolled with it stay connected. Remove unwanted
peers separately.

### Plan the Machine's Lifetime

A setup key can also be ephemeral: peers enrolled with it are deleted after more than 10
minutes offline. That suits containers and autoscaled instances. It does not suit an
appliance that may spend hours disconnected, which would have to re-enroll every time.

For reusable keys, record the intended population and compare it with the peer inventory.
Rotation is complete only when the replacement key works, the old key is revoked, and every
unexpected enrollment is explained.

## Build Access Policies Before Removing the Default

Enrolled peers can talk only where policy allows. NetBird denies traffic that no policy
permits, but a new account includes a Default policy that lets the `All` group reach the
`All` group on every protocol. Policies are additive, so adding a narrow policy does not
cancel that broad one; you must remove it.

A policy names a source group, a destination group, a protocol (`ALL`, `TCP`, `UDP` or
`ICMP`) and optional ports. Between peers it can be one-way or both ways; return traffic for
an allowed connection is always permitted. For a lab, create `operators` and `web-servers`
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
5. Test a disallowed port, and a source outside the permitted group.
6. Record both outcomes and the policy change.

If the forbidden connection still works, look for another policy that allows it before you
touch the host firewall. Test denial against a port where a service listens; a closed port
cannot tell policy denial from a missing application.

### Add Posture Checks Deliberately

Posture checks make a policy conditional on device properties, such as client version,
operating system version or location. A check that older clients cannot satisfy becomes an
outage during rollout. First prove the groups and ports are right. Then attach the check and
compare an eligible device with a deliberately ineligible lab device.

## Reach a Network Behind a Routing Peer

Policies so far cover machines that run the client. To reach machines that do not, such as a
printer, a database appliance or a cloud subnet, you publish them through a routing peer: a
peer inside that network that forwards overlay traffic to it. The routing peer becomes a
dependency, so its health includes forwarding and return traffic, not only enrollment.

NetBird models this as **Networks**. A network contains resources (a single address, a CIDR
(address prefix) range, a domain or a wildcard domain) and one or more routing peers, and a policy grants a
source group access to the resources. Networks enforce access by policy. The older model,
**Network Routes**, is still documented and is now needed only for exit nodes, which send a
group's internet traffic out through a chosen peer. Do not mix a Networks recipe with a
Network Routes example.

Before you create a network, record:

- The destination resource, preferring single addresses over broad ranges.
- The routing peers. With several, NetBird uses one as primary and fails over; it does not
  load balance.
- Which source group may use it, and on which protocols and ports.
- Whether the routing peer masquerades, and how responses return.

Masquerading is on by default: the routing peer rewrites the source address to its own LAN
address, so the destination network needs no route back to the overlay. You can turn it off
only on Linux routing peers, and then the destination network needs a return route to
`100.64.0.0/10` through the routing peer.

Use `192.0.2.0/24` as the lab destination range and replace it with a real lab subnet that
does not overlap the client's LAN.

Read the route the routing peer would use for a destination:

```console
$ ip route get 192.0.2.10
```

Create the network in the dashboard only after the routing peer reaches the destination
itself. Then test from an authorized remote client. Testing on the routing peer alone skips
the forwarding path you need to prove.

### Select Client Networks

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

The older `netbird routes` command still works as an alias. Be careful with exit nodes:
selecting one changes the machine's default route.

### Diagnose the Return Path

With masquerading, the destination sees the routing peer as the source. Without it, the
destination network needs a route back to the overlay. A request that reaches the server
with no response is a different problem from one that never reaches the routing peer.

Capture only the test flow, on the routing peer, with authorization to inspect it:

```console
$ sudo tcpdump -ni any host 192.0.2.10 and port 443
```

Keep the capture short and protect any saved file; it can contain application data. See
[the Networking manual](/docs/networking/) for capture technique.

## Diagnose DNS Independently

Once traffic flows by address, names come next. DNS supplies names; it does not authorize a
connection. A peer can resolve a name and still be denied by policy, or have a working route
while asking the wrong resolver.

NetBird distributes DNS through **nameserver groups**. Each group names one or more
resolvers and the peer groups that should use them (its distribution groups). A nameserver
group with **match domains**, such as `example.com`, handles only those domains and their
subdomains. One without match domains is a **primary** and handles everything else; a peer
without a primary keeps its original DNS. If the resolver sits on a private network, the
clients also need a network resource for its address and a policy that allows UDP 53, or they
cannot reach it.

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

If the direct query succeeds but normal resolution fails, inspect the match domains and the
host's resolver integration. If both fail, investigate resolver reachability and its zone
before you change the application. Do not leave a hosts-file entry as the repair; it hides a
broken DNS path and pins an address that may change. For running resolvers, see
[the CoreDNS manual](/docs/coredns/).

## Distinguish Direct and Relayed Traffic

DNS and policy decide whether traffic is allowed; the connection type decides how it
travels. A relayed connection is a working path, not a failed policy. Restricted NAT or
blocked UDP prevents a direct tunnel while the relay still carries encrypted traffic.

The client needs no inbound ports. It dials out to management, signal and relay on TCP 443,
reaches STUN over UDP, and uses UDP 51820 locally for WireGuard. If outbound UDP is blocked,
peers fall back to the relay over TCP 443 and stay connected, only slower. The Ports and
Firewalls page lists the hosted endpoints to allow.

Record the connection type before any performance test:

```console
$ netbird status --detail
```

Compare latency and throughput on the same path; otherwise a relay change looks like an
application regression. Since v0.85.0, `netbird up --force-relay` makes relaying a saved
profile setting, which is useful for testing the relay path on purpose. If a path is relayed
unexpectedly, check outbound UDP, NAT behavior and relay reachability. Do not disable the
whole firewall as a diagnostic shortcut.

## Deploy NetBird

Everything so far works the same against the hosted service. Self-hosting puts management,
signal, relay, the dashboard and the identity provider under your control, which matters for
a site that must keep working without internet access. NetBird's own self-hosting path is
Docker Compose. Kubernetes with Helm applies only through a community chart; Kubernetes with
Manifests does not apply, since nothing, official or community, ships a plain-manifest install
for the control plane.

### On Kubernetes With Helm

NetBird does not publish an official chart for self-hosting its control plane; its own
Kubernetes integration is a separate [`netbird-operator`
chart](https://docs.netbird.io/manage/integrations/kubernetes) that lets a NetBird network
reach a cluster's Services, not a way to run the management plane inside one. A community
chart exists for that instead: [`netbird` in
KitStream/helms](https://github.com/KitStream/helms), maintained by KitStream, not the NetBird
project. It packages the same management, signal, dashboard and relay components the Compose
path below installs.

Install it from its OCI registry, pinned to the chart version you rendered, into a named
namespace:

```console
$ helm install netbird oci://ghcr.io/kitstream/helms/netbird --version 0.1.1 --namespace netbird --create-namespace -f my-values.yaml
```

Read the chart's own README for the values it exposes; because it is a third-party packaging
of a fast-moving project, confirm which NetBird release it currently pins before you rely on
it. Confirm the pods are running:

```console
$ kubectl -n netbird get pods
```

### On Kubernetes With Manifests

Skip this. Neither NetBird nor a community project ships plain manifests for the control
plane; the only paths are the community Helm chart above and the official Compose installer
below.

### With Docker Compose

The project's official self-hosting method generates its own Compose file rather than handing
you one to copy. Clone the tagged release and run the installer from it, instead of assembling
a stack from unrelated examples:

```console
$ curl -fsSL https://github.com/netbirdio/netbird/releases/latest/download/getting-started.sh | bash
```

Answer its prompts for the domain, the reverse proxy (Traefik by default, labeled
`recommended`, with automatic TLS through Let's Encrypt) and the identity provider (an
embedded one based on Dex, unless you already run an external one); choose the identity model
before you automate the install, since the advanced guide's separate-services path assumes it
from the start. The script needs TCP 443 and UDP 3478 reachable, and port 80 free when it
installs its bundled Traefik. It writes a `docker-compose.yml`, `config.yaml` and
`dashboard.env` into the current directory.

For a deployment where a reverse proxy already runs elsewhere, the script's exposed-ports
variant produces a Compose file close to this shape, with the server and dashboard images
pinned to the versions this manual covers:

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

The dashboard image versions independently of the NetBird release; `v2.35.0` is the current
tag at this check. The server image has no `curl` or `wget`, so the healthcheck opens a TCP
connection to the management API with `bash`'s `/dev/tcp` instead of requesting a path.
`config.yaml` and `dashboard.env` come from the installer; do not hand-write them, since their
fields are account-specific secrets and identity provider settings, not static configuration.

Record image tags or digests, the database type, volume names, public URLs and the login
recovery method. For Compose itself, see [the Docker manual](/docs/docker/). In the deployment
directory, list the services:

```console
$ docker compose ps
```

Validate the Compose file without printing the expanded configuration, which can reveal
secrets:

```console
$ docker compose config --quiet
```

Each deployment path here is a lab starting point. For production, put `config.yaml`,
`dashboard.env` and the store encryption key in [the Secrets manual](/docs/secrets/)'s
patterns rather than a plain file on disk, and prove the restore in [Prove a Backup Can Restore
an Account](#prove-a-backup-can-restore-an-account) before you depend on this instance.

### Prove a Backup Can Restore an Account

The management database is SQLite by default and lives in the `netbird_data` volume at
`/var/lib/netbird`. A restore needs that volume, the configuration files
(`docker-compose.yml`, `config.yaml`, `dashboard.env` and any `.env`), and the store
encryption key and auth secret. Without the encryption key the restored database cannot be
read. If you moved the database to PostgreSQL or MySQL, back that server up separately.

Stop the services for a consistent copy:

```console
$ docker compose stop
```

Copy the data volume out of the container:

```console
$ docker compose cp -a netbird-server:/var/lib/netbird/ backup/
```

Start the services again:

```console
$ docker compose start
```

Treat the backup like a private key: it holds every secret of the deployment. A restored
server must use the same domain; once DNS points at it, clients reconnect without
re-enrolling.

Restore into an isolated network with disposable clients, never connected to production
peers. Verify login, existing peer identities, groups, policies, DNS settings and networks
before you call the backup usable. A restore also brings back peers and policies removed
since the backup, so plan a reconciliation step. [The Backup and Recovery
manual](/docs/backup_recovery/) covers restore testing in general.

## Read the Management API Safely

Inventory and audits are easier through the REST API than the dashboard. The API accepts a
personal access token in an `Authorization: Token <token>` header; use a service user's token
for automation rather than a person's. Keep the token in a curl configuration file, not on
the command line where shell history and process listings record it.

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
name. The hosted API is `https://api.netbird.io` and rate limited.

## Test Disconnected Operation

A self-hosted plane raises the next question: what keeps working when it is unreachable?
Existing tunnels and new enrollments depend on different services, and the documentation
does not promise that losing management leaves every peer relationship usable indefinitely.
Reboots, address changes, DNS, login expiry and relay loss can all change the result, so
measure it.

Build a lab with an already-connected pair and a fresh client, and test each case
separately:

1. Cut management while keeping the peer data path.
2. Repeat an established application transaction.
3. Attempt enrollment from the fresh client.
4. Restart one existing client and repeat the transaction.
5. Remove the relay path if the pair depends on it.
6. Restore connectivity and measure how configuration converges.

Record the results against exact server and client versions, and use them to decide which
of management, identity, DNS and relay must run inside an isolated site.

## Upgrade Without Losing the Recovery Path

Recent releases changed client behavior in ways that break scripts, so read the release
notes for every version you skip. The ones that matter most at v0.85.0:

| Release | Change | What to Do |
| --- | --- | --- |
| v0.83.0 | Profiles have owners; the daemon refuses commands for profiles the caller does not own, and TCP daemon sockets are refused | On headless machines run `sudo netbird up` once; move off `--daemon-addr tcp://` before upgrading |
| v0.84.0 | CLI cleanup: setup-key and host-name flags only on `up` and `login`, `--config` only on `run`, `install` and `reconfigure`, debug uploads need `--upload-bundle`, `--admin-url` removed | Fix scripts and unit files before upgrading |
| v0.84.0 | Rosenpass post-quantum support deprecated | Do not enable it on new deployments |
| v0.85.0 | Opt-in post-quantum key exchange (ML-KEM, a key-exchange algorithm designed to resist quantum computers) for the WireGuard pre-shared key, off by default; force relay saved in the profile | Enable strict mode only when every peer runs v0.85.0 or later |

For clients, start with one noncritical machine and a representative network. Keep the old
package, then test enrollment, allowed and denied access, DNS, network selection and
reconnection after a restart.

For self-hosted management, back up first and set explicit image tags. Then pull the new
images:

```console
$ docker compose pull netbird-server dashboard
```

Recreate the containers on the new images:

```console
$ docker compose up -d --force-recreate netbird-server dashboard
```

Never use `docker compose down -v` during an upgrade; it deletes the data volume. Changing an
image tag back does not undo a database migration, so rolling back means restoring the
pre-upgrade backup with the older image.

Do not upgrade every routing peer at once. Prove that the alternate carries traffic, drain the
first, upgrade it, and test before you continue.

## When It Breaks

Use one symptom to pick the next observation, and keep the failing state long enough to tell
a cause from a temporary recovery. Start every case with `netbird status --detail` on both
ends.

### Connected, but the Application Does Not Answer

Check, in order: that you are testing the peer's overlay address or the correct network
resource; that a service listens on the target port; that a policy allows this source group
to that destination and port; then the application's own authorization. A connected peer
proves only the tunnel.

### Peers Connect Through a Relay Instead of Directly

Compare the connection type and ICE candidates on both peers. The usual causes are blocked
outbound UDP, symmetric or carrier-grade NAT, or an unreachable STUN service. The connection
works as it is; fix it only if latency or relay capacity matters.

### A Name Does Not Resolve

Compare `resolvectl query` with a direct `dig` to the resolver. A direct success points at
match domains or host resolver integration; a direct failure points at resolver
reachability (a missing network resource or a UDP 53 policy) or the zone itself.

### A Routed Resource Is Unreachable

Confirm the network is selected on the client with `netbird networks list`, that the client's
group has a policy for the resource, that no local route overlaps the prefix, and that the
routing peer reaches the destination itself. Then capture on the routing peer to see whether
requests arrive and responses return.

### Management Is Unreachable

Check DNS for the management domain, TLS on port 443, and the management service itself
(`docker compose ps` on a self-hosted plane). Established tunnels may keep working for a
while; test before you assume they will.

### A Setup Key Is Rejected

Confirm the management URL points at the right account, and check the key's expiry, usage
limit and revocation state in the dashboard. A key file with a trailing newline or the wrong
key copied produces the same error, so compare it with the dashboard value through your
secret process.

### Duplicate-Looking Peers Appear

A reinstalled client with a fresh profile registers as a new peer with a new key; the old
record remains. Compare peer IDs and last-seen times, and delete the stale record.

### Capture a Support Bundle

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
systems, and anonymization is a convenience, not a substitute for review. Uploading requires
the explicit `--upload-bundle` flag.

## Quick Reference

These commands identify the next layer to inspect. Commands that change enrollment, network
selection or service state need the preparation in their sections.

| Question | Command |
| --- | --- |
| Which client version? | `netbird version` |
| Is the daemon connected? | `netbird status` |
| Direct or relayed, per peer? | `netbird status --detail` |
| Which networks are selected? | `netbird networks list` |
| Which unit starts it? | `systemctl cat netbird` |
| Why did it stop? | `sudo journalctl -u netbird -n 100 --no-pager` |
| Tunnel interface present? | `ip addr show wt0` |
| Which Linux route? | `ip route get 192.0.2.10` |
| Which resolver? | `resolvectl status` |
| Support bundle? | `netbird debug bundle --anonymize --system-info` |
| Self-hosted services up? | `docker compose ps` |
| Run the official self-hosting installer | `curl -fsSL https://github.com/netbirdio/netbird/releases/latest/download/getting-started.sh \| bash` |
| Deploy the community Helm chart | `helm install netbird oci://ghcr.io/kitstream/helms/netbird --version 0.1.1 -n netbird --create-namespace -f my-values.yaml` |

| Fact | Value |
| --- | --- |
| Overlay range | `100.64.0.0/10` |
| Linux tunnel interface | `wt0` |
| Hosted management URL | `https://api.netbird.io:443` |
| Client inbound ports | None required |
| Self-hosted inbound ports | TCP 443, UDP 3478 |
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
  `service` and `debug` commands and flags.
- [Linux installation](https://docs.netbird.io/get-started/install/linux): package
  repositories and service registration.
- [Profile ownership](https://docs.netbird.io/client/profile-ownership): headless setup and
  daemon access since v0.83.0.
- [Setup keys](https://docs.netbird.io/manage/peers/register-machines-using-setup-keys):
  key types, expiry, ephemeral peers and revocation.
- [Access control](https://docs.netbird.io/manage/access-control): the Default policy,
  protocols and direction.
- [Networks](https://docs.netbird.io/manage/networks): resources, routing peers,
  masquerading, high availability and the exit-node exception.
- [Internal DNS servers](https://docs.netbird.io/manage/dns/internal-dns-servers): nameserver
  groups, match domains and resolver reachability.
- [Ports and firewalls](https://docs.netbird.io/about-netbird/ports-and-firewalls): client
  egress and relay fallback.
- [Self-hosted quickstart](https://docs.netbird.io/selfhosted/selfhosted-quickstart):
  requirements, combined server and embedded identity provider.
- [Self-hosted backup](https://docs.netbird.io/selfhosted/maintenance/backup) and
  [upgrade](https://docs.netbird.io/selfhosted/maintenance/upgrade): what to back up, the
  encryption key, and migration rollback.
- [API authentication](https://docs.netbird.io/api/guides/authentication): the `Token`
  header and service users.
- [Client troubleshooting](https://docs.netbird.io/help/troubleshooting-client): logs,
  connection types and debug bundles.

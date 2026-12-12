---
title: "WireGuard Field Manual"
description: "Build and debug WireGuard tunnels by hand: keys, wg-quick, AllowedIPs, MTU and keepalive, a three-node mesh, and when to move to a coordinator such as Tailscale, Headscale, NetBird, Nebula or ZeroTier."
sidebar:
  label: "WireGuard"
  order: 19
---

Download the [WireGuard PDF](/field-manuals/wireguard.pdf) for offline use, the [EPUB](/field-manuals/epub/wireguard.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#wireguard-field-manual).

## About This Manual

This manual teaches you to build, run and debug WireGuard tunnels on Linux with the
userspace tools: key generation, the configuration file, `wg-quick`, and the `wg` commands
that show whether a tunnel works. It ends with a comparison of the mesh coordinators that
automate WireGuard for larger fleets. It does not cover the Windows, macOS or mobile apps,
and it leaves general routing, DNS and packet capture to
[the Networking manual](/docs/networking/), which you should read first if routes and NAT
(network address translation) are new to you.

It was written against **wireguard-tools v1.0.20260223** (released 23 February 2026), which
provides the `wg` and `wg-quick` commands, and the in-kernel WireGuard module that Linux has
shipped since kernel 5.6. Commands and defaults were checked against the `wg(8)` and
`wg-quick(8)` manual pages, the protocol documentation and the whitepaper on 2026-12-12.
[Deploy WireGuard](#deploy-wireguard) pins the `linuxserver/wireguard:1.0.20260223-r0-ls133`
image, which bundles the same wireguard-tools release, for its Compose option.

## What It Is

WireGuard is a VPN (virtual private network) protocol that carries IP packets between two
machines inside encrypted UDP datagrams. On Linux it runs in the kernel and appears as an
ordinary network interface, usually named `wg0`. Anything you route into `wg0` comes out,
decrypted, on the matching interface of the peer.

A few ideas carry the rest of this manual:

- **A peer** is any other machine this interface talks to. There is no client or server in
  the protocol; each side is a peer of the other.
- **Identity is a key pair.** Each interface has a Curve25519 private key and the public key
  derived from it. You tell each side the other's public key. There is no certificate
  authority, and there are no cipher suites to negotiate: the protocol fixes one set of
  primitives (Curve25519, ChaCha20-Poly1305, BLAKE2s).
- **The handshake** is a short exchange that proves both sides hold the right keys and
  derives fresh session keys. WireGuard repeats it about every two minutes while traffic
  flows.
- **The underlay** is the real network the encrypted UDP packets cross, such as the internet
  or a site LAN. **The overlay** is the private address space inside the tunnel.
- **WireGuard is silent.** It never answers a packet it cannot authenticate, so a port scan
  sees nothing and a misconfigured peer gets no error back. That silence is why the
  verification habits in this manual matter.

Example: a laptop at `100.64.20.2` and a server at `100.64.20.1` share a tunnel. When the
laptop opens `ssh 100.64.20.1`, the kernel routes the packet into `wg0`, WireGuard encrypts
it with the server's session key and sends it in UDP to the server's public address on port
51820. The server decrypts it, checks that the laptop is allowed to use source address
`100.64.20.2`, and delivers it to `sshd`.

Placeholders sit in angle brackets. Underlay addresses use the documentation ranges
`192.0.2.0/24`, `198.51.100.0/24` and `203.0.113.0/24`. Overlay addresses use
`100.64.0.0/10`, the shared address space that RFC 6598 reserves for carrier-grade NAT. Mesh
products use it for overlays because it rarely collides with a site LAN.

## Start Here

Building one tunnel takes five steps, always in this order: generate a key pair on each
side, write the configuration, bring the interface up, confirm a handshake, then prove that
traffic flows. Use this table to jump to the step you are on.

| You See | Go To |
| --- | --- |
| No `wg` command yet | [Install](#install) |
| Need a key pair | [Keys and Identity](#keys-and-identity) |
| Writing a configuration for the first time | [The Interface and Its Peers](#the-interface-and-its-peers) |
| `latest handshake` is missing | [No Handshake](#no-handshake) |
| Handshake exists but no traffic passes | [Handshake Exists, No Traffic](#handshake-exists-no-traffic) |
| Building more than two nodes | [A Hand-Built Three-Node Mesh](#a-hand-built-three-node-mesh) |
| Deciding between raw WireGuard and a coordinator | [The Mesh Overlay Landscape](#the-mesh-overlay-landscape) |

## Install

Every current mainstream distribution ships a kernel with the WireGuard module, so you only
install the userspace tools.

Install them on Debian or Ubuntu:

```console
$ sudo apt install wireguard-tools
```

Install them on Fedora, RHEL 9 and later, and their rebuilds:

```console
$ sudo dnf install wireguard-tools
```

Print the installed tools version:

```console
$ wg --version
```

Confirm the kernel module is available (the command prints its metadata, or an error if the
module is missing):

```console
$ modinfo wireguard
```

On a kernel without the module, such as an old embedded build, `wg-quick` falls back to a
userspace implementation only if one is installed. It runs `wireguard-go` by default, or the
program named in the `WG_QUICK_USERSPACE_IMPLEMENTATION` environment variable, and prints a
warning that it is using the slower path. Install `wireguard-go` from your distribution or
the WireGuard project if you need it.

## Keys and Identity

Every interface needs its own key pair before it can talk to anything. Treat the private key
as the credential it is: it never leaves the machine that generated it, and it never goes into
a ticket, a chat message or shell history.

Generate a private key and derive its public key in one action. The `umask 077` makes the key
file readable only by root:

```console
$ sudo sh -c 'umask 077; wg genkey | tee /etc/wireguard/wg0.key | wg pubkey > /etc/wireguard/wg0.pub'
```

Print the public key so you can give it to the peer:

```console
$ sudo cat /etc/wireguard/wg0.pub
```

A key is 44 characters of base64 ending in `=`. Copy it exactly; a stray space or a missing
character produces a different key and a silent failure.

A pre-shared key is an optional, per-peer secret that both sides hold. WireGuard mixes it
into the handshake as an extra layer of symmetric cryptography, which the `wg(8)` page
describes as post-quantum resistance: a future attacker who breaks Curve25519 still needs the
pre-shared key to read recorded traffic. Generate one:

```console
$ sudo sh -c 'umask 077; wg genpsk > /etc/wireguard/wg0.psk'
```

Add `PresharedKey = <contents of wg0.psk>` to the `[Peer]` block on both sides; the values
must be identical. Move it to the peer over a channel you already trust, such as
[SSH](/docs/ssh/). For key storage and rotation practice in general, see
[the Secrets manual](/docs/secrets/).

## The Interface and Its Peers

With keys in hand, you describe the interface and its peers in one file,
`/etc/wireguard/wg0.conf`. The file name, without `.conf`, becomes the interface name. The
minimal shape:

```ini
[Interface]
Address = 100.64.20.1/24
ListenPort = 51820
PrivateKey = <this node's private key>

[Peer]
PublicKey = <the peer's public key>
Endpoint = 198.51.100.20:51820
AllowedIPs = 100.64.20.2/32
PersistentKeepalive = 25
```

`[Interface]` holds this machine's settings and `[Peer]` holds one other machine. Add one
`[Peer]` block per peer. `ListenPort` is optional; without it the port is chosen at random
each time the interface comes up, which is fine for a node that only dials out. `Address` and
`MTU` are read by `wg-quick`; the remaining keys pass through to `wg`.

Protect the file, since it holds the private key:

```console
$ sudo chmod 600 /etc/wireguard/wg0.conf
```

### AllowedIPs Does Two Jobs at Once

`AllowedIPs` is the setting people misread most. WireGuard calls the idea cryptokey routing,
and it works in both directions:

- **Outbound, it is a routing table.** A packet leaving `wg0` for `100.64.20.2` goes to the
  peer whose `AllowedIPs` contains that address, encrypted with that peer's keys.
- **Inbound, it is an access list.** A packet that arrives from a peer is delivered only if
  its source address falls inside that peer's `AllowedIPs`. Anything else is dropped.

`wg-quick` adds a third effect: when it brings the interface up, it installs a kernel route
for every `AllowedIPs` prefix so the operating system sends that traffic into `wg0`.

Follow these rules:

- Give a peer one `/32` (or `/128` for IPv6) when it is a single machine.
- Give a peer a wider prefix only when it routes that whole range, such as a site gateway
  with a LAN behind it. That peer may then send packets claiming any source address in the
  range; a peer with `0.0.0.0/0` is trusted for every IPv4 source.
- Several peers may hold overlapping prefixes; the most specific match wins, as in a routing
  table. The same exact prefix cannot belong to two peers: assigning it to a second peer
  removes it from the first.

### Endpoint and Who Dials Whom

`Endpoint` is the underlay address and port where this node first sends packets for that
peer. WireGuard then updates it to the source address of the most recent authenticated
packet from the peer, which is how a laptop keeps its tunnel when it moves between networks.

That behavior decides who needs an `Endpoint`. A node with a reachable, stable address can
leave `Endpoint` out of its block for a peer behind NAT. The NAT'd peer dials in, and the
reachable node learns the current address from that traffic. At least one side of each pair
needs an `Endpoint`, or neither knows where to send the first packet.

### MTU

The MTU (maximum transmission unit) is the largest packet an interface sends without
fragmenting it. WireGuard wraps each packet in an outer IP header, a UDP header and its own
32 bytes, so it adds 60 bytes on an IPv4 underlay and 80 bytes on IPv6. When you leave `MTU`
unset, `wg-quick` takes the MTU of the route to the peer endpoints (or of the default route)
and subtracts 80, so a 1500-byte Ethernet underlay gives a 1420-byte tunnel.

Set it yourself when the real underlay path is smaller than the local interface suggests,
which PPPoE, cellular, satellite and already-tunneled links often are:

```ini
[Interface]
MTU = 1380
```

To find the number, probe the underlay path to the peer's public address with the
do-not-fragment bit set. A payload of 1472 bytes plus 28 bytes of ICMP and IPv4 headers fills
a 1500-byte path:

```console
$ ping -M do -s 1472 -c 3 198.51.100.20
```

Lower `-s` until the ping passes. The largest passing payload plus 28 is the underlay path
MTU; subtract 80 to get the tunnel MTU. (On macOS, use `-D` in place of `-M do`.)

Then check the overlay itself. A 1252-byte payload plus 28 bytes of headers makes a
1280-byte packet, the IPv6 minimum and a size every tunnel should carry:

```console
$ ping -M do -s 1252 -c 3 100.64.20.2
```

### PersistentKeepalive and NAT

A NAT device or stateful firewall forgets a UDP mapping after a period of silence, often well
under a minute. A node behind NAT that stops sending becomes unreachable from outside: the
far side's packets hit a mapping that no longer exists.

`PersistentKeepalive` makes this node send an authenticated empty packet to the peer every
so many seconds, which keeps the mapping open:

```ini
PersistentKeepalive = 25
```

It is off by default. The WireGuard documentation calls 25 seconds a sensible interval that
works with a wide variety of firewalls. Set it on the node that sits behind NAT, in the
`[Peer]` block for the peer that must be able to reach it. A node with a public address does
not need it, and enabling it everywhere only adds traffic on metered links.

### Settings wg-quick Adds

`wg-quick` reads a few `[Interface]` keys that the kernel interface does not know about.
These are the ones you meet in real configurations:

| Key | What It Does |
| --- | --- |
| `Address` | Addresses assigned to the interface; may be repeated |
| `DNS` | Resolvers or search domains set through `resolvconf` while the tunnel is up |
| `MTU` | Overrides the automatic MTU |
| `Table` | Routing table for the `AllowedIPs` routes; `off` installs no routes |
| `PreUp`, `PostUp`, `PreDown`, `PostDown` | Shell snippets run around bring-up and tear-down; `%i` expands to the interface name |
| `SaveConfig` | When `true`, rewrites the file from live state on shutdown, overwriting your edits |

Leave `SaveConfig` off for any file you manage by hand or with configuration management;
otherwise `wg-quick down` silently replaces your changes. A peer with `AllowedIPs = 0.0.0.0/0`
makes the tunnel the default route for all traffic; `wg-quick` handles that case with a
firewall mark and policy routing rules so the encrypted packets still leave by the real
gateway.

## Bring It Up

The configuration is written; now you start the interface and make it survive a reboot.

Start the interface:

```console
$ sudo wg-quick up wg0
```

Stop it:

```console
$ sudo wg-quick down wg0
```

For a permanent tunnel, let systemd own it instead. The `wg-quick@` unit runs the same
script at boot. If you started the interface by hand, bring it down first, because the unit
fails when `wg0` already exists.

Enable and start the unit:

```console
$ sudo systemctl enable --now wg-quick@wg0
```

For more on units and their logs, see [the Linux and systemd manual](/docs/linux_systemd/).

To apply peer changes without dropping existing sessions, strip the `wg-quick` keys from the
file and let `wg syncconf` apply only the differences. The command runs inside a root shell
so that both halves can read the protected file:

```console
$ sudo bash -c 'wg syncconf wg0 <(wg-quick strip wg0)'
```

`syncconf` changes keys, peers, endpoints and `AllowedIPs` inside WireGuard. It does not
touch `Address`, `MTU`, `DNS` or the kernel routes that `wg-quick` installed. After adding a
peer with a prefix outside the interface's own subnet, add its route yourself or restart the
interface.

## Deploy WireGuard

WireGuard itself is a kernel module plus the `wg` and `wg-quick` tools you already installed;
there is no server process to package, so "deploying WireGuard" means choosing how a host
runs `wg-quick`. [Bring It Up](#bring-it-up) covers the systemd path, the one most hosts use.
Kubernetes with Helm and Kubernetes with Manifests do not apply: a WireGuard interface belongs
to the host's network namespace, not to a pod, and the coordinators in [The Mesh Overlay
Landscape](#the-mesh-overlay-landscape) are how larger fleets run WireGuard on Kubernetes
nodes rather than as a workload inside the cluster.

### With Docker Compose

Compose fits a host where you already manage other services that way, or a disposable lab
node. The WireGuard project publishes no server container image; `linuxserver/wireguard` is a
well-known, actively maintained community image, not an official one, and this example pins
it to the build carrying the same `wireguard-tools` release this manual covers:

```yaml
services:
  wireguard:
    image: linuxserver/wireguard:1.0.20260223-r0-ls133
    restart: unless-stopped
    cap_add:
      - NET_ADMIN
      - SYS_MODULE
    environment:
      - PUID=1000
      - PGID=1000
      - TZ=Etc/UTC
      - SERVERURL=vpn.example.internal
      - SERVERPORT=51820
      - PEERS=2
    volumes:
      - wireguard_config:/config
      - /lib/modules:/lib/modules:ro
    ports:
      - "51820:51820/udp"
    sysctls:
      - net.ipv4.conf.all.src_valid_mark=1
    healthcheck:
      test: ["CMD", "wg", "show"]
      interval: 30s
      timeout: 3s
      retries: 3

volumes:
  wireguard_config:
```

`NET_ADMIN` and `SYS_MODULE` are the same capabilities `wg-quick` needs outside a container;
`SYS_MODULE` is unnecessary on a host whose kernel already has the module loaded, as
[Install](#install) describes, but the image requests it to probe for that case itself. The
`PEERS` variable makes the image generate that many peer configurations into the named volume
on first start; read them from there rather than hand-writing `[Peer]` blocks inside the
container. Bring it up:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Prove a tunnel from the container's own interface, the same way [Verify, Don't
Assume](#verify-dont-assume) does on a bare host:

```console
$ docker compose exec wireguard wg show wg0 latest-handshakes
```

This is a lab starting point. For a permanent deployment, prefer the systemd path in [Bring It
Up](#bring-it-up) unless you already operate the host's other services through Compose, keep
the generated peer configurations and the private keys inside them out of the image as [the
Secrets manual](/docs/secrets/) describes, and read [The Egress Firewall
Lockout](#the-egress-firewall-lockout) before you change the host's firewall around it.

## Verify, Don't Assume

Because WireGuard stays silent on failure, an interface that is up proves nothing. These
commands show what the kernel holds right now.

Read the whole interface: peers, endpoints, allowed IPs, transfer counters and the latest
handshake:

```console
$ sudo wg show wg0
```

Read only the handshake timestamps (Unix seconds, `0` for never):

```console
$ sudo wg show wg0 latest-handshakes
```

Read how to interpret the age. While traffic or keepalives flow, the initiator starts a new
handshake once the session is 120 seconds old, and a session older than 180 seconds is
refused. A healthy, busy peer therefore shows a handshake younger than about three minutes.
An idle peer with no keepalive shows an older handshake and is still fine; the next packet
triggers a new one.

Read per-peer byte counters:

```console
$ sudo wg show wg0 transfer
```

Dump the configuration and state as tab-separated fields for scripts:

```console
$ sudo wg show wg0 dump
```

Confirm which interface the kernel uses for an overlay address:

```console
$ ip route get 100.64.20.2
```

Then prove the path end to end with real traffic, such as `ping` or the application's own
health check. A handshake proves the keys match; it says nothing about routes or firewalls.

## A Hand-Built Three-Node Mesh

With one tunnel working, you can extend the pattern to a full mesh: every node peers with
every other node, so no single node's outage cuts the other two apart. This layout assumes
each node is reachable on UDP 51820.

| Node | Underlay Endpoint | Overlay Address |
| --- | --- | --- |
| node-a | 192.0.2.10:51820 | 100.64.20.1 |
| node-b | 198.51.100.20:51820 | 100.64.20.2 |
| node-c | 203.0.113.30:51820 | 100.64.20.3 |

Generate a key pair on each node, as in [Keys and Identity](#keys-and-identity). Then write
`/etc/wireguard/wg0.conf` on node-a:

```ini
[Interface]
Address = 100.64.20.1/24
ListenPort = 51820
MTU = 1380
PrivateKey = <node-a private key>

[Peer]
# node-b
PublicKey = <node-b public key>
Endpoint = 198.51.100.20:51820
AllowedIPs = 100.64.20.2/32
PersistentKeepalive = 25

[Peer]
# node-c
PublicKey = <node-c public key>
Endpoint = 203.0.113.30:51820
AllowedIPs = 100.64.20.3/32
PersistentKeepalive = 25
```

On node-b:

```ini
[Interface]
Address = 100.64.20.2/24
ListenPort = 51820
MTU = 1380
PrivateKey = <node-b private key>

[Peer]
# node-a
PublicKey = <node-a public key>
Endpoint = 192.0.2.10:51820
AllowedIPs = 100.64.20.1/32
PersistentKeepalive = 25

[Peer]
# node-c
PublicKey = <node-c public key>
Endpoint = 203.0.113.30:51820
AllowedIPs = 100.64.20.3/32
PersistentKeepalive = 25
```

On node-c:

```ini
[Interface]
Address = 100.64.20.3/24
ListenPort = 51820
MTU = 1380
PrivateKey = <node-c private key>

[Peer]
# node-a
PublicKey = <node-a public key>
Endpoint = 192.0.2.10:51820
AllowedIPs = 100.64.20.1/32
PersistentKeepalive = 25

[Peer]
# node-b
PublicKey = <node-b public key>
Endpoint = 198.51.100.20:51820
AllowedIPs = 100.64.20.2/32
PersistentKeepalive = 25
```

Each peer gets exactly one `/32`, which is both its route and its source filter. The
keepalives matter only for nodes behind NAT; drop them on a mesh where every node has a
public address.

Bring the interface up and enable it at boot, on every node:

```console
$ sudo systemctl enable --now wg-quick@wg0
```

Confirm that every peer has a handshake, from any one node:

```console
$ sudo wg show wg0 latest-handshakes
```

Prove reachability from node-a to node-b:

```console
$ ping -c 3 100.64.20.2
```

Repeat from node-b to node-a, and for every other pair. A one-way firewall rule or a wrong
`AllowedIPs` entry can pass a handshake while blocking payload in one direction only.

Three nodes make three peer pairs. Ten nodes make 45, and every new node or key rotation
touches every other node's file. That arithmetic is the reason the coordinators in the next
section exist.

## The Mesh Overlay Landscape

Past roughly a dozen nodes, or sooner when membership changes often, hand-editing peers
stops scaling. A coordinator is a control service that distributes keys and peer lists,
helps nodes find each other through NAT, and enforces access policy. Most coordinators keep
WireGuard as the data plane (the part that carries packets) and automate everything in this
manual above it.

Latest releases as of 9 December 2026: Tailscale 1.106.4, Headscale 0.29.8, NetBird 0.85.0,
Nebula 1.12.0, ZeroTier 1.16.2.

| | Tailscale | Headscale | NetBird | Nebula | ZeroTier |
| --- | --- | --- | --- | --- | --- |
| Data plane | WireGuard | WireGuard, through Tailscale clients | WireGuard | Own protocol built on the Noise framework | Own protocol, virtual layer 2 |
| Control plane | Tailscale's hosted service | Self-hosted, open-source implementation of the Tailscale control server | Hosted service, or self-hosted open source | Your own certificate authority plus lighthouse nodes | Hosted service, or a self-hosted controller |
| Needs the control plane for | New devices, key and policy changes | Same as Tailscale | New devices, key and policy changes | Discovery of peers whose address is unknown; certificates verify locally | New peers and configuration changes |
| Relay when direct fails | DERP relay servers | Tailscale's DERP servers or your own | NetBird relay service | Other Nebula nodes configured as relays | ZeroTier root servers |
| Access policy | Policy file with groups and tags | Policy file in the Tailscale format | Groups and policies in a dashboard or API | Groups inside certificates, firewall rules in each node's config | Flow rules |

**Choosing.** A connected team that accepts a hosted service: Tailscale. The Tailscale client
on your own infrastructure: Headscale. A self-hosted coordinator with a dashboard and API for
groups, policies and routed networks, at the cost of running its services:
[NetBird](/docs/netbird/). A site that must keep working when its coordinator is unreachable
for days: Nebula, with a lighthouse at each site. Fewer than a dozen fixed nodes and an
operator who already distributes configuration files: plain WireGuard, as built above. Layer
2 across sites: ZeroTier.

:::caution[Never let the only path to a site depend on a hosted coordinator]
For a site that can lose its uplink for days, pick a design where every node there can still
reach the nodes it needs with the coordinator gone. A self-hosted coordinator inside the
site, or a static WireGuard mesh kept as a fallback, both satisfy this. A hosted-only
coordinator does not. Test the outage before you depend on it.
:::

## NAT Traversal and Relays, in Plain Terms

Coordinators earn their keep mostly on NAT. Two nodes behind NAT cannot dial each other,
because neither has an address the other can reach. Overlays solve it in three layers, tried
in order:

1. **Direct**, when either side has a reachable address and port. Plain WireGuard handles
   this case on its own.
2. **UDP hole punching.** A third party tells both sides the public address and port it saw
   for the other. Both send at once, each NAT sees outbound traffic, and each opens a mapping
   that lets the other's packets in. It works through most home and many enterprise NATs.
3. **Relay**, when hole punching fails: symmetric or carrier-grade NAT, strict firewalls, or
   blocked UDP. Traffic passes through a relay server and stays end-to-end encrypted, at the
   cost of extra latency and relay bandwidth.

Cellular and satellite links commonly sit behind carrier-grade NAT. Plan relays as a normal
path, not a rare fallback, for those sites.

## The Egress Firewall Lockout

Firewall changes on a tunnel node are where a WireGuard setup most often cuts off its own
operator. The classic case: you restrict outbound traffic to "private address space only",
apply it, and the tunnel dies with your session. The overlay lives in `100.64.0.0/10`, which
is not RFC 1918 space, and the underlay needs UDP to the peer endpoints or a relay. Neither
was on the allow list.

An outbound filter on a WireGuard node must allow, at minimum, loopback, established flows,
the overlay range and the WireGuard port. This `nftables` file shows the shape:

```text
flush ruleset

table inet egress {
  chain out {
    type filter hook output priority 0; policy drop;
    oif "lo" accept
    ct state established,related accept
    ip daddr 100.64.0.0/10 accept
    udp dport 51820 accept
    ip daddr { 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16 } accept
  }
}
```

A real host also needs DNS, time sync and package mirrors; add them before you apply this.
[The Linux Hardening manual](/docs/linux_hardening/) covers host firewalls in depth.

### The Dead Man's Switch

Never apply a firewall change to a remote node without an automatic revert. Before you touch
anything, schedule the known-good ruleset to come back in five minutes. The known-good file
must start with `flush ruleset` so it replaces the live rules rather than adding to them:

```console
$ sudo systemd-run --on-active=5min --unit=fw-revert /usr/sbin/nft -f /etc/nftables.known-good.conf
```

Apply the new ruleset:

```console
$ sudo nft -f /etc/nftables.new.conf
```

Open a new SSH session over the tunnel, not one already established, and confirm access.
Then cancel the revert:

```console
$ sudo systemctl stop fw-revert.timer
```

If you lose access, wait five minutes and the node restores itself.

## When It Breaks

Most WireGuard failures fall into a few patterns, and because the protocol gives no error
messages, you find them by comparing what each side holds. Run the commands on both ends.

### No Handshake

Symptom: `sudo wg show wg0 latest-handshakes` prints `0` for a peer, minutes after the
interface came up.

Likely causes, most common first: a wrong public key on one side, inbound UDP blocked by a
firewall or security group, an `Endpoint` that points at the wrong address or port, or
neither side having an `Endpoint` for the other.

Print the public keys this interface expects, and compare them with the keys each peer
prints for its own interface (`sudo wg show wg0 public-key`):

```console
$ sudo wg show wg0 peers
```

Confirm the far side's interface is listening on the expected port:

```console
$ sudo wg show wg0 listen-port
```

Watch for handshake packets arriving on the far side while you send traffic from the near
side. Packets that never arrive point at the underlay or a firewall; packets that arrive with
no reply point at the keys:

```console
$ sudo tcpdump -ni any udp port 51820
```

One rarer cause: each peer remembers the newest handshake timestamp it has accepted from the
other and rejects anything older. A device without a battery-backed clock that boots with a
date in the past sends timestamps that look like replays, and the far side ignores them
until the device's clock is correct. Check `timedatectl status` on appliances that start
without network time.

### Handshake Exists, No Traffic

Symptom: `wg show` reports a recent handshake, but `ping` or the application fails.

Confirm that the kernel routes the destination into the WireGuard interface:

```console
$ ip route get <overlay-destination>
```

Confirm, on the far end, that the `AllowedIPs` for your peer includes your overlay source
address. A peer drops packets whose source falls outside that range, even after a good
handshake:

```console
$ sudo wg show wg0 allowed-ips
```

Check that the host firewall accepts traffic on the tunnel interface itself, separate from
the underlay rules:

```console
$ sudo nft list ruleset
```

On a node that forwards traffic for a LAN behind it, also confirm IP forwarding is on and
that the LAN has a route back to the overlay.

### Traffic Works, Then Stops After Being Idle

Symptom: a tunnel to a peer behind NAT works right after `wg-quick up`, then goes dead after a
quiet period, and recovers only when the NAT'd side sends again.

The NAT mapping expired. Confirm `PersistentKeepalive` is set on the NAT'd node:

```console
$ sudo wg show wg0 persistent-keepalive
```

If it already shows 25 and the problem persists, the NAT or a firewall in the path has an
unusually short UDP timeout. Lower the interval, and check whether an intermediate firewall
drops the keepalives.

### Large Transfers Hang, Small Ones Work

Symptom: `ping` and an SSH login work; a large file copy, a TLS handshake with a big
certificate chain, or a bulk API call stalls.

This is almost always MTU: large packets exceed what the underlay carries, and the ICMP
messages that would report it are filtered. Measure the underlay path as in [MTU](#mtu),
subtract 80, and set `MTU` in the `[Interface]` block to the result. Restart the interface,
since `syncconf` does not apply `MTU`.

### A Configuration Change Does Not Take Effect

Symptom: after editing the file, a removed peer still connects, or a new peer's subnet is
unreachable.

Editing the file changes nothing until you apply it. `wg syncconf` updates peers and keys but
not routes, and `SaveConfig = true` can overwrite your edit on the next shutdown. Compare what
the kernel holds with what the file says:

```console
$ sudo wg showconf wg0
```

If the peers differ, rerun the `syncconf` command from [Bring It Up](#bring-it-up). If a new
prefix has no route, restart the interface with `sudo systemctl restart wg-quick@wg0`.

## Quick Reference

Read-only commands come first. Commands marked `!` change live state.

| Command | Purpose |
| --- | --- |
| `wg --version` | Installed `wireguard-tools` version |
| `modinfo wireguard` | Kernel module available |
| `sudo wg show wg0` | Peers, endpoints, handshakes, transfer |
| `sudo wg show wg0 latest-handshakes` | Handshake timestamps only |
| `sudo wg show wg0 transfer` | Bytes received and sent per peer |
| `sudo wg show wg0 allowed-ips` | Prefixes each peer may use |
| `sudo wg show wg0 dump` | Everything, tab separated |
| `sudo wg showconf wg0` | Live configuration in file format |
| `ip route get <address>` | Interface the kernel uses for an address |
| `ping -M do -s 1472 -c 3 <endpoint>` | Underlay MTU probe for a 1500-byte path |
| `ping -M do -s 1252 -c 3 <overlay-address>` | 1280-byte overlay probe |
| `! sudo sh -c 'umask 077; wg genkey \| tee wg0.key \| wg pubkey > wg0.pub'` | New key pair |
| `! sudo wg-quick up wg0` | Bring the interface up |
| `! sudo wg-quick down wg0` | Tear the interface down |
| `! sudo bash -c 'wg syncconf wg0 <(wg-quick strip wg0)'` | Apply peer changes without a restart |
| `! sudo systemctl enable --now wg-quick@wg0` | Start now and at every boot |
| `! docker compose up -d` | Deploy with Compose instead of systemd |
| `docker compose exec wireguard wg show wg0 latest-handshakes` | Handshake timestamps from a Compose deployment |

| Setting | Default | Note |
| --- | --- | --- |
| `ListenPort` | Random | Set it on any node others dial |
| `PersistentKeepalive` | Off | 25 seconds on nodes behind NAT |
| `MTU` (wg-quick) | Route MTU minus 80 | 1420 on a 1500-byte underlay |
| `SaveConfig` (wg-quick) | Off | Leave off for managed files |
| Rekey after | 120 seconds | Fresh session keys while traffic flows |

## Sources

- [WireGuard home page](https://www.wireguard.com/): cryptokey routing, roaming and the
  overall design.
- [WireGuard protocol and cryptography](https://www.wireguard.com/protocol/): primitives,
  handshake, timestamp replay protection and the cookie mechanism.
- [WireGuard whitepaper](https://www.wireguard.com/papers/wireguard.pdf): timer constants
  (rekey after 120 seconds, reject after 180 seconds) and passive keepalive.
- [WireGuard quick start](https://www.wireguard.com/quickstart/): key generation and the
  25-second keepalive guidance.
- [WireGuard installation](https://www.wireguard.com/install/): packages per distribution.
- [`linuxserver/wireguard` image](https://docs.linuxserver.io/images/docker-wireguard/): the community image used in [Deploy WireGuard](#deploy-wireguard), its environment variables and generated peer configurations.
- [wg(8) manual page](https://git.zx2c4.com/wireguard-tools/about/src/man/wg.8): `wg`
  subcommands, configuration keys and defaults.
- [wg-quick(8) manual page](https://git.zx2c4.com/wireguard-tools/about/src/man/wg-quick.8):
  `Address`, `DNS`, `MTU`, `Table`, `SaveConfig`, hooks and `strip`.
- [wireguard-tools releases](https://git.zx2c4.com/wireguard-tools/refs/tags): the
  v1.0.20260223 release this manual targets.
- [RFC 6598](https://www.rfc-editor.org/rfc/rfc6598): the `100.64.0.0/10` shared address
  space used for overlays.

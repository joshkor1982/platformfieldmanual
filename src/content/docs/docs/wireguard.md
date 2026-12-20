---
title: "WireGuard Field Manual"
description: "Build and debug WireGuard tunnels by hand: keys, wg-quick, AllowedIPs, MTU and keepalive, a three-node mesh, and when to move to a coordinator such as Tailscale, Headscale, NetBird, Nebula or ZeroTier."
sidebar:
  label: "WireGuard"
  order: 28
---

Download the [WireGuard PDF](/field-manuals/wireguard.pdf) for offline use, the [EPUB](/field-manuals/epub/wireguard.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#wireguard-field-manual).

## About This Manual

This manual teaches you to build, run and debug WireGuard tunnels on Linux with the
userspace tools: key generation, the configuration file, `wg-quick`, and the `wg` commands
that show whether a tunnel works. It ends with a comparison of the mesh coordinators that
automate WireGuard for larger fleets. It does not cover the Windows, macOS or mobile apps,
and it leaves general routing, DNS and packet capture to
[the Networking manual](/docs/networking/), which you should read first if routes and NAT
(network address translation) are new to you. To build your first tunnel, go to
[Start Here](#start-here). If a tunnel already fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **wireguard-tools v1.0.20260223** (released 23 February 2026), which
provides the `wg` and `wg-quick` commands, and the in-kernel WireGuard module that Linux has
shipped since kernel 5.6. Commands and defaults were checked against the `wg(8)` and
`wg-quick(8)` manual pages, the protocol documentation and the whitepaper on 2026-12-12.
[Deploy WireGuard](#deploy-wireguard) pins the `linuxserver/wireguard:1.0.20260223-r0-ls133`
image, which bundles the same wireguard-tools release, for its Compose option.

## Purpose and Scope

WireGuard is a VPN (virtual private network) protocol. It carries IP packets between two
machines inside encrypted UDP datagrams. On Linux it runs in the kernel and appears as an
ordinary network interface, usually named `wg0`. Anything you route into `wg0` comes out,
decrypted, on the matching interface of the peer.

The rest of this manual depends on a few ideas:

- **A peer** is any other machine this interface talks to. The protocol has no client and no
  server; each side is a peer of the other.
- **Identity is a key pair.** Each interface has a Curve25519 private key and the public key
  derived from it. You tell each side the other's public key. There is no certificate
  authority, and there are no cipher suites to negotiate. The protocol fixes one set of
  algorithms: Curve25519 for key agreement, ChaCha20-Poly1305 for encryption and BLAKE2s for
  hashing.
- **The handshake** is a short exchange that proves both sides hold the right keys and
  creates fresh session keys. WireGuard repeats it about every two minutes while traffic
  flows.
- **The underlay** is the real network the encrypted UDP packets cross, such as the internet
  or a site LAN. **The overlay** is the private address space inside the tunnel.
- **WireGuard is silent.** It never answers a packet it cannot authenticate. A port scan
  sees nothing, and a misconfigured peer gets no error back. Because of this silence, you
  confirm every tunnel with the commands in [Confirm the Tunnel Works](#confirm-the-tunnel-works).

Example: a laptop at `100.64.20.2` and a server at `100.64.20.1` share a tunnel. The laptop
runs `ssh 100.64.20.1`. The kernel routes the packet into `wg0`. WireGuard encrypts it with
the session key for the server and sends it in UDP to the server's public address on port
51820. The server decrypts it, checks that the laptop is allowed to use source address
`100.64.20.2`, and delivers it to `sshd`. The figure follows that packet.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/wireguard-light.svg" alt="One packet from a laptop at overlay address 100.64.20.2 to a server at 100.64.20.1. 1: the laptop runs ssh 100.64.20.1, the kernel routes the packet into wg0, and WireGuard picks the peer whose AllowedIPs contains 100.64.20.1, using AllowedIPs as a routing table. 2: it encrypts the packet with the session key for that peer. 3: it sends the result in a UDP datagram across the underlay to the server's public address, 198.51.100.20, on port 51820. 4: the server's wg0 decrypts it with the session key for the laptop. 5: the server checks that the source address 100.64.20.2 falls inside the laptop's AllowedIPs, using AllowedIPs as an access list. 6: it delivers the packet to sshd. The underlay sees only UDP traffic to port 51820. An arriving packet that fails to decrypt or fails the source check is dropped, and the sender gets no reply." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/wireguard-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>AllowedIPs does two jobs. On the way out it picks which peer gets the packet; on the way in it decides whether the packet's source address is allowed.</figcaption>
</figure>

Placeholders appear in angle brackets. Underlay addresses use the documentation ranges
`192.0.2.0/24`, `198.51.100.0/24` and `203.0.113.0/24`. Overlay addresses use
`100.64.0.0/10`, the shared address space that RFC 6598 reserves for carrier-grade NAT
(CGNAT), the address translation an internet provider runs for many customers at once. Mesh
products use this range for overlays because it rarely collides with a site LAN.

## Start Here

You build one tunnel in five steps, always in this order: generate a key pair on each side,
write the configuration, bring the interface up, confirm a handshake, then prove that
traffic flows. Use this table to go to the step you are on.

| Where You Are | Go To |
| --- | --- |
| No `wg` command yet | [Install](#install) |
| Need a key pair | [Keys and Identity](#keys-and-identity) |
| Writing a configuration for the first time | [The Interface and Its Peers](#the-interface-and-its-peers) |
| Configuration written, interface not started | [Bring It Up](#bring-it-up) |
| `wg-quick up` prints an error | [`wg-quick up` Fails With an Error](#wg-quick-up-fails-with-an-error) |
| Interface up, not sure it works | [Confirm the Tunnel Works](#confirm-the-tunnel-works) |
| `latest handshake` is missing | [No Handshake](#no-handshake) |
| Handshake exists but no traffic passes | [Handshake Exists, No Traffic](#handshake-exists-no-traffic) |
| Building more than two nodes | [A Hand-Built Three-Node Mesh](#a-hand-built-three-node-mesh) |
| Deciding between plain WireGuard and a coordinator | [Choosing a Mesh Coordinator](#choosing-a-mesh-coordinator) |

## Install

Every current mainstream Linux distribution ships a kernel with the WireGuard module, so you
install only the userspace tools.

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

Confirm the kernel module is available. The command prints the module's metadata, or an
error if the module is missing:

```console
$ modinfo wireguard
```

On a kernel without the module, such as an old embedded build, `wg-quick` falls back to a
userspace implementation, but only if one is installed. It runs `wireguard-go` by default,
or the program named in the `WG_QUICK_USERSPACE_IMPLEMENTATION` environment variable, and
prints a warning that it uses the slower path. Install `wireguard-go` from your distribution
or the WireGuard project if you need it.

## Keys and Identity

Every interface needs its own key pair before it can talk to anything. The private key is a
credential. It never leaves the machine that generated it, and it never goes into a ticket, a
chat message or shell history.

Generate a private key and derive its public key in one action. The `umask 077` makes the key
file readable only by root:

```console
$ sudo sh -c 'umask 077; wg genkey | tee /etc/wireguard/wg0.key | wg pubkey > /etc/wireguard/wg0.pub'
```

Print the public key so you can give it to the peer:

```console
$ sudo cat /etc/wireguard/wg0.pub
```

When the `.pub` file is lost, or you need to know which public key a private key file
belongs to, derive the public key again. Only the public key reaches the screen:

```console
$ sudo cat /etc/wireguard/wg0.key | wg pubkey
```

A key is 44 characters of base64 ending in `=`. Copy the complete key. A key with an invalid
length or encoding is rejected with an error when the configuration loads. A validly encoded
key that belongs to the wrong peer loads without complaint and the handshake never completes.

A pre-shared key is an optional, per-peer secret that both sides hold. WireGuard mixes it
into the handshake as an extra layer of symmetric cryptography. The `wg(8)` page describes
this as post-quantum resistance: a future attacker who breaks Curve25519 still needs the
pre-shared key to read recorded traffic. Generate one:

```console
$ sudo sh -c 'umask 077; wg genpsk > /etc/wireguard/wg0.psk'
```

Add `PresharedKey = <contents of wg0.psk>` to the `[Peer]` block on both sides. The values
must be identical. Move the key to the peer over a channel you already trust, such as
[SSH](/docs/ssh/). For key storage and rotation in general, see
[the Secrets manual](/docs/secrets/).

## The Interface and Its Peers

With keys ready, you describe the interface and its peers in one file,
`/etc/wireguard/wg0.conf`. The file name without `.conf` becomes the interface name, so it
must be a valid interface name: 15 characters or fewer, using letters, digits and `_=+.-`.
The minimal shape:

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

`[Interface]` holds this machine's settings, and `[Peer]` holds one other machine. Add one
`[Peer]` block per peer. `ListenPort` is optional. Without it, the kernel picks a random
port each time the interface comes up, which is fine for a node that only dials out.
`wg-quick` reads `Address` and `MTU` itself and passes the remaining keys to `wg`.

Protect the file, because it holds the private key:

```console
$ sudo chmod 600 /etc/wireguard/wg0.conf
```

### AllowedIPs Does Two Jobs at Once

`AllowedIPs` is the setting people misread most. WireGuard calls the idea cryptokey routing,
and it works in both directions:

- **Outbound, it is a routing table.** A packet leaving `wg0` for `100.64.20.2` goes to the
  peer whose `AllowedIPs` contains that address, encrypted with that peer's keys.
- **Inbound, it is an access list.** A packet that arrives from a peer is delivered only if
  its source address falls inside that peer's `AllowedIPs`. WireGuard drops anything else.

`wg-quick` adds a third effect. When it brings the interface up, it installs a kernel route
for every `AllowedIPs` prefix, so the operating system sends that traffic into `wg0`.

Follow these rules:

- Give a peer one `/32` (or `/128` for IPv6) when it is a single machine.
- Give a peer a wider prefix only when it routes that whole range, such as a site gateway
  with a LAN behind it. That peer may then send packets with any source address in the
  range. A peer with `0.0.0.0/0` is trusted for every IPv4 source.
- Several peers may hold overlapping prefixes. The most specific match wins, as in a routing
  table. The same exact prefix cannot belong to two peers: assigning it to a second peer
  removes it from the first.

### Endpoint and Who Dials Whom

`Endpoint` is the underlay address and port where this node first sends packets for that
peer. WireGuard then updates it to the source address of the most recent authenticated
packet from the peer. This is how a laptop keeps its tunnel when it moves between networks.

This behavior decides which side needs an `Endpoint`. A node with a reachable, stable address
can leave `Endpoint` out of its block for a peer behind NAT. The peer behind NAT dials in,
and the reachable node learns the current address from that traffic. At least one side of
each pair needs an `Endpoint`. Without one, neither side knows where to send the first
packet.

### MTU

The MTU (maximum transmission unit) is the largest packet an interface sends without
fragmenting it. WireGuard wraps each packet in an outer IP header, a UDP header and 32 bytes
of its own, so it adds 60 bytes on an IPv4 underlay and 80 bytes on IPv6. When you leave
`MTU` unset, `wg-quick` takes the MTU of the route to the peer endpoints (or of the default
route) and subtracts 80. A 1500-byte Ethernet underlay gives a 1420-byte tunnel.

Set it yourself when the real underlay path is smaller than the local interface suggests.
This is common on PPPoE (PPP over Ethernet, which many DSL providers use), cellular and
satellite links, and on links that already run inside another tunnel. Set the value in the
`[Interface]` block:

```ini
[Interface]
MTU = 1380
```

To find the number, probe the underlay path to the peer's public address with the
do-not-fragment bit set. `ping` sends ICMP (Internet Control Message Protocol) packets. A
payload of 1472 bytes plus 28 bytes of ICMP and IPv4 headers fills a 1500-byte path:

```console
$ ping -M do -s 1472 -c 3 198.51.100.20
```

Lower `-s` until the ping passes. The largest passing payload plus 28 is the underlay path
MTU. Subtract 80 to get the tunnel MTU. For example, if 1432 is the largest passing payload,
the path MTU is 1460 and the tunnel MTU is 1380. (On macOS, use `-D` in place of `-M do`.)

Then check the overlay itself. A 1252-byte payload plus 28 bytes of headers makes a
1280-byte packet, the IPv6 minimum and a size every tunnel must carry:

```console
$ ping -M do -s 1252 -c 3 100.64.20.2
```

### PersistentKeepalive and NAT

A NAT device or stateful firewall keeps a mapping for each UDP flow: a table entry that says
which inside machine an arriving packet belongs to. It deletes the mapping after a period of
silence, often less than a minute. A node behind NAT that stops sending then becomes
unreachable from outside, because the far side's packets arrive for a mapping that no longer
exists.

`PersistentKeepalive` makes this node send an authenticated empty packet to the peer at a
fixed interval in seconds, which keeps the mapping open:

```ini
PersistentKeepalive = 25
```

It is off by default. The WireGuard documentation calls 25 seconds a sensible interval that
works with a wide variety of firewalls. Set it on the node behind NAT, in the `[Peer]` block
for the peer that must be able to reach it. A node with a public address does not need it,
and setting it everywhere only adds traffic on metered links.

### Settings That `wg-quick` Adds

`wg-quick` reads a few `[Interface]` keys that the kernel interface does not know about.
These are the ones you meet in real configurations:

| Key | What It Does |
| --- | --- |
| `Address` | Addresses assigned to the interface; may be repeated |
| `DNS` | Resolvers or search domains set through `resolvconf` while the tunnel is up |
| `MTU` | Overrides the automatic MTU |
| `Table` | Routing table for the `AllowedIPs` routes; `off` installs no routes |
| `PreUp`, `PostUp`, `PreDown`, `PostDown` | Shell commands run around bring-up and tear-down; `%i` expands to the interface name |
| `SaveConfig` | When `true`, rewrites the file from live state on shutdown, overwriting your edits |

Leave `SaveConfig` off for any file you manage by hand or with configuration management.
Otherwise `wg-quick down` replaces your changes without a warning.

A peer with `AllowedIPs = 0.0.0.0/0` makes the tunnel the default route for all traffic.
`wg-quick` handles that case with a firewall mark (a number the kernel attaches to the
encrypted packets) and policy routing rules, so the encrypted packets still leave by the
real gateway.

## Bring It Up

The configuration is written. Now you start the interface and make it start again after a
reboot.

Start the interface:

```console
$ sudo wg-quick up wg0
```

`wg-quick` prints each command it runs, prefixed with `[#]`, such as
`[#] ip link add dev wg0 type wireguard`. If it stops with a message instead, go to
[`wg-quick up` Fails With an Error](#wg-quick-up-fails-with-an-error).

Stop it:

```console
$ sudo wg-quick down wg0
```

For a permanent tunnel, let systemd own the interface instead. The `wg-quick@` unit runs the
same script at boot. If you started the interface by hand, bring it down first, because the
unit fails when `wg0` already exists.

Enable and start the unit:

```console
$ sudo systemctl enable --now wg-quick@wg0
```

For more on units and their logs, see [the Linux and systemd manual](/docs/linux_systemd/).

### Apply Peer Changes Without a Restart

A restart drops every session on the interface. To apply peer changes without that, remove
the `wg-quick` keys from the file with `wg-quick strip`, and let `wg syncconf` apply only
the differences. The command runs inside a root shell so that both halves can read the
protected file:

```console
$ sudo bash -c 'wg syncconf wg0 <(wg-quick strip wg0)'
```

`syncconf` changes keys, peers, endpoints and `AllowedIPs` inside WireGuard. It does not
change `Address`, `MTU`, `DNS` or the kernel routes that `wg-quick` installed. After you add
a peer with a prefix outside the interface's own subnet, add its route yourself or restart
the interface.

### Change One Peer by Hand

`wg set` changes the running interface directly, one peer at a time. It is the fastest way to
test a change while you debug, but the change lives only in the kernel: the next
`wg-quick down`, restart or reboot loads the file again. Write every change you keep into
`wg0.conf` as well.

Add a peer, or update one that exists, with its overlay address and its endpoint. The
address sits inside the interface's own subnet, so the subnet route that comes with the
interface's `Address` already covers it:

```console
$ sudo wg set wg0 peer <peer-public-key> allowed-ips 100.64.20.9/32 endpoint 203.0.113.40:51820
```

`allowed-ips` replaces a peer's whole list. To let the same peer also carry a LAN behind it,
add that prefix and keep the rest by putting `+` in front of it:

```console
$ sudo wg set wg0 peer <peer-public-key> allowed-ips +198.51.100.0/24
```

`wg set` changes only WireGuard's own table. A prefix outside the interface's subnet also
needs a kernel route into the tunnel, which `wg-quick` would add from the file:

```console
$ sudo ip route add 198.51.100.0/24 dev wg0
```

Turn on keepalives for a peer behind NAT, as described in
[PersistentKeepalive and NAT](#persistentkeepalive-and-nat):

```console
$ sudo wg set wg0 peer <peer-public-key> persistent-keepalive 25
```

:::caution
Removing a peer cuts its tunnel at once, including any session you use through it.
:::

Remove a peer from the running interface:

```console
$ sudo wg set wg0 peer <peer-public-key> remove
```

## Confirm the Tunnel Works

Because WireGuard is silent on failure, an interface that is up proves nothing. These
commands show what the kernel holds right now. Run them on both ends.

Read the whole interface: peers, endpoints, allowed IPs, transfer counters and the latest
handshake:

```console
$ sudo wg show wg0
```

Read only the handshake timestamps (Unix seconds, `0` for never):

```console
$ sudo wg show wg0 latest-handshakes
```

Judge the age of the handshake with two timers. While traffic or keepalives flow, the initiator
starts a new handshake once the session is 120 seconds old, and a session older than 180
seconds is refused. A healthy, busy peer therefore shows a handshake younger than about
three minutes. An idle peer with no keepalive shows an older handshake and is still fine;
the next packet triggers a new one.

Read per-peer byte counters. Both the received and sent counts must grow while you send
traffic:

```console
$ sudo wg show wg0 transfer
```

Read each peer's endpoint: the address and port configured for it, or the one its packets
last came from. `(none)` means this side has no endpoint for the peer and has not yet
received a valid packet from it, so it cannot send to that peer:

```console
$ sudo wg show wg0 endpoints
```

Watch the interface refresh every two seconds while you start traffic from the other end.
Press Ctrl+C to stop:

```console
$ sudo watch -n 2 wg show wg0
```

List every WireGuard interface on the host, when you do not know the name:

```console
$ sudo wg show interfaces
```

Confirm the interface's type and MTU. `-d` adds the detail line that names the link type
`wireguard`:

```console
$ ip -d link show wg0
```

Confirm that the host listens on the WireGuard port. The kernel module owns the socket, so
`ss` shows no process for it:

```console
$ ss -lun 'sport = :51820'
```

`wg show wg0 dump` and `wg showconf wg0` print the interface's private key and any preshared
keys. Keep their output out of tickets, chat and ordinary logs. For shared diagnostics, use the
public fields instead, such as `peers`, `endpoints` and `latest-handshakes`.

Dump the configuration and state as tab-separated fields for scripts:

```console
$ sudo wg show wg0 dump
```

Confirm which interface the kernel uses for an overlay address. The output must name
`dev wg0`:

```console
$ ip route get 100.64.20.2
```

Then prove the path end to end with real traffic, such as `ping` or the application's own
health check. A handshake proves the keys match. It says nothing about routes or firewalls.

## Deploy WireGuard

WireGuard is a kernel module plus the `wg` and `wg-quick` tools you already installed. There
is no server process to package, so deploying WireGuard means choosing how a host runs
`wg-quick`. [Bring It Up](#bring-it-up) covers the systemd path, which most hosts use.

This manual demonstrates host-level deployment and a Compose lab, and has no Helm chart or
Kubernetes manifest option. WireGuard can also run in a pod's network namespace or in a
privileged host-network deployment, but that needs its own Kubernetes design for
capabilities, routing and lifecycle. Larger fleets that need WireGuard between Kubernetes
nodes usually run it on the hosts through a coordinator, as described in
[Choosing a Mesh Coordinator](#choosing-a-mesh-coordinator).

### With Docker Compose

Compose fits a host where you already manage other services with Compose, or a disposable
lab node. The WireGuard project publishes no server container image. `linuxserver/wireguard`
is a maintained community image, not an official one. This example pins it to the build
that carries the same `wireguard-tools` release this manual covers:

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
      - SERVERURL=vpn.example.com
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
      test: ["CMD", "wg", "show", "wg0"]
      interval: 30s
      timeout: 3s
      retries: 3

volumes:
  wireguard_config:
```

`NET_ADMIN` is the same capability `wg-quick` needs outside a container. `SYS_MODULE`
and the `/lib/modules` mount let the container load the WireGuard and iptables kernel
modules when the host has not loaded them. The image marks both as optional, so you can
drop them on a host that already has the modules loaded, as [Install](#install) describes.
The health check names `wg0` because `wg show` with no interface exits successfully even
when no interface exists. It checks only that the interface is up; the handshake and traffic
checks below verify the tunnel end to end. The `PEERS` variable makes the image generate that
many peer configurations into the named volume on first start. Read them from there rather than writing `[Peer]` blocks by hand
inside the container.

Start the container:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Print the first generated peer configuration, which you copy to that peer as its
`/etc/wireguard/wg0.conf`:

```console
$ docker compose exec wireguard cat /config/peer1/peer1.conf
```

Check two image defaults in that file before you use it. `AllowedIPs = 0.0.0.0/0, ::/0`
sends all of the peer's traffic through the tunnel. To send only overlay traffic, set the
`ALLOWEDIPS` variable to the ranges you want, including the server's overlay address, and
recreate the container. The file also has a `DNS` line, which needs `resolvconf` on a Linux
peer, as [`wg-quick up` Fails With an Error](#wg-quick-up-fails-with-an-error) explains. The
image gives the server the overlay address `10.13.13.1` and the peers addresses from
`10.13.13.2` upward, unless you set `INTERNAL_SUBNET`.

Prove a tunnel from the container's own interface, the same way
[Confirm the Tunnel Works](#confirm-the-tunnel-works) does on a host:

```console
$ docker compose exec wireguard wg show wg0 latest-handshakes
```

Use this as a lab starting point. For a permanent deployment, prefer the systemd path in
[Bring It Up](#bring-it-up) unless you already run the host's other services through
Compose. Keep the generated peer configurations, and the private keys inside them, out of
any image, as [the Secrets manual](/docs/secrets/) describes. Read
[Restrict Outbound Traffic Without Losing the Tunnel](#restrict-outbound-traffic-without-losing-the-tunnel)
before you change the host's firewall around the container.

## A Hand-Built Three-Node Mesh

With one tunnel working, you can extend the pattern to a full mesh. Every node peers with
every other node, so the outage of one node does not cut the other two apart. This layout
assumes each node is reachable on UDP 51820.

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

Write the file on node-b:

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

Write the file on node-c:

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
keepalives matter only for nodes behind NAT. Remove them on a mesh where every node has a
public address.

On every node, protect the file with `sudo chmod 600 /etc/wireguard/wg0.conf`, as in
[The Interface and Its Peers](#the-interface-and-its-peers). Then bring the interface up
and enable it at boot, on every node:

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
`AllowedIPs` entry can pass a handshake while it blocks payload in one direction only.

Three nodes make three peer pairs. Ten nodes make 45, and every new node or key rotation
changes every other node's file. This growth is the reason the coordinators in
[Choosing a Mesh Coordinator](#choosing-a-mesh-coordinator) exist.

## Restrict Outbound Traffic Without Losing the Tunnel

Firewall changes on a tunnel node are the most common way to lock yourself out of it. A
typical case: you restrict outbound traffic to private address space only, apply the rules,
and the tunnel stops together with your session. The overlay lives in `100.64.0.0/10`,
which is not in the RFC 1918 private ranges (`10.0.0.0/8`, `172.16.0.0/12` and
`192.168.0.0/16`), and the underlay needs UDP to the peer endpoints (or to
a relay server, if you use a coordinator). Neither was on the allow list.

An outbound filter on a WireGuard node must allow, at minimum, loopback, established flows,
the overlay range and the WireGuard port. This `nftables` file shows the shape. It replaces
only its own `egress` table: the first two lines create the table if it is missing and then
delete it, so reloading the file never duplicates rules. It does not use `flush ruleset`,
which would also remove the host's input filtering, forwarding policy and NAT rules,
including rules that Docker or a coordinator added:

```text
table inet egress
delete table inet egress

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

A real host also needs DNS, time sync and package mirrors. Add them before you apply this
file. [The Linux Hardening manual](/docs/linux_hardening/) covers host firewalls in depth.

### Schedule an Automatic Revert First

Never apply a firewall change to a remote node without an automatic revert. First save the
rules that work now as the known-good file. The file must start with `flush ruleset`, so
that loading it replaces the live rules rather than adding to them:

```console
$ sudo sh -c '{ echo "flush ruleset"; nft list ruleset; } > /etc/nftables.known-good.conf'
```

Before you change anything, schedule the known-good ruleset to come back in five minutes:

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

If you lose access, wait five minutes, and the node restores the known-good rules itself.

## Failure Modes and Fixes

Only `wg-quick` prints error messages, and only when the interface fails to start. After the
interface is up, WireGuard reports nothing, so you find most failures by comparing what each
side holds. Run the commands on both ends. Start with the entry that matches what you see.

### `wg-quick up` Fails With an Error

Symptom: `sudo wg-quick up wg0` or `sudo systemctl start wg-quick@wg0` stops with a message
and no interface appears.

Read the message, then use this table:

| Message | Cause | Fix |
| --- | --- | --- |
| `` `wg0' already exists `` | The interface is already up, from a manual `wg-quick up` or from the systemd unit | Run `sudo wg-quick down wg0`, then start it the one way you intend to keep |
| `resolvconf: command not found` | The file has a `DNS` line, and the host has no `resolvconf` command | Install the package that provides `resolvconf` on your distribution, or remove the `DNS` line |
| An `ip link add` error, such as `Error: Unknown device type.` or `RTNETLINK answers: Operation not supported` | The running kernel has no WireGuard module, and no userspace implementation is installed | Run `modinfo wireguard`; boot a kernel 5.6 or newer, or install `wireguard-go` as in [Install](#install) |
| `[!] Missing WireGuard kernel module. Falling back to slow userspace implementation.` | A warning, not a failure: no module, so `wg-quick` uses `wireguard-go` | Accept the slower path, or boot a kernel that has the module |
| `The config file must be a valid interface name, followed by .conf` | The file name is longer than 15 characters or contains other characters | Rename the file, as described in [The Interface and Its Peers](#the-interface-and-its-peers) |

When the unit fails, read its log for the exact message:

```console
$ sudo journalctl -u wg-quick@wg0 -n 50
```

### No Handshake

Symptom: `sudo wg show wg0 latest-handshakes` prints `0` for a peer, minutes after the
interface came up.

Likely causes, most common first: a wrong public key on one side, inbound UDP blocked by a
firewall or cloud security group, an `Endpoint` that points at the wrong address or port, or
neither side having an `Endpoint` for the other.

Print the public keys this interface expects for its peers:

```console
$ sudo wg show wg0 peers
```

On each peer, print the public key of its own interface, and compare it with the list
above:

```console
$ sudo wg show wg0 public-key
```

Confirm the far side's interface listens on the expected port:

```console
$ sudo wg show wg0 listen-port
```

Watch for handshake packets that arrive on the far side while you send traffic from the
near side. If no packets arrive, check the endpoint and the underlay path. If packets arrive
and get no reply, check the receiving interface and UDP port, the host firewall's counters
and the keys: `tcpdump` sees packets before the host firewall does, so a capture alone does
not prove that WireGuard received them. If the far side sends replies that never reach the
initiator, check the return path:

```console
$ sudo tcpdump -ni any udp port 51820
```

Fix the cause you found. Copy the correct public key into the `[Peer]` block, allow inbound
UDP on the listening port in the host firewall and any cloud security group, or correct the
`Endpoint`. Then apply the file as in
[Apply Peer Changes Without a Restart](#apply-peer-changes-without-a-restart).

A less common cause: each peer remembers the newest handshake timestamp it accepted from the
other and rejects anything older. A device without a battery-backed clock that boots with a
date in the past sends timestamps that look like replays. The far side ignores them until
the device's clock is correct. Check the clock on appliances that start without network time:

```console
$ timedatectl status
```

### Handshake Exists, No Traffic

Symptom: `wg show` reports a recent handshake, but `ping` or the application fails.

Likely causes, most common first: a missing route on the sending side, a source address
outside the far side's `AllowedIPs` for your peer, a host firewall that drops traffic on
`wg0`, or, for traffic to a LAN behind a gateway, forwarding that is off or a missing return
route.

Confirm that the kernel routes the destination into the WireGuard interface. The output must
name `dev wg0`:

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

On a node that forwards traffic for a LAN behind it, confirm IP forwarding is on. The output
must be `net.ipv4.ip_forward = 1`:

```console
$ sysctl net.ipv4.ip_forward
```

Fix the cause you found: add the missing prefix to `AllowedIPs` (and restart the interface
if the route is also missing), allow traffic on `wg0` in the host firewall, or turn on
forwarding and add a route on the LAN back to the overlay range. [The Networking
manual](/docs/networking/) covers routes and forwarding.

### Traffic Works, Then Stops After Being Idle

Symptom: a tunnel to a peer behind NAT works right after `wg-quick up`. It stops after a
quiet period and recovers only when the side behind NAT sends again.

The NAT mapping expired. Confirm `PersistentKeepalive` is set on the node behind NAT:

```console
$ sudo wg show wg0 persistent-keepalive
```

If the value is `off`, add `PersistentKeepalive = 25` to the `[Peer]` block on the node
behind NAT and apply it as in
[Apply Peer Changes Without a Restart](#apply-peer-changes-without-a-restart). If it
already shows 25 and the problem continues, the NAT or a firewall in the path has a short
UDP timeout. Lower the interval, and check whether a firewall in the path drops the
keepalives.

### Large Transfers Hang, Small Ones Work

Symptom: `ping` and an SSH login work, but a large file copy, a TLS handshake with a large
certificate chain, or a bulk API call stalls.

The cause is almost always the MTU. Large packets exceed what the underlay carries, and a
firewall filters the ICMP messages that would report it. Measure the underlay path as in
[MTU](#mtu), subtract 80, and set `MTU` in the `[Interface]` block to the result. Restart
the interface, because `syncconf` does not apply `MTU`:

```console
$ sudo systemctl restart wg-quick@wg0
```

### A Configuration Change Does Not Take Effect

Symptom: after you edit the file, a removed peer still connects, or a new peer's subnet is
unreachable.

Editing the file changes nothing until you apply it. `wg syncconf` updates peers and keys
but not routes, and `SaveConfig = true` can overwrite your edit on the next shutdown.
Compare what the kernel holds with what the file says. The output includes the private key, so
do not paste it anywhere shared:

```console
$ sudo wg showconf wg0
```

If the peers differ, rerun the command in
[Apply Peer Changes Without a Restart](#apply-peer-changes-without-a-restart). If a new
prefix has no route, restart the interface with `sudo systemctl restart wg-quick@wg0`.

### None of These Fit: Read the Module's Debug Messages

The kernel module logs nothing by default, which is why a silent failure stays silent. On a
kernel built with dynamic debug support, you can turn on its messages: handshake initiations
sent and received, invalid packets, and keys that do not match. The switch lives in debugfs,
which root can reach. Turn the messages on:

```console
$ echo 'module wireguard +p' | sudo tee /sys/kernel/debug/dynamic_debug/control
```

Follow them in the kernel log while the other side tries to connect. Press Ctrl+C to stop:

```console
$ sudo dmesg -w | grep wireguard
```

The messages are verbose on a busy host. Turn them off when you are done:

```console
$ echo 'module wireguard -p' | sudo tee /sys/kernel/debug/dynamic_debug/control
```

## Choosing a Mesh Coordinator

When you pass about a dozen nodes, or sooner when membership changes often, editing peers by
hand takes too long and causes mistakes. A coordinator is a control service that
distributes keys and peer lists, helps nodes find each other through NAT, and enforces
access policy. Most coordinators keep WireGuard as the data plane (the part that carries
packets) and automate everything else in this manual.

### NAT Traversal and Relays, in Plain Terms

Plain WireGuard needs at least one side of each pair to have an address the other can
reach. Two nodes behind NAT cannot dial each other, because neither has such an address.
Coordinators solve this with three methods, tried in order:

1. **Direct**, when either side has a reachable address and port. Plain WireGuard handles
   this case on its own.
2. **UDP hole punching.** A third party tells both sides the public address and port it saw
   for the other. Both send at the same time. Each NAT sees outbound traffic and opens a
   mapping that lets the other side's packets in. This works through most home NATs and many
   enterprise NATs.
3. **Relay**, when hole punching fails. Traffic passes through a relay server and stays
   encrypted end to end, at the cost of extra latency and relay bandwidth. Hole punching
   can fail behind symmetric NAT (a NAT that picks a new outside port for each destination,
   so the address the third party saw is useless to the peer), with strict filtering, without
   hairpin support where both peers sit behind the same NAT, and where UDP is blocked.
   Carrier-grade NAT can add these constraints, but it does not guarantee failure.

Cellular and satellite links commonly sit behind carrier-grade NAT. Test direct connectivity
from each such site, and keep relays available as a normal path, not a rare fallback. [The Networking
manual](/docs/networking/#detecting-carrier-grade-nat) shows how to detect carrier-grade
NAT.

### Compare the Coordinators

Latest releases as of 9 December 2026: Tailscale 1.106.4, Headscale 0.29.8, NetBird 0.85.0,
Nebula 1.12.0, ZeroTier 1.16.2.

| | Tailscale | Headscale | NetBird | Nebula | ZeroTier |
| --- | --- | --- | --- | --- | --- |
| Data plane | WireGuard | WireGuard, through Tailscale clients | WireGuard | Own protocol built on the Noise framework | Own protocol, virtual layer 2 |
| Control plane | Tailscale's hosted service | Self-hosted, open-source implementation of the Tailscale control server | Hosted service, or self-hosted open source | Your own certificate authority plus lighthouse nodes | Hosted service, or a self-hosted controller |
| Needs the control plane for | New devices, key and policy changes | Same as Tailscale | New devices, key and policy changes | Discovery of peers whose address is unknown; certificates verify locally | New peers and configuration changes |
| Relay when direct fails | DERP relay servers | Tailscale's DERP servers or your own | NetBird relay service | Other Nebula nodes configured as relays | ZeroTier root servers |
| Access policy | Policy file with groups and tags | Policy file in the Tailscale format | Groups and policies in a dashboard or API | Groups inside certificates, firewall rules in each node's config | Flow rules |

Terms in the table:

- **Noise framework**: a published set of building blocks for key-exchange handshakes.
  WireGuard's own handshake is also built from it.
- **Virtual layer 2**: the overlay behaves like one Ethernet segment, so broadcast and
  non-IP traffic cross it, not only routed IP packets.
- **Lighthouse**: a Nebula node with a known address that tells other nodes where their
  peers are.
- **DERP** (Designated Encrypted Relay for Packets): Tailscale's relay servers, which
  forward traffic that cannot travel directly.
- **Flow rules**: ZeroTier's per-network rules that allow or drop traffic between members.

### Pick One

Match your situation to a choice:

- A connected team that accepts a hosted service: Tailscale.
- The Tailscale client on your own infrastructure: Headscale.
- A self-hosted coordinator with a dashboard and API for groups, policies and routed
  networks, if you can run its services: [NetBird](/docs/netbird/).
- A site that must keep working when its coordinator is unreachable for days: Nebula, with a
  lighthouse at each site.
- Fewer than a dozen fixed nodes, and an operator who already distributes configuration
  files: plain WireGuard, as in [A Hand-Built Three-Node Mesh](#a-hand-built-three-node-mesh).
- Layer 2 across sites: ZeroTier.

:::caution[Never let the only path to a site depend on a hosted coordinator]
For a site that can lose its uplink for days, pick a design where every node there can still
reach the nodes it needs with the coordinator gone. A self-hosted coordinator inside the
site, or a static WireGuard mesh kept as a fallback, both meet this need. A hosted-only
coordinator does not. Test the outage before you depend on it.
:::

## Quick Reference

These commands read state and change nothing:

| Command | Purpose |
| --- | --- |
| `wg --version` | Installed `wireguard-tools` version |
| `modinfo wireguard` | Kernel module available |
| `sudo wg show wg0` | Peers, endpoints, handshakes, transfer |
| `sudo wg show wg0 latest-handshakes` | Handshake timestamps only (`0` means never) |
| `sudo wg show wg0 transfer` | Bytes received and sent per peer |
| `sudo wg show wg0 peers` | Public keys this interface expects |
| `sudo wg show wg0 public-key` | This interface's own public key |
| `sudo wg show wg0 allowed-ips` | Prefixes each peer may use |
| `sudo wg show wg0 persistent-keepalive` | Keepalive interval per peer |
| `sudo wg show wg0 endpoints` | Address and port of each peer, `(none)` if unknown |
| `sudo wg show interfaces` | Names of every WireGuard interface |
| `sudo cat /etc/wireguard/wg0.key \| wg pubkey` | Public key that belongs to a private key file |
| `ip -d link show wg0` | Interface type and MTU |
| `ss -lun 'sport = :51820'` | Whether the host listens on the WireGuard port |
| `sudo wg show wg0 dump` | Everything, tab separated; includes the private and preshared keys |
| `sudo wg showconf wg0` | Live configuration in file format; includes the private and preshared keys |
| `ip route get <address>` | Interface the kernel uses for an address |
| `sudo tcpdump -ni any udp port 51820` | Watch handshake and tunnel packets on the underlay |
| `ping -M do -s 1472 -c 3 <endpoint>` | Underlay MTU probe for a 1500-byte path |
| `ping -M do -s 1252 -c 3 <overlay-address>` | 1280-byte overlay probe |
| `sudo journalctl -u wg-quick@wg0 -n 50` | Recent log of the systemd unit |
| `docker compose exec wireguard cat /config/peer1/peer1.conf` | First peer configuration generated by the Compose image |
| `docker compose exec wireguard wg show wg0 latest-handshakes` | Handshake timestamps from a Compose deployment |

These commands change live state:

| Command | Purpose |
| --- | --- |
| `sudo sh -c 'umask 077; wg genkey \| tee /etc/wireguard/wg0.key \| wg pubkey > /etc/wireguard/wg0.pub'` | New key pair |
| `sudo wg-quick up wg0` | Bring the interface up |
| `sudo wg-quick down wg0` | Tear the interface down |
| `sudo bash -c 'wg syncconf wg0 <(wg-quick strip wg0)'` | Apply peer changes without a restart |
| `sudo systemctl enable --now wg-quick@wg0` | Start now and at every boot |
| `sudo systemctl restart wg-quick@wg0` | Restart to apply `Address`, `MTU` or route changes |
| `sudo wg set wg0 peer <key> allowed-ips <prefix> endpoint <host>:<port>` | Add or change one peer until the next restart |
| `sudo wg set wg0 peer <key> allowed-ips +<prefix>` | Add one prefix to a peer's list |
| `sudo wg set wg0 peer <key> remove` | Remove one peer until the next restart |
| `echo 'module wireguard +p' \| sudo tee /sys/kernel/debug/dynamic_debug/control` | Turn on the module's debug messages |
| `sudo sh -c '{ echo "flush ruleset"; nft list ruleset; } > /etc/nftables.known-good.conf'` | Save the current firewall rules as the known-good file |
| `sudo systemd-run --on-active=5min --unit=fw-revert /usr/sbin/nft -f /etc/nftables.known-good.conf` | Schedule a firewall revert before a change |
| `sudo systemctl stop fw-revert.timer` | Cancel the scheduled revert |
| `docker compose up -d` | Deploy with Compose instead of systemd |

Settings and timers:

| Setting | Default | Note |
| --- | --- | --- |
| `ListenPort` | Random | Set it on any node others dial |
| `PersistentKeepalive` | Off | 25 seconds on nodes behind NAT |
| `MTU` (wg-quick) | Route MTU minus 80 | 1420 on a 1500-byte underlay |
| `SaveConfig` (wg-quick) | Off | Leave off for managed files |
| Rekey after | 120 seconds | Fixed by the protocol; fresh session keys while traffic flows |
| Reject after | 180 seconds | Fixed by the protocol; a session older than this is refused |

## Sources

- [WireGuard home page](https://www.wireguard.com/): cryptokey routing, roaming and the
  overall design.
- [WireGuard protocol and cryptography](https://www.wireguard.com/protocol/): primitives,
  handshake, timestamp replay protection and the cookie mechanism.
- [WireGuard whitepaper](https://www.wireguard.com/papers/wireguard.pdf): timer constants
  (rekey after 120 seconds, reject after 180 seconds) and passive keepalive.
- [WireGuard quick start](https://www.wireguard.com/quickstart/): key generation, the
  25-second keepalive guidance and dynamic debug messages for the kernel module.
- [WireGuard installation](https://www.wireguard.com/install/): packages per distribution.
- [`linuxserver/wireguard` image](https://docs.linuxserver.io/images/docker-wireguard/): the community image used in [Deploy WireGuard](#deploy-wireguard), its environment variables and generated peer configurations.
- [wg(8) manual page](https://git.zx2c4.com/wireguard-tools/about/src/man/wg.8): `wg`
  subcommands, configuration keys and defaults, and `wg set` with `remove` and `+` prefixes.
- [wg-quick(8) manual page](https://git.zx2c4.com/wireguard-tools/about/src/man/wg-quick.8):
  `Address`, `DNS`, `MTU`, `Table`, `SaveConfig`, hooks and `strip`.
- [wg-quick source](https://git.zx2c4.com/wireguard-tools/tree/src/wg-quick/linux.bash):
  interface name rule, userspace fallback and the error messages `wg-quick up` prints.
- [wireguard-tools releases](https://git.zx2c4.com/wireguard-tools/refs/tags): the
  v1.0.20260223 release this manual targets.
- [RFC 6598](https://www.rfc-editor.org/rfc/rfc6598): the `100.64.0.0/10` shared address
  space used for overlays.

---
title: Building a Mesh
description: "Overlay networking for fleets: hub-and-spoke or mesh, NAT traversal and relays, address and MTU choices, a hand-built WireGuard mesh, control planes compared, and how not to lock yourself out."
sidebar:
  order: 2
  badge: { text: 'solid', variant: 'success' }
---

A fleet spread across sites, carriers, and NATs needs one flat, encrypted address space where
every node can reach every node it is allowed to. That overlay becomes the management plane,
the data plane, and the only way back into a box three time zones away. Build it as if your
access depends on it, because it does.

Versions current as of late 2026: Tailscale 1.104, Headscale 0.29, NetBird 0.81, Nebula 1.11,
ZeroTier 1.16, Yggdrasil 0.5.

## Hub-and-spoke or mesh

| | Hub-and-spoke | Full mesh |
|---|---|---|
| Paths | Every flow through the hub | Direct node to node |
| Config | Edges know one peer | Every node knows every peer (n squared pairs) |
| Failure | Hub down, fleet partitioned | Any pair works independently |
| Latency | Two hops, via the hub's location | One hop |
| NAT | Only the hub needs to be reachable | Needs NAT traversal or a relay for NAT-to-NAT pairs |
| Fits | Small fleets, central data flows, a manual build | Site-to-site traffic, larger fleets, a control plane |

Start hub-and-spoke when you build by hand (the
[WireGuard tutorial](/tutorials/wireguard-mesh/) does exactly that) and move to a mesh with a
control plane when n grows past what you want to edit by hand, roughly a dozen nodes.

## NAT traversal and relays

Two nodes behind NAT cannot simply dial each other. Overlays solve it in layers:

1. **Direct**, if either side has a reachable address and port.
2. **UDP hole punching**: a coordinator tells both sides each other's observed public
   address and port, both send at once, and the NATs open matching mappings. Works through most
   home and many enterprise NATs.
3. **Relay** when hole punching fails (symmetric NAT, carrier-grade NAT, strict firewalls,
   UDP blocked): traffic goes through a relay server, still end-to-end encrypted. Tailscale's
   DERP, NetBird's relay, Nebula's relay nodes.

Cellular and satellite links are commonly behind carrier-grade NAT, so plan for relays as a
normal path, not a fallback. Put at least one relay where your fleet can always reach it, and
know which pairs are relayed: a relayed path has the relay's latency, bandwidth, and failure
domain. Every overlay lets you see it (`tailscale status`, `netbird status -d`).

## Addressing: 100.64.0.0/10

The shared address space (RFC 6598, carrier-grade NAT) is the conventional overlay range.
Tailscale, Headscale, and NetBird use it by default. It is unlikely to collide with site LANs
(which live in RFC 1918 space), and it makes overlay traffic obvious in a packet capture.

Two consequences. Firewalls written as "RFC 1918 only" will drop it (see the lockout section
below). And on a carrier-grade NAT link, the carrier may also use 100.64.0.0/10 on the
underlay; pick an overlay subnet within it that does not overlap the carrier's addresses you
actually see.

## MTU

WireGuard adds 60 bytes of overhead on IPv4 and 80 on IPv6. `wg-quick` defaults to 1420 on a
1500-byte underlay. Tailscale and NetBird default to 1280, the IPv6 minimum, which survives
almost any underlay. The underlays that bite are PPPoE, cellular, satellite, and anything
already tunneled: an overlay MTU too large for the real path produces a link where ping and
SSH work and large transfers hang.

Set 1280 when the fleet crosses links you do not control. Clamp TCP MSS when you stack
tunnels. Test with a large, do-not-fragment ping across the overlay:

```sh
ping -M do -s 1252 -c 3 100.64.20.2
```

1252 bytes of payload plus 28 bytes of headers is a 1280-byte packet. If it fails and smaller
sizes pass, your MTU is too high for the path.

## A hand-built three-node WireGuard mesh

Three nodes, each reachable on UDP 51820, every node peered with the other two. Underlay
addresses are documentation ranges; keys are placeholders. Generate a keypair on each node:

```sh
umask 077 && wg genkey | tee /etc/wireguard/wg0.key | wg pubkey > /etc/wireguard/wg0.pub
```

| Node | Underlay endpoint | Overlay address |
|---|---|---|
| node-a | 192.0.2.10:51820 | 100.64.20.1 |
| node-b | 198.51.100.20:51820 | 100.64.20.2 |
| node-c | 203.0.113.30:51820 | 100.64.20.3 |

`/etc/wireguard/wg0.conf` on node-a:

```ini
[Interface]
Address = 100.64.20.1/24
ListenPort = 51820
MTU = 1380
PrivateKey = <node-a-private-key>

[Peer]
# node-b
PublicKey = <node-b-public-key>
Endpoint = 198.51.100.20:51820
AllowedIPs = 100.64.20.2/32
PersistentKeepalive = 25

[Peer]
# node-c
PublicKey = <node-c-public-key>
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
PrivateKey = <node-b-private-key>

[Peer]
# node-a
PublicKey = <node-a-public-key>
Endpoint = 192.0.2.10:51820
AllowedIPs = 100.64.20.1/32
PersistentKeepalive = 25

[Peer]
# node-c
PublicKey = <node-c-public-key>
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
PrivateKey = <node-c-private-key>

[Peer]
# node-a
PublicKey = <node-a-public-key>
Endpoint = 192.0.2.10:51820
AllowedIPs = 100.64.20.1/32
PersistentKeepalive = 25

[Peer]
# node-b
PublicKey = <node-b-public-key>
Endpoint = 198.51.100.20:51820
AllowedIPs = 100.64.20.2/32
PersistentKeepalive = 25
```

Each peer gets exactly one /32 in `AllowedIPs`, which is both its route and its source filter.
`PersistentKeepalive` keeps NAT mappings open if any node sits behind one. Bring it up and
enable it at boot on every node:

```sh
sudo systemctl enable --now wg-quick@wg0
```

Verify that every peer has a recent handshake:

```sh
sudo wg show wg0 latest-handshakes
```

Three nodes means three pairs. Ten nodes means 45, and every key rotation touches every
config. That arithmetic is why control planes exist.

## Control planes compared

| | Tailscale | Headscale | NetBird | Nebula | ZeroTier | WireGuard plus Ansible |
|---|---|---|---|---|---|---|
| Data plane | WireGuard | WireGuard (Tailscale clients) | WireGuard (kernel or userspace) | Own Noise-based protocol | Own protocol, virtual L2 | Kernel WireGuard |
| Control plane | Vendor SaaS | Self-hosted, open source | SaaS or self-hosted, open source | Your CA plus lighthouses | SaaS, or self-hosted controller | Your inventory and playbooks |
| NAT traversal | Excellent, DERP relays | Tailscale's, with your own DERP | Good, own relay | Good, relay nodes | Good, root servers | None: you place reachable hubs |
| Access policy | ACL policy file, tags | Same policy format | Groups and policies in UI or API | Groups in certificates, firewall in config | Flow rules | Host firewall you write |
| Air-gap fit | Poor (SaaS) | Good | Good when self-hosted | Excellent | Fair (self-host is extra work) | Excellent |
| Ops weight | Lowest | Low to medium | Medium (management, signal, relay) | Low to medium (PKI) | Low (SaaS) | Grows with n |

**Judgment.** Connected teams that can use SaaS: Tailscale. Same experience on your own
infrastructure: Headscale, or NetBird when you want a UI and API for groups and policies and
are willing to run three services. Disconnected or accredited estates that must survive the
coordinator: Nebula. Fewer than a dozen fixed nodes with an operator who already runs
Ansible: plain WireGuard. ZeroTier when you specifically need layer 2 across sites.

## Centralized or decentralized

The real question is what happens when the control plane is unreachable, which at a
disconnected site is a normal day.

| Class | Examples | Coordinator unreachable | Trust model | Days without uplink |
|---|---|---|---|---|
| Central coordinator | Tailscale, Headscale, NetBird, ZeroTier | Existing peers keep their cached map and tunnels. No joins, no policy changes, no key rotation, no new endpoints; NAT traversal for new pairs needs signaling or relays that may be on the far side. Expiring node keys eventually cut nodes. | The coordinator distributes keys and policy; compromise it and you own the mesh. | Works for pairs already connected on the local side; fragile for anything that changes. Disable key expiry on infrastructure nodes. |
| Lighthouse plus CA | Nebula | Lighthouses only help peers find each other. Peers with known addresses (`static_host_map`) keep connecting; certificates are verified locally against the CA. | Offline CA signs each host's certificate, binding IP and groups. No online authority. | Strong: a site with a local lighthouse is fully self-sufficient until certificates expire. |
| Fully decentralized | Static WireGuard, Yggdrasil, BATMAN-adv | Nothing to lose. | Static WireGuard: explicit per-peer keys. Yggdrasil: address derived from key, but any peer can route to you, so you need a host firewall. BATMAN-adv: layer 2 routing with no encryption of its own; run it under WireGuard or on an encrypted radio link. | Strongest: routing adapts locally. Changes need a config push or out-of-band work. |

**Judgment: for sites that lose their uplink for days, pick a design where every node can
reach every node it needs at that site with the coordinator gone.** In practice: Nebula with
a lighthouse at each site and a long-lived certificate policy; or a coordinator mesh plus a
static WireGuard (or BATMAN-adv over radio) underlay for the local site; or a coordinator
self-hosted inside the site. Never let the only path to a site depend on a SaaS coordinator.

## The egress-firewall lockout

The classic self-inflicted outage: you tighten outbound rules on an edge node to "RFC 1918
only," apply them over the mesh, and the mesh dies, taking your session with it. The overlay
lives in 100.64.0.0/10 and its underlay needs UDP to relays and peers; neither was on the
allow list. Variants include blocking the coordinator's TCP port, the relay's port, or DNS
for the coordinator's name.

An egress fence on a mesh node must allow, at minimum:

```text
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

Add your coordinator, relay, and DNS destinations explicitly.

### The dead-man's switch

Never apply network or firewall changes to a remote node without an automatic revert. Before
the change, schedule the known-good ruleset to be restored in five minutes:

```sh
sudo systemd-run --on-active=5min --unit=fw-revert nft -f /etc/nftables.known-good.conf
```

Apply the new ruleset:

```sh
sudo nft -f /etc/nftables.new.conf
```

From a **new** SSH session over the mesh (an established session can survive a rule that
blocks new ones), confirm you can still get in. Then cancel the revert:

```sh
sudo systemctl stop fw-revert.timer
```

If you lose access, wait five minutes and the box restores itself. The known-good file must
begin with `flush ruleset` so it replaces rather than appends. `iptables-apply` does the same
for iptables, and `nmstatectl apply` uses NetworkManager checkpoints to roll back interface
changes that fail verification. And keep a console or out-of-band path (BMC, serial, cellular modem, a
second overlay) for when the switch itself was misconfigured.

## See also

- [Mesh Field Notes](/field-notes/mesh/): the lessons, symptom by symptom
- [A WireGuard Mesh for a Small Fleet](/tutorials/wireguard-mesh/): the hub build
- [Networking Field Notes](/field-notes/networking/): MTU, MSS, and firewall lies
- [Edge & Air-Gapped Platforms](/manual/platform-engineering/edge-airgapped/)

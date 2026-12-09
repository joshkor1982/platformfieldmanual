---
title: "WireGuard Field Manual"
description: "Keys, wg-quick, AllowedIPs, and persistent keepalive; a hand-built three-node mesh; and a decision table across Tailscale, Headscale, NetBird, Nebula, and ZeroTier."
sidebar:
  label: "WireGuard"
  order: 51
---

## About This Manual

This manual covers the userspace tools you run at a shell: key generation, interface
configuration, `wg-quick`, and the runtime commands that tell you whether a tunnel is actually
working. It was written against **wireguard-tools 1.0.20260223** (the `wg` and `wg-quick`
commands), the current release as of 9 December 2026. The WireGuard protocol itself and its
in-kernel implementation have shipped in the mainline Linux kernel since 5.6 and have not
changed the on-the-wire format since; everything here is unchanged across kernel versions
back to that line. Every command was checked against the `wg(8)` and `wg-quick(8)` manual
pages on 9 December 2026.

Placeholders sit in angle brackets. Underlay addresses use the documentation ranges
`192.0.2.0/24`, `198.51.100.0/24`, and `203.0.113.0/24`. Overlay addresses use
`100.64.0.0/10`, the shared address space reserved for carrier-grade NAT (RFC 6598), which is
the conventional range for a WireGuard overlay because it rarely collides with a site LAN.

## What WireGuard Is

WireGuard is a layer 3 VPN protocol built on a small set of modern cryptographic primitives,
implemented as a kernel module (or a userspace equivalent) that presents as an ordinary
network interface. A WireGuard identity is a Curve25519 keypair; there is no certificate
authority, no negotiation handshake with cipher suite choices, and no configuration file
format beyond the one `wg-quick` reads.

## Start Here

Building one tunnel is five steps, always in this order: generate a keypair on each side,
write the interface config, bring the interface up, confirm a handshake happened, then prove
traffic actually flows. Skipping the handshake check is the single most common cause of "it
doesn't work" tickets that take an hour instead of a minute.

| You See | Go To |
| --- | --- |
| No `wg` command exists yet | [Install](#install) |
| Need a keypair | [Keys and Identity](#keys-and-identity) |
| Writing a config for the first time | [The Interface and Its Peers](#the-interface-and-its-peers) |
| `latest handshake` is empty or stale | [When It Breaks](#when-it-breaks), no handshake |
| Handshake exists but no traffic passes | [When It Breaks](#when-it-breaks), handshake but no traffic |
| Building more than two nodes | [A Hand-Built Three-Node Mesh](#a-hand-built-three-node-mesh) |
| Deciding between raw WireGuard and a coordinator | [The Mesh Overlay Landscape](#the-mesh-overlay-landscape) |

## Install

Print the installed version:

```console
$ wg --version
```

Print the kernel module's presence (a 0 exit means it is loaded or available):

```console
$ modprobe wireguard && echo loaded
```

On a distribution without an in-kernel module (older kernels, some embedded targets),
`wireguard-tools` falls back to a userspace implementation automatically; `wg-quick` picks
whichever backend is available and you do not configure this choice yourself.

## Keys and Identity

A WireGuard identity is its keypair. Treat the private key like the credential it is: it never
leaves the node it was generated on, and it is never pasted into a ticket, a chat message, or
shell history.

Generate a private key and derive its public key in one line, with tight permissions on the
private key file:

```console
$ umask 077 && wg genkey | tee /etc/wireguard/wg0.key | wg pubkey > /etc/wireguard/wg0.pub
```

Generate a pre-shared key for an extra symmetric layer against a future quantum break of the
Curve25519 handshake:

```console
$ wg genpsk > /etc/wireguard/wg0.psk
```

A pre-shared key is optional and per-peer. Add `PresharedKey = <contents of wg0.psk>` under a
`[Peer]` block when you use one; both sides need the identical value.

## The Interface and Its Peers

`/etc/wireguard/wg0.conf`, the minimal shape:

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

### AllowedIPs Does Two Jobs at Once

`AllowedIPs` is both the route (what traffic this interface sends into the tunnel for that
peer) and the filter (what source addresses this interface accepts from that peer). Misreading
it as only a route is the most common source of WireGuard confusion.

- Give a peer exactly one `/32` (or `/128` for IPv6) when it is a single endpoint, not a
  router for anything behind it.
- Give a peer a wider prefix only when it genuinely routes that whole range, and understand
  that WireGuard will also accept inbound packets claiming any source address inside that
  range from that peer; a peer with `0.0.0.0/0` is trusted for everything.
- A node can have several `[Peer]` blocks, each with its own `AllowedIPs`. Overlapping ranges
  across peers are resolved by longest prefix match, same as a routing table.

### Endpoint and Who Dials Whom

`Endpoint` is the address and port this node uses to reach that peer. A peer behind NAT with
no reachable address simply omits `Endpoint` in the config of whoever is supposed to dial it;
it can still receive, once the handshake and keepalive have opened a path.

### MTU

WireGuard adds 60 bytes of overhead on IPv4 and 80 on IPv6. `wg-quick` defaults to 1420 on a
1500-byte underlay and computes it automatically; set it explicitly only when the real path is
smaller, which PPPoE, cellular, satellite, and any already-tunneled underlay can be.

```ini
[Interface]
MTU = 1380
```

Test with a large, do-not-fragment ping across the overlay. 1252 bytes of payload plus 28
bytes of headers makes a 1280-byte packet, the IPv6 minimum and a safe size for almost any
underlay:

```console
$ ping -M do -s 1252 -c 3 100.64.20.2
```

If that fails and smaller sizes pass, the path's real MTU is below 1280 and something between
you and the peer is fragmenting or dropping.

### PersistentKeepalive and NAT

A NAT device forgets a UDP mapping after a period of silence, usually well under a minute.
Without a keepalive, a peer behind NAT goes silently unreachable from the far side the moment
traffic stops, and you only discover it the next time you need the tunnel.

```ini
PersistentKeepalive = 25
```

25 seconds is the documented, widely used value: short enough to beat almost any NAT's idle
timeout, infrequent enough not to matter on a metered link. Set it on the peer definition for
any node that sits behind NAT; a node with a stable public address reaching out to it does not
need its own copy, though setting it on both sides is harmless.

## Bring It Up

Start the interface:

```console
$ sudo wg-quick up wg0
```

Enable it at boot:

```console
$ sudo systemctl enable --now wg-quick@wg0
```

Stop it:

```console
$ sudo wg-quick down wg0
```

Reload a changed config without tearing down existing connections (strips the config to its
raw `wg set` form first, diffs it, and applies only the differences):

```console
$ sudo wg syncconf wg0 <(wg-quick strip wg0)
```

## Verify, Don't Assume

Read the interface's state: peers, endpoints, allowed IPs, and the clock that matters most,
`latest handshake`:

```console
$ sudo wg show wg0
```

Read just the handshake timestamps, the fastest proof a tunnel is alive:

```console
$ sudo wg show wg0 latest-handshakes
```

A peer with a handshake in the last two minutes is healthy. WireGuard re-handshakes roughly
every two minutes under traffic (every 120 seconds, per the protocol's rekey timer) and on any
new traffic after a quiet period, so a stale timestamp with recent traffic expected is a real
signal, not noise.

Read live transfer counters:

```console
$ sudo wg show wg0 transfer
```

Dump the whole configuration and state, machine-parseable:

```console
$ sudo wg show wg0 dump
```

Confirm the route the kernel actually uses for a destination:

```console
$ ip route get 100.64.20.2
```

## A Hand-Built Three-Node Mesh

Three nodes, each reachable on UDP 51820, every node peered with the other two. This is a
full mesh, not hub-and-spoke: there is no single node whose outage partitions the other two
from each other.

| Node | Underlay endpoint | Overlay address |
| --- | --- | --- |
| node-a | 192.0.2.10:51820 | 100.64.20.1 |
| node-b | 198.51.100.20:51820 | 100.64.20.2 |
| node-c | 203.0.113.30:51820 | 100.64.20.3 |

Generate a keypair on each node first, per [Keys and Identity](#keys-and-identity). Then
write `/etc/wireguard/wg0.conf` on node-a:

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

Each peer gets exactly one `/32`, which is both its route and its source filter. Bring it up
and enable it at boot on every node:

```console
$ sudo systemctl enable --now wg-quick@wg0
```

Verify every peer has a recent handshake, from any one node:

```console
$ sudo wg show wg0 latest-handshakes
```

Prove reachability both directions, not just one, since a one-way firewall rule or a wrong
`AllowedIPs` entry can pass a handshake while blocking payload traffic in only one direction:

```console
$ ping -c 3 100.64.20.2
```

Three nodes means three peer pairs. Ten nodes means 45, and every key rotation touches every
config on every node. That arithmetic, not a feature gap, is the actual reason control planes
like the ones in the next section exist.

## The Mesh Overlay Landscape

Once a fleet grows past what you want to hand-edit (roughly a dozen nodes, or sooner if
membership changes often), a coordinator automates key distribution, NAT traversal, and access
policy on top of the same WireGuard data plane. Versions current as of 9 December 2026:
Tailscale 1.106, Headscale 0.29.7, NetBird 0.83.1, Nebula 1.12.0, ZeroTier 1.16.2.

| | Tailscale | Headscale | NetBird | Nebula | ZeroTier |
| --- | --- | --- | --- | --- | --- |
| Data plane | WireGuard | WireGuard (Tailscale clients) | WireGuard | Own Noise-based protocol | Own protocol, virtual L2 |
| Control plane | Vendor SaaS | Self-hosted, open source, Tailscale-protocol-compatible | SaaS or self-hosted, open source | Your own CA plus lighthouse nodes | SaaS, or a self-hosted controller |
| Coordinator unreachable | Existing tunnels keep working; no new joins, policy changes, or key rotation | Same as Tailscale, since it speaks the same client protocol | Same pattern; existing peers keep their cached map | Lighthouses only help discovery; peers with a known address keep connecting, certificates verify locally | Existing connections persist; root servers needed for new peer discovery |
| NAT traversal | Excellent, DERP relays | Tailscale's, with your own DERP relay | Good, own relay infrastructure | Good, dedicated relay nodes | Good, root servers assist |
| Access policy | ACL policy file, tags | Same policy format as Tailscale | Groups and policies via UI or API | Groups embedded in certificates, firewall rules in config | Flow rules |
| Self-host / air-gap fit | Poor (SaaS only) | Good | Good when self-hosted | Excellent | Fair (self-hosting is extra work) |
| Ops weight | Lowest | Low to medium | Medium (management, signal, and relay services) | Low to medium (you run the PKI) | Low (SaaS) |

**Judgment.** A connected team willing to use SaaS: Tailscale. The same client experience on
your own infrastructure: Headscale, or NetBird when you also want a UI and API for groups and
policies and are willing to run several services for it. A site that must survive its
coordinator being unreachable for days: Nebula, with a lighthouse at each site and a
long-lived certificate policy. Fewer than a dozen fixed nodes with an operator who can already
script config distribution: plain WireGuard, as built above. Layer 2 across sites specifically:
ZeroTier.

:::caution[Never let the only path to a site depend on a SaaS coordinator]
For a site that loses its uplink for days, pick a design where every node at that site can
still reach every node it needs with the coordinator gone. A self-hosted coordinator inside
the site, or a static WireGuard underlay as a fallback, both satisfy this. A SaaS-only
coordinator does not.
:::

## NAT Traversal and Relays, in Plain Terms

Two nodes behind NAT cannot simply dial each other. Overlays, including a hand-built WireGuard
mesh with the right addressing, solve it in layers:

1. **Direct**, when either side has a reachable address and port.
2. **UDP hole punching**: a third party tells both sides each other's observed public address
   and port, both send at once, and the NAT devices open matching mappings. Works through most
   home and many enterprise NATs.
3. **Relay**, when hole punching fails (symmetric NAT, carrier-grade NAT, strict firewalls,
   blocked UDP): traffic goes through a relay server, still end-to-end encrypted.

Cellular and satellite links are commonly behind carrier-grade NAT, so plan for relays as a
normal path, not a rare fallback, when you move past raw WireGuard to a coordinator.

## The Egress-Firewall Lockout

The classic self-inflicted outage: you tighten outbound rules on a node to "private address
space only," apply them, and the tunnel dies, taking your session with it. The overlay lives
in `100.64.0.0/10`, which is not RFC 1918 space, and the underlay needs UDP to the peer's
endpoint or a relay; neither was on the allow list.

An egress fence on a WireGuard node must allow, at minimum:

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

### The Dead Man's Switch

Never apply a firewall change to a remote node without an automatic revert. Schedule the
known-good ruleset to come back in five minutes, before you touch anything:

```console
$ sudo systemd-run --on-active=5min --unit=fw-revert nft -f /etc/nftables.known-good.conf
```

Apply the new ruleset:

```console
$ sudo nft -f /etc/nftables.new.conf
```

From a new SSH session over the tunnel, not one already established, confirm access survives.
Then cancel the revert:

```console
$ sudo systemctl stop fw-revert.timer
```

If you lose access, wait five minutes and the box restores itself. The known-good file must
begin with `flush ruleset` so it replaces rather than appends.

## When It Breaks

### No Handshake

Symptom: `wg show wg0 latest-handshakes` prints a peer with no timestamp at all, even after
several minutes.

Confirm the public keys on both ends actually match what each side's config expects:

```console
$ wg show wg0 peers
```

Confirm the endpoint is reachable over plain UDP, independent of WireGuard, with a listener
you control on the far side or a path-only test:

```console
$ nc -u -vz <endpoint-address> 51820
```

Confirm the local interface is actually listening:

```console
$ sudo ss -ulpn | grep 51820
```

The usual causes: a pasted public key with a trailing newline or wrong case sensitivity to a
mismatch, a firewall dropping inbound UDP 51820, a NAT mapping that already expired because
`PersistentKeepalive` was missing, or the system clock being wrong enough to affect session
cookie validity (rare, but check `timedatectl status` before ruling it out on an appliance
that just booted without network time).

### Handshake Exists, No Traffic

Symptom: `wg show` reports a recent handshake and nonzero transfer counters, but `ping` or an
application still fails.

Confirm the kernel's route for the destination actually points into the WireGuard interface:

```console
$ ip route get <overlay-destination>
```

Confirm `AllowedIPs` on the far end's peer entry for you includes your own overlay address; a
peer silently drops payload packets whose source address falls outside what it has configured
for you, even after completing a handshake:

```console
$ sudo wg show wg0 allowed-ips
```

Check the host firewall is not filtering the tunnel interface itself, separately from the
egress rules on the underlay:

```console
$ sudo nft list ruleset | grep -A5 wg0
```

A handshake only proves the cryptographic session exists. It proves nothing about routing or
firewall policy on either end.

### Traffic Works, Then Stops After Being Idle

Symptom: a tunnel to a peer behind NAT works right after `wg-quick up`, then goes dead after a
period with no traffic, and recovers only when traffic resumes from the non-NAT side.

This is a NAT mapping expiring. Confirm `PersistentKeepalive` is set on the peer block for the
NAT-bound node:

```console
$ sudo wg show wg0 persistent-keepalive
```

If it already shows 25 and the problem persists, the NAT's idle timeout is unusually short;
lower the keepalive value, and confirm the keepalive packets are not themselves being dropped
by an intermediate firewall that only permits established flows for a shorter window than the
keepalive interval.

### Large Transfers Hang, Small Ones Work

Symptom: `ping` and SSH work fine; a large file transfer or a bulk API call stalls.

This is almost always MTU. Run the do-not-fragment ping test from
[MTU](#mtu) at decreasing sizes until one passes, then set `MTU` in the `[Interface]` block
to that payload size plus 28, rounded down for safety.

### Config Applies But the Old Peers Still Answer

Symptom: after editing a config and reapplying, a removed peer can still reach the node.

`wg-quick down` followed by `wg-quick up` fully reloads. A `wg syncconf` call against a file
that was not actually stripped correctly, or applied to the wrong interface name, leaves stale
peer entries. Confirm what is actually loaded, not what the file on disk says:

```console
$ sudo wg show wg0 peers
```

## Cheat Sheet

Read-only commands first. Commands marked `!` change live state.

| Command | Purpose |
| --- | --- |
| `wg --version` | Installed `wireguard-tools` version |
| `wg show wg0` | Full interface state: peers, endpoints, handshakes |
| `wg show wg0 latest-handshakes` | Just the handshake timestamps |
| `wg show wg0 transfer` | Bytes sent and received per peer |
| `wg show wg0 allowed-ips` | What each peer is permitted to send from |
| `wg show wg0 dump` | Everything, machine-parseable |
| `ip route get <address>` | Which interface the kernel would use |
| `sudo ss -ulpn \| grep 51820` | Confirm the local listener is up |
| `ping -M do -s 1252 -c 3 <address>` | 1280-byte do-not-fragment MTU probe |
| `! wg genkey \| tee wg0.key \| wg pubkey > wg0.pub` | Generate a new keypair |
| `! sudo wg-quick up wg0` | Bring the interface up |
| `! sudo wg-quick down wg0` | Tear the interface down |
| `! sudo wg syncconf wg0 <(wg-quick strip wg0)` | Apply config changes without a full reload |
| `! sudo systemctl enable --now wg-quick@wg0` | Bring up and persist across reboots |

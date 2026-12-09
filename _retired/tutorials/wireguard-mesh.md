---
title: A WireGuard Mesh for a Small Fleet
description: Build a flat, encrypted overlay connecting a handful of nodes across different networks, with a hub for the NAT-bound.
sidebar:
  order: 4
  badge: { text: 'solid', variant: 'success' }
---

A small fleet scattered across networks needs one flat, encrypted address space where every
node can reach every node, regardless of what NAT or firewall sits in front of it. WireGuard
gives you that with a keypair per node and a few lines of config, and it is boring in the
best sense: in-kernel, auditable, and still working when fancier overlays have a bad day.

This build connects three nodes: a hub with a reachable address, and two edge nodes behind
NAT. The overlay lives in 100.64.10.0/24 (carrier-grade NAT space, safe to use for an
overlay and unlikely to collide with site LANs).

| Node | Overlay address | Position |
|---|---|---|
| hub (hub.example.test) | 100.64.10.1 | Reachable on UDP 51820 |
| edge-01 | 100.64.10.11 | Behind NAT |
| edge-02 | 100.64.10.12 | Behind NAT |

## Prerequisites

- Three Linux machines with WireGuard available (`wg` and `wg-quick`; package `wireguard-tools`
  on most distributions).
- Root on all three.
- UDP port 51820 reachable on the hub from the edges. The edges need no inbound ports at all,
  which is the design's quiet strength.

## Step 1: Generate a keypair on every node

On each node, generate a private key and derive its public key, keeping the private key's
permissions tight:

```sh
umask 077 && wg genkey | tee /etc/wireguard/wg0.key | wg pubkey > /etc/wireguard/wg0.pub
```

Collect the three public keys; you will cross-reference them in the configs. Private keys
never leave their node. A WireGuard identity is its keypair, so treat the private key like
the credential it is.

## Step 2: Configure the hub

Create `/etc/wireguard/wg0.conf` on the hub:

```ini
[Interface]
Address = 100.64.10.1/24
ListenPort = 51820
PrivateKey = <hub private key>

[Peer]
# edge-01
PublicKey = <edge-01 public key>
AllowedIPs = 100.64.10.11/32

[Peer]
# edge-02
PublicKey = <edge-02 public key>
AllowedIPs = 100.64.10.12/32
```

`AllowedIPs` is doing two jobs at once, and misreading it causes most WireGuard confusion: it
is both the route (what goes into this tunnel) and the filter (what is accepted out of it).
On the hub, each edge is exactly one /32.

## Step 3: Configure the edges

Create `/etc/wireguard/wg0.conf` on `edge-01`:

```ini
[Interface]
Address = 100.64.10.11/24
PrivateKey = <edge-01 private key>

[Peer]
# hub
PublicKey = <hub public key>
Endpoint = hub.example.test:51820
AllowedIPs = 100.64.10.0/24
PersistentKeepalive = 25
```

Mirror it on `edge-02` with its own address and key. Two lines carry the NAT story:
`Endpoint` points at the hub because only the hub is reachable, and
`PersistentKeepalive = 25` sends a packet every 25 seconds so the NAT mapping stays open and
the hub can always reach back in. Without keepalive, an idle edge behind NAT goes silently
unreachable, which you will rediscover at the worst time.

## Step 4: Bring the mesh up

On each node, start the interface:

```sh
sudo wg-quick up wg0
```

Then make it a boot service:

```sh
sudo systemctl enable wg-quick@wg0
```

Verify on the hub that both peers have completed a handshake:

```sh
sudo wg show
```

Each peer should show a `latest handshake` a few seconds old and nonzero transfer counters. A
peer with no handshake has a key mismatch, a wrong endpoint, or a blocked UDP path; nothing
else is worth checking until a handshake exists.

## Step 5: Prove reachability, both directions

From `edge-01`, reach the hub over the overlay:

```sh
ping -c 3 100.64.10.1
```

From the hub, reach into the NAT-bound edge, which is the direction NAT normally forbids:

```sh
ping -c 3 100.64.10.11
```

Both must pass. Edge-to-edge traffic (100.64.10.11 to 100.64.10.12) also works, relayed
through the hub, because the edges route the whole /24 at it. For a three-node fleet that
relay hop is fine; see the closing notes for when it stops being fine.

## Step 6: Prove it survives a reboot

Reboot an edge and confirm the tunnel returns without a human:

```sh
sudo wg show
```

Run this on the hub after the edge returns; the handshake timestamp should refresh within the
keepalive interval. If you also run host firewalls, remember the lesson of
[Verify Firewall Changes With New Connections](/blog/verify-firewalls-with-new-connections/):
verify with new connections and a reboot, not with probes riding established flows. And if
you fence egress on these nodes, allow 100.64.0.0/10 explicitly, per the
[networking field note](/field-notes/networking/#an-egress-fence-must-allow-the-mesh-it-rides-on).

## What you now have

A flat, encrypted 100.64.10.0/24 overlay where every node reaches every node by a stable
address that does not change when the underlying networks do. SSH, monitoring, and deploys
now ride addresses you control. The config is three small text files, each node holds only
its own private key, and the whole thing is explainable on a whiteboard in one minute.

**Scaling note.** The hub is a relay and a single point of failure for edge-to-edge traffic.
When the fleet grows past a handful of nodes or needs edge-to-edge throughput, that is the
moment for a mesh coordinator layer that automates key distribution and NAT traversal with
direct paths where possible. The one-hub shape taught here remains the thing those systems
automate, which is why it is worth having built once by hand.

---
title: Mesh Field Notes
description: "Field lessons about overlay meshes, coordinators, relays, and the access paths that ride on them, each as symptom, cause, and fix."
sidebar:
  order: 5
  badge: { text: 'solid', variant: 'success' }
---

An overlay mesh is the road every other fix travels on. When it breaks, it usually takes your
way in with it, so these notes start with the rule that prevents the worst of them. The design
background is in [Building a Mesh](/manual/platform-engineering/building-a-mesh/).

### Keep a second way in before you touch network config

**Symptom.** A routine change to an interface, route, or firewall on a remote node, applied
over the mesh, and the session freezes. The node is fine. You cannot reach it.

**Cause.** The only access path rode on the thing you changed. There was no console, no
out-of-band link, and no automatic revert.

**Fix.** Before any network change, confirm a path that does not depend on it: BMC or serial
console, a cellular modem, a second overlay, or a person on site with a keyboard. Then schedule
a revert before you apply:

```sh
sudo systemd-run --on-active=5min --unit=net-revert nft -f /etc/nftables.known-good.conf
```

Cancel it only after a fresh session gets in.

### An egress fence that drops the mesh drops you

**Symptom.** You tighten outbound rules on an edge node, the apply succeeds, and the node goes
dark on the mesh a minute later, when the established session ages out.

**Cause.** The fence allowed the site's private ranges but not the overlay's 100.64.0.0/10,
the underlay UDP port to peers and relays, or the coordinator. The tunnel was outbound traffic
like any other.

**Fix.** Treat the mesh as platform traffic and allow it explicitly, with a comment saying why.
Apply every firewall change under a dead-man's switch that restores the known-good ruleset,
and test with a new connection, not the one you are typing in. The networking page has the
[short version](/field-notes/networking/#an-egress-fence-must-allow-the-mesh-it-rides-on).

### Coordinator healthy, one peer stuck connecting

**Symptom.** The coordinator dashboard is green, most peers are connected, and one peer shows
"connecting" or "idle" forever. Its own status says it is logged in.

**Cause.** Control and data planes are separate. The peer reached the coordinator over TCP, but
the peer-to-peer UDP path fails: a symmetric NAT, UDP blocked by an upstream firewall, or no
relay it can reach. Sometimes it is a clock far enough off to fail the handshake.

**Fix.** Read the peer's detailed status (`netbird status -d`, `tailscale status`,
`tailscale netcheck`) for the path type and the relay it is using. Check UDP egress and time
sync on the peer. A relay that every peer can reach turns this from an outage into latency.

### A green broker in front of a dead mesh leg

**Symptom.** The message broker at a relay box reports healthy, clients connect to it, and the
data never reaches the far side.

**Cause.** The relay box has two legs: the local network where clients connect, and a mesh leg
to the next hop. The broker's health check tests the first. The mesh leg was down, so the
broker accepted everything and forwarded nothing.

**Fix.** Health is end to end. Probe the far side from the relay box over the mesh, and alarm
on per-topic expected versus actual counts at the destination, not on the broker port being
open.

### Routes advertised, never installed

**Symptom.** A subnet route is configured in the control plane and shows as active, yet one
peer cannot reach that subnet. Other peers can.

**Cause.** The route never reached that peer, or reached it and was not installed: the peer is
outside the policy group the route is distributed to, it was started without accepting routes,
or a local route to an overlapping subnet wins.

**Fix.** Check on the peer, not in the dashboard. Look at the kernel's view:

```sh
ip route get 10.20.30.40
```

If it does not leave via the overlay interface, fix group membership, the client's route
acceptance setting, or the overlap. Overlapping site subnets need renumbering or NAT; no
overlay makes them go away.

### The broker name resolves nowhere when the mesh resolver is down

**Symptom.** Clients cannot reach the broker by name; the address works. It started when the
mesh client restarted or the coordinator became unreachable.

**Cause.** The broker's name came from the overlay's DNS. When the mesh resolver is gone, so
is the name, even though the overlay address still routes.

**Fix.** For infrastructure names that must resolve during an outage (brokers, coordinators,
relays), pin them in `/etc/hosts` from configuration management, and keep those entries in
version control. Accept the cost: an address change is now a config push.

### MTU black holes on the overlay

**Symptom.** Ping and SSH work across the mesh; file copies, image pulls, and TLS handshakes
with large certificate chains hang.

**Cause.** The overlay MTU is larger than the real path can carry after encapsulation, often
over cellular, satellite, PPPoE, or a tunnel inside a tunnel, and the ICMP that would signal
it is filtered.

**Fix.** Probe with a do-not-fragment ping sized to the overlay MTU, and drop the interface to
1280 if it fails. Clamp TCP MSS where tunnels stack.

```sh
ping -M do -s 1252 -c 3 100.64.20.2
```

### The listener still bound to the old LAN address

**Symptom.** After a node moves to a new site LAN or gets a new lease, a service on it is
unreachable from the mesh and the site, but `systemctl status` says active.

**Cause.** The service bound to a specific address at startup, the old one. It still listens
there, on an address the node no longer has, or on nothing at all.

**Fix.** Check what it actually bound:

```sh
ss -tlnp
```

Bind to the overlay address the service is meant for, or to all addresses with a host
firewall doing the filtering, and make the unit start after the interface it needs is up.

### A session cap full of dead sessions

**Symptom.** A central message router refuses every new client. Existing clients are fine. The
process is up, CPU is low, and the health check passes.

**Cause.** The router's session limit is full. Clients that crashed, roamed, or reconnected
without closing left sessions that had not yet expired, and each restart added another.

**Fix.** Count sessions, and alarm well below the cap. Shorten session leases or keepalive
timeouts so dead sessions expire in seconds, not minutes, and find the client that is
crash-looping. A restart of the router clears it, and also hides the evidence.

### A misspelled management URL hangs enrollment

**Symptom.** A new node's mesh client sits at "connecting" during enrollment, with no useful
error. The setup key is valid.

**Cause.** The management URL had a typo in the host, the wrong port, or the wrong scheme.
The client retries silently against something that does not answer, or answers TLS for a
different name.

**Fix.** Test the URL from the node before blaming the key:

```sh
curl -sv https://mgmt.example.test:443 -o /dev/null
```

Keep the URL in one place in configuration management, never typed by hand on the node.

### Self-healing agents are your last access path

**Symptom.** A node is off the mesh after a bad change, and an hour later it comes back on its
own.

**Cause.** A configuration agent on a timer (Ansible pull, Puppet, Salt, or a GitOps
reconciler) ran from its local or cached desired state and restored the mesh config.

**Fix.** Design for it on purpose. Keep the mesh config, the mesh client's service, and the
firewall allow rules under a local agent whose schedule does not depend on the mesh, and make
that agent fail safe: when it cannot reach its server, it reapplies the last known-good state.
Know the interval; it is your recovery time.

### A key expiry is a scheduled outage

**Symptom.** Several nodes enrolled the same week drop off the mesh on the same day, months
later, with nobody having changed anything.

**Cause.** Node keys or certificates expired on the coordinator's default schedule.

**Fix.** Disable expiry for infrastructure nodes where the control plane allows it, or put
expiry dates in monitoring with weeks of warning. Rotating keys at a disconnected site needs a
path that works without the link.

### Coordinator unreachable is not mesh down

**Symptom.** The coordinator is unreachable from a site; you assume the site's mesh is down and
start a recovery.

**Cause.** Coordinator meshes keep existing tunnels on cached state. Local peers often still
talk to each other; only changes and new pairings stop.

**Fix.** Test the data plane between local peers before acting. A premature restart of the mesh
client can discard the cached state that was keeping the site working.

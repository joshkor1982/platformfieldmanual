---
title: Networking
description: Field lessons about links, routes, firewalls, and meshes, and the specific ways each one lies to you.
sidebar:
  order: 2
  badge: { text: 'solid', variant: 'success' }
---

The network fails in layers, and every layer has a favorite lie. These notes are ordered
roughly from the cable upward.

### Jumbo frames silently break large transfers

**Symptom.** Ping works, SSH works, the API answers, and every large transfer hangs forever:
image pulls, file copies, anything with a big TCP payload. The link reports up at full speed.

**Cause.** MTU 9000 or 9216 on NICs whose path cannot actually carry it (seen on 25G
rack-server NICs). Small packets sail through, large segments vanish, and nothing logs.

**Fix.** When big transfers hang but the link looks up, drop to MTU 1500 before you debug
anything at L2 or in the CNI:

```sh
sudo ip link set dev eth0 mtu 1500
```

If the hang clears, you have your answer, and you can decide later whether jumbo frames are
worth re-earning path by path. The full story is in
[Ping Proves Less Than You Think](/blog/ping-proves-less-than-you-think/).

### A NIC that negotiates 10 Mbps is a cable, not a config

**Symptom.** A gigabit port comes up at 10 Mbps, with `rx_resource_errors` climbing. You
start reading bridge, VLAN, and driver docs.

**Cause.** Almost always physical: a damaged or marginal cable negotiating down to the only
rate it can carry. Seen repeatedly on single-board computers with onboard MACs.

**Fix.** Swap the cable first. It is a thirty-second test that beats an afternoon of L2
archaeology. Check the negotiated rate and error counters before and after:

```sh
ethtool eth0 | grep -i speed
```

### No route to a subnet is not an error, it is the default route

**Symptom.** A dual-homed box reaches the internet fine and gets 100 percent loss to a sensor
subnet on its second interface. Nothing refuses, nothing errors.

**Cause.** The second interface never got a gateway (exercise and range networks often do not
hand one out per segment), so traffic for the far subnet silently fell through to the wrong
interface's default route. The kernel does exactly what the table says.

**Fix.** Ask the kernel which way a packet will actually go:

```sh
ip route get 10.20.30.40
```

If it names the wrong interface, find the real gateway instead of guessing. Do not assume
`.1`: one range network kept its gateway at `.254`. An active sweep bound to the right
interface finds it:

```sh
nmap -sn 10.20.30.0/24 -e eth1
```

Identify the router by MAC vendor prefix, and trust ARP resolution over ping, because
gateways often filter ICMP.

### Total silence from a subnet is a far-side firewall

**Symptom.** After the route fix, the target subnet still gives zero response. No reply, no
RST, no ICMP unreachable. Just nothing.

**Cause.** That signature is a stateful firewall dropping an unrecognized source address.
A host that is down produces ARP failures or unreachables somewhere; a policy drop produces
silence.

**Fix.** Stop local diagnosis. Silence of that shape is a permit request to whoever owns the
far side, not a problem you can solve from your end. Write down the exact source address,
destination, and port you need, and ask.

### A firewall check that passes can still be wrong

**Symptom.** You apply a new ruleset, every check passes, and the first reboot strands the
box: half its peers never come back.

**Cause.** Established connections survive a ruleset change, so every probe you ran rode
tunnels built before the change. The new rules blocked the relay ports your mesh needs for
fresh connections, and nothing exercised a fresh connection until the reboot.

**Fix.** Verify with new connections to every dependency, read the actual relay and STUN
ports from your mesh client's status output instead of assuming 443, and always run a reboot
test before calling a firewall done. The full story is in
[Verify Firewall Changes With New Connections](/blog/verify-firewalls-with-new-connections/).

### A mesh outage looks like an application crash

**Symptom.** The consumer reports "the sensor died" or "the feed crashed." The producer is
fine.

**Cause.** When a pub/sub or multicast stream goes quiet, every consumer experiences it as
the application above it failing. The transport is invisible in the symptom.

**Fix.** Check the transport before you believe the application-level story: mesh
reachability, multicast group membership, relay health, and access policy, in that order.
Publish-side acknowledgment is not delivery; prove the subscriber received, not that the
publisher sent. See the decision essay
[Choose Boring Transports](/blog/choose-boring-transports/) for the design-time version of
this lesson.

### Tunnels inside tunnels need MSS clamping

**Symptom.** Interactive traffic over a bridged tunnel is fine, and large transfers stall.
The pattern looks like the jumbo-frames note, but at the overlay layer.

**Cause.** Each layer of encapsulation spends MTU. A bridged tunnel over a WireGuard mesh
leaves less room than the inner TCP sessions assume, and path MTU discovery often cannot see
through the stack.

**Fix.** Clamp TCP MSS on the tunnel interface so sessions negotiate segments that fit, and
set expectations: a recursive overlay is a maintenance link, not a data plane. Measure the
real throughput and latency once, write it down, and design to it.

### An egress fence must allow the mesh it rides on

**Symptom.** You tighten outbound rules on an edge node to RFC 1918 only, and the node drops
off the management mesh.

**Cause.** The mesh overlay uses the carrier-grade NAT range 100.64.0.0/10, which the tidy
new fence did not include. You cut your own tunnel.

**Fix.** Treat the mesh CIDR as part of the platform, not as unknown traffic. Egress fences
on edge nodes allow the RFC 1918 ranges you use, plus 100.64.0.0/10 when your overlay lives
there, and the rule file says why in a comment.

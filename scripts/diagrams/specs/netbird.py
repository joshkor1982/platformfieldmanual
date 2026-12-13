"""NetBird: the control plane coordinates, the peers carry the traffic."""
from pfmfig import Scene

ALT = (
    "A NetBird mesh as a site plan. A laptop at overlay address 100.64.0.10 sits on the left "
    "and a database server at 100.64.0.20 on the right. In front of them is the control plane: "
    "management and signal. Each peer dials out to management on TCP 443 for its keys, "
    "addresses, policy and network map, and to signal on TCP 443 to exchange connection offers. "
    "The laptop then reaches the database server through a direct WireGuard tunnel over UDP "
    "that passes through no central service. Behind them sits the relay with its STUN service. "
    "Only when no direct path works do both peers dial the relay, which carries the still "
    "encrypted WireGuard traffic between them.")


def ground(u, v):
    """Ground point at screen column u and screen row v (u = x - y, v = x + y)."""
    return (u + v) / 2, (v - u) / 2


def at(u, v, size=1.0):
    """Origin of a shape whose footprint is centered at (u, v)."""
    x, y = ground(u, v)
    return x - size / 2, y - size / 2


def pad(s, u, v, label, label_at="left", r=1.2):
    """A small square zone centered at (u, v)."""
    x, y = ground(u, v)
    s.zone(x - r, y - r, 2 * r, 2 * r, label, label_at=label_at)


def build():
    s = Scene(760, alt=ALT)
    # zones: relay behind, the two peers to the sides, the control plane in front
    pad(s, 0, 3, "Relay", "right")
    pad(s, -9, 10, "Peer A")
    pad(s, 9, 10, "Peer B", "right")
    mx, my = ground(-4, 18)
    sx, sy = ground(4, 18)
    s.zone(min(mx, sx) - 1.3, min(my, sy) - 1.3, abs(sx - mx) + 2.6, abs(sy - my) + 2.6, "Control plane")
    # NetBird services
    s.add("relay", *at(0, 3), "node", "relay", style="neutral", sub="+ STUN, UDP 3478")
    s.add("mgmt", *at(-4, 18), "server", "management", style="neutral", sub="network map")
    s.add("sig", *at(4, 18), "node", "signal", style="neutral", sub="offers only")
    # peers
    s.add("lap", *at(-9, 10), "node", "laptop", sub="100.64.0.10")
    s.add("db", *at(9, 10), "db", "database", sub="100.64.0.20")
    # who dials whom: peers dial out, nothing dials in
    s.link("lap", "mgmt", lift=1.2)
    s.link("lap", "sig", lift=0.6)
    s.link("db", "mgmt", lift=0.6)
    s.link("db", "sig", lift=1.2)
    s.link("lap", "relay", "fallback", style="dashed", lift=0.8)
    s.link("db", "relay", style="dashed", lift=0.8)
    s.link("lap", "db", "WireGuard, UDP", style="flow_acc", both=True, lift=0.35)
    s.legend("accent", "peers")
    s.legend("neutral", "NetBird services")
    s.legend("flow", "peer dials out, TCP 443")
    s.legend("flow_acc", "direct encrypted tunnel")
    return s

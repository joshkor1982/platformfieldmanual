"""Zenoh: one router per site, peers and clients on the LAN, routers joined over TLS."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A Zenoh fabric across two sites, drawn as a site plan. At site A, the client sensor-1 "
        "holds one mTLS session to router-01 on port 7447 and puts readings on "
        "site-a/sensor-1/readings. Two peers on the same LAN talk to each other directly and "
        "also connect to router-01. The storage plugin in router-01 keeps the latest value for "
        "each key under site-a/*/readings, so a late consumer can query the current values. "
        "Across the WAN, router-02 at site B dials router-01 over TLS on port 7447. At site B, "
        "a dashboard client holds one session to router-02 and subscribes to site-a/*/readings. "
        "Arrows point from the side that opens the connection, which is not always the way data "
        "moves: readings travel from sensor-1 through router-01 and router-02 to the dashboard."))
    s.zone(0, 0, 12.8, 4.4, "Site A")
    s.zone(1.0, 6.2, 7.4, 2.8, "Site B")
    s.boundary((0.6, 5.3), (9.0, 5.3), "WAN")
    # site A
    s.add("p1", 0.2, 2.8, "node", "peer", style="neutral")
    s.add("p2", 2.8, 0.2, "node", "peer", style="neutral")
    s.add("r1", 7.0, 2.0, "server", "router-01", sub="zenohd :7447")
    s.add("store", 11.0, 3.2, "db", "storage", style="neutral", sub="latest per key")
    s.add("sensor", 11.0, 0.0, "device", "sensor-1", style="neutral", sub="client")
    # site B
    s.add("r2", 5.6, 6.8, "server", "router-02", sub="zenohd :7447")
    s.add("dash", 1.4, 8.0, "device", "dashboard", style="neutral", sub="client")
    # who dials whom
    s.link("sensor", "r1", "mTLS put", style="flow_acc")
    s.link("p1", "p2", "direct", both=True)
    s.link("p1", "r1")
    s.link("p2", "r1")
    s.link("r1", "store", lift=0.5)
    s.link("r2", "r1", "TLS :7447", style="flow_acc", lift=0.9)
    s.link("dash", "r2", "subscribe", style="flow_acc")
    s.legend("accent", "zenohd routers")
    s.legend("neutral", "peers, clients, storage")
    s.legend("flow_acc", "main path, from the dialer")
    s.legend("flow", "other links")
    return s

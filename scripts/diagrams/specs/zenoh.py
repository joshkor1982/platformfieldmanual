"""Zenoh: one router per site, peers and clients on the LAN, routers joined over TLS."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A Zenoh fabric across two sites, in three lanes: site A, the WAN, and site B. At site A, "
        "the client sensor-1 holds one mTLS session to router-01 on port 7447 and puts readings "
        "on site-a/sensor-1/readings. Two peers on the same LAN talk to each other directly and "
        "also connect to router-01. The storage plugin in router-01 keeps the latest value for "
        "each key under site-a/*/readings, so a late consumer can query the current values. "
        "Across the WAN, router-02 at site B dials router-01 over TLS on port 7447. At site B, a "
        "dashboard client holds one session to router-02 and subscribes to site-a/*/readings. "
        "Arrows point from the side that opens the connection, which is not always the way data "
        "moves: readings travel from sensor-1 through router-01 and router-02 to the dashboard."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "Site A", rows=2)
    f.lane(2, "WAN", rows=0.5)
    f.lane(2.5, "Site B")
    # site A: two peers on the LAN, the site router with its storage plugin, one client
    f.card("p1", 0, 0, "peer", w=0.64)
    f.card("p2", 1, 0, "peer", w=0.64)
    f.card("r1", 1, 1, "router-01", "zenohd, storage", style="accent", w=0.64)
    f.card("sensor", 2, 1, "sensor-1", "client, mTLS", w=0.64)
    # site B: the other router and its client
    f.card("r2", 1, 2.5, "router-02", "zenohd :7447", style="accent", w=0.64)
    f.card("dash", 2, 2.5, "dashboard", "client", w=0.64)
    # who dials whom
    f.arrow("p1", "p2", "direct")
    f.arrow("p1", "r1", route="v")
    f.arrow("p2", "r1")
    f.arrow("sensor", "r1", "put", style="flow_acc")
    f.arrow("r2", "r1", "TLS :7447", style="flow_acc")
    f.arrow("dash", "r2", "subscribe", style="flow_acc")
    f.legend("accent", "zenohd routers")
    f.legend("flow_acc", "main path, from the dialer")
    f.legend("flow", "other links")
    return f

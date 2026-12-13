"""Aster: publish is a local commit; nodes catch up when they meet, directly or through a relay."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Two laptops, A and B, as a site plan, with an optional relay above the path between them. "
        "On laptop A, an application publishes to the Aster node beside it, and the node commits the "
        "item to its own store, mesh.redb, and returns success with no network. Laptop B has the same "
        "parts. When the two nodes can reach each other, they open a contact over Iroh on UDP: they "
        "authenticate, compare what they hold, and send only the missing items. The contact can be "
        "direct, or the item can wait on a payload-blind relay node that holds only a route grant, "
        "so it stores and forwards bytes it cannot decrypt. No central server sits in the path."))
    # Laptop A is a strip along x, laptop B a strip along y, placed so the two nodes stand level
    # with each other on the page and the direct contact runs straight across.
    s.zone(0, 0, 9.4, 2.0, "Laptop A")
    s.zone(9.1, -8.4, 1.8, 8.2, "Laptop B", label_at="right")
    s.zone(1.6, -7.4, 2.1, 2.1, "")
    # laptop A: app -> node -> store
    s.add("appA", 1.3, 0.65, "device", "app", style="neutral", sub="publish")
    s.add("nodeA", 4.0, 0.5, "server", "node A", sub="aster-agent")
    s.add("dbA", 7.3, 0.5, "db", "mesh.redb", style="neutral", sub="local commit")
    # laptop B: the same parts, mirrored, so node B faces node A across the gap
    s.add("appB", 9.65, -7.7, "device", "app", style="neutral", sub="subscribe")
    s.add("nodeB", 9.5, -5.0, "server", "node B", sub="aster-agent")
    s.add("dbB", 9.5, -1.7, "db", "mesh.redb", style="neutral")
    # optional payload-blind relay, above the middle of the direct path
    s.add("relay", 2.15, -6.85, "node", "relay node", style="ghost", sub="route grant only")
    # who dials whom
    s.link("appA", "nodeA", "API", style="flow_acc")
    s.link("nodeA", "dbA", style="flow_acc")
    s.link("nodeA", "nodeB", "contact, UDP", style="flow_acc", both=True, lift=0.6)
    s.link("nodeA", "relay", style="dashed", both=True, lift=0.6)
    s.link("relay", "nodeB", style="dashed", both=True, lift=0.6)
    s.link("appB", "nodeB", "API", lift=0.5)
    s.link("nodeB", "dbB", lift=0.5)
    s.legend("accent", "Aster nodes, main path")
    s.legend("neutral", "local app and store")
    s.legend("ghost", "optional relay, payload-blind")
    return s

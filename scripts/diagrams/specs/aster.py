"""Aster: publish is a local commit; nodes catch up when they meet, directly or through a relay."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Two laptops, A and B, in two lanes, with an optional relay in a lane between them. 1: on "
        "laptop A, an application publishes to the Aster node beside it, node A, which commits the "
        "item to its own store, mesh.redb, and returns success with no network. Laptop B has the "
        "same parts: an application that subscribes to node B, which keeps its own mesh.redb. 2: "
        "when the two nodes can reach each other, node A opens a contact to node B over Iroh on "
        "UDP: they authenticate, compare what they hold, and send only the missing items. The "
        "contact can be direct, or the item can travel through a payload-blind relay node that "
        "holds only a route grant, so it stores and forwards bytes it cannot decrypt. No central "
        "server sits in the path."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Laptop A")
    f.lane(1, "Between")
    f.lane(2, "Laptop B")
    # laptop A: the app publishes, the node commits locally
    f.card("appA", 0, 0, "app", w=0.5)
    f.card("nodeA", 1, 0, "node A", "commits to mesh.redb", style="accent", w=0.7)
    # optional payload-blind relay, off to the side of the direct path
    f.card("relay", 2, 1, "relay node", "route grant only", style="ghost", w=0.7)
    # laptop B: the same parts
    f.card("appB", 0, 2, "app", w=0.5)
    f.card("nodeB", 1, 2, "node B", "commits to mesh.redb", style="accent", w=0.7)
    # who dials whom
    f.arrow("appA", "nodeA", "1 publish", style="flow_acc")
    f.arrow("nodeA", "nodeB", "2 contact, UDP", style="flow_acc")
    f.arrow("nodeA", "relay", "or via relay", style="dashed")
    f.arrow("relay", "nodeB", style="dashed", route="v")
    f.arrow("appB", "nodeB", "subscribe")
    f.note(0.0, 1.2, "publish returns once")
    f.note(0.0, 1.37, "the item is on A's disk")
    f.legend("accent", "Aster nodes, main path")
    f.legend("ghost", "optional relay, payload-blind")
    f.legend("flow", "who connects to whom")
    return f

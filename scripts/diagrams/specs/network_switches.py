"""Network switches: a top-of-rack MLAG pair under a small Kubernetes cluster."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A top-of-rack pair for a small Kubernetes cluster in three lanes: upstream, the ToR "
        "pair, and the nodes. Two switches, tor-a and tor-b, form an MLAG pair: they share MAC "
        "and LACP state over a peer link and check each other with a keepalive over the "
        "management network, not over the peer link. Each switch has its own uplink to the core. "
        "The node k8s-01 has two data links, one to each switch, bundled into one LACP bond, "
        "bond0, that carries VLAN 20 for nodes and the Kubernetes API and VLAN 30 for storage. "
        "Every other node is wired the same way, so the rack survives losing any one cable, port "
        "or switch."),
        cell_w=200, cell_h=104, top=34)
    f.lane(0, "Upstream")
    f.lane(1, "ToR pair")
    f.lane(2, "Nodes")
    # upstream
    f.card("core", 1, 0, "core", "one link per ToR", w=0.62)
    # the MLAG pair
    f.card("tora", 0, 1, "tor-a", "MLAG peer", style="accent", w=0.62)
    f.card("torb", 2, 1, "tor-b", "MLAG peer", style="accent", w=0.62)
    f.note(1.31, 1.58, "keepalive: over mgmt, not this link", anchor="middle")
    # one node shown; every node is wired the same way
    f.card("n1", 1, 2, "k8s-01", "bond0: VLAN 20, 30", w=0.62)
    f.note(1.31, 2.8, "every node: the same bond", anchor="middle")
    # the pair talks to itself
    f.arrow("tora", "torb", "peer link", style="flow_acc")
    # uplinks, one per switch
    f.arrow("tora", "core", "uplink", route="v")
    f.arrow("torb", "core", "uplink", route="v")
    # one LACP bond, one leg to each switch
    f.arrow("n1", "tora", "LACP", style="flow_acc")
    f.arrow("n1", "torb", "LACP", style="flow_acc")
    f.legend("accent", "the MLAG pair")
    f.legend("flow_acc", "bond legs and peer link")
    f.legend("neutral", "nodes and core")
    return f

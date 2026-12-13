"""Network switches: a top-of-rack MLAG pair under a small Kubernetes cluster."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A top-of-rack pair for a small Kubernetes cluster as a site plan in three strips. "
        "Two switches, tor-a and tor-b, form an MLAG pair: they share MAC and LACP state over a "
        "peer link and check each other with a keepalive over the management network. "
        "Each node has two data links, one to each switch, bundled into one LACP bond that carries "
        "VLAN 20 for nodes and the Kubernetes API and VLAN 30 for storage. "
        "Each switch has its own uplink to the core, "
        "so the rack survives losing any one cable, port or switch."))
    # three parallel strips: upstream, the pair, the nodes
    s.zone(-2.8, -0.9, 3.8, 1.9, "Upstream", label_at="right")
    s.zone(0, 3.4, 9.0, 2.4, "ToR pair")
    s.zone(3.4, 7.8, 7.4, 2.2, "Nodes")
    # upstream
    s.add("core", -1.7, -0.3, "switch", "core", style="neutral")
    # the MLAG pair
    s.add("tora", 0.8, 4.6, "switch", "tor-a")
    s.add("torb", 6.4, 4.6, "switch", "tor-b")
    # nodes: one shown bonded, the next wired the same way
    s.add("n2", 4.2, 8.3, "server", "k8s-02", style="neutral", sub="same bond")
    s.add("n1", 8.0, 8.3, "server", "k8s-01", style="neutral", sub="bond0: VLAN 20, 30")
    # the pair talks to itself
    s.link("tora", "torb", "peer link", style="flow_acc", both=True)
    s.link("tora", "torb", "keepalive via mgmt", style="dashed", both=True, lift=-0.75)
    # uplinks
    s.link("tora", "core", both=True)
    s.link("torb", "core", "uplink", both=True)
    # one LACP bond, one leg to each switch
    s.link("n1", "tora", "LACP", style="flow_acc", both=True)
    s.link("n1", "torb", "LACP", style="flow_acc", both=True)
    s.legend("accent", "the MLAG pair")
    s.legend("flow_acc", "bond legs and peer link")
    s.legend("neutral", "nodes and core")
    return s

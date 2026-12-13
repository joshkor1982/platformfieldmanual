"""Cilium: the four parts of an installation and who connects to whom."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A Cilium installation as a site plan. In the cluster, the Kubernetes API server sits beside "
        "two Cilium Deployments: cilium-operator, which handles cluster-wide work such as address "
        "allocation, and Hubble Relay. Node 1 and node 2 each run a Cilium agent, which watches the "
        "API server and loads eBPF programs into that node's kernel. The operator also talks to the "
        "API server. A request from a client pod on node 1 to a server pod on node 2 is forwarded and "
        "checked by those eBPF programs, and in tunnel mode it crosses between the nodes inside VXLAN "
        "on UDP 8472. Hubble Relay connects to the Hubble server in every agent on TCP 4244, and you "
        "read Relay with the hubble CLI on TCP 4245 through a port-forward."))
    s.zone(0.0, -1.2, 3.6, 1.6, "You", label_at="right")
    s.zone(0, 2.4, 13.2, 2.0, "Cluster")
    s.zone(0, 6.2, 5.6, 2.2, "Node 1")
    s.zone(6.4, 6.2, 6.8, 2.2, "Node 2", label_at="right")
    # workstation
    s.add("you", 2.0, -0.7, "person", "you", style="neutral", sub="hubble CLI")
    # cluster services
    s.add("relay", 1.0, 2.9, "node", "Hubble Relay", sub=":4245")
    s.add("api", 5.9, 2.9, "server", "API server", style="neutral")
    s.add("op", 11.6, 2.6, "node", "cilium-operator", sub="IPAM")
    # node 1 and node 2
    s.add("a1", 2.0, 6.7, "server", "agent", sub="eBPF, :4244")
    s.add("p1", 5.0, 7.6, "pod", "client pod", style="neutral", sub="app=client")
    s.add("p2", 9.0, 7.3, "pod", "server pod", style="neutral", sub="app=server")
    s.add("a2", 11.9, 6.7, "server", "agent", sub="eBPF, :4244")
    # who dials whom
    s.link("a1", "api", "watch")
    s.link("a2", "api", lift=1.3)
    s.link("op", "api")
    s.link("relay", "a1", lift=0.7)
    s.link("relay", "a2", lift=0.7)
    s.link("you", "relay", "port-forward")
    s.link("p1", "p2", style="flow_acc")
    s.note(6.4, 6.6, "VXLAN, UDP 8472")
    s.legend("accent", "Cilium")
    s.legend("neutral", "Kubernetes")
    s.legend("flow_acc", "pod traffic, via eBPF")
    s.legend("flow", "who dials whom")
    return s

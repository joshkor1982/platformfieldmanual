"""Cilium: the four parts of an installation and who connects to whom."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A Cilium installation in five lanes. You run the hubble CLI and reach Hubble Relay on TCP "
        "4245 through a port-forward. Hubble Relay connects to the Hubble server in the Cilium "
        "agent on every node on TCP 4244. The agents on node 1 and node 2 load eBPF programs into "
        "their node's kernel and watch the Kubernetes API server. cilium-operator, which handles "
        "cluster-wide work such as address allocation, also talks to the API server. A request "
        "from a client pod on node 1 to a server pod on node 2 is forwarded and checked by those "
        "eBPF programs, and in tunnel mode it crosses between the nodes inside VXLAN on UDP 8472."),
        cell_w=196, cell_h=88, top=34)
    f.lane(0, "You")
    f.lane(1, "Hubble")
    f.lane(2, "Cilium")
    f.lane(3, "Kubernetes")
    f.lane(4, "Pods")
    f.card("you", 1, 0, "you", "hubble CLI")
    f.card("relay", 1, 1, "Hubble Relay", ":4245", style="accent")
    f.card("a1", 0, 2, "agent", "node 1, eBPF, :4244", style="accent")
    f.card("op", 1, 2, "cilium-operator", "IPAM", style="accent")
    f.card("a2", 2, 2, "agent", "node 2, eBPF, :4244", style="accent")
    f.card("api", 1, 3, "API server")
    f.card("p1", 0, 4, "client pod", "node 1, app=client")
    f.card("p2", 2, 4, "server pod", "node 2, app=server")
    f.arrow("you", "relay", "port-forward")
    f.arrow("relay", "a1", ":4244")
    f.arrow("relay", "a2", ":4244")
    f.arrow("a1", "api", "watch", route="v")
    f.arrow("a2", "api", "watch", route="v")
    f.arrow("op", "api")
    f.arrow("p1", "p2", "VXLAN, UDP 8472", style="flow_acc")
    f.legend("accent", "Cilium")
    f.legend("neutral", "Kubernetes")
    f.legend("flow_acc", "pod traffic, via eBPF")
    f.legend("flow", "who dials whom")
    return f

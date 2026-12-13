"""Kubernetes: who talks to whom in a cluster."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A Kubernetes cluster in three lanes: you, the control plane, and each worker node. You "
        "send kubectl requests over HTTPS to the API server in the control plane, on port 6443. "
        "The API server is the only component that reads and writes etcd. The scheduler and the "
        "controller manager watch the API server and write their decisions back to it. On each "
        "worker node the kubelet watches the API server for pods assigned to its node and starts "
        "them through the container runtime."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "You")
    f.lane(1, "Control plane")
    f.lane(2, "Each node")
    # you
    f.card("you", 1, 0, "you", "kubectl", w=0.72)
    # control plane: the API server in the middle, the only door to etcd
    f.card("etcd", 0, 1, "etcd", ":2379", w=0.72)
    f.card("api", 1, 1, "API server", ":6443", style="accent", w=0.72)
    f.card("ctl", 2, 1, "scheduler and\ncontroller manager", w=0.72)
    # each worker node
    f.card("kubelet", 1, 2, "kubelet", "watches its pods", w=0.72)
    f.card("cri", 2, 2, "container runtime", "containerd", w=0.72)
    # who dials whom
    f.arrow("you", "api", "HTTPS", style="flow_acc")
    f.arrow("api", "etcd", "state")
    f.arrow("ctl", "api", "watch")
    f.arrow("kubelet", "api", "watch")
    f.arrow("kubelet", "cri", "start")
    f.legend("accent", "the single entry point")
    f.legend("flow_acc", "your request")
    f.legend("flow", "who connects to whom")
    return f

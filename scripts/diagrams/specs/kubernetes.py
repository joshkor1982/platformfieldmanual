"""Kubernetes: who talks to whom in a cluster."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A Kubernetes cluster as a site plan in three strips. You send kubectl requests over HTTPS "
        "to the API server in the control plane. The API server is the only component that reads "
        "and writes etcd. The scheduler and the controller manager watch the API server and write "
        "their decisions back to it. On each worker node the kubelet watches the API server for pods "
        "assigned to its node and starts them through the container runtime."))
    # three parallel strips, like a site plan
    s.zone(3.0, 0.2, 3.2, 1.8, "You", label_at="right")
    s.zone(0, 3.0, 11.0, 3.2, "Control plane")
    s.zone(0, 7.2, 11.0, 2.4, "Worker nodes")
    # you
    s.add("you", 4.35, 0.85, "person", "you", style="neutral", sub="kubectl")
    # control plane
    s.add("etcd", 0.6, 3.5, "db", "etcd", style="neutral", sub=":2379")
    s.add("api", 4.0, 4.1, "server", "API server", sub=":6443")
    s.add("sched", 8.9, 3.2, "node", "scheduler", style="neutral")
    s.add("cm", 7.9, 5.1, "node", "controller\nmanager", style="neutral")
    # workers
    s.add("w1", 0.8, 7.8, "stack", "node 1", sub="kubelet, runtime")
    s.add("w2", 3.9, 7.8, "stack", "node 2", sub="kubelet, runtime")
    s.add("w3", 7.6, 7.8, "stack", "node 3", style="ghost", sub="add more")
    # who dials whom
    s.link("you", "api", "HTTPS", style="flow_acc")
    s.link("api", "etcd")
    s.link("sched", "api")
    s.link("cm", "api")
    s.link("w1", "api", lift=0.45)
    s.link("w2", "api", lift=0.45)
    s.legend("accent", "what you deploy to and call")
    s.legend("neutral", "control plane parts")
    s.legend("flow", "who connects to whom")
    return s

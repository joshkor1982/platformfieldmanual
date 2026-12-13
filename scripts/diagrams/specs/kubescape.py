"""Kubescape: who talks to whom when the operator scans a cluster, and where results live."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The Kubescape Operator inside a cluster, with the CLI outside it, in three lanes: "
        "outside the cluster, the control plane, and the kubescape namespace. In the kubescape "
        "namespace, the operator component watches the Kubernetes API server and, when an "
        "object changes or on a schedule, tells the kubescape component to run a configuration "
        "scan and the kubevuln component to run an image scan. Both write their results through "
        "the API server, which forwards requests for result objects to the storage component, an "
        "aggregated API server that holds them. You read the results with kubectl get through the "
        "same API server. The kubescape CLI also reads objects through the API server with your "
        "kubeconfig, but it prints a report and exits without storing anything in the cluster."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "Outside")
    f.lane(1, "Control plane")
    f.lane(2, "kubescape ns")
    # outside the cluster: two ways to look
    f.card("cli", 0, 0, "kubescape CLI", "prints, exits", w=0.72)
    f.card("you", 1, 0, "you", "kubectl get", w=0.72)
    # the one API server everything goes through
    f.card("api", 1, 1, "API server", ":6443", w=0.72)
    # the operator's components, all in the kubescape namespace
    f.card("op", 0, 2, "operator", "watches API", style="accent", w=0.72)
    f.card("scan", 1, 2, "kubescape\nkubevuln", "the scanners", style="accent", w=0.72)
    f.card("st", 2, 2, "storage", "aggregated API", style="accent", w=0.72)
    # who dials whom
    f.arrow("op", "scan", "scan")
    f.arrow("scan", "api", "1 results", style="flow_acc")
    f.arrow("api", "st", "2 store", style="flow_acc")
    f.arrow("you", "api", "3 read", style="flow_acc")
    f.arrow("cli", "api", "read only", route="v")
    f.legend("accent", "Kubescape Operator parts")
    f.legend("flow_acc", "scan results path, in order")
    f.legend("flow", "who connects to whom")
    return f

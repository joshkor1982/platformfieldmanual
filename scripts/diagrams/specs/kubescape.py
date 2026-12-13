"""Kubescape: who talks to whom when the operator scans a cluster, and where results live."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "The Kubescape Operator inside a cluster, with the CLI beside it. In the kubescape "
        "namespace, the operator component watches the Kubernetes API server. When an object "
        "changes, or on a schedule, it tells the kubescape component to run a configuration scan and the "
        "kubevuln component to run an image scan. Both components, and the node-agent Pod on "
        "every node, write their results back through the API server. The API server forwards "
        "requests for result objects to the storage component, an aggregated API server that "
        "holds them. You read the results with kubectl through the same API server. The "
        "kubescape CLI runs outside the cluster, reads objects through the API server with your "
        "kubeconfig, prints a report, and exits without storing anything in the cluster."))
    # Shapes are placed by screen position (u across, v down) so that every arrow runs
    # close to horizontal and never cuts through a label. g() turns that into ground x, y.
    def g(u, v):
        return v + u / 2 - 0.5, v - u / 2 - 0.5

    s.zone(-0.6, 1.6, 12.2, 9.6, "Cluster")
    s.zone(3.6, -3.6, 6.8, 3.8, "Outside", label_at="right")
    # the operator's components, all in the kubescape namespace
    s.add("op", *g(-9.5, 5), "node", "operator", sub="watches API")
    s.add("ks", *g(-4.5, 3), "node", "kubescape", sub="config scan")
    s.add("kv", *g(-4.5, 7), "node", "kubevuln", sub="image scan")
    s.add("na", *g(3.6, 8.9), "stack", "node-agent", sub="every node")
    s.add("st", *g(5.4, 6.1), "db", "storage", sub="aggregated API")
    s.add("api", *g(0, 5), "server", "API server", style="neutral", sub=":6443")
    # outside the cluster
    s.add("you", *g(10.0, 4.4), "person", "you", style="neutral", sub="kubectl get")
    s.add("cli", *g(7.4, 1.3), "small", "CLI", style="neutral", sub="prints, exits")
    # who dials whom
    s.link("op", "api")
    s.link("op", "ks", "scan")
    s.link("op", "kv", "scan")
    s.link("ks", "api", style="flow_acc")
    s.link("kv", "api", style="flow_acc")
    s.link("na", "api")
    s.link("api", "st", style="flow_acc")
    s.link("you", "api", style="flow_acc")
    s.link("cli", "api")
    s.legend("accent", "Kubescape Operator parts")
    s.legend("flow_acc", "scan results path")
    s.legend("flow", "who connects to whom")
    return s

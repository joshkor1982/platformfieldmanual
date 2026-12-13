"""Rook: the operator turns custom resources into Ceph daemons, and one PVC write lands on three hosts."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A Rook cluster as a site plan: a Kubernetes strip behind three storage nodes. "
        "You install the charts with Helm, which writes the CephCluster and CephBlockPool custom "
        "resources to the API server. The Rook operator watches the API server for those resources, "
        "starts one mon on each node and one OSD per matching disk, and runs Ceph commands against "
        "the mons to create the pool. The three mons hold the cluster map, and two of the three must "
        "agree for the cluster to accept changes. When a PVC names the ceph-block StorageClass, the "
        "RBD CSI driver asks Ceph for a new volume and maps it on the node where the app pod runs. "
        "The pod writes to an OSD, which copies the data to OSDs on the other two hosts, so the "
        "volume keeps three copies on three different hosts."))
    # the Kubernetes strip behind, three storage nodes side by side in front
    s.zone(0, 0.0, 14.8, 2.0, "Kubernetes")
    # node 1, node 2, node 3
    s.zone(0, 3.6, 4.6, 4.4, "")
    s.zone(5.1, 3.6, 4.6, 4.4, "")
    s.zone(10.2, 3.6, 4.6, 4.4, "")
    # Kubernetes: the operator, the API server, you
    s.add("op", 2.4, 0.5, "node", "Rook operator", sub="reconciles")
    s.add("api", 8.4, 0.4, "server", "API server", style="neutral", sub="CephCluster, pools")
    s.add("you", 13.3, 0.7, "person", "you", style="neutral", sub="helm")
    # one mon on every node; two of the three must agree
    s.add("mon1", 0.6, 4.1, "small", "mon a", style="neutral")
    s.add("mon2", 5.8, 4.1, "small", "mon b", style="neutral")
    s.add("mon3", 10.7, 6.7, "small", "mon c", style="neutral")
    # node 1: the CSI driver, the app pod and an OSD
    s.add("csi", 3.3, 4.1, "small", "RBD CSI", style="neutral")
    s.add("pod", 0.5, 6.85, "pod", "app pod", style="neutral", sub="PVC")
    s.add("osd0", 3.2, 6.7, "disk", "osd.0", sub="node 1")
    # node 2 and node 3: one OSD each
    s.add("osd1", 6.8, 6.8, "disk", "osd.1", sub="node 2")
    s.add("osd2", 12.6, 4.3, "disk", "osd.2", sub="node 3")
    # who dials whom
    s.link("you", "api", "helm")
    s.link("op", "api", "watch")
    s.link("op", "mon1", "ceph cmds")
    s.link("csi", "mon1")
    s.link("pod", "osd0", "write", style="flow_acc")
    s.link("osd0", "osd1", style="flow_acc")
    s.link("osd0", "osd2", "copies", style="flow_acc")
    s.legend("accent", "the operator and the data copies")
    s.legend("flow_acc", "one write, three hosts")
    s.legend("flow", "who connects to whom")
    return s

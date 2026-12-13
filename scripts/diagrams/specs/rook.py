"""Rook: the operator turns custom resources into Ceph daemons, and one PVC write lands on three hosts."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A Rook cluster on three storage nodes, in four lanes: Kubernetes, Ceph and CSI, the "
        "workload, and the disks. You install the charts with Helm, which writes the CephCluster "
        "and CephBlockPool custom resources to the API server. The Rook operator watches the API "
        "server for those resources, starts one mon on each node and one OSD per matching disk, "
        "and runs Ceph commands against the mons to create the pool. The three mons hold the "
        "cluster map, and two of the three must agree for the cluster to accept changes. When a "
        "PVC names the ceph-block StorageClass, the RBD CSI driver asks the mons for a new volume "
        "and maps it on the node where the app pod runs. 1: the pod writes to osd.0 on node 1. "
        "2: osd.0 copies the data to osd.1 on node 2 and osd.2 on node 3, so the volume keeps "
        "three copies on three different hosts."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Kubernetes")
    f.lane(1, "Ceph and CSI")
    f.lane(2, "Workload")
    f.lane(3, "Disks")
    # Kubernetes: the operator reconciles what Helm writes to the API server
    f.card("op", 0, 0, "Rook operator", "reconciles", style="accent", w=0.62)
    f.card("api", 1, 0, "API server", "Ceph resources", w=0.62)
    f.card("you", 2, 0, "you", "helm install", w=0.62)
    # one mon on every node; the CSI driver asks them for volumes
    f.card("mons", 0, 1, "3 mons", "quorum: 2 of 3", w=0.62)
    f.card("csi", 1, 1, "RBD CSI", "ceph-block", w=0.62)
    # node 1 runs the app pod and osd.0; the copies land on nodes 2 and 3
    f.card("pod", 1, 2, "app pod", "PVC, node 1", w=0.62)
    f.card("osd1", 0, 3, "osd.1", "node 2", style="accent", w=0.62)
    f.card("osd0", 1, 3, "osd.0", "node 1", style="accent", w=0.62)
    f.card("osd2", 2, 3, "osd.2", "node 3", style="accent", w=0.62)
    # who dials whom
    f.arrow("you", "api", "helm")
    f.arrow("op", "api", "watch")
    f.arrow("op", "mons", "ceph cmds")
    f.arrow("csi", "mons", "volume")
    f.arrow("csi", "pod", "map")
    # one write, three hosts
    f.arrow("pod", "osd0", "1 write", style="flow_acc")
    f.arrow("osd0", "osd1", "2 copy", style="flow_acc")
    f.arrow("osd0", "osd2", "2 copy", style="flow_acc")
    f.legend("accent", "the operator and the data copies")
    f.legend("flow_acc", "one write, three hosts")
    f.legend("flow", "who connects to whom")
    return f

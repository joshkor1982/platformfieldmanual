"""Longhorn: one volume, its engine, its three replicas and the backup target."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "One Longhorn V1 volume with three replicas, as a site plan of three cluster nodes and a "
        "backup target outside the cluster. On node 1 the application pod mounts its "
        "PersistentVolumeClaim as a block device served over iSCSI by the volume's engine, which "
        "runs on the same node as the pod. The engine writes every block to all three replicas, "
        "one on each node under /var/lib/longhorn, and reports the write complete only after every "
        "replica has it. Separately, a backup copies a snapshot from a replica to the backup "
        "target, an S3-compatible, NFS, SMB or Azure Blob store outside the cluster, which is the "
        "only copy that survives losing the cluster."))
    # three nodes as parallel strips; node 1, with the pod, is nearest the reader
    s.zone(0, 0.0, 9.6, 2.0, "Node 3")
    s.zone(0, 2.7, 9.6, 2.0, "Node 2")
    s.zone(0, 5.4, 9.6, 2.0, "Node 1")
    # the backup target sits outside the cluster, to the right of the nodes
    s.zone(11.0, 0.0, 2.4, 3.4, "Outside", label_at="right")
    s.boundary((10.3, 0.0), (10.3, 7.2), "")
    # node 1: the pod and the volume's engine
    s.add("pod", 1.0, 6.1, "pod", "app pod", style="neutral", sub="mounts PVC")
    s.add("eng", 3.7, 5.9, "node", "engine", sub="iSCSI")
    # one replica per node
    s.add("r1", 7.6, 5.95, "disk", "replica 1")
    s.add("r2", 7.6, 3.25, "disk", "replica 2")
    s.add("r3", 7.6, 0.55, "disk", "replica 3")
    s.note(8.7, 8.9, "under /var/lib/longhorn")
    # outside the cluster
    s.add("bt", 11.4, 0.4, "cloud", "backup\ntarget", style="neutral", sub="S3, NFS, SMB")
    # data path
    s.link("pod", "eng", style="flow_acc")
    s.link("eng", "r1", style="flow_acc")
    s.link("eng", "r2", "sync write", style="flow_acc")
    s.link("eng", "r3", style="flow_acc")
    s.link("r3", "bt", "backup", lift=0.35)
    s.legend("accent", "the volume: engine and replicas")
    s.legend("flow_acc", "every write")
    s.legend("flow", "backup copy")
    s.legend("boundary", "cluster edge")
    return s

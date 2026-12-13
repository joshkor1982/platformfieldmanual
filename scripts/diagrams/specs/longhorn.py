"""Longhorn: one volume, its engine, its three replicas and the backup target."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One Longhorn V1 volume with three replicas, drawn as three cluster nodes and a backup "
        "target outside the cluster. On node 2 the application pod mounts its "
        "PersistentVolumeClaim as a block device served over iSCSI by the volume's engine, which "
        "runs on the same node as the pod. The engine writes every block to all three replicas, "
        "one on each node under /var/lib/longhorn, and reports the write complete only after every "
        "replica has it. Separately, a backup copies a snapshot from a replica to the backup "
        "target, an S3-compatible, NFS, SMB or Azure Blob store outside the cluster, which is the "
        "only copy that survives losing the cluster."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Node 1")
    f.lane(1, "Node 2")
    f.lane(2, "Node 3")
    f.lane(3, "Outside cluster")
    # node 2 holds the pod and the engine; one replica on every node
    f.card("pod", 0, 1, "app pod", "mounts PVC", w=0.62)
    f.card("eng", 1, 1, "engine", "iSCSI target", style="accent", w=0.62)
    f.card("r1", 1, 0, "replica 1", "/var/lib/longhorn", style="accent", w=0.62)
    f.card("r2", 2, 1, "replica 2", "/var/lib/longhorn", style="accent", w=0.62)
    f.card("r3", 1, 2, "replica 3", "/var/lib/longhorn", style="accent", w=0.62)
    # outside the cluster
    f.card("bt", 1, 3, "backup target", "S3, NFS, SMB, Azure", w=0.62)
    # every write, then the backup copy
    f.arrow("pod", "eng", "1 write", style="flow_acc")
    f.arrow("eng", "r1", "2 sync", style="flow_acc")
    f.arrow("eng", "r2", "2 sync", style="flow_acc")
    f.arrow("eng", "r3", "2 sync", style="flow_acc")
    f.arrow("r3", "bt", "snapshot backup")
    f.legend("accent", "the volume: engine and replicas")
    f.legend("flow_acc", "every write")
    f.legend("flow", "backup copy")
    return f

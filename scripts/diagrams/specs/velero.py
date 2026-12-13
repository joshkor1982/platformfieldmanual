"""Velero: two paths into one bucket, and a second cluster that restores from it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How a Velero backup travels from one cluster to another through a shared S3-compatible "
        "bucket. 1: in the source cluster, the Velero server, a Deployment in the velero namespace, "
        "reads the selected API objects from the API server. 2: it writes them to the bucket as one "
        "tarball per backup under backups/<name>/. Separately, the node agent, a DaemonSet with one "
        "pod per node, reads volume data and uploads it with Kopia into a repository in the same "
        "bucket. 3: in the target cluster, the Velero server reads the bucket every minute and "
        "creates a matching Backup resource for each backup it finds. 4: a restore writes the "
        "objects back through the target API server, while the target node agent downloads the "
        "volume data from the Kopia repository into the new volumes. The bucket is the source of "
        "truth that both clusters share."),
        cell_w=192, cell_h=100)
    f.lane(0, "Source cluster")
    f.lane(1, "Bucket")
    f.lane(2, "Target cluster")
    # source cluster: two paths out
    f.card("api1", 0, 0, "API server", "objects", w=0.78)
    f.card("vel1", 1, 0, "Velero server", "Deployment", style="accent", w=0.78)
    f.card("na1", 2, 0, "node agent", "reads volumes", style="accent", w=0.78)
    # the bucket holds both kinds of copy
    f.card("tar", 1, 1, "Tarball", "backups/<name>/", w=0.78)
    f.card("kopia", 2, 1, "Kopia repo", "volume data", w=0.78)
    # target cluster: sync, then restore
    f.card("api2", 0, 2, "API server", "objects restored", w=0.78)
    f.card("vel2", 1, 2, "Velero server", "syncs every 1m", style="accent", w=0.78)
    f.card("na2", 2, 2, "node agent", "fills volumes", style="accent", w=0.78)
    # backup
    f.arrow("api1", "vel1", "1 read", style="flow_acc")
    f.arrow("vel1", "tar", "2 JSON", style="flow_acc")
    f.arrow("na1", "kopia", "2 upload", style="flow_acc")
    # restore
    f.arrow("tar", "vel2", "3 sync")
    f.arrow("vel2", "api2", "4 restore")
    f.arrow("kopia", "na2", "4 download")
    f.legend("accent", "Velero")
    f.legend("flow_acc", "backup")
    f.legend("flow", "sync and restore")
    return f

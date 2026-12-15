"""Backup and Recovery: three copies under the 3-2-1 rule, and the restore drill that proves them."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The 3-2-1 rule in three lanes: the main site, offsite, and the restore drill. In the "
        "main site, the production server holds the live data on its own disks, copy one. restic "
        "on that server backs up to a storage server in the same building, copy two on a "
        "different kind of storage, and to a second restic repository in an S3 bucket in another "
        "region, copy three, offsite and protected by S3 Object Lock so no credential in daily "
        "use can delete it. In the restore drill, a clean host that has never held the live "
        "credentials restores from the offsite bucket, using the repository location, a read "
        "credential for the bucket and the repository password, all recovered from offline "
        "escrow. The backups count only once that restore is timed and the data is verified."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Main site")
    f.lane(1, "Offsite")
    f.lane(2, "Restore drill")
    # main site: the live data and the local backup
    f.card("prod", 0, 0, "production", "copy 1: live disks", style="accent", w=0.8)
    f.card("stor", 2, 0, "storage server", "copy 2: other media", style="accent", w=0.8)
    # offsite, in another region: the third copy, locked against deletion
    f.card("bucket", 0, 1, "S3 bucket", "copy 3: Object Lock", style="accent", w=0.8)
    # restore drill: clean infrastructure and escrowed keys only
    f.card("clean", 0, 2, "clean host", "restore, time, verify", w=0.8)
    f.card("escrow", 2, 2, "key escrow", "offline copies", w=0.8)
    # who dials whom
    f.arrow("prod", "stor", "restic backup", style="flow_acc")
    f.arrow("prod", "bucket", "restic backup", style="flow_acc")
    f.arrow("clean", "bucket", "restic restore")
    f.arrow("escrow", "clean", "password", style="dashed")
    for i, t in enumerate(("in another region; no credential", "in daily use can delete it")):
        f.note(1.0, 1.22 + 0.17 * i, t)
    f.legend("accent", "the three copies")
    f.legend("flow_acc", "backup")
    f.legend("flow", "the restore that proves them")
    return f

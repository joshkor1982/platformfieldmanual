"""Backup and Recovery: three copies under the 3-2-1 rule, and the restore drill that proves them."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "The 3-2-1 rule as a site plan in three areas. In the main site, the production server "
        "holds the live data on its own disks, copy one. restic on that server backs up to a "
        "storage server in the same building, copy two on a different kind of storage, and to a "
        "second restic repository in an S3 bucket in another region, copy three, offsite and "
        "protected by S3 Object Lock so no credential in daily use can delete it. In the restore "
        "drill area, a clean host that has never held the live credentials restores from the "
        "offsite bucket, using only the repository password taken from offline key escrow. The "
        "backups count only once that restore is timed and the data is verified."))
    # three areas; the arrows between them run nearly level across the page
    s.zone(0, 0, 10.6, 2.2, "Main site")
    s.zone(4.5, 4.0, 5.6, 2.2, "Offsite")
    s.zone(0, 8.6, 6.2, 2.2, "Restore drill")
    # main site: the live data and the local backup
    s.add("stor", 1.0, 1.2, "server", "storage\nserver", sub="copy 2: restic repo")
    s.add("prod", 9.0, 0.4, "db", "production", sub="copy 1: live disks")
    # offsite, in another region: the third copy, locked against deletion
    s.add("bucket", 6.7, 4.7, "cloud", "S3 bucket", sub="copy 3: Object Lock")
    # restore drill: clean infrastructure and escrowed keys only
    s.add("clean", 3.8, 8.8, "node", "clean host", style="neutral", sub="restore and verify")
    s.add("escrow", 0.1, 9.6, "small", "key escrow", style="neutral", sub="offline copies")
    # who dials whom
    s.link("prod", "stor", "restic backup", style="flow_acc")
    s.link("prod", "bucket", "restic backup", style="flow_acc")
    s.link("clean", "bucket", "restic restore")
    s.link("escrow", "clean", "password", style="dashed")
    s.legend("accent", "the three copies")
    s.legend("neutral", "proves a restore works")
    s.legend("flow", "who connects to whom")
    return s

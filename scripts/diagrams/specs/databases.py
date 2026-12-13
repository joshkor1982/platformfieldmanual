"""Databases: one write-ahead log gives PostgreSQL crash recovery, streaming replication and point-in-time recovery."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How one write-ahead log does three jobs in PostgreSQL. 1: an application sends a COMMIT "
        "and the primary flushes the change to the write-ahead log (WAL) in pg_wal before the "
        "commit returns. 2: the primary writes the change into the data files later, at a "
        "checkpoint, so after a crash it replays the WAL to reach a consistent state. The same WAL "
        "streams to a standby server, which replays it to stay a copy of the primary, and "
        "archive_command pushes each finished WAL segment to a pgBackRest repository that also "
        "holds full and incremental backups. To recover, a restore takes a backup from the "
        "repository and replays archived WAL on top of it up to any chosen moment: point-in-time "
        "recovery."),
        cell_w=200, cell_h=104, top=34)
    f.lane(0, "Client")
    f.lane(1, "Primary")
    f.lane(2, "Copies")
    f.card("app", 1, 0, "Application", "sends COMMIT", w=0.72)
    f.card("wal", 1, 1, "WAL in pg_wal", "flushed first", style="accent", w=0.72)
    f.card("data", 2, 1, "Data files", "at checkpoint", w=0.72)
    f.card("standby", 0, 2, "Standby", "replays stream", w=0.72)
    f.card("repo", 1, 2, "pgBackRest", "backups + WAL", w=0.72)
    f.card("restore", 2, 2, "Restore", "to any moment", style="ghost", w=0.72)
    f.arrow("app", "wal", "1", style="flow_acc")
    f.arrow("wal", "data", "2")
    f.arrow("wal", "standby", "stream")
    f.arrow("wal", "repo", "archive-push")
    f.arrow("repo", "restore", "replay", style="dashed")
    f.note(2.36, 1.8, "after a crash: replay WAL", anchor="middle")
    f.legend("accent", "the commit path")
    f.legend("neutral", "fed by the same WAL")
    f.legend("ghost", "only when recovering")
    f.legend("flow", "where WAL goes")
    return f

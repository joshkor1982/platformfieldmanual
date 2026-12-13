"""Fluent Bit: one log line's path through a node agent, and where its state lives."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One Fluent Bit pod on a Kubernetes node, in three bands. 1: the tail input reads new "
        "lines from the container log files under /var/log/containers and saves each file's inode "
        "and byte offset in its position database, tail.db, on the node disk. 2: records tagged "
        "kube.* pass to the kubernetes filter. 3: the filter asks the API server on port 443 for "
        "the pod's metadata and caches it. 4: records whose tag matches the output's pattern pass "
        "to the loki output. Chunks the output has not delivered yet wait in storage.path on the "
        "node disk. 5: the output pushes records to Loki on port 3100 and retries from the "
        "buffer while Loki is down."),
        cell_w=200, cell_h=104, top=34)
    f.lane(0, "Talks to")
    f.lane(1, "Fluent Bit")
    f.lane(2, "Node disk")
    # what the pod reads from and sends to
    f.card("logs", 0, 0, "Log files", "/var/log/containers", w=0.74)
    f.card("api", 1, 0, "API server", ":443", w=0.74)
    f.card("loki", 2, 0, "Loki", ":3100", style="accent", w=0.74)
    # the pipeline inside the pod
    f.card("tail", 0, 1, "tail input", "multiline: cri", style="accent", w=0.74)
    f.card("kube", 1, 1, "kubernetes", "adds pod metadata", style="accent", w=0.74)
    f.card("out", 2, 1, "loki output", "match: *", style="accent", w=0.74)
    # state that outlives the pod
    f.card("db", 0, 2, "Position DB", "tail.db", w=0.74)
    f.card("chunks", 2, 2, "Buffer chunks", "storage.path", w=0.74)
    # the path of one line
    f.arrow("logs", "tail", "1 read")
    f.arrow("tail", "kube", "2", style="flow_acc")
    f.arrow("kube", "api", "3 lookup")
    f.arrow("kube", "out", "4", style="flow_acc")
    f.arrow("out", "loki", "5 push", style="flow_acc")
    # state
    f.arrow("tail", "db", "saves offset", style="dashed")
    f.arrow("out", "chunks", "unsent chunks", style="dashed")
    f.note(1.37, 2.28, "both outlive the pod", anchor="middle")
    f.note(1.37, 2.46, "when kept on a hostPath", anchor="middle")
    f.legend("accent", "the pipeline and where logs end up")
    f.legend("flow_acc", "one line, in order")
    f.legend("flow", "reads, lookups, saved state")
    return f

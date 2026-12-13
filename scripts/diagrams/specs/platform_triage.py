"""Platform Triage: a symptom at the entry proxy traced down three layers to its cause."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A user request fails with 503 Service Unavailable. The load balancer returned it because it "
        "has no healthy backend. 1: the backend pods are in CrashLoopBackOff. 2: they crash because "
        "the database refuses their connections. 3: the database refuses connections because its "
        "disk is full. The user sees the symptom at the entry proxy, three layers above the cause. "
        "Beside each layer is its first check: which proxy returned the error, the previous "
        "container log, the database connection count, and disk usage and claim events."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Entry proxy")
    f.lane(1, "Workload")
    f.lane(2, "Database")
    f.lane(3, "Storage")
    f.card("user", 0, 0, "User", "GET /report", w=0.82)
    f.card("lb", 1, 0, "Load balancer", "503: no backend", style="bad", w=0.82)
    f.card("pods", 1, 1, "Backend pods", "CrashLoopBackOff", style="bad", w=0.82)
    f.card("db", 1, 2, "Database", "refuses connections", style="bad", w=0.82)
    f.card("disk", 1, 3, "Database disk", "100% full", style="accent", w=0.82)
    f.card("c0", 2, 0, "Which proxy?", "proxy error log", w=0.82)
    f.card("c1", 2, 1, "Previous log", "logs --previous", w=0.82)
    f.card("c2", 2, 2, "Connections", "pg_stat_activity", w=0.82)
    f.card("c3", 2, 3, "Disk usage", "df -h, pvc events", w=0.82)
    f.arrow("user", "lb", "request")
    f.arrow("lb", "pods", "1", style="flow_acc")
    f.arrow("pods", "db", "2", style="flow_acc")
    f.arrow("db", "disk", "3", style="flow_acc")
    f.note(0.06, 3.3, "3 layers below the 503")
    f.legend("accent", "the cause")
    f.legend("bad", "a symptom")
    f.legend("flow_acc", "triage path, in order")
    f.legend("neutral", "first check per layer")
    return f

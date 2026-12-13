"""SPIRE: who dials whom between the server, the agents and the workloads."""
from pfmfig import Flow

ALT = (
    "SPIRE in one trust domain, example.org, in three lanes: node 1, the server host, and "
    "node 2. 1: you run the spire-server CLI on the server host to write registration entries. "
    "The SPIRE server holds the CA keys and keeps registration entries and attested agents in "
    "its datastore. 2: on each node a SPIRE agent dials the server on port 8081 to attest the "
    "node and sync the entries it may issue, and caches their SVIDs. 3: a workload on that node "
    "calls its local agent's Workload API over a Unix socket, presents no secret, and receives "
    "its SVID and trust bundle once the agent attests it. Workloads never talk to the server."
)


def build():
    f = Flow(760, alt=ALT, cell_w=195, cell_h=100, top=34)
    f.lane(0, "Node 1")
    f.lane(1, "Server host")
    f.lane(2, "Node 2")
    # node 1: workload and its local agent
    f.card("wl1", 0, 0, "workload", "no secret", w=0.72)
    f.card("ag1", 1, 0, "spire-agent", "caches SVIDs", style="accent", w=0.72)
    # server host: you, the server, its datastore
    f.card("you", 0, 1, "you", "registers entries", w=0.72)
    f.card("srv", 1, 1, "spire-server", ":8081, CA keys", style="accent", w=0.72)
    f.card("db", 2, 1, "datastore", "entries, agents", w=0.72)
    # node 2: the same pair
    f.card("wl2", 0, 2, "workload", "no secret", w=0.72)
    f.card("ag2", 1, 2, "spire-agent", "caches SVIDs", style="accent", w=0.72)
    # who dials whom, numbered in the order a new workload gets its identity
    f.arrow("you", "srv", "1 CLI")
    f.arrow("srv", "db", "store")
    f.arrow("ag1", "srv", "2 attest", style="flow_acc")
    f.arrow("ag2", "srv", "2 attest", style="flow_acc")
    f.arrow("wl1", "ag1", "3 API", style="flow_acc")
    f.arrow("wl2", "ag2", "3 API", style="flow_acc")
    f.note(1.92, 0.3, "workloads never")
    f.note(1.92, 0.48, "talk to the server")
    f.legend("accent", "SPIRE server and agents")
    f.legend("flow_acc", "dials for an identity")
    f.legend("flow", "admin and storage")
    return f

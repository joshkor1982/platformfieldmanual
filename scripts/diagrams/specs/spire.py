"""SPIRE: who dials whom between the server, the agents and the workloads."""
from pfmfig import Scene

ALT = (
    "SPIRE in one trust domain, example.org, as a site plan. You run the spire-server CLI on the "
    "server host to write registration entries. The SPIRE server holds the CA keys and keeps "
    "registration entries and attested agents in its datastore. On each of two nodes a SPIRE "
    "agent dials the server on port 8081 to attest the node and sync the entries it may issue, "
    "and caches their SVIDs. A workload on that node calls its local agent's Workload API over a "
    "Unix socket, presents no secret, and receives its SVID and trust bundle once the agent "
    "attests it. Workloads never talk to the server."
)


def at(u, v, kind_w=1.0):
    """Ground corner for a shape whose center sits at screen column u, screen row v.
    u moves straight right on the page, v straight down, so links between shapes on one
    row run level and their labels never sit on the line."""
    return u + v - kind_w / 2, v - u - kind_w / 2


def build():
    s = Scene(760, alt=ALT)
    # zones, in ground coordinates, around the shapes they hold
    s.zone(1.2, -4.9, 1.8, 1.8, "You", label_at="right")
    s.zone(-4.3, -0.8, 6.0, 4.0, "Server")
    s.zone(0.0, 5.2, 3.4, 7.3, "Node 1")
    s.zone(5.2, 0.0, 7.3, 3.4, "Node 2", label_at="right")
    # you, above and to the right of the server
    s.add("you", *at(3.0, -1.1, 0.5), "person", "you", style="neutral", sub="register entries")
    # server and its datastore
    s.add("srv", *at(0.0, 0.0), "server", "spire-server", sub=":8081, CA keys")
    s.add("db", *at(-3.0, -0.4), "db", "datastore", style="neutral", sub="entries, agents")
    # one agent and one workload per node, fanned out below the server
    s.add("ag1", *at(-2.7, 3.6), "node", "spire-agent", sub="caches SVIDs")
    s.add("wl1", *at(-4.7, 6.6, 0.55), "pod", "workload", style="neutral", sub="Workload API")
    s.add("ag2", *at(2.7, 3.6), "node", "spire-agent", sub="caches SVIDs")
    s.add("wl2", *at(4.7, 6.6, 0.55), "pod", "workload", style="neutral", sub="Workload API")
    # who dials whom
    s.link("you", "srv", lift=0.9)
    s.link("srv", "db", lift=0.6)
    s.link("ag1", "srv", style="flow_acc", lift=0.9)
    s.link("ag2", "srv", style="flow_acc", lift=0.9)
    s.link("wl1", "ag1", style="flow_acc", lift=0.4)
    s.link("wl2", "ag2", style="flow_acc", lift=0.4)
    s.legend("accent", "SPIRE server and agents")
    s.legend("neutral", "callers and storage")
    s.legend("flow_acc", "dials for an identity")
    s.legend("flow", "admin and storage")
    return s

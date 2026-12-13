"""etcd: the path of one write through a three-member cluster, and why 2 of 3 is enough."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One write through a three-member etcd cluster. 1: the client, here the Kubernetes API "
        "server, sends a put to the leader on the client port, 2379. The leader, member 1, appends "
        "the write to its write-ahead log (WAL) on disk. If the client reaches a follower instead, the "
        "follower forwards the write to the leader. 2: the leader replicates the write to the "
        "followers on the peer port, 2380. 3: member 2 appends it to its own WAL and acknowledges. "
        "The leader and member 2 now hold the write on disk, which is 2 of 3 members, a majority, so "
        "the leader commits it and applies it to the keyspace as a new revision. 4: the client gets "
        "its answer with that revision. Member 3 is slow or down and the write does not wait for it; "
        "it catches up from the leader later."),
        cell_w=190, cell_h=104, top=34)
    f.lane(0, "Client")
    f.lane(1, "Leader")
    f.lane(2, "Followers")
    f.card("client", 0, 0, "API server", "put key", w=0.82)
    f.card("reply", 2, 0, "Answer", "OK, new revision", w=0.82)
    f.card("leader", 0, 1, "Member 1", "appends to its WAL", style="accent", w=0.82)
    f.card("commit", 2, 1, "Leader commits", "2 of 3 on disk", style="accent", w=0.82)
    f.card("m2", 1, 2, "Member 2", "appends to WAL", w=0.82)
    f.card("m3", 0, 2, "Member 3", "slow or down", style="ghost", w=0.82)
    f.arrow("client", "leader", "1 :2379", style="flow_acc")
    f.arrow("leader", "m2", "2 :2380", style="flow_acc", route="h")
    f.arrow("leader", "m3", "2", style="dashed")
    f.arrow("m2", "commit", "3 ack", style="flow_acc", route="h")
    f.arrow("commit", "reply", "4", style="flow_acc")
    f.legend("accent", "the leader and the write path")
    f.legend("ghost", "a member the write does not wait for")
    return f

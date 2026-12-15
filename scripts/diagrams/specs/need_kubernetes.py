"""Do You Need Kubernetes?: a cluster stretched across three sites, and what quorum does when one site is cut off."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One Kubernetes cluster stretched across three sites, A, B and C, in three lanes, with "
        "one control plane member and its etcd vote at each site. The members keep etcd in step "
        "over the wide-area link. The link to site C drops. Sites A and B still hold 2 of 3 "
        "votes, a majority, so they keep working and accept changes. Site C holds 1 of 3 votes, "
        "so its member is frozen: no deploys and no rescheduling. The workers at site C keep "
        "running their pods. After the default 300-second toleration for an unreachable node "
        "expires, the control plane at A and B can evict site C's pods, and their workload "
        "controllers create replacements at sites A and B if they have room."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Site A")
    f.lane(1, "Site B")
    f.lane(2, "Site C, cut off")
    # one control plane member, and its etcd vote, per site
    f.card("cpA", 0, 0, "Control plane", "etcd vote", style="accent", w=0.72)
    f.card("cpB", 0, 1, "Control plane", "etcd vote", style="accent", w=0.72)
    f.card("cpC", 0, 2, "Control plane", "1 of 3, frozen", style="ghost", w=0.72)
    # the pods: replacements on the side that kept quorum, the old pods at site C
    f.card("rA", 2, 0, "Replacement pods", "after eviction", style="ghost", w=0.72)
    f.card("rB", 2, 1, "Replacement pods", "after eviction", style="ghost", w=0.72)
    f.card("wC", 2, 2, "Workers", "pods keep running", w=0.72)
    # etcd peers over the wide-area link
    f.arrow("cpA", "cpB", "2 of 3 votes", style="flow_acc")
    f.arrow("cpB", "cpC", "link down", style="bad")
    # the majority side reschedules site C's pods
    f.arrow("cpA", "rA", "starts", style="dashed")
    f.arrow("cpB", "rB", "starts", style="dashed")
    f.legend("accent", "members that keep quorum")
    f.legend("ghost", "frozen member, or new pods")
    f.legend("bad", "broken wide-area link")
    return f

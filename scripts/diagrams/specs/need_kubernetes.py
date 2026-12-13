"""Do You Need Kubernetes?: a cluster stretched across three sites, and what quorum does when one site is cut off."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "One Kubernetes cluster stretched across three sites, A, B and C, drawn as three strips "
        "with one control plane member and its etcd vote at each site. The members keep etcd in "
        "step over the wide-area link. The link to site C drops. Sites A and B still hold 2 of 3 "
        "votes, a majority, so they keep working and accept changes. Site C holds 1 of 3 votes, "
        "so its member is frozen: no deploys and no rescheduling. The workers at site C keep "
        "running their pods. After 5 minutes, by default, the control plane at A and B treats "
        "site C's pods as lost and starts replacement pods at sites A and B if they have room."))
    # three parallel strips, one per site, joined at the right by the control plane members
    s.zone(0, 0.0, 7.6, 2.0, "Site A")
    s.zone(0, 3.6, 7.6, 2.0, "Site B")
    s.zone(0, 7.2, 7.6, 2.0, "Site C, cut off")
    # one control plane member, and its etcd vote, per site
    s.add("cpA", 5.8, 0.5, "server", "control plane", sub="etcd vote")
    s.add("cpB", 5.8, 4.1, "server", "control plane", sub="etcd vote")
    s.add("cpC", 5.8, 7.7, "server", "control plane", style="ghost", sub="frozen")
    # the pods: replacements on the side that kept quorum, the old pods at site C
    s.add("rA", 0.8, 0.4, "stack", "replacements", style="ghost", sub="after 5 min")
    s.add("rB", 0.8, 4.0, "stack", "replacements", style="ghost", sub="after 5 min")
    s.add("wC", 0.8, 7.6, "stack", "workers", style="neutral", sub="pods keep running")
    # etcd peers over the wide-area link
    s.link("cpB", "cpA", style="flow_acc", both=True, lift=0.75)
    s.link("cpC", "cpB", style="bad", both=True, lift=0.75)
    s.note(5.69, 2.35, "2 of 3 votes", z=0.75, anchor="end")
    s.note(5.66, 5.91, "link down", z=0.75, anchor="end")
    s.legend("accent", "members that keep quorum")
    s.legend("ghost", "frozen member, or new pods")
    s.legend("bad", "broken wide-area link")
    return s

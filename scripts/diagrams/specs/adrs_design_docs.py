"""ADRs and Design Docs: a design doc produces ADRs, and each ADR's status line carries its life."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How a decision record moves through its statuses. A design doc explores bigger work; when one "
        "of its questions is settled, the team records it as an ADR with status Proposed and lists it "
        "in the doc's Decisions section. Review ends in one of two statuses: Rejected, kept with the "
        "reason so the proposal does not return without new facts, or Accepted, which puts the "
        "decision in force so code and reviews follow it. The decision text of an accepted ADR never "
        "changes; only its status line does. If it no longer applies and nothing replaces it, it "
        "becomes Deprecated. If a later ADR replaces it, it becomes Superseded, and its status line "
        "names the newer ADR, here ADR-0011, which is now the one in force."),
        cell_w=196, cell_h=100, top=34)
    f.lane(0, "Design doc")
    f.lane(1, "ADR status", rows=2)
    f.card("doc", 0, 0, "Design doc", "lists its ADRs", w=0.66)
    f.card("prop", 0, 1, "Proposed", "under review", w=0.66)
    f.card("acc", 1, 1, "Accepted", "in force", style="accent", w=0.66)
    f.card("sup", 2, 1, "Superseded", "by ADR-0011", w=0.66)
    f.card("rej", 0, 2, "Rejected", "reason kept", w=0.66)
    f.card("dep", 1, 2, "Deprecated", "no successor", w=0.66)
    f.card("new", 2, 2, "ADR-0011", "now in force", style="accent", w=0.66)
    f.arrow("doc", "prop", "records")
    f.arrow("prop", "acc", "agreed", style="flow_acc")
    f.arrow("prop", "rej", "declined")
    f.arrow("acc", "sup", "replaced")
    f.arrow("acc", "dep", "retired")
    f.arrow("sup", "new", "names")
    f.note(1.0, 0.36, "an accepted ADR's text never changes;")
    f.note(1.0, 0.54, "only its status line does")
    f.legend("accent", "in force: code follows it")
    f.legend("neutral", "proposed or no longer in force")
    f.legend("flow", "status change")
    return f

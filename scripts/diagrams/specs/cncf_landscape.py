"""CNCF Landscape: the maturity ladder a hosted project climbs, and how it differs from a landscape listing."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The CNCF maturity ladder. A product on the landscape map got there through a pull "
        "request reviewed against the map's inclusion guidelines; it had no TOC review and has no"
        " level. A hosted project enters at Sandbox when the Technical Oversight Committee (TOC) "
        "accepts it. A TOC vote moves it to Incubating once it has at least three verified "
        "adopters, a security self-assessment and documented governance. A second TOC vote moves "
        "it to Graduated once it has verified production adopters, maintainers from at least two "
        "organizations and a third-party security review. From any level, the TOC can retire a "
        "project to Archived, usually when its maintainers leave; the code stays readable but "
        "nobody is accountable for it. This manual covers the incubating and graduated projects."),
        cell_w=196, cell_h=104, top=34)
    f.lane(0, "Landscape map")
    f.lane(1, "Hosted by CNCF")
    f.lane(2, "Retired")
    f.card("logo", 0, 0, "Listed product", "added by a PR", style="ghost", w=0.62)
    f.note(1.02, 0.36, "no TOC review, no level")
    f.card("sandbox", 0, 1, "Sandbox", "accepted idea", w=0.62)
    f.card("incub", 1, 1, "Incubating", "3+ adopters", style="accent", w=0.62)
    f.card("grad", 2, 1, "Graduated", "2+ orgs, audit", style="accent", w=0.62)
    f.card("arch", 1, 2, "Archived", "read-only, no support", w=0.62)
    f.arrow("sandbox", "incub", "TOC vote", style="flow_acc")
    f.arrow("incub", "grad", "TOC vote", style="flow_acc")
    f.arrow("sandbox", "arch", "", style="dashed", route="v")
    f.arrow("incub", "arch", "TOC retires", style="dashed")
    f.arrow("grad", "arch", "", style="dashed", route="v")
    f.note(-0.72, 2.5, "usually when the")
    f.note(-0.72, 2.68, "maintainers leave")
    f.legend("accent", "covered in this manual")
    f.legend("flow_acc", "TOC vote moves it up")
    f.legend("neutral", "not covered")
    return f

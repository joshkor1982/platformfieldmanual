"""Delivery discipline: one gated path from a commit to production, with the controls that hold it."""
from pfmfig import Flow


def build():
    f = Flow(800, alt=(
        "A change moving left to right through one path. A commit on the trunk carries its own test. "
        "A continuous-integration gate runs that test and a review; if it is red, all feature work "
        "stops until it is green. The one pipeline is the only route to every environment and decides "
        "releasability. It promotes a single immutable artifact, with configuration beside it, into "
        "production. A rollback switch sits under production, available on demand, as long as the data "
        "contract lets the old version read what the new one wrote."),
        cell_w=167, cell_h=100, top=34)
    f.lane(0, "One path")
    f.lane(1, "Controls")
    f.card("commit", 0, 0, "Commit", "with test", style="accent", w=0.9)
    f.card("ci", 1, 0, "CI gate", "tests + review", style="accent", w=0.9)
    f.card("pipeline", 2, 0, "Pipeline", "only path", style="accent", w=0.9)
    f.card("prod", 3, 0, "Production", "immutable", style="accent", w=0.9)
    f.card("redstop", 1, 1, "Stop on red", "until green", w=0.9)
    f.card("rollback", 3, 1, "Rollback", "on demand", w=0.9)
    f.arrow("commit", "ci", "1", style="flow_acc")
    f.arrow("ci", "pipeline", "2", style="flow_acc")
    f.arrow("pipeline", "prod", "3", style="flow_acc")
    f.arrow("ci", "redstop", "if red", route="v")
    f.arrow("rollback", "prod", "switch", route="v")
    f.legend("accent", "the one path to production")
    f.legend("flow_acc", "promote, in order")
    f.legend("flow", "a control acting on the path")
    return f

"""Coding agent team: a gated delivery pipeline with the gates that stop a bad change."""
from pfmfig import Flow


def build():
    f = Flow(800, alt=(
        "A coding agent team as two lanes. The top lane is the pipeline, four stages in order: "
        "Specify writes intent and acceptance criteria, Plan cuts the work into slices with tests "
        "first, Build works red then green then refactor, and Ship opens a pull request with the "
        "evidence. The bottom lane is the gates. A human approves the specification before any code "
        "is written. A review gate below Build blocks the commit until a review passes for the exact "
        "diff, and every bypass is logged. An evaluation harness below Ship scores the reviewer "
        "against seeded defects, so you know the gate itself works. Each stage hands the next a "
        "concrete artifact, so a wrong turn shows up where it is cheapest to fix."),
        cell_w=167, cell_h=100, top=34)
    f.lane(0, "Pipeline")
    f.lane(1, "Gates")
    # the pipeline, left to right
    f.card("specify", 0, 0, "Specify", "intent", style="accent", w=0.9)
    f.card("plan", 1, 0, "Plan", "slices + tests", style="accent", w=0.9)
    f.card("build", 2, 0, "Build", "test-first", style="accent", w=0.9)
    f.card("ship", 3, 0, "Ship", "PR + evidence", style="accent", w=0.9)
    # the gates beneath the stages they guard
    f.card("approve", 0, 1, "Human approval", "before code", w=0.9)
    f.card("gate", 2, 1, "Review gate", "exact diff", w=0.9)
    f.card("eval", 3, 1, "Eval harness", "tiers + filter", w=0.9)
    # stage order
    f.arrow("specify", "plan", "1", style="flow_acc")
    f.arrow("plan", "build", "2", style="flow_acc")
    f.arrow("build", "ship", "3", style="flow_acc")
    # gates acting on their stages
    f.arrow("approve", "specify", "approve", route="v")
    f.arrow("gate", "build", "commit", route="v")
    f.arrow("ship", "eval", "score", route="v")
    f.legend("accent", "the pipeline, in order")
    f.legend("flow_acc", "stage order")
    f.legend("flow", "a gate acting on a stage")
    return f

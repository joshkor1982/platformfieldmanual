"""Software Teams: the path of one small change, from the team board through trunk to users."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The path of one small change. 1: a developer pulls an item from the Ready column into "
        "In progress, where a WIP limit caps how many items are open. 2: the work becomes a small "
        "commit on a branch that lives for hours, not weeks. 3: it goes to review as ship, show "
        "or ask. 4: it merges into trunk, the one shared mainline, and the ten-minute CI build "
        "runs. If the build fails, the team fixes or reverts within minutes. 5: a green build "
        "deploys to production with the feature flag off. 6: switching the flag on releases the "
        "feature without deploying again. Change lead time runs from commit to deploy; cycle "
        "time runs from pull to release."),
        cell_w=208, cell_h=100, top=34)
    f.lane(0, "Board")
    f.lane(1, "Mainline")
    f.lane(2, "Production")
    f.card("ready", 0, 0, "Ready", "set at planning", w=0.7)
    f.card("wip", 1, 0, "In progress", "WIP-limited", w=0.7)
    f.card("change", 2, 0, "Small change", "hours, not weeks", w=0.7)
    f.card("review", 2, 1, "Review", "ship, show, ask", w=0.7)
    f.card("trunk", 1, 1, "Trunk + CI", "10-minute build", style="accent", w=0.7)
    f.card("red", 0, 1, "Red build", "fix or revert", style="bad", w=0.7)
    f.card("deploy", 1, 2, "Deploy", "flag off", w=0.7)
    f.card("release", 2, 2, "Release", "flag on", style="accent", w=0.7)
    f.arrow("ready", "wip", "1 pull")
    f.arrow("wip", "change", "2 commit")
    f.arrow("change", "review", "3")
    f.arrow("review", "trunk", "4 merge", style="flow_acc")
    f.arrow("trunk", "deploy", "5 green", style="flow_acc")
    f.arrow("deploy", "release", "6 switch", style="flow_acc")
    f.arrow("trunk", "red", "fails", style="bad")
    f.note(0.0, 2.3, "lead time:")
    f.note(0.0, 2.46, "commit to deploy")
    f.note(0.0, 2.7, "cycle time:")
    f.note(0.0, 2.86, "pull to release")
    f.legend("accent", "the mainline and the release")
    f.legend("flow", "one change, in order")
    f.legend("bad", "a failed build")
    return f

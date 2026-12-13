"""Executable Standards: the layers one change passes through, and what each layer catches."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The path of one change through four layers of checks. 1: a person or coding agent commits, "
        "and pre-commit hooks give feedback in seconds, but git commit --no-verify skips them. "
        "2: the push starts CI, which runs scripts/check_all.sh from the pull request branch. "
        "3: CI then runs the base branch's copy of the test guard, which the pull request cannot edit. "
        "4: the repository host's ruleset requires that check to pass and requires code owner review "
        "for changes to the rules and the gate. 5: only then does the change merge to main. "
        "6: after deploy, platform controls such as admission control and least-privilege identities "
        "refuse what the rules forbid, even if a repository check was bypassed."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Local hooks")
    f.lane(1, "CI gate")
    f.lane(2, "Host lock")
    f.lane(3, "Platform")
    f.card("commit", 0, 0, "Commit", "person or agent", w=0.82)
    f.card("hooks", 1, 0, "pre-commit hooks", "seconds, optional", w=0.82)
    f.card("all", 1, 1, "check_all.sh", "the PR's own copy", style="accent", w=0.82)
    f.card("guard", 2, 1, "Test guard", "base branch copy", style="accent", w=0.82)
    f.card("rules", 2, 2, "Ruleset", "check + code owners", style="accent", w=0.82)
    f.card("main", 1, 2, "main", "the change merges", w=0.82)
    f.card("plat", 1, 3, "Platform controls", "admission, identity", w=0.82)
    f.arrow("commit", "hooks", "1")
    f.arrow("hooks", "all", "2 push")
    f.arrow("commit", "all", "--no-verify", style="dashed", route="v")
    f.arrow("all", "guard", "3", style="flow_acc")
    f.arrow("guard", "rules", "4", style="flow_acc")
    f.arrow("rules", "main", "5", style="flow_acc")
    f.arrow("main", "plat", "6 deploy")
    f.note(1.92, 0.42, "skippable: feedback only")
    f.note(1.92, 3.36, "holds even if a repo")
    f.note(1.92, 3.54, "check is bypassed")
    f.legend("accent", "a gate the change cannot skip")
    f.legend("flow_acc", "the required path")
    f.legend("flow", "a step, in order")
    return f

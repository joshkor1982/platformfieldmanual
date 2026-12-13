"""Reviewing Pull Requests: the merged tree is not the branch the checks and approvals saw."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Where a pull request's claims come from and what actually lands. The pull request branch "
        "starts at the merge base, the newest commit it shares with main. A reviewer approved an "
        "early commit on the branch; the author then pushed again, and the CI checks ran on that "
        "newer head commit. Meanwhile main gained 40 commits of its own. Merging combines main "
        "today with the pull request's changes into the merged tree, which no check and no "
        "reviewer has seen yet, so that merged tree is what you build and test."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "main")
    f.lane(1, "After merge")
    f.lane(2, "PR branch")
    f.card("base", 0, 0, "Merge base", "newest shared commit", w=0.74)
    f.card("main", 1, 0, "main today", "+40 commits since", w=0.74)
    f.card("tree", 2, 1, "Merged tree", "main + change: test here", style="accent", w=0.74)
    f.card("appr", 0, 2, "Approved commit", "a review saw this", w=0.74)
    f.card("head", 1, 2, "PR head", "pushed later, CI ran here", w=0.74)
    f.arrow("base", "main")
    f.arrow("base", "appr")
    f.arrow("appr", "head")
    f.arrow("main", "tree", "", style="flow_acc", route="h")
    f.arrow("head", "tree", "", style="flow_acc", route="h")
    f.note(0.5, 1.3, "green checks and approvals")
    f.note(0.5, 1.48, "never saw the merged tree")
    f.legend("accent", "what will land on main: build and test it")
    f.legend("flow", "commits, oldest first")
    return f

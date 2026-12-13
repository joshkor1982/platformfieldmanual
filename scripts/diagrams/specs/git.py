"""Git: the four places a change passes through, and the commands that move it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The four places a change lives in Git, top to bottom: the working tree, the index, "
        "the repository in .git/ and a remote. 1: git add copies a change from the working tree "
        "into the index. 2: git commit records the index as a new commit on the local branch main. "
        "3: git push sends the new commits to the remote origin. 4: git fetch copies the remote's "
        "new commits into the remote-tracking branch origin/main. 5: git merge or git rebase brings "
        "those commits into main. Steps 1, 2 and 5 work offline; only push and fetch use the network. "
        "git pull is fetch followed by merge or rebase."),
        cell_w=190, cell_h=100)
    f.lane(0, "Your machine", rows=3)
    f.lane(3, "Remote")
    f.card("wt", 0, 0, "Working tree", "the files you edit")
    f.card("idx", 0, 1, "Index", "the next commit")
    f.card("main", 0, 2, "main", "local branch in .git/", style="accent")
    f.card("track", 1.35, 2, "origin/main", "remote at last fetch")
    f.card("origin", 2.05, 3, "origin", "another clone")
    f.arrow("wt", "idx", "1 add", style="flow_acc")
    f.arrow("idx", "main", "2 commit", style="flow_acc")
    f.arrow("main", "origin", "3 push", style="flow_acc", route="v")
    f.arrow("origin", "track", "4 fetch", route="v")
    f.arrow("track", "main", "5 merge")
    f.note(1.0, 0.3, "steps 1, 2 and 5 need no network")
    f.note(1.0, 0.48, "pull = fetch, then merge or rebase")
    f.legend("accent", "your branch, where commits land")
    f.legend("flow_acc", "the daily loop")
    f.legend("flow", "bringing in others' work")
    return f

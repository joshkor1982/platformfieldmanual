"""Testing: the order CI runs checks in, cheapest and fastest first, and what each failure blocks."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The order a change meets its tests, cheapest and fastest first. 1: before the push, "
        "pre-commit hooks run format and lint checks in seconds. 2: on the pull request, the fast "
        "stage builds, runs static analysis and unit tests in under 5 minutes. 3: the medium stage "
        "runs integration, contract and image tests in under 15 minutes. Both pull request stages "
        "block the merge. 4: after merge, the change deploys to a staging or ephemeral environment "
        "for smoke and end-to-end tests in under 30 minutes, which blocks promotion. 5: every deploy "
        "runs a smoke test and canary analysis, and a failure there triggers a rollback to the "
        "previous version. Separately, scheduled jobs run fuzzing, mutation testing, soak tests and "
        "chaos experiments for hours, and open an issue with an owner instead of blocking a merge."),
        cell_w=200, cell_h=104, top=34)
    f.lane(0, "Before merge")
    f.lane(1, "After merge")
    f.lane(2, "Scheduled")
    f.card("pre", 0, 0, "Pre-commit", "lint, seconds", w=0.72)
    f.card("fast", 1, 0, "PR: unit tests", "< 5 min", style="accent", w=0.72)
    f.card("med", 2, 0, "PR: integration", "< 15 min", style="accent", w=0.72)
    f.card("post", 2, 1, "Staging e2e", "< 30 min", style="accent", w=0.72)
    f.card("dep", 1, 1, "Every deploy", "smoke, canary", style="accent", w=0.72)
    f.card("back", 0, 1, "Roll back", "previous version", style="bad", w=0.72)
    f.card("sched", 0, 2, "Scheduled jobs", "fuzz, mutation", w=0.72)
    f.card("issue", 1, 2, "Open an issue", "owner, deadline", w=0.72)
    f.arrow("pre", "fast", "1 push", style="flow_acc")
    f.arrow("fast", "med", "2 pass", style="flow_acc")
    f.arrow("med", "post", "3 merge", style="flow_acc")
    f.arrow("post", "dep", "4 promote", style="flow_acc")
    f.arrow("dep", "back", "5 fails", style="bad")
    f.arrow("sched", "issue", "finding")
    f.note(2.0, 2.26, "takes hours;")
    f.note(2.0, 2.44, "never blocks a merge")
    f.legend("accent", "gates the change")
    f.legend("flow_acc", "the path of one change")
    f.legend("bad", "failure at deploy")
    return f

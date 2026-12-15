"""Lula: how each of the two Lulas checks a control, the current Lula on pull requests and Lula 1 in CI."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How the two Lulas check a control. Current Lula: a pull request edits code wrapped in "
        "@lulaStart and @lulaEnd comments; lula2 crawl compares each annotated block at the base "
        "and head commits and posts a GitHub review that requests changes, so a person judges the"
        " change. Lula 1: a component definition claims control sc-8 and links to a validation; "
        "lula validate runs the validation's file domain and OPA provider and appends a satisfied"
        " or not-satisfied result to assessment-results.yaml, exiting 0 either way when the run "
        "completes; lula evaluate compares the newest result with the threshold result and exits "
        "1 when the control got worse, which fails CI."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Current Lula")
    f.lane(1, "Lula 1", rows=2)
    f.card("pr", 0, 0, "Pull request", "@lulaStart block", w=0.74)
    f.card("crawl", 1, 0, "lula2 crawl", "base vs head", style="accent", w=0.74)
    f.card("review", 2, 0, "GitHub review", "Request changes", w=0.74)
    f.arrow("pr", "crawl", "on PR")
    f.arrow("crawl", "review", "posts")
    f.card("comp", 0, 1, "component.yaml", "claims sc-8", w=0.74)
    f.card("val", 1, 1, "validation.yaml", "file + OPA rule", w=0.74)
    f.card("res", 2, 1, "Results file", "threshold + new", w=0.74)
    f.card("eval", 2, 2, "lula evaluate", "new vs threshold", style="accent", w=0.74)
    f.card("fail", 1, 2, "CI fails", "exit 1", style="bad", w=0.74)
    f.arrow("comp", "val", "links")
    f.arrow("val", "res", "validate")
    f.arrow("res", "eval", "", style="flow_acc")
    f.arrow("eval", "fail", "worse", style="bad")
    f.note(0.08, 2.28, "validate exits 0")
    f.note(0.08, 2.46, "either way; only")
    f.note(0.08, 2.64, "evaluate gates CI")
    f.legend("accent", "the step that judges")
    f.legend("flow", "evidence passed along")
    f.legend("bad", "the gate that fails CI")
    return f

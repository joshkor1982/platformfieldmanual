"""Platform Patterns: how one symptom leads through an anti-pattern card to the pattern that replaces it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How to use the catalog, with one worked example. You notice a symptom: staging and "
        "production show different image digests for the same commit. 1: the symptom matches the "
        "anti-pattern card Rebuilding per Environment, which explains why it happens. 2: the card "
        "gives the fix: build once, record the digest and promote it. 3: the card names the pattern "
        "that replaces it, Build Once, Promote the Same Digest. 4: you check that pattern card's When "
        "not to use it line against your own situation. 5: its Learn more link takes you to the "
        "manual section that teaches you to build it."),
        cell_w=196, cell_h=104, top=34)
    f.lane(0, "Anti-pattern")
    f.lane(1, "Pattern")
    f.card("sym", 0, 0, "Symptom you see", "digests differ", w=0.74)
    f.card("anti", 1, 0, "Rebuilding per\nEnvironment", "why it happens", style="bad", w=0.74)
    f.card("fix", 2, 0, "The fix", "build once, promote", w=0.74)
    f.card("pat", 2, 1, "Build Once, Promote\nthe Same Digest", "the pattern instead", style="accent", w=0.74)
    f.card("when", 1, 1, "When not to use it", "check your case", w=0.74)
    f.card("learn", 0, 1, "Learn more", "the in-depth manual", w=0.74)
    f.arrow("sym", "anti", "1")
    f.arrow("anti", "fix", "2")
    f.arrow("fix", "pat", "3 replace", style="flow_acc")
    f.arrow("pat", "when", "4", style="flow_acc")
    f.arrow("when", "learn", "5", style="flow_acc")
    f.legend("bad", "anti-pattern: looks reasonable, causes harm")
    f.legend("accent", "pattern that replaces it")
    f.legend("flow", "reading order")
    return f

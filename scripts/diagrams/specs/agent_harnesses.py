"""Harnesses, Graphs, and Loops: one pass of the agent loop and how a run ends."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The agent loop. The harness, your code, keeps the transcript of every message so far. "
        "1: it sends the whole transcript to the model, which keeps nothing between calls. "
        "2: the model replies. The harness checks the reply: if it asks for tools and no budget "
        "has run out, 3: the harness runs each requested tool, and 4: appends each result to the "
        "transcript, then sends it all again. 5: the run stops when a reply asks for no tools, or "
        "when a cap fires: the step cap, the token budget, the time budget, the repeat detector "
        "or the external kill switch."),
        cell_w=195, cell_h=112, top=34)
    f.lane(0, "Model")
    f.lane(1, "Harness")
    f.lane(2, "Tools", rows=0.8)
    f.card("model", 1, 0, "Model call", "stateless: reads it all", h=0.55)
    f.card("tx", 0, 1, "Transcript", "every message so far", style="accent", h=0.55)
    f.card("check", 1, 1, "Check the reply", "tool calls? budgets?", style="accent", h=0.55)
    f.card("stop", 2, 1, "Stop the run", "no tool calls, or a cap", h=0.55)
    f.card("tool", 1, 2, "Run each tool", "errors return as text", h=0.55)
    f.arrow("tx", "model", "1 send all", style="flow_acc", route="v")
    f.arrow("model", "check", "2 reply", style="flow_acc")
    f.arrow("check", "tool", "3 tool calls", style="flow_acc")
    f.arrow("tool", "tx", "4 append result", style="flow_acc", route="h")
    f.arrow("check", "stop", "5")
    f.note(2.04, 1.72, "caps: steps, tokens,")
    f.note(2.04, 1.86, "time, repeats, kill switch")
    f.legend("accent", "the harness: your code")
    f.legend("flow_acc", "one pass of the loop")
    f.legend("flow", "how a run ends")
    return f

"""LLMs and Agents: one tool call, where your code enforces, and where untrusted text enters."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One tool call in an agent loop. 1: the harness, your code, sends the context to the model: "
        "the prompt, the tool declarations and every earlier result. 2: the model replies with text "
        "that names a tool and its arguments; it runs nothing itself. 3: your code checks the call "
        "against deny rules and a scoped token, and only then runs the tool against a file, an API "
        "or a command. 4: the result returns to the context for the next call. A tool result can "
        "carry text planted in a web page or an issue, and the model cannot tell that text from "
        "your instructions. Actions that leave the machine, such as a merge, a send or a deploy, "
        "go through a human gate that also runs as code."),
        cell_w=195, cell_h=108, top=34)
    f.lane(0, "Model")
    f.lane(1, "Harness")
    f.lane(2, "Systems")
    f.card("model", 1, 0, "Model", "emits text, runs nothing", h=0.56)
    f.card("ctx", 0, 1, "Context", "prompt, tools, results", h=0.56)
    f.card("check", 1, 1, "Permission check", "deny rules, token", style="accent", h=0.56)
    f.card("human", 2, 1, "Human gate", "merge, send, deploy", style="accent", h=0.56)
    f.card("tool", 1, 2, "Tool runs", "file, API, command", h=0.56)
    f.card("bad", 2, 2, "Untrusted content", "web page, issue", style="bad", h=0.56)
    f.arrow("ctx", "model", "1 send all", style="flow_acc", route="v")
    f.arrow("model", "check", "2 tool call", style="flow_acc")
    f.arrow("check", "tool", "3 if allowed", style="flow_acc")
    f.arrow("tool", "ctx", "4 result", style="flow_acc", route="h")
    f.arrow("bad", "tool", "read", style="bad")
    f.arrow("check", "human", style="dashed")
    f.note(2.06, 1.76, "only what leaves the machine")
    f.legend("accent", "enforced by code, not the model")
    f.legend("flow_acc", "one tool call, in order")
    f.legend("bad", "text that can act as instructions")
    return f

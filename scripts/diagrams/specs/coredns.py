"""CoreDNS: one query through the plugin chain of the manual's first Corefile."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One query through the first Corefile in this manual. The plugins run in the order compiled "
        "into the binary, not the order written in the Corefile. 1: a client asks for "
        "app.example.test on port 53. 2: the listener picks the server block whose zone best matches "
        "the name, here .:53, and hands the query to errors and log, which only observe. 3: they pass "
        "it to cache, which answers if it holds the name. 4: on a miss the query reaches hosts, which "
        "answers names listed in its file. 5: with fallthrough, any other name passes to forward. "
        "6: forward sends it to the upstream resolver at 192.0.2.1. Any plugin that answers stops the "
        "chain and the reply goes back to the client. If forward reaches no upstream, the client gets "
        "SERVFAIL."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Client")
    f.lane(1, "Block .:53", rows=2)
    f.lane(3, "Upstream")
    f.card("client", 0, 0, "Client", "dig app.example.test")
    f.card("listen", 0, 1, "Listener :53", "best zone match")
    f.card("log", 1, 1, "errors, log", "observe, pass on")
    f.card("cache", 2, 1, "cache", "hit: answer, stop", style="accent")
    f.card("hosts", 2, 2, "hosts", "listed: answer, stop", style="accent")
    f.card("fwd", 1, 2, "forward", "everything else", style="accent")
    f.card("fail", 0, 2, "SERVFAIL", "no upstream reached", style="bad")
    f.card("up", 1, 3, "Upstream resolver", "192.0.2.1:53")
    f.arrow("client", "listen", "1", style="flow_acc")
    f.arrow("listen", "log", "2", style="flow_acc")
    f.arrow("log", "cache", "3", style="flow_acc")
    f.arrow("cache", "hosts", "4 miss", style="flow_acc")
    f.arrow("hosts", "fwd", "5", style="flow_acc")
    f.arrow("fwd", "up", "6", style="flow_acc")
    f.arrow("fwd", "fail", "", style="bad")
    f.note(1.0, 0.28, "chain runs in compiled order,")
    f.note(1.0, 0.46, "not Corefile order")
    f.note(2.0, 3.28, "an answer stops the chain")
    f.note(2.0, 3.46, "and returns to the client")
    f.legend("accent", "plugins that can answer")
    f.legend("flow_acc", "the query, until a plugin answers")
    f.legend("bad", "failure")
    return f

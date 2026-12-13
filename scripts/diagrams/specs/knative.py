"""Knative: how a request or an event reaches a Revision that has scaled to zero."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How Knative serves the first request for a Revision that has zero pods. A client sends an HTTP "
        "request to the Kourier gateway, the networking layer. Events take the same path: a PingSource "
        "sends a CloudEvent to a Broker, and a Trigger on the Broker POSTs each matching event to the "
        "gateway. 1: because the Revision has zero pods, the gateway sends the request to the activator, "
        "which holds it. 2: the activator asks the autoscaler for a pod. 3: the autoscaler, which reads "
        "load from the queue-proxy sidecar in each Revision pod, starts one pod. 4: when the pod is ready, "
        "the activator forwards the held request to it. The autoscaler adds more pods as load grows and "
        "scales back to zero after a full stable window with no traffic."),
        cell_w=184, cell_h=100, top=34)
    f.lane(0, "Callers")
    f.lane(1, "Knative", rows=2)
    f.lane(3, "Your Service")
    # callers
    f.card("client", 0, 0, "Client", "curl, HTTP", w=0.78)
    f.card("broker", 1, 0, "Broker", "with Triggers", w=0.78)
    f.card("ping", 2, 0, "PingSource", "CloudEvent, cron", w=0.78)
    # knative
    f.card("gw", 1, 1, "Kourier gateway", "networking layer", w=0.78)
    f.card("act", 1, 2, "Activator", "holds the request", style="accent", w=0.78)
    f.card("as", 2, 2, "Autoscaler", "KPA, reads load", style="accent", w=0.78)
    f.note(1.97, 1.28, "no traffic for 60s: the")
    f.note(1.97, 1.46, "autoscaler goes to zero")
    # the Revision
    f.card("more", 0, 3, "More pods", "added under load", style="ghost", w=0.78)
    f.card("pod", 1, 3, "Revision pod", "queue-proxy + app", style="accent", w=0.78)
    # who sends to whom
    f.arrow("client", "gw", "request", route="v")
    f.arrow("ping", "broker")
    f.arrow("broker", "gw", "POST event")
    f.arrow("gw", "act", "1 zero pods", style="flow_acc")
    f.arrow("act", "as", "2", style="flow_acc")
    f.arrow("as", "pod", "3 start pod", route="v")
    f.arrow("act", "pod", "4 forward", style="flow_acc")
    f.legend("accent", "scale to zero parts")
    f.legend("ghost", "only under load")
    f.legend("flow_acc", "cold start, in order")
    f.legend("flow", "who sends to whom")
    return f

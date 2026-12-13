"""Kyverno: where the admission controller sits in a write request, and what the other controllers do after it."""
from pfmfig import Flow


def build():
    W = 0.75
    f = Flow(760, alt=(
        "Where Kyverno sits in a write request. 1: the API server authenticates and authorizes the "
        "request and applies defaults. 2: it calls the mutating webhooks one at a time; Kyverno's "
        "admission controller evaluates the matching MutatingPolicy resources and returns a patch. "
        "3: the API server then calls the validating webhooks in parallel. 4: Kyverno evaluates the "
        "matching ValidatingPolicy and ImageValidatingPolicy resources and answers allow, deny or warn. "
        "5: only when every webhook allows does the API server store the object in etcd. If Kyverno "
        "does not answer within the timeout, the default failurePolicy Fail rejects the request and "
        "Ignore lets it through. After admission, Audit results go to the reports controller, which "
        "also rescans every existing resource every hour and writes PolicyReport objects. Work that "
        "must happen later, such as creating a generated resource, is queued as an UpdateRequest that "
        "the background controller reconciles."),
        cell_w=200, cell_h=100, top=66)
    f.lane(0, "Request")
    f.lane(1, "Mutate")
    f.lane(2, "Validate")
    f.lane(3, "After")
    # column headers: who does the work (after the lanes, so the left edge is final)
    f.note(0.375, -0.34, "API SERVER", anchor="middle")
    f.note(1.375, -0.34, "KYVERNO ADMISSION", anchor="middle")
    f.note(2.375, -0.34, "KYVERNO BACKGROUND", anchor="middle")
    # the API server's path
    f.card("req", 0, 0, "Request", "authn, authz", w=W)
    f.card("mwh", 0, 1, "Mutating", "webhooks, serial", w=W)
    f.card("vwh", 0, 2, "Validating", "webhooks, parallel", w=W)
    f.card("etcd", 0, 3, "etcd", "object stored", w=W)
    # Kyverno's admission controller
    f.card("kmut", 1, 1, "Mutate", "returns a patch", style="accent", w=W)
    f.card("kval", 1, 2, "Validate", "allow, deny, warn", style="accent", w=W)
    f.card("ur", 1, 3, "UpdateRequest", "queued work", w=W)
    # the controllers that act after admission
    f.card("rep", 2, 2, "Reports", "hourly rescan", w=W)
    f.card("bg", 2, 3, "Background", "generate, mutate", w=W)
    f.note(1.0, 0.34, "no answer within timeoutSeconds:")
    f.note(1.0, 0.52, "Fail rejects, Ignore admits")
    f.arrow("req", "mwh", "1", style="flow_acc")
    f.arrow("mwh", "kmut", "2", style="flow_acc")
    f.arrow("mwh", "vwh", "3", style="flow_acc")
    f.arrow("vwh", "kval", "4", style="flow_acc")
    f.arrow("vwh", "etcd", "5 store", style="flow_acc")
    f.arrow("kval", "rep", "Audit")
    f.arrow("kval", "ur", "queue")
    f.arrow("ur", "bg")
    f.legend("accent", "Kyverno policies at admission")
    f.legend("flow_acc", "a write request, in order")
    f.legend("flow", "work after admission")
    return f

"""Linkerd: the control plane, the proxy in each meshed pod, and one mTLS call."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A Linkerd mesh in three lanes: the control plane, the meshed namespace, and an unmeshed "
        "client. In the control plane, the Kubernetes API server calls linkerd-proxy-injector, a "
        "mutating admission webhook, each time it creates a pod, and the injector adds the "
        "linkerd-proxy sidecar. linkerd-destination watches the API server. In the meshed "
        "namespace, the web pod and the api pod each hold an app container and a linkerd-proxy. "
        "The web pod's proxy dials linkerd-identity for a 24 hour workload certificate tied to its "
        "ServiceAccount, and dials linkerd-destination for service discovery, routes and "
        "authorization policy; the api pod's proxy does the same. One call: 1, the web app talks "
        "plaintext to its own proxy. 2, that proxy carries the call over mutual TLS to the api "
        "pod's proxy. 3, the api proxy hands it to the api app. An unmeshed client can still reach "
        "the api proxy in plaintext until a Server and AuthorizationPolicy forbid it."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Control plane", rows=2)
    f.lane(2, "Meshed namespace", rows=2)
    f.lane(4, "Unmeshed")
    # control plane: the injector adds proxies, destination and identity serve them
    f.card("inj", 0, 0, "proxy-injector", "admission webhook", style="accent", w=0.62)
    f.card("api", 1, 0, "API server", "Kubernetes", w=0.62)
    f.card("dst", 1, 1, "destination", "routes, policy", style="accent", w=0.62)
    f.card("id", 2, 1, "identity", "CA, 24h certs", style="accent", w=0.62)
    # meshed namespace: web pod on one row, api pod on the next
    f.card("wapp", 0, 2, "web app", "web pod", w=0.62)
    f.card("wpx", 1, 2, "linkerd-proxy", "web pod, SA web", style="accent", w=0.62)
    f.card("apx", 1, 3, "linkerd-proxy", "api pod, SA api", style="accent", w=0.62)
    f.card("aapp", 2, 3, "api app", "api pod", w=0.62)
    # outside the mesh
    f.card("un", 1, 4, "unmeshed client", "no proxy", style="ghost", w=0.62)
    # one call, in order
    f.arrow("wapp", "wpx", "1", style="flow_acc")
    f.arrow("wpx", "apx", "2 mTLS", style="flow_acc")
    f.arrow("apx", "aapp", "3", style="flow_acc")
    # who dials whom
    f.arrow("api", "inj", "new pod")
    f.arrow("dst", "api", "watch")
    f.arrow("wpx", "dst", "discover")
    f.arrow("wpx", "id", "cert", route="h")
    f.arrow("un", "apx", "plaintext", style="dashed")
    f.note(2.42, 2.55, "every proxy", anchor="end")
    f.note(2.42, 2.72, "dials both", anchor="end")
    f.legend("accent", "Linkerd")
    f.legend("ghost", "outside the mesh")
    f.legend("flow_acc", "one call, in order")
    f.legend("flow", "who dials whom")
    return f

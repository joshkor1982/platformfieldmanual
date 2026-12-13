"""Linkerd: the control plane, the proxy in each meshed pod, and one mTLS call."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A Linkerd mesh as a site plan in three strips. In the control plane strip, the Kubernetes "
        "API server calls linkerd-proxy-injector, a mutating admission webhook, each time it creates "
        "a pod, and the injector adds the linkerd-proxy sidecar. linkerd-destination watches the API "
        "server. In the meshed namespace, the web pod and the api pod each hold an app container and "
        "a linkerd-proxy. Every proxy dials linkerd-identity for a 24 hour workload certificate tied "
        "to its ServiceAccount, and dials linkerd-destination for service discovery, routes and "
        "authorization policy. A call from the web app goes to its own proxy, which carries it over "
        "mutual TLS to the api pod's proxy, which hands it to the api app. An unmeshed client can "
        "still reach the api proxy in plaintext until a Server and AuthorizationPolicy forbid it."))
    s.zone(-0.8, 0, 12.4, 2.8, "Control plane")
    s.zone(2.4, 5.0, 11.8, 2.6, "Meshed namespace")
    s.zone(9.4, 10.4, 4.8, 1.8, "Unmeshed", label_at="right")
    # control plane, linkerd namespace
    s.add("inj", 0.0, 1.7, "node", "proxy-injector", sub="admission webhook")
    s.add("api", 3.0, 0.2, "server", "API server", style="neutral")
    s.add("dst", 6.4, 0.5, "node", "destination", sub="routes, policy")
    s.add("id", 10.4, 1.5, "node", "identity", sub="CA, 24h certs")
    # meshed namespace: an app container plus the proxy sidecar in each pod
    s.add("wapp", 3.0, 6.0, "pod", "web app", style="neutral")
    s.add("wpx", 5.6, 5.6, "node", "proxy", sub="SA web")
    s.add("apx", 10.2, 5.6, "node", "proxy", sub="SA api")
    s.add("aapp", 13.0, 6.0, "pod", "api app", style="neutral")
    # outside the mesh
    s.add("un", 11.4, 11.0, "pod", "unmeshed client", style="ghost")
    # who dials whom
    s.link("api", "inj", "new pod")
    s.link("dst", "api", "watch", lift=0.9)
    s.link("wpx", "dst", lift=0.5)
    s.link("wpx", "id", lift=0.5)
    s.link("apx", "dst", lift=0.5)
    s.link("apx", "id", lift=0.5)
    s.link("wapp", "wpx", style="flow_acc")
    s.link("wpx", "apx", "mTLS", style="flow_acc")
    s.link("apx", "aapp", style="flow_acc")
    s.link("un", "apx", "plaintext", style="dashed")
    s.legend("accent", "Linkerd")
    s.legend("ghost", "outside the mesh")
    s.legend("flow_acc", "one call, web to api")
    s.legend("flow", "who dials whom")
    return s

"""Istio: istiod between the two data plane modes, and who dials whom."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "An Istio mesh in three lanes: sidecar mode at the top, the control plane in the middle, "
        "and ambient mode at the bottom. In the control plane, istiod turns mesh resources into "
        "proxy configuration and acts as the certificate authority. Every proxy dials istiod on "
        "port 15012 to fetch its configuration over xDS and its workload certificate. In sidecar "
        "mode, pod A and pod B each carry an istio-proxy Envoy container, and pod A's proxy calls "
        "pod B's proxy over mTLS. In ambient mode, the pods carry no proxy. Pod A's traffic goes "
        "to the ztunnel on node 1, which carries it in an HBONE mTLS tunnel on port 15008 to the "
        "ztunnel on node 2, which hands it to pod B."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "Sidecar mode")
    f.lane(1, "Control plane")
    f.lane(2, "Ambient mode", rows=2)
    # control plane, centered so a proxy can reach it from each side
    f.card("istiod", 1, 1, "istiod", "xDS and CA :15012", style="accent", w=0.7)
    # sidecar mode: a proxy in every pod
    f.card("sa", 0, 0, "pod A", "istio-proxy", style="accent", w=0.7)
    f.card("sb", 1, 0, "pod B", "istio-proxy", style="accent", w=0.7)
    # ambient mode: no proxy in the pod, one ztunnel per node
    f.card("za", 1, 2, "ztunnel", "node 1, :15008", style="accent", w=0.7)
    f.card("zb", 2, 2, "ztunnel", "node 2, :15008", style="accent", w=0.7)
    f.card("pa", 1, 3, "pod A", "no proxy, node 1", w=0.7)
    f.card("pb", 2, 3, "pod B", "no proxy, node 2", w=0.7)
    # the call from pod A to pod B, in each mode
    f.arrow("sa", "sb", "mTLS", style="flow_acc")
    f.arrow("pa", "za", style="flow_acc")
    f.arrow("za", "zb", "HBONE", style="flow_acc")
    f.arrow("zb", "pb", style="flow_acc")
    # every proxy dials istiod for configuration and its certificate
    f.arrow("sa", "istiod", "config, cert", route="v")
    f.arrow("sb", "istiod")
    f.arrow("za", "istiod")
    f.arrow("zb", "istiod", "config, cert", route="v")
    f.legend("accent", "Istio proxies and istiod")
    f.legend("flow_acc", "one call from pod A to pod B")
    f.legend("flow", "config and certificates")
    return f

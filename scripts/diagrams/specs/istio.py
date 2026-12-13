"""Istio: istiod between the two data plane modes, and who dials whom."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "An Istio mesh as a site plan in three strips. In the middle strip, istiod turns mesh "
        "resources into proxy configuration and acts as the certificate authority. Every proxy "
        "dials istiod on port 15012 to fetch its configuration over xDS and its workload "
        "certificate. In the sidecar strip at the back, pod A and pod B each carry an "
        "istio-proxy Envoy container, and pod A's proxy calls pod B's proxy over mTLS. In the "
        "ambient strip at the front, the pods carry no proxy. Pod A's traffic goes to the "
        "ztunnel on its node, which carries it in an HBONE mTLS tunnel on port 15008 to the "
        "ztunnel on pod B's node, which hands it to pod B."))
    # three strips; each proxy sits level with istiod or on a 30 degree line to it,
    # so no arrow runs down through a label
    s.zone(5.4, 0.1, 5.9, 1.8, "Sidecar", label_at="right")
    s.zone(5.0, 3.6, 3.0, 1.8, "Control", label_at="right")
    s.zone(-1.4, 6.6, 11.8, 1.8, "Ambient", label_at="right")
    # control plane
    s.add("istiod", 6.0, 4.0, "server", "istiod", sub="CA, :15012")
    # sidecar mode: a proxy in every pod
    s.add("sa", 6.0, 0.5, "node", "pod A", sub="istio-proxy")
    s.add("sb", 9.5, 0.5, "node", "pod B", sub="istio-proxy")
    # ambient mode: no proxy in the pod, one ztunnel per node
    s.add("pa", -0.75, 7.25, "pod", "pod A", style="neutral", sub="no proxy")
    s.add("za", 2.0, 7.0, "node", "ztunnel", sub="node 1")
    s.add("zb", 6.0, 7.0, "node", "ztunnel", sub="node 2")
    s.add("pb", 9.25, 7.25, "pod", "pod B", style="neutral", sub="no proxy")
    # the call from pod A to pod B, in each mode
    s.link("sa", "sb", style="flow_acc", lift=0.5)
    s.link("pa", "za", style="flow_acc", lift=0.4)
    s.link("za", "zb", style="flow_acc", lift=0.5)
    s.link("zb", "pb", style="flow_acc", lift=0.4)
    # every proxy dials istiod for configuration and its certificate
    s.link("sa", "istiod", lift=0.6)
    s.link("sb", "istiod", lift=0.15)
    s.link("za", "istiod", lift=1.0)
    s.link("zb", "istiod", lift=0.6)
    s.note(7.47, 0.10, "mTLS", anchor="start")
    s.note(3.53, 6.57, "HBONE :15008", anchor="start")
    s.legend("accent", "Istio proxies and istiod")
    s.legend("flow_acc", "one call from pod A to pod B")
    s.legend("flow", "config and certificates")
    return s

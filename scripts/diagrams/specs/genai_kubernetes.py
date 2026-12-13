"""Generative AI on Kubernetes: how a request reaches a GPU and how the platform scales it."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A generative AI platform on Kubernetes as a site plan in three strips. A team's app sends "
        "an OpenAI-style request to the inference gateway. For each request the gateway asks the "
        "endpoint picker which model server should answer, and the picker reads each vLLM pod's "
        "queue depth and KV cache usage. The gateway then forwards the request to the chosen vLLM "
        "pod on port 8000. Each vLLM pod holds one GPU and loads the model weights from a cached "
        "volume. Prometheus scrapes every pod's metrics, and KEDA queries Prometheus for waiting "
        "requests and adds a replica when more than five wait."))
    # three parallel strips: request routing, GPU nodes, scaling
    s.zone(0, 0, 11.4, 2.4, "Routing")
    s.zone(0, 4.6, 11.4, 2.4, "GPU nodes")
    s.zone(0, 9.2, 11.4, 2.2, "Scaling")
    # routing: the caller, the gateway and the picker it consults
    s.add("app", 0.2, 1.6, "person", "team app", style="neutral", sub="/v1/chat")
    s.add("gw", 4.0, 1.0, "server", "inference\ngateway", sub="InferencePool")
    s.add("epp", 8.6, 0.0, "node", "endpoint\npicker", style="neutral", sub="reads queue, KV")
    # GPU nodes: one GPU per vLLM pod, weights cached on a volume
    s.add("w", 0.6, 5.2, "db", "weights", style="neutral", sub="cached PVC")
    s.add("v1", 3.6, 5.3, "pod", "vLLM", sub="1 GPU, :8000")
    s.add("v2", 6.4, 5.3, "pod", "vLLM", sub="1 GPU, :8000")
    s.add("v3", 9.2, 5.3, "pod", "replica 3", style="ghost", sub="added on load")
    # scaling: Prometheus scrapes the pods, KEDA scales on the queue
    s.add("prom", 4.0, 9.8, "node", "Prometheus", style="neutral", sub="scrapes /metrics")
    s.add("keda", 8.0, 9.8, "node", "KEDA", style="neutral", sub="waiting > 5")
    # who dials whom
    s.link("app", "gw", "HTTPS", style="flow_acc")
    s.link("gw", "epp", "which pod?")
    s.link("gw", "v1", style="flow_acc")
    s.link("epp", "v2", style="dashed")
    s.link("v1", "w", "load")
    s.link("prom", "v2")
    s.link("keda", "prom")
    s.link("keda", "v3", "scale", style="dashed")
    s.legend("accent", "request path")
    s.legend("neutral", "platform services")
    s.legend("ghost", "added by autoscaling")
    s.legend("flow", "who connects to whom")
    return s

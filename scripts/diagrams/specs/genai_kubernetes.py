"""Generative AI on Kubernetes: how a request reaches a GPU and how the platform scales it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A generative AI platform on Kubernetes in three lanes: routing, GPU nodes, and scaling. "
        "1: a team's app sends an OpenAI-style request over HTTPS to the inference gateway. 2: the "
        "gateway asks the endpoint picker which model server should answer; the picker reads each "
        "vLLM pod's queue depth and KV cache usage. 3: the gateway forwards the request to the "
        "chosen vLLM pod on port 8000. Each vLLM pod holds one GPU and loads the model weights from "
        "a cached volume. Prometheus scrapes every pod's metrics, and KEDA queries Prometheus for "
        "waiting requests and adds a replica when more than five wait."),
        cell_w=195, cell_h=104, top=34)
    W, H = 0.64, 0.68
    f.lane(0, "Routing")
    f.lane(1, "GPU nodes", rows=2)
    f.lane(3, "Scaling")
    # routing: the caller, the gateway and the picker it consults
    f.card("app", 0, 0, "team app", "HTTPS /v1/chat", w=W, h=H)
    f.card("gw", 1, 0, "inference\ngateway", "InferencePool", style="accent", w=W, h=H)
    f.card("epp", 2, 0, "endpoint\npicker", "picks a pod", w=W, h=H)
    # GPU nodes: one GPU per vLLM pod, weights cached on a volume
    f.card("v3", 0, 1, "vLLM replica", "added on load", style="ghost", w=W, h=H)
    f.card("v1", 1, 1, "vLLM", "1 GPU, :8000", style="accent", w=W, h=H)
    f.card("v2", 2, 1, "vLLM", "1 GPU, :8000", w=W, h=H)
    f.card("w", 1, 2, "model weights", "cached PVC", w=W, h=H)
    # scaling: Prometheus scrapes the pods, KEDA scales on the queue
    f.card("keda", 0, 3, "KEDA", "waiting > 5", w=W, h=H)
    f.card("prom", 2, 3, "Prometheus", "scrapes /metrics", w=W, h=H)
    # the request path, in order, then the side loops
    f.arrow("app", "gw", "1", style="flow_acc")
    f.arrow("gw", "epp", "2")
    f.arrow("gw", "v1", "3 forward", style="flow_acc")
    f.arrow("epp", "v2", "queue, KV", style="dashed")
    f.arrow("v1", "w", "load")
    f.arrow("prom", "v2", "scrape")
    f.arrow("keda", "prom", "query")
    f.arrow("keda", "v3", "scale", style="dashed")
    f.legend("accent", "the request path")
    f.legend("ghost", "added by autoscaling")
    f.legend("flow", "who connects to whom")
    return f

"""Dapr: every app talks only to its own sidecar; sidecars do the rest."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Dapr in Kubernetes mode in four lanes: the backends, the order pod, the inventory pod and "
        "the dapr-system control plane. Each pod holds an application container and a daprd "
        "sidecar. 1: the order app calls its own sidecar on localhost port 3500. 2: the order "
        "sidecar finds the inventory service by app ID and calls the inventory sidecar over gRPC "
        "with mutual TLS. 3: the inventory sidecar forwards the call to the inventory app on its "
        "app port. Separately, the order sidecar reads and writes state in Redis through the "
        "statestore component, so the app holds no Redis client. Both sidecars get certificates "
        "from Sentry and Component definitions from the operator, in the dapr-system control "
        "plane, which is not on the call path."),
        cell_w=190, cell_h=100, top=34, left=192)
    f.lane(0, "Backends")
    f.lane(1, "Pod: order")
    f.lane(2, "Pod: inventory")
    f.lane(3, "dapr-system")
    # backend, chosen by a Component
    f.card("redis", 1, 0, "Redis", "statestore", w=0.6)
    # pods: an app container and its injected sidecar
    f.card("oapp", 0, 1, "order app", "calls :3500", w=0.6)
    f.card("od", 1, 1, "daprd", "sidecar", style="accent", w=0.6)
    f.card("iapp", 0, 2, "inventory app", ":app-port", w=0.6)
    f.card("id", 1, 2, "daprd", "sidecar", style="accent", w=0.6)
    # control plane: off the call path
    f.card("cp", 2, 3, "Sentry, operator", "certs, Components", w=0.6)
    # one call, in order
    f.arrow("oapp", "od", "1", style="flow_acc")
    f.arrow("od", "id", "2 gRPC, mTLS", style="flow_acc")
    f.arrow("id", "iapp", "3", style="flow_acc")
    # state and the control plane
    f.arrow("od", "redis", "state")
    f.arrow("od", "cp", style="dashed", route="h")
    f.arrow("id", "cp", style="dashed", route="v")
    f.legend("accent", "daprd sidecar")
    f.legend("flow_acc", "one call, in order")
    f.legend("flow", "state, certs, config")
    return f

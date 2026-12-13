"""Dapr: every app talks only to its own sidecar; sidecars do the rest."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Dapr in Kubernetes mode as a site plan. Two pods, order and inventory, each hold an "
        "application container and a daprd sidecar. 1: the order app calls its own sidecar on "
        "localhost port 3500. 2: the order sidecar finds the inventory service by app ID and calls "
        "the inventory sidecar over gRPC with mutual TLS. 3: the inventory sidecar forwards the call "
        "to the inventory app on its app port. Separately, the order sidecar reads and writes state "
        "in Redis through the statestore component, so the app holds no Redis client. Both sidecars "
        "get certificates from Sentry and Component definitions from the operator, in the dapr-system "
        "control plane, which is not on the call path."))
    s.zone(-2.6, 0, 9.2, 2.0, "Backends")
    s.zone(-2.6, 3.0, 9.2, 2.0, "Pod: order")
    s.zone(-2.6, 6.4, 9.2, 2.0, "Pod: inventory")
    s.zone(7.8, 3.0, 2.4, 5.4, "dapr-system", label_at="right")
    # backend, chosen by a Component
    s.add("redis", 4.0, 0.5, "db", "Redis", style="neutral", sub="statestore")
    # pods: an app container and its injected sidecar
    s.add("oapp", -0.6, 3.5, "server", "order app", style="neutral", sub="calls :3500")
    s.add("od", 4.0, 3.5, "node", "daprd")
    s.add("iapp", -1.1, 6.9, "server", "inventory app", style="neutral", sub=":app-port")
    s.add("id", 4.0, 6.9, "node", "daprd", sub="sidecar")
    # control plane: off the call path
    s.add("cp", 8.4, 3.4, "stack", "Sentry, operator", style="neutral", sub="control plane")
    # who dials whom
    s.link("oapp", "od", "1", style="flow_acc")
    s.link("od", "id", style="flow_acc")
    s.note(5.0, 6.4, "2 gRPC, mTLS", anchor="start")
    s.link("id", "iapp", "3", style="flow_acc")
    s.link("od", "redis", "state")
    s.link("od", "cp", style="dashed")
    s.link("id", "cp", style="dashed")
    s.legend("accent", "daprd sidecar")
    s.legend("flow_acc", "one call, in order")
    s.legend("flow", "state, certs, config")
    return s

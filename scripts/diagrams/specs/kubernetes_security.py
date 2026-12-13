"""Kubernetes Security: the three gates every write request passes, and the paths that matter around them."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How a write request passes the API server. 1: kubectl or a pod sends the request with a "
        "certificate, OIDC token or service account token, and authentication turns that credential "
        "into a user and groups, or fails with 401 Unauthorized. 2: authorization, usually the Node "
        "and RBAC authorizers, decides whether that identity may use this verb on this resource, or "
        "fails with 403 Forbidden. 3: admission plugins such as Pod Security, ResourceQuota and "
        "webhooks change or reject the object. 4: only then does the API server store it in etcd. "
        "Reads skip admission. The kubelet on each node is also a caller: it watches the API server "
        "for its pods, then enforces securityContext through the container runtime, while the CNI "
        "plugin enforces NetworkPolicy. Anyone with direct etcd access skips every gate."),
        cell_w=192, cell_h=100, top=34)
    f.lane(0, "Caller")
    f.lane(1, "API server")
    f.lane(2, "Storage")
    f.lane(3, "Node")
    # caller
    f.card("caller", 0, 0, "kubectl or a pod", "cert, OIDC or SA token", w=0.86)
    f.note(1.0, 0.32, "reads skip admission;")
    f.note(1.0, 0.5, "writes pass all three gates")
    # the three gates
    f.card("authn", 0, 1, "Authentication", "who? else 401", style="accent", w=0.86)
    f.card("authz", 1, 1, "Authorization", "RBAC: may it? else 403", style="accent", w=0.86)
    f.card("adm", 2, 1, "Admission", "PSA, quota: else 403", style="accent", w=0.86)
    # storage and the path around the gates
    f.card("raw", 1, 2, "Direct etcd access", "skips every gate", style="bad", w=0.86)
    f.card("etcd", 2, 2, "etcd", "object stored", w=0.86)
    # enforcement once the pod runs
    f.card("kubelet", 0, 3, "kubelet + runtime", "securityContext, seccomp", w=0.86)
    f.card("cni", 1, 3, "CNI plugin", "NetworkPolicy", w=0.86)
    f.arrow("caller", "authn", "1", style="flow_acc")
    f.arrow("authn", "authz", "2", style="flow_acc")
    f.arrow("authz", "adm", "3", style="flow_acc")
    f.arrow("adm", "etcd", "4", style="flow_acc")
    f.arrow("raw", "etcd", style="bad")
    f.arrow("kubelet", "authn", "watch my pods")
    f.legend("accent", "the three gates")
    f.legend("flow_acc", "a write request, in order")
    f.legend("bad", "a path around every gate")
    return f

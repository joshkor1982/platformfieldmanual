"""Flux: how a commit in Git reaches the cluster, one controller per step."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How a change in Git reaches the cluster under Flux. 1: the source-controller in the "
        "flux-system namespace fetches the Git repository, or a Helm or OCI registry or a bucket, "
        "on an interval and stores the content as an artifact inside the cluster. 2: the "
        "kustomize-controller downloads that artifact for each Kustomization, and the "
        "helm-controller downloads chart artifacts for each HelmRelease. 3: each applies the "
        "result through the Kubernetes API server, which holds the live objects. The "
        "notification-controller sends events to a chat tool. Every step is a pull started inside "
        "the cluster; nothing outside pushes changes in."),
        cell_w=190, cell_h=100)
    f.lane(0, "Outside")
    f.lane(1, "flux-system", rows=2)
    f.lane(3, "Cluster")
    f.card("git", 1, 0, "Git repo", "or registry, bucket")
    f.card("chat", 2, 0, "Chat tool", "Provider")
    f.card("src", 1, 1, "source-controller", "stores artifacts", style="accent")
    f.card("notif", 2, 1, "notification-controller", "Alert, Receiver")
    f.card("kus", 0, 2, "kustomize-controller", "Kustomization", style="accent")
    f.card("helm", 2, 2, "helm-controller", "HelmRelease", style="accent")
    f.card("api", 1, 3, "API server", "live objects")
    f.arrow("git", "src", "1 fetch", style="flow_acc")
    f.arrow("src", "kus", "2 artifact", style="flow_acc", route="v")
    f.arrow("src", "helm", "2 chart", style="flow_acc", route="v")
    f.arrow("kus", "api", "3 apply", style="flow_acc", route="v")
    f.arrow("helm", "api", "3 install", style="flow_acc", route="v")
    f.arrow("notif", "chat", "events")
    f.note(0.05, 0.3, "Flux pulls every step")
    f.note(0.05, 0.48, "from inside the cluster")
    f.legend("accent", "controllers that deliver a change")
    f.legend("flow_acc", "a change, in order")
    f.legend("flow", "alerts")
    return f

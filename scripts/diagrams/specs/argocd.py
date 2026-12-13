"""Argo CD: who pulls from whom, from a Git commit to the destination clusters."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Argo CD in three lanes: outside, the cluster where Argo CD runs, and the other clusters. "
        "The application controller asks the repo server for rendered manifests. The repo server "
        "clones the repository from Git and renders them. The controller compares them with the "
        "live objects and applies the difference: to the cluster it runs in, called in-cluster at "
        "kubernetes.default.svc, and to each registered other cluster through that cluster's "
        "argocd-manager ServiceAccount. You run the argocd CLI, which calls the API server over "
        "HTTPS; the API server serves the web UI, the CLI and the API. Every red arrow starts "
        "inside Argo CD: it pulls from Git and applies to the clusters, and nothing in Git pushes "
        "into a cluster."),
        cell_w=215, cell_h=100, top=34, left=100)
    f.lane(0, "Outside")
    f.lane(1, "Argo CD cluster", rows=2)
    f.lane(3, "Other clusters")
    # outside: Git and you
    f.card("git", 1, 0, "Git repo", "desired state", w=0.66)
    f.card("you", 2, 0, "you", "argocd CLI", w=0.66)
    # the cluster Argo CD runs in
    f.card("repo", 1, 1, "repo server", "clone, render", style="accent", w=0.66)
    f.card("api", 2, 1, "API server", "UI, CLI, API", w=0.66)
    f.card("home", 0, 2, "in-cluster", "kubernetes.default.svc", style="accent", w=0.66)
    f.card("ctrl", 1, 2, "app controller", "compare, sync", style="accent", w=0.66)
    # a registered cluster
    f.card("c2", 1, 3, "other cluster", "argocd-manager", style="accent", w=0.66)
    # who dials whom
    f.arrow("ctrl", "repo", "render", style="flow_acc")
    f.arrow("repo", "git", "clone", style="flow_acc")
    f.arrow("ctrl", "home", "apply", style="flow_acc")
    f.arrow("ctrl", "c2", "apply", style="flow_acc")
    f.arrow("you", "api", "HTTPS")
    f.legend("accent", "the GitOps loop")
    f.legend("flow_acc", "pull, render, apply")
    f.legend("flow", "who dials whom")
    return f

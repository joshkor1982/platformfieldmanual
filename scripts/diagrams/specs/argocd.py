"""Argo CD: who pulls from whom, from a Git commit to the destination clusters."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Argo CD as a site plan. Git and you sit outside the clusters. Inside the cluster where Argo "
        "CD runs, the repo server clones the repository from Git and renders the manifests. The "
        "application controller asks the repo server for those rendered manifests, compares them "
        "with the live objects, and applies the difference: to the cluster it runs in, called "
        "in-cluster at kubernetes.default.svc, and to each registered other cluster through that "
        "cluster's argocd-manager ServiceAccount. You run the argocd CLI, which calls the API server "
        "over HTTPS. Every red arrow starts inside Argo CD: it pulls from Git and applies to the "
        "clusters, and nothing in Git pushes into a cluster."))
    s.zone(7.6, 0.1, 6.2, 2.3, "")
    s.zone(-1.0, 2.6, 13.8, 3.8, "Argo CD cluster")
    s.zone(2.0, 7.0, 4.2, 2.8, "Other clusters")
    # outside: Git and you
    s.add("git", 8.2, 0.8, "server", "Git repo", style="neutral")
    s.add("you", 11.95, 1.55, "person", "you", style="neutral", sub="argocd CLI")
    # the cluster Argo CD runs in
    s.add("home", -0.4, 5.1, "stack", "in-cluster", sub="kubernetes.default.svc")
    s.add("ctrl", 4.2, 4.8, "server", "app controller", sub="compare, sync")
    s.add("repo", 6.3, 2.7, "node", "repo server", sub="clone, render")
    s.add("api", 11.3, 4.7, "node", "API server", style="neutral", sub="UI, CLI, API")
    # registered clusters
    s.add("c2", 2.9, 8.7, "stack", "other cluster", sub="argocd-manager")
    # who dials whom
    s.link("you", "api", "HTTPS")
    s.link("repo", "git", "clone", style="flow_acc")
    s.link("ctrl", "repo", "render", style="flow_acc")
    s.link("ctrl", "home", "apply", style="flow_acc")
    s.link("ctrl", "c2", "apply", style="flow_acc")
    s.legend("accent", "the GitOps loop")
    s.legend("neutral", "supporting parts")
    s.legend("flow_acc", "pull, render, apply")
    s.legend("flow", "who dials whom")
    return s

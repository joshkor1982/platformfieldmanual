"""Helm: where the chart, the values and the release history live, and who dials whom."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Helm as a site plan in three strips. The helm CLI runs on your machine. It pulls the "
        "chart from a repository, either an HTTP server with an index.yaml or an OCI registry, "
        "and renders the chart's templates with your values files and --set flags. It then sends "
        "the rendered objects over HTTPS to the Kubernetes API server, using the address and "
        "credentials in your kubeconfig. The API server creates the workload objects in the "
        "release namespace and stores each revision of the release as a Secret named "
        "sh.helm.release.v1.web.v1, v2, v3 in that same namespace. No Helm component runs in "
        "the cluster: the release history is those Secrets."))
    s.zone(4.4, 0.0, 4.2, 1.9, "Repository", label_at="right")
    s.zone(0, 2.9, 12.5, 2.6, "Your machine")
    s.zone(0, 6.4, 14.0, 6.4, "Cluster")
    s.zone(0.6, 10.2, 12.8, 2.3, "namespace web", label_at="right")
    # where charts are published
    s.add("repo", 6.6, 0.4, "db", "chart repo", style="neutral", sub="HTTP or OCI")
    # your machine
    s.add("vals", 1.0, 3.9, "disk", "values.yaml", style="neutral", sub="-f, --set")
    s.add("helm", 5.4, 3.6, "server", "helm CLI", sub="render, apply")
    s.add("kube", 9.8, 3.9, "small", "kubeconfig", style="neutral", sub="address, creds")
    # the cluster
    s.add("api", 5.0, 7.6, "server", "API server", style="neutral")
    s.add("work", 2.0, 10.7, "stack", "workload", style="neutral", sub="Deployment, Service")
    s.add("rel", 10.6, 10.7, "db", "release Secrets", sub="v1, v2, v3")
    # who dials whom
    s.link("helm", "repo", "pull")
    s.link("vals", "helm")
    s.link("kube", "helm")
    s.link("helm", "api", "HTTPS", style="flow_acc")
    s.link("api", "work", "create", style="flow_acc")
    s.link("api", "rel", "record", style="flow_acc")
    s.legend("accent", "helm and the history it keeps")
    s.legend("neutral", "supporting parts")
    s.legend("flow_acc", "an install or upgrade")
    s.legend("flow", "reads or pulls")
    return s

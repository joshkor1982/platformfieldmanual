"""Helm: where the chart, the values and the release history live, and who dials whom."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One helm install in four lanes: the chart repository, your machine, the cluster, and "
        "the release namespace web. 1: the helm CLI on your machine pulls the chart from a "
        "repository, either an HTTP server with an index.yaml or an OCI registry, and renders "
        "the chart's templates with your values files and --set flags. 2: it sends the rendered "
        "objects over HTTPS to the Kubernetes API server, using the address and credentials in "
        "your kubeconfig. 3: the API server creates the workload objects in the release "
        "namespace and stores each revision of the release as a Secret named "
        "sh.helm.release.v1.web.v1, v2, v3 in that same namespace. No Helm component runs in "
        "the cluster: the release history is those Secrets."),
        cell_w=195, cell_h=96, top=34, left=190)
    W = 0.66
    f.lane(0, "Repository")
    f.lane(1, "Your machine")
    f.lane(2, "Cluster")
    f.lane(3, "namespace web")
    # where charts are published
    f.card("repo", 1, 0, "chart repo", "HTTP or OCI", w=W)
    # your machine: the CLI and the two files it reads
    f.card("vals", 0, 1, "values.yaml", "-f, --set", w=W)
    f.card("helm", 1, 1, "helm CLI", "render, apply", style="accent", w=W)
    f.card("kube", 2, 1, "kubeconfig", "address, creds", w=W)
    # the cluster
    f.card("api", 1, 2, "API server", "Kubernetes", w=W)
    f.card("work", 0, 3, "workload", "Deployment, Service", w=W)
    f.card("rel", 2, 3, "release Secrets", "v1, v2, v3", style="accent", w=W)
    # one install, in order
    f.arrow("helm", "repo", "1 pull")
    f.arrow("vals", "helm", "values")
    f.arrow("kube", "helm", "creds")
    f.arrow("helm", "api", "2 HTTPS", style="flow_acc")
    f.arrow("api", "work", "3 create", style="flow_acc")
    f.arrow("api", "rel", "3 record", style="flow_acc")
    f.legend("accent", "helm and the history it keeps")
    f.legend("flow_acc", "an install or upgrade")
    f.legend("flow", "reads or pulls")
    return f

"""Carvel: the tools on the path from a repository to a cluster, by laptop or by controller."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The Carvel tools on the path from a repository to a cluster. "
        "1: vendir copies third-party files into the repository and records them in a lock file. "
        "2: ytt renders templates and data values into YAML. "
        "3: kbld replaces image tags with digests. "
        "4: imgpkg pushes the configuration and the image list to a registry as a bundle. "
        "From there, either kapp on your machine deploys the rendered YAML, "
        "or kapp-controller inside the cluster pulls the bundle and runs ytt, kbld and kapp itself."),
        cell_w=196, cell_h=100, top=34)
    f.lane(0, "Files")
    f.lane(1, "Build")
    f.lane(2, "Deliver")
    f.lane(3, "Cluster")
    f.card("up", 0, 0, "Upstream", "Git, releases", style="ghost")
    f.card("vendir", 1, 0, "vendir", "sync and lock", style="accent")
    f.card("repo", 2, 0, "Your repository", "templates, values")
    f.card("ytt", 2, 1, "ytt", "render YAML", style="accent")
    f.card("kbld", 1, 1, "kbld", "pin digests", style="accent")
    f.card("imgpkg", 0, 1, "imgpkg", "make a bundle", style="accent")
    f.card("kapp", 1, 2, "kapp", "from your machine", style="accent")
    f.card("reg", 0, 2, "Registry", "bundle and images")
    f.card("cluster", 1, 3, "Kubernetes", "your application")
    f.card("kc", 0, 3, "kapp-controller", "reconciles", style="accent")
    f.arrow("up", "vendir", "")
    f.arrow("vendir", "repo", "1")
    f.arrow("repo", "ytt", "2")
    f.arrow("ytt", "kbld", "3")
    f.arrow("kbld", "imgpkg", "")
    f.arrow("imgpkg", "reg", "4 push")
    f.arrow("kbld", "kapp", "YAML", style="flow_acc")
    f.arrow("kapp", "cluster", "deploy", style="flow_acc")
    f.arrow("reg", "kc", "pull")
    f.arrow("kc", "cluster", "", style="flow_acc")
    f.legend("accent", "Carvel tools")
    f.legend("ghost", "outside your control")
    return f

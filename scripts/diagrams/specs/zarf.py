"""Zarf: pulls move to build time, one file crosses the gap, the far cluster pulls locally."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Zarf in three lanes: the connected side, the air gap, and the far side. On the connected "
        "side, zarf package create on a build machine pulls the images, Helm charts, and Git "
        "repositories that zarf.yaml names from the internet and writes them into one package "
        "file, a .tar.zst. That file is the only thing that crosses the air gap, carried by hand "
        "to a jump host on the far side. There, zarf package deploy pushes the images into the "
        "in-cluster registry that zarf init set up, and installs the charts through the "
        "Kubernetes API server. As each pod is created, the API server calls the Zarf Agent, a "
        "mutating webhook that rewrites the pod's image references to the in-cluster registry. "
        "The kubelet then pulls every image from that registry, and nothing on the far side "
        "contacts the internet."),
        cell_w=205, cell_h=100, top=34, left=152)
    f.lane(0, "Connected")
    f.lane(1, "Air gap", rows=0.5)
    f.lane(1.5, "Far side", rows=2)
    # connected side: pull everything once, write one file
    f.card("net", 0, 0, "internet", "images, charts, Git", w=0.6)
    f.card("build", 1, 0, "build machine", "zarf package create", style="accent", w=0.6)
    f.card("pkg", 2, 0, "package", ".tar.zst", style="accent", w=0.6)
    # far side: deploy, then every pull stays local
    f.card("jump", 2, 1.5, "jump host", "zarf package deploy", style="accent", w=0.6)
    f.card("api", 1, 1.5, "API server", w=0.6)
    f.card("agent", 0, 1.5, "Zarf Agent", "mutating webhook", style="accent", w=0.6)
    f.card("reg", 2, 2.5, "registry", "from zarf init", style="accent", w=0.6)
    f.card("pods", 1, 2.5, "pods", "kubelet pulls", w=0.6)
    # who dials whom
    f.arrow("build", "net", "pull")
    f.arrow("build", "pkg", "write", style="flow_acc")
    f.arrow("pkg", "jump", "carried by hand", style="dashed")
    f.arrow("jump", "api", "install")
    f.arrow("api", "agent", "webhook")
    f.arrow("jump", "reg", "push images", style="flow_acc")
    f.arrow("pods", "reg", "pull", style="flow_acc")
    f.legend("accent", "Zarf and its package")
    f.legend("flow_acc", "the image path")
    f.legend("flow", "who connects to whom")
    return f

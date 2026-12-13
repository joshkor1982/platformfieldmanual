"""CRI-O: the only client that drives it, and how one pod's sandbox and container start."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How CRI-O starts one pod on a node. 1: the kubelet, or crictl when you debug, calls the "
        "crio daemon over the CRI on its socket, /var/run/crio/crio.sock; nothing else drives it. "
        "2: crio pulls the pause image and the app image from a registry and keeps the layers in "
        "its image store, which uses the overlay driver. 3: crio runs a CNI plugin, configured in "
        "/etc/cni/net.d, which gives the pause container, the pod sandbox, its network namespace. "
        "4: crio starts one conmon process per container. conmon calls the OCI runtime, crun by "
        "default, which creates the nginx container, and the nginx container joins the "
        "sandbox's network namespace. conmon, not crio, holds each container, so restarting crio "
        "leaves containers running."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Outside")
    f.lane(1, "CRI-O")
    f.lane(2, "Helpers")
    f.lane(3, "Pod")
    # who asks, and where images come from
    f.card("kubelet", 1, 0, "kubelet", "or crictl, to debug", w=0.74)
    f.card("reg", 2, 0, "Registry", "images, pause image", w=0.74)
    # the daemon and the state it keeps
    f.card("store", 0, 1, "Image store", "overlay driver", w=0.74)
    f.card("crio", 1, 1, "crio", "crio.sock", style="accent", w=0.74)
    # programs that set up and hold each container
    f.card("crun", 0, 2, "crun", "OCI runtime", w=0.74)
    f.card("conmon", 1, 2, "conmon", "one per container", style="accent", w=0.74)
    f.card("cni", 2, 2, "CNI plugin", "run by crio", w=0.74)
    # the pod itself
    f.card("app", 0, 3, "nginx", "app container", w=0.74)
    f.card("pause", 2, 3, "pause", "sandbox, holds netns", w=0.74)
    # the order a pod starts in
    f.arrow("kubelet", "crio", "1 CRI", style="flow_acc")
    f.arrow("crio", "reg", "2 pull", style="flow_acc", route="h")
    f.arrow("crio", "store", "layers")
    f.arrow("cni", "pause", "3 netns", style="flow_acc")
    f.arrow("crio", "conmon", "4 start", style="flow_acc")
    f.arrow("conmon", "crun", "calls")
    f.arrow("crun", "app", "create", style="flow_acc")
    f.arrow("app", "pause", "joins netns", style="dashed")
    f.legend("accent", "CRI-O and the monitor it starts")
    f.legend("neutral", "what it uses")
    f.legend("flow_acc", "a pod start, in order")
    return f

"""containerd: the clients that share one daemon, and the order in which a pod's container starts."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "containerd on one Linux node, in three lanes. In the Clients lane, the kubelet talks to "
        "containerd over the CRI in the k8s.io namespace, and dockerd, nerdctl and ctr use the "
        "native API in the moby and default namespaces. All of them reach the same daemon on "
        "containerd.sock. A pod start then runs in order: 1, the kubelet asks containerd over "
        "the CRI; 2, containerd pulls the image layers into its content store under "
        "/var/lib/containerd; 3, the overlayfs snapshotter unpacks them into a filesystem; 4, "
        "containerd starts a shim, containerd-shim-runc-v2. The shim calls runc, the OCI "
        "runtime, which creates the container inside the pod, where a pause container holds the "
        "pod's network namespace. The shim, not containerd, is the container's parent, so "
        "containers keep running when containerd restarts."),
        cell_w=196, cell_h=100)
    f.lane(0, "Clients")
    f.lane(1, "containerd", rows=2)
    f.lane(3, "Containers")
    # clients, each in its own containerd namespace
    f.card("kubelet", 0, 0, "kubelet", "CRI, ns k8s.io", style="accent")
    f.card("native", 2, 0, "dockerd, nerdctl, ctr", "ns moby, default")
    # the daemon and where its state lives
    f.card("ctrd", 1, 1, "containerd", "containerd.sock", style="accent", w=0.7)
    f.card("content", 2, 1, "content store", "/var/lib/containerd")
    f.card("snap", 2, 2, "snapshotter", "overlayfs")
    # running containers
    f.card("shim", 0, 3, "shim", "containerd-shim-runc-v2", style="accent")
    f.card("runc", 1, 3, "runc", "OCI runtime", w=0.66)
    f.card("pod", 2, 3, "nginx pod", "pause + app", style="accent", w=0.66)
    # both clients meet at the one socket; the red path is a pod start, in order
    f.arrow("native", "ctrd", "native API", route="h")
    f.arrow("kubelet", "ctrd", "1 CRI", style="flow_acc", route="h")
    f.arrow("ctrd", "content", "2 pull", style="flow_acc")
    f.arrow("content", "snap", "3 unpack", style="flow_acc")
    f.arrow("ctrd", "shim", "4 start", style="flow_acc", route="h")
    f.arrow("shim", "runc", style="flow_acc")
    f.arrow("runc", "pod", "create", style="flow_acc")
    f.note(0.84, 2.22, "the shim is the parent,")
    f.note(0.84, 2.40, "so containers outlive")
    f.note(0.84, 2.58, "a containerd restart")
    f.legend("accent", "containerd and the pod-start path")
    f.legend("neutral", "supporting parts")
    f.legend("flow", "who connects to whom, in order")
    return f

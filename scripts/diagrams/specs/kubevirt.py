"""KubeVirt: how starting a VirtualMachine becomes a QEMU process in an ordinary pod."""
from pfmfig import Flow

ALT = (
    "What happens when you start a KubeVirt virtual machine. 1: you run virtctl start, which reaches "
    "the Kubernetes API server and virt-api. 2: virt-controller sees the change, creates a "
    "VirtualMachineInstance (VMI), and creates a virt-launcher pod for it. 3: the normal Kubernetes "
    "scheduler picks a node for that pod. 4: the kubelet on that node starts the pod. 5: virt-handler, "
    "which runs on every node, sees the VMI on its node and tells libvirt inside the virt-launcher pod "
    "to boot the VM, so QEMU runs as a process in the pod and uses KVM. The VM boots from a "
    "PersistentVolumeClaim (PVC) that a CDI importer filled beforehand from an HTTP server or "
    "container registry."
)


def build():
    f = Flow(760, alt=ALT, cell_w=190, cell_h=100, top=34)
    f.lane(0, "You")
    f.lane(1, "Control plane")
    f.lane(2, "Worker node")
    f.lane(3, "Storage")
    # you
    f.card("you", 0, 0, "virtctl start", "vm-example", style="neutral", w=0.84)
    # control plane
    f.card("api", 0, 1, "API server", "via virt-api", style="neutral", w=0.84)
    f.card("ctrl", 1, 1, "virt-controller", "VMI, launcher pod", style="accent", w=0.84)
    f.card("sched", 2, 1, "scheduler", "picks a node", style="neutral", w=0.84)
    # worker node
    f.card("handler", 0, 2, "virt-handler", "per node, libvirt", style="accent", w=0.84)
    f.card("launcher", 1, 2, "virt-launcher pod", "QEMU + KVM", style="accent", w=0.84)
    f.card("kubelet", 2, 2, "kubelet", "starts the pod", style="neutral", w=0.84)
    # storage
    f.card("cdi", 0, 3, "CDI importer", "HTTP, registry", style="neutral", w=0.84)
    f.card("pvc", 1, 3, "PVC", "the VM disk", style="neutral", w=0.84)
    # the start path, in order
    f.arrow("you", "api", "1", style="flow_acc")
    f.arrow("api", "ctrl", "2", style="flow_acc")
    f.arrow("ctrl", "sched", "3", style="flow_acc")
    f.arrow("sched", "kubelet", "4", style="flow_acc")
    f.arrow("kubelet", "launcher", style="flow_acc")
    f.arrow("handler", "launcher", "5", style="flow_acc")
    f.arrow("launcher", "pvc", "boots from")
    f.arrow("cdi", "pvc", "fills")
    f.note(1.08, 0.36, "a running VM is a pod underneath")
    f.legend("accent", "KubeVirt components")
    f.legend("neutral", "Kubernetes and CDI")
    f.legend("flow_acc", "start path, in order")
    return f

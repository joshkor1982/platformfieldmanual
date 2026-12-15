"""Cluster API: the bootstrap pivot, the management cluster and its providers, and the workload clusters they build."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How Cluster API builds and runs workload clusters. "
        "1: a temporary kind bootstrap cluster creates the first real cluster, then clusterctl move "
        "copies the Cluster API objects into it, the pivot, and the bootstrap cluster is deleted. "
        "2: you change Cluster objects in Git, and a GitOps controller applies them to the management cluster. "
        "3: Cluster API, its core controllers with the kubeadm or RKE2 bootstrap and control plane providers, "
        "hands each machine to the infrastructure provider. "
        "4: the infrastructure provider calls the platform API: a cloud, a hypervisor or a server's BMC. "
        "5: the platform boots each machine from an image with its bootstrap data. "
        "6: the machines join as nodes of a workload cluster, whose kubeconfig and certificate "
        "authorities stay in Secrets in the management cluster. "
        "7: the controllers keep watching each node, and a MachineHealthCheck replaces a machine "
        "whose node stops reporting."),
        cell_w=196, cell_h=100, top=34)
    f.lane(0, "Bootstrap")
    f.lane(1, "Management")
    f.lane(2, "Platform")
    f.lane(3, "Workload")
    f.card("kind", 1, 0, "kind cluster", "temporary", style="ghost")
    f.card("git", 0, 1, "Git", "Cluster files", w=0.64)
    f.card("mgmt", 1, 1, "Cluster API", "core + kubeadm or RKE2", style="accent")
    f.card("infra", 2, 1, "Infra provider", "CAPA, CAPV, Metal3")
    f.card("api", 2, 2, "Platform API", "cloud, hypervisor, BMC")
    f.card("node", 2, 3, "Machines", "VMs or servers")
    f.card("wl", 1, 3, "Workload cluster", "your apps run here", style="accent")
    f.arrow("kind", "mgmt", "1 pivot: move", style="flow_acc")
    f.arrow("git", "mgmt", "2 apply")
    f.arrow("mgmt", "infra", "3", style="flow_acc")
    f.arrow("infra", "api", "4 create", style="flow_acc")
    f.arrow("api", "node", "5 boot", style="flow_acc")
    f.arrow("node", "wl", "6 join", style="flow_acc")
    f.arrow("mgmt", "wl", "7 watch", style="dashed")
    f.note(1.95, 0.30, "deleted after the pivot")
    f.note(0.02, 3.22, "its kubeconfig and CAs")
    f.note(0.02, 3.40, "live in management")
    f.legend("accent", "what Cluster API runs and builds")
    f.legend("flow_acc", "the build path, in order")
    f.legend("ghost", "temporary")
    return f

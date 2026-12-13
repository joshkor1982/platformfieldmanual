"""Bare Metal and Hypervisors: Kubernetes in VMs on three Proxmox VE servers, failure scope spread."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Kubernetes in VMs on three physical servers that run Proxmox VE, one server per column. "
        "A management cluster runs Cluster API with the Proxmox provider, CAPMOX, and calls the "
        "Proxmox VE API on port 8006 to clone node VMs. Each server holds one control-plane VM of "
        "the production cluster and one Ceph disk, an OSD. The three control-plane VMs keep etcd "
        "in step with each other on port 2380, and Ceph copies each VM disk to the other servers. "
        "If one server fails, production loses one of three control-plane members and keeps "
        "quorum, and Ceph still holds two copies of every disk."),
        cell_w=196, cell_h=92, top=34)
    f.lane(0, "Management")
    f.lane(1, "Hypervisor")
    f.lane(2, "Production")
    f.lane(3, "Storage")
    f.card("capi", 1, 0, "Cluster API", "CAPMOX provider")
    for i in range(3):
        n = i + 1
        f.card(f"pve{n}", i, 1, f"Server {n}", "Proxmox VE")
        f.card(f"cp{n}", i, 2, f"control plane {n}", "VM, etcd :2380", style="accent")
        f.card(f"osd{n}", i, 3, "Ceph OSD", "one copy of each disk")
    f.arrow("capi", "pve2", "clone VMs :8006")
    f.arrow("cp1", "cp2", style="flow_acc")
    f.arrow("cp2", "cp3", style="flow_acc")
    f.arrow("osd1", "osd2")
    f.arrow("osd2", "osd3")
    f.legend("accent", "production control plane, one VM per server")
    f.legend("flow_acc", "etcd peers")
    f.legend("flow", "who connects to whom")
    return f

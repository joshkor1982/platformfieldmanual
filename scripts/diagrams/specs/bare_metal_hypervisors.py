"""Bare Metal and Hypervisors: Kubernetes in VMs on three Proxmox VE servers, failure scope spread."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Kubernetes in VMs on three physical servers that run Proxmox VE. A management cluster "
        "runs Cluster API with the Proxmox provider and calls the Proxmox VE API on port 8006 to "
        "clone node VMs. Each server holds one control-plane VM of the production cluster, a VM "
        "of a second, staging cluster, and a Ceph disk. The three production control-plane VMs "
        "keep etcd in step with each other on port 2380, and Ceph copies each VM disk to the other "
        "servers. If one server fails, production loses one of three control-plane members and "
        "keeps quorum, and Ceph still holds two copies of every disk."))
    # who builds the clusters
    s.zone(-4.8, 2.4, 2.6, 2.2, "Management")
    s.add("capi", -4.1, 2.9, "stack", "Cluster API", style="neutral", sub="CAPMOX")
    # one strip per physical server
    for i, x in enumerate((0.0, 3.8, 7.6), start=1):
        s.zone(x, 0, 2.6, 12.4, f"Server {i}")
        s.add(f"pve{i}", x + 0.8, 0.6, "server", "Proxmox VE", style="neutral", sub=f"pve{i}")
        s.add(f"cp{i}", x + 0.8, 3.9, "node", f"prod cp {i}", sub="VM, etcd")
        s.add(f"stg{i}", x + 0.8, 7.2, "node", "staging", style="neutral", sub="VM")
        s.add(f"osd{i}", x + 0.85, 10.5, "disk", "Ceph", style="neutral", sub="OSD")
    # who dials whom
    s.link("capi", "pve1", style="flow_acc")
    s.note(-1.6, 1.2, "clone VMs :8006")
    s.link("cp1", "cp2", both=True, lift=0.45)
    s.link("cp2", "cp3", both=True, lift=0.45)
    s.link("osd1", "osd2", both=True, lift=0.2)
    s.link("osd2", "osd3", both=True, lift=0.2)
    s.note(11.0, 4.4, "etcd peers :2380", anchor="start")
    s.note(11.0, 11.0, "3 replicas per disk", anchor="start")
    s.legend("accent", "production control plane, one VM per server")
    s.legend("neutral", "hosts, other VMs, storage")
    s.legend("flow", "who connects to whom")
    return s

"""Choosing Your Automation Layer: one owner per layer, joined by hand-offs of data (the worked example site)."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The worked example site, one tool per layer, joined by hand-offs of data. "
        "On the hosts, the provisioning system hands the server names to Ansible as a static "
        "inventory file. On the hypervisor, OpenTofu hands its outputs to Ansible as an inventory "
        "and to Cluster API as a variables file. image-builder hands Cluster API the VM template "
        "name. Cluster API stores each new cluster's kubeconfig in a Secret, which a bootstrap job "
        "reads once to install Flux. Flux then deploys platform services and applications from Git "
        "commits only. Ansible and OpenTofu run one-shot, with weekly and nightly drift checks; "
        "Cluster API and Flux reconcile continuously."),
        cell_w=200, cell_h=104, top=34)
    f.lane(0, "Hosts")
    f.lane(1, "Hypervisor")
    f.lane(2, "Clusters")
    f.lane(3, "In cluster")
    f.card("prov", 0, 0, "Provisioning", "BIOS, RAID, Proxmox", w=0.74)
    f.card("ans", 1, 0, "Ansible", "host OS settings", w=0.74)
    f.card("tofu", 1, 1, "OpenTofu", "bridges, pools, VMs", w=0.74)
    f.card("img", -0.1, 2, "image-builder", "Packer + Ansible", w=0.74)
    f.card("capi", 1, 2, "Cluster API", "prod + staging", style="accent", w=0.74)
    f.card("flux", 1, 3, "Flux", "reconciles from Git", style="accent", w=0.74)
    f.card("apps", 2, 3, "Services + apps", "ingress, monitoring", w=0.74)
    f.arrow("prov", "ans", "hosts")
    f.arrow("tofu", "ans", "tofu output -json")
    f.arrow("tofu", "capi", "variables file")
    f.arrow("img", "capi", "template")
    f.arrow("capi", "flux", "kubeconfig Secret, once")
    f.arrow("flux", "apps", "Git")
    f.note(1.9, 0.35, "one-shot: weekly")
    f.note(1.9, 0.53, "ansible --check")
    f.note(1.9, 1.35, "one-shot: nightly")
    f.note(1.9, 1.53, "tofu plan")
    f.legend("accent", "continuous: reconciles")
    f.legend("neutral", "one-shot: run by a pipeline")
    f.legend("flow", "a hand-off of data")
    return f

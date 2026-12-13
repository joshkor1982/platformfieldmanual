"""Ansible: one control node pushes modules to managed nodes over SSH, with no agent."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Ansible in two lanes: the control node and the managed nodes. On the control node you run "
        "ansible-playbook, which reads two files: the inventory, inventory.ini, the list of managed "
        "nodes in groups, and the playbook, site.yml, the list of tasks. For each task the control "
        "node opens an SSH connection on port 22 to every managed node in the play, here web1, web2 "
        "and db1, copies a small module program across, runs it, collects the JSON result and "
        "deletes the module. The managed nodes run no Ansible agent; they need only an SSH server "
        "and Python, and Ansible is installed only on the control node. "
        "Every connection starts at the control node."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "Control node", rows=2)
    f.lane(2, "Managed nodes")
    # control node: the two files it reads, and the engine
    f.card("files", 1, 0, "inventory, playbook", "inventory.ini, site.yml", w=0.84)
    f.card("ctl", 1, 1, "ansible-playbook", "ansible-core", style="accent", w=0.84)
    # managed nodes: no agent, only sshd and Python
    f.card("web1", 0, 2, "web1", "sshd + Python", style="accent", w=0.7)
    f.card("web2", 1, 2, "web2", "sshd + Python", style="accent", w=0.84)
    f.card("db1", 2, 2, "db1", "sshd + Python", style="accent", w=0.7)
    # who dials whom: every arrow starts at the control node
    f.arrow("ctl", "files", "reads")
    f.arrow("ctl", "web1", "SSH :22", style="flow_acc")
    f.arrow("ctl", "web2", "SSH :22", style="flow_acc")
    f.arrow("ctl", "db1", "SSH :22", style="flow_acc")
    for i, t in enumerate(("per task, per host:", "copy module, run it,", "JSON back, delete")):
        f.note(2.0, 0.22 + 0.17 * i, t)
    for i, t in enumerate(("Ansible is installed", "here only; managed", "nodes run no agent")):
        f.note(0.02, 0.22 + 0.17 * i, t)
    f.legend("accent", "control node, managed nodes")
    f.legend("flow_acc", "SSH from the control node")
    f.legend("flow", "local file read")
    return f

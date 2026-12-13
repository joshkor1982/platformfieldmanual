"""Ansible: one control node pushes modules to managed nodes over SSH, with no agent."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Ansible as a site plan in two strips. On the control node you run ansible-playbook, which "
        "reads the inventory, the list of managed nodes in groups, and the playbook, the list of "
        "tasks. For each task the control node opens an SSH connection on port 22 to every managed "
        "node in the play, copies a small module program across, runs it, collects the JSON result "
        "and deletes the module. The managed nodes run no Ansible agent; they need only an SSH "
        "server and Python. Every connection starts at the control node."))
    s.zone(0, 0, 11.0, 2.6, "Managed nodes")
    s.zone(0, 6.6, 11.0, 5.0, "Control node")
    # managed nodes: no agent, only sshd and Python
    s.add("web1", 1.75, 1.25, "node", "web1", sub="192.0.2.11")
    s.add("web2", 5.0, 1.0, "node", "web2", sub="192.0.2.12")
    s.add("db1", 8.5, 1.5, "node", "db1", sub="192.0.2.21")
    # control node: the engine and the two files it reads
    s.add("ctl", 5.0, 9.0, "server", "ansible-playbook", sub="ansible-core")
    s.add("inv", 1.95, 9.95, "disk", "inventory", style="neutral", sub="inventory.ini")
    s.add("pb", 8.0, 7.3, "disk", "playbook", style="neutral", sub="site.yml")
    # who dials whom
    s.link("ctl", "inv", "reads", lift=0.2)
    s.link("ctl", "pb", "reads", lift=0.2)
    s.link("ctl", "web1", style="flow_acc", lift=0.45)
    s.link("ctl", "web2", "SSH :22", style="flow_acc", lift=0.45)
    s.link("ctl", "db1", style="flow_acc", lift=0.45)
    s.note(1.3, 2.6, "no agent: sshd + Python", anchor="end")
    for i, t in enumerate(("per task, per host:", "copy module, run it,", "JSON back, delete")):
        s.note(10.3 + 0.45 * i, 6.2 + 0.45 * i, t, anchor="start")
    s.legend("accent", "control node, managed hosts")
    s.legend("flow_acc", "SSH from the control node")
    s.legend("neutral", "files it reads")
    return s

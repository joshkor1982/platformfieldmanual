"""Cluster Autoscaling: how a burst of pods turns into new nodes, layer by layer."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A burst moving through the autoscaling layers, numbered like the steps in the text. 1: the "
        "HorizontalPodAutoscaler raises a Deployment from 4 to 10 replicas. 2: the scheduler places "
        "2 new pods on the existing nodes and marks the other 4 Pending with Insufficient cpu. "
        "3: the node autoscaler sees the pending pods, simulates them on a template node and asks "
        "the infrastructure, such as a cloud API, for 2 more instances. 4: the instances boot, join "
        "the cluster and report Ready, which takes minutes, and the scheduler places the waiting "
        "pods. Steps 1 and 2 take seconds. Pod autoscalers only ask for pods; only the node "
        "autoscaler adds capacity."),
        cell_w=180, cell_h=100, top=34)
    f.lane(0, "Pod layer")
    f.lane(1, "Scheduler")
    f.lane(2, "Node autoscaler")
    f.lane(3, "Infrastructure")
    f.card("hpa", 0, 0, "HPA", "replicas 4 to 10")
    f.card("sched", 0, 1, "Scheduler", "2 pods fit now")
    f.card("pend", 1, 1, "4 pods Pending", "Insufficient cpu")
    f.card("run", 2, 1, "Pods Running", "on the new nodes")
    f.card("ca", 1, 2, "Node autoscaler", "fits template node", style="accent")
    f.card("cloud", 1, 3, "Cloud API", "add 2 instances")
    f.card("nodes", 2, 3, "2 new nodes", "boot, join, Ready")
    f.arrow("hpa", "sched", "1 +6 pods")
    f.arrow("sched", "pend", "2")
    f.arrow("pend", "ca", "3 watch", style="flow_acc")
    f.arrow("ca", "cloud", "3 scale up", style="flow_acc")
    f.arrow("cloud", "nodes", "4", style="flow_acc")
    f.arrow("nodes", "run", "4", style="flow_acc")
    f.note(0.0, 2.28, "steps 1-2:")
    f.note(0.0, 2.46, "seconds")
    f.note(2.56, 2.28, "step 4:")
    f.note(2.56, 2.46, "minutes")
    f.legend("accent", "the only part that adds nodes")
    f.legend("flow_acc", "the scale-up path")
    f.legend("flow", "pod scheduling")
    return f

"""Multus and SR-IOV: how Multus gives one pod a second interface, in call order."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How Multus builds the pod track-reader with two interfaces. 1: the container runtime runs "
        "the first file in /etc/cni/net.d, 00-multus.conf, so it calls Multus. 2: Multus reads the "
        "pod's networks annotation and the NetworkAttachmentDefinition sensor-net from the "
        "Kubernetes API. 3: Multus calls the primary CNI, which creates eth0 on the cluster network "
        "with address 10.244.1.5. 4: Multus calls the macvlan plugin named in the NAD, which creates "
        "net1 on VLAN 100 through the parent eth0.100 with address 198.51.100.101. 5: Multus writes "
        "the network-status annotation on the pod through the API, listing both interfaces."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Runtime")
    f.lane(1, "Multus")
    f.lane(2, "Plugins")
    f.lane(3, "Pod")
    # the runtime starts the chain by running the first CNI config file
    f.card("rt", 0, 0, "Container runtime", "runs 00-multus.conf", w=0.86)
    # the meta-plugin and the API it reads the request from
    f.card("multus", 1, 1, "Multus", "meta-plugin", style="accent", w=0.86)
    f.card("api", 2, 1, "Kubernetes API", "NAD sensor-net", w=0.86)
    # the plugins Multus calls
    f.card("primary", 0, 2, "Primary CNI", "10-calico.conflist", w=0.86)
    f.card("macvlan", 2, 2, "macvlan plugin", "master eth0.100", style="accent", w=0.86)
    # what the pod ends up with
    f.card("eth0", 0, 3, "eth0", "10.244.1.5, cluster", w=0.86)
    f.card("net1", 2, 3, "net1", "198.51.100.101, VLAN 100", style="accent", w=0.86)
    # call order
    f.arrow("rt", "multus", "1", route="h")
    f.arrow("multus", "api", "2")
    f.arrow("multus", "primary", "3", route="h")
    f.arrow("multus", "macvlan", "4", style="flow_acc", route="v")
    f.arrow("primary", "eth0")
    f.arrow("macvlan", "net1", style="flow_acc")
    f.note(2.43, 1.8, "5: Multus writes network-status", anchor="middle")
    f.legend("accent", "the extra network")
    f.legend("neutral", "what every pod has")
    f.legend("flow", "a call, in order")
    return f

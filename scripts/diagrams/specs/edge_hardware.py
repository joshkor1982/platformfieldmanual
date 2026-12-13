"""Edge Hardware: one remote site as a K3s cluster, with a second way in that does not share the primary link."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "One remote site drawn as three areas: edge nodes, the site rack and a remote hub. In the "
        "edge area, a Raspberry Pi bridges a serial sensor to MQTT and two Jetson-class boards carry "
        "a GPU taint so only inference pods land on them. The Pi and both Jetson boards run the K3s "
        "agent, and each one dials the K3s server in the site rack on TCP 6443. The K3s server reads "
        "a UPS over USB through NUT. The site's primary link to the remote hub is down, so a cellular "
        "modem carries a second path: the site dials out over WireGuard to a hub you control, which "
        "needs no inbound rule at the site, and you reach the site through that hub."))
    # three columns: the edge boards, the site rack, the hub you control
    s.zone(0, 0, 2.4, 11.0, "Edge nodes", label_at="right")
    s.zone(4.4, 2.0, 2.4, 9.0, "Site rack", label_at="right")
    s.zone(10.0, 1.0, 2.4, 5.8, "Remote hub", label_at="right")
    # the edge nodes
    s.add("sensor", 1.0, 0.6, "device", "sensor", style="neutral", sub="serial")
    s.add("pi", 0.85, 3.8, "small", "Pi", sub="MQTT")
    s.add("j1", 0.7, 5.8, "node", "Jetson 1", sub="GPU taint")
    s.add("j2", 0.7, 8.8, "node", "Jetson 2", sub="GPU taint")
    # the site rack
    s.add("srv", 5.1, 5.6, "server", "K3s server", sub=":6443")
    s.add("ups", 5.1, 9.2, "ups", "UPS", style="neutral", sub="NUT")
    # the hub
    s.add("hub", 10.7, 3.8, "server", "WireGuard hub", style="neutral")
    s.add("you", 11.0, 1.4, "person", "you", style="neutral")
    # who dials whom
    s.link("pi", "srv", "", style="flow_acc")
    s.link("j1", "srv", "", style="flow_acc")
    s.link("j2", "srv", "", style="flow_acc")
    s.link("sensor", "pi")
    s.link("srv", "ups", "USB", style="dashed")
    s.link("srv", "hub", "primary, down", style="bad")
    s.link("srv", "hub", "cellular, WireGuard", lift=0.9)
    s.link("you", "hub")
    s.legend("accent", "K3s cluster")
    s.legend("flow_acc", "agent joins server")
    s.legend("flow", "dials out")
    s.legend("bad", "failed link")
    return s

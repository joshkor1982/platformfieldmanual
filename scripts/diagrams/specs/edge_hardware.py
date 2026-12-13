"""Edge Hardware: one remote site as a K3s cluster, with a second way in that does not share the primary link."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One remote site in three lanes: the remote hub, the site rack and the edge devices. In "
        "the edge lane, a Raspberry Pi bridges a serial sensor to MQTT, and two Jetson-class "
        "boards carry a GPU taint so only inference pods land on them. The Pi and the Jetson "
        "boards run the K3s agent, and each one dials the K3s server in the site rack on TCP "
        "6443. The K3s server also reads a UPS over USB through NUT. The site's primary link to "
        "the remote hub is down, so a cellular modem carries a second path: the site dials out "
        "over WireGuard to a hub you control, which needs no inbound rule at the site, and you "
        "reach the site through that hub."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Remote hub")
    f.lane(1, "Site rack")
    f.lane(2, "Edge")
    # the hub you control
    f.card("hub", 1, 0, "WireGuard hub", "you control it", w=0.6)
    f.card("you", 2, 0, "you", "operator", w=0.6)
    # the site rack: the server and the second way out
    f.card("modem", 0, 1, "modem", "cellular", w=0.6)
    f.card("srv", 1, 1, "K3s server", ":6443, UPS via NUT", style="accent", w=0.6)
    # the edge devices
    f.card("sensor", 0, 2, "sensor", "field device", w=0.6)
    f.card("pi", 1, 2, "Pi", "MQTT bridge", style="accent", w=0.6)
    f.card("jet", 2, 2, "Jetson x2", "GPU taint", style="accent", w=0.6)
    # agents dial the server inside the site
    f.arrow("sensor", "pi", "serial")
    f.arrow("pi", "srv", "agent", style="flow_acc")
    f.arrow("jet", "srv", "agent", style="flow_acc", route="v")
    # the site dials out; the primary link is down
    f.arrow("srv", "hub", "primary, down", style="bad")
    f.arrow("srv", "modem", "backup")
    f.arrow("modem", "hub", "WireGuard", route="v")
    f.arrow("you", "hub")
    f.legend("accent", "K3s cluster")
    f.legend("flow_acc", "agent joins server")
    f.legend("flow", "dials out")
    f.legend("bad", "failed link")
    return f

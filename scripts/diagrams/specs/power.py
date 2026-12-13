"""Power: how NUT coordinates a shutdown across every host one UPS feeds."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "One UPS and the hosts it feeds, drawn as three areas read left to right in shutdown order. "
        "On the left, a workload host and a storage host each run upsmon as NUT secondaries. Both "
        "connect through the network switch to upsd on the NUT primary, on TCP port 3493. The switch "
        "is on the UPS too, because a secondary that loses contact while on battery shuts down. On "
        "the right, the NUT primary is cabled to the UPS over USB: its driver reads the UPS status, "
        "OB for on battery and LB for low battery. The workload host stops first, after a timer on "
        "battery; the storage host stops when the UPS goes critical; the primary stops last and, at "
        "the end of its shutdown, tells the UPS to cut power to everything it feeds."))
    # three columns, read left to right in shutdown order
    s.zone(0, 2.5, 2.4, 6.2, "Secondaries", label_at="right")
    s.zone(4.6, 2.4, 2.4, 3.6, "Network", label_at="right")
    s.zone(9.2, -0.2, 2.4, 6.2, "Primary and UPS", label_at="right")
    # secondaries
    s.add("work", 0.7, 3.3, "node", "workload", sub="stops 1st")
    s.add("stor", 0.7, 6.5, "db", "storage", sub="stops 2nd")
    # network
    s.add("sw", 5.0, 3.6, "switch", "switch", style="neutral", sub="on the UPS")
    # power
    s.add("pri", 9.9, 3.9, "server", "NUT primary", sub="upsd, stops last")
    s.add("ups", 9.9, 0.4, "ups", "UPS", style="neutral", sub="reports OB, LB")
    # who connects to whom
    s.link("pri", "ups", "USB")
    s.link("work", "sw", "", style="flow_acc")
    s.link("stor", "sw", "", style="flow_acc")
    s.link("sw", "pri", ":3493", style="flow_acc")
    s.legend("accent", "hosts running NUT")
    s.legend("flow_acc", "upsmon reaches upsd")
    s.legend("flow", "driver reads the UPS")
    return s

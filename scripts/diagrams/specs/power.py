"""Power: how NUT coordinates a shutdown across every host one UPS feeds."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One UPS and the hosts it feeds, in three lanes: the secondaries, the network, and the "
        "primary with the UPS. A workload host and a storage host each run upsmon as NUT "
        "secondaries. Both connect through the network switch to upsd on the NUT primary, on TCP "
        "port 3493. The switch is on the UPS too, because a secondary that loses contact while on "
        "battery shuts down. The NUT primary is cabled to the UPS over USB: its driver reads the "
        "UPS status, OB for on battery and LB for low battery. The workload host stops first, "
        "after a timer on battery; the storage host stops when the UPS goes critical; the primary "
        "stops last and, at the end of its shutdown, tells the UPS to cut power to everything it "
        "feeds."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Secondaries")
    f.lane(1, "Network")
    f.lane(2, "Primary and UPS")
    # secondaries run upsmon; the sub-line gives the shutdown order
    f.card("work", 0, 0, "workload host", "upsmon, stops 1st", style="accent", w=0.66)
    f.card("stor", 1, 0, "storage host", "upsmon, stops 2nd", style="accent", w=0.66)
    f.card("sw", 1, 1, "switch", "on the UPS", w=0.66)
    f.card("pri", 1, 2, "NUT primary", "upsd, stops last", style="accent", w=0.66)
    f.card("ups", 2, 2, "UPS", "reports OB, LB", w=0.66)
    # every upsmon reaches upsd through the switch
    f.arrow("work", "sw", "upsmon", style="flow_acc", route="v")
    f.arrow("stor", "sw", "upsmon", style="flow_acc")
    f.arrow("sw", "pri", "TCP 3493", style="flow_acc")
    # only the primary talks to the UPS
    f.arrow("pri", "ups", "USB")
    f.legend("accent", "hosts running NUT")
    f.legend("flow_acc", "upsmon reaches upsd")
    f.legend("flow", "driver reads the UPS")
    return f

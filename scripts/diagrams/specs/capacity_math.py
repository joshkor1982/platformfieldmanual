"""Capacity Math: how 30 days of logs becomes a raw disk order, one factor at a time."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How a demand becomes a raw disk order, using 30 days of logs at 100 GB a day. "
        "1: 100 GB a day kept for 30 days is 3 TB of data. 2: three replicas make it 9 TB. "
        "3: ext4 reserves 5 percent for root, so divide by 0.95 for about 9.5 TB. "
        "4: Longhorn stops placing replicas below 25 percent free, so divide by 0.75. "
        "5: the raw disk to buy is about 12.6 TB, over four times the data. "
        "The first guess, a 3 TB disk, holds about 7 days of these logs, not 30."),
        cell_w=192, cell_h=100, top=34)
    f.lane(0, "Demand")
    f.lane(1, "Limits")
    f.lane(2, "First guess")
    f.card("rate", 0, 0, "Write rate", "100 GB a day", w=0.86)
    f.card("kept", 1, 0, "Retention", "x 30 days = 3 TB", w=0.86)
    f.card("copies", 2, 0, "Replicas", "x 3 = 9 TB", w=0.86)
    f.card("fs", 2, 1, "ext4 reserve", "/ 0.95 = 9.5 TB", w=0.86)
    f.card("fill", 1, 1, "Fill limit", "/ 0.75 = 12.6 TB", w=0.86)
    f.card("buy", 0, 1, "Raw disk to buy", "12.6 TB, 4.2x the data", style="accent", w=0.86)
    f.card("guess", 0, 2, "3 TB disk", "holds about 7 days", style="bad", w=0.86)
    f.arrow("rate", "kept", "1", style="flow_acc")
    f.arrow("kept", "copies", "2", style="flow_acc")
    f.arrow("copies", "fs", "3", style="flow_acc")
    f.arrow("fs", "fill", "4", style="flow_acc")
    f.arrow("fill", "buy", "5", style="flow_acc")
    f.note(1.0, 2.36, "3 TB / 3 x 0.95 x 0.75 = 0.71 TB of logs")
    f.legend("accent", "what to order")
    f.legend("flow_acc", "one factor, applied in order")
    f.legend("bad", "plan that skips the factors")
    return f

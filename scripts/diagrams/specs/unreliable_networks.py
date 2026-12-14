"""Unreliable networks: a site that keeps working alone, a bounded spool, and the fixes along a bad link."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A site that keeps working alone, joined to a central hub by an unreliable link. 1: local "
        "producers publish to a local broker, which keeps serving local users such as screens and alarms whether "
        "or not the link is up. 2: every message also goes into a bounded spool on the site, capped by "
        "bytes and by age. When the spool reaches its cap, the oldest low-priority messages are "
        "dropped first and every drop is counted. 3: a drain process sends the spool across the "
        "link, oldest first, retrying with exponential backoff and full jitter, and deletes a "
        "message only after the hub acknowledges it. The link fails in four ways: it goes down, "
        "its round trip is long (about 600 ms on a satellite), it is narrow, and its path carries "
        "smaller packets than the site sends. The fixes are jittered reconnects, timeouts sized "
        "from the measured round trip, and a TCP MSS clamp on the site router. 4: the hub broker "
        "ignores any message ID it has already stored, so a message resent after a lost "
        "acknowledgement is stored once, and hands the data to hub consumers."),
        cell_w=196, cell_h=100, top=34)
    f.lane(0, "Site")
    f.lane(1, "Spool")
    f.lane(2, "Link")
    f.lane(3, "Hub")
    # the site keeps working with the link down
    f.card("prod", 0, 0, "Producers", "meters, apps", w=0.7)
    f.card("lb", 1, 0, "Local broker", "works alone", style="accent", w=0.7)
    f.card("lc", 2, 0, "Local users", "screens, alarms", w=0.7)
    # store and forward, bounded
    f.card("drop", 0, 1, "Dropped first", "oldest low first", w=0.7)
    f.card("spool", 1, 1, "Bounded spool", "bytes + age cap", style="accent", w=0.7)
    # the link and what goes wrong on it
    f.card("link", 1, 2, "Unreliable link", "down, slow, narrow", style="bad", w=0.7)
    # the hub
    f.card("hub", 1, 3, "Hub broker", "dedupe by msg ID", style="accent", w=0.7)
    f.card("hc", 2, 3, "Hub consumers", "dashboards", w=0.7)
    f.arrow("prod", "lb", "1", style="flow_acc")
    f.arrow("lb", "lc", "local")
    f.arrow("lb", "spool", "2 spool", style="flow_acc")
    f.arrow("spool", "drop", "full", style="dashed")
    f.arrow("spool", "link", "3 drain", style="flow_acc")
    f.arrow("link", "hub", "4 forward", style="flow_acc")
    f.arrow("hub", "hc", "deliver")
    f.note(2.0, 2.12, "fixes on the link:")
    f.note(2.0, 2.29, "jittered reconnect")
    f.note(2.0, 2.46, "timeouts from RTT")
    f.note(2.0, 2.63, "TCP MSS clamp")
    f.note(0.0, 2.12, "how it fails:")
    f.note(0.0, 2.29, "outage, 600 ms RTT,")
    f.note(0.0, 2.46, "low rate, small MTU")
    f.legend("accent", "the site and hub path")
    f.legend("flow_acc", "steps, in order")
    f.legend("bad", "where it fails")
    return f

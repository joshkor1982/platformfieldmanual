"""Rust: the Lab 3 async server, one store task that owns the map, fed by many connection tasks."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The Lab 3 Tokio server. 1: clients connect over TCP to port 7070. 2: the accept loop in the "
        "main task spawns one handle task per connection, each holding its own clone of the channel "
        "sender. 3: each handle task parses lines and sends good tracks into one bounded mpsc channel "
        "of 1024; a bad line is printed to stderr and never sent. 4: the store task is the only owner "
        "of the HashMap and receives tracks from the channel, so the map needs no lock. When the "
        "channel is full, senders wait instead of growing memory. Ctrl-C cancels a CancellationToken "
        "that stops every handle task; once every sender clone is dropped, the store task's receive "
        "loop ends and it returns the map."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Clients")
    f.lane(1, "Main task")
    f.lane(2, "Conn tasks")
    f.lane(3, "Store task")
    f.card("ca", 0, 0, "Client A", "one track per line", w=0.72)
    f.card("cb", 1, 0, "Client B", "TCP :7070", w=0.72)
    f.card("op", 2, 0, "Operator", "presses Ctrl-C", style="ghost", w=0.72)
    f.card("acc", 1, 1, "Accept loop", "select! accept, ctrl_c", w=0.72)
    f.card("tok", 2, 1, "CancellationToken", "cancel() on Ctrl-C", w=0.72)
    f.card("rej", 0, 2, "stderr", "line rejected", style="bad", w=0.72)
    f.card("h", 1, 2, "handle() x N", "parse; own tx clone", w=0.72)
    f.card("ch", 1, 3, "mpsc channel", "bounded, 1024", style="accent", w=0.72)
    f.card("st", 2, 3, "store_task", "owns the HashMap", style="accent", w=0.72)
    f.arrow("ca", "acc", "1", route="v")
    f.arrow("cb", "acc", "1")
    f.arrow("op", "tok", "ctrl_c")
    f.arrow("acc", "h", "2 spawn")
    f.arrow("tok", "h", "stop", style="dashed", route="v")
    f.arrow("h", "rej", "Err", style="bad")
    f.arrow("h", "ch", "3 send", style="flow_acc")
    f.arrow("ch", "st", "4 recv", style="flow_acc")
    f.note(0.04, 3.24, "full: senders wait")
    f.note(0.04, 3.46, "no senders: loop ends")
    f.legend("accent", "where the data lives")
    f.legend("flow_acc", "a track, in order")
    f.legend("bad", "rejected")
    return f

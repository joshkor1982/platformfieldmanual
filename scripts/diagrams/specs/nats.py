"""NATS: one publish, two delivery contracts inside the same server (Core NATS and JetStream)."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One NATS server handling one publish two ways. 1: sensor-1 publishes a reading on the "
        "subject site-a.sensor-1.readings. 2: Core NATS routing matches the subject and forwards a "
        "copy to the live dashboard, which subscribes to site-a.*.readings. Core NATS stores nothing, "
        "so a subscriber that is not connected now misses the message. 3: in the same server, the "
        "JetStream stream READINGS captures site-a.*.readings and stores the message on disk. "
        "4: the stream returns a publish acknowledgement, PubAck, to sensor-1 to confirm it is stored. "
        "5: the durable consumer, the server's record of one reader's progress, takes the next stored "
        "message. 6: it delivers the message to the archiver, and the archiver acknowledges it. The "
        "consumer records that position, so an archiver that restarts resumes where it stopped."),
        cell_w=196, cell_h=100, top=34, left=156)
    f.lane(0, "Core NATS")
    f.lane(1, "JetStream", rows=2)
    f.card("pub", 0, 0, "sensor-1", "site-a.sensor-1.readings", w=0.7)
    f.card("core", 1, 0, "Subject routing", "stores nothing", style="accent", w=0.7)
    f.card("dash", 2, 0, "Dashboard", "only while connected", w=0.7)
    f.card("stream", 1, 1, "Stream READINGS", "on disk", style="accent", w=0.7)
    f.card("cons", 1, 2, "Durable consumer", "keeps position", style="accent", w=0.7)
    f.card("arch", 2, 2, "Archiver", "acks each message", w=0.7)
    f.arrow("pub", "core", "1", style="flow_acc")
    f.arrow("core", "dash", "2", style="flow_acc")
    f.arrow("core", "stream", "3 capture", style="flow_acc")
    f.arrow("stream", "pub", "4 PubAck", route="h")
    f.arrow("stream", "cons", "5", style="flow_acc")
    f.arrow("cons", "arch", "6", style="flow_acc")
    f.note(1.88, 1.18, "two different acks:")
    f.note(1.88, 1.36, "PubAck = stored")
    f.note(1.88, 1.54, "consumer ack = handled")
    f.note(-0.1, 2.24, "a restarted archiver")
    f.note(-0.1, 2.42, "resumes from here")
    f.legend("accent", "inside one NATS server")
    f.legend("flow_acc", "a message, in order")
    f.legend("flow", "PubAck: stored")
    return f

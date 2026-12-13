"""Kafka: who dials whom in a KRaft cluster, and where records, copies and metadata live."""
from pfmfig import Flow

ALT = (
    "A three-broker Kafka cluster in KRaft mode, following one partition, P0, of the topic "
    "site-a.readings, in three lanes: the producers, the cluster, and the consumers. The sensors, "
    "the producers, append records to broker 2, the leader of P0, on port 9092; the record key, "
    "the sensor ID, picks the partition. Brokers 1 and 3 hold follower copies of P0 and fetch new "
    "records from the leader. Every broker connects to the controllers, a KRaft quorum, on port "
    "9093 for cluster metadata, such as which broker leads each partition. Two consumer groups, "
    "archive and dashboard, fetch from the same leader on port 9092. Each group keeps its own "
    "committed offset, archive at 1,200 and dashboard at 1,500, so they read the same records at "
    "their own pace and reading deletes nothing."
)


def build():
    f = Flow(760, alt=ALT, cell_w=195, cell_h=100, top=34)
    f.lane(0, "Producers")
    f.lane(1, "Cluster", rows=2)
    f.lane(3, "Consumers")
    # the producer appends to the leader of P0
    f.card("sensors", 1, 0, "sensors", "key = sensor ID", w=0.72)
    # the cluster: the leader, its followers, and the metadata quorum
    f.card("b2", 1, 1, "broker 2", "P0 leader :9092", style="accent", w=0.72)
    f.card("fol", 0, 1, "brokers 1 and 3", "P0 followers", style="accent", w=0.72)
    f.card("ctrl", 0, 2, "controllers", "KRaft quorum :9093", w=0.72)
    # two consumer groups, each with its own committed offset
    f.card("arch", 1, 3, "archive", "offset 1,200", w=0.72)
    f.card("dash", 2, 3, "dashboard", "offset 1,500", w=0.72)
    # who dials whom
    f.arrow("sensors", "b2", "append", style="flow_acc")
    f.arrow("arch", "b2", "fetch", style="flow_acc")
    f.arrow("dash", "b2", "fetch", style="flow_acc", route="v")
    f.arrow("fol", "b2", "copy")
    f.arrow("fol", "ctrl", "metadata")
    f.note(0, 2.8, "every broker dials it")
    f.legend("accent", "brokers: where records live")
    f.legend("flow_acc", "records in and out")
    f.legend("flow", "who connects to whom")
    return f

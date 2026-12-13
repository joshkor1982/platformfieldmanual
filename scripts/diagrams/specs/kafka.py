"""Kafka: who dials whom in a KRaft cluster, and where records, copies and metadata live."""
from pfmfig import Scene

ALT = (
    "A three-broker Kafka cluster in KRaft mode, following one partition, P0, of the topic "
    "site-a.readings. The sensors, the producers, append records to broker 2, the leader of P0, on "
    "port 9092; the record key, the sensor ID, picks the partition. Brokers 1 and 3 hold follower "
    "copies of P0 and fetch new records from the leader. Every broker connects to the controllers, "
    "a KRaft quorum, on port 9093 for cluster metadata, such as which broker leads each partition. "
    "Two consumer groups, archive and dashboard, fetch from the same leader on port 9092. Each group "
    "keeps its own committed offset, archive at 1,200 and dashboard at 1,500, so they read the same "
    "records at their own pace and reading deletes nothing."
)


def g(X, Y, w=1.0):
    """Ground origin for a shape of footprint w whose center sits at screen point (X, Y)."""
    return Y + X / 2 - w / 2, Y - X / 2 - w / 2


def build():
    s = Scene(760, alt=ALT)
    s.zone(0, 0, 7.2, 7.2, "Cluster")
    s.zone(3.7, 9.5, 1.6, 1.6, "Producers")
    s.zone(7.8, 2.6, 2.0, 2.0, "Consumers", label_at="right")
    s.zone(11.3, 4.7, 2.0, 2.0)
    # controllers at the back of the cluster
    s.add("ctrl", *g(-2.0, 1.3), "server", "controllers", style="neutral", sub="KRaft quorum")
    # the leader of partition P0 in front, a follower on each side
    s.add("b1", *g(-5.2, 3.7), "server", "broker 1", sub="P0 follower")
    s.add("b3", *g(4, 3.6), "server", "broker 3", sub="P0 follower")
    s.add("b2", *g(0.5, 5.6), "server", "broker 2", sub="P0 leader")
    # one producer and two consumer groups, each on its own hosts
    s.add("sensors", *g(-5.8, 7.4, 0.5), "device", "sensors", style="neutral", sub="key = sensor ID",
          size=(0.5, 0.5, 1.0))
    s.add("arch", *g(5.2, 6.2, 1.2), "stack", "archive", style="neutral", sub="offset 1,200")
    s.add("dash", *g(6.6, 9.0, 1.2), "stack", "dashboard", style="neutral", sub="offset 1,500")
    # who dials whom; broker-to-controller links run at roof height so they clear the labels
    s.link("sensors", "b2", "append :9092", style="flow_acc")
    s.link("arch", "b2", "fetch", style="flow_acc")
    s.link("dash", "b2", "fetch", style="flow_acc")
    s.link("b1", "b2", "copy")
    s.link("b3", "b2", "copy")
    s.link("b1", "ctrl", lift=1.5)
    s.link("b2", "ctrl", lift=1.5)
    s.link("b3", "ctrl", "metadata :9093", lift=1.5)
    s.legend("accent", "brokers: where records live")
    s.legend("flow_acc", "records in and out")
    s.legend("flow", "who connects to whom")
    return s

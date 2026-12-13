"""KEDA: who decides the replica count of one ScaledObject's Deployment."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How KEDA scales one Deployment that reads orders from a Kafka topic. You apply a "
        "ScaledObject, and the KEDA operator watches it. The operator reads the consumer lag from "
        "Kafka on every polling interval. When work appears, the operator itself scales the "
        "Deployment from zero to one replica, and when the work is gone it scales it back to zero. "
        "Between one replica and the maximum, the HPA that KEDA created decides: it asks the KEDA "
        "metrics server for the lag through the Kubernetes API aggregation layer, the metrics "
        "server gets the value from the operator, and the HPA sets the Deployment's replica count."),
        cell_w=190, cell_h=108, top=34)
    f.lane(0, "Event source")
    f.lane(1, "KEDA")
    f.lane(2, "Your namespace")
    f.card("kafka", 1, 0, "Kafka topic", "lag = unread orders", w=0.64)
    f.card("op", 1, 1, "KEDA operator", "polls every 30 s", style="accent", w=0.64)
    f.card("ms", 2, 1, "Metrics server", "external metrics", w=0.64)
    f.card("so", 0, 2, "ScaledObject", "you apply it", w=0.64)
    f.card("dep", 1, 2, "Deployment", "consumer pods", style="accent", w=0.64)
    f.card("hpa", 2, 2, "HPA", "made by KEDA", w=0.64)
    f.arrow("op", "kafka", "reads lag", style="flow_acc")
    f.arrow("op", "so", "watches", route="h")
    f.arrow("op", "dep", "0 to 1, 1 to 0", style="flow_acc")
    f.arrow("hpa", "ms", "asks for lag")
    f.arrow("ms", "op", "value")
    f.arrow("hpa", "dep", "1 to max", style="flow_acc")
    f.note(2.02, 0.32, "or NATS, Prometheus")
    f.legend("accent", "KEDA and the workload it scales")
    f.legend("flow_acc", "the scaling path")
    f.legend("flow", "who asks whom")
    return f

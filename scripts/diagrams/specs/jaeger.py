"""Jaeger: one v2 binary, a write pipeline and a read path that meet at one named storage backend."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How spans move through Jaeger 2. 1: an application instrumented with an OpenTelemetry SDK "
        "sends spans over OTLP, usually to an OpenTelemetry Collector in front of Jaeger. 2: the "
        "Collector forwards them to the otlp receiver in the jaeger process, on port 4317 for gRPC "
        "or 4318 for HTTP. 3: the traces pipeline hands the spans to the jaeger_storage_exporter. "
        "4: the exporter writes them to the storage backend named primary_store, which the "
        "jaeger_storage extension defines. 5: you open the Jaeger UI in a browser on port 16686, "
        "served by the jaeger_query extension in the same process. 6: jaeger_query reads traces "
        "from the same primary_store backend. Only the storage backend keeps state."),
        cell_w=215, cell_h=104, top=34)
    f.lane(0, "Clients")
    f.lane(1, "Jaeger")
    f.lane(2, "Storage")
    f.card("app", 0, 0, "Application", "OpenTelemetry SDK", w=0.74)
    f.card("col", 1, 0, "OTel Collector", "optional, in front", style="ghost", w=0.74)
    f.card("you", 2, 0, "You", "browser", w=0.74)
    f.card("exp", 0, 1, "Storage exporter", "jaeger_storage_exporter", style="accent", w=0.74)
    f.card("rcv", 1, 1, "otlp receiver", ":4317 and :4318", style="accent", w=0.74)
    f.card("qry", 2, 1, "jaeger_query", "UI and API :16686", style="accent", w=0.74)
    f.card("db", 1, 2, "Storage backend", "primary_store", w=0.74)
    f.arrow("app", "col", "1 OTLP", style="flow_acc")
    f.arrow("col", "rcv", "2 OTLP", style="flow_acc")
    f.arrow("rcv", "exp", "3", style="flow_acc")
    f.arrow("exp", "db", "4 write", style="flow_acc", route="v")
    f.arrow("you", "qry", "5 HTTP")
    f.arrow("qry", "db", "6 read", route="v")
    f.legend("accent", "inside the one jaeger binary")
    f.legend("neutral", "the only part that keeps state")
    f.legend("flow_acc", "write path")
    f.legend("flow", "read path")
    return f

"""OpenTelemetry: one span's path from the SDK through a Collector to the backend, and where it waits."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One span's path through an OpenTelemetry pipeline. 1: the application's SDK holds the span "
        "in a memory buffer and exports it in batches over OTLP, on port 4317 for gRPC or 4318 for "
        "HTTP. 2: the Collector's otlp receiver accepts it and passes it to the processors, such as "
        "memory_limiter, sampling and filtering, in pipeline order. 3: the processors hand it to the exporter. "
        "4: the exporter's sending queue holds it and sends it to the backend, retrying on temporary "
        "failures. 5: a query interface such as Grafana reads it from the backend. The sending queue "
        "lives in memory by default; with the file_storage extension it lives on disk and survives a "
        "Collector restart. Data still in the SDK buffer or a processor is lost if its process dies."),
        cell_w=200, cell_h=104, top=34)
    f.lane(0, "Outside")
    f.lane(1, "Collector")
    f.lane(2, "Disk")
    # outside the Collector
    f.card("app", 0, 0, "Application SDK", "memory buffer, batches", style="accent", w=0.8)
    f.card("ui", 1, 0, "Query UI", "for example Grafana", w=0.8)
    f.card("be", 2, 0, "Backend", "stores, indexes", w=0.8)
    # the pipeline inside one Collector
    f.card("rcv", 0, 1, "otlp receiver", ":4317 and :4318", style="accent", w=0.8)
    f.card("proc", 1, 1, "Processors", "limit, sample, filter", style="accent", w=0.8)
    f.card("exp", 2, 1, "Exporter", "sending_queue, retry", style="accent", w=0.8)
    # optional state that survives a restart
    f.card("disk", 2, 2, "Persistent queue", "file_storage", style="ghost", w=0.8)
    # the path of one span
    f.arrow("app", "rcv", "1 OTLP", style="flow_acc")
    f.arrow("rcv", "proc", "2", style="flow_acc")
    f.arrow("proc", "exp", "3", style="flow_acc")
    f.arrow("exp", "be", "4 send, retry", style="flow_acc")
    f.arrow("ui", "be", "5 query")
    f.arrow("exp", "disk", "survives restart", style="dashed")
    f.note(0, 2.34, "everything else waits in memory")
    f.note(0, 2.52, "and is lost if its process dies")
    f.legend("accent", "OpenTelemetry parts")
    f.legend("ghost", "optional, on disk")
    f.legend("flow_acc", "one span, in order")
    f.legend("flow", "reads and saved state")
    return f

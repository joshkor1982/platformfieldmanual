"""Tracing at the Edge: one trace crosses a broker, and the site Collector decides what leaves the site."""
from pfmfig import Flow

ALT = (
    "One trace at a site with an unreliable link. 1: the producer writes the traceparent into the "
    "message headers and publishes to the NATS broker. 2: the broker delivers the message, and the "
    "consumer reads the traceparent and continues the same trace. 3: both services send their spans "
    "over OTLP to the site Collector on port 4317. 4: the Collector writes every span, with all its "
    "attributes, to the site store, a Jaeger store on local disk. 5: a second pipeline sends spans to "
    "tail sampling, which keeps errors, slow spans and a capped sample. 6: the attribute allowlist "
    "removes every attribute key that is not approved, so payload stays at the site. 7: the scrubbed "
    "spans wait in a sending queue on disk. 8: the queue sends them over the link to the central "
    "store, and retries until the link returns. Full spans and payload never leave the site.")


def build():
    f = Flow(760, alt=ALT, cell_w=190, cell_h=100, top=34)
    f.lane(0, "Site", rows=4)
    f.lane(4, "Central")
    f.card("prod", 0, 0, "Producer", "writes traceparent")
    f.card("nats", 1, 0, "NATS broker", "context in headers")
    f.card("cons", 2, 0, "Consumer", "reads traceparent")
    f.card("col", 1, 1, "Site Collector", "OTLP :4317", style="accent")
    f.card("site", 0, 2, "Site store", "Jaeger, local disk")
    f.card("tail", 2, 2, "Tail sampling", "errors, slow, 10%", style="accent")
    f.card("allow", 2, 3, "Allowlist", "approved keys only", style="accent")
    f.card("queue", 1, 3, "Disk queue", "file_storage, retry", style="accent")
    f.card("central", 1, 4, "Central store", "sampled, scrubbed")
    f.arrow("prod", "nats", "1", style="flow_acc")
    f.arrow("nats", "cons", "2", style="flow_acc")
    f.arrow("prod", "col", "3 spans", route="v")
    f.arrow("cons", "col", "3 spans", route="v")
    f.arrow("col", "site", "4 all spans", route="v")
    f.arrow("col", "tail", "5 egress", style="flow_acc", route="v")
    f.arrow("tail", "allow", "6 kept", style="flow_acc")
    f.arrow("allow", "queue", "7", style="flow_acc")
    f.arrow("queue", "central", "8 link, retried", style="dashed")
    f.note(0, 3.3, "full spans and payload")
    f.note(0, 3.48, "never leave the site")
    f.legend("accent", "site Collector stages")
    f.legend("flow_acc", "main path, in order")
    f.legend("flow", "spans within the site")
    return f

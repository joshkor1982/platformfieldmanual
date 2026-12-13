"""CloudEvents: one event, two content modes, and the Content-Type rule a receiver uses to find the attributes."""
from pfmfig import Flow

ALT = (
    "One CloudEvent, with the attributes id, source and type plus a data payload, leaves the producer "
    "in one of two content modes. In binary mode the attributes become headers, ce-id over HTTP and "
    "ce_id over Kafka, and the message body is the data exactly as it is. In structured mode the whole "
    "event, attributes and data together, is one JSON document in the body. The receiver reads the "
    "Content-Type header. A value that starts with application/cloudevents means structured mode, so it "
    "parses the body; any other value is the type of the data, so it reads the attributes from the headers."
)


def build():
    f = Flow(760, alt=ALT, cell_w=200, cell_h=100, top=34)
    f.lane(0, "Producer")
    f.lane(1, "On the wire")
    f.lane(2, "Receiver", rows=2)
    f.card("ev", 0, 0, "One CloudEvent", "id, source, type, data", style="accent")
    f.card("bin", 0, 1, "Binary mode", "attributes as headers")
    f.card("str", 2, 1, "Structured mode", "whole event in body")
    f.card("ct", 1.07, 2, "Content-Type?", "check the prefix", style="accent", w=0.7)
    f.card("hdr", 0, 3, "Read the headers", "HTTP ce-id, Kafka ce_id")
    f.card("body", 2, 3, "Parse the body", "JSON event format")
    f.arrow("ev", "bin", "binary")
    f.arrow("ev", "str", "structured", route="h")
    f.arrow("bin", "ct", route="h")
    f.arrow("str", "ct", route="h")
    f.arrow("ct", "hdr", "any other type", style="flow_acc", route="h")
    f.arrow("ct", "body", "cloudevents+json", style="flow_acc", route="h")
    f.note(1.42, 2.86, "prefix application/cloudevents = structured", anchor="middle")
    f.legend("accent", "the event and the rule that finds its attributes")
    f.legend("flow", "the same event in either mode")
    return f

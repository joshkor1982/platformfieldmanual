"""Event-Driven Architecture: one event, one topic, a copy for every subscription."""
from pfmfig import Flow

ALT = (
    "One event in an event-driven system. 1: the order service, the producer, publishes the event "
    "order.placed to the broker. The broker stores it under the topic order.placed. 2: the broker "
    "delivers a copy to every subscription on that topic: billing charges the card, shipping books a "
    "courier and analytics updates a dashboard. A fraud check is added later by subscribing to the same "
    "topic. The order service names only the topic. It never calls a consumer and does not know which "
    "consumers exist, so adding the fraud check changes nothing in the order service."
)


def build():
    f = Flow(760, alt=ALT, cell_w=220, cell_h=86, left=44, top=58)
    f.note(0.42, -0.36, "PRODUCER", anchor="middle")
    f.note(1.42, -0.36, "BROKER", anchor="middle")
    f.note(2.42, -0.36, "CONSUMERS", anchor="middle")
    f.card("order", 0, 1.5, "Order service", "event order.placed", style="accent", w=0.7)
    f.card("broker", 1, 1.5, "Broker", "topic order.placed", style="accent", w=0.7)
    f.card("bill", 2, 0, "Billing", "charges the card")
    f.card("ship", 2, 1, "Shipping", "books a courier")
    f.card("anl", 2, 2, "Analytics", "updates a dashboard")
    f.card("fraud", 2, 3, "Fraud check", "added later", style="ghost")
    f.arrow("order", "broker", "1 publish", style="flow_acc")
    f.arrow("broker", "bill", "2 deliver", route="v")
    f.arrow("broker", "ship", route="v")
    f.arrow("broker", "anl", route="v")
    f.arrow("broker", "fraud", style="dashed", route="v")
    f.note(0.42, 2.55, "names the topic,", anchor="middle")
    f.note(0.42, 2.75, "never a consumer", anchor="middle")
    f.legend("accent", "producer and broker")
    f.legend("flow_acc", "the event, published once")
    f.legend("flow", "a copy per subscription")
    return f

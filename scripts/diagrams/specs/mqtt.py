"""MQTT: publishers and subscribers meet only at the broker, which forwards by topic match."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "MQTT publish and subscribe through one broker. Every client keeps one TCP or TLS "
        "connection to the Mosquitto broker on port 8883, and clients never connect to each "
        "other. 1: sensor-1 publishes to site-a/sensor-1/readings and site-a/sensor-1/status, "
        "and sensor-2 publishes to site-a/sensor-2/readings. 2: the broker matches each message "
        "against the subscriptions and forwards a copy to every match. A logger subscribed to "
        "site-a/+/readings receives the readings of both sensors. A dashboard subscribed to "
        "site-a/sensor-1/status receives only that one topic."),
        cell_w=190, cell_h=104, top=34)
    f.lane(0, "Publishers")
    f.lane(1, "Broker")
    f.lane(2, "Subscribers")
    f.card("s1", 0, 0, "sensor-1", "readings, status")
    f.card("s2", 1, 0, "sensor-2", "readings")
    f.card("broker", 1, 1, "Mosquitto broker", "matches topics, :8883", style="accent")
    f.card("log", 0, 2, "Logger", "site-a/+/readings")
    f.card("dash", 2, 2, "Dashboard", "site-a/sensor-1/status")
    f.arrow("s1", "broker", "1 publish", style="flow_acc", route="v")
    f.arrow("s2", "broker", "1 publish", style="flow_acc")
    f.arrow("broker", "log", "2 readings", style="flow_acc", route="v")
    f.arrow("broker", "dash", "2 status", style="flow_acc", route="v")
    f.note(2.0, 0.3, "clients never connect")
    f.note(2.0, 0.48, "to each other")
    f.note(2.0, 1.3, "keeps retained values,")
    f.note(2.0, 1.48, "queues for offline sessions")
    f.legend("accent", "the broker every client dials")
    f.legend("flow_acc", "a message, in order")
    f.legend("neutral", "MQTT clients, with topic or subscription")
    return f

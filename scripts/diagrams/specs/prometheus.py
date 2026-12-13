"""Prometheus: the pull model, where the data lives, and where alerts go."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Prometheus in three lanes: the targets, the monitoring server, and the consumers. In the "
        "targets lane, node_exporter serves host values on port 9100 and an application serves "
        "its own values on /metrics at port 8080. Prometheus, on port 9090, pulls: it connects out "
        "to each target and scrapes it on a fixed interval, every 15 seconds in this manual, and "
        "writes the samples to its TSDB on local disk, kept 15 days by default. It evaluates its "
        "rules and sends firing alerts to Alertmanager on port 9093, which delivers notifications "
        "to a receiver such as Slack or email. Grafana or the web UI sends PromQL queries to "
        "Prometheus."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Targets")
    f.lane(1, "Monitoring")
    f.lane(2, "Consumers")
    # targets serve /metrics; they never dial out
    f.card("node", 0, 0, "node_exporter", ":9100", w=0.7)
    f.card("app", 1, 0, "application", ":8080/metrics", w=0.7)
    # the server keeps its samples on its own disk
    f.card("prom", 1, 1, "Prometheus", ":9090, TSDB", style="accent", w=0.7)
    f.card("am", 2, 1, "Alertmanager", ":9093", w=0.7)
    # who reads, who gets told
    f.card("graf", 1, 2, "Grafana", "or web UI", w=0.7)
    f.card("rcv", 2, 2, "receiver", "Slack, email", w=0.7)
    # who dials whom (arrow from the side that connects)
    f.arrow("prom", "node", "scrape", style="flow_acc", route="h")
    f.arrow("prom", "app", "scrape", style="flow_acc")
    f.arrow("prom", "am", "alerts")
    f.arrow("am", "rcv", "notify")
    f.arrow("graf", "prom", "PromQL")
    f.legend("accent", "Prometheus and its data")
    f.legend("flow_acc", "scrape, every 15s")
    f.legend("flow", "who connects to whom")
    return f

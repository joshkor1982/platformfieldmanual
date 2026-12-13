"""Observability: who connects to whom between a service, the monitoring stack and the person paged."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The observability stack in three lanes: the service, the monitoring stack, and who is "
        "notified. The checkout service reports its own metrics on /metrics, and a Fluent Bit agent "
        "beside it pushes its logs to Loki on port 3100. 1: Prometheus pulls, scraping the service "
        "directly. It also scrapes blackbox_exporter on port 9115, which in turn probes the service "
        "over HTTPS the way a user reaches it. 2: Prometheus evaluates the SLO burn-rate rules and "
        "sends firing alerts to Alertmanager on port 9093. 3: Alertmanager pages the on-call "
        "engineer. Alertmanager also sends an always-firing Watchdog alert to a watcher outside the "
        "cluster, a dead man's switch that pages if that alert stops arriving."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Service")
    f.lane(1, "Monitoring", rows=2)
    f.lane(3, "Notified")
    # the service and its log agent
    f.card("fb", 0, 0, "Fluent Bit", "log agent", w=0.6)
    f.card("app", 1, 0, "checkout", "/metrics", w=0.6)
    # the monitoring stack
    f.card("loki", 0, 1, "Loki", ":3100", w=0.6)
    f.card("prom", 1, 1, "Prometheus", "SLO rules", style="accent", w=0.6)
    f.card("bbox", 2, 1, "blackbox_exporter", ":9115", w=0.6)
    f.card("am", 1, 2, "Alertmanager", ":9093", style="accent", w=0.6)
    # who gets told
    f.card("oncall", 1, 3, "On-call engineer", "pager", w=0.6)
    f.card("watch", 2, 3, "Watcher", "outside the cluster", w=0.6)
    # the metric-to-page path, then the side paths (arrow from the side that connects)
    f.arrow("prom", "app", "1 scrape", style="flow_acc")
    f.arrow("prom", "am", "2 alerts", style="flow_acc")
    f.arrow("am", "oncall", "3 page", style="flow_acc")
    f.arrow("prom", "bbox", "scrape")
    f.arrow("bbox", "app", "HTTPS probe", route="v")
    f.arrow("fb", "loki", "push logs")
    f.arrow("am", "watch", "Watchdog")
    f.legend("accent", "alerting path")
    f.legend("flow_acc", "metric to page, in order")
    f.legend("flow", "who connects to whom")
    return f

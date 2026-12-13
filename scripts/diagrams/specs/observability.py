"""Observability: who connects to whom between a service, the monitoring stack and the person paged."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "The observability stack as a site plan. In the service zone, the checkout service reports its "
        "own metrics on /metrics and a Fluent Bit agent reads its log files. In the monitoring zone, "
        "Prometheus pulls: it scrapes the service and scrapes blackbox_exporter on port 9115, and "
        "blackbox_exporter in turn probes the service over HTTPS the way a user reaches it. Fluent Bit "
        "pushes logs to Loki on port 3100. Prometheus evaluates the SLO burn-rate rules and sends firing "
        "alerts to Alertmanager on port 9093, which pages the on-call engineer. Alertmanager also sends "
        "an always-firing Watchdog alert to a watcher outside the cluster, a dead man's switch that "
        "pages if that alert stops arriving."))
    s.zone(0, 0, 7.6, 2.0, "Service")
    s.zone(8.8, 0, 2.8, 2.0, "On call", label_at="right")
    s.zone(0, 4.6, 11.2, 2.2, "Monitoring")
    s.zone(12.4, 4.6, 2.8, 2.2, "Outside", label_at="right")
    # the service and its log agent
    s.add("fb", 0.75, 0.65, "small", "Fluent Bit", style="neutral", sub="log agent")
    s.add("app", 6.0, 0.5, "server", "checkout", style="neutral", sub="/metrics")
    # the monitoring stack
    s.add("loki", 0.6, 5.2, "db", "Loki", style="neutral", sub=":3100")
    s.add("bbox", 2.9, 5.2, "node", "blackbox", style="neutral", sub=":9115")
    s.add("prom", 6.0, 5.1, "server", "Prometheus", sub="SLO rules")
    s.add("am", 9.2, 5.2, "node", "Alertmanager", sub=":9093")
    # who gets told
    s.add("oncall", 10.0, 0.75, "person", "engineer", style="neutral", sub="pager")
    s.add("watch", 13.0, 5.3, "cloud", "watcher", style="neutral", sub="dead man's switch")
    # who dials whom (arrow from the side that connects)
    s.link("fb", "loki", "push", lift=0.6)
    s.link("prom", "app", "scrape", style="flow_acc", lift=0.6)
    s.link("prom", "bbox", "scrape", lift=0.6)
    s.link("bbox", "app", "HTTPS probe", lift=0.6)
    s.link("prom", "am", "alerts", style="flow_acc", lift=0.6)
    s.link("am", "oncall", "page", style="flow_acc", lift=0.6)
    s.link("am", "watch", "Watchdog", lift=0.6)
    s.legend("accent", "alerting path")
    s.legend("neutral", "supporting parts")
    s.legend("flow", "who connects to whom")
    return s

"""Prometheus: the pull model, where the data lives, and where alerts go."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Prometheus as a site plan in three strips. In the targets strip, an application serves its "
        "own values on /metrics at port 8080 and node_exporter serves host values on port 9100. In "
        "the monitoring strip, Prometheus on port 9090 pulls: it connects out to each target and "
        "scrapes it on a fixed interval, every 15 seconds in this manual. It writes the samples to "
        "its TSDB on local disk, kept 15 days by default, evaluates its rules, and sends firing "
        "alerts to Alertmanager on port 9093. In the consumers strip, Alertmanager delivers "
        "notifications to a receiver such as Slack or email, Grafana or the web UI sends PromQL "
        "queries to Prometheus, and an optional long-term store receives a copy of every sample "
        "through remote write."))
    s.zone(1.6, 0, 8.8, 2.8, "Targets")
    s.zone(0, 4.8, 11.4, 2.4, "Monitoring")
    s.zone(0, 9.4, 11.4, 2.2, "Consumers")
    # targets serve /metrics; they never dial out
    s.add("app", 4.2, 0.5, "server", "application", style="neutral", sub=":8080/metrics")
    s.add("node", 8.6, 1.5, "node", "node_exporter", style="neutral", sub=":9100")
    # the server, its disk and its alert router
    s.add("tsdb", 0.0, 5.5, "db", "TSDB", sub="local disk, 15d")
    s.add("prom", 4.2, 5.4, "server", "Prometheus", sub=":9090")
    s.add("am", 9.0, 5.5, "node", "Alertmanager", style="neutral", sub=":9093")
    # who reads, who keeps a copy, who gets told
    s.add("remote", 0.3, 10.0, "cloud", "long-term store", style="ghost", sub="remote write")
    s.add("graf", 4.4, 10.1, "node", "Grafana", style="neutral", sub="or web UI")
    s.add("rcv", 8.8, 10.0, "cloud", "receiver", style="neutral", sub="Slack, email")
    # who dials whom (arrow from the side that connects)
    s.link("prom", "app", "scrape", style="flow_acc", lift=0.8)
    s.link("prom", "node", "scrape", style="flow_acc", lift=0.2)
    s.link("prom", "tsdb", "write", style="flow_acc", lift=0.5)
    s.link("prom", "am", "alerts", lift=0.5)
    s.link("am", "rcv", "notify", lift=0.5)
    s.link("graf", "prom", "PromQL", lift=0.5)
    s.link("prom", "remote", style="dashed", lift=0.2)
    s.legend("accent", "Prometheus and its data")
    s.legend("flow_acc", "the data path")
    s.legend("flow", "who connects to whom")
    s.legend("ghost", "optional")
    return s

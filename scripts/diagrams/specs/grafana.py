"""Grafana: who talks to whom, and where Grafana's own state lives."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Grafana as a site plan in three strips. Your browser talks only to the Grafana server on "
        "port 3000. In proxy mode the Grafana server, not the browser, sends each panel query to the "
        "data sources: Prometheus on port 9090, Loki on port 3100 and PostgreSQL on port 5432. Those "
        "systems hold the metrics, logs and rows; Grafana stores none of them. Grafana keeps its own "
        "state (users, dashboards saved in the UI, alert rules) in a backing database, SQLite by "
        "default or PostgreSQL in production, and reads provisioning YAML files at startup. Firing "
        "alerts go out to a contact point such as a Slack webhook."))
    s.zone(1.8, 0, 8.6, 1.8, "People")
    s.zone(0, 3.4, 10.5, 2.4, "Grafana host")
    s.zone(2.2, 8.2, 10.4, 2.2, "Data sources")
    # people, and where alerts reach them
    s.add("you", 3.5, 0.3, "person", "you", style="neutral", sub="browser")
    s.add("slack", 8.4, 0.4, "cloud", "contact point", style="neutral", sub="Slack webhook")
    # grafana host
    s.add("files", 0.8, 4.1, "disk", "provisioning", style="neutral", sub="read at start")
    s.add("graf", 4.0, 4.0, "server", "Grafana", sub=":3000")
    s.add("db", 7.6, 4.1, "db", "backing DB", style="neutral", sub="SQLite or PostgreSQL")
    # data sources
    s.add("prom", 2.6, 8.8, "node", "Prometheus", style="neutral", sub=":9090", size=(1.0, 1.0, 1.5))
    s.add("loki", 5.8, 8.8, "node", "Loki", style="neutral", sub=":3100", size=(1.0, 1.0, 1.5))
    s.add("pg", 10.8, 8.8, "db", "PostgreSQL", style="neutral", sub=":5432", size=(1.0, 1.0, 1.6))
    # who dials whom
    s.link("you", "graf", "HTTPS", style="flow_acc")
    s.link("graf", "prom", "PromQL", style="flow_acc")
    s.link("graf", "loki")
    s.link("graf", "pg")
    s.link("graf", "db")
    s.link("graf", "files")
    s.link("graf", "slack", "alerts", style="dashed")
    s.legend("accent", "the Grafana server")
    s.legend("flow_acc", "a panel query")
    s.legend("flow", "who connects to whom")
    return s

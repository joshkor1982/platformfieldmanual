"""Grafana: who talks to whom, and where Grafana's own state lives."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Grafana in three lanes: your browser, the Grafana host, and the data sources. 1: your "
        "browser talks only to the Grafana server on port 3000. 2: in proxy mode the Grafana "
        "server, not the browser, sends each panel query to the data sources, such as Prometheus "
        "on port 9090 and Loki on port 3100. Those systems hold the metrics and logs; Grafana "
        "stores none of them. Grafana keeps its own state (users, dashboards saved in the UI, "
        "alert rules) in a backing database, SQLite by default or PostgreSQL in production."),
        cell_w=195, cell_h=100, top=34)
    W = 0.66
    f.lane(0, "Browser")
    f.lane(1, "Grafana host")
    f.lane(2, "Data sources")
    f.card("you", 1, 0, "you", "browser", w=W)
    f.card("graf", 1, 1, "Grafana", "server :3000", style="accent", w=W)
    f.card("db", 2, 1, "backing DB", "SQLite or PostgreSQL", w=W)
    f.card("loki", 0, 2, "Loki", "logs :3100", w=W)
    f.card("prom", 1, 2, "Prometheus", "metrics :9090", w=W)
    f.note(1.72, 2.36, "and any other source,")
    f.note(1.72, 2.54, "such as SQL or cloud")
    # every connection to a data source starts at the Grafana server
    f.arrow("you", "graf", "1 HTTPS", style="flow_acc")
    f.arrow("graf", "prom", "2 PromQL", style="flow_acc")
    f.arrow("graf", "loki", "LogQL")
    f.arrow("graf", "db")
    f.legend("accent", "the Grafana server")
    f.legend("flow_acc", "a panel query")
    f.legend("flow", "who connects to whom")
    return f

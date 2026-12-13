"""Envoy: the path of one HTTP request through a listener, filter chain, route and cluster."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One HTTP request through Envoy. 1: a client connects to the listener on port 10000. "
        "2: the listener runs the connection through its filter chain, where the HTTP connection "
        "manager parses the request. 3: the connection manager matches the request against the "
        "route table, top to bottom, and the first match wins. 4: the matching route names a "
        "cluster, here backend. 5: the cluster's round robin load balancer picks one healthy "
        "endpoint and Envoy forwards the request to it on port 8080. The other endpoint gets a "
        "later request. Separately, the admin interface listens on 127.0.0.1 port 9901 and serves "
        "stats, the running configuration and readiness, with no authentication."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Downstream")
    f.lane(1, "Envoy", rows=2)
    f.lane(3, "Upstream")
    f.card("client", 0, 0, "Client", "curl, browser", w=0.82)
    f.card("lis", 0, 1, "Listener", "0.0.0.0:10000", style="accent", w=0.82)
    f.card("hcm", 1, 1, "Filter chain", "HTTP conn manager", style="accent", w=0.82)
    f.card("route", 2, 1, "Route table", "first match wins", style="accent", w=0.82)
    f.card("admin", 0, 2, "Admin interface", "127.0.0.1:9901, no auth", w=0.82)
    f.card("cluster", 2, 2, "Cluster backend", "round robin, health checks", style="accent", w=0.82)
    f.card("ep2", 1, 3, "Endpoint", "192.0.2.12:8080", w=0.82)
    f.card("ep1", 2, 3, "Endpoint", "192.0.2.11:8080", style="accent", w=0.82)
    f.arrow("client", "lis", "1", style="flow_acc")
    f.arrow("lis", "hcm", "2", style="flow_acc")
    f.arrow("hcm", "route", "3", style="flow_acc")
    f.arrow("route", "cluster", "4", style="flow_acc")
    f.arrow("cluster", "ep1", "5", style="flow_acc")
    f.arrow("cluster", "ep2", "next request", route="h")
    f.legend("accent", "the request path")
    f.legend("flow_acc", "one request, in order")
    f.legend("flow", "a later request")
    return f

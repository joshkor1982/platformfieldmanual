"""Traefik: where routes come from, and the path of one request through its four objects."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One request for https://app.example.internal/api/orders through Traefik. Providers, "
        "such as a directory of files, the Docker API or the Kubernetes API, supply the routers, "
        "middlewares and services, and Traefik updates them without a restart. 1: the client "
        "connects to the websecure entry point on port 443, which completes TLS. 2: Traefik "
        "compares the request with the routers on that entry point, and the router with the rule "
        "Host app.example.internal and PathPrefix /api/ matches; if no router matches, Traefik "
        "answers 404 itself. 3: the router's middlewares run in order, here stripping /api from "
        "the path. 4: the router hands the request to its service. 5: the service picks a healthy "
        "backend server and forwards the request. The response returns to the client and Traefik "
        "writes an access log record that names the router and the service."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Sources")
    f.lane(1, "Traefik", rows=2)
    f.lane(3, "Backends")
    f.card("client", 0, 0, "Client", "GET /api/orders", w=0.8)
    f.card("prov", 1, 0, "Providers", "file, Docker, Kubernetes", w=0.8)
    f.card("ep", 0, 1, "Entry point", "websecure :443, TLS", style="accent", w=0.8)
    f.card("router", 1, 1, "Router", "Host + PathPrefix", style="accent", w=0.8)
    f.card("mw", 2, 1, "Middleware", "strip /api", style="accent", w=0.8)
    f.card("nf", 1, 2, "404 from Traefik", "no router matches", style="bad", w=0.8)
    f.card("svc", 2, 2, "Service", "load balancer", style="accent", w=0.8)
    f.card("srv", 2, 3, "Servers", "healthy ones only", style="accent", w=0.8)
    f.arrow("client", "ep", "1", style="flow_acc")
    f.arrow("ep", "router", "2", style="flow_acc")
    f.arrow("router", "mw", "3", style="flow_acc")
    f.arrow("mw", "svc", "4", style="flow_acc")
    f.arrow("svc", "srv", "5", style="flow_acc")
    f.arrow("router", "nf", "no match", style="bad")
    f.arrow("prov", "router", "routes, live", style="dashed")
    f.note(0.04, 3.3, "response returns to the client;")
    f.note(0.04, 3.48, "access log names router, service")
    f.legend("accent", "the request path")
    f.legend("flow_acc", "one request, in order")
    f.legend("bad", "no route")
    return f

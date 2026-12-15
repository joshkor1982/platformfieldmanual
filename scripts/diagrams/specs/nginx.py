"""nginx: the path of one proxied request through a worker, its server and location blocks, to an upstream."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One request for https://app.example.internal/api/orders through nginx. 1: the browser "
        "connects to an nginx worker on port 443, which completes TLS; the name the browser sends "
        "through SNI can select the server block and its certificate. 2: after TLS, nginx picks "
        "the server block for the request by listening address, then by the request line and Host "
        "header. 3: inside that server it picks a location block by matching the URI /api/orders. "
        "4: the proxy_pass in that location forwards the request to a server in the field_app "
        "upstream group, here 127.0.0.1:9000. 5: the response returns through nginx to the "
        "browser, and nginx logs it with its status and timings. Most failures come from nginx "
        "picking a different server or location than expected."),
        cell_w=192, cell_h=104, top=34)
    f.lane(0, "Client")
    f.lane(1, "nginx worker")
    f.lane(2, "Upstream")
    f.card("browser", 0, 0, "Browser", "GET /api/orders", w=0.84)
    f.card("tls", 0, 1, "TLS handshake", "port 443, cert by SNI", style="accent", w=0.84)
    f.card("server", 1, 1, "server block", "listen, then Host", style="accent", w=0.84)
    f.card("loc", 2, 1, "location block", "longest /api/ prefix", style="accent", w=0.84)
    f.card("up", 2, 2, "upstream field_app", "server 127.0.0.1:9000", w=0.84)
    f.arrow("browser", "tls", "1", style="flow_acc")
    f.arrow("tls", "server", "2", style="flow_acc")
    f.arrow("server", "loc", "3", style="flow_acc")
    f.arrow("loc", "up", "4 proxy_pass", style="flow_acc")
    f.arrow("loc", "browser", "5 response, logged", route="v")
    f.note(0.0, 2.32, "steps 2 and 3 cause most failures:")
    f.note(0.0, 2.5, "nginx picked another server or location")
    f.legend("accent", "a step you configure in nginx")
    f.legend("flow_acc", "the request, in order")
    f.legend("flow", "the response")
    return f

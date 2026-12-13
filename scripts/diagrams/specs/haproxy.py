"""HAProxy: the path of one request through a frontend, its routing rules, a backend and a server."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One request for app.example.internal/api/orders through HAProxy. 1: a client connects "
        "to the field_web frontend on port 8080. 2: the frontend's rules match the host "
        "app.example.internal and the path prefix /api/, and select the field_api_pool backend; "
        "any other request falls through to the default backend, field_apps. 3: the backend's "
        "balancing algorithm picks a server that passes its health checks, here api1 at "
        "192.0.2.21 port 8080. 4: HAProxy forwards the request and returns the response within "
        "its timeouts. 5: it writes one log line with the time spent in each phase and a "
        "termination code. Separately, the admin runtime socket changes server state in the "
        "running process, for example draining app1 in field_apps, without a reload."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Client")
    f.lane(1, "HAProxy", rows=2)
    f.lane(3, "Servers")
    f.card("client", 0, 0, "Client", "GET /api/orders", w=0.72)
    f.card("fe", 0, 1, "field_web", "frontend :8080", style="accent", w=0.72)
    f.card("acl", 1, 1, "Routing rules", "host + path /api/", style="accent", w=0.72)
    f.card("api", 2, 1, "field_api_pool", "backend, roundrobin", style="accent", w=0.72)
    f.card("sock", 0, 2, "Runtime socket", "admin.sock", w=0.72)
    f.card("apps", 1, 2, "field_apps", "default backend", w=0.72)
    f.card("app", 1, 3, "app1, app2", "192.0.2.11-12:8080", w=0.72)
    f.card("api1", 2, 3, "api1", "192.0.2.21:8080 check", style="accent", w=0.72)
    f.arrow("client", "fe", "1", style="flow_acc")
    f.arrow("fe", "acl", "", style="flow_acc")
    f.arrow("acl", "api", "2", style="flow_acc")
    f.arrow("api", "api1", "3, 4", style="flow_acc")
    f.arrow("acl", "apps", "other requests")
    f.arrow("apps", "app")
    f.arrow("sock", "apps", "drain", style="dashed")
    f.note(1.92, 0.3, "5: HAProxy logs each request")
    f.note(1.92, 0.48, "with phase timers and end code")
    f.note(0.1, 2.76, "changes state, no reload")
    f.legend("accent", "the request path")
    f.legend("flow_acc", "one request, in order")
    f.legend("flow", "other traffic")
    return f

"""Harbor: the cooperating containers, who dials whom, and where state lives."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Harbor in four lanes: the client, the entry, the services, and the state. 1: a Docker or "
        "Podman client connects over HTTPS to the front proxy, which is Harbor's nginx on a single "
        "host or an ingress on Kubernetes. The proxy sends the web interface to the portal. 2: it "
        "sends every API, token, and registry request to core. 3: core issues the client's token, "
        "checks policy, and passes pushes and pulls through to the registry. 4: the registry "
        "writes blobs and manifests to registry storage. Core keeps projects, users, policies, and "
        "the map of tags to digests in PostgreSQL. Core hands background work such as garbage "
        "collection and scans to jobservice, which queues it in the Valkey cache; Valkey also "
        "holds sessions. The state to back up is PostgreSQL and registry storage; the cache can "
        "be lost."),
        cell_w=195, cell_h=96, top=34)
    W = 0.66
    f.lane(0, "Client")
    f.lane(1, "Entry")
    f.lane(2, "Services")
    f.lane(3, "State")
    # client and entry
    f.card("client", 1, 0, "client", "docker, podman", w=W)
    f.card("proxy", 1, 1, "nginx", "or ingress", w=W)
    f.card("portal", 2, 1, "portal", "web UI", w=W)
    # services
    f.card("jobs", 0, 2, "jobservice", "GC, scans", w=W)
    f.card("core", 1, 2, "core", "API, token, policy", style="accent", w=W)
    f.card("registry", 2, 2, "registry", "Distribution", style="accent", w=W)
    # state
    f.card("cache", 0, 3, "Valkey", "sessions, queues", w=W)
    f.card("db", 1, 3, "PostgreSQL", "tags to digests", w=W)
    f.card("store", 2, 3, "storage", "blobs, manifests", style="accent", w=W)
    # a push or pull, in order, then the supporting calls
    f.arrow("client", "proxy", "1 HTTPS", style="flow_acc")
    f.arrow("proxy", "core", "2", style="flow_acc")
    f.arrow("core", "registry", "3", style="flow_acc")
    f.arrow("registry", "store", "4", style="flow_acc")
    f.arrow("proxy", "portal", "UI")
    f.arrow("core", "db", "metadata")
    f.arrow("core", "jobs", "jobs")
    f.arrow("jobs", "cache", "queue")
    f.legend("accent", "the push and pull path")
    f.legend("flow_acc", "steps, in order")
    f.legend("flow", "supporting calls")
    return f

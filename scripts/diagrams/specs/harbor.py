"""Harbor: the cooperating containers, who dials whom, and where state lives."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Harbor as a site plan in four strips. A Docker or Podman client connects over HTTPS to "
        "the front proxy, which is Harbor's nginx on a single host or an ingress on Kubernetes. "
        "The proxy sends the web interface to the portal and every API, token, and registry "
        "request to core. Core issues the client's token, checks policy, and passes pushes and "
        "pulls through to the registry, which writes blobs and manifests to registry storage. "
        "Core keeps projects, users, policies, and the map of tags to digests in PostgreSQL, and "
        "sessions in the Valkey cache. Core hands background work to jobservice, which queues it "
        "in Valkey and sends scans to the optional Trivy adapter. The state to back up is "
        "PostgreSQL and registry storage; the cache can be lost."))
    # Each strip is stepped along x as it moves down in y, so the strips stack on screen
    # and the columns line up: u is the column, row is the strip.
    step = 0.55
    rows = {"a": 0.0, "b": 4.6, "c": 9.7}

    def at(key, u, row, kind, label, **kw):
        y = rows[row] + 0.45
        s.add(key, rows[row] * step + 0.45 + u, y, kind, label, **kw)

    def strip(u0, u1, row, label, **kw):
        y = rows[row]
        s.zone(y * step + u0 + 1.8, y, u1 - u0 - 1.8, 1.8, label, **kw)

    strip(-11.3, -5.4, "a", "Client")
    strip(-3.4, 6.9, "a", "Entry", label_at="right")
    strip(-12.4, 6.9, "b", "Services")
    strip(-7.6, 6.9, "c", "State")
    # client and entry
    at("client", -8.3, "a", "person", "client", style="neutral", sub="docker, podman")
    at("proxy", 0.0, "a", "node", "nginx", style="neutral", sub="or ingress")
    at("portal", 4.2, "a", "node", "portal", style="neutral", sub="web UI")
    # services
    at("trivy", -10.3, "b", "node", "trivy-adapter", style="ghost", sub="optional")
    at("jobs", -5.5, "b", "node", "jobservice", style="neutral", sub="GC, scans")
    at("core", -0.7, "b", "server", "core", sub="API, token, policy")
    at("registry", 4.2, "b", "server", "registry", sub="Distribution")
    # state
    at("cache", -5.5, "c", "db", "Valkey", style="neutral", sub="sessions, queues", size=(1.0, 1.0, 1.45))
    at("db", -0.7, "c", "db", "PostgreSQL", style="neutral", sub="tags to digests", size=(1.0, 1.0, 1.45))
    at("store", 4.25, "c", "disk", "storage", sub="blobs, manifests")
    # who dials whom
    s.link("client", "proxy", "HTTPS", style="flow_acc")
    s.link("proxy", "core", style="flow_acc")
    s.link("proxy", "portal")
    s.link("core", "registry", style="flow_acc")
    s.link("registry", "store", style="flow_acc")
    s.link("core", "db")
    s.link("core", "cache")
    s.link("core", "jobs")
    s.link("jobs", "cache")
    s.link("jobs", "trivy")
    s.legend("accent", "the push and pull path")
    s.legend("neutral", "supporting parts")
    s.legend("ghost", "optional")
    return s

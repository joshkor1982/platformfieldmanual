"""OPA: the two ways this manual runs the engine, and who connects to whom in each."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Two ways to run the same OPA engine, as a site plan in two strips. In the standalone strip, "
        "your service sends a POST to /v1/data on the OPA server at port 8181 with a JSON input and "
        "gets a JSON decision back. OPA itself dials the bundle server every 60 to 120 seconds to "
        "download the latest policy bundle. In the Kubernetes strip, you send "
        "kubectl apply to the API server. The API server calls the Gatekeeper admission webhook with "
        "the object under review, and Gatekeeper answers allow or deny from its Constraints. "
        "Separately, the Gatekeeper audit controller lists existing objects from the API server "
        "every 60 seconds and writes violations to each Constraint's status."))
    s.zone(0, 0, 12.8, 2.6, "Standalone")
    s.zone(0, 4.0, 12.8, 5.2, "Kubernetes")
    # standalone OPA decision service
    s.add("app", 0.4, 0.8, "node", "your service", style="neutral", sub="client")
    s.add("opa", 6.0, 0.6, "server", "OPA", sub=":8181")
    s.add("bundle", 10.9, 0.8, "server", "bundle server", style="neutral", sub="bundle.tar.gz")
    # Gatekeeper on a cluster
    s.add("you", 0.8, 4.9, "person", "you", style="neutral", sub="kubectl")
    s.add("api", 5.0, 4.7, "server", "API server", style="neutral", sub=":6443")
    s.add("gk", 10.4, 4.6, "node", "Gatekeeper\nwebhook", sub="allow or deny")
    s.add("audit", 3.4, 8.2, "node", "Gatekeeper\naudit", sub="every 60s")
    # who dials whom
    s.link("app", "opa", style="flow_acc")
    s.note(4.3, 2.2, "POST /v1/data")
    s.link("opa", "bundle", "poll", style="flow")
    s.link("you", "api", "apply", style="flow_acc")
    s.link("api", "gk", style="flow_acc")
    s.note(8.5, 6.4, "AdmissionReview")
    s.link("audit", "api", "list", style="flow")
    s.legend("accent", "the OPA engine: input + Rego -> decision")
    s.legend("flow_acc", "a decision request")
    s.legend("flow", "who connects to whom")
    return s

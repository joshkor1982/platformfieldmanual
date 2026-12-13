"""OPA: the two ways this manual runs the engine, and who connects to whom in each."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Two ways to run the same OPA engine, in two lanes. In the standalone lane, your service "
        "sends a POST to /v1/data on the OPA server at port 8181 with a JSON input and gets a JSON "
        "decision back. OPA itself dials the bundle server every 60 to 120 seconds to download the "
        "latest policy bundle. In the Kubernetes lane, you send kubectl apply to the API server on "
        "port 6443. The API server calls the Gatekeeper admission webhook with an AdmissionReview "
        "of the object, and Gatekeeper answers allow or deny from its Constraints. Separately, the "
        "Gatekeeper audit controller lists existing objects from the API server every 60 seconds "
        "and writes violations to each Constraint's status."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Standalone")
    f.lane(1, "Kubernetes", rows=2)
    # standalone OPA decision service
    f.card("app", 0, 0, "Your service", "client", w=0.6)
    f.card("opa", 1, 0, "OPA", ":8181 /v1/data", style="accent", w=0.6)
    f.card("bundle", 2, 0, "Bundle server", "bundle.tar.gz", w=0.6)
    # Gatekeeper on a cluster
    f.card("you", 0, 1, "You", "kubectl", w=0.6)
    f.card("api", 1, 1, "API server", ":6443", w=0.6)
    f.card("gk", 2, 1, "Gatekeeper webhook", "allow or deny", style="accent", w=0.6)
    f.card("audit", 1, 2, "Gatekeeper audit", "every 60s", style="accent", w=0.6)
    # who dials whom
    f.arrow("app", "opa", "POST", style="flow_acc")
    f.arrow("opa", "bundle", "poll")
    f.arrow("you", "api", "apply", style="flow_acc")
    f.arrow("api", "gk", "review", style="flow_acc")
    f.arrow("audit", "api", "list")
    f.legend("accent", "the OPA engine: input + Rego -> decision")
    f.legend("flow_acc", "a decision request")
    f.legend("flow", "who connects to whom")
    return f

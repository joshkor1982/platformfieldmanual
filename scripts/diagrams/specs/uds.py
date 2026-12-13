"""UDS: Zarf installs the software, then the UDS Operator wires it together."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How UDS delivers an application, in three lanes. On your workstation, uds create turns "
        "uds-bundle.yaml into one bundle that holds Zarf packages pinned by digest. uds deploy reads "
        "the bundle and uds-config.yaml and has Zarf install the packages one at a time in list "
        "order: Zarf init with its in-cluster registry, then UDS Core with Istio, Keycloak and Pepr, "
        "then your application package, which carries a Package resource. In the cluster, "
        "the UDS Operator, part of UDS Core, reconciles that Package resource and writes the wiring: "
        "Istio routing and NetworkPolicy, a Keycloak client, and Prometheus monitors. Zarf "
        "installing and the operator wiring fail independently, so you debug them separately."),
        cell_w=212, cell_h=104, top=34)
    f.lane(0, "Build")
    f.lane(1, "Install")
    f.lane(2, "Wire up")
    # build and deploy
    f.card("yaml", 0, 0, "uds-bundle.yaml", "packages, overrides", w=0.78)
    f.card("bundle", 1, 0, "Bundle", "built by uds create", style="accent", w=0.78)
    f.card("deploy", 2, 0, "uds deploy", "+ uds-config.yaml", w=0.78)
    # Zarf installs in list order (right to left under the deploy)
    f.card("init", 2, 1, "1 Zarf init", "in-cluster registry", w=0.78)
    f.card("core", 1, 1, "2 UDS Core", "Istio, Keycloak, Pepr", style="accent", w=0.78)
    f.card("app", 0, 1, "3 Your app", "app + Package CR", w=0.78)
    # the operator wires it together
    f.card("pkg", 0, 2, "Package resource", "expose, allow, sso", w=0.78)
    f.card("op", 1, 2, "UDS Operator", "reconciles, writes", style="accent", w=0.78)
    f.card("gen", 2, 2, "Generated wiring", "Istio, SSO, monitors", w=0.78)
    f.arrow("yaml", "bundle")
    f.arrow("bundle", "deploy")
    f.arrow("deploy", "init", "list order")
    f.arrow("init", "core")
    f.arrow("core", "app")
    f.arrow("app", "pkg", "applies")
    f.arrow("pkg", "op", style="flow_acc")
    f.arrow("op", "gen", style="flow_acc")
    f.legend("accent", "what UDS adds on top of Zarf")
    f.legend("flow", "install order")
    f.legend("flow_acc", "operator wiring")
    return f

"""Ory: four services, each with a public API and a private admin API, and who calls which."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The Ory stack in three lanes: clients, the Ory services, and your apps. Each Ory service "
        "has a public port and an admin port: Kratos on 4433 and 4434, Oathkeeper on 4455 and "
        "4456, Keto on 4466 and 4467, and Hydra on 4444 and 4445. 1: the browser sends an app "
        "request to Oathkeeper. 2: Oathkeeper checks the session with Kratos. 3: it asks Keto "
        "whether the request is allowed. 4: only then does it forward the request to your "
        "backend. Your login and consent app is the only caller of an admin port: a dashed arrow "
        "shows it accepting the login on Hydra admin port 4445."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Clients")
    f.lane(1, "Ory", rows=2)
    f.lane(3, "Your apps")
    # outside caller
    f.card("browser", 1, 0, "Browser", w=0.6)
    # Ory services, labelled public port / admin port
    f.card("kratos", 0, 1, "Kratos", "4433 / 4434", style="accent", w=0.6)
    f.card("oath", 1, 1, "Oathkeeper", "4455 / 4456", style="accent", w=0.6)
    f.card("keto", 2, 1, "Keto", "4466 / 4467", style="accent", w=0.6)
    f.card("hydra", 2, 2, "Hydra", "4444 / 4445", style="accent", w=0.6)
    # your server-side apps
    f.card("backend", 1, 3, "Backend", w=0.6)
    f.card("login", 2, 3, "Login and consent", "your app", w=0.6)
    # the protected request path through Oathkeeper, then the one admin call
    f.arrow("browser", "oath", "1 request", style="flow_acc")
    f.arrow("oath", "kratos", "2 session")
    f.arrow("oath", "keto", "3 check")
    f.arrow("oath", "backend", "4 forward", style="flow_acc")
    f.arrow("login", "hydra", "admin 4445", style="dashed")
    f.legend("accent", "Ory service, public / admin port")
    f.legend("flow_acc", "protected request")
    f.legend("flow", "who calls whom")
    return f

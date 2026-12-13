"""Ory: four services, each with a public API and a private admin API, and who calls which."""
from pfmfig import Scene

ALT = (
    "The Ory stack as a site plan in three strips. The middle strip holds the four Ory services, "
    "each with a public port and an admin port: Keto on 4466 and 4467, Oathkeeper on 4455 and "
    "4456, Kratos on 4433 and 4434, and Hydra on 4444 and 4445. In the front strip, the browser "
    "sends app requests to Oathkeeper, which checks the session with Kratos, asks Keto whether "
    "the request is allowed, and only then forwards it to your backend in the back strip. A "
    "partner app, an OAuth client, asks Hydra for tokens on its public port. Your login and "
    "consent app, also in the back strip, is the only caller of an admin port: it accepts the "
    "login on Hydra admin port 4445.")


def build():
    s = Scene(760, alt=ALT)
    # three parallel strips: your own server-side apps at the back, the Ory services, and
    # outside callers in front. Every arrow runs level or at 30 degrees, clear of the labels.
    s.zone(3.2, 0.0, 10.2, 2.0, "Your apps", label_at="right")
    s.zone(0.0, 3.4, 12.8, 2.2, "Ory")
    s.zone(3.2, 6.8, 9.6, 2.2, "Clients")
    # your server-side apps
    s.add("backend", 4.1, 0.5, "node", "backend", style="neutral")
    s.add("login", 11.9, 0.3, "node", "login and\nconsent app", style="neutral")
    # Ory services, labelled public port / admin port
    s.add("keto", 0.5, 4.0, "server", "Keto", sub="4466 / 4467")
    s.add("oath", 4.1, 4.0, "server", "Oathkeeper", sub="4455 / 4456")
    s.add("kratos", 7.7, 4.0, "server", "Kratos", sub="4433 / 4434")
    s.add("hydra", 11.3, 4.0, "server", "Hydra", sub="4444 / 4445")
    # outside callers sit right in front of the service they call
    s.add("browser", 4.35, 7.65, "person", "browser", style="neutral")
    s.add("partner", 11.63, 7.55, "device", "partner app", style="neutral", sub="OAuth client")
    # the protected request path, one straight line through Oathkeeper
    s.link("browser", "oath", style="flow_acc", lift=0.6)
    s.link("oath", "backend", style="flow_acc", lift=0.6)
    # Oathkeeper's checks, and public OAuth
    s.link("oath", "kratos", lift=0.6)
    s.link("oath", "keto", lift=0.6)
    s.link("partner", "hydra", lift=0.6)
    # the one admin call, from your own server-side app
    s.link("login", "hydra", style="dashed", lift=0.6)
    s.note(1.63, 3.69, "check", anchor="start")
    s.note(4.94, 3.67, "session", anchor="start")
    s.note(11.41, 1.02, "admin 4445", anchor="end")
    s.legend("accent", "Ory service, public / admin port")
    s.legend("flow_acc", "protected request")
    s.legend("flow", "who calls whom")
    return s

"""Backstage: where the catalog comes from and who connects to whom."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Backstage as a site plan in three strips. Your browser loads the React frontend from the "
        "Backstage backend on port 7007 and calls its API over HTTPS. The backend stores the catalog "
        "of entities in PostgreSQL on port 5432. The backend also dials the Git host: a discovery "
        "provider scans every repository on a schedule and reads each catalog-info.yaml file into "
        "the catalog, and a Software Template pushes a new repository and then registers its "
        "catalog-info.yaml the same way. The Git files are the source of truth; the catalog is a "
        "copy the backend refreshes."))
    s.zone(5.0, 0.2, 3.2, 1.8, "You", label_at="right")
    s.zone(0, 3.2, 13.0, 2.8, "Backstage")
    s.zone(0, 7.6, 13.0, 2.6, "Git host")
    # you
    s.add("you", 6.35, 0.85, "person", "you", style="neutral", sub="browser")
    # backstage
    s.add("db", 1.6, 4.1, "db", "catalog", sub="PostgreSQL :5432")
    s.add("be", 6.2, 4.1, "server", "backend", sub=":7007")
    # git host
    s.add("r1", 1.4, 8.3, "stack", "payments-api", style="neutral", sub="catalog-info.yaml")
    s.add("r2", 5.6, 8.3, "stack", "orders-api", style="neutral", sub="catalog-info.yaml")
    s.add("r3", 10.6, 8.3, "stack", "new repo", style="ghost", sub="from a template")
    # who dials whom
    s.link("you", "be", "HTTPS", style="flow_acc")
    s.link("be", "db")
    s.link("be", "r1")
    s.link("be", "r2")
    s.link("be", "r3", style="dashed")
    s.note(4.7, 7.6, "discover, read")
    s.note(9.4, 6.6, "push, register", anchor="start")
    s.legend("accent", "Backstage and its catalog")
    s.legend("neutral", "repositories, the source of truth")
    s.legend("flow", "who connects to whom")
    return s

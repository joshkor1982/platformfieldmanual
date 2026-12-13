"""Backstage: where the catalog comes from and who connects to whom."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Backstage in three lanes: you, the Backstage app, and the Git host. Your browser runs the "
        "React frontend, which it loads from the Backstage backend on port 7007, and calls the "
        "backend's API over HTTPS. The backend stores the catalog of entities in PostgreSQL on "
        "port 5432. The backend also dials the Git host: a discovery provider scans the "
        "repositories on a schedule and reads each catalog-info.yaml file into the catalog, and a "
        "Software Template pushes a new repository and then registers its catalog-info.yaml the "
        "same way. The Git files are the source of truth; the catalog is a copy the backend "
        "refreshes."),
        cell_w=196, cell_h=100, top=34)
    f.lane(0, "You")
    f.lane(1, "Backstage")
    f.lane(2, "Git host")
    f.card("you", 1, 0, "your browser", "React frontend", w=0.72)
    f.card("db", 0, 1, "catalog", "PostgreSQL :5432", style="accent", w=0.72)
    f.card("be", 1, 1, "backend", "Node.js :7007", style="accent", w=0.72)
    f.card("repos", 1, 2, "repositories", "catalog-info.yaml", w=0.72)
    f.card("new", 2, 2, "new repository", "from a template", style="ghost", w=0.72)
    f.arrow("you", "be", "HTTPS", style="flow_acc")
    f.arrow("be", "db", "store")
    f.arrow("be", "repos", "discover, read")
    f.arrow("be", "new", "push, register", style="dashed")
    f.legend("accent", "Backstage and its catalog")
    f.legend("neutral", "repositories, the source of truth")
    f.legend("flow", "who connects to whom")
    return f

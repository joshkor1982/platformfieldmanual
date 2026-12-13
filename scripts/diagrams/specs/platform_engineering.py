"""Platform Engineering: users reach shared capabilities through one stable interface."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A platform in four layers. At the top are its two kinds of users: an application team that "
        "wants speed and an auditor who wants evidence. 1: the application team asks the golden path, "
        "the platform's one self-service interface of templates, an API and a command-line tool, and "
        "never calls the tools behind it. 2: the golden path configures the shared pipeline. 3: the "
        "pipeline builds and signs the artifact and pushes it to the registry. 4: the pipeline deploys "
        "it to the cluster, which runs on cloud or bare metal. 5: the cluster sends its logs to "
        "observability, which also keeps a record of each deploy, and the auditor reads that evidence "
        "there without asking the team. A "
        "dashed card marks the team's own tooling: an unsupported exit that stays open and tells the "
        "platform team where the golden path falls short."),
        cell_w=196, cell_h=100, top=34)
    f.lane(0, "Users")
    f.lane(1, "Interface")
    f.lane(2, "Services")
    f.lane(3, "Substrate")
    f.card("team", 0, 0, "App team", "wants speed", style="accent", w=0.76)
    f.card("auditor", 2, 0, "Auditor", "wants evidence", w=0.76)
    f.card("path", 0, 1, "Golden path", "templates, API, CLI", style="accent", w=0.76)
    f.card("own", 1, 1, "Own tooling", "shows a gap", style="ghost", w=0.76)
    f.card("pipe", 0, 2, "Pipeline", "build, sign", style="accent", w=0.76)
    f.card("reg", 1, 2, "Registry", "signed images", w=0.76)
    f.card("obs", 2, 2, "Observability", "logs, deploy records", w=0.76)
    f.card("cluster", 0, 3, "Cluster", "cloud or bare metal", w=0.76)
    f.arrow("team", "path", "1 self-service", style="flow_acc")
    f.arrow("path", "pipe", "2 configures", style="flow_acc")
    f.arrow("pipe", "reg", "3 push")
    f.arrow("pipe", "cluster", "4 deploy", style="flow_acc")
    f.arrow("cluster", "obs", "5 logs", route="h")
    f.arrow("auditor", "obs", "reads")
    f.arrow("team", "own", "exit", style="dashed", route="h")
    f.legend("accent", "the golden path")
    f.legend("neutral", "shared services")
    f.legend("ghost", "unsupported exit")
    f.legend("flow", "who calls whom")
    return f

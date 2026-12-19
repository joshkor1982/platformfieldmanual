"""The build order of a platform as a route with nine stops, from the first conversation to an open door for developers."""
from pfmfig import Flow


def build():
    f = Flow(1000, alt=(
        "The build order of a platform drawn as a route with nine stops that snakes through two rows. "
        "The top row runs left to right: stop 0, Before you start, with questions, a proposal and the slow items; "
        "stop 1, Foundation, with machines, a network and names; stop 2, Run, with a runtime, storage and "
        "ingress; stop 3, Trust, with identity, secrets and certificates; stop 4, Build, with Git, CI and a "
        "registry. The route drops down at the right. The bottom row runs right to left: stop 5, Ship, with "
        "GitOps and environments; stop 6, See and recover, with metrics, logs and backups; stop 7, Guard, "
        "with policy and scanning; stop 8, Open the door, with templates, documentation and self-service."),
        cell_w=178, cell_h=104, top=34)
    f.lane(0, "Start")
    f.lane(1, "Finish")
    f.card("start", 0, 0, "0 Before you start", "Ask, propose", style="neutral", w=0.92)
    f.card("foundation", 1, 0, "1 Foundation", "A place to run", style="accent", w=0.92)
    f.card("run", 2, 0, "2 Run", "Runtime, storage", style="accent", w=0.92)
    f.card("trust", 3, 0, "3 Trust", "Identity, secrets", style="accent", w=0.92)
    f.card("build", 4, 0, "4 Build", "Git, CI, registry", style="accent", w=0.92)
    f.card("ship", 4, 1, "5 Ship", "GitOps, rollback", style="accent", w=0.92)
    f.card("see", 3, 1, "6 See, recover", "Metrics, backups", style="accent", w=0.92)
    f.card("guard", 2, 1, "7 Guard", "Policy, scans", style="accent", w=0.92)
    f.card("door", 1, 1, "8 Open the door", "Templates, docs", style="accent", w=0.92)
    f.arrow("start", "foundation", "", style="flow_acc")
    f.arrow("foundation", "run", "", style="flow_acc")
    f.arrow("run", "trust", "", style="flow_acc")
    f.arrow("trust", "build", "", style="flow_acc")
    f.arrow("build", "ship", "", style="flow_acc", route="v")
    f.arrow("ship", "see", "", style="flow_acc")
    f.arrow("see", "guard", "", style="flow_acc")
    f.arrow("guard", "door", "", style="flow_acc")
    f.legend("neutral", "planning, before any tool")
    f.legend("accent", "a stop you build")
    f.legend("flow_acc", "the build order")
    return f

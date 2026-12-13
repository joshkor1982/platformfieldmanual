"""Systems Engineering: the V-model, definition down the left, checks up the right, each level paired across."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The V-model in five levels. Down the left side the team defines the system, from stakeholder "
        "needs to system requirements, then architecture and interfaces, then component design. At the "
        "bottom the team builds the code, configuration and images. Up the right side the team checks "
        "the result, from component tests to integration tests, then system verification, then "
        "validation. Each level on the left defines the check across from it on the right: component "
        "design defines the component tests, architecture and interfaces define the integration tests, "
        "system requirements define system verification, and stakeholder needs define validation, which "
        "real users perform in the real setting."),
        cell_w=192, cell_h=84, top=34)
    f.lane(0, "Needs")
    f.lane(1, "System")
    f.lane(2, "Architecture")
    f.lane(3, "Component")
    f.lane(4, "Build")
    left = [("needs", "Stakeholder needs", "the job, for whom"),
            ("req", "System requirements", "testable REQ-nnn"),
            ("arch", "Architecture", "parts, interfaces"),
            ("comp", "Component design", "one part each")]
    right = [("val", "Validation", "real users, real tasks"),
             ("ver", "System verification", "proves each REQ"),
             ("integ", "Integration tests", "interfaces work"),
             ("unit", "Component tests", "each part works")]
    for row, ((lk, lt, ls), (rk, rt, rs)) in enumerate(zip(left, right)):
        f.card(lk, 0, row, lt, ls, w=0.86, h=0.66)
        f.card(rk, 2, row, rt, rs, w=0.86, h=0.66)
        f.arrow(lk, rk, "defines the check", style="flow_acc")
    f.card("build", 1, 4, "Build", "code, config, images", style="accent", w=0.86, h=0.66)
    for (a, _, _), (b, _, _) in zip(left, left[1:]):
        f.arrow(a, b)
    for (a, _, _), (b, _, _) in zip(right[1:], right):
        f.arrow(a, b)
    f.arrow("comp", "build", route="v")
    f.arrow("build", "unit", route="h")
    f.legend("flow", "define down, build, check up")
    f.legend("flow_acc", "write the check with the definition")
    return f

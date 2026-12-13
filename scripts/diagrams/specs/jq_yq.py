"""jq and yq: how one filter runs. .items[] fans one value out, the next filter runs once per element, [ ] collects."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How jq runs the filter [.items[] | .metadata.name] on kubectl get pods -o json. "
        "1: one JSON value comes in, an object whose items array holds three pods. "
        "2: .items[] iterates, sending each pod on as a separate value, so the filter after the pipe, "
        ".metadata.name, runs three times, once per pod, and outputs web-a, web-b and web-c. "
        "3: the square brackets around the whole filter collect those three outputs back into one array, "
        "[\"web-a\",\"web-b\",\"web-c\"]. Without the brackets jq prints the three names as three separate values."),
        cell_w=200, cell_h=92, left=90, top=62)
    f.note(1.5, -0.42, "kubectl get pods -o json | jq '[.items[] | .metadata.name]'", anchor="middle")
    f.card("in", 0, 1, "One value in", '{"items":[p1,p2,p3]}', style="neutral")
    f.card("n1", 1, 0, ".metadata.name", 'p1 -> "web-a"', style="neutral")
    f.card("n2", 1, 1, ".metadata.name", 'p2 -> "web-b"', style="neutral")
    f.card("n3", 1, 2, ".metadata.name", 'p3 -> "web-c"', style="neutral")
    f.card("out", 2, 1, "[ ] collects", '["web-a","web-b","web-c"]', style="accent")
    f.arrow("in", "n1", "p1", style="flow_acc", route="v")
    f.arrow("in", "n2", "p2", style="flow_acc")
    f.arrow("in", "n3", "p3", style="flow_acc", route="v")
    f.arrow("n1", "out", "", route="h")
    f.arrow("n2", "out", "")
    f.arrow("n3", "out", "", route="h")
    f.note(0.54, 0.62, ".items[]")
    f.note(2.52, 2.06, "without [ ] jq prints")
    f.note(2.52, 2.24, "three separate values")
    f.legend("flow_acc", ".items[] sends each element on alone")
    f.legend("flow", "outputs collected")
    return f

"""A software factory as two planes: a build line that makes a signed artifact, a run line that delivers and watches it, with policy and identity across every station."""
from pfmfig import Flow


def build():
    f = Flow(860, alt=(
        "A software factory drawn as a line that snakes through two planes. The build plane runs "
        "left to right across the top: Source (Git), CI build (Tekton or GitHub Actions), Scan and "
        "SBOM (Trivy and Syft), Sign (Cosign), and Registry (Harbor). The line drops down at the "
        "right by promoting the signed artifact by its digest. The run plane runs right to left "
        "across the bottom: Deliver (Argo CD or Flux), Package (Zarf or UDS), Runtime (Kubernetes), "
        "and Observe (Prometheus). Beneath both, a band that runs across every station: Policy "
        "(Kyverno) and Identity (Keycloak). Each station is one function with a technology that "
        "staffs it; the manual's table lists the alternatives."),
        cell_w=150, cell_h=104, top=34)
    f.lane(0, "Build")
    f.lane(1, "Run")
    f.lane(2, "Shared")
    # build line, left to right
    f.card("source", 0, 0, "Source", "Git", style="accent", w=0.92)
    f.card("ci", 1, 0, "CI build", "Tekton", style="accent", w=0.92)
    f.card("scan", 2, 0, "Scan, SBOM", "Trivy", style="accent", w=0.92)
    f.card("sign", 3, 0, "Sign", "Cosign", style="accent", w=0.92)
    f.card("registry", 4, 0, "Registry", "Harbor", style="accent", w=0.92)
    # run line, right to left (serpentine)
    f.card("deliver", 4, 1, "Deliver", "Argo CD", style="accent", w=0.92)
    f.card("package", 3, 1, "Package", "Zarf", style="accent", w=0.92)
    f.card("runtime", 2, 1, "Runtime", "Kubernetes", style="accent", w=0.92)
    f.card("observe", 1, 1, "Observe", "Prometheus", style="accent", w=0.92)
    # cross-cutting band
    f.card("policy", 2, 2, "Policy", "Kyverno", w=0.92)
    f.card("identity", 3, 2, "Identity", "Keycloak", w=0.92)
    # build line order
    f.arrow("source", "ci", "1", style="flow_acc")
    f.arrow("ci", "scan", "2", style="flow_acc")
    f.arrow("scan", "sign", "3", style="flow_acc")
    f.arrow("sign", "registry", "4", style="flow_acc")
    # hand-off down the right edge
    f.arrow("registry", "deliver", "promote", style="flow_acc", route="v")
    # run line order
    f.arrow("deliver", "package", "5", style="flow_acc")
    f.arrow("package", "runtime", "6", style="flow_acc")
    f.arrow("runtime", "observe", "7", style="flow_acc")
    f.legend("accent", "a station on the line")
    f.legend("flow_acc", "the line, in order")
    f.legend("neutral", "runs across every station")
    return f

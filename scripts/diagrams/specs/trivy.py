"""Trivy: the shape of every scan job, from target to exit code, and where the databases come in."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One Trivy scan job. Trivy pulls its databases from a registry, mirror.gcr.io first and "
        "ghcr.io as a fallback, into the local cache whenever the cached copy is stale. "
        "1: Trivy takes the target, such as an image, a directory, an SBOM, or a cluster, and "
        "lists the packages and files inside. 2: the scanners, such as vuln, misconfig, secret, "
        "and license, check that list against the cached databases and checks. 3: filters such as --severity and .trivyignore cut the "
        "findings down to what you act on. 4: Trivy writes a report. 5: Trivy returns an exit "
        "code, which is 0 unless you set --exit-code, and that code is what fails the pipeline."),
        cell_w=210, cell_h=104, top=34)
    f.lane(0, "Inputs")
    f.lane(1, "Trivy", rows=2)
    f.card("target", 0, 0, "Target", "image, dir, sbom, k8s")
    f.card("cache", 1, 0, "DB cache", "~/.cache/trivy")
    f.card("reg", 2, 0, "DB registry", "mirror.gcr.io")
    f.card("analyze", 0, 1, "Analyze", "packages, files", style="accent")
    f.card("scan", 1, 1, "Scanners", "vuln, misconfig, secret", style="accent")
    f.card("report", 0, 2, "Report", "table, json, sarif")
    f.card("filter", 1, 2, "Filter", "--severity, .trivyignore", style="accent")
    f.card("gate", 2, 2, "Exit code", "0 unless --exit-code", style="accent")
    f.arrow("reg", "cache", "pull")
    f.arrow("target", "analyze", "1", style="flow_acc")
    f.arrow("analyze", "scan", "2", style="flow_acc")
    f.arrow("cache", "scan", "match")
    f.arrow("scan", "filter", "3", style="flow_acc")
    f.arrow("filter", "report", "4")
    f.arrow("filter", "gate", "5", style="flow_acc")
    f.note(2.06, 0.8, "when stale; fallback ghcr.io")
    f.note(2.08, 1.25, "the filters are the policy,")
    f.note(2.08, 1.43, "the exit code enforces it")
    f.legend("accent", "the scan path")
    f.legend("neutral", "databases and reports")
    f.legend("flow", "data, in order")
    return f

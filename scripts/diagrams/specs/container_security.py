"""Container Security: one image from a hardened base to an admitted pod."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One service image from source to a running pod, in three lanes. In the build lane, "
        "a multi-stage build on a hardened base pinned by digest produces a non-root image "
        "with no shell. 1: Syft writes its SBOM and Trivy or Grype scans it, failing only on "
        "fixable findings. 2: the image is pushed to your own registry, and cosign signs its "
        "digest with the release key and attaches the SBOM as a signed attestation. 3: the "
        "registry stores the image, signature and SBOM together under that digest. A patch "
        "cadence rebuilds the image on a new base, on a schedule or on a new CVE. In the "
        "cluster lane, 4: a Deployment that names the image by digest goes to the API server. "
        "5: Kyverno admission reads the signature from the registry and denies any image from "
        "another registry or not signed with the release key, and Pod Security rejects risky "
        "settings. 6: only an admitted pod runs, as a non-root user on a read-only root "
        "filesystem."),
        cell_w=196, cell_h=108, top=34)
    f.lane(0, "Build")
    f.lane(1, "Registry")
    f.lane(2, "Cluster")
    # build lane: what CI does
    f.card("build", 0, 0, "Multi-stage build", "hardened base, digest", w=0.84)
    f.card("scan", 1, 0, "SBOM and scan", "Syft, Trivy or Grype", w=0.84)
    f.card("sign", 2, 0, "Push, sign, attest", "cosign, release key", w=0.84)
    # registry lane: where the evidence lives
    f.card("patch", 0, 1, "Patch cadence", "new base, weekly, CVE", style="ghost", w=0.84)
    f.card("reg", 1, 1, "Your registry", "image, signature, SBOM", style="accent", w=0.84)
    # cluster lane: where it is enforced
    f.card("apply", 0, 2, "Deployment", "image by digest", w=0.84)
    f.card("adm", 1, 2, "Admission", "Kyverno, Pod Security", style="accent", w=0.84)
    f.card("pod", 2, 2, "Pod runs", "non-root, read-only", style="accent", w=0.84)
    # the path, in order
    f.arrow("build", "scan", "1")
    f.arrow("scan", "sign", "2")
    f.arrow("sign", "reg", "3 by digest", style="flow_acc", route="v")
    f.arrow("patch", "build", "rebuild", style="dashed")
    f.arrow("apply", "adm", "4")
    f.arrow("adm", "reg", "5 verify", style="flow_acc")
    f.arrow("adm", "pod", "6", style="flow_acc")
    f.note(1.98, 1.50, "unsigned or other registry:")
    f.note(1.98, 1.68, "denied at step 5")
    f.legend("accent", "where trust is stored and enforced")
    f.legend("ghost", "the loop that keeps it current")
    f.legend("flow", "one step, in order")
    return f

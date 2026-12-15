"""Node and VM Hardening: the fleet loop that builds, checks and replaces nodes."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The fleet hardening loop. 1: the baseline, a CIS or STIG profile with a tailoring file "
        "of documented exceptions, lives in git. 2: Packer builds a node image with the baseline "
        "baked in. 3: the pipeline signs the image with cosign, and every node boots from that "
        "signed version. A node then drifts when someone changes it by hand, such as SSH root "
        "login turned back on. 4: a nightly OpenSCAP scan from a systemd timer fails on that node "
        "and raises an alert. 5: you drain and delete the drifted node. 6: a fresh node from the "
        "current image takes its place, so it cannot carry the change. A change that should last "
        "goes back into the code, never onto a node by hand."),
        cell_w=192, cell_h=104, top=34)
    f.lane(0, "Build")
    f.lane(1, "Run")
    f.lane(2, "Replace")
    f.card("base", 0, 0, "Baseline in git", "CIS or STIG profile", w=0.74)
    f.card("packer", 1, 0, "Packer build", "baseline baked in", w=0.74)
    f.card("image", 2, 0, "Signed image", "cosign, version N", style="accent", w=0.74)
    f.card("nodes", 2, 1, "Nodes", "booted from N", style="accent", w=0.74)
    f.card("drift", 1, 1, "Drifted node", "edited by hand", style="bad", w=0.74)
    f.card("scan", 0, 1, "Nightly scan", "oscap, exit 2", w=0.74)
    f.card("drain", 0, 2, "Drain and delete", "the drifted node", w=0.74)
    f.card("fresh", 1, 2, "Fresh node", "from version N", style="accent", w=0.74)
    f.arrow("base", "packer", "1", style="flow_acc")
    f.arrow("packer", "image", "2", style="flow_acc")
    f.arrow("image", "nodes", "3 boot", style="flow_acc")
    f.arrow("nodes", "drift", "drift", style="bad")
    f.arrow("drift", "scan", "4 fails")
    f.arrow("scan", "drain", "5 alert")
    f.arrow("drain", "fresh", "6")
    f.arrow("fresh", "nodes", "joins", style="flow_acc", route="h")
    f.legend("accent", "the signed image and its nodes")
    f.legend("bad", "drift: a change outside code")
    f.legend("flow", "the loop, in order")
    return f

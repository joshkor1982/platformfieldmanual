"""STIGs in Practice: the STIG loop, from downloaded content to a checklist, a fix and a rescan."""
from pfmfig import Flow

ALT = (
    "The STIG loop for one asset. Two downloads start it: SCAP content, such as the SCAP Security "
    "Guide data stream ssg-rhel9-ds.xml, which the scanner runs, and the DISA STIG zip, whose manual "
    "XCCDF file becomes a new STIG Viewer checklist with every rule Not Reviewed. 1: OpenSCAP "
    "(oscap xccdf eval with the stig profile) reads the target, a host, an image or a node, through a "
    "read-only mount. 2: it writes results, the ARF evidence file and the --stig-viewer file. 3: STIG "
    "Viewer imports the --stig-viewer file into the checklist, matching each result on Rule ID and "
    "revision. 4: for failed rules, oscap generates a fix, such as an Ansible playbook, from the ARF. "
    "5: the fix is applied to the target, and the target is scanned again. 6: open findings that "
    "cannot be fixed become exceptions in the checklist: Not Applicable with proof, or Open with a "
    "POA&M entry.")


def build():
    f = Flow(760, alt=ALT, cell_w=192, cell_h=104, top=34)
    f.lane(0, "Download")
    f.lane(1, "Scan")
    f.lane(2, "Act")
    f.card("scap", 0, 0, "SCAP content", "ssg-rhel9-ds.xml", w=0.82)
    f.card("stig", 2, 0, "DISA STIG zip", "manual XCCDF", w=0.82)
    f.card("scan", 0, 1, "OpenSCAP", "oscap xccdf eval", style="accent", w=0.82)
    f.card("res", 1, 1, "Results", "ARF, --stig-viewer", w=0.82)
    f.card("ckl", 2, 1, "STIG Viewer\nchecklist", ".cklb, one per asset", style="accent", w=0.82)
    f.card("target", 0, 2, "Target", "host, image or node", w=0.82)
    f.card("fix", 1, 2, "Generated fix", "Ansible from the ARF", w=0.82)
    f.card("exc", 2, 2, "Exception", "N/A, or Open + POA&M", w=0.82)
    f.arrow("scap", "scan", "stig profile")
    f.arrow("stig", "ckl", "all Not Reviewed")
    f.arrow("target", "scan", "1 read-only mount")
    f.arrow("scan", "res", "2", style="flow_acc")
    f.arrow("res", "ckl", "3", style="flow_acc")
    f.arrow("res", "fix", "4 fail")
    f.arrow("fix", "target", "5")
    f.arrow("ckl", "exc", "6 cannot fix")
    f.note(1.97, 0.36, "3: import matches Rule ID", anchor="end")
    f.note(1.97, 0.5, "and its revision", anchor="end")
    f.legend("accent", "scanner and checklist")
    f.legend("flow_acc", "results into the checklist")
    f.legend("flow", "fix, apply, rescan")
    return f

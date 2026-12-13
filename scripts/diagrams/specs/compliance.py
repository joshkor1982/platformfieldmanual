"""Compliance: one STIG finding traced from the cluster up to the control and the ATO decision."""
from pfmfig import Flow

ALT = (
    "One STIG finding traced up to the ATO decision. 1: a STIG check, run with oscap or a checklist, "
    "reads the Kubernetes controller manager settings on the cluster. 2: rule V-242376 comes back Open, "
    "CAT II, because --tls-min-version is not set. 3: the rule cites CCI-000068. 4: the CCI links the "
    "finding to the NIST SP 800-53 control AC-17(2). 5: the finding is recorded against that control in "
    "eMASS as a POA&M line with a planned fix and a milestone date. 6: the Authorizing Official reads the "
    "package and decides ATO, IATT or DATO. After the signature, continuous monitoring reruns the checks "
    "on the cluster on a schedule.")


def build():
    f = Flow(760, alt=ALT, cell_w=196, cell_h=104, top=34)
    f.lane(0, "System")
    f.lane(1, "Mapping")
    f.lane(2, "Package")
    f.card("host", 0, 0, "Cluster", "controller manager", w=0.82)
    f.card("scan", 1, 0, "STIG check", "oscap or checklist", w=0.82)
    f.card("find", 2, 0, "V-242376 Open", "CAT II, no TLS minimum", style="accent", w=0.82)
    f.card("cci", 2, 1, "CCI-000068", "cited by the rule", w=0.82)
    f.card("ctl", 1, 1, "AC-17(2)", "800-53 control", style="accent", w=0.82)
    f.card("poam", 1, 2, "POA&M line", "in eMASS, fix by a date", w=0.82)
    f.card("ao", 0, 2, "Authorizing\nOfficial", "ATO, IATT or DATO", w=0.82)
    f.arrow("host", "scan", "1")
    f.arrow("scan", "find", "2")
    f.arrow("find", "cci", "3", style="flow_acc")
    f.arrow("cci", "ctl", "4", style="flow_acc")
    f.arrow("ctl", "poam", "5")
    f.arrow("poam", "ao", "6")
    f.arrow("ao", "host", "monitor: rescan", style="dashed")
    f.legend("accent", "finding and its control")
    f.legend("flow_acc", "the CCI link")
    f.legend("flow", "the trace, in order")
    return f

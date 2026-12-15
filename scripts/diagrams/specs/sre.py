"""Site Reliability Engineering: how a measurement becomes a target, a budget and a ship-or-fix decision."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How the reliability numbers drive a decision for a checkout service. 1: the load "
        "balancer counts checkout requests. 2: the SLI is good events divided by valid events, "
        "and it is compared with the SLO, 99.9 percent over 30 days. The SLA in the contract is "
        "set looser, at 99.5 percent, so the team acts before it owes credits. 3: the error "
        "budget is 1 minus the SLO, 0.1 percent of valid requests; under constant traffic that "
        "equals 43.2 minutes of complete outage in 30 days. 4: bad events spend the budget; a "
        "burn rate of 14.4 over one hour pages the on-call engineer. With budget left, as at an "
        "SLI of 99.97 percent, the team ships features. With the budget spent, as at 99.85 "
        "percent, the team stops feature releases and fixes reliability."),
        cell_w=192, cell_h=96, top=34)
    f.lane(0, "Measure")
    f.lane(1, "Target")
    f.lane(2, "Spend")
    f.lane(3, "Decide")
    f.card("req", 0, 0, "Requests", "at the load balancer", w=0.8)
    f.card("sli", 1, 0, "SLI", "good / valid events", w=0.8)
    f.card("sla", 0, 1, "SLA", "99.5%, set looser", w=0.8)
    f.card("slo", 1, 1, "SLO", "99.9% over 30 days", style="accent", w=0.8)
    f.card("budget", 2, 1, "Error budget", "0.1% of valid requests", style="accent", w=0.8)
    f.card("used", 2, 2, "Budget used", "bad events / budget", w=0.8)
    f.card("fix", 1, 3, "Freeze features", "SLI 99.85%: fix first", style="bad", w=0.8)
    f.card("ship", 2, 3, "Ship features", "SLI 99.97%: keep going", style="accent", w=0.8)
    f.arrow("req", "sli", "1", style="flow_acc")
    f.arrow("sli", "slo", "2", style="flow_acc")
    f.arrow("slo", "sla", style="dashed")
    f.arrow("slo", "budget", "3", style="flow_acc")
    f.arrow("budget", "used", "4", style="flow_acc")
    f.arrow("used", "ship", "left", style="flow_acc")
    f.arrow("used", "fix", "spent", route="h")
    f.note(2.0, 0.3, "budget = 43.2 min")
    f.note(2.0, 0.48, "at constant traffic")
    f.note(0.0, 2.3, "14.4x burn for 1h")
    f.note(0.0, 2.48, "pages on-call")
    f.legend("accent", "the target and the budget")
    f.legend("flow_acc", "from measurement to decision")
    f.legend("bad", "budget spent")
    return f

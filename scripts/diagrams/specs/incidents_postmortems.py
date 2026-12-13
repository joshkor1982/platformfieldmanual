"""Incidents and Postmortems: the path of one incident, from detection to proven action items."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The path of one incident. 1: an alert or a user report is detected and someone declares an "
        "incident, naming one incident commander and a severity. 2: the response mitigates first, "
        "stopping the harm before the cause is known. 3: the incident is closed once the system is "
        "stable and the final update is out. 4: the team writes a blameless postmortem. 5: the "
        "postmortem produces action items, each with one owner, a due date and proof that it works. "
        "From detection on, the scribe records every event in a UTC timeline, and that timeline is "
        "the main input to the postmortem."),
        cell_w=192, cell_h=104, top=34)
    f.lane(0, "Respond")
    f.lane(1, "Record, close")
    f.lane(2, "Learn")
    f.card("detect", 0, 0, "Detect", "alert or user report", w=0.84)
    f.card("declare", 1, 0, "Declare", "one IC, a severity", w=0.84)
    f.card("mitigate", 2, 0, "Mitigate", "stop harm, cause later", style="accent", w=0.84)
    f.card("timeline", 0, 1, "Timeline", "UTC, kept by scribe", w=0.84)
    f.card("close", 2, 1, "Close", "stable, final update", w=0.84)
    f.card("pm", 1, 2, "Postmortem", "conditions, not blame", w=0.84)
    f.card("items", 2, 2, "Action items", "owner, date, proof", style="accent", w=0.84)
    f.arrow("detect", "declare", "1", style="flow_acc")
    f.arrow("declare", "mitigate", "2", style="flow_acc")
    f.arrow("mitigate", "close", "3", style="flow_acc")
    f.arrow("close", "pm", "4", style="flow_acc", route="h")
    f.arrow("pm", "items", "5", style="flow_acc")
    f.arrow("detect", "timeline", "every event", style="flow")
    f.arrow("timeline", "pm", "main input", style="flow", route="v")
    f.legend("flow_acc", "the incident, in order")
    f.legend("flow", "the written record")
    f.legend("accent", "stops the harm, now or next time")
    return f

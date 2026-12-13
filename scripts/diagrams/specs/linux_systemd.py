"""Linux and systemd: how systemctl, unit files, PID 1, a service's cgroup and the journal fit together."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How systemd runs one service. 1: you run systemctl start, which asks systemd, PID 1, "
        "to start the unit. 2: systemd works from the unit file it loaded, where your files and drop-ins under "
        "/etc/systemd/system override the packaged ones under /usr/lib/systemd/system. "
        "3: systemd starts the service's processes inside the service's own control group, "
        "and restarts them if the unit says so. 4: the service's standard output and standard "
        "error go to journald, which also collects kernel messages into one indexed store. "
        "5: you read that store with journalctl. After you change a unit file by hand, run "
        "systemctl daemon-reload so systemd reads it again. Stopping the service ends every process "
        "in its control group."),
        cell_w=190, cell_h=104, top=34)
    f.lane(0, "You")
    f.lane(1, "systemd")
    f.lane(2, "Service")
    f.card("ctl", 1, 0, "systemctl", "start, enable, edit", w=0.82)
    f.card("jctl", 2, 0, "journalctl", "-u app.service", w=0.82)
    f.card("units", 0, 1, "Unit files", "/etc beats /usr/lib", w=0.82)
    f.card("pid1", 1, 1, "systemd", "PID 1", style="accent", w=0.82)
    f.card("journald", 2, 1, "journald", "units and kernel", w=0.82)
    f.card("app", 1, 2, "app.service", "cgroup: all its PIDs", style="accent", w=0.82)
    f.arrow("ctl", "pid1", "1", style="flow_acc")
    f.arrow("units", "pid1", "2")
    f.arrow("pid1", "app", "3", style="flow_acc")
    f.arrow("app", "journald", "4")
    f.arrow("jctl", "journald", "5")
    f.note(0.04, 0.36, "changed a file by hand?")
    f.note(0.04, 0.54, "run daemon-reload")
    f.note(0.04, 2.36, "stop ends every")
    f.note(0.04, 2.54, "PID in the cgroup")
    f.legend("accent", "systemd and the service it runs")
    f.legend("flow", "a request or data, in order")
    return f

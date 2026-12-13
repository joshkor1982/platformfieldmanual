"""Linux Hardening: the layers on one host, from the way in to the evidence that leaves it."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "One hardened container host as a site plan. Every inbound connection meets the nftables "
        "firewall on the host first, and its policy is drop. An attacker on the internet with a "
        "stolen key is dropped on port 22. An admin in the management range, 192.0.2.0/24, passes "
        "the firewall on port 22 and reaches sshd, which accepts keys only, for members of the "
        "AllowGroups group. The container runtime is confined by AppArmor or SELinux. auditd records "
        "each privileged command with the login user ID (auid) and hands the records to rsyslog, "
        "which forwards them over TLS on port 6514 to a log collector on another machine."))
    # Shapes are placed by their center in screen terms: u runs left to right, v runs top to bottom.
    sizes = Scene.SIZES

    def at(key, u, v, kind, label, **kw):
        w, d, _ = sizes[kind]
        s.add(key, (u + v) / 2 - w / 2, (v - u) / 2 - d / 2, kind, label, **kw)

    # who tries to get in: two small zones above the host
    s.zone(-5.4, 0.4, 3.2, 3.2, "Internet")
    s.zone(0.6, -4.6, 3.2, 3.0, "Mgmt range", label_at="right")
    at("attacker", -6.0, -2.0, "person", "attacker", style="ghost", sub="stolen key")
    at("admin", 5.0, -1.4, "person", "admin", style="neutral", sub="192.0.2.0/24")
    # the host
    s.zone(0.4, 0.4, 10.0, 8.2, "Host")
    at("fw", 0.0, 4.6, "switch", "nftables", sub="policy drop")
    at("sshd", -5.2, 8.6, "server", "sshd", sub="keys, AllowGroups")
    at("rt", 4.2, 7.6, "stack", "runtime", style="neutral", sub="MAC confined")
    at("audit", 0.2, 13.8, "node", "auditd", style="neutral", sub="auid per cmd")
    at("rsys", 4.8, 13.8, "node", "rsyslog", style="neutral", sub="forwarder")
    # evidence leaves the box
    s.zone(12.0, 2.0, 3.0, 3.2, "Collector", label_at="right")
    at("coll", 9.8, 17.4, "db", "log collector", sub="another machine")
    # who dials whom
    s.link("attacker", "fw", style="bad")
    s.note(-0.4, 3.6, ":22 dropped")
    s.link("admin", "fw", style="flow_acc")
    s.note(3.9, -0.5, "SSH :22")
    s.link("fw", "sshd", style="flow_acc")
    s.link("audit", "rsys", "records")
    s.link("rsys", "coll", style="flow_acc")
    s.note(11.0, 3.4, "TLS :6514", anchor="start")
    s.legend("accent", "control that blocks or keeps evidence")
    s.legend("flow_acc", "allowed path")
    s.legend("bad", "dropped")
    return s

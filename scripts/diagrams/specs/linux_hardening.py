"""Linux Hardening: the layers on one host, from the way in to the evidence that leaves it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One hardened container host in three lanes: outside, the host, and the log collector. "
        "Every inbound connection to a host service meets the nftables firewall on the host "
        "first, and its policy is drop. An attacker on the internet with a stolen key is dropped "
        "on port 22. 1, an admin in the management range, 192.0.2.0/24, passes the firewall on "
        "port 22. 2, the connection reaches sshd, which accepts keys only, for members of the "
        "AllowGroups group. The container runtime is confined by AppArmor or SELinux. auditd "
        "records programs run as root with the login user ID (auid) and hands the records to "
        "rsyslog, which forwards them over TLS on port 6514 to a log collector on another "
        "machine."),
        cell_w=190, cell_h=100, top=34, left=150)
    f.lane(0, "Outside")
    f.lane(1, "Host", rows=2)
    f.lane(3, "Collector")
    # who tries to get in
    f.card("attacker", 0, 0, "attacker", "internet, stolen key", style="ghost", w=0.62)
    f.card("admin", 1, 0, "admin", "mgmt 192.0.2.0/24", w=0.62)
    # the host: the way in, then what keeps evidence
    f.card("fw", 1, 1, "nftables", "policy drop", style="accent", w=0.62)
    f.card("sshd", 2, 1, "sshd", "keys, AllowGroups", style="accent", w=0.62)
    f.card("audit", 0, 2, "auditd", "auid on root execs", w=0.62)
    f.card("rsys", 1, 2, "rsyslog", "forwarder", w=0.62)
    f.card("rt", 2, 2, "container runtime", "AppArmor or SELinux", w=0.62)
    # evidence leaves the box
    f.card("coll", 1, 3, "log collector", "another machine", style="accent", w=0.62)
    # the way in
    f.arrow("attacker", "fw", ":22 dropped", style="bad", route="v")
    f.arrow("admin", "fw", "1 SSH :22", style="flow_acc")
    f.arrow("fw", "sshd", "2", style="flow_acc")
    # the evidence path
    f.arrow("audit", "rsys", "records")
    f.arrow("rsys", "coll", "TLS :6514", style="flow_acc")
    f.legend("accent", "control that blocks or keeps evidence")
    f.legend("flow_acc", "allowed path")
    f.legend("bad", "dropped")
    return f

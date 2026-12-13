"""Servers and out-of-band management: two computers in one chassis, on two networks."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A rack server drawn as two computers in one chassis, the BMC and the host, with the two "
        "networks it straddles below it. The host runs your operating system on the production "
        "network, where clients reach it over SSH and application traffic. The BMC has its own "
        "port on the management network, runs on standby power even when the host is off or "
        "hung, and drives the host's power and console. A dashed line marks that there is no "
        "route between the two networks. You reach the BMC only through a jump host or "
        "management VPN, then call Redfish over HTTPS on port 443. An IPMI exporter on the "
        "management network reads each BMC over IPMI on UDP port 623."))
    # three strips stacked down the page: the server, the two networks it straddles, you
    s.zone(0.0, 0.0, 9.4, 1.9, "Rack server")
    s.zone(-1.2, 4.6, 7.4, 1.9, "Management")
    s.zone(6.8, 4.6, 3.0, 1.9, "Production", label_at="right")
    s.zone(2.6, 9.0, 2.6, 1.7, "You")
    s.boundary((6.5, 4.2), (6.5, 6.9), "")
    # the server: BMC and host share one chassis
    s.add("bmc", 1.6, 0.6, "small", "BMC", sub="standby power")
    s.add("host", 7.4, 0.4, "server", "host", sub="your OS")
    # management network
    s.add("exp", -0.6, 5.1, "node", "IPMI exporter", style="neutral", sub="IPMI, UDP 623")
    s.add("jump", 3.6, 5.1, "node", "jump host", style="neutral", sub="Redfish, 443")
    # production network
    s.add("cli", 7.8, 5.1, "node", "clients", style="neutral", sub="SSH, apps")
    # you
    s.add("you", 3.7, 9.5, "person", "you", style="neutral", sub="SSH or VPN")
    # who dials whom
    s.link("you", "jump", lift=0.9)
    s.link("jump", "bmc", style="flow_acc", lift=0.9)
    s.link("exp", "bmc", lift=0.6)
    s.link("bmc", "host", style="flow_acc", lift=0.5)
    s.link("cli", "host", lift=0.9)
    s.note(5.3, 0.55, "power, console", z=1.3)
    s.legend("accent", "one chassis: BMC and host")
    s.legend("flow_acc", "out-of-band path")
    s.legend("boundary", "no route between networks")
    return s

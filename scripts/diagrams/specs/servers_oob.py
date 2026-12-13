"""Servers and out-of-band management: two computers in one chassis, on two networks."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One rack server and everything that reaches it, in four lanes: you, the management "
        "network, the rack server, and the production network. The server holds two computers: "
        "the host, which runs your operating system, and the BMC, which runs on standby power "
        "even when the host is off or hung. Clients on the production network reach the host "
        "over SSH and application traffic. The out-of-band path: 1, you connect to a jump host "
        "on the management network over SSH or a management VPN; 2, the jump host calls the "
        "BMC's Redfish API over HTTPS on port 443; 3, the BMC drives the host's power and "
        "console. An IPMI exporter on the management network reads each BMC over IPMI on UDP "
        "port 623. There is no route between the management and production networks."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "You")
    f.lane(1, "Management")
    f.lane(2, "Rack server")
    f.lane(3, "Production")
    f.card("you", 1, 0, "you", "SSH or VPN", w=0.8)
    f.card("exp", 0, 1, "IPMI exporter", "IPMI, UDP 623", w=0.8)
    f.card("jump", 1, 1, "jump host", "Redfish, HTTPS 443", w=0.8)
    f.card("bmc", 1, 2, "BMC", "standby power", style="accent", w=0.8)
    f.card("host", 2, 2, "host", "your OS", style="accent", w=0.8)
    f.card("cli", 2, 3, "clients", "SSH, apps", w=0.8)
    f.arrow("you", "jump", "1", style="flow_acc")
    f.arrow("jump", "bmc", "2 Redfish", style="flow_acc")
    f.arrow("bmc", "host", "3", style="flow_acc")
    f.note(1.9, 2.8, "power, console", anchor="middle")
    f.arrow("exp", "bmc", "sensors", route="v")
    f.arrow("cli", "host", "SSH, apps")
    f.note(0.0, 3.35, "no route between the")
    f.note(0.0, 3.53, "management and production")
    f.note(0.0, 3.71, "networks")
    f.legend("accent", "one chassis: BMC and host")
    f.legend("flow_acc", "out-of-band path, in order")
    f.legend("flow", "who connects to whom")
    return f

"""Networking: the trip of one request from a laptop to a server, step by step."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One request, curl https://portal.example.org/, in three lanes. The LAN 10.0.0.0/24 holds "
        "the laptop at 10.0.0.5, a DNS resolver the laptop learned from DHCP, and the default "
        "gateway at 10.0.0.1. The subnet edge holds a firewall and NAT. The remote network holds "
        "the server portal.example.org at 10.20.30.40. 1: the laptop asks the DNS resolver on "
        "port 53 for the name and gets 10.20.30.40. 2: the kernel's route lookup finds that "
        "address is not on the local subnet, so the packet goes to the gateway. 3: ARP finds the "
        "gateway's MAC address, and the laptop sends it the packet in a frame. 4: TCP opens a "
        "connection to port 443 on the server through the gateway. 5: where the packet leaves the "
        "subnet, a firewall accepts or drops it and NAT may rewrite the private source address, "
        "remembering the mapping so replies return to the laptop. 6: TLS, then HTTP, run inside "
        "the TCP connection."),
        cell_w=200, cell_h=108, top=34)
    f.lane(0, "LAN")
    f.lane(1, "Edge")
    f.lane(2, "Remote")
    # the local subnet: the resolver DHCP handed out, the laptop, the gateway
    f.card("dns", 0, 0, "DNS resolver", "from DHCP", w=0.56)
    f.card("laptop", 1, 0, "Laptop", "10.0.0.5/24", style="accent", w=0.56)
    f.card("gw", 2, 0, "Gateway", "10.0.0.1", style="accent", w=0.56)
    f.note(1.28, 0.84, "2 route: via gateway", anchor="middle")
    # where the packet leaves the subnet
    f.card("fw", 2, 1, "Firewall, NAT", "5 accept, rewrite", style="accent", w=0.56)
    # the far side
    f.card("srv", 2, 2, "portal.example.org", "10.20.30.40:443", style="accent", w=0.56)
    f.note(1.8, 2.36, "6 TLS, then HTTP", anchor="end")
    # the trip, in order
    f.arrow("laptop", "dns", "1 DNS :53")
    f.arrow("laptop", "gw", "3 ARP", style="flow_acc")
    f.arrow("gw", "fw", "4 TCP :443", style="flow_acc")
    f.arrow("fw", "srv", style="flow_acc")
    f.legend("accent", "the request's path")
    f.legend("neutral", "supporting service")
    f.legend("flow_acc", "the trip, in order")
    return f

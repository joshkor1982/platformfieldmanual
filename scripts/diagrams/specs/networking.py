"""Networking: the trip of one request from a laptop to a server, step by step."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "One request, curl https://portal.example.org/, as a site plan. The upper slab is the LAN "
        "10.0.0.0/24 with the laptop at 10.0.0.5, a DNS resolver the laptop learned from DHCP, and "
        "the default gateway at 10.0.0.1. The lower slab is the remote network with the server "
        "portal.example.org at 10.20.30.40. 1: the laptop asks the DNS resolver on port 53 for the "
        "name and gets 10.20.30.40. 2: the kernel's route lookup finds that address is not on the "
        "local subnet, so the packet goes to the gateway. 3: ARP finds the gateway's MAC address, "
        "and the laptop sends it the packet in a frame. 4: TCP opens a connection to port 443 on "
        "the server through the gateway. 5: where the packet leaves the subnet, a firewall accepts "
        "or drops it and NAT may rewrite the private source address, remembering the mapping so "
        "replies return to the laptop. 6: TLS, then HTTP, run inside the TCP connection."))
    # the local subnet above, the far side of the gateway below
    s.zone(0, 0, 7.6, 3.6, "LAN 10.0.0.0/24")
    s.zone(3.6, 5.3, 4.0, 2.3, "Remote")
    # the local subnet: the laptop, the resolver DHCP handed it, the gateway
    s.add("dns", 3.2, 0.1, "server", "DNS resolver", style="neutral", sub="from DHCP")
    s.add("laptop", 0.5, 2.3, "device", "laptop", sub="10.0.0.5")
    s.add("gw", 5.6, 2.3, "switch", "gateway", sub="10.0.0.1")
    # where the packet leaves the subnet
    s.boundary((6.3, 4.8), (8.0, 4.8), "5 firewall, NAT")
    # the far side
    s.add("srv", 5.9, 5.9, "server", "portal.example.org", sub="10.20.30.40:443")
    # the trip, in order
    s.link("laptop", "dns", "1 DNS :53")
    s.link("laptop", "gw", "3 ARP, frame", style="flow_acc")
    s.link("gw", "srv", "4 TCP :443", style="flow_acc")
    s.note(2.14, 4.11, "2 route: via gateway")
    s.note(7.9, 7.9, "6 TLS, then HTTP")
    s.legend("accent", "the request's path")
    s.legend("neutral", "supporting service")
    s.legend("flow", "the trip, in order")
    s.legend("boundary", "where the subnet ends")
    return s

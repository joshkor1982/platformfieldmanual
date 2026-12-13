"""WireGuard: one packet through the tunnel, and the two jobs AllowedIPs does on the way."""
from pfmfig import Flow

ALT = (
    "One packet from a laptop at overlay address 100.64.20.2 to a server at 100.64.20.1. "
    "1: the laptop runs ssh 100.64.20.1, the kernel routes the packet into wg0, and WireGuard "
    "picks the peer whose AllowedIPs contains 100.64.20.1, using AllowedIPs as a routing table. "
    "2: it encrypts the packet with the session key for that peer. 3: it sends the result in a "
    "UDP datagram across the underlay to the server's public address, 198.51.100.20, on port "
    "51820. 4: the server's wg0 decrypts it with the session key for the laptop. 5: the server "
    "checks that the source address 100.64.20.2 falls inside the laptop's AllowedIPs, using "
    "AllowedIPs as an access list. 6: it delivers the packet to sshd. The underlay sees only "
    "UDP traffic to port 51820. An arriving packet that fails to decrypt or fails the source "
    "check is dropped, and the sender gets no reply.")


def build():
    f = Flow(760, alt=ALT, cell_w=192, cell_h=104, top=34)
    f.lane(0, "Laptop")
    f.lane(1, "Underlay")
    f.lane(2, "Server")
    # laptop: route, then encrypt
    f.card("app", 0, 0, "ssh 100.64.20.1", "kernel routes to wg0", w=0.86)
    f.card("route", 1, 0, "Pick the peer", "AllowedIPs = routes", style="accent", w=0.86)
    f.card("enc", 2, 0, "Encrypt", "server session key", w=0.86)
    # the real network
    f.card("udp", 2, 1, "UDP datagram", "198.51.100.20:51820", w=0.86)
    # server: decrypt, then check the source
    f.card("dec", 2, 2, "Decrypt", "laptop session key", w=0.86)
    f.card("src", 1, 2, "Check the source", "AllowedIPs = access list", style="accent", w=0.86)
    f.card("sshd", 0, 2, "Deliver to sshd", "from 100.64.20.2", w=0.86)
    # steps
    f.arrow("app", "route", "1")
    f.arrow("route", "enc", "2")
    f.arrow("enc", "udp", "3", style="flow_acc")
    f.arrow("udp", "dec", "4", style="flow_acc")
    f.arrow("dec", "src", "5")
    f.arrow("src", "sshd", "6")
    f.note(0.0, 1.30, "the underlay sees only UDP to port 51820")
    f.note(0.0, 1.50, "fails step 4 or 5: dropped, no reply")
    f.legend("accent", "AllowedIPs, one setting doing two jobs")
    f.legend("flow_acc", "encrypted on the wire")
    f.legend("flow", "a step, in order")
    return f

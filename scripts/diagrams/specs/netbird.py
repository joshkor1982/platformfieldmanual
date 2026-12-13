"""NetBird: the peers dial out to the control plane and the relay; the traffic takes the direct tunnel."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Who dials whom in a NetBird mesh, in three lanes: the control plane, the peers, and the "
        "fallback. A laptop at overlay address 100.64.0.10 and a database server at 100.64.0.20 "
        "are the peers. 1: each peer dials out to management and signal on TCP 443, for its keys, "
        "address, policy and network map, and to exchange connection offers with the other peer. "
        "2: the laptop reaches the database server through a direct WireGuard tunnel over UDP "
        "that passes through no central service. Only when no direct path works do both peers "
        "dial the relay, which also runs STUN on UDP 3478 and carries the still encrypted "
        "WireGuard traffic between them. No arrow points at a peer, so no peer needs an inbound "
        "port."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "Control plane")
    f.lane(1, "Peers")
    f.lane(2, "Fallback")
    f.card("cp", 1, 0, "Management, Signal", "TCP 443")
    f.card("lap", 0, 1, "Laptop", "100.64.0.10", style="accent")
    f.card("db", 2, 1, "Database server", "100.64.0.20", style="accent")
    f.card("relay", 1, 2, "Relay", "+ STUN, UDP 3478")
    # peers dial out; nothing dials in
    f.arrow("lap", "cp", "1 dial out", route="v")
    f.arrow("db", "cp", "1 dial out", route="v")
    f.arrow("lap", "db", "2 WireGuard, UDP", style="flow_acc")
    f.arrow("lap", "relay", "fallback", style="dashed", route="v")
    f.arrow("db", "relay", "fallback", style="dashed", route="v")
    f.legend("accent", "peers")
    f.legend("flow_acc", "direct encrypted tunnel")
    f.legend("flow", "peer dials out")
    return f

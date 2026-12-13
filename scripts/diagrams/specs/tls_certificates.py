"""TLS and Certificates: what the server sends, what the client holds, and how the client walks the chain."""
from pfmfig import Flow

ALT = (
    "How a client decides to trust a server certificate. 1: the client hello names the host it wants, "
    "portal.example.test, through SNI, and the server picks the leaf certificate for that name. "
    "The server sends the leaf and the intermediate CA certificate; it keeps the private key, which "
    "never leaves the server and must match the public key in the leaf. 2: the client checks that the "
    "name is in the leaf's SAN list and that today is inside its validity dates, then follows the "
    "leaf's issuer to the intermediate and checks its signature. 3: it follows the intermediate's "
    "issuer to a root CA certificate that is already in the client's trust store. If any link is "
    "missing, untrusted, expired or for the wrong name, the connection fails.")


def build():
    f = Flow(760, alt=ALT, cell_w=192, cell_h=104, top=34)
    f.lane(0, "Client")
    f.lane(1, "Server sends")
    f.lane(2, "Server keeps")
    f.card("hello", 0, 0, "Client hello", "SNI portal.example.test", w=0.84)
    f.card("store", 2.16, 0, "Trust store", "root CA, self-signed", style="accent", w=0.84)
    f.card("leaf", 0, 1, "Leaf certificate", "SAN list, dates", style="accent", w=0.84)
    f.card("inter", 1.2, 1, "Intermediate CA", "server must send it", style="accent", w=0.84)
    f.card("key", 0, 2, "Private key", "must match the leaf", w=0.84)
    f.arrow("hello", "leaf", "1 SNI picks the leaf")
    f.arrow("leaf", "inter", "2 issued by", style="flow_acc")
    f.arrow("inter", "store", "3 issued by", style="flow_acc")
    f.arrow("key", "leaf", "key pair", style="dashed")
    f.note(1.0, 2.3, "never sent; it signs the")
    f.note(1.0, 2.48, "handshake to prove the server")
    f.note(1.0, 2.66, "holds the key the leaf names")
    f.legend("accent", "the chain the client walks, leaf to root")
    f.legend("flow_acc", "the client follows each issuer, in order")
    return f

"""mTLS and X.509: who signs what, and the three checks one mutual TLS connection passes."""
from pfmfig import Flow

ALT = (
    "A two-tier private CA and one mutual TLS connection, in three lanes. The offline root CA, "
    "limited by pathlen:1, signs two intermediates: a client issuer and a server issuer, each "
    "limited by pathlen:0. The client issuer issues the sensor gateway a leaf with the clientAuth "
    "purpose; the server issuer issues the proxy a leaf with the serverAuth purpose. The gateway "
    "dials the proxy over mTLS on port 443 and presents its leaf and its issuer. The proxy holds "
    "only the root as trust material. It runs check 1, chain validation, and check 2, identity "
    "validation against the SAN, then passes the verified identity to the ingest API. The API runs "
    "check 3, authorization: may this identity perform this operation on this resource.")


def build():
    f = Flow(760, alt=ALT, cell_w=200, cell_h=100, top=34)
    f.lane(0, "Root CA")
    f.lane(1, "Intermediates")
    f.lane(2, "Runtime")
    # the hierarchy: one offline root over two single-purpose issuers
    f.card("root", 0.5, 0, "Root CA", "offline, pathlen:1", w=0.64)
    f.card("ci", 0, 1, "Client issuer", "pathlen:0", w=0.64)
    f.card("si", 1, 1, "Server issuer", "pathlen:0", w=0.64)
    # the connection and the three checks
    f.card("gw", 0, 2, "Gateway", "clientAuth", style="accent", w=0.64)
    f.card("px", 1, 2, "Proxy", "1 chain, 2 SAN", style="accent", w=0.64)
    f.card("api", 2, 2, "Ingest API", "3 authorize", w=0.64)
    # signing
    f.arrow("root", "ci", "signs")
    f.arrow("root", "si", "signs")
    f.arrow("ci", "gw", "issues")
    f.arrow("si", "px", "issues")
    # who dials whom
    f.arrow("gw", "px", "mTLS :443", style="flow_acc")
    f.arrow("px", "api", "identity", style="flow_acc")
    f.legend("accent", "the mTLS connection")
    f.legend("flow_acc", "who dials whom")
    f.legend("flow", "signs or issues")
    return f

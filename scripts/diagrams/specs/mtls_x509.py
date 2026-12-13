"""mTLS and X.509: who signs what, and the three checks one mutual TLS connection passes."""
from pfmfig import Scene

ALT = (
    "A two-tier private CA and one mutual TLS connection, as a site plan in three strips. "
    "The offline root CA signs two intermediates: a client issuer and a server issuer, each limited "
    "by pathlen:0. The client issuer issues the sensor gateway a leaf with the clientAuth purpose; "
    "the server issuer issues the proxy a leaf with the serverAuth purpose. The gateway dials the "
    "proxy over mTLS on port 443 and presents its leaf and its issuer. The proxy holds only the "
    "root as trust material. It runs check 1, chain validation, and check 2, identity validation "
    "against the SAN, then passes the verified identity to the ingest API. The API runs check 3, "
    "authorization: may this identity perform this operation on this resource.")


def build():
    s = Scene(760, alt=ALT)
    s.zone(0, 0.2, 5.0, 2.0, "Offline root CA")
    s.zone(0, 3.4, 13.6, 2.2, "Intermediates")
    s.zone(0, 6.6, 13.6, 2.2, "Runtime")
    # the hierarchy
    s.add("root", 1.6, 0.9, "small", "", style="neutral")
    s.note(2.75, 0.75, "root CA, pathlen:1", anchor="start")
    s.add("ci", 1.2, 4.0, "node", "client issuer", style="neutral", sub="pathlen:0")
    s.add("si", 8.2, 4.0, "node", "server issuer", style="neutral", sub="pathlen:0")
    # the connection
    s.add("gw", 0.4, 7.4, "device", "gateway", sub="clientAuth")
    s.add("px", 6.4, 7.1, "server", "proxy", sub="1 chain, 2 SAN")
    s.add("api", 12.2, 7.1, "server", "ingest API", style="neutral", sub="3 authorize")
    # signing
    s.link("root", "ci", "signs", style="dashed")
    s.link("root", "si", "signs", style="dashed")
    s.link("ci", "gw", "issues", style="dashed")
    s.link("si", "px", "issues", style="dashed")
    # who dials whom
    s.link("gw", "px", "mTLS :443", style="flow_acc")
    s.link("px", "api", "identity", style="flow")
    s.legend("accent", "the mTLS connection")
    s.legend("neutral", "CAs and the app")
    s.legend("flow", "who dials whom")
    return s

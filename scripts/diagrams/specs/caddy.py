"""Caddy: automatic HTTPS for one site, who dials whom and where certificates live."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Caddy serving app.example.com on one host. 1: a client connects to Caddy on port 443 for "
        "HTTPS; on port 80 Caddy answers with a 308 redirect to HTTPS. 2: Caddy forwards each "
        "request to the application at 127.0.0.1:8080. To get the certificate, Caddy places an "
        "ACME order with a public CA, Let's Encrypt by default, and the CA connects back to Caddy "
        "on port 80 or 443 to check the challenge. On the same host, Caddy keeps certificates, "
        "private keys and ACME account keys in its data directory, /data in the official image, "
        "and its admin API listens on localhost:2019, where only local processes such as caddy "
        "reload reach it."),
        cell_w=196, cell_h=100, top=34)
    f.lane(0, "Internet")
    f.lane(1, "Your host", rows=2)
    f.card("client", 0, 0, "client", "browser")
    f.card("ca", 2, 0, "ACME CA", "Let's Encrypt")
    f.card("caddy", 1, 1, "Caddy", ":80 :443", style="accent")
    f.card("app", 1, 2, "app", "127.0.0.1:8080", style="accent")
    f.card("admin", 0, 2, "admin API", "localhost:2019 only")
    f.card("data", 2, 2, "data dir", "/data: certs, keys")
    f.arrow("client", "caddy", "1 HTTPS", style="flow_acc", route="v")
    f.arrow("caddy", "app", "2 proxy", style="flow_acc")
    f.arrow("caddy", "ca", "ACME order")
    f.arrow("ca", "caddy", "challenge", style="dashed")
    f.legend("accent", "Caddy and the request path")
    f.legend("neutral", "supporting parts")
    f.legend("flow", "who connects to whom")
    return f

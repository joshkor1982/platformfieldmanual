"""Caddy: automatic HTTPS for one site, who dials whom and where certificates live."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Caddy serving app.example.com on one host. A client connects to Caddy on port 443 for "
        "HTTPS; on port 80 Caddy answers with a 308 redirect to HTTPS. Caddy forwards each request "
        "to the application at 127.0.0.1:8080. To get the certificate, Caddy places an ACME order "
        "with a public CA, Let's Encrypt by default, and the CA connects back to Caddy on port 80 "
        "or 443 to check the challenge. Caddy keeps certificates, private keys and ACME account "
        "keys in its data directory, /data in the official image. The admin API listens on "
        "localhost:2019 and only local processes, such as caddy reload, reach it."))
    # two parallel strips: the internet, and the one host Caddy runs on
    s.zone(0, 0.0, 9.0, 2.4, "Internet")
    s.zone(0, 4.4, 11.6, 4.2, "Your host")
    s.boundary((0, 3.4), (7.4, 3.4), "ports 80, 443 open")
    # internet
    s.add("client", 1.6, 0.6, "person", "client", style="neutral", sub="browser")
    s.add("ca", 5.8, 0.2, "cloud", "ACME CA", style="neutral", sub="Let's Encrypt")
    # host
    s.add("reload", 0.6, 7.2, "small", "caddy reload", style="ghost", sub="localhost:2019")
    s.add("caddy", 3.6, 6.0, "server", "Caddy", sub=":80 :443")
    s.add("data", 10.0, 4.6, "disk", "data dir", style="neutral", sub="/data")
    s.add("app", 9.4, 7.4, "node", "app", style="neutral", sub="127.0.0.1:8080")
    # who dials whom
    s.link("client", "caddy", "HTTPS", style="flow_acc", lift=0.9)
    s.link("caddy", "app", "proxy", style="flow_acc")
    s.link("caddy", "ca", "ACME order")
    s.link("ca", "caddy", "challenge", style="dashed", lift=1.2)
    s.link("caddy", "data", "certs, keys")
    s.link("reload", "caddy", "admin API", style="dashed")
    s.legend("accent", "Caddy and the request path")
    s.legend("neutral", "supporting parts")
    s.legend("flow", "who connects to whom")
    return s

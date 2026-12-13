"""Cosign: keyless signing in CI and verification at the cluster, who dials whom."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "Keyless signing and verification as a site plan of four zones. In the CI zone, cosign "
        "sign makes a temporary key pair. 1: it gets an OIDC token from the CI provider. 2: it sends "
        "the token and public key to Fulcio, which returns a 10-minute certificate. 3: it records the "
        "signature and certificate in the Rekor transparency log. 4: it pushes a bundle, attached to "
        "the image digest, to the registry, and discards the private key. In the cluster zone, a "
        "verifier such as policy-controller pulls the bundle from the registry and checks it against "
        "the trust root it gets from the Sigstore TUF repository and against the identity it expects. "
        "The bundle carries the proofs, so verification needs no call to Fulcio or Rekor."))
    s.zone(5.6, 0, 9.4, 2.0, "Sigstore", label_at="right")
    s.zone(0.8, 4.5, 8.4, 2.0, "CI")
    s.zone(12.4, 4.5, 2.6, 3.0, "Cluster", label_at="right")
    s.zone(3.4, 9.0, 5.6, 2.0, "Registry")
    # public Sigstore services
    s.add("fulcio", 6.6, 0.5, "server", "Fulcio", style="neutral")
    s.add("rekor", 10.4, 1.0, "db", "Rekor", style="neutral", sub="transparency log")
    s.add("tuf", 13.9, 0.5, "node", "TUF repo", style="neutral", sub="trust root")
    # signer
    s.add("oidc", 1.8, 5.0, "node", "OIDC provider", style="neutral", sub="CI token")
    s.add("sign", 6.6, 5.0, "server", "cosign sign", sub="temp key")
    # verifier
    s.add("verify", 13.5, 6.2, "server", "verifier", sub="policy-controller")
    # registry
    s.add("reg", 4.6, 9.5, "db", "registry", style="neutral", sub="image + bundle")
    # who dials whom
    s.link("sign", "oidc", "1 token", style="flow_acc", lift=0.4)
    s.link("sign", "fulcio", "2 cert", style="flow_acc", lift=0.9)
    s.link("sign", "rekor", "3 log", style="flow_acc")
    s.link("sign", "reg", "4 push", style="flow_acc")
    s.link("verify", "reg", "pull")
    s.link("verify", "tuf", lift=0.6)
    s.legend("accent", "where signing and verifying run")
    s.legend("flow_acc", "signing, in order")
    s.legend("flow", "verifying")
    return s

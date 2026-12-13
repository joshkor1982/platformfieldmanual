"""Cosign: keyless signing in CI and verification at the cluster, who dials whom."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Keyless signing and verification in five lanes: the CI provider, the CI job, the "
        "registry, the cluster and Sigstore. In the CI job, cosign sign makes a temporary key "
        "pair. 1: it gets an OIDC token from the CI provider. 2: it sends the token and public key "
        "to Fulcio, which returns a 10-minute certificate. 3: it records the signature and "
        "certificate in the Rekor transparency log. 4: it pushes a bundle, attached to the image "
        "digest, to the registry, and discards the private key. In the cluster, a verifier such "
        "as policy-controller pulls the bundle from the registry and checks it against the trust "
        "root it gets from the Sigstore TUF repository and against the identity it expects. The "
        "bundle carries the proofs, so verification needs no call to Fulcio or Rekor."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "CI provider")
    f.lane(1, "CI job")
    f.lane(2, "Registry")
    f.lane(3, "Cluster")
    f.lane(4, "Sigstore")
    # signer and the identity that vouches for it
    f.card("oidc", 1, 0, "OIDC issuer", "workflow token", w=0.6)
    f.card("sign", 1, 1, "cosign sign", "temp key pair", style="accent", w=0.6)
    # where the bundle waits, and who checks it
    f.card("reg", 0, 2, "registry", "image + bundle", w=0.6)
    f.card("verify", 0, 3, "verifier", "policy-controller", style="accent", w=0.6)
    # public Sigstore services
    f.card("tuf", 0, 4, "TUF repo", "trust root", w=0.6)
    f.card("fulcio", 1, 4, "Fulcio", "10-minute cert", w=0.6)
    f.card("rekor", 2, 4, "Rekor", "transparency log", w=0.6)
    # signing, in order
    f.arrow("sign", "oidc", "1 token", style="flow_acc")
    f.arrow("sign", "fulcio", "2 cert", style="flow_acc")
    f.arrow("sign", "rekor", "3 log", style="flow_acc", route="h")
    f.arrow("sign", "reg", "4 push", style="flow_acc", route="h")
    # verifying
    f.arrow("verify", "reg", "pull")
    f.arrow("verify", "tuf", "fetch")
    f.legend("accent", "where signing and verifying run")
    f.legend("flow_acc", "signing, in order")
    f.legend("flow", "verifying")
    return f

"""cert-manager: the chain of resources one issuance walks, from Certificate to Secret."""
from pfmfig import Flow

ALT = (
    "How cert-manager issues one certificate. You apply a Certificate and an Issuer or ClusterIssuer. "
    "1: the controller creates a CertificateRequest from the Certificate. 2: the CertificateRequest is "
    "signed through the issuer it names: a private CA, an ACME server such as Let's Encrypt, or Vault. "
    "For ACME only, the request also creates an Order, and the Order creates one Challenge per name, "
    "which the ACME server checks before it signs. 3: the controller writes the private key and the "
    "signed certificate into a Secret with the keys tls.crt, tls.key and ca.crt. 4: an Ingress, Gateway "
    "or pod mounts that Secret. At two-thirds of the lifetime the controller repeats the chain. "
    "A stuck certificate is traced in the same order, stopping at the first resource that reports a problem.")


def build():
    f = Flow(760, alt=ALT, cell_w=194, cell_h=104, top=34)
    f.lane(0, "You apply")
    f.lane(1, "cert-manager")
    f.lane(2, "ACME only")
    f.card("cert", 0, 0, "Certificate", "names, issuer, secret", style="accent", w=0.8)
    f.card("issuer", 1, 0, "Issuer", "CA, ACME, Vault", w=0.8)
    f.card("app", 2, 0, "Ingress or pod", "mounts the Secret", w=0.8)
    f.card("cr", 1, 1, "CertificateRequest", "one signing request", style="accent", w=0.8)
    f.card("secret", 2, 1, "Secret", "key and signed cert", style="accent", w=0.8)
    f.card("order", 1, 2, "Order", "one ACME request", style="ghost", w=0.8)
    f.card("chal", 2, 2, "Challenge", "one per DNS name", style="ghost", w=0.8)
    f.arrow("cert", "cr", "1", style="flow_acc", route="v")
    f.arrow("cr", "issuer", "2 sign", style="flow_acc")
    f.arrow("cr", "secret", "3", style="flow_acc")
    f.arrow("secret", "app", "4")
    f.arrow("cr", "order", "", style="dashed")
    f.arrow("order", "chal", "", style="dashed")
    f.note(0.02, 1.56, "renews at 2/3")
    f.note(0.02, 1.74, "of the lifetime")
    f.legend("accent", "the issuance chain, traced in this order")
    f.legend("ghost", "ACME issuers only")
    f.legend("flow", "creates or uses, in order")
    return f

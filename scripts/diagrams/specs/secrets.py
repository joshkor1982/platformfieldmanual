"""Secrets: the three delivery patterns, and where the readable value ends up in each."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The three ways a secret reaches a Pod on Kubernetes. Encrypt in git: git holds only "
        "ciphertext, a SealedSecret or a SOPS file; GitOps applies it and a controller (Sealed "
        "Secrets or Flux with SOPS) decrypts it into a Kubernetes Secret, so the plaintext sits in "
        "etcd. Pull from a store: the value lives in a store such as OpenBao or a cloud secrets "
        "manager; External Secrets Operator reads it on a refresh interval and writes a Kubernetes "
        "Secret, so the plaintext sits in the store and in etcd. Inject at runtime: the Secrets "
        "Store CSI Driver or a Vault or OpenBao agent fetches the value when the Pod starts and "
        "writes it as files on a memory-backed volume inside the Pod, so it never reaches etcd "
        "unless syncing is turned on."),
        cell_w=240, cell_h=112, left=28, top=34)
    f.lane(0, "Encrypt in git")
    f.lane(1, "Pull from store")
    f.lane(2, "Inject at runtime")

    f.card("git", 0, 0.3, "Git repository", "ciphertext only", w=0.74, h=0.54)
    f.card("dec", 1, 0.3, "Controller", "Sealed Secrets, SOPS", w=0.74, h=0.54)
    f.card("s1", 2, 0.3, "Kubernetes Secret", "plaintext in etcd", style="accent", w=0.74, h=0.54)

    f.card("st2", 0, 1.3, "Store", "OpenBao or cloud", w=0.74, h=0.54)
    f.card("eso", 1, 1.3, "ESO", "refreshInterval", w=0.74, h=0.54)
    f.card("s2", 2, 1.3, "Kubernetes Secret", "plaintext in etcd", style="accent", w=0.74, h=0.54)

    f.card("st3", 0, 2.3, "Store", "OpenBao or cloud", w=0.74, h=0.54)
    f.card("csi", 1, 2.3, "CSI driver or agent", "at Pod start", w=0.74, h=0.54)
    f.card("vol", 2, 2.3, "Memory volume", "in the Pod, not etcd", style="accent", w=0.74, h=0.54)

    f.arrow("git", "dec", "apply")
    f.arrow("dec", "s1", "decrypt", style="flow_acc")
    f.arrow("st2", "eso", "read")
    f.arrow("eso", "s2", "write", style="flow_acc")
    f.arrow("st3", "csi", "fetch")
    f.arrow("csi", "vol", "mount", style="flow_acc")

    f.legend("accent", "where the readable value lands in the cluster")
    f.legend("flow", "the value moving toward the Pod")
    return f

"""Pepr: the two paths a module sits on, admission before storage and watch after it."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "A deployed Pepr module as a site plan in three strips. You send a write, such as kubectl "
        "apply, to the API server. On the admission path, before the object is stored, the API server "
        "calls the module's admission Deployment, two replicas in the pepr-system namespace, over "
        "HTTPS on port 3000 at /mutate and /validate. The Mutate and Validate actions answer with a "
        "patch or an allow or deny verdict, and only then does the API server store the object in "
        "etcd. On the watch path, the module's separate watcher Deployment, one active instance, "
        "opens a watch on the API server, receives events after objects are stored, and runs Watch, "
        "Reconcile and Finalize actions, writing any changes back through the API server. A slow "
        "admission webhook delays every matching write; a stalled watcher only stops reacting."))
    s.zone(6.5, 0.2, 3.2, 1.8, "You", label_at="right")
    s.zone(0, 3.0, 9.6, 3.4, "Control plane")
    s.zone(0, 7.6, 9.6, 2.8, "pepr-system")
    # you
    s.add("you", 7.85, 0.85, "person", "you", style="neutral", sub="kubectl")
    # control plane
    s.add("api", 6.5, 4.6, "server", "API server", style="neutral", sub=":6443")
    s.add("etcd", 0.8, 3.3, "db", "etcd", style="neutral")
    # the module's two Deployments, one image
    s.add("adm", 2.0, 7.9, "stack", "admission", sub="2 replicas, :3000")
    s.add("watch", 6.5, 9.0, "node", "watcher", sub="1 active")
    # who dials whom
    s.link("you", "api", "1 write", style="flow_acc")
    s.link("api", "adm", "2 /mutate, /validate", style="flow_acc")
    s.link("api", "etcd", "3 store", style="flow_acc")
    s.link("watch", "api", lift=1.0)
    s.note(5.8, 7.35, "watch", anchor="end")
    s.legend("accent", "the Pepr module")
    s.legend("flow_acc", "a write, in order: admission, then storage")
    s.legend("flow", "after storage, off the write path")
    return s

"""Pepr: the two paths a module sits on, admission before storage and watch after it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "A deployed Pepr module in three lanes: you, the control plane, and the pepr-system "
        "namespace. 1: you send a write, such as kubectl apply, to the API server on port 6443. "
        "2: before the object is stored, the API server calls the module's admission Deployment, "
        "two replicas, over HTTPS on port 3000 at /mutate and /validate, and the Mutate and "
        "Validate actions answer with a patch or an allow or deny verdict. 3: only then does the "
        "API server store the object in etcd. Off the write path, the module's separate watcher "
        "Deployment, one active instance, opens a watch on the API server, receives events after "
        "objects are stored, and runs Watch, Reconcile and Finalize actions. A slow admission "
        "webhook delays every matching write; a stalled watcher only stops reacting."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "You")
    f.lane(1, "Control plane")
    f.lane(2, "pepr-system")
    f.card("you", 1, 0, "you", "kubectl apply", w=0.66)
    f.card("etcd", 0, 1, "etcd", "stored objects", w=0.66)
    f.card("api", 1, 1, "API server", ":6443", w=0.66)
    # the module's two Deployments, one image
    f.card("adm", 1, 2, "admission", "2 replicas, :3000", style="accent", w=0.66)
    f.card("watch", 2, 2, "watcher", "1 active", style="accent", w=0.66)
    # a write, in order: admission, then storage
    f.arrow("you", "api", "1 write", style="flow_acc")
    f.arrow("api", "adm", "2 /mutate, /validate", style="flow_acc")
    f.arrow("api", "etcd", "3 store", style="flow_acc")
    # the watcher dials the API server itself, after storage
    f.arrow("watch", "api", "watch", route="v")
    f.legend("accent", "the Pepr module")
    f.legend("flow_acc", "a write, in order")
    f.legend("flow", "after storage, off the write path")
    return f

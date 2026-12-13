"""Podman: what happens when a container starts, with no daemon in the path."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How rootless Podman starts one container, with no daemon. 1: you type podman run, or at "
        "boot systemd starts a service that Quadlet generated from a .container file, and that "
        "service runs podman. podman runs as your user. It pulls the image from a registry if it "
        "is missing and keeps the layers in your own storage under ~/.local/share/containers. "
        "2: podman starts one conmon process for the container and then exits. 3: conmon calls "
        "the OCI runtime, crun, which 4: creates the container in your user namespace, where "
        "root inside the container is your own UID on the host. conmon stays running to watch "
        "the container and collect its exit code."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Inputs")
    f.lane(1, "Podman")
    f.lane(2, "Per container")
    f.lane(3, "User namespace")
    # who starts a container: you by hand, or systemd at boot; where images come from
    f.card("reg", 0, 0, "Registry", "quay.io, docker.io", w=0.74)
    f.card("you", 1, 0, "You", "podman run", w=0.74)
    f.card("sysd", 2, 0, "systemd", "Quadlet unit, at boot", w=0.74)
    # podman itself and the state it keeps
    f.card("store", 0, 1, "Image store", "~/.local/share", w=0.74)
    f.card("podman", 1, 1, "podman", "runs as you, exits", style="accent", w=0.74)
    # what each running container gets
    f.card("crun", 0, 2, "crun", "OCI runtime", w=0.74)
    f.card("conmon", 1, 2, "conmon", "one per container", style="accent", w=0.74)
    # the container itself
    f.card("app", 0, 3, "Container", "root = your UID", style="accent", w=0.74)
    # the order a container starts in
    f.arrow("you", "podman", "1 run", style="flow_acc")
    f.arrow("sysd", "podman", "runs", route="v")
    f.arrow("podman", "store", "pull")
    f.arrow("reg", "store", "layers")
    f.arrow("podman", "conmon", "2 start", style="flow_acc")
    f.arrow("conmon", "crun", "3 calls", style="flow_acc")
    f.arrow("crun", "app", "4 create", style="flow_acc")
    f.arrow("conmon", "app", "watches", style="dashed", route="v")
    f.note(1.9, 2.3, "conmon stays running;")
    f.note(1.9, 2.48, "podman has exited")
    f.legend("accent", "the processes and the container")
    f.legend("neutral", "what they use")
    f.legend("flow_acc", "a container start, in order")
    return f

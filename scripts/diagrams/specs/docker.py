"""Docker: what happens on one host when you type docker run."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "What happens on one Linux host when you type docker run nginx:1.27, in three lanes: the "
        "inputs, the Docker Engine, and what lands on the host. 1, the docker CLI sends the request "
        "to the Docker daemon, dockerd, over the socket /var/run/docker.sock. 2, dockerd asks "
        "containerd to pull the image if it is missing and to create the container; containerd "
        "pulls the image layers from the registry into the image store. 3, containerd hands the "
        "container to runc, the OCI runtime. 4, runc asks the kernel for namespaces and cgroups and "
        "starts the process. The container runs on the read-only image layers plus one thin "
        "writable layer that is deleted with the container. Data that must survive goes in a "
        "volume, which the container mounts."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Inputs")
    f.lane(1, "Docker Engine")
    f.lane(2, "On the host", rows=2)
    # inputs: your command and the image source
    f.card("cli", 0, 0, "docker CLI", "docker run nginx:1.27", w=0.6)
    f.card("reg", 1, 0, "registry", "docker.io", w=0.6)
    # the engine, in the order docker run passes the work along
    f.card("dockerd", 0, 1, "dockerd", "docker.sock", style="accent", w=0.6)
    f.card("ctrd", 1, 1, "containerd", "pull, create", style="accent", w=0.6)
    f.card("runc", 2, 1, "runc", "OCI runtime", style="accent", w=0.6)
    # what lands on the host
    f.card("store", 1, 2, "image store", "read-only layers", w=0.6)
    f.card("app", 2, 2, "container", "+ writable layer", style="accent", w=0.6)
    f.card("vol", 2, 3, "volume", "survives rm", w=0.6)
    # numbered steps of docker run, then the side trips
    f.arrow("cli", "dockerd", "1 socket", style="flow_acc")
    f.arrow("dockerd", "ctrd", "2 run", style="flow_acc")
    f.arrow("ctrd", "runc", "3 create", style="flow_acc")
    f.arrow("runc", "app", "4 start", style="flow_acc")
    f.arrow("ctrd", "reg", "pull")
    f.arrow("ctrd", "store", "layers")
    f.arrow("app", "vol", "mount", style="dashed")
    f.legend("accent", "the docker run path")
    f.legend("flow_acc", "steps, in order")
    f.legend("flow", "supporting calls")
    return f

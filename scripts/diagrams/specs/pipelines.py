"""CI/CD Pipelines: what one push sets in motion, from trigger to a GitOps deploy."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One push through a CI/CD pipeline. 1: a git push to the repository triggers a run. "
        "2: the build job, on its own runner, compiles the program and uploads the binary to the "
        "artifact store. 3: the test job, on a separate runner, downloads that same binary and "
        "runs the tests. 4: if the tests pass on the default branch, the release job runs. "
        "5: it builds a container image and pushes it to the registry, and 6: it writes the "
        "image digest into the deployment manifest in Git. 7: a GitOps controller in the cluster "
        "pulls the manifest from Git and 8: applies it, so the workloads run the new image. "
        "The pipeline never connects to the cluster."),
        cell_w=200, cell_h=108, top=34)
    f.lane(0, "Stores")
    f.lane(1, "Runners")
    f.lane(2, "Git repo")
    f.lane(3, "Cluster")
    # results that outlive a job
    f.card("art", 0.5, 0, "Artifact store", "the binary", w=0.62)
    f.card("reg", 2, 0, "Registry", "image@sha256:...", w=0.72)
    # jobs, each on a fresh runner
    f.card("build", 0, 1, "build job", "compile, upload", style="accent", w=0.72)
    f.card("test", 1, 1, "test job", "download, test", style="accent", w=0.72)
    f.card("rel", 2, 1, "release job", "default branch", style="accent", w=0.72)
    # Git holds the trigger and the desired state
    f.card("push", 0, 2, "git push", "branch or PR", w=0.72)
    f.card("man", 2, 2, "Deploy manifest", "image digest", w=0.72)
    # the cluster pulls; CI never reaches in
    f.card("app", 0, 3, "Workloads", "new image", w=0.72)
    f.card("ctl", 1, 3, "GitOps controller", "watches Git", w=0.72)
    f.arrow("push", "build", "1 trigger", style="flow_acc")
    f.arrow("build", "art", "2 upload", style="flow_acc", route="v")
    f.arrow("art", "test", "3 download", style="flow_acc", route="h")
    f.arrow("test", "rel", "4 pass", style="flow_acc")
    f.arrow("rel", "reg", "5 push", style="flow_acc")
    f.arrow("rel", "man", "6 digest", style="flow_acc")
    f.arrow("ctl", "man", "7 pull")
    f.arrow("ctl", "app", "8 apply")
    f.legend("accent", "a job on its own runner")
    f.legend("flow_acc", "the pipeline, in order")
    f.legend("flow", "the cluster pulls")
    return f

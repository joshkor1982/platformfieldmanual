"""Golden Path to Production: CI writes the digest into Git, and each cluster pulls it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The golden path in three lanes. In GitHub, the golden-path.yml template builds the image "
        "once, 1: pushes it to ghcr.io and signs it, and 2: commits its digest into the envs/dev "
        "overlay of the hello-deploy environment repository. 3: Argo CD in the dev cluster pulls "
        "envs/dev and deploys it. The promote.yml workflow, which waits for approval before prod, 4: copies the same "
        "digest into envs/staging and 5: into envs/prod, where Argo CD in the staging and "
        "production clusters pulls it. Each cluster pulls the image itself from ghcr.io by digest. "
        "CI only writes to the registry and to Git, so it never holds cluster credentials, and "
        "every deploy and promotion is a Git commit."),
        cell_w=186, cell_h=112, top=34)
    f.lane(0, "GitHub")
    f.lane(1, "hello-deploy")
    f.lane(2, "Clusters")
    # GitHub: the template, the registry, the promotion workflow
    f.card("tpl", 0, 0, "golden-path.yml", "build, test, scan", style="accent", w=0.86)
    f.card("reg", 1, 0, "ghcr.io", "push, sign", w=0.86)
    f.card("pro", 2, 0, "promote.yml", "copies digest: 4, 5", w=0.86)
    # the environment repository: one overlay per environment, one digest
    f.card("edev", 0, 1, "envs/dev", "@sha256:017b...", style="accent", w=0.86)
    f.card("estg", 1, 1, "envs/staging", "@sha256:017b...", style="accent", w=0.86)
    f.card("eprd", 2, 1, "envs/prod", "@sha256:017b...", style="accent", w=0.86)
    # one Argo CD per cluster
    f.card("cdev", 0, 2, "dev cluster", "Argo CD", w=0.86)
    f.card("cstg", 1, 2, "staging cluster", "Argo CD", w=0.86)
    f.card("cprd", 2, 2, "prod cluster", "Argo CD", w=0.86)
    # CI writes, in order
    f.arrow("tpl", "reg", "1", style="flow_acc")
    f.arrow("tpl", "edev", "2 commit", style="flow_acc")
    f.arrow("edev", "estg", "4", style="flow_acc")
    f.arrow("estg", "eprd", "5", style="flow_acc")
    # clusters dial out to Git
    f.arrow("cdev", "edev", "3 pull")
    f.arrow("cstg", "estg", "pull")
    f.arrow("cprd", "eprd", "pull")
    f.note(1.43, 0.84, "CI holds no cluster credentials", anchor="middle")
    f.note(1.43, 2.8, "each cluster pulls the image from ghcr.io by digest", anchor="middle")
    f.legend("accent", "one digest, recorded in Git")
    f.legend("flow_acc", "CI writes, in order")
    f.legend("flow", "cluster pulls")
    return f

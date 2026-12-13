"""Managing an Open Source Repository: the chain of proof from a stranger's commit to a user's verified download."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The chain of proof from an outside contribution to a verified download, in four lanes. "
        "1: a contributor writes a commit that is both signed (identity) and signed off under the DCO "
        "(consent to the license) and opens a pull request from a fork. 2: the repository ruleset on main "
        "holds the pull request until CI and the DCO check pass and a code owner approves. 3: only then "
        "does it merge into main, which accepts signed commits only and blocks force pushes. 4: a "
        "maintainer cuts a signed tag from main. 5: the release job, the only job with id-token: write, "
        "builds from the tag and 6: signs one SHA256SUMS manifest keyless through Sigstore, then "
        "publishes the release. 7: a user verifies the manifest signature against the workflow identity "
        "with cosign verify-blob, and 8: checks each downloaded file against the manifest with "
        "sha256sum --check."),
        cell_w=190, cell_h=104, top=34)
    f.lane(0, "Contributor")
    f.lane(1, "Main rules")
    f.lane(2, "Release")
    f.lane(3, "User")
    # contributor: identity plus license consent, then untrusted input
    f.card("commit", 0, 0, "Commit", "git commit -S -s", style="accent", w=0.84)
    f.card("pr", 1, 0, "Fork pull request", "untrusted input", w=0.84)
    # the ruleset on main
    f.card("gate", 1, 1, "Ruleset gate", "CI, DCO, code owner", w=0.84)
    f.card("main", 2, 1, "main", "signed, no force push", w=0.84)
    # release: tag, job, signed manifest (right to left)
    f.card("tag", 2, 2, "Signed tag", "git tag -s v1.4.0", style="accent", w=0.84)
    f.card("job", 1, 2, "Release job", "id-token: write", w=0.84)
    f.card("sums", 0, 2, "SHA256SUMS", "+ sigstore bundle", style="accent", w=0.84)
    # user: verify the signature, then the files
    f.card("verify", 0, 3, "Verify signature", "cosign verify-blob", w=0.84)
    f.card("check", 1, 3, "Check files", "sha256sum --check", w=0.84)
    f.arrow("commit", "pr", "1", style="flow_acc")
    f.arrow("pr", "gate", "2", style="flow_acc")
    f.arrow("gate", "main", "3", style="flow_acc")
    f.arrow("main", "tag", "4", style="flow_acc")
    f.arrow("tag", "job", "5", style="flow_acc")
    f.arrow("job", "sums", "6", style="flow_acc")
    f.arrow("sums", "verify", "7", style="flow_acc")
    f.arrow("verify", "check", "8", style="flow_acc")
    f.note(2.42, 3.28, "trust the workflow identity,", anchor="middle")
    f.note(2.42, 3.46, "not a file you were handed", anchor="middle")
    f.legend("accent", "a signature anyone can check")
    f.legend("flow_acc", "the path a change takes, in order")
    return f

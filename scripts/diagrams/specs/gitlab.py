"""GitLab: how a push becomes jobs that a runner pulls and runs."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "GitLab CI/CD in three lanes: you, the GitLab server and a runner host. You push commits "
        "over HTTPS or SSH to the GitLab server. The server reads .gitlab-ci.yml, creates a "
        "pipeline and keeps its state in PostgreSQL, uses Redis for caching and background work, "
        "and keeps artifacts in object storage. On a separate runner host, GitLab Runner dials "
        "the server over HTTPS to ask for jobs whose tags it matches; the server never connects "
        "to the runner. The runner starts each job in a fresh container through its Docker "
        "executor, then sends the job log and any artifacts back to the server. The next job "
        "gets a new container."),
        cell_w=190, cell_h=100, top=34, left=190)
    f.lane(0, "You")
    f.lane(1, "GitLab server")
    f.lane(2, "Runner host")
    # you
    f.card("you", 1, 0, "you", "HTTPS or SSH", w=0.6)
    # server and what it keeps
    f.card("db", 0, 1, "databases", "PostgreSQL, Redis", w=0.6)
    f.card("gl", 1, 1, "GitLab", ".gitlab-ci.yml", style="accent", w=0.6)
    f.card("obj", 2, 1, "object storage", "artifacts", w=0.6)
    # runner host
    f.card("job2", 0, 2, "job", "next container", style="ghost", w=0.6)
    f.card("runner", 1, 2, "GitLab Runner", "tags: docker", style="accent", w=0.6)
    f.card("job1", 2, 2, "job", "container", w=0.6)
    # who dials whom
    f.arrow("you", "gl", "push", style="flow_acc")
    f.arrow("runner", "gl", "polls over HTTPS", style="flow_acc")
    f.arrow("gl", "db", "state")
    f.arrow("gl", "obj", "store")
    f.arrow("runner", "job1", "starts")
    f.arrow("runner", "job2", "next", style="dashed")
    f.legend("accent", "the pipeline path")
    f.legend("ghost", "a later job")
    f.legend("flow", "who connects to whom")
    return f

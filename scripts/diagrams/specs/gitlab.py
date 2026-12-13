"""GitLab: how a push becomes jobs that a runner pulls and runs."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "GitLab CI/CD as a site plan in three strips. You push commits over HTTPS or SSH to the "
        "GitLab server. The server reads .gitlab-ci.yml, creates a pipeline and keeps its state in "
        "PostgreSQL, uses Redis for caching and background work, and keeps artifacts in object "
        "storage. On a "
        "separate runner host, GitLab Runner dials the server over HTTPS to ask for jobs whose tags "
        "it matches; the server never connects to the runner. The runner starts each job in a fresh "
        "container through its Docker executor, then sends the job log and any artifacts back to "
        "the server."))
    s.zone(3.0, 0.0, 3.2, 1.6, "You", label_at="right")
    s.zone(0, 3.0, 12.0, 3.0, "GitLab server")
    s.zone(0, 7.6, 12.0, 2.4, "Runner host")
    # you
    s.add("you", 3.9, 0.3, "person", "you", style="neutral", sub="git push")
    # server
    s.add("gl", 4.4, 4.0, "server", "GitLab", sub=".gitlab-ci.yml")
    s.add("pg", -0.4, 3.4, "db", "PostgreSQL", style="neutral", sub="pipelines, jobs")
    s.add("redis", 8.4, 3.0, "db", "Redis", style="neutral", sub="cache, Sidekiq")
    s.add("obj", 10.4, 5.9, "disk", "object\nstorage", style="neutral", sub="artifacts")
    # runner host
    s.add("runner", 2.6, 8.3, "server", "GitLab Runner", sub="tags: docker")
    s.add("job1", 6.6, 7.9, "pod", "job", style="neutral", sub="container")
    s.add("job2", 9.4, 7.9, "pod", "job", style="ghost", sub="next job")
    # who dials whom
    s.link("you", "gl", style="flow_acc")
    s.link("gl", "pg")
    s.link("gl", "redis")
    s.link("gl", "obj")
    s.link("runner", "gl", "polls for jobs", style="flow_acc")
    s.link("runner", "job1", "starts")
    s.legend("accent", "the pipeline path")
    s.legend("neutral", "supporting parts")
    s.legend("flow", "who connects to whom")
    return s

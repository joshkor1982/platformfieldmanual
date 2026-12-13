"""Shell and Coreutils: how a pipeline wires stdout to stdin and leaves stderr on the terminal."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The pipeline cut -d: -f7 /etc/passwd | sort | uniq -c | sort -rn. cut reads the file "
        "named as its argument and writes the login-shell field of each line to its stdout. "
        "Each pipe connects one stage's stdout to the next stage's stdin: cut feeds sort, sort "
        "feeds uniq -c, and uniq -c feeds sort -rn. Only the last stage's stdout reaches the "
        "terminal, as the counted shells, most common first. Each stage's stderr does not enter "
        "the pipe; it goes straight to the terminal. All four stages run at the same time, and "
        "$? holds the exit status of the last stage, sort -rn."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "File")
    f.lane(1, "Pipeline", rows=2)
    f.lane(3, "Terminal")
    f.card("file", 0, 0, "/etc/passwd", "one account a line", w=0.78)
    f.card("cut", 0, 1, "cut", "-d: -f7", style="accent", w=0.78)
    f.card("sort", 1, 1, "sort", "groups same lines", style="accent", w=0.78)
    f.card("uniq", 2, 1, "uniq -c", "counts each run", style="accent", w=0.78)
    f.card("sortn", 2, 2, "sort -rn", "most common first", style="accent", w=0.78)
    f.card("err", 0, 3, "Terminal", "stderr, fd 2", w=0.78)
    f.card("out", 2, 3, "Terminal", "stdout, fd 1", w=0.78)
    f.arrow("file", "cut", "reads", style="flow_acc")
    f.arrow("cut", "sort", "pipe", style="flow_acc")
    f.arrow("sort", "uniq", "pipe", style="flow_acc")
    f.arrow("uniq", "sortn", "pipe", style="flow_acc")
    f.arrow("sortn", "out", "stdout", style="flow_acc")
    f.arrow("cut", "err", "stderr")
    f.arrow("sort", "err", "stderr", route="v")
    f.note(1.0, 0.28, "all four stages run at once")
    f.note(1.0, 0.5, "$? is the status of sort -rn")
    f.legend("accent", "a stage")
    f.legend("flow_acc", "stdout into the next stdin")
    f.legend("flow", "stderr skips the pipe")
    return f

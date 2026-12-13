"""Go: how the runtime scheduler runs goroutines (G) on OS threads (M) through logical processors (P)."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The Go scheduler in a container with a 2 CPU limit, so GOMAXPROCS is 2 and there are two "
        "logical processors, P0 and P1. Each P takes ready goroutines from its run queue and runs "
        "one at a time on an operating system thread: P0 runs G1 on thread M0 and P1 runs G2 on "
        "thread M1. 1: G2 blocks on a network read, so the scheduler parks it in the netpoller, "
        "which waits on many connections at once with epoll. 2: P1 takes the next goroutine from "
        "its run queue and keeps the thread busy. 3: when data arrives, the netpoller puts G2 back "
        "on a run queue. A parked goroutine costs a small stack, not a thread."),
        cell_w=180, cell_h=100, top=34)
    f.lane(0, "G: goroutines")
    f.lane(1, "P: GOMAXPROCS=2")
    f.lane(2, "M: OS threads")
    # goroutines waiting to run, and the parked one
    f.card("q0", 0, 0, "Run queue", "G4 G5 ready", w=0.78)
    f.card("q1", 1, 0, "Run queue", "G6 G7 ready", w=0.78)
    f.card("np", 2, 0, "Netpoller", "G2 parked, epoll", w=0.84)
    # logical processors: at most GOMAXPROCS goroutines run Go code at once
    f.card("p0", 0, 1, "P0", "running G1", style="accent", w=0.78)
    f.card("p1", 1, 1, "P1", "running G2", style="accent", w=0.78)
    # OS threads
    f.card("m0", 0, 2, "M0", "OS thread", w=0.78)
    f.card("m1", 1, 2, "M1", "OS thread", w=0.78)
    f.arrow("q0", "p0", "next")
    f.arrow("q1", "p1", "2", style="flow_acc")
    f.arrow("p1", "np", "1", style="flow_acc")
    f.arrow("np", "q1", "3")
    f.arrow("p0", "m0", "runs on")
    f.arrow("p1", "m1", "runs on")
    f.note(1.97, 2.02, "1 G2 blocks on a read, parks")
    f.note(1.97, 2.22, "2 P1 runs the next goroutine")
    f.note(1.97, 2.42, "3 data arrives, G2 is ready")
    f.note(1.97, 2.68, "count of P = CPU limit")
    f.legend("accent", "a P runs one goroutine at a time")
    f.legend("flow", "how a goroutine moves")
    return f

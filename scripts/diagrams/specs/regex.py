"""Regex: the two engine families. A backtracking engine retries saved choices; an automata engine reads the input once."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How the two regex engine families run the same pattern, (a+)+$, against a run of a "
        "characters followed by !. A backtracking engine (PCRE2, Python, JavaScript, Java) "
        "tries one branch and saves the other choices; when the branch fails it backs up to the "
        "last saved choice and tries again. That retry loop is what gives it backreferences and "
        "lookarounds, and it is also why the time has no upper bound: this pattern has 2^(n-1) "
        "ways to split n characters, so every added character doubles the work. An automata "
        "engine (RE2, Go regexp, Rust regex, ripgrep) compiles the pattern once into a state "
        "machine and reads the input a single time, tracking every possible match state at once. "
        "It never retries, so time grows in step with input length, and it has no backreferences "
        "and no lookarounds."),
        cell_w=192, cell_h=100, top=52)
    f.note(1.5, -0.3, "same pattern (a+)+$ against aaaa...a!", anchor="middle")
    f.lane(0, "Backtracking", rows=2)
    f.lane(2, "Automata")
    f.card("try", 0, 0, "Try one branch", "saves other choices", w=0.78)
    f.card("fail", 1, 0, "Branch fails", "! sits before $", w=0.78)
    f.card("back", 0, 1, "Back up", "next saved choice", style="accent", w=0.78)
    f.card("slow", 2, 0, "Time unbounded", "2^(n-1) tries", style="bad", w=0.78)
    f.card("feat", 2, 1, "\\1 and lookarounds", "need the retry", w=0.78)
    f.card("dfa", 0, 2, "Compile once", "to a state machine", w=0.78)
    f.card("scan", 1, 2, "Read input once", "all states at once", style="accent", w=0.78)
    f.card("lin", 2, 2, "Linear time", "no \\1, no lookaround", w=0.78)
    f.arrow("try", "fail", style="flow_acc")
    f.arrow("fail", "back", "retry", style="flow_acc", route="v")
    f.arrow("back", "try", style="flow_acc")
    f.arrow("fail", "slow")
    f.arrow("dfa", "scan")
    f.arrow("scan", "lin")
    f.legend("accent", "where the families differ")
    f.legend("flow_acc", "the retry loop")
    f.legend("bad", "risk on hostile input")
    return f

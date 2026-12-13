"""Perl: the loop that the one-liner flags -n, -p, -l and -a wrap around your -e code."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "What perl -lane or perl -lpe does with your program. A BEGIN block runs once before any "
        "input. Then, for every input line: Perl reads the line into $_, the -l flag strips the "
        "newline, the -a flag splits the line into the array @F, and your -e code runs. With -p, "
        "Perl then prints $_; with -n it prints nothing unless your code does. Perl then reads the "
        "next line. When there is no more input, the END block runs once, which is where totals "
        "and summaries print."),
        cell_w=192, cell_h=100, top=34)
    f.lane(0, "Before input")
    f.lane(1, "Each line", rows=2)
    f.lane(3, "After input")
    f.card("begin", 0, 0, "BEGIN { } block", "headers, start values")
    f.card("read", 0, 1, "Read line into $_", "-n or -p loop", style="accent")
    f.card("chomp", 1, 1, "-l strips newline", "print adds it back", style="ghost")
    f.card("split", 2, 1, "-a splits fields", "into @F, from $F[0]", style="ghost")
    f.card("code", 2, 2, "Your -e code", "sees $_ and @F", style="accent")
    f.card("print", 1, 2, "-p prints $_", "-n prints nothing", style="ghost")
    f.card("end", 1, 3, "END { } block", "totals, summaries")
    f.arrow("begin", "read", "start")
    f.arrow("read", "chomp", style="flow_acc")
    f.arrow("chomp", "split", style="flow_acc")
    f.arrow("split", "code", style="flow_acc")
    f.arrow("code", "print", style="flow_acc")
    f.arrow("print", "read", "next line", style="flow_acc", route="h")
    f.arrow("print", "end", "no more input", style="dashed")
    f.legend("accent", "always runs in a -n or -p loop")
    f.legend("ghost", "only with that flag")
    f.legend("flow_acc", "the per-line loop")
    return f

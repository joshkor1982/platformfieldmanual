"""Bash: expansion happens before the command runs."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How Bash turns the script line rm -r $dir into arguments, where dir holds the text my files. "
        "1: Bash substitutes the variable, giving rm -r my files. 2: because $dir was not quoted, "
        "Bash splits the result into words on the characters in IFS. 3: it matches any wildcard "
        "in the words against file names. 4: only then does rm run, and it receives two path arguments, "
        "my and files, so it tries to delete two wrong paths. If the line quotes the variable "
        "as \"$dir\", Bash skips splitting and matching, and rm receives one path, my files."),
        cell_w=192, cell_h=100, top=34)
    f.lane(0, "Script line")
    f.lane(1, "Bash expands")
    f.lane(2, "Command runs")
    f.card("line", 0, 0, "rm -r $dir", 'dir="my files"', w=0.86)
    f.card("sub", 0, 1, "Substitute", "rm -r my files", style="accent", w=0.86)
    f.card("split", 1, 1, "Split on IFS", "-r | my | files", style="accent", w=0.86)
    f.card("glob", 2, 1, "Match globs", "* ? [ vs file names", style="accent", w=0.86)
    f.card("quoted", 0, 2, "rm gets 1 path", '"my files"', w=0.86)
    f.card("run", 2, 2, "rm gets 2 paths", "my, files", style="bad", w=0.86)
    f.arrow("line", "sub", "1", style="flow_acc")
    f.arrow("sub", "split", "2", style="flow_acc")
    f.arrow("split", "glob", "3", style="flow_acc")
    f.arrow("glob", "run", "4", style="flow_acc")
    f.arrow("sub", "quoted", '"$dir" skips 2 and 3', style="dashed")
    f.note(1.0, 0.42, "rm never sees $dir,")
    f.note(1.0, 0.6, "only what expansion made")
    f.legend("accent", "expansion steps")
    f.legend("flow_acc", "path of an unquoted $dir")
    f.legend("bad", "wrong arguments")
    return f

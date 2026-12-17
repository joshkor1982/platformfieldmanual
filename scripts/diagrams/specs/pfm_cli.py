"""PFM CLI: from a question in plain words to a command that has run."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "From a question to a result in pfm. "
        "1: you type what you need, such as restart a deployment, and pfm searches the manuals packed inside it, "
        "with no network. "
        "2: enter opens the best answer in its manual. There, c copies the command. "
        "3: r takes the command to a screen where you fill in the blanks and check the line. "
        "4: enter runs it in a shell on your computer, with your own tools and sign-ins. "
        "5: the output appears in your terminal, and enter returns you to the manual."),
        cell_w=160, cell_h=96, top=34)
    f.lane(0, "You")
    f.lane(1, "pfm")
    f.lane(2, "System")
    f.card("ask", 0, 0, "Question", "plain words")
    f.card("out", 3, 2, "Output", "your terminal")
    f.card("search", 0, 1, "Search", "offline")
    f.card("read", 1, 1, "Manual", "right section")
    f.card("check", 2, 1, "Check", "blanks, caution", style="accent")
    f.card("clip", 1, 2, "Clipboard", "to paste", style="ghost")
    f.card("shell", 2, 2, "Shell", "your tools", style="accent")
    f.arrow("ask", "search", "1")
    f.arrow("search", "read", "2")
    f.arrow("read", "check", "3")
    f.arrow("read", "clip", "copy", style="dashed")
    f.arrow("check", "shell", "4", style="flow_acc")
    f.arrow("shell", "out", "5", style="flow_acc")
    f.legend("accent", "nothing runs before you check it")
    f.legend("ghost", "copy it to use somewhere else")
    return f

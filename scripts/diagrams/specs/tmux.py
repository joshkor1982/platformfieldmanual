"""tmux: the server owns the shells, so a dropped link only takes the client with it."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "tmux over SSH in three lanes: the laptop, the SSH login, and the tmux server. 1: your "
        "terminal on the laptop connects over SSH to the SSH server on the remote host, port 22. "
        "2: the SSH server starts your login shell and the tmux client. 3: the client connects "
        "through a Unix socket under /tmp/tmux-UID to the tmux server. The tmux server owns the "
        "session, its windows and panes, and the shells and jobs running in them. When the link "
        "drops, the SSH connection and the tmux client end, but the tmux server and the session "
        "keep running. On the next login a new client attaches through the same socket and finds "
        "the session where you left it."),
        cell_w=195, cell_h=100, top=34)
    f.lane(0, "Laptop")
    f.lane(1, "SSH login")
    f.lane(2, "tmux server")
    f.card("term", 0, 0, "your terminal", "ssh", w=0.7)
    f.card("sshd", 0, 1, "sshd", ":22", w=0.7)
    f.card("client", 1, 1, "tmux client", w=0.7)
    f.card("server", 1, 2, "tmux server", "/tmp/tmux-UID", style="accent", w=0.7)
    f.card("sess", 2, 2, "session", "windows, panes, jobs", style="accent", w=0.7)
    f.arrow("term", "sshd", "1 SSH", style="bad")
    f.arrow("sshd", "client", "2 starts")
    f.arrow("client", "server", "3 Unix socket", style="flow_acc")
    f.arrow("server", "sess", "owns", style="flow_acc")
    f.note(1.0, 0.3, "laptop sleeps, the link drops:")
    f.note(1.0, 0.48, "sshd and the client end")
    f.legend("accent", "keeps running")
    f.legend("neutral", "ends with the link")
    f.legend("bad", "the link that drops")
    return f

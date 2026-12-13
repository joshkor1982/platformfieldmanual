"""tmux: the server owns the shells, so a dropped link only takes the client with it."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "tmux over SSH as a site plan in three strips. Your terminal on the laptop connects over "
        "SSH to the SSH server on the remote host, which starts your login shell and the tmux "
        "client. The client connects through a Unix socket under /tmp/tmux-UID to the tmux server. "
        "The tmux server owns the session, its windows and panes, and the shells and jobs running "
        "in them. When the link drops, the SSH connection and the tmux client end, but the tmux "
        "server and the session keep running. On the next login a new client attaches through "
        "the same socket and finds the session where you left it."))
    # three parallel strips: the laptop in front, the SSH login, and the tmux server at the back.
    # The path climbs one strip at a time, so each arrow leaves above its source label.
    s.zone(0, 6.4, 3.2, 1.8, "Laptop")
    s.zone(0, 3.2, 6.6, 2.2, "SSH login")
    s.zone(0, 0, 10.4, 2.2, "tmux server")
    # laptop
    s.add("term", 1.0, 6.95, "device", "your terminal", style="neutral", sub="ssh")
    # the login: ends when the link drops
    s.add("sshd", 0.85, 3.95, "small", "sshd", style="neutral", sub=":22")
    s.add("client", 4.6, 3.95, "small", "tmux client", style="neutral")
    # what tmux keeps
    s.add("server", 4.45, 0.6, "server", "tmux server")
    s.add("sess", 8.4, 0.5, "stack", "session", sub="windows, panes, jobs")
    # who dials whom
    s.link("term", "sshd", style="bad", lift=0.6)
    s.link("sshd", "client", lift=0.4)
    s.link("client", "server", style="flow_acc", lift=0.6)
    s.link("server", "sess", style="flow_acc", lift=0.6)
    s.note(4.48, 2.66, "Unix socket", z=0.6, anchor="end")
    s.note(6.81, 0.71, "owns", z=0.6, anchor="start")
    s.legend("accent", "keeps running")
    s.legend("neutral", "ends with the link")
    s.legend("bad", "the link that drops")
    return s

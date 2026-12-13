"""SSH: one connection, two key pairs, and where each half of each key lives."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "What happens when you run ssh deploy@db.example.org. 1: the ssh client on your machine "
        "opens TCP port 22 to sshd on the server, and both sides agree on algorithms. 2: the server "
        "proves its identity with its private host key from /etc/ssh, and the client checks that key "
        "against ~/.ssh/known_hosts on your machine. 3: you prove your identity by signing a "
        "challenge with your private key, ~/.ssh/id_ed25519, and the server checks the signature "
        "against ~/.ssh/authorized_keys in the account you log in to. 4: the encrypted session then "
        "carries your shell, commands, file copies and tunnels. Each key pair keeps its private half "
        "on one side and the copy that checks it on the other side."),
        cell_w=196, cell_h=104, top=34)
    f.lane(0, "Your machine")
    f.lane(1, "Server")
    f.lane(2, "Session")
    # your machine
    f.card("client", 0, 0, "ssh client", "ssh deploy@db", w=0.86)
    f.card("known", 1, 0, "known_hosts", "~/.ssh/known_hosts", style="accent", w=0.86)
    f.card("ukey", 2, 0, "Your private key", "~/.ssh/id_ed25519", style="accent", w=0.86)
    # server
    f.card("sshd", 0, 1, "sshd", "listens on TCP 22", w=0.86)
    f.card("hkey", 1, 1, "Private host key", "/etc/ssh/ssh_host_*_key", style="accent", w=0.86)
    f.card("auth", 2, 1, "authorized_keys", "~/.ssh/authorized_keys", style="accent", w=0.86)
    # session
    f.card("sess", 0, 2, "Encrypted session", "shell, files, tunnels", w=0.86)
    # steps
    f.arrow("client", "sshd", "1 connect")
    f.arrow("hkey", "known", "2 host proof", style="flow_acc")
    f.arrow("ukey", "auth", "3 signature", style="flow_acc")
    f.arrow("sshd", "sess", "4")
    f.note(1.0, 2.28, "host key: proves the server to you")
    f.note(1.0, 2.48, "user key: proves you to the server")
    f.legend("accent", "key halves and the files that check them")
    f.legend("flow", "a step, in order")
    return f

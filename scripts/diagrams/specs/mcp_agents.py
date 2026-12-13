"""MCP Agents: the three roles, who dials whom, and where the controls live."""
from pfmfig import Scene


def build():
    s = Scene(760, alt=(
        "The three MCP roles as a site plan in three strips. You talk to the host, the AI "
        "application, and approve its tool calls. The host sends your question and the list of "
        "tools to the model provider over HTTPS; the model only answers with a request to call a "
        "tool and runs nothing itself. Inside the host there is one MCP client per server, so a "
        "server never sees the conversation or the other servers. The host launches a local "
        "status server as a child process, and client 1 speaks JSON-RPC to it over stdio. Client 2 sends "
        "JSON-RPC as HTTPS POST requests to a remote Git server at its /mcp endpoint. The host "
        "and the servers act, so approval, permissions and authorization live there."))
    s.zone(1.4, 0.2, 4.4, 1.9, "Model provider", label_at="right")
    s.zone(0, 3.0, 11.0, 3.4, "Host")
    s.zone(4.0, 7.6, 11.0, 2.4, "Servers")
    # model provider
    s.add("model", 2.8, 0.65, "cloud", "model", style="neutral", sub="only asks")
    # host strip: one client per server
    s.add("you", 0.4, 4.7, "person", "you", style="neutral", sub="ask, approve")
    s.add("host", 2.8, 4.3, "server", "host app", sub="approve, enforce")
    s.add("c1", 7.0, 5.3, "small", "client 1", style="neutral")
    s.add("c2", 8.8, 3.4, "small", "client 2", style="neutral")
    s.note(9.9, 3.1, "one client per server", anchor="start")
    # servers strip
    s.add("local", 8.8, 8.3, "node", "status server", sub="child process")
    s.add("remote", 12.4, 8.2, "server", "Git server", sub="remote, OAuth")
    # who dials whom
    s.link("you", "host")
    s.link("host", "model", "HTTPS")
    s.link("host", "c1")
    s.link("host", "c2")
    s.link("c1", "local", style="flow_acc")
    s.note(8.75, 7.05, "stdio", anchor="start")
    s.link("c2", "remote", style="flow_acc")
    s.note(11.3, 6.1, "HTTPS POST /mcp", anchor="start")
    s.legend("accent", "where the controls live")
    s.legend("flow_acc", "MCP: JSON-RPC")
    s.legend("flow", "who connects to whom")
    return s

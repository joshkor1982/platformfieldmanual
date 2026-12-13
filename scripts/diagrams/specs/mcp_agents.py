"""MCP Agents: the three roles, who dials whom, and where the controls live."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "The three MCP roles in three lanes: the model provider, the host, and the servers. You "
        "talk to the host, the AI application, and approve its tool calls. The host sends your "
        "question and the list of tools to the model provider over HTTPS; the model only answers "
        "with a request to call a tool and runs nothing itself. Inside the host there is one MCP "
        "client per server, so a server never sees the conversation or the other servers. The host "
        "launches a local status server as a child process, and client 1 speaks JSON-RPC to it "
        "over stdio. Client 2 sends JSON-RPC as HTTPS POST requests to a remote Git server at its "
        "/mcp endpoint. The host and the servers act, so approval, permissions and authorization "
        "live there."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Model provider")
    f.lane(1, "Host", rows=2)
    f.lane(3, "Servers")
    f.card("model", 1, 0, "model", "only asks", w=0.62)
    f.card("you", 0, 1, "you", "ask, approve", w=0.62)
    f.card("host", 1, 1, "host app", "approve, enforce", style="accent", w=0.62)
    f.card("c1", 1, 2, "client 1", "one per server", w=0.62)
    f.card("c2", 2, 2, "client 2", "one per server", w=0.62)
    f.card("local", 1, 3, "status server", "child process", style="accent", w=0.62)
    f.card("remote", 2, 3, "Git server", "remote, POST /mcp", style="accent", w=0.62)
    f.arrow("you", "host", "ask")
    f.arrow("host", "model", "HTTPS")
    f.arrow("host", "c1")
    f.arrow("host", "c2", route="h")
    f.arrow("c1", "local", "stdio", style="flow_acc")
    f.arrow("c2", "remote", "HTTPS", style="flow_acc")
    f.legend("accent", "where the controls live")
    f.legend("flow_acc", "MCP: JSON-RPC")
    f.legend("flow", "who connects to whom")
    return f

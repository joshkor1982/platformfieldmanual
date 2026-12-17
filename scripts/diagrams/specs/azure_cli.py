"""Azure CLI: how one az command becomes an authenticated API call and then text in your shell."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How one Azure CLI command runs. 1: you type an az command in your shell, such as az vm list "
        "with --query and --output. 2: az resolves its settings, with flags on the command line first, "
        "then AZURE_ environment variables, then the config file in the configuration folder, which "
        "also holds the active account, subscription and cloud. 3: az takes an access token from the "
        "token cache in the same folder; if the token has expired it asks Microsoft Entra ID for a new "
        "one. 4: az sends an HTTPS request with that token to Azure Resource Manager, or to a data-plane "
        "or Microsoft Graph endpoint of the active cloud. 5: the JSON reply is filtered by --query on "
        "your machine and printed in the --output format, and az exits with a status code your "
        "script can test."),
        cell_w=200, cell_h=100, top=34)
    f.lane(0, "Shell")
    f.lane(1, "az", rows=2)
    f.lane(3, "Cloud")
    f.card("cmd", 0, 0, "az vm list", "--query, --output", style="accent")
    f.card("out", 2, 0, "Text on stdout", "and an exit code", style="accent")
    f.card("set", 0, 1, "Resolve settings", "flags, env, config")
    f.card("tok", 1, 1, "Token cache", "msal_token_cache")
    f.card("req", 2, 1, "Send request", "bearer token")
    f.card("dir", 0, 2, "Config folder", "AZURE_CONFIG_DIR", style="ghost")
    f.card("entra", 1, 3, "Microsoft Entra ID", "new token if expired")
    f.card("arm", 2, 3, "Resource Manager", "or data plane, Graph")
    f.arrow("cmd", "set", "1", style="flow_acc")
    f.arrow("dir", "set", "reads")
    f.arrow("set", "tok", "2", style="flow_acc")
    f.arrow("tok", "entra", "3")
    f.arrow("tok", "req", "", style="flow_acc")
    f.arrow("req", "arm", "4 HTTPS", style="flow_acc")
    f.arrow("req", "out", "5 --query, -o", style="flow_acc")
    f.legend("accent", "what you type and what you get")
    f.legend("flow_acc", "the path of one command")
    f.legend("ghost", "files on your disk")
    return f

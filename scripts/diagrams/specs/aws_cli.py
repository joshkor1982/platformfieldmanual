"""AWS CLI: how one command line becomes a signed API call and comes back as output."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How one AWS CLI command becomes an API call. "
        "1: you type a command such as aws ec2 describe-instances. "
        "2: the CLI parses it against the service model built into the CLI. "
        "3: it resolves the profile and Region from flags, environment variables and the config file. "
        "4: it finds credentials, taking the first source that answers; for a role, an IAM Identity Center "
        "profile or a console sign-in it first trades a token for temporary keys with AWS STS or the "
        "sign-in service. "
        "5: it signs the request with Signature Version 4 and sends it over HTTPS to the regional "
        "service endpoint, here ec2.eu-west-1. "
        "6: the JSON response is filtered by --query and formatted by --output. "
        "7: the result goes to your terminal through the pager, or to a pipe."),
        cell_w=160, cell_h=96, top=34)
    f.lane(0, "You")
    f.lane(1, "AWS CLI", rows=2)
    f.lane(3, "AWS")
    f.card("cmd", 0, 0, "Command", "aws ec2 ...")
    f.card("out", 3, 0, "Output", "pager or pipe")
    f.card("parse", 0, 1, "Parse", "service model")
    f.card("res", 1, 1, "Settings", "flag, env, file")
    f.card("shape", 3, 1, "Shape", "--query, --output")
    f.card("creds", 1, 2, "Credentials", "first source wins")
    f.card("sign", 2, 2, "Sign", "SigV4, HTTPS", style="accent")
    f.card("sts", 1, 3, "STS or sign-in", "temporary keys", style="ghost")
    f.card("api", 2, 3, "Service API", "ec2.eu-west-1", style="accent")
    f.arrow("cmd", "parse", "1")
    f.arrow("parse", "res", "2")
    f.arrow("res", "creds", "3")
    f.arrow("creds", "sts", "roles, SSO", style="dashed")
    f.arrow("creds", "sign", "4")
    f.arrow("sign", "api", "5 request", style="flow_acc")
    f.arrow("api", "shape", "6 JSON", style="flow_acc")
    f.arrow("shape", "out", "7")
    f.legend("accent", "the signed request and its response")
    f.legend("ghost", "only for roles, SSO and console sign-in")
    return f

"""Pulumi: what happens during one pulumi up, from your program to the platform API and back to state."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "What happens during one pulumi up. Your program, for example index.ts running in Node.js, "
        "runs on your machine. 1: as it runs, it declares each resource to the Pulumi engine inside "
        "the CLI. 2: the engine reads the stack's last state from the backend, which is a local "
        "file:// path, an s3:// bucket or Pulumi Cloud, and diffs the program against it. 3: for each "
        "difference the engine asks a provider plugin, such as pulumi-resource-aws, to create, update "
        "or delete the resource. 4: the provider calls the platform API with the credentials on your "
        "machine. 5: the engine writes the new state back to the backend. The real IDs the platform "
        "assigns return to the program as Output values."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "State backend")
    f.lane(1, "Your machine", rows=2)
    f.lane(3, "Platform")
    f.card("state", 1.15, 0, "Stack state", "file://, s3://, Pulumi Cloud", w=0.8)
    f.card("prog", 0, 1, "Your program", "index.ts", w=0.66)
    f.card("eng", 1.15, 1, "Pulumi engine", "pulumi up: diff, order", style="accent", w=0.8)
    f.card("prov", 1.15, 2, "Provider plugin", "pulumi-resource-aws", w=0.8)
    f.card("api", 1.15, 3, "Platform API", "creates bucket logs-1a2b3c", style="accent", w=0.8)
    f.arrow("prog", "eng", "1 declare", style="flow_acc")
    f.arrow("eng", "state", "2 read, 5 write", style="flow_acc")
    f.arrow("eng", "prov", "3 create, update, delete", style="flow_acc")
    f.arrow("prov", "api", "4 API call", style="flow_acc")
    f.arrow("prov", "prog", "IDs as Outputs", style="dashed", route="h")
    f.note(2.1, 1.25, "credentials stay")
    f.note(2.1, 1.43, "on this machine")
    f.legend("accent", "the engine and the change it makes")
    f.legend("flow_acc", "one update, in order")
    return f

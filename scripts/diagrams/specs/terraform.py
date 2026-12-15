"""Terraform: what one plan and apply does with configuration, state and the real infrastructure."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "What one terraform plan and apply does. Terraform core runs on your machine. 1: it reads "
        "the configuration, the .tf files that describe the end state you want. 2: it takes the "
        "state lock in the backend and reads the state, the file that maps each resource address "
        "to a real object ID. 3: it refreshes, asking each provider plugin, such as "
        "hashicorp/aws, to read the real objects through the platform API. 4: it compares "
        "configuration, state and the real objects and shows the plan for you to review. 5: on "
        "apply, the provider calls the API to create, update or delete objects. 6: Terraform "
        "writes the new state back to the backend and releases the lock."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "State backend")
    f.lane(1, "Your machine", rows=2)
    f.lane(3, "Platform")
    f.card("state", 1.1, 0, "State", "terraform.tfstate, lock", w=0.8)
    f.card("cfg", 0, 1, "Configuration", "main.tf: end state", w=0.7)
    f.card("core", 1.1, 1, "Terraform core", "plan: compare, order", style="accent", w=0.8)
    f.card("prov", 1.1, 2, "Provider plugin", "hashicorp/aws", w=0.8)
    f.card("api", 1.1, 3, "Platform API", "real infrastructure", style="accent", w=0.8)
    f.arrow("cfg", "core", "1 read", style="flow_acc")
    f.arrow("core", "state", "2 lock, read; 6 write", style="flow_acc")
    f.arrow("core", "prov", "3 refresh, 5 apply", style="flow_acc")
    f.arrow("prov", "api", "read, create, update, delete", style="flow_acc")
    f.note(2.12, 1.22, "4 plan: + create,")
    f.note(2.12, 1.40, "~ update, - destroy;")
    f.note(2.12, 1.58, "you review it")
    f.note(2.12, 0.22, "maps each address,")
    f.note(2.12, 0.40, "aws_s3_bucket.logs,")
    f.note(2.12, 0.58, "to a real object ID")
    f.legend("accent", "the engine and what it changes")
    f.legend("flow_acc", "one terraform apply run, in order")
    f.legend("neutral", "inputs and record")
    return f

"""Google Cloud: one API call that creates a VM, and the three checks it must pass."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One Google Cloud API call that creates a virtual machine in project checkout-prod. "
        "1: gcloud or Terraform signs the call with its credentials (the CLI sign-in or Application "
        "Default Credentials) and sends it over HTTPS to the Compute Engine API, compute.googleapis.com. "
        "2: the call fails with SERVICE_DISABLED unless the Compute Engine API is enabled in the project. "
        "3: IAM checks that the principal holds a role with the permission compute.instances.create. "
        "Grants made on the organization or a folder inherit down to the project, and an IAM deny "
        "policy blocks the permission whatever is granted; a failure returns PERMISSION_DENIED. "
        "4: Organization Policy constraints, such as allowed regions, refuse a configuration even when "
        "IAM allows the action. 5: if every check passes, Compute Engine creates the VM in zone "
        "europe-west4-a."),
        cell_w=206, cell_h=96, top=34)
    f.lane(0, "Call")
    f.lane(1, "Project")
    f.lane(2, "IAM")
    f.lane(3, "Policy")
    f.card("cli", 0, 0, "gcloud, Terraform", "CLI login or ADC", w=0.82)
    f.card("api", 1, 0, "Compute Engine API", "compute.googleapis.com", style="accent", w=0.82)
    f.card("en", 1, 1, "API enabled?", "in checkout-prod", w=0.82)
    f.card("iam", 1, 2, "Role grants it?", "compute.instances.create", w=0.82)
    f.card("op", 1, 3, "Constraints allow?", "e.g. allowed regions", w=0.82)
    f.card("vm", 0, 3, "New VM", "europe-west4-a", style="accent", w=0.82)
    f.card("no1", 2.08, 1, "SERVICE_DISABLED", "enable the API", style="bad", w=0.82)
    f.card("no2", 2.08, 2, "PERMISSION_DENIED", "names the permission", style="bad", w=0.82)
    f.card("no3", 2.08, 3, "Refused", "names the constraint", style="bad", w=0.82)
    f.arrow("cli", "api", "1", style="flow_acc")
    f.arrow("api", "en", "2", style="flow_acc")
    f.arrow("en", "iam", "3", style="flow_acc")
    f.arrow("iam", "op", "4", style="flow_acc")
    f.arrow("op", "vm", "5", style="flow_acc")
    f.arrow("en", "no1", "no", style="bad")
    f.arrow("iam", "no2", "no", style="bad")
    f.arrow("op", "no3", "no", style="bad")
    f.note(0.04, 2.3, "grants on the org or a")
    f.note(0.04, 2.48, "folder inherit down to")
    f.note(0.04, 2.66, "the project; deny wins")
    f.legend("accent", "the call and what it creates")
    f.legend("flow_acc", "an allowed call, in order")
    f.legend("bad", "a refusal")
    return f

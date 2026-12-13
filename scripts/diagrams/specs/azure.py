"""Azure: the path of one request through Azure Resource Manager."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One request to create a virtual machine on Azure. 1: the portal, the az CLI or Terraform "
        "signs in to Microsoft Entra ID and gets a token. 2: it sends the request with that token to "
        "Azure Resource Manager at management.azure.com. 3: Resource Manager checks Azure RBAC for a "
        "role that allows the action at this scope or a scope above it. 4: it checks Azure Policy and "
        "resource locks, which can deny the request whatever the role. 5: it passes the request to "
        "the Microsoft.Compute resource provider. 6: the provider creates the VM in its resource "
        "group, subscription and region. A missing role, a policy denial or a lock refuses the "
        "request with an error that names the cause."),
        cell_w=212, cell_h=100, top=34)
    f.lane(0, "Client")
    f.lane(1, "ARM", rows=2)
    f.lane(3, "Provider")
    f.card("you", 0, 0, "Portal, az, Terraform", "same API call", w=0.8)
    f.card("entra", 1, 0, "Microsoft Entra ID", "issues a token", w=0.8)
    f.card("arm", 0, 1, "Resource Manager", "management.azure.com", style="accent", w=0.8)
    f.card("rbac", 1, 1, "Azure RBAC", "role at a scope", w=0.8)
    f.card("pol", 1, 2, "Policy and locks", "deny beats roles", w=0.8)
    f.card("no", 2, 1, "Request refused", "names the cause", style="bad", w=0.8)
    f.card("rp", 1, 3, "Microsoft.Compute", "resource provider", w=0.8)
    f.card("vm", 2, 3, "New VM", "in rg-payments", style="accent", w=0.8)
    f.arrow("you", "entra", "1")
    f.arrow("you", "arm", "2", style="flow_acc")
    f.arrow("arm", "rbac", "3", style="flow_acc")
    f.arrow("rbac", "pol", "4", style="flow_acc")
    f.arrow("pol", "rp", "5", style="flow_acc")
    f.arrow("rp", "vm", "6", style="flow_acc")
    f.arrow("rbac", "no", "no role", style="bad")
    f.arrow("pol", "no", "deny or lock", style="bad", route="h")
    f.legend("accent", "control plane and the result")
    f.legend("flow_acc", "an allowed request, in order")
    f.legend("bad", "a refusal")
    return f

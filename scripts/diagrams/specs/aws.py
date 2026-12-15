"""AWS: one API call, from your terminal to a running instance, through STS, IAM and a Region."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "One AWS API call that creates a virtual machine in account 111122223333. 1: the AWS CLI "
        "on your machine asks the regional AWS STS endpoint to assume a role and gets temporary "
        "credentials. 2: the CLI signs a RunInstances call with those credentials and sends it "
        "over HTTPS to the regional EC2 endpoint in eu-west-1. 3: the endpoint asks IAM, a global"
        " service, whether the role's policies and any SCP allow the call. 4: if they do, EC2 "
        "launches the instance in one Availability Zone, eu-west-1a. A second zone, eu-west-1b, "
        "is a separate Availability Zone in the same Region where you can run a copy to survive "
        "the loss of the first."),
        cell_w=190, cell_h=100, top=34)
    f.lane(0, "Your machine")
    f.lane(1, "Global")
    f.lane(2, "Region")
    f.lane(3, "AZs")
    f.card("cli", 1, 0, "AWS CLI", "profile dev", w=0.82)
    f.card("sts", 0, 2, "AWS STS", "temporary credentials", w=0.82)
    f.card("iam", 2, 1, "IAM", "role policies, SCPs", w=0.82)
    f.card("ec2", 1, 2, "EC2 API", "ec2.eu-west-1", style="accent", w=0.82)
    f.card("i1", 1, 3, "Instance", "eu-west-1a", style="accent", w=0.82)
    f.card("i2", 2, 3, "Copy", "eu-west-1b", style="ghost", w=0.82)
    f.arrow("cli", "sts", "1 assume role", route="h")
    f.arrow("cli", "ec2", "2 RunInstances", style="flow_acc")
    f.arrow("ec2", "iam", "3 allowed?", route="h")
    f.arrow("ec2", "i1", "4 launch", style="flow_acc")
    f.note(1.92, 0.3, "every call below acts in")
    f.note(1.92, 0.48, "account 111122223333")
    f.legend("accent", "the call and what it creates")
    f.legend("neutral", "identity and access")
    f.legend("ghost", "optional second zone")
    return f

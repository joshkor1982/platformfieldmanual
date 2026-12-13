"""Crossplane: how one XR becomes a real cloud resource, and how the provider keeps it matching."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "How Crossplane turns one composite resource into a real cloud resource. "
        "The XDatabase kind exists because the platform team applied an XRD. "
        "1: an application team creates an XDatabase composite resource (XR) in its namespace, "
        "with a size and a region, and Crossplane selects the Composition whose compositeTypeRef names XDatabase. "
        "2: the Composition runs its function pipeline, here function-patch-and-transform, "
        "which copies the XR's region onto a Bucket template. "
        "3: Crossplane creates the Bucket managed resource (MR) from the desired state the pipeline returns. "
        "4: the provider-aws-s3 controller watches the managed resource. "
        "5: the provider calls the AWS API to create or update the real S3 bucket. "
        "The provider checks the bucket again on an interval and changes it back if someone edits it by hand. "
        "Synced and Ready conditions flow back up to the managed resource and the XR."),
        cell_w=192, cell_h=100, top=34)
    f.lane(0, "Your API")
    f.lane(1, "Crossplane")
    f.lane(2, "Provider")
    f.lane(3, "Cloud")
    # what the application team touches, and the API the platform team gave them
    f.card("xr", 0, 0, "XDatabase XR", "size, region", style="accent")
    f.card("xrd", 1, 0, "XRD", "defines the kind", style="neutral")
    # Crossplane core: composition and its function pipeline produce managed resources
    f.card("comp", 0, 1, "Composition", "compositeTypeRef", style="neutral")
    f.card("fn", 1, 1, "Function pipeline", "patch-and-transform", style="neutral")
    f.card("mr", 2, 1, "Bucket MR", "spec.forProvider", style="accent")
    # provider controller, then the real thing
    f.card("prov", 2, 2, "provider-aws-s3", "controller loop", style="neutral")
    f.card("s3", 2, 3, "S3 bucket", "real, external", style="accent")
    f.arrow("xrd", "xr", style="dashed", route="h")
    f.arrow("xr", "comp", "1", style="flow_acc", route="v")
    f.arrow("comp", "fn", "2", style="flow_acc", route="h")
    f.arrow("fn", "mr", "3", style="flow_acc", route="h")
    f.arrow("prov", "mr", "4", route="v")
    f.arrow("prov", "s3", "5", style="flow_acc", route="v")
    f.note(1.92, 0.22, "the platform team applies")
    f.note(1.92, 0.40, "the XRD; it adds the kind")
    f.note(0.02, 2.22, "status: Synced and Ready flow")
    f.note(0.02, 2.40, "back up to the MR and the XR")
    f.note(0.02, 3.22, "drift: on the next check the")
    f.note(0.02, 3.40, "provider changes it back")
    f.legend("accent", "what you create and what it becomes")
    f.legend("flow_acc", "the main path, in order")
    f.legend("flow", "provider watches the MR")
    return f

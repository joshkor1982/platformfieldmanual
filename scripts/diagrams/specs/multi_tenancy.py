"""Multi-Tenancy: what a namespace boundary isolates and what every tenant still shares."""
from pfmfig import Flow


def build():
    f = Flow(760, alt=(
        "Two tenants on one cluster. Each tenant's group gets the edit role through a RoleBinding "
        "in its own namespace only, so team-a cannot read or change team-b's objects. Each "
        "namespace carries a ResourceQuota and the restricted Pod Security profile, and a default "
        "deny NetworkPolicy blocks traffic from team-a's pods to team-b's pods. Below the "
        "namespaces sit the parts no namespace covers: cluster-scoped objects such as CRDs, "
        "StorageClasses and PriorityClasses, one copy shared by every tenant, and the nodes. "
        "team-a's pods run on shared nodes with one Linux kernel; team-b's pods can be kept on "
        "their own node pool with a taint, a toleration and a nodeSelector."),
        cell_w=192, cell_h=104, top=34)
    f.lane(0, "Tenants")
    f.lane(1, "Namespaces")
    f.lane(2, "Cluster-wide")
    # who the tenants are
    f.card("ga", 0, 0, "team-a group", "from your IdP", w=0.86)
    f.card("gb", 2, 0, "team-b group", "from your IdP", w=0.86)
    # the tenant boundary, built from namespaced objects
    f.card("na", 0, 1, "team-a namespace", "quota, PSA restricted", style="accent", w=0.86)
    f.card("nb", 2, 1, "team-b namespace", "quota, PSA restricted", style="accent", w=0.86)
    # what no namespace covers
    f.card("nodes", 0, 2, "Shared nodes", "one kernel, all tenants", w=0.86)
    f.card("cs", 1, 2, "Cluster-scoped", "CRDs, StorageClasses", w=0.86)
    f.card("pool", 2, 2, "team-b node pool", "taint + toleration", style="ghost", w=0.86)
    f.arrow("ga", "na", "RoleBinding", style="flow_acc")
    f.arrow("gb", "nb", "RoleBinding", style="flow_acc")
    f.arrow("na", "nb", "default deny", style="bad")
    f.arrow("na", "nodes", "pods run on")
    f.arrow("nb", "pool", "nodeSelector", style="dashed")
    f.note(1.43, 0.28, "each group is bound", anchor="middle")
    f.note(1.43, 0.45, "to its own namespace only", anchor="middle")
    f.legend("accent", "the tenant boundary")
    f.legend("neutral", "shared parts and people")
    f.legend("ghost", "optional, for hard tenancy")
    f.legend("bad", "blocked")
    return f

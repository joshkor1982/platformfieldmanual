---
title: "Kubernetes Multi-Tenancy Field Manual"
description: "Share one Kubernetes cluster between teams or customers: build a tenant boundary from namespaces, RBAC, quotas, network policy and Pod Security, add Capsule or vCluster when namespaces are not enough, and prove that one tenant cannot see, change or starve another."
sidebar:
  label: "Multi-Tenancy"
  order: 9
---

Download the [Kubernetes Multi-Tenancy PDF](/field-manuals/multi_tenancy.pdf) for offline use, the [EPUB](/field-manuals/epub/multi_tenancy.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubernetes-multi-tenancy-field-manual).

## About This Manual

This manual covers sharing one Kubernetes cluster safely between teams or customers: the isolation each Kubernetes building block gives, a tenant baseline you apply and then try to break, the tools that go further (Capsule, vCluster, Kamaji), onboarding through GitOps, cost by tenant, and how to choose a model. It is for platform engineers who run a shared cluster. It does not re-teach the objects it builds on: [the Kubernetes Security manual](/docs/kubernetes_security/) owns RBAC, Pod Security, NetworkPolicy and quota syntax, [the Kyverno manual](/docs/kyverno/) owns policy writing, and [the Cilium manual](/docs/cilium/) owns policy enforcement in the CNI (Container Network Interface) plugin. It leaves out multi-cluster networking, service mesh tenancy and cloud account separation. Read [the Kubernetes manual](/docs/kubernetes/) first if `kubectl` is new to you. Where to go first: to plan, read [Multi-Tenancy Definition and Shared Risk](#multi-tenancy-definition-and-shared-risk) and [Choosing a Tenancy Model](#choosing-a-tenancy-model); to set up tenants today, start at [Set Up a Lab Cluster](#set-up-a-lab-cluster); when one tenant is hurting another, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was written against **Kubernetes v1.37**, with the lab run on **kind v0.33.0** (released 2026-08-26) and its default node image `kindest/node:v1.37.0`. The tools are **Capsule v0.15.2** (released 2026-10-26, Helm chart 0.15.2), a CNCF (Cloud Native Computing Foundation) Sandbox project since 2022-12-13; **vCluster v0.38.0** (released 2026-11-17, Helm chart 0.38.0), an Apache 2.0 project of the company vCluster Labs that is not a CNCF project; **Kyverno v1.20.0** with Helm chart 3.10.0; and **Kamaji**, whose open source project publishes only edge releases, the newest being `26.12.2-edge` (2026-12-07). Kamaji is not a CNCF project. The Hierarchical Namespace Controller is archived; its last release is v1.1.0 from June 2023. Every command, field, chart value and status above was checked against official documentation, release pages and cncf.io, and the deploy and test steps were run in a kind cluster, on 2026-12-12. The `$` is the shell prompt; do not type it.

## Multi-Tenancy Definition and Shared Risk

A **tenant** is a group that uses part of a cluster and is responsible for what it runs there: a product team, a department, or one customer of a service you sell. **Multi-tenancy** means several tenants share one cluster. You share to save money and effort: one control plane to upgrade, one set of nodes to fill, one place to enforce policy. The cost is risk. Every tenant now depends on the others behaving.

For example, three product teams (`team-a`, `team-b`, `team-c`) and a nightly batch job share one cluster of ten nodes. On a bad night, the batch job starts 400 pods and fills every node, and the teams' web services cannot scale. Nobody attacked anyone; one tenant took more than its share. Multi-tenancy is the work that stops that night from happening.

### Ask Who Must Not Affect Whom, and How Badly

Every design starts with one question: who must not affect whom, and how badly. A tenant can harm another in three ways:

| Harm | Plain Example | Blocks That Stop It |
| --- | --- | --- |
| See | `team-a` reads `team-b`'s Secrets or calls its database. | RBAC, NetworkPolicy |
| Change | `team-a` deletes `team-b`'s Deployment or a shared webhook. | RBAC, admission policy |
| Starve | `team-a` uses every CPU on the nodes, so `team-b` cannot schedule. | ResourceQuota, LimitRange, PriorityClasses, dedicated nodes |

Write the answer down for each pair of tenants. Two teams in one company usually need protection from mistakes. Two paying customers need protection from each other on purpose.

### Soft and Hard Multi-Tenancy

The Kubernetes documentation describes a spectrum between two ends:

- **Soft multi-tenancy** assumes tenants trust each other enough. The goal is to stop mistakes and keep usage fair. Teams in one organization are the usual case. Namespaces, RBAC, quotas and NetworkPolicy are enough.
- **Hard multi-tenancy** assumes tenants do not trust each other and some may attack. The goal is to stop data theft and denial of service. Customers of a service are the usual case. You need everything soft tenancy needs, plus a data-plane boundary that fits the threat, such as dedicated worker nodes or a sandboxed container runtime. A separate control plane isolates API state and cluster-scoped objects; it does not by itself isolate workloads that share a worker node.

The Kubernetes documentation splits isolation into two layers. **Control plane isolation** stops tenants from reading or changing each other's API objects. **Data plane isolation** stops them from affecting each other's running containers, network traffic, storage and nodes. A soft design isolates the control plane well and the data plane partly. A hard design isolates both.

### Namespace Isolation Boundaries and Gaps

A namespace is a name scope for API objects. RBAC can grant a user rights in one namespace, and quotas and policies attach to one namespace. That makes the namespace the basic unit of tenancy. But many objects are **cluster-scoped**: they belong to no namespace, so every tenant shares them. List them:

```console
$ kubectl api-resources --namespaced=false
```

The list includes Nodes, PersistentVolumes, StorageClasses, PriorityClasses, CustomResourceDefinitions (CRDs, the definitions that add new object types to the API), ClusterRoles, admission webhooks and Namespaces themselves. Three consequences follow:

- Two tenants cannot install different versions of the same CRD, because there is one definition per cluster.
- A tenant with rights to create a cluster-scoped object can affect every other tenant.
- A tenant cannot create its own namespaces unless you grant a cluster-wide right, or use a tool that grants it safely.

The figure shows the line a namespace draws: everything above it belongs to one tenant, and everything in the bottom row is shared unless you split it yourself.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/multi_tenancy-light.svg" alt="Two tenants on one cluster. Each tenant's group gets the edit role through a RoleBinding in its own namespace only, so team-a cannot read or change team-b's objects. Each namespace carries a ResourceQuota and the restricted Pod Security profile, and a default deny NetworkPolicy blocks traffic from team-a's pods to team-b's pods. Below the namespaces sit the parts no namespace covers: cluster-scoped objects such as CRDs, StorageClasses and PriorityClasses, one copy shared by every tenant, and the nodes. team-a's pods run on shared nodes with one Linux kernel; team-b's pods can be kept on their own node pool with a taint, a toleration and a nodeSelector." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/multi_tenancy-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>RBAC, quota, Pod Security and default deny all stop at the namespace. Nodes and cluster-scoped objects sit below that line, so you must split them on purpose, for example with a tainted node pool.</figcaption>
</figure>

### The Tenancy Models

Tenancy tools form a ladder. Each step isolates more and costs more:

| Model | What a Tenant Gets | Main Limit |
| --- | --- | --- |
| Namespace per tenant | One or more namespaces you create, with RBAC, quota and policy | Shared CRDs and cluster-scoped objects; tenants cannot make namespaces |
| Capsule | A `Tenant` object that groups many namespaces; tenant owners create their own namespaces inside limits | Still shared CRDs and control plane |
| vCluster | A virtual cluster: its own API server and data store, running as pods in a host namespace | Workloads still run on the host's nodes and kernel |
| Kamaji | A hosted control plane per tenant, running as pods in a management cluster; the tenant brings its own worker nodes | You operate a fleet of control planes and their data stores |
| Cluster per tenant | A whole cluster | Highest cost and the most clusters to upgrade |

The rest of this manual builds the first step by hand, then adds Capsule and vCluster on top. [Choosing a Tenancy Model](#choosing-a-tenancy-model) compares all five.

## Build a Tenant Boundary From Kubernetes Objects

Every model above uses the same Kubernetes building blocks inside the cluster. This section says what each block stops and where it falls short; the [Kubernetes Security manual](/docs/kubernetes_security/) shows the full syntax of each one. Run the commands here in the lab that [Set Up a Lab Cluster](#set-up-a-lab-cluster) builds, not on a shared cluster.

### Give Each Tenant Its Own Namespaces

Give each tenant at least one namespace, and give every namespace a label that names its tenant, such as `tenancy.example.com/tenant: team-a`. Policies, cost reports and NetworkPolicies select by that label, so it must be on every tenant namespace and must not be editable by the tenant. Use one naming rule, such as `<tenant>-<purpose>` (`team-a-web`, `team-a-batch`), so an operator can tell the owner from the name.

### Bind Tenants to Their Namespaces With RBAC

RBAC (role-based access control) decides who may do what. For a tenant, bind a role in the tenant's namespaces only, never with a ClusterRoleBinding. The built-in `edit` ClusterRole, bound with a namespaced RoleBinding, lets a tenant run workloads but not change RBAC, quotas or limit ranges. The built-in `admin` role adds RoleBinding management inside the namespace. Bind a group, not individual users, so joining or leaving a team is a change in your identity provider; [the Keycloak manual](/docs/keycloak/#put-groups-in-the-token) shows how groups reach the token.

Two details matter for tenancy:

- `edit` can create, change and delete NetworkPolicies in its namespace. A tenant can therefore delete its own default deny. That opens only its own namespace: another tenant's default deny still blocks the traffic. If a tenant must not weaken its own isolation, bind a narrower role or enforce the isolation with cluster-scoped policy from your CNI.
- Some permissions lead to cluster-admin, such as creating pods in `kube-system` or binding roles you do not hold. The [Kubernetes Security manual](/docs/kubernetes_security/#permissions-that-lead-to-cluster-admin) lists them. Never grant them to a tenant.

### Cap Each Tenant With ResourceQuota and LimitRange

A ResourceQuota caps what one namespace may request in total: CPU, memory, storage, and counts of objects such as pods and Services. A LimitRange gives each container default requests and limits (the CPU and memory it reserves and may not exceed) when it sets none, and a maximum per container. Together they stop one tenant from taking the whole cluster. The [Kubernetes Security manual](/docs/kubernetes_security/#cap-namespace-use-with-quotas-and-limit-ranges) explains each field.

Quotas are per namespace. A tenant with five namespaces gets five separate caps unless a tool such as Capsule adds a cap across them. Decide how much you **overcommit**: the sum of all tenant quotas can exceed the cluster's capacity, because tenants rarely use their full quota at once. Every overcommit is a bet that they will not all peak together. [The Capacity Math manual](/docs/capacity_math/#nodes-and-pods) shows how to size nodes against requests.

### Default Deny Network Traffic Between Tenants

By default every pod can reach every other pod. A NetworkPolicy with an empty pod selector and no allow rules puts every pod in the namespace into **default deny**: only traffic that another policy allows passes. A tenant baseline needs three policies: deny all, allow traffic inside the namespace, and allow DNS (Domain Name System) lookups to the cluster DNS server.

The CNI plugin enforces NetworkPolicy, not the API server. On a plugin without policy support, the API server stores every policy and nothing enforces it. Always prove isolation with a real connection. kind's default CNI, kindnet, enforces NetworkPolicy since kind v0.24.0, so the lab in this manual can prove it. [The Cilium manual](/docs/cilium/#deny-allow-and-prove-the-difference) shows the same proof with Cilium.

### Enforce Pod Security Per Tenant

Pod Security Admission, built into Kubernetes, rejects pods that ask for dangerous settings, such as running privileged or mounting the node's filesystem. A namespace label chooses the profile: `privileged`, `baseline` or `restricted`. Give tenant namespaces `restricted`. A pod that escapes its container reaches the node, and on a shared node that means every tenant's pods. The [Kubernetes Security manual](/docs/kubernetes_security/#pod-security-standards-and-admission) explains each profile and how to roll one out.

For hard multi-tenancy, a stricter profile is not enough, because all containers on a node share one Linux kernel. Run untrusted tenants on their own nodes, or in a sandboxed runtime, a container runtime that puts a second kernel or a virtual machine between the container and the node. You select a sandboxed runtime per pod with a RuntimeClass.

### Keep a Tenant on Its Own Nodes

A **taint** on a node repels every pod that the scheduler places and that does not carry a matching **toleration**. A taint alone keeps other tenants' scheduled pods off a node; it does not pull the owner's pods onto it. You need both halves:

- On the nodes: a taint that repels everyone else, and a label that names the pool.
- On the tenant's pods: a toleration for the taint, and a `nodeSelector` for the label.

Label a node as part of `team-b`'s pool:

```console
$ kubectl label node <node> tenancy.example.com/pool=team-b
```

Taint it so that only pods that tolerate `team-b` may schedule there:

```console
$ kubectl taint node <node> tenancy.example.com/dedicated=team-b:NoSchedule
```

The `team-b` pods then carry this in their pod spec:

```yaml
spec:
  nodeSelector:
    tenancy.example.com/pool: team-b
  tolerations:
    - key: tenancy.example.com/dedicated
      operator: Equal
      value: team-b
      effect: NoSchedule
```

A taint is a request, not a lock. Any tenant can write the same toleration into its pods and land on `team-b`'s nodes. A toleration with `operator: Exists` and no `key` tolerates every taint in the cluster. A pod that sets `spec.nodeName` skips the scheduler entirely and binds to the named node despite a `NoSchedule` taint. Block all three with an admission policy; [Enforce Tenant Boundaries With Kyverno](#enforce-tenant-boundaries-with-kyverno) shows one. On a cloud or autoscaled cluster, a dedicated pool is a node group with its own scaling limits; [the Cluster Autoscaling manual](/docs/cluster_autoscaling/) covers how each pool grows and shrinks.

### Decide Who Gets Evicted With PriorityClasses

When a cluster is full, the scheduler can **preempt** (evict) lower-priority pods to make room for a higher-priority one. A PriorityClass is a cluster-scoped object that gives pods a priority number. Without a plan, any tenant can name the highest PriorityClass and evict everyone else.

Create a default class for tenant pods that never preempts, and a high class for platform services. Save this as `priority.yaml`:

```yaml
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: tenant-standard
value: 1000
globalDefault: true          # pods that name no class get this one
preemptionPolicy: Never      # these pods wait for room; they never evict others
description: "Default for tenant workloads."
---
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: platform-critical
value: 1000000
description: "Platform services only."
```

Then stop tenants from using `platform-critical` with a quota scoped to that class. A cap of zero pods means no pod in the namespace may use it. Add this to each tenant namespace:

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: no-platform-priority
  namespace: team-a
spec:
  hard:
    pods: "0"
  scopeSelector:
    matchExpressions:
      - scopeName: PriorityClass
        operator: In
        values: ["platform-critical"]
```

A pod in `team-a` that names `platform-critical` is rejected:

```text
pods "sneaky" is forbidden: exceeded quota: no-platform-priority, requested: pods=1, used: pods=0, limited: pods=0
```

Only one PriorityClass may set `globalDefault: true`. The default applies only to pods created after you set it. A default with `preemptionPolicy: Never` also affects tools that copy pods between API servers, such as vCluster; [Pods in a vCluster Stay Pending](#pods-in-a-vcluster-stay-pending) shows the symptom and the fix.

### Give Each Tenant Its Own Storage Classes

A StorageClass describes a kind of storage the cluster can provision, such as fast SSDs or a network file share. StorageClasses are cluster-scoped, so any tenant can name any class in a PersistentVolumeClaim (PVC). When tenants must not share disks, encryption keys or backup policy, give each tenant its own classes, named with the tenant prefix, such as `team-a-fast`. Then enforce that rule with an admission policy, as [Enforce Tenant Boundaries With Kyverno](#enforce-tenant-boundaries-with-kyverno) shows.

A quota can also cap storage per class. The key is the class name followed by `.storageclass.storage.k8s.io/requests.storage`, for example `team-a-fast.storageclass.storage.k8s.io/requests.storage: 200Gi`. Check the `reclaimPolicy` of each class: with `Delete`, removing a tenant's PVC destroys its data; with `Retain`, the volume stays and you must clean it up when the tenant leaves.

## Set Up a Lab Cluster

The rest of this manual builds tenants and then tries to break them, so use a cluster you can throw away. kind (Kubernetes in Docker) runs a whole cluster in Docker containers on your workstation.

:::caution
`kind create cluster` writes the new cluster into your default kubeconfig file and switches your current context to it unless you pass `--kubeconfig`. If your default kubeconfig points at a real cluster, always create the lab with its own file, as below, and check the context before every change.
:::

Save this as `kind-config.yaml`. Two workers let you dedicate one node to a tenant:

```yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
nodes:
  - role: control-plane
  - role: worker
  - role: worker
```

Create the cluster with its own kubeconfig file. kind v0.33.0 release notes ask you to pin the node image by digest:

```console
$ kind create cluster --name tenancy-lab --config kind-config.yaml --image kindest/node:v1.37.0@sha256:a1ed56cfb0e7b93589bdf97c8cd566405a265939e3620fc4f5de89adff580ae5 --kubeconfig ./tenancy-lab.kubeconfig
```

Point `kubectl` and `helm` in this terminal at the lab file:

```console
$ export KUBECONFIG="$PWD/tenancy-lab.kubeconfig"
```

Confirm the context is the lab. The output must be `kind-tenancy-lab`:

```console
$ kubectl config current-context
```

Wait until the nodes are ready:

```console
$ kubectl wait --for=condition=Ready nodes --all --timeout=180s
```

## Deploy Multi-Tenancy

With the lab running, you install three layers. Each applies to Kubernetes only, because tenancy is a property of a Kubernetes cluster; Docker Compose does not apply. The order here follows how you learn the subject: first the namespace-per-tenant baseline as plain manifests, because every other model builds on it, then Capsule and vCluster with Helm.

### On Kubernetes With Manifests

Choose plain manifests for a few tenants that a platform team creates by hand or from Git. Save this as `tenant-team-a.yaml`. It is the whole baseline for one tenant in one namespace:

```yaml
# tenant-team-a.yaml: the baseline for one tenant in one namespace.
apiVersion: v1
kind: Namespace
metadata:
  name: team-a
  labels:
    tenancy.example.com/tenant: team-a
    pod-security.kubernetes.io/enforce: restricted
    pod-security.kubernetes.io/enforce-version: v1.37
    pod-security.kubernetes.io/warn: restricted
    pod-security.kubernetes.io/warn-version: v1.37
---
# The tenant's people get the built-in "edit" role in their namespace only.
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: tenant-edit
  namespace: team-a
subjects:
  - kind: Group
    name: team-a-devs
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: edit
  apiGroup: rbac.authorization.k8s.io
---
apiVersion: v1
kind: ResourceQuota
metadata:
  name: tenant-quota
  namespace: team-a
spec:
  hard:
    requests.cpu: "2"
    requests.memory: 4Gi
    limits.cpu: "4"
    limits.memory: 8Gi
    pods: "20"
    persistentvolumeclaims: "5"
    requests.storage: 50Gi
    services.loadbalancers: "0"
    services.nodeports: "0"
---
apiVersion: v1
kind: LimitRange
metadata:
  name: tenant-defaults
  namespace: team-a
spec:
  limits:
    - type: Container
      default:              # limit for containers that set none
        cpu: 500m
        memory: 256Mi
      defaultRequest:       # request for containers that set none
        cpu: 100m
        memory: 128Mi
      max:
        cpu: "2"
        memory: 2Gi
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-all
  namespace: team-a
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-same-namespace
  namespace: team-a
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
  ingress:
    - from:
        - podSelector: {}
  egress:
    - to:
        - podSelector: {}
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-dns
  namespace: team-a
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
          podSelector:
            matchLabels:
              k8s-app: kube-dns
      ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
```

Make a second tenant from the same file. For a lab, a text substitution is enough; [Onboard Tenants Through GitOps](#onboard-tenants-through-gitops) replaces it with a template:

```console
$ sed 's/team-a/team-b/g' tenant-team-a.yaml > tenant-team-b.yaml
```

Apply both tenants:

```console
$ kubectl apply -f tenant-team-a.yaml -f tenant-team-b.yaml
```

Now give each tenant a workload to test with. Save this as `workloads.yaml`. It runs a small web server from the Kubernetes test image `agnhost`, with the settings the `restricted` profile requires:

```yaml
# workloads.yaml: one web server and its Service, for any tenant namespace.
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: web
          image: registry.k8s.io/e2e-test-images/agnhost:2.68.0
          args: ["netexec", "--http-port=8080"]
          ports:
            - containerPort: 8080
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: ["ALL"]
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
    - port: 8080
      targetPort: 8080
```

Deploy it into `team-a`:

```console
$ kubectl apply -n team-a -f workloads.yaml
```

Deploy it into `team-b`:

```console
$ kubectl apply -n team-b -f workloads.yaml
```

Confirm both web pods are running. The readiness probe passes even under default deny, because traffic from a node's kubelet to its own pods is always allowed:

```console
$ kubectl get pods -A -l app=web
```

### On Kubernetes With Helm

Choose Helm for Capsule and vCluster. Both projects ship official charts and support Helm as an install path. The [Helm manual](/docs/helm/) covers repositories and values files.

#### Install Capsule

Capsule is a Kubernetes operator: a controller plus admission webhooks that add a `Tenant` object. The project publishes the official chart, [`projectcapsule/capsule` on Artifact Hub](https://artifacthub.io/packages/helm/projectcapsule/capsule). The same chart is also available from `oci://ghcr.io/projectcapsule/charts/capsule`.

Add the chart repository:

```console
$ helm repo add projectcapsule https://projectcapsule.github.io/charts
```

Update it:

```console
$ helm repo update projectcapsule
```

By default the chart asks cert-manager to issue the certificate for Capsule's webhooks, and the install fails on a cluster without cert-manager. For the lab, let Capsule create its own certificate instead. Save `capsule-values.yaml`:

```yaml
# capsule-values.yaml
certManager:
  generateCertificates: false   # lab only; production issues webhook certificates with cert-manager
tls:
  enableController: true        # Capsule creates and rotates its own webhook certificate
  create: true
manager:
  options:
    users:                      # only members of these groups count as tenant users
      - kind: Group
        name: projectcapsule.dev
    forceTenantPrefix: true     # tenant namespaces must be named <tenant>-<name>
```

Install the pinned chart into its own namespace:

```console
$ helm install capsule projectcapsule/capsule --version 0.15.2 --namespace capsule-system --create-namespace -f capsule-values.yaml
```

Confirm the controller is running:

```console
$ kubectl get pods -n capsule-system
```

Confirm the chart created the cluster-wide configuration object, `default`:

```console
$ kubectl get capsuleconfiguration default
```

[Group Namespaces Into Tenants With Capsule](#group-namespaces-into-tenants-with-capsule) creates the first tenant.

#### Install vCluster

vCluster runs a virtual cluster inside one namespace of the host cluster. The project publishes the official chart, [`loft/vcluster` on Artifact Hub](https://artifacthub.io/packages/helm/loft/vcluster), from `https://charts.loft.sh`. You can install it with Helm, or with the `vcluster` CLI, which installs the same chart and adds commands to connect to the virtual cluster. Install the CLI either way.

The chart's default image is `vcluster-pro`, which contains licensed features that stay switched off without a license. The project also publishes `vcluster-oss`, an open source build with those features compiled out. The lab uses the open source build. The `security` and `securityContext` blocks make the control plane and its CoreDNS pod meet the `restricted` Pod Security profile, so the host namespace can carry the tenant baseline; the user and group IDs are examples, and any non-zero ID works. Save `vcluster.yaml`:

```yaml
# vcluster.yaml
controlPlane:
  distro:
    k8s:
      securityContext:          # the "kubernetes" init container
        allowPrivilegeEscalation: false
        runAsNonRoot: true
        runAsUser: 12345
        capabilities:
          drop: ["ALL"]
  statefulSet:
    image:
      repository: loft-sh/vcluster-oss   # open source build; the chart default is vcluster-pro
    security:
      podSecurityContext:
        runAsNonRoot: true
        runAsUser: 12345
        runAsGroup: 12345
        fsGroup: 12345          # lets the non-root user write the data volume
        seccompProfile:
          type: RuntimeDefault
      containerSecurityContext: # the "syncer" container
        allowPrivilegeEscalation: false
        runAsNonRoot: true
        runAsUser: 12345
        runAsGroup: 12345
        capabilities:
          drop: ["ALL"]
  coredns:
    security:
      podSecurityContext:
        runAsNonRoot: true
        runAsUser: 12345
        seccompProfile:
          type: RuntimeDefault
      containerSecurityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: ["ALL"]
          add: ["NET_BIND_SERVICE"]
policies:
  resourceQuota:
    enabled: true          # cap what the virtual cluster runs on the host; also adds a LimitRange
    quota:
      requests.cpu: 4
      requests.memory: 8Gi
      limits.cpu: 8
      limits.memory: 16Gi
      count/pods: 40
  networkPolicy:
    enabled: true          # block other namespaces from reaching the virtual cluster's pods
sync:
  fromHost:
    nodes:
      enabled: false       # tenants see placeholder nodes, not the host's real nodes
    priorityClasses:
      enabled: true        # use the host's PriorityClasses inside the virtual cluster
```

The quota keys you set merge with the chart's defaults, so keys you leave out, such as `services.loadbalancers: 1`, still apply. Read the full list with `helm show values loft/vcluster --version 0.38.0`.

Download the CLI for your platform. This example is for Linux on AMD64; for other platforms use `vcluster-linux-arm64`, `vcluster-darwin-amd64` or `vcluster-darwin-arm64`:

```console
$ curl -L --fail -o vcluster https://github.com/loft-sh/vcluster/releases/download/v0.38.0/vcluster-linux-amd64
```

Download the checksum file from the same release:

```console
$ curl -L --fail -O https://github.com/loft-sh/vcluster/releases/download/v0.38.0/checksums.txt
```

Compare the checksum. The command prints `vcluster: OK` when the file is intact. On macOS, use `shasum -a 256 -c` in place of `sha256sum --check`:

```console
$ grep ' vcluster-linux-amd64$' checksums.txt | sed 's/vcluster-linux-amd64$/vcluster/' | sha256sum --check
```

Install the binary:

```console
$ sudo install -m 0755 vcluster /usr/local/bin/vcluster
```

Create the virtual cluster `team-c` in the host namespace `team-c` with the CLI. `--connect=false` keeps the CLI from switching your kubeconfig to the new virtual cluster:

```console
$ vcluster create team-c --namespace team-c --values vcluster.yaml --chart-version 0.38.0 --connect=false
```

Or install the same thing with Helm. Add the repository:

```console
$ helm repo add loft https://charts.loft.sh
```

Update it:

```console
$ helm repo update loft
```

Install the pinned chart:

```console
$ helm install team-c loft/vcluster --version 0.38.0 --namespace team-c --create-namespace -f vcluster.yaml
```

Either way, the control plane runs as a StatefulSet named after the release. Wait until it is ready:

```console
$ kubectl -n team-c rollout status statefulset/team-c --timeout=300s
```

List virtual clusters and their status:

```console
$ vcluster list
```

[Give a Tenant Its Own Control Plane With vCluster](#give-a-tenant-its-own-control-plane-with-vcluster) uses the virtual cluster.

### With Docker Compose

Docker Compose does not apply. Tenancy is enforced by the Kubernetes API server, the scheduler and the CNI plugin, and Capsule and vCluster run only inside a Kubernetes cluster.

These steps are a lab starting point. For production, issue Capsule's webhook certificates with cert-manager ([the cert-manager manual](/docs/cert_manager/)), run more than one replica of each admission controller, keep every manifest and values file in Git, give the vCluster data store a backed-up volume ([the Backup and Recovery manual](/docs/backup_recovery/)), and connect tenant groups to your identity provider ([the Keycloak manual](/docs/keycloak/)).

## Prove the Boundaries Hold

A boundary you have not tested is a guess. This section tries to break the baseline from inside each tenant. Run every test from the tenant's side, and record what passed and what failed.

### Prove a Tenant Cannot Read Another Tenant's Objects

`kubectl` can act as another user with `--as` and `--as-group`. This is impersonation, and you must hold the `impersonate` permission, which cluster-admin has. Ask whether a member of `team-a-devs` may create Deployments in its own namespace. The answer must be `yes`:

```console
$ kubectl auth can-i create deployments -n team-a --as alice --as-group team-a-devs
```

Ask the same for `team-b`. The answer must be `no`:

```console
$ kubectl auth can-i create deployments -n team-b --as alice --as-group team-a-devs
```

Try to read `team-b`'s pods as that user:

```console
$ kubectl get pods -n team-b --as alice --as-group team-a-devs
```

The API server refuses:

```text
Error from server (Forbidden): pods is forbidden: User "alice" cannot list resource "pods" in API group "" in the namespace "team-b"
```

Also check that the tenant cannot change its own quota (`update resourcequotas`) or create RoleBindings (`create rolebindings`); with `edit`, both answers are `no`.

### Prove One Tenant Cannot Reach Another Tenant's Pods

The lab uses kind's default CNI, kindnet, which enforces NetworkPolicy. First prove traffic inside a tenant works. `agnhost connect` opens a TCP connection and exits with code 0 on success:

```console
$ kubectl exec -n team-a deploy/web -- /agnhost connect web.team-a.svc.cluster.local:8080 --timeout=3s
```

The command prints nothing and succeeds. Now try `team-b`'s Service from `team-a`:

```console
$ kubectl exec -n team-a deploy/web -- /agnhost connect web.team-b.svc.cluster.local:8080 --timeout=3s
```

It must fail. The name resolves, because the baseline allows DNS, but the connection is dropped:

```text
TIMEOUT
command terminated with exit code 1
```

A Service name is not the only path. Read `team-b`'s pod address and try it directly:

```console
$ kubectl get pod -n team-b -l app=web -o jsonpath='{.items[0].status.podIP}'
```

Connect to that address:

```console
$ kubectl exec -n team-a deploy/web -- /agnhost connect <pod-ip>:8080 --timeout=3s
```

That must time out too. Both tenants deny traffic twice: `team-a`'s egress policy and `team-b`'s ingress policy each block the connection. In the lab, deleting every NetworkPolicy in `team-a` (which `edit` allows) still left `team-a` unable to reach `team-b`, because `team-b`'s ingress deny held.

### Prove a Quota Blocks a Tenant

Scale `team-a`'s web server far past its quota:

```console
$ kubectl -n team-a scale deploy/web --replicas=25
```

The command succeeds; quota does not reject the Deployment. Read the Deployment:

```console
$ kubectl -n team-a get deploy web
```

In the lab it stopped at `8/25` ready. Read the quota to see which cap was reached:

```console
$ kubectl describe quota tenant-quota -n team-a
```

The `limits.cpu` row shows `4` used of `4`. The pod cap of 20 was never reached: each pod received the LimitRange default limit of `500m` CPU, so eight pods used the whole CPU limit. The refusals are events on the ReplicaSet:

```console
$ kubectl -n team-a get events --field-selector reason=FailedCreate
```

Each event names the cap:

```text
Error creating: pods "<pod>" is forbidden: exceeded quota: tenant-quota, requested: limits.cpu=500m, used: limits.cpu=4, limited: limits.cpu=4
```

Scale back down before you continue:

```console
$ kubectl -n team-a scale deploy/web --replicas=1
```

The tenant could not take more than its share, and the other tenant was unaffected. Note how the failure looks to the tenant: no error at apply time, only a Deployment that stops short. [A Deploy Stops Short With a Quota Error](#a-deploy-stops-short-with-a-quota-error) covers it.

## Enforce Tenant Boundaries With Kyverno

The built-in objects leave gaps: any tenant can tolerate another tenant's taint or name a node directly, and any tenant can name any StorageClass. An admission policy closes those gaps. Kyverno is a policy engine that checks every object at admission; this section assumes you installed it as [the Kyverno manual](/docs/kyverno/#deploy-kyverno) shows. Kyverno 1.20 runs policies of the `policies.kyverno.io/v1` kinds, written in CEL (Common Expression Language).

Both policies below match only namespaces that carry the tenant label, so system namespaces are unaffected. They read the label from `namespaceObject`, the namespace of the object being admitted.

This policy stops a tenant from tolerating another tenant's dedicated nodes, stops any tenant from tolerating every taint, and stops a tenant pod from naming its node in `spec.nodeName` when it is created. The last check runs on `CREATE` only, because the scheduler fills in `nodeName` on every placed pod and later updates must still pass. Save it as `tenant-dedicated-nodes.yaml`:

```yaml
apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: tenant-dedicated-nodes
spec:
  validationActions: [Deny]
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['pods']
    namespaceSelector:
      matchExpressions:
        - key: tenancy.example.com/tenant
          operator: Exists
  variables:
    - name: tenant
      expression: "namespaceObject.metadata.labels['tenancy.example.com/tenant']"
    - name: tolerations
      expression: "object.spec.?tolerations.orValue([])"
  validations:
    - expression: >-
        variables.tolerations.all(t,
          t.?key.orValue('') != '' || t.?operator.orValue('Equal') != 'Exists')
      message: "A toleration with no key tolerates every taint. Name the taint key."
    - expression: >-
        variables.tolerations.all(t,
          t.?key.orValue('') != 'tenancy.example.com/dedicated' ||
          t.?value.orValue('') == variables.tenant)
      messageExpression: "'Pods in tenant ' + variables.tenant + ' may tolerate only their own dedicated nodes.'"
    - expression: "request.operation != 'CREATE' || object.spec.?nodeName.orValue('') == ''"
      message: "Pods in tenant namespaces may not set spec.nodeName, which bypasses the scheduler and node taints. Use a nodeSelector."
```

This policy requires every PVC in a tenant namespace to name a StorageClass that starts with the tenant's name. Save it as `tenant-storage-class.yaml`:

```yaml
apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: tenant-storage-class
spec:
  validationActions: [Deny]
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE']
        resources: ['persistentvolumeclaims']
    namespaceSelector:
      matchExpressions:
        - key: tenancy.example.com/tenant
          operator: Exists
  variables:
    - name: tenant
      expression: "namespaceObject.metadata.labels['tenancy.example.com/tenant']"
  validations:
    - expression: "object.spec.?storageClassName.orValue('').startsWith(variables.tenant + '-')"
      messageExpression: "'PVCs in tenant ' + variables.tenant + ' must name a storage class that starts with ' + variables.tenant + '-'"
```

Apply the node policy:

```console
$ kubectl apply -f tenant-dedicated-nodes.yaml
```

Apply the storage policy:

```console
$ kubectl apply -f tenant-storage-class.yaml
```

Confirm both compiled. The `READY` column must read `true`:

```console
$ kubectl get vpol
```

Kyverno also applies a pod policy to Deployments and other pod controllers, so the tenant sees the denial at `kubectl apply`, not later as missing pods. In the lab, with one worker labeled and tainted for `team-b` as [Keep a Tenant on Its Own Nodes](#keep-a-tenant-on-its-own-nodes) shows, a `team-a` Deployment that tolerated `team-b`'s taint was refused:

```text
admission webhook "vpol.validate.kyverno.svc-fail" denied the request: Policy tenant-dedicated-nodes failed: Pods in tenant team-a may tolerate only their own dedicated nodes.
```

A `team-a` Deployment with the toleration `{operator: Exists}` was refused with the first message, a `team-a` PVC that named `standard` was refused by the storage policy, and the same Deployment in `team-b` was admitted and scheduled on the dedicated node.

Add the direct-placement test before you treat dedicated nodes as a tenancy boundary. As a `team-a` user, create a pod that meets `restricted` and sets `spec.nodeName` to one of `team-b`'s nodes. The request must be denied:

```text
admission webhook "vpol.validate.kyverno.svc-fail" denied the request: Policy tenant-dedicated-nodes failed: Pods in tenant namespaces may not set spec.nodeName, which bypasses the scheduler and node taints. Use a nodeSelector.
```

A tenant could also bind an existing pod to a node through the `pods/binding` subresource. The built-in `edit` role does not grant that; confirm that no other role a tenant holds does. The answer must be `no`:

```console
$ kubectl auth can-i create pods --subresource=binding -n team-a --as alice --as-group team-a-devs
```

Roll new policies out in `Audit` mode first and switch to `Deny` once the reports are clean, as [the Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) describes. If you need to create the baseline objects in every new namespace from inside the cluster, Kyverno's `GeneratingPolicy` can do it; [the Kyverno manual](/docs/kyverno/#generate) shows a default-deny and quota generator. This manual uses GitOps for that job instead, so the baseline lives in Git with every other change. [The OPA manual](/docs/opa/) covers Gatekeeper, which can enforce the same rules with Rego.

## Group Namespaces Into Tenants With Capsule

The namespace-per-tenant baseline has two limits. Only an administrator can create namespaces, so every new namespace is a ticket to the platform team. And each namespace has its own quota, so a tenant with five namespaces gets five times the cap. Capsule removes both. A Capsule `Tenant` is a cluster-scoped object that groups namespaces. Its owners may create namespaces themselves, and Capsule's webhooks apply the tenant's rules to every namespace it owns.

### Create a Tenant

Save this as `tenant-blue.yaml`. User `alice` owns tenant `blue`, may create up to three namespaces, may use only the `standard` StorageClass, and shares one CPU and memory cap across all of the tenant's namespaces:

```yaml
apiVersion: capsule.clastix.io/v1beta2
kind: Tenant
metadata:
  name: blue
spec:
  owners:
    - kind: User
      name: alice
  namespaceOptions:
    quota: 3                 # maximum number of namespaces
  storageClasses:
    allowed:
      - standard
  rules:
    - quota:
        - name: compute      # one cap shared by every namespace in the tenant
          hard:
            requests.cpu: "4"
            requests.memory: 8Gi
            pods: "40"
```

Apply it:

```console
$ kubectl apply -f tenant-blue.yaml
```

Check its state. `READY` must be `True`:

```console
$ kubectl get tenant blue
```

### Let a Tenant Owner Create Namespaces

Capsule acts only on users in the groups listed under `manager.options.users`, which is `projectcapsule.dev` in the values above. In production, your identity provider puts tenant owners in that group. In the lab, impersonate it. Create a namespace as `alice`:

```console
$ kubectl create namespace blue-dev --as alice --as-group projectcapsule.dev
```

Capsule labels the namespace `capsule.clastix.io/tenant=blue` and binds `alice` to the `admin` role in it. With `forceTenantPrefix: true`, a name without the tenant prefix is refused:

```text
Error from server (Forbidden): admission webhook "namespaces.mutating.projectcapsule.dev" denied the request: The Namespace name must start with 'blue-' when ForceTenantPrefix is enabled in the Tenant.
```

A fourth namespace, past `quota: 3`, is refused with `Cannot exceed Namespace quota: please, reach out to the system administrators`. A PVC that names a StorageClass outside `allowed` is refused with `Storage Class fast-ssd is forbidden for the current Tenant. Allowed values: standard`.

The shared cap appears as a `GlobalResourceQuota`, named `<tenant>-<quota-name>`. List them and the namespaces each one covers:

```console
$ kubectl get globalresourcequotas
```

### Capsule Isolation Scope and Limits

Capsule changes who may create namespaces and adds rules across a tenant's namespaces. It does not give a tenant its own CRDs or API server: tenants still share every cluster-scoped object. Three more points:

- A tenant owner cannot list namespaces with plain `kubectl`, because listing namespaces is a cluster-wide right. `kubectl get namespaces --as alice` returns `Forbidden`. The separate Capsule Proxy project sits in front of the API server and filters such lists down to the tenant's own objects.
- `spec.nodeSelector` on a Tenant sets the `scheduler.alpha.kubernetes.io/node-selector` annotation on its namespaces. That annotation works only when the `PodNodeSelector` admission plugin is enabled on the API server, and it is not enabled by default. Without it, pods schedule on any node. Use taints, tolerations and the Kyverno policy above instead, or check your distribution.
- Capsule's API is changing. In v0.15, the Tenant fields `resourceQuotas`, `limitRanges` and `networkPolicies` are deprecated in favor of `rules` (for quotas) and replications (`TenantResource` objects that copy any object into the tenant's namespaces). Write new tenants with the new fields, and read the release notes before each upgrade.

## Give a Tenant Its Own Control Plane With vCluster

When tenants need their own CRDs, their own cluster-scoped objects or cluster-admin rights, namespaces are not enough. vCluster gives each tenant a **virtual cluster**: a real Kubernetes API server and data store running as pods in one host namespace. The tenant talks to the virtual API server and sees a whole cluster. A component called the **syncer** copies the objects that must run for real, mainly pods, Services, PVCs, ConfigMaps and Secrets, into the host namespace. The host's scheduler and nodes run them.

For example, a tenant installs a CRD named `widgets.example.com` in its virtual cluster. The host cluster never sees it, so another tenant can install a different version of the same CRD in its own virtual cluster.

### Connect to the Virtual Cluster

Run one command inside the virtual cluster without changing your kubeconfig:

```console
$ vcluster connect team-c --namespace team-c -- kubectl get namespaces
```

The output shows a fresh cluster with its own `default` and `kube-system` namespaces. To work inside the virtual cluster for longer, connect without a command. This switches the current context of the kubeconfig file `kubectl` uses to a new context named `vcluster_team-c_team-c_<host-context>`. On a workstation with Docker, the CLI also starts a background proxy container to reach the virtual API server:

```console
$ vcluster connect team-c --namespace team-c
```

Return to the host context, and confirm with `kubectl config current-context` before you change anything on the host:

```console
$ vcluster disconnect
```

### See What the Host Sees

Create a namespace and a Deployment inside the virtual cluster:

```console
$ vcluster connect team-c --namespace team-c -- kubectl create namespace demo
```

Create the Deployment:

```console
$ vcluster connect team-c --namespace team-c -- kubectl -n demo create deployment web --image=registry.k8s.io/e2e-test-images/agnhost:2.68.0 -- /agnhost netexec --http-port=8080
```

Now list pods in the host namespace:

```console
$ kubectl get pods -n team-c
```

The host shows the control plane pod `team-c-0` and one pod per virtual pod, renamed `<pod>-x-<virtual-namespace>-x-<vcluster>`, for example `web-<hash>-x-demo-x-team-c`. Everything the tenant runs lands in one host namespace, so the host's quota, LimitRange, Pod Security labels and NetworkPolicies on `team-c` limit the whole virtual cluster. That is how you contain a vCluster tenant: put the baseline from [Deploy Multi-Tenancy](#deploy-multi-tenancy) on the host namespace, with the two adjustments in [Contain a Virtual Cluster With the Host Baseline](#contain-a-virtual-cluster-with-the-host-baseline).

In the lab, the settings in `vcluster.yaml` did three things on the host: created a ResourceQuota and LimitRange named `vc-team-c`; created NetworkPolicies that blocked a pod in another namespace from reaching the virtual cluster's pods while those pods still reached each other; and made the virtual cluster list only a placeholder node for each node its pods run on, with no real node details.

Prove that a CRD stays inside the virtual cluster. Save this minimal CRD as `widget-crd.yaml`:

```yaml
apiVersion: apiextensions.k8s.io/v1
kind: CustomResourceDefinition
metadata:
  name: widgets.example.com
spec:
  group: example.com
  names:
    kind: Widget
    plural: widgets
    singular: widget
  scope: Namespaced
  versions:
    - name: v1
      served: true
      storage: true
      schema:
        openAPIV3Schema:
          type: object
          x-kubernetes-preserve-unknown-fields: true
```

Apply it inside the virtual cluster:

```console
$ vcluster connect team-c --namespace team-c -- kubectl apply -f widget-crd.yaml
```

Ask the host cluster for the same CRD:

```console
$ kubectl get crd widgets.example.com
```

The host answers `NotFound`.

### Contain a Virtual Cluster With the Host Baseline

The baseline fits a virtual cluster's host namespace with two adjustments:

- Leave out the baseline LimitRange. It allows at most `2Gi` of memory per container, and the vCluster control plane container sets a `4Gi` limit by default. With `policies.resourceQuota.enabled: true`, vCluster creates its own LimitRange, named `vc-<name>`.
- Keep the `restricted` Pod Security label. The `security` and `securityContext` settings in the lab's `vcluster.yaml` from [Install vCluster](#install-vcluster) make the control plane and its CoreDNS pod meet that profile; by default the `syncer` container runs as root and the `kubernetes` init container keeps all Linux capabilities.

With these settings and the baseline's default-deny NetworkPolicies in place, the lab's virtual cluster started, its CoreDNS pod ran, and pods inside it reached each other through a virtual Service. The tenant's own pods must also meet `restricted`: a Deployment created inside the virtual cluster without the required security context stayed `Pending`, as [Pods in a vCluster Stay Pending](#pods-in-a-vcluster-stay-pending) describes. If the control plane itself never starts, see [The vCluster Control Plane Never Starts in a Baseline Namespace](#the-vcluster-control-plane-never-starts-in-a-baseline-namespace).

### Know the Limits and the License

A virtual cluster isolates the control plane. It does not isolate the data plane: the tenant's pods still share the host's nodes, kernel and CNI. Combine it with Pod Security, NetworkPolicy and dedicated nodes for hard multi-tenancy.

vCluster 0.38.0 runs Kubernetes v1.36.6 inside the virtual cluster by default (the `controlPlane.distro.k8s.image` value), which can differ from the host version. Its data store defaults to an embedded SQLite database on a PVC (`data-team-c-0` in the lab). The core project is Apache 2.0. Some features, such as embedded etcd for a highly available virtual control plane and syncing custom resources, need a license from vCluster Labs; the company's free tier provides several of them after you register with its vCluster Platform. Check the "OSS vs Free" page in the vCluster documentation before you design around a feature.

## Other Ways to Isolate Tenants

Three more options complete the picture. Each answers a different need.

### The Hierarchical Namespace Controller Is Archived

The Hierarchical Namespace Controller (HNC) let a namespace have child namespaces that inherited its RBAC and policies, and let teams create subnamespaces without cluster rights. It was a Kubernetes SIG subproject. Its repository has moved to the `kubernetes-retired` organization and is archived (read-only), and its last release is v1.1.0 from June 2023. Do not start new work on HNC. If you run it, plan a move: Capsule covers self-service namespaces and shared rules, and GitOps covers inherited baselines.

### Kamaji Hosts Real Control Planes for Tenants

Kamaji runs a dedicated Kubernetes control plane for each tenant as pods in a **management cluster**, using unmodified upstream components. You declare a `TenantControlPlane` object; Kamaji starts its API server, controller manager and scheduler, and stores its state in a `DataStore`: etcd, MySQL or PostgreSQL, or NATS (experimental). Several tenant control planes can share one data store unless you mark it exclusive. The tenant's worker nodes are separate machines, virtual or physical, that join only that tenant's control plane.

Unlike vCluster, the tenant gets its own nodes, so the data plane is isolated too. You run more: a management cluster, data stores, and worker machines for every tenant. The open source project publishes monthly edge releases (`<year>.<month>.<n>-edge`); stable releases and their charts come only by subscription from the company that maintains it. Pin an exact edge tag and test each one before you roll it out.

### A Cluster per Tenant

The strongest isolation is a separate cluster for each tenant. Nothing is shared but the network and your platform team. It suits tenants with legal or contract separation, different Kubernetes versions, or the right to cluster-admin. It costs the most: a control plane per tenant, idle capacity in every cluster, and every upgrade done many times. Manage the fleet declaratively with GitOps so that each cluster is one entry in Git, as [the Argo CD manual](/docs/argocd/#register-clusters-to-deploy-to) and [the Flux manual](/docs/flux/) describe.

## Onboard Tenants Through GitOps

A tenant should arrive by a pull request, not a ticket. The platform team keeps one template, the baseline, and each tenant is a few lines that fill it in. GitOps tools such as [Argo CD](/docs/argocd/) and [Flux](/docs/flux/) apply every merged change, so the cluster always matches Git. This is a golden path in the sense of [the Platform Engineering manual](/docs/platform_engineering/#golden-paths-not-mandates): the safe way is also the fastest way to get a namespace.

### Turn the Baseline Into a Template

Kustomize, built into `kubectl`, can stamp out one baseline per tenant. Lay out the repository like this:

```text
tenants-repo/
  base/
    kustomization.yaml
    tenant.yaml          # the baseline, with the tenant name left out
  tenants/
    team-c/
      kustomization.yaml # one small file per tenant
```

`base/tenant.yaml` is `tenant-team-a.yaml` with three changes: the Namespace is named `tenant`, the tenant label and every `namespace:` field are removed, and the RoleBinding subject is `tenant-devs`. `base/kustomization.yaml` lists it:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - tenant.yaml
```

Each tenant's file sets the namespace, adds the tenant label to every object, and patches the group name and any quota that differs. Save it as `tenants/team-c/kustomization.yaml`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: team-c                  # also renames the Namespace object
labels:
  - pairs:
      tenancy.example.com/tenant: team-c
resources:
  - ../../base
patches:
  - target:
      kind: RoleBinding
      name: tenant-edit
    patch: |-
      - op: replace
        path: /subjects/0/name
        value: team-c-devs
  - target:
      kind: ResourceQuota
      name: tenant-quota
    patch: |-
      - op: replace
        path: /spec/hard/requests.cpu
        value: "4"
      - op: replace
        path: /spec/hard/limits.cpu
        value: "8"
```

Raise a request cap and its limit cap together. A quota whose `requests.cpu` is above its `limits.cpu` makes `kubectl apply` print a warning, and the lower cap still decides.

Render a tenant before you merge it, and read the output:

```console
$ kubectl kustomize tenants/team-c
```

The output names the namespace `team-c`, puts every object in it, labels each one `tenancy.example.com/tenant: team-c`, binds `team-c-devs`, and sets `requests.cpu: "4"` and `limits.cpu: "8"`. The DNS policy keeps its `kube-system` selector, because the `labels` field does not change selectors.

### Apply Every Tenant Directory Automatically

With Argo CD, an ApplicationSet creates one Application for each directory under `tenants/`. Adding a tenant is then a new directory and a merged pull request:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: tenants
  namespace: argocd
spec:
  goTemplate: true
  goTemplateOptions: ["missingkey=error"]
  syncPolicy:
    preserveResourcesOnDeletion: true  # deleting a generated Application leaves the tenant's objects in place
    applicationsSync: create-update    # a removed directory does not delete its Application
  generators:
    - git:
        repoURL: https://git.example.test/platform/tenants-repo.git
        revision: main
        directories:
          - path: tenants/*
  template:
    metadata:
      name: 'tenant-{{.path.basename}}'
    spec:
      project: platform-tenancy
      source:
        repoURL: https://git.example.test/platform/tenants-repo.git
        targetRevision: main
        path: '{{.path.path}}'
      destination:
        server: https://kubernetes.default.svc
      syncPolicy:
        automated:
          prune: false     # an object removed from a tenant's directory is not deleted
          selfHeal: true   # put back a quota or policy someone changed by hand
```

Three settings protect a tenant's Namespace, and each covers a different deletion:

- `template.spec.syncPolicy.automated.prune: false` stops Argo CD from deleting an object, such as the Namespace, that disappears from a tenant's directory while its Application still exists.
- `spec.syncPolicy.applicationsSync: create-update` stops the ApplicationSet controller from deleting a generated Application when its directory disappears. A `--policy` setting on the ApplicationSet controller takes precedence over this field, so check the controller's policy and policy-override settings before you rely on it.
- `spec.syncPolicy.preserveResourcesOnDeletion: true` stops the deletion of a generated Application, for any reason, from deleting the tenant's objects. Without it, the Application's resource finalizer deletes the Namespace, and with it every object and PVC the tenant had, whatever the prune setting says.

Prove the behavior with a disposable tenant before you rely on it: remove its directory, and separately delete the ApplicationSet in a test cluster, then confirm the tenant's Namespace is still there. Offboard on purpose instead, as [Offboard a Tenant](#offboard-a-tenant) describes.

The tenants themselves deploy through the same GitOps tool, limited to their namespaces. In Argo CD, give each tenant a Project that allows only its own repositories and destination namespaces, as [the Argo CD manual](/docs/argocd/#limit-teams-with-projects-and-rbac) shows. In Flux, the multi-tenancy lockdown sets `--no-cross-namespace-refs=true` on the controllers, `--no-remote-bases=true` on the kustomize-controller, and `--default-service-account=default` on the kustomize-controller and helm-controller, so a tenant's Kustomization runs with the tenant's own service account and its own namespace rights.

## Attribute Cost and Usage by Tenant

Tenants share nodes, so the cloud bill or the hardware budget arrives for the whole cluster. To charge each tenant, or to show each tenant what it uses, you attribute usage by the tenant label.

Decide first what you charge for. **Requests** are what a tenant reserved: capacity nobody else could use, even if it sat idle. **Usage** is what it consumed. A fair rule charges each pod the larger of its request and its usage, so a tenant pays for what it blocked and for what it burned.

The two numbers come from different sources. Scrape kube-state-metrics, the exporter that turns Kubernetes objects into metrics, for declared requests and tenant labels. Scrape the kubelet's cAdvisor metrics separately for measured CPU and memory usage, then join both to the tenant label. kube-state-metrics exports namespace labels only when you allow them. Start it with this flag so the tenant label appears on the `kube_namespace_labels` metric:

```text
--metric-labels-allowlist=namespaces=[tenancy.example.com/tenant]
```

The exporter rewrites the label as `label_tenancy_example_com_tenant`. This PromQL query sums CPU requests by tenant, by joining each namespace's requests to its tenant label:

```text
sum by (label_tenancy_example_com_tenant) (
  sum by (namespace) (kube_pod_container_resource_requests{resource="cpu"})
  * on (namespace) group_left(label_tenancy_example_com_tenant)
  kube_namespace_labels
)
```

Replace `cpu` with `memory` for memory requests. This query shows requests only. For measured CPU usage, join the cAdvisor usage rate to the same label:

```text
sum by (label_tenancy_example_com_tenant) (
  sum by (namespace) (rate(container_cpu_usage_seconds_total{container!=""}[5m]))
  * on (namespace) group_left(label_tenancy_example_com_tenant)
  kube_namespace_labels
)
```

Use `container_memory_working_set_bytes{container!=""}`, without `rate`, for memory usage. [The Observability manual](/docs/observability/) and [the Prometheus manual](/docs/prometheus/) cover the stack that stores these metrics.

To turn usage into money, OpenCost, a CNCF Incubating project, combines the same metrics with node prices and reports cost by namespace, label or controller. Whatever tool you use, three rules keep the numbers honest:

- Every tenant namespace carries the tenant label, set by the platform and not editable by the tenant.
- Shared costs (control plane, monitoring, idle capacity) are split by a written rule, such as in proportion to requests.
- Tenants see their own numbers every month, so the report changes behavior before the bill does.

## Operate a Shared Cluster

Once tenants are live, most of the work is keeping the boundary in place while the cluster changes underneath it.

### Upgrade Without Breaking Tenants

A Kubernetes upgrade changes the Pod Security profiles. Each tenant namespace pins its profile version (`enforce-version: v1.37`), so an upgrade does not suddenly reject running workloads. Move the pin forward one version at a time, after a server-side dry run of the label change shows no warnings, as [the Kubernetes Security manual](/docs/kubernetes_security/#roll-out-a-profile-without-breaking-workloads) describes.

Upgrade Capsule with `helm upgrade` and the same values file. The chart manages the CRDs (`crds.install: true`), so a chart upgrade also changes the `Tenant` definition; read the release notes for deprecated Tenant fields first. Upgrade a virtual cluster with `vcluster create <name> --namespace <namespace> --values vcluster.yaml --chart-version <new-version> --upgrade` or `helm upgrade` on the same release, one virtual cluster first, because each one is a control plane its tenant depends on.

Admission webhooks (Capsule, Kyverno) sit in the path of every tenant request. When one is down and fails closed, every tenant's deploys stop. Run them with more than one replica, give them `platform-critical` priority, and watch them as you watch the API server. [The Kyverno manual](/docs/kyverno/#webhook-timeout-breaks-all-deploys) covers the recovery when a webhook blocks the cluster.

### Offboard a Tenant

Removing a tenant is a destructive change. Warning: the next command deletes the namespace and every object in it, including PVCs; with a `Delete` reclaim policy, their data is destroyed:

```console
$ kubectl delete namespace team-a
```

Then find what the namespace did not hold. List cluster-scoped leftovers by the tenant label, such as PersistentVolumes kept by a `Retain` policy, StorageClasses and PriorityClasses created for the tenant:

```console
$ kubectl get pv,storageclass,priorityclass -l tenancy.example.com/tenant=team-a
```

Remove the tenant's group from your identity provider and its directory from the tenants repository. `vcluster delete <name> --namespace <namespace>` removes a virtual cluster, including the PVC that holds its data store, and also deletes the host namespace when the CLI created it. Back up anything the tenant needs before you run it.

### Run Tenants on a Disconnected Cluster

Tenancy itself needs no outside network: RBAC, quotas, NetworkPolicy and admission all run inside the cluster. The tools need their images. Mirror the Capsule controller image, the vCluster image you chose (`vcluster-oss` or `vcluster-pro`), the Kubernetes image that runs inside each virtual cluster (`ghcr.io/loft-sh/kubernetes`), and the CoreDNS image it starts. Each vCluster release publishes an `images.txt` list and a `download-images.sh` script for this. Set `controlPlane.advanced.defaultImageRegistry` in `vcluster.yaml` to your registry. A licensed vCluster needs to reach the vCluster Platform for its license check, so confirm how your tier works offline before you rely on it. [The Zarf manual](/docs/zarf/) covers packaging images for disconnected sites.

## Failure Modes and Fixes

Each entry starts from what you or a tenant sees. Before you change anything, find which tenant is affected and which boundary failed: see, change or starve.

### One Tenant Consumes the Whole Cluster

Symptom: other tenants' pods stay `Pending` with `Insufficient cpu` or `Insufficient memory`, and one namespace has many more pods than usual. Likely causes, in order: the namespace has no ResourceQuota; the quotas add up to more than the cluster holds; or the pods have no requests, so the scheduler packed nodes that are now overloaded. Find the namespaces with the most CPU requested:

```console
$ kubectl get pods -A -o jsonpath='{range .items[*]}{.metadata.namespace}{" "}{.spec.containers[*].resources.requests.cpu}{"\n"}{end}'
```

List the namespaces that have a quota; any tenant namespace missing from the list is unbounded:

```console
$ kubectl get resourcequota -A
```

Add the baseline quota and LimitRange to the namespace, then scale the tenant down to fit. If every quota is in place, compare the sum of quotas with node capacity and reduce the overcommit. If a tenant needs guaranteed room, move it to dedicated nodes.

### One Tenant Can See Another Tenant's Resources

Symptom: a member of `team-a` can list pods, Secrets or ConfigMaps in `team-b`. Likely causes: a ClusterRoleBinding grants a namespaced role cluster-wide; the user is in a second group that has wider rights; or a service account in `team-a` holds a binding in `team-b`. Ask the API server what the user may do in the other namespace:

```console
$ kubectl auth can-i --list -n team-b --as alice --as-group team-a-devs
```

Find every ClusterRoleBinding that names the group:

```console
$ kubectl get clusterrolebindings -o jsonpath='{range .items[?(@.subjects[0].name=="team-a-devs")]}{.metadata.name}{"\n"}{end}'
```

That filter checks the first subject only; for bindings with several subjects, read `kubectl get clusterrolebindings -o yaml`. Replace the ClusterRoleBinding with a RoleBinding in the tenant's namespace, and remove the user from groups they do not need. [The Kubernetes Security manual](/docs/kubernetes_security/#check-who-can-do-what) shows more ways to find who holds a permission.

### CRDs and Cluster-Scoped Objects Leak Across Tenants

Symptom: one tenant installs or upgrades an operator, and another tenant's custom resources break, or a tenant's Helm chart fails with an error that a CRD or ClusterRole already exists and belongs to another release. Cause: CRDs, ClusterRoles, webhooks and other cluster-scoped objects exist once per cluster, so every tenant shares them. List the CRDs and when each was created:

```console
$ kubectl get crd --sort-by=.metadata.creationTimestamp
```

Find which Helm release owns a CRD:

```console
$ kubectl get crd <crd-name> -o jsonpath='{.metadata.annotations.meta\.helm\.sh/release-namespace}{" "}{.metadata.annotations.meta\.helm\.sh/release-name}{"\n"}'
```

Fix the ownership, not the symptom. Make the platform team the only installer of CRDs and operators, with one version for the cluster, and remove any tenant right to create cluster-scoped objects. When tenants need different versions of the same CRD, give them virtual clusters or separate clusters.

### NetworkPolicy Has No Effect

Symptom: you applied the default deny, and `team-a` still reaches `team-b`. Likely causes, in order: the CNI plugin does not enforce NetworkPolicy; the policy's namespace or selector is wrong; or an allow policy in the target namespace admits the traffic. Find the CNI plugin from its pods:

```console
$ kubectl get pods -n kube-system -o wide
```

Look for the plugin's DaemonSet pods, such as `cilium`, `calico-node` or `kindnet`. A bare Flannel install, for example, accepts every policy and enforces none. Then list every policy in the target namespace:

```console
$ kubectl get networkpolicy -n team-b
```

Install or enable a CNI that enforces NetworkPolicy, fix the selector, or remove the wide allow. Then repeat the connection test in [Prove One Tenant Cannot Reach Another Tenant's Pods](#prove-one-tenant-cannot-reach-another-tenants-pods). Never accept a policy as working because the API server stored it. [The Kubernetes Security manual](/docs/kubernetes_security/#networkpolicy-has-no-effect) covers selector mistakes in detail.

### A Deploy Stops Short With a Quota Error

Symptom: `kubectl apply` or `kubectl scale` succeeds, but the Deployment shows fewer ready pods than desired, such as `8/25`, and the tenant sees no error. Cause: quota rejects pods, not Deployments. The ReplicaSet records each refused pod as an event, and the cap reached is often not the one the tenant expects. In the lab, the LimitRange default limit of `500m` CPU used up `limits.cpu` long before the pod cap. Read the events:

```console
$ kubectl -n <namespace> get events --field-selector reason=FailedCreate
```

Read used against hard for every cap:

```console
$ kubectl describe quota -n <namespace>
```

The event names the resource, the amount requested, used and allowed: `exceeded quota: tenant-quota, requested: limits.cpu=500m, used: limits.cpu=4, limited: limits.cpu=4`. Fix it in one of three ways: set real requests and limits on the containers instead of the LimitRange defaults, raise that one cap, or scale down. A different message, `must specify limits.cpu` or `must specify requests.memory`, means the namespace has a quota but no LimitRange to fill in defaults; apply the baseline LimitRange. [The Kubernetes Security manual](/docs/kubernetes_security/#pods-rejected-by-a-quota) covers the other quota messages.

### Pods in a vCluster Stay Pending

Symptom: inside the virtual cluster, pods stay `Pending` with no node, and the host namespace shows no matching `-x-` pods. Cause: the syncer tried to create the pod on the host and the host refused it. Host admission applies to every synced pod: the host's Pod Security labels, quotas, Kyverno or Capsule policies and the PriorityClass admission plugin. Read the syncer's log. The container is named `syncer`:

```console
$ kubectl logs -n team-c team-c-0 -c syncer --tail=200
```

Look for lines that start `error syncing Pod`. In the lab, the host's default PriorityClass, `tenant-standard` with `preemptionPolicy: Never`, made every synced pod fail:

```text
error syncing Pod demo/web-<hash> to host cluster: create object: pods "web-<hash>-x-demo-x-team-c" is forbidden: the string value of PreemptionPolicy (PreemptLowerPriority) must not be provided in pod spec; priority admission controller computed Never from the given PriorityClass name
```

The virtual cluster had computed a different preemption policy than the host. The fix was `sync.fromHost.priorityClasses.enabled: true`, so the virtual cluster uses the host's classes, followed by an upgrade and deleting the stuck pods inside the virtual cluster so they are re-created.

For other refusals, the message names the rule. When the host namespace enforces `restricted`, a pod without the required security context fails like this:

```text
error syncing Pod demo/bad-<hash> to host cluster: create object: pods "bad-<hash>-x-demo-x-team-c" is forbidden: violates PodSecurity "restricted:v1.37": allowPrivilegeEscalation != false ...
```

The tenant must add the security context to its pod spec; the virtual cluster shows the pod as `Pending` with no further detail, so give tenants a way to read these log lines. `exceeded quota` means the host quota from `policies.resourceQuota` is full.

### The vCluster Control Plane Never Starts in a Baseline Namespace

Symptom: after `vcluster create` or `helm install`, the StatefulSet never gets a ready pod in a host namespace that carries the tenant baseline. Read the StatefulSet's events:

```console
$ kubectl -n team-c describe statefulset team-c
```

Two messages point to the two causes. `maximum memory usage per Container is 2Gi, but limit is 4Gi` means the baseline LimitRange is still in the namespace; remove it and let vCluster create its own. A Pod Security violation of `restricted` means `vcluster.yaml` lacks the `security` and `securityContext` settings from [Install vCluster](#install-vcluster); add them and upgrade the virtual cluster.

### Objects Created in a vCluster Never Reach the Host

Symptom: an Ingress, a custom resource or a Secret exists inside the virtual cluster, but nothing happens on the host. Cause: the syncer copies only the kinds that are enabled in `sync.toHost`. Pods, Services, PVCs, and the ConfigMaps and Secrets that pods use are on by default. Ingresses, NetworkPolicies and custom resources are off in chart 0.38.0. A NetworkPolicy the tenant writes inside the virtual cluster therefore restricts nothing on the host until you enable `sync.toHost.networkPolicies`. Show the values the virtual cluster runs with:

```console
$ helm get values team-c -n team-c
```

Enable the kind under `sync.toHost` in `vcluster.yaml` and upgrade the virtual cluster. Syncing custom resources needs a licensed feature in current releases; check the vCluster documentation for your tier.

### Capsule Install Fails With No Matches for Kind Certificate

Symptom: `helm install` of Capsule fails with `no matches for kind "Certificate" in version "cert-manager.io/v1"`. Cause: by default the chart asks cert-manager for its webhook certificate, and cert-manager is not installed. Check for its CRDs:

```console
$ kubectl get crd certificates.cert-manager.io
```

Install cert-manager first, as [the cert-manager manual](/docs/cert_manager/) shows, or set `certManager.generateCertificates: false`, `tls.enableController: true` and `tls.create: true` so Capsule creates its own certificate.

## Choosing a Tenancy Model

Choose by the answer to the first question: who must not affect whom, and how badly. Start at the cheapest model that answers it, and move one step only when a tenant's needs force it.

| | Namespace per Tenant | Capsule | vCluster | Separate Clusters |
| --- | --- | --- | --- | --- |
| Control plane isolation | RBAC per namespace; shared CRDs and cluster-scoped objects | Same, plus tenant-wide rules and self-service namespaces | Own API server and data store; own CRDs | Complete |
| Data plane isolation | Shared nodes, kernel and CNI unless you add dedicated nodes | Same as namespaces | Same as namespaces | Complete |
| Noisy-neighbor protection | Quota per namespace, PriorityClasses, dedicated nodes | Adds one quota across all of a tenant's namespaces | Host quota on the virtual cluster's namespace | Complete, at the price of idle capacity |
| Cost | Lowest | Low: one operator | Medium: a control plane pod and data store per tenant | Highest: a full control plane and spare nodes per tenant |
| Operations | Platform team creates every namespace | Tenants create namespaces; you run Capsule's webhooks | You upgrade and back up every virtual cluster | You upgrade, patch and monitor every cluster |
| Fits | Teams in one organization, few namespaces each | Many teams that create their own namespaces | Tenants that need CRDs, operators or cluster-admin | Untrusting customers, legal separation, different versions |

Kamaji sits between vCluster and separate clusters: each tenant gets a real control plane and its own worker nodes, while you run all the control planes from one management cluster. It suits a provider that sells Kubernetes clusters to customers.

Models combine. A common design runs Capsule for internal teams and gives one team a virtual cluster inside its tenant when it needs its own operators, all on the same host cluster.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `kind create cluster --name tenancy-lab --config kind-config.yaml --kubeconfig ./tenancy-lab.kubeconfig` | Lab cluster that does not touch your default kubeconfig |
| `kubectl config current-context` | Confirm which cluster you are about to change |
| `kubectl api-resources --namespaced=false` | List the cluster-scoped kinds every tenant shares |
| `kubectl apply -f tenant-team-a.yaml` | Apply one tenant's baseline |
| `kubectl auth can-i <verb> <resource> -n <namespace> --as <user> --as-group <group>` | Test what a tenant member may do |
| `kubectl auth can-i --list -n <namespace> --as <user> --as-group <group>` | Every right a tenant member holds in a namespace |
| `kubectl exec -n <namespace> deploy/web -- /agnhost connect <host>:<port> --timeout=3s` | Prove a connection is allowed or blocked |
| `kubectl describe quota -n <namespace>` | Used against hard for every cap |
| `kubectl -n <namespace> get events --field-selector reason=FailedCreate` | Pods refused by quota or admission |
| `kubectl taint node <node> tenancy.example.com/dedicated=<tenant>:NoSchedule` | Dedicate a node to one tenant |
| `kubectl get vpol` | Kyverno policies and whether they are ready |
| `helm install capsule projectcapsule/capsule --version 0.15.2 --namespace capsule-system --create-namespace -f capsule-values.yaml` | Install Capsule |
| `kubectl get tenants` | Capsule tenants, namespace counts and state |
| `kubectl create namespace <tenant>-<name> --as <owner> --as-group projectcapsule.dev` | Create a namespace as a tenant owner (lab impersonation) |
| `kubectl get globalresourcequotas` | Capsule quotas shared across a tenant's namespaces |
| `vcluster create <name> --namespace <namespace> --values vcluster.yaml --chart-version 0.38.0 --connect=false` | Create a virtual cluster |
| `helm install <name> loft/vcluster --version 0.38.0 --namespace <namespace> --create-namespace -f vcluster.yaml` | Create a virtual cluster with Helm |
| `vcluster list` | Virtual clusters and their status |
| `vcluster connect <name> --namespace <namespace> -- kubectl get namespaces` | Run one command inside a virtual cluster |
| `kubectl logs -n <namespace> <name>-0 -c syncer --tail=200` | Why virtual pods do not reach the host |
| `vcluster delete <name> --namespace <namespace>` | Remove a virtual cluster |
| `kubectl kustomize tenants/<tenant>` | Render a tenant from the GitOps template |
| `kind delete cluster --name tenancy-lab --kubeconfig ./tenancy-lab.kubeconfig` | Remove the lab |

| Setting | Where | Meaning |
| --- | --- | --- |
| `pod-security.kubernetes.io/enforce: restricted` | Namespace label | Reject pods that do not meet the restricted profile |
| `preemptionPolicy: Never` | PriorityClass | Pods wait for room and never evict others |
| `<class>.storageclass.storage.k8s.io/requests.storage` | ResourceQuota | Storage cap for one StorageClass |
| `manager.options.users` | Capsule values | Groups whose members Capsule treats as tenant users |
| `manager.options.forceTenantPrefix` | Capsule values | Tenant namespaces must start with `<tenant>-` |
| `certManager.generateCertificates` | Capsule values | `true` (default) needs cert-manager |
| `controlPlane.statefulSet.image.repository` | vCluster values | `loft-sh/vcluster-pro` (default) or `loft-sh/vcluster-oss` |
| `policies.resourceQuota.enabled` | vCluster values | Host quota and LimitRange on the virtual cluster's namespace |
| `policies.networkPolicy.enabled` | vCluster values | Host NetworkPolicies that isolate the virtual cluster |
| `sync.fromHost.priorityClasses.enabled` | vCluster values | Use host PriorityClasses inside the virtual cluster |

## Sources

- [Kubernetes multi-tenancy](https://kubernetes.io/docs/concepts/security/multi-tenancy/): soft and hard tenancy, multi-team and multi-customer use cases, control plane and data plane isolation.
- [Kubernetes resource quotas](https://kubernetes.io/docs/concepts/policy/resource-quotas/): quota keys, per-StorageClass storage quotas, and quota scopes by PriorityClass.
- [Kubernetes pod priority and preemption](https://kubernetes.io/docs/concepts/scheduling-eviction/pod-priority-preemption/): PriorityClass, `globalDefault` and `preemptionPolicy: Never`.
- [Kubernetes taints and tolerations](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/): taint effects and the empty-key `Exists` toleration.
- [Kubernetes network policies](https://kubernetes.io/docs/concepts/services-networking/network-policies/): default deny and enforcement by the network plugin.
- [kind releases](https://github.com/kubernetes-sigs/kind/releases): v0.33.0 node image and digest, and NetworkPolicy support in kindnet since v0.24.0.
- [Capsule installation](https://projectcapsule.dev/docs/operating/setup/installation/) and [Capsule releases](https://github.com/projectcapsule/capsule/releases): v0.15.2, the chart repository and OCI location, and the cert-manager requirement.
- [`projectcapsule/capsule` Helm chart](https://artifacthub.io/packages/helm/projectcapsule/capsule): chart 0.15.2 and its values, including `manager.options.users`.
- [Capsule tenant rules](https://projectcapsule.dev/docs/tenants/rules/) and [Capsule tenant enforcement](https://projectcapsule.dev/docs/tenants/enforcement/): rule-based quotas, StorageClass and PriorityClass lists, and the `PodNodeSelector` requirement.
- [Capsule on cncf.io](https://www.cncf.io/projects/capsule/): CNCF Sandbox since 2022-12-13.
- [vCluster deployment basics](https://www.vcluster.com/docs/vcluster/deploy/basics) and [vCluster releases](https://github.com/loft-sh/vcluster/releases): CLI install, `vcluster create`, the Helm command, v0.38.0 and `checksums.txt`.
- [`loft/vcluster` Helm chart](https://artifacthub.io/packages/helm/loft/vcluster): chart 0.38.0 values for images, `policies`, `sync` and the default Kubernetes version.
- [vCluster OSS versus Free](https://www.vcluster.com/docs/vcluster/introduction/oss-vs-free): the `vcluster-pro` and `vcluster-oss` images and which features need a license.
- [Kamaji concepts](https://kamaji.clastix.io/concepts/), [Kamaji data stores](https://kamaji.clastix.io/concepts/datastore/) and [Kamaji versioning](https://kamaji.clastix.io/reference/versioning/): management cluster, tenant control planes, data store drivers, and edge versus subscription releases.
- [Hierarchical Namespace Controller repository](https://github.com/kubernetes-retired/hierarchical-namespaces): archived status and the v1.1.0 release.
- [Kyverno policy types](https://kyverno.io/docs/policy-types/): `ValidatingPolicy`, `namespaceObject` and CEL validations in Kyverno 1.20.
- [Flux multi-tenancy lockdown](https://fluxcd.io/flux/installation/configuration/multitenancy/): `--no-cross-namespace-refs`, `--no-remote-bases` and `--default-service-account`.
- [Argo CD Git generator](https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Generators-Git/): directory generator and `.path` template fields.
- [kube-state-metrics CLI arguments](https://github.com/kubernetes/kube-state-metrics/blob/main/docs/developer/cli-arguments.md): `--metric-labels-allowlist`.
- [OpenCost on cncf.io](https://www.cncf.io/projects/opencost/): CNCF Incubating since 2024-10-25.

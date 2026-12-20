---
title: "Cluster Autoscaling Field Manual"
description: "Add and remove Kubernetes nodes automatically with Cluster Autoscaler, Karpenter or a managed cloud autoscaler, keep the right pods safe during scale-down, and find out why a node was or was not added."
sidebar:
  label: "Cluster Autoscaling"
  order: 15
---

Download the [Cluster Autoscaling PDF](/field-manuals/cluster_autoscaling.pdf) for offline use, the [EPUB](/field-manuals/epub/cluster_autoscaling.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cluster-autoscaling-field-manual).

## About This Manual

This manual covers node autoscaling: adding Kubernetes nodes when pods cannot be placed and removing them when they are not needed, with the Cluster Autoscaler, Karpenter, the managed options on AWS, Google Cloud and Azure, and Cluster API on owned hardware. It also covers scaling to zero and GPU nodes. It assumes you can operate a Kubernetes cluster, as [the Kubernetes manual](/docs/kubernetes/) teaches, and know the [AWS](/docs/aws/), [Google Cloud](/docs/gcp/) or [Azure](/docs/azure/) basics for your cloud. A local simulation shows the scaling decisions before the cloud and Cluster API examples. Pod autoscaling belongs to [the Kubernetes manual](/docs/kubernetes/#scaling) and [the KEDA manual](/docs/keda/), building clusters on owned hardware to [the Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/), and node count arithmetic to [the Capacity Math manual](/docs/capacity_math/#node-count-estimation-from-resource-demand).

It was written against **Kubernetes v1.37.4** (released 2026-12-09), **Cluster Autoscaler 1.37.0** (released 2026-11-06) with its official Helm chart **9.61.0** (released 2026-11-30), **Karpenter 1.15.4** for AWS with its official chart at the same version (released 2026-12-07), and **Vertical Pod Autoscaler 1.8.1**. The local simulation uses **kind v0.33.0** and **KWOK v0.8.0**. Every version, flag and default was checked against official documentation on 2026-12-12. Cluster Autoscaler and Karpenter are subprojects of Kubernetes SIG Autoscaling (special interest group), so they fall under Kubernetes, a Cloud Native Computing Foundation (CNCF) **graduated** project; neither has its own CNCF maturity level. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

A Kubernetes cluster has a fixed amount of CPU and memory: the sum of its nodes. When a workload asks for more pods than the nodes can hold, the extra pods wait in the `Pending` state. When load drops, nodes sit half empty and you pay for capacity nobody uses. A node autoscaler watches for both cases. It asks the infrastructure (a cloud API, a hypervisor, or Cluster API) for a new node when pods cannot be placed, and it removes a node when the pods on it fit somewhere else.

### Three Layers That Scale Different Things

Autoscaling in Kubernetes happens in three layers. Each layer changes something different, and each one depends on the layer below it.

| Layer | What It Changes | Tools |
| --- | --- | --- |
| Pod autoscaling | How many pods a workload runs, or how much CPU and memory each pod requests | HorizontalPodAutoscaler (HPA), VerticalPodAutoscaler (VPA) |
| Event autoscaling | How many pods run, driven by an outside number such as queue length | KEDA, which feeds the HPA |
| Node autoscaling | How many nodes the cluster has, and which machine types they are | Cluster Autoscaler, Karpenter, managed cloud autoscalers |

The HPA adds or removes pod replicas to keep a metric, such as CPU use, near a target. The VPA changes each pod's resource requests to match what the pod uses; in VPA 1.8.1 the `Auto` mode is deprecated in favor of explicit modes such as `Recreate` and `InPlaceOrRecreate`. Do not let the VPA and the HPA act on the same CPU or memory metric for one workload, because each one undoes the other's change. KEDA reads event sources and drives an HPA for you.

Pod autoscalers never create capacity. They only ask for pods. A node autoscaler is what turns "these pods do not fit" into "here is a new machine".

### Scaling Burst Walkthrough

Here is a concrete example. A web shop runs a Deployment of 4 pods, each requesting 1 CPU, on 2 nodes with 4 CPUs each. In this example, system reservations and DaemonSets leave 3 CPUs per node for the shop, so the 2 nodes hold 6 of its pods. A sale starts:

1. CPU use rises. The HPA raises the replica count from 4 to 10.
2. The scheduler places 2 more pods on the existing nodes. The other 4 stay `Pending` with `Insufficient cpu`.
3. The node autoscaler sees the pending pods, works out that 2 more nodes of the same shape hold them (3 usable CPUs each), and asks the cloud for 2 instances. A different node shape or overhead gives a different count.
4. The instances boot, join the cluster and report `Ready`. The scheduler places the waiting pods.
5. The sale ends. The HPA scales back to 4 pods. After a waiting period, the node autoscaler sees that 2 nodes are nearly empty, moves their pods, and deletes the nodes.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cluster_autoscaling-light.svg" alt="A burst moving through the autoscaling layers, numbered like the steps in the text. 1: the HorizontalPodAutoscaler raises a Deployment from 4 to 10 replicas. 2: the scheduler places 2 new pods on the existing nodes and marks the other 4 Pending with Insufficient cpu. 3: the node autoscaler sees the pending pods, simulates them on a template node and asks the infrastructure, such as a cloud API, for 2 more instances. 4: the instances boot, join the cluster and report Ready, which takes minutes, and the scheduler places the waiting pods. Steps 1 and 2 take seconds. Pod autoscalers only ask for pods; only the node autoscaler adds capacity." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/cluster_autoscaling-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>The HPA only asks for pods. In this burst, nothing gets a new machine until a pod sits in Pending and the node autoscaler turns that signal into a request to the infrastructure.</figcaption>
</figure>

The figure shows steps 1 to 4 with the same numbers. Steps 1 and 2 take seconds. Step 4 takes minutes, because the instance must boot, join the cluster and pull images. Much of this manual is about that gap.

### Ideas Every Node Autoscaler Depends On

Four ideas apply to every tool in this manual:

- **Requests, not usage, drive node autoscaling.** A node autoscaler adds a node when a pod's resource requests do not fit, and removes a node when the requests on it are low. Real CPU use does not matter. A pod with no requests looks free to the autoscaler. [The Capacity Math manual](/docs/capacity_math/#requests-limits-and-page-cache) explains requests and limits.
- **A pending pod is the usual scale-up signal.** The scheduler marks a pod unschedulable; the node autoscaler reacts to that mark. Every demand-based example in this manual works this way. Karpenter static NodePools, capacity buffers and node replacement can add nodes without it. If a pod stays `Pending` for a reason a new node cannot fix (a missing volume, a node selector no node type can satisfy), no node is added.
- **Scale-down moves pods.** Removing a node means evicting its pods so their controllers recreate them elsewhere, the same as a drain in [the Kubernetes manual](/docs/kubernetes/#maintain-nodes). A PodDisruptionBudget (PDB), an object that limits how many pods of an application may be down at once, can slow or block that eviction on purpose.
- **Bin packing.** The autoscaler simulates the scheduler to decide where pods would land. Packing pods tightly onto few nodes saves money; spreading them leaves room for bursts. Most settings in this manual choose a point between the two.

## Deploy Cluster Autoscaler and Karpenter

Both node autoscalers are Kubernetes controllers that call an infrastructure API. This manual installs both into the cluster they manage with their official Helm charts. If your deployment pipeline requires plain YAML, render the pinned chart and review the result, because the example manifests in the Cluster Autoscaler repository pin an older release. Docker Compose alone does not provide the cluster or infrastructure API these controllers manage. Install one node autoscaler per set of nodes. Cluster Autoscaler and Karpenter can share a cluster only when each manages different nodes, for example during a migration.

The examples below target Amazon EKS (Elastic Kubernetes Service), because both tools support it. Both need cloud permissions before they work: an IAM (Identity and Access Management) role that lets the controller change instance counts, and for Karpenter also a node role, an SQS (Simple Queue Service) queue for interruption events, and tagged subnets and security groups. The Karpenter getting started guide creates these with a CloudFormation template; follow it for your account. The examples use IAM Roles for Service Accounts (IRSA), which links a Kubernetes service account to an IAM role through an annotation; if you use EKS Pod Identity instead, leave out the `eks.amazonaws.com/role-arn` annotation and create a Pod Identity association. [The AWS manual](/docs/aws/) explains IAM roles. [The Helm manual](/docs/helm/) covers Helm itself.

### On Kubernetes With Helm

Choose Helm when you install the autoscaler by hand or from a GitOps tool. Keep the `values.yaml` file in version control, because every upgrade needs it.

#### Cluster Autoscaler

The Kubernetes project publishes the official chart, [`cluster-autoscaler/cluster-autoscaler` on Artifact Hub](https://artifacthub.io/packages/helm/cluster-autoscaler/cluster-autoscaler), from the `kubernetes/autoscaler` repository. Chart 9.61.0 installs Cluster Autoscaler 1.37.0. Use the Cluster Autoscaler minor version that matches your control plane: 1.37 for Kubernetes 1.37.

On AWS, Cluster Autoscaler changes the desired size of EC2 Auto Scaling groups. Tag each group it may scale with `k8s.io/cluster-autoscaler/enabled` and `k8s.io/cluster-autoscaler/<cluster-name>`. It respects each group's minimum and maximum size.

Add the chart repository:

```console
$ helm repo add autoscaler https://kubernetes.github.io/autoscaler
```

Update it:

```console
$ helm repo update autoscaler
```

Save a `values.yaml` with the settings you change:

```yaml
# values.yaml for autoscaler/cluster-autoscaler 9.61.0 on AWS
# Name every object "cluster-autoscaler" instead of "<release>-<provider>-cluster-autoscaler".
fullnameOverride: cluster-autoscaler
cloudProvider: aws
awsRegion: <region>
autoDiscovery:
  # Finds every Auto Scaling group tagged k8s.io/cluster-autoscaler/enabled
  # and k8s.io/cluster-autoscaler/<cluster-name>.
  clusterName: <cluster-name>
rbac:
  serviceAccount:
    # The IAM role the autoscaler assumes (IAM Roles for Service Accounts).
    annotations:
      eks.amazonaws.com/role-arn: arn:aws:iam::<account-id>:role/<cluster-autoscaler-role>
extraArgs:
  # Keep node groups that differ only by zone at similar sizes.
  balance-similar-node-groups: true
  # Pick the node group that leaves the least CPU and memory unused.
  expander: least-waste
  # Allow scale-down of nodes whose pods use emptyDir scratch space.
  skip-nodes-with-local-storage: false
resources:
  requests:
    cpu: 100m
    memory: 600Mi
```

Install the chart into `kube-system`. The `--create-namespace` flag has no effect there, because `kube-system` always exists:

```console
$ helm upgrade --install cluster-autoscaler autoscaler/cluster-autoscaler --version 9.61.0 --namespace kube-system --create-namespace -f values.yaml
```

Check that the pod is running:

```console
$ kubectl -n kube-system get pods -l app.kubernetes.io/instance=cluster-autoscaler
```

Read the status the autoscaler writes every loop. `autoscalerStatus: Running` and a `Healthy` cluster-wide status mean it can see the cluster and its node groups:

```console
$ kubectl -n kube-system get configmap cluster-autoscaler-status -o yaml
```

#### Karpenter

The Karpenter project publishes the official chart for AWS, [`karpenter` on Artifact Hub](https://artifacthub.io/packages/helm/aws-karpenter/karpenter), as an OCI (Open Container Initiative) artifact at `oci://public.ecr.aws/karpenter/karpenter`. Chart 1.15.4 installs controller 1.15.4. Karpenter 1.15.x is the release line that supports Kubernetes 1.37. Karpenter also names a long-term support (LTS) release every six months and supports each for 12 months; on the check date the LTS lines were 1.14 and 1.9.

The chart pulls from a public registry. If an old login to that registry is cached, the pull fails, so log out first:

```console
$ helm registry logout public.ecr.aws
```

Save a `values.yaml`:

```yaml
# values.yaml for karpenter 1.15.4 (AWS provider)
settings:
  clusterName: <cluster-name>
  # SQS queue that receives Spot interruption and instance health events.
  interruptionQueue: <cluster-name>
serviceAccount:
  annotations:
    eks.amazonaws.com/role-arn: arn:aws:iam::<account-id>:role/<karpenter-controller-role>
controller:
  resources:
    requests:
      cpu: "1"
      memory: 1Gi
    limits:
      cpu: "1"
      memory: 1Gi
```

Karpenter's CRDs (custom resource definitions, the API types such as NodePool) ship in two places: the controller chart's `crds/` directory and a separate `karpenter-crd` chart. Helm installs a chart's `crds/` directory only once and never upgrades it, so on a new cluster install the CRDs from the separate chart first, into `kube-system`, the namespace the Karpenter documentation uses:

```console
$ helm upgrade --install karpenter-crd oci://public.ecr.aws/karpenter/karpenter-crd --version 1.15.4 --namespace kube-system --create-namespace
```

Then install the controller chart into the same namespace. Helm skips the CRDs in its `crds/` directory because they already exist:

```console
$ helm upgrade --install karpenter oci://public.ecr.aws/karpenter/karpenter --version 1.15.4 --namespace kube-system --create-namespace -f values.yaml
```

The chart runs 2 controller replicas on different nodes and spreads them across zones. Its default affinity keeps Karpenter off nodes that Karpenter itself created, so you need at least 2 nodes from a managed node group or Fargate before you install. Check the controllers:

```console
$ kubectl -n kube-system get pods -l app.kubernetes.io/name=karpenter
```

Karpenter does nothing until you create a NodePool and a NodeClass, which [Run Karpenter](#run-karpenter) covers. Follow its log while you do:

```console
$ kubectl -n kube-system logs -f -l app.kubernetes.io/name=karpenter -c controller
```

### On Kubernetes With Manifests

Neither project maintains plain manifests for current releases: the Cluster Autoscaler example manifest for AWS still pins image v1.32.1. When your pipeline applies plain YAML, render the official chart to a file, review it, and commit it. Render Cluster Autoscaler with the same values file:

```console
$ helm template cluster-autoscaler autoscaler/cluster-autoscaler --version 9.61.0 --namespace kube-system -f values.yaml > cluster-autoscaler.yaml
```

Apply the rendered file:

```console
$ kubectl apply -f cluster-autoscaler.yaml
```

The rendered file pins `registry.k8s.io/autoscaling/cluster-autoscaler:v1.37.0` and contains the ServiceAccount, RBAC (role-based access control) rules, Service, PodDisruptionBudget and Deployment. The same method works for Karpenter, but its CRDs live in the `karpenter-crd` chart and in the controller chart's `crds/` directory, which `helm template` leaves out unless you add `--include-crds`.

These steps are a lab starting point. For production, scope the cloud role to the node groups and resources the autoscaler manages, review the cluster permissions the chart grants as [the Kubernetes RBAC and Pod Security manual](/docs/kubernetes_security/#grant-permissions-with-rbac) describes, keep credentials out of the values file as [the Secrets manual](/docs/secrets/) describes, scrape its metrics as [Watch the Autoscaler](#watch-the-autoscaler) shows, and test a scale-up and a scale-down in a staging cluster before you depend on either.

## Watch Node Autoscaling in a Local Simulation

You cannot add real nodes to a laptop, but you can watch the Cluster Autoscaler make every decision against fake nodes. KWOK (Kubernetes WithOut Kubelet) is a SIG Scheduling project that simulates nodes and pods without running containers. Cluster Autoscaler has a `kwok` provider that creates KWOK nodes instead of cloud instances. The scale-up and scale-down logic is the same code the cloud providers use. You need Docker, kind v0.33.0, `kubectl` and Helm.

Create a cluster with its own kubeconfig file, so nothing touches your other clusters:

```console
$ kind create cluster --name ca-sim --image kindest/node:v1.37.0 --kubeconfig ./ca-sim.kubeconfig
```

Point this shell at the lab cluster only:

```console
$ export KUBECONFIG="$PWD/ca-sim.kubeconfig"
```

Install the KWOK controller:

```console
$ kubectl apply -f https://github.com/kubernetes-sigs/kwok/releases/download/v0.8.0/kwok.yaml
```

Install the KWOK stages that make fake pods become `Running` and `Ready`:

```console
$ kubectl apply -f https://github.com/kubernetes-sigs/kwok/releases/download/v0.8.0/stage-fast.yaml
```

Save the Cluster Autoscaler settings as `sim-values.yaml`. The chart ships sample node templates; the `kind-worker` template is a node group of 12-CPU nodes, between 0 and 200 nodes. The short timers make scale-down visible in minutes instead of the default ten:

```yaml
# sim-values.yaml: Cluster Autoscaler 9.61.0 with the kwok provider (lab only)
fullnameOverride: cluster-autoscaler
cloudProvider: kwok
autoDiscovery:
  clusterName: ca-sim   # the kwok provider ignores this value
extraArgs:
  scale-down-unneeded-time: 1m
  scale-down-delay-after-add: 1m
  # Fake nodes have no kubelet, so they never publish a CSINode object.
  enable-csi-node-aware-scheduling: false
```

Install the chart:

```console
$ helm upgrade --install ca-sim autoscaler/cluster-autoscaler --version 9.61.0 --namespace kube-system -f sim-values.yaml
```

Save a workload as `burst.yaml`. It asks for 5 pods of 4 CPUs each, and it may run only on the simulated `kind-worker` node group, whose nodes the kwok provider taints with `kwok-provider=true:NoSchedule`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: burst
  namespace: default
spec:
  replicas: 5
  selector:
    matchLabels:
      app: burst
  template:
    metadata:
      labels:
        app: burst
    spec:
      nodeSelector:
        kwok-nodegroup: kind-worker
      tolerations:
        - key: kwok-provider
          operator: Equal
          value: "true"
          effect: NoSchedule
      containers:
        - name: app
          image: registry.k8s.io/pause:3.10
          resources:
            requests:
              cpu: "4"
              memory: 1Gi
```

Apply it:

```console
$ kubectl apply -f burst.yaml
```

Within about 30 seconds, three fake nodes named `kind-worker-<suffix>` appear with version `fake`. Three, not two: each node also runs DaemonSet pods whose CPU requests leave less than 12 CPUs free, so only two 4-CPU pods fit per node. List them:

```console
$ kubectl get nodes
```

Read why they were created. Each pod that caused the scale-up carries an event such as `pod triggered scale-up: [{kind-worker 0->3 (max: 200)}]`:

```console
$ kubectl get events --field-selector reason=TriggeredScaleUp
```

Now remove most of the load:

```console
$ kubectl scale deployment burst --replicas=1
```

Within about three minutes, two nodes are gone and the status ConfigMap records `ScaleDownEmpty` events such as `Scale-down: empty node kind-worker-<suffix> removed`. The last node stays even though it is only one third used: its pod can run only on a `kind-worker` node, so there is nowhere to move it. The autoscaler log says so at verbosity 4:

```console
$ kubectl -n kube-system logs deploy/cluster-autoscaler --tail=200
```

When you are done, delete the lab cluster. This removes the cluster and everything in it:

```console
$ kind delete cluster --name ca-sim --kubeconfig ./ca-sim.kubeconfig
```

The simulation proves logic, not timing: fake nodes join in seconds, while real ones take minutes.

## Run the Cluster Autoscaler

The simulation showed the decisions. This section explains the rules behind them, so you can predict what the Cluster Autoscaler does on a real cluster.

### Node Groups and How Scale-Up Works

The Cluster Autoscaler works with **node groups**: sets of identical nodes that the infrastructure can grow or shrink, such as an AWS Auto Scaling group, a Google Cloud managed instance group, an Azure Virtual Machine Scale Set or a Cluster API MachineDeployment. Each group has a minimum and maximum size. The autoscaler never chooses a machine type; it only changes a group's size.

Every 10 seconds (`--scan-interval`), the autoscaler lists unschedulable pods. For each node group it builds a **template node**, an imaginary node with the group's CPU, memory, labels and taints, and simulates whether the pending pods would fit on it. When a group can help, it raises that group's size. The scheduler then places the pods on the real nodes once they join.

Template nodes explain many unexpected decisions. If a group is at zero nodes, the autoscaler cannot copy a real node, so it reads the template from the cloud: on AWS, from the instance type and from Auto Scaling group tags such as `k8s.io/cluster-autoscaler/node-template/label/<label-name>` and `k8s.io/cluster-autoscaler/node-template/taint/<taint-name>`. A label that real nodes get at boot but the template lacks makes the autoscaler believe the group cannot help.

If a requested node does not register within 15 minutes (`--max-node-provision-time`), the autoscaler gives up on it, removes it, and backs off that group for a while before trying it again.

### Scale-Down Criteria and Node Removal Sequence

A node becomes a scale-down candidate when all of these are true:

- The sum of CPU requests and the sum of memory requests on it are each below 50 percent of its allocatable capacity (`--scale-down-utilization-threshold`, default `0.5`).
- Every pod on it can move to another node, according to the scheduling simulation.
- Nothing on it blocks removal (see [Protect Pods From Scale-Down](#protect-pods-from-scale-down)).

A candidate must stay unneeded for 10 minutes (`--scale-down-unneeded-time`) before the autoscaler removes it. Scale-down also pauses for 10 minutes after any scale-up (`--scale-down-delay-after-add`) and for 3 minutes after a failed scale-down (`--scale-down-delay-after-failure`). The autoscaler cordons the node, evicts its pods while respecting PDBs, waits up to 600 seconds for them to stop (`--max-graceful-termination-sec`), and then deletes the instance. It never shrinks a group below its minimum size.

Managed services can ship different defaults. For example, the AKS (Azure Kubernetes Service) cluster autoscaler profile uses the `random` expander and `skip-nodes-with-local-storage=false`. Read your provider's profile before you copy upstream numbers.

### Pick a Node Group With Expanders

When more than one node group could hold the pending pods, an **expander** picks one. Set it with `--expander`; you can chain several, separated by commas, and later ones break ties.

| Expander | Picks |
| --- | --- |
| `least-waste` (default) | The group that leaves the least idle CPU and memory after the pods land |
| `most-pods` | The group that schedules the most pending pods |
| `random` | Any group, at random |
| `price` | The cheapest group, where the provider reports prices |
| `priority` | The group with the highest priority from a ConfigMap you write |
| `grpc` | Whatever an external gRPC service decides |

The `priority` expander reads a ConfigMap named `cluster-autoscaler-priority-expander` in the autoscaler's namespace. Keys are priorities (higher wins) and values are regular expressions matched against node group names. This example prefers any group whose name contains `spot` and falls back to every other group:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: cluster-autoscaler-priority-expander
  namespace: kube-system
data:
  priorities: |-
    10:
      - .*
    50:
      - .*spot.*
```

A group that matches no expression is never chosen, so keep the `.*` catch-all. Set `expander: priority,least-waste` in `extraArgs` to use it.

### Protect Pods From Scale-Down

By default the Cluster Autoscaler does not remove a node that holds any of these:

- A pod whose PDB allows no more disruptions.
- A `kube-system` pod that is not a DaemonSet or mirror pod, unless a PDB covers it (`--skip-nodes-with-system-pods`, default `true`).
- A pod with local storage such as `emptyDir` or `hostPath` (`--skip-nodes-with-local-storage`, default `true` upstream).
- A pod that no controller manages, because nothing would recreate it.
- A pod that cannot run anywhere else because of its affinity, node selector or topology rules.
- A pod with the annotation `cluster-autoscaler.kubernetes.io/safe-to-evict: "false"`.

Annotations override the defaults. Mark pods that must not be evicted for scale-down, such as a long batch job, in the pod template of their Deployment or Job, so every new pod carries the mark:

```yaml
spec:
  template:
    metadata:
      annotations:
        cluster-autoscaler.kubernetes.io/safe-to-evict: "false"
```

In the other direction, `safe-to-evict: "true"` lets the autoscaler move a pod it would otherwise keep, and `cluster-autoscaler.kubernetes.io/safe-to-evict-local-volumes: "<volume-1>,<volume-2>"` names local volumes whose data may be lost. Keep one node out of scale-down entirely:

```console
$ kubectl annotate node <node> cluster-autoscaler.kubernetes.io/scale-down-disabled=true
```

For replicated services, a PDB is the better tool, because it protects availability without keeping a node in place. This PDB keeps at least 2 `web` pods running during any voluntary eviction:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
  namespace: shop
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: web
```

Give the Deployment at least 3 replicas. A PDB whose `minAvailable` equals the replica count allows zero disruptions and blocks scale-down of every node that runs one of those pods.

### Keep Spare Capacity With Placeholder Pods

Scale-up waits for a pod to be `Pending`, and a new node then needs minutes. To hide that wait, run **placeholder pods**: low-priority pods that only reserve CPU and memory. When a real pod needs room, the scheduler preempts (evicts) a placeholder to make space, the real pod starts at once on an existing node, and the evicted placeholder goes `Pending`, which makes the autoscaler add a node in the background.

This relies on pod priority. A PriorityClass gives pods a number; higher-priority pods can preempt lower ones. The Cluster Autoscaler ignores pods whose priority is below `--expendable-pods-priority-cutoff` (default `-10`): they never trigger a scale-up. A value of exactly `-10` is not below the cutoff, so placeholders at `-10` still get nodes. Save this as `overprovisioning.yaml`:

```yaml
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: overprovisioning
value: -10
globalDefault: false
description: "Placeholder pods that real workloads preempt."
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: overprovisioning
  namespace: kube-system
spec:
  replicas: 2
  selector:
    matchLabels:
      app: overprovisioning
  template:
    metadata:
      labels:
        app: overprovisioning
    spec:
      priorityClassName: overprovisioning
      terminationGracePeriodSeconds: 0
      containers:
        - name: reserve
          image: registry.k8s.io/pause:3.10
          resources:
            requests:
              cpu: "1"
              memory: 2Gi
```

Apply it:

```console
$ kubectl apply -f overprovisioning.yaml
```

Size the placeholders to the burst you want to absorb before a node arrives, and remember that they cost the same as real pods. Both Cluster Autoscaler and Karpenter are adding a newer API for the same purpose, the SIG Autoscaling CapacityBuffer, which reserves capacity without running pods. In Karpenter 1.15 it is alpha behind the `capacityBuffer` feature gate; treat it as experimental until it reaches beta.

## Run Karpenter

Karpenter solves the same problem differently. The Cluster Autoscaler grows node groups that you defined in advance. Karpenter has no node groups: it reads the pending pods, chooses an instance type that fits them from a list of allowed types, and launches that instance directly. One Karpenter install can pick from hundreds of instance types, so you no longer maintain one node group per type.

### NodePools and NodeClasses

Karpenter uses three kinds of resource. NodePool and NodeClaim are in the `karpenter.sh/v1` API; each cloud provider adds its own NodeClass:

- A **NodePool** says which nodes Karpenter may create for which pods: allowed instance types, zones, architectures and capacity types, plus taints, limits and disruption rules.
- A **NodeClass** holds the cloud-specific settings: on AWS an `EC2NodeClass` (`karpenter.k8s.aws/v1`) names the image, subnets, security groups and IAM role; on Azure an `AKSNodeClass`.
- A **NodeClaim** is Karpenter's record of one node it launched. You do not write these; you read them.

Save this NodePool as `nodepool.yaml`. It allows current general purpose, compute and memory instance families on either architecture, prefers Spot capacity, sets provisioning limits of 200 CPUs and 800 GiB, and blocks consolidation of busy nodes during business hours:

```yaml
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: general
spec:
  template:
    spec:
      nodeClassRef:
        group: karpenter.k8s.aws
        kind: EC2NodeClass
        name: default
      requirements:
        - key: kubernetes.io/arch
          operator: In
          values: ["amd64", "arm64"]
        - key: karpenter.sh/capacity-type
          operator: In
          values: ["spot", "on-demand"]
        - key: karpenter.k8s.aws/instance-category
          operator: In
          values: ["c", "m", "r"]
        - key: karpenter.k8s.aws/instance-generation
          operator: Gt
          values: ["4"]
      # Replace every node after 30 days so it picks up new images.
      expireAfter: 720h
  # Stop launching nodes once the pool holds this much in total.
  # Rapid parallel scale-out can overrun these limits for a short time.
  limits:
    cpu: "200"
    memory: 800Gi
  disruption:
    consolidationPolicy: WhenEmptyOrUnderutilized
    # Wait this long after the last pod change before consolidating a node.
    consolidateAfter: 5m
    budgets:
      # At most 10 percent of nodes may be disrupted at once.
      - nodes: "10%"
      # No consolidation of busy nodes during business hours (UTC).
      - nodes: "0"
        reasons: ["Underutilized"]
        schedule: "0 8 * * mon-fri"
        duration: 10h
```

Every workload and DaemonSet that can run on these ARM nodes needs an image published for `arm64`. Otherwise its pods land on ARM nodes and fail with `exec format error`. Keep AMD64-only workloads on AMD64 nodes with a node selector or affinity on `kubernetes.io/arch`, or publish multi-architecture images.

Save the matching `ec2nodeclass.yaml`. The `alias` selects an Amazon Linux 2023 image; pin a version instead of `latest`, so images change only when you change this file:

```yaml
apiVersion: karpenter.k8s.aws/v1
kind: EC2NodeClass
metadata:
  name: default
spec:
  # IAM role the new instances run with.
  role: KarpenterNodeRole-<cluster-name>
  amiSelectorTerms:
    # Pin the Amazon Linux 2023 image version; "latest" changes under you.
    - alias: al2023@<ami-version>
  subnetSelectorTerms:
    - tags:
        karpenter.sh/discovery: <cluster-name>
  securityGroupSelectorTerms:
    - tags:
        karpenter.sh/discovery: <cluster-name>
```

Apply both:

```console
$ kubectl apply -f ec2nodeclass.yaml -f nodepool.yaml
```

Check that the NodeClass resolved its image, subnets and security groups. `READY` must be `True` before any node launches:

```console
$ kubectl get ec2nodeclasses
```

When pods go `Pending`, Karpenter groups them for up to 10 seconds (`batchMaxDuration`), picks instance types and launches NodeClaims. List them with their type, capacity type and zone:

```console
$ kubectl get nodeclaims -o wide
```

The `-o wide` output adds the image ID, NodePool and a `DRIFTED` column. When several NodePools match a pod, Karpenter prefers the one with the highest `spec.weight`.

### Consolidation and Disruption Budgets

Karpenter removes and replaces nodes through **disruption**. The graceful methods respect PDBs and the NodePool's disruption budgets:

- **Consolidation** deletes empty nodes, or moves pods off underutilized nodes and deletes or replaces those nodes with cheaper ones.
- **Drift** replaces nodes whose settings no longer match their NodePool or NodeClass, for example after you change the image.
- **Node repair** replaces nodes that report an unhealthy condition for too long; it is alpha behind the `nodeRepair` feature gate.

The forceful methods do not wait for budgets: **expiration** drains a node once it is older than `expireAfter` (default `720h`), and **interruption** drains a node when the cloud announces a Spot reclaim or maintenance event.

`consolidationPolicy` takes three values. `WhenEmpty` removes only empty nodes. `WhenEmptyOrUnderutilized`, the default, also repacks busy nodes whenever that saves money. `Balanced` scores each action and skips it when the pods it would disrupt outweigh the money it would save. `consolidateAfter` is how long a node must see no pod changes before consolidation considers it; the default is `0s`, and `Never` turns consolidation off.

Disruption budgets cap how many nodes may be disrupted at once. Without a `budgets` list, the default is one budget of `nodes: 10%`. When several budgets apply, Karpenter uses the most restrictive. A budget may name `reasons` (`Empty`, `Underutilized`, `Drifted`, `Unhealthy`) and an active window with a cron `schedule` in UTC and a `duration`. Budgets never stop expiration.

To keep Karpenter's graceful methods away from one workload, annotate its pod template with `karpenter.sh/do-not-disrupt: "true"`. Karpenter will not consolidate or drift a node while such a pod runs on it. Expiration, interruption, node repair and manual deletion still remove the node, and so does drift when the NodePool sets `terminationGracePeriod`. Set `terminationGracePeriod` in the NodePool's template to cap how long a draining node waits for pods; after it passes, the remaining pods are deleted.

### Mix Spot and On-Demand Capacity

Spot instances are spare cloud capacity sold at a discount that the cloud can reclaim. AWS normally gives a two-minute notice before it stops or terminates a Spot instance, but the notice is best effort, and hibernation starts immediately. Design workloads to survive an abrupt loss as well as a graceful drain. The `karpenter.sh/capacity-type` requirement takes `spot`, `on-demand` and `reserved` (capacity reservations). When a NodePool allows several, Karpenter prefers `reserved`, then `spot`, then `on-demand`, and falls back to on-demand when no Spot offering fits. A Spot-only NodePool never falls back: its pods wait until Spot capacity appears.

Three practices keep Spot usable:

- Allow many instance types. Spot capacity varies by type and zone; a wide list gives Karpenter more chances. `minValues` on a requirement forces a minimum number of distinct values, for example at least 2 instance categories.
- Set `settings.interruptionQueue` so Karpenter drains a node as soon as the interruption warning arrives, instead of after the instance disappears.
- Keep workloads that cannot restart on a separate on-demand NodePool, selected with a node selector on `karpenter.sh/capacity-type: on-demand`.

With the Cluster Autoscaler, the same mix takes separate node groups: one or more Spot groups and an on-demand group, with the `priority` expander preferring Spot as shown in [Pick a Node Group With Expanders](#pick-a-node-group-with-expanders).

### Upgrade Karpenter and Its CRDs

Helm installs the CRDs from a chart's `crds/` directory only on the first install and never updates them. Karpenter changes its CRDs between minor releases (1.15 added `Unhealthy` to the budget reasons), so upgrade them with the separate `karpenter-crd` chart before the controller.

If the CRDs on your cluster came from the controller chart or from `kubectl`, Helm rejects the `karpenter-crd` release with an `invalid ownership metadata` error. Check who owns them before you upgrade. A CRD that the `karpenter-crd` release owns carries the label `app.kubernetes.io/managed-by: Helm` and the annotations `meta.helm.sh/release-name: karpenter-crd` and `meta.helm.sh/release-namespace: kube-system`:

```console
$ kubectl get crd nodepools.karpenter.sh -o jsonpath='{.metadata.labels}{"\n"}{.metadata.annotations}{"\n"}'
```

When they are missing or name another release, follow the ownership steps in the [Karpenter troubleshooting guide](https://karpenter.sh/docs/troubleshooting/#helm-error-when-installing-the-karpenter-crd-chart) for your version, with the namespace you install Karpenter into, for every Karpenter CRD. Do not overwrite ownership that belongs to a release you still use. Then upgrade the CRDs:

```console
$ helm upgrade --install karpenter-crd oci://public.ecr.aws/karpenter/karpenter-crd --version 1.15.4 --namespace kube-system --create-namespace
```

Then upgrade the controller with the same values file:

```console
$ helm upgrade karpenter oci://public.ecr.aws/karpenter/karpenter --version 1.15.4 --namespace kube-system -f values.yaml
```

Read the upgrade guide for every minor version you cross. Upgrade the Cluster Autoscaler with your control plane, because its minor version must match.

## Use a Managed Node Autoscaler

Each large cloud also runs node autoscaling for you. A managed autoscaler runs in the provider's control plane, so you do not install, upgrade or size it, but you get fewer settings and you read its logs through the provider's logging service.

| Cloud | Managed Option | How It Works |
| --- | --- | --- |
| AWS | EKS Auto Mode | Runs Karpenter for you. You write `karpenter.sh/v1` NodePools whose `nodeClassRef` points to a `NodeClass` in the `eks.amazonaws.com` group. Built-in NodePools `system` and `general-purpose` can be turned on or off but not edited. Nodes live at most 21 days, and the default `expireAfter` is 336h (14 days). |
| Google Cloud | GKE Standard cluster autoscaler | The upstream Cluster Autoscaler, run by Google, enabled per node pool with `--enable-autoscaling`, `--min-nodes` and `--max-nodes` (per zone) or `--total-min-nodes` and `--total-max-nodes`. Profiles: `balanced` (default) and `optimize-utilization`. |
| Google Cloud | GKE node auto-provisioning | Creates new node pools for pending pods. Enable it with `--enable-autoprovisioning` and cluster limits such as `--max-cpu` and `--max-memory`, or per workload through a ComputeClass, a GKE resource that lists the node types a workload prefers. |
| Google Cloud | GKE Autopilot | Google provisions and scales the nodes from your pods' requests and bills mainly for those requests. |
| Azure | AKS cluster autoscaler | The upstream Cluster Autoscaler, run by Azure, enabled per node pool with `--enable-cluster-autoscaler --min-count --max-count`. One cluster-wide `--cluster-autoscaler-profile` sets its timers. |
| Azure | AKS node auto-provisioning (NAP) | Runs Karpenter with the Azure provider for you. Enable with `--node-provisioning-mode Auto`; you write NodePools and `AKSNodeClass` objects. AKS Automatic turns it on by default. Windows node pools are not supported. |

On EKS without Auto Mode, on GKE Standard and on AKS, you can still run your own Cluster Autoscaler, and on EKS and AKS your own Karpenter. On GKE, a self-hosted cluster autoscaler is a preview option, and Google support does not troubleshoot it. [The AWS](/docs/aws/), [Google Cloud](/docs/gcp/) and [Azure](/docs/azure/) manuals cover the clusters themselves.

## Scale Nodes on Your Own Hardware With Cluster API

Without a cloud, something must still create and delete machines on request. [Cluster API](/docs/bare_metal_hypervisors/#describe-clusters-as-data) does that on hypervisors and bare metal: a **MachineDeployment** is a group of identical machines with a replica count, and Cluster API creates or deletes VMs or servers to match it. The Cluster Autoscaler's `clusterapi` provider treats each MachineDeployment as a node group and changes its replica count. [The Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/#deploy-cluster-api) installs Cluster API.

Opt a MachineDeployment in by setting its minimum and maximum size as annotations on the management cluster. Set the minimum:

```console
$ kubectl annotate machinedeployment <name> -n <cluster-namespace> cluster.x-k8s.io/cluster-api-autoscaler-node-group-min-size=1
```

Set the maximum:

```console
$ kubectl annotate machinedeployment <name> -n <cluster-namespace> cluster.x-k8s.io/cluster-api-autoscaler-node-group-max-size=6
```

The autoscaler only watches MachineDeployments, MachineSets or MachinePools that carry both annotations. If you create the cluster from a ClusterClass, leave `replicas` unset for that worker group in the `Cluster` object; otherwise the topology controller resets the count the autoscaler set.

Install the autoscaler with the chart from [On Kubernetes With Helm](#on-kubernetes-with-helm), using these values. In this layout the autoscaler runs in the workload cluster and reaches the management cluster through a kubeconfig stored in a Secret:

```yaml
# values.yaml for autoscaler/cluster-autoscaler 9.61.0 with Cluster API
# Name every object "cluster-autoscaler" instead of "<release>-<provider>-cluster-autoscaler".
fullnameOverride: cluster-autoscaler
cloudProvider: clusterapi
# The autoscaler runs in the workload cluster and reads Machine objects
# from the management cluster through a kubeconfig stored in a Secret.
clusterAPIMode: incluster-kubeconfig
clusterAPIKubeconfigSecret: <management-kubeconfig-secret>
autoDiscovery:
  # Only watch MachineDeployments of this workload cluster.
  clusterName: <cluster-name>
  namespace: <cluster-namespace>
extraArgs:
  balance-similar-node-groups: true
```

To scale a group from zero, the autoscaler needs to know what a node would look like. If your infrastructure provider does not report it, add capacity annotations to the MachineDeployment, at least `capacity.cluster-autoscaler.kubernetes.io/cpu` and `capacity.cluster-autoscaler.kubernetes.io/memory`, plus `labels` and `taints` annotations when pods select on them.

Be realistic about what this buys on owned hardware:

- **The ceiling is the hardware you bought.** Autoscaling moves capacity between clusters sharing a hypervisor pool, or powers idle servers down. It never creates more than the pool holds. Set each group's maximum from the arithmetic in [the Capacity Math manual](/docs/capacity_math/#n1-headroom).
- **Bare-metal nodes are slow.** A server provisioned through its BMC (baseboard management controller) and PXE network boot can take many minutes, close to the default 15-minute `--max-node-provision-time`. Raise that limit, and prefer VMs for groups that must scale quickly.
- **Often a fixed node count is the better design.** On a small owned cluster, keep the node count fixed, autoscale pods, and use PriorityClasses so lower-priority work waits when the cluster is full.

[The Cluster API manual](/docs/cluster_api/) covers the rest of those clusters' life: ClusterClass worker groups, upgrades and health checks.

Karpenter also has a Cluster API provider, but on the check date it was an experimental proof of concept (v0.3.0) that creates and deletes nodes without drift or consolidation. Community Karpenter providers exist for Proxmox and several smaller clouds; check each one's maturity before you depend on it.

## Scale to Zero

Scaling to zero means no pods, and then no nodes, while there is no work. It saves the most money for batch, development and GPU workloads, and it costs the most in start time.

Each layer has its own way down to zero:

- **Pods.** KEDA scales a workload to zero and back, as [the KEDA manual](/docs/keda/) shows. In Kubernetes v1.37 the HPA feature gate `HPAScaleToZero` is beta and on by default, which allows `minReplicas: 0` on an HPA with at least one `Object` or `External` metric. A custom metric of the `Pods` type does not by itself meet that requirement.
- **Cluster Autoscaler node groups.** Set the group's minimum size to 0. Scale-up from zero works only when the template node is right, because there is no real node to copy: tag the AWS Auto Scaling group with its labels and taints, or add the Cluster API capacity annotations.
- **Karpenter.** A dynamic NodePool, one without `spec.replicas`, has no minimum size. When its last pod leaves, consolidation removes the empty node after `consolidateAfter`, subject to the NodePool's disruption settings. A static NodePool keeps its `spec.replicas` node count regardless of pods.

A self-managed node autoscaler cannot take the whole cluster to zero nodes. The autoscaler itself, CoreDNS and other system pods need a small fixed node group (or, for Karpenter on EKS, Fargate) that no autoscaler removes. The first request after zero waits for node boot, image pull and application start in sequence, often several minutes. Use scale to zero where that wait is acceptable, and keep at least one node or placeholder for anything a user waits on.

## Scale GPU Nodes

GPU nodes cost many times more than CPU nodes, so mistakes in GPU autoscaling are expensive. [The Generative AI on Kubernetes manual](/docs/genai_kubernetes/#schedule-and-share-gpus) covers how pods request GPUs; this section covers the nodes.

- **Keep GPU nodes for GPU pods.** Taint GPU nodes, for example `nvidia.com/gpu=true:NoSchedule`, so only pods that tolerate the taint land there. Without the taint, ordinary pods fill a GPU node and keep it from scaling down.
- **Label GPU nodes before they join.** The device plugin advertises `nvidia.com/gpu` some time after the node is `Ready`. Until then the Cluster Autoscaler sees a node with no GPUs and may add another. Pass a label to the kubelet with `--node-labels`: `k8s.amazonaws.com/accelerator=<gpu-type>` on AWS, or `cluster-api/accelerator=<gpu-type>` with Cluster API, so the autoscaler knows the GPUs are coming.
- **Scale down GPUs on their own threshold.** The Cluster Autoscaler measures GPU nodes against `--scale-down-gpu-utilization-threshold`, separate from the CPU and memory threshold.
- **Prefer removing empty GPU nodes over repacking.** Moving a running training or inference pod throws away its work or its loaded model. In Karpenter, give GPUs their own NodePool with `consolidationPolicy: WhenEmpty`.

This Karpenter NodePool launches only NVIDIA GPU instances, on demand, taints them, and sets a provisioning limit of 8 GPUs, which rapid parallel scale-out can overrun for a short time:

```yaml
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: gpu
spec:
  template:
    spec:
      nodeClassRef:
        group: karpenter.k8s.aws
        kind: EC2NodeClass
        name: default
      requirements:
        - key: karpenter.k8s.aws/instance-gpu-manufacturer
          operator: In
          values: ["nvidia"]
        - key: karpenter.sh/capacity-type
          operator: In
          values: ["on-demand"]
      # Only pods that tolerate this taint land on GPU nodes.
      taints:
        - key: nvidia.com/gpu
          value: "true"
          effect: NoSchedule
  limits:
    nvidia.com/gpu: "8"
  disruption:
    consolidationPolicy: WhenEmpty
    consolidateAfter: 10m
```

Model servers take minutes to load weights, so a GPU scale-up from zero often takes longer than any user will wait. [Scale to Zero and Its Trade-Offs](/docs/genai_kubernetes/#scale-to-zero-and-its-trade-offs) in the Generative AI manual covers that choice.

## Balance Cost Against Stability

Every autoscaler setting trades money for safety. Decide each one on purpose, with the owner of the workloads.

| Setting | Choice That Saves Money | Choice That Keeps Pods Stable |
| --- | --- | --- |
| Scale-down wait (`scale-down-unneeded-time`, `consolidateAfter`) | Short: idle nodes go sooner, with more node churn and pod restarts | Long: you pay for idle nodes longer, with fewer restarts |
| Utilization threshold (`scale-down-utilization-threshold`) | Higher, for example `0.7`: more nodes qualify, more evictions | Lower, for example `0.3`: only nearly empty nodes go |
| Consolidation policy | `WhenEmptyOrUnderutilized` | `WhenEmpty` or `Balanced` |
| Disruption budget | Large share of nodes: savings arrive sooner | Small share: few pods move at a time |
| Placeholder pods | None: every burst waits for a node | Some: bursts start at once, and you pay for the reserve |
| Spot share | High: largest discount, pods restart on reclaim | Low: on-demand price, no reclaims |

Two habits help on both sides. First, set requests from real use, because every node decision is made from requests; a VPA in `Off` mode gives recommendations without changing pods. Second, protect availability with PDBs and enough replicas, and then let the autoscaler remove nodes freely. A cluster that never scales down because every pod is annotated `safe-to-evict: "false"` costs as much as a cluster with no autoscaler.

## Watch the Autoscaler

When an autoscaler fails, nothing crashes: pods wait and costs rise. Watch it the same way you watch any other controller. [The Prometheus manual](/docs/prometheus/#scrape-a-kubernetes-service-with-a-servicemonitor) shows how to scrape a Service; both charts can create a ServiceMonitor with `serviceMonitor.enabled: true`.

Cluster Autoscaler serves metrics on port 8085. The series worth alerting on:

| Metric | Meaning |
| --- | --- |
| `cluster_autoscaler_unschedulable_pods_count` | Pods the autoscaler sees as unschedulable |
| `cluster_autoscaler_cluster_safe_to_autoscale` | `0` when too many nodes are unready and the autoscaler has stopped acting |
| `cluster_autoscaler_failed_scale_ups_total` | Scale-ups the cloud refused or that timed out |
| `cluster_autoscaler_unneeded_nodes_count` | Nodes waiting to be removed |
| `cluster_autoscaler_node_group_backoff_status` | Node groups in back-off after failures |

Karpenter's main series are `karpenter_nodeclaims_created_total`, `karpenter_nodeclaims_disrupted_total`, `karpenter_pods_startup_duration_seconds`, `karpenter_nodepools_usage` against `karpenter_nodepools_limit`, and `karpenter_cloudprovider_errors_total`.

Alert when a pod has been unschedulable for longer than your normal node start time, when scale-ups fail, and when a NodePool or node group is close to its limit.

## Failure Modes and Fixes

Each entry starts from what you see. First find which autoscaler owns the pending pod's nodes; then read its events, which name the reason in plain text.

### Pods Stay Pending and No Node Is Added

Symptom: pods show `Pending` for minutes and the node count does not change. Likely causes, in order: no node group or NodePool can hold the pod (it asks for more CPU, memory or GPU than any allowed node type has, or it selects a label or zone no group offers); the group is at its maximum size or the NodePool is at its limit; the template for a group at zero lacks the label or taint the pod needs; the cloud refused the instances (quota, no capacity) and the group is in back-off; the pod's priority is below the expendable cutoff. Read the pod's events first:

```console
$ kubectl describe pod <pod> -n <namespace>
```

With the Cluster Autoscaler, a `NotTriggerScaleUp` event lists, for each node group, why it could not help, for example `pod didn't trigger scale-up: 1 node(s) had untolerated taint(s), 1 Insufficient cpu, 1 node(s) didn't match Pod's node affinity/selector`. If the pod has neither a `NotTriggerScaleUp` nor a `TriggeredScaleUp` event, the autoscaler is not running or does not see the pod. Check its health and each group's size, maximum and back-off state:

```console
$ kubectl -n kube-system get configmap cluster-autoscaler-status -o yaml
```

With Karpenter, list the NodePools with their current CPU and memory use, and compare it with each pool's `spec.limits`:

```console
$ kubectl get nodepools -o wide
```

Then search the controller log for `no instance type met the scheduling requirements` or `nodepool requirements filtered out all instance types`:

```console
$ kubectl -n kube-system logs -l app.kubernetes.io/name=karpenter -c controller --tail=200
```

Fix the request or the selector, raise the group maximum or NodePool limit, add the missing node-template tags or capacity annotations, request more quota, or allow more instance types and zones. A `cluster-autoscaler-status` showing `Unhealthy` cluster-wide means too many nodes are unready (more than 45 percent and more than 3 nodes by default); fix those nodes first, because the autoscaler stops all scaling until then.

### Nodes Never Scale Down

Symptom: load dropped hours ago and the node count stayed high. Likely causes, in order: requests on each node are still above the threshold (requests do not shrink when use does); a pod blocks eviction (a PDB with no disruptions allowed, a `kube-system` pod without a PDB, local storage, a bare pod, `safe-to-evict: "false"` or `karpenter.sh/do-not-disrupt`); the pods cannot fit anywhere else; the group is at its minimum; Karpenter's policy or budget forbids it. List PDBs and how many disruptions each allows:

```console
$ kubectl get pdb -A
```

Any row with `ALLOWED DISRUPTIONS` of `0` blocks every node its pods run on. For the Cluster Autoscaler, the log at verbosity 4 names the reason per node, such as `Node unremovable: resource utilization is above the scale-down utilization threshold`:

```console
$ kubectl -n kube-system logs deploy/cluster-autoscaler --tail=500
```

For Karpenter, describe the NodePool and look at its `disruption` block: `consolidationPolicy: WhenEmpty` restricts consolidation to nodes Karpenter classifies as empty, which means running only pods with no disruption cost, such as DaemonSet pods. `consolidateAfter: Never` disables consolidation. A budget of `nodes: "0"` blocks the reasons it lists (all reasons when it lists none) while its schedule is active. Check whether the node and the reason you expect meet those conditions. Then fix the PDB so it allows at least one disruption, add a PDB for `kube-system` workloads, lower inflated requests, or remove annotations that no longer serve a purpose.

### Scale-Down Evicted a Pod It Should Not Have

Symptom: a single-replica service went down, a long job restarted, or a cache lost its data when a node was removed. Cause: nothing told the autoscaler the pod mattered. A single replica with no PDB, an `emptyDir` cache with `skip-nodes-with-local-storage=false`, or a job without an annotation can all be evicted. With Karpenter, expiration and Spot interruption drain nodes even when `do-not-disrupt` is set. Find which autoscaler removed the node and when:

```console
$ kubectl get events -A --field-selector reason=ScaleDown
```

For Karpenter, list the disruption events on its resources:

```console
$ kubectl get events -A --field-selector source=karpenter
```

Run at least 2 replicas with a PDB for anything that serves users. Annotate the pod template of jobs that must finish with `cluster-autoscaler.kubernetes.io/safe-to-evict: "false"` or `karpenter.sh/do-not-disrupt: "true"`. Keep state that must survive on a PersistentVolume, not in `emptyDir`. Put interruption-sensitive work on on-demand capacity.

### Nodes Are Added and Removed Over and Over

Symptom: nodes join and leave every few minutes (often called flapping), and pods restart each time. Likely causes, in order: the HPA itself oscillates, so pods come and go; scale-down timers are shorter than the gap between bursts; Karpenter consolidation replaces nodes as soon as a cheaper fit appears, with `consolidateAfter: 0s`; placeholder pods are sized so that each real pod triggers a node. Watch the HPA's replica count over time:

```console
$ kubectl get hpa -n <namespace> -w
```

Look at node ages; many nodes younger than an hour confirm the churn:

```console
$ kubectl get nodes --sort-by=.metadata.creationTimestamp
```

Slow the HPA's scale-down with a stabilization window, as [the KEDA manual](/docs/keda/#tune-scaling-behavior) shows. Raise `scale-down-unneeded-time` and `scale-down-delay-after-add` above the gap between bursts. In Karpenter, set `consolidateAfter` to several minutes, use `Balanced`, and add a disruption budget with a small `nodes` value.

### Karpenter Launches the Wrong Instance Types

Symptom: nodes are much larger or smaller than expected, of an unexpected family, on Spot when you expected on-demand, or on ARM when your images are AMD64 only. Cause: Karpenter chooses among the types that satisfy the pending pods and the NodePool requirements, so it may pick any type the requirements allow. Price matters, but capacity type, availability and the provider's allocation strategy also affect the choice; for Spot, AWS uses a price and capacity strategy that can skip the lowest-priced type because of interruption risk. Show what it launched and from which NodePool:

```console
$ kubectl get nodeclaims -o wide
```

Read the NodePool's requirements and weight:

```console
$ kubectl describe nodepool <nodepool>
```

Tighten `requirements` (instance category, generation, size, architecture, capacity type), add `minValues` to keep enough choice for Spot, give the preferred NodePool a higher `weight`, and set realistic pod requests, because Karpenter sizes nodes from requests. Pods that crash with `exec format error` need an `amd64` requirement or multi-architecture images.

### New Nodes Arrive Too Late for a Burst

Symptom: the autoscaler reacts, but users see errors for minutes before the new pods are ready. Cause: the total of detection, instance launch, node join, image pull and application start is longer than the burst can wait. Measure each step on a fresh node; the pod's events show when it was scheduled, when the image pull started and how long it took:

```console
$ kubectl describe pod <pod> -n <namespace>
```

Shorten the slow step: run placeholder pods sized for the first minutes of a burst, use smaller images or pre-pulled images in the node image, choose a node image that boots quickly, and scale pods earlier with a lower HPA target. For Karpenter, check `karpenter_pods_startup_duration_seconds` to see the full time from pending to running.

### Karpenter Controller Pod Stays Pending After Install

Symptom: one or both `karpenter` pods stay `Pending` right after `helm install`. Cause: the chart places each of its 2 replicas on a different node and keeps both off nodes Karpenter manages, but the cluster has fewer than two other nodes. Read the scheduler's reason:

```console
$ kubectl -n kube-system describe pod -l app.kubernetes.io/name=karpenter
```

Add a second node, preferably in another zone, to the managed node group that hosts Karpenter, or run Karpenter on Fargate. For a one-node lab only, set `replicas: 1` in the values file.

## Choosing a Node Autoscaler

The choice depends on where the cluster runs and how much you want to operate:

- **Use the managed option** (EKS Auto Mode, GKE Autopilot or node auto-provisioning, AKS node auto-provisioning) when you are on that cloud and can accept its defaults and limits. You stop operating the autoscaler itself.
- **Use Karpenter** on AWS or Azure when your workloads vary in shape, you want Spot with many instance types, or you do not want to maintain one node group per machine type. Check the provider's maturity before using Karpenter on any other platform.
- **Use the Cluster Autoscaler** on any other cloud, on Cluster API and owned hardware, when you need predictable node shapes from fixed groups, or when your provider has no mature Karpenter implementation. It supports the most platforms.

Do not run two autoscalers over the same nodes. When you migrate from the Cluster Autoscaler to Karpenter, move one node group at a time, and set each group's autoscaling off before Karpenter takes its workloads.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm repo add autoscaler https://kubernetes.github.io/autoscaler` | Add the Cluster Autoscaler chart repository |
| `helm upgrade --install cluster-autoscaler autoscaler/cluster-autoscaler --version 9.61.0 --namespace kube-system --create-namespace -f values.yaml` | Install or upgrade the Cluster Autoscaler |
| `helm upgrade --install karpenter oci://public.ecr.aws/karpenter/karpenter --version 1.15.4 --namespace kube-system --create-namespace -f values.yaml` | Install or upgrade Karpenter |
| `helm upgrade --install karpenter-crd oci://public.ecr.aws/karpenter/karpenter-crd --version 1.15.4 --namespace kube-system --create-namespace` | Install or upgrade Karpenter CRDs before the controller |
| `kubectl -n kube-system get configmap cluster-autoscaler-status -o yaml` | Cluster Autoscaler health and node group sizes |
| `kubectl -n kube-system logs deploy/cluster-autoscaler --tail=500` | Cluster Autoscaler decisions, per node and pod |
| `kubectl get events --field-selector reason=TriggeredScaleUp` | Pods that caused a scale-up |
| `kubectl get events -A --field-selector reason=ScaleDown` | Nodes and pods removed by scale-down |
| `kubectl describe pod <pod> -n <namespace>` | `NotTriggerScaleUp` and scheduler reasons for one pod |
| `kubectl get pdb -A` | PDBs and how many disruptions each allows |
| `kubectl get nodepools -o wide` | Karpenter NodePools with node count, CPU and memory in use |
| `kubectl get nodeclaims -o wide` | Nodes Karpenter launched: type, capacity type, zone, NodePool |
| `kubectl get ec2nodeclasses` | Whether each NodeClass resolved its image, subnets and security groups |
| `kubectl -n kube-system logs -l app.kubernetes.io/name=karpenter -c controller --tail=200` | Karpenter controller log |
| `kubectl get events -A --field-selector source=karpenter` | Karpenter events |
| `kubectl annotate node <node> cluster-autoscaler.kubernetes.io/scale-down-disabled=true` | Keep one node out of Cluster Autoscaler scale-down |

| Annotation or Field | Where | Effect |
| --- | --- | --- |
| `cluster-autoscaler.kubernetes.io/safe-to-evict: "false"` | Pod template | Cluster Autoscaler never evicts the pod for scale-down |
| `cluster-autoscaler.kubernetes.io/safe-to-evict-local-volumes` | Pod template | Names local volumes that may be lost on scale-down |
| `cluster-autoscaler.kubernetes.io/scale-down-disabled: "true"` | Node | Cluster Autoscaler never removes the node |
| `karpenter.sh/do-not-disrupt: "true"` | Pod template or node | Karpenter does not consolidate or drift the node (expiration and interruption still apply) |
| `cluster.x-k8s.io/cluster-api-autoscaler-node-group-min-size` and `-max-size` | MachineDeployment | Opts a Cluster API group into autoscaling |
| `capacity.cluster-autoscaler.kubernetes.io/cpu` and `/memory` | MachineDeployment | Template size for scale-from-zero |

| Cluster Autoscaler Flag | Default | Meaning |
| --- | --- | --- |
| `--scan-interval` | `10s` | How often it looks for pending pods and idle nodes |
| `--scale-down-utilization-threshold` | `0.5` | Requests below this share of a node make it a candidate |
| `--scale-down-unneeded-time` | `10m` | How long a candidate stays idle before removal |
| `--scale-down-delay-after-add` | `10m` | Pause in scale-down after any scale-up |
| `--scale-down-delay-after-failure` | `3m` | Pause in scale-down after a failed removal |
| `--max-node-provision-time` | `15m` | How long it waits for a requested node to register |
| `--max-graceful-termination-sec` | `600` | Longest wait for a pod to stop during scale-down |
| `--expander` | `least-waste` | How it picks among node groups |
| `--expendable-pods-priority-cutoff` | `-10` | Pods below this priority never trigger scale-up |
| `--skip-nodes-with-local-storage` | `true` | Keep nodes whose pods use `emptyDir` or `hostPath` |
| `--skip-nodes-with-system-pods` | `true` | Keep nodes with non-DaemonSet `kube-system` pods |

| Karpenter NodePool Field | Default | Meaning |
| --- | --- | --- |
| `spec.disruption.consolidationPolicy` | `WhenEmptyOrUnderutilized` | `WhenEmpty`, `WhenEmptyOrUnderutilized` or `Balanced` |
| `spec.disruption.consolidateAfter` | `0s` | Quiet time before a node is considered; `Never` disables |
| `spec.disruption.budgets` | `nodes: 10%` | Most nodes disrupted at once, optionally by reason and schedule |
| `spec.template.spec.expireAfter` | `720h` | Node lifetime before forced replacement |
| `spec.limits` | none | Provisioning limit on total CPU, memory, GPU or node count; rapid scale-out can briefly exceed it |
| `spec.weight` | `0` | Preference when several NodePools match |

## Sources

- [Cluster Autoscaler FAQ](https://github.com/kubernetes/autoscaler/blob/master/cluster-autoscaler/FAQ.md): scale-up and scale-down rules, flag defaults, annotations, expanders, the expendable pods cutoff, overprovisioning, status and events.
- [Cluster Autoscaler releases](https://github.com/kubernetes/autoscaler/releases) and [README](https://github.com/kubernetes/autoscaler/blob/master/cluster-autoscaler/README.md): release 1.37.0, chart 9.61.0 and matching minor versions.
- [`cluster-autoscaler/cluster-autoscaler` on Artifact Hub](https://artifacthub.io/packages/helm/cluster-autoscaler/cluster-autoscaler): the official chart and its values.
- [Cluster Autoscaler on AWS](https://github.com/kubernetes/autoscaler/blob/master/cluster-autoscaler/cloudprovider/aws/README.md) and [on Cluster API](https://github.com/kubernetes/autoscaler/blob/master/cluster-autoscaler/cloudprovider/clusterapi/README.md): discovery tags, node templates, size and capacity annotations, and GPU labels.
- [Priority expander](https://github.com/kubernetes-sigs/cluster-autoscaler/blob/main/pkg/expander/priority/readme.md): the priority ConfigMap format.
- [kwok provider](https://github.com/kubernetes-sigs/cluster-autoscaler/blob/main/pkg/cloudprovider/kwok/README.md) and [KWOK releases](https://github.com/kubernetes-sigs/kwok/releases): the local simulation.
- [Karpenter getting started](https://karpenter.sh/docs/getting-started/getting-started-with-karpenter/): Helm install, sample NodePool and EC2NodeClass, permissions and logs.
- [Karpenter NodePools](https://karpenter.sh/docs/concepts/nodepools/) and [disruption](https://karpenter.sh/docs/concepts/disruption/): capacity types, limits, weight, consolidation, budgets, `do-not-disrupt` and `expireAfter`.
- [Karpenter compatibility](https://karpenter.sh/docs/upgrading/compatibility/) and [upgrade guide](https://karpenter.sh/docs/upgrading/upgrade-guide/): Kubernetes 1.37 support, LTS lines and the `karpenter-crd` chart.
- [`karpenter` on Artifact Hub](https://artifacthub.io/packages/helm/aws-karpenter/karpenter) and [Karpenter AWS provider releases](https://github.com/aws/karpenter-provider-aws/releases): chart and controller 1.15.4.
- [Karpenter README](https://github.com/kubernetes-sigs/karpenter) and [Karpenter Cluster API provider](https://github.com/kubernetes-sigs/karpenter-provider-cluster-api): cloud providers and the experimental Cluster API status.
- [Karpenter metrics](https://karpenter.sh/docs/reference/metrics/) and [troubleshooting](https://karpenter.sh/docs/troubleshooting/): metric names and pending-pod log messages.
- [SIG Autoscaling](https://github.com/kubernetes/community/tree/master/sig-autoscaling): the autoscalers as Kubernetes subprojects.
- [VPA quick start](https://github.com/kubernetes/autoscaler/blob/master/vertical-pod-autoscaler/docs/quickstart.md) and [known limitations](https://github.com/kubernetes/autoscaler/blob/master/vertical-pod-autoscaler/docs/known-limitations.md): update modes and VPA with HPA.
- [Kubernetes feature gates](https://kubernetes.io/docs/reference/command-line-tools-reference/feature-gates/): `HPAScaleToZero` beta in v1.37.
- [EKS Auto Mode](https://docs.aws.amazon.com/eks/latest/userguide/automode.html) and [its node pools](https://docs.aws.amazon.com/eks/latest/userguide/create-node-pool.html): managed Karpenter, built-in NodePools and node lifetime.
- [GKE cluster autoscaler](https://docs.cloud.google.com/kubernetes-engine/docs/concepts/cluster-autoscaler) and [node auto-provisioning](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/node-auto-provisioning): flags, profiles and Autopilot.
- [AKS cluster autoscaler](https://learn.microsoft.com/en-us/azure/aks/cluster-autoscaler) and [AKS node auto-provisioning](https://learn.microsoft.com/en-us/azure/aks/node-auto-provisioning): flags, profile defaults and NAP limits.

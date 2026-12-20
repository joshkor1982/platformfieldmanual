---
title: "Cluster API Field Manual"
description: "Run a fleet of Kubernetes clusters as Kubernetes objects with Cluster API: build clusters from a ClusterClass, scale them, roll upgrades, replace failed machines, retire clusters, move and upgrade the management cluster, run disconnected, and choose RKE2 and Metal3 for production."
sidebar:
  label: "Cluster API"
  order: 52
---

Download the [Cluster API PDF](/field-manuals/cluster_api.pdf) for offline use, the [EPUB](/field-manuals/epub/cluster_api.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cluster-api-field-manual).

## About This Manual

This manual covers running a fleet of Kubernetes clusters with Cluster API through their whole life: create, scale, upgrade, remediate (replace failed machines) and retire. It shows a local lab on one computer, then the fleet tasks (ClusterClass, upgrades, health checks, GitOps and add-ons), then the operations work on the management cluster itself (provider upgrades, backup and moving, security and disconnected sites), and then the production choices: RKE2 as the Kubernetes distribution and Metal3 for bare metal. It leaves out writing a provider, ClusterClass runtime extensions, and the account setup of each cloud provider. You need to run Kubernetes and `kubectl` with confidence, as [the Kubernetes manual](/docs/kubernetes/) teaches, and Docker with a few gigabytes of spare memory for the lab. [The Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/#deploy-cluster-api) installs Cluster API with the Proxmox provider, and [the Servers and Out-of-Band Management manual](/docs/servers_oob/) covers the BMC (baseboard management controller) that Metal3 drives. For a first run, start at [Build a Local Lab Fleet](#build-a-local-lab-fleet). If something is failing, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every version, API group, flag and command was checked on 2026-12-15 against the Cluster API book, the project and provider GitHub releases, and each provider's documentation. The manual was written against **Cluster API v1.15.0** (released 2026-12-08) and its `clusterctl`, which serve the `v1beta2` API; the lab uses **kind v0.33.0**, the **Docker infrastructure provider v1.15.0** and the **Helm add-on provider v0.6.6**. The production sections name **Cluster API Provider RKE2 v0.27.4** (2026-12-04) and **Cluster API Provider Metal3 v1.14.3** (2026-11-19) with **Bare Metal Operator v0.14.3**. The lab runs on one computer with Docker. The RKE2 and Metal3 sections need real machines and follow each provider's own documentation; treat them as a design starting point and prove them in a lab of your own before production. Cluster API is a subproject of Kubernetes SIG Cluster Lifecycle (the special interest group that owns cluster installation and upgrade tools such as kubeadm).

## Purpose and Scope

Kubernetes manages Pods with controllers: you declare a Deployment with three replicas, and a controller (a program that runs in a loop) creates or deletes Pods until three exist. Cluster API applies the same loop one level down. It adds custom resources (new object kinds) that describe whole clusters and the machines under them, and controllers that create virtual machines or servers, install Kubernetes on them, and keep the result matching the objects. A cluster becomes a YAML file that you apply, review in Git, and change like any other object.

Here is a concrete example. A platform team runs twelve clusters across two sites. Without Cluster API, each cluster is a set of hand-run `kubeadm` commands or a pipeline that runs once, and a failed node or a Kubernetes upgrade is a ticket for a person. With Cluster API, each cluster is one `Cluster` object in a central cluster. To add a worker to the `edge-3` cluster, you change `replicas: 3` to `replicas: 4` and commit. To upgrade all twelve clusters, you change `version: v1.36.4` to `version: v1.37.0` in each object, one wave at a time, and the controllers replace control-plane machines first, then workers, one machine at a time. When a server dies, a health check notices the node stopped reporting and replaces the machine without anyone running a command.

### Management, Workload and Bootstrap Clusters

Three roles carry the rest of this manual:

- **Management cluster**: the Kubernetes cluster where the Cluster API controllers run and where the `Cluster` objects live. It holds the credentials for every cluster it manages, so it is the most sensitive cluster you run.
- **Workload cluster**: a cluster that Cluster API creates and manages. Your applications run here. A workload cluster does not need Cluster API installed in it.
- **Bootstrap cluster**: a temporary management cluster, usually a kind cluster (Kubernetes in Docker containers) on a laptop or build host. It exists to create the real management cluster.

A management cluster cannot create itself. The usual answer is the **pivot**: a bootstrap cluster creates the first real cluster, you install Cluster API into that new cluster, and `clusterctl move` copies the Cluster API objects across, so the new cluster now manages itself and any others. Then you delete the bootstrap cluster. [Move the Management Cluster](#move-the-management-cluster) walks through it.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/cluster_api-light.svg" alt="How Cluster API builds and runs workload clusters. 1: a temporary kind bootstrap cluster creates the first real cluster, then clusterctl move copies the Cluster API objects into it, the pivot, and the bootstrap cluster is deleted. 2: you change Cluster objects in Git, and a GitOps controller applies them to the management cluster. 3: Cluster API, its core controllers with the kubeadm or RKE2 bootstrap and control plane providers, hands each machine to the infrastructure provider. 4: the infrastructure provider calls the platform API: a cloud, a hypervisor or a server's BMC. 5: the platform boots each machine from an image with its bootstrap data. 6: the machines join as nodes of a workload cluster, whose kubeconfig and certificate authorities stay in Secrets in the management cluster. 7: the controllers keep watching each node, and a MachineHealthCheck replaces a machine whose node stops reporting." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/cluster_api-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Follow the red arrows from a change in Git to a running workload cluster. The bootstrap cluster exists only until the pivot, and the management cluster keeps watching every node and holds every workload cluster's credentials.</figcaption>
</figure>

### Providers Split the Work

Cluster API itself knows how to manage the life of a cluster, but not how to make a virtual machine on a given platform or how to install a given Kubernetes distribution. Providers fill those gaps. Each provider is a set of controllers and custom resources, released on its own schedule:

| Provider type | Job | Examples |
| --- | --- | --- |
| Core | The generic objects: `Cluster`, `Machine`, `MachineSet`, `MachineDeployment`, `MachinePool`, `MachineHealthCheck`, `ClusterClass` | `cluster-api` |
| Infrastructure | Creates the machines and the network pieces (load balancer, VPC) on one platform | Docker (CAPD, lab only), AWS (CAPA), Azure (CAPZ), Google Cloud (CAPG), vSphere (CAPV), Metal3 (CAPM3), Proxmox |
| Bootstrap | Turns a new machine into a Kubernetes node, usually by writing cloud-init user data | kubeadm, RKE2, Talos |
| Control plane | Creates, scales and upgrades the control-plane machines as one group, keeping etcd healthy | kubeadm (`KubeadmControlPlane`), RKE2 (`RKE2ControlPlane`) |
| IPAM (IP address management) | Hands out static node addresses where no DHCP exists | in-cluster, Metal3 |
| Add-on | Installs software into workload clusters after they start | Helm (CAAPH), Rancher Fleet |

`clusterctl`, the Cluster API command-line tool, installs and upgrades providers in a management cluster, generates cluster manifests from provider templates, and moves objects between management clusters. Running `clusterctl config repositories` lists every provider it knows by name.

### The Core Objects

These objects appear in every cluster. They mirror the Kubernetes objects you already know:

| Object | Kubernetes analogy | What it does |
| --- | --- | --- |
| `Cluster` | None: it is the root that owns the rest | One workload cluster: its network ranges, a reference to its infrastructure object and its control plane, and, with a ClusterClass, the whole shape in `spec.topology` |
| `Machine` | Pod | One node's worth of infrastructure. Machines are immutable: a change replaces the machine instead of editing it |
| `MachineSet` | ReplicaSet | Keeps a number of identical Machines |
| `MachineDeployment` | Deployment | Rolls MachineSets for a group of workers, replacing machines one at a time when the template changes |
| `MachinePool` | None | A worker group backed by a platform's own scaling group, such as an AWS Auto Scaling group |
| `KubeadmControlPlane` | StatefulSet for etcd members | The control-plane machines, in an odd number and upgraded one at a time while etcd keeps quorum |
| `MachineHealthCheck` | Liveness probe for nodes | Marks a Machine unhealthy when its node stops reporting, so its owner replaces it |
| `ClusterClass` | A template for whole clusters | One cluster shape that many `Cluster` objects reuse, with variables and patches for the differences |

Each infrastructure provider adds its own kinds beside these, such as `AWSMachineTemplate` or `Metal3MachineTemplate`. A `Machine` points at one of them through `spec.infrastructureRef` and at a bootstrap configuration through `spec.bootstrap.configRef`.

### The `v1beta2` API

Cluster API v1.15 serves the `v1beta2` API version (for example `cluster.x-k8s.io/v1beta2`). The older `v1beta1` API has been deprecated since v1.11, and the version policy states that v1.16, planned for April 2027, stops serving it. Most guides and provider templates written before Cluster API v1.11 (released 2025-08-19) use `v1beta1`. The visible differences: object references use `apiGroup` instead of `apiVersion`, timeouts are integer seconds (`nodeDrainTimeoutSeconds`), and status uses standard Kubernetes conditions. Each provider also declares the API contract it implements, the set of rules that lets core and providers work together. v1.11 introduced the `v1beta2` contract, and core still accepts providers on the older `v1beta1` contract for a transition period. Write new manifests in `v1beta2`.

## Build a Local Lab Fleet

The fastest way to understand the controllers is to watch them work. This lab runs entirely in Docker on one computer: a kind cluster becomes the management cluster, and the Docker infrastructure provider (CAPD) creates each workload node as a Docker container instead of a VM. CAPD exists for development and testing only; nothing in this section is a production design. The lab needs Docker, `kubectl`, kind v0.32.0 or later, and `clusterctl`. On macOS with Docker Desktop, give Docker at least 6 GB of memory.

Every command passes `--kubeconfig` explicitly. The lab writes its own kubeconfig files in the working directory and never touches `~/.kube/config`, so nothing reaches another cluster by accident.

### Install `clusterctl`

Download `clusterctl` from the Cluster API release page. This example is for macOS on Apple silicon; the release also publishes `clusterctl-linux-amd64`, `clusterctl-linux-arm64` and `clusterctl-darwin-amd64`:

```console
$ curl -L --fail -o clusterctl https://github.com/kubernetes-sigs/cluster-api/releases/download/v1.15.0/clusterctl-darwin-arm64
```

The release page lists a SHA-256 digest beside each download. Compute the file's digest and compare it with the page:

```console
$ shasum -a 256 clusterctl
```

For v1.15.0 on `darwin-arm64`, the digest is `ffa9143642d544e407f4a5207efc454fdc86e672b658328a45195812cfc7010f`. Make the file executable and move it into your path:

```console
$ sudo install -m 0755 clusterctl /usr/local/bin/clusterctl
```

Confirm the version:

```console
$ clusterctl version
```

The output includes `GitVersion:"v1.15.0"`. `clusterctl` checks GitHub for a newer release each time it runs. On a host without internet access, turn that check off by setting `CLUSTERCTL_DISABLE_VERSIONCHECK=true`.

### Create the Management Cluster

CAPD creates workload nodes by talking to the Docker daemon, so the kind node must see the host's Docker socket. Save this kind configuration as `kind-capi-lab.yaml`:

```yaml
# kind-capi-lab.yaml: a one-node kind cluster that can reach the host's Docker
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
networking:
  ipFamily: dual
nodes:
- role: control-plane
  extraMounts:
    - hostPath: /var/run/docker.sock
      containerPath: /var/run/docker.sock
```

Create the cluster and write its kubeconfig to a file of its own:

```console
$ kind create cluster --name capi-lab --config kind-capi-lab.yaml --kubeconfig ./mgmt.kubeconfig
```

Turn it into a management cluster. With no versions given, `clusterctl init` installs the latest release of each provider; pin every version so that a rebuild installs the same thing. `--wait-providers` makes the command wait until every controller is running:

```console
$ clusterctl init --core cluster-api:v1.15.0 --bootstrap kubeadm:v1.15.0 --control-plane kubeadm:v1.15.0 --infrastructure docker:v1.15.0 --wait-providers --kubeconfig ./mgmt.kubeconfig
```

`clusterctl` installs cert-manager first, because the provider webhooks need certificates, then one namespace per provider:

```text
Fetching providers
Installing cert-manager version="v1.21.3"
Waiting for cert-manager to be available...
Installing provider="cluster-api" version="v1.15.0" targetNamespace="capi-system"
Installing provider="bootstrap-kubeadm" version="v1.15.0" targetNamespace="capi-kubeadm-bootstrap-system"
Installing provider="control-plane-kubeadm" version="v1.15.0" targetNamespace="capi-kubeadm-control-plane-system"
Installing provider="infrastructure-docker" version="v1.15.0" targetNamespace="capd-system"
Waiting for providers to be available...

Your management cluster has been initialized successfully!
```

Without `--wait-providers`, the command returns while the controllers are still starting, and a `kubectl apply` in the next few seconds fails with `connect: connection refused` from a webhook. [Applying Fails With Webhook Connection Refused](#applying-fails-with-webhook-connection-refused) covers that error.

### Create a Workload Cluster From a ClusterClass

The Docker provider publishes a `development` template built on a ClusterClass named `quick-start`. Generate a cluster named `dev-1` with one control-plane machine and one worker, at Kubernetes v1.36.4 so that the lab can upgrade it later:

```console
$ clusterctl generate cluster dev-1 --flavor development --kubernetes-version v1.36.4 --control-plane-machine-count=1 --worker-machine-count=1 --kubeconfig ./mgmt.kubeconfig > dev-1.yaml
```

The file holds the `quick-start` ClusterClass, the templates it refers to, and one short `Cluster` object. The `Cluster` is the part you edit from now on:

```yaml
apiVersion: cluster.x-k8s.io/v1beta2
kind: Cluster
metadata:
  name: dev-1
  namespace: default
spec:
  clusterNetwork:
    pods:
      cidrBlocks:
      - 192.168.0.0/16
    serviceDomain: cluster.local
    services:
      cidrBlocks:
      - 10.128.0.0/12
  topology:
    classRef:
      name: quick-start          # the ClusterClass that defines the shape
    version: v1.36.4             # one Kubernetes version for the whole cluster
    controlPlane:
      replicas: 1
    workers:
      machineDeployments:
      - class: default-worker    # a worker class defined in the ClusterClass
        name: md-0
        replicas: 1
    variables:
    - name: podSecurityStandard  # one of the ClusterClass's variables
      value:
        audit: restricted
        enabled: true
        enforce: baseline
        warn: restricted
```

The generated file also sets three empty variables (`imageRepository`, `etcdImageTag`, `coreDNSImageTag`); they are trimmed here. Apply the file to the management cluster:

```console
$ kubectl apply -f dev-1.yaml --kubeconfig ./mgmt.kubeconfig
```

```text
clusterclass.cluster.x-k8s.io/quick-start created
devclustertemplate.infrastructure.cluster.x-k8s.io/quick-start-cluster created
kubeadmcontrolplanetemplate.controlplane.cluster.x-k8s.io/quick-start-control-plane created
devmachinetemplate.infrastructure.cluster.x-k8s.io/quick-start-control-plane created
devmachinetemplate.infrastructure.cluster.x-k8s.io/quick-start-default-worker-machinetemplate created
devmachinepooltemplate.infrastructure.cluster.x-k8s.io/quick-start-default-worker-machinepooltemplate created
kubeadmconfigtemplate.bootstrap.cluster.x-k8s.io/quick-start-default-worker-bootstraptemplate created
cluster.cluster.x-k8s.io/dev-1 created
```

From the `topology` section, the controllers create a `KubeadmControlPlane`, a `MachineDeployment`, two `MachineHealthCheck` objects, the Machines, and one Docker container per Machine plus a load balancer container for the API server. Watch the tree build. The first run pulls the `kindest/node` image, which takes a few minutes:

```console
$ clusterctl describe cluster dev-1 --kubeconfig ./mgmt.kubeconfig
```

The tree shows the `Cluster`, its `DevCluster`, the `KubeadmControlPlane` with its Machine, and the worker `MachineDeployment` with its Machine. Each line has `REPLICAS`, `AVAILABLE`, `READY` and `UP TO DATE` counts, a `STATUS`, a `REASON` and a message. While the cluster builds, the messages say what each object waits for, such as "Waiting for Cluster control plane to be initialized". Add `--show-conditions all` to see every condition when something stays `False`.

### Connect to the Workload Cluster

Cluster API stores each workload cluster's admin kubeconfig in a Secret named `<cluster-name>-kubeconfig` in the management cluster. `clusterctl get kubeconfig dev-1` prints it. With Docker Desktop on macOS or Windows, that kubeconfig points at a container address the host cannot reach, so use kind instead, which reads the load balancer's published port:

```console
$ kind get kubeconfig --name dev-1 > dev-1.kubeconfig
```

On Linux with Docker Engine, `clusterctl get kubeconfig dev-1 --kubeconfig ./mgmt.kubeconfig > dev-1.kubeconfig` works directly. List the nodes:

```console
$ kubectl get nodes --kubeconfig ./dev-1.kubeconfig
```

Both nodes report `NotReady`. Cluster API installs Kubernetes, not a pod network: a CNI (Container Network Interface) plugin is your job, or an add-on provider's (see [Install Add-Ons in Every Cluster](#install-add-ons-in-every-cluster)). Install Calico; its default pod range, `192.168.0.0/16`, matches the `Cluster` above:

```console
$ kubectl apply -f https://raw.githubusercontent.com/projectcalico/calico/v3.33.1/manifests/calico.yaml --kubeconfig ./dev-1.kubeconfig
```

Wait for both nodes to report `Ready`:

```console
$ kubectl wait --for=condition=Ready nodes --all --timeout=300s --kubeconfig ./dev-1.kubeconfig
```

Run `clusterctl describe cluster dev-1` again. The `Cluster` line now shows `True` and `Available`. You have a management cluster and a workload cluster, and every later section works on this pair.

## Run the Fleet Lifecycle

With one cluster running, the rest of its life is edits to its `Cluster` object. This section scales the lab cluster, upgrades it, breaks a node to watch remediation, and retires a cluster. Each change goes to `spec.topology`; Cluster API turns it into changes to the underlying objects. With a ClusterClass, direct edits to the generated `KubeadmControlPlane` or `MachineDeployment` are overwritten from the `Cluster`, so always change the `Cluster`.

### Scale Workers and the Control Plane

Scale the `md-0` worker group from one machine to three. The JSON patch replaces the `replicas` field of the first worker group in `spec.topology`:

```console
$ kubectl patch cluster dev-1 --type json -p '[{"op":"replace","path":"/spec/topology/workers/machineDeployments/0/replicas","value":3}]' --kubeconfig ./mgmt.kubeconfig
```

Wait until the MachineDeployment reports all three machines available:

```console
$ kubectl wait --for=condition=Available machinedeployment --all --timeout=300s --kubeconfig ./mgmt.kubeconfig
```

In Git, the same change is one line in the `Cluster` file, which is how you should make it outside a lab (see [Keep Cluster Definitions in Git](#keep-cluster-definitions-in-git)). Scale the control plane the same way, through `spec.topology.controlPlane.replicas`, and keep it at an odd number (1, 3 or 5) so etcd keeps a majority when one member fails. With etcd on the control-plane machines, the default, `KubeadmControlPlane` rejects an even count. [The etcd manual](/docs/etcd/#quorum-how-many-members-must-agree) explains quorum. To let the Cluster Autoscaler change a worker group's size instead, follow [the Cluster Autoscaling manual](/docs/cluster_autoscaling/#scale-nodes-on-your-own-hardware-with-cluster-api), and leave `replicas` unset for that group so the topology controller does not reset it.

### Upgrade Kubernetes, Control Plane First

A Kubernetes upgrade in Cluster API replaces machines instead of upgrading them in place: each new machine boots at the new version, joins, and then an old machine is drained and deleted. The Kubernetes version skew policy dictates the order. The control plane goes first, one minor version at a time, and workers follow. With a ClusterClass, you change one field and Cluster API enforces that order: it upgrades the control plane, waits for it to finish, then upgrades the workers. It also chains minor versions for the control plane, so a jump from v1.35 to v1.37 runs as v1.36 first.

Check what the target version needs before you start:

- **Cluster API supports it.** Cluster API v1.15 creates workload clusters from Kubernetes v1.32 to v1.37, and runs on management clusters from v1.34 to v1.37. Newer Kubernetes minors need a newer Cluster API.
- **A machine image exists for it.** Machines boot from an image that already holds the Kubernetes packages for one version. On a cloud or hypervisor, build it with the Kubernetes image-builder project first. CAPD uses the `kindest/node:<version>` image, which exists only for the versions kind publishes (v1.37.0 and v1.36.4, among others, for kind v0.33.0).
- **Capacity exists for one extra machine.** The default rollout adds a machine before it removes one.

Upgrade the lab cluster to v1.37.0:

```console
$ kubectl patch cluster dev-1 --type merge -p '{"spec":{"topology":{"version":"v1.37.0"}}}' --kubeconfig ./mgmt.kubeconfig
```

Watch the control plane and the workers:

```console
$ kubectl get kubeadmcontrolplane,machinedeployment,machines --kubeconfig ./mgmt.kubeconfig
```

The `KubeadmControlPlane` reports v1.37.0 first, with a new control-plane machine created before the old one is deleted. The MachineDeployment stays at v1.36.4 until the control plane finishes, then rolls its workers one by one. When every Machine shows `v1.37.0` and `UP-TO-DATE` is `True`, confirm from inside the workload cluster:

```console
$ kubectl get nodes --kubeconfig ./dev-1.kubeconfig
```

Two warnings before production:

- **CoreDNS is not upgraded for you.** The kubeadm control plane provider leaves the running CoreDNS version alone unless `kubeadmConfigSpec.clusterConfiguration.dns.imageTag` is set. In the `quick-start` ClusterClass, the `coreDNSImageTag` variable sets it.
- **Workloads must tolerate drains.** Each replaced node is drained first, so applications with one replica go down for a moment, and a PodDisruptionBudget that allows zero disruptions blocks the rollout ([Upgrade Stalls Halfway](#upgrade-stalls-halfway)). [The Kubernetes manual](/docs/kubernetes/#maintain-nodes) covers drains and disruption budgets.

### Replace Failed Machines With MachineHealthChecks

A MachineHealthCheck watches the Machines that match its selector and marks one unhealthy when its node reports a bad condition for longer than a timeout, or never joins at all. The Machine's owner (a MachineSet or the control plane) then deletes it and creates a replacement. This is remediation, and it is how a fleet heals without a person.

The `quick-start` ClusterClass defines health checks for both groups, so `dev-1` already has two:

```console
$ kubectl get machinehealthchecks --kubeconfig ./mgmt.kubeconfig
```

For workers, the class marks a Machine unhealthy when its node's `Ready` condition has been `Unknown` or `False` for 300 seconds. Stop one worker's container to simulate a dead server. Replace `<worker-machine-name>` with a worker name from `kubectl get machines`; CAPD names each container after its Machine:

```console
$ docker stop <worker-machine-name>
```

Watch the Machines. About a minute later the node reports `NotReady`; five minutes after that, the Machine is deleted and a new one with a new name takes its place:

```console
$ kubectl get machines --watch --kubeconfig ./mgmt.kubeconfig
```

Outside a ClusterClass, write the MachineHealthCheck yourself. This one covers the `md-0` workers of a cluster named `prod-1` and stops remediating if more than 40 percent of them are unhealthy at once, because a mass failure usually means a network or platform outage that new machines would not fix:

```yaml
apiVersion: cluster.x-k8s.io/v1beta2
kind: MachineHealthCheck
metadata:
  name: prod-1-md-0-unhealthy
  namespace: default
spec:
  clusterName: prod-1
  selector:
    matchLabels:
      cluster.x-k8s.io/deployment-name: prod-1-md-0
  checks:
    nodeStartupTimeoutSeconds: 600     # a node that never joins is unhealthy after 10 minutes
    unhealthyNodeConditions:
    - type: Ready
      status: Unknown
      timeoutSeconds: 300
    - type: Ready
      status: "False"
      timeoutSeconds: 300
  remediation:
    triggerIf:
      unhealthyLessThanOrEqualTo: 40%  # the default, 100%, never stops
```

Know the limits before you count on remediation:

- Only Machines owned by a MachineSet (and so a MachineDeployment) or by a `KubeadmControlPlane` are remediated.
- The control plane is remediated only with at least two control-plane machines, one machine at a time, and only when removing the member keeps etcd quorum. A one-node control plane is never replaced automatically.
- `KubeadmControlPlane` retries a failing replacement forever unless you set `spec.remediation.maxRetry`.
- On bare metal, "replace" means reprovisioning a server, which takes many minutes and needs a spare host. Size `nodeStartupTimeoutSeconds` for your slowest boot.

### Retire a Cluster

Delete a cluster by deleting its `Cluster` object, never by deleting the file you applied. The `Cluster` owns everything below it, and deleting it lets the providers tear down machines, load balancers and networks in order. Deleting every object in the file at once can delete the infrastructure objects first and leave cloud resources behind that you must clean up by hand.

**Warning:** this destroys the cluster's machines and every workload and volume on them. Back up what you need first; [the Velero manual](/docs/velero/) covers workload backup.

```console
$ kubectl delete cluster dev-1 --kubeconfig ./mgmt.kubeconfig
```

The command waits until the providers finish. If it hangs, see [Deleting a Cluster Hangs](#deleting-a-cluster-hangs).

## Shape a Fleet With ClusterClass

One `Cluster` is easy to manage by hand. Fifty are not, unless they share a shape. A **ClusterClass** is that shared shape: the control-plane template, the worker classes, the infrastructure templates and the default health checks, written once. Each `Cluster` then names a class in `spec.topology.classRef` and fills in only what differs: its name, version, replica counts and **variables**.

Variables are typed inputs that the ClusterClass declares with an OpenAPI schema (the same schema language CRDs use), with defaults and validation. **Patches** in the ClusterClass copy variable values into the templates. The `quick-start` class you generated uses exactly this: its `imageRepository` variable is a string, and a patch writes it into the `KubeadmControlPlaneTemplate` only when it is not empty. This is the variable and its patch, from the generated file:

```yaml
spec:
  variables:
  - name: imageRepository
    required: true
    schema:
      openAPIV3Schema:
        type: string
        default: ""
        example: registry.k8s.io
        description: imageRepository sets the container registry to pull images from.
  patches:
  - name: imageRepository
    description: Sets the imageRepository used for the KubeadmControlPlane.
    enabledIf: '{{ ne .imageRepository "" }}'
    definitions:
    - selector:
        apiVersion: controlplane.cluster.x-k8s.io/v1beta2
        kind: KubeadmControlPlaneTemplate
        matchResources:
          controlPlane: true
      jsonPatches:
      - op: add
        path: /spec/template/spec/kubeadmConfigSpec/clusterConfiguration/imageRepository
        valueFrom:
          variable: imageRepository
```

A cluster at a disconnected site sets the variable to its local registry, and a cluster in the cloud leaves it empty. Both use the same class. The same pattern makes a worker group's machine size, a site's DNS servers or a node label a variable. A worker group can also override a variable for itself alone, under `spec.topology.workers.machineDeployments[].variables.overrides`, so one cluster can carry a small general-purpose group and a large GPU group from one worker class.

Patches can also read **built-in variables** that Cluster API supplies, such as the cluster name and the Kubernetes version of the control plane or of each worker group. The `quick-start` class uses `.builtin.controlPlane.version` to pick the matching `kindest/node` image, which is why the upgrade above needed no other change.

Plan class changes as fleet changes:

- **A change to a ClusterClass reaches every cluster that uses it at once.** If the change touches a template field, every one of those clusters rolls its machines. For a canary, create a new class (for example `prod-v2`), move one cluster to it by changing its `classRef`, which the project calls a rebase, and move the rest in waves.
- **Rotate templates instead of editing them.** Create a new template, point the class at it, then delete the old one. An edit in place reaches clusters only on the next full reconcile, up to 10 minutes later by default.
- **Version the class name** (`prod-v1`, `prod-v2`), so that Git history and `kubectl get clusters` show which clusters run which shape.

## Keep Cluster Definitions in Git

A management cluster that only holds objects someone applied by hand drifts and cannot be rebuilt. Keep every `ClusterClass`, template and `Cluster` file in Git and let a GitOps controller apply them to the management cluster. The repository becomes the fleet's inventory, a pull request becomes the change review, and adding a cluster becomes adding a file. The project's security guidance asks for this second pair of eyes on any create, delete or upgrade.

A layout that scales by site and environment:

```text
fleet/
  classes/
    prod-v2.yaml            # ClusterClass and its templates
  clusters/
    site-a/
      prod-1.yaml           # one Cluster object per file
      prod-2.yaml
    site-b/
      prod-3.yaml
  addons/
    calico.yaml             # HelmChartProxy objects, see the next section
```

Point [Argo CD](/docs/argocd/) or [Flux](/docs/flux/) at `fleet/` in the management cluster. An upgrade wave is then a pull request that changes `version:` in a few `Cluster` files; the next wave is another. Three rules keep GitOps and Cluster API from fighting:

- **Commit the `Cluster` and the class, not the generated objects.** The `KubeadmControlPlane`, MachineDeployments and Machines belong to the controllers. Committing them makes the GitOps tool and the topology controller overwrite each other.
- **Ignore the fields other controllers own.** If the Cluster Autoscaler sizes a worker group, leave its `replicas` unset in Git.
- **Prune with care.** A GitOps tool that prunes deletes a `Cluster` the moment its file disappears from Git, and deleting a `Cluster` destroys it. Turn off automatic pruning for the cluster definitions, or protect them per object: Argo CD honors the annotation `argocd.argoproj.io/sync-options: Prune=false`, and Flux honors `kustomize.toolkit.fluxcd.io/prune: disabled` as a label or an annotation.

To have each new workload cluster join GitOps by itself, install the GitOps agent into it with an add-on provider, the next section's tool. The `<cluster-name>-kubeconfig` Secret also lets a management-side Argo CD register the cluster as a deploy target; [the Argo CD manual](/docs/argocd/#register-clusters-to-deploy-to) covers registration.

## Install Add-Ons in Every Cluster

A cluster from Cluster API has Kubernetes and nothing else: no CNI, no cloud controller manager, no CSI (Container Storage Interface) storage driver. Something must install them in every new cluster. Cluster API offers two mechanisms, and their status differs:

| Mechanism | What it does | Status on the check date |
| --- | --- | --- |
| `ClusterResourceSet` (core, `addons.cluster.x-k8s.io/v1beta2`) | Applies the YAML in ConfigMaps and Secrets to every cluster whose labels match. With `strategy: Reconcile` it re-applies when the source changes | Part of core and enabled by default. The book calls it a basic solution and points advanced cases to an add-on provider. It has no templating or Helm support, and deleting it never removes what it applied |
| Helm add-on provider, CAAPH (`HelmChartProxy`, `addons.cluster.x-k8s.io/v1alpha1`) | Installs a Helm chart into every cluster whose labels match, with values templated from the `Cluster` | A separate SIG Cluster Lifecycle provider at v0.6.6. Its API is still `v1alpha1`, so fields can change between releases |
| Other add-on providers | Rancher Fleet and a cdk8s provider are listed by `clusterctl` | Check each project's maturity before you depend on it |

Use a ClusterResourceSet for one or two small manifests, such as a cloud provider's configuration. Use a HelmChartProxy for anything shipped as a Helm chart, which today is most CNIs and storage drivers.

Install the Helm add-on provider into the lab management cluster:

```console
$ clusterctl init --addon helm:v0.6.6 --wait-providers --kubeconfig ./mgmt.kubeconfig
```

This HelmChartProxy installs metrics-server into every cluster labeled `metrics-server: enabled`. The `--kubelet-insecure-tls` argument suits the lab's self-signed kubelet certificates only; drop it where kubelets have properly signed serving certificates:

```yaml
# metrics-server-hcp.yaml
apiVersion: addons.cluster.x-k8s.io/v1alpha1
kind: HelmChartProxy
metadata:
  name: metrics-server
  namespace: default
spec:
  clusterSelector:
    matchLabels:
      metrics-server: enabled
  repoURL: https://kubernetes-sigs.github.io/metrics-server/
  chartName: metrics-server
  version: 3.14.0                 # pin the chart; unset means "latest", forever
  releaseName: metrics-server     # unset means a generated name, which breaks after a move
  namespace: kube-system
  valuesTemplate: |
    args:
      - --kubelet-insecure-tls
```

Apply it to the management cluster:

```console
$ kubectl apply -f metrics-server-hcp.yaml --kubeconfig ./mgmt.kubeconfig
```

Opt the lab cluster in by labeling it:

```console
$ kubectl label cluster dev-1 metrics-server=enabled --kubeconfig ./mgmt.kubeconfig
```

The provider creates one `HelmReleaseProxy` per matching cluster and installs the chart there. Check the release:

```console
$ kubectl get helmreleaseproxies --kubeconfig ./mgmt.kubeconfig
```

The `STATUS` column shows `deployed` and `REVISION` shows `1`. Labels make add-ons a fleet setting: a cluster file in Git that carries `metrics-server: enabled` and `cni: calico` gets both the moment it exists. `reconcileStrategy: InstallOnce` installs a chart once and then leaves it alone, for agents that manage their own upgrades afterward.

## Upgrade Cluster API and Its Providers

The management cluster's own software ages too. Cluster API releases a minor version about every four months, supports the newest two (N and N-1) fully, keeps the third (N-2) in maintenance mode, and ends each minor release about 12 months after it ships. On the check date, v1.15 and v1.14 were supported, v1.13 was in maintenance mode, and v1.12 reached end of life on 2026-12-08. An upgrade may skip at most three minor versions (v1.12 to v1.15, not v1.11 to v1.15), and downgrades are not supported.

`clusterctl upgrade` replaces the provider controllers and CRDs (custom resource definitions) in the management cluster. It does not touch the workload clusters' machines; the new controllers adopt the existing objects. A provider upgrade can still roll machines later if the new version changes a template default, so read each provider's release notes first.

Back up the management cluster before you start (see [Back Up the Management Cluster](#back-up-the-management-cluster)). Then list what can be upgraded:

```console
$ clusterctl upgrade plan --kubeconfig ./mgmt.kubeconfig
```

The plan checks cert-manager, then lists each installed provider with its current version and the newest release for each API contract. For a management cluster installed at v1.14.5 with the Docker and Helm add-on providers, it reads:

```text
Checking if cert-manager needs upgrade...
Cert-Manager is already up to date

Checking new release availability...

Latest release available for the v1beta2 Cluster API contract version:

NAME                    NAMESPACE                           TYPE                     CURRENT VERSION   NEXT VERSION
addon-helm              caaph-system                        AddonProvider            v0.6.6            Already up to date
bootstrap-kubeadm       capi-kubeadm-bootstrap-system       BootstrapProvider        v1.14.5           v1.15.0
control-plane-kubeadm   capi-kubeadm-control-plane-system   ControlPlaneProvider     v1.14.5           v1.15.0
cluster-api             capi-system                         CoreProvider             v1.14.5           v1.15.0
infrastructure-docker   capd-system                         InfrastructureProvider   v1.14.5           v1.15.0

You can now apply the upgrade by executing the following command:

clusterctl upgrade apply --contract v1beta2
```

Upgrade everything to the newest release of the `v1beta2` contract. `clusterctl` scales each old controller down, deletes it while keeping its namespace and CRDs, and installs the new one:

```console
$ clusterctl upgrade apply --contract v1beta2 --wait-providers --kubeconfig ./mgmt.kubeconfig
```

Confirm the versions the management cluster now runs:

```console
$ kubectl get providers -A --kubeconfig ./mgmt.kubeconfig
```

For a controlled upgrade, name each provider and version instead of `--contract`. Upgrade the core and kubeadm providers together, because the kubeadm control plane provider requires the bootstrap provider of the same version:

```console
$ clusterctl upgrade apply --core cluster-api:v1.15.0 --bootstrap kubeadm:v1.15.0 --control-plane kubeadm:v1.15.0 --infrastructure docker:v1.15.0 --wait-providers --kubeconfig ./mgmt.kubeconfig
```

Three cautions from the project's documentation:

- **Pair providers by their compatibility tables, not by the contract alone.** Providers release on their own schedules. On the check date, CAPRKE2 v0.27.4 was tested against Cluster API v1.13 and v1.14, and CAPM3 v1.14.3 pairs with Cluster API v1.14; CAPM3 v1.15 existed only as a release candidate. A fleet that uses those providers stays on Cluster API v1.14.5 until they publish releases tested with v1.15.
- **Controller flags set by hand are lost.** `clusterctl upgrade` reinstalls each provider from its release manifest. Flags you added by editing a Deployment, such as a feature gate, must be applied again. Keep them in `clusterctl.yaml` variables instead, so every install and upgrade carries them.
- **The API version moves on.** v1.16 stops serving `v1beta1`. Before that upgrade, convert every manifest in Git to `v1beta2` and confirm that every provider you run implements the `v1beta2` contract. `clusterctl convert` exists for core objects, but the project marks it experimental.

The Cluster API Operator, a controller that installs providers from `CoreProvider` and `InfrastructureProvider` objects, is the declarative alternative to `clusterctl init` and `upgrade` when GitOps manages the management cluster too. [The Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/#on-kubernetes-with-helm) installs it with Helm.

## Move the Management Cluster

`clusterctl move` copies every Cluster API object for the clusters in one namespace from one management cluster to another, then deletes them from the source. It pauses the clusters first, so the source stops reconciling, and it copies Secrets with them, including each cluster's certificate authorities and kubeconfig. Status is not copied; the controllers in the target rebuild it. Use it for two jobs: the bootstrap pivot, and replacing a management cluster you are about to retire.

The project designed and tests `move` for the bootstrap pivot. It warns that `move` assumes stable clusters, and that it was not designed as a backup or restore tool. Never move a cluster while it is scaling, upgrading or remediating.

To pivot from a bootstrap cluster:

1. Create the bootstrap cluster with kind and run `clusterctl init` in it with the providers you need.
2. Apply a `Cluster` for the future management cluster and wait until it is available. It needs at least one worker, because the Cluster API controllers do not run on a control plane with the default `NoSchedule` taint.
3. Get its kubeconfig and run `clusterctl init` against it with the same provider versions, or newer ones. The target's providers must be at least as new as the source's.
4. Move the objects, as below.
5. Delete the bootstrap cluster.

Rehearse the move first. `--dry-run` lists what would move without changing anything; add `-v 3` or higher for detail:

```console
$ clusterctl move --to-kubeconfig ./target.kubeconfig --namespace default --dry-run --kubeconfig ./mgmt.kubeconfig
```

Move the objects:

```console
$ clusterctl move --to-kubeconfig ./target.kubeconfig --namespace default --kubeconfig ./mgmt.kubeconfig
```

Confirm in the target that every cluster is still available and that nothing rolled:

```console
$ clusterctl describe cluster <cluster-name> --kubeconfig ./target.kubeconfig
```

For the first minute the clusters show `NotAvailable`, because status was not copied; the controllers rebuild it, and the cluster returns to `Available` with the same Machine names as before. Two things do not carry over cleanly:

- **Add-ons with generated release names.** The Helm add-on provider recreates its `HelmReleaseProxy` objects in the target. If a `HelmChartProxy` has no `releaseName`, the new proxy generates a new name and tries a second install of the chart, which fails on objects the first release owns. Always set `releaseName`. To recover, set it to the name of the release already in the cluster (`helm list -A` shows it); the provider then adopts the existing release.
- **Paused objects in the source.** If a move fails partway, see [`clusterctl move` Fails](#clusterctl-move-fails).

When the new management cluster manages itself (its own `Cluster` object lives in it), a failure of that cluster also stops the controller that would repair it. Keep the rebuild procedure written down and practiced, and keep its definitions in Git, so that a bootstrap cluster can recreate it.

### Back Up the Management Cluster

Git holds the desired state, but not everything the management cluster needs. The controllers generate four Secrets per cluster, `<cluster-name>-ca`, `-etcd`, `-proxy` and `-sa`: the certificate authorities and service-account key that every node and kubeconfig of that cluster trusts. If you lose them and re-apply the `Cluster` from Git, the controllers generate new authorities that the running nodes do not trust, and you can no longer manage those clusters. Back up three things:

- **The Git repository**, which already has history.
- **The cluster Secrets**, encrypted, in a store outside the management cluster. A Velero backup of the namespaces that hold your `Cluster` objects captures them with everything else; [the Velero manual](/docs/velero/) covers it. Treat that backup as a copy of every cluster's root of trust.
- **The provider installation**: the exact versions and your `clusterctl.yaml`, so a rebuilt management cluster runs the same controllers.

`clusterctl move --to-directory <dir>` writes the objects to files and `--from-directory <dir>` reads them back. The project states that these share every limit of `move`; they replaced the old `clusterctl backup` and `restore` commands for that reason. Treat a directory export as an extra copy, taken when every cluster is stable, not as your only backup. Practice a restore into a fresh kind cluster before you depend on any of these.

## Secure the Management Cluster

The management cluster holds, for every cluster it manages, the admin kubeconfig, the certificate authorities, and the cloud, hypervisor or BMC credentials that can create and delete machines. Anyone who can read Secrets in its cluster namespaces owns the whole fleet. The project's security guidelines lead to these rules:

- **Run nothing else on it.** No application workloads, no shared CI runners. Keep its API server off the public internet and reachable only from the GitOps controller and the platform team.
- **Grant least privilege on both sides.** Give each infrastructure provider a dedicated identity with only the permissions to create and delete the cluster's machines, never an administrator or root account. Inside the management cluster, give people read access to `Cluster` and `Machine` objects, and no access to Secrets.
- **Isolate the clusters from each other.** Give each workload cluster its own certificate authority; do not chain workload CAs to the management cluster's. Put production clusters in a separate account, subscription or network from the management cluster where the platform allows it.
- **Audit everything.** Turn on API audit logging in the management cluster and in each workload cluster, keep the cloud or hypervisor API logs, and alert on mass machine creation or deletion, provider restarts and changes to the provider Deployments. [The Kubernetes Security manual](/docs/kubernetes_security/) covers audit policy.
- **Review every change.** Creating, deleting and upgrading clusters goes through pull requests with a second approver, as [Keep Cluster Definitions in Git](#keep-cluster-definitions-in-git) sets up.
- **Verify provider images.** Cluster API signs its controller images with cosign. Verify them before you mirror them; [the Cosign manual](/docs/cosign/) explains keyless verification.
- **Rotate control-plane certificates before they expire.** kubeadm issues component certificates valid for one year. Set `spec.rollout.before.certificatesExpiryDays` on the `KubeadmControlPlane` (minimum 7, for example 21) so the control plane rolls new machines in time, and alert on certificate expiry anyway.

[The Secrets manual](/docs/secrets/) covers keeping provider credentials out of Git.

## Run Cluster API Disconnected

At a site with no internet link, every download that `clusterctl` and the controllers make must come from something you carry in. There are three kinds: the provider release files (`*-components.yaml`, `metadata.yaml` and cluster templates), the container images those files reference, and the node images and packages the machines boot from.

`clusterctl` reads its configuration from `$XDG_CONFIG_HOME/cluster-api/clusterctl.yaml`, or from the file you name with `--config`. Three settings in it make a disconnected install work.

**A local provider repository.** Copy each provider's release files into a folder per provider and version, named `<provider-type>-<provider-name>/<version>/`, and point `clusterctl` at the files. A layout for the lab's providers:

```text
/opt/capi-repo/
  cluster-api/v1.15.0/            core-components.yaml, metadata.yaml
  bootstrap-kubeadm/v1.15.0/      bootstrap-components.yaml, metadata.yaml
  control-plane-kubeadm/v1.15.0/  control-plane-components.yaml, metadata.yaml
  infrastructure-docker/v1.15.0/  infrastructure-components-development.yaml, metadata.yaml, cluster-template-development.yaml, clusterclass-quick-start.yaml
  cert-manager/v1.21.3/           cert-manager.yaml
```

**Image overrides.** The `images` setting rewrites every image in the provider manifests to your registry. It must be used with an explicit provider version on every command.

**A cert-manager source.** `clusterctl init` installs cert-manager from GitHub unless told otherwise.

This `clusterctl.yaml` combines the three. `registry.example.test` stands for your site's registry:

```yaml
# $XDG_CONFIG_HOME/cluster-api/clusterctl.yaml
providers:
  - name: "cluster-api"
    url: "/opt/capi-repo/cluster-api/v1.15.0/core-components.yaml"
    type: "CoreProvider"
  - name: "kubeadm"
    url: "/opt/capi-repo/bootstrap-kubeadm/v1.15.0/bootstrap-components.yaml"
    type: "BootstrapProvider"
  - name: "kubeadm"
    url: "/opt/capi-repo/control-plane-kubeadm/v1.15.0/control-plane-components.yaml"
    type: "ControlPlaneProvider"
  - name: "docker"
    url: "/opt/capi-repo/infrastructure-docker/v1.15.0/infrastructure-components-development.yaml"
    type: "InfrastructureProvider"
cert-manager:
  url: "/opt/capi-repo/cert-manager/v1.21.3/cert-manager.yaml"
  version: "v1.21.3"
images:
  all:
    repository: registry.example.test/capi   # every provider image comes from here
CLUSTERCTL_DISABLE_VERSIONCHECK: "true"
```

Before you run `init` at the site, render one provider with the configuration and check that its image now points at your registry:

```console
$ clusterctl generate provider --infrastructure docker:v1.15.0 --config ./clusterctl.yaml
```

The Deployment in the output reads `image: registry.example.test/capi/capd-manager:v1.15.0`. `clusterctl generate cluster` reads its templates from the same local folders, so cluster manifests need no network either. The overrides change only the provider controllers; the images inside the workload clusters come from the node image and the `imageRepository` variable described below.

To list the images to mirror, run this against a fresh, empty cluster with the same provider list as your `init`. On a management cluster that already has providers installed, it lists only the images still missing:

```console
$ clusterctl init list-images --core cluster-api:v1.15.0 --bootstrap kubeadm:v1.15.0 --control-plane kubeadm:v1.15.0 --infrastructure docker:v1.15.0 --kubeconfig ./mgmt.kubeconfig
```

For the lab's providers, the list includes cert-manager, because `init` installs it too:

```text
gcr.io/k8s-staging-cluster-api/capd-manager:v1.15.0
quay.io/jetstack/cert-manager-cainjector:v1.21.3
quay.io/jetstack/cert-manager-controller:v1.21.3
quay.io/jetstack/cert-manager-webhook:v1.21.3
registry.k8s.io/cluster-api/cluster-api-controller:v1.15.0
registry.k8s.io/cluster-api/kubeadm-bootstrap-controller:v1.15.0
registry.k8s.io/cluster-api/kubeadm-control-plane-controller:v1.15.0
```

Mirror those images to the site registry with the tools from [the Harbor manual](/docs/harbor/) or [the Zarf manual](/docs/zarf/). Then cover the machines themselves:

- **Node images.** Bake the Kubernetes packages and the images kubeadm pulls into the machine image with image-builder, so a booting node downloads nothing. Point the cluster at the site registry, for example through an `imageRepository` variable in the ClusterClass.
- **Add-on charts.** Every HelmChartProxy `repoURL` must point at a chart repository or OCI registry on site.
- **Rebuild from an empty cache.** A management cluster with images already cached proves nothing. Rebuild the lab with the network unplugged before you trust the procedure.

## Run Production Fleets With RKE2

kubeadm, the default bootstrap and control plane provider, builds an upstream Kubernetes cluster from packages you install in the machine image. RKE2 is SUSE's Kubernetes distribution, built for security-sensitive environments: it ships its own container runtime and embedded etcd, offers CIS profiles (settings that follow the CIS Kubernetes Benchmark, a published security checklist), and has a documented air-gapped install. [The Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/#pick-a-kubernetes-distribution) compares distributions. Cluster API Provider RKE2 (CAPRKE2), maintained by Rancher, provides both an RKE2 bootstrap provider and an RKE2 control plane provider, so RKE2 replaces kubeadm in both roles while the infrastructure provider stays the same.

On the check date the current release was v0.27.4 (2026-12-04). It implements the `v1beta2` contract and its end-to-end tests run against Cluster API v1.13 and v1.14. Install it with the core and the infrastructure provider; both RKE2 providers are known to `clusterctl` under the name `rke2`. This example pairs it with Metal3 and the core release it was tested with:

```console
$ clusterctl init --core cluster-api:v1.14.5 --bootstrap rke2:v0.27.4 --control-plane rke2:v0.27.4 --infrastructure metal3:v1.14.3 --wait-providers --kubeconfig ./mgmt.kubeconfig
```

Two kinds change in your cluster definitions. An `RKE2ControlPlane` takes the place of `KubeadmControlPlane`, and an `RKE2ConfigTemplate` takes the place of the workers' `KubeadmConfigTemplate`. RKE2 versions carry the distribution suffix, such as `v1.37.3+rke2r1` (the current RKE2 release on the check date). This control plane, adapted from the provider's examples, runs three servers with the CIS profile and Calico:

```yaml
apiVersion: controlplane.cluster.x-k8s.io/v1beta2
kind: RKE2ControlPlane
metadata:
  name: prod-1-control-plane
  namespace: site-a
spec:
  replicas: 3
  version: v1.37.3+rke2r1
  registrationMethod: control-plane-endpoint   # nodes join through the cluster's API endpoint
  rolloutStrategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1                              # add a new server before removing an old one
  serverConfig:
    cni: calico                                # one of none, calico, canal, cilium
  agentConfig:
    cisProfile: cis                            # apply RKE2's CIS hardening profile
  machineTemplate:
    spec:
      infrastructureRef:
        apiGroup: infrastructure.cluster.x-k8s.io
        kind: Metal3MachineTemplate
        name: prod-1-controlplane
      deletion:
        nodeDrainTimeoutSeconds: 300
```

Three behaviors differ from kubeadm:

- **RKE2 brings its own CNI.** `serverConfig.cni` installs Calico, Canal (the default), or Cilium with the cluster, so the CNI step from the lab disappears.
- **The registration method is fixed at creation.** `registrationMethod` decides how new nodes find the cluster (`control-plane-endpoint`, the default, or `address` with a load balancer or virtual IP in `registrationAddress`, among others). You cannot change it later.
- **Air-gapped installs use a prepared image.** Set `agentConfig.airGapped: true` in the control plane and in the worker `RKE2ConfigTemplate`. The provider then expects the RKE2 install script in `/opt/install.sh` and the RKE2 release artifacts in `/opt/rke2-artifacts` inside the machine image, and downloads nothing.

The CIS profile also expects Pod Security admission settings and node preparation from the RKE2 hardening guide. Read the provider's CIS topic before you turn it on, and test that your workloads still start.

## Run Bare Metal With Metal3

On servers you own, there is no cloud API that creates a machine. Metal3 (pronounced "metal kubed") supplies one. It is a CNCF project, at the Incubating maturity level since 2025-08-14, with three parts that run in the management cluster:

- **Ironic**, the OpenStack bare metal service, which powers servers on and off through their BMC, boots them over the network, inspects their hardware, cleans their disks and writes an OS image.
- **Bare Metal Operator (BMO)**, which represents each physical server as a `BareMetalHost` (BMH) object and drives Ironic to match it.
- **Cluster API Provider Metal3 (CAPM3)**, the infrastructure provider. When Cluster API asks for a machine, CAPM3 claims an available `BareMetalHost` that matches a label selector and has it provisioned with the cluster's image and bootstrap data.

The CAPM3 release follows the Cluster API minor version: CAPM3 v1.14.x pairs with Cluster API v1.14.x. On the check date the current releases were CAPM3 v1.14.3, BMO v0.14.3 and the Metal3 IP address manager v1.14.3, all `v1beta2` where they implement the Cluster API contract, with v1.15 release candidates out. `clusterctl init --infrastructure metal3:v1.14.3` installs CAPM3 only. Bare Metal Operator and Ironic install separately from their own repositories, as the Metal3 user guide describes, and the project's own walkthrough is the metal3-dev-env environment, which builds the whole stack with virtual machines standing in for servers.

You enroll each server once, with what Ironic needs to reach its BMC. Store the BMC credentials in a Secret with `username` and `password` keys, then create the host. This one uses Redfish virtual media (the BMC mounts the boot image over the network); [the Servers and Out-of-Band Management manual](/docs/servers_oob/#use-redfish) covers Redfish:

```yaml
apiVersion: metal3.io/v1alpha1
kind: BareMetalHost
metadata:
  name: rack1-server04
  namespace: site-a
  labels:
    cluster-role: control-plane        # CAPM3 selects hosts by label
spec:
  online: true
  bootMode: UEFI
  bootMACAddress: "52:54:00:12:34:56"  # a NIC on the server, not the BMC's own NIC
  bmc:
    address: redfish-virtualmedia://192.0.2.14/redfish/v1/Systems/1
    credentialsName: rack1-server04-bmc
```

Each host moves through registering and inspecting to `available`, at which point CAPM3 may claim it. A `Metal3MachineTemplate` names the image and which hosts a machine may use:

```yaml
apiVersion: infrastructure.cluster.x-k8s.io/v1beta2
kind: Metal3MachineTemplate
metadata:
  name: prod-1-controlplane
  namespace: site-a
spec:
  template:
    spec:
      hostSelector:
        matchLabels:
          cluster-role: control-plane
      image:
        url: http://images.example.test/ubuntu-2404-rke2-v1.37.3.raw
        checksum: http://images.example.test/ubuntu-2404-rke2-v1.37.3.raw.sha256sum
        checksumType: sha256
        diskFormat: raw                # the v1beta2 name; v1beta1 called it format
```

Bare metal changes the fleet tasks in ways a cloud never shows:

- **Spare capacity is a spare server.** A rolling upgrade with `maxSurge: 1` and every remediation need an `available` host. Keep at least one spare host per host selector, or set `maxSurge: 0` for workers so the rollout removes a machine before it adds one.
- **Everything is slower.** Inspection, disk cleaning and provisioning take minutes per server. Raise `nodeStartupTimeoutSeconds` in health checks to match.
- **Disks are wiped by default.** When a machine is deleted, Ironic cleans the host's disks before it becomes `available` again (`automatedCleaningMode: metadata`). To keep local data across an upgrade, set `nodeReuse: true` in the `Metal3MachineTemplate` and `automatedCleaningMode: disabled`, before the upgrade starts.
- **`BareMetalHost` objects belong to the hosts' namespace and move with the cluster.** All of a cluster's objects, including its hosts, must sit in one namespace. A pivot moves the hosts too, and Ironic must run in the target first; the Metal3 pivoting guide covers it.
- **Dell iDRAC needs its own driver.** The Metal3 hardware table gives Dell iDRAC 8 and later the `idrac-redfish://` (network boot) and `idrac-virtualmedia://` address schemes, and says plain `redfish-virtualmedia://` must not be used on Dell servers.

Metal3 is one of several ways to reach bare metal. Tinkerbell, metal-stack, MAAS (through a community provider) and Bring Your Own Host are also listed by `clusterctl config repositories`; [the Servers and Out-of-Band Management manual](/docs/servers_oob/#use-a-provisioning-system) compares provisioning systems.

## Choose Providers

Pick the infrastructure provider first, because it decides which bootstrap and control plane providers are tested with it. The SIG Cluster Lifecycle providers for the large platforms, and their newest releases on the check date:

| Platform | Provider | Newest release on 2026-12-15 |
| --- | --- | --- |
| AWS | CAPA, `aws` | v2.13.1 (2026-09-30) |
| Azure | CAPZ, `azure` | v1.28.1 (2026-11-10) |
| Google Cloud | CAPG, `gcp` | v1.13.1 (2026-08-11) |
| vSphere | CAPV, `vsphere` | v1.17.0 (2026-09-02) |
| Bare metal | CAPM3, `metal3` (Metal3 project) | v1.14.3 (2026-11-19) |
| Proxmox VE | `proxmox` (community, IONOS) | see [the Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/#describe-clusters-as-data) |

Each provider publishes a table of the Cluster API versions it supports; read it before every core upgrade. On a managed Kubernetes service, some providers can also create the managed control plane (for example CAPA for Amazon EKS and CAPZ for Azure AKS), which trades the control-plane work for the cloud's upgrade schedule. For the distribution, use kubeadm when you build your own machine images and want upstream Kubernetes, and RKE2 when you need its hardening profile and air-gapped install.

## Failure Modes and Fixes

Start every investigation in the management cluster. `clusterctl describe cluster <cluster-name> --show-conditions all` shows the whole tree with each object's conditions, and the failing object's message usually names the cause. The provider controller logs carry the rest:

```console
$ kubectl logs -n capi-system deployment/capi-controller-manager --kubeconfig ./mgmt.kubeconfig
```

The control plane, bootstrap and infrastructure controllers run in their own namespaces (`capi-kubeadm-control-plane-system`, `capi-kubeadm-bootstrap-system`, `capd-system` in the lab, `capm3-system` for Metal3).

### Applying Fails With Webhook Connection Refused

Symptom: `kubectl apply` of a cluster, ClusterClass or template fails with `failed calling webhook ... connect: connection refused`.

Likely causes, in order:

1. The providers were installed or upgraded seconds ago, and their controller pods are not running yet. The lab hits this when `clusterctl init` runs without `--wait-providers`.
2. cert-manager is not running, so the webhook has no serving certificate.
3. A provider controller crashes on start, often after a manual flag edit or a version mismatch between providers.

List the provider pods and their state:

```console
$ kubectl get pods -A --kubeconfig ./mgmt.kubeconfig
```

If the pods are starting, wait for every Deployment to become available, then apply again:

```console
$ kubectl wait --for=condition=Available deployment --all -A --timeout=300s --kubeconfig ./mgmt.kubeconfig
```

If a pod is in `CrashLoopBackOff`, read its log; a version mismatch shows up there as an unknown API version or contract.

### Machines Stay in Provisioning

Symptom: `kubectl get machines` shows `Provisioning` or `Pending` for many minutes, and no node appears.

Likely causes, in order:

1. The infrastructure provider cannot create the machine: wrong or expired credentials, a missing permission, a quota limit, or a template that names an image, network or flavor that does not exist.
2. On bare metal, no `BareMetalHost` is `available` that matches the template's `hostSelector`.
3. Workers wait on purpose: until the control plane is initialized, worker Machines stay `Pending` with the reason "Waiting for Cluster control plane to be initialized".

Show the failing Machine's conditions:

```console
$ clusterctl describe cluster <cluster-name> --show-conditions Machine --kubeconfig ./mgmt.kubeconfig
```

Then read the infrastructure machine behind it, whose conditions carry the platform's own error:

```console
$ kubectl describe <infrastructure-machine-kind> <name> -n <namespace> --kubeconfig ./mgmt.kubeconfig
```

For Metal3, list the hosts and their provisioning state:

```console
$ kubectl get baremetalhosts -n <namespace> --kubeconfig ./mgmt.kubeconfig
```

Fix the credentials, permissions or template, or free or enroll a host. A Machine retries on its own after the fix.

### Cluster Never Becomes Ready

Symptom: the machines exist and reach `Running` or `Provisioned`, but the `Cluster` stays `Available: False`, or nodes stay `NotReady`.

Likely causes, in order:

1. No CNI is installed. Nodes stay `NotReady` until a pod network exists; Cluster API does not install one.
2. Bootstrap failed on the machine: cloud-init could not finish, often because the machine cannot reach the control-plane endpoint, a registry or a package mirror, or because the image holds a different Kubernetes version than the Machine asks for.
3. The control-plane endpoint (a load balancer or virtual IP) does not forward to the API servers, so nodes never join.

Check the nodes from inside the workload cluster:

```console
$ kubectl get nodes --kubeconfig ./<cluster-name>.kubeconfig
```

If nodes are `NotReady`, install the CNI. If a machine never became a node, read its bootstrap log. Reach the machine over its console or SSH and read `/var/log/cloud-init-output.log`; in the lab, run it in the node's container:

```console
$ docker exec <machine-name> cat /var/log/cloud-init-output.log
```

Fix the network path or the image. A machine that failed bootstrap does not retry; delete the Machine and its owner creates a new one, or let a MachineHealthCheck with `nodeStartupTimeoutSeconds` do it for you.

### Upgrade Stalls Halfway

Symptom: after a version change, one new machine comes up but the rollout stops, or the control plane finishes and the workers never start.

Likely causes, in order:

1. A drain cannot finish. A PodDisruptionBudget that allows zero disruptions, or a pod with no controller, blocks the eviction of an old node.
2. The new machine cannot boot: no machine image for the new version, or (in the lab) no `kindest/node` image for it.
3. No capacity for the surge machine: quota, or no spare `BareMetalHost`.
4. Workers wait on purpose until the control plane reports the new version everywhere, and Cluster API's MachineSet preflight checks hold them while the control plane is still changing.

Show the conditions of the control plane and the worker groups:

```console
$ clusterctl describe cluster <cluster-name> --show-conditions KubeadmControlPlane,MachineDeployment --kubeconfig ./mgmt.kubeconfig
```

A drain problem names the blocking pods in the old Machine's `Deleting` condition:

```console
$ kubectl describe machine <old-machine-name> --kubeconfig ./mgmt.kubeconfig
```

Fix the disruption budget or scale the blocking workload, publish the missing image, or free capacity. Do not delete Machines by hand to push a control-plane rollout along: the control plane provider removes members in an order that keeps etcd quorum, and a manual delete can break it.

### `clusterctl move` Fails

Symptom: `clusterctl move` stops with an error, or finishes but clusters in the target do not become available.

Likely causes, in order:

1. The target is missing a provider, or runs an older version of one, than the source.
2. A cluster is not stable: a machine is provisioning, deleting or upgrading, or an object carries the `clusterctl.cluster.x-k8s.io/block-move` annotation, which `move` waits on.
3. The target cannot reach what the source could: the platform API, the BMC network, or (in the lab) the host's Docker socket.
4. For Metal3, Ironic is not running in the target, or the hosts' namespace did not move with the cluster.

Compare the providers on both sides:

```console
$ kubectl get providers -A --kubeconfig ./target.kubeconfig
```

Rehearse with `--dry-run -v 5` to see which object stops the move. Fix the providers or wait for the clusters to settle, then run the move again. If a move stopped partway, the source clusters stay paused (`spec.paused: true`); do not unpause them in both management clusters, or two sets of controllers will manage the same machines.

### Deleting a Cluster Hangs

Symptom: `kubectl delete cluster` does not return, and the `Cluster` shows a deletion timestamp for many minutes.

Likely causes, in order:

1. The provider cannot delete infrastructure: credentials were removed before the cluster, or someone deleted resources outside Cluster API and the provider keeps waiting.
2. A drain blocks a Machine's deletion, as in an upgrade.
3. The provider controller is not running, so nothing removes the finalizers (the markers that hold an object until its controller cleans up).

Show what is left and why:

```console
$ clusterctl describe cluster <cluster-name> --show-conditions all --kubeconfig ./mgmt.kubeconfig
```

Restore the credentials or the controller and let it finish. Removing finalizers by hand makes the objects disappear but leaves the real machines, disks and load balancers running, and billing; clean those up on the platform yourself if you ever must.

### A MachineHealthCheck Does Not Replace a Broken Machine

Symptom: a node has been `NotReady` for longer than the health check's timeout, but nothing replaces it.

Likely causes, in order:

1. Remediation is short-circuited: more machines are unhealthy than `unhealthyLessThanOrEqualTo` allows.
2. The Machine is a control-plane member and the rules forbid remediation: the control plane has only one machine, another remediation is still in progress, or removing the member would lose etcd quorum.
3. The selector does not match the Machine, or the Machine is not owned by a MachineSet or control plane.
4. `KubeadmControlPlane` reached `spec.remediation.maxRetry`.

Show the health check's counts and conditions:

```console
$ kubectl describe machinehealthcheck <name> --kubeconfig ./mgmt.kubeconfig
```

If many machines failed together, fix the shared cause (network, storage, platform) before you raise the threshold. For a one-machine control plane, there is no automatic recovery; restore it from an etcd backup, as [the etcd manual](/docs/etcd/#disaster-recovery-order) describes, and run three control-plane machines from then on.

## Choosing Cluster API

Choose Cluster API when you run many clusters, or clusters on hardware you own, and want them to heal and upgrade without a person running commands. Its value grows with the fleet: one ClusterClass and one pull request upgrade fifty clusters in waves, and a dead server is replaced while you sleep. Its cost is a management cluster that you must run, secure, back up and upgrade, and providers that release on their own schedules.

Choose something else when:

- **You run one to three clusters on a managed service.** The cloud console or [Terraform](/docs/terraform/) creates an EKS, AKS or GKE cluster, and the provider handles control-plane upgrades. A management cluster would add more work than it saves.
- **You need a plan step before every change.** Terraform and OpenTofu show a reviewable plan. Cluster API acts as soon as the object changes, so the review happens in the pull request instead.
- **You want a self-service API over clusters and cloud resources together.** [Crossplane](/docs/crossplane/) composes cloud resources behind your own API. Some platforms put Crossplane in front and let it create `Cluster` objects; others keep them separate.

Many platforms combine them: OpenTofu builds the networks, accounts and the management cluster, Cluster API builds and runs the workload clusters, and GitOps installs what runs inside them. [The Choosing Your Automation Layer manual](/docs/automation_layer/#cluster-api) shows that split as a worked example.

## Quick Reference

| Task | Command |
| --- | --- |
| Create a kind management cluster | `kind create cluster --name capi-lab --config kind-capi-lab.yaml --kubeconfig ./mgmt.kubeconfig` |
| Install pinned providers | `clusterctl init --core cluster-api:v1.15.0 --bootstrap kubeadm:v1.15.0 --control-plane kubeadm:v1.15.0 --infrastructure <provider>:<version> --wait-providers --kubeconfig ./mgmt.kubeconfig` |
| List known providers | `clusterctl config repositories` |
| Generate a cluster manifest | `clusterctl generate cluster <name> --flavor <flavor> --kubernetes-version <version> --kubeconfig ./mgmt.kubeconfig > <name>.yaml` |
| Show a cluster's tree and conditions | `clusterctl describe cluster <name> --show-conditions all --kubeconfig ./mgmt.kubeconfig` |
| Get a workload kubeconfig | `clusterctl get kubeconfig <name> --kubeconfig ./mgmt.kubeconfig > <name>.kubeconfig` |
| Scale a worker group | `kubectl patch cluster <name> --type json -p '[{"op":"replace","path":"/spec/topology/workers/machineDeployments/0/replicas","value":<n>}]'` |
| Upgrade Kubernetes | `kubectl patch cluster <name> --type merge -p '{"spec":{"topology":{"version":"<version>"}}}'` |
| List machines and health checks | `kubectl get machines,machinehealthchecks -A --kubeconfig ./mgmt.kubeconfig` |
| Force a rolling replacement of workers | `clusterctl alpha rollout restart machinedeployment/<name> --kubeconfig ./mgmt.kubeconfig` |
| Plan a provider upgrade | `clusterctl upgrade plan --kubeconfig ./mgmt.kubeconfig` |
| Upgrade providers | `clusterctl upgrade apply --contract v1beta2 --wait-providers --kubeconfig ./mgmt.kubeconfig` |
| Rehearse a move | `clusterctl move --to-kubeconfig ./target.kubeconfig --namespace <ns> --dry-run --kubeconfig ./mgmt.kubeconfig` |
| List images for a disconnected install | `clusterctl init list-images --core cluster-api:<version> --infrastructure <provider>:<version>` |
| Delete a cluster | `kubectl delete cluster <name> --kubeconfig ./mgmt.kubeconfig` |

| Setting | Where | Meaning |
| --- | --- | --- |
| `spec.topology.version` | `Cluster` | One Kubernetes version for the whole cluster; changing it starts an upgrade |
| `spec.topology.controlPlane.replicas` | `Cluster` | Control-plane machines; keep it odd |
| `spec.topology.workers.machineDeployments[].replicas` | `Cluster` | Workers per group; leave unset if an autoscaler owns it |
| `checks.unhealthyNodeConditions[].timeoutSeconds` | `MachineHealthCheck` | How long a bad node condition lasts before remediation |
| `checks.nodeStartupTimeoutSeconds` | `MachineHealthCheck` | Default 600; a node that never joins is unhealthy after this |
| `remediation.triggerIf.unhealthyLessThanOrEqualTo` | `MachineHealthCheck` | Default `100%`, which never short-circuits |
| `spec.rollout.before.certificatesExpiryDays` | `KubeadmControlPlane` | Roll control-plane machines this many days before certificates expire; minimum 7 |
| `spec.remediation.maxRetry` | `KubeadmControlPlane` | Retries for a failing replacement; unset means unlimited |
| `CLUSTERCTL_DISABLE_VERSIONCHECK` | Environment or `clusterctl.yaml` | `"true"` stops the GitHub version check |

| Secret | Holds |
| --- | --- |
| `<cluster-name>-kubeconfig` | The workload cluster's admin kubeconfig |
| `<cluster-name>-ca` | The cluster's Kubernetes certificate authority |
| `<cluster-name>-etcd` | The etcd certificate authority |
| `<cluster-name>-proxy` | The front-proxy certificate authority |
| `<cluster-name>-sa` | The service-account signing key pair |

## Sources

- [The Cluster API book](https://cluster-api.sigs.k8s.io/): concepts, the quick start this manual's lab follows, and the reference pages below.
- [Cluster API v1.15.0 release](https://github.com/kubernetes-sigs/cluster-api/releases/tag/v1.15.0): release date, `clusterctl` binaries and their digests, and the Docker provider templates.
- [Cluster API and Kubernetes version support](https://cluster-api.sigs.k8s.io/reference/versions): supported Kubernetes versions per release, the support periods, skip-upgrade limits and the `v1beta1` removal plan.
- [Cluster API releases](https://cluster-api.sigs.k8s.io/reference/releases/releases): which minor releases are supported, in maintenance mode or end of life.
- [Cluster API v1.14 to v1.15 migration notes](https://cluster-api.sigs.k8s.io/reference/releases/migrations/v1.14-to-v1.15): `ClusterTopology` enabled by default and the new API fields.
- [Upgrading the Kubernetes version](https://cluster-api.sigs.k8s.io/user/guide/lifecycle/upgrades): control plane first, chained upgrades with ClusterClass, and CoreDNS.
- [MachineHealthCheck and remediation](https://cluster-api.sigs.k8s.io/user/guide/lifecycle/healthchecking): the check fields, short-circuiting, `maxRetry` and control-plane remediation rules.
- [ClusterClass](https://cluster-api.sigs.k8s.io/user/guide/configuration/cluster-class/): writing a class, variables and patches, changing a class and rebasing clusters.
- [ClusterResourceSet](https://cluster-api.sigs.k8s.io/user/guide/workload/cluster-resource-set) and [workload bootstrap using GitOps](https://cluster-api.sigs.k8s.io/user/guide/workload/workload-bootstrap-gitops): the two add-on mechanisms.
- [clusterctl move](https://cluster-api.sigs.k8s.io/reference/clusterctl/commands/move), [clusterctl upgrade](https://cluster-api.sigs.k8s.io/reference/clusterctl/commands/upgrade) and [clusterctl configuration](https://cluster-api.sigs.k8s.io/reference/clusterctl/configuration): pivoting and its limits, upgrade behavior, local repositories, image overrides and cert-manager settings.
- [Security guidelines for Cluster API users](https://cluster-api.sigs.k8s.io/user/guide/security/security-guidelines): auditing, least privilege, isolation and the review requirement.
- [Using custom certificates](https://cluster-api.sigs.k8s.io/user/guide/configuration/control-plane/using-custom-certificates) and [automatic certificate rotation in KCP](https://cluster-api.sigs.k8s.io/user/guide/configuration/control-plane/kubeadm-control-plane/auto-rotate-certificates-in-kcp): the per-cluster CA Secrets and `certificatesExpiryDays`.
- [Cluster API Add-on Provider for Helm](https://github.com/kubernetes-sigs/cluster-api-addon-provider-helm): `HelmChartProxy` fields, the `v1alpha1` API and the v0.6.6 release.
- [Cluster API Provider RKE2 book](https://rancher.github.io/cluster-api-provider-rke2/) and [repository](https://github.com/rancher/cluster-api-provider-rke2): getting started, registration methods, CIS profiles, air-gapped installs, the `v1beta2` API changes and the v0.27.4 release.
- [Metal3 at the CNCF](https://www.cncf.io/projects/metal3-io/): acceptance and Incubating dates.
- [Metal3 user guide](https://book.metal3.io/): Bare Metal Operator, `BareMetalHost` enrollment and states, supported BMC address schemes, CAPM3 templates, node reuse and pivoting.
- [Cluster API Provider Metal3](https://github.com/metal3-io/cluster-api-provider-metal3): the Cluster API compatibility table and the v1.14.3 release.
- [Certificate management with kubeadm](https://kubernetes.io/docs/tasks/administer-cluster/kubeadm/kubeadm-certs/): kubeadm client certificates expire after one year.
- [Argo CD sync options](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/) and [Flux Kustomization pruning](https://fluxcd.io/flux/components/kustomize/kustomizations/): the per-object settings that stop a GitOps tool from pruning a `Cluster`.
- [kind v0.33.0 release](https://github.com/kubernetes-sigs/kind/releases/tag/v0.33.0): the node images published for each Kubernetes version.
- Provider release pages for [CAPA](https://github.com/kubernetes-sigs/cluster-api-provider-aws/releases), [CAPZ](https://github.com/kubernetes-sigs/cluster-api-provider-azure/releases), [CAPG](https://github.com/kubernetes-sigs/cluster-api-provider-gcp/releases) and [CAPV](https://github.com/kubernetes-sigs/cluster-api-provider-vsphere/releases): the release versions and dates in the provider table.
- [Calico releases](https://github.com/projectcalico/calico/releases): the v3.33.1 manifest the lab installs.

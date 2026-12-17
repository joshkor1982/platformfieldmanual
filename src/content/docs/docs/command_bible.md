---
title: "Command Bible Field Manual"
description: "The everyday commands from every manual in the library, one line each under a label that says what it does, grouped by shelf and tool."
sidebar:
  label: "Command Bible"
  order: 131
---

Download the [Command Bible PDF](/field-manuals/command_bible.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#command-bible-field-manual).

## About This Manual

This manual is the library with the prose taken out: 1,810 everyday commands from 132 manuals, each under a short label that says what it does. It is for the moment you know what you need to do and want the exact command, whether that is pinging a host, following a pod's logs or undoing a commit. It leaves out the why, the setup and the rare cases; each tool's section links its full manual, which explains every command here and covers the rest.

Every command is taken from its tool's manual, which names the version it was written against and the date it was checked against the official documentation. This collection matches the library's edition 1.8.0, verified against those manuals on 2026-12-16. You need a shell; [the Shell and Coreutils manual](/docs/shell_coreutils/) covers one.

## What Each Entry Gives You

The book runs shelf, then tool, then topic. Shelves follow the library's order. Inside each tool the commands sit under topics, such as Contexts and Namespaces or Troubleshooting, and the topics run in the order you use the tool: install or connect, inspect, change, clean up, then troubleshoot. Each entry is a label that says what the command does, then the command underneath. For example:

**Ping a Host**

```console
$ ping -c 4 10.0.0.1
```

Read the commands with these conventions:

- `$ ` is the prompt. Type what follows it.
- Words in angle brackets, such as `<pod>` or `<namespace>`, are placeholders. Replace the brackets and the word with your own value.
- Commands that need root start with `sudo`.
- A warning line comes before every command that deletes or overwrites something. Read it before you run the command.
- Example names such as `example.com`, `registry.example.test` and `10.0.0.1` stand in for your own hosts and addresses.

## Start Here

### Platform Engineering

The full [Platform Engineering manual](/docs/platform_engineering/) explains each of these.

#### Drift Detection and Diagnostics

**Check Terraform for Drift**

```console
$ terraform plan -detailed-exitcode
```

**Dry Run an Ansible Playbook**

```console
$ ansible-playbook <playbook>.yml --check --diff
```

**Diff Manifests Against the Cluster**

```console
$ kubectl diff -f <manifest-directory>/
```

**Diff an Argo CD Application**

```console
$ argocd app diff <app-name>
```

**List Unhealthy Pod Events**

```console
$ kubectl get events -n <namespace> --field-selector reason=Unhealthy
```

### Do You Need Kubernetes?

The full [Do You Need Kubernetes? manual](/docs/need_kubernetes/) explains each of these.

#### Prerequisites and Cluster Check

**Check the Cluster and Client Version**

```console
$ kubectl version
```

**Validate a Compose File**

```console
$ docker compose config --quiet
```

**List Control Plane Nodes**

```console
$ kubectl get nodes -l node-role.kubernetes.io/control-plane -o wide
```

### ADRs and Design Docs

The full [ADRs and Design Docs manual](/docs/adrs_design_docs/) explains each of these.

#### ADR Lifecycle and Audits

**Create a New ADR**

```console
$ adr new <title>
```

**Supersede an Existing ADR**

```console
$ adr new -s <number> <title>
```

**Search ADRs for a Topic**

```console
$ git grep -il '<topic>' -- docs/adr/
```

**Check When an ADR Last Changed**

```console
$ git log -1 --format=%cs -- docs/adr/<file>.md
```

**Find Duplicate ADR Numbers**

```console
$ ls docs/adr | cut -c1-4 | sort | uniq -d
```

### PFM CLI

The full [PFM CLI manual](/docs/pfm_cli/) explains each of these.

#### Open and Update

**Open the Library**

```console
$ pfm
```

**Open in Light Colors**

```console
$ pfm --theme light
```

**Show the Edition**

```console
$ pfm --version
```

#### Find and Print

**Search Commands and Pages**

```console
$ pfm search rotate certificates
```

**Search Only Commands**

```console
$ pfm commands rollout restart
```

**List a Manual's Sections**

```console
$ pfm contents kubernetes
```

**Print One Section**

```console
$ pfm show kubernetes --section "Pod Stuck Terminating"
```

**Read a Whole Manual in a Pager**

```console
$ pfm show helm | less
```

**Get the Best Command as Plain Text**

```console
$ pfm commands rollout restart --json | jq -r '.[0].command'
```

## Orchestration and Management

### Kubernetes

The full [Kubernetes manual](/docs/kubernetes/) explains each of these.

#### Version, Contexts and Namespaces

**Check kubectl and Server Version**

```console
$ kubectl version
```

**Show the Current Context**

```console
$ kubectl config current-context
```

**List All Contexts**

```console
$ kubectl config get-contexts
```

**Switch to a Context**

```console
$ kubectl config use-context <context>
```

**Set the Default Namespace**

```console
$ kubectl config set-context --current --namespace=<namespace>
```

#### Resource Types and Fields

**List Available Resource Types**

```console
$ kubectl api-resources
```

**Show Documentation for a Field**

```console
$ kubectl explain deployment.spec.strategy
```

#### Pods

**List Pods in All Namespaces**

```console
$ kubectl get pods -A
```

**List Pods by Label**

```console
$ kubectl get pods -l app=web -n <namespace>
```

**Watch Pods Live**

```console
$ kubectl get pods -w
```

**Describe a Pod**

```console
$ kubectl describe pod <pod> -n <namespace>
```

#### Inspect and Apply Objects

**Describe a Deployment**

```console
$ kubectl describe deployment <name> -n <namespace>
```

**Print a Deployment as YAML**

```console
$ kubectl get deployment <name> -n <namespace> -o yaml
```

**Apply a Manifest**

```console
$ kubectl apply -f <file.yaml>
```

**Edit a Live Object**

```console
$ kubectl edit deployment/<name>
```

**Delete Objects from a Manifest**

Warning: This deletes every object the manifest describes.

```console
$ kubectl delete -f <file.yaml>
```

#### Deployments and Rollouts

**Update a Container Image**

```console
$ kubectl set image deployment/<name> <container>=<image>
```

**Scale a Deployment**

```console
$ kubectl scale deployment/<name> --replicas=5
```

**Restart a Deployment's Pods**

```console
$ kubectl rollout restart deployment/<name>
```

**Watch a Rollout**

```console
$ kubectl rollout status deployment/<name>
```

**Roll Back a Deployment**

```console
$ kubectl rollout undo deployment/<name>
```

#### Logs, Shells and Port Forwarding

**Print a Pod's Logs**

```console
$ kubectl logs <pod>
```

**Follow a Pod's Logs**

```console
$ kubectl logs <pod> -f --tail=100
```

**Read Logs from a Crashed Container**

```console
$ kubectl logs <pod> --previous
```

**Open a Shell in a Container**

```console
$ kubectl exec -it <pod> -- sh
```

**Forward a Local Port to a Service**

```console
$ kubectl port-forward svc/<service> 8080:80
```

#### Cluster, Nodes and Permissions

**Show Cluster Info**

```console
$ kubectl cluster-info
```

**List Nodes**

```console
$ kubectl get nodes -o wide
```

**Show Node Resource Use**

```console
$ kubectl top node
```

**Check a Permission**

```console
$ kubectl auth can-i create deployments -n <namespace>
```

### Kubernetes Security

The full [Kubernetes Security manual](/docs/kubernetes_security/) explains each of these.

#### Identity and Permissions

**Check the Active kubectl Context**

```console
$ kubectl config current-context
```

**Check Your Own Identity**

```console
$ kubectl auth whoami
```

**Check Whether You Can Do Something**

```console
$ kubectl auth can-i create deployments -n <namespace>
```

**List What a User Can Do**

```console
$ kubectl auth can-i --list --as=<user> -n <namespace>
```

**Confirm a 403 Denial's Exact Permission**

```console
$ kubectl auth can-i <verb> <resource>.<group> -n <namespace>
```

#### Roles, Bindings and Policies

**Inspect a ClusterRole's Rules**

```console
$ kubectl describe clusterrole <name>
```

**List NetworkPolicies in a Namespace**

```console
$ kubectl get networkpolicy -n <namespace>
```

**Inspect a NetworkPolicy's Rules**

```console
$ kubectl describe networkpolicy <policy> -n <namespace>
```

**Create a Role from the Command Line**

```console
$ kubectl create role <role> --verb=get,list,watch --resource=pods,pods/log -n <namespace>
```

**Bind a Role to a Service Account**

```console
$ kubectl create rolebinding <rolebinding> --role=<role> --serviceaccount=<namespace>:<serviceaccount> -n <namespace>
```

**Bind a ClusterRole to a User**

```console
$ kubectl create rolebinding <rolebinding> --clusterrole=edit --user=<user> -n <namespace>
```

**Enforce a Pod Security Standard**

```console
$ kubectl label --overwrite ns <namespace> pod-security.kubernetes.io/enforce=restricted pod-security.kubernetes.io/enforce-version=<version>
```

#### Service Accounts and Pod Checks

**Issue a Service Account Token**

```console
$ kubectl create token <serviceaccount> -n <namespace> --duration 10m
```

**Check a Container's Effective User**

```console
$ kubectl exec <pod> -n <namespace> -- id
```

**Describe a Pod's Status and Events**

```console
$ kubectl describe pod <pod> -n <namespace>
```

### Multi-Tenancy

The full [Multi-Tenancy manual](/docs/multi_tenancy/) explains each of these.

#### Quotas and Tenant Isolation

**List Cluster Scoped API Resources**

```console
$ kubectl api-resources --namespaced=false
```

**List Resource Quotas in All Namespaces**

```console
$ kubectl get resourcequota -A
```

**Describe a Resource Quota**

```console
$ kubectl describe quota -n <namespace>
```

**List Failed Pod Creation Events**

```console
$ kubectl -n <namespace> get events --field-selector reason=FailedCreate
```

**Check a User's Permissions as Another User**

```console
$ kubectl auth can-i create deployments -n <namespace> --as <user> --as-group <group>
```

### Helm

The full [Helm manual](/docs/helm/) explains each of these.

#### Install and Check Version

**Install Helm with Homebrew**

```console
$ brew install helm
```

**Print the Helm Client Version**

```console
$ helm version --short
```

#### Repositories

**Add a Chart Repository**

```console
$ helm repo add <name> https://charts.example.test
```

**Refresh Repository Indexes**

```console
$ helm repo update
```

**List Configured Repositories**

```console
$ helm repo list
```

**Remove a Chart Repository**

```console
$ helm repo remove <name>
```

**Search Repositories for a Chart**

```console
$ helm search repo <keyword>
```

**List All Versions of a Chart**

```console
$ helm search repo <keyword> --versions
```

#### Charts

**Show a Chart's Default Values**

```console
$ helm show values <repo>/<chart>
```

**Show a Chart's Metadata**

```console
$ helm show chart <repo>/<chart>
```

**Render a Chart Locally**

```console
$ helm template <release> <repo>/<chart> -f values.yaml
```

**Lint a Chart Directory**

```console
$ helm lint <chart-dir> -f values.yaml
```

**Resolve and Lock Chart Dependencies**

```console
$ helm dependency update <chart-dir>
```

**Download a Chart Tarball**

```console
$ helm pull <repo>/<chart> --version <x.y.z>
```

#### Install and Upgrade Releases

**Simulate an Upgrade without Applying It**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=client
```

**Install a Release into a Namespace**

```console
$ helm install <release> <repo>/<chart> -n <namespace> --create-namespace
```

**Install or Upgrade a Release**

```console
$ helm upgrade --install <release> <repo>/<chart> -n <namespace> --create-namespace -f values.yaml
```

**Pin the Chart Version on Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> --version <x.y.z> -f values.yaml
```

**Override Values on the Command Line**

```console
$ helm upgrade --install <release> <repo>/<chart> --set image.tag=<tag> --set replicaCount=3
```

**Wait for Readiness on Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> --wait=watcher --timeout 10m
```

**Roll Back Automatically on a Failed Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> --rollback-on-failure --timeout 10m
```

#### Releases

**List Releases in All Namespaces**

```console
$ helm list -A
```

**Show a Release's Status**

```console
$ helm status <release> -n <namespace>
```

**Show a Release's Supplied Values**

```console
$ helm get values <release> -n <namespace>
```

**Show a Release's Deployed Manifests**

```console
$ helm get manifest <release> -n <namespace>
```

**List a Release's Revision History**

```console
$ helm history <release> -n <namespace>
```

#### Rollbacks, Uninstall and Debugging

**Roll Back a Release**

```console
$ helm rollback <release> -n <namespace>
```

**Uninstall a Release**

Warning: Deletes the release's deployed resources.

```console
$ helm uninstall <release> -n <namespace>
```

**Debug a Failing Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server --debug
```

**Inspect Values from a Past Revision**

```console
$ helm get values <release> -n <namespace> --revision <n> --all
```

### Istio

The full [Istio manual](/docs/istio/) explains each of these.

#### Install and Check Version

**Check istioctl and Control Plane Versions**

```console
$ istioctl version
```

**Run Pre-Install Checks**

```console
$ istioctl x precheck
```

**Install Istio with the Default Profile**

```console
$ istioctl install --set profile=default -y
```

#### Control Plane and Policies

**List Control Plane Pods**

```console
$ kubectl get pods -n istio-system
```

**Check Proxy Sync Status**

```console
$ istioctl proxy-status
```

**Analyze the Current Namespace for Config Errors**

```console
$ istioctl analyze
```

**List Authorization Policies in All Namespaces**

```console
$ kubectl get authorizationpolicy -A
```

**List Peer Authentication Policies in All Namespaces**

```console
$ kubectl get peerauthentication -A
```

#### Sidecar Injection and Proxy Debugging

**Enable Sidecar Injection for a Namespace**

```console
$ kubectl label namespace <ns> istio-injection=enabled
```

**Restart Deployments to Inject Sidecars**

```console
$ kubectl rollout restart deployment -n <ns>
```

**Dump a Proxy's Full Envoy Configuration**

```console
$ istioctl proxy-config all <pod>.<ns>
```

**Describe What Affects a Pod**

```console
$ istioctl x describe pod <pod>.<ns>
```

**Read a Sidecar's Access Log**

```console
$ kubectl logs <pod> -n <ns> -c istio-proxy
```

**Raise a Proxy's Log Level for Debugging**

```console
$ istioctl proxy-config log <pod>.<ns> --level debug
```

### `etcd`

The full [etcd manual](/docs/etcd/) explains each of these.

#### Check Version and Cluster Health

**Print the etcdctl Client Version**

```console
$ etcdctl version
```

**List Members at an Endpoint**

```console
$ etcdctl --endpoints=https://192.0.2.11:2379 member list
```

**List Cluster Members in a Table**

```console
$ etcdctl member list -w table
```

**Check Cluster Health**

```console
$ etcdctl endpoint health --cluster
```

**Check Detailed Endpoint Status**

```console
$ etcdctl endpoint status --cluster -w table
```

#### Keys and Membership

**Write a Key**

```console
$ etcdctl put <key> <value>
```

**Read a Key**

```console
$ etcdctl get <key>
```

**Read Keys Under a Prefix**

```console
$ etcdctl get <prefix> --prefix
```

**Delete Keys Under a Prefix**

Warning: Deletes every key stored under the given prefix.

```console
$ etcdctl del <prefix> --prefix
```

**Remove a Member from the Cluster**

Warning: Removes the member from the cluster; it must be re-added before it can rejoin.

```console
$ etcdctl member remove <member-id>
```

**Promote a Learner to Voting Member**

```console
$ etcdctl member promote <member-id>
```

#### Backups and Maintenance

**List Active Alarms**

```console
$ etcdctl alarm list
```

**Defragment Every Cluster Member**

```console
$ etcdctl defrag --cluster
```

**Take a Snapshot Backup**

```console
$ etcdctl --endpoints=https://127.0.0.1:2379 snapshot save <file>
```

**Check a Snapshot's Contents**

```console
$ etcdutl snapshot status <file> -w table
```

### Linkerd

The full [Linkerd manual](/docs/linkerd/) explains each of these.

#### Install and Health Checks

**Check CLI and Control Plane Versions**

```console
$ linkerd version
```

**Run Pre-Install Checks**

```console
$ linkerd check --pre
```

**Check that the Control Plane Is Healthy**

```console
$ linkerd check
```

**Check that Proxies Are Healthy**

```console
$ linkerd check --proxy
```

#### Proxy Injection

**Enable Proxy Injection for a Namespace**

```console
$ kubectl annotate namespace <namespace> linkerd.io/inject=enabled
```

**Restart a Deployment to Inject the Proxy**

```console
$ kubectl rollout restart deployment -n <namespace> <deployment>
```

#### Viz and Observability

**Install the Viz Extension**

```console
$ linkerd viz install | kubectl apply -f -
```

**Check that Viz Is Healthy**

```console
$ linkerd viz check
```

**Show Live Stats for Deployments**

```console
$ linkerd viz stat deploy -n <namespace>
```

**Watch Live Traffic to a Deployment**

```console
$ linkerd viz tap deploy/<deployment> -n <namespace>
```

**List mTLS Status Between Deployments**

```console
$ linkerd viz edges deployment -n <namespace>
```

**Show Authorization Decisions for a Deployment**

```console
$ linkerd viz authz -n <namespace> deploy/<deployment>
```

### KEDA

The full [KEDA manual](/docs/keda/) explains each of these.

#### Install and Health Checks

**Install KEDA with Helm**

```console
$ helm install keda kedacore/keda --version <version> -n keda --create-namespace -f <file>
```

**Check KEDA Pods Are Running**

```console
$ kubectl get pods -n keda
```

**Check the Metrics API Is Available**

```console
$ kubectl get apiservice v1beta1.external.metrics.k8s.io -o jsonpath='{.status.conditions[?(@.type=="Available")].status}'
```

#### ScaledObjects and HPAs

**List All ScaledObjects**

```console
$ kubectl get scaledobject -A
```

**Check a ScaledObject's Status**

```console
$ kubectl get scaledobject -n <namespace> <scaledobject>
```

**Check the HPA KEDA Created**

```console
$ kubectl get hpa -n <namespace> keda-hpa-<scaledobject>
```

**List HPAs in a Namespace**

```console
$ kubectl get hpa -n <namespace>
```

#### Scaling Control and Troubleshooting

**Pause a ScaledObject**

```console
$ kubectl annotate scaledobject -n <namespace> <scaledobject> autoscaling.keda.sh/paused=true --overwrite
```

**Resume a Paused ScaledObject**

```console
$ kubectl annotate scaledobject -n <namespace> <scaledobject> autoscaling.keda.sh/paused-
```

**Scale a Deployment Manually**

```console
$ kubectl scale deployment -n <namespace> <name> --replicas=1
```

**Describe a ScaledObject for Events**

```console
$ kubectl describe scaledobject -n <namespace> <name>
```

**Tail the KEDA Operator Logs**

```console
$ kubectl logs -n keda deployment/keda-operator --tail=100
```

**Restart the Metrics Server**

```console
$ kubectl rollout restart -n keda deployment/keda-operator-metrics-apiserver
```

### Cluster Autoscaling

The full [Cluster Autoscaling manual](/docs/cluster_autoscaling/) explains each of these.

#### Install and Setup

**Add the Cluster Autoscaler Helm Repo**

```console
$ helm repo add autoscaler https://kubernetes.github.io/autoscaler
```

**Install the Cluster Autoscaler Chart**

```console
$ helm upgrade --install cluster-autoscaler autoscaler/cluster-autoscaler --version <version> --namespace kube-system --create-namespace -f <file>
```

**Install Karpenter's CRDs**

```console
$ helm upgrade --install karpenter-crd oci://public.ecr.aws/karpenter/karpenter-crd --version <version> --namespace kube-system --create-namespace
```

**Install the Karpenter Controller**

```console
$ helm upgrade --install karpenter oci://public.ecr.aws/karpenter/karpenter --version <version> --namespace kube-system --create-namespace -f <file>
```

#### Status and Node Pools

**Check the Cluster Autoscaler Pod Is Running**

```console
$ kubectl -n kube-system get pods -l app.kubernetes.io/instance=cluster-autoscaler
```

**Read the Cluster Autoscaler's Status**

```console
$ kubectl -n kube-system get configmap cluster-autoscaler-status -o yaml
```

**Check the Karpenter Controllers Are Running**

```console
$ kubectl -n kube-system get pods -l app.kubernetes.io/name=karpenter
```

**List Karpenter's NodeClaims**

```console
$ kubectl get nodeclaims -o wide
```

**List NodePools with Their Usage**

```console
$ kubectl get nodepools -o wide
```

#### Scaling Config and Troubleshooting

**Create a NodeClass and NodePool**

```console
$ kubectl apply -f <ec2nodeclass-file> -f <nodepool-file>
```

**Protect a Node from Scale-Down**

```console
$ kubectl annotate node <node> cluster-autoscaler.kubernetes.io/scale-down-disabled=true
```

**Upgrade the Karpenter Controller**

```console
$ helm upgrade karpenter oci://public.ecr.aws/karpenter/karpenter --version <version> --namespace kube-system -f <file>
```

**Diagnose a Pending Pod**

```console
$ kubectl describe pod <pod> -n <namespace>
```

**Follow Karpenter's Controller Log**

```console
$ kubectl -n kube-system logs -f -l app.kubernetes.io/name=karpenter -c controller
```

**Read the Cluster Autoscaler's Log**

```console
$ kubectl -n kube-system logs deploy/cluster-autoscaler --tail=500
```

### KubeVirt

The full [KubeVirt manual](/docs/kubevirt/) explains each of these.

#### Install and Check Version

**Check the virtctl Version**

```console
$ virtctl version
```

**Validate Host Virtualization Support**

```console
$ virt-host-validate qemu
```

**List KubeVirt Component Pods**

```console
$ kubectl get pods -n kubevirt
```

#### Virtual Machines

**List Virtual Machines**

```console
$ kubectl get vm
```

**Get a VM Instance's Status**

```console
$ kubectl get vmi <vm>
```

**Describe a VM Instance**

```console
$ kubectl describe vmi <name>
```

**Start a Virtual Machine**

```console
$ virtctl start <vm>
```

**Stop a Virtual Machine**

```console
$ virtctl stop <vm>
```

**Live Migrate a Virtual Machine**

```console
$ virtctl migrate <vm>
```

**Delete a Virtual Machine**

Warning: Deletes the VM along with any DataVolumes, PVCs, and disk data created from its templates.

```console
$ kubectl delete vm <vm>
```

#### Console Access and Troubleshooting

**Open a Serial Console**

```console
$ virtctl console <vm>
```

**SSH into a Virtual Machine**

```console
$ virtctl ssh -i ~/.ssh/id_ed25519 <user>@vm/<vm>
```

**Find the virt-launcher Pod**

```console
$ kubectl get pods -n <namespace> -l kubevirt.io=virt-launcher
```

**Read virt-launcher Pod Logs**

```console
$ kubectl logs -n <namespace> <virt-launcher-pod-name>
```

**Check If a VM Is Live Migratable**

```console
$ kubectl get vmi <vm> -o jsonpath='{.status.conditions[?(@.type=="LiveMigratable")]}{"\n"}'
```

## Runtime

### Docker

The full [Docker manual](/docs/docker/) explains each of these.

#### Install and Check Version

**Check the Docker Version**

```console
$ docker version
```

**Show Docker Engine Info**

```console
$ docker info
```

**Enable and Start the Docker Service**

```console
$ sudo systemctl enable --now docker
```

**Check the Docker Service Status**

```console
$ systemctl status docker
```

**Add a User to the docker Group**

```console
$ sudo usermod -aG docker <user>
```

**Run a Test Container**

```console
$ docker run --rm hello-world
```

#### Images

**List Images**

```console
$ docker images
```

**Pull an Image**

```console
$ docker pull <image>:<tag>
```

**Build an Image from a Dockerfile**

```console
$ docker build -t <name>:<tag> .
```

#### Run Containers

**List Running Containers**

```console
$ docker ps
```

**List All Containers**

```console
$ docker ps -a
```

**Run a Container in the Background**

```console
$ docker run -d --name <name> <image>
```

**Run a Container Interactively**

```console
$ docker run --rm -it <image> sh
```

**Publish a Container Port**

```console
$ docker run -d -p 8080:80 <image>
```

**Run a Container with a Volume**

```console
$ docker run -d -v <vol>:/var/lib/data <image>
```

#### Manage Running Containers

**Open a Shell in a Container**

```console
$ docker exec -it <name> sh
```

**Follow a Container's Logs**

```console
$ docker logs -f <name>
```

**Watch Container Resource Usage**

```console
$ docker stats
```

**Stop a Container**

```console
$ docker stop <name>
```

**Start a Stopped Container**

```console
$ docker start <name>
```

**Force Remove a Container**

Warning: This force-removes the container, deleting its state and any data not kept in a volume.

```console
$ docker rm -f <name>
```

#### Registries

**Log In to a Registry**

```console
$ docker login registry.example.test
```

**Tag an Image for a Registry**

```console
$ docker tag <name>:<tag> registry.example.test/<project>/<name>:<tag>
```

**Push an Image to a Registry**

```console
$ docker push registry.example.test/<project>/<name>:<tag>
```

#### Compose

**Start a Compose Stack**

```console
$ docker compose up -d
```

**Check Compose Service Status**

```console
$ docker compose ps
```

**Follow a Compose Service's Logs**

```console
$ docker compose logs -f <service>
```

**Stop and Remove a Compose Stack**

```console
$ docker compose down
```

#### Disk Usage and Cleanup

**Show Docker Disk Usage**

```console
$ docker system df
```

**Reclaim All Unused Docker Disk Space**

Warning: This deletes all unused images, containers, networks and volumes.

```console
$ docker system prune -a --volumes
```

### Podman

The full [Podman manual](/docs/podman/) explains each of these.

#### Install and Check Version

**Install Podman on Fedora or RHEL**

```console
$ sudo dnf install podman
```

**Install Podman on Debian or Ubuntu**

```console
$ sudo apt-get install podman
```

**Check the Podman Version**

```console
$ podman version
```

#### Machine Setup

**Start the Podman Machine**

```console
$ podman machine start
```

**List Podman Machines**

```console
$ podman machine list
```

#### Images

**Log In to a Registry**

```console
$ podman login registry.example.test
```

**Pull an Image by Fully Qualified Name**

```console
$ podman pull docker.io/library/nginx:1.27
```

**Build an Image from a Containerfile**

```console
$ podman build -t <name>:<tag> .
```

**List Images**

```console
$ podman images
```

#### Containers

**List Running Containers**

```console
$ podman ps
```

**Run a Container with a Published Port**

```console
$ podman run -d --name <name> -p 8080:8080 <image>
```

**Run an Interactive Container That Removes Itself**

```console
$ podman run --rm -it <image> sh
```

**Follow a Container's Logs**

```console
$ podman logs -f <name>
```

**Open a Shell in a Container**

```console
$ podman exec -it <name> sh
```

**Stop a Container**

```console
$ podman stop <name>
```

**Remove a Stopped Container**

```console
$ podman rm <name>
```

#### Pods

**Create a Pod with Published Ports**

```console
$ podman pod create --name <pod> -p 8080:8080
```

**List Pods**

```console
$ podman pod ps
```

**Stop a Pod**

```console
$ podman pod stop <pod>
```

**Force Remove a Pod and Its Containers**

Warning: Deletes the pod and every container in it, even if still running.

```console
$ podman pod rm -f <pod>
```

#### Volumes and Networks

**Create a Volume**

```console
$ podman volume create <vol>
```

**Show a Volume's Mount Point**

```console
$ podman volume inspect <vol> --format '{{.Mountpoint}}'
```

**Create a Network**

```console
$ podman network create <net>
```

**List Networks**

```console
$ podman network ls
```

**Inspect a Network**

```console
$ podman network inspect <net>
```

**List Secrets**

```console
$ podman secret ls
```

#### Compose and Kubernetes Interop

**Start a Compose Stack**

```console
$ podman compose up -d
```

**Generate Kubernetes YAML from a Container**

```console
$ podman kube generate <name> -f <file>
```

**Run a Kubernetes Manifest Locally**

```console
$ podman kube play <file>
```

**Check Storage Consistency**

```console
$ podman system check
```

### Longhorn

The full [Longhorn manual](/docs/longhorn/) explains each of these.

#### Prerequisites and Install

**Check the iSCSI Daemon Status**

```console
$ systemctl status iscsid
```

**Enable and Start the iSCSI Daemon**

```console
$ sudo systemctl enable --now iscsid
```

**Check Node Preflight Requirements**

```console
$ ./longhornctl check preflight
```

**Show the Current kubectl Context**

```console
$ kubectl config current-context
```

**Add the Longhorn Helm Repository**

```console
$ helm repo add longhorn https://charts.longhorn.io
```

**Update Helm Repositories**

```console
$ helm repo update
```

**Install Longhorn with Helm**

```console
$ helm install longhorn longhorn/longhorn --namespace longhorn-system --create-namespace --version 1.13.0
```

#### Nodes and Volumes

**List Pods in the Longhorn Namespace**

```console
$ kubectl -n longhorn-system get pods
```

**List Longhorn Nodes**

```console
$ kubectl -n longhorn-system get nodes.longhorn.io
```

**List Longhorn Volumes**

```console
$ kubectl -n longhorn-system get volumes.longhorn.io
```

**Upgrade Longhorn with Helm**

```console
$ helm upgrade longhorn longhorn/longhorn --namespace longhorn-system --version 1.13.0
```

#### Maintenance and Troubleshooting

**Drain a Node for Maintenance**

```console
$ kubectl drain <node-name> --ignore-daemonsets
```

**Uncordon a Node**

```console
$ kubectl uncordon <node-name>
```

**Describe a Persistent Volume Claim**

```console
$ kubectl describe pvc <pvc-name> -n <namespace>
```

**Describe a Longhorn Volume**

```console
$ kubectl -n longhorn-system describe volumes.longhorn.io <volume-name>
```

### Velero

The full [Velero manual](/docs/velero/) explains each of these.

#### Install and Check Version

**Check the CLI Version**

```console
$ velero version --client-only
```

**Check Client and Server Versions Match**

```console
$ velero version
```

**List Velero Pods**

```console
$ kubectl get pods -n velero
```

#### Backups

**List Backup Storage Locations**

```console
$ velero backup-location get
```

**List Backups**

```console
$ velero backup get
```

**Describe a Backup in Detail**

```console
$ velero backup describe <backup> --details
```

**Read a Backup's Logs**

```console
$ velero backup logs <backup>
```

**Create a Backup of a Namespace**

```console
$ velero backup create <backup> --include-namespaces <namespace>
```

**Delete a Backup**

Warning: Permanently deletes the backup resource and its data from the backup storage location.

```console
$ velero backup delete <backup> --confirm
```

#### Schedules

**Create a Nightly Backup Schedule**

```console
$ velero schedule create <schedule> --schedule="0 1 * * *" --include-namespaces <namespace> --ttl 168h0m0s
```

**List Schedules**

```console
$ velero schedule get
```

#### Restores and Troubleshooting

**Restore a Backup**

```console
$ velero restore create --from-backup <backup> --wait
```

**List Restores**

```console
$ velero restore get
```

**Describe a Restore in Detail**

```console
$ velero restore describe <restore> --details
```

**Collect a Support Bundle**

```console
$ velero debug --backup <backup-name> --restore <restore-name>
```

### `containerd`

The full [containerd manual](/docs/containerd/) explains each of these.

#### Install and Service Setup

**Check the containerd Version**

```console
$ containerd --version
```

**Check the containerd Service Status**

```console
$ systemctl status containerd
```

**Enable and Start containerd**

```console
$ sudo systemctl enable --now containerd
```

**Check the containerd Client and Server Connection**

```console
$ sudo ctr version
```

**Set the crictl Runtime Endpoint**

```console
$ sudo crictl config --set runtime-endpoint=unix:///run/containerd/containerd.sock
```

#### Images

**List Images**

```console
$ sudo crictl images
```

**Pull an Image**

```console
$ sudo crictl pull <image>
```

**Remove an Image**

Warning: Deletes the local image.

```console
$ sudo crictl rmi <image>
```

#### Pods and Containers

**List Pods**

```console
$ sudo crictl pods
```

**List All Containers**

```console
$ sudo crictl ps -a
```

**Inspect a Container**

```console
$ sudo crictl inspect <container-id>
```

**Follow Container Logs**

```console
$ sudo crictl logs -f --tail=100 <container-id>
```

**Open a Shell in a Container**

```console
$ sudo crictl exec -it <container-id> sh
```

**Check containerd Logs**

```console
$ sudo journalctl -u containerd -n 50 --no-pager
```

### CRI-O

The full [CRI-O manual](/docs/cri_o/) explains each of these.

#### Install and Service Setup

**Check the CRI-O Version**

```console
$ sudo crio --version
```

**Check the CRI-O Service Status**

```console
$ sudo systemctl status crio
```

**Enable and Start CRI-O**

```console
$ sudo systemctl enable --now crio
```

**Show Runtime Info**

```console
$ sudo crictl info
```

#### Images

**Pull an Image**

```console
$ sudo crictl pull <image>
```

**List Images**

```console
$ sudo crictl images
```

**Remove Unused Images**

Warning: Deletes every unused local image.

```console
$ sudo crictl rmi --prune
```

#### Pods and Containers

**List Pods**

```console
$ sudo crictl pods
```

**List All Containers**

```console
$ sudo crictl ps -a
```

**Show Container Logs**

```console
$ sudo crictl logs <container-id>
```

**Inspect a Container**

```console
$ sudo crictl inspect <container-id>
```

**Inspect a Pod**

```console
$ sudo crictl inspectp <pod-id>
```

**Restart CRI-O**

```console
$ sudo systemctl restart crio
```

**Check CRI-O Logs**

```console
$ sudo journalctl -u crio -n 100 --no-pager
```

### Rook

The full [Rook manual](/docs/rook/) explains each of these.

#### Status and Access

**Show Ceph Component Versions**

```console
$ ceph versions
```

**List Rook Ceph Pods**

```console
$ kubectl -n rook-ceph get pods
```

**Watch the CephCluster Status**

```console
$ kubectl -n rook-ceph get cephcluster -w
```

**Open a Shell in the Ceph Toolbox**

```console
$ kubectl -n rook-ceph exec -it deploy/rook-ceph-tools -- bash
```

#### Ceph Health and Usage

**Show Ceph Cluster Status**

```console
$ ceph status
```

**Show Ceph Health Detail**

```console
$ ceph health detail
```

**Show OSD Status**

```console
$ ceph osd status
```

**Show the OSD Tree**

```console
$ ceph osd tree
```

**Show Ceph Storage Usage**

```console
$ ceph df
```

**Show Pool Usage**

```console
$ rados df
```

#### Troubleshooting

**Describe a Pending PVC**

```console
$ kubectl describe pvc <pvc-name>
```

**Show Operator Logs**

```console
$ kubectl -n rook-ceph logs deploy/rook-ceph-operator
```

## Networking

### Networking

The full [Networking manual](/docs/networking/) explains each of these.

#### Interfaces and Addresses

**List Interfaces and Addresses**

```console
$ ip -br addr
```

**List Link Status**

```console
$ ip -br link
```

**Show Addresses on an Interface**

```console
$ ip addr show dev <interface>
```

**Show Interface Statistics**

```console
$ ip -s link show <interface>
```

**Show the Neighbor Table**

```console
$ ip neigh
```

**Bring an Interface Up**

```console
$ sudo ip link set <interface> up
```

#### Routing

**Show the Routing Table**

```console
$ ip route show
```

**Show the Default Route**

```console
$ ip route show default
```

**Show the Route to an Address**

```console
$ ip route get 10.20.30.40
```

**Add a Default Route**

```console
$ sudo ip route add default via 10.0.0.1
```

#### DNS Lookups

**Show DNS Resolver Status**

```console
$ resolvectl status
```

**Look Up an Address with dig**

```console
$ dig +short @10.0.0.53 portal.example.org
```

**Resolve a Host via the System Resolver**

```console
$ getent hosts portal.example.org
```

#### Connectivity Testing

**Ping a Host**

```console
$ ping -c 4 10.0.0.1
```

**Test for MTU and Fragmentation Issues**

```console
$ ping -c 3 -M do -s 1472 10.0.0.1
```

**Run a Report Mode mtr Trace**

```console
$ mtr -rwbc 100 10.0.0.1
```

**Trace the Route to a Host**

```console
$ traceroute -n 10.20.30.40
```

**Test if a TCP Port Is Open**

```console
$ nc -zv 10.0.0.5 443
```

**Test if a UDP Port Is Open**

```console
$ nc -zuv 10.0.0.5 53
```

**Test an HTTPS Endpoint with curl**

```console
$ curl -v --connect-timeout 3 -o /dev/null https://portal.example.org/
```

#### Sockets and Ports

**List Listening TCP Sockets**

```console
$ ss -ltn
```

**List Listening Sockets with Process Names**

```console
$ sudo ss -ltnp
```

**Show Socket Summary Statistics**

```console
$ ss -s
```

**Show What Is Using a Port**

```console
$ sudo lsof -nP -i :443
```

#### Packet Capture and Firewall Rules

**Capture Traffic for a Host**

```console
$ sudo tcpdump -ni <interface> host 10.0.0.5
```

**List All Firewall Rules**

```console
$ sudo nft list ruleset
```

**List firewalld Rules**

```console
$ sudo firewall-cmd --list-all
```

**Show ufw Status**

```console
$ sudo ufw status verbose
```

### How DNS Works

The full [How DNS Works manual](/docs/how_dns_works/) explains each of these.

#### DNS Lookups and Resolution

**Show the Configured DNS Resolvers**

```console
$ cat /etc/resolv.conf
```

**Resolve a Host via the System Resolver**

```console
$ getent hosts www.example.org
```

**Query a Specific Resolver**

```console
$ dig +noall +answer @<resolver> www.example.org
```

**Look Up an AAAA Record**

```console
$ dig AAAA @<resolver> www.example.org
```

**Look Up Authoritative Name Servers**

```console
$ dig +short NS example.org
```

**Trace a DNS Query from the Root**

```console
$ dig +trace +nodnssec www.example.org
```

**Flush the DNS Cache**

```console
$ sudo resolvectl flush-caches
```

### Unreliable Networks

The full [Unreliable Networks manual](/docs/unreliable_networks/) explains each of these.

#### Network and System Health Checks

**Test for Fragmentation on an Unreliable Link**

```console
$ ping -M do -s 1472 <peer>
```

**Check Established Connections on a Port**

```console
$ ss -tn state established '( sport = :<port> )'
```

**Check Disk Space**

```console
$ df -h
```

**Check System Time and Clock Sync**

```console
$ timedatectl
```

### SSH

The full [SSH manual](/docs/ssh/) explains each of these.

#### Connecting

**Check the SSH Version**

```console
$ ssh -V
```

**Connect to a Server**

```console
$ ssh <user>@<host>
```

**Connect on a Non Default Port**

```console
$ ssh -p 2222 <user>@<host>
```

**Run a Single Remote Command**

```console
$ ssh <user>@<host> 'uptime'
```

**Show the Effective Client Config**

```console
$ ssh -G <host>
```

#### Keys

**Generate an SSH Key**

```console
$ ssh-keygen -t ed25519 -C "you@example.org"
```

**Show a Key Fingerprint**

```console
$ ssh-keygen -lf ~/.ssh/id_ed25519.pub
```

**Set Correct Permissions on a Private Key**

```console
$ chmod 600 ~/.ssh/id_ed25519
```

**Copy a Key to a Server**

```console
$ ssh-copy-id -i ~/.ssh/id_ed25519.pub <user>@<host>
```

**Remove a Host Key from known_hosts**

```console
$ ssh-keygen -R <host>
```

#### Agent

**Start the SSH Agent**

```console
$ eval "$(ssh-agent -s)"
```

**Add a Key to the Agent**

```console
$ ssh-add ~/.ssh/id_ed25519
```

**List Keys Loaded in the Agent**

```console
$ ssh-add -l
```

**Remove All Keys from the Agent**

Warning: Removes every key from the running agent.

```console
$ ssh-add -D
```

#### Tunnels and Forwarding

**Forward the Agent to a Remote Host**

```console
$ ssh -A <host>
```

**Connect Through a Jump Host**

```console
$ ssh -J bastion.example.org deploy@10.0.1.20
```

**Forward a Local Port to a Remote Service**

```console
$ ssh -L 5432:localhost:5432 deploy@db-bastion
```

**Expose a Local Port on the Remote Host**

```console
$ ssh -R 9000:localhost:3000 deploy@remote-host
```

**Use SSH as a SOCKS Proxy**

```console
$ ssh -D 1080 bastion
```

**Close a Shared SSH Connection**

```console
$ ssh -O exit <host>
```

#### File Transfer

**Copy a File to a Server**

```console
$ scp <file> <user>@<host>:<path>
```

**Sync Files to a Server**

```console
$ rsync -av <dir>/ <user>@<host>:<path>
```

#### Server Config

**Test the SSH Server Config**

```console
$ sudo sshd -t
```

**Reload the SSH Server**

```console
$ sudo systemctl reload ssh
```

#### Troubleshooting

**Debug a Connection with Verbose Output**

```console
$ ssh -v <host>
```

**Test if the SSH Port Is Open**

```console
$ nc -zv <host> 22
```

**Find What Is Using a Local Port**

```console
$ ss -ltnp 'sport = :5432'
```

**Check the SSH Server Logs**

```console
$ sudo journalctl -u ssh --since -30m
```

### WireGuard

The full [WireGuard manual](/docs/wireguard/) explains each of these.

#### Install and Interface Setup

**Check the WireGuard Version**

```console
$ wg --version
```

**Enable and Start WireGuard**

```console
$ sudo systemctl enable --now wg-quick@wg0
```

**Bring Up a WireGuard Interface**

```console
$ sudo wg-quick up wg0
```

**Take Down a WireGuard Interface**

```console
$ sudo wg-quick down wg0
```

#### Status and Peers

**Show Tunnel Status**

```console
$ sudo wg show wg0
```

**Show the Latest Handshake Times**

```console
$ sudo wg show wg0 latest-handshakes
```

**Show Transfer Stats**

```console
$ sudo wg show wg0 transfer
```

**List Peers**

```console
$ sudo wg show wg0 peers
```

**Show Allowed IPs per Peer**

```console
$ sudo wg show wg0 allowed-ips
```

**Show the Running Config**

```console
$ sudo wg showconf wg0
```

#### Config Changes and Troubleshooting

**Apply Peer Changes Without a Restart**

```console
$ sudo bash -c 'wg syncconf wg0 <(wg-quick strip wg0)'
```

**Check WireGuard Logs**

```console
$ sudo journalctl -u wg-quick@wg0 -n 50
```

**Capture WireGuard Handshake Traffic**

```console
$ sudo tcpdump -ni any udp port 51820
```

**Test the Tunnel MTU**

```console
$ ping -M do -s 1252 -c 3 100.64.20.2
```

### NetBird

The full [NetBird manual](/docs/netbird/) explains each of these.

#### Connect and Check Status

**Check the NetBird Version**

```console
$ netbird version
```

**Check the NetBird Service Status**

```console
$ systemctl status netbird --no-pager
```

**Connect to a Management Server**

```console
$ sudo netbird up --management-url https://netbird.example.com
```

**Show Connection Status**

```console
$ netbird status
```

**Show Detailed Connection Status**

```console
$ netbird status --detail
```

**Disconnect from the Mesh**

```console
$ sudo netbird down
```

**Show the NetBird Interface Address**

```console
$ ip addr show wt0
```

#### Networks and DNS

**List Available Networks**

```console
$ netbird networks list
```

**Select a Network Route**

```console
$ netbird networks select <network-name>
```

**Query a Name Through NetBird DNS**

```console
$ resolvectl query app.example.com
```

#### Troubleshooting

**Check NetBird Logs**

```console
$ sudo journalctl -u netbird -n 100 --no-pager
```

**Capture a Support Bundle**

```console
$ netbird debug bundle --anonymize --system-info
```

### CoreDNS

The full [CoreDNS manual](/docs/coredns/) explains each of these.

#### Deployment and Logs

**Check the CoreDNS Deployment**

```console
$ kubectl -n kube-system get pods -l k8s-app=kube-dns
```

**Show CoreDNS Logs**

```console
$ kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50
```

**Show the Corefile Configmap**

```console
$ kubectl -n kube-system get configmap coredns -o yaml
```

**Restart CoreDNS**

```console
$ kubectl -n kube-system rollout restart deployment coredns
```

#### DNS Queries

**Check a Pod's Resolver Config**

```console
$ kubectl exec <pod> -n <namespace> -- cat /etc/resolv.conf
```

**Query a Specific DNS Server and Port**

```console
$ dig @<server> -p <port> <name>
```

**Get Only the Answer**

```console
$ dig +short @<server> -p <port> <name>
```

**Query a Name Through the System Resolver**

```console
$ resolvectl query <name>
```

**Show Resolver Status**

```console
$ resolvectl status
```

#### Health and Metrics

**Check the Health Endpoint**

```console
$ curl -s -w ' %{http_code}\n' http://<server>:8080/health
```

**Check Key Metrics**

```console
$ curl -s http://<server>:9153/metrics | grep -E '^coredns_(dns_responses_total|cache_hits_total|hosts_entries)'
```

### `nginx`

The full [nginx manual](/docs/nginx/) explains each of these.

#### Install and Configuration

**Check the nginx Version and Build Flags**

```console
$ nginx -V
```

**Enable and Start nginx**

```console
$ sudo systemctl enable --now nginx
```

**Test the Configuration**

```console
$ sudo nginx -t
```

**Dump the Full Merged Configuration**

```console
$ sudo nginx -T
```

**Reload nginx**

```console
$ sudo systemctl reload nginx
```

#### Verification and Troubleshooting

**Check That nginx Answers**

```console
$ curl --head http://127.0.0.1/
```

**Check nginx Logs**

```console
$ sudo journalctl -u nginx -n 100 --no-pager
```

**Follow the Error Log**

```console
$ sudo tail -f /var/log/nginx/error.log
```

**Find What Is Listening on Port 80**

```console
$ sudo ss -ltnp 'sport = :80'
```

### HAProxy

The full [HAProxy manual](/docs/haproxy/) explains each of these.

#### Configuration and Reloads

**Check the HAProxy Version**

```console
$ haproxy -vv
```

**Validate the Configuration**

```console
$ sudo haproxy -c -f /etc/haproxy/haproxy.cfg
```

**Reload Without Dropping Connections**

```console
$ sudo systemctl reload haproxy
```

#### Runtime Socket Admin

**Show Runtime Info**

```console
$ echo 'show info' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

**Show Stats from the Runtime Socket**

```console
$ echo 'show stat' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

**Drain a Server Before Maintenance**

```console
$ echo 'set server <backend>/<server> state drain' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

**Put a Server Back in Rotation**

```console
$ echo 'set server <backend>/<server> state ready' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

**List Active Sessions**

```console
$ echo 'show sess' | sudo socat stdio unix-connect:/run/haproxy/admin.sock
```

#### Troubleshooting

**Check the Metrics Endpoint**

```console
$ curl --fail --show-error http://127.0.0.1:8405/metrics
```

**Find What Is Using a Port**

```console
$ sudo ss -ltnp 'sport = :443'
```

### Traefik

The full [Traefik manual](/docs/traefik/) explains each of these.

#### Status and Routing

**Check the Traefik Version**

```console
$ traefik version
```

**Check the Health Ping Endpoint**

```console
$ curl http://127.0.0.1:8080/ping
```

**Run the Built-in Healthcheck**

```console
$ docker compose exec traefik traefik healthcheck --ping
```

**List Configured Routers**

```console
$ curl http://127.0.0.1:8080/api/http/routers
```

**List Ingress Classes**

```console
$ kubectl get ingressclass
```

#### Troubleshooting

**Check Traefik Logs**

```console
$ sudo journalctl -u traefik -n 100 --no-pager
```

**Check Which Certificate Is Served**

```console
$ openssl s_client -connect 127.0.0.1:443 -servername <host> </dev/null 2>/dev/null | openssl x509 -noout -subject -ext subjectAltName
```

### Caddy

The full [Caddy manual](/docs/caddy/) explains each of these.

#### Configuration

**Format a Caddyfile**

```console
$ caddy fmt --overwrite Caddyfile
```

**Validate a Caddyfile**

```console
$ caddy validate --config Caddyfile
```

**Convert a Caddyfile to JSON**

```console
$ caddy adapt --config Caddyfile --pretty
```

**Reload Caddy Without Downtime**

```console
$ caddy reload --config Caddyfile
```

#### Troubleshooting

**Read the Running Config from the Admin API**

```console
$ curl -s http://localhost:2019/config/
```

**Check Reverse Proxy Upstream Health**

```console
$ curl -s http://localhost:2019/reverse_proxy/upstreams
```

**Find What Is Using Port 443**

```console
$ sudo ss -ltnp 'sport = :443'
```

### Cilium

The full [Cilium manual](/docs/cilium/) explains each of these.

#### Status and Configuration

**Check Cilium Status**

```console
$ cilium status
```

**List Cilium Agent Pods**

```console
$ kubectl -n kube-system get pods -l k8s-app=cilium -o wide
```

**Show the Cilium Configuration**

```console
$ cilium config view
```

**Show BGP Peers**

```console
$ cilium bgp peers
```

#### Hubble Flows and Policies

**Check Hubble Status**

```console
$ hubble status
```

**Query Recently Dropped Packets**

```console
$ hubble observe --namespace <namespace> --verdict DROPPED --since 3m
```

**Follow Flows for a Pod**

```console
$ hubble observe --pod <namespace>/<pod> --follow
```

**List Network Policies**

```console
$ kubectl get networkpolicy,ciliumnetworkpolicy -n <namespace>
```

#### Troubleshooting

**Run a Connectivity Test**

```console
$ cilium connectivity test
```

**Check Agent Status on a Node**

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg status --verbose
```

**List Endpoints on a Node**

```console
$ kubectl -n kube-system exec <cilium-pod> -c cilium-agent -- cilium-dbg endpoint list
```

**Capture a Support Bundle**

```console
$ cilium sysdump
```

### Multus and SR-IOV

The full [Multus and SR-IOV manual](/docs/multus_sriov/) explains each of these.

#### Host SR-IOV Prerequisites

**Check IOMMU Groups Are Enabled**

```console
$ ls /sys/kernel/iommu_groups | wc -l
```

**Check Available SR-IOV Virtual Functions**

```console
$ cat /sys/class/net/<pf>/device/sriov_totalvfs
```

**List Network Adapters**

```console
$ lspci -nn | grep -i ethernet
```

#### Kubernetes Resources and Troubleshooting

**Check SR-IOV Node State**

```console
$ kubectl -n sriov-network-operator get sriovnetworknodestates
```

**Show a Network Attachment Definition**

```console
$ kubectl -n <namespace> get network-attachment-definitions <name>
```

**Describe a Pod with a Multus Error**

```console
$ kubectl -n <namespace> describe pod <pod>
```

**Test MTU on a Secondary Interface**

```console
$ ping -M do -s 1472 -c 3 <pod-net1-address>
```

### Envoy

The full [Envoy manual](/docs/envoy/) explains each of these.

#### Status and Configuration

**Check Envoy Readiness**

```console
$ curl -s http://127.0.0.1:9901/ready
```

**Dump the Running Configuration**

```console
$ curl -s http://127.0.0.1:9901/config_dump
```

**Show Server Info**

```console
$ curl -s http://127.0.0.1:9901/server_info
```

**Show Cluster and Endpoint Health**

```console
$ curl -s http://127.0.0.1:9901/clusters
```

**Show Stats for a Cluster**

```console
$ curl -s http://127.0.0.1:9901/stats/prometheus | grep 'envoy_cluster_name="<cluster>"'
```

#### Troubleshooting

**Check the Served TLS Certificate**

```console
$ openssl s_client -connect 127.0.0.1:10000 -servername <hostname> </dev/null
```

**Check Container Health Status**

```console
$ docker inspect --format '{{json .State.Health}}' <container-name>
```

**Restart Envoy to Pick Up Config**

```console
$ kubectl -n <namespace> rollout restart deployment/<name>
```

### gRPC

The full [gRPC manual](/docs/grpc/) explains each of these.

#### Discover Services and Methods

**Check the protoc Version**

```console
$ protoc --version
```

**List gRPC Services**

```console
$ grpcurl -plaintext 127.0.0.1:50051 list
```

**List Methods on a Service**

```console
$ grpcurl -plaintext 127.0.0.1:50051 list <service>
```

**Describe a Message Type**

```console
$ grpcurl -plaintext 127.0.0.1:50051 describe <message>
```

#### Call and Troubleshoot

**Call a Unary Method**

```console
$ grpcurl -plaintext -d '<json>' 127.0.0.1:50051 <service>/<method>
```

**Call the Standard Health Check**

```console
$ grpcurl -plaintext <host>:50051 grpc.health.v1.Health/Check
```

**Time a Call to Check for Timeouts**

```console
$ time grpcurl -plaintext -d '<json>' <host>:50051 <service>/<method>
```

## Hardware

### Edge Hardware

The full [Edge Hardware manual](/docs/edge_hardware/) explains each of these.

#### Storage

**List Disks Before Flashing**

```console
$ lsblk -o NAME,SIZE,MODEL,SERIAL,TRAN,RM,MOUNTPOINTS
```

**Check NVMe Drive Health**

```console
$ sudo nvme smart-log /dev/<device>
```

**Check for Storage Errors After a Boot Failure**

```console
$ sudo dmesg | grep -iE 'mmc|ext4|i/o error'
```

#### Thermal and Power

**Check Raspberry Pi Power and Thermal Throttling**

```console
$ vcgencmd get_throttled
```

**Check Raspberry Pi Temperature**

```console
$ vcgencmd measure_temp
```

**Check System Temperature Zones**

```console
$ cat /sys/class/thermal/thermal_zone*/temp
```

#### Network and Watchdog

**Check the Hardware Watchdog**

```console
$ sudo wdctl
```

**Check Link Speed and Duplex**

```console
$ ethtool <interface>
```

### Servers and Out-of-Band

The full [Servers and Out-of-Band manual](/docs/servers_oob/) explains each of these.

#### BMC Power and Console

**Check Chassis Power Status**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis power status
```

**Show BMC LAN Configuration**

```console
$ sudo ipmitool lan print 1
```

**Check System Power State via Redfish**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id> | jq '{PowerState, BiosVersion, Boot}'
```

**List the System Event Log**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sel elist
```

**Open a Serial-Over-LAN Console**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sol activate
```

**Reset Chassis Power**

Warning: Power-cycles the server and interrupts anything running on it.

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis power reset
```

**Cold Reset the BMC**

Warning: Reboots the BMC itself; out-of-band access drops briefly.

```console
$ sudo ipmitool mc reset cold
```

#### Storage Health

**Check Disk SMART Health**

```console
$ sudo smartctl -x /dev/<device>
```

**Check NVMe SMART Health**

```console
$ sudo nvme log smart /dev/<device>
```

#### Network Interfaces

**Check NIC Driver and Firmware Version**

```console
$ ethtool -i <interface>
```

**Check NIC Offload Settings**

```console
$ ethtool -k <interface>
```

**Show Interface Link State**

```console
$ ip link show <interface>
```

**Check Bonded Interface Status**

```console
$ cat /proc/net/bonding/bond0
```

### Network Switches

The full [Network Switches manual](/docs/network_switches/) explains each of these.

#### Inspect Topology and Status

**Show VLAN Configuration**

```console
$ show vlan brief
```

**Show Port Channel Status**

```console
$ show interfaces portchannel
```

**Show LLDP Neighbors**

```console
$ show lldp table
```

**Show LLDP Neighbors with lldpcli**

```console
$ sudo lldpcli show neighbors
```

#### MLAG and Spanning Tree Health

**Check MLAG State**

```console
$ mclagdctl -i 1 dump state
```

**Check MLAG Configuration Sanity**

```console
$ show mlag config-sanity
```

**Check BPDU Guard Status**

```console
$ show spanning-tree bpdu_guard
```

**Check Interface Error Counters**

```console
$ show interfaces counters errors
```

**Check Bonded Interface Status**

```console
$ cat /proc/net/bonding/bond0
```

#### Port and Config Changes

**Shut Down a Port**

```console
$ sudo config interface shutdown <interface>
```

**Bring a Port Back Up**

```console
$ sudo config interface startup <interface>
```

**Save the Running Configuration**

```console
$ sudo config save -y
```

**Reload the Switch Configuration**

Warning: Reloads the switch configuration and can drop network connectivity.

```console
$ sudo config reload -y
```

### Power

The full [Power manual](/docs/power/) explains each of these.

#### UPS Status

**Check UPS Status**

```console
$ upsc <ups-name>@localhost ups.status
```

**Check UPS Load**

```console
$ upsc <ups-name>@localhost ups.load
```

**Check Battery Charge and Runtime**

```console
$ upsc <ups-name>@localhost | grep -E '^battery\.(charge|runtime)'
```

**Follow UPS Monitor Logs**

```console
$ journalctl -u nut-monitor.service -f
```

#### BMC Power Readings

**Check Chassis Power Status via BMC**

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E chassis status
```

**Check Real Power Draw**

```console
$ ipmitool -I lanplus -H <bmc-address> -U <bmc-user> -E dcmi power reading
```

### Capacity Math

The full [Capacity Math manual](/docs/capacity_math/) explains each of these.

#### Disk Space

**Check Disk Space on a Path**

```console
$ df -H <path>
```

**Find What Is Filling Up Disk**

```console
$ sudo du -xh --max-depth=1 /var | sort -h
```

**Check RAID Rebuild Status**

```console
$ cat /proc/mdstat
```

**Convert Bytes to a Human-Readable Size**

```console
$ numfmt --to=iec 4000000000000
```

#### Capacity and Network Throughput

**Check Node Capacity and Allocation**

```console
$ kubectl describe nodes
```

**Measure Real Throughput Between Hosts**

```console
$ iperf3 -c <receiver-host> -t 30 -P 4
```

**Check TCP Receive Buffer Sizes**

```console
$ sysctl net.ipv4.tcp_rmem
```

## Provisioning

### Choosing Your Automation Layer

The full [Choosing Your Automation Layer manual](/docs/automation_layer/) explains each of these.

#### OpenTofu Workflow

**Initialize an OpenTofu Working Directory**

```console
$ tofu init
```

**Validate the Configuration**

```console
$ tofu validate
```

**Preview Changes Before Applying**

```console
$ tofu plan
```

**Apply Changes**

Warning: Applies infrastructure changes without a manual confirmation step.

```console
$ tofu apply -auto-approve
```

**List Resources in State**

```console
$ tofu state list
```

#### GitOps Reconciliation

**List Resources Managed by a Reconciler**

```console
$ kubectl get managed -A
```

**List Events for a Kustomization**

```console
$ flux events --for Kustomization/<name> -n flux-system
```

### Bare Metal and Hypervisors

The full [Bare Metal and Hypervisors manual](/docs/bare_metal_hypervisors/) explains each of these.

#### VMs and Cluster Quorum

**List VMs on a Host**

```console
$ sudo virsh list --all
```

**Inspect a VM's Configuration**

```console
$ sudo qm config <vmid>
```

**Check Proxmox Cluster Quorum**

```console
$ sudo pvecm status
```

#### Ceph and Time Sync

**Check Ceph Cluster Health**

```console
$ sudo ceph -s
```

**Show Ceph Health Details**

```console
$ sudo ceph health detail
```

**Check System Clock Sync**

```console
$ timedatectl
```

**Check Chrony Time Offset**

```console
$ chronyc tracking
```

### Terraform

The full [Terraform manual](/docs/terraform/) explains each of these.

#### Install and Initialize

**Check the Installed Version**

```console
$ terraform version
```

**Initialize a Working Directory**

```console
$ terraform init
```

**Upgrade Providers and Modules**

```console
$ terraform init -upgrade
```

**Format the Whole Tree**

```console
$ terraform fmt -recursive
```

**Validate a Configuration**

```console
$ terraform validate
```

#### Plan and Apply

**Preview a Plan**

```console
$ terraform plan
```

**Save a Plan to a File**

```console
$ terraform plan -out=release.tfplan
```

**Show a Saved Plan**

```console
$ terraform show release.tfplan
```

**Plan with a Variables File**

```console
$ terraform plan -var-file=prod.tfvars
```

**Apply Changes Interactively**

```console
$ terraform apply
```

**Apply a Saved Plan**

```console
$ terraform apply release.tfplan
```

#### Outputs

**Print All Output Values**

```console
$ terraform output
```

**Print One Output Value for a Script**

```console
$ terraform output -raw instance_ip
```

#### State Management

**List Resources in State**

```console
$ terraform state list
```

**Show One Resource's State**

```console
$ terraform state show <addr>
```

**Read the Raw State**

```console
$ terraform state pull
```

**Rename a Resource in State**

```console
$ terraform state mv <old-addr> <new-addr>
```

**Stop Managing a Resource Without Deleting It**

```console
$ terraform state rm <addr>
```

**Adopt an Existing Resource**

```console
$ terraform import <addr> <provider-specific-id>
```

**Release a Stuck State Lock**

Warning: Only run this when no other operation actually holds the lock; forcing it while one does can corrupt state.

```console
$ terraform force-unlock <lock-id>
```

#### Workspaces and Lifecycle

**List Workspaces**

```console
$ terraform workspace list
```

**Switch Workspaces**

```console
$ terraform workspace select staging
```

**Detect Drift Without Proposing Fixes**

```console
$ terraform plan -refresh-only
```

**Destroy Infrastructure**

Warning: Destroys every resource the configuration manages, with a confirmation prompt.

```console
$ terraform destroy
```

### Ansible

The full [Ansible manual](/docs/ansible/) explains each of these.

#### Install and Collections

**Check the Installed Version**

```console
$ ansible --version
```

**Install Declared Collections**

```console
$ ansible-galaxy collection install -r requirements.yml
```

**List Installed Collections**

```console
$ ansible-galaxy collection list
```

**Lint a Project**

```console
$ ansible-lint
```

**Look Up a Module's Documentation**

```console
$ ansible-doc ansible.builtin.copy
```

#### Inventory and Connectivity

**Show the Inventory Group Tree**

```console
$ ansible-inventory -i inventory.ini --graph
```

**Print the Full Inventory as JSON**

```console
$ ansible-inventory -i inventory.ini --list
```

**List Hosts a Pattern Matches**

```console
$ ansible <pattern> -i inventory.ini --list-hosts
```

**Test Connectivity to All Hosts**

```console
$ ansible all -i inventory.ini -m ansible.builtin.ping
```

**Test Plain SSH to a Host**

```console
$ ssh -i <keyfile> <user>@<address>
```

#### Ad Hoc Commands

**Run an Ad Hoc Command**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.command -a 'uptime'
```

**Run a Shell Command with Pipes**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.shell -a 'ss -tln | grep 443'
```

**Copy a File to Targets as Root**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.copy -a 'src=./app.conf dest=/etc/app.conf mode=0644' -b
```

**Install a Package on Targets**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.package -a 'name=htop state=present' -b
```

**Restart a Service on Targets**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.service -a 'name=nginx state=restarted' -b
```

**Gather Facts from a Host**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup
```

#### Playbooks

**Check a Playbook's Syntax**

```console
$ ansible-playbook -i inventory.ini site.yml --syntax-check
```

**Dry Run a Playbook with a Diff**

```console
$ ansible-playbook -i inventory.ini site.yml --check --diff
```

**List a Playbook's Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --list-tasks
```

**Run Only Tagged Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --tags 'deploy,config'
```

**Limit a Run to Part of the Inventory**

```console
$ ansible-playbook -i inventory.ini site.yml --limit 'web:&staging'
```

#### Vault

**Create an Encrypted Vault File**

```console
$ ansible-vault create group_vars/prod/secrets.yml
```

**Edit an Encrypted Vault File**

```console
$ ansible-vault edit group_vars/prod/secrets.yml
```

**View an Encrypted Vault File's Plaintext**

```console
$ ansible-vault view group_vars/prod/secrets.yml
```

**Run a Playbook with a Vault Password Prompt**

```console
$ ansible-playbook -i inventory.ini site.yml --ask-vault-pass
```

### Harbor

The full [Harbor manual](/docs/harbor/) explains each of these.

#### Health and Version

**Check Harbor Is Reachable**

```console
$ curl -s https://registry.example.test/api/v2.0/ping
```

**Check Component Health**

```console
$ curl -s https://registry.example.test/api/v2.0/health
```

**Read the Running Version**

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/systeminfo
```

#### Images

**Log In to the Registry**

```console
$ docker login registry.example.test
```

**Tag an Image for a Project**

```console
$ docker tag <image>:<tag> registry.example.test/<project>/<image>:<tag>
```

**Push an Image**

```console
$ docker push registry.example.test/<project>/<image>:<tag>
```

**Pull an Image**

```console
$ docker pull registry.example.test/<project>/<image>:<tag>
```

**Pull an Image by Digest**

```console
$ docker pull registry.example.test/<project>/<image>@sha256:<digest>
```

#### Operations and Troubleshooting

**List Harbor Pods**

```console
$ kubectl -n harbor get pods
```

**Read the Core Component's Logs**

```console
$ kubectl -n harbor logs deploy/harbor-core
```

**Tail the Core Log on a Compose Install**

```console
$ sudo tail -n 200 /var/log/harbor/core.log
```

**Scan an Artifact for Vulnerabilities**

```console
$ curl -u admin:<password> -X POST https://registry.example.test/api/v2.0/projects/<project>/repositories/<repo>/artifacts/<tag>/scan
```

**List Garbage Collection Runs**

```console
$ curl -s -u admin:<password> https://registry.example.test/api/v2.0/system/gc
```

### Zarf

The full [Zarf manual](/docs/zarf/) explains each of these.

#### Install and Initialize

**Check the CLI Version**

```console
$ zarf version
```

**Initialize a Cluster**

```console
$ zarf init --confirm
```

#### Build and Inspect Packages

**Build a Package**

```console
$ zarf package create . --confirm
```

**Lint a Package Definition**

```console
$ zarf dev lint .
```

**List Images a Definition References**

```console
$ zarf dev find-images .
```

**Inspect a Package's Definition**

```console
$ zarf package inspect definition zarf-package-<name>-<arch>-<version>.tar.zst
```

**List Images in a Package**

```console
$ zarf package inspect images zarf-package-<name>-<arch>-<version>.tar.zst
```

**Verify a Package Signature**

```console
$ zarf package verify zarf-package-<name>-<arch>-<version>.tar.zst --key ./cosign.pub
```

#### Deploy and Manage

**Deploy a Package**

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst --confirm
```

**List Deployed Packages**

```console
$ zarf package list
```

**List Connect Shortcuts**

```console
$ zarf connect list
```

**Tunnel to the Internal Registry**

```console
$ zarf connect registry
```

**Print Generated Credentials**

```console
$ zarf tools get-creds
```

**Remove a Deployed Package**

Warning: Uninstalls the package's deployed components and deletes their workloads.

```console
$ zarf package remove <name> --confirm
```

**Remove Zarf from the Cluster**

Warning: Removes Zarf, its registry and its agent from the cluster.

```console
$ zarf destroy --confirm
```

### Pulumi

The full [Pulumi manual](/docs/pulumi/) explains each of these.

#### Install and Projects

**Confirm the CLI Version**

```console
$ pulumi version
```

**Create a New Project from a Template**

```console
$ pulumi new aws-typescript
```

**Create a New Stack**

```console
$ pulumi stack init prod
```

**List Stacks**

```console
$ pulumi stack ls
```

**Switch the Active Stack**

```console
$ pulumi stack select dev
```

#### Configuration

**Set a Configuration Value**

```console
$ pulumi config set aws:region us-east-1
```

**Set a Secret Configuration Value**

```console
$ pulumi config set --secret dbPassword
```

**Read Stack Outputs**

```console
$ pulumi stack output
```

#### Deploy and Manage

**Preview a Change**

```console
$ pulumi preview
```

**Apply a Change**

```console
$ pulumi up
```

**Apply Without Confirmation**

Warning: Applies infrastructure changes without a manual confirmation step.

```console
$ pulumi up --yes
```

**Refresh State from Real Infrastructure**

```console
$ pulumi refresh
```

**Import an Existing Resource**

```console
$ pulumi import aws:s3/bucket:Bucket logs example-logs
```

**Cancel a Stuck Update**

```console
$ pulumi cancel
```

**Destroy Stack Resources**

Warning: Destroys every resource the stack manages, with a confirmation prompt.

```console
$ pulumi destroy
```

### Crossplane

The full [Crossplane manual](/docs/crossplane/) explains each of these.

#### Install and Status

**Check the CLI Version**

```console
$ crossplane version --client
```

**Check Crossplane Is Running**

```console
$ kubectl get pods -n crossplane-system
```

**List Installed Providers**

```console
$ kubectl get providers
```

**List Installed Functions**

```console
$ kubectl get functions
```

**List Compositions**

```console
$ kubectl get compositions
```

#### Resources and Compositions

**Read a Resource's Conditions**

```console
$ kubectl describe <managed-resource-kind> <name> -n <namespace>
```

**Trace a Composite Resource's Status**

```console
$ crossplane resource trace <xr-kind>.<group> <name> -n <namespace>
```

**Render a Composition Locally**

```console
$ crossplane composition render <xr.yaml> <composition.yaml> <functions.yaml>
```

#### Upgrade and Troubleshooting

**Upgrade the Chart**

```console
$ helm upgrade crossplane crossplane-stable/crossplane --version <new-version> --namespace crossplane-system -f values.yaml
```

**Read a Provider's Package Revision**

```console
$ kubectl describe providerrevisions -l pkg.crossplane.io/package=<provider-name>
```

**Read the Core Container's Log**

```console
$ kubectl logs -n crossplane-system deployment/crossplane -c crossplane
```

**Read a Provider Pod's Logs**

```console
$ kubectl logs -n crossplane-system -l pkg.crossplane.io/provider=<provider-name>
```

### Cluster API

The full [Cluster API manual](/docs/cluster_api/) explains each of these.

#### Install and Providers

**Check the CLI Version**

```console
$ clusterctl version
```

**List Installed Providers**

```console
$ kubectl get providers -A --kubeconfig ./mgmt.kubeconfig
```

#### Cluster Status

**List Nodes in a Workload Cluster**

```console
$ kubectl get nodes --kubeconfig ./<cluster-name>.kubeconfig
```

**Describe a Cluster's Status**

```console
$ clusterctl describe cluster <cluster-name> --kubeconfig ./mgmt.kubeconfig
```

**List Control Plane and Worker Status**

```console
$ kubectl get kubeadmcontrolplane,machinedeployment,machines --kubeconfig ./mgmt.kubeconfig
```

**Watch Machines**

```console
$ kubectl get machines --watch --kubeconfig ./mgmt.kubeconfig
```

**Show All Conditions for a Cluster**

```console
$ clusterctl describe cluster <cluster-name> --show-conditions all --kubeconfig ./mgmt.kubeconfig
```

#### Upgrade, Move and Delete

**Check Available Upgrades**

```console
$ clusterctl upgrade plan --kubeconfig ./mgmt.kubeconfig
```

**Upgrade Cluster API and Providers**

```console
$ clusterctl upgrade apply --contract v1beta2 --wait-providers --kubeconfig ./mgmt.kubeconfig
```

**Preview Moving the Management Cluster**

```console
$ clusterctl move --to-kubeconfig ./target.kubeconfig --namespace default --dry-run --kubeconfig ./mgmt.kubeconfig
```

**Delete a Cluster**

Warning: Destroys the cluster's machines and every workload and volume on them.

```console
$ kubectl delete cluster <cluster-name> --kubeconfig ./mgmt.kubeconfig
```

**Read the Core Controller's Log**

```console
$ kubectl logs -n capi-system deployment/capi-controller-manager --kubeconfig ./mgmt.kubeconfig
```

### UDS

The full [UDS manual](/docs/uds/) explains each of these.

#### Build and Inspect Bundles

**Check the CLI Version**

```console
$ uds version
```

**Build a Bundle**

```console
$ uds create . --confirm
```

**List a Bundle's Variables**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --list-variables
```

#### Deploy and Distribute

**Deploy a Bundle**

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst
```

**List Deployed Bundles**

```console
$ uds list
```

**Remove a Deployed Bundle**

Warning: Uninstalls every package the bundle deployed and deletes their workloads.

```console
$ uds remove uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm
```

**Publish a Bundle to a Registry**

```console
$ uds publish uds-bundle-podinfo-app-amd64-0.1.0.tar.zst oci://registry.example.test/bundles
```

**Pull a Published Bundle**

```console
$ uds pull oci://registry.example.test/bundles/platform:0.2.0 -o ./transfer
```

#### Tasks and Policy Monitoring

**List Available Tasks**

```console
$ uds run --list
```

**Run a Task**

```console
$ uds run build
```

**Read the Log of the Last Operation**

```console
$ uds logs
```

**Stream Policy Engine Events**

```console
$ uds monitor pepr
```

**Show Denied Admission Events**

```console
$ uds monitor pepr denied
```

## Identity and Access

### Keycloak

The full [Keycloak manual](/docs/keycloak/) explains each of these.

#### Status and Admin Session

**Check Readiness**

```console
$ curl -s http://127.0.0.1:9000/health/ready
```

**Check Liveness**

```console
$ curl -s http://127.0.0.1:9000/health/live
```

**Print the Effective Configuration**

```console
$ bin/kc.sh show-config
```

**Start an Authenticated Admin Session**

```console
$ kcadm.sh config credentials --server https://auth.example.org --realm master --user admin
```

**List Realms**

```console
$ kcadm.sh get realms --fields realm,enabled
```

#### Clients and Users

**Find a User by Username**

```console
$ kcadm.sh get users -r <realm> -q username=<username>
```

**Find a Client by Client ID**

```console
$ kcadm.sh get clients -r <realm> -q clientId=<client-id> --fields id,clientId
```

**Read a Client Secret**

```console
$ kcadm.sh get clients/$CID/client-secret -r <realm>
```

**Set a User's Temporary Password**

```console
$ kcadm.sh set-password -r <realm> --username <username> --new-password '<password>' --temporary
```

**Disable a User Account**

```console
$ kcadm.sh update users/<user-id> -r <realm> -s enabled=false
```

**Grant a Realm Role to a User**

```console
$ kcadm.sh add-roles -r <realm> --uusername <username> --rolename <role>
```

**Log Out a User's Sessions Everywhere**

```console
$ kcadm.sh create users/<user-id>/logout -r <realm>
```

#### Audit and Realm Lifecycle

**Read Recent Audit Events**

```console
$ kcadm.sh get events -r <realm> --offset 0 --limit 100
```

**Export a Realm**

```console
$ bin/kc.sh export --dir /tmp/export --realm <realm>
```

**Delete a User**

Warning: Permanently removes the account and its credentials.

```console
$ kcadm.sh delete users/<user-id> -r <realm>
```

### Ory

The full [Ory manual](/docs/ory/) explains each of these.

#### Install and Status

**Print the Kratos Version**

```console
$ kratos version
```

**Print the Hydra Version**

```console
$ hydra version
```

**Check Kratos Readiness**

```console
$ curl -s http://127.0.0.1:4434/health/ready
```

#### Sessions, OAuth2 and Permissions

**Check Who a Session Belongs to**

```console
$ curl --fail --silent --show-error --cookie <cookie-jar> https://identity.example.org/sessions/whoami
```

**Inspect Hydra's OIDC Discovery Document**

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/openid-configuration
```

**Inspect Published Signing Keys**

```console
$ curl --fail --silent --show-error https://login.example.org/.well-known/jwks.json
```

**Register a Machine Client**

```console
$ hydra create oauth2-client --endpoint http://127.0.0.1:4445 --name <name> --grant-type client_credentials --scope <scope>
```

**Request a Client Credentials Token**

```console
$ hydra perform client-credentials --endpoint http://127.0.0.1:4444 --scope <scope>
```

**Read an OAuth2 Client's Registration**

```console
$ hydra get oauth2-client <client-id> --endpoint http://127.0.0.1:4445
```

**Check a Permission with Keto**

```console
$ keto check User:<subject> <relation> Document:<object> --read-remote 127.0.0.1:4466 --insecure-disable-transport-security
```

#### Migrations

**Show Pending Kratos Migrations**

```console
$ kratos migrate sql status -e
```

**Apply Kratos Migrations**

```console
$ kratos migrate sql up -e --yes
```

**Read the Migration Container's Log**

```console
$ docker compose logs kratos-migrate
```

### `oauth2-proxy`

The full [oauth2-proxy manual](/docs/oauth2_proxy/) explains each of these.

#### Setup and Health Checks

**Generate a Cookie Secret**

```console
$ openssl rand -base64 32 | tr -- '+/' '-_'
```

**Check the Proxy Answers**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4180/ping
```

**Check That Login Redirects**

```console
$ curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://app.example.org/
```

**Check the Pod Is Running**

```console
$ kubectl get pods -n app -l app.kubernetes.io/instance=app-proxy
```

#### Sessions and Troubleshooting

**Check the Gateway Verdict for a Session**

```console
$ curl -s -b '_oauth2_proxy=<cookie-value>' -o /dev/null -w '%{http_code}\n' https://app.example.org/oauth2/auth
```

**Read What a Session Holds**

```console
$ curl -s -b '_oauth2_proxy=<cookie-value>' https://app.example.org/oauth2/userinfo
```

**Read Recent Authentication Outcomes**

```console
$ docker logs --since 10m app-proxy 2>&1 | grep -E 'AuthSuccess|AuthFailure|Warning|ERROR'
```

**Read Authentication Outcomes on Kubernetes**

```console
$ kubectl logs -n app -l app.kubernetes.io/instance=app-proxy --since=10m --tail=-1 | grep -E 'AuthSuccess|AuthFailure|Warning|ERROR'
```

**Check the Restart Count**

```console
$ docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' app-proxy
```

**Read Pod Events After a Crash**

```console
$ kubectl describe pods -n app -l app.kubernetes.io/instance=app-proxy
```

### SPIRE

The full [SPIRE manual](/docs/spire/) explains each of these.

#### Health and Status

**Check Server Health**

```console
$ spire-server healthcheck
```

**Check Agent Health**

```console
$ sudo /opt/spire/bin/spire-agent healthcheck
```

**Print a Server Status Summary**

```console
$ spire-server debug getinfo
```

**Show the Current CA Authorities**

```console
$ spire-server localauthority x509 show
```

#### Entries and SVIDs

**List Attested Agents**

```console
$ sudo /opt/spire/bin/spire-server agent list
```

**Create a Workload Registration Entry**

```console
$ spire-server entry create -parentID spiffe://example.org/node/host01 -spiffeID spiffe://example.org/host01/api -selector unix:user:api
```

**Show Entries for a SPIFFE ID**

```console
$ spire-server entry show -spiffeID spiffe://example.org/ns/payments/sa/api
```

**Delete a Registration Entry**

```console
$ spire-server entry delete -entryID <entry-id>
```

**Fetch an X509-SVID**

```console
$ spire-agent api fetch x509 -write /tmp/svid
```

**Generate a Join Token**

```console
$ spire-server token generate -spiffeID spiffe://example.org/node/edge07 -ttl 3600
```

#### Federation and Agent Lifecycle

**List Federated Bundles**

```console
$ spire-server bundle list
```

**Evict a Decommissioned Agent**

```console
$ spire-server agent evict -spiffeID spiffe://example.org/spire/agent/join_token/<token>
```

**Ban a Compromised Agent**

```console
$ spire-server agent ban -spiffeID spiffe://example.org/spire/agent/k8s_psat/prod-east/<node-uid>
```

**List Federation Relationships**

```console
$ spire-server federation list
```

### `cert-manager`

The full [cert-manager manual](/docs/cert_manager/) explains each of these.

#### Install and Status

**Check the API Is Ready**

```console
$ cmctl check api --wait=2m
```

**Check cert-manager Pods**

```console
$ kubectl get pods -n cert-manager
```

#### Certificates and Issuers

**List Certificate Requests**

```console
$ kubectl get certificaterequest -n <namespace>
```

**Show a Certificate's Status**

```console
$ cmctl status certificate <name> -n <namespace>
```

**Read a Request's Conditions**

```console
$ kubectl describe certificaterequest <request-name> -n <namespace>
```

**Check an Issuer's Status**

```console
$ kubectl describe issuer <issuer-name> -n <namespace>
```

**Read a Challenge's Reason**

```console
$ kubectl describe challenge <challenge-name> -n <namespace>
```

**Read a Certificate's Details**

```console
$ openssl x509 -in <cert.pem> -noout -subject -issuer -dates -ext subjectAltName
```

**Verify a Certificate Against a CA**

```console
$ openssl verify -CAfile <ca.pem> -purpose sslserver -verify_hostname <hostname> <cert.pem>
```

#### Renewal and Upgrade

**Force a Certificate Renewal**

```console
$ cmctl renew <name> -n <namespace>
```

**Upgrade cert-manager**

```console
$ helm upgrade cert-manager oci://quay.io/jetstack/charts/cert-manager --version <new-version> --namespace cert-manager --reset-then-reuse-values
```

### TLS and Certificates

The full [TLS and Certificates manual](/docs/tls_certificates/) explains each of these.

#### Inspect a Certificate

**Dump a Certificate in Human-Readable Form**

```console
$ openssl x509 -in <cert.pem> -noout -text
```

**Print Key Fields of a Certificate**

```console
$ openssl x509 -in <cert.pem> -noout -subject -issuer -dates -ext subjectAltName
```

**Print a Certificate's Fingerprint**

```console
$ openssl x509 -in <cert.pem> -noout -fingerprint -sha256
```

**Print a Certificate's Serial Number**

```console
$ openssl x509 -in <cert.pem> -noout -serial
```

**Hash a Certificate's Public Key**

```console
$ openssl x509 -in <cert.pem> -noout -pubkey | openssl sha256
```

#### Keys and CSRs

**Generate an ECDSA Key**

```console
$ openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out <key.pem>
```

**Create a CSR with SANs**

```console
$ openssl req -new -key <key.pem> -out <csr.pem> -subj "/CN=portal.example.test" -addext "subjectAltName=DNS:portal.example.test,IP:192.0.2.10"
```

**Read a CSR Back**

```console
$ openssl req -in <csr.pem> -noout -text
```

**Hash a Private Key's Public Key**

```console
$ openssl pkey -in <key.pem> -pubout | openssl sha256
```

#### Verify Chains and Trust

**Verify a Certificate Against a CA**

```console
$ openssl verify -CAfile <ca.pem> <cert.pem>
```

**Verify a Certificate with an Intermediate**

```console
$ openssl verify -CAfile <ca.pem> -untrusted <intermediate.pem> <cert.pem>
```

**Verify Against the System Trust Store**

```console
$ openssl verify <cert.pem>
```

**Print the Default Trust Store Directory**

```console
$ openssl version -d
```

**Rebuild the System Trust Store on Debian or Ubuntu**

```console
$ sudo update-ca-certificates
```

#### Live Server Checks

**Show the Full Chain a Server Sends**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

**Probe a Live Server's Handshake**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null
```

**Check a Live Endpoint's Expiry**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test </dev/null 2>/dev/null | openssl x509 -noout -enddate
```

**Force a Hostname and SNI with curl**

```console
$ curl -v --resolve portal.example.test:443:192.0.2.10 https://portal.example.test/
```

#### Expiry and Format Conversion

**Print a Certificate's Expiry Date**

```console
$ openssl x509 -in <cert.pem> -noout -enddate
```

**Check if a Certificate Expires Soon**

```console
$ openssl x509 -in <cert.pem> -noout -checkend 1209600
```

**Convert PEM to DER**

```console
$ openssl x509 -in <cert.pem> -outform DER -out <cert.der>
```

**Export a PKCS#12 Bundle**

```console
$ openssl pkcs12 -export -in <cert.pem> -inkey <key.pem> -certfile <chain.pem> -name portal -out <bundle.p12>
```

**Extract a Leaf Certificate from a PKCS#12 Bundle**

```console
$ openssl pkcs12 -in <bundle.p12> -clcerts -nokeys -out <cert.pem>
```

### mTLS and X.509

The full [mTLS and X.509 manual](/docs/mtls_x509/) explains each of these.

#### Verify Chains and Call APIs

**Verify a Server Certificate's Chain, Purpose and Name**

```console
$ openssl verify -x509_strict -CAfile <ca.pem> -untrusted <intermediate.pem> -purpose sslserver -verify_hostname api.example.internal <server.pem>
```

**Verify a Client Certificate's Chain and Purpose**

```console
$ openssl verify -x509_strict -CAfile <ca.pem> -untrusted <intermediate.pem> -purpose sslclient <client.pem>
```

**Call an API with a Client Certificate**

```console
$ curl --fail --show-error --cacert <ca.pem> --cert <client-chain.pem> --key <client.key> https://api.example.internal/
```

**Assemble a Server's Certificate Chain**

```console
$ cat <server.pem> <intermediate.pem> > <server-chain.pem>
```

**List Certificates in a Chain File**

```console
$ openssl crl2pkcs7 -nocrl -certfile <server-chain.pem> | openssl pkcs7 -print_certs -noout
```

#### step-ca Issuance

**Request a Certificate from step-ca**

```console
$ step ca certificate api.example.internal <server.pem> <server.key>
```

**Inspect a Certificate step-ca Issued**

```console
$ step certificate inspect <server.pem> --short
```

**Run Certificate Renewal as a Daemon**

```console
$ step ca renew --daemon --exec "nginx -s reload" <server.pem> <server.key>
```

#### Certificate Details and SPIFFE

**Read a Certificate's Purpose**

```console
$ openssl x509 -in <client.pem> -noout -ext extendedKeyUsage
```

**Read a Certificate's Validity Window**

```console
$ openssl x509 -in <client.pem> -noout -startdate -enddate
```

**Read a Certificate's Issuer and Expiry**

```console
$ openssl x509 -in <client.pem> -noout -issuer -enddate
```

**Fetch an SVID from the Workload API**

```console
$ spire-agent api fetch x509 -socketPath /run/spire/sockets/agent.sock
```

### Secrets

The full [Secrets manual](/docs/secrets/) explains each of these.

#### Inspect and Decrypt Secrets

**Scan a Repository's Git History for Secrets**

```console
$ gitleaks git -v .
```

**Decode a Kubernetes Secret**

```console
$ kubectl get secret <name> -n <namespace> -o jsonpath='{.data.password}' | base64 -d
```

**Fetch the Sealing Public Certificate**

```console
$ kubeseal --fetch-cert > pub-cert.pem
```

**Print One Decrypted Value with SOPS**

```console
$ sops decrypt --extract '["stringData"]["password"]' <file>
```

**Read a KV Secret**

```console
$ bao kv get -mount=secret <path>
```

#### OpenBao Operations

**Check OpenBao's Seal Status**

```console
$ bao status
```

**Take a Raft Snapshot Backup**

```console
$ bao operator raft snapshot save bao-$(date +%F).snap
```

**Restart a Workload After a Secret Change**

```console
$ kubectl rollout restart deployment/<name> -n <namespace>
```

### Cryptography

The full [Cryptography manual](/docs/cryptography/) explains each of these.

#### Keys and Random Data

**Check the Installed OpenSSL Version**

```console
$ openssl version
```

**Generate Secure Random Bytes**

```console
$ openssl rand -hex 32
```

**Generate an Ed25519 Key**

```console
$ openssl genpkey -algorithm ed25519 -out <key.pem>
```

**Extract a Public Key**

```console
$ openssl pkey -in <key.pem> -pubout -out <pub.pem>
```

#### Sign, Verify and Encrypt

**Sign a File with a Private Key**

```console
$ openssl pkeyutl -sign -inkey <key.pem> -rawin -in <file> -out <file.sig>
```

**Verify a Signature with a Public Key**

```console
$ openssl pkeyutl -verify -pubin -inkey <pub.pem> -rawin -in <file> -sigfile <file.sig>
```

**Encrypt a File with age**

```console
$ age -R <recipient.pub> -o <file.age> <file>
```

**Decrypt a File with age**

```console
$ age -d -i <identity.key> <file.age>
```

## Policy and Scanning

### Kyverno

The full [Kyverno manual](/docs/kyverno/) explains each of these.

#### Install and Status

**Print the CLI Version**

```console
$ kyverno version
```

**Confirm Controllers Are Running**

```console
$ kubectl -n kyverno get pods
```

**Check a Policy's Status**

```console
$ kubectl get vpol <policy>
```

#### Test and Apply Policies

**Test a Policy Against a Manifest**

```console
$ kyverno apply <policy>.yaml --resource <manifest>.yaml --detailed-results
```

**Apply Multiple Policies to Multiple Manifests**

```console
$ kyverno apply policies/ --resource manifests/
```

**Run Policy Tests**

```console
$ kyverno test .
```

#### Reports and Troubleshooting

**List Policy Reports**

```console
$ kubectl get policyreport -A
```

**Read Policy Failures in a Namespace**

```console
$ kubectl get polr -n <namespace> -o json | jq -r '.items[] | .scope.name as $r | .results[]? | select(.result == "fail") | [$r, .policy, .message] | @tsv'
```

**List Recent Policy Violation Events**

```console
$ kubectl get events -A --field-selector reason=PolicyViolation
```

**Read the Admission Controller's Logs**

```console
$ kubectl -n kyverno logs deployment/kyverno-admission-controller
```

**Read Why an Admission Pod Is Not Running**

```console
$ kubectl -n kyverno describe pod <admission-pod>
```

**Delete the Validating Webhook**

Warning: Stops all Kyverno admission checks cluster-wide until the controller re-creates the webhook.

```console
$ kubectl delete validatingwebhookconfiguration kyverno-resource-validating-webhook-cfg
```

### Falco

The full [Falco manual](/docs/falco/) explains each of these.

#### Status and Rules

**Check the Falco Version**

```console
$ falco --version
```

**Check Falco Health**

```console
$ curl -s http://127.0.0.1:8765/healthz
```

**List Loaded Rules**

```console
$ falco -L
```

**Describe One Loaded Rule**

```console
$ falco -l "Build Tool Executed in Production Container"
```

**List Available Output Fields**

```console
$ falco --list
```

#### Validate, Reload and Troubleshoot

**Validate a Rules File**

```console
$ falco -V /etc/falco/falco_rules.yaml -V /etc/falco/rules.d/build_tools.yaml
```

**Check Config and Rules Without Running**

```console
$ sudo falco --dry-run
```

**Reload Rules by Hand**

```console
$ sudo kill -HUP "$(pidof falco)"
```

**Disable or Enable Rules for One Run**

```console
$ sudo falco -o "rules[].disable.rule=Terminal shell in container" -o "rules[].enable.tag=network"
```

**Read Performance Metrics**

```console
$ curl -s http://127.0.0.1:8765/metrics | grep -E "falcosecurity_scap_n_(evts|drops)_total|cpu_usage_ratio|memory_rss"
```

### Trivy

The full [Trivy manual](/docs/trivy/) explains each of these.

#### Install and Check Version

**Install Trivy**

```console
$ brew install trivy
```

**Check the Trivy Version**

```console
$ trivy version
```

#### Scan Images, Code and Clusters

**Scan an Image for Vulnerabilities**

```console
$ trivy image registry.example.test/app:1.4.2
```

**Scan for High and Critical Fixable Issues**

```console
$ trivy image --severity HIGH,CRITICAL --ignore-unfixed registry.example.test/app:1.4.2
```

**Scan a Project Filesystem**

```console
$ trivy fs .
```

**Run a Full Gate Scan on a Repository**

```console
$ trivy fs --scanners vuln,misconfig,secret,license --severity HIGH,CRITICAL .
```

**Scan Infrastructure Code for Misconfigurations**

```console
$ trivy config ./deploy
```

**Scan a Source Tree for Secrets**

```console
$ trivy fs --scanners secret .
```

**Scan a Running Kubernetes Cluster**

```console
$ trivy k8s --report summary
```

#### SBOM, Reports and CI Gates

**Generate an SBOM for an Image**

```console
$ trivy image --format cyclonedx --output app.cdx.json registry.example.test/app@sha256:<digest>
```

**Scan an SBOM for Vulnerabilities**

```console
$ trivy sbom app.cdx.json
```

**Write a JSON Vulnerability Report**

```console
$ trivy image --format json --output report.json registry.example.test/app:1.4.2
```

**Gate a Pipeline on Fixable Findings**

```console
$ trivy image --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed registry.example.test/app@sha256:<digest>
```

#### Troubleshooting

**Clear the Scan Cache**

```console
$ trivy clean --scan-cache
```

**Debug a Database Download Failure**

```console
$ trivy image --debug --download-db-only
```

**Raise the Scan Timeout**

```console
$ trivy image --timeout 15m registry.example.test/app:1.4.2
```

### Cosign

The full [Cosign manual](/docs/cosign/) explains each of these.

#### Install and Setup

**Check the Cosign Version**

```console
$ cosign version
```

**Initialize the Sigstore Trust Root**

```console
$ cosign initialize
```

**Generate a Signing Key Pair**

```console
$ cosign generate-key-pair
```

#### Sign and Attest Images

**Sign an Image with a Key**

```console
$ cosign sign --key cosign.key registry.example.test/app@sha256:<digest>
```

**Sign an Image Keylessly**

```console
$ cosign sign registry.example.test/app@sha256:<digest>
```

**Attach a Provenance Attestation**

```console
$ cosign attest --predicate provenance.json --type slsaprovenance1 registry.example.test/app@sha256:<digest>
```

#### Verify Images and Attestations

**Verify an Image Signature with a Key**

```console
$ cosign verify --key cosign.pub registry.example.test/app@sha256:<digest>
```

**Verify a Keyless Signature by Identity**

```console
$ cosign verify --certificate-identity maintainer@example.test --certificate-oidc-issuer https://accounts.google.com registry.example.test/app@sha256:<digest>
```

**Verify an SBOM Attestation**

```console
$ cosign verify-attestation --type spdxjson --key cosign.pub registry.example.test/app@sha256:<digest>
```

**List Signatures, Attestations and SBOMs**

```console
$ cosign tree registry.example.test/app@sha256:<digest>
```

#### Files and Cleanup

**Sign a File**

```console
$ cosign sign-blob --yes --bundle release.tar.gz.sigstore.json release.tar.gz
```

**Verify a Signed File**

```console
$ cosign verify-blob --bundle release.tar.gz.sigstore.json --key cosign.pub release.tar.gz
```

**Remove All Signatures from an Image**

Warning: Deletes every signature, attestation and SBOM attached to the image.

```console
$ cosign clean --type all --force registry.example.test/app@sha256:<digest>
```

**Read the Identity in a Failed Verification**

```console
$ cosign verify --certificate-identity-regexp '.*' --certificate-oidc-issuer-regexp '.*' -o text registry.example.test/app@sha256:<digest>
```

### Linux Hardening

The full [Linux Hardening manual](/docs/linux_hardening/) explains each of these.

#### System and Access Checks

**Check the OS Release**

```console
$ cat /etc/os-release
```

**List Listening Sockets and Owning Processes**

```console
$ sudo ss -tulpn
```

**Check Time Sync Status**

```console
$ chronyc tracking
```

**Show What a User Can Run with Sudo**

```console
$ sudo -l -U <user>
```

**List Who Has Docker Group Access**

```console
$ getent group docker
```

#### SSH Configuration

**Check the SSH Daemon Config for Errors**

```console
$ sudo sshd -t
```

**Print an Effective SSH Setting**

```console
$ sudo sshd -T | grep -i permitrootlogin
```

**Restart the SSH Daemon**

```console
$ sudo systemctl restart ssh
```

**Read Why SSH Refused a Login**

```console
$ sudo journalctl -u ssh --since -30m
```

#### Firewall

**List the Active Firewall Rules**

```console
$ sudo firewall-cmd --list-all
```

**Reload the Firewall Configuration**

```console
$ sudo firewall-cmd --reload
```

#### Mandatory Access Control

**Show AppArmor Status**

```console
$ sudo aa-status
```

**Check the SELinux Enforcement Mode**

```console
$ getenforce
```

**Read Recent SELinux Denials**

```console
$ sudo ausearch -m AVC,USER_AVC -ts recent -i
```

#### Audit and Integrity

**List Active Audit Rules**

```console
$ sudo auditctl -l
```

**Apply Sysctl Settings from Files**

```console
$ sudo sysctl --system
```

**Simulate a Security Update Run**

```console
$ sudo unattended-upgrade -v --dry-run
```

**Check Files Against the AIDE Baseline**

```console
$ sudo aide -c /etc/aide/aide.conf --check
```

**Show LUKS Key Slots on a Device**

```console
$ sudo cryptsetup luksDump /dev/<device>
```

**Audit the Host with Lynis**

```console
$ sudo lynis audit system
```

### OPA

The full [OPA manual](/docs/opa/) explains each of these.

#### Check Version and Format Policies

**Check the OPA Version**

```console
$ opa version
```

**List Rego Files That Need Formatting**

```console
$ opa fmt -l authz.rego
```

**Check Rego Files for Errors**

```console
$ opa check authz.rego
```

#### Test and Trace Policies

**Evaluate a Policy Against Input**

```console
$ opa eval -d authz.rego -i input.json -f pretty 'data.authz.allow'
```

**Run Policy Tests**

```console
$ opa test . -v
```

**Gate on Test Coverage**

```console
$ opa test --coverage --threshold 80 .
```

**Trace a Rule's Evaluation**

```console
$ opa eval -d authz.rego -i input.json --format=pretty --explain=full 'data.authz.allow'
```

#### Build and Run the Server

**Build a Policy Bundle**

```console
$ opa build -b . -o bundle.tar.gz
```

**Run OPA as a Server**

```console
$ opa run --server --addr=127.0.0.1:8181 --config-file=config.yaml
```

#### Gatekeeper on Kubernetes

**Confirm Gatekeeper Pods Are Running**

```console
$ kubectl get pods -n gatekeeper-system
```

**List Constraint Templates**

```console
$ kubectl get constrainttemplates
```

**Read a Constraint's Violations**

```console
$ kubectl get k8srequiredlabels ns-must-have-team-label -o jsonpath='{.status.violations}'
```

### Kubescape

The full [Kubescape manual](/docs/kubescape/) explains each of these.

#### Cluster Scans

**Check the Kubescape Version**

```console
$ kubescape version
```

**Scan the Current Cluster**

```console
$ kubescape scan
```

**Scan Specific Namespaces**

```console
$ kubescape scan --include-namespaces payments,checkout
```

#### Compliance Framework Scans

**List Available Compliance Frameworks**

```console
$ kubescape list frameworks
```

**Scan Against a Compliance Framework**

```console
$ kubescape scan framework nsa
```

**Gate a Framework Scan on Severity**

```console
$ kubescape scan framework cis-v1.12.0 --severity-threshold high
```

#### Manifest, Repository and Image Scans

**Scan a Directory of Manifests**

```console
$ kubescape scan ./manifests/
```

**Scan a Git Repository**

```console
$ kubescape scan https://github.com/<org>/<repo>
```

**Scan a Container Image for Vulnerabilities**

```console
$ kubescape scan image registry.example.test/app:1.4.2
```

**Gate an Image Scan on Severity**

```console
$ kubescape scan image registry.example.test/app:1.4.2 --severity-threshold high
```

#### Cluster Components and Results

**Confirm Kubescape Components Are Running**

```console
$ kubectl get pods -n kubescape
```

**List Configuration Scan Results**

```console
$ kubectl get workloadconfigurationscans -n <namespace>
```

**List Accepted Security Exceptions**

```console
$ kubectl get securityexceptions,clustersecurityexceptions -A
```

**Check What the Operator's Service Account Can Do**

```console
$ kubectl auth can-i delete networkpolicies --as system:serviceaccount:kubescape:operator -A
```

### Pepr

The full [Pepr manual](/docs/pepr/) explains each of these.

#### Build and Deploy

**Build a Pepr Module**

```console
$ npx pepr build --rbac-mode scoped
```

**Deploy a Module to a Lab Cluster**

```console
$ npx pepr deploy --yes
```

**Check a Helm Release Status**

```console
$ helm status owner-policy
```

**List Deployed Module UUIDs**

```console
$ npx pepr uuid
```

#### Admission Webhooks and Troubleshooting

**Confirm Admission Pods Are Ready**

```console
$ kubectl get pods -n pepr-system -l pepr.dev/controller=admission
```

**Stream Admission Decisions**

```console
$ npx pepr monitor
```

**Read Admission Logs**

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=100
```

**Check a Webhook's Failure Policy**

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[*].failurePolicy}{"\n"}'
```

**Check the Webhook Certificate Expiry**

```console
$ kubectl get secret pepr-owner-policy-tls -n pepr-system -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -enddate
```

**Read the Crashed Container's Log**

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy --previous
```

### Compliance

The full [Compliance manual](/docs/compliance/) explains each of these.

#### FIPS, Crypto and Scan Checks

**Check FIPS Mode State**

```console
$ fips-mode-setup --check
```

**Read the FIPS Kernel Flag**

```console
$ cat /proc/sys/crypto/fips_enabled
```

**List Available Compliance Profiles**

```console
$ oscap info --profiles /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml
```

**Check the Active Crypto Policy**

```console
$ update-crypto-policies --show
```

**Count Scan Results by Status**

```console
$ sudo oscap xccdf eval --profile xccdf_org.ssgproject.content_profile_stig /usr/share/xml/scap/ssg/content/ssg-rhel9-ds.xml | grep '^Result' | sort | uniq -c
```

### STIGs in Practice

The full [STIGs in Practice manual](/docs/stigs/) explains each of these.

#### Hardening Checks and Reports

**Check the Server's SSH Ciphers and MACs**

```console
$ sudo sshd -T | grep -i -E '^(ciphers|macs)'
```

**Check an Account's Lockout Failures**

```console
$ sudo faillock --user <username>
```

**Reset an Account's Lockout Failures**

```console
$ sudo faillock --user <username> --reset
```

**Check Audit Storage Settings**

```console
$ sudo grep -E '^(space_left|disk_full_action)' /etc/audit/auditd.conf
```

**Check Which STIG Release a Profile Targets**

```console
$ oscap info --profile xccdf_org.ssgproject.content_profile_stig ssg-ubuntu2404-ds.xml
```

**Generate an HTML Report from Scan Results**

```console
$ oscap xccdf generate report --output report.html arf.xml
```

### Lula

The full [Lula manual](/docs/lula/) explains each of these.

#### OSCAL Workflow and Troubleshooting

**Check the Lula Version**

```console
$ lula version
```

**Lint an OSCAL Component Definition**

```console
$ lula tools lint -f component.yaml
```

**Validate a Component Definition**

```console
$ lula validate -f component.yaml --non-interactive
```

**Evaluate Assessment Results**

```console
$ lula evaluate -f assessment-results.yaml
```

**Compose a Component Definition**

```console
$ lula tools compose -f component.yaml -o component-composed.yaml
```

**Report on a Component Definition**

```console
$ lula report -f component-composed.yaml
```

**Find What Is Using the Web Port**

```console
$ lsof -nP -iTCP:3000 -sTCP:LISTEN
```

### Container Security

The full [Container Security manual](/docs/container_security/) explains each of these.

#### Image Scanning and Vulnerabilities

**List Available Grype Database Archives**

```console
$ grype db list
```

**Check the Grype Database Status**

```console
$ grype db status
```

**Print the User an Image Declares**

```console
$ docker image inspect --format '{{.Config.User}}' registry.example.test/apps/hello@sha256:<digest>
```

**Count Vulnerabilities by Package Type**

```console
$ trivy image --format json registry.example.test/apps/hello@sha256:<digest> | jq -r '.Results[] | "\(.Type) \(.Vulnerabilities | length)"'
```

**Suppress Findings with a VEX Document**

```console
$ trivy image --vex vex.json --show-suppressed registry.example.test/apps/hello@sha256:<digest>
```

### Node and VM Hardening

The full [Node and VM Hardening manual](/docs/node_hardening/) explains each of these.

#### Node Maintenance and Troubleshooting

**Drain a Node for Maintenance**

Warning: Evicts every pod from the node and deletes any data those pods held in emptyDir volumes.

```console
$ kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data --timeout=30m
```

**Show Which Node Holds the Reboot Lock**

```console
$ kubectl -n kured get daemonset kured -o jsonpath='{.metadata.annotations.weave\.works/kured-node-lock}'
```

**Print a Kube-bench Report**

```console
$ kubectl -n kube-bench logs job/kube-bench
```

**List Pending Certificate Signing Requests**

```console
$ kubectl get csr
```

**Approve a Certificate Signing Request**

```console
$ kubectl certificate approve <csr-name>
```

**List Pod Disruption Budgets**

```console
$ kubectl get pdb -A
```

**Read fapolicyd Denials**

```console
$ sudo ausearch -m FANOTIFY -ts recent -i
```

## App Definition and Delivery

### Git

The full [Git manual](/docs/git/) explains each of these.

#### Setup and Configuration

**Check the Git Version**

```console
$ git --version
```

**Set the Git User Name**

```console
$ git config --global user.name "<your name>"
```

**Set the Git User Email**

```console
$ git config --global user.email "<you@example.com>"
```

**Clone a Repository**

```console
$ git clone <url>
```

**Initialize a New Repository**

```console
$ git init
```

#### Status and History

**Show Status with Branch Info**

```console
$ git status -sb
```

**Show Unstaged Changes**

```console
$ git diff
```

**Show Staged Changes**

```console
$ git diff --staged
```

**Show the Commit Graph**

```console
$ git log --oneline --graph --decorate --all
```

**View the Reflog**

```console
$ git reflog
```

#### Staging and Committing

**Stage a File**

```console
$ git add <path>
```

**Stage Changes Interactively**

```console
$ git add -p
```

**Commit with a Message**

```console
$ git commit -m "<message>"
```

**Amend the Last Commit**

```console
$ git commit --amend --no-edit
```

#### Branches and Merging

**Create and Switch to a Branch**

```console
$ git switch -c <branch>
```

**Merge a Branch**

```console
$ git merge <branch>
```

**Delete a Merged Branch**

```console
$ git branch -d <branch>
```

#### Remote Sync

**List Remotes**

```console
$ git remote -v
```

**Push the Current Branch**

```console
$ git push
```

**Push a New Branch and Set Upstream**

```console
$ git push -u origin <branch>
```

**Pull with Rebase**

```console
$ git pull --rebase
```

**Force Push Safely After a Rewrite**

Warning: Overwrites the remote branch's history; use only right after rewriting commits you own.

```console
$ git push --force-with-lease origin <branch>
```

#### Rebase and Cherry Pick

**Rebase Onto Main**

```console
$ git rebase main
```

**Edit Recent Commits Interactively**

```console
$ git rebase -i HEAD~5
```

**Continue a Rebase After Resolving Conflicts**

```console
$ git rebase --continue
```

**Abort a Rebase**

```console
$ git rebase --abort
```

**Cherry Pick a Commit**

```console
$ git cherry-pick <sha>
```

#### Undoing Changes

**Discard Unstaged Changes to a File**

Warning: Discards uncommitted changes to the file.

```console
$ git restore <path>
```

**Unstage a File**

```console
$ git restore --staged <path>
```

**Discard the Last Commit and All Changes**

Warning: Deletes the last commit and all uncommitted changes.

```console
$ git reset --hard HEAD~1
```

**Revert a Commit**

```console
$ git revert <sha>
```

#### Stashing and Tags

**Stash Changes with a Label**

```console
$ git stash push -m "<label>"
```

**List Stashes**

```console
$ git stash list
```

**Pop the Latest Stash**

```console
$ git stash pop
```

**Create an Annotated Tag**

```console
$ git tag -a v1.4.0 -m "<message>"
```

### GitLab

The full [GitLab manual](/docs/gitlab/) explains each of these.

#### Runners

**List Registered Runners**

```console
$ sudo gitlab-runner list
```

**Verify Runner Authentication**

```console
$ sudo gitlab-runner verify
```

**Check the Runner Service Status**

```console
$ sudo gitlab-runner status
```

#### Merge Requests

**List Open Merge Requests**

```console
$ glab mr list
```

**Create a Merge Request**

```console
$ glab mr create --fill
```

**Merge a Merge Request**

```console
$ glab mr merge 123 --squash --remove-source-branch
```

#### Pipelines

**Validate a Pipeline File**

```console
$ glab ci lint
```

**View the Latest Pipeline**

```console
$ glab ci view
```

**Print Pipeline Status**

```console
$ glab ci status
```

**Stream a Job Log**

```console
$ glab ci trace lint
```

**Retry a Failed Job**

```console
$ glab ci retry lint
```

#### Service Status and Backups

**Show GitLab Service Status**

```console
$ sudo gitlab-ctl status
```

**Apply Configuration Changes**

```console
$ sudo gitlab-ctl reconfigure
```

**Create a Backup**

```console
$ sudo gitlab-backup create
```

**Restore from a Backup**

Warning: Overwrites the current GitLab data with the restored backup.

```console
$ sudo gitlab-backup restore BACKUP=<backup-id>
```

### CI/CD Pipelines

The full [CI/CD Pipelines manual](/docs/pipelines/) explains each of these.

#### GitHub Actions Workflows

**List Recent Workflow Runs**

```console
$ gh run list --workflow ci.yml --limit 3
```

**Trigger a Manual Workflow Run**

```console
$ gh workflow run ci.yml --field environment=staging
```

**Show a Run's Jobs and Steps**

```console
$ gh run view <run-id>
```

**Print Logs of Failed Steps**

```console
$ gh run view <run-id> --log-failed
```

**Rerun Failed Jobs**

```console
$ gh run rerun <run-id> --failed
```

#### Tekton Workflows

**List Tekton Pipelines**

```console
$ tkn pipeline list
```

**Stream Logs of the Last Pipeline Run**

```console
$ tkn pipelinerun logs --last -f
```

**Describe a Failed Task Run**

```console
$ tkn taskrun describe <taskrun>
```

### Golden Path to Production

The full [Golden Path to Production manual](/docs/golden_path/) explains each of these.

#### Promotion and Rollout Checks

**Wait for a Rollout to Finish**

```console
$ kubectl rollout status deployment/<app> -n <namespace> --timeout=5m
```

**Wait for an Argo CD App to Sync and Go Healthy**

```console
$ argocd app wait <app> --health --sync --operation --timeout 300
```

**Revert a Promotion Commit**

```console
$ git revert --no-edit <sha>
```

**Compare Environment Overlays**

```console
$ diff <(kustomize build envs/staging) <(kustomize build envs/prod)
```

**Check Which Image Is Running**

```console
$ kubectl get deployment <app> -n <namespace> -o jsonpath='{.spec.template.spec.containers[0].image}'
```

**Find Workflows That Reach a Cluster**

```console
$ grep -rnE 'kubectl (apply|set|rollout)|helm (upgrade|install)|KUBECONFIG' .github/workflows/
```

### Argo CD

The full [Argo CD manual](/docs/argocd/) explains each of these.

#### Install and Login

**Check the CLI Version**

```console
$ argocd version --client
```

**Print the Initial Admin Password**

```console
$ argocd admin initial-password -n argocd
```

**Log In to Argo CD**

```console
$ argocd login localhost:8080 --username admin
```

**List Stored Contexts**

```console
$ argocd context
```

#### Repositories, Clusters and Applications

**List Registered Repositories**

```console
$ argocd repo list
```

**List Registered Clusters**

```console
$ argocd cluster list
```

**List Applications**

```console
$ argocd app list
```

**Get an Application's Status**

```console
$ argocd app get <app>
```

#### Syncing and Diffing

**Show the Diff Between Git and the Cluster**

```console
$ argocd app diff <app>
```

**Preview a Sync Without Applying**

```console
$ argocd app sync <app> --dry-run
```

**Sync an Application**

```console
$ argocd app sync <app>
```

**Sync and Prune Removed Resources**

Warning: Deletes cluster resources that Git no longer defines.

```console
$ argocd app sync <app> --prune
```

#### History, Rollback and Cleanup

**Show Deployment History**

```console
$ argocd app history <app>
```

**Roll Back to a Previous Version**

Warning: Reverts the live deployment to an older revision.

```console
$ argocd app rollback <app> <id>
```

**List an Application's Resources with Health**

```console
$ argocd app resources <app>
```

**Follow Logs from an Application's Pods**

```console
$ argocd app logs <app> --kind Deployment --name <name> --follow
```

**Delete an Application**

Warning: Deletes the application and every resource it manages.

```console
$ argocd app delete <app>
```

**Export Argo CD State as a Backup**

```console
$ argocd admin export -n argocd > argocd-backup.yaml
```

### Flux

The full [Flux manual](/docs/flux/) explains each of these.

#### Install and Health Checks

**Check the Flux CLI Version**

```console
$ flux --version
```

**Check Cluster Prerequisites Before Install**

```console
$ flux check --pre
```

**Run the Flux Health Check**

```console
$ flux check
```

#### Sources, Kustomizations and Helm Releases

**List All Sources**

```console
$ flux get sources all -A
```

**List Kustomizations**

```console
$ flux get kustomizations -A
```

**Show What a Kustomization Manages**

```console
$ flux tree kustomization <kustomization> -n flux-system
```

**List Helm Releases**

```console
$ flux get helmreleases -A
```

**Print Status of Every Flux Resource**

```console
$ flux get all -A
```

**List Objects That Are Not Ready**

```console
$ flux get all -A --status-selector ready=false
```

#### Reconciling and Controlling Sync

**Reconcile a Kustomization Now**

```console
$ flux reconcile kustomization <kustomization>
```

**Refresh a Source**

```console
$ flux reconcile source git <source>
```

**Suspend a Kustomization**

```console
$ flux suspend kustomization <kustomization>
```

**Resume a Kustomization**

```console
$ flux resume kustomization <kustomization>
```

**Preview Changes Before Pushing**

```console
$ flux diff kustomization <kustomization> --path <path>
```

#### Troubleshooting

**Show Events from Flux Objects**

```console
$ flux events -A
```

**Stream Controller Error Logs**

```console
$ flux logs --level=error -A --follow
```

**Trace a Workload to Its Flux Object**

```console
$ flux trace -n <namespace> deployment <name>
```

**Print a Cluster-Wide Flux Report**

```console
$ flux stats -A
```

### Backstage

The full [Backstage manual](/docs/backstage/) explains each of these.

#### Scaffold and Build

**Scaffold a New Backstage App**

```console
$ npx @backstage/create-app@<version>
```

**Start the App Locally**

```console
$ yarn --cwd <app-name> start
```

**Build the Container Image**

```console
$ docker build -t registry.example.test/platform/backstage:<version> .
```

**Bump Backstage Package Versions**

```console
$ yarn backstage-cli versions:bump
```

#### Install and Deploy

**Add the Backstage Helm Repo**

```console
$ helm repo add backstage https://backstage.github.io/charts
```

**Update the Helm Chart Index**

```console
$ helm repo update backstage
```

**Install Backstage with Helm**

```console
$ helm install <release-name> backstage/backstage --version <version> --namespace backstage --create-namespace -f values.yaml
```

**Start the Stack with Compose**

```console
$ docker compose up -d
```

**Apply a Manifest**

```console
$ kubectl apply -f <file>
```

#### Operate and Troubleshoot

**List Backstage Pods**

```console
$ kubectl get pods -n backstage
```

**Wait for the Deployment to Roll Out**

```console
$ kubectl rollout status -n backstage deploy/backstage
```

**Port Forward to the Backend**

```console
$ kubectl port-forward -n backstage svc/<release-name> 7007:7007
```

**Check Backend Readiness**

```console
$ curl -sf http://127.0.0.1:7007/.backstage/health/v1/readiness
```

**Check Compose Container Health**

```console
$ docker compose ps
```

**Describe a Failing Pod**

```console
$ kubectl describe pod -n backstage -l app=backstage
```

**Read the Backend Log**

```console
$ kubectl logs -n backstage deploy/backstage
```

### Knative

The full [Knative manual](/docs/knative/) explains each of these.

#### Install and Upgrade the Operator

**Add the Knative Operator Helm Repo**

```console
$ helm repo add knative-operator https://knative.github.io/operator
```

**Update the Helm Chart Index**

```console
$ helm repo update
```

**Install the Knative Operator**

```console
$ helm install knative-operator --create-namespace --namespace knative-operator knative-operator/knative-operator --version <version>
```

**Check the Operator Pod Is Running**

```console
$ kubectl get pods -n knative-operator
```

**Upgrade Serving to a New Version**

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v<serving-version>/serving-core.yaml
```

#### Serving and Eventing Status

**Check Serving Install Status**

```console
$ kubectl get knativeserving knative-serving -n knative-serving -o jsonpath='{.status.conditions}'
```

**List Serving Component Pods**

```console
$ kubectl get pods -n knative-serving
```

**List Eventing Component Pods**

```console
$ kubectl get pods -n knative-eventing
```

#### Services, Revisions, Triggers and Logs

**Get a Service's URL**

```console
$ kubectl get ksvc <service> -n <namespace> -o jsonpath='{.status.url}'
```

**List a Service's Revisions**

```console
$ kubectl get revisions -n <namespace> -l serving.knative.dev/service=<service>
```

**Check a Broker Is Ready**

```console
$ kubectl get broker default -n <namespace>
```

**Check a Trigger Is Ready**

```console
$ kubectl get trigger -n <namespace>
```

**Wait for a Service to Become Ready**

```console
$ kubectl wait -n <namespace> --for=condition=Ready ksvc/<service> --timeout=120s
```

**Read a Service's Container Log**

```console
$ kubectl logs -n <namespace> -l serving.knative.dev/service=<service> -c user-container --tail=20
```

**Describe a Revision**

```console
$ kubectl describe revision -n <namespace> -l serving.knative.dev/service=<service>
```

### Dapr

The full [Dapr manual](/docs/dapr/) explains each of these.

#### Install the Control Plane

**Install the Dapr CLI**

```console
$ brew install dapr/tap/dapr-cli
```

**Add the Dapr Helm Repo**

```console
$ helm repo add dapr https://dapr.github.io/helm-charts/
```

**Update the Helm Chart Index**

```console
$ helm repo update
```

**Install the Dapr Control Plane**

```console
$ helm upgrade --install dapr dapr/dapr --version <version> --namespace dapr-system --create-namespace -f values.yaml --wait
```

**Check the Control Plane Is Running**

```console
$ kubectl get deployments,statefulsets -n dapr-system
```

**Check Control Plane Health**

```console
$ dapr status -k
```

#### Sidecar and Building Blocks

**Check the Sidecar Was Injected**

```console
$ kubectl get pod -n <namespace> -l app=<app-label> -o jsonpath='{.items[0].spec.containers[*].name}'
```

**Port Forward to the Sidecar**

```console
$ kubectl port-forward -n <namespace> deploy/<deployment-name> 3500:3500
```

**Check the Sidecar Health Endpoint**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3500/v1.0/healthz
```

**Save a State Value**

```console
$ curl -X POST -H "Content-Type: application/json" -d '[{"key":"<key>","value":{"status":"placed"}}]' http://localhost:3500/v1.0/state/<statestore>
```

**Read a State Value**

```console
$ curl http://localhost:3500/v1.0/state/<statestore>/<key>
```

**Publish an Event**

```console
$ curl -X POST -H "Content-Type: application/json" -d '{"orderId":"<id>"}' http://localhost:3500/v1.0/publish/<pubsub>/<topic>
```

**List Loaded Components**

```console
$ curl -s http://localhost:3500/v1.0/metadata | jq '.components'
```

#### Troubleshooting

**Read the Crashed Sidecar's Log**

```console
$ kubectl logs -n <namespace> <pod> -c daprd --previous --tail=50
```

**Describe a Crashing Pod**

```console
$ kubectl describe pod -n <namespace> <pod>
```

### Carvel

The full [Carvel manual](/docs/carvel/) explains each of these.

#### Install and Verify

**Verify a Signed Checksum List**

```console
$ cosign verify-blob checksums.txt --certificate checksums.txt.pem --signature checksums.txt.sig --certificate-identity-regexp='^https://github.com/carvel-dev/' --certificate-oidc-issuer=https://token.actions.githubusercontent.com
```

**Check a Download Against the List**

```console
$ sha256sum -c checksums.txt --ignore-missing
```

#### Templates and Values

**Render a Template Directory**

```console
$ ytt -f config/
```

**Render With a Values File**

```console
$ ytt -f config/ --data-values-file <file>
```

**Show the Final Data Values**

```console
$ ytt -f config/ --data-values-inspect
```

**Show the Accepted Inputs**

```console
$ ytt -f config/ --data-values-schema-inspect
```

#### Images and Bundles

**Pin Image Tags to Digests**

```console
$ ytt -f config/ | kbld -f -
```

**Write an Images Lock**

```console
$ ytt -f config/ | kbld -f - --imgpkg-lock-output <file>
```

**Push a Bundle**

```console
$ imgpkg push -b <registry>/<bundle>:<tag> -f .
```

**List What a Bundle References**

```console
$ imgpkg describe -b <registry>/<bundle>:<tag>
```

**Write a Bundle to a Tar File**

```console
$ imgpkg copy -b <registry>/<bundle>:<tag> --to-tar <file>
```

**Load a Tar File Into a Registry**

```console
$ imgpkg copy --tar <file> --to-repo <registry>/<bundle>
```

**Pull a Bundle**

```console
$ imgpkg pull -b <registry>/<bundle>:<tag> -o <directory>
```

#### Vendored Files

**Fetch Declared Files**

```console
$ vendir sync
```

**Fetch Exactly What Was Locked**

```console
$ vendir sync --locked
```

#### Deploy and Inspect

**Preview a Deploy**

```console
$ ytt -f config/ | kapp deploy -a <app> -n <namespace> -f - --diff-changes --diff-run
```

**Deploy an Application**

```console
$ ytt -f config/ | kapp deploy -a <app> -n <namespace> -f - -y
```

**List Applications**

```console
$ kapp ls -n <namespace>
```

**Show an Application's Objects**

```console
$ kapp inspect -a <app> -n <namespace> --tree
```

**Follow Application Logs**

```console
$ kapp logs -a <app> -n <namespace> -f
```

**List Past Deployments**

```console
$ kapp app-change ls -a <app> -n <namespace>
```

**Delete an Application**

Warning: Deletes every object the application owns, including volume claims in your files.

```console
$ kapp delete -a <app> -n <namespace>
```

#### In-Cluster Apps and Packages

**Install the Controller**

```console
$ kapp deploy -a kc -f https://github.com/carvel-dev/kapp-controller/releases/download/<version>/release.yml
```

**Watch an App Reconcile**

```console
$ kctrl app status -a <app> -n <namespace>
```

**Reconcile an App Now**

```console
$ kctrl app kick -a <app> -n <namespace>
```

**Pause an App**

```console
$ kctrl app pause -a <app> -n <namespace>
```

**List Available Packages**

```console
$ kctrl package available list -n <namespace>
```

**Install a Package**

```console
$ kctrl package install -i <name> -p <package> --version <version> -n <namespace> --values-file <file> --service-account-name <serviceaccount>
```

**List Installed Packages**

```console
$ kctrl package installed list -n <namespace>
```

**Uninstall a Package**

Warning: Removes the package and everything it deployed.

```console
$ kctrl package installed delete -i <name> -n <namespace>
```

#### Troubleshooting

**Read an App's Error**

```console
$ kubectl get app <name> -n <namespace> -o jsonpath='{.status.usefulErrorMessage}'
```

**Check a Service Account's Permission**

```console
$ kubectl auth can-i update configmaps --as=system:serviceaccount:<namespace>:<serviceaccount> -n <namespace>
```

## Cloud Providers

### AWS

The full [AWS manual](/docs/aws/) explains each of these.

#### Install, Configure and Authenticate

**Check the CLI Version**

```console
$ aws --version
```

**Configure SSO Sign-in**

```console
$ aws configure sso
```

**Sign In with SSO**

```console
$ aws sso login --profile <profile>
```

**Check the Active Identity**

```console
$ aws sts get-caller-identity
```

**Show Where the CLI Gets Its Credentials**

```console
$ aws configure list
```

#### Compute and Logs

**Connect to an Instance via Session Manager**

```console
$ aws ssm start-session --target <instance-id>
```

**Write EKS Credentials to kubeconfig**

```console
$ aws eks update-kubeconfig --name <cluster-name> --region <region>
```

**List EC2 Instances**

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

**Follow a Log Group Live**

```console
$ aws logs tail <log-group> --follow
```

#### IAM Roles

**Assume a Role for Temporary Credentials**

```console
$ aws sts assume-role --role-arn arn:aws:iam::<account-id>:role/<role-name> --role-session-name <your-name>
```

**Create an IAM Role**

```console
$ aws iam create-role --role-name <role-name> --assume-role-policy-document file://trust.json
```

**Attach a Policy to a Role**

```console
$ aws iam attach-role-policy --role-name <role-name> --policy-arn <policy-arn>
```

#### Policy and Access Analysis

**Decode an Access Denied Message**

```console
$ aws sts decode-authorization-message --encoded-message <encoded-message> --query DecodedMessage --output text
```

**Simulate Whether a Policy Allows an Action**

```console
$ aws iam simulate-principal-policy --policy-source-arn <role-arn> --action-names ec2:RunInstances
```

**Read a Bucket Policy**

```console
$ aws s3api get-bucket-policy --bucket <bucket>
```

**Check Block Public Access Settings**

```console
$ aws s3api get-public-access-block --bucket <bucket>
```

**Read a Security Group's Inbound Rules**

```console
$ aws ec2 describe-security-groups --group-ids <security-group-id> --query 'SecurityGroups[].IpPermissions'
```

#### Cost Management

**Check Total Monthly Cost**

```console
$ aws ce get-cost-and-usage --time-period Start=<start-date>,End=<end-date> --granularity MONTHLY --metrics UnblendedCost
```

**Break Down Daily Cost by Service**

```console
$ aws ce get-cost-and-usage --time-period Start=<start-date>,End=<end-date> --granularity DAILY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE
```

#### Logs, Quotas and CloudFormation

**Find Log Groups with No Retention Set**

```console
$ aws logs describe-log-groups --query 'logGroups[?!retentionInDays].logGroupName' --output text
```

**Set a Log Group Retention Period**

Warning: Deletes CloudWatch Logs events older than the new retention period.

```console
$ aws logs put-retention-policy --log-group-name <log-group> --retention-in-days 30
```

**Check a Service Quota's Value**

```console
$ aws service-quotas get-service-quota --service-code ec2 --quota-code L-1216C47A
```

**Find Who Terminated an EC2 Instance**

```console
$ aws cloudtrail lookup-events --lookup-attributes AttributeKey=EventName,AttributeValue=TerminateInstances --max-results 20
```

**Read Recent CloudFormation Stack Events**

```console
$ aws cloudformation describe-stack-events --stack-name <stack> --max-items 20
```

**Continue a Stuck Stack Rollback**

Warning: Marks the skipped resource as rolled back without reverting it, which can leave the stack out of sync with real infrastructure.

```console
$ aws cloudformation continue-update-rollback --stack-name <stack> --resources-to-skip <logical-resource-id>
```

### AWS CLI

The full [AWS CLI manual](/docs/aws_cli/) explains each of these.

#### Install and Update

**Download the Linux Package**

```console
$ curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
```

**Verify the Package Signature**

```console
$ gpg --verify awscliv2.sig awscliv2.zip
```

**Install on Linux**

```console
$ sudo ./aws/install
```

**Show the Version**

```console
$ aws --version
```

**Update an Official Install**

```console
$ aws update
```

**Run a Pinned Container Image**

```console
$ docker run --rm public.ecr.aws/aws-cli/aws-cli:2.44.2 --version
```

#### Sign In and Out

**Create an Identity Center Profile**

```console
$ aws configure sso
```

**Sign In With Identity Center**

```console
$ aws sso login --profile dev
```

**Sign In From a Remote Shell**

```console
$ aws sso login --profile dev --use-device-code
```

**Sign In With Console Credentials**

```console
$ aws login --profile console-dev
```

**Export Credentials for Another Tool**

```console
$ aws configure export-credentials --profile dev --format env
```

**Sign Out of Identity Center**

```console
$ aws sso logout
```

**Sign Out of Console Sessions**

```console
$ aws logout --all
```

#### Check Identity and Settings

**Show Who You Are**

```console
$ aws sts get-caller-identity
```

**Print the Account Number**

```console
$ aws sts get-caller-identity --query Account --output text
```

**Show Where Settings Come From**

```console
$ aws configure list
```

**List Profiles**

```console
$ aws configure list-profiles
```

**Set a Profile Region**

```console
$ aws configure set region eu-west-1 --profile dev
```

#### Find Commands and Shape Output

**Read Help for One Operation**

```console
$ aws ec2 describe-instances help
```

**List Help Topics**

```console
$ aws help topics
```

**Filter at AWS**

```console
$ aws ec2 describe-instances --filters Name=tag:env,Values=dev Name=instance-state-name,Values=running
```

**Pick Fields Into a Table**

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

**List Running Instance IDs**

```console
$ aws ec2 describe-instances --query "Reservations[].Instances[?State.Name=='running'][].InstanceId" --output text
```

**Find Your Newest Image**

```console
$ aws ec2 describe-images --owners self --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text
```

#### Script and Wait

**Wait for an Instance to Run**

```console
$ aws ec2 wait instance-running --instance-ids i-0123456789abcdef0
```

**Generate an Input Template**

```console
$ aws ec2 run-instances --generate-cli-skeleton yaml-input > run.yaml
```

**Run From an Input File**

```console
$ aws ec2 run-instances --cli-input-yaml file://run.yaml
```

**Check Permission Without Acting**

```console
$ aws ec2 terminate-instances --instance-ids i-0123456789abcdef0 --dry-run
```

**Print Errors as JSON**

```console
$ aws s3api head-object --bucket amzn-s3-demo-bucket --key missing.txt --cli-error-format json
```

**Write a Debug Log**

```console
$ aws s3 ls --debug 2> debug.txt
```

#### Everyday Tasks

**Preview a Sync to S3**

```console
$ aws s3 sync ./site s3://amzn-s3-demo-bucket/site --dryrun
```

**Create a Download Link**

```console
$ aws s3 presign s3://amzn-s3-demo-bucket/reports/report.csv --expires-in 3600
```

**Follow a Log Group**

```console
$ aws logs tail /aws/lambda/<function-name> --since 1h --follow --format short
```

**Read a Secret**

```console
$ aws secretsmanager get-secret-value --secret-id prod/db --query SecretString --output text
```

**Add an EKS Cluster to kubeconfig**

```console
$ aws eks update-kubeconfig --name <cluster-name> --region eu-west-1 --alias dev-cluster
```

**Log Docker In to ECR**

```console
$ aws ecr get-login-password --region eu-west-1 | docker login --username AWS --password-stdin 111122223333.dkr.ecr.eu-west-1.amazonaws.com
```

**Open a Shell on an Instance**

```console
$ aws ssm start-session --target i-0123456789abcdef0
```

### Google Cloud

The full [Google Cloud manual](/docs/gcp/) explains each of these.

#### Install, Sign In and Configure

**Check the gcloud Version**

```console
$ gcloud version
```

**Sign In to gcloud**

```console
$ gcloud auth login
```

**Create Application Default Credentials**

```console
$ gcloud auth application-default login
```

**Set the Active Project**

```console
$ gcloud config set project <project-id>
```

**Show the Active Config**

```console
$ gcloud config list
```

#### Compute and GKE

**List Compute Instances**

```console
$ gcloud compute instances list
```

**SSH into a VM**

```console
$ gcloud compute ssh <instance> --zone=<zone>
```

**SSH into a VM through IAP**

```console
$ gcloud compute ssh <instance> --zone=<zone> --tunnel-through-iap
```

**Install the GKE Auth Plugin**

```console
$ gcloud components install gke-gcloud-auth-plugin
```

**Get Credentials for a GKE Cluster**

```console
$ gcloud container clusters get-credentials <cluster> --location=<location>
```

#### Storage, Registry, IAM and APIs

**Authenticate Docker to Artifact Registry**

```console
$ gcloud auth configure-docker <region>-docker.pkg.dev
```

**List Objects in a Bucket**

```console
$ gcloud storage ls gs://<bucket>
```

**Copy a File to a Bucket**

```console
$ gcloud storage cp <file> gs://<bucket>/
```

**Grant an IAM Role**

```console
$ gcloud projects add-iam-policy-binding <project-id> --member="user:<email>" --role="roles/<role>"
```

**Enable an API**

```console
$ gcloud services enable compute.googleapis.com
```

### Google Cloud CLI

The full [Google Cloud CLI manual](/docs/gcloud_cli/) explains each of these.

#### Install and Update

**Show Version and Components**

```console
$ gcloud version
```

**Move to an Exact Version**

```console
$ gcloud components update --version 596.0.0
```

**Stop Update Checks Machine-Wide**

```console
$ gcloud config set component_manager/disable_update_check true --installation
```

**Add Beta Commands and the GKE Plugin**

```console
$ gcloud components install beta gke-gcloud-auth-plugin
```

**Pin the APT Package**

```console
$ sudo apt-get update && sudo apt-get install google-cloud-cli=596.0.0-0
```

#### Sign In and Credentials

**Sign In the CLI**

```console
$ gcloud auth login
```

**Sign In Without a Local Browser**

```console
$ gcloud auth login --no-browser
```

**Sign In Code and Terraform (ADC)**

```console
$ gcloud auth application-default login
```

**Test ADC**

```console
$ gcloud auth application-default print-access-token
```

**Sign In From a Credential File**

```console
$ gcloud auth login --cred-file=gcp-credentials.json
```

**Revoke Every Stored Account**

Warning: Signs out every stored account on this machine.

```console
$ gcloud auth revoke --all
```

**Revoke and Delete ADC**

Warning: Local code and Terraform lose their sign-in.

```console
$ gcloud auth application-default revoke
```

#### Impersonation and CI

**Impersonate for One Command**

```console
$ gcloud storage buckets list --impersonate-service-account=deployer@example-project.iam.gserviceaccount.com
```

**Impersonate by Default**

```console
$ gcloud config set auth/impersonate_service_account deployer@example-project.iam.gserviceaccount.com
```

**Write an Impersonated ADC File**

```console
$ gcloud auth application-default login --impersonate-service-account deployer@example-project.iam.gserviceaccount.com
```

**Create a Federation Credential File**

```console
$ gcloud iam workload-identity-pools create-cred-config projects/123456789/locations/global/workloadIdentityPools/ci-pool/providers/ci-provider --credential-source-file=/run/ci/oidc-token --output-file=gcp-credentials.json
```

#### Configurations and Projects

**Create a Configuration**

```console
$ gcloud config configurations create prod
```

**List Configurations**

```console
$ gcloud config configurations list
```

**Show Effective Settings**

```console
$ gcloud config list
```

**Pick a Configuration for This Shell**

```console
$ export CLOUDSDK_ACTIVE_CONFIG_NAME=dev
```

**Set the Quota Project**

```console
$ gcloud config set billing/quota_project example-project
```

**Set the ADC Quota Project**

```console
$ gcloud auth application-default set-quota-project example-project
```

**List Set CLOUDSDK Variables by Name**

```console
$ env | grep -o '^CLOUDSDK_[A-Z_]*'
```

#### Help and Output

**Search All Help Offline**

```console
$ gcloud help -- iap tunnel
```

**Read Filter Syntax**

```console
$ gcloud topic filters
```

**Find a Resource's Field Names**

```console
$ gcloud compute instances list --limit=1 --format=json
```

**Table With Short Zone Names**

```console
$ gcloud compute instances list --format="table(name, zone.basename(), status)"
```

**List Unattached Disks**

```console
$ gcloud compute disks list --filter="-users:*" --format="table(name, zone.basename(), sizeGb)"
```

**List Project Owners**

```console
$ gcloud projects get-iam-policy example-project --flatten="bindings[].members" --filter="bindings.role=roles/owner" --format="value(bindings.members)"
```

#### Scripting

**Turn Off Prompts for a Job**

```console
$ export CLOUDSDK_CORE_DISABLE_PROMPTS=1
```

**Enable APIs Without Waiting**

```console
$ gcloud services enable container.googleapis.com artifactregistry.googleapis.com --async
```

**Wait for a Service Operation**

```console
$ gcloud services operations wait operations/<operation-id>
```

**Create a VM From a Flags File**

```console
$ gcloud compute instances create example-vm --flags-file=vm-flags.yaml
```

**Show HTTP Traffic**

```console
$ gcloud projects describe example-project --log-http
```

#### Everyday Tasks

**SSH Through IAP**

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap
```

**Forward a Port Through IAP**

```console
$ gcloud compute start-iap-tunnel example-vm 5432 --local-host-port=localhost:5432 --zone=europe-west4-a
```

**Copy a File to a Bucket**

```console
$ gcloud storage cp report.csv gs://example-bucket/reports/
```

**Preview a Sync**

```console
$ gcloud storage rsync ./site gs://example-bucket/site --recursive --dry-run
```

**Get GKE Credentials**

```console
$ gcloud container clusters get-credentials example-cluster --location=europe-west4 --project=example-project
```

**Set Up the Docker Helper**

```console
$ gcloud auth configure-docker europe-west4-docker.pkg.dev
```

### Azure

The full [Azure manual](/docs/azure/) explains each of these.

#### Install, Sign In and Configure

**Check the Azure CLI Version**

```console
$ az version
```

**Sign In to Azure**

```console
$ az login
```

**Sign In with a Device Code**

```console
$ az login --use-device-code
```

**List Available Subscriptions**

```console
$ az account list --output table
```

**Set the Active Subscription**

```console
$ az account set --subscription <subscription-id>
```

**Show the Current Account and Subscription**

```console
$ az account show
```

#### Resource Groups and VMs

**List Resource Groups**

```console
$ az group list --output table
```

**List VMs with Power State and IP**

```console
$ az vm list -d --output table
```

**Get a VM's Resource ID**

```console
$ az vm show --resource-group <resource-group> --name <vm-name> --query id --output tsv
```

**Deallocate a VM**

```console
$ az vm deallocate --resource-group <resource-group> --name <vm-name>
```

#### Access and Troubleshooting

**List Role Assignments for a Principal**

```console
$ az role assignment list --assignee <principal-id> --scope <resource-id> --include-inherited --output table
```

**Remove a Resource Lock**

```console
$ az lock delete --name <lock-name> --resource-group <resource-group>
```

**Check if AKS Can Pull from a Container Registry**

```console
$ az aks check-acr --name <cluster-name> --resource-group <resource-group> --acr <registry-name>.azurecr.io
```

### Azure CLI

The full [Azure CLI manual](/docs/azure_cli/) explains each of these.

#### Install and Pin

**Pin a Version on apt**

```console
$ sudo apt-get install azure-cli=2.94.1-1~noble
```

**Hold the Package**

```console
$ sudo apt-mark hold azure-cli
```

**Install on macOS**

```console
$ brew install --cask azure-cli
```

**Pin a Version on Windows**

```console
$ winget install --exact --id Microsoft.AzureCLI --version 2.94.1
```

**Show CLI and Extension Versions**

```console
$ az version
```

**Install an Extension From a File**

```console
$ az extension add --source ./<extension-name>-<version>-py3-none-any.whl --yes
```

#### Sign In and Out

**Sign In as a Person**

```console
$ az login
```

**Sign In Without a Browser**

```console
$ az login --use-device-code
```

**Sign In to One Tenant**

```console
$ az login --tenant <tenant-id>
```

**Sign In as a Managed Identity**

```console
$ az login --identity
```

**Sign In From CI With OIDC**

```console
$ az login --service-principal --username <client-id> --tenant <tenant-id> --federated-token "$ID_TOKEN"
```

**Sign In With a Certificate**

```console
$ az login --service-principal --username <client-id> --certificate ./sp.pem --tenant <tenant-id>
```

**Sign Out**

```console
$ az logout
```

#### Tenants and Subscriptions

**Show the Active Context**

```console
$ az account show --query "{subscription:name, id:id, tenant:tenantId, identity:user.name}" --output table
```

**Set the Active Subscription**

```console
$ az account set --subscription <subscription-id>
```

**Aim One Command**

```console
$ az group list --subscription <subscription-id> --output table
```

**Refresh the Subscription List**

```console
$ az account list --refresh --output table
```

**Separate a Context**

```console
$ export AZURE_CONFIG_DIR="$HOME/.azure-prod"
```

#### Configuration and Help

**Show All Settings**

```console
$ az config get
```

**Set a Folder Default**

```console
$ az config set defaults.group=rg-web --local
```

**Stop Runtime Extension Installs**

```console
$ az config set extension.use_dynamic_install=no
```

**Turn Off Telemetry**

```console
$ az config set core.collect_telemetry=false
```

**Help on a Command**

```console
$ az vm create --help
```

**Search for a Command**

```console
$ az find "storage account network rules"
```

#### Output and Scripting

**One Bare Value**

```console
$ az group show --name rg-web --query location --output tsv
```

**Filter and Rename Fields**

```console
$ az vm list --resource-group rg-web --show-details --query "[?powerState=='VM running'].{Name:name, Size:hardwareProfile.vmSize}" --output table
```

**Act on Many IDs**

```console
$ az vm list --resource-group rg-web --show-details --query "[?powerState=='VM deallocated'].id" --output tsv | az vm start --ids @-
```

**Wait for Creation**

```console
$ az vm wait --resource-group rg-web --name vm-web-01 --created --timeout 1200
```

**Preview a Deployment**

```console
$ az deployment group what-if --resource-group rg-web --template-file main.bicep
```

**Lock a Resource Group**

```console
$ az lock create --name keep-rg-data --lock-type CanNotDelete --resource-group rg-data --notes "Holds production data"
```

#### Everyday Jobs and Raw APIs

**Read a Secret Into a Variable**

```console
$ db_password="$(az keyvault secret show --vault-name <vault> --name db-password --query value --output tsv)"
```

**Upload a Folder to Blob Storage**

```console
$ az storage blob upload-batch --account-name <account> --destination <container> --source ./site --auth-mode login
```

**Get AKS Credentials**

```console
$ az aks get-credentials --resource-group rg-k8s --name aks-prod --file ~/.kube/aks-prod
```

**Sign In to a Registry**

```console
$ az acr login --name <registry>
```

**Call Resource Manager Directly**

```console
$ az rest --method get --url "/subscriptions/{subscriptionId}/resourcegroups?api-version=2021-04-01" --query "value[].name"
```

**Switch to Azure Government**

```console
$ az cloud set --name AzureUSGovernment
```

## Data and Storage

### Databases

The full [Databases manual](/docs/databases/) explains each of these.

#### Connection and Config Checks

**Check the PostgreSQL Server Version**

```console
$ psql -c "SHOW server_version;"
```

**Check the Current Connection**

```console
$ psql "host=<host> dbname=<db> user=<user>" -c '\conninfo'
```

**Check if the Server Accepts Connections**

```console
$ pg_isready -h <host> -p 5432
```

**Check What Addresses the Server Listens on**

```console
$ psql -c "SHOW listen_addresses;"
```

**Show the Connection Limit**

```console
$ psql -c "SHOW max_connections;"
```

**Reload the Configuration**

```console
$ psql -c "SELECT pg_reload_conf();"
```

#### Session and Query Inspection

**Count Connections by Database and State**

```console
$ psql -c "SELECT datname, state, count(*) FROM pg_stat_activity GROUP BY datname, state ORDER BY count(*) DESC;"
```

**Find the Longest-idle Connections**

```console
$ psql -c "SELECT pid, usename, datname, state, now() - state_change AS idle_for FROM pg_stat_activity WHERE state = 'idle' ORDER BY idle_for DESC LIMIT 20;"
```

**List Locks and Waiters**

```console
$ psql -c "SELECT pid, locktype, relation::regclass, mode, granted FROM pg_locks ORDER BY relation;"
```

**Find Idle-in-transaction Sessions**

```console
$ psql -c "SELECT pid, usename, now() - xact_start AS xact_age, query FROM pg_stat_activity WHERE state = 'idle in transaction' ORDER BY xact_age DESC;"
```

**List the Slowest Queries**

```console
$ psql -c "SELECT query, calls, total_exec_time, mean_exec_time FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 10;"
```

#### Session Control

**Cancel a Running Query**

```console
$ psql -c "SELECT pg_cancel_backend(<pid>);"
```

**Terminate a Session**

Warning: Forcibly closes the connection and rolls back any uncommitted transaction on that backend.

```console
$ psql -c "SELECT pg_terminate_backend(<pid>);"
```

#### Replication and Database Health

**Check Replication Lag**

```console
$ psql -c "SELECT application_name, state, write_lag, flush_lag, replay_lag FROM pg_stat_replication;"
```

**Check Replication Slots and Retained WAL**

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained_wal FROM pg_replication_slots;"
```

**Check Database Age against Wraparound**

```console
$ psql -c "SELECT datname, age(datfrozenxid) FROM pg_database ORDER BY age(datfrozenxid) DESC;"
```

#### Backup and Restore

**Take a Compressed Logical Backup**

```console
$ pg_dump -Fc -d <db> -f backup.dump
```

**Restore a Dump into an Existing Database**

Warning: Drops and recreates every object the dump contains in the target database.

```console
$ pg_restore -d <db> --clean --if-exists backup.dump
```

**Take a Full pgBackRest Backup**

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --type=full backup
```

**Show Backups and Archived WAL**

```console
$ sudo -u postgres pgbackrest info
```

**Restore the Latest pgBackRest Backup**

Warning: Overwrites the current data directory with the restored backup.

```console
$ sudo -u postgres pgbackrest --stanza=<stanza> --delta restore
```

**Back Up a SQLite Database**

```console
$ sqlite3 /var/lib/app/app.db ".backup '/backups/app.db'"
```

**Check a SQLite Database's Integrity**

```console
$ sqlite3 /backups/app.db "PRAGMA integrity_check;"
```

### Object Storage

The full [Object Storage manual](/docs/object_storage/) explains each of these.

#### Connect and Configure

**Show the Current AWS Identity**

```console
$ aws sts get-caller-identity
```

**Check the Configured Region**

```console
$ aws configure get region
```

**Register an Endpoint Alias**

```console
$ mc alias set <alias> https://s3.example.test <access-key> <secret-key>
```

**List Buckets at an Alias**

```console
$ mc ls <alias>
```

#### Buckets and Objects

**Create a Bucket**

```console
$ aws s3 mb s3://<bucket> --endpoint-url https://s3.example.test
```

**Upload a File to a Bucket**

```console
$ aws s3 cp <file> s3://<bucket>/<name>/ --endpoint-url https://s3.example.test
```

**List Objects with Sizes and a Total**

```console
$ aws s3 ls s3://<bucket>/<name>/ --human-readable --summarize --endpoint-url https://s3.example.test
```

**Remove an Object**

Warning: Deletes the object; in a bucket without versioning the data is gone for good.

```console
$ aws s3 rm s3://<bucket>/<name>/<file> --endpoint-url https://s3.example.test
```

**Check an Object's Size and Checksum**

```console
$ aws s3api head-object --bucket <bucket> --key <name> --checksum-mode ENABLED --endpoint-url https://s3.example.test
```

**List Objects with the Paginated API**

```console
$ aws s3api list-objects-v2 --bucket <bucket> --prefix <name> --max-items 100 --endpoint-url https://s3.example.test
```

#### Policies, Versioning and Sharing

**Set a Bucket Policy**

```console
$ aws s3api put-bucket-policy --bucket <bucket> --policy file://<file> --endpoint-url https://s3.example.test
```

**Read a Bucket's Policy**

```console
$ aws s3api get-bucket-policy --bucket <bucket> --endpoint-url https://s3.example.test
```

**Turn on Bucket Versioning**

```console
$ aws s3api put-bucket-versioning --bucket <bucket> --versioning-configuration Status=Enabled --endpoint-url https://s3.example.test
```

**List Object Versions and Delete Markers**

```console
$ aws s3api list-object-versions --bucket <bucket> --prefix <name> --endpoint-url https://s3.example.test
```

**Create a Presigned Download URL**

```console
$ aws s3 presign s3://<bucket>/<name> --expires-in 3600 --endpoint-url https://s3.example.test
```

### Backup and Recovery

The full [Backup and Recovery manual](/docs/backup_recovery/) explains each of these.

#### Restic Backups

**Check the restic Version**

```console
$ restic version
```

**Initialize a restic Repository**

```console
$ restic init
```

**Back Up a Set of Directories**

```console
$ restic backup /etc /home /var/lib/app
```

**List Snapshots**

```console
$ restic snapshots
```

**Compare Two Snapshots**

```console
$ restic diff <snapshot-id-1> <snapshot-id-2>
```

**Restore the Latest Snapshot**

```console
$ restic restore latest --target <path>
```

#### Restic Maintenance

**Check Repository Integrity**

```console
$ restic check
```

**Apply a Retention Policy and Prune**

Warning: Permanently deletes snapshots and data outside the retention policy.

```console
$ restic forget --keep-daily 14 --keep-weekly 8 --keep-monthly 6 --prune
```

**Remove Stale Repository Locks**

```console
$ restic unlock
```

**List Repository Locks**

```console
$ restic list locks
```

#### Database and Volume Snapshots

**Take a Compressed Logical Backup**

```console
$ pg_dump -Fc -d <db> -f <file>
```

**Restore a Dump into an Existing Database**

Warning: Drops and recreates every object the dump contains in the target database.

```console
$ pg_restore -d <db> --clean --if-exists <file>
```

**Create a ZFS Snapshot**

```console
$ sudo zfs snapshot <dataset>@<snapshot>
```

**List LVM Logical Volumes**

```console
$ sudo lvs
```

### Moving Data

The full [Moving Data manual](/docs/moving_data/) explains each of these.

#### Check Versions and Connectivity

**Check the rsync Version**

```console
$ rsync --version
```

**Check the OpenSSH Version**

```console
$ ssh -V
```

**Check if a Remote Host Still Answers**

```console
$ ssh -o ConnectTimeout=5 user@dst.example.org echo ok
```

**Check Free Disk Space**

```console
$ df -h /srv/data
```

#### Rsync Transfers

**Copy a Directory Tree over SSH**

```console
$ rsync -avP src/ user@dst.example.org:/srv/data/
```

**Preview a Transfer with a Dry Run**

```console
$ rsync -avni src/ user@dst.example.org:/srv/data/
```

**Copy Using a Non-default SSH Port or Key**

```console
$ rsync -avP -e "ssh -p 2222 -i ~/.ssh/<key>" src/ user@dst.example.org:/srv/data/
```

**Mirror the Source and Delete Extra Files**

Warning: Deletes files at the destination that do not exist in the source.

```console
$ rsync -avP --delete src/ user@dst.example.org:/srv/data/
```

#### Rsync Performance Options

**Force a Full Checksum Comparison**

```console
$ rsync -avP --checksum src/ user@dst.example.org:/srv/data/
```

**Compress Data on a Slow Link**

```console
$ rsync -avP -z src/ user@dst.example.org:/srv/data/
```

**Limit Bandwidth during a Transfer**

```console
$ rsync -avP --bwlimit=2000 src/ user@dst.example.org:/srv/data/
```

**Set a Transfer Timeout**

```console
$ rsync -avP --timeout=60 src/ user@dst.example.org:/srv/data/
```

#### SCP and SFTP

**Copy a File Preserving Timestamps and Permissions**

```console
$ scp -p <file> user@dst.example.org:/srv/data/
```

**Copy a Directory Recursively**

```console
$ scp -r src/ user@dst.example.org:/srv/data/
```

**Open an Interactive SFTP Session**

```console
$ sftp user@dst.example.org
```

#### Rclone Remotes

**Configure an rclone Remote**

```console
$ rclone config
```

**List a Remote's Contents**

```console
$ rclone ls remote:<bucket>
```

**Copy a Local Directory to a Remote**

```console
$ rclone copy <dir> remote:<bucket>/<name>
```

**Preview an rclone Sync**

```console
$ rclone sync --dry-run <dir> remote:<bucket>/<name>
```

**Verify Both Sides Match**

```console
$ rclone check <dir> remote:<bucket>/<name>
```

**Sync a Directory to an S3 Bucket**

```console
$ aws s3 sync <dir> s3://<bucket>/<name>
```

#### Checksums and Large Files

**Write a SHA-256 Checksum Manifest**

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

**Verify Files against a Checksum Manifest**

```console
$ sha256sum -c SHA256SUMS
```

**Split a File into Fixed-size Pieces**

```console
$ split -b 4G largefile.img largefile.part_
```

**Compress a Large File with All Cores**

```console
$ zstd -T0 -19 largefile.img -o largefile.img.zst
```

### Vitess

The full [Vitess manual](/docs/vitess/) explains each of these.

#### Connect and Inspect

**Check vtctld and vtgate Pods Are Running**

```console
$ kubectl -n <namespace> get pods -l 'planetscale.com/component in (vtctld,vtgate)'
```

**Connect to vtgate with the MySQL Client**

```console
$ mysql -h 127.0.0.1 -P 15306 -u <user>
```

**Get the VSchema for a Keyspace**

```console
$ vtctldclient --server <vtctld-address>:15999 GetVSchema <keyspace>
```

**Preview a VSchema Change with Dry Run**

```console
$ vtctldclient --server <vtctld-address>:15999 ApplyVSchema --vschema-file <file> --dry-run <keyspace>
```

#### MoveTables Migrations and VDiff

**Check MoveTables Workflow Status**

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> status
```

**Create a VDiff**

```console
$ vtctldclient --server <vtctld-address>:15999 vdiff --workflow <workflow-name> --target-keyspace <target-keyspace> create
```

**Show the Latest VDiff Result**

```console
$ vtctldclient --server <vtctld-address>:15999 vdiff --workflow <workflow-name> --target-keyspace <target-keyspace> show last
```

**Switch Traffic for a MoveTables Workflow**

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> switchtraffic
```

**Complete a MoveTables Workflow**

Warning: Drops the moved tables from the source keyspace and ends the workflow.

```console
$ vtctldclient --server <vtctld-address>:15999 MoveTables --workflow <workflow-name> --target-keyspace <target-keyspace> complete
```

#### Shards, Tablets and Backups

**Get a Shard's Primary Tablet**

```console
$ vtctldclient --server <vtctld-address>:15999 GetShard <keyspace>/<shard>
```

**List a Shard's Tablets**

```console
$ vtctldclient --server <vtctld-address>:15999 GetTablets --keyspace <keyspace> --shard <shard>
```

**Force a Planned Reparent to a New Primary**

```console
$ vtctldclient --server <vtctld-address>:15999 PlannedReparentShard <keyspace>/<shard> --new-primary <tablet-alias>
```

**Back Up a Shard**

```console
$ vtctldclient --server <vtctld-address>:15999 BackupShard <keyspace>/<shard>
```

**List a Shard's Backups**

```console
$ vtctldclient --server <vtctld-address>:15999 GetBackups <keyspace>/<shard>
```

**Restore a Tablet from Backup**

Warning: Stops MySQL on the tablet and replaces its data with the backup.

```console
$ vtctldclient --server <vtctld-address>:15999 RestoreFromBackup <tablet-alias>
```

## Streaming and Messaging

### Kafka

The full [Kafka manual](/docs/kafka/) explains each of these.

#### Broker Setup

**Start a Broker in the Foreground**

```console
$ bin/kafka-server-start.sh config/server.properties
```

**Find the Broker's Log Directory**

```console
$ grep '^log.dirs' config/server.properties
```

**Check a Broker's Advertised Listeners**

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type brokers --entity-name <broker-id> --describe --all | grep advertised.listeners
```

**Check KRaft Quorum Status**

```console
$ bin/kafka-metadata-quorum.sh --bootstrap-server localhost:9092 describe --status
```

**Read Broker Logs in Compose**

```console
$ docker compose logs kafka
```

#### Topics

**Create a Topic**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --create --topic <topic> --partitions 6
```

**List Topics**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

**Describe a Topic**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic <topic>
```

**Read a Topic's Configuration Overrides**

```console
$ bin/kafka-configs.sh --bootstrap-server localhost:9092 --entity-type topics --entity-name <topic> --describe
```

**Add Partitions to a Topic**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --alter --topic <topic> --partitions 12
```

**Delete a Topic**

Warning: Deletes the topic and all its retained data.

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --delete --topic <topic>
```

#### Producing and Consuming

**Produce Records from the Console**

```console
$ bin/kafka-console-producer.sh --bootstrap-server localhost:9092 --topic <topic>
```

**Consume a Topic from the Beginning**

```console
$ bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic <topic> --group <group> --from-beginning
```

**Consume One Partition from the Earliest Offset**

```console
$ bin/kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic <topic> --partition 0 --offset earliest
```

**Show the Earliest Retained Offset per Partition**

```console
$ bin/kafka-get-offsets.sh --bootstrap-server localhost:9092 --topic <topic> --time earliest
```

#### Consumer Groups

**Check a Consumer Group's Lag**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group <group>
```

**List Consumer Groups**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list
```

**Preview Resetting a Consumer Group's Offsets**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group <group> --topic <topic> --reset-offsets --to-earliest --dry-run
```

**Reset a Consumer Group's Offsets to Earliest**

Warning: Rewinds the consumer group so it reprocesses every retained record.

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --group <group> --topic <topic> --reset-offsets --to-earliest --execute
```

**Check a Consumer Group's Rebalance State**

```console
$ bin/kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group <group> --state
```

#### ACLs, Reassignment and Capacity

**List ACLs on a Topic**

```console
$ bin/kafka-acls.sh --bootstrap-server broker-01.example.com:9094 --command-config admin.properties --list --topic <topic>
```

**Start a Partition Reassignment**

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file <file> --execute --throttle 50000000
```

**Check Reassignment Progress**

```console
$ bin/kafka-reassign-partitions.sh --bootstrap-server localhost:9092 --reassignment-json-file <file> --verify
```

**List Partitions Below Minimum In-Sync Replicas**

```console
$ bin/kafka-topics.sh --bootstrap-server localhost:9092 --describe --under-min-isr-partitions
```

**Check Disk Space on the Log Directory**

```console
$ df -h <log-dir>
```

### NATS

The full [NATS manual](/docs/nats/) explains each of these.

#### Start, Check and Troubleshoot the Server

**Check the Server Version**

```console
$ nats-server --version
```

**Validate a Server Configuration File**

```console
$ nats-server -t -c <file>
```

**Start the Server in the Foreground**

```console
$ nats-server -c <file>
```

**Check Server Health**

```console
$ curl --fail http://127.0.0.1:8222/healthz
```

**Test the Connection to a Server**

```console
$ nats --server nats://127.0.0.1:4222 server check connection
```

**Generate a Bcrypt Password Hash**

```console
$ nats server passwd
```

**Find the Process Holding the Client Port**

```console
$ sudo ss -ltnp 'sport = :4222'
```

#### Publish and Subscribe

**Subscribe to a Subject**

```console
$ nats --server nats://127.0.0.1:4222 sub <subject>
```

**Publish a Message**

```console
$ nats --server nats://127.0.0.1:4222 pub <subject> <message>
```

#### Streams and Consumers

**List Streams**

```console
$ nats --server nats://127.0.0.1:4222 stream ls
```

**Inspect a Stream**

```console
$ nats --server nats://127.0.0.1:4222 stream info <stream>
```

**Create a Pull Consumer**

```console
$ nats --server nats://127.0.0.1:4222 consumer add <stream> <consumer> --pull --ack explicit --deliver all --filter <subject> --wait 30s --defaults
```

**Inspect a Consumer**

```console
$ nats --server nats://127.0.0.1:4222 consumer info <stream> <consumer>
```

**Back Up a Stream**

```console
$ nats --server nats://127.0.0.1:4222 backup stream <stream> <dir>
```

**Restore a Stream from Backup**

Warning: Overwrites the stream if one with the same name already exists on the server.

```console
$ nats --server <nats-url> backup restore stream <dir>
```

### MQTT

The full [MQTT manual](/docs/mqtt/) explains each of these.

#### Service Management

**Check the Installed Version**

```console
$ mosquitto -h | head -n 1
```

**Restart the Broker**

```console
$ sudo systemctl restart mosquitto
```

**Reload the Broker's Configuration**

```console
$ sudo systemctl reload mosquitto
```

#### Users and Access

**Add a User to the Password File**

```console
$ sudo mosquitto_passwd /etc/mosquitto/passwd <user>
```

**Confirm a User Exists in the Password File**

```console
$ sudo grep '^<user>:' /etc/mosquitto/passwd
```

#### Publish and Subscribe

**Subscribe to a Topic Over TLS**

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t '<topic-filter>' -v
```

**Monitor the Broker's $SYS Counters**

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t '$SYS/#' -v
```

**Read One Broker Counter and Exit**

```console
$ mosquitto_sub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t '$SYS/broker/clients/connected' -C 1
```

**Publish a Message Over TLS**

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t <topic> -m '<message>' -q 1
```

**Publish a Retained Message**

```console
$ mosquitto_pub -h broker.example.com -p 8883 --cafile ca.pem -u <user> -P '<password>' -t <topic> -m '<message>' -r -q 1
```

#### Troubleshooting

**Read the Broker's Service Log**

```console
$ sudo journalctl -u mosquitto -n 50 --no-pager
```

**Check Which Ports the Broker Has Bound**

```console
$ sudo ss -tlnp | grep mosquitto
```

**Check the Broker's TLS Certificate**

```console
$ openssl s_client -connect broker.example.com:8883 -CAfile ca.pem -verify_hostname broker.example.com </dev/null
```

### Zenoh

The full [Zenoh manual](/docs/zenoh/) explains each of these.

#### Install and Service Management

**Check the Installed Version**

```console
$ zenohd --version
```

**Enable and Start the Router Service**

```console
$ sudo systemctl enable --now zenohd
```

**Restart the Router Deployment**

```console
$ kubectl rollout restart deployment/zenoh-router -n zenoh
```

#### Status and Logs

**Check the Router's Service Status**

```console
$ systemctl status zenohd --no-pager
```

**Check the Router Pod Is Ready**

```console
$ kubectl get pods -n zenoh -l app=zenoh-router
```

**Check the Router Container Status**

```console
$ docker compose ps
```

**Check When the Router Last Started**

```console
$ systemctl show zenohd -p ActiveEnterTimestamp
```

**Read the Router's Startup Log**

```console
$ sudo journalctl -u zenohd -n 50 --no-pager
```

#### Queries and Troubleshooting

**Query a Key Expression Over REST**

```console
$ curl -s 'http://127.0.0.1:8000/<key-expr>'
```

**Count Active Router Sessions**

```console
$ curl -s http://127.0.0.1:8000/@/local/router | jq '.[0].value.sessions | length'
```

**Confirm the TLS Listener Is Bound**

```console
$ sudo ss -tlnp 'sport = :7447'
```

**Test Whether the Service User Can Read the Router Key**

```console
$ sudo -u zenohd cat /etc/zenohd/tls/router.key > /dev/null
```

### Event-Driven Architecture

The full [Event-Driven Architecture manual](/docs/event_driven/) explains each of these.

#### Consumer Lag and Backlog

**Check Kafka Consumer Group Lag**

```console
$ kafka-consumer-groups.sh --bootstrap-server <host:9092> --describe --group <group>
```

**Check Redpanda Consumer Group Lag**

```console
$ rpk group describe <group>
```

**Show NATS JetStream Consumer Info**

```console
$ nats consumer info <stream> <consumer>
```

**Show Pulsar Topic Backlog Stats**

```console
$ pulsar-admin topics stats <topic>
```

**List RabbitMQ Queue Depths**

```console
$ rabbitmqctl list_queues name messages consumers
```

#### MQTT and Database Replication

**Subscribe to an MQTT Topic**

```console
$ mosquitto_sub -h <host> -t '<topic>' -v
```

**Publish a Test MQTT Message**

```console
$ mosquitto_pub -h <host> -t '<topic>' -m '<message>'
```

**Check Postgres Replication Slot Lag**

```console
$ psql -c "SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS retained FROM pg_replication_slots;"
```

### CloudEvents

The full [CloudEvents manual](/docs/cloudevents/) explains each of these.

#### Message Inspection

**Print Kafka Message Headers**

```console
$ bin/kafka-console-consumer.sh --bootstrap-server <broker>:9092 --topic <topic> --from-beginning --max-messages 5 --formatter-property print.headers=true
```

**Show Kafka Topic Configuration**

```console
$ bin/kafka-configs.sh --bootstrap-server <broker>:9092 --entity-type topics --entity-name <topic> --describe
```

**Inspect MQTT 5 Properties and Payload**

```console
$ mosquitto_sub -h <host> -p <port> --cafile <ca> -u <user> -P <pass> -V 5 -t '<topic>' -F '%C | %P | %p'
```

**Subscribe to a NATS Subject**

```console
$ nats sub <subject>
```

### Aster

The full [Aster manual](/docs/aster/) explains each of these.

#### Install and Service Management

**Verify the Package Checksum**

```console
$ sha256sum ./aster_<version>_<arch>.deb
```

**Install the Aster Package**

```console
$ sudo apt install ./aster_<version>_<arch>.deb curl openssl
```

**Check the Agent Configuration**

```console
$ sudo -u aster /usr/bin/aster-agent --check-config /etc/aster/agent.json
```

**Start the Aster Agent Service**

```console
$ sudo systemctl start aster-agent.service
```

**Enable the Aster Agent at Boot**

```console
$ sudo systemctl enable aster-agent.service
```

#### Status and Troubleshooting

**Check Agent Readiness**

```console
$ curl --fail --silent --output /dev/null http://127.0.0.1:8182/readyz
```

**Check if the Agent Is Running**

```console
$ pgrep -fl aster-agent
```

**Check Node Status**

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> status
```

**List Node Subscriptions**

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> subscriptions
```

**Recover a Stalled Publication Journal**

```console
$ ./target/debug/asterctl --token-file <token-file> --port <port> publication-recover --journal <journal> --client-id <client-id>
```

## Observability and Analysis

### Observability

The full [Observability manual](/docs/observability/) explains each of these.

#### Loki Logs

**Check Loki Readiness**

```console
$ curl -s http://localhost:3100/ready
```

**Set the Loki Address Environment Variable**

```console
$ export LOKI_ADDR=http://127.0.0.1:3100
```

**Query Loki Logs for a Filter**

```console
$ logcli query '{job="<job>"} |= "error"' --since=1h --limit=100
```

**Follow a Loki Log Stream**

```console
$ logcli query --tail '{job="<job>"}'
```

**Check Loki Discarded Samples**

```console
$ curl -s "$LOKI_ADDR/metrics" | grep loki_discarded_samples_total
```

#### Alerting and Time Sync

**Test Prometheus Alerting Rules**

```console
$ promtool test rules <file>
```

**Test an Alertmanager Route**

```console
$ amtool config routes test --config.file=alertmanager.yml severity=page job=<job>
```

**Check Time Sync Status**

```console
$ chronyc tracking
```

### OpenTelemetry

The full [OpenTelemetry manual](/docs/opentelemetry/) explains each of these.

#### Install and Check Version

**Install the Collector Package**

```console
$ sudo dpkg -i otelcol-contrib_<version>_linux_amd64.deb
```

**Check the Collector Version**

```console
$ otelcol-contrib --version
```

**List Compiled Collector Components**

```console
$ otelcol-contrib components
```

#### Run and Inspect

**Validate a Collector Config File**

```console
$ otelcol-contrib validate --config=collector.yaml
```

**Run the Collector in the Foreground**

```console
$ otelcol-contrib --config=collector.yaml
```

**Check Collector Pod Status**

```console
$ kubectl -n observability get pods
```

**List Collector Services**

```console
$ kubectl -n observability get svc
```

**Check Collector Health**

```console
$ curl -s http://127.0.0.1:13133/
```

**View Collector Logs**

```console
$ docker compose logs otel-collector
```

#### Metrics and Troubleshooting

**Fetch Collector Internal Metrics**

```console
$ curl -s http://127.0.0.1:8888/metrics
```

**Check for Dropped or Failed Telemetry**

```console
$ curl -s http://127.0.0.1:8888/metrics | grep -E 'refused|send_failed|enqueue_failed|queue_(size|capacity)'
```

**Check if OTLP Ports Are Listening**

```console
$ sudo ss -ltnp | grep -E ':4317|:4318'
```

**Check Failed Span Exports**

```console
$ curl -s http://127.0.0.1:8888/metrics | grep otelcol_exporter_send_failed_spans
```

### Prometheus

The full [Prometheus manual](/docs/prometheus/) explains each of these.

#### Install and Connect

**Check Server Health and Version**

```console
$ curl -s http://localhost:9090/api/v1/status/buildinfo | jq '.data.version'
```

**List Prometheus Pods**

```console
$ kubectl -n monitoring get pods
```

**Port-Forward the Prometheus Service**

```console
$ kubectl -n monitoring port-forward svc/prometheus-kube-prometheus-prometheus 9090:9090
```

#### Configuration and Rules

**Validate a Prometheus Config File**

```console
$ promtool check config prometheus.yml
```

**Reload the Running Server**

```console
$ curl -X POST http://<host>:9090/-/reload
```

**Check Rule Files for Errors**

```console
$ promtool check rules <file>
```

**Run a PromQL Query**

```console
$ curl -s -G http://<host>:9090/api/v1/query --data-urlencode 'query=up{job="<job>"}' | jq
```

#### Alerts and Routing

**List Firing and Pending Alerts**

```console
$ curl -s http://<host>:9090/api/v1/alerts | jq
```

**Query Current Alerts via amtool**

```console
$ amtool alert query --alertmanager.url=http://<host>:9093
```

**List Active Silences**

```console
$ amtool silence query --alertmanager.url=http://<host>:9093
```

**Validate an Alertmanager Config**

```console
$ amtool check-config alertmanager.yml
```

**Test Which Route Matches an Alert**

```console
$ amtool config routes test --config.file=alertmanager.yml <label>=<value>
```

#### Troubleshooting

**Describe a Pending Prometheus Pod**

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=prometheus
```

**Show Why a Target Is Down**

```console
$ curl -s http://<host>:9090/api/v1/targets | jq '.data.activeTargets[] | select(.health=="down") | {scrapeUrl, lastError}'
```

### Grafana

The full [Grafana manual](/docs/grafana/) explains each of these.

#### Install and Check Health

**Install Grafana with Helm**

```console
$ helm upgrade --install grafana grafana-community/grafana --version 15.0.0 --namespace monitoring --create-namespace -f values.yaml
```

**Check Server Health**

```console
$ curl -s http://localhost:3000/api/health
```

**Read the Generated Admin Password**

```console
$ kubectl -n monitoring get secret grafana -o jsonpath='{.data.admin-password}' | base64 -d
```

#### Dashboards and Alert Rules

**List Dashboards and Folders via the API**

```console
$ curl -s -H "Authorization: Bearer <token>" http://<host>:3000/api/search
```

**Reload Provisioned Dashboards**

```console
$ curl -s -X POST -u admin:<password> http://<host>:3000/api/admin/provisioning/dashboards/reload
```

**Reload Provisioned Data Sources**

```console
$ curl -s -X POST -u admin:<password> http://<host>:3000/api/admin/provisioning/datasources/reload
```

**Export a Dashboard's JSON**

```console
$ curl -s -H "Authorization: Bearer <token>" http://<host>:3000/api/dashboards/uid/<uid> | jq '.dashboard'
```

**Import a Dashboard from JSON**

```console
$ curl -s -X POST -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d @dashboard.json http://<host>:3000/api/dashboards/db
```

**List Provisioned Alert Rules**

```console
$ curl -s -H "Authorization: Bearer <token>" http://<host>:3000/api/v1/provisioning/alert-rules | jq '.[] | {uid, title}'
```

#### Backup, Restore and Troubleshooting

**Back Up the SQLite Database**

```console
$ sudo sqlite3 /var/lib/grafana/grafana.db ".backup <backup-file>"
```

**Restore the SQLite Database from Backup**

Warning: Overwrites the live Grafana database with the backup file.

```console
$ sudo cp <backup-file> /var/lib/grafana/grafana.db
```

**Reset the Admin Password**

```console
$ sudo grafana cli admin reset-admin-password <new-password>
```

**Read Recent Grafana Logs**

```console
$ sudo journalctl -u grafana-server -n 50 --no-pager
```

**Describe a Pending Grafana Pod**

```console
$ kubectl -n monitoring describe pod -l app.kubernetes.io/name=grafana
```

### Platform Triage

The full [Platform Triage manual](/docs/platform_triage/) explains each of these.

#### Cluster Context

**Check the Current kubectl Context**

```console
$ kubectl config current-context
```

**Show the Active Cluster and User**

```console
$ kubectl config view --minify
```

**Record a UTC Timestamp**

```console
$ date -u
```

#### Host Health

**Check Load and Uptime**

```console
$ uptime
```

**Check Memory Availability**

```console
$ free -h
```

**Check Filesystem Capacity**

```console
$ df -h
```

**Read Recent Kernel Messages**

```console
$ sudo journalctl -k --since -15min --no-pager
```

**List Failed systemd Units**

```console
$ systemctl --failed --no-pager
```

**Check Clock Sync Status**

```console
$ chronyc tracking
```

#### Nodes and Cluster Status

**List Node Status**

```console
$ kubectl get nodes -o wide
```

**Describe a Node's Conditions and Events**

```console
$ kubectl describe node <node>
```

**Check API Server Readiness**

```console
$ kubectl get --raw='/readyz?verbose'
```

#### Pods and Workloads

**List Pods with Nodes and Restart Counts**

```console
$ kubectl -n <namespace> get pods -o wide
```

**Describe a Pod's Scheduling and Events**

```console
$ kubectl -n <namespace> describe pod <pod>
```

**Read a Crashed Container's Previous Log**

```console
$ kubectl -n <namespace> logs <pod> -c <container> --previous --tail=100
```

**Read a Container's Current Log**

```console
$ kubectl -n <namespace> logs <pod> -c <container> --tail=100
```

**List Recent Events in a Namespace**

```console
$ kubectl events -n <namespace>
```

**List a Deployment's Rollout History**

```console
$ kubectl -n <namespace> rollout history deployment/<deployment>
```

**List Persistent Volume Claims**

```console
$ kubectl -n <namespace> get pvc
```

#### Services, DNS and Logs

**Read a Service Definition**

```console
$ kubectl -n <namespace> get service <service> -o yaml
```

**List a Service's Endpoints**

```console
$ kubectl -n <namespace> get endpointslices -l kubernetes.io/service-name=<service> -o wide
```

**Check the Local DNS Resolver**

```console
$ resolvectl status
```

**Query a DNS Server Directly**

```console
$ dig @<dns-server> <hostname> A
```

**Open a Diagnostic Database Session**

```console
$ psql 'service=<service-name>'
```

**Read One Service's Recent Log**

```console
$ journalctl -u <service> --since -15min --no-pager
```

### Incidents and Postmortems

The full [Incidents and Postmortems manual](/docs/incidents_postmortems/) explains each of these.

#### Postmortem Research

**Rebuild an Incident Timeline from Git History**

```console
$ TZ=UTC git log --since='<YYYY-MM-DD HH:MM> UTC' --until='<YYYY-MM-DD HH:MM> UTC' --date=iso-strict-local --format='%h %cd %an %s' -- <path>
```

**Find All SEV-1 Postmortems**

```console
$ grep -l '^severity: SEV-1' docs/incidents/postmortems/*.md
```

**List Open Postmortem Action Items**

```console
$ gh issue list --label postmortem-action --state open --limit 1000 --search "sort:created-asc" --json number,title,assignees,createdAt
```

**List Unowned Action Items**

```console
$ gh issue list --label postmortem-action --state open --limit 1000 --search "no:assignee"
```

**Search the Postmortem Archive for a Repeat Failure**

```console
$ grep -ril '<service-or-symptom>' docs/incidents/postmortems/
```

### Site Reliability Engineering

The full [Site Reliability Engineering manual](/docs/sre/) explains each of these.

#### Availability and Error Budget Calculations

**Calculate Error Budget Burn Rate**

```console
$ python3 -c 'print(f"{14.4 * 1 / 720:.3f} of the budget")'
```

**Calculate Composite Availability in Parallel**

```console
$ python3 -c 'print(f"{1 - (1 - 0.99) ** 2:.4f}")'
```

**Calculate Availability from MTBF and MTTR**

```console
$ python3 -c 'print(f"{720 / (720 + 2):.5f}")'
```

**Estimate the Availability Ceiling from Dependencies**

```console
$ python3 -c 'print(f"{0.9995 ** 10:.4%}")'
```

### Jaeger

The full [Jaeger manual](/docs/jaeger/) explains each of these.

#### Install with Helm

**Add the Jaeger Helm Repository**

```console
$ helm repo add jaegertracing https://jaegertracing.github.io/helm-charts
```

**Update Helm Repositories**

```console
$ helm repo update
```

**Install or Upgrade Jaeger with Helm**

```console
$ helm upgrade --install jaeger jaegertracing/jaeger --version <chart-version> --namespace <namespace> --create-namespace -f values.yaml
```

#### Run and Connect

**Start Jaeger with Docker Compose**

```console
$ docker compose up -d
```

**Check Docker Compose Status**

```console
$ docker compose ps
```

**List Jaeger Pods**

```console
$ kubectl -n <namespace> get pods -l app.kubernetes.io/name=jaeger
```

**Port Forward the Jaeger UI**

```console
$ kubectl -n <namespace> port-forward svc/jaeger 16686:16686
```

**Check Jaeger Health Status**

```console
$ curl -s http://localhost:13133/status
```

**Check the Jaeger UI Responds**

```console
$ curl --fail http://localhost:16686/
```

#### Logs and Troubleshooting

**Check Spans Received by the Collector**

```console
$ curl -s http://localhost:8888/metrics | grep otelcol_receiver_accepted_spans
```

**Read Jaeger Container Logs**

```console
$ docker logs jaeger 2>&1 | head -5
```

**Read Logs from the Previous Pod**

```console
$ kubectl -n <namespace> logs -l app.kubernetes.io/name=jaeger --previous --tail=50
```

**Describe the Jaeger Pod**

```console
$ kubectl -n <namespace> describe pod -l app.kubernetes.io/name=jaeger
```

### Tracing at the Edge

The full [Tracing at the Edge manual](/docs/tracing_edge/) explains each of these.

#### Collector Configuration and Metrics

**Validate a Collector Configuration**

```console
$ docker run --rm --tmpfs /var/lib/otelcol/queue -v "$PWD/collector.yaml:/c.yaml:ro" otel/opentelemetry-collector-contrib:0.167.0 validate --config=/c.yaml
```

**Install a Site Collector with Helm**

```console
$ helm upgrade --install site-collector open-telemetry/opentelemetry-collector --version <chart-version> --namespace <namespace> --create-namespace -f values-site.yaml
```

**Check Tail Sampling Decision Counters**

```console
$ curl -s http://127.0.0.1:18888/metrics | grep otelcol_processor_tail_sampling_count_traces_sampled
```

**Check the Exporter Queue Size Metric**

```console
$ curl -s http://127.0.0.1:18888/metrics | grep 'otelcol_exporter_queue_size.*<exporter>'
```

### Fluent Bit

The full [Fluent Bit manual](/docs/fluent_bit/) explains each of these.

#### Install and Upgrade with Helm

**Add the Fluent Helm Repository**

```console
$ helm repo add fluent https://fluent.github.io/helm-charts/
```

**Update the Fluent Helm Repository**

```console
$ helm repo update fluent
```

**Install or Upgrade Fluent Bit with Helm**

```console
$ helm upgrade --install fluent-bit-collector fluent/fluent-bit-collector --version <chart-version> -n <namespace> --create-namespace -f values.yaml
```

**Validate a Fluent Bit Configuration**

```console
$ fluent-bit --dry-run -c fluent-bit.yaml
```

**Save Current Helm Values before an Upgrade**

```console
$ helm get values fluent-bit-collector -n <namespace> -o yaml > values-known-good.yaml
```

#### Pods and Status

**Check the Fluent Bit DaemonSet**

```console
$ kubectl get daemonset -n <namespace> fluent-bit-collector
```

**List Fluent Bit Pods**

```console
$ kubectl get pods -n <namespace> -o wide
```

**Read Fluent Bit Pod Logs**

```console
$ kubectl logs -n <namespace> daemonset/fluent-bit-collector --tail=20
```

**Check Fluent Bit Health**

```console
$ curl -s http://127.0.0.1:2020/api/v1/health
```

**Port Forward to the Monitoring Port**

```console
$ kubectl port-forward -n <namespace> pod/<pod-name> 2020:2020
```

#### Metrics, Rollback and Troubleshooting

**Read Fluent Bit Metrics**

```console
$ curl -s http://127.0.0.1:2020/api/v1/metrics | python3 -m json.tool
```

**Check Fluent Bit Storage Usage**

```console
$ curl -s http://127.0.0.1:2020/api/v1/storage | python3 -m json.tool
```

**Roll Back a Fluent Bit Release**

```console
$ helm rollback fluent-bit-collector -n <namespace>
```

**Check Why a Pod Container Terminated**

```console
$ kubectl get pod -n <namespace> <pod-name> -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'
```

**Read Logs from the Previous Container**

```console
$ kubectl logs -n <namespace> <pod-name> --previous
```

## Languages and Scripting

### Bash

The full [Bash manual](/docs/bash/) explains each of these.

#### Linting and Testing

**Lint a Script with ShellCheck**

```console
$ shellcheck <file>
```

**Install Bats-core**

```console
$ brew install bats-core
```

**Run a Bats Test Suite**

```console
$ bats test/
```

#### Kubernetes Jobs and CronJobs

**Create a Namespace**

```console
$ kubectl create namespace <namespace>
```

**Apply a Kubernetes Manifest**

```console
$ kubectl apply -f <file>
```

**Trigger a CronJob Run Manually**

```console
$ kubectl create job -n <namespace> --from=cronjob/<name> <job-name>
```

**List CronJobs and Jobs**

```console
$ kubectl get cronjob,jobs -n <namespace>
```

#### Job Status and Logs

**Wait for a Job to Complete**

```console
$ kubectl wait -n <namespace> --for=condition=complete job/<name> --timeout=120s
```

**Read a Job's Logs**

```console
$ kubectl logs -n <namespace> job/<name>
```

**Describe a Job's Pod**

```console
$ kubectl describe pod -n <namespace> -l job-name=<name>
```

**Delete a Job to Reapply It**

Warning: Deletes the job object and its pod history.

```console
$ kubectl delete job -n <namespace> <name>
```

#### Docker Compose

**Validate a Compose File**

```console
$ docker compose config --quiet
```

**Start Services with Docker Compose**

```console
$ docker compose up -d
```

**Check Docker Compose Status**

```console
$ docker compose ps
```

**Read a Compose Service's Logs**

```console
$ docker compose logs <service>
```

#### Script Troubleshooting

**Check a Script's Execute Permission**

```console
$ ls -l <file>
```

**Check for a Noexec Mount**

```console
$ findmnt -T <file> -o TARGET,OPTIONS
```

**Run a Script in Debug Trace Mode**

```console
$ bash -x <script> -f <file>
```

### Python

The full [Python manual](/docs/python/) explains each of these.

#### Virtual Environments and Setup

**Create a Virtual Environment**

```console
$ python3 -m venv .venv
```

**Activate a Virtual Environment**

```console
$ source .venv/bin/activate
```

**Install the venv Module on Debian or Ubuntu**

```console
$ sudo apt install python3-venv
```

**Check Whether You Are in a Virtual Environment**

```console
$ python3 -c "import sys; print(sys.prefix == sys.base_prefix)"
```

**Check Which Python Interpreter Is Running**

```console
$ python3 -c "import sys; print(sys.executable)"
```

#### Package Management

**Install a Package with pip**

```console
$ python -m pip install <package>
```

**Add a Dependency with uv**

```console
$ uv add <package>
```

**Sync Dependencies with uv**

```console
$ uv sync
```

**Install a CLI Tool with pipx**

```console
$ pipx install ruff
```

**Show an Installed Package**

```console
$ python3 -m pip show <package>
```

#### Testing and Linting

**Run Tests with uv**

```console
$ uv run pytest
```

**Run Tests with pytest via uvx**

```console
$ uvx pytest -q
```

**Type Check with mypy**

```console
$ uvx mypy --strict <file>
```

**Find Bare except Clauses with Ruff**

```console
$ uvx ruff check --select E722 .
```

**Find Suppressed Type Errors**

```console
$ grep -rnE "type: ignore|cast\(" --include='*.py' .
```

#### Offline Installs and Docker Compose

**Export Locked Dependencies to Requirements**

```console
$ uv export --format requirements.txt --no-dev -o requirements.txt
```

**Download Wheels for an Offline Install**

```console
$ python3 -m pip download --only-binary=:all: -d wheels -r requirements.txt
```

**Install Packages from Local Wheels**

```console
$ python -m pip install --no-index --find-links wheels -r requirements.txt
```

**Start a Service with Docker Compose**

```console
$ docker compose up -d
```

**Check Docker Compose Status**

```console
$ docker compose ps
```

**Check a Health Endpoint**

```console
$ curl -f http://127.0.0.1:8080/healthz
```

#### Scripting and Troubleshooting

**Pretty Print JSON from Stdin**

```console
$ echo '{"b":2,"a":1}' | python3 -m json.tool --sort-keys
```

**Disable Output Buffering When Piping**

```console
$ python3 -u <file> | cat
```

**Check Python's Default CA Paths**

```console
$ python3 -c "import ssl; print(ssl.get_default_verify_paths())"
```

### Go

The full [Go manual](/docs/go/) explains each of these.

#### Setup and Dependencies

**Check the Go Version**

```console
$ go version
```

**Inspect Go Environment Settings**

```console
$ go env GOPROXY GOTOOLCHAIN GOPATH
```

**Initialize a Go Module**

```console
$ go mod init <module>
```

**Tidy Module Dependencies**

```console
$ go mod tidy
```

**Add or Upgrade a Dependency**

```console
$ go get <module>@<version>
```

**Vendor Dependencies**

```console
$ go mod vendor
```

#### Build, Test and Troubleshooting

**Vet Code for Suspicious Constructs**

```console
$ go vet ./...
```

**Build a Binary**

```console
$ go build -o <bin> ./cmd/<name>
```

**Run Tests with the Race Detector**

```console
$ go test -race ./...
```

**Scan for Known Vulnerabilities**

```console
$ go tool govulncheck ./...
```

**Inspect a CPU Profile**

```console
$ go tool pprof -top -nodecount=5 cpu.out
```

**Dump Goroutine Stacks**

```console
$ curl -s 'http://127.0.0.1:6060/debug/pprof/goroutine?debug=1' | head -40
```

### Rust

The full [Rust manual](/docs/rust/) explains each of these.

#### Install and Setup

**Check the Rust Compiler Version**

```console
$ rustc --version
```

**Check the Cargo Version**

```console
$ cargo --version
```

**Update the Toolchain**

```console
$ rustup update
```

**Create a New Project**

```console
$ cargo new <project>
```

#### Dependencies and Code Quality

**Add a Dependency with Features**

```console
$ cargo add <crate> --features <feature>
```

**Show the Feature Dependency Tree**

```console
$ cargo tree -e features
```

**Check the Code Without Building**

```console
$ cargo check
```

**Format the Code**

```console
$ cargo fmt
```

**Lint with Clippy**

```console
$ cargo clippy --all-targets -- -D warnings
```

#### Test, Run and Offline Build

**Run the Test Suite**

```console
$ cargo test
```

**Run Doc Tests**

```console
$ cargo test --doc
```

**Run the Project**

```console
$ cargo run
```

**Vendor Dependencies**

```console
$ cargo vendor
```

**Build Offline from a Lockfile**

```console
$ cargo build --release --frozen
```

### Perl

The full [Perl manual](/docs/perl/) explains each of these.

#### Version, Syntax and Modules

**Check the Perl Version**

```console
$ perl -v
```

**Check a Script's Syntax**

```console
$ perl -c <script.pl>
```

**Look Up a Function's Documentation**

```console
$ perldoc -f split
```

**Show the Full Build Configuration**

```console
$ perl -V
```

**Check If a Module Is in Core**

```console
$ corelist JSON::PP
```

**Install Modules from CPAN**

```console
$ cpanm JSON::PP Path::Tiny
```

**Install a Distribution's Declared Dependencies**

```console
$ cpanm --installdeps .
```

#### One-liners for Text Processing

**Grep Lines Matching a Pattern**

```console
$ perl -ne 'print if /ERROR/' app.log
```

**Substitute Text Globally**

```console
$ perl -pe 's/\bWARN\b/WARNING/g' app.log
```

**Extract a Field Like Awk**

```console
$ perl -lane 'print $F[2]' app.log
```

**Sum a Value Across Lines**

```console
$ perl -ne '$sum += $1 if /latency_ms=(\d+)/; END { print "$sum\n" }' app.log
```

**Edit Files in Place with a Backup**

```console
$ perl -i.bak -pe 's/^(\w+\s+)127\.0\.0\.1$/${1}host.example.test/' *.conf
```

### YAML

The full [YAML manual](/docs/yaml/) explains each of these.

#### Install and Lint

**Install yamllint**

```console
$ pipx install yamllint
```

**Lint a Directory of YAML**

```console
$ yamllint .
```

**Lint Strictly**

```console
$ yamllint --strict .
```

**Lint a Single File**

```console
$ yamllint <file>
```

#### Validate and Render

**Dry-Run a Manifest on the Client**

```console
$ kubectl apply --dry-run=client -f deployment.yaml
```

**Dry-Run a Manifest on the Server**

```console
$ kubectl apply --dry-run=server -f deployment.yaml
```

**Render a Helm Chart**

```console
$ helm template <release> <chart> -f <values>
```

**Validate a Compose File**

```console
$ docker compose config
```

#### Inspect and Extract Values

**Inspect a Field's Schema**

```console
$ kubectl explain deployment.spec.template.spec.containers
```

**Extract a Value with yq**

```console
$ yq -o=json '.stringData.token' <file>
```

**Resolve YAML Merge Keys**

```console
$ yq 'explode(.)' <file>
```

**View a Range of Lines**

```console
$ cat -n <file> | sed -n '<start>,<end>p'
```

### Regex

The full [Regex manual](/docs/regex/) explains each of these.

#### Search and Count with grep and awk

**Match a POSIX Character Class**

```console
$ echo 'abc123' | grep -oE '[[:digit:]]+'
```

**Search Lines with Extended Regex**

```console
$ grep -E 'status=(429|5[0-9]{2})' app.log
```

**Extract and Count Matches**

```console
$ grep -oE 'status=[0-9]+' app.log | sort | uniq -c
```

**Count Matching Fields with awk**

```console
$ awk '$2 ~ /^(WARN|ERROR)$/ { n++ } END { print n }' app.log
```

**Strip Carriage Returns When grep Finds Nothing**

```console
$ tr -d '\r' < windows.log > unix.log
```

#### Rewrite with sed

**Rewrite Captured Groups with sed**

```console
$ echo '2026-10-28' | sed -E 's/([0-9]+)-([0-9]+)-([0-9]+)/\3.\2.\1/'
```

**Extract a Captured Field with sed**

```console
$ sed -n -E 's/.*status=([0-9]+).*/\1/p' app.log
```

#### Search and Extract with Ripgrep and `jq`

**Extract Text After a Marker**

```console
$ echo 'user=alice password=hunter2' | rg -oP 'password=\K\S+'
```

**Search with Ripgrep**

```console
$ rg -N 'status=5\d\d' app.log
```

**Extract with a Ripgrep Lookbehind**

```console
$ rg -N -o -P '(?<=status=)5\d\d' app.log
```

**Test a String Against a Pattern**

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | test("^web-"; "i")'
```

**Capture Named Groups in jq**

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | capture("^(?<role>[a-z]+)-(?<n>\\d+)")'
```

### `jq` and `yq`

The full [jq and yq manual](/docs/jq_yq/) explains each of these.

#### Install and Check Version

**Install jq**

```console
$ brew install jq
```

**Check the jq Version**

```console
$ jq --version
```

**Install yq**

```console
$ brew install yq
```

**Check the yq Version**

```console
$ yq --version
```

#### Query and Transform JSON with `jq`

**Filter Objects by a Field**

```console
$ echo '[{"n":"a","up":true},{"n":"b","up":false}]' | jq -c '.[] | select(.up)'
```

**Sort an Array by a Field**

```console
$ echo '[{"n":"b","t":2},{"n":"a","t":1}]' | jq -c 'sort_by(.t) | map(.n)'
```

**Group an Array by a Field**

```console
$ echo '[{"n":"b","v":1},{"n":"a","v":2},{"n":"b","v":3}]' | jq -c 'group_by(.n)'
```

**Print Raw Strings**

```console
$ echo '{"name":"web"}' | jq -r '.name'
```

**Pass a Shell Variable into a Filter**

```console
$ echo '{"items":[{"ns":"prod","n":"a"},{"ns":"dev","n":"b"}]}' | jq -r --arg ns "$NS" '.items[] | select(.ns == $ns) | .n'
```

**Count Objects Across Multiple Inputs**

```console
$ printf '{"id":1}\n{"id":2}\n' | jq -s 'length'
```

**Check a Value's Type**

```console
$ kubectl get pods -o json | jq '.items[0] | type'
```

#### Validate and Inspect

**Diff Two JSON Files with Sorted Keys**

```console
$ diff <(jq -S '.' before.json) <(jq -S '.' after.json)
```

**Validate That a File Is Valid JSON**

```console
$ jq empty response.json
```

**List Pod Names from kubectl JSON**

```console
$ kubectl get pods -n <ns> -o json | jq -r '.items[].metadata.name'
```

#### Work with YAML via `yq`

**Read a Value from YAML**

```console
$ yq '.spec.replicas' <file>
```

**Set a Value in YAML in Place**

```console
$ yq -i '.spec.replicas = 3' <file>
```

**Delete a Field from YAML in Place**

Warning: Deletes the field from the file in place with no backup.

```console
$ yq -i 'del(.metadata.annotations)' <file>
```

**Convert YAML to JSON**

```console
$ yq -p=yaml -o=json '.' <file>
```

**Convert JSON to YAML**

```console
$ yq -p=json -o=yaml '.' <file>
```

## Linux and the Shell

### Linux and `systemd`

The full [Linux and systemd manual](/docs/linux_systemd/) explains each of these.

#### System Resource Checks

**Check Uptime and Load Average**

```console
$ uptime
```

**Check Memory Usage**

```console
$ free -h
```

**Check Disk Space Usage**

```console
$ df -h
```

**Watch Live Process Activity**

```console
$ top
```

**List Block Devices**

```console
$ lsblk
```

**Find What Is Using Disk Space**

```console
$ sudo du -xh -d1 /var | sort -h
```

#### Unit Status and Configuration

**Check a Unit's Status**

```console
$ systemctl status <unit>
```

**Show a Unit's Configuration**

```console
$ systemctl cat <unit>
```

**List Failed Units**

```console
$ systemctl list-units --failed
```

#### Unit Lifecycle Management

**Start a Unit**

```console
$ sudo systemctl start <unit>
```

**Stop a Unit**

```console
$ sudo systemctl stop <unit>
```

**Restart a Unit**

```console
$ sudo systemctl restart <unit>
```

**Enable and Start a Unit**

```console
$ sudo systemctl enable --now <unit>
```

**Override a Unit's Configuration**

```console
$ sudo systemctl edit <unit>
```

**Reload Unit Definitions**

```console
$ sudo systemctl daemon-reload
```

#### Logs

**Read a Unit's Logs**

```console
$ journalctl -u <unit>
```

**Follow a Unit's Logs**

```console
$ journalctl -u <unit> -n 100 -f
```

**Show Warnings and Above**

```console
$ journalctl -p warning
```

**Show Logs Since Last Boot**

```console
$ journalctl -b
```

#### Processes

**List All Processes**

```console
$ ps aux
```

**Find Processes by Name**

```console
$ pgrep -af '<pattern>'
```

**Ask a Process to Terminate**

```console
$ kill -TERM <pid>
```

#### Network and DNS

**Find What Is Listening on a Port**

```console
$ sudo lsof -nP -i :443
```

**Show Network Interfaces and Addresses**

```console
$ ip addr
```

**List Listening Sockets**

```console
$ sudo ss -tulpn
```

**Check DNS Resolver Configuration**

```console
$ resolvectl status
```

#### System Info, Packages and Boot

**Show Your User and Group IDs**

```console
$ id
```

**Install a Package**

```console
$ sudo apt install <package>
```

**Check the System Clock and Time Zone**

```console
$ timedatectl
```

**Find What Is Slowing Down Boot**

```console
$ systemd-analyze blame
```

### Shell and Coreutils

The full [Shell and Coreutils manual](/docs/shell_coreutils/) explains each of these.

#### Output Redirection and Logging

**Check the Last Command's Exit Code**

```console
$ echo $?
```

**Append a Timestamped Line to a Log**

```console
$ echo "deploy at $(date -Iseconds)" >> deploy.log
```

**Redirect Stdout and Stderr to One File**

```console
$ ./build.sh > build.log 2>&1
```

**Discard All Output**

```console
$ noisy-command > /dev/null 2>&1
```

**Tee Output to a File**

```console
$ ./build.sh 2>&1 | tee build.log
```

**Write a Root-Owned File via sudo**

```console
$ echo 'net.ipv4.ip_forward = 1' | sudo tee /etc/sysctl.d/90-forward.conf
```

**Expand a Variable in a String**

```console
$ echo "Deploying $app_name to $(hostname)"
```

#### Reading Files

**Show the First Lines of a File**

```console
$ head -n 20 app.log
```

**Show the Last Lines of a File**

```console
$ tail -n 50 app.log
```

**Follow a File as It Grows**

```console
$ tail -F app.log
```

**Count Lines in a File**

```console
$ wc -l app.log
```

#### Finding and Deleting Files

**Find Files by Name**

```console
$ find . -name '*.log'
```

**Find Files Older Than N Days**

```console
$ find /var/log -type f -mtime +7
```

**Run a Command on Every Matching File**

```console
$ find . -name '*.sh' -exec chmod +x {} \;
```

**Delete Matching Files**

Warning: Deletes every matching file permanently.

```console
$ find /tmp/build -type f -name '*.tmp' -delete
```

**Search Inside Found Files Safely**

```console
$ find . -name '*.log' -print0 | xargs -0 grep -l 'FATAL'
```

#### Searching with grep

**Search Recursively for a Pattern**

```console
$ grep -r 'deprecated' ./src
```

**Search Case-Insensitively**

```console
$ grep -i 'error' app.log
```

**Show Line Numbers for Matches**

```console
$ grep -n 'panic' app.log
```

**Show Context Around a Match**

```console
$ grep -C 3 'panic' app.log
```

**Print Only Matching Lines**

```console
$ sed -n '/ERROR/p' app.log
```

#### Editing and Extracting with sed and awk

**Replace Every Match on Each Line**

```console
$ sed 's/foo/bar/g' input.txt
```

**Edit a File with a Backup**

```console
$ sed -i.bak 's/foo/bar/g' config.ini
```

**Print a Range of Lines**

```console
$ sed -n '10,20p' app.log
```

**Print Specific Columns**

```console
$ awk '{print $1, $3}' data.txt
```

**Set a Custom Field Delimiter**

```console
$ awk -F: '{print $1}' /etc/passwd
```

**Sum a Column**

```console
$ awk -F, '{sum += $2} END {print sum}' data.csv
```

**Count Occurrences by Field**

```console
$ awk '{count[$1]++} END {for (k in count) print count[k], k}' access.log
```

#### Sorting, Counting and Field Extraction

**Count Duplicate Lines**

```console
$ sort names.txt | uniq -c
```

**Rank Values by Frequency**

```console
$ cut -d' ' -f1 access.log | sort | uniq -c | sort -rn | head
```

**Extract Specific Fields**

```console
$ cut -d: -f1,3 /etc/passwd
```

**Translate Character Case**

```console
$ echo 'Hello World' | tr '[:lower:]' '[:upper:]'
```

**Diff the Sorted Output of Two Commands**

```console
$ diff <(sort file1.txt) <(sort file2.txt)
```

#### Process and Job Control

**Run a Command per Input Line**

```console
$ xargs -I{} ssh {} uptime < hosts.txt
```

**List Background Jobs**

```console
$ jobs
```

**Run a Command Immune to Hangup**

```console
$ nohup ./long-task.sh > task.log 2>&1 &
```

**Trace a Script's Execution**

```console
$ bash -x <script>.sh
```

#### Script Checks

**Lint a Shell Script**

```console
$ shellcheck <script>.sh
```

**Locate a Command's Binary**

```console
$ command -v <cmd>
```

**Check the Maximum Argument List Size**

```console
$ getconf ARG_MAX
```

### `tmux`

The full [tmux manual](/docs/tmux/) explains each of these.

#### Install and Sessions

**Check the tmux Version**

```console
$ tmux -V
```

**List Sessions**

```console
$ tmux ls
```

**Start a Named Session**

```console
$ tmux new -s <session>
```

**Attach or Create a Session**

```console
$ tmux new -A -s <session>
```

**Attach to a Session**

```console
$ tmux attach -t <session>
```

**Reattach and Detach Other Clients**

```console
$ tmux attach -d -t <session>
```

#### Windows and Panes

**Open a New Window**

```console
$ tmux new-window -t <session> -n <name>
```

**Split the Window into Panes**

```console
$ tmux split-window -t <session> -h
```

**Send Keystrokes to a Pane**

```console
$ tmux send-keys -t <session>:<window>.<pane> '<command>' Enter
```

**Capture a Pane's Contents**

```console
$ tmux capture-pane -p -t <session>:<window>.<pane>
```

#### Configuration and Cleanup

**Reload the Configuration File**

```console
$ tmux source-file ~/.tmux.conf
```

**Kill a Session**

Warning: Ends every process running in that session.

```console
$ tmux kill-session -t <session>
```

**Kill the tmux Server**

Warning: Ends all sessions and every process running inside them.

```console
$ tmux kill-server
```

## Engineering Practice

### PR Review

The full [PR Review manual](/docs/pr_review/) explains each of these.

#### Review a Pull Request

**View a Pull Request's Details**

```console
$ gh pr view <n> -R <owner>/<repo>
```

**Check Required CI Status**

```console
$ gh pr checks <n> -R <owner>/<repo> --required
```

**See the Shape of a Diff**

```console
$ git diff --stat origin/main...refs/pr/<n>
```

**Diff Only the Test Changes**

```console
$ git diff origin/main...refs/pr/<n> -- '*test*'
```

**Find Every Caller of a Symbol**

```console
$ git grep -n '<symbol>' origin/main
```

**Build the Merged Tree in a Worktree**

```console
$ git worktree add --detach ../pr-<n>-merged origin/main
```

### Executable Standards

The full [Executable Standards manual](/docs/executable_standards/) explains each of these.

#### Policy Enforcement Tools

**Install pre-commit**

```console
$ pipx install pre-commit==<version>
```

**Install the Git Hooks**

```console
$ pre-commit install
```

**Run the Policy's Own Tests**

```console
$ conftest verify --policy policy
```

**Lint a GitHub Actions Workflow**

```console
$ actionlint .github/workflows/<workflow>.yml
```

### Testing

The full [Testing manual](/docs/testing/) explains each of these.

#### Run Tests and Linters

**Run All Go Tests**

```console
$ go test ./...
```

**Run Tests with Race Detection and Shuffle**

```console
$ go test -race -shuffle=on ./...
```

**Run Python Tests Quietly**

```console
$ pytest -q
```

**Lint a Shell Script**

```console
$ shellcheck <script>.sh
```

**Generate a Coverage Profile**

```console
$ go test -coverprofile=cover.out ./...
```

**Validate Terraform Configuration**

```console
$ terraform validate
```

### Software Teams

The full [Software Teams manual](/docs/software_teams/) explains each of these.

#### Code Ownership History

**Find Who Has Changed a Path Recently**

```console
$ git shortlog -sn --since="12 months ago" HEAD -- <path>
```

### Open Source Repos

The full [Open Source Repos manual](/docs/open_source_repos/) explains each of these.

#### Signing and Releases

**Sign Off a Commit for DCO**

```console
$ git commit -s -m "<message>"
```

**Create a Signed Tag**

```console
$ git tag -s <version> -m "<version>"
```

**Publish a Release from a Verified Tag**

```console
$ gh release create <version> --verify-tag --generate-notes
```

**Sign a Release Manifest**

```console
$ cosign sign-blob --yes --bundle SHA256SUMS.sigstore.json SHA256SUMS
```

**Verify a Build Attestation**

```console
$ gh attestation verify <file> --repo <owner>/<repo>
```

**Check a Commit's Signature**

```console
$ git log -1 --show-signature
```

### CNCF Landscape

The full [CNCF Landscape manual](/docs/cncf_landscape/) explains each of these.

#### Helm and Kubernetes Checks

**Check the Helm Version**

```console
$ helm version --short
```

**List Deployments with Their Images**

```console
$ kubectl get deployments -n <namespace> -o 'custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

**Check Whether a Repository Is Still Maintained**

```console
$ curl -s https://api.github.com/repos/<owner>/<repo> | jq '{archived, pushed_at}'
```

**Check Pod Resource Usage**

```console
$ kubectl top pods -n <namespace>
```

## AI and Agents

### LLMs and Agents

The full [LLMs and Agents manual](/docs/llms_agents/) explains each of these.

#### Local Model Management

**List Loaded Models**

```console
$ ollama ps
```

**List Models from the API**

```console
$ curl -s http://localhost:11434/v1/models
```

**Read a Compose Service's Logs**

```console
$ docker compose logs <service>
```

### Generative AI on Kubernetes

The full [Generative AI on Kubernetes manual](/docs/genai_kubernetes/) explains each of these.

#### GPU and Container Checks

**Check GPU Memory Usage**

```console
$ nvidia-smi -q -d MEMORY
```

**Check GPU Capacity Across Nodes**

```console
$ kubectl describe nodes | grep -E "^Name:|nvidia.com/gpu"
```

**Read a Crashed Container's Previous Logs**

```console
$ kubectl -n <namespace> logs deploy/<name> --previous --tail=50
```

### MCP Agents

The full [MCP Agents manual](/docs/mcp_agents/) explains each of these.

#### MCP Server Discovery

**List an MCP Server's Tools**

```console
$ npx -y @modelcontextprotocol/inspector@<version> --cli <command> --method tools/list
```

**Search the MCP Server Registry**

```console
$ curl -s 'https://registry.modelcontextprotocol.io/v0.1/servers?search=<query>&limit=5'
```

### Harnesses, Graphs, and Loops

The full [Harnesses, Graphs, and Loops manual](/docs/agent_harnesses/) explains each of these.

#### Temporal Workflow Inspection

**Show a Temporal Workflow's History**

```console
$ temporal workflow show -w <workflow-id>
```

**Check Workers Polling a Task Queue**

```console
$ temporal task-queue describe --task-queue <queue>
```

## When It Breaks

When something fails, start with these commands, chosen by symptom. Each one also appears on its tool's shelf above, and its manual explains how to read the result.

### A Host or Service Cannot Be Reached

Climb the connectivity ladder: the gateway, the route, the port, then the protocol. The first test that fails names the broken layer.

**Ping the Gateway**

```console
$ ping -c 4 10.0.0.1
```

**Show the Route to an Address**

```console
$ ip route get 10.20.30.40
```

**Test if a TCP Port Is Open**

```console
$ nc -zv 10.0.0.5 443
```

**Test an HTTPS Endpoint with curl**

```console
$ curl -v --connect-timeout 3 -o /dev/null https://portal.example.org/
```

### A Name Does Not Resolve

Check which resolver the host uses, then ask a DNS server directly, then ask the way applications do.

**Show DNS Resolver Status**

```console
$ resolvectl status
```

**Look Up an Address with dig**

```console
$ dig +short @10.0.0.53 portal.example.org
```

**Resolve a Host via the System Resolver**

```console
$ getent hosts portal.example.org
```

### A Pod Will Not Start or Keeps Restarting

The events say why the pod is stuck; the previous container's log says why it crashed.

**Describe a Pod's Scheduling and Events**

```console
$ kubectl -n <namespace> describe pod <pod>
```

**Read a Crashed Container's Previous Log**

```console
$ kubectl -n <namespace> logs <pod> -c <container> --previous --tail=100
```

**List Recent Events in a Namespace**

```console
$ kubectl events -n <namespace>
```

### A Service on a Linux Host Is Down

Find the failed unit, read its status, then read its log.

**List Failed systemd Units**

```console
$ systemctl --failed --no-pager
```

**Check a Unit's Status**

```console
$ systemctl status <unit>
```

**Follow a Unit's Logs**

```console
$ journalctl -u <unit> -n 100 -f
```

### A Disk Is Full

Find the full filesystem, then the directory that filled it.

**Check Disk Space Usage**

```console
$ df -h
```

**Find What Is Using Disk Space**

```console
$ sudo du -xh -d1 /var | sort -h
```

### A Certificate Is Rejected

See what the server sends, check the dates, then check the chain.

**Show the Full Chain a Server Sends**

```console
$ openssl s_client -connect portal.example.test:443 -servername portal.example.test -showcerts </dev/null
```

**Print a Certificate's Expiry Date**

```console
$ openssl x509 -in <cert.pem> -noout -enddate
```

**Verify a Certificate with an Intermediate**

```console
$ openssl verify -CAfile <ca.pem> -untrusted <intermediate.pem> <cert.pem>
```

### You Are Not Sure Which Cluster You Are On

Check before any change. Most cluster accidents start in the wrong context.

**Check the Current kubectl Context**

```console
$ kubectl config current-context
```

**Show the Active Cluster and User**

```console
$ kubectl config view --minify
```

## Quick Reference

The commands most engineers type every day, from the shelves above:

| Task | Command | Manual |
| --- | --- | --- |
| List pods in all namespaces | `kubectl get pods -A` | [Kubernetes](/docs/kubernetes/) |
| Follow a pod's logs | `kubectl logs <pod> -f --tail=100` | [Kubernetes](/docs/kubernetes/) |
| Open a shell in a container | `kubectl exec -it <pod> -- sh` | [Kubernetes](/docs/kubernetes/) |
| Apply a manifest | `kubectl apply -f <file.yaml>` | [Kubernetes](/docs/kubernetes/) |
| Roll back a Deployment | `kubectl rollout undo deployment/<name>` | [Kubernetes](/docs/kubernetes/) |
| List releases in all namespaces | `helm list -A` | [Helm](/docs/helm/) |
| List running containers | `docker ps` | [Docker](/docs/docker/) |
| Show status with branch info | `git status -sb` | [Git](/docs/git/) |
| Push a new branch and set upstream | `git push -u origin <branch>` | [Git](/docs/git/) |
| Connect to a server | `ssh <user>@<host>` | [SSH](/docs/ssh/) |
| Test if a TCP port is open | `nc -zv 10.0.0.5 443` | [Networking](/docs/networking/) |
| List listening sockets with process names | `sudo ss -ltnp` | [Networking](/docs/networking/) |
| Follow a unit's logs | `journalctl -u <unit> -n 100 -f` | [Linux and systemd](/docs/linux_systemd/) |
| Check disk space usage | `df -h` | [Linux and systemd](/docs/linux_systemd/) |
| Print a certificate's expiry date | `openssl x509 -in <cert.pem> -noout -enddate` | [TLS and Certificates](/docs/tls_certificates/) |
| Read a value from YAML | `yq '.spec.replicas' <file>` | [jq and yq](/docs/jq_yq/) |

## Sources

Each tool's manual lists the sources for its own commands. These are the official references for the tools that fill most of this book:

- [Kubernetes: kubectl reference](https://kubernetes.io/docs/reference/kubectl/): kubectl commands and flags.
- [Git reference manual](https://git-scm.com/docs): git commands and options.
- [Docker CLI reference](https://docs.docker.com/reference/cli/docker/): docker commands.
- [Helm commands](https://helm.sh/docs/helm/): helm commands and flags.
- [The Linux man-pages project](https://man7.org/linux/man-pages/): ip, ss, ping and the other Linux networking and process tools.
- [systemd manual pages](https://www.freedesktop.org/software/systemd/man/latest/): systemctl, journalctl and resolvectl.
- [OpenSSL command documentation](https://docs.openssl.org/master/man1/): openssl x509, req, verify and s_client.
- [GNU Coreutils manual](https://www.gnu.org/software/coreutils/manual/): the core shell utilities.

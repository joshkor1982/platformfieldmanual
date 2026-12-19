---
title: "Command Bible Volume 1 Field Manual"
description: "Command Bible Volume 1, Clusters, Containers and Networks: its everyday commands, one line each under a label that says what it does."
sidebar:
  label: "Command Bible Volume 1"
  order: 139
---

Download the [Command Bible Volume 1 PDF](/field-manuals/command_bible_volume_1.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible_volume_1.epub) for an e-reader, or get the whole book from [the Command Bible](/docs/command_bible/).

## About This Manual

This is volume 1 of 5 of [the Command Bible](/docs/command_bible/), the library with the prose taken out. It holds 868 everyday commands from 36 manuals on these shelves: Start Here; Orchestration and Management; Runtime; Networking. Each command sits under a short label that says what it does, and each tool's section links its full manual, which explains the why, the setup and the rare cases.

The Command Bible's first page explains how to read an entry, lists every tool by volume, and holds the commands to start with when something breaks. In short: `$ ` is the prompt, words in angle brackets such as `<pod>` are placeholders for your own values, and a warning line comes before every command that deletes or overwrites something. This volume matches the library's edition 1.13.1, verified against its manuals on 2026-12-18.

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

**Print Only the Daemon Version**

```console
$ docker version --format '{{.Server.Version}}'
```

**Print Daemon Version, OS and Architecture**

```console
$ docker info --format '{{.ServerVersion}} {{.OperatingSystem}} {{.Architecture}}'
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

**Build With a Fresh Base Image**

```console
$ docker build --pull -t <name>:<tag> .
```

**Build One Stage of a Dockerfile**

```console
$ docker build --target test -t <name>:test .
```

**Show Full Build Output**

```console
$ docker build --progress=plain -t <name>:<tag> .
```

**Build for Another Architecture**

```console
$ docker build --platform linux/arm64 -t <name>:<tag> .
```

**Pull Another Architecture's Variant**

```console
$ docker pull --platform linux/arm64 <image>
```

**Show an Image's Entrypoint, Command and User**

```console
$ docker image inspect --format '{{json .Config.Entrypoint}} {{json .Config.Cmd}} {{json .Config.User}}' <name>:<tag>
```

**List Images in a Script-Friendly Form**

```console
$ docker images --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}'
```

**List Dangling Images**

```console
$ docker images --filter dangling=true
```

**Remove One Image**

```console
$ docker rmi <name>:<tag>
```

**Create a Stopped Container to Copy From**

```console
$ docker create --name extract <image>
```

**Copy a File Out of the Stopped Container**

```console
$ docker cp extract:<path> ./
```

#### Build for Several Architectures

**List Builders and Their Platforms**

```console
$ docker buildx ls
```

**Register QEMU Emulators**

Warning: This runs a privileged container that registers emulators for every process on the host.

```console
$ docker run --privileged --rm tonistiigi/binfmt --install all
```

**Create a Multi-Platform Builder**

```console
$ docker buildx create --name multiarch --driver docker-container --use --bootstrap
```

**Build and Push for x86 and ARM**

```console
$ docker buildx build --platform linux/amd64,linux/arm64 -t registry.example.test/<name>:<tag> --push .
```

**Build One Platform Into the Local Store**

```console
$ docker buildx build --platform linux/arm64 -t <name>:<tag> --load .
```

**Inspect a Multi-Platform Image**

```console
$ docker buildx imagetools inspect registry.example.test/<name>:<tag>
```

**Test a Foreign Variant Under Emulation**

```console
$ docker run --rm --platform linux/arm64 <name>:<tag> uname -m
```

**Switch Back to the Default Builder**

```console
$ docker buildx use default
```

#### Move Images Offline

**Save Images to a Tar**

```console
$ docker save -o images.tar <name>:<tag> <other>:<tag>
```

**Save a Compressed Image**

```console
$ docker save <name>:<tag> | gzip > image.tar.gz
```

**Load Images From a Tar**

```console
$ docker load -i images.tar
```

**Checksum the Archive**

```console
$ sha256sum images.tar
```

**Stream an Image to a Host Over SSH**

```console
$ docker save <name>:<tag> | ssh <user>@<host> docker load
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

**Run a Tool Against the Current Folder**

```console
$ docker run --rm -v "$PWD":/work -w /work <image> <command>
```

**Run a Tool as Your Own User**

```console
$ docker run --rm --user "$(id -u):$(id -g)" -v "$PWD":/work -w /work <image> <command>
```

**Override the Entrypoint**

```console
$ docker run --rm --entrypoint <command> <image> --help
```

**Run With No Network**

```console
$ docker run --rm --network none <image> <command>
```

**Reach the Host From a Container**

```console
$ docker run -d --add-host host.docker.internal:host-gateway <image>
```

**Label a Container**

```console
$ docker run -d --label <key>=<value> <image>
```

**Remove Every Container With a Label**

Warning: This force-removes every container that carries the label.

```console
$ docker rm -f $(docker ps -aq --filter label=<key>=<value>)
```

#### List and Filter Containers

**Show a Short Container Table**

```console
$ docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

**Print Container Names Only**

```console
$ docker ps --format '{{.Names}}'
```

**Print Containers as JSON**

```console
$ docker ps --format json
```

**List Exited Container IDs**

```console
$ docker ps -aq --filter status=exited
```

**List Containers From One Image**

```console
$ docker ps -a --filter ancestor=<image>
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

**Run a Command as Root**

```console
$ docker exec -u 0 <name> <command>
```

**Feed a Local File Into a Container**

```console
$ docker exec -i <name> sh -c 'cat > /tmp/config.yaml' < config.yaml
```

**Run a Command in the Background**

```console
$ docker exec -d <name> <command>
```

**List Processes in a Container**

```console
$ docker top <name>
```

**Show Recent Logs**

```console
$ docker logs --since 10m <name>
```

**Search Logs Including Standard Error**

```console
$ docker logs <name> 2>&1 | grep -i error
```

**Restart a Container**

```console
$ docker restart <name>
```

**Reload a Daemon's Configuration**

```console
$ docker kill -s HUP <name>
```

**Change a Restart Policy**

```console
$ docker update --restart unless-stopped <name>
```

**Stop All Running Containers**

Warning: This stops every running container on the host.

```console
$ docker stop $(docker ps -q)
```

#### Inspect and Debug

**Print the Exit Code and OOM Flag**

```console
$ docker inspect --format '{{.State.ExitCode}} {{.State.OOMKilled}}' <name>
```

**Show a Container's Mounts**

```console
$ docker inspect --format '{{json .Mounts}}' <name>
```

**Show Network Mode and Restart Policy**

```console
$ docker inspect --format '{{.HostConfig.NetworkMode}} {{.HostConfig.RestartPolicy.Name}}' <name>
```

**Print a Container's Labels With jq**

```console
$ docker inspect <name> | jq '.[0].Config.Labels'
```

**Print a Container's Host PID**

```console
$ docker inspect --format '{{.State.Pid}}' <name>
```

**List Sockets With the Host's Tools**

```console
$ sudo nsenter -t <pid> -n ss -ltn
```

**Join a Tool Container to Another's Network**

```console
$ docker run --rm -it --network container:<name> busybox sh
```

#### Networks

**Create a Network**

```console
$ docker network create <net>
```

**List Networks With Drivers**

```console
$ docker network ls --format '{{.Name}} {{.Driver}}'
```

**Create an Internal Network**

```console
$ docker network create --internal <net>
```

**Create a Network With a Chosen Subnet**

```console
$ docker network create --subnet 172.30.0.0/24 <net>
```

**Attach a Container to a Network**

```console
$ docker network connect <net> <name>
```

**Add a DNS Alias on a Network**

```console
$ docker network connect --alias <alias> <net> <name>
```

**List a Network's Containers**

```console
$ docker network inspect <net> --format '{{range .Containers}}{{.Name}} {{end}}'
```

**Detach a Container From a Network**

```console
$ docker network disconnect <net> <name>
```

**Remove a Network**

```console
$ docker network rm <net>
```

**Remove Unused Networks**

```console
$ docker network prune
```

#### Volumes

**Create a Volume**

```console
$ docker volume create <vol>
```

**List Volume Names**

```console
$ docker volume ls -q
```

**List Unused Volumes**

```console
$ docker volume ls --filter dangling=true
```

**Find a Volume on the Host**

```console
$ docker volume inspect <vol> --format '{{.Mountpoint}}'
```

**Remove a Volume**

Warning: This deletes the volume's data permanently.

```console
$ docker volume rm <vol>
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

**Log In With a Token From a File**

```console
$ docker login registry.example.test --username <user> --password-stdin < token.txt
```

#### Copy Images Between Registries

**Copy a Registry Image to a Tar**

```console
$ skopeo copy docker://nginx:1.27 docker-archive:nginx.tar:nginx:1.27
```

**Copy Every Architecture Between Registries**

```console
$ skopeo copy --all docker://<src-image> docker://registry.example.test/<image>
```

**Print a Remote Image's Digest**

```console
$ skopeo inspect --format '{{.Digest}}' docker://nginx:1.27
```

**Show a Remote Manifest**

```console
$ skopeo inspect --raw docker://nginx:1.27
```

**Copy an ARM Image From an x86 Machine**

```console
$ skopeo --override-arch arm64 copy docker://nginx:1.27 docker-archive:nginx-arm64.tar:nginx:1.27
```

**Copy a Repository to Removable Media**

```console
$ skopeo sync --src docker --dest dir --scoped registry.example.test/<repo> /media/usb
```

**Mirror an Image With crane**

```console
$ crane copy <src-image> registry.example.test/<image>
```

**Mirror Every Tag With crane**

```console
$ crane copy --all-tags <src-repo> registry.example.test/<repo>
```

**List a Repository's Tags**

```console
$ crane ls <repo>
```

**Print an Image's Digest With crane**

```console
$ crane digest <image>
```

**Show an Image's Config With crane**

```console
$ crane config <image> | jq .config
```

**Pull One Platform to a Tar With crane**

```console
$ crane pull --platform linux/amd64 <image> image.tar
```

**Push a Tar With crane**

```console
$ crane push image.tar registry.example.test/<image>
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

**Start and Wait for Healthy**

```console
$ docker compose up -d --wait
```

**Pull Newer Images for a Stack**

```console
$ docker compose pull
```

**Run a One-Off Command in a Service**

```console
$ docker compose run --rm <service> <command>
```

**Run a One-Off Command in a Script**

```console
$ docker compose run --rm -T <service> <command>
```

**List Compose Projects**

```console
$ docker compose ls
```

**List the Services in a File**

```console
$ docker compose config --services
```

**Validate and Print the Merged File**

```console
$ docker compose config
```

**Take Down a Stack and Its Orphans**

```console
$ docker compose down --remove-orphans
```

#### Remote Engines

**Run One Command on a Remote Engine**

```console
$ docker -H ssh://<user>@<host> ps
```

**Save a Remote Engine as a Context**

```console
$ docker context create <context> --docker host=ssh://<user>@<host>
```

**Run One Command in a Context**

```console
$ docker --context <context> ps
```

**Switch to a Context**

```console
$ docker context use <context>
```

**List Contexts**

```console
$ docker context ls
```

**Show the Current Context**

```console
$ docker context show
```

#### Disk Usage and Cleanup

**Show Docker Disk Usage**

```console
$ docker system df
```

**Show Disk Usage per Object**

```console
$ docker system df -v
```

**Remove Stopped Containers**

```console
$ docker container prune
```

**Remove Old Stopped Containers**

```console
$ docker container prune --filter until=24h
```

**Remove Old Build Cache**

```console
$ docker builder prune --filter until=48h
```

**Remove Unused Images Older Than a Week**

Warning: Hosts without registry access cannot pull removed images back.

```console
$ docker image prune -a --filter until=168h
```

**Remove All Unused Volumes**

Warning: This deletes unused named volumes and their data.

```console
$ docker volume prune --all
```

**Reclaim All Unused Docker Disk Space**

Warning: Deletes every stopped container, unused network, unused image and anonymous volume, and the build cache.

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

**List Images in a Script-Friendly Form**

```console
$ podman images --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}'
```

**Show This User's Storage Directory**

```console
$ podman info --format '{{.Store.GraphRoot}}'
```

**Save an Image to a Tar**

```console
$ podman save -o image.tar <name>:<tag>
```

**Save Several Images to One Tar**

```console
$ podman save -m -o images.tar <image> <other-image>
```

**Load Images From a Tar**

```console
$ podman load -i image.tar
```

**Copy an Image to Another Host Over SSH**

```console
$ podman image scp <name>:<tag> <user>@<host>::
```

#### Multi-Architecture and Skopeo

**Install QEMU Emulators on Fedora or RHEL**

```console
$ sudo dnf install qemu-user-static
```

**Build x86 and ARM Into a Manifest List**

```console
$ podman build --platform linux/amd64,linux/arm64 --manifest <name>:<tag> .
```

**Inspect a Manifest List**

```console
$ podman manifest inspect <name>:<tag>
```

**Push a Manifest List**

```console
$ podman manifest push --all <name>:<tag> docker://registry.example.test/<name>:<tag>
```

**Push a Local Image With Skopeo**

```console
$ skopeo copy containers-storage:localhost/<name>:<tag> docker://registry.example.test/<name>:<tag>
```

**Copy Every Architecture Between Registries**

```console
$ skopeo copy --all docker://<src-image> docker://registry.example.test/<image>
```

**Copy a Registry Image to an OCI Archive**

```console
$ skopeo copy docker://docker.io/library/nginx:1.27 oci-archive:nginx.tar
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

**List Root's Containers Too**

```console
$ sudo podman ps -a
```

**Print Names, Images and Status**

```console
$ podman ps -a --format '{{.Names}} {{.Image}} {{.Status}}'
```

**Show Published Ports**

```console
$ podman ps --format '{{.Names}} {{.Status}} {{.Ports}}'
```

**Show Each Container's Pod**

```console
$ podman ps --pod
```

**Replace a Container of the Same Name**

```console
$ podman run -d --replace --name <name> <image>
```

**Test Whether a Container Exists**

```console
$ podman container exists <name>
```

#### Inspect and Debug

**Show the Last 100 Log Lines**

```console
$ podman logs --tail 100 <name>
```

**List Processes in a Container**

```console
$ podman top <name>
```

**Snapshot Resource Use**

```console
$ podman stats --no-stream
```

**Print State and Exit Code**

```console
$ podman inspect <name> --format '{{.State.Status}} {{.State.ExitCode}}'
```

**Print the Network Mode**

```console
$ podman inspect <name> --format '{{.HostConfig.NetworkMode}}'
```

**Run a Health Check Now**

```console
$ podman healthcheck run <name>
```

**Show Recent Events**

```console
$ podman events --since 10m --stream=false
```

**Print a Container's Host PID**

```console
$ podman inspect <name> --format '{{.State.Pid}}'
```

**List Sockets With the Host's Tools**

```console
$ sudo nsenter -t <pid> -n ss -ltn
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

**List Network Names Only**

```console
$ podman network ls --format '{{.Name}}'
```

**Create an Internal Network**

```console
$ podman network create --internal <net>
```

**Create a Network With a Chosen Subnet**

```console
$ podman network create --subnet 10.89.20.0/24 <net>
```

**Attach a Container to a Network**

```console
$ podman network connect <net> <name>
```

**Remove a Network**

```console
$ podman network rm <net>
```

#### Quadlet and `systemd`

**Regenerate Quadlet Units**

```console
$ systemctl --user daemon-reload
```

**Start a Quadlet Service**

```console
$ systemctl --user start web.service
```

**Check a Quadlet Service**

```console
$ systemctl --user status web.service
```

**Follow a Quadlet Service's Log**

```console
$ journalctl --user -u web.service -f
```

**Show the Generated Unit**

```console
$ systemctl --user cat web.service
```

**Restart a Quadlet Service**

```console
$ systemctl --user restart web.service
```

**List Quadlets**

```console
$ podman quadlet list
```

**Print a Quadlet File**

```console
$ podman quadlet print web.container
```

**Keep User Services Running After Logout**

```console
$ sudo loginctl enable-linger <user>
```

**Debug the Quadlet Generator**

```console
$ /usr/lib/systemd/system-generators/podman-system-generator --user --dryrun
```

**Stop a Quadlet Service**

```console
$ systemctl --user stop web.service
```

**Preview Auto-Updates**

```console
$ podman auto-update --dry-run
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

#### Cleanup

**Show Disk Usage**

```console
$ podman system df
```

**Remove Stopped Containers**

```console
$ podman container prune
```

**Remove Unused Images**

Warning: Hosts without registry access cannot pull removed images back.

```console
$ podman image prune -a
```

**Remove All Unused Volumes**

Warning: This deletes unused named volumes and their data.

```console
$ podman volume prune --all
```

**Remove Unused Networks**

```console
$ podman network prune
```

**Remove All Containers**

Warning: This force-removes every container for this user, running or not.

```console
$ podman rm -af
```

**Remove All Images**

Warning: This removes every image in this user's store.

```console
$ podman rmi -af
```

**List Volume Names Only**

```console
$ podman volume ls -q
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

**List IPv4 Addresses Only**

```console
$ ip -br -4 addr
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

**Show Detailed Error Counters**

```console
$ ip -s -s link show <interface>
```

**Watch Link and Address Changes**

```console
$ ip monitor link address
```

**Show the Neighbor Table**

```console
$ ip neigh
```

**Show the Neighbor Table for One Interface**

```console
$ ip neigh show dev <interface>
```

**Delete a Stale Neighbor Entry**

```console
$ sudo ip neigh del 10.0.0.50 dev <interface>
```

**Add an Address to an Interface**

```console
$ sudo ip addr add 10.0.0.5/24 dev <interface>
```

**Bring an Interface Up**

```console
$ sudo ip link set <interface> up
```

**Take an Interface Down**

Warning: Drops every connection that uses the interface, including your own session if you are connected through it.

```console
$ sudo ip link set <interface> down
```

**Set the MTU on an Interface**

```console
$ sudo ip link set <interface> mtu 1400
```

#### Physical Link and Wi-Fi

**Show Link Speed and Duplex**

```console
$ ethtool <interface>
```

**Show Network Card Counters**

```console
$ sudo ethtool -S <interface>
```

**Show the Network Card Driver**

```console
$ ethtool -i <interface>
```

**Read Kernel Messages for an Interface**

```console
$ sudo dmesg | grep -i <interface>
```

**List Wireless Interfaces**

```console
$ iw dev
```

**Show the Wi-Fi Network and Signal**

```console
$ iw dev <interface> link
```

**Scan for Wi-Fi Networks**

```console
$ sudo iw dev <interface> scan | grep -E 'SSID|signal'
```

**Check Wi-Fi Power Saving**

```console
$ iw dev <interface> get power_save
```

**Turn Off Wi-Fi Power Saving**

```console
$ sudo iw dev <interface> set power_save off
```

**List Radio Blocks**

```console
$ rfkill list
```

**Unblock Wi-Fi**

```console
$ sudo rfkill unblock wifi
```

**Show the Wi-Fi Regulatory Country**

```console
$ iw reg get
```

**List Wi-Fi Networks With NetworkManager**

```console
$ nmcli device wifi list
```

**Join a Wi-Fi Network With NetworkManager**

```console
$ sudo nmcli device wifi connect '<ssid>' --ask
```

#### Persistent Network Configuration

**List NetworkManager Devices**

```console
$ nmcli device status
```

**List systemd-networkd Links**

```console
$ networkctl list
```

**Check netplan Files for Errors**

```console
$ sudo netplan generate
```

**Try a netplan Change With Automatic Rollback**

```console
$ sudo netplan try
```

**Apply a netplan Change**

```console
$ sudo netplan apply
```

**List NetworkManager Connections**

```console
$ nmcli connection show
```

**Set a Fixed Address With NetworkManager**

```console
$ sudo nmcli connection modify <connection-name> ipv4.method manual ipv4.addresses 10.0.0.5/24 ipv4.gateway 10.0.0.1 ipv4.dns 10.0.0.53
```

**Activate a NetworkManager Connection**

```console
$ sudo nmcli connection up <connection-name>
```

#### macOS Interfaces

**List macOS Interface Names**

```console
$ ifconfig -l
```

**Map macOS Ports to Device Names**

```console
$ networksetup -listallhardwareports
```

**Show a macOS Interface**

```console
$ ifconfig en0
```

**Show a macOS Interface's Address**

```console
$ ipconfig getifaddr en0
```

**Show the Router DHCP Gave macOS**

```console
$ ipconfig getoption en0 router
```

**Show the macOS DHCP Lease**

```console
$ ipconfig getsummary en0
```

**Show a macOS Network Service**

```console
$ networksetup -getinfo "Wi-Fi"
```

**Set a Fixed Address on macOS**

```console
$ sudo networksetup -setmanual "<service>" 198.51.100.10 255.255.255.0 198.51.100.1
```

**Return a macOS Adapter to DHCP**

```console
$ sudo networksetup -setdhcp "<service>"
```

**Set a Temporary Address on macOS**

```console
$ sudo ipconfig set <interface> MANUAL 198.51.100.10 255.255.255.0
```

**Renew a DHCP Lease on macOS**

```console
$ sudo ipconfig set <interface> DHCP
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

**Show Routes in Every Table**

```console
$ ip route show table all
```

**Add a Static Route**

```console
$ sudo ip route add 10.20.0.0/16 via 10.0.0.1 dev <interface>
```

**Add a Route Out of an Interface**

```console
$ sudo ip route add 198.51.100.0/24 dev <interface>
```

**Add a Default Route**

```console
$ sudo ip route add default via 10.0.0.1
```

**Replace the Default Route**

```console
$ sudo ip route replace default via 10.0.0.2
```

**Show Policy Routing Rules**

```console
$ ip rule show
```

**Route a Source Network Through Its Own Table**

```console
$ sudo ip rule add from 10.0.2.0/24 lookup 100
```

**Test a Policy Routing Rule**

```console
$ ip route get 192.0.2.10 from 10.0.2.5
```

**Check IP Forwarding**

```console
$ sysctl net.ipv4.ip_forward
```

**Turn On IP Forwarding**

```console
$ sudo sysctl -w net.ipv4.ip_forward=1
```

**Show the Default Route on macOS**

```console
$ route -n get default
```

**Show the IPv4 Routing Table on macOS**

```console
$ netstat -rn -f inet
```

**Add a Route on macOS**

```console
$ sudo route -n add -net 198.51.100.0/24 10.0.0.1
```

**Add a Route Out of an Interface on macOS**

```console
$ sudo route -n add -net 198.51.100.0/24 -interface <interface>
```

#### DNS Lookups

**Show DNS Resolver Status**

```console
$ resolvectl status
```

**Show the DNS Servers for an Interface**

```console
$ resolvectl dns <interface>
```

**Look Up an Address with dig**

```console
$ dig +short @10.0.0.53 portal.example.org
```

**Query a DNS Server on Another Port**

```console
$ dig -p 5353 @10.0.0.53 portal.example.org +short +time=3
```

**Resolve a Host via the System Resolver**

```console
$ getent hosts portal.example.org
```

**Show the macOS Resolvers**

```console
$ scutil --dns
```

**Resolve a Name the Way macOS Applications Do**

```console
$ dscacheutil -q host -a name portal.example.org
```

**Flush the macOS DNS Cache**

```console
$ sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder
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

**Test the Path MTU on macOS**

```console
$ ping -c 3 -D -s 1472 10.0.0.1
```

**Test the Path MTU Over IPv6**

```console
$ ping -6 -c 3 -M do -s 1452 2001:db8::1
```

**Find the Path MTU Hop by Hop**

```console
$ tracepath -n 10.20.30.40
```

**Ping Once With a One Second Wait**

```console
$ ping -c 1 -W 1 10.0.0.1
```

**Ping Once With a Time Limit on macOS**

```console
$ ping -c 1 -t 1 10.0.0.1
```

**Run a Report Mode mtr Trace**

```console
$ mtr -rwbc 100 10.0.0.1
```

**Trace the Route to a Host**

```console
$ traceroute -n 10.20.30.40
```

**Trace With TCP to an Allowed Port**

```console
$ sudo traceroute -T -p 443 -n 10.20.30.40
```

**Test if a TCP Port Is Open**

```console
$ nc -zv 10.0.0.5 443
```

**Test a Port With a Timeout**

```console
$ nc -zv -w 3 10.0.0.5 22
```

**Test a Port With a Timeout on macOS**

```console
$ nc -zv -G 3 10.0.0.5 22
```

**Test a Port on an IPv6 Link-Local Address**

```console
$ nc -6 -zv -w 3 fe80::<suffix>%<interface> 22
```

**Test a Range of Ports**

```console
$ nc -zv -w 2 10.0.0.5 8000-8010
```

**Test if a UDP Port Is Open**

```console
$ nc -zuv 10.0.0.5 53
```

**Test an HTTPS Endpoint with curl**

```console
$ curl -v --connect-timeout 3 -o /dev/null https://portal.example.org/
```

#### Finding Machines on the Network

**Find the Hosts That Are Up on a Subnet**

```console
$ sudo nmap -sn 203.0.113.0/24
```

**Find the Hosts That Accept SSH**

```console
$ sudo nmap -p 22 --open 203.0.113.0/24
```

**Ping Every Address on a Subnet**

```console
$ for i in $(seq 1 254); do ping -c 1 -W 1 192.168.1.$i > /dev/null & done; wait
```

**Show the ARP Table on macOS**

```console
$ arp -an -i en0
```

**Filter Neighbors by Vendor Prefix**

```console
$ ip neigh | grep -i 'dc:a6:32'
```

**Find IPv6 Hosts on a Link**

```console
$ ping -6 -c 3 ff02::1%<interface>
```

**Show IPv6 Neighbors on a Link**

```console
$ ip -6 neigh show dev <interface>
```

**Find IPv6 Hosts on a Link on macOS**

```console
$ ping6 -c 3 -I <interface> ff02::1
```

**Show IPv6 Neighbors on macOS**

```console
$ ndp -an
```

**Reach a Host by Its mDNS Name**

```console
$ ping -c 3 <hostname>.local
```

**Watch a Booting Device Announce Itself**

```console
$ sudo tcpdump -ni <interface> -e 'arp or port 67 or port 68 or port 5353'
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

**List Listening UDP Sockets with Process Names**

```console
$ sudo ss -lunp
```

**List Established Connections with Processes**

```console
$ sudo ss -tnp
```

**Show Socket Summary Statistics**

```console
$ ss -s
```

**Show What Is Using a Port**

```console
$ sudo lsof -nP -i :443
```

**List UDP Sockets With lsof**

```console
$ sudo lsof -nP -iUDP
```

#### Packet Capture

**Capture Traffic for a Host**

```console
$ sudo tcpdump -ni <interface> host 10.0.0.5
```

**Capture Everything Except SSH**

```console
$ sudo tcpdump -ni <interface> not port 22
```

**Capture With MAC Addresses**

```console
$ sudo tcpdump -ni <interface> -e arp
```

**Capture Multicast Traffic**

```console
$ sudo tcpdump -ni <interface> 'ip multicast'
```

**Write a Capture to a File**

```console
$ sudo tcpdump -ni <interface> -c 1000 -w capture.pcap 'port 443'
```

**Capture for a Fixed Time**

```console
$ sudo timeout 60 tcpdump -ni <interface> -w capture.pcap 'udp port 5000'
```

**Capture in Hourly Files**

```console
$ sudo tcpdump -ni <interface> -G 3600 -W 12 -w 'capture-%Y%m%d-%H%M%S.pcap' 'udp port 5000'
```

**Keep a Ring Buffer Capture**

```console
$ sudo tcpdump -ni <interface> -C 100 -W 10 -w ring.pcap
```

**Read a Capture File**

```console
$ tcpdump -nr capture.pcap
```

**Count the Top Talkers in a Capture**

```console
$ tcpdump -nn -r capture.pcap | awk '{print $3, $5}' | sort | uniq -c | sort -rn | head -20
```

**Stream a Remote Capture Into Wireshark**

```console
$ ssh <user>@<host> 'sudo -n tcpdump -U -ni eth0 -w - not port 22' | wireshark -k -i -
```

#### Firewall Rules and NAT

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

**Create a NAT Table**

```console
$ sudo nft add table ip nat
```

**Add a Source NAT Chain**

```console
$ sudo nft add chain ip nat postrouting '{ type nat hook postrouting priority srcnat; }'
```

**Masquerade Traffic Leaving an Uplink**

```console
$ sudo nft add rule ip nat postrouting oifname "eth0" masquerade
```

**Remove the NAT Table**

Warning: Removes every rule in the table, and traffic that depends on them stops.

```console
$ sudo nft delete table ip nat
```

**Check Conntrack Usage**

```console
$ sysctl net.netfilter.nf_conntrack_count net.netfilter.nf_conntrack_max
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

**Time a Lookup Through the System Library**

```console
$ time getent ahosts www.example.org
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

**Query With DNSSEC Checking Off**

```console
$ dig +cd @<resolver> www.example.org
```

**Flush the DNS Cache**

```console
$ sudo resolvectl flush-caches
```

#### Checking Records After a Change

**Look Up a CNAME Record**

```console
$ dig +short CNAME www.example.org
```

**Look Up TXT Records**

```console
$ dig +short TXT example.org
```

**Look Up Mail Servers**

```console
$ dig +short MX example.org
```

**Look Up CAA Records**

```console
$ dig +short CAA example.org
```

**Look Up the Name for an Address**

```console
$ dig +short -x 192.0.2.10
```

**Ask an Authoritative Server Directly**

```console
$ dig +short A www.example.org @<authoritative-server>
```

**Compare the SOA Serial on Every Name Server**

```console
$ for ns in $(dig +short NS example.org); do echo "$ns $(dig +short SOA example.org @"$ns")"; done
```

**Check a DNS-01 Challenge Record**

```console
$ dig +short TXT _acme-challenge.www.example.org @<authoritative-server>
```

**Show the Remaining TTL on a Resolver**

```console
$ dig +noall +answer A www.example.org @<resolver>
```

#### Testing Resolvers

**Fail Fast in a Script**

```console
$ dig +short +timeout=2 +tries=1 @<resolver> www.example.org
```

**Query Over TCP**

```console
$ dig +tcp @<resolver> www.example.org
```

**Query a Server With nslookup**

```console
$ nslookup www.example.org <resolver>
```

**Query Over DNS over TLS**

```console
$ dig +tls @<resolver> www.example.org
```

**Query Over DNS over HTTPS**

```console
$ dig +https @<resolver> www.example.org
```

**Test Cluster DNS From a Throwaway Pod**

```console
$ kubectl run dnstest --rm -it --restart=Never --image=busybox:1.37 -- nslookup kubernetes.default.svc.cluster.local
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

**Run Several Commands in One Connection**

```console
$ ssh <user>@<host> 'hostname; uptime; df -h /'
```

**Connect Over an IPv6 Link-Local Address**

```console
$ ssh <user>@fe80::<suffix>%<interface>
```

**Use One Interface's Address as the Source**

```console
$ ssh -B <interface> <user>@<host>
```

**Show the Effective Client Config**

```console
$ ssh -G <host>
```

#### Host Keys

**Look Up a Host in known_hosts**

```console
$ ssh-keygen -F <host>
```

**Fetch a Host Key Without Logging In**

```console
$ ssh-keyscan -T 5 -t ed25519 <host>
```

**Fingerprint a Scanned Host Key**

```console
$ ssh-keyscan -t ed25519 <host> 2>/dev/null | ssh-keygen -lf -
```

**Fetch a Host Key on a Non Default Port**

```console
$ ssh-keyscan -p 2222 -t ed25519 <host>
```

**Remove a Host Key from known_hosts**

```console
$ ssh-keygen -R <host>
```

**Remove a Host Key for a Non Default Port**

```console
$ ssh-keygen -R '[<host>]:2222'
```

**Add a Verified Host Key to known_hosts**

```console
$ ssh-keyscan -t ed25519 <host> >> ~/.ssh/known_hosts
```

**Keep Lab Host Keys in Their Own File**

```console
$ ssh -o UserKnownHostsFile=~/.ssh/known_hosts_lab -o StrictHostKeyChecking=accept-new <user>@<host>
```

**Forget Every Lab Host Key**

Warning: Deletes every host key stored in the lab file.

```console
$ rm ~/.ssh/known_hosts_lab
```

**Check a Host Key Under One Alias**

```console
$ ssh -o HostKeyAlias=<name> <user>@<address>
```

#### Keys

**Generate an SSH Key**

```console
$ ssh-keygen -t ed25519 -C "you@example.org"
```

**Generate a Key Under Its Own File Name**

```console
$ ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_work -C "work key"
```

**Generate a Key Without a Passphrase for Automation**

```console
$ ssh-keygen -t ed25519 -f ~/.ssh/deploy_key -N "" -C "deploy key"
```

**Change a Key's Passphrase**

```console
$ ssh-keygen -p -f ~/.ssh/id_ed25519
```

**Show a Key Fingerprint**

```console
$ ssh-keygen -lf ~/.ssh/id_ed25519.pub
```

**Print the Public Key of a Private Key**

```console
$ ssh-keygen -y -f ~/.ssh/id_ed25519
```

**Fingerprint Every Key in authorized_keys**

```console
$ ssh-keygen -lf ~/.ssh/authorized_keys
```

**Fingerprint a User's GitHub Keys**

```console
$ curl -s https://github.com/<github-user>.keys | ssh-keygen -lf -
```

**Set Correct Permissions on a Private Key**

```console
$ chmod 600 ~/.ssh/id_ed25519
```

**Copy a Key to a Server**

```console
$ ssh-copy-id -i ~/.ssh/id_ed25519.pub <user>@<host>
```

**Copy a Key to a Server on Another Port**

```console
$ ssh-copy-id -p 2222 -i ~/.ssh/id_ed25519.pub <user>@<host>
```

**Install a Key Without ssh-copy-id**

```console
$ cat ~/.ssh/id_ed25519.pub | ssh <user>@<host> 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys'
```

**Test One Key Alone**

```console
$ ssh -o IdentitiesOnly=yes -i ~/.ssh/id_ed25519 <user>@<host>
```

**Test Key Login to GitHub**

```console
$ ssh -T git@github.com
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

**Add a Key to the Agent for Four Hours**

```console
$ ssh-add -t 4h ~/.ssh/id_ed25519
```

**List Keys Loaded in the Agent**

```console
$ ssh-add -l
```

**Print the Public Keys Held by the Agent**

```console
$ ssh-add -L
```

**Remove All Keys from the Agent**

Warning: Removes every key from the running agent.

```console
$ ssh-add -D
```

#### Jump Hosts

**Forward the Agent to a Remote Host**

```console
$ ssh -A <host>
```

**Connect Through a Jump Host**

```console
$ ssh -J bastion.example.org deploy@10.0.1.20
```

**Chain Through Two Jump Hosts**

```console
$ ssh -J bastion1.example.org,bastion2.example.org deploy@10.0.1.20
```

**Jump Through a Bastion on Another Port**

```console
$ ssh -J jumpuser@bastion.example.org:2222 deploy@10.0.1.20
```

**Jump and Forward a Port in One Command**

```console
$ ssh -N -J bastion.example.org -L 8443:localhost:443 deploy@10.0.1.20
```

**Skip a Configured Jump Host**

```console
$ ssh -o ProxyJump=none <host>
```

#### Tunnels and Forwarding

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

**Lend a Remote Host Your Internet Access**

```console
$ ssh -N -R 1080 -o ExitOnForwardFailure=yes <user>@<host>
```

**Run a Tunnel in the Background**

```console
$ ssh -fN -o ExitOnForwardFailure=yes -L 5432:localhost:5432 db-bastion
```

**Check a Shared SSH Connection**

```console
$ ssh -O check <host>
```

**Add a Forward to a Shared Connection**

```console
$ ssh -O forward -L 8080:localhost:80 <host>
```

**Close a Shared SSH Connection**

```console
$ ssh -O exit <host>
```

#### Remote Commands and Scripts

**Run a Remote Command That Needs sudo**

```console
$ ssh -t <user>@<host> 'sudo journalctl -u ssh -n 20'
```

**Test for Passwordless sudo**

```console
$ ssh <user>@<host> 'sudo -n true && echo "passwordless sudo works"'
```

**Run a Local Script on a Remote Host**

```console
$ ssh <user>@<host> 'bash -s' < ./setup.sh
```

**Pass Arguments to a Remote Script**

```console
$ ssh <user>@<host> 'bash -s -- --check' < ./setup.sh
```

**Run a Local Script as Root Remotely**

```console
$ ssh <user>@<host> 'sudo -n bash -s' < ./setup.sh
```

**Write a Root-Owned File Over SSH**

Warning: Replaces the whole contents of the remote file.

```console
$ ssh <user>@<host> 'sudo -n tee /etc/motd > /dev/null' < ./motd
```

**Test Key Login From a Script**

```console
$ ssh -o BatchMode=yes -o ConnectTimeout=10 <user>@<host> true
```

**Limit How Long a Remote Command Runs**

```console
$ timeout 60 ssh -o BatchMode=yes -o ConnectTimeout=10 <user>@<host> 'uptime'
```

**Wait for a Host to Come Back After a Reboot**

```console
$ until ssh -o BatchMode=yes -o ConnectTimeout=5 <user>@<host> true; do sleep 5; done
```

**Run a Command on a List of Hosts**

```console
$ while read -r host; do ssh -n -o BatchMode=yes -o ConnectTimeout=10 "$host" 'hostname; uptime'; done < hosts.txt
```

**Hide SSH Warnings in Script Output**

```console
$ ssh -o LogLevel=ERROR <user>@<host> 'hostname'
```

#### File Transfer

**Copy a File to a Server**

```console
$ scp <file> <user>@<host>:<path>
```

**Copy a File to a Server on Another Port**

```console
$ scp -P 2222 <file> <user>@<host>:<path>
```

**Copy a File From a Server**

```console
$ scp <user>@<host>:<path> .
```

**Copy a Directory to a Server**

```console
$ scp -r <dir> <user>@<host>:<path>
```

**Copy a File Through a Jump Host**

```console
$ scp -J bastion.example.org report.pdf deploy@10.0.1.20:/srv/reports/
```

**Copy a File to an IPv6 Link-Local Address**

```console
$ scp <file> '<user>@[fe80::<suffix>%<interface>]:/tmp/'
```

**Copy to an Old Device Without SFTP**

```console
$ scp -O <file> <user>@<host>:<path>
```

**Sync Files to a Server**

```console
$ rsync -av <dir>/ <user>@<host>:<path>
```

**Sync With a Port and Key**

```console
$ rsync -avz -e 'ssh -p 2222 -i ~/.ssh/id_ed25519_work' --exclude .git ./ <user>@<host>:<path>
```

**Sync Into a Root-Owned Directory**

Warning: Overwrites files with the same names on the server.

```console
$ rsync -az --rsync-path='sudo rsync' <dir>/ <user>@<host>:<path>
```

**Push a Directory Through tar**

Warning: Overwrites files with the same names in the target directory.

```console
$ tar -czf - -C ./site . | ssh <user>@<host> 'mkdir -p /srv/www && tar -xzf - -C /srv/www'
```

**Pull a Directory Through tar**

```console
$ ssh <user>@<host> 'tar -czf - -C /var/lib/app .' | tar -xzf - -C ./backup
```

**Pull a File Only Root Can Read**

```console
$ ssh <user>@<host> 'sudo -n cat /root/capture.pcap' > capture.pcap
```

**Checksum a Remote File**

```console
$ ssh <user>@<host> 'sudo -n sha256sum /root/capture.pcap'
```

#### Server Config

**Test the SSH Server Config**

```console
$ sudo sshd -t
```

**Show Effective Server Settings**

```console
$ sudo sshd -T
```

**Reload the SSH Server**

```console
$ sudo systemctl reload ssh
```

**Reload the SSH Server on RHEL**

```console
$ sudo systemctl reload sshd
```

**Run a Debug Server on a Spare Port**

```console
$ sudo /usr/sbin/sshd -d -p 2222
```

#### Troubleshooting

**Debug a Connection with Verbose Output**

```console
$ ssh -v <host>
```

**Debug With Full Detail**

```console
$ ssh -vvv <host>
```

**Allow an Old ssh-rsa Host Key for One Connection**

```console
$ ssh -o HostKeyAlgorithms=+ssh-rsa <user>@<host>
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

**Check for the Kernel Module**

```console
$ modinfo wireguard
```

**Derive a Public Key From a Private Key File**

```console
$ sudo cat /etc/wireguard/wg0.key | wg pubkey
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

**List WireGuard Interfaces**

```console
$ sudo wg show interfaces
```

**Show the Latest Handshake Times**

```console
$ sudo wg show wg0 latest-handshakes
```

**Show Transfer Stats**

```console
$ sudo wg show wg0 transfer
```

**Show Peer Endpoints**

```console
$ sudo wg show wg0 endpoints
```

**Watch the Tunnel Refresh**

```console
$ sudo watch -n 2 wg show wg0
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

**Show the Interface Type and MTU**

```console
$ ip -d link show wg0
```

**Check That the WireGuard Port Listens**

```console
$ ss -lun 'sport = :51820'
```

#### Changing Peers at Runtime

**Apply Peer Changes Without a Restart**

```console
$ sudo bash -c 'wg syncconf wg0 <(wg-quick strip wg0)'
```

**Add or Update a Peer at Runtime**

```console
$ sudo wg set wg0 peer <peer-public-key> allowed-ips 100.64.20.9/32 endpoint 203.0.113.40:51820
```

**Add a Prefix to a Peer**

```console
$ sudo wg set wg0 peer <peer-public-key> allowed-ips +198.51.100.0/24
```

**Route a Peer's Prefix Into the Tunnel**

```console
$ sudo ip route add 198.51.100.0/24 dev wg0
```

**Set a Keepalive for a Peer**

```console
$ sudo wg set wg0 peer <peer-public-key> persistent-keepalive 25
```

**Remove a Peer at Runtime**

Warning: Cuts the peer's tunnel at once, including any session through it.

```console
$ sudo wg set wg0 peer <peer-public-key> remove
```

#### Config Changes and Troubleshooting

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

**Turn On Kernel Module Debug Messages**

```console
$ echo 'module wireguard +p' | sudo tee /sys/kernel/debug/dynamic_debug/control
```

**Follow WireGuard Kernel Messages**

```console
$ sudo dmesg -w | grep wireguard
```

**Turn Off Kernel Module Debug Messages**

```console
$ echo 'module wireguard -p' | sudo tee /sys/kernel/debug/dynamic_debug/control
```

### NetBird

The full [NetBird manual](/docs/netbird/) explains each of these.

#### Install and Service

**Check the NetBird Version**

```console
$ netbird version
```

**Check the NetBird Service Status**

```console
$ systemctl status netbird --no-pager
```

**Register the Daemon as a Service**

```console
$ sudo netbird service install
```

**Start the NetBird Service**

```console
$ sudo netbird service start
```

**Show the Daemon Service State**

```console
$ sudo netbird service status
```

**Restart the NetBird Daemon**

```console
$ sudo netbird service restart
```

**Stop the NetBird Daemon**

Warning: Removes the wt0 interface and every mesh path through it.

```console
$ sudo netbird service stop
```

#### Connect and Check Status

**Connect to a Management Server**

```console
$ sudo netbird up --management-url https://netbird.example.com
```

**Enroll With a Setup Key File**

```console
$ sudo netbird up --management-url https://netbird.example.com --setup-key-file /run/netbird-setup-key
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

**Remove This Peer From Management**

Warning: Deletes this machine's peer record; it needs a new enrollment to rejoin.

```console
$ sudo netbird deregister
```

**Show the NetBird Interface Address**

```console
$ ip addr show wt0
```

#### Profiles

**List Profiles**

```console
$ netbird profile list
```

**Add a Profile**

```console
$ netbird profile add <profile-name>
```

**Connect With a Profile**

```console
$ netbird up --profile <profile-name> --management-url https://netbird.example.com
```

**Select the Active Profile**

```console
$ netbird profile select <profile-name>
```

**Remove a Profile**

Warning: Deletes the profile's saved configuration and its machine key for that account.

```console
$ netbird profile remove <profile-name>
```

**Show Who Owns Each Profile**

```console
$ sudo netbird profile list --show-owner
```

#### Filtering Status and Scripts

**Show Only Connected Peers**

```console
$ netbird status --detail --filter-by-status connected
```

**Show One Peer by Name**

```console
$ netbird status --detail --filter-by-names <peer-name>
```

**Show One Peer by Address**

```console
$ netbird status --detail --filter-by-ips 100.64.0.12
```

**Show Only Relayed Peers**

```console
$ netbird status --detail --filter-by-connection-type Relayed
```

**Show Status With Addresses Hidden**

```console
$ netbird status --detail --anonymize
```

**Print This Peer's Overlay Address**

```console
$ netbird status --ipv4
```

**Print the Status as JSON**

```console
$ netbird status --json
```

**Run a NetBird Health Probe**

```console
$ netbird status --check startup
```

**Wait for the Mesh to Come Up**

```console
$ until netbird status --check startup; do sleep 5; done
```

#### Networks, Routes and DNS

**List Available Networks**

```console
$ netbird networks list
```

**Select a Network Route**

```console
$ netbird networks select <network-name>
```

**Add a Network to the Selection**

```console
$ netbird networks select -a <network-name>
```

**Deselect a Network**

```console
$ netbird networks deselect <network-name>
```

**Accept All Networks**

```console
$ netbird networks select all
```

**Show Routes That Use the Tunnel**

```console
$ ip route show table all | grep wt0
```

**Show the Kernel WireGuard State of the Tunnel**

```console
$ sudo wg show wt0
```

**Query a Name Through NetBird DNS**

```console
$ resolvectl query app.example.com
```

**Query the Resolver Over TCP**

```console
$ dig +tcp @192.0.2.53 app.example.com A
```

#### Troubleshooting

**Check NetBird Logs**

```console
$ sudo journalctl -u netbird -n 100 --no-pager
```

**Follow the NetBird Journal**

```console
$ sudo journalctl -u netbird -f
```

**Follow the NetBird Client Log**

```console
$ sudo tail -f /var/log/netbird/client.log
```

**Raise the Daemon Log Level**

```console
$ netbird debug log level debug
```

**Restore the Daemon Log Level**

```console
$ netbird debug log level info
```

**Capture a Support Bundle**

```console
$ netbird debug bundle --anonymize --system-info
```

**Capture Debug Logs for Five Minutes**

```console
$ netbird debug for 5m --system-info
```

**Trace a Packet Through the Peer Filter**

```console
$ netbird debug trace in 100.64.0.12 self -p tcp --dport 22 --syn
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

## The Other Volumes

- [Volume 2: Machines, Provisioning and Identity](/docs/command_bible_volume_2/): Hardware; Provisioning; Identity and Access.
- [Volume 3: Security, Delivery and Cloud](/docs/command_bible_volume_3/): Policy and Scanning; App Definition and Delivery; Cloud Providers.
- [Volume 4: Data, Messaging and Observability](/docs/command_bible_volume_4/): Data and Storage; Streaming and Messaging; Observability and Analysis.
- [Volume 5: Languages, the Shell and Practice](/docs/command_bible_volume_5/): Languages and Scripting; Linux and the Shell; Engineering Practice; AI and Agents.

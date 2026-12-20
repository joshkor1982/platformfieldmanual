---
title: "Command Bible Field Manual"
description: "The everyday commands from every manual in the library, one line each under a label that says what it does, grouped by shelf and tool."
sidebar:
  label: "Command Bible"
  order: 131
---

## About This Manual

This manual is the library with the prose taken out: 4,719 everyday commands from 133 manuals, each under a short label that says what it does. It is for the moment you know what you need to do and want the exact command, whether that is pinging a host, following a pod's logs or undoing a commit. It leaves out the why, the setup and the rare cases; each tool's section links its full manual, which explains every command here and covers the rest.

Every command is taken from its tool's manual, which names the version it was written against and the date it was checked against the official documentation. This collection matches the library's edition 1.14.0, verified against those manuals on 2026-12-20. You need a shell; [the Shell and Coreutils manual](/docs/shell_coreutils/) covers one.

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

#### Install and Shell Setup

**Check kubectl and Server Version**

```console
$ kubectl version
```

**Check the kubectl Client Version**

```console
$ kubectl version --client
```

**Enable Completion in Zsh**

```console
$ source <(kubectl completion zsh)
```

**Enable Completion in Bash**

```console
$ source <(kubectl completion bash)
```

**Shorten kubectl to k**

```console
$ alias k=kubectl
```

#### Contexts and Kubeconfig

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

**Show the Active Context's Configuration**

```console
$ kubectl config view --minify
```

**Print the Active API Server Address**

```console
$ kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'
```

**Print the Active Default Namespace**

```console
$ kubectl config view --minify -o jsonpath='{..namespace}'
```

**Run One Command in Another Context**

```console
$ kubectl --context <context> get pods -n <namespace>
```

**Use Another Kubeconfig for One Command**

```console
$ kubectl --kubeconfig <path> get nodes
```

**List Clusters in the Kubeconfig**

```console
$ kubectl config get-clusters
```

**Rename a Context**

```console
$ kubectl config rename-context <old-name> <new-name>
```

**Delete a Context**

Warning: This removes the context entry from your kubeconfig, and you must recreate it to use that context again.

```console
$ kubectl config delete-context <context>
```

**Merge Kubeconfigs into One File**

```console
$ kubectl config view --flatten > merged-kubeconfig.yaml
```

#### Namespaces and Quotas

**List Namespaces**

```console
$ kubectl get namespaces
```

**Create a Namespace**

```console
$ kubectl create namespace <namespace>
```

**Describe a Namespace**

```console
$ kubectl describe namespace <namespace>
```

**Create a Resource Quota**

```console
$ kubectl create quota <name> --hard=cpu=4,memory=8Gi,pods=20 -n <namespace>
```

**Show Quota Use Against Limits**

```console
$ kubectl describe resourcequota -n <namespace>
```

**Show Default Container Limits**

```console
$ kubectl describe limitrange -n <namespace>
```

#### Resource Types and Fields

**List Available Resource Types**

```console
$ kubectl api-resources
```

**List Resource Types with Their Verbs**

```console
$ kubectl api-resources -o wide
```

**List Cluster-Scoped Resource Types**

```console
$ kubectl api-resources --namespaced=false
```

**List Served API Versions**

```console
$ kubectl api-versions
```

**List Custom Resource Definitions**

```console
$ kubectl get crd
```

**Show Documentation for a Field**

```console
$ kubectl explain deployment.spec.strategy
```

**Show a Resource's Whole Field Tree**

```console
$ kubectl explain pod.spec --recursive
```

#### Find and List Objects

**List Pods in All Namespaces**

```console
$ kubectl get pods -A
```

**List Pods by Label**

```console
$ kubectl get pods -l app=web -n <namespace>
```

**List Pods by a Set of Label Values**

```console
$ kubectl get pods -l 'environment in (production,staging)' -n <namespace>
```

**List Pods Not Running**

```console
$ kubectl get pods -A --field-selector=status.phase!=Running
```

**List Pods Sorted by Age**

```console
$ kubectl get pods --sort-by=.metadata.creationTimestamp
```

**Show Pod Labels**

```console
$ kubectl get pods --show-labels
```

**Show Chosen Labels as Columns**

```console
$ kubectl get pods -L app,version -n <namespace>
```

**Watch Pods Live**

```console
$ kubectl get pods -w
```

**List Common Workload Objects**

```console
$ kubectl get all -n <namespace>
```

**List Several Kinds at Once**

```console
$ kubectl get deployments,services,ingresses -n <namespace>
```

**List Every Object in a Namespace**

```console
$ kubectl api-resources --verbs=list --namespaced -o name | xargs -n 1 kubectl get --show-kind --ignore-not-found -n <namespace>
```

#### Read Objects and Output Formats

**Describe a Pod**

```console
$ kubectl describe pod <pod> -n <namespace>
```

**Describe a Deployment**

```console
$ kubectl describe deployment <name> -n <namespace>
```

**Print a Deployment as YAML**

```console
$ kubectl get deployment <name> -n <namespace> -o yaml
```

**Save a Live Object Before Changing It**

```console
$ kubectl get deployment <name> -n <namespace> -o yaml > backup.yaml
```

**Show Which Manager Owns Each Field**

```console
$ kubectl get deployment <name> -n <namespace> -o yaml --show-managed-fields
```

**Extract One Field with JSONPath**

```console
$ kubectl get deployment <name> -o jsonpath='{.spec.template.spec.containers[0].image}'
```

**Build a Table with Custom Columns**

```console
$ kubectl get pods -o 'custom-columns=NAME:.metadata.name,NODE:.spec.nodeName,IMAGE:.spec.containers[0].image'
```

**Print One Line per Pod with JSONPath**

```console
$ kubectl get pods -n <namespace> -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.phase}{"\n"}{end}'
```

**Find the Controller That Owns a Pod**

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.metadata.ownerReferences[0].kind}/{.metadata.ownerReferences[0].name}'
```

**Show a Pod's QoS Class**

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.status.qosClass}'
```

#### Events

**List Recent Events in a Namespace**

```console
$ kubectl events -n <namespace>
```

**List Warning Events Cluster-Wide**

```console
$ kubectl events -A --types=Warning
```

**Follow Events for One Pod**

```console
$ kubectl events --for pod/<pod> --watch
```

**List Events for a Deployment**

```console
$ kubectl events --for deployment/<name> -n <namespace>
```

#### Cluster-Wide Queries

**Count Every Running Image**

```console
$ kubectl get pods -A -o jsonpath='{.items[*].spec.containers[*].image}' | tr -s '[[:space:]]' '\n' | sort | uniq -c
```

**Count Pods per Node**

```console
$ kubectl get pods -A -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | sort | uniq -c
```

**List Pods by Restart Count**

```console
$ kubectl get pods -A --sort-by='.status.containerStatuses[0].restartCount'
```

**Show Restarts for Every Container**

```console
$ kubectl get pods -A -o 'custom-columns=NAMESPACE:.metadata.namespace,NAME:.metadata.name,RESTARTS:.status.containerStatuses[*].restartCount'
```

**List Pods That Are Not Ready**

```console
$ kubectl get pods -A -o jsonpath='{range .items[*]}{.metadata.namespace}{"/"}{.metadata.name}{"\t"}{.status.conditions[?(@.type=="Ready")].status}{"\n"}{end}' | grep -w False
```

**Show Memory Limits for Every Pod**

```console
$ kubectl get pods -A -o 'custom-columns=NAMESPACE:.metadata.namespace,NAME:.metadata.name,MEMORY_LIMIT:.spec.containers[*].resources.limits.memory'
```

#### Apply and Change Objects

**Apply a Manifest**

```console
$ kubectl apply -f <file.yaml>
```

**Apply a Directory of Manifests**

```console
$ kubectl apply -f <dir> -R
```

**Preview Changes Before Applying**

```console
$ kubectl diff -f <file.yaml>
```

**Validate a Change on the Server Without Saving**

```console
$ kubectl apply -f <file.yaml> --dry-run=server
```

**Apply with Server-Side Apply**

```console
$ kubectl apply --server-side -f <file.yaml>
```

**Take Over Conflicting Fields**

Warning: This overwrites fields another manager owns, such as an autoscaler or GitOps tool, and that tool may set them back.

```console
$ kubectl apply --server-side --force-conflicts -f <file.yaml>
```

**Create Objects and Fail If They Exist**

```console
$ kubectl create -f <file.yaml>
```

**Replace an Object from a File**

Warning: Fields missing from the file are removed from the live object.

```console
$ kubectl replace -f <file.yaml>
```

**Delete and Recreate an Object from a File**

Warning: The object is deleted first, so its pods restart and a recreated Service can get a new cluster IP.

```console
$ kubectl replace --force -f <file.yaml>
```

**Edit a Live Object**

```console
$ kubectl edit deployment/<name>
```

**Patch a Field with a Merge Patch**

```console
$ kubectl patch deployment <name> --type merge -p '{"spec":{"replicas":3}}'
```

**Patch a List Element with a JSON Patch**

```console
$ kubectl patch deployment <name> --type json -p '[{"op":"replace","path":"/spec/template/spec/containers/0/image","value":"<image>"}]'
```

#### Labels, Annotations and Settings

**Add a Label to a Pod**

```console
$ kubectl label pod <pod> <key>=<value> -n <namespace>
```

**Pull a Pod Out of Its Service**

```console
$ kubectl label pod <pod> app=debug --overwrite -n <namespace>
```

**Remove a Label**

```console
$ kubectl label pod <pod> <key>- -n <namespace>
```

**Set an Environment Variable**

```console
$ kubectl set env deployment/<name> LOG_LEVEL=debug -n <namespace>
```

**List a Workload's Environment Variables**

```console
$ kubectl set env deployment/<name> --list -n <namespace>
```

**Set Requests and Limits**

```console
$ kubectl set resources deployment <name> -c <container> --requests=cpu=100m,memory=128Mi --limits=memory=256Mi -n <namespace>
```

#### Generate Manifests

**Generate a Deployment Manifest**

```console
$ kubectl create deployment web --image=<image> --replicas=2 --dry-run=client -o yaml > deployment.yaml
```

**Generate a Pod Manifest**

```console
$ kubectl run web --image=<image> --port=8080 --labels=app=web --dry-run=client -o yaml > pod.yaml
```

**Generate a Pod That Runs a Command**

```console
$ kubectl run tools --image=busybox:1.37 --restart=Never --dry-run=client -o yaml --command -- sleep 3600
```

**Generate a Service for a Deployment**

```console
$ kubectl expose deployment web --port=80 --target-port=8080 --dry-run=client -o yaml
```

**Generate a ClusterIP Service**

```console
$ kubectl create service clusterip <service> --tcp=80:8080 --dry-run=client -o yaml
```

**Generate a ConfigMap from a File**

```console
$ kubectl create configmap <name> --from-file=<path> --dry-run=client -o yaml
```

**Generate a Namespace Manifest**

```console
$ kubectl create namespace <namespace> --dry-run=client -o yaml > namespace.yaml
```

**Generate an Ingress**

```console
$ kubectl create ingress <name> --class=<class> --rule="example.com/*=<service>:80" --dry-run=client -o yaml
```

**Generate a CronJob Manifest**

```console
$ kubectl create cronjob <cronjob-name> --image=busybox:1.37 --schedule="0 2 * * *" --dry-run=client -o yaml -- date
```

#### ConfigMaps and Secrets

**Create a ConfigMap from Literals**

```console
$ kubectl create configmap <name> --from-literal=LOG_LEVEL=info --from-literal=MODE=production -n <namespace>
```

**Create a ConfigMap from an Env File**

```console
$ kubectl create configmap <name> --from-env-file=<file.env> -n <namespace>
```

**Update a ConfigMap from a File**

```console
$ kubectl create configmap <name> --from-file=<path> --dry-run=client -o yaml | kubectl apply -f -
```

**Print a ConfigMap**

```console
$ kubectl get configmap <name> -n <namespace> -o yaml
```

**Load a ConfigMap as Environment Variables**

```console
$ kubectl set env deployment/<name> --from=configmap/<configmap> -n <namespace>
```

**Create a Secret from a File**

```console
$ kubectl create secret generic <secret> --from-file=<key>=<path> -n <namespace>
```

**Create a Secret from a Literal**

```console
$ kubectl create secret generic <secret> --from-literal=<key>=<value> -n <namespace>
```

**Create a TLS Secret**

```console
$ kubectl create secret tls <secret> --cert=<cert-file> --key=<key-file> -n <namespace>
```

**Create a Registry Pull Secret**

```console
$ kubectl create secret docker-registry regcred --docker-server=<registry> --docker-username=<user> --docker-password=<password> -n <namespace>
```

**List a Secret's Keys Without Values**

```console
$ kubectl describe secret <secret> -n <namespace>
```

**Decode One Secret Value**

```console
$ kubectl get secret <secret> -n <namespace> -o jsonpath='{.data.<key>}' | base64 --decode
```

#### Kustomize

**Render a Kustomize Overlay**

```console
$ kubectl kustomize <dir>
```

**Preview a Kustomize Overlay Against the Cluster**

```console
$ kubectl diff -k <dir>
```

**Apply a Kustomize Overlay**

```console
$ kubectl apply -k <dir>
```

**Delete a Kustomize Overlay's Objects**

Warning: This deletes every object the overlay renders, including any claims and the data on volumes with a Delete policy.

```console
$ kubectl delete -k <dir>
```

#### Deployments and Rollouts

**Update a Container Image**

```console
$ kubectl set image deployment/<name> <container>=<image>
```

**Watch a Rollout**

```console
$ kubectl rollout status deployment/<name>
```

**Fail a Rollout Check After a Timeout**

```console
$ kubectl rollout status deployment/<name> -n <namespace> --timeout=5m
```

**Record Why You Made a Change**

```console
$ kubectl annotate deployment/<name> kubernetes.io/change-cause="<reason>" -n <namespace>
```

**List a Deployment's ReplicaSets**

```console
$ kubectl get rs -l <label>=<value> -n <namespace>
```

**Show Rollout History**

```console
$ kubectl rollout history deployment/<name>
```

**Show One Revision's Contents**

```console
$ kubectl rollout history deployment/<name> --revision=2
```

**Roll Back a Deployment**

```console
$ kubectl rollout undo deployment/<name>
```

**Roll Back to a Specific Revision**

```console
$ kubectl rollout undo deployment/<name> --to-revision=<n>
```

**Restart a Deployment's Pods**

```console
$ kubectl rollout restart deployment/<name>
```

**Pause a Rollout**

```console
$ kubectl rollout pause deployment/<name> -n <namespace>
```

**Resume a Paused Rollout**

```console
$ kubectl rollout resume deployment/<name> -n <namespace>
```

**Watch a StatefulSet Rollout**

```console
$ kubectl rollout status statefulset/<name> -n <namespace>
```

**Restart a DaemonSet's Pods**

```console
$ kubectl rollout restart daemonset/<name> -n <namespace>
```

#### Scaling and Autoscaling

**Scale a Deployment**

```console
$ kubectl scale deployment/<name> --replicas=5
```

**Scale a Deployment to Zero**

Warning: Every pod of the workload stops and its Service has no backends until you scale back up.

```console
$ kubectl scale deployment/<name> --replicas=0
```

**Scale a StatefulSet**

```console
$ kubectl scale statefulset/<name> --replicas=3 -n <namespace>
```

**Autoscale on CPU**

```console
$ kubectl autoscale deployment <name> --min=2 --max=10 --cpu=80%
```

**List Autoscalers and Targets**

```console
$ kubectl get hpa -n <namespace>
```

**Describe an Autoscaler**

```console
$ kubectl describe hpa <name> -n <namespace>
```

#### Jobs and CronJobs

**Run a One-Off Job**

```console
$ kubectl create job <job-name> --image=busybox:1.37 -- date
```

**List CronJobs and Jobs**

```console
$ kubectl get cronjobs,jobs -n <namespace>
```

**Run a CronJob Now**

```console
$ kubectl create job <job-name> --from=cronjob/<cronjob-name>
```

**Read a Job's Log**

```console
$ kubectl logs job/<job-name> -n <namespace>
```

**Wait for a Job to Complete**

```console
$ kubectl wait --for=condition=complete job/<job-name> -n <namespace> --timeout=10m
```

**Suspend a CronJob**

```console
$ kubectl patch cronjob <cronjob-name> -n <namespace> -p '{"spec":{"suspend":true}}'
```

**Resume a CronJob**

```console
$ kubectl patch cronjob <cronjob-name> -n <namespace> -p '{"spec":{"suspend":false}}'
```

**Delete a Job and Its Pods**

Warning: The Job's pods and their logs are deleted with it.

```console
$ kubectl delete job <job-name> -n <namespace>
```

#### Wait for Conditions

**Wait for Pods to Be Ready**

```console
$ kubectl wait --for=condition=Ready pod -l app=web -n <namespace> --timeout=120s
```

**Wait for a Deployment to Be Available**

```console
$ kubectl wait --for=condition=Available deployment/<name> -n <namespace> --timeout=5m
```

**Wait for an Object to Be Deleted**

```console
$ kubectl wait --for=delete pod/<pod> -n <namespace> --timeout=60s
```

**Wait for a Load Balancer Address**

```console
$ kubectl wait --for=jsonpath='{.status.loadBalancer.ingress}' service/<service> -n <namespace> --timeout=5m
```

**Wait for a CRD to Be Established**

```console
$ kubectl wait --for=condition=Established crd/<crd-name> --timeout=60s
```

#### Logs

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

**Read One Container's Logs**

```console
$ kubectl logs <pod> -c <container>
```

**Read an Init Container's Logs**

```console
$ kubectl logs <pod> -c <init-container> -n <namespace>
```

**Read Logs from Every Pod of a Workload**

```console
$ kubectl logs deployment/<name> --all-pods=true --all-containers=true --since=1h -n <namespace>
```

**Read Logs by Label with Pod Prefixes**

```console
$ kubectl logs -l app=web -n <namespace> --all-containers --prefix --since=10m
```

**Add Timestamps to Log Lines**

```console
$ kubectl logs <pod> -n <namespace> --timestamps --since=30m
```

#### Shells, Copies and Port Forwarding

**Open a Shell in a Container**

```console
$ kubectl exec -it <pod> -- sh
```

**Run a Command in a Container**

```console
$ kubectl exec <pod> -c <container> -- env
```

**Open a Shell in a Deployment's Pod**

```console
$ kubectl exec -it deployment/<name> -n <namespace> -- sh
```

**Forward a Local Port to a Service**

```console
$ kubectl port-forward svc/<service> 8080:80
```

**Forward a Local Port to a Pod**

```console
$ kubectl port-forward pod/<pod> 5432:5432
```

**Copy a File Out of a Container**

```console
$ kubectl cp <namespace>/<pod>:/var/log/app.log ./app.log
```

**Copy a File into a Container**

```console
$ kubectl cp ./app.conf <namespace>/<pod>:/tmp/app.conf
```

#### Debug Containers

**Attach an Ephemeral Debug Container**

```console
$ kubectl debug <pod> -it --image=busybox:1.37 --target=<container>
```

**Attach a Network Debug Container**

```console
$ kubectl debug <pod> -it --image=nicolaka/netshoot:v0.14 --profile=netadmin --target=<container>
```

**Debug a Copy with a Shell as Entrypoint**

```console
$ kubectl debug <pod> -it --copy-to=<debug-pod> --container=<container> -- sh
```

**Debug a Copy with a Tools Container**

```console
$ kubectl debug <pod> -it --copy-to=<debug-pod> --image=busybox:1.37 --share-processes
```

**Open a Debug Shell on a Node**

```console
$ kubectl debug node/<node> -it --image=busybox:1.37
```

**Open a Privileged Debug Shell on a Node**

```console
$ kubectl debug node/<node> -it --image=busybox:1.37 --profile=sysadmin
```

#### Pod Failure Checks

**List Pods with Status and Node**

```console
$ kubectl get pods -o wide -n <namespace>
```

**Show Why a Container Last Exited**

```console
$ kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[0].lastState.terminated}'
```

**Confirm an OOMKilled Container**

```console
$ kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[*].lastState.terminated.reason}'
```

**Show Per-Container Resource Use**

```console
$ kubectl top pod <pod> --containers
```

**List a Pod's Init Containers**

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.initContainers[*].name}'
```

**Show the Finalizers Holding a Pod**

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.metadata.finalizers}'
```

**Force Delete a Stuck Pod**

Warning: The pod is removed without confirmation that its containers stopped, so a StatefulSet replacement can run beside a live copy and corrupt data.

```console
$ kubectl delete pod <pod> -n <namespace> --grace-period=0 --force
```

**Add a Pull Secret to a Service Account**

```console
$ kubectl patch serviceaccount <service-account> -n <namespace> -p '{"imagePullSecrets":[{"name":"regcred"}]}'
```

#### Nodes and Maintenance

**List Nodes**

```console
$ kubectl get nodes -o wide
```

**List Control Plane Nodes**

```console
$ kubectl get nodes -l node-role.kubernetes.io/control-plane
```

**Print a Node's Conditions**

```console
$ kubectl get node <node> -o jsonpath='{range .status.conditions[*]}{.type}={.status}{"\n"}{end}'
```

**Describe a Node**

```console
$ kubectl describe node <node>
```

**List the Pods on a Node**

```console
$ kubectl get pods -A --field-selector spec.nodeName=<node> -o wide
```

**Cordon a Node**

```console
$ kubectl cordon <node>
```

**Preview a Drain**

```console
$ kubectl drain <node> --ignore-daemonsets --delete-emptydir-data --dry-run=client
```

**Drain a Node**

Warning: Pods on the node are evicted, emptyDir data is lost, and bare pods deleted by --force do not come back.

```console
$ kubectl drain <node> --ignore-daemonsets --delete-emptydir-data --force --grace-period=60 --timeout=5m
```

**Return a Node to Service**

```console
$ kubectl uncordon <node>
```

**Create a PodDisruptionBudget**

```console
$ kubectl create pdb <name> --selector=app=web --min-available=1 -n <namespace>
```

**List PodDisruptionBudgets**

```console
$ kubectl get pdb -A
```

**Delete a Retired Node**

Warning: The Node object and every pod bound to it are removed from the API.

```console
$ kubectl delete node <node>
```

**Label a Node**

```console
$ kubectl label nodes <node> disktype=ssd
```

**Taint a Node**

```console
$ kubectl taint nodes <node> <key>=<value>:NoSchedule
```

**Remove a Taint**

```console
$ kubectl taint nodes <node> <key>:NoSchedule-
```

**List Node Taints**

```console
$ kubectl get nodes -o 'custom-columns=NAME:.metadata.name,TAINTS:.spec.taints[*].key,EFFECTS:.spec.taints[*].effect'
```

**Taint a Node and Evict Its Pods**

Warning: Running pods without a matching toleration are evicted at once, without regard to PodDisruptionBudgets.

```console
$ kubectl taint nodes <node> <key>=<value>:NoExecute
```

#### Resource Use and Metrics

**Show Node Resource Use**

```console
$ kubectl top node
```

**List Pods by Memory Use**

```console
$ kubectl top pod -A --sort-by=memory
```

**Total an App's Resource Use**

```console
$ kubectl top pod -l app=web -n <namespace> --sum
```

**Read the Kubelet's Usage Summary**

```console
$ kubectl get --raw "/api/v1/nodes/<node>/proxy/stats/summary"
```

#### Services, Ingress and DNS

**List Services Everywhere**

```console
$ kubectl get svc -A
```

**Show a Service's Selector**

```console
$ kubectl get svc <service> -n <namespace> -o wide
```

**Show a Service's Backends**

```console
$ kubectl get endpointslices -n <namespace> -l kubernetes.io/service-name=<service> -o yaml
```

**Describe a Service**

```console
$ kubectl describe svc <service> -n <namespace>
```

**Test Cluster DNS from a Pod**

```console
$ kubectl run dnstest --rm -it --restart=Never --image=registry.k8s.io/e2e-test-images/agnhost:2.39 --command -- nslookup <service>.<namespace>.svc.cluster.local
```

**Test a Service Port from a Pod**

```console
$ kubectl run nettest --rm -it --restart=Never --image=busybox:1.37 -- wget -qO- --timeout=3 http://<service>.<namespace>:<port>
```

**Read a Pod's DNS Settings**

```console
$ kubectl exec <pod> -n <namespace> -- cat /etc/resolv.conf
```

**Check the CoreDNS Pods**

```console
$ kubectl get pods -n kube-system -l k8s-app=kube-dns
```

**Read CoreDNS Logs**

```console
$ kubectl logs -n kube-system -l k8s-app=kube-dns --tail=50
```

**List Ingresses Everywhere**

```console
$ kubectl get ingress -A
```

**Describe an Ingress**

```console
$ kubectl describe ingress <name> -n <namespace>
```

**List Gateways and HTTPRoutes**

```console
$ kubectl get gateways,httproutes -A
```

#### Network Policies

**List Network Policies Everywhere**

```console
$ kubectl get networkpolicy -A
```

**Describe a Network Policy**

```console
$ kubectl describe networkpolicy <name> -n <namespace>
```

**Test Access as a Labeled Caller**

```console
$ kubectl run nettest --rm -it --restart=Never --image=busybox:1.37 --labels=app=<client-app> -n <namespace> -- wget -qO- --timeout=3 http://<service>:<port>
```

#### Storage

**List Claims Everywhere**

```console
$ kubectl get pvc -A
```

**Describe a Claim**

```console
$ kubectl describe pvc <claim> -n <namespace>
```

**List PersistentVolumes**

```console
$ kubectl get pv
```

**List StorageClasses**

```console
$ kubectl get storageclass
```

**Check Whether a Class Allows Expansion**

```console
$ kubectl get storageclass <class> -o jsonpath='{.allowVolumeExpansion}'
```

**Grow a Claim**

```console
$ kubectl patch pvc <claim> -n <namespace> -p '{"spec":{"resources":{"requests":{"storage":"20Gi"}}}}'
```

**Keep a Volume When Its Claim Is Deleted**

```console
$ kubectl patch pv <pv> -p '{"spec":{"persistentVolumeReclaimPolicy":"Retain"}}'
```

**List Volume Attachments**

```console
$ kubectl get volumeattachments
```

**Make a StorageClass the Default**

```console
$ kubectl patch storageclass <class> -p '{"metadata":{"annotations":{"storageclass.kubernetes.io/is-default-class":"true"}}}'
```

#### Permissions and RBAC

**Check a Permission**

```console
$ kubectl auth can-i create deployments -n <namespace>
```

**List Your Permissions in a Namespace**

```console
$ kubectl auth can-i --list -n <namespace>
```

**Check Permission to Read Logs**

```console
$ kubectl auth can-i get pods --subresource=log -n <namespace>
```

**Check for Cluster Admin Access**

```console
$ kubectl auth can-i '*' '*' --all-namespaces
```

**Check a Service Account's Permission**

```console
$ kubectl auth can-i get pods --as=system:serviceaccount:<namespace>:<serviceaccount> -n <namespace>
```

**Show Who the Server Thinks You Are**

```console
$ kubectl auth whoami
```

**Create a Service Account**

```console
$ kubectl create serviceaccount <serviceaccount> -n <namespace>
```

**Create a Role**

```console
$ kubectl create role pod-reader --verb=get,list,watch --resource=pods -n <namespace>
```

**Bind a Role to a Service Account**

```console
$ kubectl create rolebinding pod-reader-binding --role=pod-reader --serviceaccount=<namespace>:<serviceaccount> -n <namespace>
```

**Create a ClusterRole**

```console
$ kubectl create clusterrole node-reader --verb=get,list,watch --resource=nodes
```

**Bind a ClusterRole Cluster-Wide**

```console
$ kubectl create clusterrolebinding node-reader-binding --clusterrole=node-reader --serviceaccount=<namespace>:<serviceaccount>
```

**Grant Read-Only Access in One Namespace**

```console
$ kubectl create rolebinding <name> --clusterrole=view --user=<user> -n <namespace>
```

**Set a Workload's Service Account**

```console
$ kubectl set serviceaccount deployment <name> <serviceaccount> -n <namespace>
```

**List Role Bindings with Subjects**

```console
$ kubectl get rolebindings -n <namespace> -o wide
```

**Find Who Holds Cluster Admin**

```console
$ kubectl get clusterrolebindings -o wide | grep cluster-admin
```

**Request a Short-Lived Token**

```console
$ kubectl create token <serviceaccount> -n <namespace> --duration=1h
```

#### Certificate Signing Requests

**List Certificate Signing Requests**

```console
$ kubectl get csr
```

**Describe a Certificate Signing Request**

```console
$ kubectl describe csr <csr>
```

**Approve a Certificate Signing Request**

```console
$ kubectl certificate approve <csr>
```

**Deny a Certificate Signing Request**

```console
$ kubectl certificate deny <csr>
```

**Save an Issued Certificate**

```console
$ kubectl get csr <csr> -o jsonpath='{.status.certificate}' | base64 --decode > user.crt
```

#### Cluster and API Checks

**Show Cluster Info**

```console
$ kubectl cluster-info
```

**Check API Server Readiness**

```console
$ kubectl get --raw '/readyz?verbose'
```

**Show the API Requests kubectl Makes**

```console
$ kubectl get pods -n <namespace> -v=6
```

**Serve the API on Localhost**

```console
$ kubectl proxy --port=8001
```

**List Aggregated API Services**

```console
$ kubectl get apiservices
```

**Dump a Namespace for Offline Analysis**

```console
$ kubectl cluster-info dump --namespaces <namespace> --output-directory=<dir>
```

**List kubectl Plugins**

```console
$ kubectl plugin list
```

**Print a Namespace's Conditions**

```console
$ kubectl get namespace <namespace> -o jsonpath='{.status.conditions}'
```

#### Delete and Clean Up

**Delete Objects from a Manifest**

Warning: This deletes every object the manifest describes.

```console
$ kubectl delete -f <file.yaml>
```

**Delete a Deployment**

Warning: The Deployment's ReplicaSets and pods are deleted with it.

```console
$ kubectl delete deployment <name> -n <namespace>
```

**Delete Pods by Label**

Warning: Every matching pod stops at once; owned pods are recreated, bare pods are gone.

```console
$ kubectl delete pods -l app=web -n <namespace>
```

**Confirm Before Deleting**

Warning: Every pod you confirm is deleted.

```console
$ kubectl delete pods -l app=web -n <namespace> --interactive
```

**Delete a Deployment but Keep Its Pods**

Warning: The Deployment object is deleted and its pods keep running with no controller to replace them.

```console
$ kubectl delete deployment <name> -n <namespace> --cascade=orphan
```

**Delete a Namespace and Everything in It**

Warning: Every object in the namespace is deleted, including claims and the data on volumes with a Delete reclaim policy.

```console
$ kubectl delete namespace <namespace>
```

**List Failed and Evicted Pods**

```console
$ kubectl get pods -A --field-selector=status.phase=Failed
```

**Delete Failed Pods Everywhere**

Warning: The failed pods and their logs are gone, so read any failure you still need to explain first.

```console
$ kubectl delete pods -A --field-selector=status.phase=Failed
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

**Download a Helm Release Tarball**

```console
$ curl -fsSLO https://get.helm.sh/helm-v<x.y.z>-linux-amd64.tar.gz
```

**Download the Tarball's Checksum File**

```console
$ curl -fsSLO https://get.helm.sh/helm-v<x.y.z>-linux-amd64.tar.gz.sha256sum
```

**Verify the Tarball Checksum**

```console
$ sha256sum -c helm-v<x.y.z>-linux-amd64.tar.gz.sha256sum
```

**Print the Helm Client Version**

```console
$ helm version --short
```

**Load Tab Completion in This Zsh Session**

```console
$ source <(helm completion zsh)
```

**Install Zsh Completion for Every Session**

```console
$ helm completion zsh > "${fpath[1]}/_helm"
```

**Print Helm's Paths and Settings**

```console
$ helm env
```

#### Repositories and Search

**Add a Chart Repository**

```console
$ helm repo add <name> https://charts.example.test
```

**Add a Private Repository with a Password from Stdin**

```console
$ echo "$REPO_PASSWORD" | helm repo add <name> https://charts.example.test --username <user> --password-stdin
```

**Refresh Repository Indexes**

```console
$ helm repo update
```

**Refresh One Repository Index**

```console
$ helm repo update <name>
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

**Search for a Chart Version Range**

```console
$ helm search repo <chart> --version '^6.0.0'
```

**Search Artifact Hub for a Chart**

```console
$ helm search hub <keyword> --list-repo-url
```

#### Read a Chart Before You Install

**Show a Chart's Default Values**

```console
$ helm show values <repo>/<chart>
```

**Show Default Values for a Pinned Version**

```console
$ helm show values <repo>/<chart> --version <x.y.z>
```

**Compare Default Values Between Chart Versions**

```console
$ diff <(helm show values <repo>/<chart> --version <old-version>) <(helm show values <repo>/<chart> --version <new-version>)
```

**Show a Chart's Metadata**

```console
$ helm show chart <repo>/<chart>
```

**Show a Chart's README**

```console
$ helm show readme <repo>/<chart>
```

**Show the CRDs a Chart Ships**

```console
$ helm show crds <repo>/<chart>
```

#### Install and Upgrade Releases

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

**Layer Values Files per Environment**

```console
$ helm upgrade --install <release> <repo>/<chart> -n <namespace> -f values.yaml -f values-prod.yaml
```

**Install from a Local Chart Directory**

```console
$ helm upgrade --install <release> <chart-dir> -n <namespace> -f values.yaml --dependency-update
```

**Override Values on the Command Line**

```console
$ helm upgrade --install <release> <repo>/<chart> --set image.tag=<tag> --set replicaCount=3
```

**Force a Value to Stay a String**

```console
$ helm upgrade --install <release> <repo>/<chart> --set-string podAnnotations.revision=0017
```

**Pass a Structured Value as JSON**

```console
$ helm upgrade --install <release> <repo>/<chart> --set-json 'tolerations=[{"key":"edge","operator":"Exists"}]'
```

**Load a Value from a File**

```console
$ helm upgrade --install <release> <repo>/<chart> --set-file tls.cert=./tls.crt
```

**Set One Field of a List Item**

```console
$ helm upgrade --install <release> <repo>/<chart> --set 'ingress.hosts[0].host=app.example.test'
```

**Pass a Value Exactly as Written**

```console
$ helm upgrade --install <release> <repo>/<chart> --set-literal 'cors.allowedOrigins=https://a.example.test,https://b.example.test'
```

**Wait for Readiness on Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> --wait=watcher --timeout 10m
```

**Wait for Jobs to Complete on Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> --wait=watcher --wait-for-jobs --timeout 10m
```

**Roll Back Automatically on a Failed Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> --rollback-on-failure --timeout 10m
```

**Delete New Resources When an Upgrade Fails**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --cleanup-on-fail
```

**Record a Reason in the Release History**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --description "<reason>"
```

**Keep More Revisions for Rollback**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --history-max 20
```

**Label a Release**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --labels team=<team>
```

#### Carry Values Across Upgrades

**Change One Value and Reuse the Rest**

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> --version <x.y.z> --reuse-values --set image.tag=<tag>
```

**Reset to Chart Defaults and Your File**

Warning: Drops every value carried over from earlier revisions, including one-off --set overrides.

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> --reset-values -f values.yaml
```

**Pick Up New Defaults and Keep Old Values**

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> --reset-then-reuse-values -f values.yaml
```

**Save a Release's Values as a File**

```console
$ helm get values <release> -n <namespace> -o yaml > current-values.yaml
```

#### Render, Lint and Dry Run

**Render a Chart Locally**

```console
$ helm template <release> <repo>/<chart> -f values.yaml
```

**Render with No Cluster Access**

```console
$ KUBECONFIG=/dev/null helm template <release> <repo>/<chart> -f values.yaml
```

**Render One Template File**

```console
$ helm template <release> <repo>/<chart> --show-only templates/deployment.yaml
```

**Write Rendered Manifests to Files**

```console
$ helm template <release> <repo>/<chart> -f values.yaml --output-dir ./rendered
```

**Render for a Target Kubernetes Version**

```console
$ helm template <release> <repo>/<chart> --kube-version 1.37.0 --api-versions networking.k8s.io/v1
```

**Render with CRDs Included**

```console
$ helm template <release> <repo>/<chart> -f values.yaml --include-crds
```

**Validate Rendered Objects with the API Server**

```console
$ helm template <release> <repo>/<chart> -n <namespace> -f values.yaml | kubectl apply -n <namespace> --dry-run=server -f -
```

**Lint a Chart Directory**

```console
$ helm lint <chart-dir> -f values.yaml
```

**Lint Strictly and Fail on Warnings**

```console
$ helm lint <chart-dir> -f values.yaml --strict
```

**Lint a Chart and Its Subcharts**

```console
$ helm lint <chart-dir> --with-subcharts
```

**Simulate an Upgrade without Applying It**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=client
```

**Simulate an Upgrade Against the Cluster**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server
```

**Debug a Failing Upgrade**

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server --debug
```

**Render a Broken Template with Detail**

```console
$ helm template <release> <repo>/<chart> -f values.yaml --debug
```

#### Diff Changes with helm-diff

**Import the helm-diff Signing Key**

```console
$ curl -fsSL https://github.com/databus23.gpg | gpg --import
```

**Install the helm-diff Plugin from a Signed Tarball**

```console
$ helm plugin install https://github.com/databus23/helm-diff/releases/download/v<x.y.z>/helm-diff-linux-amd64.tgz
```

**List Installed Plugins**

```console
$ helm plugin list
```

**Diff a Pending Upgrade**

```console
$ helm diff upgrade <release> <repo>/<chart> -f values.yaml
```

**Diff an Upgrade with Context and Secrets Hidden**

```console
$ helm diff upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml -C 3 --suppress-secrets
```

**Gate a Pipeline on Pending Changes**

```console
$ helm diff upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --detailed-exitcode
```

**Diff Two Revisions of a Release**

```console
$ helm diff revision <release> <revision-a> <revision-b> -n <namespace>
```

**Preview What a Rollback Would Change**

```console
$ helm diff rollback <release> <revision> -n <namespace>
```

#### List Releases

**List Releases in All Namespaces**

```console
$ helm list -A
```

**List Releases in One Namespace**

```console
$ helm list -n <namespace>
```

**List Failed Releases**

```console
$ helm list -A --failed
```

**List Releases Stuck in Pending**

```console
$ helm list -A --pending
```

**List Releases Matching a Name Pattern**

```console
$ helm list -A --filter '^<prefix>'
```

**List Releases by Label**

```console
$ helm list -A -l team=<team>
```

**List Uninstalled Releases That Kept History**

```console
$ helm list -A --uninstalled
```

**List Releases as JSON**

```console
$ helm list -A -o json
```

**List Releases in Another Kube Context**

```console
$ helm list -A --kube-context <context>
```

#### Inspect One Release

**Show a Release's Status**

```console
$ helm status <release> -n <namespace>
```

**Show a Release's Status as JSON**

```console
$ helm status <release> -n <namespace> -o json
```

**List a Release's Revision History**

```console
$ helm history <release> -n <namespace>
```

**Show a Release's Supplied Values**

```console
$ helm get values <release> -n <namespace>
```

**Show a Release's Computed Values**

```console
$ helm get values <release> -n <namespace> --all
```

**Inspect Values from a Past Revision**

```console
$ helm get values <release> -n <namespace> --revision <n> --all
```

**Show a Release's Deployed Manifests**

```console
$ helm get manifest <release> -n <namespace>
```

**Show the Manifests of an Earlier Revision**

```console
$ helm get manifest <release> -n <namespace> --revision <n>
```

**Read the Live State of a Release's Objects**

```console
$ helm get manifest <release> -n <namespace> | kubectl get -n <namespace> -f -
```

**Show a Release's Notes**

```console
$ helm get notes <release> -n <namespace>
```

**Show a Release's Hooks**

```console
$ helm get hooks <release> -n <namespace>
```

**Show a Release's Chart and App Version**

```console
$ helm get metadata <release> -n <namespace>
```

**Save Everything Stored for a Revision**

```console
$ helm get all <release> -n <namespace> --revision <n>
```

#### Roll Back

**Roll Back a Release**

Warning: Rewrites the live workload to an earlier revision; databases and migrations do not roll back with it.

```console
$ helm rollback <release> -n <namespace>
```

**Roll Back to a Revision and Wait**

Warning: Rewrites the live workload to an earlier revision; databases and migrations do not roll back with it.

```console
$ helm rollback <release> <revision> -n <namespace> --wait=watcher --timeout 10m
```

**Clean Up After a Failed Rollback**

Warning: Rewrites the live workload to an earlier revision; databases and migrations do not roll back with it.

```console
$ helm rollback <release> <revision> -n <namespace> --cleanup-on-fail
```

#### Uninstall

**Check a StatefulSet's PVC Retention Policy**

```console
$ kubectl get statefulset <name> -n <namespace> -o jsonpath='{.spec.persistentVolumeClaimRetentionPolicy}'
```

**Preview an Uninstall**

```console
$ helm uninstall <release> -n <namespace> --dry-run --debug
```

**Uninstall a Release**

Warning: Deletes the release's deployed resources.

```console
$ helm uninstall <release> -n <namespace>
```

**Uninstall and Keep the Release History**

Warning: Deletes the release's deployed resources; only the history records stay.

```console
$ helm uninstall <release> -n <namespace> --keep-history
```

**Uninstall and Ignore a Missing Release**

Warning: Deletes the release's deployed resources when the release exists.

```console
$ helm uninstall <release> -n <namespace> --ignore-not-found
```

**Uninstall and Wait Until Resources Are Gone**

Warning: Deletes the release's deployed resources.

```console
$ helm uninstall <release> -n <namespace> --wait --timeout 10m
```

**Uninstall with Foreground Deletion**

Warning: Deletes the release's resources and every object they own before it finishes.

```console
$ helm uninstall <release> -n <namespace> --cascade foreground
```

**Uninstall Without Running Delete Hooks**

Warning: Deletes the release's resources and skips any cleanup or backup the chart's delete hooks would run.

```console
$ helm uninstall <release> -n <namespace> --no-hooks
```

#### Create, Package and Test Charts

**Create a New Chart**

```console
$ helm create <chart>
```

**Resolve and Lock Chart Dependencies**

```console
$ helm dependency update <chart-dir>
```

**Rebuild Dependencies from the Lock File**

```console
$ helm dependency build <chart-dir>
```

**List a Chart's Dependencies**

```console
$ helm dependency list <chart-dir>
```

**Package a Chart Directory**

```console
$ helm package <chart-dir>
```

**Package with a Chart and App Version**

```console
$ helm package <chart-dir> --version <x.y.z> --app-version <x.y.z>
```

**Package with Dependencies into a Folder**

```console
$ helm package <chart-dir> --dependency-update -d ./dist
```

**Run a Release's Chart Tests**

```console
$ helm test <release> -n <namespace>
```

**Run Chart Tests and Print Their Logs**

```console
$ helm test <release> -n <namespace> --logs
```

**Run One Named Chart Test**

```console
$ helm test <release> -n <namespace> --filter name=<test>
```

#### Offline Charts and OCI Registries

**Download a Chart Tarball**

```console
$ helm pull <repo>/<chart> --version <x.y.z>
```

**Download and Unpack a Chart**

```console
$ helm pull <repo>/<chart> --version <x.y.z> --untar
```

**List the Images a Chart Needs**

```console
$ helm template <release> ./<chart>-<x.y.z>.tgz -f values.yaml | grep 'image:' | sort -u
```

**Install from a Chart Tarball**

```console
$ helm upgrade --install <release> ./<chart>-<x.y.z>.tgz -n <namespace> -f values.yaml
```

**Build an HTTP Repository Index**

```console
$ helm repo index ./bundle --url https://charts.example.test
```

**Log In to an OCI Registry**

```console
$ helm registry login registry.example.test -u <user>
```

**Log In to an OCI Registry from a Script**

```console
$ echo "$REGISTRY_TOKEN" | helm registry login registry.example.test -u <user> --password-stdin
```

**Push a Chart to an OCI Registry**

```console
$ helm push <chart>-<x.y.z>.tgz oci://registry.example.test/charts
```

**Pull a Chart from an OCI Registry**

```console
$ helm pull oci://registry.example.test/charts/<chart> --version <x.y.z>
```

**Pull a Chart over Plain HTTP**

```console
$ helm pull oci://registry.example.test:5000/charts/<chart> --version <x.y.z> --plain-http
```

**Install from an OCI Registry**

```console
$ helm upgrade --install <release> oci://registry.example.test/charts/<chart> --version <x.y.z>
```

**Install a Chart Pinned by Digest**

```console
$ helm upgrade --install <release> oci://registry.example.test/charts/<chart>@sha256:<digest>
```

**Log Out of an OCI Registry**

```console
$ helm registry logout registry.example.test
```

#### Sign and Verify Charts

**Export a Signing Key to a Keyring File**

Warning: Writes your private signing key to a file; keep it out of Git and delete it when you finish.

```console
$ gpg --export-secret-keys '<key-name>' > ./signing-keyring.gpg
```

**Package and Sign a Chart**

```console
$ helm package --sign --key '<key-name>' --keyring ./signing-keyring.gpg <chart-dir>
```

**Verify a Signed Chart Tarball**

```console
$ helm verify <chart>-<x.y.z>.tgz --keyring <keyring>
```

**Pull a Chart and Verify Its Signature**

```console
$ helm pull <repo>/<chart> --version <x.y.z> --verify --keyring <keyring>
```

**Verify a Chart During Install**

```console
$ helm upgrade --install <release> ./<chart>-<x.y.z>.tgz -n <namespace> --verify --keyring <keyring>
```

#### Recover Stuck and Broken Releases

**List a Release's Revision Secrets**

```console
$ kubectl get secret -n <namespace> -l owner=helm,name=<release> -L status,version
```

**Decode a Release Secret**

```console
$ kubectl get secret sh.helm.release.v1.<release>.v<revision> -n <namespace> -o jsonpath='{.data.release}' | base64 -d | base64 -d | gzip -d | jq '.info'
```

**Save a Pending Revision's Secret**

```console
$ kubectl get secret sh.helm.release.v1.<release>.v<revision> -n <namespace> -o yaml > pending-revision.yaml
```

**Delete a Pending Revision's Secret**

Warning: Erases that revision from Helm's history and does not undo anything the stuck operation already applied.

```console
$ kubectl delete secret sh.helm.release.v1.<release>.v<revision> -n <namespace>
```

**Upgrade Without Running Hooks**

Warning: Skips every upgrade hook, including database migrations and backups the chart runs as hooks.

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --no-hooks
```

**Replace Objects Instead of Patching**

Warning: Overwrites each whole object, removing fields other tools or controllers set, and can restart Pods.

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --force-replace
```

**Take Back Fields from Another Field Manager**

Warning: Overwrites fields that another tool or person manages, so their change is lost.

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --force-conflicts
```

**Adopt Existing Resources into a Release**

Warning: Takes over objects another release or tool created, and a later uninstall deletes them.

```console
$ helm upgrade --install <release> <repo>/<chart> -n <namespace> --take-ownership
```

**Apply a Chart's CRDs Server-Side**

```console
$ kubectl apply --server-side -f <chart-dir>/crds/
```

**Install Without the Chart's CRDs**

```console
$ helm upgrade --install <release> <repo>/<chart> --skip-crds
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

**Read the Docker Daemon's Log**

```console
$ sudo journalctl -u docker --since "1 hour ago"
```

**Restart the Docker Daemon**

Warning: Without live-restore set in daemon.json, every running container stops while the daemon restarts.

```console
$ sudo systemctl restart docker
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

**Check Which Image Store the Engine Uses**

```console
$ docker info --format '{{.Driver}}'
```

#### Pull and Inspect Images

**List Images**

```console
$ docker images
```

**Pull an Image**

```console
$ docker pull <image>:<tag>
```

**Pull an Image by Digest**

```console
$ docker pull <image>@sha256:<digest>
```

**Pull Another Architecture's Variant**

```console
$ docker pull --platform linux/arm64 <image>
```

**Print an Image's Registry Digest**

```console
$ docker image inspect <name>:<tag> --format '{{index .RepoDigests 0}}'
```

**Print an Image's Platform**

```console
$ docker image inspect --format '{{.Os}}/{{.Architecture}}' <image>
```

**Show an Image's Layers**

```console
$ docker history <name>:<tag>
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

#### Build Images

**Build an Image from a Dockerfile**

```console
$ docker build -t <name>:<tag> .
```

**Build From a Named Dockerfile**

```console
$ docker build -t <name>:<tag> -f Dockerfile.prod .
```

**Pass a Build Argument**

```console
$ docker build -t <name>:<tag> --build-arg VERSION=1.4.0 .
```

**Build With a Fresh Base Image**

```console
$ docker build --pull -t <name>:<tag> .
```

**Build Without the Layer Cache**

```console
$ docker build --no-cache -t <name>:<tag> .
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

**Check a Dockerfile Without Building**

```console
$ docker build --check .
```

**Pass a Secret to a Build**

```console
$ docker build --secret id=api_token,src=token.txt -t <name>:<tag> .
```

**Forward Your SSH Agent to a Build**

```console
$ docker build --ssh default -t <name>:<tag> .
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

**Start and Inspect the Current Builder**

```console
$ docker buildx inspect --bootstrap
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

#### Build Cache, Attestations and Bake

**Build With a Shared Registry Cache**

```console
$ docker buildx build --cache-from type=registry,ref=registry.example.test/<name>:buildcache --cache-to type=registry,ref=registry.example.test/<name>:buildcache,mode=max -t registry.example.test/<name>:<tag> --push .
```

**Push With an SBOM and Provenance**

```console
$ docker buildx build --sbom=true --provenance=mode=max -t registry.example.test/<name>:<tag> --push .
```

**Read an Image's SBOM From the Registry**

```console
$ docker buildx imagetools inspect registry.example.test/<name>:<tag> --format '{{json .SBOM}}'
```

**Build Every Target in a Bake File**

```console
$ docker buildx bake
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

**Save Every Image a Compose Stack Uses**

```console
$ docker save -o stack.tar $(docker compose config --images)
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

**Run a Container in the Background**

```console
$ docker run -d --name <name> <image>
```

**Run a Container Interactively**

```console
$ docker run --rm -it <image> sh
```

**Run a Service That Restarts After Reboot**

```console
$ docker run -d --name <name> --restart unless-stopped <image>
```

**Set an Environment Variable**

```console
$ docker run -d --name <name> -e <key>=<value> <image>
```

**Load Environment Variables From a File**

```console
$ docker run -d --name <name> --env-file app.env <image>
```

**Run With Memory and CPU Limits**

```console
$ docker run -d --name <name> --memory 512m --cpus 1 <image>
```

**Add a Health Check at Run Time**

```console
$ docker run -d --name <name> --health-cmd "curl --fail http://localhost:8080/ || exit 1" --health-interval 30s <image>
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

**List Running Containers**

```console
$ docker ps
```

**List All Containers**

```console
$ docker ps -a
```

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

**List Unhealthy Containers**

```console
$ docker ps --filter health=unhealthy
```

#### Exec Into Containers and Copy Files

**Open a Shell in a Container**

```console
$ docker exec -it <name> sh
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

**Copy a File Out of a Container**

```console
$ docker cp <name>:<path> ./
```

**Copy a File Into a Container**

```console
$ docker cp ./<file> <name>:<path>
```

#### Logs and Events

**Show a Container's Logs**

```console
$ docker logs <name>
```

**Follow a Container's Logs**

```console
$ docker logs -f <name>
```

**Show the Last Lines With Timestamps**

```console
$ docker logs --tail 100 -t <name>
```

**Show Recent Logs**

```console
$ docker logs --since 10m <name>
```

**Search Logs Including Standard Error**

```console
$ docker logs <name> 2>&1 | grep -i error
```

**Watch Events for One Container**

```console
$ docker events --filter container=<name>
```

**Show the Last Hour's Events**

```console
$ docker events --since 1h --until "$(date +%s)"
```

#### Manage Running Containers

**Watch Container Resource Usage**

```console
$ docker stats
```

**Take One Resource Snapshot**

```console
$ docker stats --no-stream
```

**List Processes in a Container**

```console
$ docker top <name>
```

**Stop a Container**

```console
$ docker stop <name>
```

**Stop With a Longer Grace Period**

```console
$ docker stop -t 60 <name>
```

**Start a Stopped Container**

```console
$ docker start <name>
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

**Raise a Running Container's Memory Limit**

```console
$ docker update --memory 1g --memory-swap 1g <name>
```

**Remove a Stopped Container**

Warning: Deletes the container's writable layer; anything not in a volume is gone.

```console
$ docker rm <name>
```

**Force Remove a Container**

Warning: This force-removes the container, deleting its state and any data not kept in a volume.

```console
$ docker rm -f <name>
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

**Print Status and Start Error**

```console
$ docker inspect --format '{{.State.Status}} {{.State.Error}}' <name>
```

**Show Health-Check Results**

```console
$ docker inspect --format '{{json .State.Health}}' <name>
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

**Open a Shell Instead of the Entrypoint**

```console
$ docker run --rm -it --entrypoint sh <image>
```

**List Files Changed in a Container**

```console
$ docker diff <name>
```

**Save a Stopped Container as an Image**

```console
$ docker commit <name> <image>:debug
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

**Share a Container's Processes and Network**

```console
$ docker run --rm -it --pid container:<name> --network container:<name> busybox sh
```

#### Publish Ports

**Publish a Container Port**

```console
$ docker run -d -p 8080:80 <image>
```

**Publish a Port on Loopback Only**

```console
$ docker run -d -p 127.0.0.1:8080:80 <image>
```

**Show a Container's Published Ports**

```console
$ docker port <name>
```

**Find the Container Holding a Port**

```console
$ docker ps --filter publish=8080
```

**Find the Host Process Holding a Port**

```console
$ sudo ss -ltnp 'sport = :8080'
```

**Reach the Host From a Container**

```console
$ docker run -d --add-host host.docker.internal:host-gateway <image>
```

**Use the Host's Network Stack**

```console
$ docker run -d --network host <image>
```

#### Networks

**Create a Network**

```console
$ docker network create <net>
```

**Run a Container on a Network**

```console
$ docker run -d --name <name> --network <net> <image>
```

**List Networks With Drivers**

```console
$ docker network ls --format '{{.Name}} {{.Driver}}'
```

**Show a Network's Subnet and Members**

```console
$ docker network inspect <net>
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

**Test DNS Between Containers**

```console
$ docker exec <name> getent hosts <other-name>
```

**Show a Container's DNS Resolver**

```console
$ docker exec <name> cat /etc/resolv.conf
```

**Print a Container's IP Addresses**

```console
$ docker inspect --format '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' <name>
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

#### Volumes and Mounts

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

**Bind-Mount a Host Directory Read-Only**

```console
$ docker run -d -v /srv/config:/etc/app:ro <image>
```

**Bind-Mount and Fail on a Missing Path**

```console
$ docker run -d --mount type=bind,src=/srv/config,dst=/etc/app,readonly <image>
```

**Relabel a Bind Mount for SELinux**

```console
$ docker run -d -v /srv/appdata:/data:Z <image>
```

**Back Up a Volume to a Tar**

```console
$ docker run --rm -v <vol>:/data -v "$PWD":/backup alpine tar czf /backup/<vol>.tar.gz -C /data .
```

**Restore a Volume From a Tar**

Warning: Overwrites files of the same name already in the volume.

```console
$ docker run --rm -v <vol>:/data -v "$PWD":/backup alpine tar xzf /backup/<vol>.tar.gz -C /data
```

**List a Volume's Files**

```console
$ docker run --rm -v <vol>:/data alpine ls -la /data
```

**Copy One Volume Into Another**

```console
$ docker run --rm -v <src-vol>:/from -v <dst-vol>:/to alpine cp -a /from/. /to/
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

**Log In With a Token From a File**

```console
$ docker login registry.example.test --username <user> --password-stdin < token.txt
```

**Tag an Image for a Registry**

```console
$ docker tag <name>:<tag> registry.example.test/<project>/<name>:<tag>
```

**Push an Image to a Registry**

```console
$ docker push registry.example.test/<project>/<name>:<tag>
```

**Push Every Tag of a Repository**

```console
$ docker push --all-tags registry.example.test/<project>/<name>
```

**Retag a Multi-Platform Image in the Registry**

```console
$ docker buildx imagetools create -t registry.example.test/<name>:<new-tag> registry.example.test/<name>:<tag>
```

**Log Out of a Registry**

```console
$ docker logout registry.example.test
```

#### Copy Images Between Registries

**Copy a Registry Image to a Tar**

```console
$ skopeo copy docker://nginx:1.27 docker-archive:nginx.tar:nginx:1.27
```

**Copy an Archive Into a Registry**

```console
$ skopeo copy docker-archive:nginx.tar docker://registry.example.test/nginx:1.27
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

**List a Remote Repository's Tags With Skopeo**

```console
$ skopeo list-tags docker://<image>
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

**Start and Wait for Healthy**

```console
$ docker compose up -d --wait
```

**Check Compose Service Status**

```console
$ docker compose ps
```

**Follow a Compose Service's Logs**

```console
$ docker compose logs -f <service>
```

**Open a Shell in a Compose Service**

```console
$ docker compose exec <service> sh
```

**Restart One Compose Service**

```console
$ docker compose restart <service>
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

**Stop and Remove a Compose Stack**

```console
$ docker compose down
```

**Take Down a Stack and Its Orphans**

```console
$ docker compose down --remove-orphans
```

**Remove a Stack and Its Volumes**

Warning: Deletes the stack's named volumes, databases included.

```console
$ docker compose down --volumes
```

#### Compose Updates and Rebuilds

**Pull Newer Images for a Stack**

```console
$ docker compose pull
```

**Rebuild Images and Start a Stack**

```console
$ docker compose up -d --build
```

**Recreate One Service Without Its Dependencies**

```console
$ docker compose up -d --no-deps <service>
```

**Force a Service's Container to Be Recreated**

```console
$ docker compose up -d --force-recreate <service>
```

**Run Several Copies of a Service**

```console
$ docker compose up -d --scale <service>=3
```

**Rebuild a Service When Its Source Changes**

```console
$ docker compose watch
```

#### Compose Files, Profiles and Environments

**Validate and Print the Merged File**

```console
$ docker compose config
```

**List the Services in a File**

```console
$ docker compose config --services
```

**List the Images a Stack Uses**

```console
$ docker compose config --images
```

**Start a Stack With an Optional Profile**

```console
$ docker compose --profile debug up -d
```

**Start With Explicit Compose Files**

```console
$ docker compose -f compose.yaml -f compose.prod.yaml up -d
```

**Start With an Environment File**

```console
$ docker compose --env-file .env.prod up -d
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

**Deploy a Compose Stack to a Remote Engine**

```console
$ docker --context <context> compose up -d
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

**Show the Current Context's Endpoint**

```console
$ docker context inspect
```

**Switch Back to the Local Engine**

```console
$ docker context use default
```

#### Harden a Container

**Drop All Capabilities but One**

```console
$ docker run -d --cap-drop ALL --cap-add NET_BIND_SERVICE <image>
```

**Block Privilege Escalation**

```console
$ docker run -d --security-opt no-new-privileges <image>
```

**Run as a Non-Root User**

```console
$ docker run -d --user 1000:1000 <image>
```

**Run With a Read-Only Root Filesystem**

```console
$ docker run -d --read-only --tmpfs /tmp <image>
```

**Limit the Number of Processes**

```console
$ docker run -d --pids-limit 256 <image>
```

**Check a Container's Effective User**

```console
$ docker exec <name> id
```

#### Rootless Mode

**Check Your Subordinate ID Range**

```console
$ grep "^$USER:" /etc/subuid /etc/subgid
```

**Stop and Disable the Rootful Daemon**

Warning: Stops every container the rootful daemon runs.

```console
$ sudo systemctl disable --now docker.service docker.socket
```

**Set Up Rootless Docker**

```console
$ dockerd-rootless-setuptool.sh install
```

**Check the Rootless Daemon**

```console
$ systemctl --user status docker
```

**Point Other Tools at the Rootless Socket**

```console
$ export DOCKER_HOST=unix://$XDG_RUNTIME_DIR/docker.sock
```

**Keep Rootless Containers Running After Logout**

```console
$ sudo loginctl enable-linger <user>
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

**Show Each Container's Disk Size**

```console
$ docker ps -a --size
```

**Remove Stopped Containers**

```console
$ docker container prune
```

**Remove Old Stopped Containers**

```console
$ docker container prune --filter until=24h
```

**Remove Dangling Images**

Warning: Removes untagged images; a rebuild of an older version cannot reuse their layers.

```console
$ docker image prune
```

**Remove Old Build Cache**

```console
$ docker builder prune --filter until=48h
```

**Remove All Build Cache**

Warning: The next builds run every step again from scratch.

```console
$ docker builder prune
```

**Remove Unused Images Older Than a Week**

Warning: Hosts without registry access cannot pull removed images back.

```console
$ docker image prune -a --filter until=168h
```

**Remove Stopped Containers, Networks and Dangling Images**

Warning: Removes every stopped container and any data in its writable layer.

```console
$ docker system prune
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

#### Container Logs on Disk

**Cap a Container's Log Size**

```console
$ docker run -d --log-opt max-size=10m --log-opt max-file=3 <image>
```

**Find a Container's Log File**

```console
$ docker inspect --format '{{.LogPath}}' <name>
```

**Find the Largest Container Logs**

```console
$ sudo du -h $(docker inspect --format '{{.LogPath}}' $(docker ps -q)) | sort -h | tail -5
```

**Save a Container's Logs to a File**

```console
$ docker logs <name> 2>&1 | gzip > <evidence-dir>/<name>.log.gz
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

#### Find the Flashing Target

**Watch the Kernel Log as You Insert a Card**

```console
$ sudo dmesg --follow
```

**List Stable Disk Names With Model and Serial**

```console
$ ls -l /dev/disk/by-id/
```

**Show What Is Mounted From the Target**

```console
$ lsblk -o NAME,SIZE,MODEL,MOUNTPOINTS /dev/<device>
```

**Unmount a Partition Before Writing**

```console
$ sudo umount /dev/<partition>
```

**Check a Download Against Its Checksum**

```console
$ sha256sum -c <image-name>.img.xz.sha256
```

#### Write and Verify Images on Linux

**Decompress an Image and Keep the Original**

```console
$ xz -dk <image-name>.img.xz
```

**Write an Image With dd**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ sudo dd if=<image-name>.img of=/dev/<device> bs=4M conv=fsync status=progress
```

**Verify a Written Image Byte for Byte**

```console
$ sudo cmp -n "$(stat -c %s <image-name>.img)" <image-name>.img /dev/<device>
```

**Stream an xz Image Onto a Device**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ xzcat <image-name>.img.xz | sudo dd of=/dev/<device> bs=4M conv=fsync status=progress
```

**Stream a zstd Image Onto a Device**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ zstd -dc <image-name>.img.zst | sudo dd of=/dev/<device> bs=4M conv=fsync status=progress
```

**Write an Image With Raspberry Pi Imager**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ sudo rpi-imager --cli --cloudinit-userdata user-data <image-name>.img.xz /dev/<device>
```

**Capture a Card as a Compressed Image**

```console
$ sudo dd if=/dev/<device> bs=4M status=progress | xz -T0 > <image-name>.img.xz
```

#### Write and Verify Images on macOS

**List External Disks on macOS**

```console
$ diskutil list external physical
```

**Show a Disk's Size and Protocol**

```console
$ diskutil info /dev/disk<N>
```

**Check a Download's Checksum on macOS**

```console
$ shasum -a 256 -c <image-name>.img.xz.sha256
```

**Unmount Every Volume on a Disk**

```console
$ diskutil unmountDisk /dev/disk<N>
```

**Write an Image to the Raw Disk**

Warning: Overwrites the whole target device; confirm the device name first.

```console
$ xz -dc <image-name>.img.xz | sudo dd of=/dev/rdisk<N> bs=4m status=progress
```

**Verify a Written Image on macOS**

```console
$ sudo cmp -n "$(stat -f %z <image-name>.img)" <image-name>.img /dev/rdisk<N>
```

**Eject a Disk Safely**

```console
$ diskutil eject /dev/disk<N>
```

#### First Boot and Bootloader

**Validate a User Data File**

```console
$ cloud-init schema --config-file user-data
```

**Set the Wi-Fi Country on Raspberry Pi OS**

```console
$ sudo raspi-config nonint do_wifi_country <country-code>
```

**Show the Wireless Regulatory Domain**

```console
$ iw reg get
```

**Check Whether the Radio Is Blocked**

```console
$ rfkill list
```

**Enable SSH From the Boot Partition**

```console
$ touch <boot-partition-mountpoint>/ssh
```

**Wait for First Boot and Show the Result**

```console
$ cloud-init status --wait --long
```

**Print the Board Model**

```console
$ cat /proc/device-tree/model
```

**Print the Board Serial Number**

```console
$ tr -d '\0' < /proc/device-tree/serial-number
```

**Print the Ethernet MAC Address**

```console
$ cat /sys/class/net/eth0/address
```

**Confirm the Root Filesystem Size**

```console
$ df -h /
```

**Enable the Raspberry Pi Overlay Root**

```console
$ sudo raspi-config nonint do_overlayfs 0
```

**Check the Bootloader for Updates**

```console
$ sudo rpi-eeprom-update
```

**Stage the Latest Bootloader**

```console
$ sudo rpi-eeprom-update -a
```

**Show the Bootloader Version**

```console
$ vcgencmd bootloader_version
```

**Read the Bootloader Configuration**

```console
$ rpi-eeprom-config
```

**Edit the Bootloader Configuration**

```console
$ sudo rpi-eeprom-config --edit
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

**Find Undervoltage Events in the Kernel Log**

```console
$ sudo dmesg | grep -i undervoltage
```

**Read the Raspberry Pi 5 Supply Voltage**

```console
$ vcgencmd pmic_read_adc EXT5V_V
```

**Read the Current CPU Clock**

```console
$ vcgencmd measure_clock arm
```

**Watch Temperature and Throttling Together**

```console
$ watch -n 2 'vcgencmd measure_temp; vcgencmd get_throttled'
```

**Check UPS Status**

```console
$ upsc <ups-name>@localhost ups.status
```

#### Serial Console

**Open a Serial Console With picocom**

```console
$ picocom -b 115200 /dev/ttyUSB0
```

**Allow Your User to Open Serial Ports**

```console
$ sudo usermod -aG dialout <user>
```

**Open a Serial Console and Capture It**

```console
$ minicom -D /dev/ttyUSB0 -b 115200 -C console.log
```

**List Serial Adapters on macOS**

```console
$ ls /dev/cu.*
```

**Open a Serial Console on macOS**

```console
$ screen /dev/cu.usbserial-<id> 115200
```

**Start a Login Prompt on a Serial Port**

```console
$ sudo systemctl enable --now serial-getty@ttyS0.service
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

**Read the Negotiated Link Speed**

```console
$ cat /sys/class/net/eth0/speed
```

**List Link Negotiations in the Kernel Log**

```console
$ sudo dmesg | grep -i 'link is up'
```

**Show NIC Error Counters**

```console
$ ethtool -S eth0
```

**Show Interface Error Counters**

```console
$ ip -s link show dev eth0
```

**Test the Path MTU**

```console
$ ping -c 3 -M do -s 1472 <peer-address>
```

**Check Whether the Clock Is Synchronized**

```console
$ timedatectl show -p NTPSynchronized --value
```

**Show the Wi-Fi Link and Signal**

```console
$ iw dev wlan0 link
```

**Check Wi-Fi Power Saving**

```console
$ iw dev wlan0 get power_save
```

**Turn Off Wi-Fi Power Saving**

```console
$ sudo iw dev wlan0 set power_save off
```

**Turn Off Power Saving for a Connection**

```console
$ sudo nmcli connection modify <connection-name> 802-11-wireless.powersave 2
```

**Join a Wi-Fi Network With a Passphrase Prompt**

```console
$ sudo nmcli --ask device wifi connect <ssid>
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

**Show Chassis Status and Faults**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis status
```

**Light the Locate LED**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis identify 60
```

**Set a One-Time UEFI PXE Boot**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootdev pxe options=efiboot
```

**Set a One-Time Boot From Virtual CD**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootdev cdrom options=efiboot
```

**Confirm the Stored Boot Override**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E chassis bootparam get 5
```

**Free a Stuck Serial Console Session**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sol deactivate
```

**Retry With Cipher Suite 3**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E -C 3 chassis power status
```

#### BMC Inventory and Accounts

**List Every Sensor**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sdr elist
```

**List One Sensor Type**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E sdr type Temperature
```

**Print Model and Serial Numbers**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E fru print
```

**Show BMC Firmware Version**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E mc info
```

**List BMC Accounts**

```console
$ ipmitool -I lanplus -H 192.0.2.10 -U operator -E user list 1
```

**Load the In-Band IPMI Driver**

```console
$ sudo modprobe ipmi_devintf
```

#### Redfish Discovery and Reads

**Find Hosts Answering HTTPS on a Subnet**

```console
$ nmap -p 443 --open -oG - 192.0.2.0/24 | awk '/443\/open/{print $2}'
```

**Identify a BMC From Its Service Root**

```console
$ curl -sk https://192.0.2.10/redfish/v1/ | jq '{Vendor, Product, RedfishVersion}'
```

**Record a BMC Certificate Fingerprint**

```console
$ openssl s_client -connect 192.0.2.10:443 </dev/null 2>/dev/null | openssl x509 -noout -fingerprint -sha256
```

**List Systems a BMC Manages**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems | jq -r '.Members[]."@odata.id"'
```

**Read a System's Boot Override**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id> | jq '.Boot'
```

**List a Host's Network Interfaces**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/EthernetInterfaces | jq -r '.Members[]."@odata.id"'
```

**Read a Host NIC's MAC Address**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/EthernetInterfaces/<interface-id> | jq '{Id, MACAddress, LinkStatus}'
```

**List Virtual Media Slots**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Managers/<manager-id>/VirtualMedia | jq -r '.Members[]."@odata.id"'
```

**Read a Virtual Media Slot**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Managers/<manager-id>/VirtualMedia/<media-id> | jq '{MediaTypes, Inserted, Image}'
```

**Read BIOS Attributes**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/Bios | jq '.Attributes'
```

**Read Secure Boot State**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/Systems/<system-id>/SecureBoot | jq '{SecureBootEnable, SecureBootCurrentBoot}'
```

**List Firmware Components**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/UpdateService/FirmwareInventory | jq -r '.Members[]."@odata.id"'
```

**List BMC Accounts via Redfish**

```console
$ curl -s --cacert bmc-ca.pem -u operator https://bmc01.example.test/redfish/v1/AccountService/Accounts | jq -r '.Members[]."@odata.id"'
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

**List Drives smartctl Can See**

```console
$ sudo smartctl --scan
```

**Check a Disk Behind a MegaRAID Controller**

```console
$ sudo smartctl -x -d megaraid,0 /dev/sda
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

**Apply a Netplan Configuration**

```console
$ sudo netplan apply
```

**Test a Jumbo Frame Path**

```console
$ ping -M do -s 8972 -c 3 <peer-address>
```

**Watch PXE Traffic on the Provisioning Server**

```console
$ sudo tcpdump -ni eth1 port 67 or port 68 or port 69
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

**Apply a Reviewed Change**

```console
$ tofu apply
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

**Write an Output as an Ansible Inventory**

```console
$ tofu output -json ansible_inventory > inventory.json
```

**Check for Drift With an Exit Code**

```console
$ tofu plan -detailed-exitcode -lock-timeout=10m
```

**Show Only Live Changes**

```console
$ tofu plan -refresh-only
```

**Back Up the State Before Releasing a Resource**

```console
$ tofu state pull > state.backup.json
```

**Confirm a Resource Left the State**

```console
$ tofu state list | grep aws_s3_bucket.logs
```

**Find Which State Tracks an Object**

```console
$ tofu -chdir=<root-module-dir> state list -id=<provider-specific-id>
```

#### Ansible Hand-Off

**Show the Hosts Ansible Sees**

```console
$ ansible-inventory -i inventory.json --graph
```

**List Hosts With Their Variables**

```console
$ ansible-inventory -i inventory.json --list
```

**Wait for New Hosts to Accept SSH**

```console
$ ansible web -i inventory.json -m ansible.builtin.wait_for_connection -a 'timeout=600'
```

**Wait for First Boot to Finish**

```console
$ ansible web -i inventory.json -m ansible.builtin.command -a 'cloud-init status --wait'
```

**Dry Run the Configuration Play**

```console
$ ansible-playbook -i inventory.json site.yml --check --diff
```

**Apply the Configuration Play**

```console
$ ansible-playbook -i inventory.json site.yml
```

**Check the Operating System Layer for Drift**

```console
$ ansible-playbook -i <inventory> site.yml --check --diff
```

#### GitOps Reconciliation

**Show Which Tools Own an Object's Fields**

```console
$ kubectl get deployment <name> -n <namespace> --show-managed-fields -o yaml
```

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

#### MicroCloud Cluster

**Start MicroCloud Setup**

```console
$ sudo microcloud init
```

**Join a Machine to MicroCloud**

```console
$ sudo microcloud join
```

**List LXD Cluster Members**

```console
$ lxc cluster list
```

**Check MicroCeph Status**

```console
$ sudo microceph status
```

**Show MicroCloud Snap Versions**

```console
$ snap list lxd microcloud microceph microovn
```

**Hold Automatic Snap Refreshes**

```console
$ sudo snap refresh --hold lxd microcloud microceph microovn
```

#### LXD Instances

**Launch an LXD Virtual Machine**

```console
$ lxc launch ubuntu:24.04 <name> --vm -c limits.cpu=4 -c limits.memory=8GiB -d root,size=100GiB
```

**List Instances Compactly**

```console
$ lxc list -c ns4tSL -f compact
```

**Wait for cloud-init in an Instance**

```console
$ lxc exec <name> -- cloud-init status --wait
```

**Open a Shell in an Instance**

```console
$ lxc exec <name> -- bash
```

**Copy a File Into an Instance**

```console
$ lxc file push <local-file> <name>/root/<local-file>
```

**Copy a File Out of an Instance**

```console
$ lxc file pull <name>/var/log/cloud-init-output.log .
```

**Attach to an Instance's Console**

```console
$ lxc console <name>
```

**Show an Instance's State and Log**

```console
$ lxc info <name> --show-log
```

**Change an Instance's Memory Limit**

```console
$ lxc config set <name> limits.memory=16GiB
```

**Protect an Instance From Deletion**

```console
$ lxc config set <name> security.protection.delete=true
```

**Snapshot an Instance**

```console
$ lxc snapshot <name> <snapshot-name>
```

**Restore an Instance Snapshot**

Warning: Discards every change made since the snapshot.

```console
$ lxc restore <name> <snapshot-name>
```

**Export an Instance to a File**

```console
$ lxc export <name> <name>-backup.tar.gz
```

**Delete an Instance**

Warning: Destroys the instance's root disk and snapshots.

```console
$ lxc delete --force <name>
```

#### LXD Platform and Remote Access

**List Storage Pools**

```console
$ lxc storage list
```

**Show Storage Pool Usage**

```console
$ lxc storage info <pool>
```

**List Networks**

```console
$ lxc network list
```

**Show a Network's Configuration**

```console
$ lxc network show <network>
```

**Show the Default Profile**

```console
$ lxc profile show default
```

**Create a Client Trust Token**

```console
$ lxc config trust add --name <client-name>
```

**Add a Remote LXD Server**

```console
$ lxc remote add <remote-name> <token>
```

**List Instances on a Remote**

```console
$ lxc list <remote-name>:
```

#### libvirt and Multipass

**Create a VM From a Cloud Image**

```console
$ sudo virt-install --name <vm> --memory 4096 --vcpus 2 --import --disk size=20,backing_store=/var/lib/libvirt/images/<cloud-image>.qcow2 --osinfo linux2022 --cloud-init user-data=user-data --network network=default --noautoconsole
```

**Show a VM's Addresses**

```console
$ sudo virsh domifaddr <vm>
```

**Attach to a VM's Serial Console**

```console
$ sudo virsh console <vm>
```

**Show a VM's State and Size**

```console
$ sudo virsh dominfo <vm>
```

**Shut a VM Down Cleanly**

```console
$ sudo virsh shutdown <vm>
```

**Force a VM Off**

Warning: Cuts the VM's power at once; unwritten data in the guest is lost.

```console
$ sudo virsh destroy <vm>
```

**Start a VM**

```console
$ sudo virsh start <vm>
```

**Start a VM When the Host Boots**

```console
$ sudo virsh autostart <vm>
```

**Snapshot a VM**

```console
$ sudo virsh snapshot-create-as <vm> <snapshot-name>
```

**Launch a Multipass VM With User Data**

```console
$ multipass launch 24.04 --name <name> --cpus 2 --memory 4G --disk 20G --cloud-init user-data
```

**List Multipass VMs**

```console
$ multipass list
```

**Check cloud-init in a Multipass VM**

```console
$ multipass exec <name> -- cloud-init status --long
```

**Open a Shell in a Multipass VM**

```console
$ multipass shell <name>
```

**Delete and Purge a Multipass VM**

Warning: Deletes the VM and its disk with no way to recover them.

```console
$ multipass delete --purge <name>
```

#### Disk Images

**Show a Disk Image's Format and Size**

```console
$ qemu-img info <image>.qcow2
```

**Convert a Raw Image to QCOW2**

```console
$ qemu-img convert -p -f raw -O qcow2 <image>.raw <image>.qcow2
```

**Convert a QCOW2 Image to Raw**

```console
$ qemu-img convert -p -f qcow2 -O raw <image>.qcow2 <image>.raw
```

**Grow a Disk Image**

Warning: Never run against a running VM's image.

```console
$ qemu-img resize <image>.qcow2 +20G
```

### Terraform

The full [Terraform manual](/docs/terraform/) explains each of these.

#### Install and Version

**Download a Release Archive**

```console
$ curl -LO https://releases.hashicorp.com/terraform/1.17.3/terraform_1.17.3_linux_amd64.zip
```

**Download the Release Checksums**

```console
$ curl -LO https://releases.hashicorp.com/terraform/1.17.3/terraform_1.17.3_SHA256SUMS
```

**Verify the Archive Checksum**

```console
$ sha256sum --check --ignore-missing terraform_1.17.3_SHA256SUMS
```

**Install the Binary on the Path**

```console
$ sudo install -m 0755 terraform /usr/local/bin/terraform
```

**Add the HashiCorp Homebrew Tap**

```console
$ brew tap hashicorp/tap
```

**Install Terraform With Homebrew**

```console
$ brew install hashicorp/tap/terraform
```

**Check the Installed Version**

```console
$ terraform version
```

**Print the Version as JSON**

```console
$ terraform version -json
```

**Turn On Tab Completion**

```console
$ terraform -install-autocomplete
```

#### Initialize and Backends

**Initialize a Working Directory**

```console
$ terraform init
```

**Upgrade Providers and Modules**

```console
$ terraform init -upgrade
```

**Reconfigure the Backend Without Copying State**

```console
$ terraform init -reconfigure
```

**Initialize With a Backend Settings File**

```console
$ terraform init -backend-config=prod.backend.hcl
```

**Set One Backend Setting Inline**

```console
$ terraform init -backend-config="key=staging/terraform.tfstate"
```

**Switch to Another Environment's Backend**

```console
$ terraform init -reconfigure -backend-config=staging.backend.hcl
```

**Carry State Into a New Backend**

Warning: Back up the state first and migrate from one machine only; two concurrent migrations can split the state.

```console
$ terraform init -migrate-state
```

**Migrate State Without Prompts**

Warning: It copies state into the new backend without asking, so run it once, from one machine, after a backup.

```console
$ terraform init -migrate-state -force-copy
```

**Initialize Without the Backend**

```console
$ terraform init -backend=false
```

**Initialize Another Directory**

```console
$ terraform -chdir=environments/prod init
```

**Initialize Without Prompts**

```console
$ terraform init -input=false
```

**Fail CI on a Lock File Change**

```console
$ terraform init -lockfile=readonly
```

#### Modules

**Download Modules Only**

```console
$ terraform get
```

**Update Downloaded Modules**

```console
$ terraform get -update
```

**List Modules and Resolved Versions**

```console
$ terraform modules -json
```

#### Format, Validate and Test

**Format the Current Directory**

```console
$ terraform fmt
```

**Format the Whole Tree**

```console
$ terraform fmt -recursive
```

**Check Formatting Without Changing Files**

```console
$ terraform fmt -recursive -check -diff
```

**Validate a Configuration**

```console
$ terraform validate
```

**Validate With JSON Output**

```console
$ terraform validate -json
```

**Run Module Tests**

Warning: Run blocks that apply create real infrastructure that costs money; a failed cleanup can leave it running.

```console
$ terraform test
```

**Run One Test File**

```console
$ terraform test -filter=tests/<file>.tftest.hcl
```

**Run Tests With Plan and State Output**

```console
$ terraform test -verbose
```

**Write a JUnit Test Report**

```console
$ terraform test -junit-xml=test-results.xml
```

#### Plan and Review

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

**Show a Saved Plan as JSON**

```console
$ terraform show -json release.tfplan
```

**List What a Saved Plan Changes**

```console
$ terraform show -json release.tfplan | jq -r '.resource_changes[] | select(.change.actions != ["no-op"]) | "\(.change.actions | join(",")) \(.address)"'
```

**List What a Saved Plan Deletes**

```console
$ terraform show -json release.tfplan | jq -r '.resource_changes[] | select(.change.actions | index("delete")) | .address'
```

**Find What Forces a Replacement**

```console
$ terraform show release.tfplan | grep -n 'forces replacement'
```

**Save a Plan as Plain Text**

```console
$ terraform show -no-color release.tfplan > plan.txt
```

**Gate CI on Pending Changes**

```console
$ terraform plan -detailed-exitcode
```

**Plan in CI Without Prompts**

```console
$ terraform plan -input=false -out=release.tfplan
```

**Stream the Plan as JSON**

```console
$ terraform plan -json
```

**Plan Without Refreshing**

```console
$ terraform plan -refresh=false
```

**Wait for a Held State Lock**

```console
$ terraform plan -lock-timeout=5m
```

#### Variables

**Plan with a Variables File**

```console
$ terraform plan -var-file=prod.tfvars
```

**Plan an Environment Into a Saved Plan**

```console
$ terraform plan -var-file=prod.tfvars -out=prod.tfplan
```

**Layer Two Variables Files**

```console
$ terraform plan -var-file=common.tfvars -var-file=prod.tfvars
```

**Set One Variable Inline**

```console
$ terraform plan -var 'instance_count=3'
```

**Set a Variable From the Environment**

```console
$ TF_VAR_instance_count=3 terraform plan
```

#### Apply, Replace and Target

**Apply Changes Interactively**

```console
$ terraform apply
```

**Apply a Saved Plan**

```console
$ terraform apply release.tfplan
```

**Apply a Saved Plan in CI**

```console
$ terraform apply -input=false release.tfplan
```

**Apply Without a Prompt**

Warning: Applies a plan nobody reviewed.

```console
$ terraform apply -auto-approve
```

**Limit Concurrent Operations**

```console
$ terraform apply -parallelism=3
```

**Plan the Replacement of One Resource**

```console
$ terraform plan -replace=<addr>
```

**Replace One Resource During Apply**

Warning: Destroys and re-creates the resource; read the plan before you confirm.

```console
$ terraform apply -replace=<addr>
```

**Remove a Taint Mark**

```console
$ terraform untaint <addr>
```

**Plan Only One Resource**

Warning: Leaves the rest of the configuration unapplied; follow it with a full plan.

```console
$ terraform plan -target=<addr>
```

**Target Resources With Keyed Addresses**

```console
$ terraform plan -target='module.network.aws_subnet.this["app"]' -target=module.network.aws_route_table.main
```

**Apply Only One Resource**

Warning: Leaves the rest of the configuration unapplied; follow it with a full plan.

```console
$ terraform apply -target=<addr>
```

#### Outputs and Console

**Print All Output Values**

```console
$ terraform output
```

**Print One Output Value for a Script**

```console
$ terraform output -raw instance_ip
```

**Print All Outputs as JSON**

```console
$ terraform output -json
```

**Print a List Output One Item per Line**

```console
$ terraform output -json web_ips | jq -r '.[]'
```

**Write a Sensitive Output to a Private File**

Warning: Overwrites any file of that name.

```console
$ (umask 077 && terraform output -raw <output-name> > <keyfile>.pem)
```

**Open the Console**

```console
$ terraform console
```

**Evaluate One Expression**

```console
$ echo 'cidrsubnet("10.20.0.0/16", 8, 4)' | terraform console
```

**Open the Console With an Environment's Variables**

```console
$ terraform console -var-file=prod.tfvars
```

**Open the Console Against a Fresh Plan**

```console
$ terraform console -plan
```

#### Read the State

**List Resources in State**

```console
$ terraform state list
```

**List Resources Under One Module**

```console
$ terraform state list module.vpc
```

**Check Whether State Knows a Name**

```console
$ terraform state list | grep <name>
```

**Show One Resource's State**

```console
$ terraform state show <addr>
```

**Show a Keyed Resource's State**

```console
$ terraform state show 'module.network.aws_subnet.this["app"]'
```

**Find the Address of a Real Object**

```console
$ terraform state list -id=<provider-specific-id>
```

**Show the Whole State Readably**

```console
$ terraform show
```

**Show the State as JSON**

```console
$ terraform show -json
```

**Read the Raw State**

```console
$ terraform state pull
```

**Print the State Serial and Lineage**

```console
$ terraform state pull | jq '{serial, lineage}'
```

**Search the State for Secrets**

```console
$ terraform state pull | grep -i -E 'password|secret|token'
```

#### Move, Forget and Adopt Resources

**Back Up the State With a Timestamp**

```console
$ terraform state pull > state.backup.$(date +%Y%m%d%H%M%S).json
```

**Preview a State Move**

```console
$ terraform state mv -dry-run 'aws_subnet.this["app"]' 'aws_subnet.this["application"]'
```

**Rename a Resource in State**

```console
$ terraform state mv <old-addr> <new-addr>
```

**Move a Resource Into a Module**

```console
$ terraform state mv aws_instance.web module.app.aws_instance.web
```

**Rename a Keyed Resource in State**

```console
$ terraform state mv 'aws_subnet.this["app"]' 'aws_subnet.this["application"]'
```

**Preview a State Removal**

```console
$ terraform state rm -dry-run 'module.network.aws_subnet.this["app"]'
```

**Stop Managing a Resource Without Deleting It**

```console
$ terraform state rm <addr>
```

**Adopt an Existing Resource**

```console
$ terraform import <addr> <provider-specific-id>
```

**Import Into a Keyed Resource With Variables**

```console
$ terraform import -var-file=prod.tfvars 'module.network.aws_subnet.this["app"]' <provider-specific-id>
```

**Generate Configuration for Import Blocks**

```console
$ terraform plan -generate-config-out=generated.tf
```

**Change a Provider's Source in State**

```console
$ terraform state replace-provider registry.terraform.io/<old-namespace>/<type> registry.terraform.io/<new-namespace>/<type>
```

#### Recover the State

**Upload a Repaired State File**

Warning: Overwrites the remote state completely.

```console
$ terraform state push errored.tfstate
```

**List Stored Versions of the State Object**

```console
$ aws s3api list-object-versions --bucket <bucket> --prefix <key> --query 'Versions[].[VersionId,LastModified,Size]' --output table
```

**Download an Earlier State Version**

```console
$ aws s3api get-object --bucket <bucket> --key <key> --version-id <version-id> restored.tfstate
```

**Check a Restored State's Lineage**

```console
$ jq '{serial, lineage}' restored.tfstate
```

**Upload an Older State Over the Current One**

Warning: It overwrites the current state, so Terraform forgets every object created after that version.

```console
$ terraform state push -force restored.tfstate
```

#### Workspaces

**List Workspaces**

```console
$ terraform workspace list
```

**Show the Current Workspace**

```console
$ terraform workspace show
```

**Create a Workspace**

```console
$ terraform workspace new staging
```

**Switch Workspaces**

```console
$ terraform workspace select staging
```

**Switch, Creating the Workspace if Missing**

```console
$ terraform workspace select -or-create staging
```

**Select a Workspace From the Environment**

```console
$ TF_WORKSPACE=staging terraform plan
```

**Delete a Workspace**

Warning: It deletes that workspace's state file.

```console
$ terraform workspace delete staging
```

**Delete a Workspace That Still Tracks Resources**

Warning: Its resources keep running with nothing managing them, and the state that tracked them is gone.

```console
$ terraform workspace delete -force staging
```

#### Drift and State Locks

**Detect Drift Without Proposing Fixes**

```console
$ terraform plan -refresh-only
```

**Detect Drift With an Exit Code**

```console
$ terraform plan -refresh-only -detailed-exitcode
```

**Run a Scheduled Drift Check**

```console
$ terraform plan -refresh-only -detailed-exitcode -lock-timeout=10m
```

**Accept Drift Into State**

```console
$ terraform apply -refresh-only
```

**Plan Without Taking the Lock**

```console
$ terraform plan -lock=false
```

**Read a Stuck DynamoDB Lock**

```console
$ aws dynamodb get-item --table-name <lock-table> --key '{"LockID": {"S": "example-tfstate/network/terraform.tfstate"}}'
```

**Release a Stuck State Lock**

Warning: Only run this when no other operation actually holds the lock; forcing it while one does can corrupt state.

```console
$ terraform force-unlock <lock-id>
```

**Release a Stuck Lock Without a Prompt**

Warning: Only after you confirm the lock holder has stopped and no other run started; releasing a live lock can corrupt state.

```console
$ terraform force-unlock -force <lock-id>
```

#### Destroy

**Preview a Destroy**

```console
$ terraform plan -destroy
```

**Save a Destroy Plan**

```console
$ terraform plan -destroy -out=destroy.tfplan
```

**Apply a Saved Destroy Plan**

Warning: It deletes everything the saved plan lists, with no prompt.

```console
$ terraform apply destroy.tfplan
```

**Destroy Infrastructure**

Warning: Destroys every resource the configuration manages, with a confirmation prompt.

```console
$ terraform destroy
```

**Destroy One Resource and Its Dependents**

Warning: It also deletes every resource that depends on the target.

```console
$ terraform destroy -target=<addr>
```

#### Providers and Offline Mirrors

**Show Required Providers**

```console
$ terraform providers
```

**Lock Provider Checksums for Several Platforms**

```console
$ terraform providers lock -platform=linux_amd64 -platform=darwin_arm64 -platform=windows_amd64
```

**Build an Offline Provider Mirror**

```console
$ terraform providers mirror -platform=linux_amd64 /opt/terraform/providers
```

**Initialize From a Local Provider Directory**

```console
$ terraform init -plugin-dir=/opt/terraform/providers
```

**Initialize With a Custom CLI Configuration**

```console
$ TF_CLI_CONFIG_FILE=/opt/terraform/mirror.tfrc terraform init
```

**Lock Checksums From a Local Mirror**

```console
$ terraform providers lock -fs-mirror=/opt/terraform/providers -platform=linux_amd64
```

**Dump Every Provider Schema**

```console
$ terraform providers schema -json
```

**List the Attributes of One Resource Type**

```console
$ terraform providers schema -json | jq '.provider_schemas["registry.terraform.io/hashicorp/aws"].resource_schemas.aws_instance.block.attributes | keys'
```

#### Environment Variables

**Mark the Run as Automation**

```console
$ export TF_IN_AUTOMATION=1
```

**Turn Off Prompts for Every Command**

```console
$ export TF_INPUT=0
```

**Add Flags to One Subcommand**

```console
$ TF_CLI_ARGS_plan="-lock-timeout=5m" terraform plan
```

**Create a Provider Cache Directory**

```console
$ mkdir -p "$HOME/.terraform.d/plugin-cache"
```

**Share One Provider Cache**

```console
$ export TF_PLUGIN_CACHE_DIR="$HOME/.terraform.d/plugin-cache"
```

**Use a Separate Data Directory per Environment**

```console
$ export TF_DATA_DIR=.terraform-prod
```

**Give the Registry More Time**

```console
$ export TF_REGISTRY_CLIENT_TIMEOUT=30
```

#### Debugging and Graphs

**Turn On Debug Logs for One Run**

```console
$ TF_LOG=DEBUG terraform plan
```

**Debug a Backend That Init Cannot Reach**

```console
$ TF_LOG=DEBUG terraform init
```

**Write a Trace Log to a File**

```console
$ TF_LOG=TRACE TF_LOG_PATH=./terraform.log terraform apply release.tfplan
```

**Log Only the Providers**

```console
$ TF_LOG_PROVIDER=TRACE terraform plan
```

**Capture a Crash Report**

```console
$ terraform plan 2> crash.txt
```

**Print the Dependency Graph**

```console
$ terraform graph
```

**Render the Dependency Graph as an Image**

```console
$ terraform graph | dot -Tsvg > graph.svg
```

**Highlight a Dependency Cycle**

```console
$ terraform graph -type=plan -draw-cycles | dot -Tsvg > cycles.svg
```

**Print the Graph as Mermaid**

```console
$ terraform graph -format=mermaid
```

#### OpenTofu Core Cycle

**Install OpenTofu With Homebrew**

```console
$ brew install opentofu
```

**Check the OpenTofu Version**

```console
$ tofu version
```

**Initialize With OpenTofu**

```console
$ tofu init
```

**Check Formatting With OpenTofu**

```console
$ tofu fmt -recursive -check
```

**Validate With OpenTofu**

```console
$ tofu validate
```

**Save a Plan With OpenTofu**

```console
$ tofu plan -out=release.tfplan
```

**Apply a Saved Plan With OpenTofu**

```console
$ tofu apply release.tfplan
```

**List State With OpenTofu**

```console
$ tofu state list
```

**Run Tests With OpenTofu**

Warning: Run blocks that apply create real infrastructure; a failed cleanup can leave it running.

```console
$ tofu test
```

**Destroy With OpenTofu**

Warning: It deletes every resource in the state; the only recovery is rebuilding and restoring data from backups.

```console
$ tofu destroy
```

#### OpenTofu Migration and Features

**Confirm OpenTofu Proposes No Changes**

```console
$ tofu plan -detailed-exitcode
```

**Apply Once After Moving to OpenTofu**

```console
$ tofu apply
```

**Pass Variables to Init for Early Evaluation**

```console
$ tofu init -var-file=prod.tfvars
```

**Plan Everything Except One Resource**

Warning: The excluded resource and its dependents stay unapplied, so follow it with a full plan.

```console
$ tofu plan -exclude=<addr>
```

**Exclude Addresses Listed in a File**

Warning: Every listed address and its dependents stay unapplied, so follow it with a full plan.

```console
$ tofu plan -exclude-file=exclude.txt
```

**Pass Encryption Settings From the Environment**

Warning: Losing the key or passphrase it names makes the encrypted state unreadable.

```console
$ export TF_ENCRYPTION="$(cat encryption.hcl)"
```

**Build an OpenTofu Provider Mirror**

```console
$ tofu providers mirror -platform=linux_amd64 /opt/tofu/providers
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

**Install Roles and Collections Together**

```console
$ ansible-galaxy install -r requirements.yml
```

**Install Roles Into the Project**

```console
$ ansible-galaxy role install -r requirements.yml -p roles
```

**Install Collections Into the Project**

```console
$ ansible-galaxy collection install -r requirements.yml -p ./collections
```

**Upgrade Collections Within Their Constraints**

```console
$ ansible-galaxy collection install -r requirements.yml --upgrade
```

**List Installed Collections**

```console
$ ansible-galaxy collection list
```

**Bundle Collections for a Disconnected Network**

```console
$ ansible-galaxy collection download -r requirements.yml -p ./collection_bundle
```

**Install Collections Without Network Access**

```console
$ ansible-galaxy collection install -r requirements.yml --offline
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

**Show One Group's Branch of the Tree**

```console
$ ansible-inventory -i inventory.ini --graph web
```

**Print the Full Inventory as JSON**

```console
$ ansible-inventory -i inventory.ini --list
```

**Print the Inventory as YAML**

```console
$ ansible-inventory -i inventory.ini --list --yaml
```

**Print Every Variable One Host Gets**

```console
$ ansible-inventory -i inventory.ini --host <host>
```

**List Hosts a Pattern Matches**

```console
$ ansible <pattern> -i inventory.ini --list-hosts
```

**Test Connectivity to All Hosts**

```console
$ ansible all -i inventory.ini -m ansible.builtin.ping
```

**Ping a Host That Is Not in the Inventory**

```console
$ ansible all -i '192.0.2.50,' -u <user> -m ansible.builtin.ping
```

**Connect With a Specific User and Key**

```console
$ ansible <pattern> -i inventory.ini -u <user> --private-key ~/.ssh/<keyfile> -m ansible.builtin.ping
```

**Reach Hosts Through a Jump Host**

```console
$ ansible <pattern> -i inventory.ini --ssh-common-args='-o ProxyJump=<user>@<jump-host>' -m ansible.builtin.ping
```

**Wait for Hosts to Accept Connections**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.wait_for_connection -a 'timeout=600'
```

**Show the Full SSH Command for a Host**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.ping -vvvv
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

**Run a Command as Another User**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.command -a 'whoami' -b --become-user <user>
```

**Collect a File From Every Host**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.fetch -a 'src=/etc/os-release dest=./collected/'
```

**Upgrade Packages as a Background Job**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.apt -a 'upgrade=dist update_cache=true' -b -B 1800 -P 30
```

**Reboot Hosts One at a Time**

Warning: Reboots every host the pattern matches; check it with --list-hosts first.

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.reboot -b --forks 1
```

**Gather Facts from a Host**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup
```

**Gather Only Matching Facts**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup -a 'filter=ansible_default_ipv4'
```

**Filter Facts by Wildcard**

```console
$ ansible <pattern> -i inventory.ini -m ansible.builtin.setup -a 'filter=ansible_distribution*'
```

**Gather Only the Network Facts**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.setup -a 'gather_subset=!all,network'
```

**Print What a Variable Resolves To**

```console
$ ansible <host> -i inventory.ini -m ansible.builtin.debug -a 'var=ansible_host'
```

#### Bring Up a Fresh Machine

**Record a New Host's SSH Key**

```console
$ ssh-keyscan -H 192.0.2.50 >> ~/.ssh/known_hosts
```

**Install Python With the Raw Module**

```console
$ ansible new -i inventory.ini -u <user> -k -K -b -m ansible.builtin.raw -a 'apt-get update && apt-get install -y python3'
```

**Push Your SSH Key With a Password Login**

```console
$ ansible new -i inventory.ini -u <user> -k -m ansible.posix.authorized_key -a "user=<user> key={{ lookup('ansible.builtin.file', '~/.ssh/id_ed25519.pub') }}"
```

**Confirm Key Login and Python**

```console
$ ansible new -i inventory.ini -u <user> -m ansible.builtin.ping
```

**Run the Bootstrap Play With Password Prompts**

```console
$ ansible-playbook -i inventory.ini bootstrap.yml -u <user> -k -K
```

**Dry Run the Site Playbook on New Hosts**

```console
$ ansible-playbook -i inventory.ini site.yml --limit new --check --diff
```

**Skip Host Key Checking for One Run**

Warning: Accepts any host key, including an impostor's; use only on an isolated lab network.

```console
$ ANSIBLE_HOST_KEY_CHECKING=False ansible new -i inventory.ini -m ansible.builtin.ping
```

**Remove a Changed Host Key**

```console
$ ssh-keygen -R <address>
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

**Dry Run One Host First**

```console
$ ansible-playbook -i inventory.ini site.yml --limit web1 --check --diff
```

**Apply and Show Each File's Diff**

```console
$ ansible-playbook -i inventory.ini site.yml --diff
```

**List a Playbook's Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --list-tasks
```

**List a Playbook's Tags**

```console
$ ansible-playbook -i inventory.ini site.yml --list-tags
```

**Run Only Tagged Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --tags 'deploy,config'
```

**Skip Tagged Tasks**

```console
$ ansible-playbook -i inventory.ini site.yml --skip-tags 'slow'
```

**Limit a Run to Part of the Inventory**

```console
$ ansible-playbook -i inventory.ini site.yml --limit 'web:&staging'
```

**Limit a Run to Named Hosts**

```console
$ ansible-playbook -i inventory.ini site.yml --limit 'web1,db1'
```

**List the Hosts a Run Would Touch**

```console
$ ansible-playbook -i inventory.ini site.yml --limit web1 --list-hosts
```

**Rerun Only the Hosts That Failed**

```console
$ ansible-playbook -i inventory.ini site.yml --limit @site.retry
```

**Resume at a Named Task**

```console
$ ansible-playbook -i inventory.ini site.yml --start-at-task 'Restart application'
```

**Confirm Each Task Before It Runs**

```console
$ ansible-playbook -i inventory.ini site.yml --step
```

**Run With Connection Detail**

```console
$ ansible-playbook -i inventory.ini site.yml -vvv
```

**Pass One Variable**

```console
$ ansible-playbook -i inventory.ini site.yml -e app_version=2.4.1
```

**Pass a File of Variables**

```console
$ ansible-playbook -i inventory.ini site.yml -e @release_vars.yml
```

**Pass Typed Variables as JSON**

```console
$ ansible-playbook -i inventory.ini site.yml -e '{"replicas": 3, "canary": true}'
```

**Become Root With a Sudo Password Prompt**

```console
$ ansible-playbook -i inventory.ini site.yml -b -K
```

**Run as a Different User With a Specific Key**

```console
$ ansible-playbook -i inventory.ini site.yml -u <user> --private-key ~/.ssh/<keyfile>
```

**Test a Play on the Control Node**

```console
$ ansible-playbook -i 'localhost,' -c local site.yml -e target=localhost --check
```

**Run Handlers Even After a Failure**

```console
$ ansible-playbook -i inventory.ini site.yml --force-handlers
```

**Raise the Number of Parallel Hosts**

```console
$ ansible-playbook -i inventory.ini site.yml --forks 25
```

**Force Fresh Facts Despite the Cache**

```console
$ ansible-playbook -i inventory.ini site.yml --flush-cache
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

**Encrypt an Existing File**

```console
$ ansible-vault encrypt host_vars/db1/secrets.yml
```

**Encrypt a File Under a Labeled Vault ID**

```console
$ ansible-vault encrypt --vault-id prod@prompt host_vars/db1/secrets.yml
```

**Encrypt One Value From Standard Input**

```console
$ ansible-vault encrypt_string --vault-id prod@prompt --stdin-name 'api_token'
```

**Change a Vault File's Password**

```console
$ ansible-vault rekey group_vars/prod/secrets.yml
```

**Rekey Many Files Without Prompts**

```console
$ ansible-vault rekey --vault-password-file ~/.vault_pass_old --new-vault-password-file ~/.vault_pass_new group_vars/*/secrets.yml
```

**Run a Playbook with a Vault Password Prompt**

```console
$ ansible-playbook -i inventory.ini site.yml --ask-vault-pass
```

**Run a Playbook With a Vault Password File**

```console
$ ansible-playbook -i inventory.ini site.yml --vault-password-file ~/.vault_pass
```

**Run With Labeled Vault IDs**

```console
$ ansible-playbook -i inventory.ini site.yml --vault-id prod@~/.vault_pass_prod --vault-id dev@prompt
```

**Decrypt a Vault File to Plaintext**

Warning: Leaves the plaintext on disk until you re-encrypt or delete it; prefer view or edit.

```console
$ ansible-vault decrypt host_vars/db1/secrets.yml
```

#### Lint, Docs and Configuration

**Lint One Playbook**

```console
$ ansible-lint site.yml
```

**Lint Against the Strictest Profile**

```console
$ ansible-lint --profile production
```

**Record Current Lint Findings as Ignored**

```console
$ ansible-lint --generate-ignore
```

**Lint Without Network Access**

```console
$ ansible-lint --offline
```

**Show Changed Configuration Settings**

```console
$ ansible-config dump --only-changed
```

**Include Plugin Settings in the Dump**

```console
$ ansible-config dump --only-changed -t all
```

**Find Unknown Configuration Settings**

```console
$ ansible-config validate
```

**List the Modules in One Collection**

```console
$ ansible-doc -l ansible.posix
```

**List Connection Plugins**

```console
$ ansible-doc -t connection -l
```

**Read a Lookup Plugin's Documentation**

```console
$ ansible-doc -t lookup ansible.builtin.file
```

**Print Task Results as YAML**

```console
$ ANSIBLE_CALLBACK_RESULT_FORMAT=yaml ansible-playbook -i inventory.ini site.yml
```

**Time Each Task**

```console
$ ANSIBLE_CALLBACKS_ENABLED=ansible.posix.profile_tasks ansible-playbook -i inventory.ini site.yml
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

**Print the CLI Version as JSON**

```console
$ zarf version -o json
```

**Load Zsh Completion for This Session**

```console
$ source <(zarf completion zsh)
```

**Install Zsh Completion for Every Shell**

```console
$ zarf completion zsh > "${fpath[1]}/_zarf"
```

**Show the Active Kubeconfig Context**

```console
$ zarf tools kubectl config current-context
```

**Download the Matching Init Package**

```console
$ zarf tools download-init -o .
```

**Initialize a Cluster**

```console
$ zarf init --confirm
```

**Initialize With the Git Server**

```console
$ zarf init --components=git-server --confirm
```

**Initialize on a Different Registry NodePort**

```console
$ zarf init --registry-port=30333 --confirm
```

**Initialize With Opt-In Agent Mutation**

```console
$ zarf init --agent-mutation-policy labeled --confirm
```

**Initialize With an Init Values File**

```console
$ zarf init --values init-values.yaml --confirm
```

**Initialize Against an External Registry**

```console
$ zarf init --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Initialize Against an External Git Server**

```console
$ zarf init --git-url https://git.example.test --git-push-username <user> --git-push-password <password> --confirm
```

**Generate an Agent Certificate for One Year**

```console
$ zarf tools gen-pki agent-hook.zarf.svc --duration 8760h
```

**Initialize With Your Own Agent Certificate**

```console
$ zarf init --agent-tls-ca tls.ca --agent-tls-cert tls.crt --agent-tls-key tls.key --confirm
```

**Initialize in Proxy Registry Mode**

```console
$ zarf init --registry-mode=proxy --injector-image=<image> --confirm
```

#### Author Package Definitions

**Render a Create-Time Template**

```console
$ zarf dev template --set VERSION=1.0.0
```

**Render a Template From a Values File**

```console
$ zarf dev template --set-file template-values.yaml
```

**Convert a v1alpha1 Definition to v1beta1**

```console
$ zarf dev upgrade zarf.yaml > zarf-v1beta1.yaml
```

**Generate a Definition From a Git Chart**

```console
$ zarf dev generate podinfo --url https://github.com/stefanprodan/podinfo.git --version 6.4.0 --gitPath charts/podinfo --output-directory ./podinfo
```

**Generate a Values Schema**

```console
$ zarf dev generate-schema . > values.schema.json
```

**Compute a SHA-256 for a File or URL**

```console
$ zarf dev sha256sum https://example.com/<file>
```

**Show the Fully Rendered Definition**

```console
$ zarf dev inspect definition .
```

**Render Manifests Before Building**

```console
$ zarf dev inspect manifests .
```

**Show Chart Values Files Before Building**

```console
$ zarf dev inspect values-files .
```

**Show Why an Image Is Needed**

```console
$ zarf dev find-images . --why <image>
```

**Add Missing Images to the Definition**

Warning: Rewrites zarf.yaml; comments and blank lines may change.

```console
$ zarf dev find-images . --update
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

#### Build Options

**Build for arm64**

```console
$ zarf package create . -a arm64 --confirm
```

**Split a Package Into 500 MB Parts**

```console
$ zarf package create . -m 500 --confirm
```

**Build Without SBOMs**

```console
$ zarf package create . --skip-sbom --confirm
```

**Build a Differential Package**

```console
$ zarf package create . --differential ./zarf-package-<name>-<arch>-<old-version>.tar.zst --confirm
```

**Write the Package to a Directory**

```console
$ zarf package create . -o ./build --confirm
```

**Build Straight to a Registry**

```console
$ zarf package create . -o oci://registry.example.test/<project> --confirm
```

**Write SBOMs to a Directory**

```console
$ zarf package create . --sbom-out ./sbom --confirm
```

**Build One Flavor**

```console
$ zarf package create . --flavor <flavor> --confirm
```

**Pull Images Through a Mirror**

```console
$ zarf package create . --registry-override docker.io=registry.example.test/dockerio --confirm
```

**Fill v1alpha1 Templates at Build Time**

```console
$ zarf package create . --set VERSION=1.0.0 --confirm
```

**Build With Debug Logging**

```console
$ zarf package create . --log-level debug --confirm
```

**Build With Cache and Temp on Another Disk**

```console
$ zarf package create . --cache /mnt/<large-disk>/zarf-cache --tmpdir /mnt/<large-disk>/tmp --confirm
```

**Clear the Build Cache**

```console
$ zarf tools clear-cache
```

**Build and Deploy to a Test Cluster**

```console
$ zarf dev deploy .
```

**Build and Deploy With a Test Value**

```console
$ zarf dev deploy . --set-values site.message="Test build"
```

#### Inspect Packages in Depth

**Render a Package's Manifests**

```console
$ zarf package inspect manifests zarf-package-<name>-<arch>-<version>.tar.zst
```

**Render Manifests for One Component With Values**

```console
$ zarf package inspect manifests <package.tar.zst> --components core --values site-values.yaml
```

**Extract a Package's SBOMs**

```console
$ zarf package inspect sbom zarf-package-<name>-<arch>-<version>.tar.zst --output ./sbom
```

**Extract One Component's SBOMs**

```console
$ zarf package inspect sbom <package.tar.zst> --keys core --output ./sbom
```

**Print a Package Digest**

```console
$ zarf package inspect digest <package.tar.zst>
```

**Show a Package's Values Files**

```console
$ zarf package inspect values-files <package.tar.zst>
```

**Extract a Package's Documentation**

```console
$ zarf package inspect documentation <package.tar.zst> --output ./docs
```

**Read the Init Package Migration Guide**

```console
$ zarf package inspect documentation zarf-init-<arch>-v<new-version>.tar.zst --keys=migration
```

**List Images of a Deployed Package**

```console
$ zarf package inspect images <name>
```

**Show a Deployed Package's Definition**

```console
$ zarf package inspect definition <name>
```

**Unpack a Package Tarball**

```console
$ zarf tools archiver decompress <package.tar.zst> ./unpacked --unarchive-all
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

**Show One Deployed Package**

```console
$ zarf package list <name>
```

**List Deployed Packages as JSON**

```console
$ zarf package list -o json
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

**Remove Selected Components**

Warning: Uninstalls the named components and deletes their workloads.

```console
$ zarf package remove <name> --components <component> --confirm
```

**Remove a Package by Its Tarball**

Warning: Uninstalls the package's deployed components and deletes their workloads.

```console
$ zarf package remove <package.tar.zst> --confirm
```

**Remove Zarf from the Cluster**

Warning: Removes Zarf, its registry and its agent from the cluster.

```console
$ zarf destroy --confirm
```

**Remove Zarf and Everything It Installed**

Warning: Also uninstalls every chart Zarf deployed outside the zarf namespace, your applications included.

```console
$ zarf destroy --remove-components --confirm
```

#### Deploy Options

**Deploy Chosen Optional Components**

```console
$ zarf package deploy <package.tar.zst> --components "debug-tools" --confirm
```

**Deploy With a Values File**

```console
$ zarf package deploy <package.tar.zst> --values site-values.yaml --confirm
```

**Set One Value at Deploy Time**

```console
$ zarf package deploy <package.tar.zst> --set-values site.message="Maintenance tonight" --confirm
```

**Deploy With More Time and Retries**

```console
$ zarf package deploy <package.tar.zst> --timeout 30m --retries 5 --confirm
```

**Adopt Existing Resources on Deploy**

```console
$ zarf package deploy <package.tar.zst> --take-ownership --confirm
```

**Take Back Conflicting Fields**

```console
$ zarf package deploy <package.tar.zst> --force-conflicts --confirm
```

**Deploy Into Another Namespace**

```console
$ zarf package deploy <package.tar.zst> --namespace <namespace> --confirm
```

**Deploy Without Pushing Images**

```console
$ zarf package deploy <package.tar.zst> --connected --confirm
```

**Deploy a Split Package**

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst.part000 --confirm
```

**Deploy From an HTTPS URL**

```console
$ zarf package deploy https://packages.example.test/<package.tar.zst> --shasum <sha256> --confirm
```

**Deploy From an OCI Registry**

```console
$ zarf package deploy oci://registry.example.test/<project>/<name>:<version> --confirm
```

**Deploy With Debug Logging**

```console
$ ZARF_LOG_LEVEL=debug zarf package deploy <package.tar.zst> --confirm
```

#### Publish and Pull

**Publish a Package to a Registry**

```console
$ zarf package publish zarf-package-<name>-<arch>-<version>.tar.zst oci://registry.example.test/<project>
```

**Publish Under a Custom Tag**

```console
$ zarf package publish zarf-package-<name>-<arch>-<version>.tar.zst oci://registry.example.test/<project> --tag <tag>
```

**Copy a Package Between Registries**

```console
$ zarf package publish oci://registry.example.test/<project>/<name>:<version> oci://release.example.test/<project>
```

**Pull a Package From a Registry**

```console
$ zarf package pull oci://registry.example.test/<project>/<name>:<version>
```

**Pull a Package for arm64**

```console
$ zarf package pull oci://registry.example.test/<project>/<name>:<version> -a arm64
```

**Pull a Package Into a Directory**

```console
$ zarf package pull oci://registry.example.test/<project>/<name>:<version> -o /mnt/<transfer-media>
```

**Compute a Remote Package Checksum**

```console
$ zarf dev sha256sum https://packages.example.test/<package.tar.zst>
```

**Pull a Package From an HTTPS URL**

```console
$ zarf package pull https://packages.example.test/<package.tar.zst> --shasum <sha256>
```

**Initialize From the Published Init Package**

```console
$ zarf init oci://ghcr.io/zarf-dev/packages/v1beta1/init:v1.1.0 --confirm
```

#### Sign and Verify

**Generate a Signing Key Pair**

```console
$ zarf tools gen-key
```

**Sign at Build Time**

```console
$ zarf package create . --signing-key ./cosign.key --signing-key-pass <password> --confirm
```

**Sign a Built Package**

```console
$ zarf package sign zarf-package-<name>-<arch>-<version>.tar.zst --signing-key ./cosign.key
```

**Sign With an AWS KMS Key**

```console
$ zarf package sign zarf-package-<name>-<arch>-<version>.tar.zst --signing-key awskms://alias/<key-alias>
```

**Sign a Package in a Registry**

```console
$ zarf package sign oci://registry.example.test/<project>/<name>:<version> --signing-key ./cosign.key --output ./signed
```

**Re-Sign After a Key Rotation**

Warning: Replaces the package's existing signature.

```console
$ zarf package sign <package.tar.zst> --signing-key ./new-cosign.key --overwrite
```

**Verify a Package in a Registry**

```console
$ zarf package verify oci://registry.example.test/<project>/<name>:<version> --key ./cosign.pub
```

**Check an Unsigned Package's Checksums**

```console
$ zarf package verify <package.tar.zst>
```

**Deploy Only if the Signature Is Valid**

```console
$ zarf package deploy <package.tar.zst> --key ./cosign.pub --verify=always --confirm
```

**Sign Keylessly at Build Time**

```console
$ zarf package create . --keyless --confirm
```

**Verify a Keyless Signature**

```console
$ zarf package verify <package.tar.zst> --certificate-identity <identity> --certificate-oidc-issuer <issuer>
```

**Write a Sigstore Trust Root File**

```console
$ zarf tools trusted-root create --with-default-services --out trusted_root.json
```

**Verify Against a Trust Root File**

```console
$ zarf package verify <package.tar.zst> --certificate-identity <identity> --certificate-oidc-issuer <issuer> --trusted-root trusted_root.json
```

**Deploy Without Signature Checks**

Warning: Turns off signature verification; use only on a test cluster.

```console
$ zarf package deploy <package.tar.zst> --verify=never --confirm
```

#### Registry and Images

**List Repositories in the Zarf Registry**

```console
$ zarf tools registry catalog
```

**List Tags in the Zarf Registry**

```console
$ zarf tools registry ls 127.0.0.1:31999/stefanprodan/podinfo
```

**Print an Image Digest**

```console
$ zarf tools registry digest 127.0.0.1:31999/stefanprodan/podinfo:<tag>
```

**Print an Image Manifest**

```console
$ zarf tools registry manifest 127.0.0.1:31999/stefanprodan/podinfo:<tag>
```

**Save an Image to a Tarball**

```console
$ zarf tools registry pull 127.0.0.1:31999/stefanprodan/podinfo:<tag> podinfo.tar
```

**Push an Image Tarball**

```console
$ zarf tools registry push podinfo.tar registry.example.test/stefanprodan/podinfo:6.4.0
```

**Copy an Image Between Registries**

```console
$ zarf tools registry copy ghcr.io/stefanprodan/podinfo:6.4.0 registry.example.test/stefanprodan/podinfo:6.4.0
```

**Copy Every Tag of a Repository**

```console
$ zarf tools registry copy --all-tags ghcr.io/stefanprodan/podinfo registry.example.test/stefanprodan/podinfo
```

**List Repositories in Another Registry**

```console
$ zarf tools registry catalog registry.example.test
```

**Log In to a Registry From Standard Input**

```console
$ cat <password-file> | zarf tools registry login registry.example.test --username <user> --password-stdin
```

**Log Out of a Registry**

```console
$ zarf tools registry logout registry.example.test
```

**Delete an Image by Digest**

Warning: Removes the image; pods that need it fail to pull until you redeploy.

```console
$ zarf tools registry delete 127.0.0.1:31999/stefanprodan/podinfo@sha256:<digest>
```

**Prune Unreferenced Images**

Warning: Deletes every image no deployed package references.

```console
$ zarf tools registry prune --confirm
```

**Mirror a Package Into Your Registry**

```console
$ zarf package mirror-resources <package.tar.zst> --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Mirror Only Images**

```console
$ zarf package mirror-resources <package.tar.zst> --images --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Mirror Only Git Repositories**

```console
$ zarf package mirror-resources <package.tar.zst> --repos --git-url https://git.example.test --git-push-username <user> --git-push-password <password> --confirm
```

**Mirror One Component**

```console
$ zarf package mirror-resources <package.tar.zst> --components core --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

**Mirror Images Without Tag Checksums**

```console
$ zarf package mirror-resources <package.tar.zst> --images --no-img-checksum --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

#### Credentials and Certificates

**Print the Registry Push Credential**

```console
$ zarf tools get-creds registry
```

**Print the Read-Only Registry Credential**

```console
$ zarf tools get-creds registry-readonly
```

**Print the Git Server Credential**

```console
$ zarf tools get-creds git
```

**Print All Credentials as JSON**

```console
$ zarf tools get-creds -o json
```

**Rotate Registry Credentials**

Warning: Invalidates the old registry password for every client outside Zarf.

```console
$ zarf tools update-creds registry --confirm
```

**Rotate Git Server Credentials**

Warning: Invalidates the old Git password for every client outside Zarf.

```console
$ zarf tools update-creds git --confirm
```

**Rotate the Agent Certificate**

```console
$ zarf tools update-creds agent --confirm
```

**Record New External Registry Credentials**

```console
$ zarf tools update-creds registry --registry-push-username <user> --registry-push-password <password> --confirm
```

#### Connect and Wait

**Tunnel to the Git Server**

```console
$ zarf connect git
```

**Tunnel to a Package Shortcut**

```console
$ zarf connect <connect-name>
```

**Tunnel on a Fixed Local Port**

```console
$ zarf connect <connect-name> --local-port 8080
```

**Open a Shortcut in the Browser**

```console
$ zarf connect <connect-name> --open
```

**Find Connect Shortcut Labels**

```console
$ zarf tools kubectl get services -A -l zarf.dev/connect-name
```

**Tunnel to Any Service**

```console
$ zarf connect resource --name <service> --namespace <namespace> --remote-port 8080
```

**Tunnel to One Pod**

```console
$ zarf connect resource --name <pod> --type=pod --namespace <namespace> --remote-port 8080 --local-port 9090
```

**Wait for a Deployment**

```console
$ zarf tools wait-for resource deployment <name> -n <namespace>
```

**Wait for Pods by Label**

```console
$ zarf tools wait-for resource pod app=podinfo -n <namespace>
```

**Wait for a Pod to Be Ready**

```console
$ zarf tools wait-for resource pod <pod> ready -n <namespace>
```

**Wait for a CRD to Exist**

```console
$ zarf tools wait-for resource crd <crd-name>
```

**Wait for a Service to Be Deleted**

```console
$ zarf tools wait-for resource svc <service> delete -n <namespace>
```

**Wait With a Longer Timeout**

```console
$ zarf tools wait-for resource deployment <name> -n <namespace> --timeout 10m
```

**Wait for an HTTP 200**

```console
$ zarf tools wait-for network http localhost:8080 200
```

**Wait for a TCP Port**

```console
$ zarf tools wait-for network tcp localhost:8080
```

#### Troubleshoot the Agent and Registry

**List Pods in the Zarf Namespace**

```console
$ zarf tools kubectl get pods -n zarf
```

**Find the Injector Pod**

```console
$ zarf tools kubectl get pods -n zarf -l app=zarf-injector
```

**List the Injector Payload ConfigMaps**

```console
$ zarf tools kubectl get configmaps -n zarf -l zarf-injector=payload
```

**Show the Registry Service and NodePort**

```console
$ zarf tools kubectl get services -n zarf
```

**Check the Registry Volume**

```console
$ zarf tools kubectl get pvc -n zarf
```

**List All Admission Webhooks**

```console
$ zarf tools kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

**Read the Agent Webhook Registration**

```console
$ zarf tools kubectl get mutatingwebhookconfiguration zarf -o yaml
```

**Read the Agent Log**

```console
$ zarf tools kubectl logs -n zarf deployment/agent-hook --tail=50
```

**Show Agent Labels on Every Namespace**

```console
$ zarf tools kubectl get namespaces -L zarf.dev/agent
```

**Show One Namespace's Labels**

```console
$ zarf tools kubectl get namespace <namespace> --show-labels
```

**Print Pod Images in a Namespace**

```console
$ zarf tools kubectl get pods -n <namespace> -o jsonpath='{.items[*].spec.containers[*].image}'
```

**Print a Pod's Annotations**

```console
$ zarf tools kubectl get pod <pod> -n <namespace> -o jsonpath='{.metadata.annotations}'
```

**Find Pods That Cannot Pull**

```console
$ zarf tools kubectl get pods -A | grep -E 'ImagePullBackOff|ErrImagePull'
```

**Let the Agent Rewrite a Namespace**

```console
$ zarf tools kubectl label namespace <namespace> zarf.dev/agent=mutate --overwrite
```

**Exclude a Namespace From the Agent**

```console
$ zarf tools kubectl label namespace <namespace> zarf.dev/agent=ignore --overwrite
```

**Recreate Pods After a Label Change**

```console
$ zarf tools kubectl rollout restart deployment/<name> -n <namespace>
```

**List Deployed Package Records**

```console
$ zarf tools kubectl get secrets -n zarf -l package-deploy-info
```

**Read Recent Events in a Namespace**

```console
$ zarf tools kubectl get events -n <namespace> --sort-by=.lastTimestamp
```

**Print Node Architectures**

```console
$ zarf tools kubectl get nodes -o jsonpath='{.items[*].status.nodeInfo.architecture}'
```

**Watch the Zarf Namespace in K9s**

```console
$ zarf tools monitor -n zarf
```

**Rewrite Git URLs in a File**

Warning: Overwrites the file after you confirm the diff.

```console
$ zarf dev patch-git https://git.example.test <file>
```

#### Bundled Tools

**Run kubectl Through Zarf**

```console
$ zarf tools kubectl get pods -A
```

**List Helm Releases**

```console
$ zarf tools helm list -A
```

**Show a Release's History**

```console
$ zarf tools helm history <release> -n <namespace>
```

**List Component Names With yq**

```console
$ zarf tools yq '.components[].name' zarf.yaml
```

**Pretty-Print a Pod's Containers**

```console
$ zarf tools kubectl get pod <pod> -n <namespace> -o json | zarf tools yq -P '.spec.containers'
```

**Convert JSON to YAML**

```console
$ zarf tools yq -oy '.' <file>.json
```

**Set a Field in Place With yq**

Warning: Edits the file in place with no backup.

```console
$ zarf tools yq -i '.metadata.version = "1.0.1"' zarf.yaml
```

**Generate an SBOM for an Image**

```console
$ zarf tools sbom scan registry:ghcr.io/stefanprodan/podinfo:6.4.0 -o spdx-json=podinfo.spdx.json
```

**Compress a Directory**

```console
$ zarf tools archiver compress ./site-docs site-docs.tar.zst
```

#### Configuration

**Write a Blank Config File**

```console
$ zarf dev generate-config
```

**Write a YAML Config File**

```console
$ zarf dev generate-config zarf-config.yaml
```

**Point Zarf at a Config File**

```console
$ export ZARF_CONFIG=./site-config.yaml
```

**Build for arm64 Through the Environment**

```console
$ ZARF_ARCHITECTURE=arm64 zarf package create . --confirm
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

#### Install and Set Up the Shell

**Load Zsh Completion for This Session**

```console
$ source <(uds completion zsh)
```

**Install Zsh Completion for New Shells**

```console
$ uds completion zsh > "${fpath[1]}/_uds"
```

**Alias the Embedded kubectl**

```console
$ alias k='uds zarf tools kubectl'
```

**Show the Deploy Flags**

```console
$ uds deploy --help
```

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

**Print a Bundle With Pinned Digests**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst
```

**List Images From a Bundle Definition**

```console
$ uds inspect uds-bundle.yaml --list-images
```

**List Variables of a Published Bundle**

```console
$ uds inspect oci://registry.example.test/bundles/podinfo-app:0.1.0 --list-variables
```

**Write Bundle SBOMs to a Tarball**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --sbom
```

**Extract Bundle SBOMs to a Folder**

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --sbom --extract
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

**Build and Publish in One Step**

```console
$ uds create . -o oci://registry.example.test/bundles --confirm
```

**Deploy a Published Bundle**

```console
$ uds deploy oci://registry.example.test/bundles/podinfo-app:0.1.0 --confirm
```

**Deploy Only Named Packages**

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --packages init,core --confirm
```

**Resume a Failed Deploy**

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --resume --confirm
```

**Raise the Deploy Retry Count**

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --retries 5 --confirm
```

**Take Back Fields Changed by Hand**

Warning: Overwrites manual edits to the fields Helm takes ownership of.

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --force-conflicts --confirm
```

**Deploy With One Site's Config**

```console
$ UDS_CONFIG=./site-a/uds-config.yaml uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --confirm
```

**Remove One Package From a Bundle**

Warning: Uninstalls the named package and deletes its workloads.

```console
$ uds remove uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --packages podinfo --confirm
```

#### CLI Options and Logging

**Deploy With Debug Logging**

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm --log-level debug
```

**Deploy Without Spinners or Color**

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm --no-progress --no-color
```

**Build With a Workspace Cache and Temp Dir**

```console
$ uds create . --confirm --output ./build --uds-cache ./cache --tmpdir ./tmp --no-log-file
```

**Pull With More Parallel Layers**

```console
$ uds pull oci://registry.example.test/bundles/platform:0.2.0 -o ./transfer --oci-concurrency 6
```

#### Dev Deploy

**Build and Deploy a Bundle Directory**

```console
$ uds dev deploy .
```

**Rebuild Local Packages and Deploy**

```console
$ uds dev deploy . --force-create
```

**Dev Deploy Another Package Version**

```console
$ uds dev deploy . --ref podinfo=<tag>
```

**Dev Deploy a Package Flavor**

```console
$ uds dev deploy . --flavor upstream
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

**List Tasks Including Included Files**

```console
$ uds run --list-all
```

**List Tasks as a Markdown Table**

```console
$ uds run --list=md
```

**Run an Included Task**

```console
$ uds run <include>:<task>
```

**Run a Task From Another File**

```console
$ uds run --file tasks/release.yaml publish
```

**Set a Task Variable**

```console
$ uds run build --set PACKAGE_VERSION=0.2.0
```

**Dry Run a Task**

```console
$ uds run deploy --dry-run
```

**Pass an Input to a Task**

```console
$ uds run <task> --with <input>=<value>
```

#### Operator and Policy Streams

**List the Pepr Controller Pods**

```console
$ uds zarf tools kubectl get pods -n pepr-system
```

**Stream All Admission Decisions**

```console
$ uds monitor pepr policies
```

**Stream Allowed Admissions**

```console
$ uds monitor pepr allowed
```

**Stream Denials and Operator Errors**

```console
$ uds monitor pepr failed
```

**Follow Operator Reconciles**

```console
$ uds monitor pepr operator --follow
```

**Follow Every Event With Timestamps**

```console
$ uds monitor pepr --follow --timestamps
```

**Print Raw JSON Events**

```console
$ uds monitor pepr --json
```

**Show Recent Denials in One Namespace**

```console
$ uds monitor pepr denied -n podinfo --since 1h
```

**Show Recent Mutations**

```console
$ uds monitor pepr mutated --since 15m
```

**Read the Operator Controller Log**

```console
$ uds zarf tools kubectl logs -n pepr-system -l app=pepr-uds-core-watcher --tail=50
```

**List Admission Webhooks**

```console
$ uds zarf tools kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

**Show Webhook Failure Policies**

```console
$ uds zarf tools kubectl get validatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy
```

#### Zarf Packages and Registry

**Show the Embedded Zarf Version**

```console
$ uds zarf version
```

**List Deployed Zarf Packages**

```console
$ uds zarf package list
```

**List Images in a Zarf Package**

```console
$ uds zarf package inspect images oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2
```

**Write a Zarf Package SBOM**

```console
$ uds zarf package inspect sbom oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2 --output ./sbom
```

**Render a Zarf Package's Manifests**

```console
$ uds zarf package inspect manifests oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2
```

**Check a Zarf Package Schema**

```console
$ uds zarf package inspect definition oci://registry.example.test/apps/my-app:1.2.0
```

**Remove a Zarf Package**

Warning: Uninstalls the package components and deletes their workloads.

```console
$ uds zarf package remove podinfo --confirm
```

**Check the In-Cluster Registry Pods**

```console
$ uds zarf tools kubectl get pods -n zarf
```

**Show a Pod's Real Images**

```console
$ uds zarf tools kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.containers[*].image}'
```

**Show Namespace Labels**

```console
$ uds zarf tools kubectl get namespace <namespace> --show-labels
```

**List In-Cluster Registry Repositories**

```console
$ uds zarf tools registry catalog
```

**Read an Image Digest in the Registry**

```console
$ uds zarf tools registry digest 127.0.0.1:31999/stefanprodan/podinfo:6.6.2
```

**List Tags of a Repository**

```console
$ uds zarf tools registry ls registry.example.test/stefanprodan/podinfo
```

**Show Zarf Registry Credentials**

```console
$ uds zarf tools get-creds registry
```

**Log In to a Registry**

```console
$ printf '%s' "$REGISTRY_TOKEN" | uds zarf tools registry login registry.example.test --username <username> --password-stdin
```

**Clear the Zarf Cache**

Warning: Deletes the cached images and Git repositories; the next build downloads them again.

```console
$ uds zarf tools clear-cache
```

#### Helm, Waits and Dashboards

**List Helm Releases**

```console
$ uds zarf tools helm list -A
```

**Show Release Values**

```console
$ uds zarf tools helm get values <release> -n <namespace>
```

**Show Release History**

```console
$ uds zarf tools helm history <release> -n <namespace>
```

**Wait for a Deployment**

```console
$ uds zarf tools wait-for resource deployment podinfo -n podinfo
```

**Wait for a Package to Be Ready**

```console
$ uds zarf tools wait-for resource package podinfo '{.status.phase}'=Ready -n podinfo --timeout 10m
```

**Open the k9s Dashboard**

```console
$ uds zarf tools monitor
```

**Open k9s Read Only in All Namespaces**

```console
$ uds zarf tools monitor -A --readonly
```

**List Package Names in a Bundle File**

```console
$ uds zarf tools yq '.packages[].name' uds-bundle.yaml
```

**Scan an Image for an SBOM**

```console
$ uds zarf tools sbom scan registry:ghcr.io/stefanprodan/podinfo:6.6.2
```

#### Packages and Generated Objects

**List Packages by Short Name**

```console
$ uds zarf tools kubectl get pkg -A
```

**Wait for All Packages to Be Ready**

```console
$ uds zarf tools kubectl wait --for=jsonpath='{.status.phase}'=Ready packages --all -A --timeout=10m
```

**Show a Package Spec as YAML**

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.spec}' | uds zarf tools yq -P
```

**Show a Package's Traffic Rules**

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.spec.network.allow}' | uds zarf tools yq -P
```

**Show a Package's Status**

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.status}' | uds zarf tools yq -P
```

**Describe a Package**

```console
$ uds zarf tools kubectl describe package podinfo -n podinfo
```

**List Generated Routing and Policies**

```console
$ uds zarf tools kubectl get virtualservice,authorizationpolicy,networkpolicy -n podinfo
```

**Show Network Policy Owners**

```console
$ uds zarf tools kubectl get networkpolicy -n podinfo -o custom-columns=POLICY:.metadata.name,OWNER_KIND:.metadata.ownerReferences[*].kind,OWNER:.metadata.ownerReferences[*].name
```

**Select a Package's Network Policies**

```console
$ uds zarf tools kubectl get networkpolicy -n podinfo -l uds/package=podinfo
```

**List mTLS Policies**

```console
$ uds zarf tools kubectl get peerauthentication -A
```

**List Generated Monitors**

```console
$ uds zarf tools kubectl get podmonitor,servicemonitor -n podinfo
```

**Read an SSO Client ID Safely**

```console
$ uds zarf tools kubectl get secret sso-client-uds-core-podinfo -n podinfo -o go-template='{{index .data "clientId" | base64decode}} {{index .data "redirectUris" | base64decode}}{{"\n"}}'
```

**List SSO Secret Keys Without Values**

```console
$ uds zarf tools kubectl get secret sso-client-uds-core-podinfo -n podinfo -o go-template='{{range $k, $v := .data}}{{$k}}{{"\n"}}{{end}}'
```

#### Connections, Gateways and Platform Logs

**Test a Connection From a Pod**

```console
$ uds zarf tools kubectl exec -n podinfo deploy/podinfo -- wget -T 3 -qO- http://backend.backend.svc.cluster.local:8080
```

**Show Pod and Service Labels**

```console
$ uds zarf tools kubectl get pods,svc -n podinfo --show-labels
```

**Read the Tenant Gateway Address**

```console
$ gateway_ip=$(uds zarf tools kubectl get service tenant-ingressgateway -n istio-tenant-gateway -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
```

**Request an App Through the Gateway**

```console
$ curl --fail --silent --show-error --max-time 15 --resolve "podinfo.example.com:443:$gateway_ip" --cacert root.pem https://podinfo.example.com/
```

**List Tenant Gateway Pods**

```console
$ uds zarf tools kubectl get pods -n istio-tenant-gateway
```

**Read the Tenant Gateway Log**

```console
$ uds zarf tools kubectl logs -n istio-tenant-gateway -l app=tenant-ingressgateway --tail=50
```

**List Keycloak Pods**

```console
$ uds zarf tools kubectl get pods -n keycloak
```

**Read the Keycloak Log**

```console
$ uds zarf tools kubectl logs -n keycloak -l app.kubernetes.io/name=keycloak --tail=50
```

**Read the Authservice Log**

```console
$ uds zarf tools kubectl logs -n authservice -l app.kubernetes.io/name=authservice --tail=50
```

**List Pods Oldest First**

```console
$ uds zarf tools kubectl get pods -A --sort-by=.metadata.creationTimestamp
```

**Restart a Deployment**

Warning: Replaces the pods and interrupts sessions they hold.

```console
$ uds zarf tools kubectl rollout restart deployment/podinfo -n podinfo
```

**Wait for a Rollout**

```console
$ uds zarf tools kubectl rollout status deployment/podinfo -n podinfo --timeout=120s
```

#### Exemptions and Cluster Config

**List Exemptions in Every Namespace**

```console
$ uds zarf tools kubectl get exemptions -A
```

**Read One Exemption**

```console
$ uds zarf tools kubectl get exemption node-agent -n uds-policy-exemptions -o yaml
```

**Show the Cluster Domains**

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.expose}{"\n"}'
```

**Show the Cluster Name and Tags**

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.attributes}{"\n"}'
```

**Show the CA Bundle Settings**

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.caBundle}{"\n"}'
```

**Patch the Cluster Name and Tags**

Warning: Changes the live cluster settings until the next Core deploy overwrites them.

```console
$ uds zarf tools kubectl patch clusterconfig uds-cluster-config --type=merge -p '{"spec":{"attributes":{"clusterName":"edge-01","tags":["edge","staging"]}}}'
```

#### Cluster Capacity, Network and DNS Checks

**List Storage Classes**

```console
$ uds zarf tools kubectl get storageclass
```

**Show Node CPU and Memory**

```console
$ uds zarf tools kubectl get nodes -o custom-columns=NAME:.metadata.name,CPU:.status.capacity.cpu,MEMORY:.status.capacity.memory
```

**List LoadBalancer Services**

```console
$ uds zarf tools kubectl get svc -A --field-selector spec.type=LoadBalancer
```

**List Ingress Classes**

```console
$ uds zarf tools kubectl get ingressclass
```

**Resolve the Tenant Wildcard**

```console
$ dig +short test.example.com
```

**Resolve the Admin Wildcard**

```console
$ dig +short test.admin.example.com
```

**Show the Tenant Gateway Service**

```console
$ uds zarf tools kubectl get svc -n istio-tenant-gateway tenant-ingressgateway
```

#### Gateway Certificate Checks

**Build a Full Certificate Chain**

Warning: Overwrites tenant-fullchain.pem if it exists.

```console
$ cat tenant.pem intermediate.pem root.pem > tenant-fullchain.pem
```

**Count Certificates in a Chain**

```console
$ grep -c 'BEGIN CERTIFICATE' tenant-fullchain.pem
```

**Verify a Chain and Host Name**

```console
$ openssl verify -CAfile root.pem -untrusted tenant-fullchain.pem -verify_hostname podinfo.example.com <(openssl x509 -in tenant-fullchain.pem)
```

**Check a Key Matches Its Certificate**

```console
$ diff <(openssl x509 -in tenant.pem -pubkey -noout) <(openssl pkey -in tenant.key -pubout) && echo "tenant key matches"
```

**Show Certificate Names and Expiry**

```console
$ openssl x509 -in tenant.pem -noout -subject -issuer -ext subjectAltName -enddate
```

**Base64 Encode a Chain on One Line**

Warning: Overwrites tenant-fullchain.b64 if it exists.

```console
$ base64 < tenant-fullchain.pem | tr -d '\n' > tenant-fullchain.b64
```

#### Node Kernel and Time Checks

**Print the Kernel Version**

```console
$ uname -r
```

**Check br_netfilter Is Loaded**

```console
$ awk '$1 == "br_netfilter" {print $1}' /proc/modules
```

**Check br_netfilter Is Built In**

```console
$ grep -E '/br_netfilter\.ko(\.(xz|zst|gz))?$' /lib/modules/"$(uname -r)"/modules.builtin
```

**Check BTF Is Exposed**

```console
$ ls -l /sys/kernel/btf/vmlinux
```

**Check BPF Ring Buffer Support**

```console
$ sudo bpftool feature probe | grep -i ringbuf
```

**Read File and inotify Limits**

```console
$ sysctl fs.inotify.max_user_watches fs.inotify.max_user_instances fs.nr_open fs.file-max
```

**Check the Clock Is Synchronized**

```console
$ timedatectl show --property=NTPSynchronized --value
```

**Find the Running Time Service**

```console
$ systemctl is-active chronyd chrony systemd-timesyncd
```

**List chrony Time Sources**

```console
$ chronyc -n sources -v
```

**Show chrony Offset**

```console
$ chronyc tracking
```

**Show the timesyncd Server**

```console
$ timedatectl show-timesync --property=ServerName --property=ServerAddress
```

#### Metrics, Database and Cluster Identity

**Check a Service Account Can Read Metrics**

```console
$ uds zarf tools kubectl auth can-i get /metrics --as=system:serviceaccount:<namespace>:<serviceaccount>
```

**Read Metrics as a Service Account**

```console
$ uds zarf tools kubectl get --raw=/metrics --as=system:serviceaccount:<namespace>:<serviceaccount> | grep -m 1 '^apiserver_request_total'
```

**Test a PostgreSQL Login Over Verified TLS**

```console
$ PGPASSFILE=./keycloak.pgpass PGSSLMODE=verify-full PGSSLROOTCERT=./db-ca.pem psql -X -w -h db.example.test -U keycloak -d keycloak -c 'SELECT current_user;'
```

**Print the Cluster UID**

```console
$ uds zarf tools kubectl get namespace kube-system -o jsonpath='{.metadata.uid}{"\n"}'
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

#### SOPS and age Files

**Create an age Identity**

```console
$ age-keygen -o keys.txt
```

**Print an Identity's Recipient**

```console
$ age-keygen -y keys.txt
```

**Encrypt a File in Place With SOPS**

```console
$ sops encrypt -i clusters/prod/db-credentials.yaml
```

**Edit an Encrypted File**

```console
$ sops edit clusters/prod/db-credentials.yaml
```

**Encrypt a Dotenv File to a Recipient**

```console
$ sops encrypt --age <recipient> app.env > app.enc.env
```

**Run a Script With Decrypted Variables**

```console
$ sops exec-env app.enc.env './deploy.sh'
```

**Hand a Program the Decrypted File**

```console
$ sops exec-file app.enc.env '<command> {}'
```

**Check Whether a File Is Encrypted**

```console
$ sops filestatus app.enc.env
```

**Update a File's Recipients**

```console
$ sops updatekeys clusters/prod/db-credentials.yaml
```

**Rotate a File's Data Key**

```console
$ sops rotate -i clusters/prod/db-credentials.yaml
```

**Encrypt a File With age**

Warning: Overwrites the output file if it exists.

```console
$ age -r <recipient> -o backup.tar.gz.age backup.tar.gz
```

**Encrypt to Several Recipients**

Warning: Overwrites the output file if it exists.

```console
$ age -R recipients.txt -o backup.tar.gz.age backup.tar.gz
```

**Archive and Encrypt a Directory**

```console
$ tar czf - <directory> | age -r <recipient> > <directory>.tar.gz.age
```

**Decrypt a File With age**

Warning: Overwrites the output file if it exists.

```console
$ age -d -i keys.txt -o backup.tar.gz backup.tar.gz.age
```

**Decrypt and Unpack an Archive**

```console
$ age -d -i keys.txt <directory>.tar.gz.age | tar xzf -
```

**Encrypt With a Passphrase**

```console
$ age -p -o notes.txt.age notes.txt
```

**Encrypt to an SSH Public Key**

```console
$ age -R ~/.ssh/id_ed25519.pub -o notes.txt.age notes.txt
```

**Decrypt With an SSH Private Key**

```console
$ age -d -i ~/.ssh/id_ed25519 notes.txt.age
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

#### 1Password CLI

**Check the 1Password CLI Version**

```console
$ op --version
```

**Sign In to 1Password**

```console
$ op signin
```

**List Configured Accounts**

```console
$ op account list
```

**Check the Signed-In Account**

```console
$ op whoami
```

**List Your Vaults**

```console
$ op vault list
```

**List the Items in a Vault**

```console
$ op item list --vault <vault>
```

**List Item Titles by Tag**

```console
$ op item list --vault <vault> --tags <tag> --format json | jq -r '.[].title'
```

**List an Item's Field Names Only**

```console
$ op item get <item> --vault <vault> --format json | jq -r '.fields[].label'
```

**Read One Secret**

```console
$ op read 'op://<vault>/<item>/<field>'
```

**Log In to a Registry From the Vault**

```console
$ op read 'op://<vault>/<item>/<field>' | docker login registry.example.test -u <user> --password-stdin
```

**Fingerprint a Secret Without Printing It**

```console
$ op read -n 'op://<vault>/<item>/<field>' | shasum -a 256 | cut -c1-8
```

**Run a Command With References Resolved**

```console
$ op run --env-file=.env.refs -- ./deploy.sh
```

**Render a Config File From a Template**

```console
$ op inject -i config.yml.tpl -o config.yml
```

#### direnv

**Hook direnv Into zsh**

```console
$ echo 'eval "$(direnv hook zsh)"' >> ~/.zshrc
```

**Approve a Project's .envrc**

```console
$ direnv allow
```

**Reload the Project Environment**

```console
$ direnv reload
```

**Show direnv Status**

```console
$ direnv status
```

**Withdraw Approval of an .envrc**

```console
$ direnv deny
```

**Run a Command With a Project's Environment**

```console
$ direnv exec . ./deploy.sh
```

**Run Terraform With Project Secrets Resolved**

```console
$ direnv exec . op run -- terraform plan
```

**Check a Variable Is Set Without Printing It**

```console
$ direnv exec . sh -c 'echo "${#API_TOKEN}"'
```

#### aws-vault

**Store AWS Keys in the Keychain**

```console
$ aws-vault add <profile>
```

**List Profiles and Sessions**

```console
$ aws-vault list
```

**Prove Which AWS Identity a Profile Uses**

```console
$ aws-vault exec <profile> -- aws sts get-caller-identity
```

**Run Terraform With Temporary AWS Credentials**

```console
$ aws-vault exec <profile> -- terraform plan
```

**List the AWS Variables aws-vault Sets**

```console
$ aws-vault exec <profile> -- env | grep '^AWS_' | cut -d= -f1
```

**Run With the Stored Keys and No Session**

Warning: Hands the command long-lived keys that do not expire; use only when session credentials fail.

```console
$ aws-vault exec <profile> --no-session -- <command>
```

**Open the AWS Console as a Profile**

```console
$ aws-vault login <profile>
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

#### Scaffold a Module

**Check the Node.js Version**

```console
$ node --version
```

**Print the Pepr Version**

```console
$ npx pepr --version
```

**List the Pepr Commands**

```console
$ npx pepr --help
```

**Show One Command's Flags**

```console
$ npx pepr init --help
```

**Scaffold a Module Without Prompts**

```console
$ npx pepr@2.0.9 init --name owner-policy --description "Require owner labels" --uuid owner-policy --error-behavior reject --skip-post-init --yes
```

**Scaffold a Module Interactively**

```console
$ npx pepr@2.0.9 init
```

**Scaffold a Fail-Open Module With Post-Init Steps**

```console
$ npx pepr@2.0.9 init --name label-defaults --description "Add default labels" --uuid label-defaults --error-behavior audit --yes
```

**Install the Module Dependencies**

```console
$ npm install
```

**Lint the Module**

```console
$ npx eslint .
```

#### Build and Deploy

**Build a Pepr Module**

```console
$ npx pepr build --rbac-mode scoped
```

**Print the Generated Validating Webhook**

```console
$ sed -n '/kind: ValidatingWebhookConfiguration/,$p' dist/pepr-module-owner-policy.yaml
```

**Show Failure Policy and Timeout Lines**

```console
$ grep -nE 'failurePolicy|timeoutSeconds' dist/pepr-module-owner-policy.yaml
```

**Override the Webhook Timeout for One Build**

```console
$ npx pepr build --rbac-mode scoped --timeout 5
```

**Build Into Another Output Directory**

```console
$ npx pepr build --rbac-mode scoped --output build/owner-policy
```

**Make the Zarf Package Wrap the Helm Chart**

```console
$ npx pepr build --rbac-mode scoped --zarf chart
```

**Set the Zarf Component and Release Name**

```console
$ npx pepr build --rbac-mode scoped --zarf chart --custom-name owner-policy
```

**Build With a Mirrored Controller Image**

```console
$ npx pepr build --rbac-mode scoped --custom-image registry.example.test/pepr/controller:v2.0.9
```

**Build With the Iron Bank Controller Image**

```console
$ npx pepr build --rbac-mode scoped --registry "Iron Bank"
```

**Reference an Image Pull Secret**

```console
$ npx pepr build --rbac-mode scoped --custom-image registry.example.test/pepr/controller:v2.0.9 --with-pull-secret registry-credentials
```

**Build From Another Entry Point**

```console
$ npx pepr build --rbac-mode scoped --entry-point pepr-strict.ts
```

**Bake a Log Level Into the Build**

```console
$ LOG_LEVEL=debug npx pepr build --rbac-mode scoped
```

**Build Only the Bundled Code**

```console
$ npx pepr build --no-embed
```

**Build and Push a Custom Controller Image**

```console
$ npx pepr build --rbac-mode scoped --registry-info registry.example.test/platform
```

**Show the Current kubectl Context**

```console
$ kubectl config current-context
```

**Apply the Generated Manifest**

```console
$ kubectl apply -f dist/pepr-module-owner-policy.yaml
```

**Preview Changes Before Reapplying**

```console
$ kubectl diff -f dist/pepr-module-owner-policy.yaml
```

**Wait for the Admission Rollout**

```console
$ kubectl -n pepr-system rollout status deployment/pepr-owner-policy
```

**Wait for the Watcher Rollout**

```console
$ kubectl -n pepr-system rollout status deployment/pepr-owner-policy-watcher
```

**List One Module's Deployments**

```console
$ kubectl get deployments -n pepr-system -l pepr.dev/uuid=owner-policy
```

**Deploy a Module to a Lab Cluster**

```console
$ npx pepr deploy --yes
```

**Deploy With a Custom Controller Image**

```console
$ npx pepr deploy --image registry.example.test/pepr/controller:v2.0.9 --yes
```

**Force Deploy Over Changed Fields**

```console
$ npx pepr deploy --force --yes
```

**Create an Image Pull Secret in pepr-system**

```console
$ npx pepr deploy --pull-secret registry-credentials --docker-server registry.example.test --docker-username <username> --docker-password "$REGISTRY_PASSWORD" --docker-email <email>
```

#### Deploy With Helm

**Show the Chart's Values**

```console
$ helm show values ./dist/owner-policy-chart
```

**Render the Chart**

```console
$ helm template owner-policy ./dist/owner-policy-chart -f values.yaml
```

**Lint the Chart**

```console
$ helm lint ./dist/owner-policy-chart -f values.yaml
```

**Install the Module Chart**

```console
$ helm install owner-policy ./dist/owner-policy-chart -f values.yaml
```

**Check a Helm Release Status**

```console
$ helm status owner-policy
```

**Upgrade the Module Release**

```console
$ helm upgrade owner-policy ./dist/owner-policy-chart -f values.yaml
```

**Read the Release's Values**

```console
$ helm get values owner-policy
```

**List the Release's Revisions**

```console
$ helm history owner-policy
```

**Roll Back the Module Release**

```console
$ helm rollback owner-policy <revision>
```

#### Package With Zarf

**Create the Module's Zarf Package**

```console
$ uds zarf package create dist --confirm
```

**Deploy the Module's Zarf Package**

```console
$ uds zarf package deploy zarf-package-pepr-owner-policy-amd64-0.0.1.tar.zst --confirm
```

**List Deployed Zarf Packages**

```console
$ uds zarf package list
```

#### Test in a Lab Cluster

**Create the pepr-dev k3d Cluster**

```console
$ npm run k3d-setup
```

**Run the Module Locally Against k3d**

```console
$ npx pepr dev --yes
```

**Run the Module Locally Against kind**

```console
$ npx pepr dev --host host.docker.internal --yes
```

**Create the Demo Namespace**

```console
$ kubectl create namespace pepr-demo
```

**Create a ConfigMap Without an Owner**

```console
$ kubectl create configmap no-owner -n pepr-demo --from-literal=k=v
```

**Apply a ConfigMap With an Owner**

```console
$ kubectl apply -f owned-configmap.yaml
```

**Read the Mutation Annotations**

```console
$ kubectl get configmap has-owner -n pepr-demo -o jsonpath='{.metadata.annotations}{"\n"}'
```

**Show a ConfigMap's Labels**

```console
$ kubectl get configmap has-owner -n pepr-demo --show-labels
```

**Test a Write With a Server Dry Run**

```console
$ kubectl create configmap dry-run-check -n pepr-demo --from-literal=k=v --dry-run=server
```

**Apply the Scaffold's Sample Objects**

```console
$ kubectl apply -f capabilities/hello-pepr.samples.yaml
```

**Delete the Lab Cluster**

Warning: Destroys the pepr-dev cluster and everything in it.

```console
$ k3d cluster delete pepr-dev
```

#### Custom Resources and Types

**Scaffold a Namespaced CRD**

```console
$ npx pepr crd create --group cache --version v1alpha1 --kind Memcached --plural memcacheds --short-name mc
```

**Scaffold a Cluster-Scoped CRD**

```console
$ npx pepr crd create --group platform --version v1alpha1 --kind Tenant --plural tenants --short-name tn --scope Cluster
```

**Generate CRD YAML**

```console
$ npx pepr crd generate
```

**Generate CRD YAML Into Another Directory**

```console
$ npx pepr crd generate --output deploy/crds
```

**Install a Generated CRD**

```console
$ kubectl apply -f crds/memcached.yaml
```

**Confirm the API Serves a CRD**

```console
$ kubectl get crd memcacheds.cache.pepr.dev
```

**Generate Types From a Cluster CRD**

```console
$ npx pepr kfc --yes crd certificates.cert-manager.io generated
```

**Generate Types From a CRD File**

```console
$ npx pepr kfc --yes crd ./upstream/widget-crd.yaml generated
```

**List the KFC Commands**

```console
$ npx pepr kfc --yes
```

#### Monitor Decisions, Logs, and Metrics

**List Deployed Module UUIDs**

```console
$ npx pepr uuid
```

**Show One Module's UUID and Description**

```console
$ npx pepr uuid owner-policy
```

**Stream Admission Decisions**

```console
$ npx pepr monitor
```

**Stream One Module's Decisions**

```console
$ npx pepr monitor owner-policy
```

**Read Admission Logs**

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=100
```

**Read One Module's Recent Admission Logs**

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server --prefix --since=10m
```

**Follow One Module's Admission Logs**

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server -f
```

**Read One Module's Watcher Logs**

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy-watcher -c watcher --tail=100
```

**Filter Admission Answers With jq**

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server --tail=500 | jq -R -c 'fromjson? | select(.msg == "Check response")'
```

**Forward a Port to the Admission Controller**

```console
$ kubectl -n pepr-system port-forward deployment/pepr-owner-policy 3000:3000
```

**Fetch Admission Metrics**

```console
$ curl -sk https://localhost:3000/metrics | grep '^pepr_'
```

**Forward a Port to the Watcher**

```console
$ kubectl -n pepr-system port-forward deployment/pepr-owner-policy-watcher 3001:3000
```

**Fetch Watcher Metrics**

```console
$ curl -sk https://localhost:3001/metrics | grep '^pepr_'
```

**Check Enforcement With a Known-Bad Object**

```console
$ kubectl apply -f known-bad-configmap.yaml --dry-run=server
```

#### Inspect a Running Module

**Confirm Admission Pods Are Ready**

```console
$ kubectl get pods -n pepr-system -l pepr.dev/controller=admission
```

**Show Pods and Their Nodes**

```console
$ kubectl get pods -n pepr-system -o wide
```

**List One Module's Admission Pods**

```console
$ kubectl get pods -n pepr-system -l app=pepr-owner-policy
```

**List Module Deployments With UUIDs**

```console
$ kubectl get deployments -n pepr-system -L pepr.dev/uuid
```

**Show Each Controller's Image**

```console
$ kubectl get deployments -n pepr-system -o custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[0].image
```

**Describe the Admission Deployment**

```console
$ kubectl describe deployment pepr-owner-policy -n pepr-system
```

**List Recent Events in pepr-system**

```console
$ kubectl get events -n pepr-system --sort-by=.lastTimestamp
```

**List the Module Secrets**

```console
$ kubectl get secrets -n pepr-system
```

**List All Webhook Configurations**

```console
$ kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

**Table Validating Webhook Policies and Timeouts**

```console
$ kubectl get validatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy,TIMEOUT:.webhooks[*].timeoutSeconds
```

**Table Mutating Webhook Policies and Timeouts**

```console
$ kubectl get mutatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy,TIMEOUT:.webhooks[*].timeoutSeconds
```

**Check a Webhook's Failure Policy**

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[*].failurePolicy}{"\n"}'
```

**Print Each Webhook's Policy and Timeout**

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{range .webhooks[*]}{.name}{"\t"}{.failurePolicy}{"\t"}{.timeoutSeconds}{"\n"}{end}'
```

**Print a Webhook's Rules**

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[0].rules}{"\n"}'
```

**Print a Webhook's Namespace Selector**

```console
$ kubectl get mutatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[0].namespaceSelector}{"\n"}'
```

**Check the Webhook Service Endpoints**

```console
$ kubectl get endpointslices -n pepr-system -l kubernetes.io/service-name=pepr-owner-policy
```

**Confirm the PeprStore CRD Exists**

```console
$ kubectl get crd peprstores.pepr.dev
```

**List Every Module's Store**

```console
$ kubectl get peprstores -n pepr-system
```

**Read One Module's Store**

```console
$ kubectl get peprstore pepr-owner-policy-store -n pepr-system -o yaml
```

#### Restart Controllers and Change the Log Level

**Restart the Admission Controller**

```console
$ kubectl rollout restart deployment/pepr-owner-policy -n pepr-system
```

**Wait for the Admission Restart**

```console
$ kubectl rollout status deployment/pepr-owner-policy -n pepr-system
```

**Restart the Watcher**

```console
$ kubectl rollout restart deployment/pepr-owner-policy-watcher -n pepr-system
```

**Wait for the Watcher Restart**

```console
$ kubectl rollout status deployment/pepr-owner-policy-watcher -n pepr-system
```

**List the Controller's Environment**

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system --list
```

**Turn On Debug Logging Until the Next Apply**

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system LOG_LEVEL=debug
```

**Return to the Info Log Level**

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system LOG_LEVEL=info
```

#### Upgrade

**Pin a New Pepr Version**

```console
$ npm install --save-exact pepr@<version>
```

**Show the Installed Pepr Version**

```console
$ npm ls pepr
```

**Update Pepr Without Touching Templates**

```console
$ npx pepr update --skip-template-update --yes
```

**Update Pepr and Rewrite Template Files**

Warning: Overwrites the generated template files and the sample capability if present.

```console
$ npx pepr update
```

#### Pepr on a UDS Core Cluster

**List the UDS Core Controller Pods**

```console
$ kubectl get pods -n pepr-system
```

**Print the UDS Core Webhooks and Policies**

```console
$ kubectl get validatingwebhookconfiguration pepr-uds-core -o jsonpath='{range .webhooks[*]}{.name}{"\t"}{.failurePolicy}{"\t"}{.timeoutSeconds}{"\n"}{end}'
```

**Stream All Pepr Events**

```console
$ uds monitor pepr
```

**Stream UDS Operator Events**

```console
$ uds monitor pepr operator
```

**Stream All Policy Decisions**

```console
$ uds monitor pepr policies
```

**Stream Allowed Requests**

```console
$ uds monitor pepr allowed
```

**Stream Denied Requests**

```console
$ uds monitor pepr denied
```

**Stream Mutations**

```console
$ uds monitor pepr mutated
```

**Stream Denials and Operator Errors**

```console
$ uds monitor pepr failed
```

**Follow Denials Live**

```console
$ uds monitor pepr denied --follow
```

**Show Recent Denials With Timestamps**

```console
$ uds monitor pepr denied --since 10m --timestamps
```

**Limit Policy Decisions to One Namespace**

```console
$ uds monitor pepr policies -n podinfo
```

**Print Raw JSON Operator Logs**

```console
$ uds monitor pepr operator --since 30m --json
```

**List Policy Exemptions**

```console
$ kubectl get exemptions -A
```

**Table Exemption Policies and Matchers**

```console
$ kubectl get exemptions -n uds-policy-exemptions -o custom-columns=NAME:.metadata.name,POLICIES:.spec.exemptions[*].policies,NAMESPACE:.spec.exemptions[*].matcher.namespace,MATCH:.spec.exemptions[*].matcher.name
```

**Read One Exemption**

```console
$ kubectl get exemption <name> -n uds-policy-exemptions -o yaml
```

**Dry Run a Noncompliant Pod**

```console
$ kubectl apply -f privileged-pod.yaml --dry-run=server
```

**Apply a Noncompliant Pod to See the Denial**

```console
$ kubectl apply -f privileged-pod.yaml
```

**Confirm the Denied Pod Does Not Exist**

```console
$ kubectl get pod privileged-test -n podinfo
```

**Read Recent Denials**

```console
$ uds monitor pepr denied --since 5m
```

#### Remove a Module

**Delete a Module's Webhook Configurations**

Warning: Stops the module's enforcement at once.

```console
$ kubectl delete validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-owner-policy --ignore-not-found
```

**Find Objects Still Carrying the Pepr Finalizer**

```console
$ kubectl get <kind> -A -o json | jq -r '.items[] | select((.metadata.finalizers // []) | index("pepr.dev/finalizer")) | "\(.metadata.namespace)/\(.metadata.name)"'
```

**Delete a Module's Deployments and Services**

Warning: Deletes the module's controllers.

```console
$ kubectl delete -n pepr-system deployment,service pepr-owner-policy pepr-owner-policy-watcher --ignore-not-found
```

**Delete a Module's Secrets**

Warning: Deletes the module's certificate, path token, and code.

```console
$ kubectl delete -n pepr-system secret pepr-owner-policy-api-path pepr-owner-policy-tls pepr-owner-policy-module
```

**Delete a Module's Service Account and Store RBAC**

Warning: Deletes the module's objects named in the command.

```console
$ kubectl delete -n pepr-system serviceaccount/pepr-owner-policy role/pepr-owner-policy-store rolebinding/pepr-owner-policy-store
```

**Delete a Module's Cluster RBAC**

Warning: Deletes the module's objects named in the command.

```console
$ kubectl delete clusterrole/pepr-owner-policy clusterrolebinding/pepr-owner-policy
```

**Delete a Module's Store and Schedule Data**

Warning: Deletes the module's stored data.

```console
$ kubectl delete -n pepr-system peprstores pepr-owner-policy-store pepr-owner-policy-schedule --ignore-not-found
```

**Confirm No Module Objects Remain**

```console
$ kubectl get deployments,services,secrets,peprstores -n pepr-system
```

**Delete the Only Module From Its Manifest**

Warning: Deletes the pepr-system namespace and every module in it.

```console
$ kubectl delete -f dist/pepr-module-owner-policy.yaml
```

**Uninstall the Only Module's Helm Release**

Warning: Deletes the pepr-system namespace and every module in it.

```console
$ helm uninstall owner-policy
```

#### Admission Webhooks and Troubleshooting

**Read the Last 50 Admission Log Lines**

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=50
```

**Check the Webhook Certificate Expiry**

```console
$ kubectl get secret pepr-owner-policy-tls -n pepr-system -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -enddate
```

**Read a Module's Webhook Configurations**

```console
$ kubectl get validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-owner-policy -o yaml
```

**Read the Watcher Logs**

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=watcher --tail=100
```

**Check the Watcher's Restart Count**

```console
$ kubectl get pods -n pepr-system -l app=pepr-owner-policy-watcher
```

**Check the Module's RBAC for an Action**

```console
$ kubectl auth can-i list secrets -n pepr-demo --as=system:serviceaccount:pepr-system:pepr-owner-policy
```

**Read the Crashed Container's Log**

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy --previous
```

**Describe the Admission Pods**

```console
$ kubectl describe pod -n pepr-system -l app=pepr-owner-policy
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

#### New Node Checks

**Wait for First Boot and Show the Result**

```console
$ cloud-init status --wait --long
```

**Show the Node's Image Version**

```console
$ cat /etc/node-image-version
```

**Find Shared Machine IDs in a Batch**

```console
$ for host in node-01 node-02 node-03; do ssh "$host" cat /etc/machine-id; done | sort | uniq -d
```

**Find Shared SSH Host Keys in a Batch**

```console
$ for host in node-01 node-02 node-03; do ssh-keyscan -t ed25519 "$host" 2>/dev/null; done | awk '{print $3}' | sort | uniq -d
```

**Delete Copied SSH Host Keys**

Warning: New SSH connections fail until new host keys exist; keep your session open.

```console
$ sudo rm -f /etc/ssh/ssh_host_*
```

**Generate Missing SSH Host Keys**

```console
$ sudo ssh-keygen -A
```

**Restart the SSH Server**

```console
$ sudo systemctl restart ssh
```

**List Accounts With User ID 0**

```console
$ awk -F: '$3 == 0 {print $1}' /etc/passwd
```

**List Members of the sudo Groups**

```console
$ getent group sudo wheel
```

**Show What a User May Run With sudo**

```console
$ sudo -l -U <user>
```

**Check Every sudoers File**

```console
$ sudo visudo -c
```

**Search User Data for Secrets**

```console
$ sudo grep -inE 'password|passwd|token|secret' /var/lib/cloud/instance/user-data.txt
```

#### Updates and Reboots

**List Pending Upgrades**

```console
$ apt list --upgradable
```

**Show the Automatic Update Timers**

```console
$ systemctl list-timers 'apt-daily*'
```

**List Packages That Need a Reboot**

```console
$ cat /var/run/reboot-required.pkgs
```

**Check Whether RHEL Needs a Reboot**

```console
$ sudo needs-restarting -r
```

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

**Show a Host Key's Fingerprint**

```console
$ ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

**Remove a Host's Old Key From known_hosts**

```console
$ ssh-keygen -R <node-name>
```

#### Disk Encryption at Boot

**Install the Pre-Boot SSH Server**

```console
$ sudo apt install dropbear-initramfs
```

**Rebuild Every Initramfs**

```console
$ sudo update-initramfs -u -k all
```

**Enter a Disk Passphrase Over SSH**

```console
$ ssh -t -p 2222 root@<node-address> cryptroot-unlock
```

**Test a Disk Passphrase**

```console
$ sudo cryptsetup open --test-passphrase /dev/<device>
```

**Start a Tang Server**

```console
$ sudo systemctl enable --now tangd.socket
```

**List a Disk's Clevis Bindings**

```console
$ sudo clevis luks list -d /dev/<device>
```

**Rebuild Every Initramfs With dracut**

```console
$ sudo dracut -fv --regenerate-all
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

**Set Git to Rebase on Pull**

```console
$ git config --global pull.rebase true
```

**Create the Upstream on First Push**

```console
$ git config --global push.autoSetupRemote true
```

**List Every Setting and Its File**

```console
$ git config --list --show-origin
```

**Show One Setting and Its Source**

```console
$ git config --show-origin --get user.email
```

**Set an Email for One Repository**

```console
$ git config user.email "<you@example.com>"
```

**Override a Setting for One Command**

```console
$ git -c user.email="<you@example.com>" commit -m "<message>"
```

#### Credentials and Hooks

**List Credential Helpers and Their Files**

```console
$ git config --show-origin --get-all credential.helper
```

**Store Credentials in the macOS Keychain**

```console
$ git config --global credential.helper osxkeychain
```

**Use the GitHub CLI as Credential Helper**

```console
$ gh auth setup-git
```

**Remove All Global Credential Helpers**

```console
$ git config --global --unset-all credential.helper
```

**Forget a Stored HTTPS Credential**

```console
$ printf 'protocol=https\nhost=<git-host>\n\n' | git credential reject
```

**Rewrite HTTPS URLs to SSH for a Host**

```console
$ git config --global url."git@<git-host>:".insteadOf "https://<git-host>/"
```

**List URL Rewrites**

```console
$ git config --global --get-regexp '^url\.'
```

**Run Hooks From a Shared Directory**

```console
$ git config core.hooksPath .githooks
```

**Commit Without Running Hooks**

```console
$ git commit --no-verify -m "<message>"
```

#### Signing

**Sign Commits With an SSH Key**

```console
$ git config --global gpg.format ssh
```

**Sign Every Commit**

```console
$ git config --global commit.gpgsign true
```

**List GPG Secret Keys**

```console
$ gpg --list-secret-keys --keyid-format=long
```

**Export a GPG Public Key**

```console
$ gpg --armor --export <key-id>
```

**Sign and Sign Off a Commit**

```console
$ git commit -S -s -m "<message>"
```

**Re-Sign the Last Commit**

```console
$ git commit --amend --no-edit -S
```

**Show Signature Status of Unpushed Commits**

```console
$ git log --format='%h %G? %GS %s' @{upstream}..HEAD
```

**Re-Sign Every Commit Since Main**

Warning: Rewrites every commit on the branch; push with --force-with-lease.

```console
$ git rebase --exec 'git commit --amend --no-edit -S' origin/main
```

**Verify a Commit Signature**

```console
$ git verify-commit HEAD
```

**Restart the GPG Agent**

```console
$ gpgconf --kill gpg-agent
```

#### Clone Only What You Need

**Clone the Latest Commit Only**

```console
$ git clone --depth 1 <url>
```

**Clone One Tag Snapshot**

```console
$ git clone --depth 1 --branch <tag> <url>
```

**Check Whether a Clone Is Shallow**

```console
$ git rev-parse --is-shallow-repository
```

**Fetch the Rest of a Shallow Clone**

```console
$ git fetch --unshallow
```

**Clone Without File Contents**

```console
$ git clone --filter=blob:none <url>
```

**Clone for a Sparse Checkout**

```console
$ git clone --filter=blob:none --sparse <url>
```

**Choose Directories for a Sparse Checkout**

```console
$ git sparse-checkout set <dir> <dir>
```

**Return to a Full Working Tree**

```console
$ git sparse-checkout disable
```

**Export a Tag as a Tarball**

```console
$ git archive --format=tar.gz --prefix=<name>/ -o <name>.tar.gz <tag>
```

**Bundle a Repository Into One File**

```console
$ git bundle create <file>.bundle --all
```

**Verify a Bundle**

```console
$ git bundle verify <file>.bundle
```

**Clone From a Bundle**

```console
$ git clone --branch <branch> <file>.bundle <dir>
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

**Show Staged Files With Status Letters**

```console
$ git diff --staged --name-status
```

**Check Staged Changes for Whitespace Errors**

```console
$ git diff --staged --check
```

**Show Script-Friendly Status**

```console
$ git status --porcelain
```

**Explain Why a Path Is Ignored**

```console
$ git check-ignore -v <path>
```

**List Untracked Files Not Ignored**

```console
$ git ls-files --others --exclude-standard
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

**Commit With a Subject and a Body**

```console
$ git commit -m "<subject>" -m "<body>"
```

**Commit a Message From a File**

```console
$ git commit -F <file>
```

**Commit Nothing to Restart CI**

```console
$ git commit --allow-empty -m "<message>"
```

**Stop Tracking a Directory**

```console
$ git rm -r --cached <dir>
```

**Rename a Tracked File**

```console
$ git mv <old-path> <new-path>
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

**Show the Current Branch Name**

```console
$ git branch --show-current
```

**List Local and Remote Branches**

```console
$ git branch -a
```

**List Remote Branches Newest First**

```console
$ git for-each-ref --sort=-committerdate --format='%(committerdate:short) %(authorname) %(refname:short)' refs/remotes/origin
```

**Find Remote Branches Containing a Commit**

```console
$ git branch -r --contains <sha>
```

**Merge Only if Fast-Forward**

```console
$ git merge --ff-only <branch>
```

**Squash a Branch Into Staged Changes**

```console
$ git merge --squash <branch>
```

**Test a Merge Without Touching Files**

```console
$ git merge-tree --write-tree --name-only HEAD <branch>
```

**Point a Branch at Another Commit**

Warning: Commits only the old position reached survive only in the reflog.

```console
$ git branch -f <branch> <sha>
```

**Reset a Local Branch to Its Remote**

Warning: Drops local commits on that branch.

```console
$ git switch -C <branch> origin/<branch>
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

**Pull Only When It Fast-Forwards**

```console
$ git pull --ff-only
```

**Show a Remote URL**

```console
$ git remote get-url origin
```

**Show What a Remote Tracks**

```console
$ git remote show origin
```

**List Branches on the Remote**

```console
$ git ls-remote --heads origin
```

**List Tags on the Remote**

```console
$ git ls-remote --tags origin
```

**Fetch One Branch Into a Tracking Ref**

```console
$ git fetch origin '+refs/heads/<branch>:refs/remotes/origin/<branch>'
```

**Fetch One Tag Only**

```console
$ git fetch --no-tags origin tag <tag>
```

**Count Commits Ahead and Behind**

```console
$ git rev-list --left-right --count origin/<branch>...HEAD
```

**Push HEAD to a Named Branch**

```console
$ git push origin HEAD:refs/heads/<branch>
```

**Force Push Against an Expected Commit**

Warning: Overwrites the remote branch if it is still at the expected commit.

```console
$ git push --force-with-lease=<branch>:<expected-sha> origin <branch>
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

**Continue a Rebase Without an Editor**

```console
$ git -c core.editor=true rebase --continue
```

**Run Tests on Every Commit**

```console
$ git rebase --exec "<test-command>" origin/main
```

**Compare a Branch Before and After Rebase**

```console
$ git range-diff @{u} @{1} @
```

**Squash a Branch by Soft Reset**

Warning: Squashing others' commits records their work as yours.

```console
$ git reset --soft $(git merge-base origin/main HEAD)
```

**Cherry Pick and Record the Source**

```console
$ git cherry-pick -x <sha>
```

**Cherry Pick a Range of Commits**

```console
$ git cherry-pick <first-sha>^..<last-sha>
```

**Abort a Cherry Pick**

```console
$ git cherry-pick --abort
```

**Find Commits Already on Main**

```console
$ git cherry -v main <branch>
```

#### Investigate History

**Log With Chosen Fields**

```console
$ git log --format='%h %cs %an %s' -20
```

**Show Only a Commit Message**

```console
$ git show -s --format=%B <sha>
```

**Show Files a Commit Changed**

```console
$ git show --stat <sha>
```

**Find Commits That Add or Remove a String**

```console
$ git log -S"<string>" --oneline
```

**Search All Branches for a String**

```console
$ git log --all -S"<string>" --oneline
```

**Find When a File Was Added**

```console
$ git log --diff-filter=A --format='%h %cs %an %s' -- <path>
```

**Find When a File Was Deleted**

```console
$ git log --diff-filter=D --oneline -- <path>
```

**Restore a Deleted File**

```console
$ git restore --source=<sha>~1 <path>
```

**Trace a Function Through History**

```console
$ git log -L :<function>:<path>
```

**Blame a Range of Lines**

```console
$ git blame -L 10,40 <path>
```

**Show the Merge Base With Main**

```console
$ git merge-base origin/main HEAD
```

**Check Whether a Commit Is on Main**

```console
$ git merge-base --is-ancestor <sha> origin/main && echo "on main"
```

**Show an Object Type**

```console
$ git cat-file -t <name>
```

**List Files at a Commit**

```console
$ git ls-tree -r --name-only <ref>
```

**Compare Two Files Outside Git**

```console
$ git diff --no-index <file-a> <file-b>
```

**Find the Commit That Broke Something**

```console
$ git bisect run <test-command>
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

**Undo the Last Commit, Keep Changes Staged**

```console
$ git reset --soft HEAD~1
```

**Match the Remote Branch Exactly**

Warning: Discards local commits and uncommitted changes to tracked files.

```console
$ git reset --hard origin/<branch>
```

**Revert Without an Editor**

```console
$ git revert --no-edit <sha>
```

**Revert a Pushed Merge Commit**

```console
$ git revert -m 1 <sha>
```

**Preview a Full Clean**

```console
$ git clean -ndx
```

**Delete Untracked and Ignored Files**

Warning: Deletes ignored files too, including local configuration.

```console
$ git clean -fdx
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

**Stash Some Files Only**

```console
$ git stash push -m "<label>" -- <path> <path>
```

**Take One File From a Stash**

```console
$ git restore --source=stash@{0} <path>
```

**Create a Signed Tag on a Commit**

```console
$ git tag -s v1.4.0 -m "<message>" <sha>
```

**List Version Tags Newest First**

```console
$ git tag -l "v*" --sort=-v:refname
```

**Find Releases Containing a Commit**

```console
$ git tag --contains <sha>
```

**Show the Latest Reachable Tag**

```console
$ git describe --tags --abbrev=0
```

**Push Annotated Tags With the Branch**

```console
$ git push --follow-tags
```

**Verify a Signed Tag**

```console
$ git verify-tag v1.4.0
```

#### Worktrees and Submodules

**Add a Worktree on a New Branch From Main**

```console
$ git worktree add -b <branch> ../<dir> origin/main
```

**Add a Detached Worktree**

```console
$ git worktree add --detach ../<dir> <sha>
```

**List Worktrees**

```console
$ git worktree list
```

**Force-Remove a Worktree**

Warning: Deletes the worktree directory with any uncommitted work.

```console
$ git worktree remove --force ../<dir>
```

**Clear Records of Deleted Worktrees**

```console
$ git worktree prune
```

**Initialize Submodules**

```console
$ git submodule update --init --recursive
```

**Add a Submodule**

```console
$ git submodule add <url> <path>
```

**Move a Submodule to Its Newest Commit**

```console
$ git submodule update --remote <path>
```

#### Patches and Recovery

**Save Uncommitted Changes as a Patch**

```console
$ git diff > <file>.patch
```

**Check That a Patch Applies**

```console
$ git apply --check <file>.patch
```

**Apply a Patch With a Three-Way Fallback**

```console
$ git apply --3way <file>.patch
```

**Write Branch Commits as Patch Files**

```console
$ git format-patch origin/main..HEAD -o <dir>
```

**Apply Patch Files as Commits**

```console
$ git am <dir>/*.patch
```

**Show the Reflog With Timestamps**

```console
$ git reflog --date=iso
```

**Rescue a Lost Commit on a Branch**

```console
$ git branch rescue <sha>
```

**Show What Git Ignores in a Tracked File**

```console
$ git ls-files -v | grep -E '^(S|[a-z])'
```

**Clear the Skip-Worktree Flag**

```console
$ git update-index --no-skip-worktree <path>
```

#### Repository Size

**Show Repository Size on Disk**

```console
$ git count-objects -vH
```

**List Every Path Ever Committed**

```console
$ git log --all --format= --name-only | sort -u
```

**Analyze History for Large Files**

```console
$ git filter-repo --analyze
```

**Strip Large Files From All History**

Warning: Rewrites history; everyone must re-clone.

```console
$ git filter-repo --strip-blobs-bigger-than 10M
```

**Expire the Reflog Now**

Warning: Removes your ability to recover from the reflog.

```console
$ git reflog expire --expire=now --all
```

**Delete Unreachable Objects Now**

Warning: Unreachable commits cannot be recovered afterwards.

```console
$ git gc --prune=now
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

**Run a Workflow From Another Branch**

```console
$ gh workflow run ci.yml --ref <branch>
```

**Pass Workflow Inputs as JSON**

```console
$ echo '{"environment":"staging"}' | gh workflow run ci.yml --json
```

**Find the Run a Dispatch Started**

```console
$ gh run list --workflow ci.yml --branch <branch> --limit 1 --json databaseId --jq '.[0].databaseId'
```

**Show a Workflow File on a Branch**

```console
$ gh workflow view ci.yml --ref <branch> --yaml
```

**Disable a Workflow**

```console
$ gh workflow disable ci.yml
```

**Enable a Workflow**

```console
$ gh workflow enable ci.yml
```

**List Workflows Including Disabled**

```console
$ gh workflow list --all
```

#### Check Workflows Before You Push

**Lint Every Workflow File**

```console
$ actionlint
```

**Lint One Workflow File**

```console
$ actionlint .github/workflows/ci.yml
```

**Print Lint Errors One per Line**

```console
$ actionlint -oneline
```

**Create a CodeQL Database**

```console
$ codeql database create <db-dir> --language=python --build-mode=none --source-root=.
```

**Run the CodeQL Security Suite**

```console
$ codeql database analyze <db-dir> codeql/python-queries:codeql-suites/python-security-and-quality.qls --download --format=sarif-latest --output=<file>.sarif
```

**List Findings in a SARIF File**

```console
$ jq -r '.runs[].results[] | [.ruleId, .locations[0].physicalLocation.artifactLocation.uri, .locations[0].physicalLocation.region.startLine] | @tsv' <file>.sarif
```

#### Find and Read Runs

**List Failed Runs**

```console
$ gh run list --workflow ci.yml --status failure --limit 10
```

**List Runs for a Commit**

```console
$ gh run list --commit <sha>
```

**List Runs in Progress**

```console
$ gh run list --status in_progress
```

**List Runs That Never Started**

```console
$ gh run list --status startup_failure --limit 10
```

**Show Every Step of a Run**

```console
$ gh run view <run-id> --verbose
```

**Show What a Run Tested**

```console
$ gh run view <run-id> --json event,headBranch,headSha
```

**List Jobs With Their IDs**

```console
$ gh api repos/<owner>/<repo>/actions/runs/<run-id>/jobs --jq '.jobs[] | [.id, .name, .conclusion] | @tsv'
```

**Print One Job's Log**

```console
$ gh run view --job <job-id> --log
```

**Print One Job's Failed Steps**

```console
$ gh run view --job <job-id> --log-failed
```

**Read Why a Job Never Ran**

```console
$ gh api repos/<owner>/<repo>/check-runs/<job-id>/annotations --jq '.[] | [.annotation_level, .message] | @tsv'
```

**Read an Earlier Attempt's Log**

```console
$ gh run view <run-id> --attempt 1 --log
```

**Count Run Results on Main**

```console
$ gh run list --workflow ci.yml --branch main --status completed --limit 100 --json conclusion --jq 'group_by(.conclusion) | map({(.[0].conclusion): length}) | add'
```

#### Control Runs

**Watch a Run Until It Finishes**

```console
$ gh run watch <run-id>
```

**Wait for a Run in a Script**

```console
$ gh run watch <run-id> --exit-status --interval 30
```

**Check a Run by Exit Status**

```console
$ gh run view <run-id> --exit-status
```

**Rerun Every Job**

```console
$ gh run rerun <run-id>
```

**Rerun One Job**

```console
$ gh run rerun --job <job-id>
```

**Rerun With Debug Logging**

```console
$ gh run rerun <run-id> --debug
```

**Cancel a Run**

```console
$ gh run cancel <run-id>
```

**Force Cancel a Stuck Run**

```console
$ gh run cancel <run-id> --force
```

**Delete a Run**

Warning: Deletes the run's logs and artifacts for good.

```console
$ gh run delete <run-id>
```

#### Artifacts and Caches

**Download All Artifacts of a Run**

```console
$ gh run download <run-id>
```

**Download Artifacts by Pattern**

```console
$ gh run download <run-id> --pattern '<glob>' --dir <dir>
```

**List Caches**

```console
$ gh cache list --limit 50
```

**List Caches by Key Prefix**

```console
$ gh cache list --key cargo-
```

**List the Largest Caches**

```console
$ gh cache list --sort size_in_bytes --order desc
```

**Delete a Cache**

Warning: The next run rebuilds what the cache held.

```console
$ gh cache delete <key>
```

**Delete Every Cache for a Branch**

Warning: The next runs on that branch rebuild everything.

```console
$ gh cache delete --all --ref refs/heads/<branch>
```

#### Secrets, Variables and Environments

**Set a Secret**

```console
$ gh secret set API_KEY
```

**Set a Secret From a File**

```console
$ gh secret set <name> < <file>
```

**Set an Environment Secret**

```console
$ gh secret set <name> --env production
```

**List Secret Names**

```console
$ gh secret list
```

**Delete a Secret**

Warning: Workflows that read it get an empty string.

```console
$ gh secret delete <name>
```

**Set a Variable**

```console
$ gh variable set <name> --body <value>
```

**List Variables**

```console
$ gh variable list
```

**List Environments a Run Waits On**

```console
$ gh api repos/<owner>/<repo>/actions/runs/<run-id>/pending_deployments --jq '.[] | [.environment.id, .environment.name] | @tsv'
```

**Approve a Pending Deployment**

```console
$ gh api -X POST repos/<owner>/<repo>/actions/runs/<run-id>/pending_deployments -F 'environment_ids[]=<environment-id>' -f state=approved -f comment='<reason>'
```

#### Runners

**List Self-Hosted Runners**

```console
$ gh api repos/<owner>/<repo>/actions/runners
```

**Show Which Runner Took a Job**

```console
$ gh api repos/<owner>/<repo>/actions/jobs/<job-id> --jq '{runner_name, labels, status, conclusion}'
```

**Check the API Rate Limit**

```console
$ gh api rate_limit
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

### Delivery Discipline

The full [Delivery Discipline manual](/docs/delivery_discipline/) explains each of these.

#### Staged Diff Checks

**Summarize the Staged Changes**

```console
$ git diff --cached --stat
```

**List Staged File Names**

```console
$ git diff --cached --name-only
```

**Search Added Lines for Addresses and Home Paths**

```console
$ git diff --cached -U0 | grep '^+' | grep -nE '([0-9]{1,3}\.){3}[0-9]{1,3}|/home/|/Users/'
```

**Search Added Lines for Private Names**

```console
$ git diff --cached -U0 | grep '^+' | grep -niE '<name-1>|<name-2>'
```

**Check Staged Changes for Whitespace Errors and Conflict Markers**

```console
$ git diff --cached --check
```

**Scan Unmerged Commits for Secrets**

```console
$ gitleaks git --no-banner --log-opts="origin/main..HEAD" .
```

**Scan the Working Tree for Secrets**

```console
$ gitleaks dir --no-banner --redact .
```

#### Dry Runs

**Save a Terraform Plan**

```console
$ terraform plan -out=plan.tfplan
```

**Run a Playbook in Check Mode With a Diff**

```console
$ ansible-playbook -i <inventory> site.yml --check --diff
```

**Compare a Manifest With the Live Cluster**

```console
$ kubectl diff -f <manifest>.yaml
```

**Validate a Manifest Through the API Server Without Saving It**

```console
$ kubectl apply --dry-run=server -f <manifest>.yaml
```

**Show What a Push Would Update**

```console
$ git push --dry-run origin <branch>
```

#### Local Gates and CI

**Run Go Static Checks**

```console
$ go vet ./...
```

**Run Go Tests With the Race Detector and No Cache**

```console
$ go test -race -count=1 ./...
```

**Lint a Shell Script**

```console
$ shellcheck <script>.sh
```

**Watch a Pull Request's Checks**

```console
$ gh pr checks <number> --watch --fail-fast
```

**Watch a Workflow Run and Return Its Result**

```console
$ gh run watch <run-id> --exit-status
```

#### Verify Downloads

**Download a Release File**

```console
$ curl -fsSLO https://example.com/releases/<tool>-<version>-linux-amd64.tar.gz
```

**Download the Checksum File**

```console
$ curl -fsSLO https://example.com/releases/SHA256SUMS
```

**Check Downloads Against a Checksum File on Linux**

```console
$ sha256sum --check --ignore-missing SHA256SUMS
```

**Check Downloads Against a Checksum File on macOS**

```console
$ shasum -a 256 --check --ignore-missing SHA256SUMS
```

**Check a File Against One Published Hash**

```console
$ echo "<sha256-hex>  <tool>-<version>-linux-amd64.tar.gz" | sha256sum --check
```

**Show a Public Key's Fingerprint Without Importing It**

```console
$ gpg --show-keys --with-fingerprint <publisher-key>.asc
```

**Import a Publisher's Public Key**

```console
$ gpg --import <publisher-key>.asc
```

**Verify a Signed Checksum File**

```console
$ gpg --verify SHA256SUMS.asc SHA256SUMS
```

**Verify a File's Sigstore Bundle and Signer**

```console
$ cosign verify-blob --bundle <file>.sigstore.json --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/v<version>" --certificate-oidc-issuer https://token.actions.githubusercontent.com <file>
```

**Verify an Image Signature by Digest**

```console
$ cosign verify --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/v<version>" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/<app>@sha256:<digest>
```

**Verify a File's GitHub Build Attestation**

```console
$ gh attestation verify <file> --repo <owner>/<repo>
```

#### Verify Your Own Release

**Verify the Latest Commit's Signature**

```console
$ git verify-commit HEAD
```

**Show the Latest Commit's Signature Status**

```console
$ git log -1 --format='%h %G? %s'
```

**Verify a Release Tag's Signature**

```console
$ git verify-tag v<version>
```

**Show a Go Binary's Embedded Build Information**

```console
$ go version -m <binary>
```

**Search a Binary for Text That Must Not Ship**

```console
$ strings <binary> | grep -ciE '/home/|/Users/|<internal-name>'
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

**Store Keys in the Keychain**

```console
$ aws-vault add dev
```

**List aws-vault Profiles**

```console
$ aws-vault list
```

**Run a Command With Keychain Keys**

```console
$ aws-vault exec dev -- aws sts get-caller-identity
```

**Run Without a Session Token**

```console
$ aws-vault exec dev --no-session -- aws iam list-access-keys
```

**Run Terraform With Keychain Keys**

```console
$ aws-vault exec dev -- terraform plan
```

**Rotate a Stored Key**

```console
$ aws-vault rotate dev
```

**Open the Console as a Profile**

```console
$ aws-vault login dev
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

**Print the ARN for One Profile**

```console
$ AWS_PROFILE=dev aws sts get-caller-identity --query Arn --output text
```

**Test a Profile's Session**

```console
$ aws sts get-caller-identity --profile dev --query Account --output text
```

#### IAM Basics

**List IAM Users**

```console
$ aws iam list-users --query 'Users[].[UserName,CreateDate]' --output table
```

**List a User's Access Keys**

```console
$ aws iam list-access-keys --user-name <user> --query 'AccessKeyMetadata[].[AccessKeyId,Status,CreateDate]' --output table
```

**List a Role's Policies**

```console
$ aws iam list-attached-role-policies --role-name <role> --query 'AttachedPolicies[].PolicyArn' --output text
```

**Show Who May Assume a Role**

```console
$ aws iam get-role --role-name <role> --query Role.AssumeRolePolicyDocument
```

**Simulate a Permission**

```console
$ aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::111122223333:role/<role> --action-names s3:GetObject --resource-arns 'arn:aws:s3:::amzn-s3-demo-bucket/*' --query 'EvaluationResults[].[EvalActionName,EvalDecision]' --output text
```

**Create an Access Key**

```console
$ aws iam create-access-key --user-name <user>
```

**Deactivate an Access Key**

```console
$ aws iam update-access-key --user-name <user> --access-key-id <access-key-id> --status Inactive
```

**Delete an Access Key**

Warning: The key stops working for good.

```console
$ aws iam delete-access-key --user-name <user> --access-key-id <old-access-key-id>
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

#### Instances and Systems Manager

**Find an Instance by Public IP**

```console
$ aws ec2 describe-instances --region eu-west-1 --filters Name=ip-address,Values=203.0.113.10 --query 'Reservations[].Instances[].[InstanceId,State.Name,LaunchTime]' --output text
```

**Start an Instance**

```console
$ aws ec2 start-instances --instance-ids i-0123456789abcdef0
```

**Stop an Instance**

Warning: Instance store data is lost.

```console
$ aws ec2 stop-instances --instance-ids i-0123456789abcdef0
```

**Read Security Group Rules**

```console
$ aws ec2 describe-security-groups --group-ids sg-0123456789abcdef0 --query 'SecurityGroups[].IpPermissions'
```

**Read an Instance's Console Output**

```console
$ aws ec2 get-console-output --instance-id i-0123456789abcdef0 --latest --output text
```

**List Instances SSM Can Reach**

```console
$ aws ssm describe-instance-information --query 'InstanceInformationList[].[InstanceId,PingStatus,PlatformName]' --output table
```

**Send a Shell Command**

```console
$ aws ssm send-command --instance-ids i-0123456789abcdef0 --document-name AWS-RunShellScript --parameters 'commands=["systemctl is-active nginx","uptime"]' --comment "check web service" --query Command.CommandId --output text
```

**Read a Command's Output**

```console
$ aws ssm get-command-invocation --instance-id i-0123456789abcdef0 --command-id <command-id> --query StandardOutputContent --output text
```

**List Commands Run on an Instance**

```console
$ aws ssm list-commands --instance-id i-0123456789abcdef0 --query 'Commands[].[RequestedDateTime,Status,Comment]' --output text
```

**Forward a Port to an Instance**

```console
$ aws ssm start-session --target i-0123456789abcdef0 --document-name AWS-StartPortForwardingSession --parameters 'portNumber=["5432"],localPortNumber=["15432"]'
```

**Forward a Port to a Host Behind It**

```console
$ aws ssm start-session --target i-0123456789abcdef0 --document-name AWS-StartPortForwardingSessionToRemoteHost --parameters 'host=["db.internal.example.com"],portNumber=["5432"],localPortNumber=["15432"]'
```

#### S3 Files

**List Objects With Sizes**

```console
$ aws s3 ls s3://amzn-s3-demo-bucket/logs/ --recursive --human-readable --summarize
```

**Create a Bucket**

```console
$ aws s3 mb s3://amzn-s3-demo-bucket --region eu-west-1
```

**Upload a File**

Warning: Replaces an object with the same key.

```console
$ aws s3 cp ./backup.tar.gz s3://amzn-s3-demo-bucket/backups/backup.tar.gz
```

**Download an Object**

```console
$ aws s3 cp s3://amzn-s3-demo-bucket/backups/backup.tar.gz .
```

**Upload a Directory**

```console
$ aws s3 cp ./logs s3://amzn-s3-demo-bucket/logs/ --recursive
```

**Sync and Delete Extras**

Warning: Deletes objects under the prefix that are missing locally.

```console
$ aws s3 sync ./site s3://amzn-s3-demo-bucket/site --delete
```

**Preview a Recursive Delete**

```console
$ aws s3 rm s3://amzn-s3-demo-bucket/tmp/ --recursive --dryrun
```

**Delete Everything Under a Prefix**

Warning: Without versioning, the objects cannot be recovered.

```console
$ aws s3 rm s3://amzn-s3-demo-bucket/tmp/ --recursive
```

**Turn On Versioning**

```console
$ aws s3api put-bucket-versioning --bucket amzn-s3-demo-bucket --versioning-configuration Status=Enabled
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

**Sign In the CLI and ADC Together**

```console
$ gcloud auth login --update-adc
```

**List Stored Accounts**

```console
$ gcloud auth list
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

**List Workload Identity Pools**

```console
$ gcloud iam workload-identity-pools list --location=global --project=example-project --format="table(name, displayName, state)"
```

**List a Pool's Providers**

```console
$ gcloud iam workload-identity-pools providers list --workload-identity-pool=ci-pool --location=global --project=example-project --format="table(name, displayName, state)"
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

**Print the Active Project**

```console
$ gcloud config get project
```

**Set the Default Region**

```console
$ gcloud config set compute/region europe-west4
```

**Set the Default Zone**

```console
$ gcloud config set compute/zone europe-west4-a
```

**Activate a Configuration Everywhere**

```console
$ gcloud config configurations activate prod
```

**List Your Projects**

```console
$ gcloud projects list --format="table(projectId, name, projectNumber)"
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

#### Compute Engine VMs

**Find the Image in a Family**

```console
$ gcloud compute images describe-from-family debian-12 --project=debian-cloud --format="value(name)"
```

**Create a VM Without a Public IP**

```console
$ gcloud compute instances create example-vm --zone=europe-west4-a --machine-type=e2-small --image-family=debian-12 --image-project=debian-cloud --no-address --tags=ssh-iap --shielded-secure-boot --project=example-project
```

**Allow SSH Only From IAP**

```console
$ gcloud compute firewall-rules create allow-iap-ssh --network=default --direction=INGRESS --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=ssh-iap --project=example-project
```

**List Firewall Rules**

```console
$ gcloud compute firewall-rules list --project=example-project
```

**List Subnets and Ranges**

```console
$ gcloud compute networks subnets list --project=example-project --format="table(name, region.basename(), ipCidrRange, network.basename())"
```

**Find a VM by External IP**

```console
$ gcloud compute instances list --filter="networkInterfaces.accessConfigs.natIP:203.0.113.10" --format="value(name, zone.basename())" --project=example-project
```

**Print a VM's Internal IP**

```console
$ gcloud compute instances describe example-vm --zone=europe-west4-a --format="value(networkInterfaces[0].networkIP)" --project=example-project
```

**Run One Command Over SSH**

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap --command="sudo systemctl status nginx --no-pager" --project=example-project
```

**Copy a File to a VM**

```console
$ gcloud compute scp ./app.tar.gz example-vm:~/ --zone=europe-west4-a --tunnel-through-iap --project=example-project
```

**Copy a Directory From a VM**

```console
$ gcloud compute scp --recurse example-vm:/var/log/app ./vm-logs --zone=europe-west4-a --tunnel-through-iap --project=example-project
```

**Troubleshoot SSH**

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap --troubleshoot --project=example-project
```

**Stop a VM**

```console
$ gcloud compute instances stop example-vm --zone=europe-west4-a --project=example-project
```

**Start a VM**

```console
$ gcloud compute instances start example-vm --zone=europe-west4-a --project=example-project
```

**Hard Reset a VM**

Warning: The guest gets no chance to flush disks or stop services.

```console
$ gcloud compute instances reset example-vm --zone=europe-west4-a --project=example-project
```

**Read the Serial Port Output**

```console
$ gcloud compute instances get-serial-port-output example-vm --zone=europe-west4-a --project=example-project
```

**Allow Serial Console Access**

```console
$ gcloud compute instances add-metadata example-vm --zone=europe-west4-a --metadata=serial-port-enable=TRUE --project=example-project
```

**Connect to the Serial Console**

```console
$ gcloud compute connect-to-serial-port example-vm --zone=europe-west4-a --project=example-project
```

**Delete a VM**

Warning: Deletes the boot disk and its data unless you pass --keep-disks=boot.

```console
$ gcloud compute instances delete example-vm --zone=europe-west4-a --project=example-project
```

#### Roles and Cloud Run

**Create a Service Account**

```console
$ gcloud iam service-accounts create reader --display-name="Read-only reader" --project=example-project
```

**List Service Accounts**

```console
$ gcloud iam service-accounts list --project=example-project --format="table(email, displayName)"
```

**Grant a Project Role**

```console
$ gcloud projects add-iam-policy-binding example-project --member="serviceAccount:reader@example-project.iam.gserviceaccount.com" --role="roles/pubsub.subscriber" --condition=None
```

**Deploy a Private Cloud Run Service**

```console
$ gcloud run deploy example-service --image=europe-west4-docker.pkg.dev/example-project/apps/web:1.0.0 --region=europe-west4 --no-allow-unauthenticated --project=example-project
```

**List Cloud Run Services**

```console
$ gcloud run services list --region=europe-west4 --project=example-project
```

**Print a Service URL**

```console
$ gcloud run services describe example-service --region=europe-west4 --format="value(status.url)" --project=example-project
```

**Read Cloud Run Logs**

```console
$ gcloud run services logs read example-service --region=europe-west4 --limit=50 --project=example-project
```

**Read Log Text Through Cloud Logging**

```console
$ gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="example-service"' --limit=50 --format="value(textPayload)" --project=example-project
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

#### Resource Groups and Providers

**List Resource Group Names**

```console
$ az group list --query "[].name" --output tsv
```

**List Groups With Region and State**

```console
$ az group list --query "[].{Name:name, Location:location, State:properties.provisioningState}" --output table
```

**Check a Group Exists**

```console
$ az group exists --name rg-lab
```

**Create a Resource Group**

```console
$ az group create --name rg-lab --location westeurope
```

**List What a Group Holds**

```console
$ az resource list --resource-group rg-lab --query "[].{Name:name, Type:type}" --output table
```

**Check a Provider Registration**

```console
$ az provider show --namespace Microsoft.ContainerInstance --query registrationState --output tsv
```

**Register a Provider**

```console
$ az provider register --namespace Microsoft.ContainerInstance --wait
```

**Show Core Quota in a Region**

```console
$ az vm list-usage --location westeurope --output table
```

**Check a VM Size Is Offered**

```console
$ az vm list-skus --location westeurope --size Standard_D2s --resource-type virtualMachines --output table
```

#### Networks and Security Rules

**Create a VNet and Subnet**

```console
$ az network vnet create --resource-group rg-lab --name vnet-lab --address-prefixes 10.20.0.0/16 --subnet-name snet-vms --subnet-prefixes 10.20.1.0/24
```

**Add a Subnet**

```console
$ az network vnet subnet create --resource-group rg-lab --vnet-name vnet-lab --name snet-apps --address-prefixes 10.20.2.0/24
```

**List Subnets With NSG and Routes**

```console
$ az network vnet subnet list --resource-group rg-lab --vnet-name vnet-lab --query "[].{Name:name, Prefix:addressPrefix, NSG:networkSecurityGroup.id, Routes:routeTable.id}" --output table
```

**Create an NSG**

```console
$ az network nsg create --resource-group rg-lab --name nsg-vms
```

**Allow SSH From One Address**

```console
$ az network nsg rule create --resource-group rg-lab --nsg-name nsg-vms --name allow-ssh-admin --priority 100 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes 203.0.113.10/32 --destination-port-ranges 22
```

**Attach an NSG to a Subnet**

```console
$ az network vnet subnet update --resource-group rg-lab --vnet-name vnet-lab --name snet-vms --network-security-group nsg-vms
```

**List NSG Rules**

```console
$ az network nsg rule list --resource-group rg-lab --nsg-name nsg-vms --output table
```

**Delete an NSG Rule**

Warning: Traffic the rule allowed stops at once.

```console
$ az network nsg rule delete --resource-group rg-lab --nsg-name nsg-vms --name allow-https
```

**Create a Static Public IP**

```console
$ az network public-ip create --resource-group rg-lab --name pip-lab-01 --sku Standard --allocation-method Static
```

**Print a Public IP Address**

```console
$ az network public-ip show --resource-group rg-lab --name pip-lab-01 --query ipAddress --output tsv
```

**List Public IPs and Attachments**

```console
$ az network public-ip list --resource-group rg-lab --query "[].{Name:name, IP:ipAddress, Attached:ipConfiguration.id}" --output table
```

**Route Outbound Through an Appliance**

```console
$ az network route-table route create --resource-group rg-lab --route-table-name rt-vms --name default-via-firewall --address-prefix 0.0.0.0/0 --next-hop-type VirtualAppliance --next-hop-ip-address 10.20.0.4
```

**Peer Two VNets**

```console
$ az network vnet peering create --resource-group rg-hub --vnet-name vnet-hub --name hub-to-lab --remote-vnet <lab-vnet-id> --allow-vnet-access
```

**List Peerings and State**

```console
$ az network vnet peering list --resource-group rg-hub --vnet-name vnet-hub --query "[].{Name:name, State:peeringState}" --output table
```

#### Virtual Machines

**List Image Aliases**

```console
$ az vm image list --output table
```

**Create a Private Linux VM**

```console
$ az vm create --resource-group rg-lab --name vm-lab-01 --image Ubuntu2404 --size Standard_D2s_v5 --admin-username azureuser --ssh-key-values ~/.ssh/id_ed25519.pub --vnet-name vnet-lab --subnet snet-vms --public-ip-address "" --nsg "" --os-disk-delete-option Delete --nic-delete-option Delete
```

**List VMs With State and Addresses**

```console
$ az vm list --resource-group rg-lab --show-details --query "[].{Name:name, Power:powerState, Private:privateIps, Public:publicIps}" --output table
```

**Show a VM's Addresses**

```console
$ az vm list-ip-addresses --resource-group rg-lab --name vm-lab-01 --output table
```

**Print a VM's Power State**

```console
$ az vm get-instance-view --resource-group rg-lab --name vm-lab-01 --query "instanceView.statuses[?starts_with(code, 'PowerState/')].displayStatus" --output tsv
```

**Print a VM's Resource ID**

```console
$ az vm show --resource-group rg-lab --name vm-lab-01 --query id --output tsv
```

**Show a VM's Managed Identity**

```console
$ az vm identity show --resource-group rg-lab --name vm-lab-01 --query principalId --output tsv
```

**Start a VM**

```console
$ az vm start --resource-group rg-lab --name vm-lab-01
```

**Restart a VM**

```console
$ az vm restart --resource-group rg-lab --name vm-lab-01
```

**Stop the Guest, Keep Billing**

```console
$ az vm stop --resource-group rg-lab --name vm-lab-01
```

**Stop Paying for Compute**

```console
$ az vm deallocate --resource-group rg-web --name vm-web-01
```

**List Resize Options**

```console
$ az vm list-vm-resize-options --resource-group rg-lab --name vm-lab-01 --output table
```

**Resize a VM**

Warning: The VM restarts to apply the new size.

```console
$ az vm resize --resource-group rg-lab --name vm-lab-01 --size Standard_D4s_v5
```

**Open a Port on a VM**

```console
$ az vm open-port --resource-group rg-lab --name vm-lab-01 --port 443 --priority 1010
```

#### Get Into a VM

**Run a Command Without SSH**

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts "uptime"
```

**Print Only the Command Output**

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts "journalctl -u nginx -n 50 --no-pager" --query "value[0].message" --output tsv
```

**Run a Local Script in a VM**

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts @check.sh
```

**Turn On Boot Diagnostics**

```console
$ az vm boot-diagnostics enable --resource-group rg-lab --name vm-lab-01
```

**Read the Boot Log**

```console
$ az vm boot-diagnostics get-boot-log --resource-group rg-lab --name vm-lab-01 | tail -n 50
```

**Open the Serial Console**

```console
$ az serial-console connect --resource-group rg-lab --name vm-lab-01
```

**Reset a User's SSH Key**

Warning: Replaces the user's authorized key.

```console
$ az vm user update --resource-group rg-lab --name vm-lab-01 --username azureuser --ssh-key-value ~/.ssh/id_ed25519.pub
```

**Turn On Bastion Native Client**

```console
$ az network bastion update --resource-group rg-hub --name <bastion-name> --enable-tunneling true
```

**SSH Through Bastion**

```console
$ az network bastion ssh --resource-group rg-hub --name <bastion-name> --target-resource-id <vm-id> --auth-type ssh-key --username azureuser --ssh-key ~/.ssh/id_ed25519
```

**Tunnel a Port Through Bastion**

```console
$ az network bastion tunnel --resource-group rg-hub --name <bastion-name> --target-resource-id <vm-id> --resource-port 22 --port 50022
```

**Show Effective Routes**

```console
$ az network nic show-effective-route-table --resource-group rg-lab --name <nic-name> --output table
```

**Show Effective NSG Rules**

```console
$ az network nic list-effective-nsg --resource-group rg-lab --name <nic-name>
```

#### Disks and Custom Images

**List Disks With State**

```console
$ az disk list --resource-group rg-lab --query "[].{Name:name, State:diskState, SizeGB:diskSizeGb}" --output table
```

**List Unattached Disks**

```console
$ az disk list --resource-group rg-lab --query "[?diskState=='Unattached'].name" --output tsv
```

**Delete a Disk**

Warning: Deletes the disk and its data permanently.

```console
$ az disk delete --resource-group rg-lab --name <disk-name> --yes
```

**Convert a Raw Image to a Fixed VHD**

```console
$ qemu-img convert -f raw -o subformat=fixed,force_size -O vpc image.raw image.vhd
```

**Upload a VHD as a Page Blob**

```console
$ az storage blob upload --account-name <account> --container-name vhds --name image.vhd --file ./image.vhd --auth-mode login
```

**Create a Disk From a VHD**

```console
$ az disk create --resource-group rg-lab --name disk-custom-os --source https://<account>.blob.core.windows.net/vhds/image.vhd --os-type Linux --hyper-v-generation V2 --sku Standard_LRS
```

**Boot a VM From a Disk**

```console
$ az vm create --resource-group rg-lab --name vm-custom-01 --attach-os-disk disk-custom-os --os-type linux --size Standard_D2s_v5 --vnet-name vnet-lab --subnet snet-vms --public-ip-address "" --nsg ""
```

**Make an Image From a Disk**

```console
$ az image create --resource-group rg-lab --name img-custom --source disk-custom-os --os-type Linux --hyper-v-generation V2
```

#### Blob Storage

**Create a Locked-Down Storage Account**

```console
$ az storage account create --resource-group rg-lab --name <account> --location westeurope --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false
```

**Grant Yourself Blob Data Access**

```console
$ az role assignment create --assignee "$(az ad signed-in-user show --query id --output tsv)" --role "Storage Blob Data Contributor" --scope "$(az storage account show --resource-group rg-lab --name <account> --query id --output tsv)"
```

**Create a Container**

```console
$ az storage container create --account-name <account> --name backups --auth-mode login
```

**Upload a File**

```console
$ az storage blob upload --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --file ./app.tar.gz --auth-mode login
```

**List Blobs Under a Prefix**

```console
$ az storage blob list --account-name <account> --container-name backups --prefix app/ --auth-mode login --query "[].{Name:name, Bytes:properties.contentLength}" --output table
```

**Download a Blob**

Warning: Overwrites a local file of the same name.

```console
$ az storage blob download --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --file ./restore/app.tar.gz --auth-mode login
```

**Delete a Blob**

Warning: Without soft delete, the blob cannot be recovered.

```console
$ az storage blob delete --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --auth-mode login
```

**Make a Read-Only Link**

```console
$ az storage blob generate-sas --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --permissions r --expiry 2026-12-20T00:00Z --https-only --as-user --auth-mode login --full-uri --output tsv
```

**Copy a Blob Server Side**

```console
$ az storage blob copy start --account-name <account> --destination-container vhds --destination-blob image.vhd --source-uri "<source-url-with-sas>" --auth-mode login
```

**Check a Copy's Status**

```console
$ az storage blob show --account-name <account> --container-name vhds --name image.vhd --auth-mode login --query properties.copy.status --output tsv
```

#### Container Instances

**Run a Public Container**

```console
$ az container create --resource-group rg-lab --name aci-hello --image mcr.microsoft.com/azuredocs/aci-helloworld --os-type Linux --cpu 1 --memory 1.5 --ports 80 --ip-address Public --dns-name-label <label>
```

**List Container Groups**

```console
$ az container list --resource-group rg-lab --query "[].{Name:name, State:provisioningState}" --output table
```

**Print a Container's State**

```console
$ az container show --resource-group rg-lab --name aci-hello --query instanceView.state --output tsv
```

**Stream Container Logs**

```console
$ az container logs --resource-group rg-lab --name aci-hello --follow
```

**Open a Shell in a Container**

```console
$ az container exec --resource-group rg-lab --name aci-hello --exec-command "/bin/sh"
```

**Restart a Container Group**

```console
$ az container restart --resource-group rg-lab --name aci-hello
```

**Delete a Container Group**

Warning: Removes the group and anything written inside it.

```console
$ az container delete --resource-group rg-lab --name aci-hello --yes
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

#### Clean Up

**List Everything in a Group**

```console
$ az resource list --resource-group rg-lab --output table
```

**Delete a Resource Group**

Warning: Deletes every resource in the group, with its data, and cannot be undone.

```console
$ az group delete --name rg-lab --yes --no-wait
```

**Wait for a Group to Be Gone**

```console
$ az group wait --name rg-lab --deleted
```

**Delete One Side of a Peering**

Warning: Removes the connection between the two networks.

```console
$ az network vnet peering delete --resource-group rg-hub --vnet-name vnet-hub --name hub-to-lab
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

**Register an Endpoint and Prompt for Keys**

```console
$ mc alias set lab https://s3.example.test
```

**List Registered Aliases**

```console
$ mc alias list
```

**Remove an Alias**

```console
$ mc alias remove lab
```

**Check That an Endpoint Answers**

```console
$ mc ping --count 3 lab
```

**See the HTTP Requests mc Sends**

```console
$ mc ls --debug lab/<bucket>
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

#### Objects With mc

**List a Prefix Recursively**

```console
$ mc ls --recursive lab/<bucket>/<prefix>/
```

**List Versions and Delete Markers**

```console
$ mc ls --recursive --versions lab/<bucket>/<prefix>/
```

**List Objects as JSON Lines**

```console
$ mc ls --recursive --json lab/<bucket>/<prefix>/
```

**Show Space Used Including Old Versions**

```console
$ mc du --versions lab/<bucket>
```

**Show One Object's Metadata**

```console
$ mc stat lab/<bucket>/<key>
```

**Print an Object**

```console
$ mc cat lab/<bucket>/<key>
```

**Upload a File**

```console
$ mc cp <file> lab/<bucket>/<prefix>/
```

**Upload a Directory**

```console
$ mc cp --recursive <dir> lab/<bucket>/<prefix>/
```

**Download an Object**

```console
$ mc cp lab/<bucket>/<key> ./
```

**Compare a Directory With a Prefix**

```console
$ mc diff <dir> lab/<bucket>/<prefix>
```

**Preview a One-Time Mirror**

```console
$ mc mirror --dry-run <dir> lab/<bucket>/<prefix>
```

**Mirror and Remove Extra Objects**

Warning: Overwrites differing objects and deletes target objects that are not in the source.

```console
$ mc mirror --overwrite --remove <dir> lab/<bucket>/<prefix>
```

**Create a One-Hour Download Link**

```console
$ mc share download --expire 1h lab/<bucket>/<key>
```

**Preview a Recursive Delete**

```console
$ mc rm --recursive --force --dry-run lab/<bucket>/<prefix>/
```

**Delete Everything Under a Prefix**

Warning: Deletes every object under the prefix; without versioning the data is gone for good.

```console
$ mc rm --recursive --force lab/<bucket>/<prefix>/
```

**Remove an Empty Bucket**

```console
$ mc rb lab/<bucket>
```

#### Bucket Rules With mc

**Create a Bucket With Object Lock**

```console
$ mc mb --with-lock lab/<bucket>
```

**Create a Bucket Only if Missing**

```console
$ mc mb --with-lock --ignore-existing lab/<bucket>
```

**Create a Versioned Bucket**

```console
$ mc mb --with-versioning lab/<bucket>
```

**Turn On Versioning**

```console
$ mc version enable lab/<bucket>
```

**Set a Default Compliance Retention**

Warning: No one can delete versions written under compliance retention until it ends.

```console
$ mc retention set --default compliance 365d lab/<bucket>
```

**Show the Default Retention**

```console
$ mc retention info --default lab/<bucket>
```

**Add an Expiry Lifecycle Rule**

```console
$ mc ilm rule add --expire-days 400 --noncurrent-expire-days 30 lab/<bucket>
```

**List Lifecycle Rules**

```console
$ mc ilm rule list lab/<bucket>
```

**Export Lifecycle Rules to a File**

```console
$ mc ilm rule export lab/<bucket> > <file>
```

**Import Lifecycle Rules From a File**

Warning: Replaces the bucket's whole lifecycle configuration.

```console
$ mc ilm rule import lab/<bucket> < <file>
```

**Remove One Lifecycle Rule**

```console
$ mc ilm rule remove --id <rule-id> lab/<bucket>
```

**Remove All Lifecycle Rules**

Warning: Removes every lifecycle rule; nothing expires on its own afterward.

```console
$ mc ilm rule remove --all --force lab/<bucket>
```

**Set a Bucket Quota**

```console
$ mc quota set lab/<bucket> --size 500GiB
```

**Show a Bucket Quota**

```console
$ mc quota info lab/<bucket>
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

#### Users and Policies With mc admin

**Show Server Health and Drives**

```console
$ mc admin info lab
```

**Add a User and Prompt for Keys**

```console
$ mc admin user add lab
```

**Create a Policy From a File**

```console
$ mc admin policy create lab <policy> <file>
```

**Attach a Policy to a User**

```console
$ mc admin policy attach lab <policy> --user <access-key>
```

**Show a User's Status and Policies**

```console
$ mc admin user info lab <access-key>
```

**List Users**

```console
$ mc admin user list lab
```

**List Policies**

```console
$ mc admin policy list lab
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

#### Processes and Ports

**List Listening TCP Sockets With Their Processes**

```console
$ sudo ss -ltnp
```

**Show the Socket on One Port**

```console
$ sudo ss -ltnp 'sport = :443'
```

**List Listening UDP Sockets**

```console
$ sudo ss -lunp
```

**Find the Process Listening on a Port With lsof**

```console
$ sudo lsof -nP -iTCP:443 -sTCP:LISTEN
```

**Show When a Process Started and Its Command Line**

```console
$ ps -o pid,ppid,user,lstart,args -p <pid>
```

**Show Which Binary a Process Runs**

```console
$ sudo readlink /proc/<pid>/exe
```

**Find Processes With Their Full Command Lines**

```console
$ pgrep -af <pattern>
```

**Show a Service's Main PID, Start Time and Unit Files**

```console
$ systemctl show -p MainPID,ActiveEnterTimestamp,FragmentPath,DropInPaths <service>
```

**List Containers With Images, Status and Ports**

```console
$ docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'
```

**Show the Image a Container Runs and When It Started**

```console
$ docker inspect -f '{{.Image}} {{.State.StartedAt}}' <container>
```

**Show the Image ID a Tag Points At**

```console
$ docker image inspect -f '{{.Id}}' <image>:<tag>
```

**List the Image Digests Pods Really Run**

```console
$ kubectl -n <namespace> get pods -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.status.containerStatuses[*].imageID}{"\n"}{end}'
```

**Test a TCP Port With Bash**

```console
$ timeout 3 bash -c '</dev/tcp/192.0.2.10/5432' && echo open || echo closed
```

**Test a TCP Port With netcat**

```console
$ nc -vz -w 3 192.0.2.10 5432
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

#### Start a Script Safely

**Check Syntax Without Running**

```console
$ bash -n script.sh
```

**Run a Script in Strict Mode Without Editing It**

```console
$ bash -euo pipefail <script.sh>
```

**Make a Script Executable**

```console
$ chmod +x <script.sh>
```

**List Shell Options and Their State**

```console
$ set -o
```

**Print the Bash Version**

```console
$ echo "$BASH_VERSION"
```

**See set -e Ignored in a Tested Function**

```console
$ bash -c 'set -e; f() { false; echo "still running"; }; f || echo "f failed"'
```

**See pipefail Report a SIGPIPE**

```console
$ bash -c 'set -o pipefail; yes | grep -q y; echo "status=$?"'
```

#### Parameter Expansion

**Strip Path Parts with Parameter Expansion**

```console
$ path=/srv/backups/db-2026-12-12.tar.gz; echo "${path##*/} ${path%/*} ${path%%.*}"
```

**Use a Default for an Unset Variable**

```console
$ echo "${LOG_LEVEL:-info}"
```

**Stop When a Required Value Is Empty**

```console
$ backup_dir=; echo "${backup_dir:?backup_dir is not set}"
```

**Print a Value's Length**

```console
$ s=example.test; echo "${#s}"
```

**Take a Substring**

```console
$ v=v1.28.3; echo "${v:1:4}"
```

**Replace Every Match in a Value**

```console
$ v=a-b-c; echo "${v//-/_}"
```

**Change a Value to Upper or Lower Case**

```console
$ env=Prod; echo "${env^^} ${env,,}"
```

**Expand a Variable Named by Another**

```console
$ name=HOME; echo "${!name}"
```

**Quote a Value for Reuse in a Shell**

```console
$ v="a b'c"; echo "${v@Q}"
```

**Set a Variable for One Command**

```console
$ LOG_LEVEL=debug bash -c 'echo "$LOG_LEVEL"'
```

**Show How $@ and $* Split Arguments**

```console
$ show() { printf '[%s]' "$@"; echo; }; set -- "a b" c; show "$@"; show "$*"; show $*
```

#### Arrays and Associative Arrays

**Create an Array and Count It**

```console
$ hosts=(web-1 web-2 "db 1"); echo "${#hosts[@]}"
```

**Append to an Array and Loop over It**

```console
$ hosts+=(cache-1); for h in "${hosts[@]}"; do echo "$h"; done
```

**Print an Array's Last Element**

```console
$ echo "${hosts[-1]}"
```

**Read a File into an Array**

```console
$ mapfile -t hosts < <file>
```

**Read Command Output into an Array**

```console
$ mapfile -t pods < <(kubectl get pods -o name)
```

**Split a String into an Array**

```console
$ IFS=, read -r -a parts <<< "a,b,c"; declare -p parts
```

**Join an Array with Commas**

```console
$ (IFS=,; echo "${hosts[*]}")
```

**Loop over an Associative Array**

```console
$ declare -A port=([http]=80 [https]=443); for k in "${!port[@]}"; do echo "$k=${port[$k]}"; done
```

**Test Whether a Key Exists**

```console
$ [[ -v port[https] ]] && echo "https is set"
```

**Expand a Possibly Empty Array Under set -u**

```console
$ set -u; arr=(); echo "[${arr[@]+"${arr[@]}"}]"; set +u
```

#### Tests and Arithmetic

**Test Whether a File Exists**

```console
$ [[ -f <file> ]] && echo "file exists"
```

**Test Whether a Variable Is Empty**

```console
$ [[ -z ${TOKEN:-} ]] && echo "TOKEN is empty"
```

**Match a Wildcard Pattern**

```console
$ host=web-3; [[ $host == web-* ]] && echo "web tier"
```

**Match a Regex and Use Its Groups**

```console
$ [[ v1.28.3 =~ ^v([0-9]+)\.([0-9]+) ]] && echo "${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
```

**Compare Numbers**

```console
$ free_gb=12; (( free_gb < 20 )) && echo "low disk"
```

**Check for Root**

```console
$ (( EUID == 0 )) || echo "run this as root"
```

**Branch with case on One Line**

```console
$ env=prod; case $env in prod) echo 3 ;; staging) echo 2 ;; *) echo 1 ;; esac
```

**Do Integer Arithmetic**

```console
$ echo $(( 7 / 2 )) $(( 7 % 2 )) $(( 2 ** 10 ))
```

**Force Base 10 for a Leading Zero**

```console
$ m=08; echo $(( 10#$m + 1 ))
```

**Time a Step with SECONDS**

```console
$ start=$SECONDS; sleep 2; echo "took $(( SECONDS - start ))s"
```

#### Loops

**Loop over a Range**

```console
$ for i in {1..5}; do echo "node-$i"; done
```

**Loop with a C-Style Counter**

```console
$ n=3; for (( i = 0; i < n; i++ )); do echo "$i"; done
```

**Loop over Files Only When They Match**

Warning: Replaces each .log file with a compressed .log.gz file.

```console
$ shopt -s nullglob; for f in *.log; do gzip -- "$f"; done
```

**Loop over Files in Every Subfolder**

```console
$ shopt -s globstar; for f in **/*.yaml; do echo "$f"; done
```

**Read a File Line by Line**

```console
$ while IFS= read -r line; do printf '%s\n' "$line"; done < <file>
```

**Split Each Line into Fields**

```console
$ while IFS=: read -r user _ uid _; do echo "$user $uid"; done < /etc/passwd
```

**Loop over find Results Safely**

```console
$ while IFS= read -r -d '' f; do echo "$f"; done < <(find . -type f -name '*.conf' -print0)
```

**Keep Loop Variables with Process Substitution**

```console
$ count=0; while read -r _; do count=$((count + 1)); done < <(printf 'a\nb\n'); echo "$count"
```

**See a Piped Loop Lose Its Variables**

```console
$ count=0; printf 'a\nb\n' | while read -r l; do count=$((count + 1)); done; echo "$count"
```

#### Functions

**Define and Call a Function**

```console
$ greet() { local name=${1:-world}; echo "hello $name"; }; greet ops
```

**Print a Function's Definition**

```console
$ declare -f <function>
```

**Export a Function to Child Shells**

```console
$ export -f greet; bash -c 'greet child'
```

**Print the Caller of a Function**

```console
$ f() { caller 0; }; g() { f; }; g
```

#### Exit Codes and Traps

**Save an Exit Status Before It Changes**

```console
$ grep -q ERROR app.log; status=$?; echo "grep returned $status"
```

**Show Each Pipeline Stage's Status**

```console
$ bash -c 'yes | grep -q y; echo "${PIPESTATUS[@]}"'
```

**Report the Failing Line with an ERR Trap**

```console
$ bash -c 'set -Ee; trap "echo \"error: line \$LINENO: \$BASH_COMMAND\" >&2" ERR; true; false'
```

**Name the Signal Behind an Exit Status**

```console
$ kill -l 143
```

**Clean Up a Temp Folder on Exit**

```console
$ bash -c 'd=$(mktemp -d); trap "rm -rf -- \"$d\"" EXIT; touch "$d/work"; echo "working in $d"'
```

**Create a Private Temp File**

```console
$ mktemp "${TMPDIR:-/tmp}/report.XXXXXX"
```

#### Redirection

**Send Both Streams to a File in Bash**

```console
$ <command> &> <file>.log
```

**Print a Message to stderr**

```console
$ echo "error: bad input" >&2
```

**Feed a String with a Here-String**

```console
$ version=1.28.3; read -r major minor _ <<< "${version//./ }"; echo "$major $minor"
```

**Write a Log Through File Descriptor 3**

```console
$ exec 3>> run.log; echo "step 1 done" >&3; exec 3>&-
```

**Refuse to Overwrite Files with >**

```console
$ set -o noclobber
```

#### Background Jobs

**Start a Background Job and Print Its PID**

```console
$ sleep 300 & echo "started $!"
```

**List Jobs with Their PIDs**

```console
$ jobs -l
```

**Bring a Job to the Foreground**

```console
$ fg %1
```

**Resume a Stopped Job in the Background**

```console
$ bg %1
```

**Detach a Job from the Shell**

```console
$ disown %1
```

**Wait for a Job and Get Its Status**

```console
$ sleep 1 & pid=$!; wait "$pid"; echo "status $?"
```

**Wait for the First Job to Finish**

```console
$ (sleep 1; exit 3) & (sleep 2) & wait -n; echo "first finished with $?"
```

**Run at Most Four Jobs at Once**

Warning: Replaces each .log file with a compressed .log.gz file.

```console
$ for f in *.log; do gzip -- "$f" & (( $(jobs -rp | wc -l) >= 4 )) && wait -n; done; wait
```

**Run SSH on Many Hosts in Parallel**

```console
$ xargs -P 4 -I{} ssh -n {} uptime < hosts.txt
```

#### Retry and Wait

**Wait for a TCP Port with a Deadline**

```console
$ timeout 30 bash -c 'until (exec 3<>/dev/tcp/127.0.0.1/8080) 2>/dev/null; do sleep 1; done'
```

#### History

**Show Recent History**

```console
$ history 20
```

**Show History with Times**

```console
$ HISTTIMEFORMAT='%F %T ' history 10
```

**Rerun the Last Command as Root**

Warning: Runs the previous command again as root; check it with history first.

```console
$ sudo !!
```

**Reuse the Last Argument**

```console
$ cd !$
```

**Rerun the Last Command with a Change**

```console
$ fc -s web-1=web-2
```

**Keep Duplicates and Space-Prefixed Commands Out of History**

```console
$ export HISTCONTROL=ignoreboth
```

**Save History Now**

```console
$ history -a
```

#### Aliases and Startup Files

**Define an Alias**

```console
$ alias k=kubectl
```

**Reload Your Profile**

```console
$ source ~/.bashrc
```

**Load a Library of Functions**

```console
$ source <file>.sh
```

**Start Bash Without Startup Files**

```console
$ bash --norc --noprofile
```

#### Find What a Name Runs

**Show What a Name Runs**

```console
$ type -a ls
```

**Print the Kind of a Name**

```console
$ type -t <name>
```

**List Remembered Command Paths**

```console
$ hash
```

**Forget Remembered Command Paths**

```console
$ hash -r
```

**Fail Early When a Tool Is Missing**

```console
$ command -v jq >/dev/null 2>&1 || echo "jq is required" >&2
```

**List Commands Starting with a Prefix**

```console
$ compgen -c <prefix>
```

**Read Help for a Builtin**

```console
$ help <builtin>
```

#### Globbing and shopt

**Turn On Extended Globs**

```console
$ shopt -s extglob
```

**List Everything Except Log Files**

```console
$ ls -d !(*.log)
```

**Include Dot Files in Globs**

```console
$ shopt -s dotglob
```

**Fail When a Glob Matches Nothing**

```console
$ shopt -s failglob
```

**Create Several Folders with Braces**

```console
$ mkdir -p logs/{app,db,web}
```

**Copy a File to a Backup Beside It**

```console
$ cp <file>{,.bak}
```

#### Output Formatting and Options

**Print Aligned Columns**

```console
$ printf '%-10s %5s\n' NAME PORT web 80 db 5432
```

**Pad a Number with Zeros**

```console
$ printf '%03d\n' 7
```

**Print the Time Without date**

```console
$ printf '%(%Y-%m-%dT%H:%M:%S)T\n' -1
```

**Store Formatted Output in a Variable**

```console
$ printf -v stamp '%(%Y%m%d)T' -1; echo "backup-$stamp.tar.gz"
```

**Print the Unix Time from Bash**

```console
$ echo "$EPOCHSECONDS"
```

**Try getopts at the Prompt**

```console
$ set -- -v -f urls.txt; while getopts ':f:v' opt; do echo "$opt ${OPTARG:-}"; done
```

**Run the Endpoint Checker Verbosely**

```console
$ bash scripts/check-endpoints.sh -v -f scripts/urls.txt
```

#### Trace and Inspect

**Trace with File and Line Numbers**

```console
$ PS4='+ ${BASH_SOURCE}:${LINENO}: ' bash -x script.sh
```

**Save a Trace to a File**

```console
$ bash -x script.sh 2> trace.log
```

**Send the Trace to Its Own File Descriptor**

```console
$ BASH_XTRACEFD=4 bash -x <script.sh> 4> trace.log
```

**Trace Commands at the Prompt**

```console
$ set -x; echo "${HOME%/*}"; set +x
```

**Print Script Lines as Bash Reads Them**

```console
$ bash -v <script.sh>
```

**Print the Subshell Depth**

```console
$ echo "$BASH_SUBSHELL"; ( echo "$BASH_SUBSHELL" )
```

**Show a Variable Exactly**

```console
$ declare -p hosts
```

**Show Hidden Characters in a Value**

```console
$ printf '%q\n' "$line"
```

**Run in a Bare Environment**

```console
$ env -i PATH=/usr/bin:/bin bash script.sh
```

**Run Under the macOS Bash 3.2**

```console
$ docker run --rm -v "$PWD:/w" bash:3.2 bash /w/script.sh
```

#### Run Scripts on Remote Hosts

**Run a Local Script on a Remote Host**

```console
$ ssh <user>@<host> 'bash -s' < check-disk.sh
```

**Pass Arguments to a Remote Script**

```console
$ ssh <user>@<host> 'bash -s -- -v /var' < check-disk.sh
```

**Run a Remote Script as Root**

```console
$ ssh <user>@<host> 'sudo -n bash -s' < check-disk.sh
```

**Send a Block of Commands to a Remote Host**

```console
$ ssh <user>@<host> bash -s <<'EOF'
```

#### Linting and Testing

**Lint a Script with ShellCheck**

```console
$ shellcheck <file>
```

**Lint and Follow Sourced Files**

```console
$ shellcheck -x scripts/check-endpoints.sh
```

**Report Only Warnings and Errors**

```console
$ shellcheck -S warning scripts/*.sh
```

**Lint a POSIX sh Script**

```console
$ shellcheck --shell=sh install.sh
```

**Lint Every Script in a Tree**

```console
$ find . -name '*.sh' -type f -print0 | xargs -0 shellcheck
```

**Count Findings by Code**

```console
$ shellcheck -f gcc scripts/*.sh | grep -oE 'SC[0-9]+' | sort | uniq -c | sort -rn
```

**Apply ShellCheck's Fixes**

Warning: Changes the script in place; commit or copy it first.

```console
$ shellcheck -f diff scripts/check-endpoints.sh | patch -p1
```

**Run ShellCheck from a Pinned Image**

```console
$ docker run --rm -v "$PWD:/mnt" koalaman/shellcheck:v0.12.0 scripts/check-endpoints.sh
```

**Install Bats-core**

```console
$ brew install bats-core
```

**Run a Bats Test Suite**

```console
$ bats test/
```

**Run Only Matching Tests**

```console
$ bats -f 'URL that failed' test/
```

**Print Output of Failing Tests**

```console
$ bats --print-output-on-failure test/
```

**Time Each Test**

```console
$ bats -T test/
```

**Write a JUnit Report**

```console
$ bats --report-formatter junit --output reports/ test/
```

#### Kubernetes Jobs and CronJobs

**Create a Namespace**

```console
$ kubectl create namespace <namespace>
```

**Store a Script in a ConfigMap**

```console
$ kubectl create configmap check-endpoints -n ops-scripts --from-file=scripts/check-endpoints.sh --from-file=scripts/urls.txt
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

**Reproduce a Cron Failure**

```console
$ cd ~ && env -i HOME="$HOME" PATH=/usr/bin:/bin /bin/sh -c '/opt/scripts/job.sh'
```

**Prevent Overlapping Runs with a Lock**

```console
$ flock -n /run/lock/job.lock /opt/scripts/job.sh
```

### Python

The full [Python manual](/docs/python/) explains each of these.

#### Interpreter and Versions

**Print the Python Version**

```console
$ python3 --version
```

**Check Which Python Interpreter Is Running**

```console
$ python3 -c "import sys; print(sys.executable)"
```

**List Every python3 on PATH**

```console
$ which -a python3
```

**Fail Unless Python Is 3.12 or Newer**

```console
$ python3 -c "import sys; sys.exit(sys.version_info < (3, 12))"
```

**Show Where Packages Install**

```console
$ python3 -c "import sysconfig; print(sysconfig.get_paths()['purelib'])"
```

**Show the Module Search Path**

```console
$ python3 -m site
```

**Install a Python Version with uv**

```console
$ uv python install <version>
```

**Pin the Project's Python Version**

```console
$ uv python pin <version>
```

**Show Python's Default Text Encoding**

```console
$ python3 -c "import locale; print(locale.getpreferredencoding(False))"
```

**Check Whether the GIL Is Enabled**

```console
$ python3 -c "import sys; print(sys._is_gil_enabled())"
```

#### Virtual Environments and Setup

**Create a Virtual Environment**

```console
$ python3 -m venv .venv
```

**Activate a Virtual Environment**

```console
$ source .venv/bin/activate
```

**Leave a Virtual Environment**

```console
$ deactivate
```

**Check Whether You Are in a Virtual Environment**

```console
$ python3 -c "import sys; print(sys.prefix == sys.base_prefix)"
```

**Run a Venv's Python Without Activating**

```console
$ <venv>/bin/python <script.py>
```

**Create a Venv with the Newest pip**

```console
$ python3 -m venv --upgrade-deps .venv
```

**Recreate a Virtual Environment in Place**

Warning: Removes every package installed in the environment.

```console
$ python3 -m venv --clear .venv
```

**Show a Venv's Base Interpreter**

```console
$ cat .venv/pyvenv.cfg
```

**Create a Venv with uv for a Python Version**

```console
$ uv venv --python <version>
```

**Install the venv Module on Debian or Ubuntu**

```console
$ sudo apt install python3-venv
```

#### Install Packages with pip

**Install a Package with pip**

```console
$ python -m pip install <package>
```

**Install an Exact Version**

```console
$ python -m pip install '<package>==<version>'
```

**Install from a Requirements File**

```console
$ python -m pip install -r requirements.txt
```

**Install with a Constraints File**

```console
$ python -m pip install -c constraints.txt -r requirements.txt
```

**Upgrade a Package**

```console
$ python -m pip install --upgrade <package>
```

**Upgrade pip Itself**

```console
$ python -m pip install --upgrade pip
```

**Preview an Install Without Changing Anything**

```console
$ python -m pip install --dry-run <package>
```

**Uninstall a Package Without a Prompt**

Warning: Packages that depend on it stay installed and fail at import.

```console
$ python -m pip uninstall -y <package>
```

**Install the Current Project in Editable Mode**

```console
$ python -m pip install -e .
```

**Install Only Packages with Matching Hashes**

```console
$ python -m pip install --require-hashes -r requirements.txt
```

**Install from a Private Index**

```console
$ PIP_INDEX_URL=https://pypi.example.test/simple python -m pip install <package>
```

**Trust a Private CA for One Install**

```console
$ python -m pip install --cert <ca-bundle.pem> <package>
```

**Install Without the pip Cache**

```console
$ python -m pip install --no-cache-dir -r requirements.txt
```

**Bootstrap pip with ensurepip**

```console
$ python3 -m ensurepip --upgrade
```

#### Inspect Installed Packages

**Show an Installed Package**

```console
$ python3 -m pip show <package>
```

**List Installed Packages**

```console
$ python -m pip list
```

**List Outdated Packages**

```console
$ python -m pip list --outdated
```

**List Files a Package Installed**

```console
$ python -m pip show -f <package>
```

**Freeze Installed Versions to a File**

Warning: Overwrites requirements.txt.

```console
$ python -m pip freeze > requirements.txt
```

**Check for Broken Dependencies**

```console
$ python -m pip check
```

**List Versions Available on the Index**

```console
$ python -m pip index versions <package>
```

**Print a Package Version from Python**

```console
$ python3 -c "import importlib.metadata as m; print(m.version('<package>'))"
```

**Show Which File a Module Loads From**

```console
$ python3 -c "import <module>; print(<module>.__file__)"
```

**Show the Dependency Tree with uv**

```console
$ uv tree
```

**Show Why a Package Is Installed**

```console
$ uv tree --invert --package <package>
```

**List pip Settings in Effect**

```console
$ python -m pip config list
```

**Show pip Cache Location and Size**

```console
$ python -m pip cache info
```

**Empty the pip Cache**

Warning: Deletes every cached download; later installs fetch again.

```console
$ python -m pip cache purge
```

#### Projects with uv

**Start a Project with uv**

```console
$ uv init --bare
```

**Add a Dependency with uv**

```console
$ uv add <package>
```

**Add Development Tools with uv**

```console
$ uv add --dev pytest mypy
```

**Remove a Dependency with uv**

```console
$ uv remove <package>
```

**Sync Dependencies with uv**

```console
$ uv sync
```

**Sync Exactly What the Lock Records**

```console
$ uv sync --locked
```

**Sync Without Dev Dependencies**

```console
$ uv sync --no-dev
```

**Upgrade One Locked Package**

```console
$ uv lock --upgrade-package <package>
```

#### Command-Line Tools with pipx and uvx

**Install a CLI Tool with pipx**

```console
$ pipx install ruff
```

**List pipx Tools**

```console
$ pipx list
```

**Upgrade Every pipx Tool**

```console
$ pipx upgrade-all
```

**Run the Newest Release of a Tool**

```console
$ uvx ruff@latest check .
```

#### Offline Installs

**Export Locked Dependencies to Requirements**

```console
$ uv export --format requirements.txt --no-dev -o requirements.txt
```

**Download Wheels for an Offline Install**

```console
$ python3 -m pip download --only-binary=:all: -d wheels -r requirements.txt
```

**Download Wheels for Another Platform**

```console
$ python3 -m pip download --only-binary=:all: --platform manylinux2014_x86_64 --python-version <version> -d wheels -r requirements.txt
```

**Build a Wheel for a Package Without One**

```console
$ python3 -m pip wheel --no-deps -w wheels <package>==<version>
```

**Print a Wheel's Hash Line**

```console
$ python -m pip hash wheels/<file>.whl
```

**Install Packages from Local Wheels**

```console
$ python -m pip install --no-index --find-links wheels -r requirements.txt
```

#### Run Code and Interpreter Options

**Run Inline Code with Arguments**

```console
$ python3 -c "import sys; print(sum(int(x) for x in sys.argv[1:]))" 3 4 5
```

**Open the REPL After a Script Runs**

```console
$ python3 -i <script.py>
```

**Run in Isolated Mode**

```console
$ python3 -I <script.py>
```

**Run Without Writing pycache**

```console
$ python3 -B <script.py>
```

**Run with Asserts Removed**

```console
$ python3 -O <script.py>
```

**Turn Warnings into Errors**

```console
$ python3 -W error <script.py>
```

**Run in Development Mode**

```console
$ python3 -X dev <script.py>
```

**Disable Output Buffering When Piping**

```console
$ python3 -u <file> | cat
```

#### Environment Variables

**Import from a src Folder Without Installing**

```console
$ PYTHONPATH=src python3 -m <package>
```

**Unbuffer Output for Every Process**

```console
$ PYTHONUNBUFFERED=1 python3 <script.py>
```

**Stop Writing pyc Files**

```console
$ PYTHONDONTWRITEBYTECODE=1 python3 <script.py>
```

**Turn Warnings into Errors in Child Processes**

```console
$ PYTHONWARNINGS=error python3 <script.py>
```

**Force UTF-8 Mode**

```console
$ PYTHONUTF8=1 python3 <script.py>
```

**Use a Custom CA Bundle**

```console
$ SSL_CERT_FILE=<ca-bundle.pem> python3 <script.py>
```

#### Standard Library Tools

**Pretty Print JSON from Stdin**

```console
$ echo '{"b":2,"a":1}' | python3 -m json.tool --sort-keys
```

**Validate a JSON File**

```console
$ python3 -m json.tool <file>.json > /dev/null
```

**Serve over HTTP on Localhost Only**

```console
$ python3 -m http.server 8000 --bind 127.0.0.1
```

**Create a Zip Archive**

```console
$ python3 -m zipfile -c <archive>.zip <dir>/
```

**Extract a Zip Archive**

```console
$ python3 -m zipfile -e <archive>.zip <dir>/
```

**List a tar Archive**

```console
$ python3 -m tarfile -l <archive>.tar.gz
```

**Extract a tar Archive**

```console
$ python3 -m tarfile -e <archive>.tar.gz <dir>/
```

**Time a Snippet**

```console
$ python3 -m timeit -s "import json" "json.dumps({'a': 1})"
```

**Generate a UUID**

```console
$ python3 -m uuid
```

**Generate a Secure Random Token**

```console
$ python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

**Print a Month's Calendar**

```console
$ python3 -m calendar 2026 12
```

**Convert a Unix Timestamp to UTC**

```console
$ python3 -c "import datetime; print(datetime.datetime.fromtimestamp(1700000000, datetime.UTC).isoformat())"
```

**Convert CSV to JSON**

```console
$ python3 -c "import csv, json, sys; print(json.dumps(list(csv.DictReader(sys.stdin)), indent=2))" < <file>.csv
```

**Percent-Encode a String for a URL**

```console
$ python3 -c "import urllib.parse, sys; print(urllib.parse.quote(sys.argv[1], safe=''))" '<text>'
```

**Open an SQLite Database**

```console
$ python3 -m sqlite3 <file>.db
```

#### Network Checks

**Check a TCP Port Accepts Connections**

```console
$ python3 -c "import socket; socket.create_connection(('<host>', <port>), timeout=3)"
```

**Request a URL and Print the Status**

```console
$ python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=5).status)"
```

**Resolve a Host Name**

```console
$ python3 -c "import socket; print(socket.gethostbyname('<host>'))"
```

**Print a Server's TLS Certificate**

```console
$ python3 -c "import ssl; print(ssl.get_server_certificate(('<host>', 443)))"
```

**Check Python's Default CA Paths**

```console
$ python3 -c "import ssl; print(ssl.get_default_verify_paths())"
```

#### Debugging and Profiling

**Debug a Script from Its First Line**

```console
$ python3 -m pdb <script.py>
```

**Stop in the Debugger on an Uncaught Exception**

```console
$ python3 -m pdb -c continue <script.py>
```

**Attach the Debugger to a Running Process**

```console
$ sudo python3 -m pdb -p <pid>
```

**Turn Off Every breakpoint Call**

```console
$ PYTHONBREAKPOINT=0 python3 <script.py>
```

**Print Tracebacks on a Hard Crash**

```console
$ python3 -X faulthandler <script.py>
```

**Show Where a Leaked File Was Opened**

```console
$ python3 -X dev -X tracemalloc=10 <script.py>
```

**Find Slow Imports**

```console
$ python3 -X importtime -c "import <module>"
```

**Profile a Script by Cumulative Time**

```console
$ python3 -m cProfile -s cumtime <script.py>
```

**Save a Profile to a File**

```console
$ python3 -m cProfile -o <file>.prof <script.py>
```

**List asyncio Tasks in a Running Process**

```console
$ python3 -m asyncio ps <pid>
```

**Check Syntax Without Running**

```console
$ python3 -m py_compile <script.py>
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

**Stop at the First Failing Test**

```console
$ uvx pytest -x
```

**Run Tests Matching a Name**

```console
$ uvx pytest -k <expression>
```

**Rerun Only the Last Failures**

```console
$ uvx pytest --lf
```

**Show the Slowest Tests**

```console
$ uvx pytest --durations=10
```

**Debug a Failing Test**

```console
$ uvx pytest --pdb
```

**Write a JUnit Report from pytest**

```console
$ uvx pytest --junit-xml=<dir>/junit.xml
```

**Measure Test Coverage**

```console
$ uv run --with coverage coverage run -m pytest
```

**Show Lines Tests Missed**

```console
$ uv run --with coverage coverage report -m
```

**Run unittest Tests Without pytest**

```console
$ python3 -m unittest discover -s tests -v
```

**Run Docstring Examples as Tests**

```console
$ python3 -m doctest -v <file>.py
```

**Type Check with mypy**

```console
$ uvx mypy --strict <file>
```

**Type Check with the Locked mypy**

```console
$ uv run mypy --strict <file>
```

**Lint with Ruff**

```console
$ uvx ruff check .
```

**Apply Ruff's Safe Fixes**

Warning: Edits files in place; commit first and review the diff.

```console
$ uvx ruff check --fix .
```

**Check Formatting Without Changing Files**

```console
$ uvx ruff format --check .
```

**Format Code with Ruff**

Warning: Rewrites files in place.

```console
$ uvx ruff format .
```

**Find Bare except Clauses with Ruff**

```console
$ uvx ruff check --select E722 .
```

**Find shell=True Calls with Ruff**

```console
$ uvx ruff check --select S602 .
```

**Find Suppressed Type Errors**

```console
$ grep -rnE "type: ignore|cast\(" --include='*.py' .
```

#### Packaging and Distribution

**Build a Wheel and Source Distribution**

```console
$ uv build
```

**List the Files in a Wheel**

```console
$ python3 -m zipfile -l <file>.whl
```

**Check Package Metadata Before Upload**

```console
$ uvx twine check dist/*
```

**Bundle a Package as One pyz File**

```console
$ python3 -m zipapp <dir> -m '<package>:main' -p '/usr/bin/env python3' -o <tool>.pyz
```

**Precompile Modules to Bytecode**

```console
$ python3 -m compileall -q <dir>/
```

#### Deploy a Service

**Build the Service Image**

```console
$ docker build -t <image>:<tag> .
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

**List Modules in the Build**

```console
$ go list -m all
```

**List Modules With Available Upgrades**

```console
$ go list -m -u all
```

**List Every Version of a Module**

```console
$ go list -m -versions <module>
```

**Explain Why a Module Is Needed**

```console
$ go mod why -m <module>
```

**Show Who Requires a Module**

```console
$ go mod graph | grep <module>
```

**Verify the Module Cache**

```console
$ go mod verify
```

**Show Needed Tidy Changes Without Writing**

```console
$ go mod tidy -diff
```

**Upgrade All Dependencies**

Warning: Rewrites go.mod and go.sum with newer minor and patch releases.

```console
$ go get -u ./...
```

**Take Only Patch Upgrades**

```console
$ go get -u=patch ./...
```

**Read Documentation in the Terminal**

```console
$ go doc net/http.Client
```

**Delete the Module Cache**

Warning: Deletes every downloaded module; the next build needs the module proxy.

```console
$ go clean -modcache
```

#### Format and Test

**List Unformatted Files**

```console
$ gofmt -l .
```

**Show a Formatting Diff**

```console
$ gofmt -d <file>
```

**Format Files in Place**

```console
$ gofmt -w .
```

**Format Every Package**

```console
$ go fmt ./...
```

**Run Every Test**

```console
$ go test ./...
```

**Hide Packages With No Tests**

```console
$ go test ./... 2>&1 | grep -v 'no test files'
```

**Run Tests Without the Cache**

```console
$ go test -count=1 ./...
```

**Run Race-Checked Tests Without the Cache**

```console
$ go test -race -count=1 ./...
```

**Run Matching Tests Verbosely**

```console
$ go test -run 'TestParse|TestValidate' -v ./internal/<package>
```

**Show Test Coverage**

```console
$ go test -cover ./...
```

**Write a Coverage Profile**

```console
$ go test -coverprofile=cover.out ./...
```

**Show Coverage per Function**

```console
$ go tool cover -func=cover.out
```

**Profile One Test**

```console
$ go test -run '^TestSlowPath$' -count=5 -cpuprofile cpu.out ./internal/<package>
```

**Expire Cached Test Results**

```console
$ go clean -testcache
```

#### Build and Cross-Compile

**Compile Every Package**

```console
$ go build ./...
```

**Build the Current Package**

```console
$ go build -o bin/<name> .
```

**Run the Current Package**

```console
$ go run . --help
```

**Run a Command Package**

```console
$ go run ./cmd/<name>
```

**Stamp a Version at Build Time**

```console
$ go build -ldflags "-X main.version=v0.1.0" -o bin/trackd ./cmd/trackd
```

**List Supported Targets**

```console
$ go tool dist list
```

**Build a Windows Binary**

```console
$ CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -o bin/<name>.exe ./cmd/<name>
```

**Vet Code as Built for Linux**

```console
$ GOOS=linux CGO_ENABLED=0 go vet ./...
```

**List Packages a Target Build Pulls In**

```console
$ GOOS=windows CGO_ENABLED=0 go list -deps -f '{{.ImportPath}}' ./cmd/<name>
```

**Show a Binary's Build Information**

```console
$ go version -m ./bin/trackd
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

**Scan Once Without Changing go.mod**

```console
$ go run golang.org/x/vuln/cmd/govulncheck@latest ./...
```

**Scan a Built Binary**

```console
$ go tool govulncheck -mode=binary ./bin/<name>
```

**Lint With golangci-lint**

```console
$ golangci-lint run ./...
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

**Show the Active Toolchain**

```console
$ rustup show
```

**Install an Exact Toolchain**

```console
$ rustup toolchain install 1.100.1
```

**Run Cargo With a Specific Toolchain**

```console
$ cargo +1.100.1 build --locked
```

**Add Clippy and Rustfmt**

```console
$ rustup component add clippy rustfmt
```

**Add a Cross-Compile Target**

```console
$ rustup target add aarch64-unknown-linux-gnu
```

**List Installed Targets**

```console
$ rustup target list --installed
```

**Build for Another Target**

```console
$ cargo build --release --target aarch64-unknown-linux-gnu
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

**Check Formatting Across the Workspace**

```console
$ cargo fmt --all -- --check
```

**Lint the Workspace as CI Does**

```console
$ cargo clippy --workspace --all-targets --locked -- -D warnings
```

**Build the Workspace**

```console
$ cargo build --workspace --locked
```

**Show Build Times per Crate**

```console
$ cargo build --release --timings
```

**Show What Depends on a Crate**

```console
$ cargo tree -i <crate>
```

**Show Direct Dependents Only**

```console
$ cargo tree -i <crate> --depth 1
```

**Show Dependents on Every Platform**

```console
$ cargo tree --locked --target all -i <crate>
```

**Show Which Features Are On**

```console
$ cargo tree --locked --target all -e features -i <crate>
```

**List Duplicate Crates**

```console
$ cargo tree -d
```

#### Focused Test Runs

**Test the Workspace as CI Does**

```console
$ cargo test --workspace --locked
```

**Test One Package**

```console
$ cargo test --locked -p <package>
```

**Run Tests Matching a Name**

```console
$ cargo test --locked -p <package> <filter>
```

**Run One Integration Test File**

```console
$ cargo test --locked -p <package> --test <name>
```

**Run Library Unit Tests Only**

```console
$ cargo test --locked -p <package> --lib
```

**Skip a Test**

```console
$ cargo test --locked -- --skip <test-name>
```

**Show Test Output**

```console
$ cargo test --locked -p <package> <test-name> -- --nocapture
```

**Print One Character per Test**

```console
$ cargo test --locked -q
```

**Test in a Separate Target Directory**

```console
$ CARGO_TARGET_DIR=/tmp/<project>-target cargo test --locked
```

#### Audit Dependencies

**Install cargo-audit**

```console
$ cargo install cargo-audit --locked
```

**Check for Advisories**

```console
$ cargo audit
```

**Check Another Lock File**

```console
$ cargo audit -f <path>/Cargo.lock
```

**Report Advisories as JSON**

```console
$ cargo audit --json
```

**Accept One Advisory**

```console
$ cargo audit --ignore <advisory-id>
```

**Update One Crate**

```console
$ cargo update <crate>
```

**Pin One Crate to a Version**

```console
$ cargo update <crate> --precise <version>
```

**Install cargo-deny**

```console
$ cargo install cargo-deny --locked
```

**Write a Starting deny.toml**

```console
$ cargo deny init
```

**Run All cargo-deny Checks**

```console
$ cargo deny check
```

**Check Licenses and Advisories**

```console
$ cargo deny check licenses advisories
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

**Check That a Module Loads**

```console
$ perl -MJSON::PP -e 1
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

**Split on a Comma Like Awk -F**

```console
$ perl -F, -lane 'print "$F[0] -> $F[4]"' tracks.csv
```

**Count Lines by a Field Value**

```console
$ perl -lane '$c{$F[1]}++; END { print "$_ $c{$_}" for sort keys %c }' app.log
```

**Join Indented Continuation Lines**

```console
$ perl -0777 -pe 's/\n\s+/ /g' app.log
```

#### Target Lines and Ranges

**Print Matching Lines with Line Numbers**

```console
$ perl -ne 'print "$.: $_" if /TODO/' app.conf
```

**Edit Only One Line by Number**

```console
$ perl -i.bak -pe 's/^port=.*/port=8443/ if $. == 12' app.conf
```

**Delete One Line by Number**

Warning: Removes line 12 from the file; check the number first.

```console
$ perl -i.bak -ne 'print unless $. == 12' app.conf
```

**Print Every Block Between Two Markers**

```console
$ perl -ne 'print if /^-----BEGIN CERTIFICATE-----/ .. /^-----END CERTIFICATE-----/' bundle.pem
```

#### Edit Config Files

**Print Only the Live Lines of a Config**

```console
$ perl -ne 'print unless /^\s*(#|$)/' sshd_config
```

**Insert a Line Before a Section Header**

```console
$ perl -i.bak -pe 'print "# managed by ops\n" if /^\[server\]/' app.ini
```

**Insert a Line After a Section Header**

```console
$ perl -i.bak -pe '$_ .= "timeout=30\n" if /^\[server\]/' app.ini
```

**Set a Directive Whether Commented or Not**

```console
$ sudo perl -i.bak -pe 's/^#?\s*(PermitRootLogin)\s.*/$1 no/' /etc/ssh/sshd_config
```

**Change a YAML Value and Keep Its Indent**

```console
$ perl -i.bak -pe 's/^(\s*replicas:\s*)\d+/${1}3/' deployment.yaml
```

**Remove Trailing Whitespace**

```console
$ perl -i.bak -pe 's/[ \t]+$//' notes.md
```

#### Edit Across Lines

**Delete a Multi-Line Block**

Warning: Deletes the whole matched block from the file.

```console
$ perl -0777 -i.bak -pe 's/^variable "old_name" \{\n.*?^\}\n\n?//ms' variables.tf
```

**Comment Out a Multi-Line Block**

```console
$ perl -0777 -i.bak -pe 's/^(variable "old_name" \{\n.*?^\}\n)/$1 =~ s{^}{# }gmr/mse' variables.tf
```

#### Edit Many Files at Once

**Replace Text in Every File That Contains It**

```console
$ grep -rl --null 'old\.example\.test' . | xargs -0 perl -pi.bak -e 's/old\.example\.test/new.example.test/g'
```

**Replace Text in Files Found by ripgrep**

```console
$ rg -l -0 'old\.example\.test' | xargs -0 perl -pi.bak -e 's/old\.example\.test/new.example.test/g'
```

**Replace Text in Files Selected by Name**

```console
$ find . -name '*.conf' -type f -exec perl -pi.bak -e 's/old\.example\.test/new.example.test/g' {} +
```

**Count the Replacements an Edit Made**

```console
$ perl -i.bak -pe '$n += s/old\.example\.test/new.example.test/g; END { print STDERR "$n replacements\n" }' *.conf
```

**Remove the Backup Files**

Warning: Deletes every .bak file under the current directory, including older backups.

```console
$ find . -name '*.bak' -type f -delete
```

#### Count, Deduplicate and Extract

**Remove Repeated Lines and Keep the Order**

```console
$ perl -ne 'print unless $seen{$_}++' hosts.txt
```

**Print Every Match on Each Line**

```console
$ perl -lne 'print $1 while /href="([^"]+)"/g' page.html
```

**Print Named Captures in a New Order**

```console
$ perl -nE 'say "$+{user} $+{ip}" if /user=(?<user>\S+) from (?<ip>[\d.]+)/' auth.log
```

**Filter Records by a Numeric Field**

```console
$ perl -F: -lane 'print $F[0] if $F[2] >= 1000' /etc/passwd
```

**Print Paragraphs That Match**

```console
$ perl -00 -ne 'print if /ERROR/' app.log
```

#### Find Hidden Characters

**List Lines with En or Em Dashes**

```console
$ perl -CSD -ne 'print "$ARGV:$.: $_" if /[\x{2013}\x{2014}]/; close ARGV if eof' *.md
```

**List Lines with Non-ASCII Characters**

```console
$ perl -ne 'print "$ARGV:$.: $_" if /[^\x00-\x7F]/; close ARGV if eof' *.md
```

**Fail When a File Holds a Dash**

```console
$ perl -CSD -ne 'exit 1 if /[\x{2013}\x{2014}]/' *.md
```

**List Files That Start with a Byte-Order Mark**

```console
$ perl -ne 'print "$ARGV\n" if $. == 1 && /^\xEF\xBB\xBF/; close ARGV if eof' *.yaml
```

**Remove a Byte-Order Mark**

```console
$ perl -i.bak -pe 's/^\xEF\xBB\xBF// if $. == 1' config.yaml
```

**Redact IPv4 Addresses**

```console
$ perl -pe 's/\b(?:\d{1,3}\.){3}\d{1,3}\b/<ip>/g' app.log
```

**Restart Line Numbers for Each File**

```console
$ perl -ne 'print "$ARGV:$.: $_" if /TODO/; close ARGV if eof' *.conf
```

#### Portable Helpers for Linux and macOS

**Sleep for a Fraction of a Second**

```console
$ perl -e 'select(undef, undef, undef, 0.25)'
```

**Run a Command with a Time Limit**

```console
$ perl -e 'alarm shift; exec @ARGV' 5 nc -z 192.0.2.10 22
```

**Print the Current Epoch Time**

```console
$ perl -le 'print time'
```

**Convert an Epoch Time to ISO 8601**

```console
$ perl -MPOSIX -le 'print strftime("%Y-%m-%dT%H:%M:%SZ", gmtime(1700000000))'
```

**Read a JSON Field Without jq**

```console
$ perl -MJSON::PP -0777 -ne 'print decode_json($_)->{name}, "\n"' service.json
```

**Replace Spaces in File Names**

```console
$ perl -e 'for (@ARGV) { (my $n = $_) =~ s/ /_/g; next if $n eq $_; if (-e $n) { warn "skip $_: $n exists\n"; next } rename $_, $n or warn "$_: $!\n" }' *
```

#### Fix Common Failures

**Show a Script's First Line Byte by Byte**

```console
$ head -1 script.pl | od -c
```

**Strip Windows Line Endings**

Warning: Edits the file in place with no backup.

```console
$ perl -pi -e 's/\r$//' script.pl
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

**Match a Repeat Count in BRE**

```console
$ echo caaat | grep -o 'a\{2\}'
```

**Match a Repeat Count in ERE**

```console
$ echo caaat | grep -oE 'a{2}'
```

**Extract Links from a Page**

```console
$ grep -oE 'https?://[^"<>[:space:]]+' page.html | sort -u
```

**Match Any Pattern from a File**

```console
$ grep -E -f patterns.txt app.log
```

**Print Lines That Are Not Comments or Blank**

```console
$ grep -vE '^[[:space:]]*(#|$)' app.conf
```

**Drop Health Checks with a Second grep**

```console
$ grep 'status=' app.log | grep -v 'path=/health'
```

**Count Matching Fields with awk**

```console
$ awk '$2 ~ /^(WARN|ERROR)$/ { n++ } END { print n }' app.log
```

**Extract a Value with awk match**

```console
$ awk '{ if (match($0, /ms=[0-9]+/)) print substr($0, RSTART + 3, RLENGTH - 3) }' app.log
```

**Split Fields on a Regex in awk**

```console
$ echo 'a=1,b=2' | awk -F '[=,]' '{ print $2, $4 }'
```

**Match Case-Insensitively in awk**

```console
$ echo 'ERROR: disk full' | awk 'tolower($0) ~ /error/'
```

**Print One INI Section**

```console
$ awk '/^\[server\]/ { f = 1; next } /^\[/ { f = 0 } f' app.ini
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

**Redact Secrets in a Log Line**

```console
$ echo 'GET /login?user=bob&token=abc123 password=hunter2 ok' | sed -E 's/(password|token)=[^&[:space:]]+/\1=REDACTED/g'
```

**Replace IPv4 Addresses**

```console
$ sed -E 's/([0-9]{1,3}\.){3}[0-9]{1,3}/<ip>/g' app.log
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

**Preview a Replacement with Ripgrep**

```console
$ rg -N -o 'id=(\w+)' -r '$1' app.log
```

**Exclude Lines with a Negative Lookahead**

```console
$ rg -N -P '^(?!.*path=/health).*status=' app.log
```

**Match Across Two Lines**

```console
$ rg -N -U 'status=429.*\n.*ERROR' app.log
```

**Search Only YAML Files**

```console
$ rg -t yaml 'image:'
```

**Search Only Files Matching a Glob**

```console
$ rg -g '*.tf' 'source\s*='
```

**Skip a Directory**

```console
$ rg -g '!vendor/' 'image:'
```

**Search Ignored and Hidden Files Too**

```console
$ rg -uu 'image:'
```

**List Files That Match**

```console
$ rg -l 'deprecated'
```

**Count Matching Lines per File**

```console
$ rg -c 'ERROR'
```

**Show Context Around Whole-Word Matches**

```console
$ rg -w -C 1 'ERROR' app.log
```

**Show Why Ripgrep Skipped Files**

```console
$ rg --debug 'pattern' . 2>&1 | grep 'ignoring'
```

**Test a String Against a Pattern**

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | test("^web-"; "i")'
```

**Capture Named Groups in jq**

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | capture("^(?<role>[a-z]+)-(?<n>\\d+)")'
```

#### Find Invisible Characters

**Find En and Em Dashes**

```console
$ rg -n '[\x{2013}\x{2014}]' docs/
```

**Find Non-Breaking Spaces**

```console
$ rg -n '\x{00A0}' docs/
```

**Find Any Non-ASCII Character**

```console
$ rg -n '[^\x00-\x7F]' docs/
```

**Fail When a File Holds a Dash**

```console
$ ! rg -q '[\x{2013}\x{2014}]' docs/
```

#### Test Patterns in Bash and Python

**Capture Groups in a Bash Test**

```console
$ v=v1.24.3; re='^v([0-9]+)\.([0-9]+)\.([0-9]+)$'; [[ $v =~ $re ]] && echo "minor=${BASH_REMATCH[2]}"
```

**Time a Pattern on Growing Input**

```console
$ python3 -c "import re, timeit; [print(n, round(timeit.timeit(lambda: re.search(r'(a+)+\$', 'a' * n + '!'), number=1), 4)) for n in (16, 18, 20, 22)]"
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

#### Shape Results for People and Scripts

**Print One Readable Line per Record**

```console
$ jq -r '.[] | "\(.name): \(.id)"' repos.json
```

**Count Records That Match**

```console
$ jq '[.[] | select(.state == "open")] | length' repos.json
```

**Write CSV Rows**

```console
$ jq -r '.[] | [.name, .id, .state] | @csv' repos.json
```

**Join Values into One Line**

```console
$ jq -r '[.[].name] | join(",")' repos.json
```

**Join Mixed Values and Keep Nulls Visible**

```console
$ jq -r '.[] | [.id, .state, .name] | map(tostring) | join(" ")' repos.json
```

**Select by a String Prefix**

```console
$ jq -r '.[] | select(.name | startswith("web-")) | .name' repos.json
```

**Count Records per Value**

```console
$ jq -c 'group_by(.owner) | map({owner: .[0].owner, count: length})' repos.json
```

**Find the Largest Record**

```console
$ jq -c 'max_by(.size) | {name, size}' repos.json
```

**Sum a Field**

```console
$ jq '[.[].size] | add' repos.json
```

**List Distinct Values**

```console
$ jq -c '[.[].owner] | unique' repos.json
```

**Build a Lookup Object from an Array**

```console
$ jq -c 'map({(.name): .id}) | add' repos.json
```

**Keep Records Newer Than 14 Days**

```console
$ jq -r '.[] | select(.created_at | fromdateiso8601 > (now - 14 * 86400)) | .name' repos.json
```

**Keep Keys with a Prefix**

```console
$ echo '{"APP_PORT":"80","HOME":"/root","APP_ENV":"prod"}' | jq -c 'with_entries(select(.key | startswith("APP_")))'
```

**Remove a Prefix from a String**

```console
$ echo '{"ref":"refs/heads/main"}' | jq -r '.ref | ltrimstr("refs/heads/")'
```

**Print Every Path as Dotted Text**

```console
$ echo '{"a":{"b":[{"c":1},{"d":"x"}]}}' | jq -r 'paths(scalars) | map(tostring) | join(".")'
```

**Turn Lines of Text into a JSON Array**

```console
$ printf 'web-1\nweb-2\n' | jq -R -n -c '[inputs]'
```

#### Build, Change and Merge JSON

**Build a Request Body from Shell Values**

```console
$ jq -n -c --arg name 'web "blue"' --argjson port 8080 '{name: $name, port: $port}'
```

**Put a File's Text into a Field**

```console
$ jq -n --rawfile body notes.md '{title: "Release notes", body: $body}'
```

**Update Matching Array Elements**

```console
$ jq '.items |= map(if .name == "web" then .replicas = 3 else . end)' config.json
```

**Strip Server-Managed Fields**

```console
$ kubectl get deployment <name> -n <ns> -o json | jq 'del(.metadata.managedFields, .metadata.uid, .status)'
```

**Delete a Key at Every Depth**

```console
$ echo '{"id":1,"a":{"id":2,"b":[{"id":3,"k":"v"}]}}' | jq -c 'del(.. | .id?)'
```

**Add or Replace Top-Level Keys**

```console
$ jq '. + {"enabled": true}' settings.json
```

**Deep-Merge Two Files**

```console
$ jq -s '.[0] * .[1]' base.json override.json
```

**Back Up a File Before Editing**

```console
$ cp settings.json settings.json.bak
```

**Edit a JSON File Safely**

Warning: Replaces settings.json with the edited copy.

```console
$ jq '.log_level = "debug"' settings.json > settings.json.tmp && mv settings.json.tmp settings.json
```

**Compare JSON While Ignoring a Field**

```console
$ diff <(jq -S 'del(.updated)' old.json) <(jq -S 'del(.updated)' new.json)
```

**Decode a Base64 Field**

```console
$ jq -r '.content | gsub("\n"; "") | @base64d' file-response.json
```

**Fail When a List Is Empty**

```console
$ jq -e '.items | length > 0' response.json > /dev/null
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

#### More Everyday `yq` Edits

**Remove a List Element by Name**

```console
$ yq -i '.spec.template.spec.containers |= map(select(.name != "debug"))' deployment.yaml
```

**Remove One Environment Variable**

```console
$ yq -i '(.spec.template.spec.containers[] | select(.name == "app") | .env) |= map(select(.name != "DEBUG"))' deployment.yaml
```

**Set a Key That Holds Dots and Slashes**

```console
$ yq -i '.metadata.annotations["example.com/owner"] = "team-a"' deployment.yaml
```

**Find Every Image at Any Depth**

```console
$ yq '.. | select(has("image")) | .image' deployment.yaml
```

**Create a YAML File from Nothing**

```console
$ yq -n '.server.port = 8080 | .server.host = "0.0.0.0"' > server.yaml
```

**Rewrite Flow Style as Block YAML**

```console
$ yq -P '.' flow.yaml
```

**Sort Keys at Every Depth**

```console
$ yq -P 'sort_keys(..)' values.yaml
```

**Print YAML Without Comments**

```console
$ yq '... comments=""' values.yaml
```

**Expand Anchors and Aliases**

```console
$ yq 'explode(.)' ci.yaml
```

**Load a File into a ConfigMap Key**

```console
$ yq -i '.data["app.conf"] = load_str("app.conf")' configmap.yaml
```

**Print YAML Rows as TSV**

```console
$ yq -r '.[] | [.name, .port] | @tsv' services.yaml
```

**Read Markdown Front Matter**

```console
$ yq --front-matter=extract '.title' page.md
```

**Edit Markdown Front Matter**

```console
$ yq -i --front-matter=process '.draft = false' page.md
```

**Fail When a YAML Condition Is False**

```console
$ yq -e '.spec.replicas >= 2' deployment.yaml
```

#### Multi-Document Manifests

**List Document Kinds in a Manifest**

```console
$ yq '[document_index, .kind] | @tsv' manifests.yaml
```

**Print Only One Kind**

```console
$ yq 'select(.kind == "Deployment")' manifests.yaml
```

**List Images in Every Deployment**

```console
$ yq 'select(.kind == "Deployment") | .spec.template.spec.containers[].image' manifests.yaml
```

**Split a Manifest into One File per Object**

Warning: Overwrites files with the same names in the current directory.

```console
$ yq -s '.kind + "-" + .metadata.name' manifests.yaml
```

**Deep-Merge a Base and an Overlay**

```console
$ yq eval-all '. as $item ireduce ({}; . * $item)' base.yaml overlay.yaml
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

**Check Whether a Unit Is Running**

```console
$ systemctl is-active <unit>
```

**Check Whether a Unit Starts at Boot**

```console
$ systemctl is-enabled <unit>
```

**List Units That Start at Boot**

```console
$ systemctl list-unit-files --state=enabled
```

**Show a Unit's Restart Count and Last Result**

```console
$ systemctl show <unit> -p ActiveState -p SubState -p Result -p NRestarts
```

**Show What a Unit Pulls In**

```console
$ systemctl list-dependencies <unit>
```

**List Local Overrides of Packaged Configuration**

```console
$ systemd-delta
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

**Disable and Stop a Unit**

```console
$ sudo systemctl disable --now <unit>
```

**Mask a Unit So Nothing Can Start It**

```console
$ sudo systemctl mask <unit>
```

**Unmask a Unit**

```console
$ sudo systemctl unmask <unit>
```

**Return a Unit to Its Packaged Definition**

Warning: Deletes your drop-ins and overrides for the unit and unmasks it.

```console
$ sudo systemctl revert <unit>
```

**Clear a Unit's Failure and Start Limit**

```console
$ sudo systemctl reset-failed <unit>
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

**Read a Unit's Log After a Failed Start**

```console
$ journalctl -xeu <unit>
```

**Read Several Units Together**

```console
$ journalctl -u <unit> -u <other-unit> --since "-1h"
```

**Print Log Messages Only, for Scripts**

```console
$ journalctl -u <unit> -o cat --no-pager
```

**Read the Previous Boot**

```console
$ journalctl -b -1
```

**Read the Previous Boot's Kernel Warnings**

```console
$ journalctl -b -1 -k -p warning
```

**List the Boots the Journal Holds**

```console
$ journalctl --list-boots
```

**Show Journal Disk Usage**

```console
$ journalctl --disk-usage
```

**Shrink the Journal to a Size Cap**

Warning: Permanently deletes the oldest log entries.

```console
$ sudo journalctl --rotate --vacuum-size=500M
```

#### Timers and Transient Jobs

**List Timers and Their Next Run**

```console
$ systemctl list-timers --all
```

**Test a Calendar Expression**

```console
$ systemd-analyze calendar "Mon *-*-* 02:00:00"
```

**Run a Job With a Time Limit**

```console
$ sudo systemd-run --unit=<name> -p RuntimeMaxSec=12h <command>
```

**Arm an Automatic Rollback Timer**

```console
$ sudo systemd-run --on-active=5min --unit=rollback /usr/local/sbin/rollback.sh
```

**Check the Rollback Timer**

```console
$ systemctl list-timers rollback.timer
```

**Cancel the Rollback**

```console
$ sudo systemctl stop rollback.timer
```

#### Remove a Service Completely

**List Unit Files Matching a Name**

```console
$ systemctl list-unit-files '<pattern>*'
```

**Find the Package That Owns a Unit File**

```console
$ dpkg -S /usr/lib/systemd/system/<unit>
```

**Find the Package That Owns a Unit File on RHEL**

```console
$ rpm -qf /usr/lib/systemd/system/<unit>
```

**Remove a Package and Its Configuration**

Warning: Deletes the package's configuration files as well as the package.

```console
$ sudo apt purge <package>
```

**Delete a Hand-Installed Unit File**

Warning: Deletes the unit file; confirm it belongs to the product you are removing.

```console
$ sudo rm /etc/systemd/system/<unit>
```

**Clear Every Failed Unit Record**

```console
$ sudo systemctl reset-failed
```

**Confirm No Matching Units Remain**

```console
$ systemctl list-units --all '<pattern>*'
```

**List Removed Packages That Left Configuration**

```console
$ dpkg -l | grep '^rc'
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

#### Disks and Filesystems

**Show Filesystems, Labels and UUIDs**

```console
$ lsblk -f
```

**Print a Filesystem's UUID**

```console
$ sudo blkid -s UUID -o value /dev/<partition>
```

**List Signatures on a Disk**

```console
$ sudo wipefs /dev/<device>
```

**Erase Old Signatures From a Disk**

Warning: Destroys the partition table and filesystem signatures on the device.

```console
$ sudo wipefs -a /dev/<device>
```

**Create a GPT Partition Filling a Disk**

Warning: Replaces the partition table and everything on the device.

```console
$ sudo parted -s /dev/<device> mklabel gpt mkpart data ext4 0% 100%
```

**Format a Partition as ext4**

Warning: Destroys any data on the partition.

```console
$ sudo mkfs.ext4 -L data /dev/<partition>
```

**Check fstab Before Rebooting**

```console
$ sudo findmnt --verify
```

**Mount a Filesystem From fstab**

```console
$ sudo mount /var/lib/data
```

**Show One Mount's Source and Options**

```console
$ findmnt /var/lib/data
```

**Preview Growing a Partition**

```console
$ sudo growpart -N /dev/<device> <partition-number>
```

**Grow a Partition Into Free Space**

```console
$ sudo growpart /dev/<device> <partition-number>
```

**Grow an ext4 Filesystem**

```console
$ sudo resize2fs /dev/<partition>
```

**Grow an XFS Filesystem**

```console
$ sudo xfs_growfs /
```

**Grow an LVM Physical Volume**

```console
$ sudo pvresize /dev/<partition>
```

**Grow a Logical Volume and Its Filesystem**

```console
$ sudo lvextend -r -l +100%FREE /dev/<volume-group>/<logical-volume>
```

**Find Processes Holding Deleted Files**

```console
$ sudo lsof +L1
```

#### Kernel Modules and Parameters

**Check Whether a Module Is Loaded**

```console
$ lsmod | grep br_netfilter
```

**Show a Module's Details**

```console
$ modinfo br_netfilter
```

**Load a Kernel Module**

```console
$ sudo modprobe br_netfilter
```

**Read a Kernel Parameter**

```console
$ sysctl net.ipv4.ip_forward
```

**Set a Kernel Parameter Until Reboot**

```console
$ sudo sysctl -w net.ipv4.ip_forward=1
```

**Apply Every sysctl File**

```console
$ sudo sysctl --system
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

#### Users and Machine Identity

**Create a User With a Home Directory**

```console
$ sudo useradd -m -s /bin/bash <user>
```

**Set a User's Password**

```console
$ sudo passwd <user>
```

**Add a User to a Group**

```console
$ sudo usermod -aG <group> <user>
```

**Check Every sudoers File**

```console
$ sudo visudo -c
```

**Show Hostname and Machine ID**

```console
$ hostnamectl
```

**Set the Hostname**

```console
$ sudo hostnamectl set-hostname <new-hostname>
```

**Print the Machine ID**

```console
$ cat /etc/machine-id
```

**Delete a Cloned Machine ID**

Warning: The machine then looks like a different system to anything keyed on the old ID.

```console
$ sudo rm /etc/machine-id
```

**Generate a New Machine ID**

```console
$ sudo systemd-machine-id-setup
```

#### First Boot and Time

**Check cloud-init Status**

```console
$ cloud-init status --long
```

**Wait for cloud-init to Finish**

```console
$ cloud-init status --wait
```

**Read cloud-init Command Output**

```console
$ sudo tail -n 50 /var/log/cloud-init-output.log
```

**Validate the Received User Data**

```console
$ sudo cloud-init schema --system --annotate
```

**Validate a User Data File**

```console
$ cloud-init schema --config-file user-data
```

**Show Slow First-Boot Stages**

```console
$ sudo cloud-init analyze blame
```

**Rerun First Boot From Scratch**

Warning: Reboots and reapplies user data, which can recreate users and replace SSH host keys.

```console
$ sudo cloud-init clean --logs --reboot
```

**Check Whether the Clock Is Synchronized**

```console
$ timedatectl show -p NTPSynchronized --value
```

**Set the Time Zone**

```console
$ sudo timedatectl set-timezone Etc/UTC
```

**List Chrony Time Sources**

```console
$ chronyc sources -v
```

**Show chrony Tracking**

```console
$ chronyc tracking
```

**Step a Skewed Clock**

Warning: Moves the clock at once, which can disturb databases and running jobs.

```console
$ sudo chronyc makestep
```

#### Package Repair and Holds

**List Pending Upgrades**

```console
$ apt list --upgradable
```

**Show Candidate Versions and Pins**

```console
$ apt-cache policy <package>
```

**Hold a Package at Its Version**

```console
$ sudo apt-mark hold <package>
```

**List Held Packages**

```console
$ apt-mark showhold
```

**Release a Held Package**

```console
$ sudo apt-mark unhold <package>
```

**Lock a Package Version on RHEL**

```console
$ sudo dnf versionlock add <package>
```

**Show a Package's Install State**

```console
$ dpkg -l <package>
```

**Reinstall a Package**

```console
$ sudo apt install --reinstall <package>
```

**Find Who Holds the dpkg Lock**

```console
$ sudo lsof /var/lib/dpkg/lock-frontend
```

**Finish Interrupted Package Installs**

```console
$ sudo dpkg --configure -a
```

**Fix Broken Package Dependencies**

```console
$ sudo apt --fix-broken install
```

**Install Without Interactive Prompts**

```console
$ sudo DEBIAN_FRONTEND=noninteractive apt-get install -y <package>
```

**Find Which Package Owns a File**

```console
$ dpkg -S /usr/sbin/sshd
```

**Clear dnf Cached Metadata**

```console
$ sudo dnf clean all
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

**Write a Root-Owned Config File from a Heredoc**

Warning: Replaces the file if it already exists.

```console
$ sudo tee /etc/systemd/journald.conf.d/50-size.conf > /dev/null <<'EOF'
```

**Print a Value Exactly**

```console
$ printf '%s\n' "$value"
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

**Show the First Bytes of a File**

```console
$ head -c 300 response.json
```

**Skip a Header Line**

```console
$ tail -n +2 data.csv
```

**Print a File's Size in Bytes**

```console
$ wc -c < image.img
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

**Find Files Outside a Directory**

```console
$ find . -type f -name '*.yaml' -not -path '*/.git/*'
```

**Find Files Changed in the Last Hour**

```console
$ find /etc -type f -mmin -60
```

**Find Files Changed After a Date**

```console
$ find . -type f -newermt '2026-12-01 09:00'
```

**Find Files Newer Than a Reference File**

```console
$ find /usr/local -type f -newer /tmp/before-install
```

**Find Empty Files and Directories**

```console
$ find . -empty
```

**List Only a Directory's Direct Children**

```console
$ find /srv/releases -mindepth 1 -maxdepth 1
```

**List Recently Changed Files Newest First**

```console
$ find . -type f -mmin -1440 -print0 | xargs -0 ls -lt | head
```

**Run a Shell Snippet on Batches of Files**

```console
$ find . -type f -name '*.conf' -exec sh -c 'for f do printf "%s: %s lines\n" "$f" "$(wc -l < "$f")"; done' sh {} +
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

**Print Only the Live Lines of a Config**

```console
$ grep -vE '^[[:space:]]*(#|$)' /etc/ssh/sshd_config
```

**List Files That Lack a Pattern**

```console
$ grep -L 'set -euo pipefail' *.sh
```

**Stop at the First Match**

```console
$ grep -m 1 'ERROR' app.log
```

**Search for Many Fixed Strings from a File**

```console
$ grep -F -f blocklist.txt access.log
```

**Count Every Occurrence**

```console
$ grep -o 'ERROR' app.log | wc -l
```

**Tally Matches Across Files**

```console
$ grep -rhoE 'timeout-minutes: [0-9]+' .github/workflows | sort | uniq -c | sort -rn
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

**Print One Line by Number**

```console
$ sed -n '42p' app.conf
```

**Print the Last Line**

```console
$ sed -n '$p' app.log
```

**Delete a Line in Place**

Warning: Removes line 3 from the file; the original stays in hosts.bak.

```console
$ sed -i.bak '3d' hosts
```

**Remove Trailing Whitespace**

```console
$ sed -E 's/[[:space:]]+$//' notes.txt
```

**Change the Interpreter Line**

```console
$ sed -i.bak '1s|^#!/usr/bin/python$|#!/usr/bin/env python3|' tool.py
```

**Redact Values in a KEY=value File**

```console
$ sed 's/=.*/=<redacted>/' app.env
```

**Append a Line After a Match with GNU sed**

```console
$ sed '/^\[server\]/a timeout=30' app.ini
```

**Edit Every File That Contains a String**

```console
$ grep -rl --null 'old\.example\.test' . | xargs -0 sed -i.bak 's/old\.example\.test/new.example.test/g'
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

**Sort Version Strings**

```console
$ sort -V versions.txt
```

**Diff the Sorted Output of Two Commands**

```console
$ diff <(sort file1.txt) <(sort file2.txt)
```

#### Comparing Files and Directories

**Show Differences in Unified Format**

```console
$ diff -u app.conf.bak app.conf
```

**Save Differences as a Patch**

```console
$ diff -u app.conf.orig app.conf > app.conf.patch
```

**Apply a Patch**

Warning: Changes app.conf in place; try --dry-run first.

```console
$ patch app.conf < app.conf.patch
```

**List Which Files Differ Between Trees**

```console
$ diff -rq release-1.4/ release-1.5/
```

**Show Every Difference Between Trees**

```console
$ diff -r release-1.4/ release-1.5/
```

**Check Two Files Are Identical**

```console
$ cmp -s image-a.img image-b.img && echo same
```

**Print Lines Only in the First List**

```console
$ comm -23 <(sort inventory.txt) <(sort monitored.txt)
```

**Print Lines Only in the Second List**

```console
$ comm -13 <(sort inventory.txt) <(sort monitored.txt)
```

**Print Lines in Both Lists**

```console
$ comm -12 <(sort inventory.txt) <(sort monitored.txt)
```

#### Archives with tar

**Create a Compressed Archive**

```console
$ tar -czf app-backup.tar.gz app/
```

**Create an Archive Without Some Files**

```console
$ tar -czf app-backup.tar.gz --exclude='*.log' app/
```

**List an Archive's Contents**

```console
$ tar -tzf app-backup.tar.gz
```

**Extract into a Chosen Directory**

Warning: Replaces files with the same names in the target directory.

```console
$ tar -xzf app-backup.tar.gz -C /srv/restore
```

**Extract One File**

```console
$ tar -xzf app-backup.tar.gz app/conf/app.conf
```

**Print One File from an Archive**

```console
$ tar -xzf app-backup.tar.gz -O app/conf/app.conf
```

**Extract Without the Top Directory**

```console
$ tar -xzf tool-1.2.3-linux-amd64.tar.gz --strip-components=1 -C /opt/tool
```

**Create an xz Archive**

```console
$ tar -cJf app-backup.tar.xz app/
```

**Create a zstd Archive**

```console
$ tar --zstd -cf app-backup.tar.zst app/
```

**Archive the Files find Selects**

```console
$ find /etc -name '*.conf' -print0 | tar --null -T - -czf conf-backup.tar.gz
```

**Copy a Directory Tree over SSH**

```console
$ tar -C /srv/app -cf - . | ssh <user>@<host> 'tar -C /srv/app -xf -'
```

**Decompress a zstd Image**

```console
$ zstd -d image.img.zst
```

**Decompress an xz Image and Keep It**

```console
$ xz -dk image.img.xz
```

**Test a gzip Archive**

```console
$ gzip -t app-backup.tar.gz
```

**Create a Clean Archive on macOS**

```console
$ COPYFILE_DISABLE=1 tar --no-xattrs -czf app-backup.tar.gz app/
```

#### Checksums and base64

**Print a SHA-256 Checksum on Linux**

```console
$ sha256sum ubuntu.iso
```

**Print a SHA-256 Checksum on macOS**

```console
$ shasum -a 256 ubuntu.iso
```

**Record Checksums for Many Files**

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

**Verify a Checksum List**

```console
$ sha256sum -c SHA256SUMS
```

**Verify a Checksum List on macOS**

```console
$ shasum -a 256 -c SHA256SUMS
```

**Verify Only the Files You Have**

```console
$ sha256sum -c --ignore-missing SHA256SUMS
```

**Verify One File Against a Published Checksum**

```console
$ echo '<sha256>  tool-1.2.3-linux-amd64.tar.gz' | sha256sum -c -
```

**Print Only the Checksum**

```console
$ sha256sum ubuntu.iso | cut -d' ' -f1
```

**Hash a String Without a Newline**

```console
$ printf '%s' 'hello' | sha256sum
```

**Verify an Image Written to a Disk**

```console
$ sudo head -c "$(wc -c < image.img)" /dev/<disk> | sha256sum
```

**Encode a File as base64**

```console
$ base64 < ca.pem > ca.pem.b64
```

**Encode as One Line on Linux**

```console
$ base64 -w 0 < ca.pem
```

**Decode a base64 File**

```console
$ base64 -d < ca.pem.b64 > ca.pem
```

**Decode a base64 String**

```console
$ printf '%s' 'aGVsbG8=' | base64 -d
```

**Decode a base64 API Field**

```console
$ jq -r '.content' file-response.json | base64 -d
```

#### Disk Usage

**Show Free Space on Every Filesystem**

```console
$ df -h
```

**Show Free Space for One Path**

```console
$ df -h /var
```

**Show the Largest Directories**

```console
$ sudo du -xh -d 1 /var 2>/dev/null | sort -h | tail -15
```

**Find Files Larger Than 1 GiB**

```console
$ sudo find / -xdev -type f -size +1G -exec ls -lh {} +
```

**Show a File's Apparent Size**

```console
$ du -h --apparent-size disk.qcow2
```

**Check Inode Use**

```console
$ df -i /var
```

**Find Deleted Files Still Held Open**

```console
$ sudo lsof +L1
```

#### Time Limits and Retries

**Stop a Command After 30 Seconds**

```console
$ timeout 30 ./healthcheck.sh
```

**Kill a Command That Ignores SIGTERM**

```console
$ timeout -k 5 30 ./job.sh
```

**Retry a Command with Backoff**

```console
$ for i in 1 2 3 4 5; do curl -fsS -o /dev/null https://example.com/health && break; echo "attempt $i failed" >&2; sleep $((i * 2)); done
```

**Wait Until a Service Answers**

```console
$ until curl -fsS -o /dev/null http://127.0.0.1:8080/healthz; do sleep 2; done
```

**Wait for a Service with a Deadline**

```console
$ timeout 120 sh -c 'until curl -fsS -o /dev/null http://127.0.0.1:8080/healthz; do sleep 2; done'
```

**Wait for SSH After a Reboot**

```console
$ until nc -z 192.0.2.10 22; do sleep 2; done
```

**Wait for a Host to Answer Ping**

```console
$ until ping -c 1 192.0.2.10 > /dev/null 2>&1; do sleep 2; done
```

#### Process and Job Control

**Run a Command per Input Line**

```console
$ xargs -I{} ssh {} uptime < hosts.txt
```

**Stop the Process on a Port**

Warning: Stops every process listening on that port.

```console
$ lsof -ti tcp:8080 | xargs kill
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

#### Linux and macOS Differences

**Print UTC Time in ISO 8601**

```console
$ date -u +%Y-%m-%dT%H:%M:%SZ
```

**Print the Epoch Time**

```console
$ date +%s
```

**Convert Epoch to Date with GNU date**

```console
$ date -u -d @1700000000 +%Y-%m-%dT%H:%M:%SZ
```

**Convert Epoch to Date with BSD date**

```console
$ date -u -r 1700000000 +%Y-%m-%dT%H:%M:%SZ
```

**Convert a Date to Epoch with GNU date**

```console
$ date -u -d '2026-12-01 10:00:00' +%s
```

**Convert a Date to Epoch with BSD date**

```console
$ date -u -j -f '%Y-%m-%d %H:%M:%S' '2026-12-01 10:00:00' +%s
```

**Print Yesterday with GNU date**

```console
$ date -d yesterday +%F
```

**Print Yesterday with BSD date**

```console
$ date -v-1d +%F
```

**Show File Details with GNU stat**

```console
$ stat -c '%a %U:%G %s %n' app.conf
```

**Show File Details with BSD stat**

```console
$ stat -f '%Lp %Su:%Sg %z %N' app.conf
```

**Print Modification Epoch with GNU stat**

```console
$ stat -c %Y app.conf
```

**Print Modification Epoch with BSD stat**

```console
$ stat -f %m app.conf
```

**Resolve a Path Through Symlinks**

```console
$ readlink -f /srv/app/current
```

**Run a Script with GNU Tools on macOS**

```console
$ PATH="$(brew --prefix coreutils)/libexec/gnubin:$PATH" ./build.sh
```

**Edit in Place on GNU sed Only**

```console
$ sed -i 's/foo/bar/g' config.ini
```

**Edit in Place with GNU sed on macOS**

```console
$ gsed -i 's/foo/bar/' file.txt
```

#### zsh Fixes

**Quote a URL with Query Parameters**

```console
$ curl 'https://example.com/api?page=2&per_page=100'
```

**Allow Comments at the zsh Prompt**

```console
$ setopt interactivecomments
```

**Loop over a List in zsh and Bash**

```console
$ hosts=(web-1 web-2); for h in "${hosts[@]}"; do ssh -n "$h" uptime; done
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

#### Triage a Backlog

**Fetch Every Pull Request Head**

```console
$ git fetch origin main '+refs/pull/*/head:refs/pr/*'
```

**List Pull Requests Waiting on You**

```console
$ gh pr list -R <owner>/<repo> --search "review-requested:@me"
```

**List Unreviewed Pull Requests Oldest First**

```console
$ gh pr list -R <owner>/<repo> --search "review:none sort:created-asc"
```

**List Dependency Bot Pull Requests**

```console
$ gh pr list -R <owner>/<repo> --app dependabot
```

**List Pull Requests With a Label**

```console
$ gh pr list -R <owner>/<repo> --label <label>
```

**List Pull Requests Into Another Branch**

```console
$ gh pr list -R <owner>/<repo> --base <branch>
```

**Find the Pull Request for a Branch**

```console
$ gh pr list -R <owner>/<repo> --head <branch> --state all
```

**Search Merged Pull Requests Across an Org**

```console
$ gh search prs "<keywords>" --owner <org> --merged --limit 20
```

**Test-Merge a Pull Request in Memory**

```console
$ git merge-tree --write-tree origin/main refs/pr/<n>
```

**Compare Two Pull Requests Commit by Commit**

```console
$ git range-diff origin/main..refs/pr/23 origin/main..refs/pr/27
```

**Retarget a Stacked Pull Request**

```console
$ gh pr edit <upper> -R <owner>/<repo> --base main
```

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

**Read a Diff Without Cloning**

```console
$ gh pr diff <n> -R <owner>/<repo>
```

**List Changed Files Without Cloning**

```console
$ gh pr diff <n> -R <owner>/<repo> --name-only
```

**Read the Conversation**

```console
$ gh pr view <n> -R <owner>/<repo> --comments
```

**List Inline Review Comments**

```console
$ gh api --paginate repos/<owner>/<repo>/pulls/<n>/comments --jq '.[] | [.path, (.line // .original_line), .user.login, .body[0:80]] | @tsv'
```

**Compare Two Refs on GitHub**

```console
$ gh api repos/<owner>/<repo>/compare/<base>...<head> --jq '{ahead_by, behind_by, files: [.files[].filename]}'
```

**List Reviews and Their Commits**

```console
$ gh api --paginate repos/<owner>/<repo>/pulls/<n>/reviews --jq '.[] | [.submitted_at, .user.login, .state, .commit_id[0:10]] | @tsv'
```

**List Failing Checks With Links**

```console
$ gh pr checks <n> -R <owner>/<repo> --json name,bucket,link --jq '.[] | select(.bucket == "fail") | [.name, .link] | @tsv'
```

**List Checks on an Older Commit**

```console
$ gh api repos/<owner>/<repo>/commits/<sha>/check-runs --jq '.check_runs[] | [.name, .status, .conclusion] | @tsv'
```

**List Commit Statuses**

```console
$ gh api repos/<owner>/<repo>/commits/<sha>/status --jq '.statuses[] | [.context, .state] | @tsv'
```

**Read Why a Check Failed**

```console
$ gh run view <run-id> -R <owner>/<repo> --log-failed | tail -40
```

**Search Other Repositories for Callers**

```console
$ gh search code "<symbol>" --owner <org> --json repository,path --jq '.[] | [.repository.nameWithOwner, .path] | @tsv'
```

**Check Out the Head in a Worktree**

```console
$ gh pr checkout <n> -R <owner>/<repo> --worktree ../pr-<n>-head
```

**Diff Whole Functions**

```console
$ git diff -W origin/main...refs/pr/<n> -- <file>
```

**See Changes Since Your Last Review**

```console
$ git range-diff origin/main <old-head> refs/pr/<n>
```

**Scan the Pull Request for Secrets**

```console
$ gitleaks git --no-banner --log-opts="origin/main..refs/pr/<n>" .
```

#### Post the Review

**Show the Account gh Posts As**

```console
$ gh api user --jq .login
```

**Switch gh Accounts**

```console
$ gh auth switch --user <login>
```

**Post a Comment Review From a File**

```console
$ gh pr review <n> -R <owner>/<repo> --comment --body-file review.md
```

**Request Changes From a File**

```console
$ gh pr review <n> -R <owner>/<repo> --request-changes --body-file review.md
```

**Approve With Review Text**

```console
$ gh pr review <n> -R <owner>/<repo> --approve --body-file review.md
```

**Comment From a File**

```console
$ gh pr comment <n> -R <owner>/<repo> --body-file reply.md
```

**Edit Your Last Comment**

```console
$ gh pr comment <n> -R <owner>/<repo> --edit-last --body-file reply.md
```

**Close With a Reason**

```console
$ gh pr close <n> -R <owner>/<repo> --comment "<reason>"
```

#### Merge

**Check Merge State and Head**

```console
$ gh pr view <n> -R <owner>/<repo> --json mergeable,mergeStateStatus,reviewDecision,headRefOid
```

**Merge Only the Reviewed Head**

```console
$ gh pr merge <n> -R <owner>/<repo> --squash --delete-branch --match-head-commit <sha>
```

**Merge When the Rules Are Met**

```console
$ gh pr merge <n> -R <owner>/<repo> --auto --squash
```

**Turn Off Auto-Merge**

```console
$ gh pr merge <n> -R <owner>/<repo> --disable-auto
```

**Confirm a Merge**

```console
$ gh pr view <n> -R <owner>/<repo> --json state,mergedAt,mergedBy,mergeCommit --jq '[.state, .mergedAt, .mergedBy.login, .mergeCommit.oid] | @tsv'
```

**Check a Merge Commit Is on Main**

```console
$ git merge-base --is-ancestor <merge-sha> origin/main && echo "on main"
```

**Update a Branch That Is Behind**

```console
$ gh pr update-branch <n> -R <owner>/<repo>
```

#### Open Your Own Pull Request

**Open a Pull Request From a File**

```console
$ gh pr create -R <owner>/<repo> --base main --head <branch> --title "<title>" --body-file pr.md --assignee @me
```

**Open a Draft Pull Request**

```console
$ gh pr create -R <owner>/<repo> --base main --head <branch> --title "<title>" --body-file pr.md --draft
```

**Open a Pull Request From the Commit**

```console
$ gh pr create --fill
```

**Mark a Draft Ready**

```console
$ gh pr ready <n> -R <owner>/<repo>
```

**Turn a Pull Request Back Into a Draft**

```console
$ gh pr ready <n> -R <owner>/<repo> --undo
```

**Replace the Title and Body**

```console
$ gh pr edit <n> -R <owner>/<repo> --title "<title>" --body-file pr.md
```

**Request a Reviewer and Label**

```console
$ gh pr edit <n> -R <owner>/<repo> --add-reviewer <login> --add-label <label> --add-assignee <login>
```

**List Linked Issues**

```console
$ gh pr view <n> -R <owner>/<repo> --json closingIssuesReferences --jq '.closingIssuesReferences[] | [.number, .title] | @tsv'
```

**Rebase the Branch on GitHub**

```console
$ gh pr update-branch <n> -R <owner>/<repo> --rebase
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

**Run Go Tests Without the Test Cache**

```console
$ go test -count=1 ./...
```

#### Work in a Throwaway Place

**Create a Private Temporary Directory**

```console
$ work=$(mktemp -d)
```

**Copy Test Data Into the Temporary Directory**

```console
$ cp -a <data-dir> "$work/"
```

**Make a Consistent Copy of a Live SQLite Database**

```console
$ sqlite3 <app>.db ".backup '$work/<app>.db'"
```

**Record Checksums of Your Real Settings Files**

```console
$ shasum -a 256 ~/.gitconfig ~/.kube/config > "$work/real-config.sha256"
```

**Run a Tool With a Fake Home Directory**

```console
$ HOME="$work/home" git config --global user.name "Test User"
```

**Run a Tool With an Empty Environment**

```console
$ env -i HOME="$work/home" PATH=/usr/bin:/bin <tool> --version
```

**Check Your Real Settings Files Are Unchanged**

```console
$ shasum -a 256 -c "$work/real-config.sha256"
```

**Open a Shell in a Disposable Container With Work Mounted Read-Only**

```console
$ docker run --rm -it -v "$PWD":/src:ro -w /src <image> sh
```

**Run a Command in a Container With No Network**

```console
$ docker run --rm --network none -v "$PWD":/src:ro -w /src <image> <command>
```

**Read a Tool's Help From Its Image Without Installing It**

```console
$ docker run --rm --entrypoint <binary> <image> --help
```

**Start a Labeled Test Container in the Background**

```console
$ docker run -d --label purpose=test --name <test-name> <image>
```

**List Labeled Test Containers**

```console
$ docker ps -a --filter label=purpose=test
```

#### Disposable Local Clusters

**Create a k3d Cluster Without Changing Your Kubeconfig**

```console
$ k3d cluster create <test-name> --kubeconfig-update-default=false
```

**Write a k3d Cluster's Kubeconfig to a File**

```console
$ k3d kubeconfig get <test-name> > "$work/kubeconfig"
```

**Point kubectl at the Test Kubeconfig**

```console
$ export KUBECONFIG="$work/kubeconfig"
```

**Create a kind Cluster With Its Own Kubeconfig**

```console
$ kind create cluster --name <test-name> --kubeconfig "$work/kubeconfig" --wait 120s
```

**Load a Local Image Into a kind Cluster**

```console
$ kind load docker-image <image>:<tag> --name <test-name>
```

**Import a Local Image Into a k3d Cluster**

```console
$ k3d image import <image>:<tag> -c <test-name>
```

**Delete a k3d Cluster**

Warning: Destroys the cluster and every workload and volume in it.

```console
$ k3d cluster delete <test-name>
```

**Delete a kind Cluster**

Warning: Destroys the cluster and every workload and volume in it.

```console
$ kind delete cluster --name <test-name> --kubeconfig "$work/kubeconfig"
```

**List k3d Clusters**

```console
$ k3d cluster list
```

**List kind Clusters**

```console
$ kind get clusters
```

#### Background Test Servers

**Check Whether a Port Is Free**

```console
$ lsof -nP -iTCP:18080 -sTCP:LISTEN
```

**Start a Server in the Background With a Log**

```console
$ ./<server> --port 18080 > "$work/server.log" 2>&1 &
```

**Save the Background Process ID**

```console
$ pid=$!
```

**Wait Up to 30 Seconds for a Server to Answer**

```console
$ timeout 30 sh -c 'until curl -fs -o /dev/null http://127.0.0.1:18080/healthz; do sleep 1; done'
```

**Read the End of the Server Log**

```console
$ tail -n 50 "$work/server.log"
```

**Check the Started Process Is Still Running**

```console
$ kill -0 "$pid"
```

**Stop Exactly the Process You Started**

```console
$ kill "$pid"
```

**Wait for the Stopped Process to Exit**

```console
$ wait "$pid"
```

**Start a Server That Survives Closing the Terminal**

```console
$ nohup ./<server> --port 18080 > "$work/server.log" 2>&1 &
```

**Write the Background Process ID to a File**

```console
$ echo "$!" > "$work/server.pid"
```

**Stop a Server by the Process ID in a File**

```console
$ kill "$(cat "$work/server.pid")"
```

#### Ask a Service With curl

**Print Only the HTTP Status Code**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18080/
```

**Fail on HTTP Errors**

```console
$ curl -fsS http://127.0.0.1:18080/healthz
```

**Follow Redirects and Print the Final URL**

```console
$ curl -sSL -o /dev/null -w '%{http_code} %{url_effective}\n' http://example.com/
```

**Show Response Headers Only**

```console
$ curl -sS -D - -o /dev/null https://example.com/
```

**Send a Browser Origin Header**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://example.org' http://127.0.0.1:18080/<form-path>
```

**Post JSON to an API**

```console
$ curl -fsS -X POST -H 'Content-Type: application/json' -d '{"name": "test-item"}' http://127.0.0.1:18080/api/items
```

**Time Each Phase of a Request**

```console
$ curl -s -o /dev/null -w 'dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} first-byte %{time_starttransfer} total %{time_total}\n' https://example.com/
```

**Test a Name Against a Chosen Address**

```console
$ curl -sS -o /dev/null -w '%{http_code}\n' --resolve app.example.com:443:192.0.2.20 https://app.example.com/healthz
```

#### Wait With a Limit

**Poll a Check With a Time Limit and Report the Result**

```console
$ timeout 60 sh -c 'until curl -fs -o /dev/null http://127.0.0.1:18080/healthz; do sleep 2; done'; echo "exit status: $?"
```

**Wait for a Ready Line in a Log**

```console
$ timeout 60 sh -c 'until grep -q "listening on" <log-file>; do sleep 1; done'
```

**Wait for Another Process to Finish**

```console
$ timeout 600 sh -c 'while kill -0 <pid> 2>/dev/null; do sleep 5; done'
```

**Wait for a PostgreSQL Container to Accept Connections**

```console
$ timeout 60 sh -c 'until docker exec <container> pg_isready -q; do sleep 1; done'
```

**Read a Container's Health Status**

```console
$ docker inspect -f '{{.State.Health.Status}}' <container>
```

**Wait for a Rollout With a Timeout**

```console
$ kubectl -n <namespace> rollout status deployment/<deployment> --timeout=120s
```

**Wait for Labeled Pods to Be Ready**

```console
$ kubectl -n <namespace> wait --for=condition=Ready pod -l app=<app> --timeout=120s
```

**Wait for a Job to Complete**

```console
$ kubectl -n <namespace> wait --for=condition=Complete job/<job> --timeout=300s
```

**Wait for a Field to Reach a Value**

```console
$ kubectl -n <namespace> wait --for=jsonpath='{.status.phase}'=Ready <kind>/<name> --timeout=120s
```

**Wait for an Object to Be Deleted**

```console
$ kubectl -n <namespace> wait --for=delete pod/<pod> --timeout=60s
```

#### Compare Before and After

**Save a Copy of a File Before Editing It**

```console
$ cp -p /etc/<app>/config.yaml "$work/config.yaml.before"
```

**Show What Changed in a File**

```console
$ diff -u "$work/config.yaml.before" /etc/<app>/config.yaml
```

**List Files That Differ Between Two Trees**

```console
$ diff -rq <dir-a> <dir-b>
```

**Compare Two JSON Files by Content**

```console
$ diff <(jq -S . before.json) <(jq -S . after.json)
```

**Prove Two Files Are Identical**

```console
$ cmp -s <file-a> <file-b> && echo identical || echo different
```

**Write a Checksum Manifest of a Directory**

```console
$ (cd <source-dir> && find . -type f -exec shasum -a 256 {} + | sort -k 2) > "$work/manifest.sha256"
```

**Check a Copy Against a Checksum Manifest**

```console
$ (cd <copy-dir> && shasum -a 256 -c "$work/manifest.sha256")
```

**Count Rows in a Table**

```console
$ psql 'service=<service-name>' -At -c 'SELECT count(*) FROM <table>'
```

**Count Files in a Tree**

```console
$ find <dir> -type f | wc -l
```

**Archive a Configuration Directory**

```console
$ sudo tar -czf "$work/<app>-config.tar.gz" -C /etc <app>
```

**List an Archive's Contents**

```console
$ tar -tzf "$work/<app>-config.tar.gz"
```

**Restore an Archive Into a Scratch Directory**

```console
$ mkdir "$work/restore" && tar -xzf "$work/<app>-config.tar.gz" -C "$work/restore"
```

**Compare a Restored Copy With the Original**

```console
$ sudo diff -r /etc/<app> "$work/restore/<app>"
```

**Record an Archive's Checksum**

```console
$ shasum -a 256 "$work/<app>-config.tar.gz" > "$work/<app>-config.tar.gz.sha256"
```

#### Read Structured Output

**List Pods That Are Not Running**

```console
$ kubectl -n <namespace> get pods -o json | jq -r '.items[] | select(.status.phase != "Running") | .metadata.name'
```

**Turn a JSON Field Into a Pass or Fail**

```console
$ curl -fsS http://127.0.0.1:18080/healthz | jq -e '.status == "ok"'
```

**Count JSON Items With Python**

```console
$ curl -fsS http://127.0.0.1:18080/api/items | python3 -c 'import json, sys; print(len(json.load(sys.stdin)))'
```

**List Filesystems More Than 80 Percent Full**

```console
$ df -P | awk 'NR > 1 && $5+0 > 80 {print $6, $5}'
```

**Print a Time Window From a Log**

```console
$ sed -n '/2026-12-01T10:00/,/2026-12-01T10:05/p' <app>.log
```

**Print a Range of Lines**

```console
$ sed -n '130,150p' <file>
```

**Count Responses by HTTP Status**

```console
$ awk '{print $9}' access.log | sort | uniq -c | sort -rn
```

**Count Matching Lines**

```console
$ grep -c 'ERROR' <app>.log
```

#### Make It Fail and Repeat It

**Print a Command's Exit Status**

```console
$ bash archive.sh; echo "exit status: $?"
```

**Check a Failure Prints the Expected Message**

```console
$ bash archive.sh 2>&1 | grep -F 'usage:'
```

**Check a Read-Only Identity Is Refused a Write**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -X PUT --data test --netrc-file "$work/read-only.netrc" https://api.example.test/items/<id>
```

**Stop a Dependency on Purpose**

```console
$ docker stop <dependency-container>
```

**Request With a Time Limit While a Dependency Is Down**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' --max-time 10 http://127.0.0.1:18080/api/items
```

**Start the Dependency Again**

```console
$ docker start <dependency-container>
```

**Run a Command on Each CPU Architecture**

```console
$ for p in linux/amd64 linux/arm64; do docker run --rm --platform "$p" <image> uname -m; done
```

**Apply a Manifest a Second Time to Prove It Settles**

```console
$ kubectl apply -f <manifest>.yaml
```

**Run a Playbook a Second Time to Prove It Settles**

```console
$ ansible-playbook -i <inventory> site.yml
```

#### Clean Up

**Find Processes You Started by Command Line**

```console
$ pgrep -f '<server> --port 18080'
```

**Remove All Labeled Test Containers**

Warning: Stops and deletes every container that carries the test label.

```console
$ docker rm -f $(docker ps -aq --filter label=purpose=test)
```

**Print the Work Directory Path**

```console
$ echo "$work"
```

**Remove the Work Directory**

Warning: Deletes the work directory and every copy and backup in it.

```console
$ rm -rf -- "$work"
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

#### Create and Open the Repository

**Create a Private Repository From a Local One**

```console
$ gh repo create <owner>/<repo> --private --description "<one-line description>" --source . --remote origin --push
```

**Set Description, Home Page and Topics**

```console
$ gh repo edit <owner>/<repo> --description "<one-line description>" --homepage https://example.com --add-topic <topic>
```

**Review Settings Before Going Public**

```console
$ gh repo view <owner>/<repo> --json visibility,defaultBranchRef,licenseInfo,isSecurityPolicyEnabled
```

**Make a Repository Public**

Warning: Exposes the full history to anyone, and copies cannot be recalled.

```console
$ gh repo edit <owner>/<repo> --visibility public --accept-visibility-change-consequences
```

**List Public Repositories of an Organization**

```console
$ gh repo list <org> --visibility public --limit 200 --json name,pushedAt,isArchived --jq '.[] | [.name, .pushedAt, .isArchived] | @tsv'
```

**Archive a Repository**

Warning: Makes the repository read-only until an owner unarchives it.

```console
$ gh repo archive <owner>/<repo> --yes
```

**Write the Apache-2.0 License Text**

```console
$ gh repo license view Apache-2.0 > LICENSE
```

**Check the Community Health Score**

```console
$ gh api repos/<owner>/<repo>/community/profile --jq '{health_percentage, files: (.files | map_values(. != null))}'
```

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

**Sign and Sign Off a Commit**

```console
$ git commit -S -s -m "fix: handle empty input in the parser"
```

**Add a Missing Sign-Off to Every Commit**

```console
$ git rebase --signoff origin/main
```

**Register an SSH Signing Key**

```console
$ gh ssh-key add ~/.ssh/id_ed25519.pub --type signing --title "<title>"
```

**Register a GPG Key**

```console
$ gh gpg-key add <key-id>.asc
```

**Show GitHub's Signature Verdict**

```console
$ gh api repos/<owner>/<repo>/commits/<sha> --jq '.commit.verification | {verified, reason}'
```

**Verify a Tag Signature**

```console
$ git tag -v v1.4.0
```

**List Recent Releases**

```console
$ gh release list -R <owner>/<repo> --limit 5
```

**Create a Release With Assets and Notes**

```console
$ gh release create v1.4.0 dist/* --verify-tag --title "v1.4.0" --notes-file <file>
```

**Publish a Prerelease**

```console
$ gh release create v1.5.0-rc.1 --verify-tag --prerelease --generate-notes
```

**Replace Release Notes**

```console
$ gh release edit v1.4.0 --notes-file <file>
```

**Download Release Assets by Pattern**

```console
$ gh release download v1.4.0 -R <owner>/<repo> --pattern '<glob>' --dir <dir>
```

**Verify a Release Attestation**

```console
$ gh release verify v1.4.0 -R <owner>/<repo>
```

**Verify a Downloaded Release Asset**

```console
$ gh release verify-asset v1.4.0 <file> -R <owner>/<repo>
```

**Verify Provenance From the Release Workflow**

```console
$ gh attestation verify <file> --repo <owner>/<repo> --signer-workflow <owner>/<repo>/.github/workflows/release.yml
```

**Check Downloads Against the Manifest**

```console
$ sha256sum --check --ignore-missing SHA256SUMS
```

#### Security Reports and Advisories

**Turn On Private Vulnerability Reporting**

```console
$ gh api -X PUT repos/<owner>/<repo>/private-vulnerability-reporting
```

**List Security Advisories**

```console
$ gh api repos/<owner>/<repo>/security-advisories --jq '.[] | [.ghsa_id, .state, .severity, .summary] | @tsv'
```

**Request a CVE for an Advisory**

```console
$ gh api -X POST repos/<owner>/<repo>/security-advisories/<ghsa-id>/cve
```

**Publish an Advisory**

Warning: Makes the advisory public at once; it cannot be made private again.

```console
$ gh api -X PATCH repos/<owner>/<repo>/security-advisories/<ghsa-id> -f state=published
```

#### Rules on Main

**List Rulesets**

```console
$ gh ruleset list -R <owner>/<repo>
```

**Show One Ruleset**

```console
$ gh ruleset view <ruleset-id> -R <owner>/<repo>
```

**Show Every Rule on a Branch**

```console
$ gh ruleset check main -R <owner>/<repo>
```

**Check the Ruleset Bypass List**

```console
$ gh api repos/<owner>/<repo>/rulesets/<ruleset-id> --jq '.bypass_actors'
```

**Save a Ruleset Before Editing**

```console
$ gh api repos/<owner>/<repo>/rulesets/<ruleset-id> > ruleset-before.json
```

**Replace a Ruleset From a File**

Warning: Replaces the whole rule list; a missing rule is removed.

```console
$ gh api -X PUT repos/<owner>/<repo>/rulesets/<ruleset-id> --input ruleset-new.json
```

**Allow Squash Merges Only**

```console
$ gh repo edit <owner>/<repo> --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false --delete-branch-on-merge
```

**Check CODEOWNERS for Errors**

```console
$ gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors'
```

#### Issues and Labels

**List Labels**

```console
$ gh label list -R <owner>/<repo>
```

**Create a Label**

```console
$ gh label create "kind/bug" -R <owner>/<repo> --color d73a4a --description "Something does not work as documented"
```

**Copy Labels From Another Repository**

```console
$ gh label clone <source-owner>/<source-repo> -R <owner>/<repo>
```

**List Starter Issues**

```console
$ gh issue list -R <owner>/<repo> --label "good first issue"
```

**List Unassigned Issues Oldest First**

```console
$ gh issue list -R <owner>/<repo> --search "no:assignee sort:created-asc" --limit 50
```

**File an Issue From a File**

```console
$ gh issue create -R <owner>/<repo> --title "<title>" --body-file issue.md --label <label> --assignee <login>
```

**Assign and Label an Issue**

```console
$ gh issue edit <n> -R <owner>/<repo> --add-assignee <login> --add-label <label>
```

**Close an Issue as Not Planned**

```console
$ gh issue close <n> -R <owner>/<repo> --reason "not planned" --comment "<why>"
```

#### Harden CI and Scanning

**Show Default Token Permissions**

```console
$ gh api repos/<owner>/<repo>/actions/permissions/workflow
```

**Make the Default Token Read-Only**

```console
$ gh api -X PUT repos/<owner>/<repo>/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
```

**Show Code Scanning Default Setup**

```console
$ gh api repos/<owner>/<repo>/code-scanning/default-setup --jq '{state, languages}'
```

**Turn On Code Scanning Default Setup**

```console
$ gh api -X PATCH repos/<owner>/<repo>/code-scanning/default-setup -f state=configured
```

**List Open Code Scanning Alerts**

```console
$ gh api --paginate "repos/<owner>/<repo>/code-scanning/alerts?state=open&per_page=100" --jq '.[] | [.number, .rule.id, (.rule.security_severity_level // .rule.severity), .most_recent_instance.location.path, .most_recent_instance.location.start_line] | @tsv'
```

**Dismiss a Code Scanning Alert**

```console
$ gh api -X PATCH repos/<owner>/<repo>/code-scanning/alerts/<number> -f state=dismissed -f dismissed_reason="false positive" -f dismissed_comment="<why it is safe>"
```

**Turn On Secret Scanning**

```console
$ gh repo edit <owner>/<repo> --enable-secret-scanning
```

**Turn On Push Protection**

```console
$ gh repo edit <owner>/<repo> --enable-secret-scanning-push-protection
```

**List Open Secret Scanning Alerts**

```console
$ gh api --paginate "repos/<owner>/<repo>/secret-scanning/alerts?state=open" --jq '.[] | [.number, .secret_type_display_name, .created_at] | @tsv'
```

**Resolve a Secret Scanning Alert**

```console
$ gh api -X PATCH repos/<owner>/<repo>/secret-scanning/alerts/<number> -f state=resolved -f resolution=revoked -f resolution_comment="<what you rotated>"
```

**Turn On Dependabot Alerts**

```console
$ gh api -X PUT repos/<owner>/<repo>/vulnerability-alerts
```

**Turn On Dependabot Security Updates**

```console
$ gh api -X PUT repos/<owner>/<repo>/automated-security-fixes
```

**List Open Dependabot Alerts**

```console
$ gh api --paginate "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100" --jq '.[] | [.number, .security_advisory.severity, .dependency.package.name, .dependency.manifest_path, (.security_vulnerability.first_patched_version.identifier // "no fix")] | @tsv'
```

**Scan Workflows With Scorecard**

```console
$ scorecard --local=. --checks=Pinned-Dependencies,Token-Permissions,Dangerous-Workflow --show-details
```

#### Access and Governance

**List Direct Collaborators and Roles**

```console
$ gh api --paginate "repos/<owner>/<repo>/collaborators?affiliation=direct" --jq '.[] | [.login, .role_name] | @tsv'
```

**List Outside Collaborators**

```console
$ gh api --paginate "repos/<owner>/<repo>/collaborators?affiliation=outside" --jq '.[].login'
```

**List Teams With Access**

```console
$ gh api repos/<owner>/<repo>/teams --jq '.[] | [.slug, .permission] | @tsv'
```

**Remove a Collaborator**

Warning: Removes their access at once.

```console
$ gh api -X DELETE repos/<owner>/<repo>/collaborators/<login>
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

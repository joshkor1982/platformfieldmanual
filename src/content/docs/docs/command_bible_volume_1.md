---
title: "Command Bible Volume 1 Field Manual"
description: "Command Bible Volume 1, Clusters, Containers and Networks: its everyday commands, one line each under a label that says what it does."
sidebar:
  label: "Command Bible Vol 1"
  order: 139
---

Download the [Command Bible Volume 1 PDF](/field-manuals/command_bible_volume_1.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible_volume_1.epub) for an e-reader, or get the whole book from [the Command Bible](/docs/command_bible/).

## About This Manual

This is volume 1 of 5 of [the Command Bible](/docs/command_bible/), the library with the prose taken out. It holds 1,293 everyday commands from 36 manuals on these shelves: Start Here; Orchestration and Management; Runtime; Networking. Each command sits under a short label that says what it does, and each tool's section links its full manual, which explains the why, the setup and the rare cases.

The Command Bible's first page explains how to read an entry, lists every tool by volume, and holds the commands to start with when something breaks. In short: `$ ` is the prompt, words in angle brackets such as `<pod>` are placeholders for your own values, and a warning line comes before every command that deletes or overwrites something. This volume matches the library's edition 1.15.0, verified against its manuals on 2026-12-20.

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

## The Other Volumes

- [Volume 2: Machines, Provisioning and Identity](/docs/command_bible_volume_2/): Hardware; Provisioning; Identity and Access.
- [Volume 3: Security, Delivery and Cloud](/docs/command_bible_volume_3/): Policy and Scanning; App Definition and Delivery; Cloud Providers.
- [Volume 4: Data, Messaging and Observability](/docs/command_bible_volume_4/): Data and Storage; Streaming and Messaging; Observability and Analysis.
- [Volume 5: Languages, the Shell and Practice](/docs/command_bible_volume_5/): Languages and Scripting; Linux and the Shell; Engineering Practice; AI and Agents.

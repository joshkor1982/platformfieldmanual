---
title: "Kubernetes Field Manual"
description: "The core Kubernetes objects and kubectl: install, contexts, reading and changing objects, rollouts, debugging pods and nodes, and cluster triage by symptom."
sidebar:
  label: "Kubernetes"
  order: 2
---

Download the [Kubernetes PDF](/field-manuals/kubernetes.pdf) for offline use, the [EPUB](/field-manuals/epub/kubernetes.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubernetes-field-manual).

## About This Manual

This manual covers the core Kubernetes objects and the `kubectl` commands you use to run and debug them: installing `kubectl`, contexts, discovery, reading and changing objects, rollouts, scaling, debugging pods, nodes, Services, storage, access checks, and triage by symptom. It is for an engineer who has a cluster to operate and needs the exact commands. It leaves out building a cluster, RBAC and Pod Security design ([the Kubernetes Security manual](/docs/kubernetes_security/)), etcd operation and backup ([the etcd manual](/docs/etcd/)), packaging with [Helm](/docs/helm/), and container networking plugins such as [Cilium](/docs/cilium/). You should know what a container image is; [the Docker manual](/docs/docker/) covers that.

It was written against **Kubernetes v1.37**; the newest patch on 2026-12-09 is v1.37.4, released 2026-12-08. The supported release lines on that date are v1.35, v1.36 and v1.37, and v1.38 is planned for 2026-12-16. `kubectl` works against a control plane within one minor version in either direction, so a v1.37 client talks to v1.36, v1.37 and v1.38 clusters. Commands were checked against the official `kubectl` reference and release notes, most recently on 2026-12-12, and version-dependent behavior is flagged inline.

## What It Is

Kubernetes runs containers across a group of machines and keeps them running. You tell it what you want, for example "three copies of this web image, reachable on port 80", and it works continuously to make the cluster match. If a container crashes or a machine dies, Kubernetes notices the difference between what you asked for and what exists and starts a replacement. This loop of comparing desired state with actual state and closing the gap is called reconciliation, and it is the idea behind everything else in this manual.

A cluster has two halves:

- **The control plane** decides what should run. The **kube-apiserver** is the front door: every change, from you or from inside the cluster, is an HTTPS request to it, by default on port 6443. **etcd** stores the cluster's state. The **kube-scheduler** picks a node for each new pod. The **kube-controller-manager** runs the controllers that do the reconciling.
- **Nodes** run the work. On each node the **kubelet** starts and watches containers through a **container runtime** such as [containerd](/docs/containerd/), and **kube-proxy** (or a networking plugin that replaces it) routes Service traffic to the right pods.

You never start a container directly. You create **objects**, records in the API that describe what you want, and controllers act on them. Every object has a kind, a name, usually a **namespace** (a named group of objects, used to separate teams or apps), **labels** (key-value tags used to select groups of objects), a `spec` that you write and a `status` that Kubernetes writes.

| Object | What It Is |
| --- | --- |
| Pod | One or more containers that share a network address and run on one node. The smallest thing Kubernetes runs. |
| Deployment | Keeps a set number of identical pods running and replaces them gradually when you change the image. It does this through a ReplicaSet, one per version of the pod template. |
| StatefulSet | Like a Deployment, but each pod keeps a stable name and its own storage. For databases and other stateful apps. |
| DaemonSet | Runs one pod on every node, or every matching node. For log shippers and node agents. |
| Job, CronJob | Runs pods to completion once, or on a schedule. |
| Service | A stable virtual IP address and DNS name in front of a changing set of pods, chosen by label. |
| EndpointSlice | The current list of ready pod addresses behind a Service, kept up to date by a controller. |
| ConfigMap, Secret | Configuration and credentials, mounted into pods as files or environment variables. [The Secrets manual](/docs/secrets/) covers Secrets in depth. |
| PersistentVolumeClaim | A request for storage. A StorageClass says how to create the volume that satisfies it. |
| Node | A machine in the cluster, registered by its kubelet. |

A small web app shows how the objects fit together. This file describes a Deployment that keeps two nginx pods running and a Service that gives them one address:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: demo
spec:
  replicas: 2
  selector:
    matchLabels:
      app: web                # <1>
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
      - name: web
        image: nginx:1.29
        ports:
        - containerPort: 80
        readinessProbe:        # <2>
          httpGet:
            path: /
            port: 80
---
apiVersion: v1
kind: Service
metadata:
  name: web
  namespace: demo
spec:
  selector:
    app: web                  # <3>
  ports:
  - port: 80
    targetPort: 80
```

- `<1>` The Deployment manages every pod with this label, and its template stamps the label on each pod it creates.
- `<2>` The kubelet sends the pod traffic only after this check passes. A pod that is running but not ready gets no Service traffic.
- `<3>` The Service sends traffic to every ready pod carrying this label, in this namespace.

Create the namespace, then apply the file:

```console
$ kubectl create namespace demo
```

```console
$ kubectl apply -f web.yaml
```

Delete one of the pods, and the ReplicaSet behind the Deployment creates a replacement within seconds. That is reconciliation at work.

## Install kubectl

`kubectl` is the command-line client for the API server, and every command in this manual runs through it. It is a single static binary. On Linux, download the current stable release for your architecture (replace `amd64` with `arm64` on ARM machines):

```console
$ curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl"
```

Download its checksum:

```console
$ curl -LO "https://dl.k8s.io/release/$(curl -L -s https://dl.k8s.io/release/stable.txt)/bin/linux/amd64/kubectl.sha256"
```

Check the binary against the checksum; the command prints `kubectl: OK`:

```console
$ echo "$(cat kubectl.sha256)  kubectl" | sha256sum --check
```

Install it on the path:

```console
$ sudo install -o root -g root -m 0755 kubectl /usr/local/bin/kubectl
```

To match a specific cluster, replace the `$(curl ... stable.txt)` part with a version such as `v1.37.4`. On a disconnected network, download the binary and its checksum on a connected machine and carry both in. The project also publishes packages at `pkgs.k8s.io` and Homebrew and Chocolatey packages; the official install pages list them.

Print the client version, and the server version when a cluster is reachable:

```console
$ kubectl version
```

## Contexts and Namespaces

`kubectl` reads its connection details from a kubeconfig file, `~/.kube/config` by default or the files named in the `KUBECONFIG` variable. A kubeconfig holds clusters (API server address and CA), users (credentials) and contexts. A context binds one cluster, one user and a default namespace under one name. Check it before every destructive command, because the same command against the wrong context changes the wrong cluster.

Print the active context:

```console
$ kubectl config current-context
```

List every context in the kubeconfig:

```console
$ kubectl config get-contexts
```

Switch to another context:

```console
$ kubectl config use-context <context>
```

Set the default namespace for the active context:

```console
$ kubectl config set-context --current --namespace=<namespace>
```

Show only the active context's configuration:

```console
$ kubectl config view --minify
```

Print the API server address the active context talks to:

```console
$ kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'
```

Use another kubeconfig for one command:

```console
$ kubectl --kubeconfig <path> get nodes
```

## Deploy a Workload

Kubernetes has no install step the way a chart or a container image does. What you actually come here to do is run your own work, and that means writing a handful of objects and applying them. Every workload needs at minimum a Deployment and a Service, plus the probes that tell Kubernetes when a pod can safely take traffic. This section builds one complete, production-shaped example and proves it answers; the sections after it cover reading, changing, scaling and debugging whatever you deploy this way.

Save this as `web-deploy.yaml`. It pins the image tag, requests resources so the scheduler can place the pod sensibly, runs as a non-root user, and adds both probes:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-web
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: pfm-web
spec:
  replicas: 2
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      securityContext:
        runAsNonRoot: true          # <1>
      containers:
        - name: web
          image: nginx/nginx-unprivileged:1.29.8
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: 100m              # <2>
              memory: 64Mi
            limits:
              memory: 128Mi
          securityContext:
            allowPrivilegeEscalation: false
          readinessProbe:
            httpGet:
              path: /
              port: 8080
            initialDelaySeconds: 2    # <3>
          livenessProbe:
            httpGet:
              path: /
              port: 8080
            initialDelaySeconds: 5    # <4>
            periodSeconds: 10
---
apiVersion: v1
kind: Service
metadata:
  name: web
  namespace: pfm-web
spec:
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 8080
```

- `<1>` `nginx/nginx-unprivileged` listens on an unprivileged port so the container can run as a non-root user; the stock `nginx` image binds port 80 and needs root to do it.
- `<2>` A request without a limit lets the pod use spare CPU on the node; the memory limit is set because an unbounded memory limit lets one pod starve its node.
- `<3>` The readiness probe decides whether the pod receives Service traffic right now. A short initial delay is fine here because this image starts in well under two seconds.
- `<4>` The liveness probe decides whether the kubelet restarts the container. Give it a longer delay and period than the readiness probe, so a slow start never looks like a hang; see [Pod Keeps Restarting](#pod-keeps-restarting-crashloopbackoff) for what happens when this probe fails.

Apply it:

```console
$ kubectl apply -f web-deploy.yaml
```

Wait for the rollout to finish:

```console
$ kubectl rollout status deployment/web -n pfm-web
```

Confirm both pods are ready:

```console
$ kubectl get pods -n pfm-web -o wide
```

Prove the Service answers, from a throwaway pod inside the cluster:

```console
$ kubectl run nettest --rm -it --restart=Never --image=busybox:1.37 -n pfm-web -- wget -qO- --timeout=3 http://web/
```

Treat this manifest as a lab starting point. A workload bound for production adds a PodDisruptionBudget, pulls its credentials from [the Secrets manual](/docs/secrets/) instead of the image, and serves TLS instead of plain HTTP; [the TLS Certificates manual](/docs/tls_certificates/) covers issuing the certificate. Delete the namespace when you are done with the example; it removes every object in it:

```console
$ kubectl delete namespace pfm-web
```

## Discovery

With the right context selected, the next question is what the cluster offers. Every kind of object is a resource type in an API group, and custom resource definitions (CRDs) installed by operators add more. These commands list them and explain their fields from the cluster's own schema, which works with no internet access.

List every resource type the API server knows, with short names and API groups:

```console
$ kubectl api-resources
```

List only cluster-scoped resource types, the ones that live outside any namespace:

```console
$ kubectl api-resources --namespaced=false
```

List the API versions the server serves:

```console
$ kubectl api-versions
```

Print the documentation for one field:

```console
$ kubectl explain deployment.spec.strategy
```

Print a resource's whole field tree:

```console
$ kubectl explain pod.spec --recursive
```

List pods in every namespace:

```console
$ kubectl get pods -A
```

List pods matching a label selector:

```console
$ kubectl get pods -l app=web -n <namespace>
```

List pods by a field selector, here every pod not in the `Running` phase:

```console
$ kubectl get pods -A --field-selector=status.phase!=Running
```

List pods with the newest last:

```console
$ kubectl get pods --sort-by=.metadata.creationTimestamp
```

Show labels alongside the listing:

```console
$ kubectl get pods --show-labels
```

Watch a listing update live:

```console
$ kubectl get pods -w
```

## Reading Objects

Once you have found an object, you read it in one of three depths: `describe` for a human summary with recent events, `get -o yaml` for the full stored object, and JSONPath or custom columns for one field across many objects.

Print an object with its conditions, related state and events:

```console
$ kubectl describe deployment <name> -n <namespace>
```

Dump the full live object:

```console
$ kubectl get deployment <name> -n <namespace> -o yaml
```

Since v1.37, `-o kyaml` prints the same object in KYAML, a stricter subset of YAML that avoids quoting surprises; every KYAML file is also valid YAML.

Extract one field with JSONPath, here the first container image:

```console
$ kubectl get deployment <name> -o jsonpath='{.spec.template.spec.containers[0].image}'
```

Build your own table with custom columns:

```console
$ kubectl get pods -o custom-columns=NAME:.metadata.name,NODE:.spec.nodeName,IMAGE:.spec.containers[0].image
```

Events are short records that controllers and the kubelet write when something happens to an object: scheduled, pulled, failed, killed. They are kept for one hour by default, so read them early.

List recent events in a namespace:

```console
$ kubectl events -n <namespace>
```

List only warnings, cluster-wide:

```console
$ kubectl events -A --types=Warning
```

Follow the events for one object as they happen:

```console
$ kubectl events --for pod/<pod> --watch
```

:::note
`kubectl events` replaces `kubectl get events` for triage: it sorts events by time and filters with `--for` and `--types`.
:::

## Creating and Changing

There are two ways to change a cluster. The declarative way keeps manifests in files, ideally in git, and applies them; the files stay the record of what should exist. The imperative way runs a command that changes one thing now. Use declarative changes for anything you want to keep, and imperative commands for emergencies and for generating manifests. [The Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/) cover applying manifests from git automatically.

Apply a manifest, creating or updating what it describes:

```console
$ kubectl apply -f <file.yaml>
```

Apply a directory tree of manifests:

```console
$ kubectl apply -f <dir> -R
```

Show what an apply would change, without changing it:

```console
$ kubectl diff -f <file.yaml>
```

Edit a live object in your editor:

```console
$ kubectl edit deployment/<name>
```

Patch one field with a merge patch:

```console
$ kubectl patch deployment <name> --type merge -p '{"spec":{"replicas":3}}'
```

Patch a list element with a JSON patch:

```console
$ kubectl patch deployment <name> --type json -p '[{"op":"replace","path":"/spec/template/spec/containers/0/image","value":"<image>"}]'
```

Generate a Deployment manifest without touching the cluster:

```console
$ kubectl create deployment web --image=<image> --replicas=2 --dry-run=client -o yaml > deployment.yaml
```

Generate a Service manifest for an existing Deployment:

```console
$ kubectl expose deployment web --port=80 --target-port=8080 --dry-run=client -o yaml
```

Generate a ConfigMap manifest from a file:

```console
$ kubectl create configmap <name> --from-file=<path> --dry-run=client -o yaml
```

Run a CronJob now as a one-off Job:

```console
$ kubectl create job <job-name> --from=cronjob/<cronjob-name>
```

:::caution
`kubectl delete` removes the object and, for a Deployment, every pod under it. Confirm the context and namespace first.
:::

Delete the objects a manifest describes:

```console
$ kubectl delete -f <file.yaml>
```

## Rollouts

Changing a Deployment's pod template, usually the image, starts a rollout: the Deployment creates a new ReplicaSet, scales it up and scales the old one down, a few pods at a time, waiting for new pods to become ready. These commands watch, inspect and reverse that process.

Watch a rollout until it completes or fails:

```console
$ kubectl rollout status deployment/<name>
```

List the revision history:

```console
$ kubectl rollout history deployment/<name>
```

Show what one revision contained:

```console
$ kubectl rollout history deployment/<name> --revision=2
```

:::caution
Undo replaces the running pod template with an older one and rolls every pod. Confirm the target revision with the history command first.
:::

Roll back to the previous revision:

```console
$ kubectl rollout undo deployment/<name>
```

Roll back to a specific revision:

```console
$ kubectl rollout undo deployment/<name> --to-revision=<n>
```

Restart every pod in a workload with a fresh rolling update:

```console
$ kubectl rollout restart deployment/<name>
```

## Scaling

Scaling changes how many pods a workload runs, either by hand or automatically with a HorizontalPodAutoscaler (HPA), which adjusts the replica count from observed load.

Set the replica count:

```console
$ kubectl scale deployment/<name> --replicas=5
```

:::caution
Scaling to zero stops every pod of the workload, and its Service has no backends until you scale back up.
:::

Stop a workload without deleting it:

```console
$ kubectl scale deployment/<name> --replicas=0
```

Create an HPA that targets 80 percent of requested CPU:

```console
$ kubectl autoscale deployment <name> --min=2 --max=10 --cpu=80%
```

`--cpu` and `--memory` accept a percentage of the request or an absolute quantity such as `500m`. The older `--cpu-percent` flag is deprecated; you will still see it in older guides. CPU and memory targets need [metrics-server](https://github.com/kubernetes-sigs/metrics-server) installed, which serves the `metrics.k8s.io` API that became stable in v1.37.

Check what the autoscaler is doing:

```console
$ kubectl get hpa -n <namespace>
```

## Debugging Pods

When a pod misbehaves, you read its logs, run commands inside it, reach it over a forwarded port, or attach a debug container with the tools the image lacks. Work in roughly that order.

Print a container's log:

```console
$ kubectl logs <pod>
```

Follow the log, starting from recent lines:

```console
$ kubectl logs <pod> -f --tail=100
```

Read the log of the previous instance after a crash:

```console
$ kubectl logs <pod> --previous
```

Pick one container in a multi-container pod:

```console
$ kubectl logs <pod> -c <container>
```

Read all containers of every pod in a workload for the last hour:

```console
$ kubectl logs deployment/<name> --all-containers --since=1h
```

Open a shell inside a container:

```console
$ kubectl exec -it <pod> -- sh
```

Run one command in a specific container:

```console
$ kubectl exec <pod> -c <container> -- env
```

Forward a local port to a Service:

```console
$ kubectl port-forward svc/<service> 8080:80
```

Forward a local port to one pod:

```console
$ kubectl port-forward pod/<pod> 5432:5432
```

Copy a file out of a container (the image must contain `tar`):

```console
$ kubectl cp <namespace>/<pod>:/var/log/app.log ./app.log
```

Many production images contain no shell at all. An ephemeral container is a temporary container you add to a running pod, from an image that does have the tools, without restarting the pod.

Attach an ephemeral debug container that shares the target container's process namespace:

```console
$ kubectl debug <pod> -it --image=busybox:1.37 --target=<container>
```

Choose a capability profile for the debug container with `--profile`: `general` (the default), `baseline`, `restricted`, `netadmin` or `sysadmin`. The old `legacy` profile is deprecated and planned for removal in v1.39. Attach a network debugging container with `NET_ADMIN` and `NET_RAW`:

```console
$ kubectl debug <pod> -it --image=nicolaka/netshoot:v0.14 --profile=netadmin --target=<container>
```

List the ephemeral containers already attached to a pod:

```console
$ kubectl get pod <pod> -o jsonpath='{.spec.ephemeralContainers[*].name}'
```

Debug a crashing pod by copying it with a shell in place of the failing command:

```console
$ kubectl debug <pod> -it --copy-to=<debug-pod> --container=<container> -- sh
```

Debug a node from a pod in the host namespaces, with the host filesystem at `/host`:

```console
$ kubectl debug node/<node> -it --image=busybox:1.37
```

:::note
You cannot remove an ephemeral container from a pod; delete the pod when you finish. Pods created by `--copy-to` and by `kubectl debug node/...` stay until you delete them.
:::

## Nodes

Node work is maintenance: take a node out of service, move its pods elsewhere, fix or upgrade it, and bring it back. Cordoning stops new pods from landing on a node; draining also evicts the pods already there, respecting PodDisruptionBudgets, the objects that cap how many pods of an app may be down at once.

List nodes with addresses, versions and runtime:

```console
$ kubectl get nodes -o wide
```

Mark a node unschedulable before maintenance:

```console
$ kubectl cordon <node>
```

:::caution
Drain evicts every evictable pod on the node. Pods using `emptyDir` lose that data, and `--force` deletes bare pods that nothing will recreate.
:::

Drain a node for maintenance:

```console
$ kubectl drain <node> --ignore-daemonsets --delete-emptydir-data --force --grace-period=60 --timeout=5m
```

Return the node to service:

```console
$ kubectl uncordon <node>
```

A taint repels pods from a node unless they carry a matching toleration. Taint a node so only tolerating pods schedule there:

```console
$ kubectl taint nodes <node> <key>=<value>:NoSchedule
```

Remove that taint (note the trailing hyphen):

```console
$ kubectl taint nodes <node> <key>:NoSchedule-
```

Show node CPU and memory use (needs metrics-server):

```console
$ kubectl top node
```

Show the pods using the most memory, cluster-wide:

```console
$ kubectl top pod -A --sort-by=memory
```

## Services and Networking

A Service gives a set of pods one stable address, and cluster DNS gives the Service a name: `<service>.<namespace>.svc.cluster.local`, served by CoreDNS ([the CoreDNS manual](/docs/coredns/)). Most "network" problems are a Service with no ready backends, so start with the EndpointSlices.

List Services everywhere:

```console
$ kubectl get svc -A
```

List the EndpointSlices behind one Service; no addresses means no ready backends:

```console
$ kubectl get endpointslices -n <namespace> -l kubernetes.io/service-name=<service>
```

:::note
The Endpoints API is deprecated since v1.33. Read EndpointSlices instead; they carry the same addresses plus per-port and per-zone detail. `kubectl get endpoints` still works and prints a deprecation warning.
:::

Describe a Service to see its selector and ports:

```console
$ kubectl describe svc <service> -n <namespace>
```

Test cluster DNS from a throwaway pod, using the test image the Kubernetes DNS debugging guide uses; `--command` runs `nslookup` in place of the image's own entrypoint:

```console
$ kubectl run dnstest --rm -it --restart=Never --image=registry.k8s.io/e2e-test-images/agnhost:2.39 --command -- nslookup <service>.<namespace>.svc.cluster.local
```

Test raw reachability to a Service port from a throwaway pod:

```console
$ kubectl run nettest --rm -it --restart=Never --image=busybox:1.37 -- wget -qO- --timeout=3 http://<service>.<namespace>:<port>
```

A NetworkPolicy limits which pods may talk to which. Once any policy selects a pod for a direction (ingress or egress), only traffic that some policy allows passes in that direction. [The Kubernetes Security manual](/docs/kubernetes_security/) covers writing policies.

List NetworkPolicies everywhere:

```console
$ kubectl get networkpolicy -A
```

Read what one policy selects and allows:

```console
$ kubectl describe networkpolicy <name> -n <namespace>
```

## Storage

Pods get durable storage by claiming it. A PersistentVolumeClaim (PVC) asks for a size and access mode; a PersistentVolume (PV) is the actual volume; a StorageClass names the provisioner that creates PVs on demand. These commands show where in that chain a claim is stuck.

List claims and their status everywhere:

```console
$ kubectl get pvc -A
```

Read why a claim is not binding; the Events section names the failure:

```console
$ kubectl describe pvc <claim> -n <namespace>
```

List PersistentVolumes with their claims and reclaim policy:

```console
$ kubectl get pv
```

List StorageClasses; the default carries `(default)` after its name:

```console
$ kubectl get storageclass
```

Print a StorageClass's binding mode; `WaitForFirstConsumer` means the claim binds only after a pod using it is scheduled:

```console
$ kubectl get storageclass <class> -o jsonpath='{.volumeBindingMode}'
```

## Access Checks

Every request you make is checked against the cluster's authorization rules, usually role-based access control (RBAC). These commands tell you what you, or a workload's service account, may do. [The Kubernetes Security manual](/docs/kubernetes_security/) covers designing roles and auditing who holds them.

Ask whether you may do something:

```console
$ kubectl auth can-i create deployments -n <namespace>
```

List everything you may do in a namespace:

```console
$ kubectl auth can-i --list -n <namespace>
```

Ask on behalf of a service account (needs permission to impersonate):

```console
$ kubectl auth can-i get pods --as=system:serviceaccount:<namespace>:<serviceaccount> -n <namespace>
```

Ask the server who it thinks you are:

```console
$ kubectl auth whoami
```

## Cluster State and Backups

Everything `kubectl` shows you lives in etcd. A cluster you run yourself needs etcd snapshots on a schedule, copied off the control plane, because a snapshot is the only way back from losing the control plane's disks. [The etcd manual](/docs/etcd/) covers taking and restoring them on kubeadm and k3s. Snapshots restore the whole cluster to one point in time; to back up and restore individual namespaces and their volumes, use [Velero](/docs/velero/). Managed services such as EKS, GKE and AKS run etcd for you and do not expose it.

## Changes to Watch in v1.37

Each Kubernetes minor release deprecates or removes something you may rely on. These are the changes in v1.37 and the announced v1.38 plans that touch the commands and nodes in this manual. Read the full release notes before you upgrade a cluster.

| Change | What To Do |
| --- | --- |
| `kubectl run --filename` (`-f`) is deprecated in v1.37 | Build pods with `kubectl run <name> --image=...`, or `kubectl apply -f` for a manifest. |
| `kubectl debug --profile=legacy` is deprecated, removal planned for v1.39 | Use `general` (the default) or a narrower profile. |
| `kubectl autoscale --cpu-percent` is deprecated | Use `--cpu=80%`. |
| The Endpoints API is deprecated since v1.33 | Read and write EndpointSlices. |
| kube-proxy `ipvs` mode is deprecated in v1.37; disabled by default by v1.40, removed by v1.43 | Move to `nftables` or `iptables` mode, or a plugin that replaces kube-proxy. |
| kube-dns is deprecated; no new packages expected after v1.40 | Run CoreDNS. |
| Since v1.35 the kubelet refuses to start on cgroup v1 nodes unless `failCgroupV1: false` is set | Move nodes to a cgroup v2 distribution; treat the override as temporary. |
| Static pods can no longer reference Secrets or ConfigMaps in v1.37 | Put the values in files on the node. |
| v1.38 (planned) removes the `KUBECTL_REMOTE_COMMAND_WEBSOCKETS` and `KUBECTL_PORT_FORWARD_WEBSOCKETS` opt-outs | Remove them from scripts; `kubectl exec`, `cp` and `port-forward` use WebSockets and fall back to SPDY on their own. |
| v1.38 (planned) makes the kubelet read the cgroup driver from the container runtime and reject `cgroupDriver` in its configuration | Upgrade the container runtime to a version that reports its cgroup driver before you upgrade nodes. |

Check which mode kube-proxy runs in:

```console
$ kubectl -n kube-system get configmap kube-proxy -o jsonpath='{.data.config\.conf}' | grep 'mode:'
```

## When It Breaks

When something is broken and you know nothing yet, run these three commands in order, then go to the section that matches the status you see.

List pods with status, restarts and node placement:

```console
$ kubectl get pods -o wide -n <namespace>
```

Read the events for the worst-looking pod:

```console
$ kubectl describe pod <pod> -n <namespace>
```

Read the log of the previous, crashed container instance:

```console
$ kubectl logs <pod> -n <namespace> --previous
```

| Status | Go To |
| --- | --- |
| `Pending` | [Pod Stuck Pending](#pod-stuck-pending) |
| `CrashLoopBackOff` | [Pod Keeps Restarting](#pod-keeps-restarting-crashloopbackoff) |
| `ImagePullBackOff`, `ErrImagePull` | [Image Will Not Pull](#image-will-not-pull-imagepullbackoff) |
| `OOMKilled` in last state | [Container Killed for Memory](#container-killed-for-memory-oomkilled) |
| `Running` but unreachable | [Service Unreachable](#service-unreachable) |
| Node `NotReady` | [Node NotReady](#node-notready) |

### Pod Stuck Pending

Symptom: the pod never leaves `Pending`; events show `FailedScheduling` with a reason such as `Insufficient cpu`, `Insufficient memory`, or `node(s) had untolerated taint`. The scheduler found no node that fits the pod's requests, taints, node selector or volume constraints. A pod waiting on an unbound claim also stays `Pending`; see [PVC Stuck Pending](#pvc-stuck-pending).

Read the scheduler's reason:

```console
$ kubectl describe pod <pod> -n <namespace>
```

Compare it with what the nodes have; `Allocated resources` shows how much of each node is already requested:

```console
$ kubectl describe nodes
```

If the requests exceed what any node can offer, lower them:

```console
$ kubectl patch deployment <name> --type merge -p '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"requests":{"cpu":"250m","memory":"256Mi"}}}]}}}}'
```

For a taint, either add a toleration to the pod or remove the taint from the node, as shown in [Nodes](#nodes).

### Pod Keeps Restarting (CrashLoopBackOff)

Symptom: status `CrashLoopBackOff`, restarts climbing; the container exits shortly after it starts and the kubelet waits longer before each restart.

Read why the last instance died:

```console
$ kubectl logs <pod> --previous
```

Check the exit code and reason:

```console
$ kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[0].lastState.terminated}'
```

Exit code 1 or another small number is the application failing, usually on bad configuration or a missing dependency, and the log says which. Exit code 137 is a kill signal, usually from a memory limit or a failing liveness probe; `describe` shows `Liveness probe failed` events when the probe is the cause. If the entrypoint itself is broken, debug a copy with a shell in its place:

```console
$ kubectl debug <pod> -it --copy-to=<debug-pod> --container=<container> -- sh
```

### Image Will Not Pull (ImagePullBackOff)

Symptom: status `ImagePullBackOff` or `ErrImagePull`; events show `manifest unknown`, `pull access denied`, or a registry timeout.

Read the exact pull error:

```console
$ kubectl describe pod <pod> -n <namespace>
```

Check the image reference for a typo or a missing tag:

```console
$ kubectl get pod <pod> -o jsonpath='{.spec.containers[*].image}'
```

`manifest unknown` is a wrong tag or name. A timeout is the node failing to reach the registry: DNS, a proxy, or a disconnected site without a local mirror (see [the Harbor manual](/docs/harbor/)). `pull access denied` is missing credentials. For a private registry, create a pull secret:

```console
$ kubectl create secret docker-registry regcred --docker-server=<registry> --docker-username=<user> --docker-password=<password> -n <namespace>
```

Attach it to the namespace's default service account so every pod there uses it:

```console
$ kubectl patch serviceaccount default -n <namespace> -p '{"imagePullSecrets":[{"name":"regcred"}]}'
```

### Container Killed for Memory (OOMKilled)

Symptom: restarts with last state `OOMKilled` and exit code 137; the kernel killed the container when it reached its memory limit.

Confirm the kill reason:

```console
$ kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[*].lastState.terminated.reason}'
```

Compare actual use against the limit:

```console
$ kubectl top pod <pod> --containers
```

If the application needs more memory, raise the limit; if its use keeps growing until it dies, it is leaking, and a higher limit only delays the kill:

```console
$ kubectl patch deployment <name> --type merge -p '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"limits":{"memory":"1Gi"}}}]}}}}'
```

### Node NotReady

Symptom: `kubectl get nodes` shows `NotReady`; after about five minutes, pods on the node are marked for eviction and their controllers replace them elsewhere.

Read the node conditions and recent events:

```console
$ kubectl describe node <node>
```

On the node itself, check the kubelet:

```console
$ systemctl status kubelet
```

Read the kubelet's recent log for the reason it is failing:

```console
$ sudo journalctl -u kubelet --since "15 min ago"
```

The usual causes, in order: the kubelet stopped or cannot reach the API server; the container runtime is down (check `systemctl status containerd`); the kubelet's client certificate expired; or, after an upgrade to v1.35 or later, the node still uses cgroup v1 and the kubelet refuses to start. Restart the kubelet once the cause is fixed:

```console
$ sudo systemctl restart kubelet
```

`DiskPressure`, `MemoryPressure` or `PIDPressure` conditions mean the node needs space, memory or processes freed, not a kubelet restart. [The Linux and systemd manual](/docs/linux_systemd/) covers reading the journal and unit state.

### Service Unreachable

Symptom: connections to the Service time out or are refused while the pods look `Running`.

Check for ready backends; an EndpointSlice with no addresses is the tell:

```console
$ kubectl get endpointslices -n <namespace> -l kubernetes.io/service-name=<service>
```

Compare the Service selector with the labels on the pods it should match:

```console
$ kubectl describe svc <service> -n <namespace>
```

Bypass the Service to prove the pod itself answers:

```console
$ kubectl port-forward pod/<pod> 8080:<container-port>
```

The three usual causes: a selector that matches no pods, a `targetPort` that misses the container port, and a failing readiness probe. If the pod answers through port-forward and the EndpointSlice lists it, look for a NetworkPolicy that blocks the caller.

### DNS Failing

Symptom: pods resolve nothing, with errors such as `no such host` for names that exist.

Test from inside the cluster:

```console
$ kubectl run dnstest --rm -it --restart=Never --image=registry.k8s.io/e2e-test-images/agnhost:2.39 --command -- nslookup kubernetes.default.svc.cluster.local
```

Check the DNS pods; CoreDNS keeps the `k8s-app=kube-dns` label for compatibility:

```console
$ kubectl get pods -n kube-system -l k8s-app=kube-dns
```

Read their logs for errors:

```console
$ kubectl logs -n kube-system -l k8s-app=kube-dns --tail=50
```

Restart CoreDNS if it is wedged:

```console
$ kubectl rollout restart deployment/coredns -n kube-system
```

If CoreDNS is healthy but one namespace cannot resolve, a default-deny egress NetworkPolicy is blocking port 53; the Kubernetes Security manual shows the policy that allows it.

### PVC Stuck Pending

Symptom: the claim stays `Pending`; events show `no persistent volumes available` or `waiting for first consumer to be created before binding`.

Read the claim's events:

```console
$ kubectl describe pvc <claim> -n <namespace>
```

Check that a default StorageClass exists:

```console
$ kubectl get storageclass
```

`waiting for first consumer` is not an error: the class uses `WaitForFirstConsumer` and binds when a pod using the claim is scheduled. For `no persistent volumes available`, a claim with no class and no default class can only bind to a PV you create by hand. On dynamic provisioning, check the provisioner's pods, then mark a class as the default:

```console
$ kubectl patch storageclass <class> -p '{"metadata":{"annotations":{"storageclass.kubernetes.io/is-default-class":"true"}}}'
```

### Context or Auth Errors

Symptom: `The connection to the server localhost:8080 was refused` (no kubeconfig loaded), `error: You must be logged in to the server (Unauthorized)` (expired or wrong credentials), or `x509: certificate signed by unknown authority` (wrong CA for this cluster).

Check which context you are using:

```console
$ kubectl config current-context
```

Inspect that context's cluster, user and namespace:

```console
$ kubectl config view --minify
```

Switch to the right context, or renew the credentials the context uses: a client certificate, a token, or an exec plugin that logs you in. For `localhost:8080`, `kubectl` found no kubeconfig at all; set `KUBECONFIG` or pass `--kubeconfig <path>`.

### API Server Unreachable

Symptom: every `kubectl` command hangs or fails with `Unable to connect to the server`, a timeout, or connection refused.

Confirm the address `kubectl` is dialing:

```console
$ kubectl cluster-info
```

Probe the API server's port directly. Any HTTP answer, even `401` on a cluster with anonymous access turned off, proves the server is listening:

```console
$ curl -k https://<apiserver>:6443/livez
```

If the port answers and your credentials work, check readiness in detail (quote the path so your shell does not treat `?` as a wildcard):

```console
$ kubectl get --raw '/readyz?verbose'
```

A dead port means the control plane or your path to it is down: check the VPN or tunnel first, then the control plane node, then the API server's static pod or service on it. If `readyz` reports `etcd` failing, go to [the etcd manual](/docs/etcd/).

## Quick Reference

| Task | Command |
| --- | --- |
| Client and server versions | `kubectl version` |
| Active context | `kubectl config current-context` |
| Set default namespace | `kubectl config set-context --current --namespace=<ns>` |
| Resource types | `kubectl api-resources` |
| Field documentation | `kubectl explain <resource>.<field>` |
| Pods everywhere, with nodes | `kubectl get pods -A -o wide` |
| Full object | `kubectl get <kind> <name> -o yaml` |
| Summary with events | `kubectl describe <kind> <name>` |
| Recent warnings | `kubectl events -A --types=Warning` |
| Preview a change | `kubectl diff -f <file>` |
| Apply a change | `kubectl apply -f <file>` |
| Generate a manifest | `kubectl create <kind> ... --dry-run=client -o yaml` |
| Watch a rollout | `kubectl rollout status deployment/<name>` |
| Roll back | `kubectl rollout undo deployment/<name>` |
| Restart pods | `kubectl rollout restart deployment/<name>` |
| Scale | `kubectl scale deployment/<name> --replicas=<n>` |
| Autoscale | `kubectl autoscale deployment <name> --min=2 --max=10 --cpu=80%` |
| Log of the crashed instance | `kubectl logs <pod> --previous` |
| Shell in a container | `kubectl exec -it <pod> -- sh` |
| Debug container | `kubectl debug <pod> -it --image=busybox:1.37 --target=<container>` |
| Node shell | `kubectl debug node/<node> -it --image=busybox:1.37` |
| Port forward | `kubectl port-forward svc/<service> 8080:80` |
| Drain a node | `kubectl drain <node> --ignore-daemonsets --delete-emptydir-data` |
| Service backends | `kubectl get endpointslices -l kubernetes.io/service-name=<service>` |
| Resource use | `kubectl top pod -A --sort-by=memory` |
| Permission check | `kubectl auth can-i <verb> <resource> -n <ns>` |
| API server readiness | `kubectl get --raw '/readyz?verbose'` |

| Status Or Code | Meaning |
| --- | --- |
| `Pending` | Not scheduled yet, or waiting on a volume |
| `CrashLoopBackOff` | Container exits repeatedly; read `logs --previous` |
| `ImagePullBackOff` | Image name, tag, credentials or registry reach |
| Exit code 137 | Killed: memory limit or failed liveness probe |
| `NotReady` node | Kubelet, runtime, certificate or cgroup problem on the node |
| Empty EndpointSlice | No ready pods match the Service selector |

## Sources

- [https://kubernetes.io/releases/](https://kubernetes.io/releases/) (supported release lines, v1.37.4 on 2026-12-08, end-of-life dates)
- [https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/](https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/) (v1.37 deprecations: kubectl run -f, ipvs mode, kube-dns, static pod references, cgroup v1; KYAML and metrics.k8s.io stable)
- [https://kubernetes.io/blog/2026/11/23/kubernetes-v1-38-sneak-peek/](https://kubernetes.io/blog/2026/11/23/kubernetes-v1-38-sneak-peek/) (v1.38 date and planned removals: WebSocket opt-out variables, cgroup driver from the runtime)
- [https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/](https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/) (kubectl download, checksum, install, version skew)
- [https://kubernetes.io/docs/concepts/overview/components/](https://kubernetes.io/docs/concepts/overview/components/) (control plane and node components)
- [https://kubernetes.io/docs/reference/kubectl/generated/](https://kubernetes.io/docs/reference/kubectl/generated/) (kubectl command reference: get, events, debug profiles, autoscale --cpu, drain, auth)
- [https://kubernetes.io/docs/tasks/debug/debug-application/](https://kubernetes.io/docs/tasks/debug/debug-application/) (pod and Service debugging)
- [https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/) (DNS debugging, agnhost test image)
- [https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/) (EndpointSlices, Endpoints deprecation)
- [https://kubernetes.io/docs/tasks/administer-cluster/safely-drain-node/](https://kubernetes.io/docs/tasks/administer-cluster/safely-drain-node/) (cordon, drain, PodDisruptionBudgets)
- [https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/) (readiness versus liveness probe behavior)
- [https://kubernetes.io/docs/tasks/configure-pod-container/security-context/](https://kubernetes.io/docs/tasks/configure-pod-container/security-context/) (`runAsNonRoot` and `allowPrivilegeEscalation`)
- [https://github.com/nginx/docker-nginx-unprivileged](https://github.com/nginx/docker-nginx-unprivileged) (the non-root nginx image used in the Deploy a Workload example)

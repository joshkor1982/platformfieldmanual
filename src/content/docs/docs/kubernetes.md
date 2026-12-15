---
title: "Kubernetes Field Manual"
description: "The core Kubernetes objects and kubectl: install, contexts, reading and changing objects, rollouts, debugging pods and nodes, and cluster triage by symptom."
sidebar:
  label: "Kubernetes"
  order: 7
---

Download the [Kubernetes PDF](/field-manuals/kubernetes.pdf) for offline use, the [EPUB](/field-manuals/epub/kubernetes.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubernetes-field-manual).

## About This Manual

Use `kubectl` to inspect, deploy and troubleshoot workloads on an existing Kubernetes cluster. This manual introduces the core objects, then covers changes, rollouts, pod debugging and node maintenance. It leaves out building a cluster, role-based access control (RBAC) and Pod Security design ([the Kubernetes Security manual](/docs/kubernetes_security/)), etcd operation and backup ([the etcd manual](/docs/etcd/)), packaging apps as charts ([the Helm manual](/docs/helm/)), and container networking plugins such as [Cilium](/docs/cilium/). You need access to a cluster and a basic understanding of container images, which [the Docker manual](/docs/docker/) covers.

It was written against **Kubernetes v1.37**; the newest patch on 2026-12-09 is v1.37.4, released 2026-12-08. The supported release lines on that date are v1.35, v1.36 and v1.37, and v1.38 is planned for 2026-12-16. `kubectl` works against a control plane within one minor version in either direction, so a v1.37 client talks to v1.36, v1.37 and v1.38 clusters. Commands were checked against the official `kubectl` reference and release notes, most recently on 2026-12-12, and version-dependent behavior is flagged inline.

## What It Is

Kubernetes runs containers across a group of machines and keeps them running. You tell it what you want, for example "three copies of this web image, reachable on port 80", and it works continuously to make the cluster match. If a container crashes or a machine dies, Kubernetes notices the difference between what you asked for and what exists and starts a replacement. This loop of comparing desired state with actual state and closing the gap is called reconciliation, and it is the idea behind everything else in this manual.

A cluster has two halves:

- **The control plane** decides what should run. The **kube-apiserver** is the single entry point: every read and every change, from you or from inside the cluster, is an HTTPS request to it, by default on port 6443. **etcd** stores the cluster's state. The **kube-scheduler** picks a node for each new pod. The **kube-controller-manager** runs the controllers that do the reconciling.
- **Nodes** run the work. On each node the **kubelet** starts and watches containers through a **container runtime** such as [containerd](/docs/containerd/), and **kube-proxy** (or a networking plugin that replaces it) routes Service traffic to the right pods.

The figure shows who connects to whom: every arrow ends at the API server, except the API server's own connection to etcd and the kubelet's call to the container runtime on its node.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/kubernetes-light.svg" alt="A Kubernetes cluster in three lanes: you, the control plane, and each worker node. You send kubectl requests over HTTPS to the API server in the control plane, on port 6443. The API server is the only component that reads and writes etcd. The scheduler and the controller manager watch the API server and write their decisions back to it. On each worker node the kubelet watches the API server for pods assigned to its node and starts them through the container runtime." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/kubernetes-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Nothing talks to etcd except the API server, and nothing on a worker node takes orders from the scheduler directly. Every component, including you, reads and writes cluster state through the API server on port 6443.</figcaption>
</figure>

You never start a container directly. You create **objects**, records in the API that describe what you want, and controllers act on them. Every object has a kind and metadata: a name, usually a **namespace** (a named group of objects, used to separate teams or apps), and optional **labels** (key-value tags used to select groups of objects). Many objects, including the workload kinds, also have a `spec` that you write and a `status` that Kubernetes writes. Other kinds use different fields; for example, a ConfigMap stores its configuration under `data` or `binaryData`. Run `kubectl explain` on the kind you are editing to see its fields.

| Object | What It Is |
| --- | --- |
| Pod | One or more containers that share a network address and run on one node. The smallest thing Kubernetes runs. |
| Deployment | Keeps a set number of identical pods running and replaces them gradually when you change the image. It does this through a ReplicaSet, one per version of the pod template. |
| StatefulSet | Like a Deployment, but each pod keeps a stable name and its own storage. For databases and other stateful apps. |
| DaemonSet | Runs one pod on every node, or every matching node. For log shippers and node agents. |
| Job, CronJob | Runs pods to completion once, or on a schedule. |
| Service | A stable virtual IP address and DNS name in front of a changing set of pods, chosen by label. |
| EndpointSlice | The pod addresses behind a Service, with each endpoint's `ready`, `serving` and `terminating` conditions, kept up to date by a controller. A Service can have several slices. |
| ConfigMap, Secret | Configuration and credentials, mounted into pods as files or environment variables. [The Secrets manual](/docs/secrets/) covers Secrets in depth. |
| PersistentVolumeClaim | A request for storage. A StorageClass says how to create the volume that satisfies it. |
| Node | A machine in the cluster, registered by its kubelet. |

A small web app shows how the objects fit together. This file describes a Deployment that keeps two pods of the nginx web server running, and a Service that gives them one address:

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
- `<2>` The kubelet runs this check, and the Service sends the pod traffic only after it passes. A pod that is running but not ready gets no Service traffic.
- `<3>` The Service sends traffic to every ready pod carrying this label, in this namespace.

If you delete one of these pods, the ReplicaSet behind the Deployment sees one pod missing and creates a replacement within seconds. That is reconciliation. After you install `kubectl` in the next section, [Deploy a Workload](#deploy-a-workload) applies a fuller version of this example and shows the replacement happen.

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

## Choose the Cluster and Namespace

Before `kubectl` can do anything, it needs to know which cluster to talk to, as whom, and in which namespace. `kubectl` reads these connection details from a kubeconfig file, `~/.kube/config` by default or the files named in the `KUBECONFIG` variable. A kubeconfig holds clusters (the API server address and the certificate authority (CA) certificate that proves the server is genuine), users (credentials) and contexts. A context binds one cluster, one user and a default namespace under one name, for example `staging-admin`. Check the active context before every destructive command, because the same command against the wrong context changes the wrong cluster. If you do not have a usable file yet, start with [Set Up a Missing Kubeconfig](#set-up-a-missing-kubeconfig).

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

Most commands in this manual also take `-n <namespace>` to work in another namespace for one command, and `-A` (all namespaces) to list across every namespace. Without `-n`, a command uses the context's default namespace, which is `default` unless you set another.

### Set Up a Missing Kubeconfig

Get a personal kubeconfig from your cluster administrator, or generate it with your provider's documented login command. The cloud-specific steps are in [AWS](/docs/aws/), [Azure](/docs/azure/) and [Google Cloud](/docs/gcp/). Install any credential plugin that the provider requires. Use only a trusted file: kubeconfig can invoke a credential program and reference local files.

Keep an existing `~/.kube/config`. The examples below use a separate `staging.yaml`; if that name already exists, choose another name and substitute it throughout. On Linux or macOS, prepare a private directory:

```console
$ umask 077
$ mkdir -p "$HOME/.kube"
$ chmod 700 "$HOME/.kube"
```

If you received a kubeconfig file, copy it into place. Replace the source path before running this:

```console
$ cp -i /path/to/received-kubeconfig.yaml "$HOME/.kube/staging.yaml"
$ chmod 600 "$HOME/.kube/staging.yaml"
$ kubectl --kubeconfig "$HOME/.kube/staging.yaml" config get-contexts
```

If the file references certificates or keys by relative path, preserve those files and their relative locations, or use the correct absolute paths. Copying the YAML alone does not copy its dependencies. Select a context from the output with `kubectl --kubeconfig "$HOME/.kube/staging.yaml" config use-context <context>`.

### Create or Modify Connection Entries

If no kubeconfig was supplied, obtain the API server URL, trusted CA and authentication method from the administrator. The following example creates `staging.yaml` for an account that already has an approved client certificate and its private key. Replace every example address and certificate path. For a provider-managed login, keep its generated credential-plugin configuration instead of substituting this certificate example.

```console
$ kubectl --kubeconfig "$HOME/.kube/staging.yaml" config set-cluster staging --server=https://api.staging.example.test:6443 --certificate-authority=/absolute/path/cluster-ca.crt --embed-certs=true
$ kubectl --kubeconfig "$HOME/.kube/staging.yaml" config set-credentials staging-user --client-certificate=/absolute/path/client.crt --client-key=/absolute/path/client.key --embed-certs=true
$ kubectl --kubeconfig "$HOME/.kube/staging.yaml" config set-context staging --cluster=staging --user=staging-user --namespace=default
$ kubectl --kubeconfig "$HOME/.kube/staging.yaml" config use-context staging
$ chmod 600 "$HOME/.kube/staging.yaml"
```

These commands create local entries; they do not issue credentials, create a namespace or grant cluster permissions. Embedding the certificate and key makes this kubeconfig self-contained and sensitive. Keep it out of Git and shared logs. See the [upstream client-certificate workflow](https://kubernetes.io/docs/tasks/access-application-cluster/configure-access-single-cluster/#configure-credentials) if the account still needs a certificate.

To modify an existing file, first make a private backup, choosing a new backup name if necessary:

```console
$ cp -i "$HOME/.kube/staging.yaml" "$HOME/.kube/staging.yaml.bak"
$ chmod 600 "$HOME/.kube/staging.yaml.bak"
```

Use the entry names shown by `config get-contexts`. For example, change the server address for the `staging` cluster and the default namespace for the `staging` context:

```console
$ kubectl --kubeconfig "$HOME/.kube/staging.yaml" config set-cluster staging --server=https://api-new.staging.example.test:6443
$ kubectl --kubeconfig "$HOME/.kube/staging.yaml" config set-context staging --namespace=apps
```

`set-cluster` and `set-context` update the fields you specify. When rotating the CA or client certificate, repeat the corresponding command with the new files and `--embed-certs=true`; keep the authentication method your administrator requires. A new endpoint must present a certificate valid for its hostname and trusted by the configured CA. Fix that trust information instead of disabling TLS verification.

### Select the File and Verify Access

`--kubeconfig` selects one file for one command. To use the separate file for the rest of the current Bash or Zsh session:

```console
$ export KUBECONFIG="$HOME/.kube/staging.yaml"
$ kubectl config current-context
$ kubectl config view --minify
$ kubectl --context staging auth can-i list pods -n default
$ kubectl --context staging get pods -n default
```

Use your actual context and namespace. `yes` from the authorization check means that action is allowed; an empty Pod list can be a successful connection. `Forbidden` points to authorization, while certificate errors, expired credentials and connection timeouts need different fixes. Keep credential output private; `config view --raw` can expose secrets.

For future interactive shells, put the chosen export in `~/.zshrc` for Zsh or the appropriate Bash startup file (`~/.bashrc` for an interactive non-login shell). Edit the existing setting rather than appending duplicates. Remove it and run `unset KUBECONFIG` to return to the default `~/.kube/config` selection.

To read both an existing default file and the separate file on Linux or macOS, use `export KUBECONFIG="$HOME/.kube/config:$HOME/.kube/staging.yaml"`. Windows uses a semicolon separator. The first file's value wins when names collide, including the selected context, so use distinct entry names and an explicit `--context` when needed. Continue using `--kubeconfig` for edits so the destination is unambiguous. The [kubeconfig loading rules](https://kubernetes.io/docs/concepts/configuration/organize-cluster-access-kubeconfig/) explain merging and write destinations.

## Deploy a Workload

This manual does not build a cluster, so there is no Kubernetes install step here. With a cluster and a working context, the job is to run your own app, and that means writing a few objects and applying them. A typical stateless web app needs a Deployment, a Service, and probes. A probe is a check the kubelet runs against the container, for example an HTTP request to `/`, to decide whether the pod can take traffic and whether the container needs a restart. This section builds one complete example and proves that it answers. The sections after it cover reading, changing, scaling and debugging what you deploy this way.

You need permission to create a namespace and objects in it; [Check What You Are Allowed to Do](#check-what-you-are-allowed-to-do) shows how to confirm that.

Save this as `web-deploy.yaml`. It pins the image tag, sets resource requests and limits, runs as a non-root user, and adds both probes:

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
          image: nginxinc/nginx-unprivileged:1.29.8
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

- `<1>` `nginxinc/nginx-unprivileged` is configured to run nginx as a non-root user, with a PID file and temporary paths that user can write, and listens on port 8080. Changing the port alone does not make the stock `nginx` image run as another user, and whether a non-root process can bind port 80 depends on its capabilities and the runtime's network settings. Releases from nginx 1.30.6 (stable) and 1.31.7 (mainline) onward are published as `nginx/nginx-unprivileged`; older tags such as 1.29.8 stay under `nginxinc/nginx-unprivileged`.
- `<2>` A request is the amount of CPU or memory the scheduler reserves for the container when it picks a node; `100m` means one tenth of a CPU core and `64Mi` means 64 mebibytes. A limit is the most the container may use. This example sets no CPU limit, so the pod can use spare CPU on the node. It does set a memory limit, because without one a single pod can use all of its node's memory and starve the other pods there. A container that goes over its memory limit is killed; see [Container Killed for Memory](#container-killed-for-memory-oomkilled).
- `<3>` The readiness probe decides whether the pod receives Service traffic right now. A short initial delay is fine here because this image starts in well under two seconds.
- `<4>` The liveness probe decides whether the kubelet restarts the container. Choose its timing from the application's measured startup and recovery behavior. This lab image starts fast, so a five-second initial delay is enough. An application with slow or variable startup needs a startup probe with its own failure budget, which holds off the liveness probe until the application has started; readiness does not postpone liveness checks. See [Pod Keeps Restarting](#pod-keeps-restarting-crashloopbackoff) for what happens when this probe fails.

Apply it:

```console
$ kubectl apply -f web-deploy.yaml
```

Wait for the rollout to finish:

```console
$ kubectl rollout status deployment/web -n pfm-web
```

Confirm both pods are ready. Each pod shows `1/1` in the `READY` column and `Running` in the `STATUS` column:

```console
$ kubectl get pods -n pfm-web -o wide
```

Prove the Service answers, from a temporary pod inside the cluster. The command prints the HTML of the nginx welcome page, then deletes the temporary pod:

```console
$ kubectl run nettest --rm -it --restart=Never --image=busybox:1.37 -n pfm-web -- wget -qO- --timeout=3 http://web/
```

Now watch reconciliation happen. Delete one of the two pods, using a name from the `get pods` output:

```console
$ kubectl delete pod <pod> -n pfm-web
```

List the pods again. A new pod with a different name is already starting, and the Deployment is back to two pods within seconds:

```console
$ kubectl get pods -n pfm-web
```

Treat this manifest as a lab starting point. A workload bound for production adds a PodDisruptionBudget (an object that limits how many of its pods may be down at once during maintenance; see [Maintain Nodes](#maintain-nodes)), reads its credentials from a Secret instead of storing them in the image ([the Secrets manual](/docs/secrets/) covers how), and serves HTTPS with TLS (Transport Layer Security) instead of plain HTTP ([the TLS Certificates manual](/docs/tls_certificates/) covers issuing the certificate).

:::caution
Deleting a namespace deletes every object in it. That includes its PersistentVolumeClaims, and with them any volume whose reclaim policy is `Delete`.
:::

Delete the namespace when you are done with the example:

```console
$ kubectl delete namespace pfm-web
```

## Find Resource Types and Objects

With a workload running, the next questions are what kinds of objects the cluster supports, what each kind can contain, and how to find the objects you need. Every kind of object is a resource type. Resource types are grouped into API groups, for example `apps` for Deployments and `batch` for Jobs. Add-ons extend the list with custom resource definitions (CRDs), which define new kinds such as a Certificate or an Application. These commands list the types and explain their fields from the cluster's own schema, which works with no internet access. After that, `kubectl get` lists the objects of one type and narrows the list.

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

List pods sorted by age, with the newest last:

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

## Read Objects and Events

Once you have found an object, you read it at one of three levels of detail: `describe` for a human summary with recent events, `get -o yaml` for the full stored object, and JSONPath (a syntax for picking fields out of a JSON document) or custom columns for one field across many objects.

Print an object with its conditions, related state and events:

```console
$ kubectl describe deployment <name> -n <namespace>
```

Print the full live object as stored in the API:

```console
$ kubectl get deployment <name> -n <namespace> -o yaml
```

Since v1.37, `-o kyaml` prints the same object in KYAML, a stricter subset of YAML that quotes values so they cannot be misread (for example, `no` read as `false`); every KYAML file is also valid YAML.

Extract one field with JSONPath, here the first container image:

```console
$ kubectl get deployment <name> -o jsonpath='{.spec.template.spec.containers[0].image}'
```

Build your own table with custom columns:

```console
$ kubectl get pods -o 'custom-columns=NAME:.metadata.name,NODE:.spec.nodeName,IMAGE:.spec.containers[0].image'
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

## Create and Change Objects

After reading an object, you often need to change it. There are two ways to change a cluster. The declarative way keeps manifests in files, ideally in git, and applies them; the files stay the record of what should exist. The imperative way runs a command that changes one thing now. Use declarative changes for anything you want to keep, and imperative commands for emergencies and for generating manifests. [The Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/) cover applying manifests from git automatically.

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

Patch one field with a merge patch, a partial object that the API server merges into the live one:

```console
$ kubectl patch deployment <name> --type merge -p '{"spec":{"replicas":3}}'
```

Patch a list element with a JSON patch, a list of operations on field paths. Use it when a merge patch would replace a whole list:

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

## Roll Out and Roll Back a Change

Changing a Deployment's pod template, usually the image, starts a rollout: the Deployment creates a new ReplicaSet, scales it up and scales the old one down, a few pods at a time, waiting for new pods to become ready. Each rollout is recorded as a numbered revision, so you can go back to an earlier one. These commands start, watch, inspect and reverse that process.

Change the image of one container, which starts a rollout. Prefer editing the manifest and applying it, so the file stays the record; use this command when you need the change now:

```console
$ kubectl set image deployment/<name> <container>=<image>
```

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
Undo replaces the running pod template with an older one and replaces every pod. Confirm the target revision with the history command first.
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

Once a workload runs the right version, the next question is how many copies of it run. Scaling changes how many pods a workload runs, either by hand or automatically with a HorizontalPodAutoscaler (HPA), which adjusts the replica count from observed load.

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

`--cpu` and `--memory` accept a percentage of the request or an absolute quantity such as `500m`. The older `--cpu-percent` flag is deprecated; you will still see it in older guides. CPU and memory targets need [metrics-server](https://github.com/kubernetes-sigs/metrics-server) installed. metrics-server is a cluster add-on that collects CPU and memory use from every kubelet and serves it through the `metrics.k8s.io` API, which became stable in v1.37.

Check what the autoscaler is doing. The `TARGETS` column shows current use against the target, for example `cpu: 45%/80%`. A value such as `cpu: <unknown>/80%` means the autoscaler gets no metrics (see [`kubectl top` Says Metrics API Not Available](#kubectl-top-says-metrics-api-not-available)):

```console
$ kubectl get hpa -n <namespace>
```

## Debug a Pod

When a pod misbehaves, you read its logs, run commands inside it, reach it over a forwarded port, or attach a debug container with the tools the image lacks. Work in that order, because each step costs more than the one before. If you do not yet know which pod is the problem, start at [When It Breaks](#when-it-breaks).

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

Read the last hour of logs from every container in every pod of a workload. Only logs the nodes still hold are available; logs from deleted pods or rotated files may be gone:

```console
$ kubectl logs deployment/<name> --all-pods=true --all-containers=true --since=1h -n <namespace>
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

## Maintain Nodes

Pods are not the only thing that needs care; the machines under them do too. Node work is maintenance: take a node out of service, move its pods elsewhere, fix or upgrade it, and bring it back. Cordoning stops new pods from landing on a node. Draining also evicts the pods already there, which means asking the API server to delete each pod so its controller recreates it on another node. Draining respects PodDisruptionBudgets (PDBs), the objects that cap how many pods of an app may be down at once. If a drain never finishes, see [Drain Never Finishes](#drain-never-finishes).

List nodes with addresses, versions and runtime:

```console
$ kubectl get nodes -o wide
```

Mark a node unschedulable before maintenance:

```console
$ kubectl cordon <node>
```

:::caution
Drain evicts every evictable pod on the node. Pods using `emptyDir` volumes (scratch space on the node) lose that data, and `--force` deletes bare pods (pods that no controller manages) that nothing will recreate.
:::

Drain a node for maintenance:

```console
$ kubectl drain <node> --ignore-daemonsets --delete-emptydir-data --force --grace-period=60 --timeout=5m
```

Return the node to service after the work is done:

```console
$ kubectl uncordon <node>
```

A taint keeps pods off a node unless they carry a matching toleration. For example, a taint `gpu=true:NoSchedule` keeps ordinary pods off a GPU node, and only pods that tolerate `gpu=true` schedule there. Taint a node so only tolerating pods schedule there:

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

## Check Services and Network Paths

Pods that run but cannot be reached are the next common problem. A Service gives a set of pods one stable address, and cluster DNS gives the Service a name: `<service>.<namespace>.svc.cluster.local`, served by CoreDNS ([the CoreDNS manual](/docs/coredns/)). Start Service troubleshooting with its endpoints, because a Service with no ready backends looks like a network failure from the caller's side.

List Services everywhere:

```console
$ kubectl get svc -A
```

Show every EndpointSlice behind one Service, with each endpoint's address and its `ready`, `serving` and `terminating` conditions. Compare the addresses and ports with the pods; an endpoint listed with `ready: false` does not receive ordinary Service traffic:

```console
$ kubectl get endpointslices -n <namespace> -l kubernetes.io/service-name=<service> -o yaml
```

:::note
The Endpoints API is deprecated since v1.33. Read EndpointSlices instead; they carry the same addresses plus per-port and per-zone detail. `kubectl get endpoints` still works and prints a deprecation warning.
:::

Describe a Service to see its selector and ports:

```console
$ kubectl describe svc <service> -n <namespace>
```

Test cluster DNS from a temporary pod, using the test image the Kubernetes DNS debugging guide uses; `--command` runs `nslookup` in place of the image's own entrypoint:

```console
$ kubectl run dnstest --rm -it --restart=Never --image=registry.k8s.io/e2e-test-images/agnhost:2.39 --command -- nslookup <service>.<namespace>.svc.cluster.local
```

Test raw reachability to a Service port from a temporary pod:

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

## Check Storage Claims

Pods that keep data, such as databases, need storage that survives a pod restart. Pods get durable storage by claiming it. A PersistentVolumeClaim (PVC) asks for a size and access mode; a PersistentVolume (PV) is the actual volume; a StorageClass names the provisioner that creates PVs on demand. These commands show where in that chain a claim is stuck.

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

## Check What You Are Allowed to Do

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

## Back Up Cluster State

etcd, the key-value database of the control plane, stores the Kubernetes API objects and their metadata. It does not hold container logs, which the kubelet reads from files on each node, or the application data in persistent volumes. A cluster you run yourself needs etcd snapshots on a schedule, copied off the control plane and tested by restoring them, because a snapshot is the only way back from losing the control plane's disks. Back up application data, external services and any logs you must keep separately. [The etcd manual](/docs/etcd/) covers taking and restoring them on kubeadm and k3s. Snapshots restore the whole cluster to one point in time; to back up and restore individual namespaces and their volumes, use [Velero](/docs/velero/). Managed services such as EKS, GKE and AKS run etcd for you and do not expose it.

## Deprecations to Handle Before You Upgrade

Each Kubernetes minor release deprecates or removes something you may rely on. A deprecated feature still works, often with a warning, until the release that removes it; a removed feature stops working. These are the changes in v1.37 and the announced v1.38 plans that touch the commands and nodes in this manual. Read the full release notes before you upgrade a cluster.

Two node terms appear in the table. kube-proxy modes (`iptables`, `ipvs` and `nftables`) name the Linux kernel feature that kube-proxy uses to route Service traffic. Control groups (cgroups) are the Linux kernel feature that limits a container's CPU and memory; cgroup v2 is the current version and cgroup v1 the old one.

| Change | What To Do |
| --- | --- |
| `kubectl run --filename` (`-f`) is deprecated in v1.37 | Build pods with `kubectl run <name> --image=...`, or `kubectl apply -f` for a manifest. |
| `kubectl debug --profile=legacy` is deprecated, removal planned for v1.39 | Use `general` (the default) or a narrower profile. |
| `kubectl autoscale --cpu-percent` is deprecated | Use `--cpu=80%`. |
| The Endpoints API is deprecated since v1.33 | Read and write EndpointSlices. |
| kube-proxy `ipvs` mode is deprecated in v1.37; disabled by default by v1.40, removed by v1.43 | Move to `nftables` or `iptables` mode, or a plugin that replaces kube-proxy. |
| kube-dns is deprecated; no new packages expected after v1.40 | Run CoreDNS. |
| Since v1.35 the kubelet refuses to start on cgroup v1 nodes unless `failCgroupV1: false` is set | Move nodes to a cgroup v2 distribution; treat the override as temporary. |
| Static pods (pods the kubelet starts from files on the node, without the API server) can no longer reference Secrets or ConfigMaps in v1.37 | Put the values in files on the node. |
| v1.38 (planned) removes the `KUBECTL_REMOTE_COMMAND_WEBSOCKETS` and `KUBECTL_PORT_FORWARD_WEBSOCKETS` opt-outs | Remove them from scripts; `kubectl exec`, `cp` and `port-forward` use WebSockets and fall back to the older SPDY protocol on their own. |
| v1.38 (planned) makes the kubelet read the cgroup driver from the container runtime and reject `cgroupDriver` in its configuration | Upgrade the container runtime to a version that reports its cgroup driver before you upgrade nodes. |

Check which mode kube-proxy runs in:

```console
$ kubectl -n kube-system get configmap kube-proxy -o jsonpath='{.data.config\.conf}' | grep 'mode:'
```

## When It Breaks

This section lists the failures you meet most, named by what you see. When something is broken and you know nothing yet, run these three commands in order, then go to the entry that matches the status you see. For a method that covers the whole platform (hosts, DNS, TLS, storage), see [the Platform Triage manual](/docs/platform_triage/).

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

| What You See | Go To |
| --- | --- |
| `Pending` | [Pod Stuck Pending](#pod-stuck-pending) |
| `CrashLoopBackOff` | [Pod Keeps Restarting](#pod-keeps-restarting-crashloopbackoff) |
| `ImagePullBackOff`, `ErrImagePull` | [Image Will Not Pull](#image-will-not-pull-imagepullbackoff) |
| `CreateContainerConfigError` | [Pod Shows CreateContainerConfigError](#pod-shows-createcontainerconfigerror) |
| `OOMKilled` in last state | [Container Killed for Memory](#container-killed-for-memory-oomkilled) |
| `Terminating` that never ends | [Pod Stuck Terminating](#pod-stuck-terminating) |
| `Running` but unreachable | [Service Unreachable](#service-unreachable) |
| `no such host` inside a pod | [Names Do Not Resolve Inside Pods](#names-do-not-resolve-inside-pods) |
| Node `NotReady` | [Node NotReady](#node-notready) |
| New pods never become ready after a change | [Rollout Never Finishes](#rollout-never-finishes) |
| `kubectl drain` repeats an eviction error | [Drain Never Finishes](#drain-never-finishes) |
| PersistentVolumeClaim `Pending` | [PVC Stuck Pending](#pvc-stuck-pending) |
| `kubectl top` fails, HPA shows `<unknown>` | [`kubectl top` Says Metrics API Not Available](#kubectl-top-says-metrics-api-not-available) |
| `Unauthorized`, `x509`, or `localhost:8080` refused | [Context or Auth Errors](#context-or-auth-errors) |
| Every `kubectl` command hangs or times out | [API Server Unreachable](#api-server-unreachable) |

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

Lower the requests only when measurements show the workload runs with the smaller reservation; otherwise add capacity or change where the pod may run. To lower them, preview the change first. A strategic merge patch changes only the named container's fields and keeps the rest of the pod template. Use the container's real name:

```console
$ kubectl patch deployment <name> --type strategic --dry-run=server -o yaml -p '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"requests":{"cpu":"250m","memory":"256Mi"}}}]}}}}'
```

Apply it when the output shows the image and other containers unchanged:

```console
$ kubectl patch deployment <name> --type strategic -p '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"requests":{"cpu":"250m","memory":"256Mi"}}}]}}}}'
```

For a taint, either add a toleration to the pod or remove the taint from the node, as shown in [Maintain Nodes](#maintain-nodes).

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

A nonzero exit code means the program, or a wrapper script that launched it, reported failure; bad configuration or a missing dependency is common, and the log often says which. Exit codes 137 and 143 commonly correspond to SIGKILL (128 plus signal 9) and SIGTERM (128 plus signal 15), but a program can also return those numbers itself, so the code alone does not prove the signal or its cause. Read it together with the termination `reason`, the events, the previous logs and node evidence. Common causes of 137 are a memory limit or a failing liveness probe, and the kubelet sends SIGTERM first when a liveness probe fails. `describe` shows `Liveness probe failed` events when the probe is the cause; if the app is slow to start, give the probe a longer `initialDelaySeconds`, or add a startup probe, which holds off the liveness probe until the app has started. If the entrypoint itself is broken, debug a copy with a shell in its place:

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

Pods inherit pull secrets from their ServiceAccount only when they are created, and only from their own ServiceAccount. Find the one the workload uses:

```console
$ kubectl get deployment <name> -n <namespace> -o jsonpath='{.spec.template.spec.serviceAccountName}'
```

An empty result means `default`. Show the pull secrets that account already has, because the patch below replaces the whole list:

```console
$ kubectl get serviceaccount <service-account> -n <namespace> -o jsonpath='{.imagePullSecrets}'
```

Add `regcred` to that account. If the account already lists pull secrets, add them to the list in this command too:

```console
$ kubectl patch serviceaccount <service-account> -n <namespace> -p '{"imagePullSecrets":[{"name":"regcred"}]}'
```

Instead of changing the account, you can set `imagePullSecrets` in the workload's pod template. Either way, existing pods keep their old configuration. Recreate them through their controller:

```console
$ kubectl rollout restart deployment/<name> -n <namespace>
```

Confirm that a new pod carries the secret:

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.imagePullSecrets}'
```

### Pod Shows CreateContainerConfigError

Symptom: status `CreateContainerConfigError`; the image pulled, but the kubelet cannot build the container's configuration. Events show a message such as `Error: configmap "<name>" not found`, `Error: secret "<name>" not found`, or `Error: container has runAsNonRoot and image will run as root`.

Read the exact error in the pod's events:

```console
$ kubectl describe pod <pod> -n <namespace>
```

List the ConfigMaps and Secrets that exist in the pod's namespace:

```console
$ kubectl get configmap,secret -n <namespace>
```

The usual causes, in order: a ConfigMap or Secret that the pod references does not exist, or exists in another namespace (a pod can only use ones in its own namespace); the object exists but lacks the referenced key; or `runAsNonRoot: true` is set and the image runs as root. Create the missing object in the pod's namespace or correct the name or key. The kubelet keeps retrying and starts the container once the reference resolves, with no need to delete the pod. For the root-user error, use an image built to run as a non-root user, as the [Deploy a Workload](#deploy-a-workload) example does, or set `runAsUser` to a non-zero user ID that the image supports.

### Container Killed for Memory (OOMKilled)

Symptom: restarts with last state `OOMKilled` and exit code 137. The kernel killed the container, either because it reached its memory limit or because the whole node ran out of memory.

Confirm the kill reason:

```console
$ kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[*].lastState.terminated.reason}'
```

Show current use. After a restart this is the new instance, not the previous instance's peak:

```console
$ kubectl top pod <pod> --containers
```

Confirm whether the kill came from the container's limit or from node-wide memory exhaustion: compare the termination time with the node's events and kernel log, and with your historical memory metrics. Growing caches, a backlog or larger input can exhaust memory as well as a leak, so investigate sustained growth with the application's own profiling before you call it a leak. If the application needs more memory, raise the limit with a strategic merge patch, which keeps the rest of the container's settings:

```console
$ kubectl patch deployment <name> --type strategic -p '{"spec":{"template":{"spec":{"containers":[{"name":"<container>","resources":{"limits":{"memory":"1Gi"}}}]}}}}'
```

### Pod Stuck Terminating

Symptom: a pod shows `Terminating` long after its grace period, which is 30 seconds unless the pod sets `terminationGracePeriodSeconds`.

Find the node the pod runs on:

```console
$ kubectl get pod <pod> -n <namespace> -o wide
```

Check whether that node is `Ready`:

```console
$ kubectl get node <node>
```

Check whether a finalizer is holding the pod. A finalizer is a marker that tells the API server to wait for some controller to finish cleanup before it removes the object:

```console
$ kubectl get pod <pod> -n <namespace> -o jsonpath='{.metadata.finalizers}'
```

The usual causes, in order: the node is down or unreachable, so no kubelet confirms that the containers stopped; or a finalizer waits on a controller that is missing or failing. For a dead node, bring it back, or delete its Node object once you are sure the machine is off, and the pods go with it. For a finalizer, fix or reinstall the controller that owns it.

:::caution
Force deletion removes the pod from the API without confirmation that its containers stopped. For a StatefulSet pod, the replacement can then run beside a copy that is still alive on an unreachable node, with the same identity and storage, which can corrupt data. Force delete only when you know the old pod is gone.
:::

Force delete the pod:

```console
$ kubectl delete pod <pod> -n <namespace> --grace-period=0 --force
```

### Rollout Never Finishes

Symptom: after you change a Deployment, `kubectl rollout status` waits and then prints `error: deployment "<name>" exceeded its progress deadline`. New pods are not ready, and some old pods keep serving.

The Deployment controller gives a rollout 600 seconds by default (`spec.progressDeadlineSeconds`) to make progress. After that it marks the Deployment's `Progressing` condition `False` with reason `ProgressDeadlineExceeded`. It keeps retrying, and it does not roll back on its own.

Read the Deployment's conditions and events:

```console
$ kubectl describe deployment <name> -n <namespace>
```

List the pods of the new and old ReplicaSets with their status:

```console
$ kubectl get pods -n <namespace> -l <label>=<value>
```

The new pods' status names the cause, and each cause has its own entry in this section: a failing readiness probe (pods `Running` but not ready), image pull errors, `CreateContainerConfigError`, `Pending` pods that do not fit on any node, or an app that crashes with its new configuration. If no new pods appear at all, a ResourceQuota or LimitRange (namespace limits on resource use) is usually rejecting them. The `Conditions` list in the `describe` output above then shows `ReplicaFailure` with reason `FailedCreate`, and `kubectl describe rs <replicaset> -n <namespace>` shows the error that names the quota or limit. Fix the cause and apply again. To restore service first, roll back:

```console
$ kubectl rollout undo deployment/<name> -n <namespace>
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

### Drain Never Finishes

Symptom: `kubectl drain` repeats `Cannot evict pod as it would violate the pod's disruption budget` and does not finish. Without `--timeout`, it retries forever; with `--timeout`, it stops with an error when that time runs out.

A PodDisruptionBudget allows no more disruptions for that app. This happens when the app runs exactly as many ready replicas as the budget's `minAvailable`, for example one replica and `minAvailable: 1`, or when some of its pods are already not ready.

List the budgets and their `ALLOWED DISRUPTIONS` column; `0` blocks the drain:

```console
$ kubectl get pdb -A
```

Read which pods one budget covers and how many are healthy:

```console
$ kubectl describe pdb <pdb> -n <namespace>
```

Scale the app up so one pod can go, or fix its unready pods so the budget has room, then run the drain again. If the app owner agrees, lower the budget's `minAvailable` (or raise its `maxUnavailable`) for the maintenance window, and restore it afterwards. Do not force delete the blocked pod to get past the budget: the budget exists to keep that app available.

### Service Unreachable

Symptom: connections to the Service time out or are refused while the pods look `Running`.

Check the backends in every slice for the Service, with their conditions; no endpoints, or endpoints with `ready: false`, means no pod is ready to take the traffic:

```console
$ kubectl get endpointslices -n <namespace> -l kubernetes.io/service-name=<service> -o yaml
```

Compare the Service selector with the labels on the pods it should match:

```console
$ kubectl describe svc <service> -n <namespace>
```

Bypass the Service to prove the pod itself answers:

```console
$ kubectl port-forward pod/<pod> 8080:<container-port>
```

The three usual causes: a selector that matches no pods, a `targetPort` that does not match the container port, and a failing readiness probe. Investigate unready endpoints first. If the pod answers through port-forward and its endpoint is `ready`, check the NetworkPolicies that select the caller and the pod; a policy that blocks the caller is one possible cause to confirm before you change policy.

### Names Do Not Resolve Inside Pods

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

Restart CoreDNS if its pods run but do not answer:

```console
$ kubectl rollout restart deployment/coredns -n kube-system
```

If CoreDNS is healthy but only some workloads cannot resolve, compare their DNS settings (`/etc/resolv.conf` in the pod and the pod's `dnsPolicy`) and their connectivity to the DNS Service, then inspect the NetworkPolicies that select them. A default-deny egress policy without a DNS allowance on port 53 is one possible cause; confirm it before you change policy. [The Kubernetes Security manual](/docs/kubernetes_security/) shows the policy that allows DNS.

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

### `kubectl top` Says Metrics API Not Available

Symptom: `kubectl top` prints `error: Metrics API not available`, and HorizontalPodAutoscalers show `<unknown>` in their `TARGETS` column.

The resource metrics API (`metrics.k8s.io`) is not registered or not healthy. metrics-server is either not installed, still starting, or unreachable from the API server.

Check whether the API is registered, and whether its `AVAILABLE` column says `True`:

```console
$ kubectl get apiservices | grep metrics.k8s.io
```

Check the metrics-server pods:

```console
$ kubectl get pods -n kube-system -l k8s-app=metrics-server
```

Read their log for the reason they fail:

```console
$ kubectl logs -n kube-system deployment/metrics-server --tail=50
```

No API service and no pods means metrics-server is not installed; many clusters do not include it. Install it from the [metrics-server project](https://github.com/kubernetes-sigs/metrics-server). If it was installed in the last minute or two, wait; it needs one collection cycle before `kubectl top` returns data. If the API service shows `False`, the API server cannot reach metrics-server, often because of a NetworkPolicy or a TLS error against the kubelets, and the log names which.

### Context or Auth Errors

Symptom: `The connection to the server localhost:8080 was refused` (no usable API server address), `error: You must be logged in to the server (Unauthorized)` (expired or wrong credentials), or `x509: certificate signed by unknown authority` (wrong CA for this cluster).

Check which context you are using:

```console
$ kubectl config current-context
```

Inspect that context's cluster, user and namespace:

```console
$ kubectl config view --minify
```

Switch to the right context, or renew the credentials the context uses: a client certificate, a token, or an exec plugin (a helper program that `kubectl` runs to fetch a token for you). A request to `localhost:8080` often means `kubectl` has no usable API server address in its effective configuration. The file may be missing, but an empty or incomplete file, or a context that points at a missing cluster entry, gives the same result. Check the selected file or `KUBECONFIG` list, the current context and the cluster it references, then set the correct configuration, as [Choose the Cluster and Namespace](#choose-the-cluster-and-namespace) shows.

### API Server Unreachable

Symptom: every `kubectl` command hangs or fails with `Unable to connect to the server`, a timeout, or connection refused.

Confirm the address `kubectl` connects to:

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

These are the commands and values you come back for. The body sections above explain each one.

| Task | Command |
| --- | --- |
| Client and server versions | `kubectl version` |
| Active context | `kubectl config current-context` |
| Switch context | `kubectl config use-context <context>` |
| Set default namespace | `kubectl config set-context --current --namespace=<namespace>` |
| Resource types | `kubectl api-resources` |
| Field documentation | `kubectl explain <resource>.<field>` |
| Pods everywhere, with nodes | `kubectl get pods -A -o wide` |
| Full object | `kubectl get <kind> <name> -o yaml` |
| Summary with events | `kubectl describe <kind> <name>` |
| Recent warnings | `kubectl events -A --types=Warning` |
| Events for one object | `kubectl events --for pod/<pod> --watch` |
| Preview a change | `kubectl diff -f <file>` |
| Apply a change | `kubectl apply -f <file>` |
| Generate a manifest | `kubectl create <kind> ... --dry-run=client -o yaml` |
| Change an image now | `kubectl set image deployment/<name> <container>=<image>` |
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
| Cordon a node | `kubectl cordon <node>` |
| Drain a node | `kubectl drain <node> --ignore-daemonsets --delete-emptydir-data` |
| Return a node to service | `kubectl uncordon <node>` |
| Disruption budgets | `kubectl get pdb -A` |
| Service backends and conditions | `kubectl get endpointslices -l kubernetes.io/service-name=<service> -o yaml` |
| Resource use | `kubectl top pod -A --sort-by=memory` |
| Permission check | `kubectl auth can-i <verb> <resource> -n <namespace>` |
| Who am I | `kubectl auth whoami` |
| API server readiness | `kubectl get --raw '/readyz?verbose'` |

| Status Or Code | Meaning |
| --- | --- |
| `Pending` | Not scheduled yet, or waiting on a volume |
| `CrashLoopBackOff` | Container exits repeatedly; read `logs --previous` |
| `ImagePullBackOff` | Image name, tag, credentials or registry reach |
| `CreateContainerConfigError` | Missing ConfigMap, Secret or key, or a root image with `runAsNonRoot` |
| Exit code 137 | Commonly SIGKILL, for example a memory limit or failed liveness probe; confirm with the termination reason |
| Exit code 143 | Commonly SIGTERM, for example after a failed liveness probe; confirm with events |
| `ProgressDeadlineExceeded` | Rollout made no progress for 600 seconds (default) |
| `NotReady` node | Kubelet, runtime, certificate or cgroup problem on the node |
| No ready endpoints in any slice | No ready pods match the Service selector |
| `ALLOWED DISRUPTIONS` 0 | A PodDisruptionBudget blocks eviction and drains |

## Sources

- [https://kubernetes.io/releases/](https://kubernetes.io/releases/) (supported release lines, v1.37.4 on 2026-12-08, end-of-life dates)
- [https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/](https://kubernetes.io/blog/2026/08/26/kubernetes-v1-37-release/) (v1.37 deprecations: kubectl run -f, ipvs mode, kube-dns, static pod references, cgroup v1; KYAML and metrics.k8s.io stable)
- [https://kubernetes.io/blog/2026/11/23/kubernetes-v1-38-sneak-peek/](https://kubernetes.io/blog/2026/11/23/kubernetes-v1-38-sneak-peek/) (v1.38 date and planned removals: WebSocket opt-out variables, cgroup driver from the runtime)
- [https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/](https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/) (kubectl download, checksum, install, version skew)
- [https://kubernetes.io/docs/concepts/overview/components/](https://kubernetes.io/docs/concepts/overview/components/) (control plane and node components)
- [https://kubernetes.io/docs/reference/kubectl/generated/](https://kubernetes.io/docs/reference/kubectl/generated/) (kubectl command reference: get, events, debug profiles, autoscale --cpu, drain, auth)
- [https://kubernetes.io/docs/tasks/debug/debug-application/](https://kubernetes.io/docs/tasks/debug/debug-application/) (pod and Service debugging)
- [https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/](https://kubernetes.io/docs/tasks/administer-cluster/dns-debugging-resolution/) (DNS debugging, agnhost test image)
- [https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/) (EndpointSlices, endpoint conditions, Endpoints deprecation)
- [https://kubernetes.io/docs/tasks/manage-kubernetes-objects/update-api-object-kubectl-patch/](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/update-api-object-kubectl-patch/) (a JSON merge patch replaces a whole list; a strategic merge patch merges containers by name)
- [https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/](https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/) (pull secrets on a ServiceAccount apply to new pods, and the patch replaces the whole list)
- [https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/](https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/) (node out-of-memory behavior and the kernel OOM killer)
- [https://kubernetes.io/docs/concepts/cluster-administration/logging/](https://kubernetes.io/docs/concepts/cluster-administration/logging/) (container logs are files on the node, read by the kubelet)
- [https://kubernetes.io/docs/concepts/configuration/configmap/](https://kubernetes.io/docs/concepts/configuration/configmap/) (ConfigMaps use `data` and `binaryData` instead of `spec`)
- [https://kubernetes.io/docs/tasks/administer-cluster/safely-drain-node/](https://kubernetes.io/docs/tasks/administer-cluster/safely-drain-node/) (cordon, drain, PodDisruptionBudgets)
- [https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/) (readiness versus liveness probe behavior)
- [https://kubernetes.io/docs/tasks/configure-pod-container/security-context/](https://kubernetes.io/docs/tasks/configure-pod-container/security-context/) (`runAsNonRoot` and `allowPrivilegeEscalation`)
- [https://github.com/nginx/docker-nginx-unprivileged](https://github.com/nginx/docker-nginx-unprivileged) (the non-root nginx image used in the Deploy a Workload example)
- [https://kubernetes.io/docs/concepts/workloads/controllers/deployment/](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) (`kubectl set image`, `progressDeadlineSeconds` default of 600, the `ProgressDeadlineExceeded` condition and its causes)
- [https://kubernetes.io/docs/concepts/scheduling-eviction/api-eviction/](https://kubernetes.io/docs/concepts/scheduling-eviction/api-eviction/) (evictions blocked by a PodDisruptionBudget)
- [https://kubernetes.io/docs/tasks/run-application/force-delete-stateful-set-pod/](https://kubernetes.io/docs/tasks/run-application/force-delete-stateful-set-pod/) (pods stuck Terminating on an unreachable node, force deletion and its risk)
- [https://github.com/kubernetes-sigs/metrics-server](https://github.com/kubernetes-sigs/metrics-server) (metrics-server install and the `metrics.k8s.io` API)
- [https://github.com/kubernetes/kubernetes/blob/master/pkg/printers/internalversion/printers.go](https://github.com/kubernetes/kubernetes/blob/master/pkg/printers/internalversion/printers.go) (format of the HorizontalPodAutoscaler `TARGETS` column, such as `cpu: 45%/80%`)

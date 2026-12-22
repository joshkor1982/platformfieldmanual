---
title: "Kubernetes Resource Types Field Manual"
description: "A catalog of the built-in Kubernetes resource types: what each one is for, when to choose it over its nearest neighbor, a minimal YAML manifest, and the command that shows its full field reference."
sidebar:
  label: "Kubernetes Resource Types"
  order: 7
---

Download the [Kubernetes Resource Types PDF](/field-manuals/kubernetes_resources.pdf) for offline use, the [EPUB](/field-manuals/epub/kubernetes_resources.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kubernetes-resource-types-field-manual).

## About This Manual

This manual is a catalog of the resource types (also called kinds) that ship with Kubernetes itself, with no add-on installed. For each one it gives what it is for, when you reach for it instead of its nearest neighbor, and a minimal manifest you can start from. It does not repeat every field a kind accepts; `kubectl explain` does that from the cluster's own schema, and each entry here shows the command. It leaves out building a cluster, packaging objects as charts ([the Helm manual](/docs/helm/)), and the broader design of role-based access control and Pod Security beyond the objects themselves ([the Kubernetes Security manual](/docs/kubernetes_security/)). It is for an engineer who already runs `kubectl` against a cluster and needs to decide which object to write next; if you have not run `kubectl` yet, start with [the Kubernetes Field Manual](/docs/kubernetes/), which installs it and covers contexts, rollouts and pod debugging.

It was written against **Kubernetes v1.37**; the newest patch on 2026-12-09 is v1.37.4, released 2026-12-08. The supported release lines on that date are v1.35, v1.36 and v1.37, and v1.38 is planned for 2026-12-16. Fields and API versions were checked against the official Kubernetes API reference and the Gateway API documentation, most recently on 2026-12-20, and version-dependent behavior is flagged inline.

## Purpose and Scope

Every object you create in Kubernetes is an instance of a resource type: a schema the API server knows, such as Pod or Deployment. The resource type decides what fields an object can hold and what, if anything, acts on it. This manual covers the resource types built into Kubernetes; it does not cover resource types that specific add-ons define, except to show how you would find one.

Four fields appear on almost every object. `apiVersion` names the API group and version that defines the kind: a core kind such as Pod uses only a version (`v1`), and a kind added by a named API group uses `<group>/<version>`, for example `apps/v1`. `kind` is the resource type itself; it picks which schema the API server validates the object against. `metadata` holds the object's name, its namespace (defined below), labels (key-value tags used to select groups of objects) and other identifying data; every kind has metadata. `spec` is the state you write, the shape you want; after you create the object, Kubernetes adds a `status` field alongside it with what it actually observed, for example which node a Pod landed on. You never write `status` yourself; you read it with `kubectl get -o yaml` or `kubectl describe`.

A small example shows all four together:

```yaml
apiVersion: v1              # <1>
kind: Pod                   # <2>
metadata:                   # <3>
  name: demo
  namespace: demo
  labels:
    app: demo
spec:                       # <4>
  containers:
  - name: demo
    image: nginx:1.29
    resources:
      requests:
        cpu: "100m"
        memory: "128Mi"
```

- `<1>` `apiVersion` is `v1` here because Pod is a core kind. Deployment, covered below, needs `apps/v1` instead.
- `<2>` `kind` tells the API server this is a Pod, so it checks the object against the Pod schema, not some other kind's.
- `<3>` `metadata.name` must be unique within its namespace. Two objects of different kinds, or the same kind in different namespaces, can share a name.
- `<4>` `spec` describes the one container this Pod runs. After you apply this file, Kubernetes writes a `status` next to `spec` with the pod's phase, its node and its container state; that `status` is not part of the file you wrote.

Not every kind has `spec` and `status`. A ConfigMap, covered later, holds its content under `data` instead, because it is a flat record that nothing reconciles toward a goal, not a workload with a desired and an actual state.

A resource type is either namespaced or cluster-scoped. A namespaced type's objects live inside a namespace, a named partition of the cluster usually used to separate teams or apps; two objects of the same namespaced kind can share a name if they are in different namespaces. A cluster-scoped type's objects have no namespace, and their names are unique across the whole cluster. Namespace itself, Node, PersistentVolume, StorageClass, ClusterRole and ClusterRoleBinding are cluster-scoped; most workload and configuration kinds are namespaced. Each entry below states which its kind is.

The cluster you actually run against always knows more than this manual does: a different Kubernetes version, different add-ons, different custom resource definitions (CRDs, schemas that add new kinds to the API). [Find Resource Types and Objects](/docs/kubernetes/#find-resource-types-and-objects) in the Kubernetes Field Manual covers this in depth: `kubectl api-resources` lists every type the live cluster serves, built in or added by a CRD, and `kubectl explain <kind>.<field>` prints that type's full field tree from the cluster's own schema. Both commands work with no internet access and both reflect the cluster's real version, which can differ from v1.37. Use this manual to decide which type to write and to see its most important fields and common mistakes; use `kubectl explain` for every field, its type and its default.

Each entry below names the kind as it appears in YAML, for example Deployment, not `deployment` or `deployments`. It gives one or two sentences on what the type is for and its nearest alternative, a line with the type's short name (the abbreviation `kubectl get` accepts, when the type has one), whether it is namespaced, and its `apiVersion`; then a minimal manifest, the fields most worth getting right and the mistake people make with them, and the `kubectl explain` command for its full schema.

## Resource Selection Table

Start here when you know what you need to do but not which object does it.

| Need | Resource Type |
| --- | --- |
| Run a stateless service with several interchangeable replicas | Deployment |
| Run a single pod by hand, usually for debugging | Pod |
| See what a Deployment created mid-rollout | ReplicaSet |
| Run a stateful app that needs a stable identity and its own storage per replica | StatefulSet |
| Run one pod per node, or per matching node | DaemonSet |
| Run a task to completion once | Job |
| Run a task on a recurring schedule | CronJob |
| Expose pods inside the cluster behind one stable address | Service |
| Route HTTP traffic in from outside the cluster by host and path | Ingress |
| Route traffic in from outside with a vendor-neutral, role-split API | Gateway and HTTPRoute |
| Control which pods may talk to which, at the network layer | NetworkPolicy |
| See the pod addresses currently backing a Service | EndpointSlice |
| Store non-secret configuration and hand it to pods as files or environment variables | ConfigMap |
| Store credentials, tokens or certificates and hand them to pods | Secret |
| Store a database's data, or any data a pod must keep across restarts | PersistentVolumeClaim and PersistentVolume |
| Say how to provision storage on demand | StorageClass |
| Take a point-in-time copy of a volume | VolumeSnapshot |
| Give a pod an identity to authenticate to the API server | ServiceAccount |
| Grant a set of permissions inside one namespace | Role and RoleBinding |
| Grant a set of permissions across the cluster, or reuse one set of rules across namespaces | ClusterRole and ClusterRoleBinding |
| Partition a cluster into named areas for teams or apps | Namespace |
| Cap the total compute or object count a namespace may use | ResourceQuota |
| Fill in default requests and limits so manifests that omit them still pass a quota | LimitRange |
| Adjust replica count automatically to load | HorizontalPodAutoscaler |
| Guarantee a minimum number of pods stay up during a voluntary disruption | PodDisruptionBudget |
| Decide which pods the scheduler evicts first under resource pressure | PriorityClass |
| Add a new kind the API server does not ship with | CustomResourceDefinition |

## Workload Resources

These resource types decide what containers run, how many copies, and how Kubernetes replaces them.

### Pod

A Pod is one or more containers that share a network address and storage volumes, scheduled together onto one node. It is the smallest unit Kubernetes runs. Write a Pod directly only for a one-off debugging container or a short manual test; for anything that should keep running, use a Deployment, DaemonSet or Job, which create and replace Pods for you.

No short name. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: demo
  namespace: demo
  labels:
    app: demo
spec:
  containers:
  - name: demo
    image: nginx:1.29
    ports:
    - containerPort: 80
    resources:
      requests:
        cpu: "100m"
        memory: "128Mi"
```

- `metadata.name` must be unique in the namespace; a manifest you check in should name it explicitly rather than let `kubectl run` generate one.
- `spec.restartPolicy` defaults to `Always`, which is right for a long-running Pod but wrong for a one-off task; a Job (below) sets it to `Never` or `OnFailure` for you.
- Nothing watches a bare Pod. If its node fails, it is not rescheduled anywhere. Use a controller unless the Pod is genuinely disposable.

Print the full field tree under `spec`, which is where almost everything you tune lives:

```console
$ kubectl explain pod.spec
```

### Deployment

A Deployment keeps a set number of identical pods running and replaces them gradually when you change the pod template, through a ReplicaSet it creates and manages. Choose it over a bare Pod whenever you need more than one copy or want Kubernetes to replace a failed one automatically, and over a StatefulSet when the pods are interchangeable and need no stable identity or per-pod storage.

Short name `deploy`. Namespaced. `apiVersion: apps/v1`.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: demo
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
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
        resources:
          requests:
            cpu: "100m"
            memory: "128Mi"
        readinessProbe:
          httpGet:
            path: /
            port: 80
```

- `spec.selector.matchLabels` must match `spec.template.metadata.labels` exactly and cannot change after creation; a mismatch is rejected at apply time, not silently ignored.
- `spec.strategy` defaults to `RollingUpdate`; set `maxUnavailable` and `maxSurge` under it when the default pace is wrong for the workload.
- Changing `spec.template` creates a new ReplicaSet and scales the old one to zero rather than deleting it, which is what makes `kubectl rollout undo` possible.

Print the full field tree under `spec`:

```console
$ kubectl explain deployment.spec
```

### ReplicaSet

A ReplicaSet keeps an exact number of pods matching a label selector running. A Deployment creates and owns one ReplicaSet per version of its pod template; you rarely write one directly, because a Deployment already gives you a ReplicaSet plus rollout history and rollback.

Short name `rs`. Namespaced. `apiVersion: apps/v1`.

```yaml
apiVersion: apps/v1
kind: ReplicaSet
metadata:
  name: web-7c9f6b
  namespace: demo
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
      - name: web
        image: nginx:1.29
        resources:
          requests:
            cpu: "100m"
            memory: "128Mi"
```

- A Deployment creates and deletes ReplicaSets for you; write one by hand only to understand how a rollout works, not to run a workload you intend to keep.
- Two ReplicaSets with overlapping selectors fight over the same pods, each trying to reconcile the count to its own `replicas`; keep selectors unique per ReplicaSet.

Print the full field tree under `spec`:

```console
$ kubectl explain replicaset.spec
```

### StatefulSet

A StatefulSet is like a Deployment, but each pod keeps a stable name, a stable network identity and its own storage across restarts. Choose it over a Deployment when replicas are not interchangeable, for example a database where each replica has its own data and the others need to find it by a predictable name.

Short name `sts`. Namespaced. `apiVersion: apps/v1`.

```yaml
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: db
  namespace: demo
spec:
  serviceName: db
  replicas: 3
  selector:
    matchLabels:
      app: db
  template:
    metadata:
      labels:
        app: db
    spec:
      containers:
      - name: db
        image: nginx:1.29
        resources:
          requests:
            cpu: "250m"
            memory: "256Mi"
        volumeMounts:
        - name: data
          mountPath: /var/lib/data
  volumeClaimTemplates:
  - metadata:
      name: data
    spec:
      accessModes: ["ReadWriteOnce"]
      resources:
        requests:
          storage: 10Gi
```

- `spec.serviceName` names a headless Service (see Service, below) that gives each pod a stable DNS name, `db-0.db.demo.svc.cluster.local` and so on; without it, the pods have no stable address to find each other by.
- `volumeClaimTemplates` creates one PersistentVolumeClaim per replica, named `data-db-0`, `data-db-1` and so on. Deleting the StatefulSet does not delete these claims, which protects the data but means you remove them yourself when you are really done.
- Pods are created and terminated in order, 0 then 1 then 2, and by default the next one waits for the previous to be ready; set `podManagementPolicy: Parallel` when the app does not need that ordering.

Print the full field tree under `spec`:

```console
$ kubectl explain statefulset.spec
```

### DaemonSet

A DaemonSet runs exactly one pod on every node, or every node matching a selector, and keeps it there as nodes join or leave. Choose it over a Deployment for node-level agents, such as a log shipper or a monitoring collector, where you want one copy per machine rather than a fixed count.

Short name `ds`. Namespaced. `apiVersion: apps/v1`.

```yaml
apiVersion: apps/v1
kind: DaemonSet
metadata:
  name: node-agent
  namespace: demo
spec:
  selector:
    matchLabels:
      app: node-agent
  template:
    metadata:
      labels:
        app: node-agent
    spec:
      containers:
      - name: node-agent
        image: nginx:1.29
        resources:
          requests:
            cpu: "50m"
            memory: "64Mi"
```

- There is no `replicas` field. The controller runs one pod per matching node and adds or removes pods as nodes join, leave, or stop matching.
- Add tolerations under `spec.template.spec.tolerations` to run on control plane or otherwise tainted nodes; without a matching toleration, the DaemonSet skips those nodes like any other workload would.
- `spec.updateStrategy` defaults to `RollingUpdate`, replacing pods one node at a time; set `maxUnavailable` under it to control how many nodes lose the pod at once during a rollout.

Print the full field tree under `spec`:

```console
$ kubectl explain daemonset.spec
```

### Job

A Job runs one or more pods to completion and tracks how many finished successfully. Choose it over a Deployment for work that should run once and stop, such as a database migration or a batch calculation, rather than something that should stay running.

No short name. Namespaced. `apiVersion: batch/v1`.

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: migrate
  namespace: demo
spec:
  completions: 1
  backoffLimit: 3
  ttlSecondsAfterFinished: 3600
  template:
    spec:
      restartPolicy: Never
      containers:
      - name: migrate
        image: busybox:1.37
        command: ["sh", "-c", "echo migrating && sleep 5"]
        resources:
          requests:
            cpu: "100m"
            memory: "64Mi"
```

- `spec.template.spec.restartPolicy` must be `Never` or `OnFailure`. `Always`, the Pod default, is rejected for a Job because a Job's pod is supposed to finish, not run forever.
- `spec.backoffLimit` caps retries after a failure before the Job is marked `Failed`; leaving it unset defaults to 6, which is often more retries than a broken migration needs.
- `ttlSecondsAfterFinished` deletes the Job and its pods automatically once it finishes; without it, finished Jobs and their pods accumulate until you clean them up by hand.
- `spec.completions` and `spec.parallelism` together decide whether the Job runs one pod, a fixed count, or a work queue; both default to 1.

Print the full field tree under `spec`:

```console
$ kubectl explain job.spec
```

### CronJob

A CronJob creates a Job on a recurring schedule, the way `cron` runs a command on a machine. Choose it over a plain Job when the task repeats; the CronJob itself does no work, it only creates Jobs on time.

Short name `cj`. Namespaced. `apiVersion: batch/v1`.

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: nightly-report
  namespace: demo
spec:
  schedule: "0 2 * * *"
  concurrencyPolicy: Forbid
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 1
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: Never
          containers:
          - name: report
            image: busybox:1.37
            command: ["sh", "-c", "echo report"]
            resources:
              requests:
                cpu: "100m"
                memory: "64Mi"
```

- `spec.schedule` uses standard cron syntax, read in the kube-controller-manager's local time zone unless you set `spec.timeZone`; a schedule with no time zone set surprises readers across a daylight saving change.
- `concurrencyPolicy` defaults to `Allow`, which lets a slow run overlap the next one; set `Forbid` or `Replace` when an overlapping run would corrupt data.
- A run the controller missed, because it was down past the scheduled time, is not made up once `spec.startingDeadlineSeconds` has passed; a long outage silently drops runs instead of queuing them.

Print the full field tree under `spec`:

```console
$ kubectl explain cronjob.spec
```

## Service and Network Resources

These resource types decide how traffic reaches pods, from inside the cluster and from outside it.

### Service

A Service gives a changing set of pods one stable virtual IP address and DNS name, chosen by a label selector. Pods come and go as a Deployment rolls out; the Service in front of them does not change, so nothing else in the cluster needs to track individual pod addresses.

Short name `svc`. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: Service
metadata:
  name: web
  namespace: demo
spec:
  type: ClusterIP
  selector:
    app: web
  ports:
  - port: 80
    targetPort: 80
```

- `spec.selector` must match the labels on the pods it should send traffic to, the same labels a Deployment's `spec.template.metadata.labels` stamps on its pods. A mismatched or misspelled selector is the most common reason a Service has no endpoints.
- `spec.type` defaults to `ClusterIP`, an address reachable only inside the cluster. `NodePort` additionally opens the same port on every node's own address, by default in the 30000 to 32767 range. `LoadBalancer` asks the cloud provider, or a controller such as MetalLB, for an externally reachable address, and includes a NodePort and a ClusterIP underneath.
- Setting `spec.clusterIP: None` makes the Service headless: it gets no virtual IP, and DNS returns the pod IPs directly instead. This is what a StatefulSet's `spec.serviceName` needs.
- `port` is what clients connect to; `targetPort` is the container port it forwards to. They can differ, which matters when a container listens on a nonstandard port.

Print the full field tree under `spec`:

```console
$ kubectl explain service.spec
```

### Ingress

An Ingress routes HTTP and HTTPS traffic from outside the cluster to Services inside it, by host name and URL path. Choose it for simple HTTP routing with a single, widely supported API; choose Gateway and HTTPRoute, below, when you need to split responsibility between an infrastructure team and an app team, or route protocols Ingress does not model.

Short name `ing`. Namespaced. `apiVersion: networking.k8s.io/v1`.

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: web
  namespace: demo
spec:
  ingressClassName: nginx
  rules:
  - host: app.example.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: web
            port:
              number: 80
```

- `spec.ingressClassName` names which Ingress controller handles this object. An Ingress whose class no controller watches is created but does nothing, with no error to tell you.
- `pathType` decides how `path` is matched: `Prefix` matches on a path segment boundary, `Exact` matches the full path, and `ImplementationSpecific` leaves the matching rule to the controller.
- The Ingress API has no built-in concept of non-HTTP protocols, traffic splitting between backends, or separate infrastructure and application ownership. Gateway API, below, covers those.
- TLS termination goes under `spec.tls`, naming a Secret of type `kubernetes.io/tls`; this manual does not repeat certificate issuance, see [the TLS Certificates manual](/docs/tls_certificates/).

Print the full field tree under `spec`:

```console
$ kubectl explain ingress.spec
```

### Gateway and HTTPRoute

Gateway and HTTPRoute are part of the Gateway API, a newer way to route traffic into a cluster that splits the Ingress object in two. A Gateway describes a listener, such as a port and its TLS settings, and is usually owned by a platform team; an HTTPRoute describes which paths and host names go to which Service, and is usually owned by an app team, with its own RBAC (role-based access control) separate from the Gateway's. Choose this pair over Ingress when you need that split, need non-HTTP protocols, or need a vendor-neutral API that several implementations share. Gateway API versions independently of Kubernetes itself; GatewayClass, Gateway and HTTPRoute reached the stable `v1` API in Gateway API v1.0, released 2023-10-31.

Gateway's short name is `gtw`; HTTPRoute has no short name. Both are namespaced. `apiVersion: gateway.networking.k8s.io/v1`.

Gateway API is not part of core Kubernetes. A cluster needs the Gateway API CRDs installed and a controller that implements a GatewayClass before either object does anything, the same way Ingress needs an Ingress controller.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: web-gateway
  namespace: demo
spec:
  gatewayClassName: example-gateway-class
  listeners:
  - name: http
    protocol: HTTP
    port: 80
```

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: web
  namespace: demo
spec:
  parentRefs:
  - name: web-gateway
  hostnames:
  - "app.example.com"
  rules:
  - matches:
    - path:
        type: PathPrefix
        value: /
    backendRefs:
    - name: web
      port: 80
```

- `spec.gatewayClassName` on the Gateway names the controller that should implement it, the Gateway API equivalent of an Ingress's `ingressClassName`. A Gateway naming a class with no controller watching it never gets programmed.
- `spec.parentRefs` on the HTTPRoute names the Gateway it attaches to. A route with no matching, permitted Gateway is accepted by the API server but is never wired up anywhere.
- Because the Gateway and the HTTPRoute are separate objects, each can carry its own RBAC: a platform team can own every Gateway in the cluster while app teams each own only their own HTTPRoutes.
- Older examples using `v1beta1` or `v1alpha2` still work against most current controllers, but new work should use `v1`.

Print Gateway's full field tree under `spec`:

```console
$ kubectl explain gateway.spec
```

Print HTTPRoute's full field tree under `spec`:

```console
$ kubectl explain httproute.spec
```

### NetworkPolicy

A NetworkPolicy controls which pods may send or receive traffic from which other pods, by label selector, at the network layer. It is the closest thing Kubernetes has to a firewall rule between pods.

Short name `netpol`. Namespaced. `apiVersion: networking.k8s.io/v1`.

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: web-allow-api
  namespace: demo
spec:
  podSelector:
    matchLabels:
      app: web
  policyTypes:
  - Ingress
  ingress:
  - from:
    - podSelector:
        matchLabels:
          app: api
    ports:
    - port: 80
```

- The NetworkPolicy API does nothing by itself; it is enforced only when the cluster's network plugin implements it. [The Cilium manual](/docs/cilium/) covers one that does.
- An empty `podSelector: {}` selects every pod in the namespace. Combined with `policyTypes: [Ingress]` and no `ingress` rules, it denies all inbound traffic to every pod in the namespace, the usual starting point for a default-deny policy.
- Once any NetworkPolicy selects a pod for a direction, only traffic matching some rule in some policy for that direction reaches it; everything else for that direction is denied. A pod that no policy selects stays fully open.
- NetworkPolicy has no explicit deny rule and no priority between policies; every policy only adds allowed traffic, never removes it.

Print the full field tree under `spec`:

```console
$ kubectl explain networkpolicy.spec
```

### EndpointSlice

An EndpointSlice lists the pod addresses currently backing a Service, with each address's `ready`, `serving` and `terminating` conditions. A controller creates and updates them for you from the Service's selector; you read them to debug, you do not normally write them by hand.

No short name. Namespaced. `apiVersion: discovery.k8s.io/v1`.

```yaml
apiVersion: discovery.k8s.io/v1
kind: EndpointSlice
metadata:
  name: web-8f2kd
  namespace: demo
  labels:
    kubernetes.io/service-name: web
addressType: IPv4
ports:
- name: http
  port: 80
  protocol: TCP
endpoints:
- addresses:
  - "203.0.113.10"
  conditions:
    ready: true
```

- The `kubernetes.io/service-name` label links a slice back to its Service; a Service with many backend pods can own several slices.
- Each endpoint's `conditions.ready`, `serving` and `terminating` fields distinguish a pod that failed its readiness probe from one that is draining mid-rollout. [Check Services and Network Paths](/docs/kubernetes/#check-services-and-network-paths) in the Kubernetes Field Manual covers reading them during an outage.
- There is no `spec` or `status`; the fields that matter sit at the top level of the object.

Print the object's full field tree:

```console
$ kubectl explain endpointslice --recursive
```

## Configuration Resources

These resource types hand configuration and credentials to pods without baking them into a container image.

### ConfigMap

A ConfigMap stores configuration as key-value pairs or small files and hands it to pods as environment variables or mounted files. Choose it for anything that is not sensitive; for credentials, tokens or certificates, use a Secret instead.

Short name `cm`. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: web-config
  namespace: demo
data:
  LOG_LEVEL: "info"
  app.conf: |
    listen 80;
    server_name app.example.com;
```

- `data` holds UTF-8 text; `binaryData` holds base64-encoded bytes, for values that are not valid text.
- A ConfigMap mounted as a volume updates automatically, usually within about a minute of a change; one consumed as an environment variable does not update until the pod restarts. [Manage ConfigMaps and Secrets](/docs/kubernetes/#manage-configmaps-and-secrets) in the Kubernetes Field Manual covers both paths.
- There is no `spec` or `status`; a ConfigMap is a flat record, not something a controller reconciles.
- Set `immutable: true` on a ConfigMap you never update in place, so the API server rejects accidental edits and the kubelet stops watching it for changes, which also reduces load on the API server at scale.

Print the ConfigMap's full field tree:

```console
$ kubectl explain configmap
```

### Secret

A Secret stores credentials, tokens or certificates and hands them to pods the same way a ConfigMap does, as environment variables or mounted files. Choose it over a ConfigMap for anything you would not want in plain sight in a manifest or a `kubectl get -o yaml` by someone with read access to the namespace.

No short name. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: web-credentials
  namespace: demo
type: Opaque
stringData:
  password: "change-me"
```

- `stringData` accepts plain text, and the API server base64-encodes it into `data` for you. `data` itself holds base64, not encryption; a Secret is only as protected as who can read it and whether the cluster encrypts etcd at rest.
- `type` picks a schema for some uses: `kubernetes.io/tls` expects `tls.crt` and `tls.key`, `kubernetes.io/dockerconfigjson` expects a `.dockerconfigjson` key. `Opaque` has no required keys.
- A pull secret referenced on a pod, or on its ServiceAccount's `imagePullSecrets`, only affects pods created after you add it; pods already running keep using whatever they started with. [The Secrets manual](/docs/secrets/) covers rotation and external secret stores.

Print the Secret's full field tree:

```console
$ kubectl explain secret
```

## Storage Resources

These resource types connect pods to durable storage outside the pod's own lifetime.

### PersistentVolumeClaim

A PersistentVolumeClaim is a request for storage: how much, what access pattern, and optionally which StorageClass should provide it. A pod mounts the claim, not the underlying volume directly, which is what lets the same pod spec work whether the storage is local disk, a cloud block volume or a network filesystem.

Short name `pvc`. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
  namespace: demo
spec:
  accessModes:
  - ReadWriteOnce
  storageClassName: standard
  resources:
    requests:
      storage: 10Gi
```

- `accessModes` describes how many nodes can mount the volume at once, not a permission level. `ReadWriteOnce` allows one node; `ReadWriteMany` allows several; not every StorageClass supports every mode.
- `storageClassName` picks the StorageClass that provisions the volume; omit it to use the cluster's default StorageClass, if one is marked default.
- `accessModes` and `storageClassName` cannot change once the claim is bound. To grow a volume, raise `resources.requests.storage` on the existing claim instead, which works only when the StorageClass sets `allowVolumeExpansion: true`.

Print the full field tree under `spec`:

```console
$ kubectl explain persistentvolumeclaim.spec
```

### PersistentVolume

A PersistentVolume represents a piece of storage that already exists, available for a claim to bind to. You rarely write one by hand; a StorageClass's provisioner creates one automatically when a PersistentVolumeClaim asks for one. Write a PersistentVolume directly only for storage that already exists outside Kubernetes and needs to be made available to it.

Short name `pv`. Cluster-scoped. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: PersistentVolume
metadata:
  name: data-static-001
spec:
  capacity:
    storage: 10Gi
  accessModes:
  - ReadWriteOnce
  persistentVolumeReclaimPolicy: Retain
  storageClassName: standard
  nfs:
    server: nfs.example.com
    path: /exports/data-static-001
```

- `persistentVolumeReclaimPolicy` decides what happens when the claim bound to it is deleted. `Delete` removes the underlying storage; `Retain` keeps it and marks the volume `Released` for an administrator to recover by hand.
- A PersistentVolume with no `claimRef` is `Available` to any matching claim; once bound, one cluster-scoped PersistentVolume serves exactly one namespaced PersistentVolumeClaim at a time.
- This is cluster-scoped, unlike the PersistentVolumeClaim that binds to it, which is namespaced. That split is what lets one administrator-managed pool of volumes serve claims from many namespaces.

Print the full field tree under `spec`:

```console
$ kubectl explain persistentvolume.spec
```

### StorageClass

A StorageClass tells the cluster how to provision a volume on demand: which driver to call, what reclaim policy to use, and when to bind. Choose it when you want new PersistentVolumes created automatically instead of pre-creating them yourself.

Short name `sc`. Cluster-scoped. `apiVersion: storage.k8s.io/v1`.

```yaml
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: standard
provisioner: kubernetes.io/no-provisioner
reclaimPolicy: Delete
allowVolumeExpansion: true
volumeBindingMode: WaitForFirstConsumer
```

- `provisioner` names the driver that creates volumes for this class, usually a CSI (Container Storage Interface) driver's name. `kubernetes.io/no-provisioner` means volumes must already exist, as with local storage.
- `volumeBindingMode: WaitForFirstConsumer` delays choosing a node and a volume until a pod using the claim is scheduled, which matters for storage tied to a specific zone or node. `Immediate`, the default when the field is omitted, binds as soon as the claim is created.
- `allowVolumeExpansion: true` is what lets a bound PersistentVolumeClaim grow later; without it, resizing the claim is rejected outright.
- Exactly one StorageClass in the cluster should carry the `storageclass.kubernetes.io/is-default-class: "true"` annotation. More than one causes claims that name no class to bind unpredictably.

Print the StorageClass's full field tree:

```console
$ kubectl explain storageclass
```

### VolumeSnapshot

A VolumeSnapshot is a point-in-time copy of a PersistentVolumeClaim's data, created through the cluster's storage driver rather than by copying files yourself.

Short name `vs`. Namespaced. `apiVersion: snapshot.storage.k8s.io/v1`.

VolumeSnapshot is not part of core Kubernetes. It needs the external-snapshotter CRDs and a running snapshot controller installed on the cluster, plus a CSI driver that supports snapshots.

```yaml
apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshot
metadata:
  name: data-snapshot-001
  namespace: demo
spec:
  volumeSnapshotClassName: csi-snapclass
  source:
    persistentVolumeClaimName: data
```

- `spec.source` names either an existing PersistentVolumeClaim, as above, or a pre-existing VolumeSnapshotContent, the cluster-scoped object a VolumeSnapshot binds to, matching the PersistentVolume and PersistentVolumeClaim pattern. Set only one.
- Restoring from a snapshot means creating a new PersistentVolumeClaim whose `dataSource` points at the VolumeSnapshot; there is no in-place restore of the original claim.
- Whether a given CSI driver supports snapshots at all, and how quickly one completes, depends entirely on that driver; check its documentation rather than assuming.

Print the full field tree under `spec`:

```console
$ kubectl explain volumesnapshot.spec
```

## Identity and Access Resources

These resource types decide who, and what, can do what inside the cluster.

### ServiceAccount

A ServiceAccount is an identity a pod authenticates to the API server as. Every pod has one, whether or not you name it; if `spec.serviceAccountName` names none, the pod uses its namespace's `default` ServiceAccount, which usually has no permissions until something binds a Role to it.

Short name `sa`. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: web
  namespace: demo
```

- Kubernetes mounts a short-lived, audience-bound token for the ServiceAccount into the pod automatically. Set `automountServiceAccountToken: false` on the ServiceAccount or the pod when a workload never calls the API server, to shrink what a compromised pod could use.
- `imagePullSecrets` on a ServiceAccount apply to every pod that uses it, but only to pods created after you add the secret; existing pods keep whatever they started with.
- A ServiceAccount by itself grants no permissions. It needs a RoleBinding or ClusterRoleBinding naming it as a subject before it can do anything through the API.

Print the ServiceAccount's full field tree:

```console
$ kubectl explain serviceaccount
```

### Role and RoleBinding

A Role lists a set of permissions, API groups, resources and verbs, scoped to one namespace. A RoleBinding grants those permissions to a subject, a user, a group or a ServiceAccount. Neither does anything alone; a Role with no binding grants nothing, and a RoleBinding needs a Role, or a ClusterRole, to point at.

Neither has a short name. Both are namespaced. `apiVersion: rbac.authorization.k8s.io/v1`.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: pod-reader
  namespace: demo
rules:
- apiGroups: [""]
  resources: ["pods"]
  verbs: ["get", "list", "watch"]
```

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: web-pod-reader
  namespace: demo
subjects:
- kind: ServiceAccount
  name: web
  namespace: demo
roleRef:
  kind: Role
  name: pod-reader
  apiGroup: rbac.authorization.k8s.io
```

- `apiGroups: [""]` means the core API group (pods, services, ConfigMaps and so on); named groups such as `apps` or `batch` go by their group name.
- A RoleBinding's `roleRef` cannot change after creation. To grant a different set of rules, create a new RoleBinding rather than try to edit `roleRef` on this one.
- A RoleBinding can bind a ClusterRole instead of a Role; that grants the ClusterRole's rules only inside this RoleBinding's own namespace, which is the usual way to reuse one set of rules across many namespaces without copying a Role into each.
- Permissions are additive only; RBAC has no deny rule, so removing access means removing or narrowing a binding, not adding a more restrictive one.

Print Role's full field tree:

```console
$ kubectl explain role
```

Print RoleBinding's full field tree:

```console
$ kubectl explain rolebinding
```

### ClusterRole and ClusterRoleBinding

A ClusterRole is the cluster-scoped version of a Role: the same `rules` shape, but able to name cluster-scoped resources such as nodes, namespaces or PersistentVolumes, which a namespaced Role can never grant permission on. A ClusterRoleBinding grants a ClusterRole's rules across every namespace in the cluster, rather than scoping them to one, the way a RoleBinding does.

Neither has a short name. Both are cluster-scoped. `apiVersion: rbac.authorization.k8s.io/v1`.

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: node-reader
rules:
- apiGroups: [""]
  resources: ["nodes"]
  verbs: ["get", "list", "watch"]
```

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: ops-node-reader
subjects:
- kind: Group
  name: ops-team
  apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: node-reader
  apiGroup: rbac.authorization.k8s.io
```

- Use a ClusterRole for any rule on a cluster-scoped resource; a Role's rules apply only within its own namespace and cannot reach nodes, namespaces, PersistentVolumes or StorageClasses at all.
- A ClusterRoleBinding grants rules across every namespace in the cluster at once. This is the single place one object can hand out cluster-wide access, so review its `subjects` carefully before applying it.
- Kubernetes ships several default ClusterRoles meant to be bound rather than copied, such as `view`, `edit` and `admin`. Run `kubectl get clusterroles` before writing a new one that duplicates them.

Print ClusterRole's full field tree:

```console
$ kubectl explain clusterrole
```

Print ClusterRoleBinding's full field tree:

```console
$ kubectl explain clusterrolebinding
```

## Policy and Scaling Resources

These resource types constrain or adjust workloads rather than running containers themselves.

### Namespace

A Namespace is a named partition of the cluster, usually one per team or app, that groups namespaced objects and scopes names, RBAC and quotas.

Short name `ns`. Cluster-scoped. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: demo
  labels:
    environment: staging
```

- Deleting a Namespace deletes every namespaced object inside it. There is no separate confirmation step, so treat `kubectl delete namespace` as destructive.
- Labels on a Namespace are how a NetworkPolicy's `namespaceSelector` and Pod Security Admission (the `pod-security.kubernetes.io/enforce` label) select namespaces; name them deliberately rather than as an afterthought.
- A Namespace stuck `Terminating` usually means a namespaced object inside it carries a finalizer whose controller is not running; see [Namespace Stuck Terminating](/docs/kubernetes/#namespace-stuck-terminating) in the Kubernetes Field Manual.

Print the Namespace's full field tree:

```console
$ kubectl explain namespace
```

### ResourceQuota

A ResourceQuota caps the total compute or object count a namespace may use, across every object of a given kind in it.

Short name `quota`. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: demo-quota
  namespace: demo
spec:
  hard:
    requests.cpu: "4"
    requests.memory: 8Gi
    limits.cpu: "8"
    limits.memory: 16Gi
    pods: "20"
```

- Once a namespace has any ResourceQuota covering a compute resource (`requests.cpu`, `requests.memory` or their `limits` equivalents), every container created in that namespace must set a request for that resource, or the API server rejects it. This is the single most common cause of pods forbidden by a quota.
- `spec.hard` can also cap plain object counts, for example `count/services.loadbalancers` or `persistentvolumeclaims`, not only compute.
- `kubectl describe resourcequota` shows `used` alongside `hard`, the fastest way to see how much headroom a namespace has left before you add more workloads.

Print the full field tree under `spec`:

```console
$ kubectl explain resourcequota.spec
```

### LimitRange

A LimitRange fills in default resource requests and limits for containers that set none, and bounds the minimum and maximum any container in the namespace may request.

Short name `limits`. Namespaced. `apiVersion: v1`.

```yaml
apiVersion: v1
kind: LimitRange
metadata:
  name: demo-limits
  namespace: demo
spec:
  limits:
  - type: Container
    default:
      cpu: "500m"
      memory: "512Mi"
    defaultRequest:
      cpu: "100m"
      memory: "128Mi"
    max:
      cpu: "2"
      memory: "2Gi"
```

- `defaultRequest` and `default` fill in a container's requests and limits when its manifest sets none, which is what lets a ResourceQuota on compute succeed even for manifests that never mention `resources`.
- `max` and `min` bound what a container may request or limit directly. A container asking for more than `max` is rejected outright, not clamped down to it.
- A LimitRange applies only to objects created after it exists; it never retroactively changes pods already running.

Print the full field tree under `spec`:

```console
$ kubectl explain limitrange.spec
```

### HorizontalPodAutoscaler

A HorizontalPodAutoscaler adjusts a workload's replica count automatically based on observed metrics, most commonly CPU or memory utilization.

Short name `hpa`. Namespaced. `apiVersion: autoscaling/v2`.

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: web
  namespace: demo
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: web
  minReplicas: 2
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 80
```

- `scaleTargetRef` points at the Deployment, StatefulSet or ReplicaSet to scale. The HorizontalPodAutoscaler only edits that object's `replicas` field; it never runs pods itself.
- Resource metrics (`cpu`, `memory`) need the metrics-server add-on installed, and require every container in the target to set a resource request for that metric, or the HorizontalPodAutoscaler cannot compute a percentage and shows `<unknown>` in `kubectl get hpa`.
- Autoscaling reacts to load with a delay built around its sync interval; it is not a substitute for sane `minReplicas` and `maxReplicas`, and it does nothing for a workload with no scalable metric configured.

Print the full field tree under `spec`:

```console
$ kubectl explain horizontalpodautoscaler.spec
```

### PodDisruptionBudget

A PodDisruptionBudget limits how many pods matching a selector may be voluntarily disrupted at once, for example by `kubectl drain` or the cluster autoscaler.

Short name `pdb`. Namespaced. `apiVersion: policy/v1`.

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: web
  namespace: demo
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app: web
```

- A PodDisruptionBudget only limits voluntary disruption, an eviction started by an actor such as `kubectl drain`. It does nothing against a node crashing or a pod being OOMKilled (killed by the kernel's out-of-memory killer).
- Set exactly one of `minAvailable` or `maxUnavailable`, as an absolute number or a percentage. Setting both is rejected.
- A PodDisruptionBudget the current replica count cannot satisfy, for example `minAvailable: 3` on a Deployment running `replicas: 2`, blocks every voluntary eviction of its pods until you fix the mismatch.

Print the full field tree under `spec`:

```console
$ kubectl explain poddisruptionbudget.spec
```

### PriorityClass

A PriorityClass gives pods a relative priority value the scheduler uses when deciding which pods to preempt, meaning evict to make room, under resource pressure.

No short name. Cluster-scoped. `apiVersion: scheduling.k8s.io/v1`.

```yaml
apiVersion: scheduling.k8s.io/v1
kind: PriorityClass
metadata:
  name: high-priority
value: 1000000
globalDefault: false
description: "Use for workloads that should preempt lower-priority pods under pressure."
```

- `value` is an arbitrary integer; higher means more important, and the scheduler compares it directly between pods when deciding what to preempt.
- Only one PriorityClass in the cluster should set `globalDefault: true`; it applies to every pod that names no `priorityClassName`, and having more than one is rejected.
- A pod references a PriorityClass by name in `spec.priorityClassName`. Kubernetes reserves names starting with `system-` for its own control plane use.

Print the PriorityClass's full field tree:

```console
$ kubectl explain priorityclass
```

## Extension Resources

This group covers how Kubernetes itself gains new resource types beyond the ones built in.

### CustomResourceDefinition

A CustomResourceDefinition (CRD) adds a new kind to the API server, with its own schema, the same way the built-in kinds in this manual are defined, except that an add-on or you define it instead of Kubernetes itself.

Short name `crd`. Cluster-scoped. `apiVersion: apiextensions.k8s.io/v1`.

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
    shortNames:
    - wd
  scope: Namespaced
  versions:
  - name: v1
    served: true
    storage: true
    schema:
      openAPIV3Schema:
        type: object
        properties:
          spec:
            type: object
            properties:
              size:
                type: string
```

- A CustomResourceDefinition only adds the schema. Nothing acts on objects you create from it until a controller, often called an operator, watches that kind and reconciles it, the same gap a Deployment's controller fills in for Pods.
- Exactly one entry under `versions` may set `storage: true`; that is the version etcd actually persists, and the API server converts the others to and from it when they differ.
- `scope` decides whether the new kind is namespaced or cluster-scoped, the same choice every built-in type in this manual makes.

Once a CustomResourceDefinition is established, its kind appears in `kubectl api-resources` output alongside every built-in type, with its own short name, API group and namespaced column. Nothing in that listing marks it as custom rather than built in, so check `kubectl get crd` when you need to know which types an add-on introduced.

Print the full field tree under `spec`:

```console
$ kubectl explain customresourcedefinition.spec
```

## Object Relationships

The resource types above are not independent; most either own another object, select it by label, or reference it by name. Knowing the connection tells you which object to read when one looks wrong.

A Deployment owns one or more ReplicaSets, one per version of its pod template, and each ReplicaSet owns the Pods matching its selector; delete a Pod under a ReplicaSet and the ReplicaSet creates a replacement within seconds, the mechanism behind every rollout. A Service does not own anything; it selects Pods by label and routes to whichever ones are ready, recording the result in EndpointSlices. An Ingress, or an HTTPRoute, does not touch Pods directly either; it names a Service, and the Service's own selector is what actually reaches the Pods. A PersistentVolumeClaim does not create storage; it is matched, through a StorageClass's provisioner, to a PersistentVolume that satisfies its size and access mode. A RoleBinding does not define permissions itself; it joins a Role, or a ClusterRole, to a subject such as a ServiceAccount. A HorizontalPodAutoscaler does not run anything; it edits the `replicas` field of the Deployment or StatefulSet it targets.

| Relationship | How They Connect |
| --- | --- |
| Deployment to ReplicaSet | Owns; creates a new one per pod template change |
| ReplicaSet to Pod | Owns; selects by `spec.selector.matchLabels` |
| StatefulSet to Pod | Owns; creates and terminates in ordinal order |
| CronJob to Job | Creates one Job per scheduled run |
| Job to Pod | Owns; creates up to `completions` pods |
| Service to Pod | Selects by label, no ownership |
| Service to EndpointSlice | A controller writes one or more slices per Service |
| Ingress to Service | References by name in `backend.service.name` |
| HTTPRoute to Gateway | References by name in `parentRefs` |
| HTTPRoute to Service | References by name in `backendRefs` |
| StatefulSet to Service | References a headless Service by `spec.serviceName` |
| PersistentVolumeClaim to StorageClass | References by name in `spec.storageClassName` |
| PersistentVolumeClaim to PersistentVolume | Bound by the StorageClass's provisioner, or matched directly |
| VolumeSnapshot to PersistentVolumeClaim | References by name in `spec.source` |
| RoleBinding to Role or ClusterRole | References by name in `roleRef` |
| RoleBinding to ServiceAccount, User or Group | References as a subject in `subjects` |
| HorizontalPodAutoscaler to Deployment | References by name in `spec.scaleTargetRef` |
| PodDisruptionBudget to Pod | Selects by label, no ownership |
| NetworkPolicy to Pod | Selects by label in `spec.podSelector`, no ownership |

## Failure Modes and Fixes

This section covers failures caused by a resource type's own fields, as distinct from pod-level failures such as `CrashLoopBackOff`, which [Failure Modes and Fixes](/docs/kubernetes/#failure-modes-and-fixes) in the Kubernetes Field Manual already covers.

### Service Has No Endpoints

Symptom: clients connecting to a Service get connection refused or a timeout, and `kubectl get endpointslices` for it returns no addresses at all.

The likely causes, in order: the Service's `spec.selector` does not match any pod's actual labels, often a typo or a label that changed in a later rollout; the matching pods exist but are not passing their readiness probe, so the endpoint controller leaves them out; or `targetPort` does not match the port the container actually listens on.

Read the Service's selector:

```console
$ kubectl get service <service> -n <namespace> -o jsonpath='{.spec.selector}'
```

List pods carrying a label the selector should match, and check their ready column:

```console
$ kubectl get pods -n <namespace> -l <key>=<value>
```

Fix a mismatched selector or label directly. If the pods are not yet ready, fix whatever the readiness probe is failing on. If the port is wrong, correct `targetPort` to the container's real listening port.

### PersistentVolumeClaim Stays Pending

Symptom: `kubectl get pvc` shows `STATUS Pending` indefinitely, and any pod mounting the claim stays `Pending` too.

The likely causes, in order: `storageClassName` names a StorageClass that does not exist, or names none while no StorageClass is marked default; the StorageClass's `volumeBindingMode` is `WaitForFirstConsumer` and no pod using the claim has been scheduled yet, which is expected rather than a failure; or the provisioner cannot satisfy the request, for capacity, zone or quota reasons visible only in an event on the claim.

List the StorageClasses the cluster actually has, and which one is default:

```console
$ kubectl get storageclass
```

Read the claim's events for the provisioner's own reason:

```console
$ kubectl describe pvc <claim> -n <namespace>
```

Name a StorageClass that exists, or mark one default if none is. If the binding mode is `WaitForFirstConsumer`, create or check for a pod that uses the claim. If the provisioner reports a capacity or quota reason, raise the quota or free capacity before retrying.

### Pods Are Forbidden by a ResourceQuota

Symptom: creating a pod, or rolling out a Deployment, fails with a message such as `forbidden: exceeded quota` or `failed quota: must specify limits.cpu,limits.memory`.

The likely causes, in order: the namespace has a ResourceQuota on a compute resource and the container sets no matching `resources.requests`; the quota's `hard` limit is already used up by other objects in the namespace; or no LimitRange exists to fill in a default request automatically.

Read the quota's `used` and `hard` columns together:

```console
$ kubectl describe resourcequota -n <namespace>
```

Check whether a LimitRange would have filled in a default request:

```console
$ kubectl get limitrange -n <namespace> -o yaml
```

Add explicit `resources.requests`, and `resources.limits` if the quota covers limits too, to every container. If manifests routinely omit `resources`, add a LimitRange with sane defaults instead of fixing each one by hand. If the quota itself is too small for legitimate growth, raise `spec.hard`.

### HorizontalPodAutoscaler Shows Unknown Targets

Symptom: `kubectl get hpa` shows `TARGETS` as `<unknown>/80%` instead of a percentage, and replicas never change no matter the load.

The likely causes, in order: the metrics-server add-on is not installed or not reachable, so no resource metrics exist at all; one or more containers in the target set no `resources.requests` for the metric being read, commonly memory when only CPU was set; or `scaleTargetRef` names the wrong kind or the wrong name.

Check whether the metrics API is being served at all:

```console
$ kubectl top pods -n <namespace>
```

Confirm every container in the target sets a request for the metric the HorizontalPodAutoscaler reads:

```console
$ kubectl get deployment <name> -n <namespace> -o jsonpath='{.spec.template.spec.containers[*].resources}'
```

Install metrics-server if `kubectl top` itself fails. Add the missing `resources.requests` to every container that lacks one. Correct `scaleTargetRef` if it points at the wrong object.

### RoleBinding Grants No Access

Symptom: `kubectl auth can-i <verb> <resource>` for the ServiceAccount or user returns `no`, even though a RoleBinding appears to grant exactly that.

The likely causes, in order: the RoleBinding's `roleRef` names a Role that does not exist, or that exists in a different namespace than expected, since a Role is only visible inside its own namespace; the `subjects` entry has the wrong namespace for a ServiceAccount, which matches nothing rather than raising an error; or the permission is for a cluster-scoped resource, which a Role can never grant regardless of its rules.

Check as the actual subject, not as yourself:

```console
$ kubectl auth can-i <verb> <resource> --as=system:serviceaccount:<namespace>:<name> -n <namespace>
```

Read the binding's `roleRef` and `subjects` together:

```console
$ kubectl get rolebinding <name> -n <namespace> -o yaml
```

Correct `roleRef` or the subject's namespace. If the resource is cluster-scoped, move the rule into a ClusterRole; a Role will never grant it no matter how it is written.

### DaemonSet Pod Missing From a Node

Symptom: `kubectl get pods -o wide -n <namespace>` shows fewer DaemonSet pods than nodes, with no scheduling failure event for the missing pod on that node, because the pod was never created there at all.

The likely causes, in order: the node carries a taint the DaemonSet's pod template has no matching toleration for; `spec.template.spec.nodeSelector` or an affinity rule on the DaemonSet excludes the node; or the node itself is `NotReady` or still joining the cluster.

List the node's taints:

```console
$ kubectl describe node <node>
```

Compare them against the DaemonSet's tolerations:

```console
$ kubectl get daemonset <name> -n <namespace> -o jsonpath='{.spec.template.spec.tolerations}'
```

Add a matching toleration to the DaemonSet's pod template, remove the taint if it should not apply here, or wait for the node to finish joining if it is not yet `Ready`.

### PodDisruptionBudget Blocks a Drain

Symptom: `kubectl drain <node>` hangs or fails with an error such as `Cannot evict pod as it would violate the pod's disruption budget`.

The likely causes, in order: `minAvailable` or `maxUnavailable` cannot be satisfied at the workload's current replica count, for example `minAvailable: 3` with only 2 replicas running; another pod matching the same selector is already down for an unrelated reason, using up the budget's only allowed disruption; or the selector matches pods from more than one workload by mistake, making the budget stricter than intended.

Read the budget's current allowed disruptions:

```console
$ kubectl get pdb -n <namespace>
```

Confirm how many pods the budget actually selects:

```console
$ kubectl get pods -n <namespace> -l <key>=<value>
```

Scale the workload up to satisfy the budget, fix whatever already took a pod down, or narrow the selector if it is matching more than intended. Do not delete the PodDisruptionBudget to force the drain through unless you accept the downtime it exists to prevent.

### Job Never Reaches Complete

Symptom: `kubectl get job <name> -n <namespace>` shows `COMPLETIONS` never reaching the target, and the Job eventually reports a `Failed` condition once `spec.backoffLimit` is exhausted.

The likely causes, in order: the pod's command exits nonzero every attempt, a straightforward application failure visible in its logs; `restartPolicy` was left at `Always`, the Pod default, which Kubernetes rejects at creation for a Job, so check this first if the Job never created a pod at all; or `activeDeadlineSeconds` is set lower than the task actually needs, killing it before it can finish.

Read the last lines of the log from every pod the Job created. Each failed attempt is its own pod, so the output covers each attempt that still exists:

```console
$ kubectl logs -n <namespace> -l job-name=<name> --tail=50
```

Check the Job's conditions and attempt count:

```console
$ kubectl describe job <name> -n <namespace>
```

Fix whatever the application logs point to. Set `restartPolicy` to `Never` or `OnFailure` if the Job was rejected outright. Raise `activeDeadlineSeconds` if the task legitimately needs more time than it was given.

## Quick Reference

These are the types this manual covers, their short name, their `apiVersion`, and whether they are namespaced.

| Resource Type | Short Name | apiVersion | Namespaced | Purpose |
| --- | --- | --- | --- | --- |
| Pod | none | `v1` | Yes | One or more containers sharing a network address |
| Deployment | `deploy` | `apps/v1` | Yes | A set number of interchangeable pods, with rollouts |
| ReplicaSet | `rs` | `apps/v1` | Yes | Keeps an exact pod count matching a selector |
| StatefulSet | `sts` | `apps/v1` | Yes | Pods with stable identity and per-pod storage |
| DaemonSet | `ds` | `apps/v1` | Yes | One pod per matching node |
| Job | none | `batch/v1` | Yes | Runs pods to completion once |
| CronJob | `cj` | `batch/v1` | Yes | Creates Jobs on a schedule |
| Service | `svc` | `v1` | Yes | A stable address in front of a changing set of pods |
| Ingress | `ing` | `networking.k8s.io/v1` | Yes | HTTP routing in from outside, by host and path |
| Gateway | `gtw` | `gateway.networking.k8s.io/v1` | Yes | A listener owned by a platform team, under Gateway API |
| HTTPRoute | none | `gateway.networking.k8s.io/v1` | Yes | HTTP routes attached to a Gateway, under Gateway API |
| NetworkPolicy | `netpol` | `networking.k8s.io/v1` | Yes | Allowed traffic between pods, by label |
| EndpointSlice | none | `discovery.k8s.io/v1` | Yes | Pod addresses currently backing a Service |
| ConfigMap | `cm` | `v1` | Yes | Non-secret configuration for pods |
| Secret | none | `v1` | Yes | Credentials and certificates for pods |
| PersistentVolumeClaim | `pvc` | `v1` | Yes | A request for storage |
| PersistentVolume | `pv` | `v1` | No | A piece of storage available to be claimed |
| StorageClass | `sc` | `storage.k8s.io/v1` | No | How to provision storage on demand |
| VolumeSnapshot | `vs` | `snapshot.storage.k8s.io/v1` | Yes | A point-in-time copy of a claim's data |
| ServiceAccount | `sa` | `v1` | Yes | An identity a pod authenticates to the API server as |
| Role | none | `rbac.authorization.k8s.io/v1` | Yes | Permissions scoped to one namespace |
| RoleBinding | none | `rbac.authorization.k8s.io/v1` | Yes | Grants a Role or ClusterRole to a subject in one namespace |
| ClusterRole | none | `rbac.authorization.k8s.io/v1` | No | Permissions that can name cluster-scoped resources |
| ClusterRoleBinding | none | `rbac.authorization.k8s.io/v1` | No | Grants a ClusterRole to a subject across the cluster |
| Namespace | `ns` | `v1` | No | A named partition of the cluster |
| ResourceQuota | `quota` | `v1` | Yes | Caps total compute or object count in a namespace |
| LimitRange | `limits` | `v1` | Yes | Default and bounding requests and limits per container |
| HorizontalPodAutoscaler | `hpa` | `autoscaling/v2` | Yes | Adjusts replica count to observed load |
| PodDisruptionBudget | `pdb` | `policy/v1` | Yes | Limits concurrent voluntary pod disruption |
| PriorityClass | none | `scheduling.k8s.io/v1` | No | Relative priority used for scheduler preemption |
| CustomResourceDefinition | `crd` | `apiextensions.k8s.io/v1` | No | Adds a new kind to the API server |

## Sources

- [https://kubernetes.io/docs/reference/kubernetes-api/](https://kubernetes.io/docs/reference/kubernetes-api/) (field reference for every built-in resource type and its stable `apiVersion`)
- [https://kubernetes.io/docs/concepts/overview/working-with-objects/kubernetes-objects/](https://kubernetes.io/docs/concepts/overview/working-with-objects/kubernetes-objects/) (apiVersion, kind, metadata, spec, status and the reconciliation model)
- [https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/](https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/) (namespaced versus cluster-scoped resource types)
- [https://kubernetes.io/docs/concepts/workloads/controllers/deployment/](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) (Deployment, ReplicaSet ownership, rolling update strategy)
- [https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/) (StatefulSet identity, ordered pod management, volumeClaimTemplates)
- [https://kubernetes.io/docs/concepts/workloads/controllers/daemonset/](https://kubernetes.io/docs/concepts/workloads/controllers/daemonset/) (DaemonSet scheduling, tolerations, update strategy)
- [https://kubernetes.io/docs/concepts/workloads/controllers/job/](https://kubernetes.io/docs/concepts/workloads/controllers/job/) (Job completions, backoffLimit default, ttlSecondsAfterFinished)
- [https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/) (CronJob schedule syntax, time zones, concurrencyPolicy, startingDeadlineSeconds)
- [https://kubernetes.io/docs/concepts/services-networking/service/](https://kubernetes.io/docs/concepts/services-networking/service/) (Service types, NodePort range, headless Services)
- [https://kubernetes.io/docs/concepts/services-networking/ingress/](https://kubernetes.io/docs/concepts/services-networking/ingress/) (Ingress rules, pathType, ingressClassName)
- [https://gateway-api.sigs.k8s.io/](https://gateway-api.sigs.k8s.io/) (Gateway API overview, GatewayClass, Gateway, HTTPRoute roles)
- [https://kubernetes.io/blog/2023/10/31/gateway-api-ga/](https://kubernetes.io/blog/2023/10/31/gateway-api-ga/) (Gateway API v1.0 GA release, 2023-10-31, GatewayClass/Gateway/HTTPRoute at v1)
- [https://kubernetes.io/docs/concepts/services-networking/network-policies/](https://kubernetes.io/docs/concepts/services-networking/network-policies/) (NetworkPolicy default-deny behavior and enforcement by the network plugin)
- [https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/) (EndpointSlice structure and endpoint conditions)
- [https://kubernetes.io/docs/concepts/configuration/configmap/](https://kubernetes.io/docs/concepts/configuration/configmap/) (ConfigMap data and binaryData, mounted-volume update behavior, immutable)
- [https://kubernetes.io/docs/concepts/configuration/secret/](https://kubernetes.io/docs/concepts/configuration/secret/) (Secret types, stringData encoding, imagePullSecrets behavior)
- [https://kubernetes.io/docs/concepts/storage/persistent-volumes/](https://kubernetes.io/docs/concepts/storage/persistent-volumes/) (PersistentVolume and PersistentVolumeClaim binding, access modes, reclaim policy, volume expansion)
- [https://kubernetes.io/docs/concepts/storage/storage-classes/](https://kubernetes.io/docs/concepts/storage/storage-classes/) (StorageClass provisioner, volumeBindingMode, default-class annotation)
- [https://kubernetes.io/docs/concepts/storage/volume-snapshots/](https://kubernetes.io/docs/concepts/storage/volume-snapshots/) (VolumeSnapshot, VolumeSnapshotContent, and the external-snapshotter components it needs)
- [https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/](https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/) (ServiceAccount tokens, automountServiceAccountToken, imagePullSecrets)
- [https://kubernetes.io/docs/reference/access-authn-authz/rbac/](https://kubernetes.io/docs/reference/access-authn-authz/rbac/) (Role, RoleBinding, ClusterRole, ClusterRoleBinding, default ClusterRoles)
- [https://kubernetes.io/docs/concepts/policy/resource-quotas/](https://kubernetes.io/docs/concepts/policy/resource-quotas/) (ResourceQuota, the requirement to set requests once a quota exists)
- [https://kubernetes.io/docs/concepts/policy/limit-range/](https://kubernetes.io/docs/concepts/policy/limit-range/) (LimitRange default, defaultRequest, max and min, and when it applies)
- [https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/) (HorizontalPodAutoscaler, metrics-server dependency, the unknown-targets condition)
- [https://kubernetes.io/docs/tasks/run-application/configure-pdb/](https://kubernetes.io/docs/tasks/run-application/configure-pdb/) (PodDisruptionBudget, voluntary versus involuntary disruption, minAvailable and maxUnavailable)
- [https://kubernetes.io/docs/concepts/scheduling-eviction/pod-priority-preemption/](https://kubernetes.io/docs/concepts/scheduling-eviction/pod-priority-preemption/) (PriorityClass value, globalDefault, reserved system- names, preemption)
- [https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/](https://kubernetes.io/docs/concepts/extend-kubernetes/api-extension/custom-resources/) (CustomResourceDefinition structure, served and storage versions, how CRDs appear in api-resources)

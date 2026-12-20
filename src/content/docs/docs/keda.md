---
title: "KEDA Field Manual"
description: "Install KEDA, scale a Deployment on Kafka or NATS lag and a Prometheus query, run a ScaledJob per message, and read why a ScaledObject did or did not scale."
sidebar:
  label: "KEDA"
  order: 14
---

Download the [KEDA PDF](/field-manuals/keda.pdf) for offline use, the [EPUB](/field-manuals/epub/keda.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#keda-field-manual).

## About This Manual

Use this manual to install KEDA (Kubernetes Event-Driven Autoscaling), scale Deployments from Kafka, NATS or Prometheus signals, and run queue workers as Jobs. It also covers trigger credentials and diagnosing scaling failures, and leaves out writing your own scaler and the separate KEDA HTTP add-on. You need the Kubernetes concepts of Deployments, Jobs and the HorizontalPodAutoscaler (HPA) from [the Kubernetes Field Manual](/docs/kubernetes/).

It was written against **KEDA 2.21.1** (released 2026-11-15) and its official Helm chart at the same version, checked against the official KEDA documentation on 2026-12-12. KEDA is a Cloud Native Computing Foundation (CNCF) **graduated** project. Graduated is the highest of the foundation's three maturity levels (sandbox, incubating, graduated). KEDA reached it on 2023-08-22, and the CNCF project page confirmed that status on 2026-12-12.

## Purpose and Scope

The Kubernetes HorizontalPodAutoscaler (HPA) changes the replica count of a Deployment or StatefulSet to keep a metric near a target. By default it reads only CPU and memory. To read any other number, Kubernetes needs a metrics adapter: a service that answers the Kubernetes external metrics API, so the HPA can ask it for a value such as "messages waiting in this queue". KEDA is that adapter. It reads from dozens of event sources (message queues, streaming logs, databases, cloud provider metrics and Prometheus series), so you do not write an adapter yourself.

KEDA adds two things that a plain HPA does not do:

- **Scale to zero and back.** KEDA stops every pod of a workload when there is no work and starts the workload again when work arrives. HPA scale-to-zero was for a long time an opt-in alpha feature (HPAScaleToZero). Kubernetes 1.37 makes it beta and on by default, but only for object or external metrics, which still need an adapter that serves the metric. KEDA provides the event sources, the activation decision and that adapter in one install.
- **One Job per unit of work.** A separate object, `ScaledJob`, starts a Kubernetes Job for each piece of work instead of scaling a long-running Deployment.

Here is a concrete example. A Deployment reads orders from a Kafka topic. Its **lag** is the number of orders written to the topic that the consumers have not processed yet. With a plain HPA, you need a separate adapter to supply the lag before the HPA can scale on it, or drop to zero replicas at night when no orders arrive. With KEDA, one `ScaledObject` reads the lag directly from Kafka, adds replicas as the lag grows, and scales the Deployment to zero when the lag is zero.

KEDA scales pods, not nodes. A cluster autoscaler adds a node when pods cannot be scheduled for lack of capacity, and removes a node when it is no longer needed. KEDA only decides how many pods a workload should have. The two work together without knowing about each other: KEDA asks for more pods than the cluster can fit, the pods that cannot be scheduled cause the cluster autoscaler to add nodes, and when KEDA scales down, the cluster autoscaler removes the empty nodes.

### The Three KEDA Components

KEDA runs as three components. You check each one when you diagnose a problem. Two of the Deployment names depend on the install method, so the table gives the Helm name first and the manifest bundle name second:

| Component | What It Does |
| --- | --- |
| Operator | A Deployment (`keda-operator`) that watches `ScaledObject` and `ScaledJob` resources, checks each trigger, and creates or updates the HPA behind each `ScaledObject`. |
| Metrics server | A Deployment (`keda-operator-metrics-apiserver` with Helm, `keda-metrics-apiserver` with manifests) that answers external metrics requests. It registers with the Kubernetes API aggregation layer, the part of the API server that forwards requests for an extra API to the service that provides it. The HPA controller reads its numbers from here. |
| Admission webhook | A Deployment (`keda-admission-webhooks` with Helm, `keda-admission` with manifests) that checks each `ScaledObject` and `ScaledJob` when you create or change it, and rejects a bad definition before it reaches the operator. |

### The KEDA Resources

KEDA adds its own resource types to Kubernetes through custom resource definitions (CRDs). The rest of the manual uses these four:

- A **`ScaledObject`** connects one or more triggers to an existing Deployment, StatefulSet or other scalable resource. A **trigger** is one event source and the rule for reading it, for example "the lag of consumer group `order-processor` on topic `orders`". KEDA creates a standard HPA behind the `ScaledObject`. KEDA decides only when to go from zero to one replica (called **activation**). The HPA decides how many replicas to run between one and the maximum.
- A **`ScaledJob`** connects triggers to a Job template. No HPA is involved. KEDA creates one Job per unit of work and lets each Job run to completion.
- A **`TriggerAuthentication`** holds the credentials a trigger needs, such as a broker password, read from a Kubernetes Secret. A `ScaledObject` or `ScaledJob` refers to it, so the secret never appears in the trigger's own fields.
- A **`ClusterTriggerAuthentication`** is the cluster-wide version of `TriggerAuthentication`, usable from any namespace.

The figure shows how the operator, the metrics server and the HPA share the scaling work for one `ScaledObject`.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/keda-light.svg" alt="How KEDA scales one Deployment that reads orders from a Kafka topic. You apply a ScaledObject, and the KEDA operator watches it. The operator reads the consumer lag from Kafka on every polling interval. When work appears, the operator itself scales the Deployment from zero to one replica, and when the work is gone it scales it back to zero. Between one replica and the maximum, the HPA that KEDA created decides: it asks the KEDA metrics server for the lag through the Kubernetes API aggregation layer, the metrics server gets the value from the operator, and the HPA sets the Deployment's replica count." width="760" height="387" loading="lazy" />
  <img class="fig-d" src="/diagrams/keda-dark.svg" alt="" aria-hidden="true" width="760" height="387" loading="lazy" />
  <figcaption>Two parts set the replica count. The operator alone moves the Deployment between zero and one replica, and the HPA it created moves it between one and the maximum, using the lag the metrics server reports.</figcaption>
</figure>

## Deploy KEDA

KEDA runs only inside Kubernetes. The operator watches cluster resources and the metrics server registers with the API server, so there is no standalone or Docker Compose install. Choose one of the two install methods below, then confirm the pods with the same check.

### On Kubernetes With Helm

Choose Helm when you manage the rest of your cluster with Helm, or when you want `helm upgrade` for later version changes. [The Helm manual](/docs/helm/) covers Helm itself. The KEDA project publishes the official chart, [`kedacore/keda` on Artifact Hub](https://artifacthub.io/packages/helm/kedacore/keda).

Add the chart repository:

```console
$ helm repo add kedacore https://kedacore.github.io/charts
```

Update your local chart index:

```console
$ helm repo update
```

Save a `values.yaml` with the settings you are most likely to change. `watchNamespace` limits which namespaces the operator acts on. Leave it empty to watch every namespace. The resource values below are the chart defaults, written out so you can change them:

```yaml
# values.yaml
watchNamespace: ""

resources:
  operator:
    requests:
      cpu: 100m
      memory: 100Mi
    limits:
      cpu: "1"
      memory: 1000Mi
```

Install the chart into its own namespace, pinned to the version this manual was checked against:

```console
$ helm install keda kedacore/keda --version 2.21.1 -n keda --create-namespace -f values.yaml
```

### On Kubernetes With Manifests

Choose the manifest bundle for a cluster without Helm, or when you want to review every object before it reaches the API server. Each KEDA release publishes a combined manifest. Use it as published and do not write your own, because it contains the CRDs, the role-based access control (RBAC) rules and the admission webhook's certificate setup as one tested set.

KEDA's CRDs are large. A normal client-side `kubectl apply` stores a copy of each object in an annotation, and for these CRDs that copy is bigger than Kubernetes allows. A server-side apply does not store that copy, so always use `--server-side`.

Apply the combined bundle, which includes the CRDs, the operator, the metrics server and the admission webhook:

```console
$ kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1.yaml
```

If the Kubernetes API server cannot reach KEDA's webhook (for example, because a network policy blocks it), apply the core bundle instead. It leaves out the admission webhook, so only the CRD schema checks your resources:

```console
$ kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1-core.yaml
```

### Confirm KEDA Is Running

Check that the KEDA pods are running, whichever install method you used:

```console
$ kubectl get pods -n keda
```

Expect the operator and the metrics server in `Running` state, plus the admission webhook unless you applied the core bundle. Then check that the metrics server is registered with the API server. `True` means the HPA controller can read KEDA's metrics:

```console
$ kubectl get apiservice v1beta1.external.metrics.k8s.io -o jsonpath='{.status.conditions[?(@.type=="Available")].status}'
```

Treat either install as a lab starting point. Before you depend on it in production:

- Set the operator's resource requests and limits from the number of `ScaledObject` and `ScaledJob` resources in your cluster.
- Run more than one metrics server replica (`metricsServer.replicaCount` in the chart) if a short gap in autoscaling during an upgrade matters to you. Extra replicas reduce the gap when one replica fails or restarts. They do not make KEDA faster.
- Keep every trigger credential in a `TriggerAuthentication` backed by a Kubernetes Secret, never in plain trigger fields. [The Secrets manual](/docs/secrets/) covers keeping that Secret out of Git.

## Scale a Deployment on Kafka Lag

With KEDA running, you can scale your first workload. A `ScaledObject` is the resource you use most often. It adds an external metric, here Kafka lag, to the standard HPA of a Deployment you already run.

Kafka tracks progress per **consumer group**, a set of consumers that share the work of reading a topic. The group's lag is the number of records written to the topic that the group has not processed yet. [The Kafka manual](/docs/kafka/) covers consumer groups and lag in depth.

Save this as `kafka-scaledobject.yaml`. It scales a Deployment named `order-processor` on the lag of its consumer group:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: order-processor
  namespace: <namespace>
spec:
  scaleTargetRef:
    name: order-processor
  pollingInterval: 30
  cooldownPeriod: 300
  minReplicaCount: 0
  maxReplicaCount: 10
  triggers:
    - type: kafka
      metadata:
        bootstrapServers: kafka-bootstrap.kafka.svc.cluster.local:9092
        consumerGroup: order-processor
        topic: orders
        lagThreshold: "50"
        offsetResetPolicy: latest
```

Each field controls one part of the scaling:

- `scaleTargetRef.name` is the name of the Deployment to scale, in the same namespace.
- `pollingInterval` (default 30 seconds) is how often KEDA checks the trigger.
- `cooldownPeriod` (default 300 seconds) is how long KEDA waits after the trigger was last active before it scales the workload to zero. It applies only to the step down to zero. The HPA handles every other scale-down.
- `minReplicaCount` (default 0) is the lowest replica count. Set it to `0` only when it is safe for this workload to stop completely.
- `maxReplicaCount` (default 100) is the highest replica count.
- `lagThreshold` (default 10) is the total lag, summed across all partitions, that counts as one replica's worth of work. For example, with a threshold of 50 and a total lag of 200, the HPA aims for 4 replicas, up to `maxReplicaCount`.
- `offsetResetPolicy` (default `latest`) tells the scaler how to calculate lag when the group has no valid committed offset. Match it to the consumer application's own offset-reset setting; changing the `ScaledObject` does not change where the application reads. With `latest` and the default `scaleToZeroOnInvalidOffset: false`, the scaler reports a lag of 1 for a partition with no valid offset, so a new consumer group keeps one replica running until it commits an offset.

Apply it:

```console
$ kubectl apply -f kafka-scaledobject.yaml
```

Check the `ScaledObject`. The `READY` column is `True` when KEDA accepted the object and can read the trigger. The `ACTIVE` column is `True` when a trigger reports work right now:

```console
$ kubectl get scaledobject -n <namespace> order-processor
```

Confirm that KEDA created an HPA from the `ScaledObject`. The HPA is named `keda-hpa-<scaledobject-name>` by default:

```console
$ kubectl get hpa -n <namespace> keda-hpa-order-processor
```

Read the full status conditions when you need the reason behind `READY` or `ACTIVE`:

```console
$ kubectl get scaledobject -n <namespace> order-processor -o jsonpath='{.status.conditions}'
```

Remove the `replicas` field from the Deployment's manifest once KEDA manages it. If a GitOps tool such as [Argo CD](/docs/argocd/) or [Flux](/docs/flux/) keeps writing a fixed `replicas` value, it overwrites the HPA's choice on every sync and the replica count jumps back and forth.

### Keep Broker Credentials in a TriggerAuthentication

Most production brokers require a login. Never put a username or password in the trigger's `metadata`, because anyone who can read the `ScaledObject` can read them. Put them in a Kubernetes Secret and point a `TriggerAuthentication` at that Secret.

Kafka authenticates clients with SASL (Simple Authentication and Security Layer). The `sasl` parameter names the method: `plaintext`, `scram_sha256`, `scram_sha512`, `gssapi`, `oauthbearer` or `none` (the default). Set `tls` to `enable` when the broker also requires TLS.

Save this as `kafka-triggerauth.yaml`. It reads the method, username and password from an existing Secret named `kafka-client-secret` that has the keys `sasl`, `username` and `password`:

```yaml
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: kafka-creds
  namespace: <namespace>
spec:
  secretTargetRef:
    - parameter: sasl
      name: kafka-client-secret
      key: sasl
    - parameter: username
      name: kafka-client-secret
      key: username
    - parameter: password
      name: kafka-client-secret
      key: password
```

Apply it in the same namespace as the `ScaledObject`:

```console
$ kubectl apply -f kafka-triggerauth.yaml
```

In `kafka-scaledobject.yaml`, add `authenticationRef` to the trigger so that it uses these credentials, then apply the file again:

```yaml
triggers:
  - type: kafka
    metadata:
      bootstrapServers: kafka-bootstrap.kafka.svc.cluster.local:9092
      consumerGroup: order-processor
      topic: orders
      lagThreshold: "50"
    authenticationRef:
      name: kafka-creds
```

### Scale on NATS JetStream Lag Instead

The NATS JetStream trigger follows the same pattern as Kafka. For the `nats-jetstream` trigger, lag is the consumer's pending messages (not yet delivered) plus its delivered messages that are not yet acknowledged. KEDA reads these numbers from the NATS server's HTTP monitoring endpoint, not through a NATS client connection. [The NATS manual](/docs/nats/) covers streams and consumers.

A trigger for a stream named `orders` and a consumer named `order-processor` looks like this. `$G` is the name of the default NATS account when you have not configured accounts:

```yaml
triggers:
  - type: nats-jetstream
    metadata:
      natsServerMonitoringEndpoint: "nats.nats.svc.cluster.local:8222"
      account: "$G"
      stream: "orders"
      consumer: "order-processor"
      lagThreshold: "50"
```

`lagThreshold` defaults to 10, the same as Kafka. You can also put `natsServerMonitoringEndpoint` and `account` in a `TriggerAuthentication` instead of the trigger's metadata, in the same way as the Kafka credentials above.

## Scale on a Prometheus Query

A queue's lag is not always the right signal. The `prometheus` trigger scales on any query written in PromQL, the Prometheus query language, as long as the query returns a single number. Use it when the signal is derived, for example queue depth divided by processing rate, or a saturation ratio.

The trigger below scales an API Deployment on the number of requests it is handling right now. The Deployment exposes this as a gauge (a metric that goes up and down) named `http_requests_in_flight`, and the Prometheus server from [the Prometheus manual](/docs/prometheus/) scrapes it.

This metric comes from the API pods themselves, so keep at least one replica running: at zero replicas no pod serves requests, the gauge never rises, and nothing wakes the workload up. To scale an API to zero, use a signal that stays available while every API pod is stopped, such as a separate queue or a request-routing component. Add this to the `ScaledObject` for the API Deployment:

```yaml
minReplicaCount: 1
triggers:
  - type: prometheus
    metadata:
      serverAddress: http://prometheus.monitoring.svc.cluster.local:9090
      query: sum(http_requests_in_flight{app="api"})
      threshold: "20"
      activationThreshold: "1"
```

The query sums the gauge directly, without `rate()`. Use `rate()` only on counters (metrics that only go up, such as `http_requests_total`). Prometheus defines `rate()` for counters, so applying it to a gauge returns a meaningless number.

The two thresholds do different jobs:

- `threshold` is the query value that counts as one replica's worth of load. At 60 requests in flight, the HPA aims for 3 replicas.
- `activationThreshold` (default 0) is the value the query must exceed before KEDA treats the trigger as active. While the value stays at or below it and `minReplicaCount` is `0`, KEDA can scale the workload to zero. With `minReplicaCount: 1`, as here, activation never stops the last replica.

Keep the activation threshold well below the scaling threshold. If the two are close, small changes in load near the boundary move the workload between zero and one replica again and again.

If the query returns no data, KEDA ignores the empty result by default (`ignoreNullValues: "true"`). Set `ignoreNullValues: "false"` when an empty result should count as an error, for example because it means Prometheus lost the scrape target.

A Prometheus server that requires authentication uses the same `TriggerAuthentication` pattern as Kafka. Add `authModes` to the trigger metadata to name the method: `bearer`, `basic`, `tls` or `custom`. Separate several methods with a comma, for example `"tls,basic"`.

## Combine More Than One Trigger

A single `ScaledObject` can list more than one trigger. Use this when a workload should react to either of two independent signals. The example below watches Kafka lag and an error rate from Prometheus on the same Deployment:

```yaml
triggers:
  - type: kafka
    name: order-lag
    metadata:
      bootstrapServers: kafka-bootstrap.kafka.svc.cluster.local:9092
      consumerGroup: order-processor
      topic: orders
      lagThreshold: "50"
  - type: prometheus
    name: order-errors
    metadata:
      serverAddress: http://prometheus.monitoring.svc.cluster.local:9090
      query: sum(rate(order_processor_errors_total[5m]))
      threshold: "5"
```

KEDA combines the triggers differently for its two decisions:

- **Activation (zero to one replica)** uses OR. The workload starts as soon as any one trigger is active, even if every other trigger is quiet.
- **Scaling (one replica to the maximum)** uses the highest result. The HPA computes a replica count for each trigger and uses the largest. A workload with high Kafka lag and few errors scales to match the lag, not an average of the two.

The optional `name` field on each trigger identifies it in `status.conditions` and in the operator's logs, so you can tell which trigger failed.

## Tune Scaling Behavior

The defaults in the examples above (a 30-second poll, a 300-second cooldown, a maximum of 100 replicas) suit a lab, not every workload. Decide these settings on purpose before a `ScaledObject` carries production traffic.

### Set the Cooldown From Your Startup Time

`cooldownPeriod` balances cost against readiness. A short cooldown scales a workload to zero soon after work stops. That saves resources, but the next message waits for a cold start. A long cooldown keeps pods running through a short quiet period, at the cost of idle pods. Base it on how long your workload takes to start and become ready, not on the default.

A new `ScaledObject` with `minReplicaCount: 0` can scale its workload to zero soon after you create it, before any work arrives. `initialCooldownPeriod` (default 0 seconds) delays the start of the cooldown after the `ScaledObject` is first created. Set it when a new workload needs time to start and receive its first work.

### Hold a Safe Replica Count When the Trigger Source Fails

If KEDA cannot read a trigger source, the HPA has no number to act on. `fallback` gives KEDA a fixed replica count to use while the source is in an error state. It needs both fields:

- `failureThreshold` is how many failed checks in a row KEDA accepts before it falls back.
- `replicas` is the replica count KEDA uses until the source answers again.

```yaml
spec:
  fallback:
    failureThreshold: 3
    replicas: 6
```

`fallback` works only on a `ScaledObject`, not a `ScaledJob`, and not on CPU or memory triggers. When it is in effect, the `FALLBACK` column of `kubectl get scaledobject` shows `True`.

### Slow Down Scale-Down in the HPA

`advanced.horizontalPodAutoscalerConfig.behavior` is copied as-is into the `behavior` field of the HPA that KEDA creates. It controls how fast the HPA adds or removes replicas between one and the maximum. It does not change how KEDA reads the metric. By default, the HPA waits until the load has stayed low for 300 seconds and then can remove all extra replicas at once. This example waits 600 seconds and then removes at most one pod per minute:

```yaml
spec:
  advanced:
    horizontalPodAutoscalerConfig:
      behavior:
        scaleDown:
          stabilizationWindowSeconds: 600
          policies:
            - type: Pods
              value: 1
              periodSeconds: 60
```

## Run a Job Per Message With ScaledJob

So far, every example scaled a long-running Deployment that processes many messages over its life. A `ScaledJob` fits a different case: each unit of work runs in its own Kubernetes Job, finishes and exits. Use it for work that must not share state between messages, or for long tasks that should not stop when a Deployment scales down. An example is a batch transform that renders one report per request.

KEDA uses the metric only to decide how many Jobs to create. It does not hand a report to any Job. This template assumes you already have a `render-one` image that connects to the report queue, claims one report, processes it, acknowledges success and exits. Supply the queue address and credentials through the Job template, for example from a Secret. Two behaviors keep the worker safe:

- A worker that fails before it acknowledges must leave the report for another worker to claim, and processing the same report twice must do no harm, because Kubernetes retries failed Jobs.
- A worker that finds the queue empty, because another Job claimed the last report first, must exit with success.

Save this as `scaledjob.yaml`. It creates Jobs in proportion to the queue depth, using the same trigger fields a `ScaledObject` uses:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledJob
metadata:
  name: report-renderer
  namespace: <namespace>
spec:
  jobTargetRef:
    template:
      spec:
        containers:
          - name: renderer
            image: registry.example.test/report-renderer:1.4.0
            command: ["render-one"]
        restartPolicy: Never
    backoffLimit: 2
  pollingInterval: 15
  maxReplicaCount: 20
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  triggers:
    - type: prometheus
      metadata:
        serverAddress: http://prometheus.monitoring.svc.cluster.local:9090
        query: sum(report_render_queue_depth)
        threshold: "1"
```

The `ScaledJob` fields mean the following:

- `jobTargetRef` is a normal Kubernetes Job spec. `backoffLimit` is how many times Kubernetes retries a failed Job.
- `pollingInterval` (default 30 seconds) is how often KEDA checks the trigger.
- `maxReplicaCount` (default 100) limits how many Jobs KEDA runs at once, not Deployment replicas. KEDA subtracts the Jobs already running before it creates new ones.
- `minReplicaCount` (default 0) is the number of Jobs KEDA keeps created even with no work, which avoids start-up time for the first message.
- `successfulJobsHistoryLimit` and `failedJobsHistoryLimit` (both default 100) set how many finished Jobs KEDA keeps for inspection before it deletes them. A small number such as 3 keeps `kubectl get jobs` readable.

A `ScaledJob` has no `cooldownPeriod`. With no trigger activity and `minReplicaCount` at 0, KEDA creates no Jobs.

Apply it:

```console
$ kubectl apply -f scaledjob.yaml
```

Watch Jobs appear as the trigger reports work. KEDA labels every Job it creates with `scaledjob.keda.sh/name`:

```console
$ kubectl get jobs -n <namespace> -l scaledjob.keda.sh/name=report-renderer --watch
```

## Scope Credentials and Access

The `TriggerAuthentication` from the Kafka section works inside one namespace. This section covers sharing credentials across namespaces and limiting what the KEDA operator can read.

### Share One Credential With ClusterTriggerAuthentication

A `TriggerAuthentication` is namespaced. Only a `ScaledObject` or `ScaledJob` in the same namespace can use it, so one team's broker credentials stay out of another team's triggers by default.

Sometimes many namespaces use the same credential, for example a platform-wide Prometheus server that every team's `ScaledObject` queries. For that case, use a `ClusterTriggerAuthentication`. It has the same `spec` fields as a `TriggerAuthentication`, but it is cluster-scoped, so any namespace can use it without a copy of the Secret:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ClusterTriggerAuthentication
metadata:
  name: prometheus-platform
spec:
  secretTargetRef:
    - parameter: bearerToken
      name: prometheus-platform-token
      key: token
```

Refer to it from a trigger with `kind: ClusterTriggerAuthentication` under `authenticationRef`. Without `kind`, `authenticationRef` looks for a namespaced `TriggerAuthentication`, so a cluster-scoped reference always needs it:

```yaml
authenticationRef:
  name: prometheus-platform
  kind: ClusterTriggerAuthentication
```

A `ClusterTriggerAuthentication` reads its Secret from the namespace KEDA is installed in (`keda` in this manual), not from the namespace of the `ScaledObject` that uses it. To keep the Secret in another namespace, set the operator's `KEDA_CLUSTER_OBJECT_NAMESPACE` environment variable to that namespace.

### Limit What the Operator Can Read

`watchNamespace` changes which namespaces the operator acts on. It does not change the operator's permissions. The Helm chart installs a cluster-wide ClusterRole, and by default that role lets the operator read Secrets in every namespace.

To limit Secret access, set `permissions.operator.restrict.secret: true` in the chart values. Set `permissions.metricServer.restrict.secret: true` as well, so the metrics server follows the same rule. The operator can then read Secrets only in its own namespace. Namespaced `TriggerAuthentication` resources can then no longer read Secrets in application namespaces, so keep the credentials in the KEDA namespace and use `ClusterTriggerAuthentication`. `permissions.operator.restrict.namesAllowList` limits Secret access further, to a list of Secret names.

## Operate KEDA

Once workloads scale on KEDA, the daily work is pausing scaling for maintenance, upgrading, watching KEDA's own health, and planning for a site with no outside network.

KEDA keeps no database. Its state is its Kubernetes resources (`ScaledObject`, `ScaledJob`, `TriggerAuthentication`) and the HPAs it creates. Keep your manifests or Helm values in Git as the source of truth. Use a cluster backup tool such as [Velero](/docs/velero/) to recover the Secrets that a `TriggerAuthentication` refers to.

### Pause Scaling for Maintenance

Pause a `ScaledObject` or `ScaledJob` instead of deleting it, for example during maintenance on the system it scales or on its trigger source. KEDA checks the pause annotation before it changes anything. On a `ScaledObject`, `autoscaling.keda.sh/paused: "true"` keeps the current replica count.

Pause a `ScaledObject`:

```console
$ kubectl annotate scaledobject -n <namespace> order-processor autoscaling.keda.sh/paused=true --overwrite
```

To scale to a fixed count and then pause, use `autoscaling.keda.sh/paused-replicas` instead. This example holds the workload at 2 replicas:

```console
$ kubectl annotate scaledobject -n <namespace> order-processor autoscaling.keda.sh/paused-replicas=2 --overwrite
```

Resume scaling by removing the annotation. The trailing `-` removes it:

```console
$ kubectl annotate scaledobject -n <namespace> order-processor autoscaling.keda.sh/paused-
```

If you used `paused-replicas`, remove that annotation the same way. KEDA scales again only after every pause annotation is gone. On a `ScaledJob`, only `autoscaling.keda.sh/paused` works: it stops KEDA from creating new Jobs. Use `scaledjob` in place of `scaledobject` in the pause and resume commands. `paused-replicas` has no effect on a `ScaledJob`.

### Upgrade KEDA

Upgrade in the same order you installed: the CRDs before the operator, with the same method you installed with. Read the release notes for every version between your current one and the target first, because trigger metadata fields sometimes change between minor versions.

With Helm, `helm upgrade` updates the CRDs and the components in one step, because the KEDA chart installs its CRDs (chart value `crds.install`, default `true`). Run `helm repo update`, then upgrade the release to the target chart version with the same values file:

```console
$ helm upgrade keda kedacore/keda --version <new-version> -n keda -f values.yaml
```

With manifests, apply the combined bundle for the target version. The URL has the same form as the install URL, with the new version in both places:

```console
$ kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v<new-version>/keda-<new-version>.yaml
```

After the upgrade, list every `ScaledObject` and check that each one still shows `READY` as `True`:

```console
$ kubectl get scaledobject -A
```

### Watch KEDA's Own Metrics

A `ScaledObject`'s status tells you about one object. KEDA's own Prometheus metrics tell you whether KEDA is healthy across the whole cluster. The operator, the metrics server and the admission webhook each expose metrics on port 8080 at `/metrics`. Scrape them with the Prometheus server from [the Prometheus manual](/docs/prometheus/). These metrics answer the common questions:

| Metric | What It Tells You |
| --- | --- |
| `keda_scaler_metrics_value` | The last value each scaler read, the number the HPA uses. |
| `keda_scaler_detail_errors_total` | Errors per scaler. A failing trigger source shows here even while other triggers keep working. |
| `keda_scaled_object_errors_total` | Errors per `ScaledObject`. |
| `keda_scaled_object_paused` | `1` for each paused `ScaledObject`. Alert on it to catch a maintenance pause that nobody removed. |

To read the metrics by hand, forward the operator's port to your machine. The command keeps running until you stop it:

```console
$ kubectl port-forward -n keda deployment/keda-operator 8080:8080
```

In a second terminal, read the scaler metrics:

```console
$ curl -s http://localhost:8080/metrics | grep keda_scaler
```

### Run at a Disconnected Site

KEDA itself needs network access only to the Kubernetes API and to its trigger sources. At a disconnected site, the trigger sources are the real dependency. A `ScaledObject` that watches a remote queue or a cloud metric cannot scale correctly while that source is out of reach. `fallback` exists for this case.

Set a fallback replica count for every trigger that depends on something outside the site. Then test it on a lab cluster: block the trigger source and confirm that the Deployment holds at the fallback count instead of scaling to zero.

### Uninstall KEDA

Delete your `ScaledObject` and `ScaledJob` resources before you remove KEDA. Each one carries a finalizer, a marker that tells Kubernetes to wait for the KEDA operator to clean up before it deletes the object. If the operator is gone first, those objects stay in deletion. [ScaledObject Stays in Terminating After Delete](#scaledobject-stays-in-terminating-after-delete) gives the fix.

Deleting a `ScaledObject` leaves its workload at the current replica count, unless `advanced.restoreToOriginalReplicaCount` is `true` (the default is `false`). Check each workload's replica count after you delete its `ScaledObject`.

Confirm that no `ScaledObject` or `ScaledJob` remains in any namespace. The command prints `No resources found` when none remain:

```console
$ kubectl get scaledobject,scaledjob -A
```

This command uninstalls the KEDA Helm release. Autoscaling stops for every workload that KEDA scaled:

```console
$ helm uninstall keda -n keda
```

If you installed with manifests, delete the same bundle you applied. This removes KEDA and its CRDs, which also deletes any KEDA resources that still exist, and autoscaling stops for every workload that KEDA scaled:

```console
$ kubectl delete -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1.yaml
```

## Failure Modes and Fixes

The entries below are named for what you see. Each one gives the likely causes, the command that tells them apart, and the fix.

### ScaledObject Exists but Nothing Scales

Symptom: you applied a `ScaledObject` and the Deployment's replica count never changes. Likely causes, in order:

1. KEDA cannot read the trigger, because the address, topic, query or credentials are wrong. `READY` is `False`, or `Unknown` when only some of several triggers fail.
2. `scaleTargetRef.name` does not match a Deployment in the same namespace. `READY` is `False`.
3. The load has never crossed the activation threshold. `READY` is `True` and `ACTIVE` is `False`.

Check the `READY` and `ACTIVE` columns first:

```console
$ kubectl get scaledobject -n <namespace> <name>
```

Read the events and conditions on the object for the reason:

```console
$ kubectl describe scaledobject -n <namespace> <name>
```

If the events do not explain it, read the operator's log for the trigger error:

```console
$ kubectl logs -n keda deployment/keda-operator --tail=100
```

Fix the trigger's connection fields, credentials or target name. If `ACTIVE` is `False` and `READY` is `True`, KEDA works as configured: confirm that the workload really receives the load you expect, or lower the activation threshold.

### Apply Fails: Workload Already Managed by an HPA

Symptom: `kubectl apply` of a `ScaledObject` fails with an admission webhook error such as `the workload 'order-processor' of type 'apps/v1.Deployment' is already managed by the hpa 'order-processor'`, or a similar message naming another `ScaledObject`. Cause: one workload can have only one HPA. The webhook rejects a second `ScaledObject` or a `ScaledObject` for a workload that already has its own HPA.

List the HPAs in the namespace to find the one that owns the workload:

```console
$ kubectl get hpa -n <namespace>
```

Delete the old HPA, or move its CPU or memory target into the `ScaledObject` as a `cpu` or `memory` trigger. If another `ScaledObject` owns the workload, merge the two trigger lists into one `ScaledObject`.

### Deployment Scales Up but Never Back to Zero

Symptom: replicas grow under load, but the Deployment never returns to zero after the work stops. Likely causes:

1. `minReplicaCount` is above `0`. This is the configuration working as written.
2. The `cooldownPeriod` has not passed since the trigger was last active.
3. The trigger metric never drops to or below its activation threshold, for example because a Prometheus query still returns a small value.
4. For Kafka, a partition has no valid committed offset. With `offsetResetPolicy: latest` and the default `scaleToZeroOnInvalidOffset: false`, the scaler reports a lag of 1 for it, as [Scale a Deployment on Kafka Lag](#scale-a-deployment-on-kafka-lag) explains.

Print the configured minimum and cooldown:

```console
$ kubectl get scaledobject -n <namespace> <name> -o jsonpath='{.spec.minReplicaCount}{"\n"}{.spec.cooldownPeriod}{"\n"}'
```

If `ACTIVE` still shows `True` long after the work stopped, the metric is the cause:

```console
$ kubectl get scaledobject -n <namespace> <name>
```

Set `minReplicaCount` to `0` if you want scale to zero, wait out the cooldown, or raise the activation threshold above the metric's idle value. Scale-down from many replicas to one follows the HPA's own stabilization window (300 seconds by default), not `cooldownPeriod`.

### Deployment Stays at Zero After Deleting the ScaledObject

Symptom: you deleted a `ScaledObject` and the Deployment stays at zero replicas. Cause: KEDA leaves the workload at its current replica count when you delete a `ScaledObject`, unless `advanced.restoreToOriginalReplicaCount` is `true`. If the workload was at zero, it stays at zero.

Check the current replica count:

```console
$ kubectl get deployment -n <namespace> <name>
```

Scale it back by hand:

```console
$ kubectl scale deployment -n <namespace> <name> --replicas=1
```

### ScaledObject Stays in Terminating After Delete

Symptom: `kubectl delete scaledobject` does not return, or the object still shows in `kubectl get scaledobject` long after you deleted it. Cause: the object's finalizer waits for the KEDA operator, and the operator is not running, usually because KEDA was uninstalled first.

Check whether the operator is running:

```console
$ kubectl get pods -n keda
```

If KEDA is still installed, fix the operator so it can finish the cleanup. If you already removed KEDA, remove the finalizer by hand. This skips KEDA's own cleanup for that object, including the restore of the original replica count when `advanced.restoreToOriginalReplicaCount` is `true`:

```console
$ kubectl patch scaledobject -n <namespace> <name> --type=merge -p '{"metadata":{"finalizers":null}}'
```

For a `ScaledJob`, run the same command with `scaledjob` in place of `scaledobject`.

### Kafka Lag Stays High Even Though Pods Scaled Up

Symptom: the `ScaledObject` scaled `order-processor` to several replicas, but the consumer group's lag does not fall. Likely causes:

1. The topic has fewer partitions than the replica count you need. In Kafka, one partition is read by only one consumer in a group, so extra replicas would sit idle. KEDA therefore does not scale past the partition count by default.
2. The Deployment already runs `maxReplicaCount` replicas.
3. The consumers are slow or failing on each message, so more replicas do not help.

Compare the current replica count with `maxReplicaCount`:

```console
$ kubectl get hpa -n <namespace> keda-hpa-order-processor
```

Read the topic's partition count with the Kafka tools from [the Kafka manual](/docs/kafka/):

```console
$ kafka-topics.sh --bootstrap-server <host:port> --describe --topic orders
```

If the partition count limits you, add partitions to the topic. Set `allowIdleConsumers: "true"` on the trigger only if you accept idle replicas, for example so that consumers are already running when you add partitions later. If the HPA is at `maxReplicaCount`, raise the maximum. If neither applies, check the consumer pods' logs for processing errors.

### "Unable to Get External Metric" in HPA Events

Symptom: `kubectl describe hpa -n <namespace> keda-hpa-<name>` shows a `FailedGetExternalMetric` event with `unable to get external metric`. Likely causes: the KEDA metrics server is not running, it is not registered with the API aggregation layer, or a network rule blocks the API server from reaching it.

Check whether the metrics server is registered and available:

```console
$ kubectl get apiservice v1beta1.external.metrics.k8s.io -o jsonpath='{.status.conditions}'
```

Check whether the metrics server pod is running:

```console
$ kubectl get pods -n keda
```

If the pod is not running or the APIService is not `Available`, restart the metrics server. This command uses the Helm name; with the manifest bundle, the Deployment is `keda-metrics-apiserver`:

```console
$ kubectl rollout restart -n keda deployment/keda-operator-metrics-apiserver
```

If the pod runs but the APIService still reports a connection error, open the network path from the Kubernetes API server to the metrics server's Service in the `keda` namespace.

### ScaledJob Creates Far More Jobs Than Expected

Symptom: a burst of work creates many more Jobs than seems reasonable, close to `maxReplicaCount`. Cause: this is the design working as configured. KEDA creates one Job per unit of work it detects, up to `maxReplicaCount` running at once. A large backlog fills that limit within a few polls.

Count the Jobs KEDA created:

```console
$ kubectl get jobs -n <namespace> -l scaledjob.keda.sh/name=<name>
```

Lower `maxReplicaCount` to the number of Jobs your downstream system and cluster can handle at the same time. Use a longer `pollingInterval` if the trigger source reports work in bursts.

### Applying the Manifest Bundle Fails With a Metadata Annotation Error

Symptom: `kubectl apply -f keda-<version>.yaml` without `--server-side` fails with `metadata.annotations: Too long: must have at most 262144 bytes`. Cause: a client-side apply stores a copy of each object in an annotation, and KEDA's CRDs are too large for it. Run the same command again with `--server-side`, which does not store that copy.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm install keda kedacore/keda --version 2.21.1 -n keda --create-namespace` | Install KEDA with Helm |
| `kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1.yaml` | Install KEDA from the official manifest bundle |
| `kubectl get pods -n keda` | Confirm the operator, metrics server and webhook are running |
| `kubectl get apiservice v1beta1.external.metrics.k8s.io` | Confirm the metrics server is registered |
| `kubectl get scaledobject -n <namespace> <name>` | Show `READY`, `ACTIVE`, `FALLBACK` and `PAUSED` for a `ScaledObject` |
| `kubectl describe scaledobject -n <namespace> <name>` | Read the events that explain a `ScaledObject`'s state |
| `kubectl get hpa -n <namespace> keda-hpa-<scaledobject-name>` | Show the HPA a `ScaledObject` created |
| `kubectl get jobs -n <namespace> -l scaledjob.keda.sh/name=<name>` | List the Jobs a `ScaledJob` created |
| `kubectl annotate scaledobject -n <namespace> <name> autoscaling.keda.sh/paused=true --overwrite` | Pause scaling without deleting the object |
| `kubectl annotate scaledobject -n <namespace> <name> autoscaling.keda.sh/paused-` | Resume scaling |
| `kubectl logs -n keda deployment/keda-operator --tail=100` | Read the operator's trigger errors |
| `kubectl port-forward -n keda deployment/keda-operator 8080:8080` | Reach the operator's metrics on `localhost:8080` |
| `helm upgrade keda kedacore/keda --version <new-version> -n keda -f values.yaml` | Upgrade KEDA with Helm, CRDs included |
| `kubectl get scaledobject -A` | Check `READY` on every `ScaledObject` after an upgrade |
| `kubectl get scaledobject,scaledjob -A` | Confirm none remain before you uninstall KEDA |

| Setting | Default | Meaning |
| --- | --- | --- |
| `pollingInterval` | 30 seconds | How often KEDA checks a trigger |
| `cooldownPeriod` | 300 seconds | Wait after the last active trigger before scaling a `ScaledObject` to zero |
| `initialCooldownPeriod` | 0 seconds | Delay before the cooldown starts after a `ScaledObject` is created |
| `minReplicaCount` | 0 | Lowest replica count (`ScaledObject`) or Jobs kept created (`ScaledJob`) |
| `maxReplicaCount` | 100 | Highest replica count (`ScaledObject`) or Jobs running at once (`ScaledJob`) |
| `successfulJobsHistoryLimit`, `failedJobsHistoryLimit` | 100 each | Finished Jobs a `ScaledJob` keeps before cleanup |
| `advanced.restoreToOriginalReplicaCount` | false | Restore the original replica count when the `ScaledObject` is deleted |
| Kafka and NATS JetStream `lagThreshold` | 10 | Total lag that counts as one replica's worth of work |
| Kafka `allowIdleConsumers` | false | Whether replicas may exceed the topic's partition count |
| Prometheus `activationThreshold` | 0 | Value the query must exceed before the trigger is active |
| Prometheus `ignoreNullValues` | true | Treat an empty query result as no data rather than an error |

## Sources

- [Kubernetes v1.37: Scale Workloads to Zero with HorizontalPodAutoscaler](https://kubernetes.io/blog/2026/09/02/kubernetes-v1-37-hpa-scale-to-zero-beta/): HPAScaleToZero beta and on by default in 1.37; needs an object or external metric.
- [KEDA 2.21.1 release](https://github.com/kedacore/keda/releases/tag/v2.21.1): the release date, its manifest bundle assets and changelog.
- [CNCF announces KEDA graduation](https://www.cncf.io/announcements/2023/08/22/cloud-native-computing-foundation-announces-graduation-of-kubernetes-autoscaler-keda/): the 2023-08-22 graduation date and criteria.
- [Deploying KEDA](https://keda.sh/docs/2.21/deploy/): the Helm and manifest install commands, the core bundle without webhooks, `--server-side`, uninstalling, and removing finalizers.
- [KEDA concepts](https://keda.sh/docs/2.21/concepts/): how KEDA extends the HPA and the split between activation and scaling.
- [Scaling Deployments, StatefulSets and custom resources](https://keda.sh/docs/2.21/concepts/scaling-deployments/): the pause and paused-replicas annotations and how to resume.
- [ScaledObject specification](https://keda.sh/docs/2.21/reference/scaledobject-spec/): every `ScaledObject` field and its default, including `cooldownPeriod`, `initialCooldownPeriod`, `fallback` and `restoreToOriginalReplicaCount`.
- [ScaledJob specification](https://keda.sh/docs/2.21/reference/scaledjob-spec/): `ScaledJob` fields and defaults, including `minReplicaCount`, `maxReplicaCount` and the history limits.
- [Scaling Jobs (ScaledJob)](https://keda.sh/docs/2.21/concepts/scaling-jobs/): `jobTargetRef`, scaling strategies and pausing a `ScaledJob`.
- [Apache Kafka scaler](https://keda.sh/docs/2.21/scalers/apache-kafka/): the `kafka` trigger's fields, the partition limit, and the `sasl` and `tls` authentication parameters.
- [NATS JetStream scaler](https://keda.sh/docs/2.21/scalers/nats-jetstream/): the `nats-jetstream` trigger's fields.
- [Prometheus scaler](https://keda.sh/docs/2.21/scalers/prometheus/): the `prometheus` trigger's fields, including `threshold`, `activationThreshold`, `ignoreNullValues` and `authModes`.
- [Authentication](https://keda.sh/docs/2.21/concepts/authentication/): `TriggerAuthentication` versus `ClusterTriggerAuthentication` and their scope.
- [Integrate with Prometheus](https://keda.sh/docs/2.21/integrations/prometheus/): KEDA's own metrics and the port 8080 `/metrics` endpoint.
- [Operating KEDA on a cluster](https://keda.sh/docs/2.21/operate/cluster/): high availability of the operator and metrics server, `WATCH_NAMESPACE`, and restricting Secret access.
- [KEDA Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/kedacore/keda): the official chart, its values (including `watchNamespace`, `metricsServer.replicaCount` and `permissions.operator.restrict`) and version history.
- [KEDA source, ScaledObject admission webhook](https://github.com/kedacore/keda/blob/v2.21.1/apis/keda/v1alpha1/scaledobject_webhook.go): the "already managed by" rejection messages.
- [Kubernetes Horizontal Pod Autoscaling](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/): the HPA's behavior field, the default scale-down stabilization window, and removing `spec.replicas` from managed manifests.
- [Prometheus query functions](https://prometheus.io/docs/prometheus/latest/querying/functions/): `rate()` applies only to counters.

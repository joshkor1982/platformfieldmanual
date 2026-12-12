---
title: "KEDA Field Manual"
description: "Install KEDA, scale a Deployment on Kafka or NATS lag and a Prometheus query, run a ScaledJob per message, and read why a ScaledObject did or did not scale."
sidebar:
  label: "KEDA"
  order: 8
---

Download the [KEDA PDF](/field-manuals/keda.pdf) for offline use, the [EPUB](/field-manuals/epub/keda.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#keda-field-manual).

## About This Manual

This manual covers KEDA (Kubernetes Event-Driven Autoscaling) as a platform operator: installing it, writing a `ScaledObject` that scales a Deployment on a Kafka or NATS JetStream trigger and a Prometheus trigger, writing a `ScaledJob` that runs one Kubernetes Job per unit of work, securing trigger credentials, and reading why a workload did or did not scale. It leaves out writing a custom scaler and KEDA's HTTP add-on, a separate project. Read [the Kubernetes Field Manual](/docs/kubernetes/) first for Deployments, Jobs and the HorizontalPodAutoscaler (HPA) this manual builds on. The trigger examples assume [the Kafka Field Manual](/docs/kafka/), [the NATS Field Manual](/docs/nats/) or [the Prometheus Field Manual](/docs/prometheus/) for the systems KEDA reads from; you do not need all three, only the one matching your trigger.

It was written against **KEDA 2.21.1** (released 2026-11-15) and its official Helm chart at the same version, checked against the official KEDA documentation on 2026-12-12. KEDA is a Cloud Native Computing Foundation (CNCF) **graduated** project, the highest of the foundation's three maturity levels (sandbox, incubating, graduated), reached on 2023-08-22 and confirmed current on the CNCF project page on 2026-12-12.

## What It Is

The Kubernetes HorizontalPodAutoscaler (HPA) scales a Deployment or StatefulSet by watching a metric and adjusting replica count to keep it near a target. Out of the box it only reads CPU and memory; reading anything else means standing up a metrics adapter that implements Kubernetes' external or custom metrics API. KEDA is that adapter, built to read from dozens of event sources (message queues, streaming logs, databases, cloud provider metrics, and the Prometheus series you already collect) without you writing one.

KEDA does two more things a plain HPA cannot. It scales to and from zero replicas, pausing a workload entirely when there is no work and starting it again when a trigger fires, which the HPA alone never does because the HPA requires at least one running pod to measure. And it can scale a Kubernetes Job per unit of work through a separate object, `ScaledJob`, instead of scaling a long-running Deployment.

KEDA scales pods, not nodes. A cluster autoscaler adds or removes nodes when pods are unschedulable for lack of capacity; KEDA decides how many pods a Deployment, StatefulSet or Job should have in the first place. The two work together without either one knowing about the other: KEDA grows a Deployment past what the cluster can currently schedule, the resulting unschedulable pods trigger the cluster autoscaler to add nodes, and when KEDA later scales back down, nodes that are no longer needed become the cluster autoscaler's problem to remove.

A concrete example: a Deployment consumes orders from a Kafka topic. With a plain HPA you would need a separate external metrics adapter to read consumer lag at all, and the Deployment could never scale to zero overnight when no orders arrive. With KEDA, a `ScaledObject` reads the same consumer group's lag directly from Kafka, scales the Deployment up as lag grows, and scales it to zero when the topic is empty.

KEDA has three parts you meet in every diagnosis:

| Part | What It Does |
| --- | --- |
| Operator | A Deployment (`keda-operator`) that watches `ScaledObject` and `ScaledJob` resources, runs each one's trigger logic, and creates or updates the underlying HPA for a `ScaledObject`. |
| Metrics server | A Deployment (`keda-operator-metrics-apiserver`) that registers with the Kubernetes API aggregation layer and answers external metrics queries, which is what the HPA controller actually polls. |
| Admission webhook | Validates `ScaledObject` and `ScaledJob` resources at creation and update, catching a bad trigger definition before it reaches the operator. |

Two custom resources carry the rest of the manual. A **`ScaledObject`** attaches triggers to an existing Deployment, StatefulSet or other scalable resource and drives a standard Kubernetes HPA underneath it; the 1-to-*n* scaling decision is the HPA's, and KEDA only owns the 0-to-1 activation decision and the external metric the HPA reads. A **`ScaledJob`** attaches triggers to a Job template directly, with no HPA involved; KEDA creates one Job per detected unit of work and lets each one run to completion. A **`TriggerAuthentication`** (or its cluster-scoped twin, `ClusterTriggerAuthentication`) holds the credentials a trigger needs, referenced from a `ScaledObject` or `ScaledJob` instead of writing secrets into the trigger's metadata.

## Deploy KEDA

KEDA's operator and metrics server both run against the Kubernetes API: the operator watches cluster resources and the metrics server registers with the API aggregation layer, so there is no standalone mode. Docker Compose does not apply.

### On Kubernetes With Helm

Choose Helm when you manage the rest of your cluster with Helm or want `helm upgrade` for later version changes. The project publishes the official chart, [`kedacore/keda` on Artifact Hub](https://artifacthub.io/packages/helm/kedacore/keda), maintained by the KEDA project itself.

Add the chart repository:

```console
$ helm repo add kedacore https://kedacore.github.io/charts
```

Update your local chart index:

```console
$ helm repo update
```

Save a `values.yaml` with the settings you are most likely to change. `watchNamespace` narrows which namespaces the operator watches, useful in a shared cluster; leave it empty to watch every namespace:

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

Install the chart pinned to the version this manual checked, into its own namespace:

```console
$ helm install keda kedacore/keda --version 2.21.1 -n keda --create-namespace -f values.yaml
```

Confirm every component is running:

```console
$ kubectl get pods -n keda
```

### On Kubernetes With Manifests

Choose the manifest bundle for a cluster with no Helm, or to review the exact objects before they reach the API server. The project publishes a combined manifest with each release; do not hand-write a replacement for it, because it bundles the CRDs, RBAC and the admission webhook's certificate configuration in one tested set.

Apply the combined bundle, which includes the CRDs, the operator, the metrics server and the webhook. KEDA's CRDs are large enough that a client-side apply can exceed the annotation size Kubernetes allows, so use a server-side apply:

```console
$ kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1.yaml
```

If your cluster's admission controllers cannot reach KEDA's webhook (for example, a restrictive network policy on `kube-system`), use the webhook-free bundle instead, which validates resources only through the CRD schema:

```console
$ kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1-core.yaml
```

Confirm every component is running, the same check as the Helm path:

```console
$ kubectl get pods -n keda
```

Either deploy method is a lab starting point. Set real resource requests and limits on the operator from your cluster's workload count before you rely on it, run more than one metrics server replica if a brief autoscaling gap during an upgrade matters to you, and keep trigger credentials in a `TriggerAuthentication` backed by a Kubernetes Secret rather than plain values; [the Secrets manual](/docs/secrets/) covers keeping that Secret out of Git.

## Scale a Deployment on Kafka Lag

A `ScaledObject` is the object you reach for most: it drives the standard HPA for a Deployment you already run, adding an external metric the HPA alone cannot read.

Save this as `kafka-scaledobject.yaml`, scaling a Deployment named `order-processor` on the lag of its consumer group:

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

`pollingInterval` (default 30 seconds) is how often KEDA checks the trigger. `cooldownPeriod` (default 300 seconds) is how long KEDA waits after the trigger last reported activity before scaling a Deployment back to `minReplicaCount`; set `minReplicaCount` to `0` only when it is safe for this workload to pause entirely. `lagThreshold` is the summed lag across the consumer group's partitions that KEDA treats as "one replica's worth of work"; at twice that lag, the HPA sizes the Deployment toward two replicas, up to `maxReplicaCount`.

Apply it:

```console
$ kubectl apply -f kafka-scaledobject.yaml
```

Confirm KEDA created an HPA from it. By default the HPA is named `keda-hpa-<scaledobject-name>`:

```console
$ kubectl get hpa -n <namespace> keda-hpa-order-processor
```

Watch the `ScaledObject` status for its active condition, which tells you whether KEDA considers the trigger active right now, separate from how many replicas the HPA has chosen:

```console
$ kubectl get scaledobject -n <namespace> order-processor -o jsonpath='{.status.conditions}'
```

A broker that needs a username and password should never put them in the trigger's plain metadata. Save a `TriggerAuthentication` that reads them from an existing Secret, then reference it from the trigger with `authenticationRef`:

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

A NATS JetStream stream reads lag the same way Kafka does, by comparing a consumer's delivered sequence against the stream's current sequence, exposed through the NATS monitoring endpoint rather than a client protocol. The trigger for [the NATS manual](/docs/nats/)'s stream and consumer model looks like this:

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

`natsServerMonitoringEndpoint` and `account` can also come from a `TriggerAuthentication` rather than the trigger's plain metadata, the same pattern as the Kafka credentials above.

## Scale on a Prometheus Query

A `ScaledObject` is not limited to a queue's own lag metric; the `prometheus` trigger lets you scale on any PromQL query that returns one number, which is useful when the signal you care about is derived (queue depth divided by processing rate, a saturation ratio, an error budget) rather than a single trigger-native value.

Save this trigger as part of a `ScaledObject` that scales an API Deployment on its own in-flight request gauge, scraped by [the Prometheus manual](/docs/prometheus/)'s server:

```yaml
triggers:
  - type: prometheus
    metadata:
      serverAddress: http://prometheus.monitoring.svc.cluster.local:9090
      query: sum(rate(http_requests_in_flight{app="api"}[2m]))
      threshold: "20"
      activationThreshold: "1"
```

`threshold` is the query value that corresponds to one replica's worth of load; `activationThreshold` is the lower value below which KEDA considers the trigger inactive and allows scaling to zero if `minReplicaCount` is `0`. Keep the two separate: a low `activationThreshold` with a much higher `threshold` avoids a workload flapping between zero and one replica on noise near the activation boundary.

A query against a Prometheus instance that requires authentication uses the same `authModes` and `TriggerAuthentication` pattern as the Kafka and NATS triggers; `authModes` accepts `bearer`, `basic`, `tls` or `custom`, combined with a comma when more than one applies.

## Combine More Than One Trigger

A single `ScaledObject` can list more than one trigger, which suits a workload that should react to either of two independent signals, for example a consumer lag trigger and a derived Prometheus trigger watching the same Deployment from a different angle.

```yaml
triggers:
  - type: kafka
    metadata:
      bootstrapServers: kafka-bootstrap.kafka.svc.cluster.local:9092
      consumerGroup: order-processor
      topic: orders
      lagThreshold: "50"
  - type: prometheus
    metadata:
      serverAddress: http://prometheus.monitoring.svc.cluster.local:9090
      query: sum(rate(order_processor_errors_total[5m]))
      threshold: "5"
```

KEDA's two scaling decisions treat multiple triggers differently. Activation (the 0-to-1 decision) is an OR across triggers: the workload activates the moment any one trigger reports itself active, even if every other trigger is quiet. Scaling (the 1-to-*n* decision, owned by the generated HPA) takes the highest replica count any trigger's metric implies, so a workload under heavy Kafka lag and low error volume still scales to match the lag, not an average of the two. Give each trigger in a combined `ScaledObject` its own `name` field when you need to tell them apart in `status.conditions` or in the operator's logs.

## Run a Job Per Message With ScaledJob

A `ScaledObject` scales a long-running process that pulls many units of work over its lifetime. A `ScaledJob` is the right object when each unit of work should run in its own Kubernetes Job, finish, and exit, for example a batch transform that must not share state between messages.

Save this as `scaledjob.yaml`, running one Job per message on a queue-depth trigger, reusing the same kind of trigger metadata a `ScaledObject` would use:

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
            image: <registry>/report-renderer:1.4.0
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

`pollingInterval` (default 30 seconds) still governs how often KEDA checks the trigger. `maxReplicaCount` (default 100) caps concurrent Jobs rather than Deployment replicas; `successfulJobsHistoryLimit` and `failedJobsHistoryLimit` (both default 100) bound how many finished Jobs KEDA keeps around for inspection before garbage collecting them, and a lab value of a few is easier to read than the default. There is no `minReplicaCount` or `cooldownPeriod` on a `ScaledJob`: with no trigger activity, KEDA creates no Jobs.

Apply it:

```console
$ kubectl apply -f scaledjob.yaml
```

Watch Jobs appear as the trigger reports work:

```console
$ kubectl get jobs -n <namespace> -l scaledjob.keda.sh/name=report-renderer --watch
```

Pause either object type without deleting it, for planned maintenance on the thing it scales, with an annotation KEDA checks before creating anything new:

```console
$ kubectl annotate scaledobject -n <namespace> order-processor autoscaling.keda.sh/paused=true --overwrite
```

## Tune Scaling Behavior

The defaults in the examples above (a 30-second poll, a 300-second cooldown, a 100-replica ceiling) suit a lab, not every workload. Three settings are worth deciding deliberately before a `ScaledObject` carries production traffic.

`cooldownPeriod` trades responsiveness for stability. A short cooldown scales a Deployment to zero quickly after work stops, which is good for cost and bad for a workload whose cold start is slow; a long cooldown keeps capacity warm through a brief lull at the cost of idle pods. Set it from your workload's real startup time, not from the default.

`fallback` protects you from a trigger source that stops answering, which otherwise leaves the HPA with no metric to act on. It requires both fields together: `failureThreshold` is how many consecutive polling failures KEDA tolerates before falling back, and `replicas` is the fixed replica count it falls back to while the trigger source is unreachable:

```yaml
spec:
  fallback:
    failureThreshold: 3
    replicas: 6
```

`advanced.horizontalPodAutoscalerConfig.behavior` passes through directly to the generated HPA's own `behavior` field, which controls how fast the HPA scales up or down once KEDA has supplied the metric; use it to slow down scale-down specifically, without touching how KEDA computes the metric itself.

## Scope Credentials and Access

A `TriggerAuthentication` is namespaced: it can only be referenced by `ScaledObject` and `ScaledJob` resources in the same namespace, which keeps one team's broker credentials out of another team's triggers by default. When several namespaces legitimately share one set of credentials, for example a platform-wide Prometheus server every team's `ScaledObject` queries, use `ClusterTriggerAuthentication` instead. It has the same `spec` fields as `TriggerAuthentication`, but is cluster-scoped, so reference it from any namespace without copying the Secret into each one:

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

Reference it from a trigger with `authenticationRef.kind: ClusterTriggerAuthentication`; the default `kind` on `authenticationRef` is the namespaced `TriggerAuthentication`, so a cluster-scoped reference always needs the explicit `kind`. A `ClusterTriggerAuthentication`'s `secretTargetRef` looks for the Secret in the namespace KEDA itself is installed in (`keda` in the examples above), not in the namespace of the `ScaledObject` referencing it; override that with the operator's `KEDA_CLUSTER_OBJECT_NAMESPACE` environment variable if your Secret lives elsewhere.

The operator's own RBAC is cluster-wide by default, which is what lets `watchNamespace` stay empty and still see every namespace's `ScaledObject` resources. Set `watchNamespace` to a single namespace only when you also intend to scope the operator's ClusterRole down to a Role in that namespace; setting the value without narrowing the RBAC leaves the broader permission in place while only pretending to restrict what the operator acts on.

## Operate KEDA

KEDA's own state is its Kubernetes resources (`ScaledObject`, `ScaledJob`, `TriggerAuthentication`) and the HPAs it generates; there is no database to back up. Treat your manifests or Helm values as the source of truth, and a cluster backup tool such as [Velero](/docs/velero/) as the recovery path for the Secrets a `TriggerAuthentication` references.

Upgrading KEDA follows the same order as installing it: update the CRDs before the operator, using whichever of Helm or the manifest bundle you installed with. `helm upgrade` handles both in one step; with manifests, re-apply the same combined bundle at the new version with `kubectl apply --server-side`. Read the release notes for the versions you cross, since a trigger's metadata fields occasionally change between minor versions, and run `kubectl get scaledobject -A` afterward to confirm every object the admission webhook still accepts.

The operator exposes its own Prometheus metrics on port 8080 at `/metrics`, which answer a different question than a `ScaledObject`'s status conditions: not whether one object is active, but whether KEDA itself is healthy across the whole cluster. Scrape these into [the Prometheus manual](/docs/prometheus/)'s server rather than only reading them by hand. `keda_scaler_metrics_value` reports the raw value each scaler last read, `keda_scaler_detail_errors_total` counts errors per scaler so a trigger source that is failing shows up even while other triggers keep working, and `keda_scaled_object_paused` reports 1 for any `ScaledObject` currently paused, which catches a maintenance pause someone forgot to lift.

For a disconnected site, KEDA itself needs no external network access beyond reaching the trigger source and the Kubernetes API, both already local concerns. The trigger sources are the actual dependency: a `ScaledObject` watching a remote queue or a cloud metric cannot scale correctly while that source is unreachable, which is exactly what `fallback` exists for. Decide a fallback replica count for every trigger that depends on something outside the site, and test the fallback by blocking the trigger source on a lab cluster and confirming the Deployment holds at the fallback count instead of scaling to zero.

## When It Breaks

### ScaledObject Exists but Nothing Scales

Symptom: you applied a `ScaledObject` and the Deployment's replica count never changes. Likely causes, in order: the generated HPA was never created because the admission webhook rejected the object, the trigger's connection details are wrong so KEDA cannot read a metric at all, or the workload's actual load has never crossed the activation threshold. Check both the HPA and the object's own status conditions:

```console
$ kubectl get hpa,scaledobject -n <namespace> <name>
```

Read the operator's log for the specific trigger error if the status conditions do not explain it:

```console
$ kubectl logs -n keda deployment/keda-operator --tail=100
```

Fix the trigger's connection metadata, or confirm the workload is actually generating the load you expect the trigger to see.

### Deployment Scales Up but Never Back to Zero

Symptom: replicas grow under load, as expected, but the Deployment never returns to zero after work stops. Likely causes: `minReplicaCount` is set above `0`, the trigger metric never drops below `activationThreshold` because of a stale or cached value, or the `cooldownPeriod` has not yet elapsed since the last activity. Confirm the configured minimum first, since a non-zero `minReplicaCount` is working as configured, not broken:

```console
$ kubectl get scaledobject -n <namespace> <name> -o jsonpath='{.spec.minReplicaCount}{"\n"}{.spec.cooldownPeriod}'
```

Lower `minReplicaCount` to `0` if scale-to-zero is actually wanted, or wait out the cooldown and recheck.

### Kafka Consumer Lag Stays High Even Though Pods Scaled Up

Symptom: the `ScaledObject` scaled `order-processor` to several replicas, but the Kafka consumer group's lag does not fall. Cause: by default KEDA will not scale a consumer group past its partition count, because the extra replicas would sit idle with no partition to read; if the topic has fewer partitions than your `maxReplicaCount`, the extra replicas never get work. Check the topic's partition count against the current replica count, and either raise partitions on the topic or set `allowIdleConsumers: "true"` on the trigger if idle consumers are an acceptable trade for faster catch-up once partitions are added later.

### "Unable to Get External Metric" in HPA Events

Symptom: `kubectl describe hpa keda-hpa-<name>` shows an event like `unable to get external metric ... FailedGetExternalMetric`. Likely causes: the KEDA metrics server is not running or not registered with the API aggregation layer, or a networking rule blocks the HPA controller from reaching it. Confirm the metrics server is healthy and registered:

```console
$ kubectl get apiservice v1beta1.external.metrics.k8s.io -o jsonpath='{.status.conditions}'
```

Restart the metrics server if it is unregistered, or open the network path between `kube-controller-manager` and the metrics server's Service.

### ScaledJob Creates Far More Jobs Than Expected

Symptom: a burst of trigger activity creates many more Jobs than seem reasonable, close to `maxReplicaCount`. Cause: this is the design working as configured, one Job per detected unit of work, not a malfunction; a large backlog at a short `pollingInterval` creates a Job per poll until the backlog or `maxReplicaCount` is exhausted. Lower `maxReplicaCount` to the concurrency your downstream system or cluster can actually absorb, and consider a longer `pollingInterval` if the trigger source reports work in bursts.

### Applying the Manifest Bundle Fails With a Metadata Annotation Error

Symptom: `kubectl apply -f keda-<version>.yaml` without `--server-side` fails with `metadata.annotations: Too long: must have at most 262144 bytes`. Cause: KEDA's CRDs are large enough that `kubectl`'s default client-side apply, which stores the previous object in an annotation, exceeds Kubernetes' annotation size limit. Re-run the same command with `--server-side`, which does not store that annotation.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm install keda kedacore/keda --version 2.21.1 -n keda --create-namespace` | Install KEDA with Helm |
| `kubectl apply --server-side -f https://github.com/kedacore/keda/releases/download/v2.21.1/keda-2.21.1.yaml` | Install KEDA from the official manifest bundle |
| `kubectl get pods -n keda` | Confirm the operator, metrics server and webhook are running |
| `kubectl get hpa -n <ns> keda-hpa-<scaledobject-name>` | Show the HPA a `ScaledObject` generated |
| `kubectl get scaledobject -n <ns> <name> -o jsonpath='{.status.conditions}'` | Read why a `ScaledObject` is or is not active |
| `kubectl get jobs -n <ns> -l scaledjob.keda.sh/name=<name>` | List Jobs a `ScaledJob` created |
| `kubectl annotate scaledobject -n <ns> <name> autoscaling.keda.sh/paused=true --overwrite` | Pause scaling without deleting the object |
| `kubectl logs -n keda deployment/keda-operator --tail=100` | Read the operator's trigger errors |
| `curl -s http://<operator-pod-ip>:8080/metrics \| grep keda_scaler` | Read KEDA's own scaler metrics directly |

| Setting | Default | Meaning |
| --- | --- | --- |
| `pollingInterval` | 30 seconds | How often KEDA checks a trigger |
| `cooldownPeriod` | 300 seconds | Wait after last activity before scaling a `ScaledObject` to `minReplicaCount` |
| `minReplicaCount` | 0 | Floor the HPA will not scale a `ScaledObject` below |
| `maxReplicaCount` | 100 | Ceiling for replicas (`ScaledObject`) or concurrent Jobs (`ScaledJob`) |
| `successfulJobsHistoryLimit`, `failedJobsHistoryLimit` | 100 each | Finished Jobs a `ScaledJob` retains before cleanup |
| Kafka `lagThreshold` | 10 | Summed partition lag treated as one replica's worth of work |
| Kafka `allowIdleConsumers` | false | Whether replicas may exceed the topic's partition count |

## Sources

- [KEDA 2.21.1 release](https://github.com/kedacore/keda/releases/tag/v2.21.1): the release, its manifest bundle assets and changelog.
- [CNCF announces KEDA graduation](https://www.cncf.io/announcements/2023/08/22/cloud-native-computing-foundation-announces-graduation-of-kubernetes-autoscaler-keda/): the 2023-08-22 graduation date and criteria.
- [Deploying KEDA](https://keda.sh/docs/2.17/deploy/): the Helm and manifest install commands, including `--server-side` and why it is needed.
- [KEDA concepts](https://keda.sh/docs/2.17/concepts/): how KEDA extends the HPA and the 0-to-1 versus 1-to-*n* scaling split.
- [ScaledObject specification](https://keda.sh/docs/2.17/reference/scaledobject-spec/): every spec field and its default, including `pollingInterval`, `cooldownPeriod` and `fallback`.
- [Scaling Jobs (ScaledJob)](https://keda.sh/docs/2.17/concepts/scaling-jobs/): `jobTargetRef`, history limits, `scalingStrategy` and the pause annotation.
- [Apache Kafka scaler](https://keda.sh/docs/2.17/scalers/apache-kafka/): the `kafka` trigger's metadata fields and TriggerAuthentication options.
- [NATS JetStream scaler](https://keda.sh/docs/2.17/scalers/nats-jetstream/): the `nats-jetstream` trigger's metadata fields.
- [Prometheus scaler](https://keda.sh/docs/2.17/scalers/prometheus/): the `prometheus` trigger's metadata fields, including `threshold` and `authModes`.
- [KEDA Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/kedacore/keda): the official chart, its values and version history.
- [Integrate with Prometheus](https://keda.sh/docs/2.21/integrations/prometheus/): the operator's own metrics, including `keda_scaler_metrics_value`, `keda_scaler_detail_errors_total` and `keda_scaled_object_paused`.
- [Authentication at Scale](https://keda.sh/docs/2.17/concepts/authentication/): `TriggerAuthentication` versus `ClusterTriggerAuthentication` and their scope.

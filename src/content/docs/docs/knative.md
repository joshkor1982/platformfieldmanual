---
title: "Knative Field Manual"
description: "Install Knative Serving and Eventing in a lab cluster, deploy a scale-to-zero Service, split traffic across Revisions, wire a Source through a Broker and Trigger, and find why a cold start or an event never arrives."
sidebar:
  label: "Knative"
  order: 65
---

Download the [Knative PDF](/field-manuals/knative.pdf) for offline use, the [EPUB](/field-manuals/epub/knative.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#knative-field-manual).

## About This Manual

This manual covers Knative Serving and Eventing from a shell: installing both with the Knative Operator or with plain release manifests, the Service, Configuration, Revision and Route objects that make a container scale to zero and take traffic, splitting traffic across Revisions, the autoscaler and activator that drive scale to zero and cold starts, and the Broker, Trigger, Source and CloudEvents objects that wire event producers to consumers. It leaves out Knative Functions (a developer-facing layer built on Serving and Eventing), writing a custom Source or Channel, and progressive-delivery tools such as Flagger that build on top of traffic splitting. Read the [Kubernetes Field Manual](/docs/kubernetes/) first; you need a Kubernetes cluster you administer and `kubectl`. The [Event-Driven Architecture Field Manual](/docs/event_driven/) covers the general patterns (queues, delivery guarantees, idempotent consumers) that this manual assumes and does not re-teach.

It was written against **Knative Serving 1.24.2** (released 2026-12-08), **Knative Eventing 1.24.1** (released 2026-12-01), the **Knative Operator 1.24.2** (released 2026-12-01), and **kn CLI 1.24.1** (released 2026-12-01). Knative is a graduated project of the Cloud Native Computing Foundation (CNCF), the open source foundation that hosts Kubernetes itself; CNCF announced the graduation in September 2025, alongside the Knative 1.20 release. Every command, custom resource field, annotation and default in this manual was checked against the official Knative documentation and the project's GitHub releases on 2026-12-12.

## What It Is

Knative runs two kinds of workload on top of a Kubernetes cluster. The first is a container that should scale to zero pods when nobody is calling it, and come back on the first request: a web hook handler, an internal API that gets traffic in bursts, a cost-sensitive service that should not burn CPU hours overnight. The second is wiring together event producers and consumers (a service that publishes "an order shipped" and several services that react to it) without hand-wiring each pair. Knative ships as **two independently installable components** that answer these two problems:

| Component | Answers | Core objects |
| --- | --- | --- |
| Serving | How a container becomes a scale-to-zero, request-driven HTTP service | Service, Configuration, Revision, Route |
| Eventing | How events get from a producer to the consumers that want them | Broker, Trigger, Source, Channel |

You can install either component alone. A platform that only needs scale-to-zero HTTP services never has to touch Eventing, and a platform that only needs event routing between already-running services never has to touch Serving. A third component, **Knative Functions**, builds a developer-facing `func` CLI on top of both; this manual does not cover it.

Knative had a third component once. **Knative Build** ran container builds from source, before Knative donated that work to a separate project, Tekton Pipelines, in 2019. Current Knative documentation names only Serving, Eventing and Functions as the project's components; Knative Build does not exist in the current release, and a build pipeline today is a separate concern, outside Knative entirely.

Eventing's **Sources**, the objects that pull or receive events from something outside Knative and publish them as CloudEvents, are split the same way Kubernetes splits in-tree and out-of-tree storage drivers. A few Sources, including PingSource and ApiServerSource (both covered later in this manual), ship inside Knative Eventing's core release and are enabled the moment you install it. Many others, including the Kafka, RabbitMQ and Redis Sources, live in separate `knative-extensions` repositories and are installed on their own. This split is the current, steady state of the project, not a migration in progress: check a Source's own repository before you assume it ships with core Eventing.

A concrete example ties Serving and Eventing together. A Service built from a container image, scaled to zero most of the day, receives a CloudEvent through a Trigger whenever a Broker gets an event it is subscribed to; the first event since the last request pays a cold start, and Knative's autoscaler brings the pod back for it. Nothing forces you to combine them. Most platforms start with Serving alone, for the scale-to-zero behavior, and add Eventing only once something needs to fan events out to more than one consumer.

## Deploy Knative

Knative Serving and Eventing run only inside a Kubernetes cluster. Every object either component adds, from a Service to a Broker, is a Kubernetes custom resource that the Serving or Eventing controllers reconcile against the Kubernetes API, and Serving's data plane needs a networking layer already running in the cluster to route traffic to a Revision. There is no standalone server and no Compose equivalent, so Docker Compose does not apply and this section skips that subsection.

Knative does not publish a Helm chart that installs Serving or Eventing themselves. What it does publish is an official Helm chart for the **Knative Operator**, a controller you install once that then installs and manages Serving and Eventing from two custom resources, `KnativeServing` and `KnativeEventing`. Helm gets you the Operator's controller pod, not Serving or Eventing directly; you still create those two custom resources afterward, the same way whether the Operator itself arrived by Helm or by its plain manifest. That makes the two real deployment paths the Operator (with a choice of how you install the Operator itself) and the plain release manifests that every Knative release publishes with no operator layer at all. Both need a networking layer, covered in [Choose A Networking Layer](#choose-a-networking-layer); this section uses Kourier, Knative's own lightweight option, because it needs no other project installed first.

### On Kubernetes With The Knative Operator

Choose the Operator when you want one object, `KnativeServing` or `KnativeEventing`, to represent "this version of this component, configured this way," and you want upgrades, networking layer choice and resource sizing handled by reconciling that object instead of re-running a manifest sequence by hand. This is the path the project's own install docs lead with.

The project publishes the official chart, [`knative-operator/knative-operator`](https://knative.github.io/operator), maintained by the Knative project itself. Add the chart repository:

```console
$ helm repo add knative-operator https://knative.github.io/operator
```

Refresh the index:

```console
$ helm repo update
```

Install the Operator, pinned to its current chart release. The chart's version can lag the Operator controller's own patch releases, so confirm the version before a real install:

```console
$ helm search repo knative-operator/knative-operator --versions
```

Install it into its own namespace:

```console
$ helm install knative-operator --create-namespace --namespace knative-operator knative-operator/knative-operator --version 1.24.0
```

If you would rather skip Helm, the plain manifest installs the same Operator, pinned by the release tag in the URL:

```console
$ kubectl apply -f https://github.com/knative/operator/releases/download/knative-v1.24.2/operator.yaml
```

Confirm the Operator's own pod is running before you ask it to install anything:

```console
$ kubectl get pods -n knative-operator
```

Install Serving by applying a `KnativeServing` custom resource. Setting `spec.ingress.kourier.enabled: true` tells the Operator to deploy and manage Kourier itself, instead of you applying `net-kourier`'s manifest separately. Save this as `knative-serving.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: knative-serving
---
apiVersion: operator.knative.dev/v1beta1
kind: KnativeServing
metadata:
  name: knative-serving
  namespace: knative-serving
spec:
  version: "1.24.2"
  ingress:
    kourier:
      enabled: true
  config:
    network:
      ingress-class: "kourier.ingress.networking.knative.dev"
```

Apply it:

```console
$ kubectl apply -f knative-serving.yaml
```

Install Eventing the same way, with an empty `KnativeEventing` custom resource; it needs no networking layer of its own. Save this as `knative-eventing.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: knative-eventing
---
apiVersion: operator.knative.dev/v1beta1
kind: KnativeEventing
metadata:
  name: knative-eventing
  namespace: knative-eventing
spec:
  version: "1.24.1"
```

Apply it:

```console
$ kubectl apply -f knative-eventing.yaml
```

Watch the `KnativeServing` object's own status instead of guessing from pod states; `Ready: True` means the Operator considers the install complete:

```console
$ kubectl get knativeserving knative-serving -n knative-serving -o jsonpath='{.status.conditions}'
```

### On Kubernetes With Manifests

Choose plain manifests when a GitOps pipeline already applies raw YAML and adding an operator's own reconciliation loop on top is one moving part you would rather not own, or when you want to see exactly which objects a Knative release creates.

Install the Serving custom resource definitions (CRDs) first; the core components depend on them existing:

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v1.24.2/serving-crds.yaml
```

Install the Serving core components (the controllers, the autoscaler, the activator and the webhook):

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v1.24.2/serving-core.yaml
```

Install Kourier, matched to the same release tag:

```console
$ kubectl apply -f https://github.com/knative-extensions/net-kourier/releases/download/knative-v1.24.2/kourier.yaml
```

Tell Serving to route through Kourier instead of waiting for you to pick an ingress by hand:

```console
$ kubectl patch configmap/config-network --namespace knative-serving --type merge --patch '{"data":{"ingress-class":"kourier.ingress.networking.knative.dev"}}'
```

Confirm every Serving pod is running:

```console
$ kubectl get pods -n knative-serving
```

Install the Eventing CRDs:

```console
$ kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v1.24.1/eventing-crds.yaml
```

Install the Eventing core components:

```console
$ kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v1.24.1/eventing-core.yaml
```

A Broker needs a Channel implementation behind it. Install the in-memory Channel; the release itself documents this implementation as not suitable for production, which [Choose A Networking Layer](#choose-a-networking-layer) and [Wire Events With Brokers, Triggers And Sources](#wire-events-with-brokers-triggers-and-sources) return to:

```console
$ kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v1.24.1/in-memory-channel.yaml
```

Install the Broker implementation that routes through that Channel:

```console
$ kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v1.24.1/mt-channel-broker.yaml
```

Confirm every Eventing pod is running:

```console
$ kubectl get pods -n knative-eventing
```

### Prove A Service Serves A Request

These checks apply whichever path installed Serving. Save this as `hello.yaml`. It is deliberately not the usual Knative sample image, so you are pinning a real, versioned tag instead of `latest`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-knative
---
apiVersion: serving.knative.dev/v1
kind: Service
metadata:
  name: hello
  namespace: pfm-knative
spec:
  template:
    spec:
      containers:
        - image: nginx/nginx-unprivileged:1.29.8
          ports:
            - containerPort: 8080
```

Apply it:

```console
$ kubectl apply -f hello.yaml
```

Wait for the Service's own `Ready` condition, which only turns true once a Revision exists and the Route can reach it:

```console
$ kubectl wait -n pfm-knative --for=condition=Ready ksvc/hello --timeout=120s
```

Print the URL Knative assigned it. With no `config-domain` entries active, which is the default, Knative falls back to `example.com` as the route's domain suffix, so expect `http://hello.pfm-knative.example.com`:

```console
$ kubectl get ksvc hello -n pfm-knative -o jsonpath='{.status.url}'
```

That hostname is not real DNS, so prove the request by forwarding Kourier's gateway Service to your workstation. The command stays in the foreground:

```console
$ kubectl -n kourier-system port-forward svc/kourier 8080:80
```

In a second terminal, request it with the Host header the Route expects:

```console
$ curl -H "Host: hello.pfm-knative.example.com" http://127.0.0.1:8080
```

The nginx welcome page comes back. If it does not, [Service Stuck Unknown Or Not Ready](#service-stuck-unknown-or-not-ready) and [Requests 404 At The Gateway](#requests-404-at-the-gateway) in When It Breaks cover the two most common reasons. Confirm the pod actually scaled down once you stop requesting it, which proves scale to zero is working end to end, not just that the first request succeeded:

```console
$ kubectl get pods -n pfm-knative -w
```

Treat this lab as a starting point. A Service bound for real traffic needs a real domain in `config-domain` instead of `example.com`, TLS at the networking layer (the [TLS Certificates manual](/docs/tls_certificates/) covers issuing the certificate), and credentials pulled from [the Secrets manual](/docs/secrets/) instead of baked into the image. Delete the namespace when you finish with the example; it removes the Service and its Revisions, not Knative itself:

```console
$ kubectl delete namespace pfm-knative
```

## Serving's Core Objects

Deploying `hello.yaml` created four objects, even though you only wrote one. Knowing what each one does is what makes a stuck rollout or a stale Route diagnosable instead of mysterious.

| Object | Kind | What It Is |
| --- | --- | --- |
| Service | `Service` (`serving.knative.dev/v1`) | What you write. The top-level object: an image, its configuration, and how traffic should split across versions of it. |
| Configuration | `Configuration` | The desired state for one version of the Service, derived automatically from the Service's spec. You rarely edit this directly. |
| Revision | `Revision` | An immutable, point-in-time snapshot of one Configuration. Each Revision gets its own underlying Deployment-like set of pods, scaled independently. |
| Route | `Route` | Maps incoming traffic to one or more Revisions, by percentage or by name. |

The Service controller creates and owns the Configuration and the Route for you, both named after the Service. **Every time you change the Service's spec, the Configuration gets a new generation and the Service controller stamps out a new Revision for it.** Old Revisions are not deleted automatically; they stay around, scaled to zero, until you remove them or a retention policy does. The Route decides, independently of the Configuration, which of those Revisions actually receive traffic, which is what makes a canary rollout or an instant rollback possible: you are retargeting the Route, not rebuilding anything.

List the Revisions a Service has accumulated, newest last:

```console
$ kubectl get revisions -n pfm-knative -l serving.knative.dev/service=hello
```

Read the Route's current traffic allocation directly, rather than inferring it from the Service:

```console
$ kubectl get route hello -n pfm-knative -o jsonpath='{.status.traffic}'
```

Change the image tag in `hello.yaml` to `nginx/nginx-unprivileged:1.27.5` and reapply it, and a second Revision appears while the first stays exactly as it was: that immutability is why you can always route back to it.

## Split Traffic Across Revisions

A Route's `spec.traffic` list is how you move live traffic between Revisions without rebuilding anything, which is the mechanism behind a canary rollout, an instant rollback, and a staging URL that never sees production traffic.

Apply the second image from the previous section if you have not already, so two Revisions exist. List them and note their names; you need the exact Revision name, not the Service name, for a fixed split:

```console
$ kubectl get revisions -n pfm-knative -l serving.knative.dev/service=hello -o custom-columns=NAME:.metadata.name,GENERATION:.metadata.labels.serving\\.knative\\.dev/configurationGeneration
```

Save this as `traffic-split.yaml`, replacing the Revision names with the ones you listed. It sends 80 percent of live traffic to the first Revision, 20 percent to the second, and gives the second Revision its own permanent URL under the `canary` tag regardless of what the live split later becomes:

```yaml
apiVersion: serving.knative.dev/v1
kind: Service
metadata:
  name: hello
  namespace: pfm-knative
spec:
  template:
    spec:
      containers:
        - image: nginx/nginx-unprivileged:1.27.5
          ports:
            - containerPort: 8080
  traffic:
    - revisionName: <hello-revision-1>
      percent: 80
    - revisionName: <hello-revision-2>
      percent: 20
      tag: canary
```

Apply it:

```console
$ kubectl apply -f traffic-split.yaml
```

`percent` values across every target in the list must add up to 100, or the Service controller rejects the update; Knative does not silently renormalize a partial split. `tag` creates a second, named hostname for that one target, reachable at `canary-hello.pfm-knative.example.com` in this lab, in addition to whatever share of the main `hello` hostname's traffic it receives; a `percent: 0` entry with a tag is the normal way to stage a Revision for testing with no live traffic at all. Prove the split by repeating the baseline request several times through the same port-forward and comparing the `Server` response header, which differs between the two pinned nginx versions:

```console
$ for i in $(seq 1 10); do curl -sI -H "Host: hello.pfm-knative.example.com" http://127.0.0.1:8080 | grep ^Server; done
```

Prove the tagged URL always reaches the second Revision, regardless of the live split:

```console
$ curl -sI -H "Host: canary-hello.pfm-knative.example.com" http://127.0.0.1:8080 | grep ^Server
```

Set `spec.traffic` to a single entry with `latestRevision: true` to go back to the default behavior, where every new Revision automatically takes 100 percent of traffic the moment it becomes ready. That default is what `hello.yaml` used before this section touched `spec.traffic` at all.

## Scale To Zero And The Activator

Scale to zero is Knative Serving's reason to exist, and it works through two cooperating pieces: the autoscaler, which decides how many pods a Revision should have, and the **activator**, the component that catches a request when the answer is currently zero.

While a Revision is scaled up, the autoscaler (the Knative Pod Autoscaler, or KPA) watches request concurrency reported by the **queue-proxy**, a sidecar container Knative injects into every Revision pod to measure and enforce concurrency ahead of the application container. When traffic drops to nothing, the Ingress Gateway stops sending requests straight to pods and starts sending them to the activator instead. The activator holds, or buffers, any request that arrives while a Revision has zero ready pods, tells the autoscaler to scale the Revision back up, and forwards the held requests once a pod is ready. That hold is the cold start: the time between a request arriving at zero replicas and a pod being ready to answer it. The queue-proxy can do the same buffering job during a traffic burst between replicas, independent of the activator.

These annotations, set under `spec.template.metadata.annotations` on the Service (so they apply to the Revision the Service creates), are the ones that matter in a lab:

| Annotation | Default | Meaning |
| --- | --- | --- |
| `autoscaling.knative.dev/target` | unset per revision; `100` cluster-wide | Soft concurrency target per pod. The autoscaler adds pods to keep average concurrency near this number. |
| `autoscaling.knative.dev/target-utilization-percentage` | `70` | What fraction of the target the autoscaler actually aims for, so it scales up before the target is fully reached. |
| `autoscaling.knative.dev/window` | `60s` | The stable window: how much recent traffic history the autoscaler averages over for normal scaling decisions. |
| `autoscaling.knative.dev/min-scale` | `0` if scale to zero is enabled and the class is KPA, `1` otherwise | The fewest pods a Revision may have while serving. |
| `autoscaling.knative.dev/max-scale` | `0`, meaning unlimited | The most pods a Revision may have. |
| `autoscaling.knative.dev/initial-scale` | `1` | How many pods a brand new Revision starts with, before the autoscaler takes over. |
| `autoscaling.knative.dev/scale-to-zero-pod-retention-period` | `0s` | The minimum time the last pod stays up after the autoscaler decides to scale to zero. |

Two more settings live in the cluster-wide `config-autoscaler` ConfigMap rather than as per-revision annotations: `enable-scale-to-zero` (default `true`) turns scale to zero off entirely when set to `false`, holding every Revision at a minimum of one pod; `scale-to-zero-grace-period` (default `30s`) is the upper bound on how long the last pod is kept around to finish in-flight work and let routing catch up, before it is removed regardless of the retention period above.

Set a low minimum so the `hello` Service never shows a cold start, at the cost of an idle pod running at all times. Add this annotation under `spec.template.metadata.annotations` in `hello.yaml` and reapply it:

```yaml
autoscaling.knative.dev/min-scale: "1"
```

Remove the annotation (or set it back to `"0"`) and reapply, then watch the pod count fall to zero on its own once the grace period passes:

```console
$ kubectl get pods -n pfm-knative -w
```

Time a cold start directly by requesting the Service right after it reaches zero pods and measuring the response:

```console
$ curl -o /dev/null -s -w 'cold start: %{time_total}s\n' -H "Host: hello.pfm-knative.example.com" http://127.0.0.1:8080
```

A larger image, a slow readiness check, or a heavy application init routine all show up directly in that number; raising `min-scale` is the usual fix when a cold start is too slow for a workload's real traffic pattern, not a smaller image alone.

## Wire Events With Brokers, Triggers And Sources

Eventing's job is routing an event from whatever produced it to every consumer that wants it, without the producer knowing who those consumers are. Three objects do that job, and every event they carry uses one envelope format.

**CloudEvents** is the CNCF specification for that envelope; the [Event-Driven Architecture manual](/docs/event_driven/#event-contracts) covers the specification itself. Knative delivers every event as an HTTP CloudEvent, so whatever a Source captures arrives at a Trigger's subscriber with the same required attributes (`id`, `source`, `specversion`, `type`) that manual describes.

A **Broker** is the object a Source publishes to and a Trigger subscribes from; think of it as the mailbox between the two. Create one with the default class and configuration, both read from the `config-br-defaults` ConfigMap that the manifests you applied in [Deploy Knative](#deploy-knative) installed:

```yaml
apiVersion: eventing.knative.dev/v1
kind: Broker
metadata:
  name: default
  namespace: pfm-knative
```

A **Trigger** subscribes a sink, any Addressable object such as a Knative Service, to events on a Broker that match a filter. This Trigger sends only events of type `dev.knative.sources.ping` to the `hello` Service:

```yaml
apiVersion: eventing.knative.dev/v1
kind: Trigger
metadata:
  name: ping-trigger
  namespace: pfm-knative
spec:
  broker: default
  filter:
    attributes:
      type: dev.knative.sources.ping
  subscriber:
    ref:
      apiVersion: serving.knative.dev/v1
      kind: Service
      name: hello
```

A **Source** is what produces the event in the first place. **PingSource** is the simplest one: it emits a CloudEvent on a cron schedule, with no external system behind it, and ships enabled by default in Knative Eventing's core release. This one fires every minute:

```yaml
apiVersion: sources.knative.dev/v1
kind: PingSource
metadata:
  name: heartbeat
  namespace: pfm-knative
spec:
  schedule: "*/1 * * * *"
  contentType: "application/json"
  data: '{"message": "still here"}'
  sink:
    ref:
      apiVersion: eventing.knative.dev/v1
      kind: Broker
      name: default
```

Apply the Broker, the Trigger and the PingSource, in that order, then watch the `hello` Service's pod count rise on the next minute boundary; that is a cold start caused by an event instead of an HTTP request, which is the same activator path described in [Scale To Zero And The Activator](#scale-to-zero-and-the-activator):

```console
$ kubectl apply -f broker.yaml -f trigger.yaml -f pingsource.yaml
```

Confirm the Broker is ready; a Broker without a Channel implementation behind it never reaches `Ready: True`:

```console
$ kubectl get broker default -n pfm-knative
```

**ApiServerSource** is the other Source that ships in core and is worth knowing exists: instead of a timer, it watches the Kubernetes API server itself and emits a CloudEvent for every matching resource event, such as every Kubernetes Event in a namespace. It needs a ServiceAccount with narrow RBAC, only `get`, `list` and `watch` on the resource it watches:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: event-watcher
  namespace: pfm-knative
rules:
  - apiGroups: [""]
    resources: ["events"]
    verbs: ["get", "list", "watch"]
```

Beyond these two, Kafka, RabbitMQ and Redis each have their own Source, and each lives in its own `knative-extensions` repository with its own release cadence, as [What It Is](#what-it-is) covers; install the specific Source's own manifests rather than expecting it alongside core Eventing.

## Choose A Networking Layer

Serving's Route objects need something in the cluster that actually programs a proxy to send traffic to the right Revision's pods; Knative calls this the networking layer, and unlike Serving and Eventing's core objects, you have a real choice here. The current, supported options are **Kourier**, Knative's own lightweight ingress built for nothing but this job; **Istio**, a full service mesh that can also act as Knative's networking layer; **Contour**, a general-purpose Kubernetes ingress controller; and the **Kubernetes Gateway API**, the vendor-neutral successor to Ingress that several of these layers can sit behind. None of the four is called deprecated in current Knative documentation. A fifth option, Higress, exists as a third-party integration the Knative community does not maintain.

Kourier, Contour and Istio's sidecar and ambient proxies all carry traffic through [Envoy](/docs/envoy/), the proxy that does the actual packet handling underneath each of their control planes; choosing between them is choosing a control plane, not a data plane. Kourier's entire footprint is an Envoy proxy and a small controller that programs it from Knative's own Route and Ingress objects, which is why [Deploy Knative](#deploy-knative) uses it: nothing else needs installing first.

Choose Istio when the cluster already runs it as a service mesh for other workloads, so Knative's ingress reuses the same mTLS, authorization and observability the rest of the mesh gets; the [Istio Field Manual](/docs/istio/) covers running and debugging Istio itself; this manual does not re-teach it. Choose Contour when the cluster already standardizes on it for every other Kubernetes Ingress and you would rather not run two ingress controllers. Choose Kourier, as this manual does, when Knative is the only reason a networking layer exists in the cluster at all, which is the common case in a lab or a single-purpose Knative cluster.

Whichever layer you choose, `config-network`'s `ingress-class` key is what tells Knative's own controllers which one is authoritative; [Deploy Knative](#deploy-knative) sets it to Kourier's. A cluster with two networking layers installed but only one named in `ingress-class` behaves as if the other is not there at all.

## Operate Knative

### Upgrade One Minor Version At A Time

Knative's own upgrade documentation is explicit: upgrade one minor version at a time, never skip one, because a release can carry a one-time migration that the next release assumes already happened. Before upgrading, read that version's release notes for anything calling out a required post-install job; a resource moving from one API version to another, for example, needs one.

With plain manifests, reapply the next minor version's `serving-core.yaml` and `eventing-core.yaml` (and `net-kourier`'s manifest, pinned to the same tag) over the running install:

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v1.25.0/serving-core.yaml
```

Run any post-install job the release notes call for; this is how a stored API version actually gets migrated, not merely accepted:

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v1.24.2/serving-post-install-jobs.yaml
```

Confirm the job finished before moving to the next version:

```console
$ kubectl get jobs -n knative-serving
```

Every pod in `knative-serving` and `knative-eventing` restarts during an upgrade, which resets their age; that is expected, not a symptom of failure. With the Operator, the same one-version-at-a-time rule applies, but you express it by editing `spec.version` on the `KnativeServing` and `KnativeEventing` objects and letting the Operator reconcile the change, rather than reapplying manifests yourself.

### Running Disconnected

Upstream Knative documentation does not describe a disconnected or air-gapped install procedure; the install guides assume a cluster that can reach GitHub release assets and public container registries directly, with no mention of image mirroring or a private registry for either the Operator or for Serving and Eventing's own images. Treat this as an area the project has not documented rather than a solved problem. If you run Knative disconnected, you are on your own for mirroring every image the manifests or the Operator's CRs reference, pinning each by digest, and proving the mirror works before you depend on it; the [Zarf Field Manual](/docs/zarf/) covers that packaging discipline in general, and the [Harbor Field Manual](/docs/harbor/) covers running the private registry those images land in.

## Choosing Knative

Knative Serving earns its complexity when a workload's traffic is genuinely bursty or idle most of the time, and a cold start of a few hundred milliseconds to a few seconds is acceptable when it happens. A plain Kubernetes Deployment with a HorizontalPodAutoscaler, covered in [the Kubernetes manual](/docs/kubernetes/#scaling), is simpler to operate and never pays a cold start, because it never goes below the replica count you set; it also never goes to zero, so it never stops costing CPU and memory. If a workload's minimum useful replica count is really zero, Knative's Revision and activator model earns the extra objects; if it is really one, a Deployment and an HPA do the same job with one less control plane to run.

Knative's model is also closer to a fully managed FaaS (function as a service) platform than a plain Deployment is, in that both scale a unit of code to zero and bill or cost nothing while idle. The difference is where the infrastructure lives: a FaaS platform runs no infrastructure you operate at all, while Knative still needs a Kubernetes cluster, a networking layer and the Serving or Eventing controllers running continuously, whether or not any Revision is currently scaled up. Choose Knative when portability across any Kubernetes cluster and ownership of that infrastructure matter more than having none of it to run.

## When It Breaks

### Service Stuck Unknown Or Not Ready

Symptom: `kubectl get ksvc` shows the Service's `READY` column as `Unknown` or `False`, sometimes for minutes. Likely causes, in order: the image cannot be pulled, the container fails its readiness check, or the networking layer is not programmed yet. Read the Revision's own conditions, which carry the real reason:

```console
$ kubectl describe revision -n <namespace> -l serving.knative.dev/service=<service>
```

An image pull failure or a crashing container shows the same symptoms a plain Kubernetes Deployment would, and [the Kubernetes manual's pod triage](/docs/kubernetes/#when-it-breaks) applies directly. If the Revision itself is ready but the Service is not, check whether the networking layer's own pods are running; a Kourier gateway that never started leaves every Route unreachable even though every Revision is healthy.

### Requests 404 At The Gateway

Symptom: the port-forwarded gateway answers, but every request returns an HTTP 404 instead of the application's response. Likely causes, in order: the `Host` header does not match the Route's actual hostname, `config-network`'s `ingress-class` does not match the networking layer you actually installed, or the Route has not finished reconciling yet. Confirm the exact hostname the Route expects, rather than guessing it from the Service name:

```console
$ kubectl get route <service> -n <namespace> -o jsonpath='{.status.url}'
```

Confirm the ingress class Serving is actually configured to use:

```console
$ kubectl get configmap config-network -n knative-serving -o jsonpath='{.data.ingress-class}'
```

A networking layer installed but not named in `ingress-class` leaves Serving waiting on an ingress it never programs; fix the ConfigMap, not the networking layer's own install.

### Cold Start Takes Far Longer Than Expected

Symptom: the first request after a quiet period takes several seconds or times out, well past what the image's own startup time should cost. Likely causes, in order: `scale-to-zero-grace-period` or the Revision's own progress deadline is too short for a genuinely slow-starting image, the activator cannot reach the pod due to a NetworkPolicy or a networking layer misconfiguration, or `min-scale` is set to `0` for a workload whose real traffic pattern cannot tolerate any cold start. Time the cold start in isolation, the way [Scale To Zero And The Activator](#scale-to-zero-and-the-activator) shows, then compare it with a warm request to isolate image startup time from routing delay. If a NetworkPolicy blocks the activator's namespace from reaching the Revision's pods, every cold start times out identically regardless of the image; [the Kubernetes Security manual](/docs/kubernetes_security/#networkpolicy) covers writing the allow rule.

### Traffic Split Update Is Rejected

Symptom: `kubectl apply` on a Service with a `spec.traffic` block fails validation instead of updating the Route. Cause: the `percent` values across every target do not add up to 100, or a `revisionName` does not match an existing Revision. List the Revisions that actually exist and their exact names before editing the traffic block again:

```console
$ kubectl get revisions -n <namespace> -l serving.knative.dev/service=<service>
```

Fix the typo or the arithmetic; Knative never silently redistributes a partial split to make it add up.

### Trigger Never Delivers An Event

Symptom: a Source is clearly producing events, but the Trigger's subscriber never receives one. Likely causes, in order: the Broker itself is not `Ready` because no Channel implementation is installed behind it, the Trigger's filter attributes do not match what the Source actually sends, or the subscriber Service is not `Ready`. Check the Broker first, since nothing downstream of a not-ready Broker ever gets an event:

```console
$ kubectl get broker <broker> -n <namespace>
```

Read the exact attributes a recent event actually carried, which is almost always the mismatch, rather than assuming the filter is right:

```console
$ kubectl logs -n <namespace> -l eventing.knative.dev/sourceName=<source> --tail=20
```

Correct the filter's `type` (and any other attribute) to match exactly, including case; CloudEvents attribute matching in a Trigger filter is exact-string, not pattern-based.

### Operator Reports The Component Never Becomes Ready

Symptom: `kubectl get knativeserving` or `kubectl get knativeeventing` shows `Ready: False` indefinitely after applying the custom resource. Read the condition's message directly instead of guessing from pod states; the Operator surfaces the real failure there:

```console
$ kubectl get knativeserving knative-serving -n knative-serving -o jsonpath='{.status.conditions[?(@.type=="Ready")].message}'
```

The usual causes are a missing or misspelled `spec.version`, a networking layer the Operator was told to enable but that failed to deploy, or a namespace created with the wrong name (`KnativeServing` must live in `knative-serving`, `KnativeEventing` in `knative-eventing`, regardless of what you name the custom resource itself).

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Operator by Helm | `helm install knative-operator --create-namespace --namespace knative-operator knative-operator/knative-operator --version <chart-version>` |
| Install the Operator by manifest | `kubectl apply -f https://github.com/knative/operator/releases/download/knative-v<version>/operator.yaml` |
| Install Serving CRDs and core (manifests) | `kubectl apply -f https://github.com/knative/serving/releases/download/knative-v<version>/serving-crds.yaml` then `serving-core.yaml` |
| Install Eventing CRDs and core (manifests) | `kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v<version>/eventing-crds.yaml` then `eventing-core.yaml` |
| Install Kourier | `kubectl apply -f https://github.com/knative-extensions/net-kourier/releases/download/knative-v<version>/kourier.yaml` |
| Set Kourier as the ingress class | `kubectl patch configmap/config-network -n knative-serving --type merge --patch '{"data":{"ingress-class":"kourier.ingress.networking.knative.dev"}}'` |
| Get a Service's URL | `kubectl get ksvc <name> -n <namespace> -o jsonpath='{.status.url}'` |
| List a Service's Revisions | `kubectl get revisions -n <namespace> -l serving.knative.dev/service=<name>` |
| Read a Route's live traffic split | `kubectl get route <name> -n <namespace> -o jsonpath='{.status.traffic}'` |
| Check a Broker's readiness | `kubectl get broker <name> -n <namespace>` |
| Check the Operator's install status | `kubectl get knativeserving <name> -n knative-serving -o jsonpath='{.status.conditions}'` |

| Annotation Or Key | Default | Scope |
| --- | --- | --- |
| `autoscaling.knative.dev/target` | `100` cluster-wide | Soft concurrency target per pod |
| `autoscaling.knative.dev/target-utilization-percentage` | `70` | Fraction of the target the autoscaler aims for |
| `autoscaling.knative.dev/window` | `60s` | Stable window for scaling decisions |
| `autoscaling.knative.dev/min-scale` | `0` (KPA with scale to zero) | Fewest pods while serving |
| `autoscaling.knative.dev/max-scale` | `0`, unlimited | Most pods allowed |
| `autoscaling.knative.dev/initial-scale` | `1` | Pods a new Revision starts with |
| `enable-scale-to-zero` (ConfigMap) | `true` | Whether scale to zero is allowed at all |
| `scale-to-zero-grace-period` (ConfigMap) | `30s` | Upper bound before the last pod is removed |
| `autoscaling.knative.dev/scale-to-zero-pod-retention-period` | `0s` | Lower bound the last pod is kept |

| Object | Kind | Owns |
| --- | --- | --- |
| Service | `serving.knative.dev/v1` | A Configuration and a Route, both named after it |
| Configuration | `serving.knative.dev/v1` | The desired state for the next Revision |
| Revision | `serving.knative.dev/v1` | One immutable, scalable snapshot |
| Route | `serving.knative.dev/v1` | Traffic allocation across Revisions |
| Broker | `eventing.knative.dev/v1` | Nothing; routes events to matching Triggers |
| Trigger | `eventing.knative.dev/v1` | A filtered subscription from a Broker to a sink |

## Sources

- [Knative Serving releases](https://github.com/knative/serving/releases) and [Knative Eventing releases](https://github.com/knative/eventing/releases): current versions and release dates.
- [Knative Operator releases](https://github.com/knative/operator/releases) and [the Operator's Helm chart index](https://knative.github.io/operator/index.yaml): Operator versions and the chart's own version and app version.
- [CNCF announces Knative's graduation](https://www.cncf.io/announcements/2025/10/08/cloud-native-computing-foundation-announces-knatives-graduation/): the project's current CNCF maturity level.
- [Installing Knative](https://knative.dev/docs/install/): the Quickstart, YAML and Operator install paths, and that Helm installs the Operator rather than Serving or Eventing directly.
- [Install Knative Serving with YAML](https://knative.dev/docs/install/yaml-install/serving/install-serving-with-yaml/) and [Install Knative Eventing with YAML](https://knative.dev/docs/install/yaml-install/eventing/install-eventing-with-yaml/): the exact manifest URLs and commands this manual's manifests path follows.
- [Install the Knative Operator](https://knative.dev/docs/install/operator/knative-with-operators/): the Helm and manifest install commands for the Operator, and the `KnativeServing`/`KnativeEventing` custom resource shape.
- [Knative Serving autoscaling: targets](https://knative.dev/docs/serving/autoscaling/autoscaling-targets/), [scale to zero](https://knative.dev/docs/serving/autoscaling/scale-to-zero/), [KPA-specific settings](https://knative.dev/docs/serving/autoscaling/kpa-specific/) and [scale bounds](https://knative.dev/docs/serving/autoscaling/scale-bounds/): every annotation and default this manual cites.
- [Knative Serving traffic management](https://knative.dev/docs/serving/traffic-management/) and [Knative Serving architecture](https://knative.dev/docs/serving/architecture/): the `spec.traffic` fields and the activator's role in a cold start.
- [Knative Eventing overview](https://knative.dev/docs/eventing/), [creating a Broker](https://knative.dev/docs/eventing/brokers/create-broker/), [Triggers](https://knative.dev/docs/eventing/triggers/), [PingSource](https://knative.dev/docs/eventing/sources/ping-source/) and [ApiServerSource](https://knative.dev/docs/eventing/sources/apiserversource/): the Broker, Trigger and Source objects and their current status as core, enabled-by-default components.
- [net-kourier](https://github.com/knative-extensions/net-kourier) and [installing a networking layer](https://knative.dev/docs/install/installing-networking-layer/): Kourier's Envoy-based design and the current set of supported networking layers.
- [Upgrading Knative with YAML](https://knative.dev/docs/install/upgrade/upgrade-installation/): the one-minor-version-at-a-time rule and post-install jobs.

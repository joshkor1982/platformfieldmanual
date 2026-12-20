---
title: "Knative Field Manual"
description: "Install Knative Serving and Eventing in a lab cluster, deploy a scale-to-zero Service, split traffic across Revisions, wire a Source through a Broker and Trigger, and find why a cold start or an event never arrives."
sidebar:
  label: "Knative"
  order: 82
---

Download the [Knative PDF](/field-manuals/knative.pdf) for offline use, the [EPUB](/field-manuals/epub/knative.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#knative-field-manual).

## About This Manual

This manual shows you how to install Knative Serving and Eventing from a shell, run a container that scales to zero, split traffic between versions, tune cold starts, and route events from a producer to the services that want them. It leaves out Knative Functions, writing your own Source or Channel, and progressive-delivery tools such as Flagger. You need a Kubernetes cluster you administer and `kubectl`; read [the Kubernetes manual](/docs/kubernetes/) first, and [the Event-Driven Architecture manual](/docs/event_driven/) for the general patterns (queues, delivery guarantees, idempotent consumers) that this manual does not re-teach. To get a first Service running, start at [Deploy Knative](#deploy-knative). If a Service is stuck or an event never arrives, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

The commands, custom resource fields, annotations and defaults were checked against the official Knative documentation and the project's GitHub releases on 2026-12-12. The manual was written against **Knative Serving 1.24.2** (released 2026-12-08), **Knative Eventing 1.24.1** (released 2026-12-01), the **Knative Operator 1.24.2** (released 2026-12-01) and **kn CLI 1.24.1** (released 2026-12-01). The manual uses `kubectl` throughout; `kn` is an optional Knative CLI that creates and reads the same objects.

## Purpose and Scope

Knative adds two kinds of workload to a Kubernetes cluster:

- **A container that scales to zero.** When nobody calls it, it runs zero pods and uses no CPU or memory. The first request starts a pod again. Typical examples are a webhook handler, an internal API with traffic in bursts, or a service that sits idle overnight.
- **Event routing.** One service publishes an event, for example "an order shipped", and several other services receive it. The producer does not need to know who the consumers are.

Knative ships as **two components that you install independently**, one for each job:

| Component | Answers | Core objects |
| --- | --- | --- |
| Serving | How a container becomes a scale-to-zero, request-driven HTTP service | Service, Configuration, Revision, Route |
| Eventing | How events get from a producer to the consumers that want them | Broker, Trigger, Source, Channel |

You can install either component alone. A platform that needs only scale-to-zero HTTP services never installs Eventing. A platform that needs only event routing between services that already run never installs Serving. A third component, **Knative Functions**, adds a developer-facing `func` CLI on top of both; this manual does not cover it.

Older articles mention a fourth component, **Knative Build**, which built container images from source. It no longer exists. Its work moved to a separate project, Tekton Pipelines, in 2019, so a build pipeline is outside Knative today.

In Eventing, a **Source** is an object that reads or receives events from something outside Knative and sends them on as CloudEvents (the standard event envelope described in [Wire Events With Brokers, Triggers And Sources](#wire-events-with-brokers-triggers-and-sources)). A few Sources ship inside the core Eventing release and work as soon as you install it, including PingSource and ApiServerSource. Others, such as the Kafka, RabbitMQ and Redis Sources, live in separate `knative-extensions` repositories and you install each one on its own. Check a Source's own repository before you assume it ships with core Eventing.

Here is how the two components work together. A Service runs a container image and sits at zero pods most of the day. An event arrives at a Broker, and a Trigger forwards it to the Service. Knative's autoscaler starts a pod to handle it, so that first event waits for a cold start. You do not have to use both components. Most platforms start with Serving alone for scale to zero and add Eventing when one event must reach more than one consumer.

The figure shows that cold start path, numbered in order, for a plain HTTP request and for an event.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/knative-light.svg" alt="How Knative serves the first request for a Revision that has zero pods. A client sends an HTTP request to the Kourier gateway, the networking layer. Events take the same path: a PingSource sends a CloudEvent to a Broker, and a Trigger on the Broker POSTs each matching event to the gateway. 1: because the Revision has zero pods, the gateway sends the request to the activator, which holds it. 2: the activator asks the autoscaler for a pod. 3: the autoscaler, which reads load from the queue-proxy sidecar in each Revision pod, starts one pod. 4: when the pod is ready, the activator forwards the held request to it. The autoscaler adds more pods as load grows and scales back to zero after a full stable window with no traffic." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/knative-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>A request or an event reaches the Kourier gateway the same way. When the Revision has zero pods, the activator holds the request until the autoscaler starts a pod, and that wait is the cold start.</figcaption>
</figure>

Knative is a graduated project of the Cloud Native Computing Foundation (CNCF), the open source foundation that also hosts Kubernetes. CNCF announced the graduation in October 2025.

## Deploy Knative

Knative runs only inside a Kubernetes cluster. Every object it adds, from a Service to a Broker, is a Kubernetes custom resource that the Serving or Eventing controllers act on. There is no standalone server and no Docker Compose setup, so this section covers Kubernetes only.

You have two ways to install it:

- **The Knative Operator.** You install one controller, the Operator. You then describe Serving and Eventing in two custom resources, `KnativeServing` and `KnativeEventing`, and the Operator installs and upgrades them. Knative publishes a Helm chart for the Operator, not for Serving or Eventing themselves. Helm (or a plain manifest) installs only the Operator; you still create the two custom resources afterward.
- **Plain release manifests.** Every Knative release publishes YAML files that you apply with `kubectl`, with no Operator involved.

Serving also needs a networking layer before it can route a request. Choose that first.

### Choose A Networking Layer

A Knative Route says which Revision should get traffic. Something in the cluster must turn that into real proxy configuration. Knative calls this the networking layer, and you choose one. The supported options are:

- **Kourier**, Knative's own small ingress, built only for this job.
- **Istio**, a full service mesh that can also act as Knative's networking layer.
- **Contour**, a general-purpose Kubernetes ingress controller.
- **The Kubernetes Gateway API**, the vendor-neutral successor to Ingress. Knative tests it with the Istio, Contour and Envoy Gateway implementations.

Knative documentation also lists **Higress** as a third-party integration that the Knative project does not maintain.

Kourier, Contour and Istio's ingress gateway all forward traffic through [Envoy](/docs/envoy/), so choosing between them is mostly choosing which control plane programs Envoy. Kourier is an Envoy proxy plus a small controller that programs it from Knative's own objects. It needs nothing else installed first, which is why this manual uses it.

Use these rules to pick one:

- Choose **Istio** when the cluster already runs it as a service mesh. Knative traffic then gets the same mutual TLS, authorization and metrics as the rest of the mesh. [The Istio manual](/docs/istio/) covers running Istio itself.
- Choose **Contour** when the cluster already uses it for every other Ingress and you do not want two ingress controllers.
- Choose **Kourier** when Knative is the only reason the cluster needs a networking layer. This is the common case in a lab or a cluster that runs only Knative.

Whichever layer you choose, the `ingress-class` key in the `config-network` ConfigMap tells Knative which one to use. Its default value names Istio, so you must set it for any other layer. The ConfigMap supplies the default ingress class; an individual Service can select another installed networking layer with its `networking.knative.dev/ingress.class` annotation. When you diagnose routing, inspect both the cluster default and the affected Service.

### On Kubernetes With The Knative Operator

Choose the Operator when you want one object to state "this version of this component, configured this way", and you want upgrades and networking changes to happen by editing that object. The project's own install guide leads with this path.

The Knative project maintains the official Helm chart, [`knative-operator/knative-operator`](https://knative.github.io/operator). Add the chart repository:

```console
$ helm repo add knative-operator https://knative.github.io/operator
```

Refresh the index:

```console
$ helm repo update
```

The chart version can lag behind the Operator's own patch releases. List the chart versions before you pick one:

```console
$ helm search repo knative-operator/knative-operator --versions
```

Install the Operator into its own namespace, pinned to the chart version you chose:

```console
$ helm install knative-operator --create-namespace --namespace knative-operator knative-operator/knative-operator --version 1.24.0
```

If you do not use Helm, the plain manifest installs the same Operator into the same `knative-operator` namespace. The release tag in the URL pins the version:

```console
$ kubectl apply -f https://github.com/knative/operator/releases/download/knative-v1.24.2/operator.yaml
```

Confirm that the Operator pod is running before you ask it to install anything:

```console
$ kubectl get pods -n knative-operator
```

Now install Serving with a `KnativeServing` custom resource. Three fields matter here:

- `spec.version` names the Serving version. The Operator installs only versions it carries inside its own image, and Operator 1.24.2 carries Serving 1.24.0, not later patch releases. A major.minor value such as `"1.24"` selects the newest 1.24 patch the Operator carries. A patch version it does not carry, such as `"1.24.2"`, makes the Operator stop with an error and install nothing.
- `spec.ingress.kourier.enabled: true` tells the Operator to deploy and manage Kourier for you, so you do not apply the Kourier manifest yourself.
- `spec.config` sets values in Serving's ConfigMaps. Here it names Kourier as the ingress class, because the default names Istio. It also sets `example.com` as the domain suffix for Service URLs, which the lab in [Prove A Service Serves A Request](#prove-a-service-serves-a-request) uses.

Save this as `knative-serving.yaml`:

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
  version: "1.24"
  ingress:
    kourier:
      enabled: true
  config:
    network:
      ingress-class: "kourier.ingress.networking.knative.dev"
    domain:
      example.com: ""
```

Apply it:

```console
$ kubectl apply -f knative-serving.yaml
```

Install Eventing the same way with a minimal `KnativeEventing` custom resource. Eventing needs no networking layer. Save this as `knative-eventing.yaml`:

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
  version: "1.24"
```

Apply it:

```console
$ kubectl apply -f knative-eventing.yaml
```

Read the `KnativeServing` object's status conditions instead of guessing from pod states. A `Ready` condition with status `True` means the Operator considers the install complete:

```console
$ kubectl get knativeserving knative-serving -n knative-serving -o jsonpath='{.status.conditions}'
```

The Operator places Kourier's gateway Service in the `knative-serving` namespace. The manifest path in the next section places it in `kourier-system`. Remember this for the port-forward in [Prove A Service Serves A Request](#prove-a-service-serves-a-request).

### On Kubernetes With Manifests

Choose plain manifests when a GitOps pipeline already applies raw YAML and you do not want an Operator reconciling on top of it, or when you want to see every object a Knative release creates.

Install the Serving custom resource definitions (CRDs), the schemas Kubernetes needs before it accepts Knative objects:

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v1.24.2/serving-crds.yaml
```

Install the Serving core components (the controller, the autoscaler, the activator and the webhook):

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v1.24.2/serving-core.yaml
```

Install Kourier at the matching release tag:

```console
$ kubectl apply -f https://github.com/knative-extensions/net-kourier/releases/download/knative-v1.24.2/kourier.yaml
```

Set Kourier as Serving's ingress class, because the default names Istio:

```console
$ kubectl patch configmap/config-network --namespace knative-serving --type merge --patch '{"data":{"ingress-class":"kourier.ingress.networking.knative.dev"}}'
```

Set `example.com` as the domain suffix for Service URLs. Without an entry here, Knative uses `svc.cluster.local`, a name that exists only inside the cluster. The lab sends requests with a `Host` header instead of real DNS, so any suffix works; `example.com` is reserved for examples:

```console
$ kubectl patch configmap/config-domain --namespace knative-serving --type merge --patch '{"data":{"example.com":""}}'
```

Confirm that every Serving pod is running:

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

A Broker stores and forwards events through a Channel, so it needs a Channel implementation behind it. Install the in-memory Channel. It keeps events only in memory, and the Knative release marks it as not suitable for production:

```console
$ kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v1.24.1/in-memory-channel.yaml
```

Install the Broker implementation that uses that Channel:

```console
$ kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v1.24.1/mt-channel-broker.yaml
```

Confirm that every Eventing pod is running:

```console
$ kubectl get pods -n knative-eventing
```

### Prove A Service Serves A Request

These checks work for either install path. You deploy one small web server as a Knative Service, call it, and watch it scale to zero. The image is a pinned, versioned nginx build that runs as a non-root user and listens on port 8080. Save this as `hello.yaml`:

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
        - image: nginxinc/nginx-unprivileged:1.29.8
          ports:
            - containerPort: 8080
```

Apply it:

```console
$ kubectl apply -f hello.yaml
```

Wait for the Service's `Ready` condition. It turns true only when a Revision exists and the Route can reach it:

```console
$ kubectl wait -n pfm-knative --for=condition=Ready ksvc/hello --timeout=120s
```

Print the URL Knative assigned. Knative builds it as `<service>.<namespace>.<domain>`, and both install paths set the domain to `example.com`, so expect `http://hello.pfm-knative.example.com`. If you see `svc.cluster.local` instead, the domain step was skipped:

```console
$ kubectl get ksvc hello -n pfm-knative -o jsonpath='{.status.url}'
```

That hostname has no DNS record, so forward Kourier's gateway Service to your workstation and send the request there. The command stays in the foreground. This is the manifest path's namespace; after an Operator install, use `-n knative-serving` instead:

```console
$ kubectl -n kourier-system port-forward svc/kourier 8080:80
```

In a second terminal, send a request with the `Host` header the Route expects:

```console
$ curl -H "Host: hello.pfm-knative.example.com" http://127.0.0.1:8080
```

The nginx welcome page comes back. If it does not, see [Service Shows READY Unknown Or False](#service-shows-ready-unknown-or-false) and [Requests Return 404 At The Gateway](#requests-return-404-at-the-gateway).

Now prove that scale to zero works. Stop sending requests and watch the pods. With default settings, the pod terminates about one to two minutes after the last request. Press Ctrl+C to stop watching:

```console
$ kubectl get pods -n pfm-knative -w
```

Keep the `pfm-knative` namespace and the port-forward. The next sections build on them, and [Clean Up The Lab](#clean-up-the-lab) removes everything at the end.

Treat this lab as a starting point, not a production design. A Service for real traffic needs a real domain in `config-domain` instead of `example.com`, TLS at the networking layer ([the TLS Certificates manual](/docs/tls_certificates/) covers issuing the certificate), and credentials from [the Secrets manual](/docs/secrets/) instead of values built into the image.

## Knative Serving Object Model

You wrote one object in `hello.yaml`, but Knative created four. When a rollout is stuck or traffic goes to the wrong version, you need to know which object to read.

| Object | Kind | Purpose and Scope |
| --- | --- | --- |
| Service | `Service` (`serving.knative.dev/v1`) | What you write. It holds the image, its settings, and how traffic splits across versions. `kubectl` calls it `ksvc` to tell it apart from a Kubernetes Service. |
| Configuration | `Configuration` | The desired state for the current version, copied from the Service's `spec.template`. You rarely edit it directly. |
| Revision | `Revision` | A snapshot of one Configuration that never changes. Each Revision gets its own Kubernetes Deployment, which scales on its own. |
| Route | `Route` | Sends incoming traffic to one or more Revisions, by percentage or by name. |

The Service controller creates the Configuration and the Route and names both after the Service. **Each change to the Service's `spec.template` (the image, environment variables, annotations and so on) creates a new Revision.** Revisions are named after the Service with a number, such as `hello-00001` and `hello-00002`. A change to `spec.traffic` alone does not create a Revision.

Old Revisions stay in the cluster, scaled to zero, until garbage collection removes them. The `config-gc` ConfigMap in `knative-serving` controls this. By default Knative keeps every Revision for 48 hours after creation and 15 hours after it last received traffic, always keeps at least 20 inactive Revisions, and keeps at most 1000. It never removes a Revision that a Route still sends traffic to.

The Route decides which Revisions receive traffic, separately from the Configuration. This is what makes a canary rollout or a fast rollback possible: you point the Route at a different Revision, and nothing is rebuilt.

List the Revisions a Service has, oldest first:

```console
$ kubectl get revisions -n pfm-knative -l serving.knative.dev/service=hello
```

Read the Route's current traffic split directly, instead of working it out from the Service:

```console
$ kubectl get route hello -n pfm-knative -o jsonpath='{.status.traffic}'
```

Change the image tag in `hello.yaml` to `nginxinc/nginx-unprivileged:1.27.5` and apply the file again. A second Revision appears, and the first stays exactly as it was. Because Revisions never change, you can always route traffic back to the first one.

## Split Traffic Across Revisions

A Service's `spec.traffic` list moves live traffic between Revisions without rebuilding anything. You use it for a canary rollout (a small share of traffic to the new version), a fast rollback, or a test URL that receives no production traffic.

You need two Revisions. If you skipped the image change at the end of the previous section, make it now. Then list the Revisions with their generation numbers. A fixed split needs the exact Revision name, not the Service name:

```console
$ kubectl get revisions -n pfm-knative -l serving.knative.dev/service=hello -o custom-columns=NAME:.metadata.name,GENERATION:.metadata.labels.serving\\.knative\\.dev/configurationGeneration
```

Save this as `traffic-split.yaml`, and replace the two placeholders with the Revision names you listed. It sends 80 percent of traffic to the first Revision and 20 percent to the second. The `canary` tag also gives the second Revision its own URL, which keeps working whatever the split becomes later:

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
        - image: nginxinc/nginx-unprivileged:1.27.5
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

Two rules apply to this list:

- The `percent` values must add up to 100, or Knative rejects the update. Knative does not adjust a partial split for you.
- A `tag` creates an extra hostname for that one target, in the form `<tag>-<route>.<namespace>.<domain>`. In this lab that is `canary-hello.pfm-knative.example.com`. A target with `percent: 0` and a tag is the usual way to test a Revision before it gets any live traffic.

Prove the split through the same port-forward. The nginx version in the `Server` response header differs between the two Revisions, but by default Kourier's Envoy gateway replaces that header with its own, so every response says `envoy`. Tell Kourier to pass the application's `Server` header through:

```console
$ kubectl patch configmap/config-kourier --namespace knative-serving --type merge --patch '{"data":{"disable-envoy-server-header":"true"}}'
```

After an Operator install, set the same key under `spec.config.kourier` in the `KnativeServing` object instead, so the Operator keeps it. Give the gateway a few seconds to pick up the change. HTTP header names are case-insensitive, so the commands below match `server:` with `grep -i`. This loop sends ten requests:

```console
$ for i in $(seq 1 10); do curl -sI -H "Host: hello.pfm-knative.example.com" http://127.0.0.1:8080 | grep -i '^server:'; done
```

About eight lines show `nginx/1.29.8` and about two show `nginx/1.27.5`; with only ten requests, the count varies. Prove that the tagged URL always reaches the second Revision:

```console
$ curl -sI -H "Host: canary-hello.pfm-knative.example.com" http://127.0.0.1:8080 | grep -i '^server:'
```

If every line still says `envoy`, the gateway has not applied the setting; check it before you trust the count. For your own canaries, prefer a marker the application controls, such as a version field in the response body, over a header a gateway can rewrite.

To return to the default behavior, where each new Revision takes all traffic as soon as it is ready, replace the `traffic` list with one entry:

```yaml
  traffic:
    - latestRevision: true
      percent: 100
```

That default is what `hello.yaml` used before this section added `spec.traffic`.

## Control Scale To Zero And Cold Starts

Scale to zero is Knative Serving's main feature. Two components make it work. The **autoscaler** decides how many pods a Revision needs. The **activator** receives requests for a Revision that has zero pods. A **cold start** is the wait between a request arriving at a Revision with zero pods and a pod being ready to answer it.

Here is the sequence. Knative adds a sidecar container called the **queue-proxy** to every Revision pod. It sits in front of your application container and reports how many requests are in progress (the concurrency). The autoscaler, called the Knative Pod Autoscaler (KPA), reads those numbers and adds or removes pods. When a Revision has no traffic for the whole stable window (60 seconds by default), the autoscaler scales it to zero. From then on, the networking layer sends requests for that Revision to the activator. The activator holds each request, asks the autoscaler for a pod, and forwards the held requests when the pod is ready. The activator can also buffer requests during a sudden burst, and the queue-proxy queues requests when a pod is already at its concurrency limit.

You tune this with annotations under `spec.template.metadata.annotations` on the Service, so they apply to each Revision it creates. These are the ones you use most:

| Annotation | Default | Meaning |
| --- | --- | --- |
| `autoscaling.knative.dev/target` | unset per Revision; `100` cluster-wide | Soft concurrency target per pod. The autoscaler adds pods to keep average concurrency near this number. |
| `autoscaling.knative.dev/target-utilization-percentage` | `70` | The share of the target the autoscaler aims for, so it adds pods before each pod reaches the target. |
| `autoscaling.knative.dev/window` | `60s` | The stable window: how much recent traffic the autoscaler averages for normal decisions. A Revision scales to zero only after a full window with no traffic. |
| `autoscaling.knative.dev/min-scale` | `0` if scale to zero is enabled and the class is KPA, `1` otherwise | The fewest pods a Revision may have while it serves traffic. |
| `autoscaling.knative.dev/max-scale` | `0`, meaning no limit | The most pods a Revision may have. |
| `autoscaling.knative.dev/initial-scale` | `1` | How many pods a new Revision starts with, before the autoscaler takes over. |
| `autoscaling.knative.dev/scale-to-zero-pod-retention-period` | `0s` | The minimum time the last pod stays up after the autoscaler decides to scale to zero. |

Two more settings exist only cluster-wide, in the `config-autoscaler` ConfigMap in `knative-serving`:

- `enable-scale-to-zero` (default `true`). Set it to `false` to turn off scale to zero for every Revision; each one then keeps at least one pod.
- `scale-to-zero-grace-period` (default `30s`). The longest time Knative keeps the last pod while it waits for the networking layer to send new requests to the activator. It is an upper limit, not a fixed delay. To keep the last pod longer, use `scale-to-zero-pod-retention-period` instead.

To remove cold starts for the `hello` Service, keep one pod running at all times. The cost is one idle pod. Add the annotation to `hello.yaml` so the Service's `spec` starts like this, and apply the file again:

```yaml
spec:
  template:
    metadata:
      annotations:
        autoscaling.knative.dev/min-scale: "1"
```

Remove the annotation, or set it to `"0"`, and apply again. Then watch the pod count fall to zero after the stable window passes with no requests:

```console
$ kubectl get pods -n pfm-knative -w
```

Measure a cold start: once the Service has zero pods, send one request through the port-forward and print the total time:

```console
$ curl -o /dev/null -s -w 'cold start: %{time_total}s\n' -H "Host: hello.pfm-knative.example.com" http://127.0.0.1:8080
```

Run the same command again right away to measure a warm request. The difference is the cold start cost. A large image that the node has not cached, a slow readiness check, or slow application startup all add to it. When a workload cannot accept that wait, set `min-scale` to `1` or more; a smaller image shortens the wait but does not remove it.

## Wire Events With Brokers, Triggers And Sources

Eventing routes an event from its producer to every consumer that wants it, and the producer does not need to know who those consumers are. Three objects do the work, and every event they carry uses one envelope format.

**CloudEvents** is the CNCF specification for that envelope; [the CloudEvents manual](/docs/cloudevents/#required-and-optional-attributes) covers its attributes. Knative delivers every event as a CloudEvent over HTTP POST. Each event carries the required attributes `id`, `source`, `specversion` and `type`, and Triggers filter on them.

The three objects are:

- A **Broker** receives events from producers and forwards each event to every Trigger whose filter matches.
- A **Trigger** subscribes one consumer, called the subscriber or sink, to events on a Broker that match a filter. A sink is any object with an address Knative can send to, such as a Knative Service.
- A **Source** produces events, for example on a schedule or from the Kubernetes API, and sends them to a sink such as a Broker.

This lab sends a scheduled event through a Broker to a small Knative Service that prints each event it receives. The consumer is `event_display`, a sample image the Knative project publishes for this purpose. The `hello` nginx Service is not a good consumer: nginx answers a POST to a static page with HTTP 405, so every delivery would fail. Save this as `event-display.yaml`:

```yaml
apiVersion: serving.knative.dev/v1
kind: Service
metadata:
  name: event-display
  namespace: pfm-knative
spec:
  template:
    spec:
      containers:
        - image: gcr.io/knative-releases/knative.dev/eventing/cmd/event_display:v1.24.1
```

Next, the Broker. It takes its class and settings from the `config-br-defaults` ConfigMap in `knative-eventing`, which [Deploy Knative](#deploy-knative) installed. The default class is `MTChannelBasedBroker`, which uses the in-memory Channel, and the default delivery settings retry a failed delivery 10 times with exponential backoff. Save this as `broker.yaml`:

```yaml
apiVersion: eventing.knative.dev/v1
kind: Broker
metadata:
  name: default
  namespace: pfm-knative
```

The Trigger sends only events of type `dev.knative.sources.ping` to the `event-display` Service. Save this as `trigger.yaml`:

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
      name: event-display
```

**PingSource** is the simplest Source. It sends a CloudEvent on a cron schedule, with no outside system involved, and it is enabled as soon as you install core Eventing. This one fires every minute. Save this as `pingsource.yaml`:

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

Apply all four files. `kubectl` applies them in the order given:

```console
$ kubectl apply -f event-display.yaml -f broker.yaml -f trigger.yaml -f pingsource.yaml
```

Confirm that the Broker is ready. A Broker with no Channel implementation behind it never reaches `READY True`:

```console
$ kubectl get broker default -n pfm-knative
```

Confirm that the Trigger is ready. Its `READY` and `REASON` columns show a missing Broker or a subscriber that does not exist:

```console
$ kubectl get trigger -n pfm-knative
```

On the next minute boundary, an `event-display` pod starts. If the Service had scaled to zero, that is a cold start caused by an event delivery instead of a `curl` request, through the same activator path described in [Control Scale To Zero And Cold Starts](#control-scale-to-zero-and-cold-starts). Read the events it printed. Knative names an unnamed application container `user-container`:

```console
$ kubectl logs -n pfm-knative -l serving.knative.dev/service=event-display -c user-container --tail=20
```

Each event shows its attributes, including `type: dev.knative.sources.ping` and a `source` of the form `/apis/v1/namespaces/pfm-knative/pingsources/heartbeat`, followed by the JSON data.

### Send Kubernetes API Events With ApiServerSource

**ApiServerSource** is the other Source that ships in core Eventing. Instead of a timer, it watches the Kubernetes API server and sends a CloudEvent for each change to the resources you name, such as every Kubernetes Event in a namespace. It needs a ServiceAccount that may only `get`, `list` and `watch` those resources. Save this as `apiserversource.yaml`; it holds the ServiceAccount, the Role, the RoleBinding and the Source, and sends events to the same Broker:

```yaml
apiVersion: v1
kind: ServiceAccount
metadata:
  name: event-watcher
  namespace: pfm-knative
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: event-watcher
  namespace: pfm-knative
rules:
  - apiGroups: [""]
    resources: ["events"]
    verbs: ["get", "list", "watch"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: event-watcher
  namespace: pfm-knative
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: event-watcher
subjects:
  - kind: ServiceAccount
    name: event-watcher
    namespace: pfm-knative
---
apiVersion: sources.knative.dev/v1
kind: ApiServerSource
metadata:
  name: k8s-events
  namespace: pfm-knative
spec:
  serviceAccountName: event-watcher
  mode: Reference
  resources:
    - apiVersion: v1
      kind: Event
  sink:
    ref:
      apiVersion: eventing.knative.dev/v1
      kind: Broker
      name: default
```

`mode: Reference` (the default) sends only a reference to the changed object; `mode: Resource` sends the whole object. Apply the file:

```console
$ kubectl apply -f apiserversource.yaml
```

The `ping-trigger` filter passes only PingSource events, so these events reach no consumer yet. A Trigger with no `filter` matches every event on the Broker. Save this as `all-events-trigger.yaml`:

```yaml
apiVersion: eventing.knative.dev/v1
kind: Trigger
metadata:
  name: all-events
  namespace: pfm-knative
spec:
  broker: default
  subscriber:
    ref:
      apiVersion: serving.knative.dev/v1
      kind: Service
      name: event-display
```

Apply it:

```console
$ kubectl apply -f all-events-trigger.yaml
```

Read the `event-display` logs again with the same `kubectl logs` command. The new events have types such as `dev.knative.apiserver.ref.add` and `dev.knative.apiserver.ref.update`. Each PingSource event now appears twice, because both Triggers match it.

Kafka, RabbitMQ and Redis each have their own Source in a separate `knative-extensions` repository with its own releases, as [Purpose and Scope](#purpose-and-scope) explains. Install that Source's own manifests; it does not come with core Eventing.

### Clean Up The Lab

Delete the namespace when you finish. This deletes the Services, their Revisions, the Broker, the Triggers and the Sources in it. It does not remove Knative itself:

```console
$ kubectl delete namespace pfm-knative
```

## Operate Knative

Once Knative runs, the two recurring jobs are upgrades and, on some sites, running without internet access.

### Upgrade One Minor Version At A Time

Knative's upgrade guide requires one minor version at a time, for example 1.23 to 1.24 and then 1.24 to 1.25, never 1.23 to 1.25. A release can include a one-time data migration that the next release assumes already ran. Before each step, read that version's release notes for breaking changes and for any required migration job.

Record the pod state first, so you can compare it after the upgrade:

```console
$ kubectl get pods -n knative-serving
```

With plain manifests, apply every file you installed again at a compatible release in the next minor series. Serving, Eventing and Kourier are released from separate repositories and do not always publish the same patch tag; the install section, for example, uses Serving and Kourier 1.24.2 with Eventing 1.24.1. Choose the published patch tag for each component separately, and check each release's files and upgrade notes before you apply the first component:

| Component | Files | Version Placeholder |
| --- | --- | --- |
| Serving | `serving-core.yaml` | `<serving-version>` |
| Eventing | `eventing-core.yaml`, `in-memory-channel.yaml`, `mt-channel-broker.yaml` | `<eventing-version>` |
| Kourier | `kourier.yaml` | `<kourier-version>` |

The core files include the CRDs. This command upgrades Serving core; replace `<serving-version>` with the Serving release you are upgrading to, in the same form as `1.24.2`:

```console
$ kubectl apply -f https://github.com/knative/serving/releases/download/knative-v<serving-version>/serving-core.yaml
```

When the release notes say a resource moved to a new API version, run the post-install jobs from the same release. They migrate stored objects to the new version. The jobs use generated names, so you must use `kubectl create`; `kubectl apply` refuses them:

```console
$ kubectl create -f https://github.com/knative/serving/releases/download/knative-v<serving-version>/serving-post-install-jobs.yaml
```

Eventing publishes the equivalent file, `eventing-post-install.yaml`, in its release. Confirm that each job completed before you move to the next version:

```console
$ kubectl get jobs -n knative-serving
```

Every pod in `knative-serving` and `knative-eventing` restarts during an upgrade, so their ages reset. That is expected. If you keep Knative YAML in Git for GitOps, update the versions there too, or the next sync rolls the upgrade back.

With the Operator, the same one-minor-at-a-time rule applies. Change `spec.version` on the `KnativeServing` and `KnativeEventing` objects, for example from `"1.23"` to `"1.24"`, and the Operator performs the upgrade. The Operator refuses a jump of more than one minor version. It carries only the last few minor versions, so to reach a newer one you upgrade the Operator itself first.

### Run Knative Disconnected

The Knative install guides assume the cluster can download release files from GitHub and images from public registries. They do not give a procedure for a disconnected (air-gapped) cluster. To run there, you mirror every image that the manifests or the Operator reference into a private registry, pin each by digest, and prove the mirror works before you depend on it.

The Operator helps with the last step. The `spec.registry` section of `KnativeServing` and `KnativeEventing` rewrites image references: `default` sets a template such as `registry.example.test/knative/${NAME}:<tag>` for all images, `override` sets a full reference for individual containers, and `imagePullSecrets` names the Secrets used to pull them. With plain manifests, you rewrite the image references in the YAML yourself. [The Zarf manual](/docs/zarf/) covers packaging images and manifests for a disconnected cluster, and [the Harbor manual](/docs/harbor/) covers running the private registry.

## Failure Modes and Fixes

Start each diagnosis by reading the status of the Knative object closest to the symptom. Knative writes the real reason into status conditions.

### Service Shows READY Unknown Or False

Symptom: `kubectl get ksvc` shows the Service's `READY` column as `Unknown` or `False`, sometimes for minutes. Likely causes, in order:

1. The image cannot be pulled (a wrong name or tag, or a private registry without a pull secret).
2. The container starts but fails its readiness check, or crashes.
3. The networking layer is not running or not programmed yet.

Read the Revision's conditions, which carry the real reason:

```console
$ kubectl describe revision -n <namespace> -l serving.knative.dev/service=<service>
```

An image pull failure or a crashing container looks the same as for a plain Deployment, and [the Kubernetes manual's pod triage](/docs/kubernetes/#failure-modes-and-fixes) applies. If the Revision is ready but the Service is not, check the networking layer's pods. A Kourier gateway that never started leaves every Route unreachable even when every Revision is healthy. This command checks the manifest path's namespace; after an Operator install, check `knative-serving`:

```console
$ kubectl get pods -n kourier-system
```

### Requests Return 404 At The Gateway

Symptom: the port-forwarded gateway answers, but every request returns HTTP 404 instead of the application's response. Likely causes, in order:

1. The `Host` header does not match the Route's hostname.
2. `ingress-class` in `config-network` does not name the networking layer you installed.
3. The Route has not finished reconciling.

Print the exact hostname the Route expects, instead of guessing it from the Service name:

```console
$ kubectl get route <service> -n <namespace> -o jsonpath='{.status.url}'
```

Print the ingress class Serving uses:

```console
$ kubectl get configmap config-network -n knative-serving -o jsonpath='{.data.ingress-class}'
```

If the class names a layer you did not install (the default names Istio), Knative waits for an ingress that never gets programmed. Fix the ConfigMap with the patch command from [On Kubernetes With Manifests](#on-kubernetes-with-manifests), or `spec.config.network` on `KnativeServing` for an Operator install. Do not reinstall the networking layer.

### First Request After Idle Is Slow Or Times Out

Symptom: the first request after a quiet period takes several seconds or times out, but later requests are fast. Likely causes, in order:

1. Image pull time. A node that has not cached the image downloads it during the cold start.
2. Slow application startup or a slow readiness check.
3. A NetworkPolicy blocks traffic from the activator in `knative-serving` to the Revision's pods. In this case every cold start times out the same way, whatever the image.

Measure the cold start and a warm request with the `curl` timing command in [Control Scale To Zero And Cold Starts](#control-scale-to-zero-and-cold-starts). While the new pod is still running, read its events, which show how long the image pull took:

```console
$ kubectl describe pod -n <namespace> -l serving.knative.dev/service=<service>
```

A `Pulled` event that reports many seconds points to cause 1. A fast pull and a long gap before the pod is ready points to cause 2. Cold requests that always time out point to cause 3; [the Kubernetes Security manual](/docs/kubernetes_security/#networkpolicy) shows how to write the allow rule. When the workload cannot accept any cold start, set `autoscaling.knative.dev/min-scale: "1"`.

### Service Never Scales To Zero

Symptom: the Service keeps at least one pod long after you stopped calling it. Likely causes, in order:

1. Something still sends requests, such as a load balancer health check, a monitoring probe, or a Source like the lab's PingSource. Any request within each 60-second stable window keeps the pod.
2. The Revision has a `min-scale` annotation of 1 or more.
3. `enable-scale-to-zero` is `false` in `config-autoscaler`.

Print the Revision's annotations to check for `min-scale`:

```console
$ kubectl get revisions -n <namespace> -l serving.knative.dev/service=<service> -o jsonpath='{.items[*].metadata.annotations}'
```

Print the cluster-wide setting. Empty output means the default, `true`:

```console
$ kubectl get configmap config-autoscaler -n knative-serving -o jsonpath='{.data.enable-scale-to-zero}'
```

If neither setting holds the pod, read the application's logs for the requests that keep arriving, and stop or slow the caller.

### Traffic Split Update Is Rejected

Symptom: `kubectl apply` on a Service with a `spec.traffic` list fails validation instead of updating the Route. Cause: the `percent` values do not add up to 100, or a `revisionName` does not match an existing Revision. List the Revisions that exist and their exact names before you edit the list again:

```console
$ kubectl get revisions -n <namespace> -l serving.knative.dev/service=<service>
```

Correct the name or the numbers. Knative never adjusts a partial split to make it add up.

### Trigger Never Delivers An Event

Symptom: a Source produces events, but the Trigger's subscriber never receives one. Likely causes, in order:

1. The Broker is not ready, usually because no Channel implementation is installed.
2. The Trigger's filter does not match the attributes the Source sends.
3. The subscriber is not ready, or it answers each delivery with an error (such as nginx returning 405 to a POST), so the Broker retries and then drops the event.

Check the Broker first. Nothing reaches a Trigger behind a Broker that is not ready:

```console
$ kubectl get broker <broker> -n <namespace>
```

Check the Trigger next. `READY` `False` with a reason names a missing Broker or subscriber:

```console
$ kubectl get trigger -n <namespace>
```

To see the attributes the Source really sends, add a Trigger with no filter that points to an `event_display` Service, as in [Send Kubernetes API Events With ApiServerSource](#send-kubernetes-api-events-with-apiserversource). Then read its output:

```console
$ kubectl logs -n <namespace> -l serving.knative.dev/service=event-display -c user-container --tail=20
```

Correct the filter's `type`, and any other attribute, to match exactly. Trigger attribute filters compare whole strings and are case-sensitive; they do not match patterns.

### Operator Install Never Becomes Ready

Symptom: `kubectl get knativeserving` or `kubectl get knativeeventing` shows the resource not ready long after you applied it. Read the `Ready` condition's message; the Operator writes the real failure there:

```console
$ kubectl get knativeserving knative-serving -n knative-serving -o jsonpath='{.status.conditions[?(@.type=="Ready")].message}'
```

Likely causes, in order:

1. `spec.version` names a version the Operator does not carry, such as a patch release newer than the Operator. The message says the manifests of the target version are not available. Use a major.minor value such as `"1.24"`, or upgrade the Operator.
2. `spec.version` skips a minor version during an upgrade. Step through each minor version.
3. A networking layer you enabled failed to deploy. Check the pods in the custom resource's namespace.

If the message is empty, read the Operator's own log:

```console
$ kubectl logs -n knative-operator deploy/knative-operator --tail=50
```

Also check where the custom resource lives. The Operator installs the component and its ConfigMaps into the namespace that holds the custom resource, so a resource created in an unexpected namespace puts Knative there too:

```console
$ kubectl get knativeserving,knativeeventing -A
```

## Choosing Knative

Knative Serving is worth its extra objects when a workload is idle most of the time or receives traffic in bursts, and an occasional cold start of a few hundred milliseconds to a few seconds is acceptable.

A plain Kubernetes Deployment with a HorizontalPodAutoscaler (HPA), covered in [the Kubernetes manual](/docs/kubernetes/#scaling), is simpler to run, and with at least one ready replica it never wakes the whole service from zero. New replicas still take time to start and pass readiness checks during a scale-out, a replacement or a rollout, so compare the warm capacity and request buffering your workload needs. A Deployment also never scales below the minimum you set, so it always uses some CPU and memory. If the smallest useful pod count for a workload is zero, Knative's Revision and activator model is worth it. If it is one, a Deployment and an HPA do the same job with one less control plane to run. If the work arrives from a queue rather than as HTTP requests, [KEDA](/docs/keda/) can scale an ordinary Deployment to zero based on queue length.

Knative is also close to a managed function-as-a-service (FaaS) platform: both scale code to zero and cost little while idle. The difference is who runs the infrastructure. With a FaaS platform you run none of it. With Knative you run a Kubernetes cluster, a networking layer and the Serving or Eventing controllers all the time, even when every Revision is at zero. Choose Knative when you need it to run the same way on any Kubernetes cluster, and you accept running that infrastructure yourself.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Operator by Helm | `helm install knative-operator --create-namespace --namespace knative-operator knative-operator/knative-operator --version <chart-version>` |
| Install the Operator by manifest | `kubectl apply -f https://github.com/knative/operator/releases/download/knative-v<version>/operator.yaml` |
| Install Serving CRDs and core (manifests) | `kubectl apply -f https://github.com/knative/serving/releases/download/knative-v<version>/serving-crds.yaml` then `serving-core.yaml` |
| Install Eventing CRDs and core (manifests) | `kubectl apply -f https://github.com/knative/eventing/releases/download/knative-v<version>/eventing-crds.yaml` then `eventing-core.yaml` |
| Install Kourier | `kubectl apply -f https://github.com/knative-extensions/net-kourier/releases/download/knative-v<version>/kourier.yaml` |
| Set Kourier as the ingress class | `kubectl patch configmap/config-network -n knative-serving --type merge --patch '{"data":{"ingress-class":"kourier.ingress.networking.knative.dev"}}'` |
| Set the domain suffix for Service URLs | `kubectl patch configmap/config-domain -n knative-serving --type merge --patch '{"data":{"example.com":""}}'` |
| Reach Kourier from a workstation | `kubectl -n kourier-system port-forward svc/kourier 8080:80` (`-n knative-serving` after an Operator install) |
| Get a Service's URL | `kubectl get ksvc <name> -n <namespace> -o jsonpath='{.status.url}'` |
| List a Service's Revisions | `kubectl get revisions -n <namespace> -l serving.knative.dev/service=<name>` |
| Read a Route's live traffic split | `kubectl get route <name> -n <namespace> -o jsonpath='{.status.traffic}'` |
| Check Broker and Trigger readiness | `kubectl get broker,trigger -n <namespace>` |
| Read events at an `event_display` Service | `kubectl logs -n <namespace> -l serving.knative.dev/service=event-display -c user-container --tail=20` |
| Check the Operator's install status | `kubectl get knativeserving <name> -n knative-serving -o jsonpath='{.status.conditions}'` |
| Run post-install jobs after an upgrade | `kubectl create -f https://github.com/knative/serving/releases/download/knative-v<version>/serving-post-install-jobs.yaml` |

| Annotation Or Key | Default | Scope |
| --- | --- | --- |
| `autoscaling.knative.dev/target` | `100` cluster-wide | Soft concurrency target per pod |
| `autoscaling.knative.dev/target-utilization-percentage` | `70` | Share of the target the autoscaler aims for |
| `autoscaling.knative.dev/window` | `60s` | Stable window; a full window with no traffic allows scale to zero |
| `autoscaling.knative.dev/min-scale` | `0` (KPA with scale to zero) | Fewest pods while serving |
| `autoscaling.knative.dev/max-scale` | `0`, no limit | Most pods allowed |
| `autoscaling.knative.dev/initial-scale` | `1` | Pods a new Revision starts with |
| `autoscaling.knative.dev/scale-to-zero-pod-retention-period` | `0s` | Minimum time the last pod is kept |
| `enable-scale-to-zero` (`config-autoscaler`) | `true` | Whether scale to zero is allowed at all |
| `scale-to-zero-grace-period` (`config-autoscaler`) | `30s` | Upper limit on keeping the last pod while the activator takes over |
| `retain-since-create-time` (`config-gc`) | `48h` | Minimum age before an inactive Revision can be removed |
| `retain-since-last-active-time` (`config-gc`) | `15h` | Minimum time since last traffic before removal |
| `min-non-active-revisions` / `max-non-active-revisions` (`config-gc`) | `20` / `1000` | Inactive Revisions always kept / never exceeded |

| Object | API Version | Owns Or Does |
| --- | --- | --- |
| Service | `serving.knative.dev/v1` | Owns a Configuration and a Route, both named after it |
| Configuration | `serving.knative.dev/v1` | The desired state for the next Revision |
| Revision | `serving.knative.dev/v1` | One snapshot that never changes, with its own Deployment |
| Route | `serving.knative.dev/v1` | Traffic split across Revisions |
| Broker | `eventing.knative.dev/v1` | Receives events and forwards them to matching Triggers |
| Trigger | `eventing.knative.dev/v1` | A filtered subscription from a Broker to a sink |
| PingSource, ApiServerSource | `sources.knative.dev/v1` | Produce events on a schedule or from the Kubernetes API |

## Sources

- [Knative Serving releases](https://github.com/knative/serving/releases) and [Knative Eventing releases](https://github.com/knative/eventing/releases): current versions, release dates and the release files each version publishes.
- [Knative Operator releases](https://github.com/knative/operator/releases) and [the Operator's Helm chart index](https://knative.github.io/operator/index.yaml): Operator versions and the chart's own version and app version.
- [CNCF announces Knative's graduation](https://www.cncf.io/announcements/2025/10/08/cloud-native-computing-foundation-announces-knatives-graduation/): the project's CNCF maturity level and the announcement date.
- [Installing Knative](https://knative.dev/docs/install/): the install paths, that Helm installs the Operator rather than Serving or Eventing, and the list of networking layers including the third-party Higress integration.
- [Install Knative Serving with YAML](https://knative.dev/docs/install/yaml-install/serving/install-serving-with-yaml/) and [Install Knative Eventing with YAML](https://knative.dev/docs/install/yaml-install/eventing/install-eventing-with-yaml/): the manifest URLs and commands this manual's manifest path follows.
- [Install the Knative Operator](https://knative.dev/docs/install/operator/knative-with-operators/): the Helm and manifest commands for the Operator, the `KnativeServing` and `KnativeEventing` resources, and where the Operator places Kourier.
- [Configuring the Knative Serving Operator custom resource](https://knative.dev/docs/install/operator/configuring-serving-cr/): how `spec.version` selects a version, the one-minor-version upgrade limit, and the `spec.registry` image settings.
- [Configure Knative networking](https://knative.dev/docs/serving/config-network-adapters/): the Kourier, Contour, Istio and Gateway API options and the tested Gateway API implementations.
- [Knative Serving autoscaling: targets](https://knative.dev/docs/serving/autoscaling/autoscaling-targets/), [scale to zero](https://knative.dev/docs/serving/autoscaling/scale-to-zero/), [KPA-specific settings](https://knative.dev/docs/serving/autoscaling/kpa-specific/) and [scale bounds](https://knative.dev/docs/serving/autoscaling/scale-bounds/): every autoscaling annotation and default this manual cites.
- [Configure domain names](https://knative.dev/docs/serving/using-a-custom-domain/): the `svc.cluster.local` default domain and how `config-domain` replaces it.
- [Revision administrator configuration options](https://knative.dev/docs/serving/revisions/revision-admin-config-options/): Revision garbage collection and the `config-gc` settings.
- [Knative Serving traffic management](https://knative.dev/docs/serving/traffic-management/) and [Knative Serving architecture](https://knative.dev/docs/serving/architecture/): the `spec.traffic` fields, tag URLs, and the roles of the activator and queue-proxy.
- [Knative Eventing overview](https://knative.dev/docs/eventing/), [creating a Broker](https://knative.dev/docs/eventing/brokers/create-broker/), [Triggers](https://knative.dev/docs/eventing/triggers/), [PingSource](https://knative.dev/docs/eventing/sources/ping-source/) and [ApiServerSource](https://knative.dev/docs/eventing/sources/apiserversource/): the Broker, Trigger and Source objects, the `event_display` sample, filter matching rules, and the ApiServerSource RBAC.
- [net-kourier](https://github.com/knative-extensions/net-kourier): Kourier's Envoy-based design and its release files.
- [Upgrading Knative with YAML](https://knative.dev/docs/install/upgrade/upgrade-installation/) and [Upgrading with the Knative Operator](https://knative.dev/docs/install/upgrade/upgrade-installation-with-operator/): the one-minor-version-at-a-time rule and the post-install jobs.

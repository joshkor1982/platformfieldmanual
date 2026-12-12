---
title: "Dapr Field Manual"
description: "Deploy the Dapr control plane, run an application with an injected sidecar, and use Dapr's building blocks for service invocation, state, pub/sub, bindings, secrets and resiliency."
sidebar:
  label: "Dapr"
  order: 61
---

Download the [Dapr PDF](/field-manuals/dapr.pdf) for offline use, the [EPUB](/field-manuals/epub/dapr.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#dapr-field-manual).

## About This Manual

This manual covers Dapr (Distributed Application Runtime) as a sidecar that gives your application portable building blocks: service invocation, state management, publish and subscribe, bindings, secrets and resiliency policies, each backed by a swappable component. It covers deploying the control plane on Kubernetes with Helm, running an application with an injected sidecar, running the same building blocks in self-hosted mode with Docker Compose, writing Component and Resiliency resources, and the failures you meet most. It leaves out Dapr's actor and durable workflow building blocks, the newer conversation and cryptography building blocks, and multi-cluster or managed (Diagrid-hosted) Dapr; the official docs linked in Sources cover those in depth. Read the [Kubernetes Field Manual](/docs/kubernetes/) first if you have not run a Deployment and a Service before, and the [Event-Driven Architecture Field Manual](/docs/event_driven/) if you have not chosen a message delivery contract before. You need a disposable Kubernetes cluster with cluster administrator access for the Kubernetes sections, and Docker with Compose v2 for the self-hosted sections.

It was written against **Dapr runtime (daprd) 1.19.3**, released 2026-12-02, and **Dapr CLI 1.19.1**, released 2026-10-22. The Helm chart `dapr/dapr` is pinned at **chart version 1.19.3** (app version 1.19.3, matching the runtime). Dapr graduated to the Cloud Native Computing Foundation's **Graduated** maturity level on 2024-10-30, after joining as an Incubating project in 2021; graduation is the foundation's highest maturity tier, alongside Kubernetes and Prometheus. Every version, command, annotation and default here was checked against the official Dapr documentation, the chart's own values file and a local test run on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## What It Is

A distributed application rarely stays on one piece of infrastructure for its whole life. It starts on one cloud's message queue and one cloud's key-value store, and later moves, or grows a second deployment on different infrastructure. If your application code calls that queue's SDK and that store's SDK directly, the move means rewriting application code. Dapr's answer is a **sidecar**: a separate process, `daprd`, that runs next to each instance of your application and exposes a fixed set of HTTP and gRPC APIs. Your code calls those APIs, never a cloud SDK or a broker's client library, so the application binary is identical whether the sidecar talks to a message queue on one cloud or a different one elsewhere.

Each of those fixed APIs is a **building block**: service invocation (calling another application), state management (key-value storage), publish and subscribe (pub/sub messaging), bindings (triggering from, or calling out to, an external system), secrets (reading credentials), and more. A building block is deliberately dumb about where the data actually goes. That job belongs to a **component**, a piece of backend-specific code inside `daprd` that the building block calls. You tell a building block which component to use with a `Component` resource, a small YAML file. Your application code names only the component (for example, the string `"orderstore"`), never the backend behind it (a database's hostname, a queue's connection string). Swap the `Component` YAML, and the same application code talks to a different backend without a rebuild.

A concrete example ties this together. Say an order service accepts a new order and needs to call an inventory service to reserve stock. Without Dapr, the order service needs the inventory service's address, needs to retry that call itself if the network blips, and needs a client library for whatever makes that call happen. With Dapr, the order service's sidecar receives the call over `localhost` and does the rest: it resolves the inventory service's current address itself, forwards the call to the inventory service's own sidecar over mutual TLS, retries it under a policy you configured separately from the code, and hands the response back. The two services never address each other directly. They address each other's sidecars by a name you chose, the **app ID**. This indirection, every instance of every application getting its own sidecar, each one independently scaled with the application instance it rides beside, is the one idea every other building block in this manual builds on.

Dapr runs in two modes, and the mode decides where that sidecar comes from. In **self-hosted mode**, you start `daprd` yourself as a process or a container, one per application instance, usually alongside it on the same machine or in the same Compose project; there is no control plane, because there is nothing shared to control. In **Kubernetes mode**, you install a small set of control plane services once per cluster (an operator that watches `Component` and other custom resources, a sidecar injector that adds a `daprd` container to annotated pods, a certificate authority named Sentry, an actor placement service, and a scheduler service), and the injector adds the sidecar container to every pod you annotate, rather than you writing it into the pod spec yourself. The [Deploy Dapr](#deploy-dapr) section below covers both.

## Deploy Dapr

Dapr's control plane (the services that watch `Component` resources, inject sidecars and issue mTLS certificates) exists only in Kubernetes mode; in self-hosted mode there is no control plane, only `daprd` itself, so the methods below split along that line. The project publishes no supported plain Kubernetes manifest set for the control plane: the official docs install it only through the Helm chart or through the Dapr CLI's `dapr init -k`, which renders that same chart with `--set` values passed through. If you are not using the CLI, install with Helm directly, below.

### On Kubernetes With Helm

Choose Helm for any cluster you intend to keep: it gives you a pinned, upgradable release with the control plane's RBAC, services and certificates managed as one unit. The project publishes the official chart, [`dapr/dapr` on Artifact Hub](https://artifacthub.io/packages/helm/dapr/dapr), from the chart repository at `https://dapr.github.io/helm-charts/`.

Add the chart repository:

```console
$ helm repo add dapr https://dapr.github.io/helm-charts/
```

Fetch the current index from that repository:

```console
$ helm repo update
```

Save the settings you are likely to change as `values.yaml`. High availability runs three replicas of each control plane service; leave it off for a single-node lab:

```yaml
global:
  # Three replicas of each control plane service, spread across nodes.
  # Turn this on once the cluster has more than one node.
  ha:
    enabled: false
  # Mutual TLS between every sidecar. Dapr enables this by default; leave it on.
  mtls:
    enabled: true
  # Structured JSON logs are easier to ship to a log pipeline than plain text.
  logAsJson: false
```

Install the control plane into its own namespace, pinned to the chart version you verified:

```console
$ helm upgrade --install dapr dapr/dapr --version 1.19.3 --namespace dapr-system --create-namespace -f values.yaml --wait
```

`--wait` makes Helm block until every control plane resource reports ready, so a successful command is already a first health signal. Confirm the control plane's five services:

```console
$ kubectl get deployments,statefulsets -n dapr-system
```

You should see `Deployment` resources named `dapr-operator`, `dapr-sentry` and `dapr-sidecar-injector`, and `StatefulSet` resources named `dapr-placement-server` and `dapr-scheduler-server`. The [Kubernetes Field Manual](/docs/kubernetes/) covers reading `kubectl get` output and diagnosing a pod that will not start.

With the control plane up, run an application with an injected sidecar. The injector only acts on pods with `dapr.io/enabled: "true"` in their pod template's annotations, so a plain Deployment is unaffected unless you add them. Save this as `order-service.yaml`, with a server image of your own substituted:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: pfm-dapr
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: order-service
  namespace: pfm-dapr
spec:
  replicas: 1
  selector:
    matchLabels:
      app: order-service
  template:
    metadata:
      labels:
        app: order-service
      annotations:
        dapr.io/enabled: "true"
        dapr.io/app-id: "order-service"
        dapr.io/app-port: "6000"
    spec:
      containers:
        - name: order-service
          image: <order-service-image-by-digest>
          ports:
            - containerPort: 6000
---
apiVersion: v1
kind: Service
metadata:
  name: order-service
  namespace: pfm-dapr
spec:
  selector:
    app: order-service
  ports:
    - port: 6000
      targetPort: 6000
```

`dapr.io/app-id` is the name other applications use to call this one over service invocation; `dapr.io/app-port` tells the sidecar which port your container listens on. Apply it:

```console
$ kubectl apply -f order-service.yaml
```

Confirm the injector actually added the sidecar container. A pod the injector reached shows two containers, `order-service` and `daprd`, not one:

```console
$ kubectl get pod -n pfm-dapr -l app=order-service -o jsonpath='{.items[0].spec.containers[*].name}'
```

If that prints only `order-service`, the injector never saw the pod; see [Sidecar Never Injects](#sidecar-never-injects). Read the sidecar's own startup log to confirm it reached the control plane:

```console
$ kubectl logs -n pfm-dapr -l app=order-service -c daprd --tail=20
```

### On Kubernetes With Manifests

Dapr's own documentation does not publish a plain manifest set for the control plane, only the Helm chart above and the CLI command that installs the same chart; hand-writing one would duplicate the chart's RBAC and certificate wiring worse than the chart does it. Skip straight to Helm.

### With Docker Compose

Self-hosted Dapr has no control plane container to compose: each application gets its own `daprd` sidecar container, wired explicitly, which is exactly what Compose is for. The official self-hosted-with-Docker guide shows this as the supported shape, so it applies here.

The sidecar needs to reach your application over `localhost`, which Compose does not give two separate services by default. Attach the sidecar to the application container's own network namespace with `network_mode: "service:<app-service>"`, and mount the directory holding your `Component` YAML files into the sidecar so it can load them. This lab skips the actor placement and scheduler services, since the components below (state and pub/sub) do not need actor placement; add them, as separate services on the `daprio/placement` and `daprio/scheduler` images, only once you use actors or Dapr Workflow.

Save the component files from [Store and Retrieve State](#store-and-retrieve-state) and [Publish and Subscribe to Events](#publish-and-subscribe-to-events) under `./components/`, then save this as `compose.yaml`:

```yaml
services:
  redis:
    image: redis:8.2.13-alpine
    restart: unless-stopped
    volumes:
      - redis-data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 5

  order-service:
    image: <order-service-image>
    restart: unless-stopped
    expose:
      - "6000"

  order-service-dapr:
    image: daprio/daprd:1.19.3
    restart: unless-stopped
    command:
      - "./daprd"
      - "-app-id"
      - "order-service"
      - "-app-port"
      - "6000"
      - "-dapr-http-port"
      - "3500"
      - "-resources-path"
      - "/components"
    network_mode: "service:order-service"
    volumes:
      - ./components:/components
    depends_on:
      order-service:
        condition: service_started
      redis:
        condition: service_healthy

volumes:
  redis-data:
```

Because the sidecar shares the application container's network namespace, start order depends on it: Compose starts `order-service` first so the namespace exists before `order-service-dapr` attaches to it. Bring it up:

```console
$ docker compose up -d
```

Confirm both containers are running:

```console
$ docker compose ps
```

Prove the sidecar answers, from any container on the same Compose network:

```console
$ docker compose exec order-service-dapr wget -qO- --header "Content-Type: application/json" http://localhost:3500/v1.0/healthz
```

A sidecar with no redis to reach refuses to finish loading components and exits; `docker compose logs order-service-dapr` names the component and the backend it could not reach. Tear the lab down when you finish, which also removes the named volume:

```console
$ docker compose down -v
```

A lab cluster or a single Compose host is a starting point, not a production topology. Before you rely on either, add replicas and a highly available control plane (`global.ha.enabled: true` on Kubernetes), move state store and pub/sub credentials out of plain component files and into [the Secrets manual's](/docs/secrets/) pattern (see [Read Secrets Without Vendor Code](#read-secrets-without-vendor-code) below for Dapr's own secret store component), and plan certificate rotation before the one-year default Sentry certificate expires (see [Keep the Control Plane Healthy](#keep-the-control-plane-healthy)).

## Call Another Service (Service Invocation)

Service invocation is the building block from the order and inventory example: one application calling another by name, through their sidecars, without either one knowing the other's address.

Your code calls its own sidecar, not the other application, at a fixed URL shape:

```text
http://localhost:<dapr-http-port>/v1.0/invoke/<app-id>/method/<method-name>
```

`<app-id>` is the name you gave the other application (its `dapr.io/app-id` annotation, or the `-app-id` flag in self-hosted mode), and `<method-name>` is the path your application exposes. Dapr resolves that app ID to an address with a swappable **name resolution component**: mDNS by default in self-hosted mode, SQLite for a single self-hosted node, HashiCorp Consul for self-hosted machines on a network, and the cluster's own DNS service on Kubernetes. Whichever one resolves the address, every call between two sidecars travels over gRPC, regardless of which protocol your application used to reach its own sidecar.

That resolved call also carries mutual TLS (mTLS): each side proves its identity with a short-lived certificate issued by the Sentry control plane service, so a sidecar only accepts a call from another sidecar whose certificate it can verify, and the connection is encrypted. On Kubernetes, Sentry runs as part of the control plane and mTLS is on by default (`global.mtls.enabled: true` in the chart). In self-hosted mode, mTLS is off unless you run Sentry yourself and start `daprd` with `-enable-mtls`; a local sidecar started without those flags logs "mTLS is disabled" and skips certificate validation, which is fine for a lab and wrong for anything that crosses a network you do not control.

Retries for a failed service invocation call are not built into the call itself; they come from a [Resiliency](#apply-resiliency-policies) policy you attach separately, so you can tighten or loosen retry behavior for one target without touching application code.

## Store and Retrieve State

State management gives an application a key-value store behind one API, backed by whichever database a `Component` resource names.

Define a state store component. This one uses Redis, reachable at the hostname `redis` on port 6379:

```yaml
apiVersion: dapr.io/v1alpha1
kind: Component
metadata:
  name: statestore
spec:
  type: state.redis
  version: v1
  metadata:
    - name: redisHost
      value: redis:6379
    - name: redisPassword
      value: ""
```

`spec.type` picks the backend (`state.redis`, `state.postgresql`, `state.azure.cosmosdb`, and others), and `spec.metadata` carries that backend's own connection settings. Your application never sees `redis:6379`; it only ever names the component, `statestore`.

Save a value with a `POST` to the store, and read it back with a `GET`:

```console
$ curl -X POST -H "Content-Type: application/json" -d '[{"key":"order-1","value":{"status":"placed"}}]' http://localhost:3500/v1.0/state/statestore
```

```console
$ curl http://localhost:3500/v1.0/state/statestore/order-1
```

The first call returns `204 No Content` on success; the second returns the stored JSON. Both commands above are confirmed working against a real `daprd` 1.19.3 sidecar and this component during the writing of this manual.

Two settings decide what you can rely on. **Consistency** is eventual by default: a write returns as soon as the store accepts it from one replica, before every replica agrees. Request `strong` consistency when a read immediately after a write must see that write. **Concurrency** uses optimistic concurrency control through ETags: fetch a value, include its ETag on your next write, and the store rejects the write if the ETag no longer matches, which is first-write-wins. Omit the ETag, and the write always succeeds, overwriting whatever was there, which is last-write-wins and the default behavior when you do not think about it. Choose consistency and concurrency explicitly for data where a lost update matters, such as a quantity being decremented by more than one caller.

## Publish and Subscribe to Events

Pub/sub lets an application publish a message without knowing who, if anyone, is listening, and lets another application subscribe without knowing who published it. [The Event-Driven Architecture Field Manual](/docs/event_driven/) owns the underlying ideas this building block sits on: delivery guarantees, idempotent consumers, event contracts and the outbox pattern. What Dapr adds on top is one publish and subscribe API that stays the same no matter which message broker backs it, through a pub/sub component.

Define a pub/sub component backed by Redis's own pub/sub feature:

```yaml
apiVersion: dapr.io/v1alpha1
kind: Component
metadata:
  name: order-pubsub
spec:
  type: pubsub.redis
  version: v1
  metadata:
    - name: redisHost
      value: redis:6379
    - name: redisPassword
      value: ""
```

Publish with a `POST` naming the component and the topic:

```console
$ curl -X POST -H "Content-Type: application/json" -d '{"orderId":"order-1"}' http://localhost:3500/v1.0/publish/order-pubsub/orders
```

This call also returns `204 No Content`, confirmed against a live sidecar and this component. Dapr wraps the message body in a CloudEvents 1.0 envelope before it reaches the broker, unless you turn on raw delivery, so a subscriber that already speaks CloudEvents gains nothing extra from Dapr and a subscriber that does not can disable the wrapping.

A subscriber declares interest with a `Subscription` resource instead of hard-coding a broker's subscribe call:

```yaml
apiVersion: dapr.io/v2alpha1
kind: Subscription
metadata:
  name: order-created
spec:
  topic: orders
  routes:
    default: /orders
  pubsubname: order-pubsub
scopes:
  - order-service
```

The sidecar `POST`s each message to `/orders` on the subscribing application, rather than the application polling anything. `scopes` is optional and, when present, limits the subscription to the listed app IDs, so other applications in the same cluster cannot pick it up by accident. Delivery is at-least-once, the same guarantee most message brokers give directly; your application still needs the idempotent-consumer handling the Event-Driven Architecture manual covers, because Dapr's API does not change that contract, only which client code you write against it. If a component is backed by a broker this library already documents running, such as Kafka or NATS, use [the Kafka manual](/docs/kafka/) or [the NATS manual](/docs/nats/) to run and operate that broker; this manual covers only Dapr's side of the component.

## Connect External Systems With Bindings

A binding connects an application to an external system without the application importing that system's client library, in either direction. An **output binding** lets your code call out to something external; an **input binding** lets something external trigger your code.

Call an output binding with a `POST` naming the component, and an operation the component understands (commonly `create`, but it varies by binding type):

```console
$ curl -X POST -H "Content-Type: application/json" -d '{"operation":"create","data":{"orderId":"order-1"}}' http://localhost:3500/v1.0/bindings/order-archive
```

An input binding works the other way: on startup, the sidecar asks your application whether it wants the binding's events (an HTTP `OPTIONS` request, answered with `2xx` or `405`), and once subscribed, posts each incoming event to a route named after the binding, the same push pattern pub/sub uses rather than your application polling the external system. A slow-starting application can extend how long the sidecar waits for that first answer with `dapr.io/app-binding-options-timeout` (default 3 seconds).

Bindings and pub/sub both move data in and out, but a binding is one-to-one with a specific external action (write this row, call this webhook, read this queue), while pub/sub is a broadcast you do not address to anyone in particular. Pick a binding when the data has exactly one place to go; pick pub/sub when more than one subscriber might care.

## Read Secrets Without Vendor Code

The secrets building block gives application code one API for reading a credential, backed by whichever secret store (HashiCorp Vault, a cloud provider's secret manager, or Kubernetes Secrets) a component names.

Read a secret with a `GET` naming the store and the secret:

```console
$ curl http://localhost:3500/v1.0/secrets/kubernetes/order-db-credentials
```

Moving a deployment from a cloud secret manager to Kubernetes Secrets, or the reverse, changes the component configuration, never this call. More often you will not call this API from your own code at all: a `Component` resource for any other building block can pull its own connection string from a secret store instead of holding it in plain YAML, which is the recommended way to configure a state store or pub/sub component once you leave a lab. Add a `scopes` list to a `Component` resource to restrict which application IDs may use it at all, the same field the `Subscription` resource above uses:

```yaml
scopes:
  - order-service
  - inventory-service
```

[The Secrets manual](/docs/secrets/) covers keeping credentials out of Git and rotating them; Dapr's secret store component is one way an application reads what that manual's practices produce.

## Apply Resiliency Policies

Retries, timeouts and circuit breakers apply to any building block above: service invocation, a state store, a pub/sub component, or a binding. Dapr keeps that policy out of application code and out of the `Component` resource, in its own `Resiliency` resource, so changing how aggressively you retry a flaky downstream does not mean redeploying the application.

```yaml
apiVersion: dapr.io/v1alpha1
kind: Resiliency
metadata:
  name: order-service-resiliency
spec:
  policies:
    timeouts:
      general: 5s
    retries:
      callRetry:
        policy: constant
        duration: 1s
        maxRetries: 3
    circuitBreakers:
      inventoryCB:
        maxRequests: 1
        interval: 30s
        timeout: 30s
        trip: consecutiveFailures >= 5
  targets:
    apps:
      inventory-service:
        timeout: general
        retry: callRetry
        circuitBreaker: inventoryCB
```

`spec.policies` names three kinds of policy without saying where they apply: a `timeouts` entry is just a duration; a `retries` entry is either `constant` (a fixed `duration` between attempts) or `exponential` (backing off up to `maxInterval`), with `maxRetries: -1` meaning retry forever; a `circuitBreakers` entry trips on an expression like `consecutiveFailures >= 5` and stays open for `timeout` before testing again with up to `maxRequests` probe calls. `spec.targets` is where those named policies actually attach, to an `apps` entry (a service invocation target by app ID), an `actors` entry, or a `components` entry split into `inbound` and `outbound`. A circuit breaker's failure count lives only in the sidecar's memory for as long as it runs; it does not persist across a sidecar restart, so a rolling deployment resets every breaker.

Add a top-level `scopes` list, the same field `Component` and `Subscription` use, to apply a `Resiliency` resource to only the application IDs you name; without it, the policy applies cluster-wide or, in self-hosted mode, to every sidecar that loads it.

## Keep the Control Plane Healthy

Operating Dapr on Kubernetes is mostly operating five ordinary control plane services, plus one certificate that quietly expires if nobody renews it.

**Upgrades.** Since Dapr 1.0, a Helm upgrade reuses the existing mTLS certificates, so upgrading the control plane itself is not disruptive to running sidecars. Update the chart repository and upgrade with the same pinned-version pattern as the install:

```console
$ helm upgrade dapr dapr/dapr --version <new-version> --namespace dapr-system --wait
```

Upgrade the control plane first, then restart every application deployment so its sidecar picks up the new injector image; Helm does not restart your applications for you. Dapr's Custom Resource Definitions (`Component`, `Subscription`, `Resiliency` and others) are not upgraded by Helm either; the upgrade guide has you `kubectl replace` them from the matching release branch before running the chart upgrade. Dapr supports the current minor release plus the previous two, with at least thirteen weeks between minor releases, so skipping more than two minor versions at once crosses outside that support window.

**Certificates.** The Sentry service's self-signed root certificate is valid for one year by default, and logs an hourly warning starting thirty days before it expires. Check it directly:

```console
$ dapr status -k
```

Renew it with the CLI, generating a fresh certificate signed by the same root key so Sentry does not need to restart:

```console
$ dapr mtls renew-certificate -k --private-key <private-key-file> --valid-until <days>
```

Every application pod still needs a rolling restart afterward to pick up the renewed certificate; a renewal that nobody acts on is the most common way mTLS quietly breaks months after installation, covered further in [When It Breaks](#when-it-breaks).

**Running disconnected.** A sidecar that already resolved another application's address and already holds a valid mTLS certificate keeps serving existing service invocation and state calls when the control plane becomes unreachable; it cannot pick up a new `Component` or `Subscription` resource, and a pod that restarts while the Kubernetes API is unreachable cannot get a new sidecar injected. Test disconnection on a lab cluster before relying on it: cut the link to the control plane, exercise a call you already proved works, then try adding a new component and confirm it is deferred rather than silently ignored.

## When It Breaks

### Sidecar Never Injects

Symptom: a pod comes up with only your application's container, no `daprd`. Likely causes, in order: the pod's namespace itself is not labeled for injection in some chart configurations, the annotations are on the Deployment's metadata instead of the pod template's metadata, or the sidecar injector pod is not running. Confirm the injector is up:

```console
$ kubectl get deployment dapr-sidecar-injector -n dapr-system
```

Then check the annotations landed on the pod itself, not just the Deployment:

```console
$ kubectl get pod -n <namespace> -l app=<app-label> -o jsonpath='{.items[0].metadata.annotations}'
```

Move the annotations to `spec.template.metadata.annotations` if they are on the Deployment's own metadata, and recreate the pod; the injector only acts at pod creation time.

### Service Invocation Returns an Error From the Wrong App

Symptom: calling `/v1.0/invoke/<app-id>/method/<name>` returns an error that does not match the target application's own code. Likely causes, in order: the `app-id` in the URL does not match the target's actual `dapr.io/app-id` annotation (a typo resolves to nothing, not to the right app), two applications share the same app ID and the sidecar reached the wrong instance, or the target's own sidecar has not finished starting. List the app IDs currently registered in the namespace:

```console
$ kubectl get pods -n <namespace> -o jsonpath='{range .items[*]}{.metadata.annotations.dapr\.io/app-id}{"\n"}{end}'
```

Fix the app ID in the caller, or rename one of two colliding app IDs; app IDs must be unique within their scope.

### State Writes Fail With an Init or Connection Error

Symptom: every call to `/v1.0/state/<store>` fails, and the sidecar's log shows a component failing to initialize. Likely causes, in order: the backend named in the `Component` resource's metadata is unreachable from the sidecar (wrong host, firewall, or the backend container is not up yet), the credentials are wrong, or the component's `type` does not match a build of `daprd` that includes it. Read the sidecar's own startup log, which names the failing component and the underlying connection error:

```console
$ kubectl logs -n <namespace> <pod> -c daprd --tail=50
```

Fix the host, port or credential the error names, and confirm the backend is actually reachable from inside the cluster or Compose network, not just from your workstation.

### Pub/Sub Messages Are Published but Never Arrive

Symptom: publishing returns `204` but the subscriber never receives anything. Likely causes, in order: the `Subscription` resource's `topic` or `pubsubname` does not match what was published to, the subscribing application's route (`spec.routes.default`) does not exist or returns a non-2xx status, or a `scopes` list on the subscription excludes the subscriber's app ID. Confirm the subscription Dapr is actually using:

```console
$ curl http://localhost:3500/v1.0/subscribe
```

Fix the topic, component name, route or scope so they match what you published and who should receive it.

### Pods Lose Service Invocation After a Certificate Renewal

Symptom: service invocation calls that worked for months start failing with TLS or certificate errors, usually around the one-year mark after install. Cause: the Sentry root certificate expired, or was renewed without a required Sentry restart or application rollout. Check the certificate's remaining validity:

```console
$ dapr status -k
```

Renew the certificate with `dapr mtls renew-certificate -k`, as shown in [Keep the Control Plane Healthy](#keep-the-control-plane-healthy), then roll every application deployment so its sidecar picks up the renewed certificate; a renewed root certificate that running pods never reload fixes nothing for them.

## Choosing Dapr

Calling a message broker's or a cloud provider's SDK directly gives you every feature that SDK has, at the cost of linking that vendor's client library into every application that needs it; moving to different infrastructure means changing that code everywhere it appears. Dapr trades some of that feature depth for one API that does not change when the backend does, which is worth it when you expect to run on more than one kind of infrastructure, or want platform teams to change a backend without asking every application team to redeploy.

Dapr's service invocation overlaps with what a service mesh does for mutual TLS and retries between services, but a mesh typically works by intercepting traffic your application already sends on its own addresses, while Dapr's sidecar is an API your application calls directly; the two are not mutually exclusive, and some platforms run both for different reasons (a mesh for all traffic including non-Dapr services, Dapr for the building blocks beyond plain networking).

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm repo add dapr https://dapr.github.io/helm-charts/` | Add the official chart repository |
| `helm upgrade --install dapr dapr/dapr --version <v> -n dapr-system --create-namespace -f values.yaml --wait` | Install or upgrade the control plane |
| `kubectl get deployments,statefulsets -n dapr-system` | Confirm the five control plane services |
| `kubectl get pod -n <ns> -l app=<label> -o jsonpath='{.items[0].spec.containers[*].name}'` | Confirm the sidecar was injected |
| `docker compose up -d` | Start self-hosted application and sidecar containers |
| `dapr status -k` | Control plane health and certificate expiry, on Kubernetes |
| `dapr mtls renew-certificate -k --private-key <key> --valid-until <days>` | Renew the Sentry root certificate without a restart |
| `curl -X POST ... http://localhost:3500/v1.0/state/<store>` | Save state |
| `curl http://localhost:3500/v1.0/state/<store>/<key>` | Read state |
| `curl -X POST ... http://localhost:3500/v1.0/publish/<pubsub>/<topic>` | Publish a message |
| `curl http://localhost:3500/v1.0/subscribe` | List the subscriptions the sidecar loaded |
| `curl http://localhost:3500/v1.0/secrets/<store>/<name>` | Read a secret |

| Annotation | Default | Meaning |
| --- | --- | --- |
| `dapr.io/enabled` | unset (false) | Injects the sidecar into this pod |
| `dapr.io/app-id` | pod name | Name other apps use to call this one |
| `dapr.io/app-port` | unset | Port the sidecar forwards to your app |
| `dapr.io/app-protocol` | `http` | Protocol the sidecar uses to call your app |
| `dapr.io/log-level` | `info` | Sidecar log verbosity |
| `dapr.io/enable-app-health-check` | `false` | Turns on app health probing |

| Setting | Default | Meaning |
| --- | --- | --- |
| `global.ha.enabled` (Helm) | `false` | Three replicas of each control plane service |
| `global.mtls.enabled` (Helm) | `true` | Mutual TLS between sidecars |
| Sentry root certificate validity | 1 year | Self-signed unless you bring your own CA |
| State concurrency without an ETag | last-write-wins | Add an ETag for first-write-wins |
| Pub/sub delivery guarantee | at-least-once | Consumers must be idempotent |

## Sources

- [Dapr releases](https://github.com/dapr/dapr/releases) and [Dapr CLI releases](https://github.com/dapr/cli/releases): runtime and CLI versions and release dates.
- [`dapr/dapr` Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/dapr/dapr) and the [chart repository](https://dapr.github.io/helm-charts/): chart version, values and install commands.
- [Dapr on the CNCF landscape](https://www.cncf.io/projects/dapr/): the project's Graduated maturity level and its history.
- [Concepts overview](https://docs.dapr.io/concepts/overview/) and [building blocks concept](https://docs.dapr.io/concepts/building-blocks-concept/): the sidecar, building blocks and component model.
- [Kubernetes annotations reference](https://docs.dapr.io/reference/arguments-annotations-overview/): the full `dapr.io/*` pod annotation list and defaults.
- [Deploy Dapr on a Kubernetes cluster](https://docs.dapr.io/operations/hosting/kubernetes/kubernetes-deploy/): the Helm install and high availability commands.
- [Self-hosted with Docker](https://docs.dapr.io/operations/hosting/self-hosted/self-hosted-with-docker): the sidecar-per-application Compose pattern this manual's Compose section follows.
- [Service invocation overview](https://docs.dapr.io/developing-applications/building-blocks/service-invocation/service-invocation-overview/): the invoke URL shape, name resolution and mTLS.
- [State management overview](https://docs.dapr.io/developing-applications/building-blocks/state-management/state-management-overview/): consistency, concurrency and the state API.
- [Pub/sub overview](https://docs.dapr.io/developing-applications/building-blocks/pubsub/pubsub-overview/) and [subscription methods](https://docs.dapr.io/developing-applications/building-blocks/pubsub/subscription-methods/): the publish API and the declarative `Subscription` resource.
- [Bindings overview](https://docs.dapr.io/developing-applications/building-blocks/bindings/bindings-overview/): input and output binding behavior.
- [Secrets overview](https://docs.dapr.io/developing-applications/building-blocks/secrets/secrets-overview/) and [component scopes](https://docs.dapr.io/operations/components/component-scopes/): the secrets API and the `scopes` field.
- [Resiliency overview](https://docs.dapr.io/operations/resiliency/resiliency-overview/): the `Resiliency` resource's policies and targets.
- [Mutual TLS](https://docs.dapr.io/operations/security/mtls/) and [support and release policy](https://docs.dapr.io/operations/support/support-release-policy/): certificate validity and renewal, and the supported-version window.

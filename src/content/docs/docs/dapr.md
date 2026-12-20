---
title: "Dapr Field Manual"
description: "Deploy the Dapr control plane, run an application with an injected sidecar, and use Dapr's building blocks for service invocation, state, pub/sub, bindings, secrets and resiliency."
sidebar:
  label: "Dapr"
  order: 83
---

Download the [Dapr PDF](/field-manuals/dapr.pdf) for offline use, the [EPUB](/field-manuals/epub/dapr.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#dapr-field-manual).

## About This Manual

This manual covers Dapr (Distributed Application Runtime), a sidecar that gives your application one API for calling other services, storing state, publishing events, reaching external systems and reading secrets. It deploys the sidecars on Kubernetes with Helm or with Docker Compose, configures those building blocks with `Component`, `Subscription` and `Resiliency` resources, operates the control plane, and diagnoses the failures you meet most. You need a disposable Kubernetes cluster with cluster administrator access, or Docker with Compose v2.

It was checked against the official Dapr documentation on 2026-12-12, for **Dapr runtime (`daprd`) 1.19.3** (released 2026-12-02), the **Dapr CLI 1.19.1**, and the Helm chart `dapr/dapr` **1.19.3**. Dapr is a Cloud Native Computing Foundation (CNCF) project. It reached the CNCF's highest maturity level, Graduated, in 2024. The actor, workflow, jobs, configuration, distributed lock, conversation and cryptography building blocks, multi-cluster setups and managed Dapr services are out of scope; the official docs in [Sources](#sources) cover them. Read [the Kubernetes manual](/docs/kubernetes/) first if you have not run a Deployment and a Service before, and [the Event-Driven Architecture manual](/docs/event_driven/) if you have not worked with message delivery guarantees, such as at-least-once delivery. To install Dapr, go to [Deploy Dapr](#deploy-dapr). To fix a running setup, go to [Failure Modes and Fixes](#failure-modes-and-fixes). The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders such as `<namespace>`.

## Purpose and Scope

Most applications talk to infrastructure through vendor code. An order service that stores data in one database and sends events through one message broker imports that database's client library and that broker's client library. If the team later moves to a different database or broker, the application code changes everywhere those libraries appear.

Dapr removes that coupling with a **sidecar**. A sidecar is a separate process that runs next to each instance of your application. Dapr's sidecar is a program named `daprd`. It exposes a fixed set of HTTP and gRPC APIs on `localhost`. (gRPC is a remote procedure call protocol that runs over HTTP/2; see [the gRPC manual](/docs/grpc/).) Your code calls those APIs and never a vendor library. The sidecar does the vendor-specific work.

Each of those fixed APIs is a **building block**. This manual covers six:

| Building block | What your code does with it |
| --- | --- |
| Service invocation | Calls another application by name |
| State management | Saves and reads key-value data |
| Publish and subscribe (pub/sub) | Sends events to a topic and receives them |
| Bindings | Calls an external system, or gets triggered by one |
| Secrets | Reads a credential |
| Resiliency | Adds retries, timeouts and circuit breakers to the others |

A building block does not know which backend stores the data. That is the job of a **component**: backend-specific code inside `daprd`, such as the Redis state store or the Kafka pub/sub. You choose a component with a `Component` resource, a short YAML file. Your code names only the component, for example `statestore`, and never the backend's hostname or connection string. A compatible replacement component keeps the application's Dapr calls the same: to move from Redis to PostgreSQL, you change the `Component` file, not the application code. Changing the `Component` selects a backend; it does not migrate stored state. Before you change backends, compare the features and consistency guarantees the application uses (components differ in transactions, ETags, TTL and actor support), migrate the data, and test the transition.

Here is a concrete example. An order service accepts an order and calls an inventory service to reserve stock. Without Dapr, the order service needs the inventory service's address, its own retry code, and a client library. With Dapr, the order service sends the call to its own sidecar on `localhost`. The sidecar finds the inventory service's current address, forwards the call to the inventory service's sidecar, retries under a policy you configure outside the code, and returns the response. Each application has a name, its **app ID**, and the sidecars use that name to find each other. The rest of this manual builds on this idea: every application instance has its own sidecar, and applications reach each other and their backends only through sidecars.

Sidecar-to-sidecar traffic uses **mutual TLS (mTLS)**. In mTLS, both ends of a connection present a certificate and check the other's certificate, so each side proves its identity and the traffic is encrypted. A Dapr service named **Sentry** acts as the certificate authority that issues those certificates. [The mTLS and X.509 manual](/docs/mtls_x509/) explains the certificate mechanics.

Dapr runs in two modes. The mode decides where the sidecar comes from:

- **Self-hosted mode.** You start one `daprd` process or container per application instance, next to it on the same machine or in the same Compose project. The building blocks in this manual need no other Dapr service, although you can also run Sentry, placement and scheduler services when the features you select require them.
- **Kubernetes mode.** You install a **control plane** once per cluster: a set of services that manage the sidecars. It has five parts: the **operator**, which watches `Component` and other Dapr custom resources; the **sidecar injector**, which adds a `daprd` container to each pod you annotate; **Sentry**, the certificate authority; the **placement** service, which tracks where actors run (actors are a building block this manual does not cover); and the **scheduler** service, which stores scheduled jobs. You do not write the sidecar into the pod spec. The injector adds it.

The figure shows the order and inventory example in Kubernetes mode, with a Redis state store added.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/dapr-light.svg" alt="Dapr in Kubernetes mode in four lanes: the backends, the order pod, the inventory pod and the dapr-system control plane. Each pod holds an application container and a daprd sidecar. 1: the order app calls its own sidecar on localhost port 3500. 2: the order sidecar finds the inventory service by app ID and calls the inventory sidecar over gRPC with mutual TLS. 3: the inventory sidecar forwards the call to the inventory app on its app port. Separately, the order sidecar reads and writes state in Redis through the statestore component, so the app holds no Redis client. Both sidecars get certificates from Sentry and Component definitions from the operator, in the dapr-system control plane, which is not on the call path." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/dapr-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Each app talks only to its own sidecar, and the sidecars carry the call between pods over mTLS. The control plane hands out certificates and Component definitions but sits off the call path.</figcaption>
</figure>

## Deploy Dapr

This section installs Dapr and runs one application with a sidecar, first on Kubernetes and then with Docker Compose. On Kubernetes you install the full control plane. The self-hosted lab runs only the application, its `daprd` sidecar and Redis.

### On Kubernetes With Helm

Use Helm for any cluster you intend to keep. Helm gives you a pinned, upgradable release that manages the control plane's role-based access control (RBAC) rules, services and certificates as one unit. The official chart is [`dapr/dapr` on Artifact Hub](https://artifacthub.io/packages/helm/dapr/dapr), served from `https://dapr.github.io/helm-charts/`. [The Helm manual](/docs/helm/) covers Helm itself.

Add the chart repository:

```console
$ helm repo add dapr https://dapr.github.io/helm-charts/
```

Fetch the current index from that repository:

```console
$ helm repo update
```

Save the settings you are likely to change as `values.yaml`. High availability (HA) runs three replicas of the operator, Sentry, injector and placement services. Keep `global.ha.enabled: false` for this lab, but budget separately for the scheduler: chart 1.19.3 deploys three scheduler replicas, each with a 16 GiB persistent volume claim, even when HA is off. The cluster needs a working default StorageClass with that capacity, or set `dapr_scheduler.cluster.storageClassName` to one that has it. For production, check where the scheduler replicas land and whether their quorum survives the node failures you must tolerate:

```yaml
global:
  # Three replicas of the operator, Sentry, injector and placement services.
  # Turn this on once the cluster has more than one node.
  ha:
    enabled: false
  # Mutual TLS between every sidecar. Dapr enables this by default; leave it on.
  mtls:
    enabled: true
  # Set to true when you send logs to a log pipeline; JSON lines are easier to parse.
  logAsJson: false
```

Install the control plane into its own namespace, pinned to the chart version:

```console
$ helm upgrade --install dapr dapr/dapr --version 1.19.3 --namespace dapr-system --create-namespace -f values.yaml --wait
```

`--wait` makes Helm wait until every control plane resource reports ready, so a command that succeeds is a first health signal. List the control plane workloads:

```console
$ kubectl get deployments,statefulsets -n dapr-system
```

You see three Deployments, `dapr-operator`, `dapr-sentry` and `dapr-sidecar-injector`, and two StatefulSets, `dapr-placement-server` and `dapr-scheduler-server`. [The Kubernetes manual](/docs/kubernetes/) covers reading `kubectl get` output and fixing a pod that does not start.

With the control plane up, run an application with an injected sidecar. The injector changes only pods that carry the annotation `dapr.io/enabled: "true"` in their pod template, so your other Deployments are not affected. Save this as `order-service.yaml`, with your own server image in place of the placeholder:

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

`dapr.io/app-id` is the name other applications use to call this one. `dapr.io/app-port` tells the sidecar which port your container listens on. Apply the file:

```console
$ kubectl apply -f order-service.yaml
```

Check that the injector added the sidecar. A pod the injector changed has two containers, `order-service` and `daprd`:

```console
$ kubectl get pod -n pfm-dapr -l app=order-service -o jsonpath='{.items[0].spec.containers[*].name}'
```

If the output is only `order-service`, the injector did not change the pod; see [Sidecar Never Injects](#sidecar-never-injects). Read the sidecar's startup log to confirm it started and loaded its components:

```console
$ kubectl logs -n pfm-dapr -l app=order-service -c daprd --tail=20
```

On Kubernetes, `Component` resources are namespaced. A sidecar loads only the components in its own pod's namespace. Apply each component file from the building-block sections below into the application's namespace. The running sidecar loads a new or changed component without a restart, because the HotReload feature is on by default:

```console
$ kubectl apply -n pfm-dapr -f statestore.yaml
```

The component examples point at the hostname `redis`, which on Kubernetes means a Service named `redis` in the same namespace. Run Redis there, or change `redisHost` to the address of the Redis you have. [The Databases manual](/docs/databases/) covers running a database.

The building-block sections below send `curl` requests to the sidecar's HTTP API at `localhost:3500`. On Kubernetes, the sidecar listens only on the pod's loopback address. Forward that port to your workstation, and leave the command running in its own terminal:

```console
$ kubectl port-forward -n pfm-dapr deploy/order-service 3500:3500
```

### On Kubernetes With Manifests

The Dapr project does not publish a plain manifest set for the control plane. The official install paths are the Helm chart above and the CLI command `dapr init -k`, which installs the same chart. A hand-written manifest set would copy the chart's RBAC rules and certificate setup and drift from it on every upgrade. Use Helm.

### With Docker Compose

This self-hosted lab runs no control plane services. Each application gets its own `daprd` container, and Compose wires the two together. The official self-hosted-with-Docker guide uses this layout.

The sidecar and your application must reach each other on `localhost`. Two Compose services normally have separate network namespaces, so `localhost` in one is not `localhost` in the other. To share one, set `network_mode: "service:<app-service>"` on the sidecar. The sidecar then has no network of its own, so you publish the sidecar's port on the application service. Mount the directory that holds your `Component` files into the sidecar so it can load them.

This lab leaves out the placement and scheduler services. State and pub/sub do not need them. Add them as separate services on the `daprio/placement` and `daprio/scheduler` images only when you use actors or workflows, which this manual does not cover.

Save the component files from [Store and Retrieve State](#store-and-retrieve-state) and [Publish and Subscribe to Events](#publish-and-subscribe-to-events) in `./components/`. Then save this as `compose.yaml`:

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
    # The sidecar shares this service's network namespace,
    # so the sidecar's HTTP port is published here.
    ports:
      - "127.0.0.1:3500:3500"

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

The sidecar joins the application container's network namespace, so that namespace must exist first. `depends_on` makes Compose start `order-service` before `order-service-dapr`. Start the stack:

```console
$ docker compose up -d
```

Check that all three containers are running:

```console
$ docker compose ps
```

Check that the sidecar answers. The `daprd` image has no shell and no `wget` or `curl`, so run the check from your workstation through the published port. A healthy sidecar returns HTTP status 204:

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3500/v1.0/healthz
```

If Redis is not reachable, the sidecar cannot initialize its components, logs a fatal error and exits, and Compose restarts it. Read its log to see which component failed and why:

```console
$ docker compose logs order-service-dapr
```

The log also shows the warning `mTLS is disabled`. That is expected in this lab, because no Sentry service runs. [Call Another Service](#call-another-service-service-invocation) explains what that means.

When you finish, remove the lab. This command deletes the containers and the `redis-data` volume with every key stored in it:

```console
$ docker compose down -v
```

A lab cluster or a single Compose host is a starting point, not a production design. Before you rely on either, add application replicas and turn on the HA control plane (`global.ha.enabled: true` on Kubernetes). Move state store and pub/sub credentials out of plain component files, as [Read Secrets Without Vendor Code](#read-secrets-without-vendor-code) shows. Plan the renewal of the Sentry root certificate before it expires one year after install, as [Keep the Control Plane Healthy](#keep-the-control-plane-healthy) shows.

## Call Another Service (Service Invocation)

With a sidecar running, the first building block to use is service invocation: one application calls another by app ID, through both sidecars, and neither knows the other's address. This is the order and inventory example from [Purpose and Scope](#purpose-and-scope).

Your code calls its own sidecar, never the other application, at this URL:

```text
http://localhost:<dapr-http-port>/v1.0/invoke/<app-id>/method/<method-name>
```

`<dapr-http-port>` is 3500 by default. `<app-id>` is the target's app ID (its `dapr.io/app-id` annotation, or the `-app-id` flag in self-hosted mode). `<method-name>` is the path the target application serves. For example, if the inventory service serves `POST /reserve`, the order service calls `http://localhost:3500/v1.0/invoke/inventory-service/method/reserve`.

The sidecar turns an app ID into an address with a **name resolution component**. Kubernetes mode uses the cluster's DNS. Self-hosted mode uses mDNS (multicast DNS, where machines on one local network answer name queries for each other) by default. SQLite suits a single self-hosted machine, and HashiCorp Consul suits several self-hosted machines on a network. Whichever one finds the address, sidecars always talk to each other over gRPC, even when your application talks HTTP to its own sidecar.

That sidecar-to-sidecar call uses mTLS. Each sidecar holds a short-lived certificate from Sentry and accepts calls only from sidecars whose certificate it can verify. On Kubernetes, Sentry is part of the control plane and mTLS is on by default (`global.mtls.enabled: true` in the chart). In self-hosted mode, mTLS is off unless you run Sentry yourself and start `daprd` with `-enable-mtls`. A sidecar without mTLS logs `mTLS is disabled` and skips certificate checks. That is acceptable on a lab machine and wrong for traffic that crosses a network you do not control.

When a call fails with a transient error, such as a refused connection, the sidecar retries it by default: up to 3 times, 1 second apart. To change that for one target, attach a [Resiliency](#apply-resiliency-policies) policy. A retry policy for an app ID replaces the default, and you change it without changing application code.

## Store and Retrieve State

State management gives an application a key-value store behind one API. The `Component` resource decides which database holds the data.

Define a state store component. This one uses Redis at the hostname `redis` on port 6379. Save it as `statestore.yaml`:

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

`spec.type` picks the backend (`state.redis`, `state.postgresql`, `state.azure.cosmosdb`, and others). `spec.metadata` holds that backend's connection settings. Your application never sees `redis:6379`. It names only the component, `statestore`.

Save a value with a `POST` to the store:

```console
$ curl -X POST -H "Content-Type: application/json" -d '[{"key":"order-1","value":{"status":"placed"}}]' http://localhost:3500/v1.0/state/statestore
```

On success the sidecar returns `204 No Content` with no body. Read the value back with a `GET`:

```console
$ curl http://localhost:3500/v1.0/state/statestore/order-1
```

The response is the stored JSON, `{"status":"placed"}`.

Two settings decide what you can rely on when several callers use the same key.

**Consistency** is eventual by default: a write returns before every replica of the store has it, and a read can come from any replica, so a read right after a write can return the old value. Consistency is a hint the component applies, so first check that your component supports the behavior you need. Then request strong consistency on both the write, with `"options":{"consistency":"strong"}`, and the read, with `?consistency=strong` on the `GET` URL. A strong write alone does not stop an eventual read from returning the old value from another replica.

**Concurrency** is last-write-wins by default: without an ETag, every write succeeds and replaces whatever was there. An **ETag** is a version marker the store returns with each value. If you send the ETag back with your write, the store accepts the write only if the value has not changed since you read it. This is first-write-wins. Use it where a lost update matters, such as a stock count that more than one caller decrements.

Read the value with its headers to see the ETag:

```console
$ curl -i http://localhost:3500/v1.0/state/statestore/order-1
```

The response includes a header such as `ETag: 1`. Write with that ETag and first-write-wins:

```console
$ curl -X POST -H "Content-Type: application/json" -d '[{"key":"order-1","value":{"status":"shipped"},"etag":"1","options":{"concurrency":"first-write"}}]' http://localhost:3500/v1.0/state/statestore
```

If the ETag still matches, the sidecar returns `204`. If another caller changed the value first, the sidecar returns `409 Conflict` with the error code `ERR_STATE_SAVE` and the text `possible etag mismatch`. Your code then reads the value again and retries its change.

## Publish and Subscribe to Events

Service invocation and state are one-to-one. Pub/sub is for messages that can have any number of receivers: an application publishes a message to a topic without knowing who listens, and another application subscribes without knowing who published. [The Event-Driven Architecture manual](/docs/event_driven/) owns the ideas underneath: delivery guarantees, idempotent consumers, event contracts and the outbox pattern. Dapr adds one publish and subscribe API that stays the same whichever message broker a pub/sub component points at.

Define a pub/sub component backed by Redis Streams, the Redis feature the `pubsub.redis` component uses. Save it as `pubsub.yaml`:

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

Publish a message with a `POST` that names the component and the topic, here `orders`:

```console
$ curl -X POST -H "Content-Type: application/json" -d '{"orderId":"order-1"}' http://localhost:3500/v1.0/publish/order-pubsub/orders
```

On success the sidecar returns `204 No Content`. Before the message reaches the broker, Dapr wraps the body in a CloudEvents 1.0 envelope: a standard JSON structure that adds an ID, a source, a type and other attributes around your data. [The CloudEvents manual](/docs/cloudevents/) describes the envelope. Subscribers receive the envelope. If a publisher or subscriber cannot handle CloudEvents, set the `rawPayload` metadata option to send or receive the body without the envelope.

A subscriber declares its interest with a `Subscription` resource instead of calling a broker's subscribe API in code. Save it as `subscription.yaml` next to the components:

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

The sidecar sends each message as a `POST` to the `/orders` path on the subscribing application. The application does not poll. `scopes` is optional. When present, only the listed app IDs receive the subscription, so other applications in the namespace do not pick it up by accident.

Delivery is at-least-once: the same message can arrive more than once, for example after a subscriber restarts before it acknowledges a message. Your subscriber still needs the idempotent-consumer handling that the Event-Driven Architecture manual covers. Dapr changes the client code you write, not the delivery contract. If the broker behind a component is Kafka or NATS, use [the Kafka manual](/docs/kafka/) or [the NATS manual](/docs/nats/) to run and operate that broker. This manual covers only Dapr's side.

## Connect External Systems With Bindings

Pub/sub connects your applications to each other. A binding connects one application to an external system, such as a database table, a webhook or a cloud queue, without the application importing that system's client library. An **output binding** lets your code call out to the external system. An **input binding** lets the external system trigger your code.

Call an output binding with a `POST` that names the binding component (here `order-archive`) and an operation that binding type supports. `create` is common, but the supported operations differ by binding type:

```console
$ curl -X POST -H "Content-Type: application/json" -d '{"operation":"create","data":{"orderId":"order-1"}}' http://localhost:3500/v1.0/bindings/order-archive
```

This example needs a binding component named `order-archive`. The [supported bindings reference](https://docs.dapr.io/reference/components-reference/supported-bindings/) lists each binding type, its metadata fields and its operations.

An input binding works the other way. When the sidecar starts, it sends an HTTP `OPTIONS` request to the path named after the binding. Your application answers `2xx` or `405` to receive the binding's events, or `404` to decline. After that, the sidecar sends each incoming event as a `POST` to that path, the same push pattern pub/sub uses. Return `200 OK` to acknowledge an event. Any other response rejects it, and the binding can deliver it again. The `OPTIONS` request times out after 3 seconds by default. Raise that with the `dapr.io/app-binding-options-timeout` annotation if your application starts slowly.

Choose a binding when the data has exactly one destination, such as writing one row or calling one webhook. Choose pub/sub when more than one subscriber might need the message.

## Read Secrets Without Vendor Code

The components above hold a Redis password in plain YAML, which is acceptable only in a lab. The secrets building block gives your code and your components one API for reading a credential from a secret store, such as HashiCorp Vault, a cloud secret manager, or Kubernetes Secrets.

In Kubernetes mode, Dapr provides a secret store named `kubernetes` without a `Component` file. It reads ordinary Kubernetes Secrets. Read a secret named `order-db-credentials` through it:

```console
$ curl http://localhost:3500/v1.0/secrets/kubernetes/order-db-credentials
```

The response is a JSON object with the Secret's keys and values. If you move from Kubernetes Secrets to a cloud secret manager, the store name in the URL changes to the new component's name, and the rest of the call stays the same.

By default, the chart grants Secret reads only to the `default` ServiceAccount in the `default` namespace (the `dapr_rbac.secretReader` values). An application that runs under its own ServiceAccount does not get that grant, even in the `default` namespace, and neither does any account in another namespace such as `pfm-dapr`. Check which ServiceAccount the application uses, then create a Role in its namespace that allows `get` on only the `secrets` it needs, and a RoleBinding to that ServiceAccount. [The Kubernetes Security manual](/docs/kubernetes_security/) covers Roles and RoleBindings.

More often, your code does not call this API at all. Instead, a `Component` reads its own credential from a secret store. Replace the plain `value` with a `secretKeyRef`, and name the store under `auth`. This version of the state store reads its password from the `redis-password` key of a Secret named `redis-secret`:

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
      secretKeyRef:
        name: redis-secret
        key: redis-password
auth:
  secretStore: kubernetes
```

On Kubernetes, `auth.secretStore` defaults to `kubernetes` and you can leave it out.

Limit which applications can use a component with a top-level `scopes` list in the `Component` resource. It works like the `scopes` field on a `Subscription`. Without it, every application in the namespace can use the component:

```yaml
scopes:
  - order-service
  - inventory-service
```

[The Secrets manual](/docs/secrets/) covers keeping credentials out of Git and rotating them. Dapr's secret store is one way an application reads what those practices produce.

## Apply Resiliency Policies

Every building block above can fail when a network or backend has a problem. A `Resiliency` resource adds retries, timeouts and circuit breakers to service invocation, state stores, pub/sub components and bindings. The policy lives outside application code and outside the `Component` resource, so you change retry behavior without redeploying the application.

This example gives calls to the `inventory-service` app a 5-second timeout, three retries one second apart, and a circuit breaker:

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

The file has two parts. `spec.policies` defines named policies. `spec.targets` attaches them to something.

The three policy types work like this:

- **Timeouts.** A named duration. A call that takes longer fails.
- **Retries.** `constant` waits a fixed `duration` between attempts. `exponential` waits longer after each failure, up to `maxInterval`. `maxRetries: -1` means unlimited retries, and `-1` is also the default, so always set `maxRetries` explicitly.
- **Circuit breakers.** A circuit breaker stops sending calls to a target that keeps failing, so the target gets time to recover. It opens (blocks calls) when its `trip` expression is true, such as `consecutiveFailures >= 5`. It stays open for `timeout`, then lets up to `maxRequests` test calls through. If they succeed, it closes again. `interval` is how often it clears its failure counts. A breaker's counts live in the sidecar's memory, so a sidecar restart, including a rolling deployment, resets every breaker.

`spec.targets` attaches policies to three kinds of target: `apps` (service invocation, by app ID), `actors`, and `components`. A `components` entry splits into `outbound` (calls from the sidecar to the component, such as saving state or publishing) and `inbound` (delivery from the sidecar to your application, such as a pub/sub message).

Add a top-level `scopes` list, the same field `Component` and `Subscription` use, to apply the resource only to the app IDs you name. Without it, the policy applies to every Dapr application in the namespace. In self-hosted mode, save the file in the resources directory with your components.

## Keep the Control Plane Healthy

Once applications run on Dapr, operating it on Kubernetes means three recurring jobs: upgrading, renewing the root certificate before it expires, and knowing what keeps working when the control plane is unreachable. The certificate is the one that causes outages, because it expires one year after install unless you act.

**Install the Dapr CLI.** The certificate commands below need the `dapr` command-line tool on your workstation, with a kubeconfig for the cluster. On macOS with Homebrew:

```console
$ brew install dapr/tap/dapr-cli
```

On Linux, the official install script installs a pinned version:

```console
$ wget -q https://raw.githubusercontent.com/dapr/cli/master/install/install.sh -O - | /bin/bash -s 1.19.1
```

**Upgrades.** Since Dapr 1.0, a Helm upgrade reuses the existing mTLS certificates, so upgrading the control plane does not interrupt running sidecars. Upgrade one minor version at a time: the project tests upgrades only to the next minor version and treats larger jumps as best effort. Dapr supports the current minor release and the previous two, with at least 13 weeks between minor releases.

Helm does not upgrade Dapr's Custom Resource Definitions (CRDs), the Kubernetes types such as `Component`, `Subscription` and `Resiliency`. The upgrade guide lists one `kubectl replace` or `kubectl apply` command per CRD file for each release. Run those first. For example, the command for the `Component` CRD at 1.19.3 is:

```console
$ kubectl replace -f https://raw.githubusercontent.com/dapr/dapr/v1.19.3/charts/dapr/crds/components.yaml
```

Then run `helm repo update` to fetch the new chart, and upgrade the release, pinned to the new version:

```console
$ helm upgrade dapr dapr/dapr --version <new-version> --namespace dapr-system --wait
```

Helm does not restart your applications, so their pods keep the old `daprd` image. Restart each Dapr-enabled Deployment to get the new sidecar:

```console
$ kubectl rollout restart deployment/<deployment-name> -n <namespace>
```

**Certificates.** Sentry creates a self-signed root certificate that is valid for one year by default. Starting 30 days before it expires, Sentry logs a warning every hour. Check the control plane status. The CLI also prints a warning when the root certificate is close to expiry:

```console
$ dapr status -k
```

This lab uses the CA that Sentry generates. You do not hold a root private key you can pass to the CLI, so renewal creates a new root. Renew the certificates and restart Sentry and the rest of the control plane:

```console
$ dapr mtls renew-certificate -k --valid-until <days> --restart
```

Then restart every Dapr-enabled Deployment, with the `kubectl rollout restart` command above, so each sidecar loads the new trust bundle. Until both ends of a call have restarted, mTLS calls between them can fail, so plan the rollout as a trust transition. If you supplied your own root and kept its private key, pass it with `--private-key` instead of `--restart`: the CLI signs the new certificates with the same root, so Sentry reads them without a restart. That key must be an ECDSA key in SEC 1 PEM format (`-----BEGIN EC PRIVATE KEY-----`). For other CA setups, follow the custom certificate procedure in the Dapr mTLS docs. [Service Invocation Fails With Certificate Errors](#service-invocation-fails-with-certificate-errors) covers what happens when nobody acts.

**Running disconnected.** A running sidecar keeps the components and configuration it already loaded, so calls it already makes keep working while the control plane is unreachable. Three things stop working:

- The sidecar cannot load a new or changed `Component`, `Subscription` or `Resiliency` resource.
- New pods do not get a sidecar, because the injector runs only when the Kubernetes API server creates a pod.
- Each sidecar's own certificate is valid for 24 hours by default (`workloadCertTTL` in the `daprsystem` Configuration resource) and is renewed from Sentry. mTLS calls fail if Sentry stays unreachable longer than that.

Test this on a lab cluster before you rely on it: block the control plane, repeat a call you already proved works, and then apply a new component and confirm that it loads only after the control plane returns.

## Failure Modes and Fixes

Each entry starts from what you see, lists the likely causes in order, gives the command that tells them apart, and gives the fix.

### Sidecar Never Injects

Symptom: the pod runs with only your application's container and no `daprd`. Likely causes, in order:

1. The annotations are on the Deployment's own `metadata` instead of the pod template's metadata, or `dapr.io/enabled` is not the quoted string `"true"`.
2. The pod was created before Dapr was installed. The injector acts only when a pod is created.
3. The sidecar injector is not running.
4. The Kubernetes API server cannot reach the injector's webhook on port 4000, which happens on clusters with a firewall between the control plane nodes and the worker nodes.

Check the annotations on the pod itself:

```console
$ kubectl get pod -n <namespace> -l app=<app-label> -o jsonpath='{.items[0].metadata.annotations}'
```

Check that the injector is up:

```console
$ kubectl get deployment dapr-sidecar-injector -n dapr-system
```

Read the injector's log for webhook errors:

```console
$ kubectl logs -n dapr-system -l app=dapr-sidecar-injector --tail=50
```

Fix: move the annotations to `spec.template.metadata.annotations`, then restart the Deployment so new pods are created. If Dapr was installed after the application, restart the Deployment. If the API server cannot reach the webhook, allow traffic to the injector on port 4000 (and to the conversion webhook on port 19443).

### The `daprd` Container Keeps Restarting

Symptom: the pod shows `CrashLoopBackOff` or a rising restart count on the `daprd` container, or in Compose the sidecar container exits and restarts. Likely causes, in order:

1. A component cannot initialize because its backend is unreachable: wrong host, a firewall, or the backend is not running yet. The sidecar logs a fatal error and exits.
2. The credentials in the component are wrong.
3. A component is slow to initialize, and the sidecar fails its liveness probe before it finishes.

Read the log of the sidecar instance that crashed. `--previous` shows the run before the restart:

```console
$ kubectl logs -n <namespace> <pod> -c daprd --previous --tail=50
```

Look for `INIT_COMPONENT_FAILURE`. The line names the component and the connection error, such as a hostname that does not resolve. To see liveness probe failures, check the pod's events:

```console
$ kubectl describe pod -n <namespace> <pod>
```

Fix the host, port or credential that the error names. Confirm the backend is reachable from inside the cluster or the Compose network, not only from your workstation. In Compose, read the same error with `docker compose logs order-service-dapr`. If the backend is healthy but slow to start, raise the `dapr.io/sidecar-liveness-probe-delay-seconds` annotation so Kubernetes waits longer before it restarts the sidecar. To find the slow step, set `dapr.io/log-level: "debug"`, then return the log level to `info`.

### A Call Says the Component Is Not Found

Symptom: calls to `/v1.0/state/<store>`, `/v1.0/publish/<pubsub>/<topic>` or `/v1.0/bindings/<name>` fail with an error code such as `ERR_STATE_STORE_NOT_FOUND` or `ERR_PUBSUB_NOT_FOUND`, while the sidecar itself runs. Likely causes, in order:

1. The component name in the URL does not match `metadata.name` in the `Component` resource.
2. On Kubernetes, the component is in a different namespace from the application.
3. The component's `scopes` list does not include this app ID.
4. In self-hosted mode, the file is not in the directory passed to `-resources-path`, or it has a YAML error.

Ask the sidecar which components it loaded, through its metadata API:

```console
$ curl -s http://localhost:3500/v1.0/metadata | jq '.components'
```

Fix the name, apply the component in the application's namespace, or add the app ID to `scopes`. If the component still does not appear, the HotReload feature may be turned off; restart the Deployment so the sidecar loads it.

### Service Invocation Fails or Reaches the Wrong App

Symptom: a call to `/v1.0/invoke/<app-id>/method/<name>` fails, or returns a response that the target application's code would not produce. Likely causes, in order:

1. The app ID in the URL does not match the target's `dapr.io/app-id` annotation. A typo does not reach the right application.
2. Two applications use the same app ID, and the call reached the wrong one.
3. The target's sidecar has not finished starting.
4. In self-hosted mode on one machine, software on the machine blocks the UDP traffic that mDNS needs.

List the app IDs in the namespace:

```console
$ kubectl get pods -n <namespace> -o jsonpath='{range .items[*]}{.metadata.annotations.dapr\.io/app-id}{"\n"}{end}'
```

Fix the app ID in the caller, or rename one of two colliding app IDs. App IDs must be unique within a namespace.

### Pub/Sub Messages Are Published but Never Arrive

Symptom: publishing returns `204`, but the subscriber receives nothing. Likely causes, in order:

1. The `Subscription` resource's `topic` or `pubsubname` does not match what the publisher used.
2. The subscriber's route (`spec.routes.default`) does not exist in the application, or returns an error status.
3. The subscription's `scopes` list does not include the subscriber's app ID.
4. The `dapr.io/app-port` annotation is missing or wrong, so the sidecar cannot reach the application.

Ask the subscriber's sidecar which subscriptions it loaded. Run this against the subscriber, not the publisher:

```console
$ curl -s http://localhost:3500/v1.0/metadata | jq '.subscriptions'
```

Each entry shows `pubsubname`, `topic` and `rules`, which holds the route `path`. The same response has an `appConnectionProperties` field that shows the port the sidecar uses to reach the application. Fix the topic, component name, route, scope or port so they match what you publish and who should receive it.

### Secret Reads Fail With a Permission Error

Symptom: `/v1.0/secrets/kubernetes/<name>` fails, or a component with a `secretKeyRef` fails to initialize, and the error mentions that access to the Secret is forbidden. Likely causes, in order: the application's ServiceAccount has no Role and RoleBinding that allow reading Secrets (the chart's default grant covers only the `default` ServiceAccount in the `default` namespace, so this applies in every namespace), or the Secret does not exist in the application's namespace.

Check whether the application's service account can read Secrets:

```console
$ kubectl auth can-i get secrets -n <namespace> --as system:serviceaccount:<namespace>:<service-account>
```

If the answer is `no`, add a Role that allows `get` on `secrets` and bind it to that service account. If the answer is `yes`, check the Secret's name and namespace.

### Service Invocation Fails With Certificate Errors

Symptom: calls between applications that worked for months start failing with TLS or certificate errors, usually about one year after install. Cause: the Sentry root certificate expired, or it was renewed but the control plane or the applications were not restarted. Check the control plane status and the certificate warning:

```console
$ dapr status -k
```

Renew the certificates with `dapr mtls renew-certificate -k`, as [Keep the Control Plane Healthy](#keep-the-control-plane-healthy) shows. Then restart every Dapr-enabled Deployment. Running pods do not reload a renewed certificate on their own.

## Choosing Dapr

Calling a broker's or a cloud provider's client library directly gives you every feature that library has. The cost is that every application links that vendor's code, and a move to different infrastructure changes code everywhere it appears. Dapr gives up some feature depth for one API that stays the same when the backend changes, although a backend move still means checking component features and migrating data. That trade is worth it when you expect to run on more than one kind of infrastructure, or when a platform team must be able to change a backend without every application team changing code.

Dapr's service invocation overlaps with a service mesh, which also provides mTLS and retries between services. The difference is how traffic reaches them. A mesh intercepts traffic that your application already sends to ordinary addresses. Dapr's sidecar is an API your application calls on purpose. The two can run together: a mesh for all traffic, including applications that do not use Dapr, and Dapr for state, pub/sub, bindings and secrets. [The Istio manual](/docs/istio/) and [the Linkerd manual](/docs/linkerd/) cover service meshes.

## Quick Reference

| Command | Purpose |
| --- | --- |
| `helm repo add dapr https://dapr.github.io/helm-charts/` | Add the official chart repository |
| `helm upgrade --install dapr dapr/dapr --version <version> -n dapr-system --create-namespace -f values.yaml --wait` | Install or upgrade the control plane |
| `kubectl get deployments,statefulsets -n dapr-system` | List the five control plane workloads |
| `kubectl get pod -n <namespace> -l app=<label> -o jsonpath='{.items[0].spec.containers[*].name}'` | Confirm the sidecar was injected |
| `kubectl apply -n <namespace> -f <component>.yaml` | Load a component into the application's namespace |
| `kubectl port-forward -n <namespace> deploy/<deployment> 3500:3500` | Reach a sidecar's HTTP API from your workstation |
| `kubectl rollout restart deployment/<deployment> -n <namespace>` | Give pods a new sidecar after an upgrade or certificate renewal |
| `docker compose up -d` | Start the self-hosted application and sidecar containers |
| `dapr status -k` | Control plane health and root certificate warning |
| `dapr mtls renew-certificate -k --valid-until <days> --restart` | Renew certificates with a new root (Dapr-generated CA) |
| `dapr mtls renew-certificate -k --private-key <key-file> --valid-until <days>` | Renew certificates with a root key you kept |
| `curl -s -o /dev/null -w '%{http_code}\n' http://localhost:3500/v1.0/healthz` | Sidecar health (prints 204 when healthy) |
| `curl -s http://localhost:3500/v1.0/metadata` | Components and subscriptions the sidecar loaded |
| `curl -X POST ... http://localhost:3500/v1.0/state/<store>` | Save state |
| `curl http://localhost:3500/v1.0/state/<store>/<key>` | Read state |
| `curl -X POST ... http://localhost:3500/v1.0/publish/<pubsub>/<topic>` | Publish a message |
| `curl -X POST ... http://localhost:3500/v1.0/bindings/<binding>` | Call an output binding |
| `curl http://localhost:3500/v1.0/secrets/<store>/<name>` | Read a secret |

| Annotation | Default | Meaning |
| --- | --- | --- |
| `dapr.io/enabled` | unset (no sidecar) | `"true"` injects the sidecar into this pod |
| `dapr.io/app-id` | pod name | Name other apps use to call this one; set it, because Deployment pod names change |
| `dapr.io/app-port` | unset | Port the sidecar uses to reach your app |
| `dapr.io/app-protocol` | `http` | Protocol the sidecar uses to call your app |
| `dapr.io/log-level` | `info` | Sidecar log level |
| `dapr.io/enable-app-health-check` | `false` | Turns on app health checks |
| `dapr.io/app-binding-options-timeout` | `3s` | Wait for the app's answer to the input binding `OPTIONS` request |

| Setting | Default | Meaning |
| --- | --- | --- |
| `global.ha.enabled` (Helm) | `false` | Three replicas of the operator, Sentry, injector and placement services; the scheduler runs three replicas either way |
| `global.mtls.enabled` (Helm) | `true` | Mutual TLS between sidecars |
| Sidecar HTTP port | 3500 | Where your code calls the Dapr API |
| Sentry root certificate validity | 1 year | Self-signed unless you bring your own CA |
| Sidecar certificate validity (`workloadCertTTL`) | 24 hours | Renewed from Sentry |
| State consistency | eventual | Request `strong` on the write and the read, if the component supports it |
| State concurrency without an ETag | last-write-wins | Send the ETag for first-write-wins |
| Built-in service invocation retries | 3, 1 second apart | On transient errors; a Resiliency retry policy replaces it |
| Retry `maxRetries` in a Resiliency policy | `-1` (unlimited) | Always set it |
| Pub/sub delivery guarantee | at-least-once | Consumers must be idempotent |

## Sources

- [Dapr releases](https://github.com/dapr/dapr/releases) and [Dapr CLI releases](https://github.com/dapr/cli/releases): runtime and CLI versions and release dates.
- [`dapr/dapr` Helm chart on Artifact Hub](https://artifacthub.io/packages/helm/dapr/dapr) and the [chart repository](https://dapr.github.io/helm-charts/): chart version, values and install commands.
- [Dapr on the CNCF site](https://www.cncf.io/projects/dapr/): the project's Graduated maturity level.
- [Concepts overview](https://docs.dapr.io/concepts/overview/) and [building blocks concept](https://docs.dapr.io/concepts/building-blocks-concept/): the sidecar, building blocks and component model.
- [Kubernetes annotations reference](https://docs.dapr.io/reference/arguments-annotations-overview/): the `dapr.io/*` annotations and their defaults.
- [Deploy Dapr on a Kubernetes cluster](https://docs.dapr.io/operations/hosting/kubernetes/kubernetes-deploy/) and [upgrade Dapr on Kubernetes](https://docs.dapr.io/operations/hosting/kubernetes/kubernetes-upgrade/): Helm install, HA, CRD upgrade commands and application restarts.
- [Install the Dapr CLI](https://docs.dapr.io/getting-started/install-dapr-cli/): CLI install commands.
- [Self-hosted with Docker](https://docs.dapr.io/operations/hosting/self-hosted/self-hosted-with-docker): the sidecar-per-application Compose pattern.
- [Service invocation overview](https://docs.dapr.io/developing-applications/building-blocks/service-invocation/service-invocation-overview/): the invoke URL, name resolution and mTLS.
- [State management overview](https://docs.dapr.io/developing-applications/building-blocks/state-management/state-management-overview/): consistency, concurrency, ETags and the state API.
- [Pub/sub API reference](https://docs.dapr.io/reference/api/pubsub_api/), [subscription methods](https://docs.dapr.io/developing-applications/building-blocks/pubsub/subscription-methods/) and [Redis Streams component](https://docs.dapr.io/reference/components-reference/supported-pubsub/setup-redis-pubsub/): the publish API, `rawPayload`, the `Subscription` resource and the Redis pub/sub component.
- [Bindings API reference](https://docs.dapr.io/reference/api/bindings_api/), [input binding triggers](https://docs.dapr.io/developing-applications/building-blocks/bindings/howto-triggers/) and [supported bindings](https://docs.dapr.io/reference/components-reference/supported-bindings/): output binding calls, the `OPTIONS` handshake and its timeout, and each binding type's operations.
- [Override default retries](https://docs.dapr.io/operations/resiliency/policies/retries/override-default-retries/): the built-in service invocation retries.
- [Secrets overview](https://docs.dapr.io/developing-applications/building-blocks/secrets/secrets-overview/), [referencing secrets in components](https://docs.dapr.io/operations/components/component-secrets/) and [component scopes](https://docs.dapr.io/operations/components/component-scopes/): the secrets API, `secretKeyRef`, the default `kubernetes` store and `scopes`.
- [Resiliency overview](https://docs.dapr.io/operations/resiliency/resiliency-overview/), [retries](https://docs.dapr.io/operations/resiliency/policies/retries/retries-overview/) and [circuit breakers](https://docs.dapr.io/operations/resiliency/policies/circuit-breakers/): policies, targets and their defaults.
- [Metadata API reference](https://docs.dapr.io/reference/api/metadata_api/): the components, subscriptions and app connection fields the sidecar reports.
- [Updating components](https://docs.dapr.io/operations/components/component-updates/): hot reloading of new and changed components, on by default.
- [Mutual TLS](https://docs.dapr.io/operations/security/mtls/): root and workload certificate validity, expiry warnings, renewal and the `--private-key` format, and Sentry in self-hosted mode.
- [State API reference](https://docs.dapr.io/reference/api/state_api/): read and write consistency options.
- [Supported state stores](https://docs.dapr.io/reference/components-reference/supported-state-stores/): which state components support transactions, ETags, TTL and actors.
- [Scheduler chart template](https://github.com/dapr/dapr/blob/v1.19.3/charts/dapr/charts/dapr_scheduler/templates/dapr_scheduler_statefulset.yaml) and [values](https://github.com/dapr/dapr/blob/v1.19.3/charts/dapr/charts/dapr_scheduler/values.yaml): three scheduler replicas and the 16 GiB default volume claim in chart 1.19.3.
- [Secret reader RoleBinding](https://github.com/dapr/dapr/blob/v1.19.3/charts/dapr/charts/dapr_rbac/templates/secret-reader.yaml): the default Secret grant to the `default` ServiceAccount.
- [Common issues](https://docs.dapr.io/operations/troubleshooting/common_issues/): injection failures, webhook ports, sidecar crash loops and the liveness probe delay.
- [Support and release policy](https://docs.dapr.io/operations/support/support-release-policy/): the supported versions, release cadence and upgrade paths.

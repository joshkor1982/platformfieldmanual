---
title: "Pepr Field Manual"
description: "Scaffold, build, and deploy Pepr modules that mutate, validate, and reconcile Kubernetes resources in TypeScript, choose their failure policy deliberately, and debug the webhook when admission misbehaves."
sidebar:
  label: "Pepr"
  order: 51
---

Download the [Pepr PDF](/field-manuals/pepr.pdf) for offline use, the [EPUB](/field-manuals/epub/pepr.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#pepr-field-manual).

## About This Manual

This manual covers Pepr, the open source TypeScript framework maintained by Defense Unicorns for writing Kubernetes admission webhooks and operators: scaffolding a module, choosing its failure policy and timeout, building and deploying it, writing mutate, validate, watch, and reconcile actions, developing against a lab cluster, and operating, upgrading, and debugging modules in production. It explains how the runtime works rather than walking its source code, and it leaves out writing WebAssembly helpers and publishing capabilities as npm libraries. Read [the Kubernetes manual](/docs/kubernetes/) and [the Kubernetes Security manual](/docs/kubernetes_security/) first; the second explains the admission chain Pepr plugs into. You need Node.js, npm, Docker, k3d, and `kubectl`; you do not need to be a TypeScript expert.

Every command, flag, and default was checked on 2026-12-12 against the official documentation at [docs.pepr.dev](https://docs.pepr.dev/), the v2.0.9 repository tag, the npm registry, and a module scaffolded, built, and rendered with Pepr 2.0.9. The manual was written against **Pepr 2.0.9** (released 2026-12-03), which ships the controller image `ghcr.io/defenseunicorns/pepr/controller:v2.0.9` and declares **Node.js 22.19.0 or newer** in its npm package metadata. Pepr is licensed Apache-2.0. It is not a CNCF project: it does not appear on the CNCF landscape. The `$` is the shell prompt; do not type it.

## What It Is

Kubernetes lets you intercept every create, update, and delete before the API server stores it. You register an **admission webhook**: an HTTPS service the API server calls on each matching write. The webhook can return a patch that changes the object (**mutation**) or an allow or deny verdict (**validation**). This is where sidecars get injected, labels get stamped on every workload, and a platform refuses a configuration that would break it.

Writing that webhook by hand is mostly harness. You stand up a TLS server with a certificate the API server trusts, write the `MutatingWebhookConfiguration` and `ValidatingWebhookConfiguration` that say which resources to send you, parse the `AdmissionReview` request, compute a JSON patch, and write the RBAC, Deployment, and Service to run it all. None of that is your policy.

Pepr generates the harness. You write a TypeScript sentence such as `When(a.ConfigMap).IsCreatedOrUpdated().Validate(...)`, and `pepr build` produces the webhook configurations, certificates, RBAC, Deployments, and Service, packaged as plain manifests, a Helm chart, and a Zarf package. The same module can also watch objects after they are stored and reconcile other resources in response, so Pepr is an operator framework as well as a policy engine. The UDS Core platform's Policy Engine and UDS Operator are both Pepr modules, so [the UDS manual](/docs/uds/) shows a large deployment of exactly what this manual teaches.

### Two Paths Through the Cluster

Pepr plugs into two points on an object's life, and almost every operational question comes back to which one you are on.

- **The admission path.** `Mutate` and `Validate` actions run synchronously inside the API server's write request, before the object is stored in etcd. They are fast and in the critical path: if the webhook is slow or down, every matching write waits on it, and its failure policy decides what happens next.
- **The watch path.** `Watch`, `Reconcile`, and `Finalize` actions run in a separate watcher process that subscribes to the cluster's event stream and reacts after objects are stored. They are off the critical path and eventually consistent: a stalled watcher does not block writes, it stops reacting.

Both roles run from one container image. A deployed module becomes an admission Deployment (two replicas by default) and, only if it has watch-path actions, a separate watcher Deployment with one active instance, both in the `pepr-system` namespace. An environment variable set at build time, `PEPR_WATCH_MODE`, tells each pod which role it plays.

### Modules, Capabilities, Bindings, and Actions

Four nouns carry the programming model:

- **Module**: the deployable unit, a project created by `pepr init`. Its `pepr.ts` entry point constructs a `PeprModule` with a list of capabilities, and its `package.json` holds the module configuration under the `pepr` key.
- **Capability**: a named group of related actions, such as "the labeling rules" or "the database operator". A capability can scope all of its actions to a list of namespaces and owns a small key-value **Store** shared across replicas.
- **Binding**: one rule, written as a chain that starts with `When(...)`: which kind to match, on which operation, with which filters.
- **Action**: the callback a binding runs: `Mutate`, `Validate`, `Watch`, `Reconcile`, or `Finalize`.

A module loads capabilities, a capability holds bindings, and a binding carries an action and the filters that decide when it fires. The webhook rules are generated from the bindings, so the code and the registration cannot drift apart: add `When(a.Secret).IsCreated().Validate(...)` and the next build adds a rule for `secrets` on `CREATE` to the validating webhook.

## Deploy Pepr

You do not install Pepr into a cluster on its own; you deploy **modules** built with it. The path is: scaffold a module with `npx pepr init`, write its actions, run `npx pepr build`, then apply one of the three artifacts the build emits: plain manifests, a Helm chart, or a Zarf package. Pepr runs only on Kubernetes, because a module is an admission webhook and a controller that the API server calls; Docker Compose does not apply.

### Scaffold a Module

Pepr runs through `npx`, so there is nothing to install globally beyond Node.js and npm. Pepr 2.0.9 declares Node.js 22.19.0 or newer; use an even-numbered (long-term support) Node release and npm 10.1 or newer.

Check the Node version:

```console
$ node --version
```

Run `npx pepr init` with no flags to answer four prompts (name, description, a unique identifier, and the error behavior), or pass them as flags. This creates a module named `owner-policy` that rejects writes when its actions fail, and skips the editor launch and `git init`:

```console
$ npx pepr@2.0.9 init --name owner-policy --description "Require owner labels" --uuid owner-policy --error-behavior reject --skip-post-init --yes
```

The `--uuid` is the module's identity in the cluster, up to 36 characters; resource names derive from it, such as the Deployment `pepr-owner-policy`. Because `--skip-post-init` also skips `npm install`, install the dependencies yourself:

```console
$ cd owner-policy && npm install
```

The scaffold contains `pepr.ts`, a sample `capabilities/hello-pepr.ts`, and a `package.json` whose `pepr` block configures the module:

```json
"pepr": {
  "uuid": "owner-policy",
  "onError": "reject",
  "webhookTimeout": 10,
  "customLabels": { "namespace": { "pepr.dev": "" } },
  "alwaysIgnore": { "namespaces": [] },
  "includedFiles": [],
  "env": {}
}
```

Add `"rbacMode": "scoped"` to that block now; [Secure a Module](#secure-a-module) explains why. The sample capability is a tour of the API and is built for the cluster-admin default, so remove it from `pepr.ts` before you ship anything.

### Choose the Failure Policy and Webhook Timeout

Two settings in the `pepr` block decide what the cluster does when your webhook cannot answer, and they are the most consequential choice you make.

Every admission webhook has a **failure policy**: what the API server does when the call fails because the pod is down, the TLS handshake fails, the request is rejected, or the timeout expires. `Fail` rejects the write, so a broken webhook blocks the operations it covers (**fail closed**). `Ignore` admits the write without your mutations or validations, so a broken webhook silently stops enforcing (**fail open**). Pepr derives the failure policy from `onError`:

| `onError` | Webhook `failurePolicy` | When an action throws |
|---|---|---|
| `reject` | `Fail` | A throwing mutation rejects the request; a throwing validation denies it |
| `audit` | `Ignore` | The object is admitted unmutated, with an audit annotation and a log entry recording the failure |
| `ignore` | `Ignore` | The object is admitted unmutated, with only a log entry |

A validation that throws is turned into a denial under every setting. The difference is the outer layer: with `audit` or `ignore`, a webhook that is down, slow, or unreachable admits every write it covers, and nothing in the cluster records that enforcement was skipped. **Use `reject` for any security control.** Use `ignore` or `audit` only for convenience mutations, such as stamping a label, where an occasional miss is acceptable and blocking writes is not.

`webhookTimeout` is how many seconds the API server waits for the webhook, from 1 to 30; `pepr init` writes 10. With `reject`, a slow action makes every matching write wait up to that long and then fail, so keep admission actions fast and move slow work (external API calls, large lookups) to the watch path. Raise the timeout only with evidence. You can override it at build time with `npx pepr build --timeout <seconds>`, and both settings appear in the Helm chart's values as `admission.failurePolicy` and `admission.webhookTimeout`.

One more consequence of the generated configuration matters here: the webhook's namespace selector excludes only `kube-system`, `pepr-system`, and namespaces you list under `alwaysIgnore`. A capability's `namespaces` list is enforced inside Pepr after the API server has already called it. So a fail-closed module whose capability only cares about one namespace still blocks matching writes in **every** other namespace while its webhook is down. List namespaces your module never needs under `alwaysIgnore` to keep the blast radius small.

### Build the Module

Building type-checks the TypeScript, bundles it with esbuild into one minified JavaScript file, and generates the deployment assets. Build with least-privilege RBAC:

```console
$ npx pepr build --rbac-mode scoped
```

For the `owner-policy` module, `dist/` then holds:

| Output | What it is |
|---|---|
| `pepr-module-owner-policy.yaml` | Every Kubernetes object in one file: the `pepr-system` Namespace, ServiceAccount, ClusterRole and binding, the Store's Role and binding, three Secrets (TLS, the webhook path token, the bundled module code), the admission Deployment and Service, the watcher Deployment when needed, and the webhook configurations |
| `owner-policy-chart/` | The same objects as a Helm chart with a `values.yaml` |
| `zarf.yaml` | A Zarf package definition that carries the manifest and the controller image |
| `pepr-owner-policy.js` | The bundled module code |

Read the generated webhook configuration before you deploy it. Check that the rules, failure policy, and timeout are what you intended:

```console
$ grep -A12 'kind: ValidatingWebhookConfiguration' dist/pepr-module-owner-policy.yaml
```

Useful build flags: `-o` sets the output directory, `-z chart` makes the Zarf package wrap the Helm chart instead of the manifest, `-i <image>` points the Deployments at a mirrored controller image, and `-P <secret>` adds an image pull secret.

### On Kubernetes With Manifests

Apply the generated manifest when you deliver with plain YAML or GitOps. This is the declarative path the project recommends for production, because the file you review is the file you apply. Confirm your context first:

```console
$ kubectl config current-context
```

Apply the module. It registers webhooks that the API server starts calling immediately, so point it at a lab cluster first:

```console
$ kubectl apply -f dist/pepr-module-owner-policy.yaml
```

Wait for the admission controller:

```console
$ kubectl -n pepr-system rollout status deployment/pepr-owner-policy
```

Confirm the two admission replicas are ready:

```console
$ kubectl get pods -n pepr-system -l pepr.dev/controller=admission
```

Each build mints a new self-signed CA and serving certificate and a new webhook path token, so always apply the manifest as a whole; never mix files from two builds.

### On Kubernetes With Helm

Choose the Helm chart when you deliver with Helm or want to change runtime settings without rebuilding. There is no published Pepr chart on Artifact Hub or in a chart repository, because the chart is generated per module: `pepr build` writes it to `dist/<uuid>-chart`, with your module's code, certificates, and webhook rules baked in. Version and store it with the module's source. The `helm repo add` and `--version` steps of a published chart therefore do not apply.

Save a `values.yaml` with the settings you change:

```yaml
# values.yaml for the generated module chart
admission:
  failurePolicy: Fail        # fail closed: reject writes when the webhook cannot answer
  webhookTimeout: 10         # seconds the API server waits, 1 to 30
  antiAffinity: true         # spread the admission replicas across nodes
  resources:
    requests:
      cpu: 200m
      memory: 256Mi
    limits:
      cpu: 500m
      memory: 512Mi
```

Render it first and read the output:

```console
$ helm template owner-policy ./dist/owner-policy-chart -f values.yaml
```

Install it. The chart creates the `pepr-system` namespace itself, so do not pass `--create-namespace -n pepr-system`; leave the release in your current namespace, as the project's own CI does:

```console
$ helm install owner-policy ./dist/owner-policy-chart -f values.yaml
```

Confirm the release and the pods:

```console
$ helm status owner-policy
```

Set `admission.antiAffinity: true` for fail-closed modules on clusters with more than one node, so a single node failure cannot take out both replicas. Leave it `false` on single-node and edge clusters, where it would leave the second replica unschedulable. The chart also exposes `admission.serviceMonitor.enabled` and the matching `watcher.*` values; [the Helm manual](/docs/helm/) covers values files.

### With `pepr deploy`

`npx pepr deploy` builds the module and applies it to the cluster in your kubeconfig in one step, then waits for the `pepr-system` Deployments. The project documents it for CI and development, not production. It rebuilds from `package.json` with default build options, so build flags such as `--rbac-mode` do not carry over; that is another reason to keep `rbacMode` in `package.json`. Deploy to a lab cluster:

```console
$ npx pepr deploy --yes
```

### With Zarf for Disconnected Clusters

For a disconnected cluster, package the build output with Zarf. The generated `zarf.yaml` lists the controller image and the manifest (or chart, with `-z chart`), so the package carries everything the module needs. Create the package from the build directory:

```console
$ uds zarf package create dist --confirm
```

Use the standalone `zarf` CLI instead of `uds zarf` if you have it. Deploy the resulting package with Zarf or include it in a UDS bundle; [the Zarf manual](/docs/zarf/) and [the UDS manual](/docs/uds/) cover both.

The lab module is a starting point. For production, keep `onError: reject` and `rbacMode: scoped` for any security control, run the admission replicas on separate nodes, monitor the serving certificate's expiry, mirror the controller image into your own registry, and verify enforcement independently, as [Operate Pepr](#operate-pepr) describes.

## Write Actions

With a module deployed, the work is in its capabilities. Every action starts from `When`, which you take from a capability.

### Pick a Kind, an Event, and Filters

`When` names the kind. `a` is Pepr's catalog of built-in kinds (`a.Pod`, `a.ConfigMap`, `a.Deployment`); for a custom resource, pass a model class and its group, version, and kind. Then pick an event: `IsCreated()`, `IsUpdated()`, `IsCreatedOrUpdated()`, or `IsDeleted()`. Then narrow with filters, each of which is a logical AND:

- `.InNamespace("ns")` and `.InNamespaceRegex(/-prod$/)`
- `.WithName("name")` and `.WithNameRegex(/^web-/)`
- `.WithLabel("key", "value")` (repeatable; the value is optional) and `.WithAnnotation("key", "value")`
- `.WithDeletionTimestamp()`
- `.Alias("name")` to tag the action's log lines

A `Pod` binding also covers `pods/ephemeralcontainers`, so a pod policy applies to debug containers added with `kubectl debug`.

### Mutate, Then Validate

This capability gives every ConfigMap in `pepr-demo` an `owner` label, then denies any that still lack a real owner. Save it as `capabilities/ownership.ts`:

```typescript
import { Capability, a } from "pepr";

export const Ownership = new Capability({
  name: "ownership",
  description: "Require an owner label on ConfigMaps in the demo namespace.",
  namespaces: ["pepr-demo"],
});

const { When } = Ownership;

When(a.ConfigMap)
  .IsCreatedOrUpdated()
  .Mutate(request => {
    if (!request.HasLabel("owner")) {
      request.SetLabel("owner", "unassigned");
    }
  })
  .Validate(request =>
    request.Raw.metadata?.labels?.owner && request.Raw.metadata.labels.owner !== "unassigned"
      ? request.Approve()
      : request.Deny("ConfigMap must carry an owner label"),
  );
```

Register it in `pepr.ts`, replacing the sample capability:

```typescript
import { PeprModule } from "pepr";
import cfg from "./package.json";
import { Ownership } from "./capabilities/ownership";

new PeprModule(cfg, [Ownership]);
```

A `Mutate` callback receives a request with `Raw` (the object), `SetLabel`, `RemoveLabel`, `SetAnnotation`, `RemoveAnnotation`, `HasLabel`, `HasAnnotation`, and `Merge`. You change the object in place; Pepr diffs it against the original and returns the JSON patch for you. A `Validate` callback returns `request.Approve()` or `request.Deny(message, code)`, and either can carry warnings that `kubectl` prints. After a successful mutation, Pepr annotates the object with `<uuid>.pepr.dev/<capability>: succeeded`.

The project recommends this mutate-then-validate pattern because Kubernetes runs all mutating webhooks before any validating webhook and guarantees no order among webhooks of the same type. Another webhook can change the object after your mutation; your validation runs after all of them and checks the final state.

Within one module, two rules about multiple actions matter:

- **Mutations chain in binding order.** Each `Mutate` sees the previous one's edits, and the last writer wins on any field two of them touch. Nothing warns you. Keep one owner per field, or merge the bindings.
- **Validations are AND.** The request is admitted only if every matching `Validate` approves; one denial denies it. A request with no matching validation is allowed.

Mutate actions on `v1` Secrets see `data` already base64-decoded and have it re-encoded after the callback, so keep Secret mutations simple and never leave a callback half finished on a Secret.

### Prove It in a Lab Cluster

Create a lab cluster with the scaffold's script, which creates a k3d cluster named `pepr-dev`:

```console
$ npm run k3d-setup
```

Run the module locally against it. `pepr dev` runs both roles in one process on your machine, registers a webhook that points back at your host, and reloads when you save a file:

```console
$ npx pepr dev --yes
```

In a second terminal, create the namespace:

```console
$ kubectl create namespace pepr-demo
```

Create a ConfigMap with no owner. The webhook mutates it to `unassigned` and then denies it with your message:

```console
$ kubectl create configmap no-owner -n pepr-demo --from-literal=k=v
```

Save a ConfigMap that names its owner:

```yaml
# owned-configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: has-owner
  namespace: pepr-demo
  labels:
    owner: platform
data:
  k: v
```

Apply it. It is admitted:

```console
$ kubectl apply -f owned-configmap.yaml
```

With a cluster other than k3d, pass a host the API server can reach your machine on, for example `--host host.docker.internal` for kind. When the session ends, `pepr dev` removes what it created except the `pepr-system` namespace and the `PeprStore` CRD, which are global and could belong to other modules.

## Build Operators With Watch and Reconcile

The admission path decides whether a write happens. The watch path reacts to writes that already happened, which is how a module becomes an operator: it watches a custom resource and creates, updates, or cleans up the real resources it describes.

### Watch Versus Reconcile

`Watch` runs its callback for every matching event (`ADDED`, `MODIFIED`, `DELETED`) as it arrives, including for objects that existed before the module was deployed. Two events for the same object can run at the same time, so a read-modify-write in a `Watch` can lose an update. Watch callbacks can also run more than once for the same object, so make them idempotent.

`Reconcile` is a `Watch` whose events pass through a queue and run strictly in order. Use it whenever your handler reads an object and writes back derived state, which is almost every operator. The watcher's `PEPR_RECONCILE_STRATEGY` environment variable sets the queue granularity:

| Strategy | One queue per | Use |
|---|---|---|
| `kindNsName` (default) | Object (kind, namespace, and name) | Independent instances; recommended |
| `kindNs` | Kind within a namespace | Objects that must be coordinated per namespace |
| `kind` | Kind | Strict ordering across a whole kind |
| `global` | Everything | Rarely; serializes every event |

When a reconcile callback throws, the watcher leaves the object uncached so a later relist retries it; this needs the watcher to have `list` permission on the kind.

`Finalize` chains after `Watch` or `Reconcile`. Pepr adds a finalizer to the object during admission, runs your cleanup when the object is deleted, then removes the finalizer so deletion completes. Use it when your operator created something outside the cluster's object graph that Kubernetes garbage collection cannot remove.

### An Operator Skeleton

A Pepr operator is usually a CRD, a `Validate` that checks the resource's shape, and a `Reconcile` that converges state and records progress in the status:

```typescript
When(WebApp)
  .IsCreatedOrUpdated()
  .Validate(validator)
  .Reconcile(async instance => {
    const isPending = instance.status?.phase === Phase.Pending;
    const isCurrent = instance.metadata?.generation === instance.status?.observedGeneration;
    if (isPending || isCurrent) {
      return;
    }
    await updateStatus(instance, { phase: Phase.Pending });
    await Deploy(instance);
    await updateStatus(instance, {
      phase: Phase.Ready,
      observedGeneration: instance.metadata?.generation,
    });
  });
```

The `observedGeneration` check skips events caused by the operator's own status writes. Scaffold a CRD definition in TypeScript under `api/`. The command is marked alpha, requires a short name, and appends the default domain `pepr.dev` to the group, so this creates `cache.pepr.dev`:

```console
$ npx pepr crd create --group cache --version v1alpha1 --kind Memcached --plural memcacheds --short-name mc
```

Render the TypeScript definitions to CRD YAML in `crds/`:

```console
$ npx pepr crd generate
```

To use an existing CRD instead, generate TypeScript types from it with `npx pepr kfc crd <source> <directory>`. Inside actions, the Kubernetes Fluent Client (`K8s(kind.ConfigMap).Apply({...})`, using server-side apply) reads and writes other objects. Every object your callbacks touch needs RBAC; see [Secure a Module](#secure-a-module).

### Keep the Watcher Honest

A watch is a long-lived connection, and connections drop. These environment variables on the watcher, settable in `package.json` under `env` or in the chart's values, tune recovery:

| Variable | Default | What it controls |
|---|---|---|
| `PEPR_RESYNC_FAILURE_MAX` | `5` | Failed resync intervals before the watch is re-established with a relist |
| `PEPR_RESYNC_DELAY_SECONDS` | `5` | How often the watcher checks whether its connection needs re-establishing |
| `PEPR_LAST_SEEN_LIMIT_SECONDS` | `300` | Seconds without an event before the watch is re-established |
| `PEPR_RELIST_INTERVAL_SECONDS` | `600` | Seconds between full relists that catch missed events |

The relist re-reads objects so a missed event is eventually seen, but it does not re-run your logic on a timer when nothing changed. For periodic work, use `OnSchedule` on a capability (`every`, `unit`, and optionally `startTime` and `completions`). Schedules run in the watcher, are persisted so they survive restarts, and are meant for intervals of 30 seconds or longer; make scheduled jobs idempotent.

### Share State With the Store

Each capability has a `Store`, a Web Storage style key-value API (`getItem`, `setItem`, `setItemAndWait`, `removeItem`, `clear`, `subscribe`) shared across all of a module's pods and backed by a `PeprStore` custom resource in `pepr-system`. Writes are batched and patched about every 5 seconds, and the last write in an interval wins: it is eventually consistent, not transactional. Use it for small shared values, not as a database, and set `PEPR_STORE_REDACT_VALUES` to `true` to keep values out of logs.

## How Pepr Works Under the Hood

You can operate Pepr without reading its source, but a few mechanics explain most of its behavior in production.

- **The admission server** is an Express application served over HTTPS on port 3000, with routes `/healthz`, `/metrics`, `/mutate/<token>`, and `/validate/<token>`. The token is a random value generated at build time and stored in a Secret. A call with the wrong token gets HTTP 401, which is how the server knows the caller read the webhook configuration.
- **Request size.** The server's JSON body parser accepts up to 2 MB. An update request carries the new and the old object, so two very large objects can exceed it; the request then fails before any action runs, and the failure policy decides the outcome.
- **The serving certificate** is generated by `pepr build`, signed by a self-signed CA embedded in the webhook configuration, and valid for exactly one year from the build. Nothing rotates it in the cluster. Rebuilding and redeploying regenerates the certificate and the CA bundle.
- **The module code** is the bundled JavaScript, stored in a Kubernetes Secret and mounted into the controller pods. Kubernetes limits a Secret to 1 MiB, which caps module size; import only what you use. Libraries the controller image already provides (Pepr itself and the Kubernetes client) are left out of the bundle.
- **The matching engine** checks each binding against each request through a chain of small predicates (event, name, kind, namespace, labels, annotations, and so on). The first one that objects skips the binding and logs a readable reason at debug level, for example `Binding defines name 'x' but Object carries 'y'.`
- **Security defaults.** The controller containers run as non-root (UID and GID 65532), drop all capabilities, and disallow privilege escalation.

## Operate Pepr

A module that builds and deploys is the easy half. Operating it means knowing what it is doing, upgrading it, keeping its privileges small, and running it where the network does not reach.

### Watch It Work

Stream the admission decisions of every module, with a check or cross for each mutate and validate:

```console
$ npx pepr monitor
```

Narrow to one module by its uuid. List the deployed modules first:

```console
$ npx pepr uuid
```

Then monitor one:

```console
$ npx pepr monitor owner-policy
```

`pepr monitor` reads the admission pods' logs, so it shows what the log records, not an independent audit trail. For the raw logs, select by role: `pepr.dev/controller=admission` for mutate and validate, `pepr.dev/controller=watcher` for watch, reconcile, and schedules:

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=100
```

Set `LOG_LEVEL` to `debug` in `package.json` under `env` (or in the chart values) to see the matching engine's skip reasons.

The controller exposes Prometheus metrics at `/metrics`, including `pepr_mutate` and `pepr_validate` (duration summaries), `pepr_mutate_timeouts` and `pepr_validate_timeouts`, `pepr_errors`, `pepr_alerts` (calls with a bad path token), and the watcher's `pepr_cache_miss` and `pepr_resync_failure_count`. Enable `admission.serviceMonitor.enabled` in the chart when your cluster runs the Prometheus Operator; [the Prometheus manual](/docs/prometheus/) covers scraping and alerting.

Three things the metrics do not tell you, so track them yourself:

- **Certificate expiry.** Record each module's build date and rebuild well before a year passes.
- **Real enforcement.** The readiness probe hits `/healthz`, which returns a constant `OK`. A pod that is "Ready" proves the process is up, not that your policy works. Apply a known-bad object in a test namespace on a schedule and confirm it is denied.
- **Each module's failure policy.** Know which of your modules fail open and which fail closed.

### Upgrade

A module pins its Pepr version in `package.json`, and the build bakes the matching controller image into the manifests. To upgrade, bump the `pepr` dependency, run `npm install`, rebuild, read the generated diff, and apply it like any other change. `npx pepr update` does the bump and refreshes template files, but the project does not recommend it for production modules; use Renovate or Dependabot pull requests instead so every bump is reviewed. Read the release notes first: 2.0.0, for example, removed the `pepr format` command. Each rebuild also renews the one-year certificate.

Modules are independent. Each has its own webhooks, Deployments, and Store, and can run a different Pepr version from the others in the same cluster.

### Secure a Module

- **Use scoped RBAC.** The default `rbacMode` is `admin`, which binds the controller's service account to cluster-admin permissions; the project marks it as demo and proof-of-concept only. `scoped` generates only the permissions your bindings need. The admission path does not need extra RBAC to mutate or validate the incoming object, but any callback that reads or writes *other* objects does: add those rules to `pepr.rbac` in `package.json` and rebuild. Read the result after deploy:

  ```console
  $ kubectl get clusterrole pepr-owner-policy -o yaml
  ```

- **Fail closed for security controls**, with `onError: reject`, and spread the admission replicas across nodes.
- **Keep admission actions small and fast.** Code in a module runs in the API server's write path with the controller's privileges; every dependency you import runs there too.
- **Restrict network access** from the `pepr-system` pods with a NetworkPolicy to what the callbacks need.
- **Treat build flags as trusted input.** `--custom-image` and `--registry-info` are passed to `docker` commands; set them in CI, never from user-supplied values.
- **Verify releases.** Pepr's npm releases carry provenance you can check with npm's tooling; the project's provenance guide covers it.

[The Kubernetes Security manual](/docs/kubernetes_security/) covers RBAC and the admission chain in general.

### Run Disconnected

A built module needs no network at runtime beyond the cluster: the code is in a Secret and the controller image is the only download. For a disconnected cluster, build on a connected machine, package with Zarf as shown in [With Zarf for Disconnected Clusters](#with-zarf-for-disconnected-clusters), carry the package across, and deploy it. Zarf pushes the controller image to the in-cluster registry and rewrites the reference. If you mirror images yourself instead, build with `-i registry.example.test/pepr/controller:v2.0.9` so the manifests point at your mirror. Development needs npm access for `npx` and the dependencies, so keep `pepr init` and `pepr build` on the connected side.

## When It Breaks

Start every investigation with the pods and the webhook configuration, because most admission problems are one of the two.

### A Policy Stopped Enforcing and Nothing Shows an Error

The webhook is failing open: `onError` is `audit` or `ignore`, so the failure policy is `Ignore`, and the admission pods are down, unreachable, past their certificate's expiry, or handed a request over the 2 MB limit. Check the pods:

```console
$ kubectl get pods -n pepr-system -l pepr.dev/controller=admission
```

Check the failure policy actually registered:

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[*].failurePolicy}{"\n"}'
```

Restore the pods, rebuild if the certificate expired, and if the control is a security control, set `onError: reject` and rebuild. You can see this trap in a lab: with `onError: ignore`, scale the admission Deployment to zero with `kubectl scale deployment -n pepr-system -l pepr.dev/controller=admission --replicas=0`, and a ConfigMap the policy denied a minute earlier is admitted. Run that only on a throwaway cluster.

### Writes Fail With "Failed Calling Webhook"

The error reads `Internal error occurred: failed calling webhook "pepr-<uuid>.pepr.dev"`. The module is fail-closed, and the API server could not get an answer in time: the admission pods are down or not ready, the action is slower than `webhookTimeout`, or the certificate expired. Because the webhook covers every namespace except the ignored ones, this can block writes across the cluster. Read the admission logs:

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=50
```

Fix the pods or the slow action (move slow work to `Watch` or `Reconcile`). In an emergency, deleting the module's `ValidatingWebhookConfiguration` and `MutatingWebhookConfiguration` stops the API server calling it; this removes the policy's enforcement until you redeploy, so record that you did it.

### Writes Fail Everywhere After About a Year

The serving certificate expired one year after the module was built, the API server's TLS handshake fails, and a fail-closed module blocks every covered write. Check the certificate's end date:

```console
$ kubectl get secret pepr-owner-policy-tls -n pepr-system -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -enddate
```

Rebuild and redeploy the whole module, which issues a new certificate and CA bundle.

### My Policy Never Fires

The binding never matched. Causes in order: a filter narrower than you think (namespace, name, or label), a capability `namespaces` list that excludes the object's namespace, the namespace listed under `alwaysIgnore`, or a capability never passed to `PeprModule` in `pepr.ts`. Run with `LOG_LEVEL=debug` and read the skip reason, or run `npx pepr dev` and watch which requests arrive. Confirm the webhook rule exists for the kind and operation:

```console
$ kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations -l pepr.dev/uuid=owner-policy -o yaml
```

If the rule is missing, the build did not see the binding; rebuild after registering the capability.

### A Denial Reads "Action Failed With Error: {}"

A validate callback threw an exception, and the denial is correct (validation fails closed), but the error object serialized to `{}` and lost its message. Read the admission log around the time of the denial, where the error is logged, and fix the callback. Catching errors inside the callback and returning `request.Deny()` with a clear message avoids the empty text.

### Two Mutations Fight Over a Field

Mutations in one module run in binding order and the last writer wins, silently. Across modules, Kubernetes does not guarantee webhook order at all. Give each field one owner, merge competing bindings, and add a `Validate` that checks the final value.

### The Operator Misses Changes or Reacts Late

The watch dropped events during a disconnect and recovers only at the next relist. Check the watcher's logs and `pepr_resync_failure_count`:

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=watcher --tail=100
```

Lower `PEPR_RELIST_INTERVAL_SECONDS` if late reactions matter, use `Reconcile` instead of `Watch` for read-modify-write logic, and add an `OnSchedule` job if desired state must be re-asserted when no event fires. A watcher that restarts repeatedly is giving up on a watch that keeps failing; look at API server load and network first.

### Callbacks Fail With Forbidden

The module runs with scoped RBAC and a callback touches a resource its bindings do not imply. The log shows a 403 naming the verb, resource, and namespace. Add the rule under `pepr.rbac` in `package.json`, rebuild, and redeploy.

### The Controller Crash-Loops on Start

The pod cannot read its TLS or path-token Secret (often because files from two different builds were mixed), or the module configuration is invalid; an unknown `onError` value fails at startup. Read the previous container's log:

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy --previous
```

Reapply the complete manifest from a single build.

## Choosing Pepr

Pepr is one of several ways to put policy in the admission path, and the right choice depends on who writes the rules and whether you also need an operator.

| | Pepr | Kyverno | OPA Gatekeeper |
|---|---|---|---|
| Rules written in | TypeScript | Kubernetes resources with CEL expressions | Rego, in ConstraintTemplates and Constraints |
| Mutation | Yes, arbitrary code | Yes | Yes, through its mutation resources |
| Operators and side effects | Yes: `Watch`, `Reconcile`, `Finalize`, `OnSchedule` | Generate and cleanup policies, no general operator | No |
| Reports on existing resources | No built-in reporting | Yes, PolicyReports | Yes, audit results on Constraints |
| Packaging | One generated module per team or concern | One cluster-wide install | One cluster-wide install |
| Governance | Open source, maintained by Defense Unicorns | CNCF graduated project | Part of the CNCF graduated OPA project |

- Choose **[Kyverno](/docs/kyverno/)** when platform engineers should write policy as YAML without a programming language, and when you want policy reports and a large catalog of ready-made policies.
- Choose **OPA Gatekeeper**, covered in [the OPA manual](/docs/opa/), when you already use Rego elsewhere or want one policy language across Kubernetes and other systems.
- Choose **Pepr** when the rule needs real program logic or cross-object lookups, when the same team also needs a small operator, or when your developers already work in TypeScript. You take on the trade: a module is software you build, test, version, and rebuild at least yearly.

Before any of them, check whether the API server can do it in-process. CRD OpenAPI schemas and CEL validation rules, and the built-in `ValidatingAdmissionPolicy`, enforce simple rules with no webhook to keep alive. Pepr also coexists with the others: each tool registers its own webhooks, so a cluster can run Kyverno for baseline policy and a Pepr module for an operator.

## Quick Reference

| Command | Purpose |
|---|---|
| `npx pepr init` | Scaffold a module (prompts, or `--name`, `--description`, `--uuid`, `--error-behavior`, `--yes`) |
| `npm run k3d-setup` | Create the `pepr-dev` k3d lab cluster |
| `npx pepr dev` | Run the module locally against a cluster with live reload (`--host` for non-k3d) |
| `npx pepr build --rbac-mode scoped` | Bundle and emit manifests, Helm chart, and `zarf.yaml` into `dist/` |
| `npx pepr build -z chart` | Make the Zarf package wrap the Helm chart |
| `npx pepr build --timeout 5` | Override `webhookTimeout` for this build |
| `npx pepr build -i <image>` | Point the Deployments at a mirrored controller image |
| `kubectl apply -f dist/pepr-module-<uuid>.yaml` | Deploy the generated manifest |
| `helm install <name> ./dist/<uuid>-chart -f values.yaml` | Deploy the generated chart |
| `npx pepr deploy --yes` | Build and apply in one step (CI and development) |
| `npx pepr monitor [uuid]` | Stream admission decisions |
| `npx pepr uuid` | List deployed modules |
| `npx pepr crd create` and `npx pepr crd generate` | Scaffold a CRD in TypeScript (alpha) and render it to YAML |
| `npx pepr kfc crd <source> <dir>` | Generate TypeScript types from an existing CRD |
| `npx pepr update` | Bump Pepr and refresh template files (not for production modules) |

| `package.json` `pepr` key | Meaning |
|---|---|
| `uuid` | Module identity; names its resources |
| `onError` | `reject` (failure policy `Fail`), `audit` or `ignore` (`Ignore`) |
| `webhookTimeout` | Seconds the API server waits, 1 to 30; init writes 10 |
| `rbacMode` | `admin` (default, demo only) or `scoped` |
| `rbac` | Extra RBAC rules for callbacks that touch other resources |
| `alwaysIgnore.namespaces` | Namespaces excluded from the webhooks and watches |
| `env` | Environment variables for the controllers, such as `LOG_LEVEL` |

| Label | Selects |
|---|---|
| `pepr.dev/controller=admission` | Admission pods (mutate, validate) |
| `pepr.dev/controller=watcher` | Watcher pod (watch, reconcile, schedules) |
| `pepr.dev/uuid=<uuid>` | One module's resources |

## Sources

- [Pepr documentation](https://docs.pepr.dev/): prerequisites, actions, and user guide.
- [Pepr v2.0.9 release](https://github.com/defenseunicorns/pepr/releases/tag/v2.0.9) and [repository](https://github.com/defenseunicorns/pepr): version, release date, controller image, and the source behavior described in How Pepr Works Under the Hood.
- [Pepr on npm](https://www.npmjs.com/package/pepr): the published 2.0.9 package, its Apache-2.0 license, and its Node.js `engines` requirement.
- [Pepr CLI reference](https://docs.pepr.dev/user-guide/pepr-cli/): `init`, `build`, `deploy`, `dev`, `monitor`, `uuid`, `crd`, `kfc`, and `update` flags.
- [Customization](https://docs.pepr.dev/user-guide/customization/): `package.json` keys, Helm values, watch and reconcile environment variables, and `webhookTimeout` range.
- [RBAC modes](https://docs.pepr.dev/user-guide/rbac/): `admin` versus `scoped` and adding rules.
- [Best practices](https://docs.pepr.dev/reference/best-practices/): high availability, failure policy, logging, the 1 MiB module limit, monitoring, Store intervals, and security.
- [Actions](https://docs.pepr.dev/actions/): `Mutate`, `Validate`, `Watch`, `Reconcile`, and `Finalize` semantics.
- [Store](https://docs.pepr.dev/user-guide/store/) and [OnSchedule](https://docs.pepr.dev/user-guide/onschedule/): shared state and scheduled jobs.
- [Metrics endpoints](https://docs.pepr.dev/user-guide/metrics-endpoints/): the exported Prometheus metrics.
- [Kubernetes dynamic admission control](https://kubernetes.io/docs/reference/access-authn-authz/extensible-admission-controllers/): webhook ordering, `failurePolicy`, and `timeoutSeconds`.
- [CNCF landscape data](https://github.com/cncf/landscape/blob/master/landscape.yml): Pepr is not listed as a CNCF project.

---
title: "Pepr Field Manual"
description: "Scaffold, build, and deploy Pepr modules that mutate, validate, and reconcile Kubernetes resources in TypeScript, choose their failure policy deliberately, and debug the webhook when admission misbehaves."
sidebar:
  label: "Pepr"
  order: 69
---

Download the [Pepr PDF](/field-manuals/pepr.pdf) for offline use, the [EPUB](/field-manuals/epub/pepr.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#pepr-field-manual).

## About This Manual

This manual covers Pepr, the open source TypeScript framework maintained by Defense Unicorns for writing Kubernetes admission webhooks and operators. It covers scaffolding a module, choosing its failure policy and timeout, building and deploying it, writing mutate, validate, watch, and reconcile actions, testing against a lab cluster, and operating, upgrading, removing, and debugging modules in production. It explains how the runtime works without walking through its source code, and it leaves out WebAssembly helpers and publishing capabilities as npm libraries. Read [the Kubernetes manual](/docs/kubernetes/) and [the Kubernetes Security manual](/docs/kubernetes_security/) first; the second explains the admission chain that Pepr runs in. You need Node.js, npm, Docker, k3d (a tool that runs a small k3s Kubernetes cluster inside Docker), and `kubectl`. You do not need to be a TypeScript expert. To ship your first policy, read [What It Is](#what-it-is), then [Deploy Pepr](#deploy-pepr) and [Write Actions](#write-actions). If writes are failing or a policy stopped enforcing, go straight to [When It Breaks](#when-it-breaks).

Every command, flag, and default was checked on 2026-12-12 against the official documentation at [docs.pepr.dev](https://docs.pepr.dev/), the v2.0.9 repository tag, the npm registry, and a module scaffolded, built, and rendered with Pepr 2.0.9. The manual was written against **Pepr 2.0.9** (released 2026-12-03), which ships the controller image `ghcr.io/defenseunicorns/pepr/controller:v2.0.9` and declares **Node.js 22.19.0 or newer** in its npm package metadata. Pepr is licensed Apache-2.0. It is not a CNCF project: it does not appear on the CNCF landscape. The Store write interval was updated 2026-12-14 against the Pepr 2.0.9 source. The `$` is the shell prompt; do not type it.

## What It Is

Kubernetes lets you inspect every create, update, and delete before the API server stores it. You register an **admission webhook**: an HTTPS service that the API server calls on each matching write. The webhook can return a patch that changes the object (**mutation**) or an allow or deny verdict (**validation**). Platforms use webhooks to add sidecars (extra helper containers) to pods, to add a label to every workload, and to refuse a configuration that would break the platform.

Most of the work in a hand-written webhook is supporting code, not policy. You run a TLS (Transport Layer Security) server with a certificate that the API server trusts. You write the `MutatingWebhookConfiguration` and `ValidatingWebhookConfiguration` objects that say which resources to send you. You parse the `AdmissionReview` request and compute a JSON Patch (a list of add, replace, and remove operations on the object). You also write the RBAC (role-based access control) rules, the Deployment, and the Service that run it all.

Pepr generates that supporting code. You write a TypeScript statement such as `When(a.ConfigMap).IsCreatedOrUpdated().Validate(...)`, and `pepr build` produces the webhook configurations, certificates, RBAC, Deployments, and Service. It packages them three ways: as plain manifests, as a Helm chart, and as a Zarf package (a single archive for disconnected clusters). The same module can also watch objects after they are stored and change other resources in response. That makes Pepr an operator framework as well as a policy engine. An **operator** is a controller that watches custom resources and creates or updates the real resources they describe. The UDS Core platform's Policy Engine and UDS Operator are both Pepr modules, so [the UDS manual](/docs/uds/) shows a large deployment of what this manual teaches.

### Two Paths Through the Cluster

Pepr connects to two points in an object's life. Almost every operational question depends on which point you are working with.

- **The admission path.** `Mutate` and `Validate` actions run synchronously inside the API server's write request, before the object is stored in etcd (the Kubernetes datastore). They are in the critical path: if the webhook is slow or down, every matching write waits on it, and the webhook's failure policy decides what happens next.
- **The watch path.** `Watch`, `Reconcile`, and `Finalize` actions run in a separate watcher process. The watcher subscribes to the cluster's event stream and reacts after objects are stored. These actions are off the critical path and eventually consistent: they take effect some time after the write, not during it. A stalled watcher does not block writes; it stops reacting.

Both roles run from one container image. A deployed module becomes an admission Deployment (two replicas by default) in the `pepr-system` namespace. If the module has watch-path actions, it also gets a separate watcher Deployment with one active instance. An environment variable set at build time, `PEPR_WATCH_MODE`, tells each pod which role it plays. The figure shows both Deployments and which side opens each connection.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/pepr-light.svg" alt="A deployed Pepr module in three lanes: you, the control plane, and the pepr-system namespace. 1: you send a write, such as kubectl apply, to the API server on port 6443. 2: before the object is stored, the API server calls the module's admission Deployment, two replicas, over HTTPS on port 3000 at /mutate and /validate, and the Mutate and Validate actions answer with a patch or an allow or deny verdict. 3: only then does the API server store the object in etcd. Off the write path, the module's separate watcher Deployment, one active instance, opens a watch on the API server, receives events after objects are stored, and runs Watch, Reconcile and Finalize actions. A slow admission webhook delays every matching write; a stalled watcher only stops reacting." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/pepr-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The API server calls the admission pods in the middle of your write, so step 3 waits on them. The watcher dials the API server itself and only sees objects after they are stored.</figcaption>
</figure>

### Modules, Capabilities, Bindings, and Actions

Four nouns carry the programming model:

- **Module**: the deployable unit, a project created by `pepr init`. Its `pepr.ts` entry point constructs a `PeprModule` with a list of capabilities. Its `package.json` holds the module configuration under the `pepr` key.
- **Capability**: a named group of related actions, such as "the labeling rules" or "the database operator". A capability can limit all of its actions to a list of namespaces. Each capability owns a small key-value **Store** shared across replicas.
- **Binding**: one rule, written as a chain that starts with `When(...)`. It says which kind to match, on which operation, with which filters.
- **Action**: the callback that a binding runs: `Mutate`, `Validate`, `Watch`, `Reconcile`, or `Finalize`.

A module loads capabilities, a capability holds bindings, and a binding carries an action and the filters that decide when it runs. The build generates the webhook rules from the bindings, so the code and the registration always match. For example, add `When(a.Secret).IsCreated().Validate(...)`, and the next build adds a rule for `secrets` on `CREATE` to the validating webhook.

## Deploy Pepr

You do not install Pepr into a cluster on its own. You deploy **modules** built with it. The steps are: scaffold a module with `npx pepr init`, write its actions, run `npx pepr build`, then apply one of the three artifacts the build produces: plain manifests, a Helm chart, or a Zarf package. Pepr runs only on Kubernetes, because a module is an admission webhook and a controller that the API server calls. Docker Compose does not apply.

### Scaffold a Module

Pepr runs through `npx`, so you install nothing globally beyond Node.js and npm. Pepr 2.0.9 declares Node.js 22.19.0 or newer. Use an even-numbered (long-term support) Node.js release and npm 10.1 or newer.

Check the Node.js version:

```console
$ node --version
```

Run `npx pepr init` with no flags to answer four prompts (name, description, a unique identifier, and the error behavior), or pass the answers as flags. This command creates a module named `owner-policy` that rejects writes when its actions fail. It also skips the editor launch and `git init`:

```console
$ npx pepr@2.0.9 init --name owner-policy --description "Require owner labels" --uuid owner-policy --error-behavior reject --skip-post-init --yes
```

The `--uuid` value is the module's identity in the cluster, up to 36 characters. Resource names derive from it, such as the Deployment `pepr-owner-policy`. `--skip-post-init` also skips `npm install`, so you install the dependencies yourself.

Change into the module directory:

```console
$ cd owner-policy
```

Install the dependencies:

```console
$ npm install
```

The scaffold contains `pepr.ts`, a sample `capabilities/hello-pepr.ts`, and a `package.json` whose `pepr` block configures the module:

```json
"pepr": {
  "uuid": "owner-policy",
  "onError": "reject",
  "webhookTimeout": 10,
  "customLabels": { "namespace": { "pepr.dev": "" } },
  "alwaysIgnore": { "namespaces": [] },
  "admission": { "alwaysIgnore": { "namespaces": [] } },
  "watch": { "alwaysIgnore": { "namespaces": [] } },
  "includedFiles": [],
  "env": {}
}
```

`uuid` and `onError` hold your answers from `init`, and `webhookTimeout` starts at 10 seconds. `customLabels.namespace` sets labels on the `pepr-system` namespace, `includedFiles` lists extra files to ship with the code (used for WebAssembly), and `env` sets environment variables for the controller pods. The next section explains `onError`, `webhookTimeout`, and the three `alwaysIgnore` lists.

Add `"rbacMode": "scoped"` to that block now; [Secure a Module](#secure-a-module) explains why. The sample capability demonstrates the API and needs cluster-admin permissions. Remove it from `pepr.ts` before you ship anything.

### Choose the Failure Policy and Webhook Timeout

Two settings in the `pepr` block decide what the cluster does when your webhook cannot answer. They are the most important choice you make for a module.

Every admission webhook has a **failure policy**. It tells the API server what to do when the call fails or returns an invalid response: the pod is down, the TLS handshake fails, or the timeout expires. It does not override an explicit denial: a webhook that answers `allowed: false` always blocks the write.

- `Fail` rejects the write, so a broken webhook blocks the operations it covers. This is called **fail closed**.
- `Ignore` admits the write without your mutations or validations, so a broken webhook silently stops enforcing. This is called **fail open**.

Pepr sets the failure policy from `onError`, and the same setting decides what happens when a mutation throws an error. Each row of the table is one situation:

| Situation | `reject` (`failurePolicy: Fail`) | `audit` (`failurePolicy: Ignore`) | `ignore` (`failurePolicy: Ignore`) |
|---|---|---|---|
| The API server cannot call the webhook, or gets an invalid response | The write is rejected | The write is admitted without your mutations or validations | The write is admitted without your mutations or validations |
| A mutation throws an error | The request is rejected | The object is admitted unmutated, with an audit annotation and a log entry recording the failure | The object is admitted unmutated, with only a log entry |
| A validation throws an error or denies the object | Denied | Denied | Denied |

A validation denial, including one Pepr creates from a validation that throws, stays a denial under every setting. The difference is what happens when the webhook itself cannot answer. With `audit` or `ignore`, a webhook that is down, slow, or unreachable admits every write it covers. Pepr logs nothing for those writes, because the call never reaches it. The API server counts each skipped call in its `apiserver_admission_webhook_fail_open_count` metric (an alpha metric, labeled by webhook name), so monitor that counter alongside pod health, and keep the known-bad object check in [Monitor Decisions, Logs, and Metrics](#monitor-decisions-logs-and-metrics). Whether you can see skips after the fact depends on what control-plane metrics and audit logs you collect. **Use `reject` for any security control.** Use `ignore` or `audit` only for convenience mutations, such as adding a label, where an occasional miss is acceptable and blocking writes is not.

`webhookTimeout` is how many seconds the API server waits for the webhook, from 1 to 30. `pepr init` writes 10. With `reject`, a slow action makes every matching write wait up to that long and then fail. Keep admission actions fast, and move slow work (external API calls, large lookups) to the watch path. Raise the timeout only when measurements show you need to. You can override it at build time with `npx pepr build --timeout <seconds>`. Both settings also appear in the Helm chart's values as `admission.failurePolicy` and `admission.webhookTimeout`.

The generated webhook also decides which namespaces the API server sends to it. Its namespace selector excludes only `kube-system`, `pepr-system`, and the namespaces you list under `alwaysIgnore`. A capability's `namespaces` list works differently: Pepr checks it after the API server has already called the webhook. So a fail-closed module whose capability only uses one namespace still blocks matching writes in **every** other namespace while its webhook is down. List the namespaces your module never needs under `alwaysIgnore`, so a webhook outage affects as few namespaces as possible.

The top-level `alwaysIgnore` list applies to both the webhook and the watcher. `admission.alwaysIgnore` applies only to the webhook, and `watch.alwaysIgnore` applies only to the watcher. When the top-level list has entries, Pepr uses it and ignores both `admission.alwaysIgnore` and `watch.alwaysIgnore`. Fill in either the top-level list or the two specific lists, not both.

### Build the Module

Building checks the TypeScript types, bundles the code into one minified JavaScript file with esbuild (a JavaScript bundler), and generates the deployment assets. Build with least-privilege RBAC:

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

Read the generated webhook configuration before you deploy it. Check that the rules, failure policy, and timeout are what you intended. The webhook configurations are the last objects in the file, so this command prints the validating one from its first line to the end:

```console
$ sed -n '/kind: ValidatingWebhookConfiguration/,$p' dist/pepr-module-owner-policy.yaml
```

Look for `failurePolicy: Fail`, the `operations` and `resources` under `rules`, and `timeoutSeconds: 10`.

Other useful build flags: `-o` sets the output directory, `-z chart` makes the Zarf package wrap the Helm chart instead of the manifest, `-i <image>` points the Deployments at a mirrored controller image, and `-P <secret>` adds an image pull secret.

### On Kubernetes With Manifests

Apply the generated manifest when you deliver with plain YAML or GitOps (Git as the record of what runs in the cluster; see [the Flux manual](/docs/flux/)). The project recommends this declarative path for production, because the file you review is the file you apply.

Confirm which cluster your `kubectl` context points at:

```console
$ kubectl config current-context
```

Apply the module. The API server starts calling its webhooks at once, so point it at a lab cluster first:

```console
$ kubectl apply -f dist/pepr-module-owner-policy.yaml
```

Wait for the admission controller to roll out:

```console
$ kubectl -n pepr-system rollout status deployment/pepr-owner-policy
```

Confirm that the two admission replicas are ready:

```console
$ kubectl get pods -n pepr-system -l pepr.dev/controller=admission
```

Each build creates a new self-signed CA (certificate authority, the key that signs the serving certificate), a new serving certificate, and a new webhook path token. Always apply the manifest as a whole, and never mix files from two builds.

### On Kubernetes With Helm

Choose the Helm chart when you deliver with Helm or want to change runtime settings without rebuilding. No published Pepr chart exists on Artifact Hub or in a chart repository, because the chart is generated per module. `pepr build` writes it to `dist/<uuid>-chart`, with your module's code, certificates, and webhook rules inside. Version and store the chart with the module's source. The `helm repo add` and `--version` steps of a published chart do not apply.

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

Render the chart and read the output before you install it:

```console
$ helm template owner-policy ./dist/owner-policy-chart -f values.yaml
```

Install the chart. It creates the `pepr-system` namespace itself, so do not pass `--create-namespace -n pepr-system`. Leave the release in your current namespace, as the project's own CI (continuous integration) pipeline does:

```console
$ helm install owner-policy ./dist/owner-policy-chart -f values.yaml
```

Confirm that the release deployed:

```console
$ helm status owner-policy
```

Set `admission.antiAffinity: true` for fail-closed modules on clusters with more than one node, so a single node failure cannot stop both replicas. Leave it `false` on single-node and edge clusters, where it leaves the second replica unschedulable. The chart also exposes `admission.serviceMonitor.enabled` and the matching `watcher.*` values. [The Helm manual](/docs/helm/) covers values files.

### With `pepr deploy`

`npx pepr deploy` builds the module, applies it to the cluster in your kubeconfig, and waits for the `pepr-system` Deployments, all in one step. The project documents it for CI and development, not production. It rebuilds from `package.json` with default build options, so build flags such as `--rbac-mode` do not carry over. This is another reason to keep `rbacMode` in `package.json`.

Deploy to a lab cluster:

```console
$ npx pepr deploy --yes
```

### With Zarf for Disconnected Clusters

For a disconnected cluster, package the build output with Zarf. The generated `zarf.yaml` lists the controller image and the manifest (or the chart, with `-z chart`), so the package carries everything the module needs.

Create the package from the build directory:

```console
$ uds zarf package create dist --confirm
```

Use the standalone `zarf` CLI instead of `uds zarf` if you have it. Deploy the resulting package with Zarf or include it in a UDS bundle; [the Zarf manual](/docs/zarf/) and [the UDS manual](/docs/uds/) cover both.

The lab module is a starting point. For production, keep `onError: reject` and `rbacMode: scoped` for any security control, run the admission replicas on separate nodes, monitor the serving certificate's expiry date, mirror the controller image into your own registry, and test enforcement independently, as [Operate Pepr](#operate-pepr) describes.

## Write Actions

With a module deployed, the work happens in its capabilities. Every action starts from `When`, which you take from a capability.

### Pick a Kind, an Event, and Filters

`When` names the kind. `a` is Pepr's catalog of built-in kinds (`a.Pod`, `a.ConfigMap`, `a.Deployment`). For a custom resource, pass a model class and its group, version, and kind. Then pick an event: `IsCreated()`, `IsUpdated()`, `IsCreatedOrUpdated()`, or `IsDeleted()`. Then narrow the match with filters. A binding fires only when all of its filters match:

- `.InNamespace("ns")` and `.InNamespaceRegex(/-prod$/)`
- `.WithName("name")` and `.WithNameRegex(/^web-/)`
- `.WithLabel("key", "value")` (repeatable; the value is optional) and `.WithAnnotation("key", "value")`
- `.WithDeletionTimestamp()`
- `.Alias("name")` to tag the action's log lines

A `Pod` binding also covers `pods/ephemeralcontainers`, so a pod policy applies to debug containers added with `kubectl debug`.

### Mutate, Then Validate

This capability gives every ConfigMap in `pepr-demo` an `owner` label, then denies any ConfigMap that still lacks a real owner. Save it as `capabilities/ownership.ts`:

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

Register the capability in `pepr.ts`, replacing the sample capability:

```typescript
import { PeprModule } from "pepr";
import cfg from "./package.json";
import { Ownership } from "./capabilities/ownership";

new PeprModule(cfg, [Ownership]);
```

A `Mutate` callback receives a request with `Raw` (the object), `SetLabel`, `RemoveLabel`, `SetAnnotation`, `RemoveAnnotation`, `HasLabel`, `HasAnnotation`, and `Merge`. You change the object in place. Pepr compares it with the original and returns the JSON Patch for you. A `Validate` callback returns `request.Approve()` or `request.Deny(message, code)`, and either can carry warnings that `kubectl` prints. After a successful mutation, Pepr annotates the object with `<uuid>.pepr.dev/<capability>: succeeded`.

The project recommends this mutate-then-validate pattern for a reason. Kubernetes runs all mutating webhooks before any validating webhook, and it guarantees no order among webhooks of the same type. Another webhook can change the object after your mutation. Your validation runs after all of them and checks the final state.

Two rules apply when one module has several actions for the same object:

- **Mutations run in binding order.** Each `Mutate` sees the previous one's edits, and the last one to write a field wins. Nothing warns you. Give each field one owner, or merge the bindings.
- **All validations must approve.** The request is admitted only if every matching `Validate` approves; one denial denies it. A request with no matching validation is allowed.

Mutate actions on `v1` Secrets see `data` already base64-decoded, and Pepr encodes it again after the callback. Keep Secret mutations simple, and make sure a callback on a Secret either completes or throws.

### Test the Module in a Lab Cluster

The scaffold includes a script that creates a k3d cluster named `pepr-dev`. Create the lab cluster:

```console
$ npm run k3d-setup
```

Run the module on your machine against that cluster. `pepr dev` runs both roles in one process, registers a webhook that points back at your machine, and reloads when you save a file:

```console
$ npx pepr dev --yes
```

In a second terminal, create the namespace:

```console
$ kubectl create namespace pepr-demo
```

Create a ConfigMap with no owner. The webhook sets the label to `unassigned` and then denies the ConfigMap. `kubectl` prints an error that says the admission webhook denied the request, followed by your message:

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

Apply it. The webhook admits it:

```console
$ kubectl apply -f owned-configmap.yaml
```

With a cluster other than k3d, pass a host name that the API server can use to reach your machine, for example `--host host.docker.internal` for kind (Kubernetes in Docker). When the session ends, `pepr dev` removes the webhooks and Store objects it created. It leaves the `pepr-system` namespace and the `PeprStore` custom resource definition (CRD, the object that adds a new resource type to the API), because other modules can use them.

## Build Operators With Watch and Reconcile

The admission path decides whether a write happens. The watch path reacts to writes that already happened. This is how a module becomes an operator: it watches a custom resource and creates, updates, or cleans up the real resources that the custom resource describes.

### Watch Versus Reconcile

`Watch` runs its callback for every matching event (`ADDED`, `MODIFIED`, `DELETED`) as it arrives, including for objects that existed before the module was deployed. Two events for the same object can run at the same time, so a read-modify-write in a `Watch` can lose an update. A `Watch` callback can also run more than once for the same object, so make it idempotent: running it twice must have the same result as running it once.

`Reconcile` is a `Watch` whose events pass through a queue and run strictly in order. Use it whenever your handler reads an object and writes back derived state, which describes almost every operator. The watcher's `PEPR_RECONCILE_STRATEGY` environment variable sets how many queues there are:

| Strategy | One queue per | Use |
|---|---|---|
| `kindNsName` (default) | Object (kind, namespace, and name) | Independent instances; recommended |
| `kindNs` | Kind within a namespace | Objects that must be coordinated per namespace |
| `kind` | Kind | Strict ordering across a whole kind |
| `global` | Everything | Rarely; processes every event one at a time |

When a reconcile callback throws an error, the watcher leaves the object out of its cache, so the next relist (a full re-read of every matching object) retries it. This needs the watcher to have `list` permission on the kind.

`Finalize` chains after `Watch` or `Reconcile`. Pepr adds a finalizer to the object during admission, runs your cleanup when the object is deleted, then removes the finalizer so deletion completes. Use it when your operator created something outside the cluster that Kubernetes garbage collection cannot remove.

### An Operator Skeleton

A Pepr operator usually has three parts: a CRD, a `Validate` that checks the resource's fields, and a `Reconcile` that brings the cluster to the desired state and records progress in the status. In this example, `WebApp` is the custom resource's TypeScript class, `Phase` is an enum of status values, and `validator`, `updateStatus`, and `Deploy` are functions in your own module, as in the project's operator tutorial:

```typescript
When(WebApp)
  .IsCreatedOrUpdated()
  .Validate(validator)
  .Reconcile(async instance => {
    const generation = instance.metadata?.generation;
    if (generation === instance.status?.observedGeneration) {
      return; // this generation is already deployed
    }
    const phase = instance.status?.phase;
    if (phase !== Phase.Pending && phase !== Phase.Failed) {
      await updateStatus(instance, { phase: Phase.Pending });
    }
    try {
      await Deploy(instance); // must be idempotent: a later reconcile can run it again
    } catch (err) {
      await updateStatus(instance, { phase: Phase.Failed });
      throw err; // the next relist retries the object
    }
    await updateStatus(instance, { phase: Phase.Ready, observedGeneration: generation });
  });
```

The `observedGeneration` check skips events caused by the operator's own status writes, and the handler records `observedGeneration` only after `Deploy` succeeds. `Pending` and `Failed` are progress reports, not locks: a reconcile that finds either one runs `Deploy` again. For example, if the watcher restarts right after the `Pending` write, the object keeps `Pending` and an old `observedGeneration`. The new watcher lists it, the generation check fails, and the reconcile resumes the deployment, which is why `Deploy` must be safe to run twice. Add a status condition with the error message if your status type has one, so `kubectl get` shows why a deployment failed.

To write a new CRD, scaffold its definition in TypeScript under `api/`. The command is marked alpha, requires a short name, and appends the default domain `pepr.dev` to the group. This example creates the group `cache.pepr.dev`:

```console
$ npx pepr crd create --group cache --version v1alpha1 --kind Memcached --plural memcacheds --short-name mc
```

Render the TypeScript definitions to CRD YAML in `crds/`:

```console
$ npx pepr crd generate
```

To use an existing CRD instead, generate TypeScript types from it with `npx pepr kfc crd <source> <directory>`. Inside actions, the Kubernetes Fluent Client reads and writes other objects, for example `K8s(kind.ConfigMap).Apply({...})`, which uses server-side apply (the API server merges your fields into the stored object). Every object your callbacks touch needs RBAC; see [Secure a Module](#secure-a-module).

### Recover From Dropped Watch Connections

A watch is a long-lived connection to the API server, and connections drop. These environment variables on the watcher control how it recovers. Set them in `package.json` under `env` or in the chart's values:

| Variable | Default | What it controls |
|---|---|---|
| `PEPR_RESYNC_FAILURE_MAX` | `5` | Failed resync intervals before the watch is re-established with a relist |
| `PEPR_RESYNC_DELAY_SECONDS` | `5` | How often the watcher checks whether its connection needs re-establishing |
| `PEPR_LAST_SEEN_LIMIT_SECONDS` | `300` | Seconds without an event before the watch is re-established |
| `PEPR_RELIST_INTERVAL_SECONDS` | `600` | Seconds between full relists that catch missed events |

A relist re-reads objects so the watcher eventually sees a missed event. It does not run your logic again on a timer when nothing changed. For periodic work, use `OnSchedule` on a capability (`every`, `unit`, and optionally `startTime` and `completions`). Schedules run in the watcher, are saved so they survive restarts, and are meant for intervals of 30 seconds or longer. Make scheduled jobs idempotent.

### Share State With the Store

Each capability has a `Store`: a key-value API like the browser's `localStorage` (`getItem`, `setItem`, `setItemAndWait`, `removeItem`, `clear`, `subscribe`). All of a module's pods share it, and a `PeprStore` custom resource in `pepr-system` holds the data. Pepr batches writes and patches them every 4 seconds (4000 ms), and the last write in an interval wins. The Store is eventually consistent, not transactional. Use it for small shared values, not as a database. Set `PEPR_STORE_REDACT_VALUES` to `true` to keep stored values out of the logs.

## How the Runtime Works

You can operate Pepr without reading its source, but a few mechanisms explain most of its behavior in production.

- **The admission server** is a Node.js web server built with Express. It serves HTTPS on port 3000, with the routes `/healthz`, `/metrics`, `/mutate/<token>`, and `/validate/<token>`. The token is a random value generated at build time and stored in a Secret. A call with the wrong token gets HTTP 401. This is how the server confirms that the caller read the webhook configuration.
- **Request size.** The server's JSON body parser accepts up to 2 MB. An update request carries both the new and the old object, so two very large objects can exceed the limit. The request then fails before any action runs, and the failure policy decides the outcome.
- **The serving certificate** is generated by `pepr build`, signed by a self-signed CA embedded in the webhook configuration, and valid for exactly one year from the build. Nothing in the cluster rotates it. Rebuilding and redeploying generates a new certificate and CA bundle.
- **The module code** is the bundled JavaScript, compressed with gzip, stored in a Kubernetes Secret, and mounted into the controller pods. Kubernetes limits a Secret to 1 MiB, so the build fails when the compressed code is larger. Import only what you use. Libraries the controller image already provides (Pepr itself and the Kubernetes client) are left out of the bundle.
- **The matching engine** checks each binding against each request through a chain of small tests (event, name, kind, namespace, labels, annotations, and others). The first test that fails skips the binding and logs a readable reason at debug level, for example `Binding defines name 'x' but Object carries 'y'.`
- **Security defaults.** The controller containers run as non-root (user ID and group ID 65532), drop all Linux capabilities, and do not allow privilege escalation.

## Operate Pepr

Operating a module means knowing what it decides, upgrading it, keeping its privileges small, running it where the network does not reach, and removing it cleanly.

### Monitor Decisions, Logs, and Metrics

Stream the admission decisions of every module, with a check mark or a cross for each mutate and validate:

```console
$ npx pepr monitor
```

To narrow the stream to one module, you need its uuid. List the deployed modules:

```console
$ npx pepr uuid
```

Monitor one module:

```console
$ npx pepr monitor owner-policy
```

`pepr monitor` reads the admission pods' logs, so it shows what the logs record, not an independent audit trail. For the raw logs, select pods by role: `pepr.dev/controller=admission` for mutate and validate, and `pepr.dev/controller=watcher` for watch, reconcile, and schedules. These labels match the pods of every module in the cluster. To see one module's pods only, select `app=pepr-<uuid>` for its admission pods or `app=pepr-<uuid>-watcher` for its watcher pod.

Read the last 100 lines of the admission logs:

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=100
```

Set `LOG_LEVEL` to `debug` in `package.json` under `env` (or in the chart values) to see the matching engine's skip reasons.

The controller exposes Prometheus metrics at `/metrics`. They include `pepr_mutate` and `pepr_validate` (duration summaries), `pepr_mutate_timeouts` and `pepr_validate_timeouts`, `pepr_errors`, `pepr_alerts` (calls with a wrong path token), and the watcher's `pepr_cache_miss` and `pepr_resync_failure_count`. Enable `admission.serviceMonitor.enabled` in the chart when your cluster runs the Prometheus Operator; [the Prometheus manual](/docs/prometheus/) covers scraping and alerting.

The metrics do not show three things, so track them yourself:

- **Certificate expiry.** Record each module's build date, and rebuild before a year passes.
- **Real enforcement.** The readiness probe calls `/healthz`, which always returns `OK`. A pod that is "Ready" proves the process is running, not that your policy works. On a schedule, apply a known-bad object in a test namespace and confirm that it is denied.
- **Each module's failure policy.** Know which of your modules fail open and which fail closed.

### Upgrade

A module pins its Pepr version in `package.json`, and the build writes the matching controller image into the manifests. To upgrade, change the `pepr` dependency version, run `npm install`, rebuild, read the diff of the generated files, and apply it like any other change. `npx pepr update` changes the version and refreshes template files, but the project does not recommend it for production modules. Use pull requests from a dependency-update bot such as Renovate or Dependabot instead, so someone reviews every version change. Read the release notes first: 2.0.0, for example, removed the `pepr format` command. Each rebuild also renews the one-year certificate.

Modules are independent. Each has its own webhooks, Deployments, and Store, and can run a different Pepr version from the others in the same cluster.

### Secure a Module

- **Use scoped RBAC.** The default `rbacMode` is `admin`, which binds the controller's service account to cluster-admin permissions; the project marks it as for demos and proofs of concept only. `scoped` generates only the permissions your bindings need. The admission path needs no extra RBAC to mutate or validate the incoming object. A callback that reads or writes *other* objects does: add those rules to `pepr.rbac` in `package.json` and rebuild. After you deploy, read the result:

  ```console
  $ kubectl get clusterrole pepr-owner-policy -o yaml
  ```

- **Fail closed for security controls**, with `onError: reject`, and spread the admission replicas across nodes.
- **Keep admission actions small and fast.** Code in a module runs in the API server's write path with the controller's privileges, and every dependency you import runs there too.
- **Restrict network access** from the `pepr-system` pods with a NetworkPolicy that allows only what the callbacks need.
- **Treat build flags as trusted input.** `--custom-image` and `--registry-info` are passed to `docker` commands. Set them in CI, never from user-supplied values.
- **Verify releases.** Pepr's npm releases carry provenance (signed build information) that you can check with npm's tooling; the project's provenance guide covers it.

[The Kubernetes Security manual](/docs/kubernetes_security/) covers RBAC and the admission chain in general.

### Run Disconnected

A built module needs no network access at runtime beyond the cluster: the code is in a Secret, and the controller image is the only download. For a disconnected cluster, build on a connected machine, package with Zarf as shown in [With Zarf for Disconnected Clusters](#with-zarf-for-disconnected-clusters), carry the package across, and deploy it. Zarf pushes the controller image to the in-cluster registry and rewrites the image reference. If you mirror images yourself instead, build with `-i registry.example.test/pepr/controller:v2.0.9` so the manifests point at your mirror. Development needs npm access for `npx` and the dependencies, so run `pepr init` and `pepr build` on the connected side.

### Remove a Module

Pepr has no uninstall command, so you delete a module's objects yourself. The order matters. Delete the webhook configurations first, so the API server stops calling the module. If you delete the pods first, a fail-closed module blocks every covered write until its webhooks are gone.

The generated manifest and the Helm chart each contain the `pepr-system` Namespace. If this is the only module in the cluster, `kubectl delete -f dist/pepr-module-<uuid>.yaml` or `helm uninstall <release>` removes everything, including that namespace. If other modules run in the cluster, do not use either command: deleting the namespace deletes every module in it. Delete this module's objects by name instead. Every name starts with `pepr-<uuid>`.

These commands delete objects. Check the name in each one before you run it.

Delete the webhook configurations, which stops enforcement at once:

```console
$ kubectl delete validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-owner-policy --ignore-not-found
```

That step is also the emergency stop for a module that blocks writes. In an emergency, stop there, and continue with the steps below only when you decommission the module.

If the module uses `Finalize`, finish its cleanup before you delete the watcher. Pepr's watcher is what runs the cleanup and removes the `pepr.dev/finalizer` finalizer, so an object deleted without it stays in `Terminating`. Every Pepr module uses that same finalizer name, so list the objects of each kind this module finalizes that still carry it:

```console
$ kubectl get <kind> -A -o json | jq -r '.items[] | select((.metadata.finalizers // []) | index("pepr.dev/finalizer")) | "\(.metadata.namespace)/\(.metadata.name)"'
```

Delete the objects whose external resources should go while the watcher still runs, or hand them to a replacement controller. Rerun the command until no object that is being deleted still carries the finalizer. An object you keep still carries it and hangs in `Terminating` if someone deletes it after the watcher is gone, so the replacement controller must handle it, or you remove the finalizer once you have cleaned up its external resources yourself. Then delete the Deployments and Services (the watcher ones exist only when the module has watch-path actions):

```console
$ kubectl delete -n pepr-system deployment,service pepr-owner-policy pepr-owner-policy-watcher --ignore-not-found
```

Delete the three Secrets:

```console
$ kubectl delete -n pepr-system secret pepr-owner-policy-api-path pepr-owner-policy-tls pepr-owner-policy-module
```

Delete the service account and the Store's Role and RoleBinding:

```console
$ kubectl delete -n pepr-system serviceaccount/pepr-owner-policy role/pepr-owner-policy-store rolebinding/pepr-owner-policy-store
```

Delete the cluster-wide RBAC:

```console
$ kubectl delete clusterrole/pepr-owner-policy clusterrolebinding/pepr-owner-policy
```

Delete the module's Store and schedule data:

```console
$ kubectl delete -n pepr-system peprstores pepr-owner-policy-store pepr-owner-policy-schedule --ignore-not-found
```

Leave the `pepr-system` namespace and the `PeprStore` CRD in place while any other module uses them.

## When It Breaks

Start every investigation with the admission pods and the webhook configuration, because most admission problems come from one of the two. The webhook configurations are named `pepr-<uuid>`, and the webhook inside them is named `pepr-<uuid>.pepr.dev`.

### A Policy Stopped Enforcing and Nothing Shows an Error

The webhook is failing open. `onError` is `audit` or `ignore`, so the failure policy is `Ignore`. When the call to the webhook fails, the API server admits the write and your actions never run. The likely causes are: the admission pods are down or unreachable, their certificate expired, or a request was over the 2 MB limit.

Check the pods:

```console
$ kubectl get pods -n pepr-system -l pepr.dev/controller=admission
```

Check the failure policy that the cluster actually has:

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[*].failurePolicy}{"\n"}'
```

Restore the pods, and rebuild if the certificate expired. If the policy is a security control, set `onError: reject` and rebuild. You can reproduce this failure in a lab. With `onError: ignore`, scale the admission Deployment to zero with `kubectl scale deployment pepr-owner-policy -n pepr-system --replicas=0`. A ConfigMap that the policy denied a minute earlier is now admitted. Run that command only on a cluster you can throw away.

### Writes Fail With "Failed Calling Webhook"

The error reads `Internal error occurred: failed calling webhook "pepr-<uuid>.pepr.dev"`. The module is fail-closed, and the API server could not get an answer in time. The likely causes are: the admission pods are down or not ready, the action is slower than `webhookTimeout`, or the certificate expired. The webhook covers every namespace except the ignored ones, so this can block writes across the cluster.

Read the admission logs:

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=admission --tail=50
```

Fix the pods or the slow action; move slow work to `Watch` or `Reconcile`. If the certificate expired, see the next entry.

In an emergency, delete the module's webhook configurations so the API server stops calling it. This removes the policy's enforcement until you redeploy, so record that you did it:

```console
$ kubectl delete validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-owner-policy --ignore-not-found
```

To restore enforcement, reapply the complete manifest or chart from the same build.

### Writes Fail Everywhere After About a Year

The serving certificate expired one year after the module was built. The API server's TLS handshake fails, and a fail-closed module blocks every covered write.

Check the certificate's end date:

```console
$ kubectl get secret pepr-owner-policy-tls -n pepr-system -o jsonpath='{.data.tls\.crt}' | base64 -d | openssl x509 -noout -enddate
```

Rebuild and redeploy the whole module, which issues a new certificate and CA bundle.

### A Policy Never Fires

The binding never matched. The causes, most likely first:

1. A filter is narrower than you think (namespace, name, or label).
2. The capability's `namespaces` list excludes the object's namespace.
3. The namespace is listed under `alwaysIgnore`.
4. The capability was never passed to `PeprModule` in `pepr.ts`.

Run with `LOG_LEVEL=debug` and read the skip reason, or run `npx pepr dev` and watch which requests arrive. Confirm that a webhook rule exists for the kind and operation:

```console
$ kubectl get validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-owner-policy -o yaml
```

If the rule is missing, the build did not see the binding. Register the capability and rebuild.

### A Denial Reads "Action Failed With Error: {}"

A validate callback threw an error. The denial is correct, because a validation that throws fails closed, but the error object became `{}` and lost its message. Read the admission log around the time of the denial, where Pepr logs the error, and fix the callback. To avoid the empty text, catch errors inside the callback and return `request.Deny()` with a clear message.

### Two Mutations Change the Same Field

Mutations in one module run in binding order, and the last one to write a field wins without a warning. Across modules, Kubernetes does not guarantee any webhook order. Give each field one owner, merge competing bindings, and add a `Validate` that checks the final value.

### The Operator Misses Changes or Reacts Late

The watch connection dropped and missed events, and the watcher catches up only at the next relist. Check the watcher's logs and the `pepr_resync_failure_count` metric.

Read the last 100 lines of the watcher logs:

```console
$ kubectl logs -n pepr-system -l pepr.dev/controller=watcher --tail=100
```

Lower `PEPR_RELIST_INTERVAL_SECONDS` if late reactions matter. Use `Reconcile` instead of `Watch` for read-modify-write logic. Add an `OnSchedule` job if the operator must apply the desired state again when no event arrives. A watcher that restarts repeatedly is giving up on a watch that keeps failing; check API server load and the network first.

### Callbacks Fail With Forbidden

The module runs with scoped RBAC, and a callback touches a resource that its bindings do not need. The log shows an HTTP 403 Forbidden error naming the verb, resource, and namespace. Add the rule under `pepr.rbac` in `package.json`, rebuild, and redeploy.

### Build Fails With "Module Secret Is Over the 1MB Limit"

The full error reads `Module secret for pepr-<uuid> is over the 1MB limit`. The compressed module code must fit in one Kubernetes Secret, and a large dependency pushed it over. The build prints a size analysis that lists each input file and its size. Read it to find the largest imports. Replace a large library with a smaller one, import a narrower path from it, or move the work to a separate service. Rebuild until the error stops.

### The Controller Crash-Loops on Start

The pod cannot read its TLS or path-token Secret, often because files from two different builds were mixed. Or the module configuration is invalid; for example, an unknown `onError` value fails at startup.

Read the log of the previous container:

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy --previous
```

Reapply the complete manifest from a single build.

## Choosing Pepr

Pepr is one of several ways to put policy in the admission path. The right choice depends on who writes the rules and whether you also need an operator.

| | Pepr | Kyverno | OPA Gatekeeper |
|---|---|---|---|
| Rules written in | TypeScript | Kubernetes resources with CEL (Common Expression Language) expressions | Rego (OPA's policy language), in ConstraintTemplates and Constraints |
| Mutation | Yes, any code | Yes | Yes, through its mutation resources |
| Operators and side effects | Yes: `Watch`, `Reconcile`, `Finalize`, `OnSchedule` | Generate and cleanup policies, no general operator | No |
| Reports on existing resources | No built-in reporting | Yes, PolicyReports | Yes, audit results on Constraints |
| Packaging | One generated module per team or concern | One cluster-wide install | One cluster-wide install |
| Governance | Open source, maintained by Defense Unicorns | CNCF graduated project | Part of the CNCF graduated OPA project |

- Choose **[Kyverno](/docs/kyverno/)** when platform engineers should write policy as YAML without a programming language, and when you want policy reports and a large catalog of ready-made policies.
- Choose **OPA Gatekeeper**, covered in [the OPA manual](/docs/opa/), when you already use Rego elsewhere or want one policy language across Kubernetes and other systems.
- Choose **Pepr** when the rule needs real program logic or lookups across objects, when the same team also needs a small operator, or when your developers already work in TypeScript. The cost: a module is software that you build, test, version, and rebuild at least once a year.

Before you choose any of them, check whether the API server can enforce the rule itself. CRD OpenAPI schemas with CEL validation rules, and the built-in `ValidatingAdmissionPolicy`, enforce simple rules with no webhook to keep running. Pepr also runs alongside the others: each tool registers its own webhooks, so a cluster can run Kyverno for baseline policy and a Pepr module for an operator.

## Quick Reference

| Command | Purpose |
|---|---|
| `npx pepr init` | Scaffold a module (prompts, or `--name`, `--description`, `--uuid`, `--error-behavior`, `--yes`) |
| `npm run k3d-setup` | Create the `pepr-dev` k3d lab cluster |
| `npx pepr dev` | Run the module locally against a cluster with live reload (`--host` for non-k3d) |
| `npx pepr build --rbac-mode scoped` | Bundle and write manifests, Helm chart, and `zarf.yaml` into `dist/` |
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
| `npx pepr update` | Update Pepr and refresh template files (not for production modules) |
| `kubectl delete validatingwebhookconfiguration,mutatingwebhookconfiguration pepr-<uuid>` | Stop the API server calling a module (emergency, or first step of removal) |

| `package.json` `pepr` key | Meaning |
|---|---|
| `uuid` | Module identity; names its resources |
| `onError` | `reject` (failure policy `Fail`), `audit` or `ignore` (`Ignore`) |
| `webhookTimeout` | Seconds the API server waits, 1 to 30; init writes 10 |
| `rbacMode` | `admin` (default, demo only) or `scoped` |
| `rbac` | Extra RBAC rules for callbacks that touch other resources |
| `alwaysIgnore.namespaces` | Namespaces excluded from the webhooks and watches |
| `admission.alwaysIgnore.namespaces` | Namespaces excluded from the webhooks only, used when the top-level list is empty |
| `watch.alwaysIgnore.namespaces` | Namespaces excluded from the watches only, used when the top-level list is empty |
| `env` | Environment variables for the controllers, such as `LOG_LEVEL` |

| Object | Name |
|---|---|
| Webhook configurations, admission Deployment and Service, ServiceAccount, ClusterRole and binding | `pepr-<uuid>` |
| Watcher Deployment and Service | `pepr-<uuid>-watcher` |
| Secrets | `pepr-<uuid>-tls`, `pepr-<uuid>-api-path`, `pepr-<uuid>-module` |
| Store Role, RoleBinding, and `PeprStore` | `pepr-<uuid>-store` |

| Label | Selects |
|---|---|
| `pepr.dev/controller=admission` | Admission pods of every module (mutate, validate) |
| `pepr.dev/controller=watcher` | Watcher pods of every module (watch, reconcile, schedules) |
| `app=pepr-<uuid>` | One module's admission pods |
| `app=pepr-<uuid>-watcher` | One module's watcher pod |
| `pepr.dev/uuid=<uuid>` | One module's Deployments only (its pods and webhook configurations do not carry it) |

## Sources

- [Pepr documentation](https://docs.pepr.dev/): prerequisites, actions, and user guide.
- [Pepr v2.0.9 release](https://github.com/defenseunicorns/pepr/releases/tag/v2.0.9) and [repository](https://github.com/defenseunicorns/pepr): version, release date, controller image, generated object names and labels, the module size check, and the behavior described in How the Runtime Works.
- [Pepr on npm](https://www.npmjs.com/package/pepr): the published 2.0.9 package, its Apache-2.0 license, and its Node.js `engines` requirement.
- [Pepr CLI reference](https://docs.pepr.dev/user-guide/pepr-cli/): `init`, `build`, `deploy`, `dev`, `monitor`, `uuid`, `crd`, `kfc`, and `update` flags, and what `pepr dev` leaves behind.
- [Customization](https://docs.pepr.dev/user-guide/customization/): `package.json` keys, Helm values, watch and reconcile environment variables, and `webhookTimeout` range.
- [RBAC modes](https://docs.pepr.dev/user-guide/rbac/): `admin` versus `scoped` and adding rules.
- [Best practices](https://docs.pepr.dev/reference/best-practices/): high availability, failure policy, logging, the 1 MiB module limit, monitoring, Store intervals, and security.
- [Actions](https://docs.pepr.dev/actions/): `Mutate`, `Validate`, `Watch`, `Reconcile`, and `Finalize` semantics.
- [Store](https://docs.pepr.dev/user-guide/store/) and [OnSchedule](https://docs.pepr.dev/user-guide/onschedule/): shared state and scheduled jobs.
- [Metrics endpoints](https://docs.pepr.dev/user-guide/metrics-endpoints/): the exported Prometheus metrics.
- [Kubernetes dynamic admission control](https://kubernetes.io/docs/reference/access-authn-authz/extensible-admission-controllers/): webhook ordering, `failurePolicy`, and `timeoutSeconds`.
- [CNCF landscape data](https://github.com/cncf/landscape/blob/master/landscape.yml): Pepr is not listed as a CNCF project.

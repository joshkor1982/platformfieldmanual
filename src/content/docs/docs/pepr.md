---
title: "Pepr Field Manual"
description: "Scaffold, build, and deploy Pepr modules that mutate, validate, and reconcile Kubernetes resources in TypeScript, choose their failure policy deliberately, and debug the webhook when admission misbehaves."
sidebar:
  label: "Pepr"
  order: 69
---

Download the [Pepr PDF](/field-manuals/pepr.pdf) for offline use, the [EPUB](/field-manuals/epub/pepr.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#pepr-field-manual).

## About This Manual

This manual covers Pepr, the open source TypeScript framework maintained by Defense Unicorns for writing Kubernetes admission webhooks and operators. It covers scaffolding a module, choosing its failure policy and timeout, building and deploying it, writing mutate, validate, watch, and reconcile actions, testing against a lab cluster, and operating, upgrading, removing, and debugging modules in production. It explains how the runtime works without walking through its source code, and it leaves out WebAssembly helpers and publishing capabilities as npm libraries. Read [the Kubernetes manual](/docs/kubernetes/) and [the Kubernetes Security manual](/docs/kubernetes_security/) first; the second explains the admission chain that Pepr runs in. You need Node.js, npm, Docker, k3d (a tool that runs a small k3s Kubernetes cluster inside Docker), and `kubectl`. You do not need to be a TypeScript expert. To ship your first policy, read [Purpose and Scope](#purpose-and-scope), then [Deploy Pepr](#deploy-pepr) and [Write Actions](#write-actions). If writes are failing or a policy stopped enforcing, go straight to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every command, flag, and default was checked on 2026-12-12 against the official documentation at [docs.pepr.dev](https://docs.pepr.dev/), the v2.0.9 repository tag, the npm registry, and a module scaffolded, built, and rendered with Pepr 2.0.9. The manual was written against **Pepr 2.0.9** (released 2026-12-03), which ships the controller image `ghcr.io/defenseunicorns/pepr/controller:v2.0.9` and declares **Node.js 22.19.0 or newer** in its npm package metadata. Pepr is licensed Apache-2.0. It is not a CNCF project: it does not appear on the CNCF landscape. The Store write interval was updated 2026-12-14 against the Pepr 2.0.9 source. The command additions for building, deploying, and operating modules were checked 2026-12-18 against the v2.0.9 tag, and the UDS commands against UDS CLI 0.43.0 and UDS Core 1.19.0. The `$` is the shell prompt; do not type it.

## Purpose and Scope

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

Check which Pepr version `npx` runs. Inside a module directory, `npx` runs the version pinned in that module's `package.json`. Outside one, it fetches the latest release from npm, which is why the `init` command below pins `pepr@2.0.9`:

```console
$ npx pepr --version
```

List the Pepr commands. Every command also accepts `--help`, which prints its flags and defaults:

```console
$ npx pepr --help
```

Print the flags of one command, here `init`, before you use it:

```console
$ npx pepr init --help
```

Run `npx pepr init` with no flags to answer four prompts (name, description, a unique identifier, and the error behavior), or pass the answers as flags. This command creates a module named `owner-policy` that rejects writes when its actions fail. It also skips the editor launch and `git init`:

```console
$ npx pepr@2.0.9 init --name owner-policy --description "Require owner labels" --uuid owner-policy --error-behavior reject --skip-post-init --yes
```

The `--uuid` value is the module's identity in the cluster, up to 36 characters. Resource names derive from it, such as the Deployment `pepr-owner-policy`. `--skip-post-init` also skips `npm install`, so you install the dependencies yourself.

To answer the questions interactively instead, run `init` with no flags. It asks for the name, the description, the uuid, and the error behavior, prints the `package.json` it will write, and asks you to confirm:

```console
$ npx pepr@2.0.9 init
```

Without `--skip-post-init`, `init` runs `npm install`, runs `git init` with a `main` branch, and opens the folder in VS Code when the `code` command exists. This command creates a module named `label-defaults` that fails open and runs all three steps:

```console
$ npx pepr@2.0.9 init --name label-defaults --description "Add default labels" --uuid label-defaults --error-behavior audit --yes
```

Pepr lowercases the uuid, then accepts only letters, digits, `-`, and `.`, starting and ending with a letter or digit, because the uuid becomes part of Kubernetes object names. The rest of this manual uses the `owner-policy` module.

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

Lint the code before you build. The scaffold ships an ESLint configuration (`eslint.config.mjs`) and ESLint as a development dependency, so this runs the project's own rules over every file except `node_modules` and `dist`. Pepr 2.0.0 removed the old `pepr format` command, and this replaces it:

```console
$ npx eslint .
```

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

For a faster check, print only the failure policy and timeout lines of every webhook in the file, with their line numbers:

```console
$ grep -nE 'failurePolicy|timeoutSeconds' dist/pepr-module-owner-policy.yaml
```

Other useful build flags: `-o` sets the output directory, `-z chart` makes the Zarf package wrap the Helm chart instead of the manifest, `-i <image>` points the Deployments at a mirrored controller image, and `-P <secret>` adds an image pull secret.

The rest of this section shows each build flag on its own. Each one changes only the generated files, so rebuild and read the result before you apply it.

Override the webhook timeout for this build only, here to 5 seconds. The value must be from 1 to 30, and `package.json` keeps its own value:

```console
$ npx pepr build --rbac-mode scoped --timeout 5
```

Write the output to a different directory, for example when you keep builds for two environments side by side:

```console
$ npx pepr build --rbac-mode scoped --output build/owner-policy
```

Make the generated `zarf.yaml` deploy the Helm chart instead of the plain manifest. The Zarf component then installs a Helm release named `pepr-owner-policy`:

```console
$ npx pepr build --rbac-mode scoped --zarf chart
```

Name the Zarf component, the chart release, and the ServiceMonitors yourself instead of using the defaults (`module` for the component and `pepr-<uuid>` for the release):

```console
$ npx pepr build --rbac-mode scoped --zarf chart --custom-name owner-policy
```

Point the Deployments at a controller image in your own registry. Use the full reference, including the tag that matches your Pepr version:

```console
$ npx pepr build --rbac-mode scoped --custom-image registry.example.test/pepr/controller:v2.0.9
```

Use the controller image published in Iron Bank, the hardened container registry of the US Department of Defense, instead of the GitHub Container Registry. The manifests then reference `registry1.dso.mil/ironbank/opensource/defenseunicorns/pepr/controller:v2.0.9`:

```console
$ npx pepr build --rbac-mode scoped --registry "Iron Bank"
```

`--custom-image`, `--registry`, and `--registry-info` conflict with one another, so pass only one of them.

Add an image pull secret to the controller Deployments when the registry needs credentials. The name must be a valid Kubernetes name, and the Secret must exist in `pepr-system` before the pods start; [With `pepr deploy`](#with-pepr-deploy) shows one way to create it:

```console
$ npx pepr build --rbac-mode scoped --custom-image registry.example.test/pepr/controller:v2.0.9 --with-pull-secret registry-credentials
```

Build from a different entry point than `pepr.ts`, for example a second file that loads a smaller set of capabilities. The file must exist:

```console
$ npx pepr build --rbac-mode scoped --entry-point pepr-strict.ts
```

Bake a log level into the generated Deployments. The build reads `LOG_LEVEL` from your shell, and a `LOG_LEVEL` under `env` in `package.json` takes precedence over it:

```console
$ LOG_LEVEL=debug npx pepr build --rbac-mode scoped
```

Build only the bundled JavaScript, with no manifests, chart, or `zarf.yaml`. Use this for a library of capabilities that you publish to npm for other modules to import, not for a module you deploy:

```console
$ npx pepr build --no-embed
```

When a module ships extra files under `includedFiles`, such as WebAssembly, the controller image must contain them. `--registry-info` points the manifests at `<registry>/custom-pepr-controller:<version>`, and when `includedFiles` lists files, it also builds that image with `docker build` and pushes it. It needs Docker and a registry login:

```console
$ npx pepr build --rbac-mode scoped --registry-info registry.example.test/platform
```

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

If the module has watch-path actions, wait for its watcher Deployment as well:

```console
$ kubectl -n pepr-system rollout status deployment/pepr-owner-policy-watcher
```

List this module's Deployments by the uuid label that Pepr puts on them:

```console
$ kubectl get deployments -n pepr-system -l pepr.dev/uuid=owner-policy
```

Each build creates a new self-signed CA (certificate authority, the key that signs the serving certificate), a new serving certificate, and a new webhook path token. Always apply the manifest as a whole, and never mix files from two builds.

Before you apply a new build over a running module, preview the changes. Expect the Secrets, the `caBundle` in each webhook configuration, and the `buildTimestamp` annotation to change on every build; any other change is one you made, so read it:

```console
$ kubectl diff -f dist/pepr-module-owner-policy.yaml
```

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

Print every value the generated chart accepts, with the defaults your build wrote, before you decide what to override:

```console
$ helm show values ./dist/owner-policy-chart
```

Check the chart for template and schema errors:

```console
$ helm lint ./dist/owner-policy-chart -f values.yaml
```

After a rebuild or a change to `values.yaml`, upgrade the release. The new chart carries the new certificate and path token, so the whole module moves to the new build in one step:

```console
$ helm upgrade owner-policy ./dist/owner-policy-chart -f values.yaml
```

Read the values the running release uses:

```console
$ helm get values owner-policy
```

List the release's revisions, so you know which one to return to:

```console
$ helm history owner-policy
```

Roll back to an earlier revision when an upgrade breaks admission. Each revision holds a complete build, so the certificate, path token, and webhook configurations stay consistent:

```console
$ helm rollback owner-policy <revision>
```

### With `pepr deploy`

`npx pepr deploy` builds the module, applies it to the cluster in your kubeconfig, and waits for the `pepr-system` Deployments, all in one step. The project documents it for CI and development, not production. It rebuilds from `package.json` with default build options, so build flags such as `--rbac-mode` do not carry over. This is another reason to keep `rbacMode` in `package.json`.

Deploy to a lab cluster:

```console
$ npx pepr deploy --yes
```

Without `--yes`, `deploy` asks you to confirm that it removes and redeploys the module. Deploy with a controller image from your own registry; `--image` takes the full image reference:

```console
$ npx pepr deploy --image registry.example.test/pepr/controller:v2.0.9 --yes
```

`deploy` writes objects with server-side apply. When another tool changed a field that Pepr manages, the apply stops with a conflict. `--force` takes ownership of those fields and overwrites the other tool's values, so use it only when you know which change you are discarding:

```console
$ npx pepr deploy --force --yes
```

When the controller image sits in a private registry, `deploy` can create the image pull secret in `pepr-system` for you. With `--pull-secret`, it creates only that Secret and then stops; it does not deploy the module. All four registry flags are required. Read the password from an environment variable so it stays out of your shell history:

```console
$ npx pepr deploy --pull-secret registry-credentials --docker-server registry.example.test --docker-username <username> --docker-password "$REGISTRY_PASSWORD" --docker-email <email>
```

Then build with `--with-pull-secret registry-credentials`, as [Build the Module](#build-the-module) shows, and apply the manifest or chart. `pepr deploy` itself rebuilds without that flag, so the Deployments it creates do not reference the Secret.

### With Zarf for Disconnected Clusters

For a disconnected cluster, package the build output with Zarf. The generated `zarf.yaml` lists the controller image and the manifest (or the chart, with `-z chart`), so the package carries everything the module needs.

Create the package from the build directory:

```console
$ uds zarf package create dist --confirm
```

Use the standalone `zarf` CLI instead of `uds zarf` if you have it. Deploy the resulting package with Zarf or include it in a UDS bundle; [the Zarf manual](/docs/zarf/) and [the UDS manual](/docs/uds/) cover both.

The package is named after the module, `pepr-owner-policy`, and takes its version from the `version` field of `package.json` (`0.0.1` in a new scaffold). Zarf writes it to your current directory with the architecture of your machine in its file name. Deploy it to a cluster where Zarf is initialized:

```console
$ uds zarf package deploy zarf-package-pepr-owner-policy-amd64-0.0.1.tar.zst --confirm
```

List the Zarf packages deployed in the cluster to confirm it:

```console
$ uds zarf package list
```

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

The scaffold includes a script that creates a k3d cluster named `pepr-dev`. The script deletes any existing cluster with that name first, so each run starts clean and loses whatever the old cluster held. Create the lab cluster:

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

Run the development session against kind:

```console
$ npx pepr dev --host host.docker.internal --yes
```

`pepr dev` writes a throwaway certificate and key, `insecure-tls.crt` and `insecure-tls.key`, into the module directory, and registers its webhooks with a 30-second timeout so you can pause in a debugger. The scaffold's `.gitignore` already excludes them, along with `dist` and `node_modules`.

Confirm that the mutation ran on the stored ConfigMap. Pepr records each capability's result in an annotation named `<uuid>.pepr.dev/<capability>`, so this prints `owner-policy.pepr.dev/ownership` with the value `succeeded`:

```console
$ kubectl get configmap has-owner -n pepr-demo -o jsonpath='{.metadata.annotations}{"\n"}'
```

Show the label the mutation set or kept:

```console
$ kubectl get configmap has-owner -n pepr-demo --show-labels
```

Test a write against the webhooks without storing anything. A server-side dry run sends the request through every admission webhook that declares no side effects, which Pepr's webhooks do, so the denial comes back while nothing is created:

```console
$ kubectl create configmap dry-run-check -n pepr-demo --from-literal=k=v --dry-run=server
```

If you kept the sample capability in `pepr.ts`, apply the sample objects the scaffold provides to watch it act on them:

```console
$ kubectl apply -f capabilities/hello-pepr.samples.yaml
```

When you finish, delete the lab cluster. This destroys the cluster and everything in it:

```console
$ k3d cluster delete pepr-dev
```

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

Scaffold a cluster-scoped resource instead of a namespaced one with `--scope Cluster`. This example creates the kind `Tenant` in the group `platform.pepr.dev`, with the file `api/v1alpha1/tenant_types.ts`:

```console
$ npx pepr crd create --group platform --version v1alpha1 --kind Tenant --plural tenants --short-name tn --scope Cluster
```

Write the generated CRD YAML to another directory, for example one your deployment pipeline applies:

```console
$ npx pepr crd generate --output deploy/crds
```

Each kind becomes one file named after it in lowercase. Install the `Memcached` CRD in your lab cluster:

```console
$ kubectl apply -f crds/memcached.yaml
```

Confirm that the API server serves the new type:

```console
$ kubectl get crd memcacheds.cache.pepr.dev
```

To use an existing CRD instead, generate TypeScript types from it with `npx pepr kfc crd <source> <directory>`. Inside actions, the Kubernetes Fluent Client reads and writes other objects, for example `K8s(kind.ConfigMap).Apply({...})`, which uses server-side apply (the API server merges your fields into the stored object). Every object your callbacks touch needs RBAC; see [Secure a Module](#secure-a-module).

`pepr kfc` passes its arguments to the Kubernetes Fluent Client command line tool (KFC). The source can be a YAML file, a URL, or the name of a CRD installed in your current cluster. Without `--yes`, it asks first, because it can overwrite files it generated earlier. Generate types from a CRD in the cluster into `generated/`:

```console
$ npx pepr kfc --yes crd certificates.cert-manager.io generated
```

Generate types from a CRD file instead:

```console
$ npx pepr kfc --yes crd ./upstream/widget-crd.yaml generated
```

List the KFC commands and their options:

```console
$ npx pepr kfc --yes
```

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

Confirm that the `PeprStore` CRD is installed. Each module's controller applies it when it starts, and it stays when modules are removed:

```console
$ kubectl get crd peprstores.pepr.dev
```

List the Store objects of every module. Each module has a `pepr-<uuid>-store` object, and a module that uses `OnSchedule` also has a `pepr-<uuid>-schedule` object:

```console
$ kubectl get peprstores -n pepr-system
```

Read one module's stored keys and values. Anyone who can read this object reads the values in plain text, because redaction applies only to logs, so keep secrets out of the Store:

```console
$ kubectl get peprstore pepr-owner-policy-store -n pepr-system -o yaml
```

## Pepr Admission Controller Internals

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

Show a single module's uuid and description, which `pepr uuid` reads from the labels and annotations on its Deployments:

```console
$ npx pepr uuid owner-policy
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

Read one module's admission logs from the last 10 minutes. The admission container is named `server`, and `--prefix` puts the pod name in front of each line, so you can tell the two replicas apart:

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server --prefix --since=10m
```

Follow the same logs live while you reproduce a problem:

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server -f
```

Read the watcher's logs. Its container is named `watcher`:

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy-watcher -c watcher --tail=100
```

The controllers log one JSON object per line. `pepr monitor` keeps only the lines whose message is `Check response`, the admission answer for each request. Filter them yourself with `jq` when you want the raw fields; `fromjson?` skips any line that is not JSON:

```console
$ kubectl logs -n pepr-system -l app=pepr-owner-policy -c server --tail=500 | jq -R -c 'fromjson? | select(.msg == "Check response")'
```

Set `LOG_LEVEL` to `debug` in `package.json` under `env` (or in the chart values) to see the matching engine's skip reasons.

The controller exposes Prometheus metrics at `/metrics`. They include `pepr_mutate` and `pepr_validate` (duration summaries), `pepr_mutate_timeouts` and `pepr_validate_timeouts`, `pepr_errors`, `pepr_alerts` (calls with a wrong path token), and the watcher's `pepr_cache_miss` and `pepr_resync_failure_count`. Enable `admission.serviceMonitor.enabled` in the chart when your cluster runs the Prometheus Operator; [the Prometheus manual](/docs/prometheus/) covers scraping and alerting.

To read the metrics by hand, forward a local port to the admission Deployment. The command keeps running, so use a second terminal for the next step:

```console
$ kubectl -n pepr-system port-forward deployment/pepr-owner-policy 3000:3000
```

Fetch the metrics. The server uses the module's self-signed certificate, so `-k` skips verification for this local check, and `/metrics` needs no token:

```console
$ curl -sk https://localhost:3000/metrics | grep '^pepr_'
```

The watcher serves `/metrics` on the same port. Forward a different local port to it so both forwards can run at once:

```console
$ kubectl -n pepr-system port-forward deployment/pepr-owner-policy-watcher 3001:3000
```

Fetch the watcher's metrics, including `pepr_cache_miss` and `pepr_resync_failure_count`:

```console
$ curl -sk https://localhost:3001/metrics | grep '^pepr_'
```

The metrics do not show three things, so track them yourself:

- **Certificate expiry.** Record each module's build date, and rebuild before a year passes.
- **Real enforcement.** The readiness probe calls `/healthz`, which always returns `OK`. A pod that is "Ready" proves the process is running, not that your policy works. On a schedule, apply a known-bad object in a test namespace and confirm that it is denied.
- **Each module's failure policy.** Know which of your modules fail open and which fail closed.

A server-side dry run makes the enforcement check safe to schedule: the request goes through the webhooks, but nothing is stored even when the policy is broken and admits it. Save an object that your policy must deny as `known-bad-configmap.yaml`, then check that the API server refuses it:

```console
$ kubectl apply -f known-bad-configmap.yaml --dry-run=server
```

A denial is the healthy result. If the command reports the object as created (server dry run), the policy is not enforcing.

### Inspect a Running Module

Logs and metrics tell you what a module decided. The objects in `pepr-system` and the webhook configurations tell you what is deployed, which is where most investigations start.

List every pod in `pepr-system` with the node it runs on. For a fail-closed module, check that its two admission pods sit on different nodes:

```console
$ kubectl get pods -n pepr-system -o wide
```

List one module's admission pods by their `app` label:

```console
$ kubectl get pods -n pepr-system -l app=pepr-owner-policy
```

List the Deployments of every module, with each module's uuid as an extra column:

```console
$ kubectl get deployments -n pepr-system -L pepr.dev/uuid
```

Show which controller image each Deployment runs, which tells you the Pepr version of each module:

```console
$ kubectl get deployments -n pepr-system -o custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[0].image
```

Read a Deployment's replicas, rollout conditions, and recent events in one view:

```console
$ kubectl describe deployment pepr-owner-policy -n pepr-system
```

List recent events in the namespace, oldest first, to catch failed scheduling, image pulls, and probe failures:

```console
$ kubectl get events -n pepr-system --sort-by=.lastTimestamp
```

List the Secrets. Each module has three, named `pepr-<uuid>-tls`, `pepr-<uuid>-api-path`, and `pepr-<uuid>-module`:

```console
$ kubectl get secrets -n pepr-system
```

Pepr modules and other admission tools each register their own webhook configurations. List all of them; Pepr's are named `pepr-<uuid>`:

```console
$ kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

Read the failure policy and timeout of every validating webhook in the cluster in one table. A configuration can hold more than one webhook, so a column can show several values:

```console
$ kubectl get validatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy,TIMEOUT:.webhooks[*].timeoutSeconds
```

Read the same columns for the mutating webhooks:

```console
$ kubectl get mutatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy,TIMEOUT:.webhooks[*].timeoutSeconds
```

Print each webhook of one module on its own line, with its name, failure policy, and timeout:

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{range .webhooks[*]}{.name}{"\t"}{.failurePolicy}{"\t"}{.timeoutSeconds}{"\n"}{end}'
```

Print the rules of the module's validating webhook: the API groups, versions, resources, and operations the API server sends to it:

```console
$ kubectl get validatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[0].rules}{"\n"}'
```

Print the namespace selector, which lists `kube-system`, `pepr-system`, and your `alwaysIgnore` namespaces as the namespaces the webhook never sees:

```console
$ kubectl get mutatingwebhookconfiguration pepr-owner-policy -o jsonpath='{.webhooks[0].namespaceSelector}{"\n"}'
```

Check the Service endpoints behind the webhook. If no ready address appears, the API server has nowhere to send admission calls:

```console
$ kubectl get endpointslices -n pepr-system -l kubernetes.io/service-name=pepr-owner-policy
```

### Restart Controllers and Change the Log Level

A restart reloads the controller process and rereads the mounted Secrets. It does not renew the certificate, which only a rebuild does. The admission Deployment uses the default rolling update, so with two replicas one pod keeps serving while the other restarts. The watcher Deployment uses the `Recreate` strategy, so its one pod stops before the new one starts; writes are not blocked, but watch reactions pause for that time.

Restart the admission controller:

```console
$ kubectl rollout restart deployment/pepr-owner-policy -n pepr-system
```

Wait for the restart to finish:

```console
$ kubectl rollout status deployment/pepr-owner-policy -n pepr-system
```

Restart the watcher:

```console
$ kubectl rollout restart deployment/pepr-owner-policy-watcher -n pepr-system
```

Wait for the watcher to come back:

```console
$ kubectl rollout status deployment/pepr-owner-policy-watcher -n pepr-system
```

List the environment variables the admission controller runs with, including `LOG_LEVEL` and `PEPR_WATCH_MODE`:

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system --list
```

Turn on debug logging for a running module while you investigate. This changes the live Deployment and starts a rollout. The next apply of the manifest, chart, or package sets the value back, so make a lasting change in `package.json` under `env` or in the chart values:

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system LOG_LEVEL=debug
```

Return to the default level when you finish:

```console
$ kubectl set env deployment/pepr-owner-policy -n pepr-system LOG_LEVEL=info
```

### Upgrade

A module pins its Pepr version in `package.json`, and the build writes the matching controller image into the manifests. To upgrade, change the `pepr` dependency version, run `npm install`, rebuild, read the diff of the generated files, and apply it like any other change. `npx pepr update` changes the version and refreshes template files, but the project does not recommend it for production modules. Use pull requests from a dependency-update bot such as Renovate or Dependabot instead, so someone reviews every version change. Read the release notes first: 2.0.0, for example, removed the `pepr format` command. Each rebuild also renews the one-year certificate.

Pin the new version exactly, as the scaffold does, so every build of the module uses the same Pepr release:

```console
$ npm install --save-exact pepr@<version>
```

Confirm which Pepr version the module now resolves:

```console
$ npm ls pepr
```

`pepr update` installs the latest release with `npm install pepr@latest`, which writes a version range rather than an exact pin. To change only the version and leave your files alone, skip the template refresh:

```console
$ npx pepr update --skip-template-update --yes
```

The full update also rewrites the generated template files: `.prettierrc`, `tsconfig.json`, the two files under `.vscode`, and the sample capability and its samples file if they still exist. Commit your work first, because it overwrites any edits to those files. It asks for confirmation:

```console
$ npx pepr update
```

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

### Watch Pepr on a UDS Core Cluster

On a cluster that runs UDS Core, the platform's policy engine and the UDS Operator are one Pepr module with the uuid `uds-core`. In UDS Core 1.19.0 that module runs Pepr 2.0.7 with `onError: reject`, so its webhooks fail closed. Everything earlier in this section applies to it: its admission Deployment is `pepr-uds-core`, its watcher is `pepr-uds-core-watcher`, and its webhook configurations are named `pepr-uds-core`. The `uds` commands below need the UDS CLI; the flags shown are those of UDS CLI 0.43.0. [The UDS manual](/docs/uds/) covers the policies, the operator, and exemptions in depth.

List the UDS Core controller pods: two admission pods and one watcher:

```console
$ kubectl get pods -n pepr-system
```

UDS Core adds a second webhook to each configuration for the `istio-system` namespace, with failure policy `Ignore`, and excludes that namespace from the main webhook. Print both webhooks with their policies and timeouts:

```console
$ kubectl get validatingwebhookconfiguration pepr-uds-core -o jsonpath='{range .webhooks[*]}{.name}{"\t"}{.failurePolicy}{"\t"}{.timeoutSeconds}{"\n"}{end}'
```

`uds monitor pepr` reads the UDS Core controller logs, both admission and watcher, and sorts them into streams. With no stream named, it prints admission decisions and operator events together:

```console
$ uds monitor pepr
```

Show the UDS Operator's work: `Package` processing, status updates, and errors. These come from the watcher:

```console
$ uds monitor pepr operator
```

Show every policy decision, allowed, denied, and mutated:

```console
$ uds monitor pepr policies
```

Show only the requests the policies allowed:

```console
$ uds monitor pepr allowed
```

Show only the requests the policies denied, with the reason for each:

```console
$ uds monitor pepr denied
```

Show only the mutations, the changes the policies made to objects before they were stored:

```console
$ uds monitor pepr mutated
```

Show the denials together with the operator's errors, the view to start from when something is not working:

```console
$ uds monitor pepr failed
```

Each stream prints the logs it has and exits. Add `--follow` to keep streaming new events:

```console
$ uds monitor pepr denied --follow
```

Limit a stream to recent events and add a timestamp to each line. `--since` takes a duration such as `5m` or `2h`:

```console
$ uds monitor pepr denied --since 10m --timestamps
```

Limit a stream to one namespace:

```console
$ uds monitor pepr policies -n podinfo
```

Print the raw JSON log lines instead of the formatted view, for example to save them or filter them with `jq`:

```console
$ uds monitor pepr operator --since 30m --json
```

UDS Core exempts a workload from named policies only through an `Exemption` resource. List every exemption in the cluster:

```console
$ kubectl get exemptions -A
```

Exemptions belong in the `uds-policy-exemptions` namespace by default. Show which policies each one waives and which workloads it matches; `matcher.name` is a regular expression, so a value such as `.*` matches every pod in the namespace:

```console
$ kubectl get exemptions -n uds-policy-exemptions -o custom-columns=NAME:.metadata.name,POLICIES:.spec.exemptions[*].policies,NAMESPACE:.spec.exemptions[*].matcher.namespace,MATCH:.spec.exemptions[*].matcher.name
```

Read one exemption in full, including the `title` and `description` that record why it exists:

```console
$ kubectl get exemption <name> -n uds-policy-exemptions -o yaml
```

To see the policy engine at work, submit a pod that breaks a policy on purpose. Save this pod, which asks for privileged mode, and set `namespace` to an existing application namespace (here `podinfo`):

```yaml
# privileged-pod.yaml
apiVersion: v1
kind: Pod
metadata:
  name: privileged-test
  namespace: podinfo
spec:
  containers:
    - name: app
      image: registry.example.test/podinfo:6.9.2
      securityContext:
        privileged: true
```

Test it first with a server-side dry run, which runs the policies and stores nothing:

```console
$ kubectl apply -f privileged-pod.yaml --dry-run=server
```

Apply it for real. The API server returns an error naming the webhook `pepr-uds-core.pepr.dev`, and the message says that privilege escalation is disallowed and which setting to change:

```console
$ kubectl apply -f privileged-pod.yaml
```

Confirm that the pod was never created. The command reports that it is not found:

```console
$ kubectl get pod privileged-test -n podinfo
```

Read the policy engine's record of the denial:

```console
$ uds monitor pepr denied --since 5m
```

The fix is to remove `privileged: true` from the workload. An exemption is for a reviewed need, such as a node agent that must run privileged, not for a denial you have not yet understood.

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

Confirm that none of the module's objects remain. Only other modules' objects should be listed:

```console
$ kubectl get deployments,services,secrets,peprstores -n pepr-system
```

When the module is the only one in the cluster, you can replace the by-name steps with one command, after you delete the webhook configurations and finish any finalizer cleanup. This deletes every object in the manifest, including the `pepr-system` namespace:

```console
$ kubectl delete -f dist/pepr-module-owner-policy.yaml
```

For a module installed with Helm that is the only one in the cluster, uninstall the release instead. This also deletes the `pepr-system` namespace:

```console
$ helm uninstall owner-policy
```

## Failure Modes and Fixes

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

Check the watcher pod's restart count. A count that keeps climbing often means the watcher is giving up on its watch and starting over; the previous container's log says why:

```console
$ kubectl get pods -n pepr-system -l app=pepr-owner-policy-watcher
```

Lower `PEPR_RELIST_INTERVAL_SECONDS` if late reactions matter. Use `Reconcile` instead of `Watch` for read-modify-write logic. Add an `OnSchedule` job if the operator must apply the desired state again when no event arrives. A watcher that restarts repeatedly is giving up on a watch that keeps failing; check API server load and the network first.

### Callbacks Fail With Forbidden

The module runs with scoped RBAC, and a callback touches a resource that its bindings do not need. The log shows an HTTP 403 Forbidden error naming the verb, resource, and namespace. Add the rule under `pepr.rbac` in `package.json`, rebuild, and redeploy.

Ask the API server whether the module's service account, which is named `pepr-<uuid>`, may perform the action from the error. It answers `yes` or `no`:

```console
$ kubectl auth can-i list secrets -n pepr-demo --as=system:serviceaccount:pepr-system:pepr-owner-policy
```

Run the same check again after you redeploy to confirm the new rule took effect.

### Build Fails With "Module Secret Is Over the 1MB Limit"

The full error reads `Module secret for pepr-<uuid> is over the 1MB limit`. The compressed module code must fit in one Kubernetes Secret, and a large dependency pushed it over. The build prints a size analysis that lists each input file and its size. Read it to find the largest imports. Replace a large library with a smaller one, import a narrower path from it, or move the work to a separate service. Rebuild until the error stops.

### The Controller Crash-Loops on Start

The pod cannot read its TLS or path-token Secret, often because files from two different builds were mixed. Or the module configuration is invalid; for example, an unknown `onError` value fails at startup.

Read the log of the previous container:

```console
$ kubectl logs -n pepr-system deployment/pepr-owner-policy --previous
```

Read the pods' state, restart count, last termination reason, and events. A missing Secret shows up here as a volume mount error before the process even starts:

```console
$ kubectl describe pod -n pepr-system -l app=pepr-owner-policy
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
| `npx pepr --version` and `npx pepr <command> --help` | Print the Pepr version `npx` runs, or one command's flags |
| `npx eslint .` | Lint the module with the scaffold's ESLint rules |
| `npx pepr build --custom-name <name>` | Name the Zarf component, chart release, and ServiceMonitors |
| `npx pepr build --registry "Iron Bank"` | Use the controller image from Iron Bank |
| `npx pepr build --with-pull-secret <secret>` | Reference an image pull secret in the Deployments |
| `npx pepr build --entry-point <file>` | Build from an entry point other than `pepr.ts` |
| `npx pepr build --no-embed` | Bundle the code only, for a capability library |
| `npx pepr deploy --force --yes` | Take ownership of fields another tool changed |
| `npx pepr deploy --pull-secret <name>` with the four `--docker-*` flags | Create only an image pull secret in `pepr-system` |
| `npx pepr update --skip-template-update --yes` | Update Pepr without rewriting template files |
| `npx pepr crd generate --output <dir>` | Write generated CRD YAML to another directory |
| `npx pepr kfc --yes crd <source> <dir>` | Generate types from a CRD file, URL, or cluster CRD name |
| `kubectl rollout restart deployment/pepr-<uuid> -n pepr-system` | Restart a module's admission controller |
| `kubectl set env deployment/pepr-<uuid> -n pepr-system LOG_LEVEL=debug` | Turn on debug logging until the next apply |
| `kubectl -n pepr-system port-forward deployment/pepr-<uuid> 3000:3000` | Reach `/metrics` at `https://localhost:3000` |
| `kubectl apply -f <file> --dry-run=server` | Run a write through admission without storing it |
| `uds monitor pepr [operator, policies, allowed, denied, mutated, failed]` | UDS Core streams; add `--follow`, `--since`, `--timestamps`, `--json`, or `-n` |
| `kubectl get exemptions -A` | List UDS Core policy exemptions |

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

| Container | Runs in |
|---|---|
| `server` | Admission pods (`kubectl logs ... -c server`) |
| `watcher` | Watcher pod (`kubectl logs ... -c watcher`) |

## Sources

- [Pepr documentation](https://docs.pepr.dev/): prerequisites, actions, and user guide.
- [Pepr v2.0.9 release](https://github.com/defenseunicorns/pepr/releases/tag/v2.0.9) and [repository](https://github.com/defenseunicorns/pepr): version, release date, controller image, generated object names and labels, the module size check, and the behavior described in Pepr Admission Controller Internals.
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
- [Pepr CLI source at v2.0.9](https://github.com/defenseunicorns/pepr/tree/v2.0.9/src/cli) and [module templates](https://github.com/defenseunicorns/pepr/tree/v2.0.9/src/templates): every command and flag, the `--timeout` range, the `--registry-info` image build, `--pull-secret` behavior, the files `pepr update` rewrites, the scaffold's ESLint configuration, `.gitignore`, and `k3d-setup` script.
- [Pepr generated objects at v2.0.9](https://github.com/defenseunicorns/pepr/tree/v2.0.9/src/lib/assets): container names, Deployment strategies, the Service ports, the webhook `sideEffects` setting, additional webhooks, the `LOG_LEVEL` build input, and the generated `zarf.yaml`.
- [Kubernetes Fluent Client CLI at v3.12.8](https://github.com/defenseunicorns/kubernetes-fluent-client/blob/v3.12.8/src/cli.ts), the version Pepr 2.0.9 depends on: the sources `kfc crd` accepts.
- [UDS CLI `uds monitor pepr` reference at v0.43.0](https://github.com/defenseunicorns/uds-cli/blob/v0.43.0/docs/reference/commands/uds_monitor_pepr.md): the streams and the `--follow`, `--since`, `--timestamps`, `--json`, and `--namespace` flags.
- [UDS Core v1.19.0 repository](https://github.com/defenseunicorns/uds-core/tree/v1.19.0): the `uds-core` module uuid, its Pepr version and `onError` setting, the `istio-system` additional webhook, the `Exemption` schema, and the privileged pod policy.
- [Zarf `package deploy` reference at v1.1.0](https://github.com/zarf-dev/zarf/blob/v1.1.0/site/src/content/docs/commands/zarf_package_deploy.md), the Zarf version UDS CLI 0.43.0 embeds: the package file name and `--confirm`.
- [kubectl reference](https://kubernetes.io/docs/reference/kubectl/kubectl/): `diff`, `rollout`, `set env`, `port-forward`, `auth can-i`, and `--dry-run=server`.

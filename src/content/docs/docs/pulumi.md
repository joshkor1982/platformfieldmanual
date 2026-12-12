---
title: "Pulumi Field Manual"
description: "Provision infrastructure from real code with Pulumi: projects and stacks, state backends for disconnected work, config and secrets, previews and updates, import, policy as code, and testing."
sidebar:
  label: "Pulumi"
  order: 32
---

Download the [Pulumi PDF](/field-manuals/pulumi.pdf) for offline use, the [EPUB](/field-manuals/epub/pulumi.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#pulumi-field-manual).

## About This Manual

This manual covers the Pulumi command line in daily work: projects and stacks, where state lives and how to run disconnected from Pulumi's hosted service, config and secrets, the resource model, the preview and update cycle, importing and refreshing existing infrastructure, policy as code, and testing a program before it touches a cloud account. Examples use **TypeScript**, Pulumi's most common language and the one its own documentation defaults to; a note marks the few places Python differs. It leaves out writing a Pulumi provider, Pulumi ESC (Environments, Secrets and Configuration, Pulumi's separate secrets and configuration service) beyond what a stack needs from it, and the Automation API (embedding Pulumi inside another program) beyond a mention. You need a shell, an account on the platform you provision (the [AWS manual](/docs/aws/) explains the vocabulary of the most common one), Node.js or Python installed for the examples, and your program in version control (see [the Git manual](/docs/git/)). This manual is the companion to [the Terraform manual](/docs/terraform/): read that one first if you have not provisioned infrastructure from code before, because this manual assumes you already know what a provider, a resource and a plan-then-apply cycle are, and spends its space on where Pulumi's model differs.

It was written against **Pulumi CLI 3.280.0** (released 2026-12-08) and the **Pulumi Kubernetes provider 4.35.2** (released 2026-12-09), checked against the official Pulumi documentation and release notes on 2026-12-12. Pulumi is not a project of the Cloud Native Computing Foundation (CNCF); it is a product of Pulumi Corporation, a company, distributed under a mixed model this manual's licensing section covers precisely. [Kubernetes manual](/docs/kubernetes/) and [the Helm manual](/docs/helm/) cover the objects and charts this manual's deploy section provisions with Pulumi instead of with `kubectl` or `helm` directly.

## What It Is

Pulumi is an infrastructure as code tool: you describe the infrastructure you want in a program, and Pulumi calls the target platform's API to make reality match, the same contract [Terraform](/docs/terraform/) makes. The difference is the language. Terraform's configuration is HCL, a language built for this one purpose. A Pulumi program is written in a general-purpose language your team may already use daily: TypeScript, JavaScript, Python, Go, C#, Java, or YAML for configuration-only cases. That buys you the host language's tools for free: a real type checker, your editor's autocomplete against the actual provider SDK, loops and functions that are not a templating workaround, and your team's existing test framework.

A small example in TypeScript. This file asks for one storage bucket, the same resource [the Terraform manual](/docs/terraform/#what-it-is) provisions with HCL:

```typescript
import * as aws from "@pulumi/aws";

const logs = new aws.s3.Bucket("logs", {
    bucket: "example-logs",
});

export const bucketName = logs.id;
```

The first `pulumi up` creates the bucket. A second `pulumi up` changes nothing, because the bucket already matches. Delete the block and the next update deletes the bucket. As with Terraform, you write the end state, not the steps; unlike Terraform, that end state is an ordinary program, so `if` statements, loops over an array of environments, and a helper function you wrote are the normal way to vary it, not an escape hatch.

A few ideas carry the rest of this manual:

- **Project**: a directory with a `Pulumi.yaml` file naming the program's runtime (`nodejs`, `python`, `go`, and so on) and its entry point.
- **Stack**: one deployed instance of a project, with its own configuration and its own state. The same project might have `dev` and `prod` stacks.
- **Resource**: one object a provider manages, such as the bucket above. Every resource needs a logical name, unique per resource type within a stack, that Pulumi uses to track it across updates; the resource's real, provider-assigned name is usually different and visible as an output.
- **State**: Pulumi's record of every resource it manages for a stack, and the most recent value of its properties. Functionally the same job Terraform's state file does, stored by a backend.
- **Input and Output**: a resource's constructor arguments are `Input<T>` values, which may be known now or only after a prior resource deploys; a resource's own properties are `Output<T>` values for the same reason. [The Resource Model and Outputs](#the-resource-model-and-outputs) covers what that changes about how you write code.
- **Preview and update**: `pulumi preview` computes and shows the changes; `pulumi up` makes them. The same two-step contract as Terraform's plan and apply.

## Projects and Stacks

A Pulumi project is any directory containing a `Pulumi.yaml` file; `pulumi new` scaffolds one from a template and asks which language runtime to use. The file is small:

```yaml
name: platform-fieldmanual-example
runtime: nodejs
description: A storage bucket, provisioned from TypeScript.
```

A stack is one configured, deployed instance of that project. Create a stack before you run anything, because every `preview` and `up` targets exactly one:

```console
$ pulumi stack init dev
```

List the stacks that exist for this project, with the active one marked:

```console
$ pulumi stack ls
```

Switch the active stack:

```console
$ pulumi stack select dev
```

Each stack keeps its own configuration file, `Pulumi.<stackname>.yaml`, in the project directory. That file is safe to commit: plain values are readable, and anything marked secret is encrypted, which [Config and Secrets](#config-and-secrets) covers. Treat a stack the way you would a Terraform workspace with its own state: a `dev` stack and a `prod` stack for the same project never share resources, and switching stacks before running `pulumi up` is exactly the discipline [the Terraform manual](/docs/terraform/#workspaces) asks of workspaces, for the same reason.

## State and Backends

A backend is where Pulumi stores a stack's state: the same role Terraform's backend block plays. Pulumi has two kinds, and which one you use changes how locking works and what you need to run disconnected.

**Pulumi Cloud** is the default. The first `pulumi login` with no argument signs you into the hosted SaaS at app.pulumi.com (or a self-hosted Pulumi Cloud instance, with `pulumi login <url>`). It stores state, handles encryption for secrets, and resolves concurrent updates through a transactional API: a second `pulumi up` against a stack already updating fails fast with a `409 Conflict`, and `pulumi cancel` clears a stuck update once you confirm the original process is actually gone.

A **self-managed backend** (Pulumi's documentation calls this a "DIY backend") stores state in object storage you run, with no Pulumi Cloud account involved. This is the path for disconnected work, because the local filesystem option needs no network at all:

```console
$ pulumi login file://~/.pulumi-state
```

The same command family covers every self-managed option:

| Backend | Login command |
| --- | --- |
| Local filesystem | `pulumi login file://<path>` (or `pulumi login --local`) |
| AWS S3, or an S3-compatible server such as MinIO | `pulumi login s3://<bucket-name>` |
| Azure Blob Storage | `pulumi login azblob://<container-path>` |
| Google Cloud Storage | `pulumi login gs://<bucket-path>` |
| PostgreSQL | `pulumi login postgres://<user>:<password>@<host>:<port>/<database>` |

Set `PULUMI_BACKEND_URL`, or `backend.url` in `Pulumi.yaml`, so a teammate or a CI job does not need to remember or retype the login target.

:::caution
Self-managed backends lock a stack with lock files in the same storage, not a transactional service. If a process that held a lock dies without releasing it, `pulumi up` fails naming the stale lock; confirm the process is gone, then clear it with `pulumi cancel`. Clearing a lock while that process is still running corrupts the state, the same risk a stuck Terraform state lock carries.
:::

For a site that works disconnected, the local filesystem backend is the only option that needs no network path at all: state is a JSON file tree under the path you chose, and it is yours to back up, version, and carry across the air gap the same way you would carry a Terraform state file. An S3-compatible backend such as MinIO, run on the disconnected network itself, gives you a shared backend without a Pulumi Cloud account; either way, your cloud provider credentials stay local to wherever the CLI runs, regardless of which backend holds the state.

## Config and Secrets

Every stack has a configuration file and a secrets provider, the component that encrypts and decrypts any value you mark secret. Nothing marked secret is ever written as plain text, in configuration or in state.

Set an ordinary configuration value, scoped to the active stack:

```console
$ pulumi config set aws:region us-east-1
```

Set a secret value; the CLI prompts so the value never lands in your shell history:

```console
$ pulumi config set --secret dbPassword
```

Read the config back; secret values print as `[secret]` unless you ask to reveal them:

```console
$ pulumi config get dbPassword --show-secrets
```

Which secrets provider a stack uses depends on its backend. A Pulumi Cloud stack defaults to Pulumi Cloud's own provider, which holds a separate encryption key per stack and performs encryption and decryption through the service. A self-managed backend has no such service to call, so it defaults to the `passphrase` provider: a key derived from a passphrase you supply, which Pulumi then needs on every operation that touches a secret (interactively, or from the `PULUMI_CONFIG_PASSPHRASE` or `PULUMI_CONFIG_PASSPHRASE_FILE` environment variable in automation).

Either backend can instead use a cloud KMS, so Pulumi Cloud itself never sees your plaintext secrets even when it stores your state:

```console
$ pulumi stack change-secrets-provider "awskms://alias/pulumi-stack-key?region=us-east-1"
```

The same command family covers Azure Key Vault (`azurekeyvault://`), Google Cloud KMS (`gcpkms://`), and HashiCorp Vault (`hashivault://`). Changing providers re-encrypts every secret already in the stack's configuration and state, so run it once, deliberately, not as a routine operation. [The Secrets manual](/docs/secrets/) covers choosing and operating a KMS in general; this section is only about which one a Pulumi stack points at.

## The Resource Model and Outputs

Declare a resource by constructing it: a logical name, its arguments, and optional resource options such as what it depends on or which provider instance manages it. Two base kinds exist: a `CustomResource` is one real object a provider manages, and a `ComponentResource` groups several resources (including other components) behind one logical unit, Pulumi's equivalent of a Terraform module, written as a class in the host language instead of a separate directory of files.

The asynchronous part of the model is `Output<T>`. A resource's properties are not available the instant you construct it, because the real value (an auto-generated ID, an assigned IP address) only exists once Pulumi actually creates the resource. Passing one resource's output as another resource's input is how Pulumi learns the dependency between them and orders operations correctly, the same graph Terraform builds from references between resources:

```typescript
import * as aws from "@pulumi/aws";

const bucket = new aws.s3.Bucket("logs");

// Passing bucket.id as an input creates a dependency: Pulumi
// creates the bucket before this object.
const indexObject = new aws.s3.BucketObject("index", {
    bucket: bucket.id,
    content: "<h1>hello</h1>",
    contentType: "text/html",
});

// .apply() transforms an Output once its real value is known.
export const bucketUrl = bucket.id.apply(id => `https://${id}.s3.amazonaws.com/`);
```

`bucket.id` is an `Output<string>`; you cannot read it as a plain string in your program, because at the time the program runs it may not exist yet. `.apply()` schedules a transformation for whenever the value becomes available and returns a new `Output` wrapping the result. The Python SDK's equivalent is `.apply(lambda id: f"https://{id}.s3.amazonaws.com/")` on the same kind of output object; the asynchronous model is identical across languages, only the syntax for the callback changes.

`export` at the top level of a program publishes a stack output, Pulumi's equivalent of a Terraform output block. Read every output:

```console
$ pulumi stack output
```

Read one output as a plain string, for use in a script:

```console
$ pulumi stack output bucketUrl
```

An output constructed from secret values is itself secret and prints as `[secret]`; pass `--show-secrets` to reveal it, the same caution [the Terraform manual](/docs/terraform/#outputs-and-console) gives sensitive outputs.

## Deploy Pulumi

Pulumi is a CLI and a language runtime, not a service with its own install footprint on a cluster, so the usual Helm, manifests, or Compose choice does not apply to Pulumi itself the way it does to a tool like [Cilium](/docs/cilium/) or [Kyverno](/docs/kyverno/); there is no `pulumi-system` namespace to create. What belongs in this section instead is how Pulumi deploys a Kubernetes workload for you, and how to run the CLI itself in CI.

### Deploying a Helm Chart and a Deployment With the Pulumi Kubernetes Provider

The Pulumi Kubernetes provider is a native provider generated from the Kubernetes OpenAPI specification, not a bridge from an existing tool, published as [`@pulumi/kubernetes`](https://www.pulumi.com/registry/packages/kubernetes/) on the Pulumi Registry. Install it into a TypeScript project:

```console
$ npm install @pulumi/kubernetes
```

Deploy a chart the provider renders and applies directly, with no local Helm binary required, pinned to a chart version the same way `helm install --version` pins one:

```typescript
import * as kubernetes from "@pulumi/kubernetes";

const nginx = new kubernetes.helm.v3.Release("nginx", {
    chart: "nginx",
    version: "19.0.2",
    repositoryOpts: {
        repo: "https://charts.bitnami.com/bitnami",
    },
    namespace: "web",
    createNamespace: true,
});
```

`helm.v3.Release` is a `ComponentResource`: Pulumi tracks the chart's rendered resources as children of this one object, so `pulumi destroy` removes them in the right order and `pulumi preview` shows the chart's effect on the cluster like any other diff, not as an opaque `helm upgrade` result.

Deploy a plain Kubernetes object the same way, with the resource's shape following the Kubernetes API directly:

```typescript
import * as kubernetes from "@pulumi/kubernetes";

const app = new kubernetes.apps.v1.Deployment("web-app", {
    metadata: { namespace: "web" },
    spec: {
        selector: { matchLabels: { app: "web-app" } },
        replicas: 3,
        template: {
            metadata: { labels: { app: "web-app" } },
            spec: {
                containers: [{
                    name: "web-app",
                    image: "registry.example.test/web-app:1.4.2",
                    ports: [{ containerPort: 8080 }],
                }],
            },
        },
    },
});
```

Preview, then apply, the same way you would any other Pulumi change:

```console
$ pulumi up
```

The provider reads its target cluster from the same `kubeconfig` and context `kubectl` uses by default, or from an explicit `kubernetes:kubeconfig` configuration value for a provider instance that must point at a specific cluster regardless of the ambient context; set that explicitly whenever a program deploys to a cluster other than whichever one happens to be current when someone runs it.

### Running the Pulumi CLI From a Container for CI

Pulumi publishes the CLI as a container image built on every release, so a CI job needs no separate install step. Pin the tag to the CLI version this manual verified, not `latest`, so an automated run never silently jumps to a newer release:

```console
$ docker run --rm -e PULUMI_ACCESS_TOKEN -v "$(pwd)":/pulumi/projects -w /pulumi/projects pulumi/pulumi:3.280.0 preview
```

The image's entrypoint is the `pulumi` binary itself, so the trailing argument (`preview`, `up`, `destroy`) is the subcommand to run; mount the project directory and pass credentials and the Pulumi access token as environment variables, never baked into the image. The default `pulumi/pulumi` tag is a multi-language image with every supported runtime (around 2 GB); smaller single-language images (`pulumi/pulumi-nodejs`, `pulumi/pulumi-python`, and so on) exist for a pipeline that only ever runs one language, and a `-nonroot` variant of each runs as an unprivileged user rather than root. [The Pipelines manual](/docs/pipelines/) covers wiring this into a CI job with short-lived cloud credentials rather than long-lived access keys.

These two paths are a lab starting point. For production, pin every chart and image to a version your team has reviewed, move secrets into a KMS-backed secrets provider rather than the default passphrase, and decide deliberately whether CI authenticates to Pulumi Cloud or to a self-managed backend before the first real deployment runs unattended.

## Previews and Updates

`pulumi preview` computes what an update would do without touching anything, the same review step [the Terraform manual](/docs/terraform/#plan-and-apply) gives a Terraform plan:

```console
$ pulumi preview
```

Show the full before-and-after diff for every changed resource, not only the summary:

```console
$ pulumi preview --diff
```

Apply the change, with an interactive yes-or-no confirmation after showing the same preview:

```console
$ pulumi up
```

Apply without the confirmation prompt, for automation:

```console
$ pulumi up --yes
```

:::caution
`--yes` applies whatever the preview computes, unreviewed by a human. In automation, pair it with a separate, required review of the program change itself (a pull request), the same discipline [the Terraform manual](/docs/terraform/#plan-and-apply) asks of `-auto-approve`.
:::

Limit an update to one resource and what depends on it, Pulumi's equivalent of Terraform's `-target`:

```console
$ pulumi up --target "urn:pulumi:dev::my-project::aws:s3/bucket:Bucket::logs"
```

Refresh the stack's state from the real infrastructure before computing the diff, so an update does not act on a stale picture of what currently exists:

```console
$ pulumi up --refresh
```

:::caution
`pulumi destroy` deletes every resource the stack manages. There is no undo; the only recovery is rebuilding from the program and restoring any data from backups.
:::

Destroy every resource the stack manages, previewed first like any other update:

```console
$ pulumi destroy
```

## Import and Refresh

**Import** brings a resource that already exists, created by hand or by another tool, under Pulumi's management without recreating it. Supply the resource's type token, its logical name, and its real-world ID:

```console
$ pulumi import aws:s3/bucket:Bucket logs example-logs
```

Pulumi imports the resource into state and prints the matching resource declaration for your language, which you then add to the program; by default it also generates that code for you (`--generate-code=false` to skip it and only update state). Review the generated declaration before you trust it: Pulumi's import reads the resource's current properties literally, which can carry settings you would not have chosen yourself.

**Refresh** reconciles the stack's recorded state with what actually exists, without changing any real infrastructure:

```console
$ pulumi refresh
```

Preview what a refresh would change, without applying it:

```console
$ pulumi refresh --preview-only
```

Refresh updates Pulumi's belief about the world; it does not update your program. A resource that drifted and was then refreshed shows up as a diff on the next `pulumi preview`, because the program still describes the original desired state. Decide which side is the truth, the program or the drifted resource, before running the update that follows a refresh, exactly the decision [the Terraform manual](/docs/terraform/#plan-shows-changes-nobody-made) describes for `-refresh-only`.

## Policy as Code

CrossGuard is Pulumi's policy-as-code framework: a **policy pack**, written in the same language as your infrastructure program, that runs during `preview` and `up` and can block a resource that violates a rule before it is created. It plays the same role as a Sentinel policy set in HashiCorp's commercial products, or an OPA/Rego policy evaluated against a Terraform plan's JSON output, but it runs as part of the Pulumi CLI's own lifecycle rather than as a separate tool reading a plan file afterward.

A short policy pack, written in TypeScript, that denies any S3 bucket without versioning enabled:

```typescript
import { PolicyPack, validateResourceOfType } from "@pulumi/policy";
import * as aws from "@pulumi/aws";

new PolicyPack("s3-versioning", {
    policies: [{
        name: "s3-bucket-versioning-enabled",
        description: "Buckets must have versioning enabled.",
        enforcementLevel: "mandatory",
        validateResource: validateResourceOfType(aws.s3.Bucket, (bucket, args, reportViolation) => {
            if (!bucket.versioning?.enabled) {
                reportViolation("S3 buckets must enable versioning.");
            }
        }),
    }],
});
```

Run an update with the policy pack enforced:

```console
$ pulumi up --policy-pack ./s3-versioning
```

`enforcementLevel: "mandatory"` blocks the update; `"advisory"` reports the violation without blocking it, useful while a new policy is rolling out, the same staged rollout [the Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) recommends for a new admission policy. Pulumi Cloud can also store and apply policy packs and exceptions centrally across every stack that opts in; running a pack locally with `--policy-pack`, as above, needs no Pulumi Cloud account at all.

## Testing

Because a Pulumi program is ordinary code in a general-purpose language, it takes the same three-layer testing strategy any other program does, using your language's existing test framework rather than a Pulumi-specific one.

**Unit tests** mock every provider call and run in memory, in milliseconds, so they are the cheapest check to run on every change. Replace Pulumi's real resource creation with a mock in the test's setup:

```typescript
import * as pulumi from "@pulumi/pulumi";

pulumi.runtime.setMocks({
    newResource: (args) => ({
        id: `${args.name}-id`,
        state: args.inputs,
    }),
    call: (args) => args.inputs,
});
```

With mocks in place, construct the resources under test and assert on their inputs using your normal test framework (Mocha for Node.js, `pytest` for Python); no real cloud call happens, so these tests cannot catch a misconfigured credential or a provider validation error.

**Property tests** run as CrossGuard policies, evaluated against real resource inputs and outputs during an actual `preview` or `up`, so they can check an invariant ("this bucket must not be public") against the true computed values rather than a mock.

**Integration tests** deploy a real, disposable stack, assert on its real outputs (an HTTP health check against the URL a stack output provides, for example), then destroy it. These are the slowest and only tests that catch a genuine provider or platform failure, and the only ones that cost real cloud spend; run them less often than unit tests, and always destroy the stack afterward even when an assertion fails.

## Choosing Pulumi

Reach for Pulumi when your team already owns the target language well: TypeScript or Python expertise transfers directly to writing and reviewing infrastructure, loops and conditionals handle fleets of similar resources without a templating workaround, and your existing test framework and linter apply to infrastructure code with no new tool to learn. Pulumi Cloud's free tier state hosting, built-in secrets encryption, and CrossGuard's in-process enforcement are real conveniences if you are starting from nothing.

Reach for [Terraform](/docs/terraform/) or [OpenTofu](/docs/terraform/#terraform-and-opentofu) when the team writing infrastructure is not primarily a software engineering team, when the provider you need is more current or more complete in the Terraform ecosystem (Pulumi's AWS, Azure and Google Cloud providers are generated by a bridge from the matching Terraform provider's schema, so they typically lag the upstream Terraform provider by a release or two), or when a dedicated configuration language is a feature, not a limitation: HCL cannot accidentally make an HTTP call in the middle of planning, and a reviewer unfamiliar with TypeScript can still read a `.tf` file. OpenTofu adds the further reason of licensing: its Mozilla Public License 2.0 is an OSI-approved open source license with no vendor behind it, where Pulumi's open source core is paired with a venture-backed company's commercial cloud service, discussed precisely below.

Between Terraform and OpenTofu themselves, choose by the criteria [the Terraform manual's comparison table](/docs/terraform/#terraform-and-opentofu) gives; that choice is independent of whether you would otherwise have picked Pulumi, since OpenTofu reads the same HCL Terraform does, not Pulumi's programs.

## Licensing: What Is Open Source and What Is Not

Precision here matters because "Pulumi is open source" and "Pulumi is a commercial product" are both true of different parts of the same project, and the split is not where it is for Terraform.

**Open source, under the Apache License 2.0:** the `pulumi` CLI itself, the deployment engine that computes diffs and orders operations, every language SDK (`@pulumi/pulumi`, the `pulumi` Python package, and so on), and the provider SDKs, including native providers such as `@pulumi/kubernetes` (generated directly from the Kubernetes OpenAPI specification) and bridged providers such as `@pulumi/aws` (generated by the Apache-2.0-licensed `pulumi-terraform-bridge` from the upstream Terraform provider's schema). All of this is free to use, self-host, and modify, with no Pulumi Corporation account required; the self-managed backends in [State and Backends](#state-and-backends) exist specifically so you can run the entire stack without ever creating one.

**Commercial, with a free tier:** Pulumi Cloud, the hosted SaaS covering state storage, the default secrets provider, centrally managed CrossGuard policy packs and exceptions, Pulumi ESC, and Pulumi's AI-assisted features (Pulumi Copilot, Pulumi Agents). Pulumi Corporation also sells a self-hosted version of this same service for organizations that want its features without the SaaS. None of this is required to run Pulumi; it is required only to get the features this section names, the same way GitHub Actions is not required to use Git.

One licensing detail worth naming because it is easy to miss: a bridged provider's generated Pulumi code is Apache 2.0, but it wraps the upstream Terraform provider's own schema and logic, which keeps that provider's own license. [The Terraform manual](/docs/terraform/#terraform-and-opentofu) covers HashiCorp's 2023 move of the Terraform CLI itself to the Business Source License; that change did not touch Terraform providers, which stayed MPL 2.0, so a bridged Pulumi provider for AWS, Azure or Google Cloud rests on MPL 2.0 code either way. Pulumi itself states plainly that it does not and will not depend on Business Source License code, from HashiCorp or anyone else.

## When It Breaks

### `pulumi up` Fails With a 409 Conflict

Symptom: `pulumi up` or `pulumi preview` fails immediately with `[409] Conflict: Another update is currently in progress.`

Cause: Pulumi Cloud's transactional backend saw an update already running against this stack, usually a CI job that is still in flight or one that crashed without releasing its lock. Check for a running update in the Pulumi Cloud web console or CI dashboard before touching anything. If the original process is confirmed gone, clear it:

```console
$ pulumi cancel
```

### A Self-Managed Backend Reports the Stack Is Locked

Symptom: an update against an S3, Azure Blob, GCS, or local file backend fails naming a lock file and the process ID that holds it.

Cause: a self-managed backend has no transactional service, only lock files in the same storage, and a process that held one died without cleaning up. Confirm that process is actually gone (its CI job, its terminal session), then clear the lock the same way:

```console
$ pulumi cancel
```

:::caution
Clearing a lock while the original process is still running corrupts the stack's state. When in doubt, wait for the process to finish rather than cancel it.
:::

### Secrets Cannot Be Decrypted

Symptom: a command that needs a secret fails with a decryption error, or asks for a passphrase you do not have.

Likely causes, in order: the stack uses the `passphrase` provider and `PULUMI_CONFIG_PASSPHRASE` (or the file variant) is not set in this environment; the stack's secrets provider is a cloud KMS and the current credentials cannot reach that key; or the stack was created by someone else with a different passphrase that was never shared. Confirm which provider the stack actually uses:

```console
$ pulumi stack --show-secrets 2>&1 | head -1
```

Set the passphrase in the environment, repair the KMS credentials, or, if the original passphrase is genuinely lost, accept that every secret in that stack must be rotated and re-entered under a new provider; there is no recovery path around a lost passphrase by design.

### A Resource Exists but Pulumi Does Not Know About It

Symptom: `pulumi up` tries to create a resource that already exists, and the provider rejects it with an "already exists" error.

Cause: the resource was created outside Pulumi, or a previous `pulumi up` created it but failed before recording it in state. Import it instead of trying to recreate it:

```console
$ pulumi import <type-token> <logical-name> <resource-id>
```

Review the generated code Pulumi prints before merging it into your program; it reflects the resource's current real settings, not necessarily the settings you intended.

### A Diff Shows a Change You Did Not Make

Symptom: `pulumi preview` reports a change to a property your program's code did not touch.

Cause, most often: drift, a change made directly against the provider's API or console outside Pulumi. Refresh first, without applying, to see what the provider actually reports:

```console
$ pulumi refresh --preview-only
```

If the refresh confirms drift and the program is correct, run `pulumi up` to revert it. If the program itself is wrong (a hardcoded value that should have matched what was already there), fix the program instead and refresh again to confirm the diff disappears.

### A Policy Pack Blocks an Update Unexpectedly

Symptom: `pulumi up --policy-pack <path>` fails with a violation message on a resource you believed was compliant.

Cause, most often: the policy's `validateResource` function reads a property that is still an unresolved `Output` at policy-evaluation time, or the resource's actual configuration genuinely violates the rule and the policy is doing its job. Read the violation message, which names the specific resource and property; if the policy itself is wrong, lower its `enforcementLevel` to `"advisory"` while you fix it, the same staged rollback [the Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) uses for a misbehaving admission policy, rather than disabling the whole pack.

## Quick Reference

| Task | Command |
| --- | --- |
| Create a new project | `pulumi new` |
| Create a stack | `pulumi stack init <name>` |
| Switch stacks | `pulumi stack select <name>` |
| Log into a self-managed backend | `pulumi login file://<path>`, `s3://<bucket>`, `azblob://<container>`, `gs://<bucket>` |
| Set a config value | `pulumi config set <key> <value>` |
| Set a secret | `pulumi config set --secret <key>` |
| Change the secrets provider | `pulumi stack change-secrets-provider <provider-uri>` |
| Preview changes | `pulumi preview` |
| Preview with a full diff | `pulumi preview --diff` |
| Apply changes | `pulumi up` |
| Apply without confirmation | `pulumi up --yes` |
| Refresh state from real infrastructure | `pulumi refresh` |
| Import an existing resource | `pulumi import <type-token> <name> <id>` |
| Read a stack output | `pulumi stack output <name>` |
| Apply with a policy pack | `pulumi up --policy-pack <path>` |
| Clear a stuck update or lock | `pulumi cancel` |
| Destroy a stack's resources | `pulumi destroy` |
| Run the CLI from a container | `docker run --rm -e PULUMI_ACCESS_TOKEN -v "$(pwd)":/pulumi/projects -w /pulumi/projects pulumi/pulumi:<version> <command>` |

| Backend | Login URI scheme | Needs a network path |
| --- | --- | --- |
| Pulumi Cloud | `pulumi login` (no argument) | Yes |
| Local filesystem | `file://<path>` | No |
| AWS S3 / S3-compatible | `s3://<bucket>` | Only to reach the bucket |
| Azure Blob Storage | `azblob://<container>` | Only to reach the container |
| Google Cloud Storage | `gs://<bucket>` | Only to reach the bucket |
| PostgreSQL | `postgres://<user>:<password>@<host>:<port>/<db>` | Only to reach the database |

## Sources

- [Pulumi CLI releases](https://www.pulumi.com/releases/) and [changelog](https://www.pulumi.com/releases/changelog/): CLI version numbers and release dates.
- [Pulumi Kubernetes provider releases](https://github.com/pulumi/pulumi-kubernetes/releases): provider version and release date.
- [Projects](https://www.pulumi.com/docs/iac/concepts/projects/) and [Stacks](https://www.pulumi.com/docs/iac/concepts/stacks/): `Pulumi.yaml`, stack configuration files, and the project-to-stack relationship.
- [State and backends](https://www.pulumi.com/docs/iac/concepts/state-and-backends/): Pulumi Cloud versus self-managed backends, `pulumi login` syntax, and locking behavior.
- [Secrets and secrets providers](https://www.pulumi.com/docs/iac/concepts/secrets/): the passphrase provider, cloud KMS providers, and `pulumi config set --secret`.
- [Inputs and outputs](https://www.pulumi.com/docs/iac/concepts/inputs-outputs/) and [resources](https://www.pulumi.com/docs/iac/concepts/resources/): `Output<T>`, `.apply()`, and the resource dependency graph.
- [Pulumi Kubernetes provider on the Pulumi Registry](https://www.pulumi.com/registry/packages/kubernetes/): the Helm `Release` resource and native Kubernetes resource types used in this manual's deploy section.
- [Pulumi CLI Docker images](https://github.com/pulumi/pulumi-docker-containers): available tags, the slim per-language images, and the nonroot variants.
- [Policy as code with CrossGuard](https://www.pulumi.com/docs/iac/using-pulumi/crossguard/): policy packs, enforcement levels, and `pulumi up --policy-pack`.
- [Testing Pulumi programs](https://www.pulumi.com/docs/iac/using-pulumi/testing/): unit tests with mocks, property tests, and integration tests.
- [Pulumi and open source](https://github.com/pulumi/pulumi) and [`pulumi-terraform-bridge`](https://github.com/pulumi/pulumi-terraform-bridge): the Apache License 2.0 scope and how bridged providers are generated.
- [Pulumi versus Terraform](https://www.pulumi.com/docs/iac/concepts/vs/terraform/): Pulumi's own comparison, read alongside [the Terraform manual's licensing history](/docs/terraform/#terraform-and-opentofu) for the provider licensing detail this manual states independently.

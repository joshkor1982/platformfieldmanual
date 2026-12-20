---
title: "Pulumi Field Manual"
description: "Provision infrastructure from real code with Pulumi: projects and stacks, state backends for disconnected work, config and secrets, previews and updates, import, policy as code, and testing."
sidebar:
  label: "Pulumi"
  order: 50
---

Download the [Pulumi PDF](/field-manuals/pulumi.pdf) for offline use, the [EPUB](/field-manuals/epub/pulumi.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#pulumi-field-manual).

## About This Manual

Use this manual to provision and change infrastructure with the Pulumi command line, from installing it and choosing where state lives to deploying, importing, testing and enforcing policy. Examples use **TypeScript**, with notes where Python differs; you need a shell, Node.js, an account on the platform you provision (the [AWS manual](/docs/aws/) explains the most common one) and your program in version control (see [the Git manual](/docs/git/)). The manual leaves out writing a Pulumi provider, Pulumi ESC (Environments, Secrets and Configuration, a separate Pulumi service) beyond a mention, and the Automation API (a library for running Pulumi from inside another program); if infrastructure as code is new to you, [the Terraform manual](/docs/terraform/) is optional background on providers, resources and the plan-then-apply cycle.

If you need to start a new setup, read [Install the CLI](#install-the-cli) and then [Choose a State Backend](#choose-a-state-backend). If a command fails, go straight to [Failure Modes and Fixes](#failure-modes-and-fixes). The commands you use every day are in [Quick Reference](#quick-reference). The manual was checked against the official Pulumi documentation and release notes on 2026-12-12, for **Pulumi CLI 3.280.0** (released 2026-12-09) and the **Pulumi Kubernetes provider 4.35.2** (released 2026-12-09). Pulumi is not a Cloud Native Computing Foundation (CNCF) project; Pulumi Corporation, a company, makes it and publishes it under a mixed open source and commercial model that [Licensing](#licensing-what-is-open-source-and-what-is-not) explains.

## Purpose and Scope

Pulumi is an infrastructure as code tool. You describe the infrastructure you want in a program, and Pulumi calls the target platform's API to make the real infrastructure match. [Terraform](/docs/terraform/) does the same job. The difference is the language. Terraform uses HCL (HashiCorp Configuration Language), a language built only for this purpose. A Pulumi program uses a general-purpose language: TypeScript, JavaScript, Python, Go, C#, Java, or YAML for programs with no logic. Because of that, you get the language's own tools: a type checker, editor autocomplete against the provider's API, loops and functions, and your team's existing test framework.

Here is a small example in TypeScript. This file asks for one storage bucket, the same resource [the Terraform manual](/docs/terraform/#purpose-and-scope) creates with HCL:

```typescript
import * as aws from "@pulumi/aws";

const logs = new aws.s3.Bucket("logs", {
    bucket: "example-logs",
});

export const bucketName = logs.id;
```

The first `pulumi up` creates the bucket. A second `pulumi up` changes nothing, because the bucket already matches. If you remove the bucket from the program, the next update deletes the bucket. As with Terraform, you write the end state, not the steps. Unlike Terraform, that end state is an ordinary program, so you vary it with normal `if` statements, loops over a list of environments, and functions you write.

The rest of this manual depends on these ideas:

- **Project**: a directory with a `Pulumi.yaml` file. The file names the program's runtime (`nodejs`, `python`, `go`, and so on) and its entry point.
- **Stack**: one deployed copy of a project, with its own configuration and its own state. One project can have a `dev` stack and a `prod` stack.
- **Resource**: one object that a provider manages, such as the bucket above. Every resource has a logical name (`logs` above) that Pulumi uses to track it across updates. Pulumi builds the resource's identity, its URN, from the stack, project, the types of its parent resources, its type and its logical name, and that URN must be unique; two resources of the same type under the same parent need different logical names. The real name the cloud assigns is often different, and you read it from an output.
- **State**: Pulumi's record of every resource a stack manages and the last known values of its properties. A backend stores it.
- **Input and Output**: the arguments you pass to a resource are `Input<T>` values, and the properties a resource gives back are `Output<T>` values. An output may not have a value until the resource exists. [The Resource Model and Outputs](#the-resource-model-and-outputs) shows how this changes the way you write code.
- **Preview and update**: `pulumi preview` computes and shows the changes; `pulumi up` makes them.

If you know Terraform, most of its ideas map directly:

| Terraform | Pulumi |
| --- | --- |
| HCL configuration | A program in a general-purpose language |
| State file and backend block | Stack state in a backend |
| Workspace | Stack |
| Module | `ComponentResource` |
| Output block | Stack output (`export`) |
| `plan` and `apply` | `pulumi preview` and `pulumi up` |
| `-target` | `--target` |
| `-auto-approve` | `--yes` |

The figure shows how these pieces work together during one `pulumi up`.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/pulumi-light.svg" alt="What happens during one pulumi up. Your program, for example index.ts running in Node.js, runs on your machine. 1: as it runs, it declares each resource to the Pulumi engine inside the CLI. 2: the engine reads the stack's last state from the backend, which is a local file:// path, an s3:// bucket or Pulumi Cloud, and diffs the program against it. 3: for each difference the engine asks a provider plugin, such as pulumi-resource-aws, to create, update or delete the resource. 4: the provider calls the platform API with the credentials on your machine. 5: the engine writes the new state back to the backend. The real IDs the platform assigns return to the program as Output values." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/pulumi-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Your program does not create resources itself: it declares them, and the engine decides what to change by comparing them with the stack's state. The provider plugin makes the API calls, so your credentials stay on the machine that runs the CLI.</figcaption>
</figure>

## Deploy Pulumi

Pulumi is a command line tool plus a language runtime. It does not run as a service in a cluster, so there is no Helm chart, manifest or Compose file for Pulumi itself, and no `pulumi-system` namespace. Deploying Pulumi means installing the CLI on a workstation, or running it from a container in a CI (continuous integration) job. To deploy workloads to Kubernetes with Pulumi, see [Deploy to Kubernetes With the Pulumi Kubernetes Provider](#deploy-to-kubernetes-with-the-pulumi-kubernetes-provider) after you know the basics.

### Install the CLI

The official install script downloads the CLI into `~/.pulumi/bin` and adds it to your `PATH`. Install a pinned version on Linux or macOS, so every machine runs the same release:

```console
$ curl -fsSL https://get.pulumi.com | sh -s -- --version 3.280.0
```

On macOS you can use Homebrew instead. Homebrew installs the latest release, not a pinned one:

```console
$ brew install pulumi/tap/pulumi
```

Open a new terminal so it picks up the new `PATH`, then confirm the version:

```console
$ pulumi version
```

The CLI does not include a language runtime. For TypeScript you also need Node.js and npm; for Python you need Python. Before you create a project, log the CLI in to a backend, the place where Pulumi stores what it deployed. [Choose a State Backend](#choose-a-state-backend) explains the choice.

### Run the CLI From a Container for CI

Pulumi publishes the CLI as a container image for every release, so a CI job needs no install step. The image's entrypoint is the `pulumi` binary, so the argument after the image name is the subcommand (`preview`, `up`, `destroy`). Mount the project directory, and pass the Pulumi access token and cloud credentials as environment variables, never inside the image. Pin the tag to a CLI version, not `latest`, so a pipeline never moves to a new release without a change you reviewed:

```console
$ docker run --rm -e PULUMI_ACCESS_TOKEN -v "$(pwd)":/pulumi/projects -w /pulumi/projects pulumi/pulumi:3.280.0 preview
```

Image tags match the CLI version, but Pulumi publishes the image separately from the CLI, and the image for a new release can appear on Docker Hub later. If the pull fails because the tag does not exist yet, use the newest version tag listed on Docker Hub. The program's dependencies must be present in the mounted directory: run `npm install` (or `pulumi install`) as an earlier CI step, or the preview fails with the error in [Pulumi Says the SDK Is Not Installed](#pulumi-says-the-sdk-is-not-installed).

The `pulumi/pulumi` image contains every supported language and is about 2 GB. Smaller single-language images (`pulumi/pulumi-nodejs`, `pulumi/pulumi-python`, and others) are 200 to 300 MB, which matters on a slow or disconnected network. The `pulumi/pulumi` image also has `-nonroot` tags that run as an unprivileged `pulumi` user. [The Pipelines manual](/docs/pipelines/) covers wiring this into a CI job with short-lived cloud credentials instead of long-lived access keys.

Treat both paths as a lab starting point. Before the first unattended production deployment, pin every chart and image to a version your team reviewed, move secrets to a key management service (KMS) (see [Set Config and Secrets](#set-config-and-secrets)), and decide whether CI uses Pulumi Cloud or a self-managed backend.

## Choose a State Backend

A backend is where Pulumi stores a stack's state. Choose it before you create a stack, because every stack lives in one backend. Pulumi has two kinds, and the kind you use changes how locking works and whether you can work without internet access.

**Pulumi Cloud** is the default. Running `pulumi login` with no argument signs you in to the hosted service at app.pulumi.com. To use a self-hosted Pulumi Cloud server, run `pulumi login <url>`. Pulumi Cloud stores state, encrypts secrets, and prevents two updates from running at the same time: if you run `pulumi up` against a stack that is already updating, the second command stops immediately with `[409] Conflict: Another update is currently in progress`.

A **self-managed backend** (the Pulumi documentation calls it a "DIY backend") stores state in storage you run, with no Pulumi Cloud account. Use it for disconnected work. This command stores state on the local filesystem and needs no network:

```console
$ pulumi login file://~/.pulumi-state
```

The same command covers every self-managed option:

| Backend | Login command |
| --- | --- |
| Local filesystem | `pulumi login file://<path>` (`pulumi login --local` is short for `file://~`) |
| AWS S3, or an S3-compatible server such as MinIO | `pulumi login s3://<bucket-name>` |
| Azure Blob Storage | `pulumi login azblob://<container-path>` |
| Google Cloud Storage | `pulumi login gs://<bucket-path>` |
| PostgreSQL | `pulumi login postgres://<user>:<password>@<host>:<port>/<database>` |

To log in to an S3-compatible server on your own network, add the endpoint to the URL. This example uses a lab server without TLS; drop `disableSSL=true` when the server has a certificate:

```console
$ pulumi login "s3://<bucket-name>?endpoint=minio.example.test:9000&disableSSL=true&s3ForcePathStyle=true"
```

Set the `PULUMI_BACKEND_URL` environment variable, or a `backend.url` key in `Pulumi.yaml`, so a teammate or a CI job uses the right backend without retyping the login command. A PostgreSQL login URL contains the database password, so do not type it on a command line or commit it in `Pulumi.yaml`. Set `PULUMI_BACKEND_URL` from your secret store instead.

:::caution
A self-managed backend locks a stack with lock files in the same storage. It has no service that checks whether the lock owner is still alive. If a process dies while it holds a lock, the next `pulumi up` fails with `the stack is currently locked by <n> lock(s)` and lists the process that holds each lock. Confirm that process is gone, then remove the lock with `pulumi cancel`, which deletes every lock file for the stack. If you remove a lock while the process is still running, two updates can write the state at the same time and leave it inconsistent, the same risk as forcing a stuck Terraform state lock.
:::

For a site with no internet access, the local filesystem backend is the only option that needs no network path at all. State is a tree of JSON files under the path you chose. You back it up, version it and carry it across the air gap the same way you would carry a Terraform state file. An S3-compatible server such as MinIO on the disconnected network gives a team a shared backend with no Pulumi Cloud account; [the Object Storage manual](/docs/object_storage/) covers running one. Whichever backend you choose, your cloud credentials stay on the machine where the CLI runs.

State is not the only thing the CLI normally downloads. `pulumi new` fetches its template, `npm install` fetches packages, and the first run of a program fetches each provider plugin (the binary that talks to one platform's API). On a disconnected machine, bring these in from a connected one first. `pulumi new --offline` uses templates already cached on the machine. Install a provider plugin from a file you copied in, for example the AWS plugin:

```console
$ pulumi plugin install resource aws <version> --file <path-to-plugin-tarball>
```

## Create Projects and Stacks

Once the CLI is logged in to a backend, you create a project and at least one stack. A Pulumi project is any directory that contains a `Pulumi.yaml` file. Create one from a template in an empty directory. This command asks for a project name, a stack name and any required settings, creates that first stack, and then installs the program's dependencies:

```console
$ pulumi new aws-typescript
```

The `Pulumi.yaml` file it writes is small:

```yaml
name: platform-fieldmanual-example
runtime: nodejs
description: A storage bucket, provisioned from TypeScript.
```

A stack is one configured, deployed copy of that project. Every `preview` and `up` targets exactly one stack. If you named the first stack `dev`, add a second one for production:

```console
$ pulumi stack init prod
```

List the stacks for this project. The active stack has an asterisk next to its name:

```console
$ pulumi stack ls
```

Switch the active stack:

```console
$ pulumi stack select dev
```

Each stack keeps its own configuration file, `Pulumi.<stackname>.yaml`, in the project directory. You can commit that file: plain values are readable, and values marked secret are encrypted (see [Set Config and Secrets](#set-config-and-secrets)). Each stack has its own state, but separate state does not by itself keep stacks apart. Your accounts, resource names, imports and references decide whether a `dev` stack and a `prod` stack address the same real infrastructure. Give each managed object one owning stack, and use explicit stack references for resources that several stacks share. Check which stack is active before you run `pulumi up`, because the command acts on whichever one is selected.

## Set Config and Secrets

A program usually needs settings that differ per stack, such as a region or a database password. Pulumi stores them in the stack's configuration file. Every stack also has a secrets provider: the component that encrypts and decrypts any value you mark secret. Pulumi encrypts values marked secret wherever it stores them, in configuration and in state, and an output computed from a secret is secret too. Pulumi does not inspect values to decide whether they are sensitive, so a password held in an ordinary string is stored as plain text. Mark every sensitive value secret.

Set an ordinary configuration value for the active stack:

```console
$ pulumi config set aws:region us-east-1
```

Set a secret value. When you leave the value off, the CLI prompts for it, so the value never lands in your shell history:

```console
$ pulumi config set --secret dbPassword
```

List the stack's configuration. Secret values print as `[secret]`:

```console
$ pulumi config
```

Print one value. `pulumi config get` decrypts a secret and prints its plain text, so do not run it where others can read your screen or CI log:

```console
$ pulumi config get dbPassword
```

In the program, read a secret with `requireSecret`, which returns an `Output` that stays secret as it passes into resources:

```typescript
import * as pulumi from "@pulumi/pulumi";

const config = new pulumi.Config();
const dbPassword = config.requireSecret("dbPassword");
```

Pass `dbPassword` to resource arguments as it is. Inside an `.apply()` callback the value is plain text, and Pulumi cannot stop the callback from logging it, writing it to a file or turning it into an ordinary string.

The default secrets provider depends on the backend:

- **Pulumi Cloud stacks** use Pulumi Cloud's own provider. It holds a separate encryption key for each stack, and encryption and decryption happen through the service.
- **Self-managed backends** use the `passphrase` provider. Pulumi derives a key from a passphrase you supply and stores a salt for it as `encryptionsalt` in the stack's configuration file. Pulumi needs the passphrase for every operation that touches a secret. It prompts for it, or reads it from the `PULUMI_CONFIG_PASSPHRASE` or `PULUMI_CONFIG_PASSPHRASE_FILE` environment variable in automation.

Either backend can use a cloud KMS (key management service) instead, so that Pulumi Cloud never sees your plain-text secrets even when it stores your state. This command moves the active stack to an AWS KMS key:

```console
$ pulumi stack change-secrets-provider "awskms://alias/pulumi-stack-key?region=us-east-1"
```

The same command accepts Azure Key Vault (`azurekeyvault://`), Google Cloud KMS (`gcpkms://`) and HashiCorp Vault (`hashivault://`). Changing the provider re-encrypts every secret in the stack's configuration and state. Run it once, when you decide to move, not as a routine task. [The Secrets manual](/docs/secrets/) covers choosing and running a KMS; this section covers only how a Pulumi stack points at one.

## The Resource Model and Outputs

With a stack and its configuration in place, you write the resources. This section explains how a program declares them and how values flow from one resource to another, which is the part of Pulumi that most often confuses new users.

You declare a resource by constructing it with three things: a logical name, its arguments, and optional resource options (for example, an explicit dependency or which provider instance manages it). There are two base kinds of resource:

- A `CustomResource` is one real object that a provider manages, such as a bucket.
- A `ComponentResource` groups several resources, including other components, into one logical unit. You write it as a class in your language.

A resource's properties do not exist the moment you construct it. The real value, such as a generated ID or an assigned IP address, exists only after Pulumi creates the resource. Pulumi represents such a value as an `Output<T>`. When you pass one resource's output as another resource's input, Pulumi learns that the second resource depends on the first and creates them in the right order:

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

`bucket.id` is an `Output<string>`. You cannot use it as a plain string, because when the program runs the bucket may not exist yet. `.apply()` runs your function when the value becomes available and returns a new `Output` that holds the result. In Python the call is `.apply(lambda id: f"https://{id}.s3.amazonaws.com/")`. The model is the same in every language; only the syntax of the function changes.

An `export` at the top level of a program publishes a stack output. Read every output of the active stack:

```console
$ pulumi stack output
```

Read one output as a plain string, for use in a script:

```console
$ pulumi stack output bucketUrl
```

An output built from a secret value is itself secret and prints as `[secret]`. Add `--show-secrets` to `pulumi stack output` to print it, and only where nobody else can read the screen or log.

## Preview and Apply Changes

After you change the program, you review what the change does and then apply it. `pulumi preview` computes what an update would do without changing anything:

```console
$ pulumi preview
```

Show the full before-and-after values for every changed resource, not only the summary:

```console
$ pulumi preview --diff
```

Apply the change. `pulumi up` shows the same preview first and asks for a yes or no confirmation:

```console
$ pulumi up
```

Apply without the confirmation prompt, for automation:

```console
$ pulumi up --yes
```

:::caution
`--yes` applies whatever the preview computes, and no person reviews it. In automation, require a separate review of the program change itself, such as a pull request.
:::

Pulumi identifies each resource by a URN (Uniform Resource Name), a string that joins the stack, project, parent type path, type and logical name, such as `urn:pulumi:dev::my-project::aws:s3/bucket:Bucket::logs`. List the URNs of every resource in the active stack:

```console
$ pulumi stack --show-urns
```

Limit an update to one resource with `--target`. Other resources, including ones that depend on the target, are not updated unless you also pass `--target-dependents`:

```console
$ pulumi up --target "urn:pulumi:dev::my-project::aws:s3/bucket:Bucket::logs"
```

Refresh the stack's state from the real infrastructure before the update computes its changes, so the update does not act on an old picture of what exists:

```console
$ pulumi up --refresh
```

When you no longer need a stack's resources, `pulumi destroy` removes them.

:::caution
`pulumi destroy` deletes every resource the stack manages. There is no undo. To recover, you rebuild from the program and restore any data from backups.
:::

Destroy every resource the stack manages. Pulumi shows a preview first and asks for confirmation:

```console
$ pulumi destroy
```

The stack itself, with its configuration and update history, remains after a destroy. When you no longer need it, remove the empty stack and its `Pulumi.<name>.yaml` file with `pulumi stack remove <name>`.

## Deploy to Kubernetes With the Pulumi Kubernetes Provider

The same preview and update cycle deploys Kubernetes workloads. The Pulumi Kubernetes provider is a native provider: Pulumi generates it from the Kubernetes OpenAPI specification instead of wrapping another tool. It is published as [`@pulumi/kubernetes`](https://www.pulumi.com/registry/packages/kubernetes/) on the Pulumi Registry. [The Kubernetes manual](/docs/kubernetes/) and [the Helm manual](/docs/helm/) explain the objects and charts this section creates. Install the provider into a TypeScript project:

```console
$ npm install @pulumi/kubernetes
```

Install a Helm chart with the `Release` resource. It embeds Helm as a library, so you need no local `helm` binary, and it pins a chart version the way `helm install --version` does. The chart in this example comes from an OCI (Open Container Initiative) registry, which `Release` accepts as an `oci://` URL:

The program first creates the `web` namespace as its own resource, then passes the namespace's `metadata.name` output to the release. That output creates the dependency, so Pulumi creates the namespace before the release. Matching namespace strings typed into two resources create no dependency, and the two could be created in either order. Save this as `index.ts`:

```typescript
import * as kubernetes from "@pulumi/kubernetes";

const ns = new kubernetes.core.v1.Namespace("web", {
    metadata: { name: "web" },
});

const nginx = new kubernetes.helm.v3.Release("nginx", {
    chart: "oci://registry-1.docker.io/bitnamicharts/nginx",
    version: "19.0.2",
    namespace: ns.metadata.name,
});
```

The stack now owns the namespace. Removing it from the program, or running `pulumi destroy`, deletes the namespace and every object in it, including objects created outside Pulumi.

`Release` hands the install, upgrade and removal of the chart's objects to Helm. Pulumi state holds the release, not each Kubernetes object, so a preview shows less detail than it does for other resources, and policy packs do not see the chart's objects. If you need each object as its own Pulumi resource, so that previews show every change and policies check every object, use `kubernetes.helm.v4.Chart` instead. It renders the chart's templates and manages each object as a child resource.

Deploy a plain Kubernetes object the same way. The resource's shape follows the Kubernetes API. Add this Deployment to the end of the same `index.ts`; it reads the namespace from `ns` too:

```typescript
const app = new kubernetes.apps.v1.Deployment("web-app", {
    metadata: { namespace: ns.metadata.name },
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

Preview and apply the namespace, the release and the Deployment:

```console
$ pulumi up
```

By default the provider uses the same kubeconfig file and context that `kubectl` uses. That means the program deploys to whichever cluster is current on the machine that runs it. When a program must always deploy to one specific cluster, set the `kubernetes:kubeconfig` configuration value, or create an explicit provider instance with its own kubeconfig, so the target does not depend on someone's current context.

## Import Existing Resources and Refresh State

Not every resource starts in a Pulumi program. This section covers two ways to bring Pulumi's state in line with the real infrastructure: import a resource Pulumi does not know, and refresh resources it already tracks.

**Import** brings an existing resource, created by hand or by another tool, under Pulumi's management without recreating it. You supply three things: the resource's type token (Pulumi's name for the resource type, such as `aws:s3/bucket:Bucket`), the logical name to give it, and its real ID in the cloud:

```console
$ pulumi import aws:s3/bucket:Bucket logs example-logs
```

Pulumi adds the resource to state and prints a matching resource declaration in your language, which you then add to the program. Pass `--generate-code=false` to skip the code and only update state. Review the generated declaration before you commit it: it copies the resource's current settings, which can include settings you would not have chosen.

Imported resources are protected by default (`--protect` defaults to true). Pulumi refuses to delete a protected resource, so a later `pulumi destroy` or a removal from the program fails until you remove the protection; see [Destroy Fails Because a Resource Is Protected](#destroy-fails-because-a-resource-is-protected).

**Refresh** reads every resource the stack tracks from the provider and updates state to match, without changing any real infrastructure:

```console
$ pulumi refresh
```

See what a refresh would change, without saving it:

```console
$ pulumi refresh --preview-only
```

Refresh changes Pulumi's record of the world; it does not change your program. After you refresh a resource that drifted (changed outside Pulumi), the next `pulumi preview` shows a diff, because the program still describes the original desired state. Without a refresh, an ordinary preview compares the program only with stored state, so it does not see drift at all. Decide which side is correct, the program or the changed resource, before you run the next update.

## Enforce Rules With Policy as Code

Reviews catch some mistakes, but a rule that a program must never break is better checked by a machine on every update. CrossGuard is Pulumi's policy as code framework. You write a **policy pack** in the same language as your program, and it runs during `preview` and `up`. A policy can block a resource that breaks a rule before Pulumi creates it.

CrossGuard does the same job as Sentinel (the policy language in HashiCorp's commercial products), or as an Open Policy Agent (OPA) policy written in its Rego language and run against a Terraform plan's JSON output (see [the OPA manual](/docs/opa/)). The difference is that CrossGuard runs inside the Pulumi CLI during the update, not as a separate tool that reads a plan file afterward.

Create a policy pack from a template in a new directory. The template writes `PulumiPolicy.yaml` and an `index.ts` that holds the policies:

```console
$ pulumi policy new aws-typescript
```

Here is a short policy pack in TypeScript. It denies any S3 bucket ACL (access control list) that makes a bucket readable by anyone:

```typescript
import { PolicyPack, validateResourceOfType } from "@pulumi/policy";
import * as aws from "@pulumi/aws";

new PolicyPack("s3-no-public-acl", {
    policies: [{
        name: "s3-no-public-read-acl",
        description: "Bucket ACLs must not grant public read access.",
        enforcementLevel: "mandatory",
        validateResource: validateResourceOfType(aws.s3.BucketAcl, (bucketAcl, args, reportViolation) => {
            if (bucketAcl.acl === "public-read" || bucketAcl.acl === "public-read-write") {
                reportViolation("S3 bucket ACLs must not be public-read or public-read-write.");
            }
        }),
    }],
});
```

The policy pack is a program too, with its own dependencies. `pulumi policy new` installs them; if you clone or copy a pack, run `pulumi install` in its directory first. Then, from your project directory, run an update with the policy pack enforced:

```console
$ pulumi up --policy-pack ./s3-no-public-acl
```

The `enforcementLevel` decides what a violation does:

| Level | Effect |
| --- | --- |
| `advisory` | Reports the violation as a warning and lets the update continue. |
| `mandatory` | Blocks the update. |
| `remediate` | Changes the resource so it complies. |
| `disabled` | Turns the policy off. |

Start a new policy as `advisory` while you see what it would block, then move it to `mandatory`. [The Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) recommends the same staged rollout for an admission policy. Pulumi Cloud can also store policy packs and exceptions and apply them to every stack that opts in. Running a pack locally with `--policy-pack`, as above, needs no Pulumi Cloud account.

## Test a Program Before It Deploys

A Pulumi program is ordinary code, so you test it with your language's existing test framework. Pulumi supports three kinds of test, from fastest and cheapest to slowest and most realistic.

**Unit tests** replace every provider call with a mock and run in memory, in milliseconds, so you can run them on every change. Set the mocks in the test's setup, before you import the module that declares your resources:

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

With the mocks in place, import the program, then assert on the resources' inputs with your normal test framework (Mocha for Node.js, `pytest` for Python). No real cloud call happens, so these tests cannot catch a wrong credential or a provider validation error.

**Property tests** are CrossGuard policies (see [Enforce Rules With Policy as Code](#enforce-rules-with-policy-as-code)). They run during a real `preview` or `up` and check a rule, such as "this bucket must not be public", against the real computed values instead of a mock.

**Integration tests** deploy a real, temporary stack, check its real outputs (for example, an HTTP request to the URL a stack output gives), and then destroy the stack. Only these tests catch a real provider or platform failure, and only these cost money in the cloud account. Run them less often than unit tests, and always destroy the stack afterward, even when a check fails.

## Licensing: What Is Open Source and What Is Not

Before you depend on Pulumi, know which parts are open source and which are a commercial service. Both "Pulumi is open source" and "Pulumi is a commercial product" are true, of different parts, and the split is not the same as Terraform's.

**Open source, under the Apache License 2.0:** the `pulumi` CLI, the deployment engine that computes diffs and orders operations, every language SDK (`@pulumi/pulumi`, the `pulumi` Python package, and the others), and the providers. That includes native providers such as `@pulumi/kubernetes` and bridged providers such as `@pulumi/aws`, which the Apache-2.0-licensed `pulumi-terraform-bridge` generates from the matching Terraform provider. You can use, self-host and modify all of this with no Pulumi Corporation account. The self-managed backends in [Choose a State Backend](#choose-a-state-backend) let you run everything without one.

**Commercial, with a free tier:** Pulumi Cloud, the hosted service that provides state storage, the default secrets provider, centrally managed policy packs and exceptions, Pulumi ESC, and Pulumi's AI-assisted features. Pulumi Corporation also sells a self-hosted version of the same service. You need none of this to run Pulumi; you need it only for the features this paragraph lists.

A bridged provider's generated Pulumi code is Apache 2.0, but it wraps the upstream Terraform provider's schema and logic, which keep that provider's own license. [The Terraform manual](/docs/terraform/#terraform-and-opentofu) covers HashiCorp's 2023 move of the Terraform CLI to the Business Source License. That change did not affect the major Terraform providers, which stayed under the Mozilla Public License (MPL) 2.0, so a bridged Pulumi provider for AWS or Google Cloud wraps MPL 2.0 code.

## Failure Modes and Fixes

Each entry below starts with what you see, then gives the likely causes, the command that tells them apart, and the fix.

### Pulumi Says the SDK Is Not Installed

Symptom: `pulumi preview` or `pulumi up` fails before it computes anything, with a message that the Pulumi SDK has not been installed and a question about whether you ran `npm install`, or with a failure to load the language plugin.

Cause: the program's dependencies are not in the project directory. This happens after a fresh clone, in a new CI container, or when `node_modules` (or the Python virtual environment) belongs to another directory. Check whether the dependency directory exists:

```console
$ ls node_modules/@pulumi
```

Fix: install the program's dependencies and plugins from the project directory:

```console
$ pulumi install
```

### Pulumi Says No Stack Is Selected

Symptom: a command fails with `no stack selected`, or asks you to choose a stack, often in CI or after `pulumi login` to a different backend.

Cause: the project has no active stack on this machine, or the stack you expect lives in another backend. List the stacks the current backend holds:

```console
$ pulumi stack ls
```

Fix: if the stack is in the list, select it with `pulumi stack select <name>`, or pass `--stack <name>` on each command in CI. If the list is empty, check `pulumi whoami --verbose` (it prints the backend URL) and log in to the backend that holds the stack.

### `pulumi up` Fails With a 409 Conflict

Symptom: `pulumi up` or `pulumi preview` stops immediately with `[409] Conflict: Another update is currently in progress.`

Cause: Pulumi Cloud sees an update already running against this stack. Usually a CI job is still running, or one crashed before it could release the stack. Check the stack's page in the Pulumi Cloud console and your CI dashboard for a running update before you change anything. If an update is still running, wait for it. Only when you confirm the original process is gone, clear it:

```console
$ pulumi cancel
```

If another update is still running when you cancel, that update fails part way, and resources it was changing may need a refresh.

### A Self-Managed Backend Reports the Stack Is Locked

Symptom: an update against an S3, Azure Blob, Google Cloud Storage, or local file backend fails with `the stack is currently locked by <n> lock(s)` and lists the process that holds each lock.

Cause: a process that held the lock died without removing it. A self-managed backend has no service that notices this. Use the process details in the error to confirm that process is gone: check its CI job or its terminal session. Then remove the lock:

```console
$ pulumi cancel
```

:::caution
Removing a lock while the original process is still running lets two updates write the stack's state at the same time, which can leave it inconsistent. If you are not sure, wait for the process to finish.
:::

### Secrets Cannot Be Decrypted

Symptom: a command that needs a secret fails with a decryption error, or asks for a passphrase you do not have.

Likely causes, in order: the stack uses the `passphrase` provider and `PULUMI_CONFIG_PASSPHRASE` (or `PULUMI_CONFIG_PASSPHRASE_FILE`) is not set in this environment; the stack uses a cloud KMS and your current credentials cannot use that key; or someone else created the stack with a passphrase they never shared. Check which provider the stack uses by reading its configuration file:

```console
$ grep -E '^(secretsprovider|encryptionsalt|encryptedkey):' Pulumi.<stackname>.yaml
```

Read the result this way:

- An `encryptionsalt` line, or `secretsprovider: passphrase`, means the `passphrase` provider.
- A `secretsprovider` line with a key URL (such as `awskms://`, `azurekeyvault://`, `gcpkms://` or `hashivault://`) and an `encryptedkey` line mean a cloud KMS or Vault key.
- `secretsprovider: default`, or no line at all, means the backend's default provider (Pulumi Cloud's own provider for a Pulumi Cloud stack).

Fix: set the passphrase variable, or fix the credentials for the KMS key. If the passphrase is lost, no recovery is possible, by design: create new secret values under a new provider and rotate every secret the stack held.

### An Update Was Interrupted and Pulumi Reports Pending Operations

Symptom: after a `pulumi up` was killed (Ctrl+C twice, a CI timeout, a lost connection), the next command warns that the deployment has resources with pending operations, for example `interrupted while creating`.

Cause: the CLI stopped while it waited for the provider to finish a change, so Pulumi does not know whether the change happened. The warning lists each affected resource's URN. Check each one in the provider's console or CLI to see whether it exists and in what state.

Fix: once you know what happened to each resource, first cancel the interrupted update, so the stack is no longer marked as updating. If this fails with `[400] Bad Request: the update has already completed`, ignore the error and continue:

```console
$ pulumi cancel
```

Then refresh the stack. Refresh reads the real state from the provider and clears the pending operations. For a pending create, it asks you, in an interactive terminal, whether the resource was created; give its real ID to import it, or clear the operation if it was never created:

```console
$ pulumi refresh
```

In CI, where no prompt is possible, and only after you confirmed that none of the pending creates produced a real resource, clear them:

```console
$ pulumi refresh --clear-pending-creates --yes
```

If a pending create did produce a real resource, import it instead with `--import-pending-creates`: pass the flag twice, first with the resource's URN and then with its real ID.

### A Resource Exists but Pulumi Does Not Know About It

Symptom: `pulumi up` tries to create a resource that already exists, and the provider rejects it with an "already exists" error.

Cause: someone created the resource outside Pulumi, or an earlier `pulumi up` created it but stopped before recording it in state (see the previous entry). Import it instead of creating it again:

```console
$ pulumi import <type-token> <logical-name> <resource-id>
```

Review the code Pulumi prints before you add it to your program. It shows the resource's current real settings, which may not be the settings you intended.

### Destroy Fails Because a Resource Is Protected

Symptom: `pulumi destroy`, or an update that removes a resource from the program, fails because the resource is marked for protection.

Cause: the resource has the `protect` option set, either in the program or because `pulumi import` protected it by default. Find its URN:

```console
$ pulumi stack --show-urns
```

Fix: if `protect: true` is in the program, remove it and run `pulumi up`. If the protection came from an import, remove it from state, then run the destroy again:

```console
$ pulumi state unprotect "<urn>"
```

### A Diff Shows a Change You Did Not Make

Symptom: `pulumi preview` reports a change to a property your program did not touch.

An ordinary preview compares the program with stored state, so the likely causes are: a provider upgrade changed a default or how a property is computed; a configuration value or dependency the program reads changed; or an earlier refresh recorded drift, a change someone made through the provider's API or console outside Pulumi. To check for drift that state does not record yet, see what the provider reports now, without saving anything:

```console
$ pulumi refresh --preview-only
```

Fix: if the refresh shows drift and the program is correct, read the live state as part of the update, review the preview it shows, and confirm. A plain `pulumi up` does not repair drift that exists only between the live resource and unchanged stored state:

```console
$ pulumi up --refresh
```

If the program is wrong (for example, a fixed value that should match what already exists), fix the program, then refresh again and confirm the diff is gone. If no drift shows, compare provider versions and configuration with the last successful update.

### A Policy Pack Blocks an Update Unexpectedly

Symptom: `pulumi up --policy-pack <path>` fails with a violation on a resource you believed was compliant.

Likely causes, in order: the resource really breaks the rule and the policy is doing its job; the policy reads a property your program does not set the way the policy expects (for example, the setting lives on a separate resource); or the property's value is unknown until the update runs, which a preview cannot check. The violation message names the policy and the resource. Compare it with the resource's planned inputs:

```console
$ pulumi preview --diff --policy-pack <path>
```

Fix: if the resource is wrong, fix the program. If the policy is wrong, set its `enforcementLevel` to `"advisory"` while you correct it, instead of removing the whole pack. [The Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) uses the same approach for an admission policy that blocks too much.

## Choosing Pulumi

Choose Pulumi when your team already knows the target language well. TypeScript or Python skills carry over to writing and reviewing infrastructure. Loops and conditionals handle many similar resources without templates. Your existing test framework and linter work on infrastructure code with no new tool to learn. If you start with nothing, Pulumi Cloud's free tier gives you state hosting and secrets encryption, and CrossGuard runs policies inside the CLI.

Choose [Terraform](/docs/terraform/) or [OpenTofu](/docs/terraform/#terraform-and-opentofu) in these cases:

- The team that writes infrastructure is not mainly a software engineering team.
- The provider you need is more current or more complete in the Terraform ecosystem. Bridged Pulumi providers, such as `@pulumi/aws` and `@pulumi/gcp`, are generated from the matching Terraform provider, so a new upstream feature reaches them only after a new bridged release. Native providers, such as Azure Native and Kubernetes, are generated from the platform's own API specification instead.
- You want a dedicated configuration language. HCL limits what a configuration can do, so there is less logic to review, and a reviewer who does not know TypeScript can still read a `.tf` file.

OpenTofu adds a licensing reason. It uses the Mozilla Public License 2.0, an open source license approved by the OSI (Open Source Initiative), and a foundation governs it instead of a company. Pulumi's open source core comes from a company that also sells a commercial cloud service; [Licensing](#licensing-what-is-open-source-and-what-is-not) shows where that line falls.

To choose between Terraform and OpenTofu themselves, use [the Terraform manual's comparison](/docs/terraform/#terraform-and-opentofu). That choice does not depend on Pulumi, because OpenTofu reads the same HCL as Terraform, not Pulumi programs.

## Quick Reference

| Task | Command |
| --- | --- |
| Install a pinned CLI version | `curl -fsSL https://get.pulumi.com \| sh -s -- --version <version>` |
| Show the CLI version | `pulumi version` |
| Create a new project | `pulumi new <template>` |
| Create a project from cached templates, with no network | `pulumi new <template> --offline` |
| Install program dependencies and plugins | `pulumi install` |
| Install a provider plugin from a file | `pulumi plugin install resource <name> <version> --file <path>` |
| Log in to Pulumi Cloud | `pulumi login` |
| Log in to a self-managed backend | `pulumi login file://<path>`, `s3://<bucket>`, `azblob://<container>`, `gs://<bucket>` |
| Show the current user and backend | `pulumi whoami --verbose` |
| Create a stack | `pulumi stack init <name>` |
| List stacks | `pulumi stack ls` |
| Switch stacks | `pulumi stack select <name>` |
| Set a config value | `pulumi config set <key> <value>` |
| Set a secret | `pulumi config set --secret <key>` |
| List config (secrets hidden) | `pulumi config` |
| Print one config value (secrets decrypted) | `pulumi config get <key>` |
| Change the secrets provider | `pulumi stack change-secrets-provider <provider-uri>` |
| Preview changes | `pulumi preview` |
| Preview with a full diff | `pulumi preview --diff` |
| Apply changes | `pulumi up` |
| Apply without confirmation | `pulumi up --yes` |
| Apply to one resource only | `pulumi up --target <urn>` |
| List resource URNs | `pulumi stack --show-urns` |
| Read stack outputs | `pulumi stack output [<name>]` |
| Refresh state from real infrastructure | `pulumi refresh` |
| Clear pending creates in CI | `pulumi refresh --clear-pending-creates --yes` |
| Import an existing resource | `pulumi import <type-token> <name> <id>` |
| Remove protection from a resource | `pulumi state unprotect <urn>` |
| Create a policy pack | `pulumi policy new <template>` |
| Apply with a policy pack | `pulumi up --policy-pack <path>` |
| Clear a stuck update or lock | `pulumi cancel` |
| Destroy a stack's resources | `pulumi destroy` |
| Remove an empty stack | `pulumi stack remove <name>` |
| Run the CLI from a container | `docker run --rm -e PULUMI_ACCESS_TOKEN -v "$(pwd)":/pulumi/projects -w /pulumi/projects pulumi/pulumi:<version> <command>` |

| Backend | Login URI scheme | Needs a network path |
| --- | --- | --- |
| Pulumi Cloud | `pulumi login` (no argument) | Yes |
| Local filesystem | `file://<path>` | No |
| AWS S3 or S3-compatible | `s3://<bucket>` | Only to reach the bucket |
| Azure Blob Storage | `azblob://<container>` | Only to reach the container |
| Google Cloud Storage | `gs://<bucket>` | Only to reach the bucket |
| PostgreSQL | `postgres://<user>:<password>@<host>:<port>/<db>` | Only to reach the database |

| Secrets provider | Line in `Pulumi.<stack>.yaml` | Needs |
| --- | --- | --- |
| Pulumi Cloud default | none, or `secretsprovider: default` | A Pulumi Cloud login |
| `passphrase` | `encryptionsalt`, sometimes with `secretsprovider: passphrase` | `PULUMI_CONFIG_PASSPHRASE` or `PULUMI_CONFIG_PASSPHRASE_FILE` |
| Cloud KMS or Vault | `secretsprovider: <key-url>` and `encryptedkey` | Credentials that can use the key |

## Sources

- [Pulumi CLI releases](https://www.pulumi.com/releases/) and [changelog](https://www.pulumi.com/releases/changelog/): CLI version numbers and release dates.
- [Pulumi Kubernetes provider releases](https://github.com/pulumi/pulumi-kubernetes/releases): provider version and release date.
- [Download and install Pulumi](https://www.pulumi.com/docs/install/): the install script, the `--version` flag, Homebrew, and `pulumi version`.
- [Projects](https://www.pulumi.com/docs/iac/concepts/projects/), [Stacks](https://www.pulumi.com/docs/iac/concepts/stacks/) and [the stack settings file](https://www.pulumi.com/docs/iac/concepts/projects/stack-settings-file/): `Pulumi.yaml`, stack configuration files, and the `secretsprovider`, `encryptedkey` and `encryptionsalt` keys.
- [State and backends](https://www.pulumi.com/docs/iac/concepts/state-and-backends/) and [Using a DIY backend](https://www.pulumi.com/docs/iac/operations/stack-management/using-a-diy-backend/): Pulumi Cloud versus self-managed backends, `pulumi login` syntax, S3-compatible endpoints, locking, the lock error message, and `pulumi cancel`.
- [Secrets](https://www.pulumi.com/docs/iac/concepts/secrets/) and [secrets providers](https://www.pulumi.com/docs/iac/concepts/secrets/secrets-providers/): the default providers, the passphrase variables, cloud KMS URIs, `pulumi stack change-secrets-provider`, `requireSecret`, and the limits of secret handling inside `apply`.
- [Inputs and outputs](https://www.pulumi.com/docs/iac/concepts/inputs-outputs/) and [resources](https://www.pulumi.com/docs/iac/concepts/resources/): `Output<T>`, `.apply()`, and the resource dependency graph.
- [Resource names](https://www.pulumi.com/docs/iac/concepts/resources/names/): how a URN is built from stack, project, parent types, type and logical name, and why it must be unique.
- [pulumi up](https://www.pulumi.com/docs/iac/cli/commands/pulumi_up/), [pulumi config get](https://www.pulumi.com/docs/iac/cli/commands/pulumi_config_get/), [pulumi import](https://www.pulumi.com/docs/iac/cli/commands/pulumi_import/), [pulumi new](https://www.pulumi.com/docs/iac/cli/commands/pulumi_new/), [pulumi plugin install](https://www.pulumi.com/docs/iac/cli/commands/pulumi_plugin_install/) and [pulumi stack remove](https://www.pulumi.com/docs/iac/cli/commands/pulumi_stack_remove/) command references: `--target`, `--target-dependents`, `--refresh`, `--policy-pack`, import's default protection, `--offline`, `--file`, and stack removal.
- [Interrupted updates](https://www.pulumi.com/docs/iac/operations/troubleshooting/interrupted-updates/): pending operations, `pulumi cancel`, `pulumi refresh`, `--clear-pending-creates` and `--import-pending-creates`.
- [Pulumi Kubernetes provider on the Pulumi Registry](https://www.pulumi.com/registry/packages/kubernetes/) and [Choosing the right Helm resource](https://www.pulumi.com/dev/tutorials/choosing-the-right-helm-resource/): the Helm `Release` and `Chart` resources and native Kubernetes resource types.
- [AWS provider: s3.BucketAcl](https://www.pulumi.com/registry/packages/aws/api-docs/s3/bucketacl/): the resource and `acl` input the policy example checks.
- [Pulumi CLI Docker images](https://github.com/pulumi/pulumi-docker-containers): available images and tags, image sizes, the entrypoint, and the `-nonroot` tags.
- [Policy as code](https://www.pulumi.com/docs/discovery-governance/concepts/policy-as-code/) and [Write a policy pack](https://www.pulumi.com/docs/discovery-governance/guides/write-a-policy-pack/): policy packs, `pulumi policy new`, enforcement levels, and `--policy-pack`.
- [Testing Pulumi programs](https://www.pulumi.com/docs/iac/guides/testing/): unit tests with mocks, property tests, and integration tests.
- [Pulumi repository](https://github.com/pulumi/pulumi) and [`pulumi-terraform-bridge`](https://github.com/pulumi/pulumi-terraform-bridge): the Apache License 2.0 scope and how bridged providers are generated.
- [Pulumi versus Terraform](https://www.pulumi.com/docs/iac/comparisons/terraform/): Pulumi's own comparison, including native versus bridged providers and the license of the CLI and SDKs.

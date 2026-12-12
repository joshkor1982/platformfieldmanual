---
title: "Terraform Field Manual"
description: "Provision infrastructure from code with Terraform or OpenTofu: plan and apply safely, keep state healthy, adopt existing resources, and recover when a run goes wrong."
sidebar:
  label: "Terraform"
  order: 36
---

Download the [Terraform PDF](/field-manuals/terraform.pdf) for offline use, the [EPUB](/field-manuals/epub/terraform.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#terraform-field-manual).

## About This Manual

This manual covers the Terraform command line in daily work: installing it, the init, plan and apply cycle, variables and outputs, state and how to repair it, workspaces, managing a Helm release from Terraform, providers on a disconnected network, and the failures you meet most. It also covers OpenTofu, the open source fork, and says where the two differ. It leaves out writing providers, HCP Terraform, and Terraform Stacks. You need a shell, an account on the platform you provision (the [AWS manual](/docs/aws/) explains the vocabulary of the most common one), and your configuration in version control (see [the Git manual](/docs/git/)).

It was checked against official documentation on 2026-12-09. It was written against **Terraform 1.17** (1.17.3, released 2026-12-02) and **OpenTofu 1.13** (1.13.11, released 2026-11-30). The [Manage a Helm Release From Terraform](#manage-a-helm-release-from-terraform) section pins the [`hashicorp/helm` provider](https://registry.terraform.io/providers/hashicorp/helm/latest) version 3.3.0, checked against the provider's own releases on 2026-12-12. Recent features carry the version that introduced them. Placeholders sit in angle brackets; `<addr>` is a resource address, defined in the next section. If a run failed, go to [When It Breaks](#when-it-breaks). If you are new to Terraform, read [What It Is](#what-it-is) and then [Plan and Apply](#plan-and-apply). For the commands you use every day, go to [Quick Reference](#quick-reference).

## What It Is

Terraform is an infrastructure as code tool. You describe the infrastructure you want (networks, virtual machines, DNS records, storage buckets, firewall rules) in text files, and Terraform calls the platform's API to make the real infrastructure match. The files use HCL, the HashiCorp Configuration Language, and end in `.tf`.

A small example. This file asks for one storage bucket:

```hcl
resource "aws_s3_bucket" "logs" {
  bucket = "example-logs"
}
```

The first `terraform apply` creates the bucket. A second apply changes nothing, because the bucket already matches. Delete the block and the next apply deletes the bucket. You do not write the steps. You write the end state, and Terraform works out the steps.

The rest of this manual uses these terms:

- **Configuration**: the `.tf` files in one directory. Terraform reads them all together as one unit, called the root module.
- **Provider**: a plugin that talks to one API (AWS, Azure, a DNS host, Kubernetes). Terraform downloads providers from a registry at init.
- **Resource**: one object a provider manages, such as the bucket above. Its **address** is its type and name, `aws_s3_bucket.logs`, with a module prefix and an index when it has them: `module.vpc.aws_subnet.a[0]`.
- **Data source**: a read-only lookup of an object that already exists, such as the newest machine image, declared with a `data` block. Terraform reads it but never creates or deletes it.
- **Variable**: an input value the configuration declares with a `variable` block and you set at plan time, such as an instance count. [Pass Values Into a Plan](#pass-values-into-a-plan) shows how.
- **Output**: a value the configuration publishes after apply, such as an IP address, for people and other tools to read.
- **State**: a JSON file that maps each address to the real object's ID and records its last known attributes. Terraform compares configuration, state and the real infrastructure to decide what to change.
- **Backend**: where the state file lives. The default is a local file. Teams keep it in shared storage with locking, so two people cannot write it at once.
- **Plan and apply**: plan computes and shows the changes; apply makes them.
- **Module**: a directory of `.tf` files that other configurations call, like a function.

### Where It Sits: Terraform Provisions, Ansible Configures

Terraform and Ansible split the work. **Terraform provisions**: it creates and deletes the things a platform API exposes, such as the machine, its disk, its network and its DNS name. **Ansible configures**: it logs into the machine Terraform made and manages what runs inside it, such as packages, files, users and services. The [Ansible manual](/docs/ansible/) covers that half.

The hand-off is data. Terraform exposes addresses as outputs (see [Outputs and Console](#outputs-and-console)), and Ansible reads them as inventory. Terraform can pass a first-boot script through cloud-init user data, but keep ongoing configuration out of Terraform. HashiCorp's documentation treats provisioners (`local-exec`, `remote-exec`) as a last resort, because Terraform cannot plan or track what they do.

## Terraform and OpenTofu

OpenTofu is a fork of Terraform: a separate project that started from Terraform's code and accepts the same configuration language. Two tools now read the same `.tf` files, so you need to know which one you run before you copy a command.

**License history.** Terraform was released under the Mozilla Public License 2.0 (MPL 2.0) through version 1.5. On 2023-08-10 HashiCorp moved all future releases to the Business Source License 1.1 (BUSL). BUSL is a source-available license that forbids using the code in a product that competes with HashiCorp. It is not an open source license under the Open Source Initiative's definition. Community members forked the last MPL 2.0 code, first as OpenTF and then as OpenTofu under the Linux Foundation. OpenTofu 1.6.0, its first stable release, shipped on 2024-01-10. The Cloud Native Computing Foundation (CNCF) accepted OpenTofu as a Sandbox project on 2025-04-23. IBM completed its acquisition of HashiCorp on 2025-02-27. Providers were not relicensed: they stay MPL 2.0, and both tools use the same provider binaries.

**Compatibility.** OpenTofu reads the same `.tf` files, uses the same providers and the same state format, and its command line mirrors Terraform's: replace `terraform` with `tofu`. Its migration guide has four steps: back up the state, run `tofu init`, confirm `tofu plan` reports no changes, then apply. The two tools have diverged since the fork, and the differences below decide which commands and features you can use:

| Area | Terraform | OpenTofu |
| --- | --- | --- |
| Binary | `terraform` | `tofu` |
| License | BUSL 1.1 | MPL 2.0 |
| Default registry for `hashicorp/aws` and similar short names | `registry.terraform.io` | `registry.opentofu.org` |
| CLI configuration file | `~/.terraformrc` on Linux and macOS | Its own per-platform location; still reads `~/.terraformrc` on Linux and macOS |
| State encryption | Not built in; encrypt the backend storage | Built-in client-side encryption of state and plan files (1.7) |
| Skipping resources in a plan | `-target` only | `-target` and `-exclude` (1.9) |
| `for_each` on provider blocks | No | Yes (1.9) |
| Variables in module sources | Yes (1.15) | Yes, with early evaluation, also in backend blocks (1.8) |
| Tool-specific files | None | `.tofu` files, which OpenTofu prefers over a `.tf` file of the same name (1.8) |
| Features only one tool has | HCP Terraform integration, Stacks, actions, Terraform Policy (`-policies`, generally available in 1.17) | State encryption, `-exclude`, provider iteration |

Once a configuration uses a feature only one tool has, switching back is a migration, not a binary swap. Unless a step in this manual says otherwise, every command works with either binary.

## Install and Pin Versions

Install one binary per machine and pin the version in the configuration, so a teammate on a different release gets an error instead of a surprise.

HashiCorp publishes packages for apt, dnf and Homebrew on [its install page](https://developer.hashicorp.com/terraform/install). For a server, a container image or a disconnected host, download the release archive and verify it instead. The steps below install Terraform 1.17.3 on Linux x86-64.

Download the archive:

```console
$ curl -LO https://releases.hashicorp.com/terraform/1.17.3/terraform_1.17.3_linux_amd64.zip
```

Download the checksum list for the release:

```console
$ curl -LO https://releases.hashicorp.com/terraform/1.17.3/terraform_1.17.3_SHA256SUMS
```

Check the archive against its checksum, ignoring the platforms you did not download:

```console
$ sha256sum --check --ignore-missing terraform_1.17.3_SHA256SUMS
```

A good archive prints `terraform_1.17.3_linux_amd64.zip: OK`. Any other result means the download is damaged or altered; delete it and download again.

The checksum list itself is signed (`terraform_1.17.3_SHA256SUMS.sig`, verifiable with HashiCorp's published GPG key), which proves the list came from HashiCorp. Unpack the archive:

```console
$ unzip terraform_1.17.3_linux_amd64.zip
```

Put the binary on the path:

```console
$ sudo install -m 0755 terraform /usr/local/bin/terraform
```

Confirm the version:

```console
$ terraform version
```

The first lines of the output are `Terraform v1.17.3` and the platform, `on linux_amd64`.

OpenTofu publishes the same kind of archives, checksums and signatures on its GitHub releases page, and package instructions at [opentofu.org](https://opentofu.org/docs/intro/install/).

Pin the tool and each provider in the configuration. `required_version` makes Terraform stop with an error when its own version does not meet the constraint. In a provider's `version`, `~> 6.0` allows any 6.x release and refuses 7.0:

```hcl
terraform {
  required_version = ">= 1.15.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}
```

## Initialize a Working Directory

With the binary installed, the next step in any directory is `terraform init`. It prepares the working directory: it downloads providers and modules into a local `.terraform/` directory, writes the dependency lock file, and connects to the backend. Run it after cloning, and again whenever you change providers, modules or the backend. The dependency lock file, `.terraform.lock.hcl`, records the exact provider versions init chose; [Provider Lock Files and Offline Mirrors](#provider-lock-files-and-offline-mirrors) covers it. Commit the lock file. Do not commit `.terraform/`.

A team backend keeps state in shared storage with locking. This S3 backend locks with a lock file in the same bucket (`use_lockfile`, generally available since Terraform 1.11 and in OpenTofu since 1.10). The older DynamoDB lock table still works but is deprecated:

```hcl
terraform {
  backend "s3" {
    bucket       = "example-tfstate"
    key          = "network/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    use_lockfile = true
  }
}
```

Initialize the working directory:

```console
$ terraform init
```

Upgrade providers and modules to the newest versions the constraints allow:

```console
$ terraform init -upgrade
```

Reconfigure the backend, ignoring any saved backend settings:

```console
$ terraform init -reconfigure
```

:::caution
`-migrate-state` copies existing state into the newly configured backend. Back up the current state first, and run the migration once, from one machine. Two people migrating at the same time can split the state into two copies that disagree.
:::

Change backends and carry the state across:

```console
$ terraform init -migrate-state
```

You can leave some backend settings out of the `backend` block and pass them at init instead. This lets one configuration serve several environments. A backend settings file holds plain `key = value` lines:

```hcl
bucket = "example-tfstate"
key    = "prod/terraform.tfstate"
region = "us-east-1"
```

Pass that file at init:

```console
$ terraform init -backend-config=prod.backend.hcl
```

Run init non-interactively in automation, failing instead of prompting:

```console
$ terraform init -input=false
```

Refuse any change to the lock file in CI, so a mismatch with the committed lock file fails the job:

```console
$ terraform init -lockfile=readonly
```

`-lockfile=readonly` and `-upgrade` contradict each other; init rejects the pair. Installing providers from a local directory on a disconnected host is covered in [Provider Lock Files and Offline Mirrors](#provider-lock-files-and-offline-mirrors).

## Format and Validate Before You Plan

Formatting and validation catch mistakes before Terraform contacts any API. They run without cloud credentials, so they belong at the start of every pipeline and before every plan.

Rewrite the current directory's files into the standard Terraform layout (indentation, spacing and alignment):

```console
$ terraform fmt
```

Format the whole tree, including modules:

```console
$ terraform fmt -recursive
```

Check formatting without changing anything. The command exits nonzero when a file needs formatting:

```console
$ terraform fmt -recursive -check -diff
```

Validate the configuration's syntax and internal consistency, such as references to variables and resources that do not exist:

```console
$ terraform validate
```

Emit validation results as JSON for tooling:

```console
$ terraform validate -json
```

Validate needs an initialized directory. On a fresh checkout without backend access, initialize without the backend first:

```console
$ terraform init -backend=false
```

Terraform also runs module tests written in `.tftest.hcl` files with `terraform test` (Terraform 1.6; `tofu test` in OpenTofu). [The Testing manual](/docs/testing/) owns that topic, along with `tflint` and policy checks against plan JSON.

## Plan and Apply

Every change goes through plan, then apply. The plan is your review step: read it before anything touches real infrastructure.

Show what would change, without changing anything:

```console
$ terraform plan
```

The plan marks each resource with a symbol: `+` create, `~` update in place, `-/+` destroy and re-create (replace), `+/-` create the replacement first and then destroy the old object, `-` destroy, and `<=` read a data source. A `-/+` on a database or a disk means data loss. Stop and find out why before you apply; [Plan Wants to Replace a Resource](#plan-wants-to-replace-a-resource) shows how.

Save the plan to a file, so apply runs exactly what was reviewed:

```console
$ terraform plan -out=release.tfplan
```

Read a saved plan back in human form:

```console
$ terraform show release.tfplan
```

Dump a saved plan as JSON for policy checks and tooling:

```console
$ terraform show -json release.tfplan
```

Gate CI on whether changes are pending:

```console
$ terraform plan -detailed-exitcode
```

With `-detailed-exitcode`, plan exits 0 for no changes, 1 for an error, and 2 when changes are pending.

### Pass Values Into a Plan

Variables let one configuration build several environments, such as a small staging copy and a larger production copy. The configuration declares each variable, and you supply its value at plan time.

Declare a variable with a type and an optional default:

```hcl
variable "instance_count" {
  type    = number
  default = 1
}
```

Refer to it elsewhere in the configuration as `var.instance_count`. Keep the values for one environment in a variable definitions file, which ends in `.tfvars`:

```hcl
instance_count = 3
```

Plan with a file of variable values:

```console
$ terraform plan -var-file=prod.tfvars
```

Set a single variable inline:

```console
$ terraform plan -var 'instance_count=3'
```

Terraform also reads variables from the environment, named `TF_VAR_` followed by the variable name, such as `TF_VAR_instance_count`. When the same variable is set in several places, the highest entry in this list wins:

1. `-var` and `-var-file` on the command line, in the order you give them (the last one wins).
2. `*.auto.tfvars` and `*.auto.tfvars.json` files, in lexical order.
3. `terraform.tfvars.json`.
4. `terraform.tfvars`.
5. `TF_VAR_` environment variables.
6. The variable's `default`.

Terraform loads `terraform.tfvars` and `*.auto.tfvars` files automatically, with no flag. Keep secrets out of committed `.tfvars` files; [A Secret Appears in Plan Output or State](#a-secret-appears-in-plan-output-or-state) explains where they end up.

### Replace or Target One Resource

Most plans cover the whole configuration. Two flags change how a plan treats one resource, for repair work. `-replace` plans the whole configuration as usual and also re-creates one resource. `-target` limits the plan to one resource and what it depends on.

Plan the replacement of one resource that is damaged but still exists, such as a virtual machine with a corrupted disk:

```console
$ terraform plan -replace=<addr>
```

:::caution
`-target` plans only the targeted resource and what it depends on. The rest of the configuration stays unapplied, and the state is only partly up to date. Use it for recovery, not routine work, and follow it with a full plan.
:::

Limit a plan to one resource and its dependencies:

```console
$ terraform plan -target=<addr>
```

### Apply the Changes

Apply makes the changes a plan describes. Apply interactively, with a fresh plan and a yes or no prompt:

```console
$ terraform apply
```

Apply a saved plan file. There is no prompt, because the plan was already reviewed:

```console
$ terraform apply release.tfplan
```

:::caution
`-auto-approve` applies a plan nobody reviewed. In automation, prefer `plan -out` followed by `apply <file>`, so what runs is what was reviewed.
:::

Apply without any prompt:

```console
$ terraform apply -auto-approve
```

Lower the number of concurrent operations from the default of 10, for rate-limited APIs:

```console
$ terraform apply -parallelism=3
```

In CI, authenticate to the cloud with short-lived OpenID Connect (OIDC) credentials instead of stored keys. OIDC lets the CI system prove its identity to the cloud and receive a token that expires after the job. [The Pipelines manual](/docs/pipelines/) shows the setup.

## Outputs and Console

After an apply, you often need values Terraform created, such as an IP address or a database endpoint. Outputs are the values a configuration publishes for that purpose. They are how other tools, including Ansible, consume what Terraform built.

Declare an output in the configuration:

```hcl
output "instance_ip" {
  value = aws_instance.web.public_ip
}
```

Print every output value:

```console
$ terraform output
```

Print one output without quotes, for use in a script:

```console
$ terraform output -raw instance_ip
```

Print all outputs as JSON:

```console
$ terraform output -json
```

Turn a list output into one address per line, ready for an inventory file:

```console
$ terraform output -json web_ips | jq -r '.[]'
```

For a fleet that changes often, prefer Ansible's cloud inventory plugins, which ask the cloud API directly and need no hand-off file; the [Ansible manual](/docs/ansible/) shows both.

An output marked `sensitive = true` prints as `<sensitive>` in the plain listing, but `-raw` and `-json` print the real value. Handle that output with the same care as the state.

Console is an interactive prompt that evaluates expressions against the current configuration and state. Use it to test a `for` expression, a function call, or what a resource attribute contains, without running a plan.

Open the console:

```console
$ terraform console
```

Evaluate one expression non-interactively:

```console
$ echo 'cidrsubnet("10.20.0.0/16", 8, 4)' | terraform console
"10.20.4.0/24"
```

## Read the State

State is how Terraform knows that `aws_s3_bucket.logs` is a particular bucket. Before you change state, or when a plan surprises you, read what the state records.

List every resource address in the state:

```console
$ terraform state list
```

List only the addresses under one module:

```console
$ terraform state list module.vpc
```

Show one resource's attributes as recorded in state:

```console
$ terraform state show <addr>
```

Download the full state to standard output, exactly as the backend stores it:

```console
$ terraform state pull
```

Every backup and inspection starts with `state pull`; send it to a file or to `jq`. The state is plain JSON and contains secrets (see [A Secret Appears in Plan Output or State](#a-secret-appears-in-plan-output-or-state)), so treat every copy like a credential file.

Print the state's serial and lineage, the two fields that identify its history:

```console
$ terraform state pull | jq '{serial, lineage}'
```

Lineage is a unique ID created with the state, and serial goes up on every write. `terraform state push` refuses to upload a state with a different lineage, or with a lower serial than the stored state; `state push -force` overrides that check.

## Edit the State: Move, Forget and Adopt Resources

Editing state, often called state surgery, changes what Terraform believes without changing the real infrastructure. You need it after you rename or move resources in code, when you adopt resources someone built by hand, and when you recover from a failed run. For most jobs there is a declarative block (`moved`, `removed` or `import`) that goes through plan and review; prefer it over the command.

Take a timestamped backup first, every time:

```console
$ terraform state pull > state.backup.$(date +%Y%m%d%H%M%S).json
```

With the local backend, the state commands also write a `.backup` file automatically. With a remote backend they do not, so your own copy is the only one.

### Rename or Move a Resource

When you rename a resource block or move it into a module, Terraform sees a new address. Without help, it plans to destroy the old object and create a new one. Tell it the object only moved.

Rename a resource in state after changing its address in code, without destroying it:

```console
$ terraform state mv <old-addr> <new-addr>
```

Move a resource into a module the same way:

```console
$ terraform state mv aws_instance.web module.app.aws_instance.web
```

Prefer a `moved` block (Terraform 1.1) when the refactor ships in code. It goes through plan like any change and applies to every copy of the state, including other workspaces:

```hcl
moved {
  from = aws_instance.web
  to   = module.app.aws_instance.web
}
```

### Stop Managing a Resource Without Deleting It

Sometimes a resource must leave Terraform's control but keep running, for example when another team takes it over.

:::caution
`state rm` makes Terraform forget a real resource without destroying it. The resource keeps running unmanaged, and a later apply may create a duplicate. Record what you removed and why.
:::

Drop a resource from state while leaving it running:

```console
$ terraform state rm <addr>
```

The declarative equivalent is a `removed` block (Terraform 1.7, OpenTofu 1.7), which records the intent in code. Delete the resource block and add:

```hcl
removed {
  from = aws_instance.web

  lifecycle {
    destroy = false
  }
}
```

### Adopt an Existing Resource

Importing brings an object that already exists, such as a server built by hand in the cloud console, under Terraform's management without re-creating it. You need the resource's address in your code and the provider's ID for the object, which the provider's documentation lists on each resource page under "Import".

Adopt an existing resource into state from the command line:

```console
$ terraform import <addr> <provider-specific-id>
```

Prefer an `import` block (Terraform 1.5), which goes through plan and review like any other change. Since Terraform 1.16, import blocks also work inside modules:

```hcl
import {
  to = aws_instance.web
  id = "i-0abc123def456"
}
```

Generate configuration for resources named in import blocks that have no resource block yet. The flag is still marked experimental; review and edit what it writes:

```console
$ terraform plan -generate-config-out=generated.tf
```

After the apply that imports the object, run `terraform plan` again. It reports no changes when your resource block matches the real object.

### Upload a Repaired State File

The last tool is for disaster recovery: uploading a state file you repaired or rescued, such as the `errored.tfstate` a failed apply leaves behind.

:::caution
`state push` overwrites the remote state completely. It refuses a different lineage or an older serial unless you add `-force`.
:::

Upload a repaired state file to the backend:

```console
$ terraform state push errored.tfstate
```

## Workspaces

A workspace is a second, separate state for the same configuration and backend, often used for short-lived copies such as a staging environment. The configuration reads the active name as `terraform.workspace`.

List workspaces; the current one is starred:

```console
$ terraform workspace list
```

Print only the current workspace name:

```console
$ terraform workspace show
```

Create and switch to a new workspace:

```console
$ terraform workspace new staging
```

Switch to an existing workspace:

```console
$ terraform workspace select staging
```

Switch, creating the workspace if it is missing (Terraform 1.4):

```console
$ terraform workspace select -or-create staging
```

Check `workspace show` before every apply in a directory that uses workspaces. Applying production changes into the wrong workspace is the most common mistake with this feature. Since Terraform 1.15, applying a saved plan in a different workspace from the one that made it fails with an error.

:::caution
Deleting a workspace deletes its state. The command refuses while the state still tracks resources; forcing it with `-force` leaves those resources running and unmanaged.
:::

Delete a workspace you are not currently on:

```console
$ terraform workspace delete staging
```

## Destroy Infrastructure

Destroy is plan and apply in reverse: it deletes everything the state tracks. Use it to remove a test environment you no longer need. Preview it before you run it, and check the directory and workspace first.

:::caution
`terraform destroy` deletes every resource in the state. There is no undo; the only recovery is rebuilding from configuration and restoring data from backups.
:::

Preview exactly what a destroy would delete:

```console
$ terraform plan -destroy
```

Destroy everything, with a confirmation prompt:

```console
$ terraform destroy
```

:::caution
A targeted destroy also deletes everything that depends on the target. Read the plan it prints before confirming.
:::

Destroy one resource and its dependents:

```console
$ terraform destroy -target=<addr>
```

Never combine `destroy` with `-auto-approve` outside a test environment you can lose. The prompt is the last check between a wrong directory or wrong workspace and an outage. To protect one resource from any destroy, set `prevent_destroy = true` in its `lifecycle` block. Terraform then rejects any plan that would destroy that resource, with an error:

```hcl
resource "aws_s3_bucket" "logs" {
  bucket = "example-logs"

  lifecycle {
    prevent_destroy = true
  }
}
```

The protection lives in the resource block. If someone deletes the whole block, the setting goes with it, and the next apply destroys the object.

## Provider Lock Files and Offline Mirrors

Providers are separate binaries that init downloads. Two jobs follow from that: pin the exact provider builds so every machine installs the same ones, and deliver them to a host with no internet access. This section covers the lock file that pins them and the mirror that carries them.

Print the provider requirements of the configuration and each module:

```console
$ terraform providers
```

The dependency lock file, `.terraform.lock.hcl`, records the exact provider versions and checksums init selected. Commit it. It makes a teammate's init and CI's init install the same files.

The checksums differ for each operating system and CPU type. Record lock file checksums for every platform your team and CI run on:

```console
$ terraform providers lock -platform=linux_amd64 -platform=darwin_arm64 -platform=windows_amd64
```

A provider mirror is a directory that holds provider packages in the layout Terraform expects, so init can install from disk instead of a registry. Build a local provider mirror on a connected machine:

```console
$ terraform providers mirror /opt/terraform/providers
```

Copy the directory to the disconnected host. Then either initialize with `-plugin-dir`, which installs providers only from that directory:

```console
$ terraform init -plugin-dir=/opt/terraform/providers
```

Or point every run at the mirror through a CLI configuration file, named by `TF_CLI_CONFIG_FILE` or placed at `~/.terraformrc`:

```hcl
provider_installation {
  filesystem_mirror {
    path    = "/opt/terraform/providers"
    include = ["registry.terraform.io/*/*"]
  }
  direct {
    exclude = ["registry.terraform.io/*/*"]
  }
}
```

With OpenTofu, `tofu providers mirror` stores providers under `registry.opentofu.org`, so use that hostname in both patterns. A mirror built for one tool does not satisfy the other.

Dump the full schema of every installed provider as JSON:

```console
$ terraform providers schema -json
```

Pipe that to `jq` to answer "what arguments does this resource take" without leaving the terminal.

## Manage a Helm Release From Terraform

Terraform provisions the cluster; [the Helm manual](/docs/helm/) covers installing charts into it with the `helm` command. A release is one installed copy of a chart. Sometimes you want a chart release tracked in the same state, plan and review as the cluster it runs on, instead of a separate `helm install` step outside Terraform's plan. The official `hashicorp/helm` provider, built on `terraform-provider-helm`, does that by exposing a chart release as a `helm_release` resource.

Pin the provider in the same `required_providers` block as any other:

```hcl
terraform {
  required_providers {
    helm = {
      source  = "hashicorp/helm"
      version = "~> 3.3"
    }
  }
}
```

Point the provider at the cluster the way you already point `kubectl`:

```hcl
provider "helm" {
  kubernetes = {
    config_path = "~/.kube/config"
  }
}
```

A `helm_release` resource takes the same chart, repository and version you would otherwise pass to `helm install`:

```hcl
resource "helm_release" "podinfo" {
  name       = "podinfo"
  repository = "https://stefanprodan.github.io/podinfo"
  chart      = "podinfo"
  version    = "7.0.0"
  namespace  = "pfm-demo"

  create_namespace = true

  set = [
    {
      name  = "replicaCount"
      value = "2"
    }
  ]
}
```

Plan it like any other resource:

```console
$ terraform plan -out=release.tfplan
```

Apply the saved plan:

```console
$ terraform apply release.tfplan
```

The provider's 3.x line rewrote its schema: `kubernetes` and `set` moved from repeated blocks to the attribute and list-of-objects syntax above. Moving a configuration from provider 2.x takes more than a version bump.

Terraform's plan for a `helm_release` shows less detail than `helm diff`. It shows that `version` or `set` changed, not a line-by-line diff of the rendered manifests. A chart that fails to template fails at apply, not at plan. For a cluster with many interdependent charts, or where you need that line-by-line diff, prefer driving Helm directly as [the Helm manual](/docs/helm/) describes, or an Ansible playbook with the `kubernetes.core.helm` module (see [the Ansible manual](/docs/ansible/#manage-a-helm-release-from-ansible)). Keep Terraform to the infrastructure the chart runs on.

## Turn On Debug Logs

When an error message is not enough, Terraform's logs show each provider request and response. Turn them on for one run, read them, and turn them off again.

Turn on detailed logs for one run:

```console
$ TF_LOG=DEBUG terraform plan
```

| Level | Shows |
| --- | --- |
| `ERROR` | Errors only |
| `WARN` | Warnings and errors |
| `INFO` | High level operations |
| `DEBUG` | Internal operations and provider requests |
| `TRACE` | Everything, including raw API payloads |
| `JSON` | `TRACE` detail as JSON lines, for tooling |

Send the log to a file instead of the terminal (`TF_LOG_PATH` does nothing unless `TF_LOG` is also set):

```console
$ TF_LOG=TRACE TF_LOG_PATH=./terraform.log terraform apply release.tfplan
```

Terraform's logs come from two places: core (Terraform's own engine, which builds the plan) and the providers. Log only the providers when core output hides what you need (`TF_LOG_CORE` does the reverse):

```console
$ TF_LOG_PROVIDER=TRACE terraform plan
```

`TRACE` logs include request and response bodies, which can carry secrets; treat the log file like the state file.

When Terraform crashes, it prints a `TERRAFORM CRASH` banner and a Go stack trace to standard error. Capture standard error to a file for the bug report:

```console
$ terraform plan 2> crash.txt
```

Print the exact CLI and provider versions, the first fact every bug report needs:

```console
$ terraform version
```

## When It Breaks

Each entry below is named for what you see. The most common failures come first.

### Error Acquiring the State Lock

Symptom: `Error: Error acquiring the state lock`, with a lock info block that shows an `ID`, a `Who` (the user and host holding the lock) and a `Created` timestamp.

The usual cause is a run that died mid-apply (a cancelled CI job, a closed laptop). Less often, someone is applying right now. Ask the person named in `Who` and check CI for a running job before you touch the lock. If another run is in progress, wait for it, or add `-lock-timeout=5m` to your command so Terraform waits for the lock instead of failing at once.

:::caution
Force-unlocking while another apply is running corrupts state. Release the lock only after you confirm the holder is gone.
:::

Release the dead lock using the ID from the error:

```console
$ terraform force-unlock <lock-id>
```

### Plan Shows Changes Nobody Made

Symptom: plan wants to change attributes you did not touch. The two causes: someone changed the real infrastructure outside Terraform (this is called drift), or a provider upgrade changed a default.

See what changed in the real infrastructure, without proposing fixes:

```console
$ terraform plan -refresh-only
```

Accept the real values into state when the manual change should stay. Then edit the configuration to match, or the next plan proposes to undo the change again:

```console
$ terraform apply -refresh-only
```

If the configuration should win instead, run a normal apply and Terraform reverts the drift. Decide which side is correct before running either. If nothing changed in the real infrastructure, compare `terraform version` against the last good run and read the provider's changelog.

### Plan Wants to Replace a Resource

Symptom: plan shows `-/+` (or `+/-`) and `# <addr> must be replaced` on a resource you expected to update in place, or a plain destroy and create pair for one object.

The causes, most likely first:

1. You changed an argument the API cannot update in place, such as a disk's type or a bucket's name. Plan marks that argument with `# forces replacement`.
2. You renamed the resource or moved it into a module, so Terraform sees a new address. This shows as a `-` on the old address and a `+` on the new one, not as `-/+`.
3. The resource is tainted, which means Terraform marked it for re-creation, usually because a create failed partway. Plan shows `# <addr> is tainted, so must be replaced`.

Save the plan and search it for the line that forces the replacement:

```console
$ terraform plan -out=release.tfplan
```

```console
$ terraform show release.tfplan | grep -n 'forces replacement'
```

For cause 1, revert the argument if the replacement is not wanted. If it is wanted and the object must stay available, add `create_before_destroy = true` to its `lifecycle` block, so Terraform builds the new object before it deletes the old one. If an outside system owns that attribute, list it in `lifecycle { ignore_changes = [...] }` so Terraform leaves it alone. For cause 2, add a `moved` block, as [Rename or Move a Resource](#rename-or-move-a-resource) shows. For cause 3, check the real object first. If it works and you want to keep it, remove the taint mark:

```console
$ terraform untaint <addr>
```

### Apply Failed Partway Through

Symptom: apply errors partway through; some resources were created, and the error may end with `Failed to save state` and a local `errored.tfstate`.

See what Terraform recorded:

```console
$ terraform state list
```

Resources that completed are in state. Fix the cause and apply again; Terraform continues from where it stopped. If the state failed to save, push the rescue file back to the backend:

```console
$ terraform state push errored.tfstate
```

A resource that was created but never recorded (a timeout after creation, for example) must be adopted with an `import` block, or deleted by hand, before the next apply creates a duplicate.

### Apply Says the Saved Plan Is Stale

Symptom: `terraform apply release.tfplan` fails with `Error: Saved plan is stale`.

The state changed after you saved the plan: another apply ran, or someone edited the state. Terraform refuses to apply a plan built on old state, because the changes it describes may no longer be correct. There is nothing to repair. Make a new plan, review it, and apply it:

```console
$ terraform plan -out=release.tfplan
```

In CI, this usually means two pipelines ran against the same state. Run plan and apply in the same job, or stop other runs from starting between them.

### Apply Fails Because the Object Already Exists

Symptom: apply fails on a create with a provider error saying the object already exists. The wording depends on the provider and API.

The object exists in the real infrastructure but not in this state. The usual causes: someone created it by hand, a different configuration or workspace manages it, or an earlier apply created it and timed out before recording it. Check whether this state knows the address:

```console
$ terraform state list | grep <name>
```

If no other configuration manages the object, adopt it with an `import` block (see [Adopt an Existing Resource](#adopt-an-existing-resource)) and plan again. If another configuration or workspace manages it, do not import it here; two states managing one object overwrite each other's changes. Give your new object a different name in its arguments instead, such as a different `bucket` value, so it no longer collides with the existing one.

### Init Cannot Find or Match a Provider Version

Symptom: `Error: Failed to query available provider packages`, or init reports the locked provider version does not match the configured constraint.

The causes, most likely first: a module raised its provider constraint, the lock file is missing checksums for the platform you run on, or a private registry or mirror lacks the version. See what each module requires:

```console
$ terraform providers
```

Re-resolve within the new constraints and update the lock file:

```console
$ terraform init -upgrade
```

If the lock file is missing a platform, add checksums for every platform in use:

```console
$ terraform providers lock -platform=linux_amd64 -platform=darwin_arm64
```

Commit the regenerated `.terraform.lock.hcl`. A conflict that appears only in CI means CI runs a platform the lock file does not cover.

### Init Fails on the Backend

Symptom: `Error: Backend configuration changed`, or init fails while it tries to reach the state storage.

When the backend block changed, tell Terraform which way to go. Keep using the state where it is:

```console
$ terraform init -reconfigure
```

Or carry the state into the new backend:

```console
$ terraform init -migrate-state
```

If init cannot reach the backend at all, debug it as a client problem (credentials, endpoint, TLS) with logs:

```console
$ TF_LOG=DEBUG terraform init
```

### Plan Fails With a Cycle Error

Symptom: `Error: Cycle:` followed by a list of resource addresses that depend on each other.

Render the dependency graph and find the loop (`-format=mermaid` produces a Mermaid diagram on Terraform 1.16 and later):

```console
$ terraform graph
```

The usual causes: two resources referencing each other's attributes, or a `depends_on` pointing back up a chain. Break the loop by moving the shared value into a variable, a `locals` entry, or a third resource both can depend on.

### A Helm Release Is Stuck Pending

Symptom: `terraform apply` on a `helm_release` resource times out or fails with the release stuck in a `pending-install` or `pending-upgrade` state, and the next apply fails the same way.

Helm marks a release as pending while an install or upgrade runs. If the run is interrupted, usually by a cancelled CI job or a CI timeout during apply, the mark stays and blocks the next operation. Do not remove the resource with `terraform state rm` to get past the error; that leaves the release in the cluster with nothing tracking it. Check the release's real status with Helm itself:

```console
$ helm status <release-name> -n <namespace>
```

List the release's revisions to find the last good one:

```console
$ helm history <release-name> -n <namespace>
```

Roll the release back to its last good revision, or uninstall it, before you retry the Terraform apply. [The Helm manual](/docs/helm/#another-operation-in-progress) covers both commands. Fix what interrupted the first apply (a CI timeout shorter than the apply, a cancelled run) so the next apply does not leave the release pending again.

### A Secret Appears in Plan Output or State

Symptom: a credential, key or password appears in plan output or in the state file.

Confirm what the state stores:

```console
$ terraform state pull | grep -i -E 'password|secret|token'
```

Terraform stores every attribute in state, including ones marked sensitive. `sensitive = true` on variables and outputs only hides them from display. Treat the backend as a secrets store: encrypt it at rest and restrict who can read it.

For values that must never reach state, use ephemeral values (Terraform 1.10) and write-only arguments (Terraform 1.11), where the provider supports them. An ephemeral value exists only during a run and is never written to the plan or state. A write-only argument sends a value to the provider without storing it. OpenTofu supports both since 1.11 and can also encrypt the whole state client-side.

A secret that reached a state file others could read is leaked: rotate it. [The Secrets manual](/docs/secrets/) covers where secrets should live instead.

## Quick Reference

| Task | Command |
| --- | --- |
| Prepare a directory | `terraform init` |
| Init for CI | `terraform init -input=false -lockfile=readonly` |
| Change backend and keep state | `terraform init -migrate-state` |
| Format and validate | `terraform fmt -recursive -check`, `terraform validate` |
| Plan and save | `terraform plan -out=release.tfplan` |
| Plan with a variables file | `terraform plan -var-file=<file>.tfvars` |
| Apply the reviewed plan | `terraform apply release.tfplan` |
| CI change gate (exit 2 = changes) | `terraform plan -detailed-exitcode` |
| Show drift only | `terraform plan -refresh-only` |
| Accept drift into state | `terraform apply -refresh-only` |
| Replace one resource | `terraform plan -replace=<addr>` |
| Preview a destroy | `terraform plan -destroy` |
| Read an output in a script | `terraform output -raw <name>` |
| All outputs as JSON | `terraform output -json` |
| Back up state | `terraform state pull > state.backup.json` |
| List and show state | `terraform state list`, `terraform state show <addr>` |
| Forget a resource, keep it running | `terraform state rm <addr>` or a `removed` block |
| Rename an address | `terraform state mv` or a `moved` block |
| Adopt an existing resource | an `import` block, then `terraform plan` |
| Current workspace | `terraform workspace show` |
| Switch workspace | `terraform workspace select <name>` |
| Lock checksums for all platforms | `terraform providers lock -platform=<os_arch>` |
| Build an offline provider mirror | `terraform providers mirror <dir>` |
| Release a dead lock | `terraform force-unlock <lock-id>` |
| Debug log to a file | `TF_LOG=DEBUG TF_LOG_PATH=<file> terraform <command>` |

| Plan symbol | Meaning |
| --- | --- |
| `+` | Create |
| `~` | Update in place |
| `-/+` | Destroy and re-create (replace) |
| `+/-` | Create the replacement, then destroy the old object |
| `-` | Destroy |
| `<=` | Read a data source |

For OpenTofu, replace `terraform` with `tofu` and `registry.terraform.io` with `registry.opentofu.org`.

## Sources

- [`hashicorp/helm` provider documentation](https://registry.terraform.io/providers/hashicorp/helm/latest/docs): the `helm_release` resource, the provider's 3.x schema and its kubeconfig options.
- [terraform-provider-helm releases](https://github.com/hashicorp/terraform-provider-helm/releases): provider version history, including the 3.0 schema rewrite.
- [Terraform CLI command reference](https://developer.hashicorp.com/terraform/cli/commands): every command and flag in this manual.
- [Terraform releases](https://github.com/hashicorp/terraform/releases) and [changelog](https://github.com/hashicorp/terraform/blob/main/CHANGELOG.md): version numbers, release dates, and the versions that introduced each feature.
- [Install Terraform](https://developer.hashicorp.com/terraform/install) and [release archives](https://releases.hashicorp.com/terraform/): packages, archives and checksums.
- [Input variables](https://developer.hashicorp.com/terraform/language/values/variables): `variable` blocks, `.tfvars` files, `TF_VAR_` environment variables and the precedence order.
- [The lifecycle meta-argument](https://developer.hashicorp.com/terraform/language/meta-arguments/lifecycle): `prevent_destroy`, `create_before_destroy` and `ignore_changes`.
- [State and state commands](https://developer.hashicorp.com/terraform/cli/state): state inspection, surgery, lineage and push rules.
- [Import blocks](https://developer.hashicorp.com/terraform/language/import) and [refactoring with moved and removed blocks](https://developer.hashicorp.com/terraform/language/modules/develop/refactoring): declarative state changes.
- [S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3): `use_lockfile` and the deprecated DynamoDB locking.
- [Dependency lock file](https://developer.hashicorp.com/terraform/language/files/dependency-lock) and [CLI configuration file](https://developer.hashicorp.com/terraform/cli/config/config-file): lock file behavior, provider mirrors and `provider_installation`.
- [Debugging Terraform](https://developer.hashicorp.com/terraform/internals/debugging): `TF_LOG`, `TF_LOG_CORE`, `TF_LOG_PROVIDER` and `TF_LOG_PATH`.
- [Provisioners](https://developer.hashicorp.com/terraform/language/provisioners): HashiCorp's guidance to exhaust alternatives before using provisioners.
- [HashiCorp licensing FAQ](https://www.hashicorp.com/license-faq): the move to the Business Source License.
- [OpenTofu documentation](https://opentofu.org/docs/), [migration guide](https://opentofu.org/docs/intro/migration/) and [releases](https://github.com/opentofu/opentofu/releases): OpenTofu versions, migration steps, state encryption, `-exclude`, CLI configuration locations and the default registry.
- [OpenTofu at the CNCF](https://www.cncf.io/projects/opentofu/): Sandbox acceptance date.

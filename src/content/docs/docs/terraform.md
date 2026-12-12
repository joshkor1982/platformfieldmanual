---
title: "Terraform Field Manual"
description: "Provision infrastructure from code with Terraform or OpenTofu: plan and apply safely, keep state healthy, adopt existing resources, and recover when a run goes wrong."
sidebar:
  label: "Terraform"
  order: 28
---

Download the [Terraform PDF](/field-manuals/terraform.pdf) for offline use, the [EPUB](/field-manuals/epub/terraform.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#terraform-field-manual).

## About This Manual

This manual covers the Terraform command line in daily work: installing it, the init, plan and apply cycle, state and how to repair it, workspaces, managing a Helm release from Terraform, providers on a disconnected network, and the failures you meet most. It also covers OpenTofu, the open source fork, and says where the two differ. It leaves out writing providers, HCP Terraform, and Terraform Stacks. You need a shell, an account on the platform you provision (the [AWS manual](/docs/aws/) explains the vocabulary of the most common one), and your configuration in version control (see [the Git manual](/docs/git/)).

It was written against **Terraform 1.17** (1.17.3, released 2026-12-02) and **OpenTofu 1.13** (1.13.11, released 2026-11-30), and checked against their official documentation on 2026-12-09. The Manage a Helm Release From Terraform section pins the [`hashicorp/helm` provider](https://registry.terraform.io/providers/hashicorp/helm/latest) version 3.3.0, checked against the provider's own releases on 2026-12-12. Recent features carry the version that introduced them. Placeholders sit in angle brackets; `<addr>` is a resource address, defined in the next section.

## What It Is

Terraform is an infrastructure as code tool. You describe the infrastructure you want (networks, virtual machines, DNS records, storage buckets, firewall rules) in text files, and Terraform calls the platform's API to make reality match. The files use HCL, the HashiCorp Configuration Language, and end in `.tf`.

A small example. This file asks for one storage bucket:

```hcl
resource "aws_s3_bucket" "logs" {
  bucket = "example-logs"
}
```

The first `terraform apply` creates the bucket. A second apply changes nothing, because the bucket already matches. Delete the block and the next apply deletes the bucket. You never write the steps; you write the end state, and Terraform works out the steps.

A few ideas carry the rest of this manual:

- **Provider**: a plugin that talks to one API (AWS, Azure, a DNS host, Kubernetes). Terraform downloads providers from a registry at init.
- **Resource**: one object a provider manages, such as the bucket above. Its **address** is its type and name, `aws_s3_bucket.logs`, with a module prefix and an index when it has them: `module.vpc.aws_subnet.a[0]`.
- **State**: a JSON file that maps each address to the real object's ID and records its last known attributes. Terraform compares configuration, state and the real world to decide what to change.
- **Backend**: where the state file lives. The default is a local file; teams keep it in shared storage with locking so two people cannot write it at once.
- **Plan and apply**: plan computes and shows the changes; apply makes them.
- **Module**: a directory of `.tf` files that other configurations call, like a function.

### Where It Sits: Terraform Provisions, Ansible Configures

Terraform and Ansible split the work. **Terraform provisions**: it creates and deletes the things a platform API exposes, such as the machine, its disk, its network and its DNS name. **Ansible configures**: it logs into the machine Terraform made and manages what runs inside it, such as packages, files, users and services. The [Ansible manual](/docs/ansible/) covers that half.

The hand-off is data. Terraform exposes addresses as outputs (see Outputs and Console), and Ansible reads them as inventory. Terraform can pass a first-boot script through cloud-init user data, but keep ongoing configuration out of Terraform: HashiCorp's documentation treats provisioners (`local-exec`, `remote-exec`) as a last resort, because Terraform cannot plan or track what they do.

## Terraform and OpenTofu

Two tools now accept the same configuration language, and you need to know which one you run before you copy a command.

**License history.** Terraform was released under the Mozilla Public License 2.0 (MPL 2.0) through version 1.5. On 2023-08-10 HashiCorp moved all future releases to the Business Source License 1.1 (BUSL), a source-available license that forbids using the code in a product that competes with HashiCorp; it is not an open source license under the Open Source Initiative's definition. Community members forked the last MPL 2.0 code, first as OpenTF and then as OpenTofu under the Linux Foundation. OpenTofu 1.6.0, its first stable release, shipped on 2024-01-10, and the Cloud Native Computing Foundation (CNCF) accepted OpenTofu as a Sandbox project on 2025-04-23. IBM completed its acquisition of HashiCorp on 2025-02-27. Providers were not relicensed: they stay MPL 2.0, and both tools use the same provider binaries.

**Compatibility.** OpenTofu reads the same `.tf` files, uses the same providers and the same state format, and its command line mirrors Terraform's: replace `terraform` with `tofu`. Its migration guide is short: back up the state, run `tofu init`, confirm `tofu plan` reports no changes, then apply. Both tools have diverged since the fork, so the differences below decide which commands and features you can use:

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

OpenTofu publishes the same kind of archives, checksums and signatures on its GitHub releases page, and package instructions at [opentofu.org](https://opentofu.org/docs/intro/install/).

Pin the tool and each provider in the configuration. `~> 6.0` allows any 6.x release and refuses 7.0:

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

## Init

`terraform init` prepares a working directory: it downloads providers and modules, writes the dependency lock file, and connects to the backend. Run it after cloning, and again whenever you change providers, modules or the backend.

A team backend keeps state in shared storage with locking. This S3 backend locks with a lock file in the same bucket (`use_lockfile`, generally available since Terraform 1.11 and in OpenTofu since 1.10); the older DynamoDB lock table still works but is deprecated:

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
`-migrate-state` copies existing state into the newly configured backend. Back up the current state first, and run the migration once, from one machine; two people migrating at the same time can fork the state.
:::

Change backends and carry the state across:

```console
$ terraform init -migrate-state
```

Pass backend settings from a file instead of hardcoding them, which lets one configuration serve several environments:

```console
$ terraform init -backend-config=prod.backend.hcl
```

Run init non-interactively in automation, failing instead of prompting:

```console
$ terraform init -input=false
```

Refuse any change to the lock file in CI, so drift from the committed lock fails loudly:

```console
$ terraform init -lockfile=readonly
```

`-lockfile=readonly` and `-upgrade` contradict each other; init rejects the pair. Installing providers from a local directory on a disconnected host is covered in Providers and Disconnected Networks.

## Plan and Apply

Every change goes through plan, then apply. The plan is your review step: read it before anything touches real infrastructure.

Show what would change, without changing anything:

```console
$ terraform plan
```

The plan marks each resource with a symbol: `+` create, `~` update in place, `-/+` destroy and re-create (replace), `-` destroy, and `<=` read a data source. A `-/+` on a database or a disk means data loss; stop and find out why.

Save the plan to a file, so apply runs exactly what was reviewed:

```console
$ terraform plan -out=release.tfplan
```

Plan with a file of variable values:

```console
$ terraform plan -var-file=prod.tfvars
```

Set a single variable inline:

```console
$ terraform plan -var 'instance_count=3'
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

Plan the replacement of one resource that is degraded in place:

```console
$ terraform plan -replace=<addr>
```

:::caution
`-target` plans only the targeted resource and what it depends on, leaving the rest of the configuration unapplied and the state partly converged. Use it for recovery, not routine work, and follow it with a full plan.
:::

Limit a plan to one resource and its dependencies:

```console
$ terraform plan -target=<addr>
```

Apply interactively, with a fresh plan and a yes or no prompt:

```console
$ terraform apply
```

Apply a saved plan file; there is no prompt, because the plan was already reviewed:

```console
$ terraform apply release.tfplan
```

:::caution
`-auto-approve` applies a plan nobody reviewed. In automation, prefer `plan -out` followed by `apply <file>` so what runs is what was reviewed.
:::

Apply without any prompt:

```console
$ terraform apply -auto-approve
```

Lower the number of concurrent operations from the default of 10, for rate-limited APIs:

```console
$ terraform apply -parallelism=3
```

In CI, authenticate to the cloud with short-lived OpenID Connect (OIDC) credentials instead of stored keys; [the Pipelines manual](/docs/pipelines/) shows the setup.

## State Inspection

State is how Terraform knows that `aws_s3_bucket.logs` is a particular bucket. Read it before you change it.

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

Every backup and inspection starts with `state pull`; send it to a file or to `jq`. The state is plain JSON and contains secrets (see Secrets in State), so treat every copy like a credential file.

Print the state's serial and lineage, the two fields that identify its history:

```console
$ terraform state pull | jq '{serial, lineage}'
```

Lineage is a unique ID created with the state, and serial goes up on every write. Terraform refuses to overwrite a state with a different lineage or a higher serial; `state push -force` overrides that check.

## State Surgery

State surgery changes what Terraform believes without changing the real infrastructure. You need it after refactoring code, when adopting resources built by hand, and when recovering from a failed run.

Take a timestamped backup first, every time:

```console
$ terraform state pull > state.backup.$(date +%Y%m%d%H%M%S).json
```

With the local backend, the state commands also write a `.backup` file automatically; with a remote backend they do not, so your own copy is the only one.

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

:::caution
`state push` overwrites the remote state wholesale. Use it for disaster recovery (uploading a repaired or rescued state file). It refuses a different lineage or an older serial unless you add `-force`.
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

Check `workspace show` before every apply in a directory that uses workspaces: applying production changes into the wrong workspace is this feature's signature accident. Since Terraform 1.15, applying a saved plan in a different workspace from the one that made it fails with an error.

:::caution
Deleting a workspace deletes its state. The command refuses while the state still tracks resources; forcing it with `-force` leaves those resources running and unmanaged.
:::

Delete a workspace you are not currently on:

```console
$ terraform workspace delete staging
```

## Outputs and Console

Outputs are the values a configuration publishes, such as an IP address or a database endpoint. They are how other tools, including Ansible, consume what Terraform built.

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

Open an interactive expression evaluator against the current state:

```console
$ terraform console
```

Evaluate one expression non-interactively:

```console
$ echo 'cidrsubnet("10.20.0.0/16", 8, 4)' | terraform console
"10.20.4.0/24"
```

Console is the fastest way to test a `for` expression, a function call, or what a resource attribute contains, without running a plan.

## Manage a Helm Release From Terraform

Terraform provisions the cluster; [the Helm manual](/docs/helm/) covers installing charts into it with the `helm` command. Sometimes you want a chart release itself tracked in the same state, plan and review as the cluster it runs on, instead of a separate `helm install` step outside Terraform's plan. The official `hashicorp/helm` provider, built on `terraform-provider-helm`, does that by exposing a chart release as a `helm_release` resource.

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

Plan and apply it like any other resource:

```console
$ terraform plan -out=release.tfplan
```

```console
$ terraform apply release.tfplan
```

The provider's 3.x line rewrote its schema: `kubernetes` and `set` moved from repeated blocks to the attribute and list-of-objects syntax above, so moving a configuration from provider 2.x takes more than a version bump. Terraform's plan for a `helm_release` is coarser than `helm diff`: it shows that `version` or `set` changed, not a line-by-line diff of the rendered manifests, and a chart that fails to template fails at apply, not at plan. For a cluster with many interdependent charts, or where you need that finer diff, prefer driving Helm directly as [the Helm manual](/docs/helm/) describes, or an Ansible playbook with the `kubernetes.core.helm` module (see [the Ansible manual](/docs/ansible/#manage-a-helm-release-from-ansible)), and keep Terraform to the infrastructure the chart runs on.

## Formatting, Validation and Tests

These checks run without cloud credentials, so they belong at the front of every pipeline.

Rewrite the current directory's files into canonical style:

```console
$ terraform fmt
```

Format the whole tree, including modules:

```console
$ terraform fmt -recursive
```

Check formatting without changing anything; it exits nonzero when a file needs formatting:

```console
$ terraform fmt -recursive -check -diff
```

Validate the configuration's syntax and internal consistency:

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

## Providers and Disconnected Networks

Providers are separate binaries, so a host with no internet access needs them delivered. This section covers the lock file that pins them and the mirror that carries them.

Print the provider requirements of the configuration and each module:

```console
$ terraform providers
```

The dependency lock file, `.terraform.lock.hcl`, records the exact provider versions and checksums init selected. Commit it; it makes a teammate's init and CI's init install the same bits.

Record lock file checksums for every platform your team and CI run on:

```console
$ terraform providers lock -platform=linux_amd64 -platform=darwin_arm64 -platform=windows_amd64
```

Build a local provider mirror on a connected machine:

```console
$ terraform providers mirror /opt/terraform/providers
```

Carry the directory across. Then either initialize with `-plugin-dir`, which installs providers only from that directory:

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

## Destroy

Destroy is plan and apply in reverse: it deletes everything the state tracks. Preview it before you run it.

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

Never combine `destroy` with `-auto-approve` outside a throwaway environment; the prompt is the last check between a wrong directory or wrong workspace and an outage. To protect one resource from any destroy, set `prevent_destroy = true` in its `lifecycle` block.

## Debugging

When an error message is not enough, Terraform's logs show each provider request and response.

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

Send the log to a file instead of flooding the terminal (`TF_LOG_PATH` does nothing unless `TF_LOG` is also set):

```console
$ TF_LOG=TRACE TF_LOG_PATH=./terraform.log terraform apply release.tfplan
```

Log only providers when core is noisy (`TF_LOG_CORE` does the reverse):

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

### State Lock Stuck

Symptom: `Error: Error acquiring the state lock`, with a lock info block naming an ID, a holder and a timestamp.

The usual cause is a run that died mid-apply (a cancelled CI job, a closed laptop). Less often, someone is applying right now. Ask the named holder and check CI for a running job before you touch the lock.

:::caution
Force-unlocking while another apply is running corrupts state. Release the lock only after you confirm the holder is gone.
:::

Release the dead lock using the ID from the error:

```console
$ terraform force-unlock <lock-id>
```

### Provider Version Conflicts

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

### Plan Shows Changes Nobody Made

Symptom: plan wants to change attributes you did not touch. Someone changed the real infrastructure outside Terraform (drift), or a provider upgrade changed a default.

See what changed in the real world, without proposing fixes:

```console
$ terraform plan -refresh-only
```

Accept reality into state when the manual change should stand:

```console
$ terraform apply -refresh-only
```

If the configuration should win instead, run a normal apply and Terraform reverts the drift. Decide which side is the truth before running either. If nothing changed in the real world, compare `terraform version` against the last good run and read the provider's changelog.

### Apply Failed Mid-Run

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

### Cycle Errors

Symptom: `Error: Cycle:` followed by a list of resource addresses that depend on each other.

Render the dependency graph and find the loop (`-format=mermaid` produces a Mermaid diagram on Terraform 1.16 and later):

```console
$ terraform graph
```

The usual causes: two resources referencing each other's attributes, or a `depends_on` pointing back up a chain. Break the loop by moving the shared value into a variable, a `locals` entry, or a third resource both can depend on.

### Backend Init Fails

Symptom: `Error: Backend configuration changed`, or init fails reaching the state storage.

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

### A Helm Release Is Stuck Pending

Symptom: `terraform apply` on a `helm_release` resource times out or fails with the release stuck in a `pending-install` or `pending-upgrade` state, and the next apply fails the same way.

The underlying Helm release lock was not cleared, usually because a previous apply was interrupted mid-install. Terraform's state still shows the resource as unapplied, so it is not safe to `terraform state rm` it. Check the release's real status with Helm itself:

```console
$ helm status <release-name> -n <namespace>
```

Roll the release back to its last good revision, or uninstall it, before retrying the Terraform apply; [the Helm manual](/docs/helm/) covers both commands. Fix the condition that interrupted the first apply (a plan that took longer than a CI timeout, a cancelled run) so the next apply does not strand the release again.

### Secrets in State

Symptom: a credential, key or password appears in plan output or in the state file.

Confirm what the state stores:

```console
$ terraform state pull | grep -i -E 'password|secret|token'
```

Terraform stores every attribute in state, including ones marked sensitive; `sensitive = true` on variables and outputs only hides them from display. Treat the backend as a secrets store: encrypt it at rest and restrict who can read it. For values that must never reach state, use ephemeral values (Terraform 1.10) and write-only arguments (Terraform 1.11), where the provider supports them; OpenTofu supports both since 1.11 and can also encrypt the whole state client-side. A secret that reached a state file others could read is leaked: rotate it. [The Secrets manual](/docs/secrets/) covers where secrets should live instead.

## Quick Reference

| Task | Command |
| --- | --- |
| Prepare a directory | `terraform init` |
| Plan and apply a Helm release | `terraform plan -out=release.tfplan`, `terraform apply release.tfplan` |
| Init for CI | `terraform init -input=false -lockfile=readonly` |
| Change backend and keep state | `terraform init -migrate-state` |
| Plan and save | `terraform plan -out=release.tfplan` |
| Apply the reviewed plan | `terraform apply release.tfplan` |
| CI change gate (exit 2 = changes) | `terraform plan -detailed-exitcode` |
| Show drift only | `terraform plan -refresh-only` |
| Replace one resource | `terraform plan -replace=<addr>` |
| Back up state | `terraform state pull > state.backup.json` |
| List and show state | `terraform state list`, `terraform state show <addr>` |
| Forget a resource, keep it running | `terraform state rm <addr>` or a `removed` block |
| Rename an address | `terraform state mv` or a `moved` block |
| Adopt an existing resource | an `import` block, then `terraform plan` |
| Current workspace | `terraform workspace show` |
| Read an output in a script | `terraform output -raw <name>` |
| Format and validate | `terraform fmt -recursive -check`, `terraform validate` |
| Lock checksums for all platforms | `terraform providers lock -platform=<os_arch>` |
| Build an offline provider mirror | `terraform providers mirror <dir>` |
| Release a dead lock | `terraform force-unlock <lock-id>` |
| Debug log to a file | `TF_LOG=DEBUG TF_LOG_PATH=<file> terraform <command>` |

| Plan symbol | Meaning |
| --- | --- |
| `+` | Create |
| `~` | Update in place |
| `-/+` | Destroy and re-create (replace) |
| `-` | Destroy |
| `<=` | Read a data source |

For OpenTofu, replace `terraform` with `tofu` and `registry.terraform.io` with `registry.opentofu.org`.

## Sources

- [`hashicorp/helm` provider documentation](https://registry.terraform.io/providers/hashicorp/helm/latest/docs): the `helm_release` resource, the provider's 3.x schema and its kubeconfig options.
- [terraform-provider-helm releases](https://github.com/hashicorp/terraform-provider-helm/releases): provider version history, including the 3.0 schema rewrite.
- [Terraform CLI command reference](https://developer.hashicorp.com/terraform/cli/commands): every command and flag in this manual.
- [Terraform releases](https://github.com/hashicorp/terraform/releases) and [changelog](https://github.com/hashicorp/terraform/blob/main/CHANGELOG.md): version numbers, release dates, and the versions that introduced each feature.
- [Install Terraform](https://developer.hashicorp.com/terraform/install) and [release archives](https://releases.hashicorp.com/terraform/): packages, archives and checksums.
- [State and state commands](https://developer.hashicorp.com/terraform/cli/state): state inspection, surgery, lineage and push rules.
- [Import blocks](https://developer.hashicorp.com/terraform/language/import) and [refactoring with moved and removed blocks](https://developer.hashicorp.com/terraform/language/modules/develop/refactoring): declarative state changes.
- [S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3): `use_lockfile` and the deprecated DynamoDB locking.
- [Dependency lock file](https://developer.hashicorp.com/terraform/language/files/dependency-lock) and [CLI configuration file](https://developer.hashicorp.com/terraform/cli/config/config-file): lock file behavior, provider mirrors and `provider_installation`.
- [Debugging Terraform](https://developer.hashicorp.com/terraform/internals/debugging): `TF_LOG`, `TF_LOG_CORE`, `TF_LOG_PROVIDER` and `TF_LOG_PATH`.
- [Provisioners](https://developer.hashicorp.com/terraform/language/provisioners): HashiCorp's guidance to exhaust alternatives before using provisioners.
- [HashiCorp licensing FAQ](https://www.hashicorp.com/license-faq): the move to the Business Source License.
- [OpenTofu documentation](https://opentofu.org/docs/), [migration guide](https://opentofu.org/docs/intro/migration/) and [releases](https://github.com/opentofu/opentofu/releases): OpenTofu versions, migration steps, state encryption, `-exclude`, CLI configuration locations and the default registry.
- [OpenTofu at the CNCF](https://www.cncf.io/projects/opentofu/): Sandbox acceptance date.

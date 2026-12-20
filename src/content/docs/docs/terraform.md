---
title: "Terraform Field Manual"
description: "Provision infrastructure from code with Terraform or OpenTofu: plan and apply safely, keep state healthy, adopt existing resources, and recover when a run goes wrong."
sidebar:
  label: "Terraform"
  order: 46
---

Download the [Terraform PDF](/field-manuals/terraform.pdf) for offline use, the [EPUB](/field-manuals/epub/terraform.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#terraform-field-manual).

## About This Manual

This manual covers the Terraform command line in daily work: installing it, the init, plan and apply cycle, variables and outputs, state and how to repair it, drift and state locks, workspaces, managing a Helm release from Terraform, providers on a disconnected network, and the failures you meet most. It also covers OpenTofu, the open source fork, and says where the two differ. It leaves out writing providers, HCP Terraform, and Terraform Stacks. You need a shell, an account on the platform you provision (the [AWS manual](/docs/aws/) explains the vocabulary of the most common one), and your configuration in version control (see [the Git manual](/docs/git/)).

It was checked against official documentation on 2026-12-09. It was written against **Terraform 1.17** (1.17.3, released 2026-12-02) and **OpenTofu 1.13** (1.13.11, released 2026-11-30). The [Manage a Helm Release From Terraform](#manage-a-helm-release-from-terraform) section pins the [`hashicorp/helm` provider](https://registry.terraform.io/providers/hashicorp/helm/latest) version 3.3.0, checked against the provider's own releases on 2026-12-12. Recent features carry the version that introduced them. Placeholders sit in angle brackets; `<addr>` is a resource address, defined in the next section. If a run failed, go to [Failure Modes and Fixes](#failure-modes-and-fixes). If you are new to Terraform, read [Purpose and Scope](#purpose-and-scope) and then [Plan and Apply](#plan-and-apply). For the commands you use every day, go to [Quick Reference](#quick-reference).

## Purpose and Scope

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

The figure shows how these parts meet in one plan and apply.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/terraform-light.svg" alt="What one terraform plan and apply does. Terraform core runs on your machine. 1: it reads the configuration, the .tf files that describe the end state you want. 2: it takes the state lock in the backend and reads the state, the file that maps each resource address to a real object ID. 3: it refreshes, asking each provider plugin, such as hashicorp/aws, to read the real objects through the platform API. 4: it compares configuration, state and the real objects and shows the plan for you to review. 5: on apply, the provider calls the API to create, update or delete objects. 6: Terraform writes the new state back to the backend and releases the lock." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/terraform-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Terraform core never touches the platform itself: providers make every API call. State sits between runs as the record of what Terraform made, and the lock keeps a second run from writing it at the same time.</figcaption>
</figure>

The figure shows one `terraform apply` run that plans and applies in one go. When you save a plan for review, plan and apply are separate runs, and each takes and releases the lock on its own. `terraform plan -out` writes the plan file and releases the lock. During review nothing holds the lock, so another run can change the state. `terraform apply` with the plan file takes the lock again, checks that the state has not changed since the plan, and only then executes it. If concurrent runs must be excluded for the whole sequence, serialize plan, review and apply in CI; [Apply Says the Saved Plan Is Stale](#apply-says-the-saved-plan-is-stale) shows what happens when they are not.

### Terraform and Ansible Division of Labor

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

Print the same facts as JSON, with the provider versions the directory selected, so a CI job can check them without parsing text:

```console
$ terraform version -json
```

On a macOS workstation, install from HashiCorp's own Homebrew tap instead of the archive. Add the tap once, because Homebrew's core formula stopped at the last release before the license change:

```console
$ brew tap hashicorp/tap
```

Install Terraform from the tap:

```console
$ brew install hashicorp/tap/terraform
```

Turn on tab completion for command names and some arguments in zsh or bash, then restart the shell so it takes effect:

```console
$ terraform -install-autocomplete
```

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

Answer yes to every state copy prompt during a migration, for a script that has already backed up the state and checked that nobody else is running:

```console
$ terraform init -migrate-state -force-copy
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

Pass one backend setting inline as `key=value` instead of from a file. Repeat the flag for each setting:

```console
$ terraform init -backend-config="key=staging/terraform.tfstate"
```

Switch the same directory from one environment's backend to another's. Without `-reconfigure`, init sees that the saved backend settings differ and stops with `Backend configuration changed`, asking you to choose between leaving the state where it is and migrating it. `-reconfigure` is the right choice when you switch environments: it points the directory at the other state and copies nothing:

```console
$ terraform init -reconfigure -backend-config=staging.backend.hcl
```

After a switch, run `terraform state list` and check that the resources belong to the environment you meant to select before you plan.

Run any command against another directory without changing into it. `-chdir` goes before the subcommand, and is how scripts and CI drive several root modules from one place:

```console
$ terraform -chdir=environments/prod init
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

## Use Modules and Pin Their Versions

A module call is a `module` block that names a source, such as a registry address or a Git URL, and passes in variables. Init downloads each module's code into `.terraform/modules`. The lock file pins providers but not modules, so pin each module yourself, or two runs a week apart can install different module code.

Pin a registry module with `version`. Here `~> 2.1` allows 2.1 and any later 2.x release and refuses 3.0:

```hcl
module "network" {
  source  = "example-org/network/aws"
  version = "~> 2.1"

  cidr_block = "10.20.0.0/16"
}
```

A Git source has no `version` argument. Pin it to a tag with `ref` in the URL instead:

```hcl
module "network" {
  source = "git::https://example.test/modules/network.git?ref=v2.1.0"
}
```

Download the modules a configuration calls, without touching providers or the backend, after you add or change a `module` block:

```console
$ terraform get
```

Check downloaded modules for newer versions within their constraints and fetch them, for example after a module author tags a release:

```console
$ terraform get -update
```

List every module call with the version init resolved, as JSON for a dependency audit (Terraform 1.10):

```console
$ terraform modules -json
```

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

### Run Module Tests

Terraform also runs module tests written in `.tftest.hcl` files with `terraform test` (Terraform 1.6; `tofu test` in OpenTofu). Each file holds `run` blocks that plan or apply the configuration and check `assert` conditions against the result. [The Testing manual](/docs/testing/) owns how to write tests, along with `tflint` and policy checks against plan JSON.

:::caution
A `run` block with `command = apply`, the default, creates real infrastructure, which can cost money, and Terraform destroys it when the file finishes. Run tests with credentials for a test account, and check the output for resources the cleanup could not destroy.
:::

Run every test file in the current directory and in `tests/`:

```console
$ terraform test
```

Run one test file while you work on it, giving its path from the working directory:

```console
$ terraform test -filter=tests/<file>.tftest.hcl
```

Print the plan or state of each run block as it runs, to see why an assertion failed:

```console
$ terraform test -verbose
```

Write a JUnit XML report, the format most CI systems display as test results:

```console
$ terraform test -junit-xml=test-results.xml
```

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

A long plan is hard to scan. List only the resources the saved plan changes, one line each with its actions, such as `update` or `delete,create` for a replacement:

```console
$ terraform show -json release.tfplan | jq -r '.resource_changes[] | select(.change.actions != ["no-op"]) | "\(.change.actions | join(",")) \(.address)"'
```

Gate CI on whether changes are pending:

```console
$ terraform plan -detailed-exitcode
```

With `-detailed-exitcode`, plan exits 0 for no changes, 1 for an error, and 2 when changes are pending.

Stop a review when the saved plan deletes anything, by listing only the addresses whose actions include `delete`. A replacement shows here too, because it deletes the old object:

```console
$ terraform show -json release.tfplan | jq -r '.resource_changes[] | select(.change.actions | index("delete")) | .address'
```

Write a plain text copy of the saved plan, without color codes, to paste into a pull request comment:

```console
$ terraform show -no-color release.tfplan > plan.txt
```

Plan in CI without any prompt, so a missing variable fails the job instead of leaving it waiting for input:

```console
$ terraform plan -input=false -out=release.tfplan
```

Stream the plan as JSON lines, one message per event, for a tool that parses progress and errors. It implies `-input=false`:

```console
$ terraform plan -json
```

Skip the refresh for a faster plan on a large state when you know nothing changed outside Terraform. The plan then cannot show drift:

```console
$ terraform plan -refresh=false
```

Wait up to five minutes for another run's state lock instead of failing at once:

```console
$ terraform plan -lock-timeout=5m
```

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

Plan one environment from its variables file into a saved plan, so the apply uses the same values the reviewer saw:

```console
$ terraform plan -var-file=prod.tfvars -out=prod.tfplan
```

Layer a file of shared values under one environment's file. Terraform reads them in order, so the environment file wins for any variable both set:

```console
$ terraform plan -var-file=common.tfvars -var-file=prod.tfvars
```

Every command that evaluates the configuration needs the same variables as plan, including `import`, `console` and `apply` without a saved plan. A required variable you forget makes the command prompt for it, or fail with `-input=false`.

Terraform also reads variables from the environment, named `TF_VAR_` followed by the variable name, such as `TF_VAR_instance_count`. When the same variable is set in several places, the highest entry in this list wins:

1. `-var` and `-var-file` on the command line, in the order you give them (the last one wins).
2. `*.auto.tfvars` and `*.auto.tfvars.json` files, in lexical order.
3. `terraform.tfvars.json`.
4. `terraform.tfvars`.
5. `TF_VAR_` environment variables.
6. The variable's `default`.

Set a variable for one command through the environment, the way CI systems inject values from their own secret store:

```console
$ TF_VAR_instance_count=3 terraform plan
```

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

Replace one resource as part of an apply. `-replace` took over from `terraform taint`, which marked a resource for replacement in state before any plan; `-replace` shows the replacement in the plan you approve instead:

```console
$ terraform apply -replace=<addr>
```

Apply only one resource and its dependencies, for example to create a network before the rest of a configuration that cannot plan without it. The caution above applies here too:

```console
$ terraform apply -target=<addr>
```

Addresses with a `for_each` key or a `count` index contain brackets and quotes. Quote the whole address in single quotes, because zsh and bash treat brackets as wildcard characters and strip the inner double quotes. Repeat `-target` to name several resources:

```console
$ terraform plan -target='module.network.aws_subnet.this["app"]' -target=module.network.aws_route_table.main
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

Apply a saved plan in CI with prompts turned off, so the job fails instead of waiting if anything asks for input:

```console
$ terraform apply -input=false release.tfplan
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

Some configurations generate a credential and publish it as a sensitive output, such as a private key for a deploy user. To write it to a file only you can read, set the file mode in the same step. The `umask 077` in the subshell makes the new file readable by you alone, and the `>` overwrites any file of that name:

```console
$ (umask 077 && terraform output -raw <output-name> > <keyfile>.pem)
```

Delete the file when the job that needed it is done. The value also stays in the state, as [A Secret Appears in Plan Output or State](#a-secret-appears-in-plan-output-or-state) explains.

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

Open the console with one environment's variables, so `var.` references resolve to the values that environment's plan uses:

```console
$ terraform console -var-file=prod.tfvars
```

Evaluate expressions against a fresh plan instead of the current state, to see what a change will produce before you apply it:

```console
$ terraform console -plan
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

Show a resource created with `for_each`, whose address carries its key in brackets. Single quotes keep the shell from treating the brackets as a wildcard and from removing the inner double quotes:

```console
$ terraform state show 'module.network.aws_subnet.this["app"]'
```

Find which address manages a real object when you know only its ID, for example an instance ID from the cloud console:

```console
$ terraform state list -id=<provider-specific-id>
```

Print every resource in the state with its recorded attributes, in the same human form as a plan:

```console
$ terraform show
```

Print the same state as JSON, for a script or a policy tool that reads every attribute:

```console
$ terraform show -json
```

Export the current state to standard output, in the state format the installed Terraform supports. The export suits inspection and most recovery tasks, but it is not necessarily a byte-for-byte copy of the backend object; when exact historical snapshots matter, keep the backend's own object versions as well:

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

The state commands that modify state also write a backup file to local disk automatically, with a remote backend as well as the local one, and you cannot turn this off. Those files hold the full state, secrets included, so protect or delete them like your own export. For recovery, rely on your explicit export and on versioning in the backend, not on the automatic files.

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

Preview a move before you make it. `-dry-run` prints what would move and changes nothing:

```console
$ terraform state mv -dry-run 'aws_subnet.this["app"]' 'aws_subnet.this["application"]'
```

Rename one `for_each` key, for example after you rename an entry in the map the resource iterates over. Without the move, the plan destroys the subnet under the old key and creates a new one under the new key:

```console
$ terraform state mv 'aws_subnet.this["app"]' 'aws_subnet.this["application"]'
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

Preview which addresses a removal would drop, without changing the state:

```console
$ terraform state rm -dry-run 'module.network.aws_subnet.this["app"]'
```

The same `state rm` warning applies to a module path: removing `module.network` forgets every resource inside that module at once.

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

The import command evaluates the configuration, so it needs the same variables as your plan. Import into a resource created with `for_each` inside a module, quoting the address in single quotes:

```console
$ terraform import -var-file=prod.tfvars 'module.network.aws_subnet.this["app"]' <provider-specific-id>
```

Prefer an `import` block (Terraform 1.5), which goes through plan and review like any other change. Since Terraform 1.16, import blocks also work inside modules:

```hcl
import {
  to = aws_instance.web
  id = "i-0abc123def456"
}
```

When you adopt many objects of the same kind, one `import` block with `for_each` (Terraform 1.7) replaces a long run of import commands. This block adopts one subnet per entry in a map of names to subnet IDs:

```hcl
variable "existing_subnet_ids" {
  type = map(string)
}

import {
  for_each = var.existing_subnet_ids
  to       = aws_subnet.this[each.key]
  id       = each.value
}
```

Generate configuration for resources named in import blocks that have no resource block yet. The flag is still marked experimental; review and edit what it writes:

```console
$ terraform plan -generate-config-out=generated.tf
```

After the apply that imports the object, run `terraform plan` again. It reports no changes when your resource block matches the real object.

### Point Resources at a Different Provider Source

State records, for every resource, the full source address of the provider that manages it, such as `registry.terraform.io/hashicorp/aws`. When a provider moves to a new namespace, or you switch to a fork or a private registry that serves the same provider, the configuration's `required_providers` changes but the state still names the old source, and Terraform keeps asking for that old provider until you change the state.

Change the provider source recorded in state, for every resource that uses it. The command lists the affected resources and asks for confirmation:

```console
$ terraform state replace-provider registry.terraform.io/<old-namespace>/<type> registry.terraform.io/<new-namespace>/<type>
```

Run `terraform init` and `terraform plan` afterwards. A clean switch shows no changes.

### Upload a Repaired State File

The last tool is for disaster recovery: uploading a state file you repaired or rescued, such as the `errored.tfstate` a failed apply leaves behind.

:::caution
`state push` overwrites the remote state completely. It refuses a different lineage or an older serial unless you add `-force`.
:::

Upload a repaired state file to the backend:

```console
$ terraform state push errored.tfstate
```

### Restore an Earlier State Version

When a bad state push, a wrong `state rm` or a damaged apply leaves the state wrong, the backend's own history is the way back. With the S3 backend and versioning turned on for the bucket, every write of the state is kept as an object version. The steps below find the last good version, download it and upload it as the current state.

List the stored versions of the state object with the time each was written, to pick the last good one:

```console
$ aws s3api list-object-versions --bucket <bucket> --prefix <key> --query 'Versions[].[VersionId,LastModified,Size]' --output table
```

Download that version to a local file:

```console
$ aws s3api get-object --bucket <bucket> --key <key> --version-id <version-id> restored.tfstate
```

Check that the file belongs to the same history as the current state. The lineage must match the one `terraform state pull | jq '{serial, lineage}'` prints, and the serial is lower:

```console
$ jq '{serial, lineage}' restored.tfstate
```

:::caution
Restoring an older version makes Terraform forget every object created after it was written. Take a fresh `state pull` backup first, so you can undo the restore.
:::

Upload the restored file as the current state. `-force` is needed because its serial is lower than the stored one:

```console
$ terraform state push -force restored.tfstate
```

Run `terraform plan` and read it closely. Objects created after the restored version now show as new resources to create; adopt them with `import` blocks instead of letting the apply create duplicates.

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

Select a workspace for one command through the environment, the way CI jobs do instead of running `workspace select`:

```console
$ TF_WORKSPACE=staging terraform plan
```

Check `workspace show` before every apply in a directory that uses workspaces. Applying production changes into the wrong workspace is the most common mistake with this feature. Since Terraform 1.15, applying a saved plan in a different workspace from the one that made it fails with an error.

:::caution
Deleting a workspace deletes its state. The command refuses while the state still tracks resources; forcing it with `-force` leaves those resources running and unmanaged.
:::

Delete a workspace you are not currently on:

```console
$ terraform workspace delete staging
```

Delete a workspace whose state still tracks resources, only when another state has taken those resources over or you mean to abandon them:

```console
$ terraform workspace delete -force staging
```

## Keep State Accurate: Drift and Lock Contention

Once several people and pipelines share one state, two problems appear. The state stops matching the real infrastructure, which is called drift. And two runs try to write the same state at the same time, which is called lock contention. This section shows how to detect each one, how to recover, and how to arrange state so both happen less often.

### Infrastructure Drift Definition

Drift is any difference between the real infrastructure and what the state records. It happens when someone changes an object outside Terraform: an engineer edits a firewall rule in the cloud console, an autoscaler changes an instance count, or another tool adds a tag. For example, the state says a security group allows port 443 only, and someone adds port 22 by hand. The next `terraform plan` refreshes the state, sees port 22, and proposes to remove it. Nobody asked for that change in code, so the plan surprises the reviewer.

### Detect Drift With a Refresh-Only Plan

A refresh-only plan reads every object from the API and compares it with the state. It does not propose any change to the infrastructure, so it shows drift on its own, without the changes your code would make.

Show drift without proposing fixes:

```console
$ terraform plan -refresh-only
```

The output starts with `Note: Objects have changed outside of Terraform` and lists each changed object, for example `# aws_security_group.web has been changed` or `# local_file.motd has been deleted`. When nothing drifted, it prints `No changes. Your infrastructure still matches the configuration.`

Add `-detailed-exitcode` to use the result in a script. The exit code is 0 for no drift, 1 for an error and 2 for drift:

```console
$ terraform plan -refresh-only -detailed-exitcode
```

### Check for Drift on a Schedule

Drift that nobody looks for appears in the middle of an unrelated change, when the reviewer is least ready for it. Run the refresh-only plan on a schedule instead, for example every night, and alert on exit code 2. The [Pipelines manual](/docs/pipelines/#actions-choose-what-starts-a-workflow) shows the `schedule` trigger for GitHub Actions.

A scheduled drift job needs read access to the state and to every API the configuration reads. It never applies, so it needs no permission to change infrastructure. It does need to take the state lock, which is a write: with the S3 backend's lock file, allow `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject` on the state's `.tflock` key only. Give the job its own role with read-only infrastructure and state access plus those lock permissions, separate from the role that applies.

A refresh-only plan still takes the state lock while it runs, so a slow drift check can block a real apply. Add `-lock-timeout` to both jobs, so each one waits for the other instead of failing:

```console
$ terraform plan -refresh-only -detailed-exitcode -lock-timeout=10m
```

### Decide Which Side Wins

Every drift report needs a decision: does the real infrastructure win, or does the code win? Ask who made the change and why before you run anything.

- **The code wins** when the change was a mistake or a temporary fix that is no longer needed. Run a normal `terraform plan` and `terraform apply`. Terraform changes the object back to match the code.
- **The real infrastructure wins** when the change was correct and must stay, such as an emergency firewall rule. Update the configuration to match it first. Then run `terraform plan` and confirm it reports no changes for that object.
- **Record the change in state only** when you want the state to show the real values before the code catches up. Run `terraform apply -refresh-only`, as [Plan Shows Changes Nobody Made](#plan-shows-changes-nobody-made) shows. The next normal plan still proposes to undo the change until the code matches.

### Appropriate and Risky Uses of `ignore_changes`

The `lifecycle` block's `ignore_changes` argument tells Terraform to ignore differences in the listed attributes when it plans an update. Terraform still uses those attributes when it creates the object. `ignore_changes = all` ignores every attribute, so Terraform creates and destroys the object but never updates it.

Use it when another system owns an attribute by design. A common case is the desired count of an autoscaling group that an autoscaler changes all day:

```hcl
resource "aws_autoscaling_group" "web" {
  # ...
  desired_capacity = 2

  lifecycle {
    ignore_changes = [desired_capacity]
  }
}
```

`ignore_changes` is a warning sign when it covers an attribute that a person changes by hand. Each new entry then hides drift instead of fixing its cause, and the code no longer describes the real object. If a list grows every month, or if it contains `all`, find out who changes those attributes and move that work into code or into the system that owns it.

### State Locking Mechanism

A state lock is a marker that says "one run is writing this state now". Terraform takes the lock automatically for `plan`, `apply`, the `state` commands and every other operation that could write state, and releases it when the operation ends. A second run that finds the lock fails at once with `Error acquiring the state lock`, unless you add `-lock-timeout`, which makes it wait. Without the lock, two runs could each write their own version of the state, and the second write would lose the first run's changes.

Each backend stores the lock in its own way. When a run dies without releasing the lock, this is what stays behind:

| Backend | Where the Lock Lives | What a Stuck Lock Looks Like |
| --- | --- | --- |
| Local | An operating system lock on the state file, plus `.terraform.tfstate.lock.info` beside it | The lock ends when the process ends; a stuck local lock means the process still runs |
| S3 with `use_lockfile = true` | An object named after the state key plus `.tflock`, such as `network/terraform.tfstate.tflock` | That `.tflock` object remains in the bucket |
| S3 with `dynamodb_table` | An item in the DynamoDB table whose `LockID` is `<bucket>/<key>` and whose `Info` attribute holds the lock details | That item remains in the table |
| `azurerm` | An infinite lease on the state blob, with the lock details in the blob metadata key `terraformlockid` | The blob shows a lease state of leased |
| `gcs` | An object named `<prefix>/<workspace>.tflock`, such as `network/default.tflock` | That `.tflock` object remains in the bucket |

Terraform deprecates DynamoDB locking for the S3 backend and recommends `use_lockfile`. During a move from one to the other, you can set both: a run must then take both locks. OpenTofu supports both S3 methods and has no plan to deprecate DynamoDB locking.

The S3 lock file needs its own permissions. The role that runs Terraform needs `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject` on the `.tflock` object, not only on the state object.

### Recognize a Stuck Lock

Every lock error prints the same block of lock information. This is one from a second run that started while an apply was still running:

```text
Error: Error acquiring the state lock

Error message: resource temporarily unavailable
Lock Info:
  ID:        a98944e6-0044-4180-81d2-f4d73a78ff07
  Path:      terraform.tfstate
  Operation: OperationTypeApply
  Who:       ci@runner-7
  Version:   1.17.3
  Created:   2026-12-12 19:57:44.530109501 +0000 UTC
  Info:
```

The `Error message` line depends on the backend; the block below it is the same for all of them. `ID` identifies this lock. `Operation` says what the holder was doing, `Who` names the user and host, and `Created` says when it started. A lock that is a few minutes old and belongs to a running CI job is normal contention: wait. A lock that is hours old and belongs to a CI job that was cancelled, or to a laptop that went to sleep, is a stuck lock.

While you wait for a held lock, you can still read a plan without taking the lock. Plan writes no state, so this is safe for looking, but the result can be out of date the moment the other run finishes. Never combine `-lock=false` with `apply` or a `state` command, because two runs could then write the state at once:

```console
$ terraform plan -lock=false
```

To read a stuck DynamoDB lock directly, fetch its item. Replace the bucket and key with your own:

```console
$ aws dynamodb get-item --table-name <lock-table> --key '{"LockID": {"S": "example-tfstate/network/terraform.tfstate"}}'
```

### Release a State Lock by Hand Safely

`terraform force-unlock` removes a lock from the backend. It does not touch the infrastructure or the state contents. The Terraform documentation says to use it only to release your own lock when automatic release failed, because releasing a lock that a live run holds lets two runs write the state at once.

Release a lock only after all three of these are true:

1. The process named in `Who` has stopped. Check the CI job's status, or ask the person.
2. No other run started after it. Check CI for queued or running jobs on the same state.
3. You have a fresh backup of the state, taken with `terraform state pull`.

Then release it with the ID from the error message:

```console
$ terraform force-unlock <lock-id>
```

The command asks for confirmation; `-force` skips the question, for use in a script after it has made the same three checks:

```console
$ terraform force-unlock -force <lock-id>
```

The lock ID works as a one-time token: the backend releases only the lock with that ID, so an ID copied from an old error does not release a newer lock.

`force-unlock` does not work on the local backend from another process. The operating system releases a local lock when the process that holds it exits. If a local state stays locked, find and stop that process.

If the stopped run was an apply, it may have changed real objects without saving them to state. After you release the lock, run `terraform plan` and read it closely before any apply. [Apply Failed Partway Through](#apply-failed-partway-through) covers the cleanup.

### Split State to Reduce Contention

One lock covers one state. When one state holds the network, the cluster and every application, any change to any of them blocks all the others, and every plan refreshes every object. Splitting the configuration into several root modules, each with its own state key, gives each part its own lock and a shorter refresh.

Split along lines where change rates and owners differ. A common split has three states: `network/terraform.tfstate` changes a few times a year, `cluster/terraform.tfstate` changes monthly, and one state per application changes daily. A slow application apply then never blocks an urgent network fix. A smaller state also limits what one bad apply can damage.

Splitting adds one cost: one state now needs values from another, such as a subnet ID. Two ways to pass them:

- Publish the value somewhere the consumer can read it, such as a DNS record, a parameter store entry or an object in a bucket, and read it with a data source. The Terraform documentation recommends this.
- Read the other state's root outputs with the `terraform_remote_state` data source. This works, but the reader needs read access to the whole state, which often holds secrets, as [A Secret Appears in Plan Output or State](#a-secret-appears-in-plan-output-or-state) explains.

To move existing resources from one state to another without re-creating them, use a `removed` block with `destroy = false` in the old configuration and an `import` block in the new one. Both go through plan and review. [Edit the State: Move, Forget and Adopt Resources](#edit-the-state-move-forget-and-adopt-resources) shows both blocks.

## Destroy Infrastructure

Destroy is plan and apply in reverse: it deletes everything the state tracks. Use it to remove a test environment you no longer need. Preview it before you run it, and check the directory and workspace first.

:::caution
`terraform destroy` deletes every resource in the state. There is no undo; the only recovery is rebuilding from configuration and restoring data from backups.
:::

Preview exactly what a destroy would delete:

```console
$ terraform plan -destroy
```

Save the destroy plan to a file, so the teardown that runs is the one someone reviewed:

```console
$ terraform plan -destroy -out=destroy.tfplan
```

Apply the saved destroy plan. There is no prompt, because the plan file is the approval:

```console
$ terraform apply destroy.tfplan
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

A provider mirror is a directory that holds provider packages in the layout Terraform expects, so init can install from disk instead of a registry. `terraform providers mirror` downloads packages only for the platform it runs on unless you name others with `-platform`. Build a local provider mirror on a connected machine, for a Linux destination on x86-64:

```console
$ terraform providers mirror -platform=linux_amd64 /opt/terraform/providers
```

Repeat `-platform` for each additional platform that will run Terraform from the mirror. Before the mirror crosses the gap, check that the lock file, the provider packages and the destination platform agree: the lock file needs checksums for that platform, and the mirror needs its packages. Copy the directory to the disconnected host. Then either initialize with `-plugin-dir`, which installs providers only from that directory:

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

Point one run at a CLI configuration file of your own, such as the mirror settings above saved beside the mirror, without touching `~/.terraformrc`:

```console
$ TF_CLI_CONFIG_FILE=/opt/terraform/mirror.tfrc terraform init
```

With OpenTofu, `tofu providers mirror` stores providers under `registry.opentofu.org`, so use that hostname in both patterns. A mirror built for one tool does not satisfy the other.

If the lock file lacks checksums for the disconnected host's platform, record them on that host from the copied mirror, because the registry is out of reach:

```console
$ terraform providers lock -fs-mirror=/opt/terraform/providers -platform=linux_amd64
```

Dump the full schema of every installed provider as JSON:

```console
$ terraform providers schema -json
```

Pipe that to `jq` to answer "what arguments does this resource take" without leaving the terminal. List the argument and attribute names of one resource type:

```console
$ terraform providers schema -json | jq '.provider_schemas["registry.terraform.io/hashicorp/aws"].resource_schemas.aws_instance.block.attributes | keys'
```

Nested blocks, such as `root_block_device`, sit under `.block.block_types` instead of `.block.attributes`.

## Change Behavior With Environment Variables

Terraform reads a set of environment variables that change how every command behaves. Set them in a CI job's definition or in your shell profile, instead of repeating the same flags on every command. Three are covered where they matter: `TF_VAR_` names in [Pass Values Into a Plan](#pass-values-into-a-plan), `TF_WORKSPACE` in [Workspaces](#workspaces), and `TF_LOG` in [Turn On Debug Logs](#turn-on-debug-logs). Each variable below works the same way with `tofu`.

Tell Terraform it runs in automation, so its output stops suggesting commands to run next, which nobody reading a CI log can act on:

```console
$ export TF_IN_AUTOMATION=1
```

Turn off prompts for every command, the same as adding `-input=false` to each:

```console
$ export TF_INPUT=0
```

Add flags to one subcommand from the environment. `TF_CLI_ARGS_plan` reaches `plan` only. Prefer it over plain `TF_CLI_ARGS`, which inserts its flags into every command, including commands that reject them:

```console
$ TF_CLI_ARGS_plan="-lock-timeout=5m" terraform plan
```

Every working directory downloads its own copy of each provider, which wastes time and disk when you have many. A shared plugin cache keeps one copy. Create the cache directory first, because Terraform does not create it:

```console
$ mkdir -p "$HOME/.terraform.d/plugin-cache"
```

Turn the cache on for every later init:

```console
$ export TF_PLUGIN_CACHE_DIR="$HOME/.terraform.d/plugin-cache"
```

Terraform uses a cached provider only when it matches a checksum in the lock file, so keep committing `.terraform.lock.hcl`.

Keep the per-directory data that init writes, including the saved backend settings, somewhere other than `.terraform`. With one data directory per environment, one checkout can hold several initialized backends at once. Set it the same way for every command that follows, or those commands read the default `.terraform` instead:

```console
$ export TF_DATA_DIR=.terraform-prod
```

Give a slow registry or mirror more time to answer than the default of 10 seconds, when init fails with a registry timeout:

```console
$ export TF_REGISTRY_CLIENT_TIMEOUT=30
```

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

## Work With OpenTofu

OpenTofu's command line mirrors Terraform's, so every command earlier in this manual works with `tofu` in place of `terraform`, apart from the features [Terraform and OpenTofu](#terraform-and-opentofu) lists for one tool only. This section shows the everyday cycle once with `tofu`, then the steps to move a configuration between the two tools, then the OpenTofu features Terraform does not have.

### Install OpenTofu and Run the Core Cycle

Install OpenTofu on macOS or Linux with Homebrew, from the core formula:

```console
$ brew install opentofu
```

Confirm the version. The first line reads `OpenTofu v1.13.11` on the release this manual covers:

```console
$ tofu version
```

Initialize the working directory. Providers with short names, such as `hashicorp/aws`, now come from `registry.opentofu.org`:

```console
$ tofu init
```

Check formatting across the tree without changing files, as the first step of a pipeline:

```console
$ tofu fmt -recursive -check
```

Validate the configuration:

```console
$ tofu validate
```

Save a plan for review:

```console
$ tofu plan -out=release.tfplan
```

Apply the reviewed plan:

```console
$ tofu apply release.tfplan
```

List the resources in state:

```console
$ tofu state list
```

Run the module tests. OpenTofu reads `.tftest.hcl` files and its own `.tofutest.hcl` files, and prefers the `.tofutest.hcl` file when two share a name, so one module can carry tests for each tool:

```console
$ tofu test
```

Destroy everything the state tracks, with a confirmation prompt. The cautions in [Destroy Infrastructure](#destroy-infrastructure) apply unchanged:

```console
$ tofu destroy
```

### Move a Configuration From Terraform to OpenTofu

The move changes which binary reads the configuration and writes the state; the infrastructure itself stays as it is. OpenTofu's migration guide describes it as reversible, provided you keep a backup. First take a state backup with `terraform state pull`, as [Edit the State: Move, Forget and Adopt Resources](#edit-the-state-move-forget-and-adopt-resources) shows, and stop every pipeline that runs Terraform against this state. Then run `tofu init` in the same directory.

Confirm that OpenTofu reads the state and proposes nothing. Exit code 0 means no changes; 2 means stop and find out why before you apply anything:

```console
$ tofu plan -detailed-exitcode
```

Run an apply, the last step of the migration guide, so OpenTofu writes the state. It must report no changes:

```console
$ tofu apply
```

Then make a small, harmless change, such as a tag, and take it through plan and apply to prove the whole cycle works before you switch the pipelines over.

To move back to Terraform, stop running `tofu`, restore the backup if OpenTofu wrote the state ([Restore an Earlier State Version](#restore-an-earlier-state-version) shows how), and run `terraform init` and `terraform plan`, which must show no changes. This only works while the configuration uses no OpenTofu-only feature. Decrypt an encrypted state first, as [Encrypt State and Plan Files](#encrypt-state-and-plan-files) describes.

### Pass Variables to Init

OpenTofu evaluates variables and locals early (1.8), so a backend block and a module `source` can use them. This backend picks its state key from a variable, so one configuration serves every environment without a separate backend settings file:

```hcl
variable "environment" {
  type = string
}

terraform {
  backend "s3" {
    bucket       = "example-tfstate"
    key          = "${var.environment}/terraform.tfstate"
    region       = "us-east-1"
    use_lockfile = true
  }
}
```

Init needs those values, because it configures the backend and downloads modules before any plan. Pass the environment's variables file at init:

```console
$ tofu init -var-file=prod.tfvars
```

### Leave Resources Out of a Plan

`-target` names what to include; OpenTofu also has the opposite, `-exclude` (1.9), which plans everything except the named resource and the resources that depend on it. Use it for recovery, for example to hold back a failing change to one resource while the rest ships, and follow it with a full plan.

Plan everything except one resource and its dependents:

```console
$ tofu plan -exclude=<addr>
```

Read a long list of addresses from a file instead of the command line (1.10). The file holds one address per line; lines that start with `#` are comments. `-target-file` works the same way for targeting:

```console
$ tofu plan -exclude-file=exclude.txt
```

`-target` and `-target-file` cannot be combined with `-exclude` or `-exclude-file` in one command.

### Encrypt State and Plan Files

OpenTofu can encrypt state and plan files on the client before they reach the backend (1.7), so a reader of the bucket sees ciphertext instead of secrets. You configure an `encryption` block with a key provider, which supplies the key, and a method, which encrypts with it. `pbkdf2` derives a key from a passphrase of at least 16 characters; `aws_kms`, `gcp_kms`, `azure_vault` and `openbao` take keys from a key management service.

An existing state is unencrypted, and once encryption is on, OpenTofu refuses to read plain text. The `fallback` block lets it read the old unencrypted state once while it writes the new encrypted one:

```hcl
variable "state_passphrase" {
  type      = string
  sensitive = true
}

terraform {
  encryption {
    key_provider "pbkdf2" "main" {
      passphrase = var.state_passphrase
    }

    method "aes_gcm" "main" {
      keys = key_provider.pbkdf2.main
    }

    method "unencrypted" "migrate" {}

    state {
      method = method.aes_gcm.main

      fallback {
        method = method.unencrypted.migrate
      }
    }

    plan {
      method = method.aes_gcm.main

      fallback {
        method = method.unencrypted.migrate
      }
    }
  }
}
```

Run `tofu apply` to write the state encrypted, then delete both `fallback` blocks. Add `enforced = true` inside `state` and `plan` so OpenTofu refuses to write either one unencrypted.

:::caution
Losing the passphrase or the key means losing the state. Keep the key in a secret store with its own backup, and never change the method until a migration finishes.
:::

Keep the encryption settings out of the committed code, for example in a file your CI system injects, by passing them in the `TF_ENCRYPTION` environment variable. OpenTofu merges them with any `encryption` block, and the environment wins:

```console
$ export TF_ENCRYPTION="$(cat encryption.hcl)"
```

To go back to an unencrypted state, reverse the migration: make `unencrypted` the primary method, move `aes_gcm` into `fallback`, set `enforced = false`, and apply.

### Build an OpenTofu Provider Mirror

A disconnected host running OpenTofu needs a mirror built by `tofu`, because OpenTofu installs providers from its own registry. Build it on a connected machine for a Linux destination on x86-64:

```console
$ tofu providers mirror -platform=linux_amd64 /opt/tofu/providers
```

The CLI configuration from [Provider Lock Files and Offline Mirrors](#provider-lock-files-and-offline-mirrors) then points at this directory, with `registry.opentofu.org/*/*` in both patterns.

## Failure Modes and Fixes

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

[Release a State Lock by Hand Safely](#release-a-state-lock-by-hand-safely) lists the checks to make first, and [State Locking Mechanism](#state-locking-mechanism) shows where each backend keeps its lock. If locks collide every day, split the state as [Split State to Reduce Contention](#split-state-to-reduce-contention) describes.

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

If the configuration should win instead, run a normal apply and Terraform reverts the drift. Decide which side is correct before running either; [Decide Which Side Wins](#decide-which-side-wins) walks through the choice. If nothing changed in the real infrastructure, compare `terraform version` against the last good run and read the provider's changelog.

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

Render the graph as an image when the text is too long to follow. The `dot` program comes with Graphviz, which you install separately; the `>` overwrites any existing `graph.svg`:

```console
$ terraform graph | dot -Tsvg > graph.svg
```

Color the edges of the loop itself. `-draw-cycles` works only with a full operation graph, which `-type` selects:

```console
$ terraform graph -type=plan -draw-cycles | dot -Tsvg > cycles.svg
```

Print the graph as a Mermaid diagram instead, which GitHub and GitLab render inside Markdown (Terraform 1.16):

```console
$ terraform graph -format=mermaid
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
| Switch to another environment's backend | `terraform init -reconfigure -backend-config=<file>` |
| Run in another directory | `terraform -chdir=<dir> <command>` |
| Format and validate | `terraform fmt -recursive -check`, `terraform validate` |
| Plan and save | `terraform plan -out=release.tfplan` |
| Plan with a variables file | `terraform plan -var-file=<file>.tfvars` |
| Apply the reviewed plan | `terraform apply release.tfplan` |
| CI change gate (exit 2 = changes) | `terraform plan -detailed-exitcode` |
| Show drift only | `terraform plan -refresh-only` |
| Accept drift into state | `terraform apply -refresh-only` |
| Scheduled drift check (exit 2 = drift) | `terraform plan -refresh-only -detailed-exitcode -lock-timeout=10m` |
| Wait for a held lock instead of failing | add `-lock-timeout=<duration>` |
| Replace one resource | `terraform plan -replace=<addr>` |
| Apply one resource and its dependencies | `terraform apply -target=<addr>` |
| List what a saved plan changes | `terraform show -json <plan> \| jq -r '.resource_changes[] \| ...'` |
| Plan without taking the lock (read only) | `terraform plan -lock=false` |
| Preview a destroy | `terraform plan -destroy` |
| Read an output in a script | `terraform output -raw <name>` |
| All outputs as JSON | `terraform output -json` |
| Back up state | `terraform state pull > state.backup.json` |
| List and show state | `terraform state list`, `terraform state show <addr>` |
| Forget a resource, keep it running | `terraform state rm <addr>` or a `removed` block |
| Rename an address | `terraform state mv` or a `moved` block |
| Preview a state change | `terraform state mv -dry-run`, `terraform state rm -dry-run` |
| Find the address of a real object | `terraform state list -id=<id>` |
| Adopt an existing resource | an `import` block, then `terraform plan` |
| Import into a keyed resource | `terraform import -var-file=<file> '<addr>["<key>"]' <id>` |
| Change a provider's source in state | `terraform state replace-provider <old> <new>` |
| Current workspace | `terraform workspace show` |
| Switch workspace | `terraform workspace select <name>` |
| Lock checksums for all platforms | `terraform providers lock -platform=<os_arch>` |
| Build an offline provider mirror | `terraform providers mirror <dir>` |
| Release a dead lock | `terraform force-unlock <lock-id>` |
| Debug log to a file | `TF_LOG=DEBUG TF_LOG_PATH=<file> terraform <command>` |
| Run module tests | `terraform test`, `tofu test` |
| Restore an earlier state version | `terraform state push -force <file>` |
| Plan all but one resource (OpenTofu) | `tofu plan -exclude=<addr>` |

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
- [S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3): `use_lockfile`, the `.tflock` object and its permissions, and the deprecated DynamoDB locking.
- [`terraform state` command](https://developer.hashicorp.com/terraform/cli/commands/state): local backup files written by modifying subcommands, including with remote state.
- [`terraform state pull`](https://developer.hashicorp.com/terraform/cli/commands/state/pull) and [`terraform providers mirror`](https://developer.hashicorp.com/terraform/cli/commands/providers/mirror): the format upgrade on pull and the `-platform` option.
- [State locking](https://developer.hashicorp.com/terraform/language/state/locking): when Terraform locks, the lock ID, and when to release a lock by hand. The `force-unlock` page in the CLI command reference adds that another process cannot release a local state lock.
- [The `terraform_remote_state` data source](https://developer.hashicorp.com/terraform/language/state/remote-state-data): full state access for readers and the recommendation to publish shared values elsewhere.
- [`azurerm` backend](https://developer.hashicorp.com/terraform/language/backend/azurerm), [`gcs` backend](https://developer.hashicorp.com/terraform/language/backend/gcs) and the [backend source code](https://github.com/hashicorp/terraform/tree/main/internal/backend/remote-state): blob lease locking with `terraformlockid` metadata, the GCS `.tflock` object and the DynamoDB `LockID` item.
- [OpenTofu S3 backend](https://opentofu.org/docs/language/settings/backends/s3/): S3 lock files, DynamoDB locking kept without deprecation, and both methods together.
- [Dependency lock file](https://developer.hashicorp.com/terraform/language/files/dependency-lock) and [CLI configuration file](https://developer.hashicorp.com/terraform/cli/config/config-file): lock file behavior, provider mirrors and `provider_installation`.
- [Debugging Terraform](https://developer.hashicorp.com/terraform/internals/debugging): `TF_LOG`, `TF_LOG_CORE`, `TF_LOG_PROVIDER` and `TF_LOG_PATH`.
- [Provisioners](https://developer.hashicorp.com/terraform/language/provisioners): HashiCorp's guidance to exhaust alternatives before using provisioners.
- [HashiCorp licensing FAQ](https://www.hashicorp.com/license-faq): the move to the Business Source License.
- [OpenTofu documentation](https://opentofu.org/docs/), [migration guide](https://opentofu.org/docs/intro/migration/) and [releases](https://github.com/opentofu/opentofu/releases): OpenTofu versions, migration steps, state encryption, `-exclude`, CLI configuration locations and the default registry.
- [Environment variables](https://developer.hashicorp.com/terraform/cli/config/environment-variables): `TF_IN_AUTOMATION`, `TF_INPUT`, `TF_CLI_ARGS`, `TF_DATA_DIR`, `TF_WORKSPACE`, `TF_PLUGIN_CACHE_DIR` and `TF_REGISTRY_CLIENT_TIMEOUT`.
- [`terraform test`](https://developer.hashicorp.com/terraform/cli/commands/test) and [module sources](https://developer.hashicorp.com/terraform/language/modules/sources): test options and the real infrastructure tests create, and pinning registry and Git modules.
- [Amazon S3 versioning](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Versioning.html) and the [`list-object-versions`](https://docs.aws.amazon.com/cli/latest/reference/s3api/list-object-versions.html) and [`get-object`](https://docs.aws.amazon.com/cli/latest/reference/s3api/get-object.html) commands: restoring an earlier state version.
- [OpenTofu state and plan encryption](https://opentofu.org/docs/language/state/encryption/), [`tofu plan`](https://opentofu.org/docs/cli/commands/plan/), [`tofu init`](https://opentofu.org/docs/cli/commands/init/), [`tofu test`](https://opentofu.org/docs/cli/commands/test/), [targeting files](https://opentofu.org/docs/cli/state/resource-addressing/) and [Homebrew install](https://opentofu.org/docs/intro/install/homebrew/): key providers, the fallback migration, `TF_ENCRYPTION`, `-exclude`, `-exclude-file`, early variables at init and `.tofutest.hcl` files.
- [OpenTofu at the CNCF](https://www.cncf.io/projects/opentofu/): Sandbox acceptance date.

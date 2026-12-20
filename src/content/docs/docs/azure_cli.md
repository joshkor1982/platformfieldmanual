---
title: "Azure CLI Field Manual"
description: "Install, pin and sign in to the az command line, keep tenants and subscriptions apart, find any command, shape output with JMESPath for scripts, and recognize the failures you meet in a terminal and in CI."
sidebar:
  label: "Azure CLI"
  order: 137
---

Download the [Azure CLI PDF](/field-manuals/azure_cli.pdf) for offline use, the [EPUB](/field-manuals/epub/azure_cli.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#azure-cli-field-manual).

## About This Manual

This manual teaches the Azure command-line interface, `az`, as a tool: install and pin it, sign in as a person, a workload or a pipeline, keep tenants and subscriptions apart, find commands from the built-in help, shape output for scripts, and read its failures. It does not teach the Azure services. For tenants, subscriptions, resource groups, role-based access control (RBAC) and locks, read [the Azure manual](/docs/azure/) first. You need a shell and basic JSON. If something is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes). The companion manuals cover [the AWS CLI](/docs/aws_cli/) and [the Google Cloud CLI](/docs/gcloud_cli/).

It was checked against Microsoft Learn's Azure CLI documentation, the command reference and the `Azure/azure-cli` GitHub releases on 2026-12-17, and written against **Azure CLI 2.94.1**, the newest release on that date, published on GitHub on 2026-12-07. A new minor version ships about once a month, so compare `az version` with the release notes before you rely on a flag this manual marks as new.

## Purpose and Scope

The Azure CLI is a Python program that turns a command such as `az vm list` into authenticated HTTPS calls to Azure's APIs and prints the JSON that comes back. It runs on Linux, macOS and Windows. Most commands call **Azure Resource Manager**, the control-plane API at `management.azure.com` that creates, changes and deletes resources. Some call a service's **data plane** instead, such as a storage account's blob endpoint, and the `az ad` commands call **Microsoft Graph**, the API for Microsoft Entra ID.

A few terms carry the rest of the manual:

- A **tenant** is one Microsoft Entra ID directory. A **subscription** is the billing and quota container that holds resource groups; each trusts one tenant, and most commands act inside exactly one subscription.
- A **service principal** is the identity an application or pipeline signs in as. A **managed identity** is one that Azure creates for a resource and whose credentials you never see.
- An **access token** proves who you are for about an hour. A **refresh token** gets new access tokens without asking you again. **MSAL**, the Microsoft Authentication Library, is the code in `az` that obtains and caches both.
- The **configuration folder** holds settings, the accounts and subscriptions you signed in to, and the token cache. It is `~/.azure` unless the `AZURE_CONFIG_DIR` environment variable names another folder.
- **JMESPath** is a query language for JSON, used by the `--query` option on every command.

The figure follows one command from your shell to Azure and back.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/azure_cli-light.svg" alt="How one Azure CLI command runs. 1: you type an az command in your shell, such as az vm list with --query and --output. 2: az resolves its settings, with flags on the command line first, then AZURE_ environment variables, then the config file in the configuration folder, which also holds the active account, subscription and cloud. 3: az takes an access token from the token cache in the same folder; if the token has expired it asks Microsoft Entra ID for a new one. 4: az sends an HTTPS request with that token to Azure Resource Manager, or to a data-plane or Microsoft Graph endpoint of the active cloud. 5: the JSON reply is filtered by --query on your machine and printed in the --output format, and az exits with a status code your script can test." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/azure_cli-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Everything that decides which identity, subscription and cloud a command uses lives in one folder on your disk. Point AZURE_CONFIG_DIR at another folder and you get a separate, signed-out CLI.</figcaption>
</figure>

### Configuration Setting Precedence Order

A setting such as the output format or a default resource group can come from several places. The CLI takes the first it finds:

| Order | Source | Example |
| --- | --- | --- |
| 1 | A parameter on the command line | `--output table`, `--resource-group rg-web` |
| 2 | An environment variable named `AZURE_{SECTION}_{NAME}` | `AZURE_CORE_OUTPUT=table` |
| 3 | A local file from `az config set --local`, found by searching from the working directory up to the root | `defaults.group` for one project |
| 4 | The global file, `$AZURE_CONFIG_DIR/config` | written by `az config set` |
| 5 | The built-in default | JSON output |

The identity is always the account `az login` stored in the configuration folder. Unlike the Azure SDKs, `az` does not sign in from variables such as `AZURE_CLIENT_SECRET`. The subscription is the `--subscription` parameter if you pass one, and otherwise the active subscription stored in that folder.

## Install and Pin the CLI

Install from Microsoft's signed package repository, and pin the version in anything automated: the CLI changes monthly, and a default that moves under a script breaks pipelines that worked yesterday.

### Linux With apt

On Debian and Ubuntu, add Microsoft's signed repository. Microsoft also offers a one-line script, `https://azurecliprod.blob.core.windows.net/$root/deb_install.sh`, that runs the same steps; read it before you pipe it to `sudo bash`.

Install the tools the steps need:

```console
$ sudo apt-get install apt-transport-https ca-certificates curl gnupg lsb-release
```

Create the keyring folder if it is missing:

```console
$ sudo install -d -m 0755 /etc/apt/keyrings
```

Download Microsoft's signing key into a keyring used only for this repository:

```console
$ curl -sLS https://packages.microsoft.com/keys/microsoft.asc | gpg --dearmor | sudo tee /etc/apt/keyrings/microsoft.gpg > /dev/null
```

Make the key readable by `apt`:

```console
$ sudo chmod go+r /etc/apt/keyrings/microsoft.gpg
```

Save the repository definition as `/etc/apt/sources.list.d/azure-cli.sources`, replacing `noble` with the output of `lsb_release -cs` and `amd64` with the output of `dpkg --print-architecture`:

```text
Types: deb
URIs: https://packages.microsoft.com/repos/azure-cli/
Suites: noble
Components: main
Architectures: amd64
Signed-by: /etc/apt/keyrings/microsoft.gpg
```

The `Signed-by` line is the verification: `apt` rejects this repository's packages unless Microsoft's key signed its index. Refresh the package lists:

```console
$ sudo apt-get update
```

List the versions on offer:

```console
$ apt-cache policy azure-cli
```

Install one exact version. The package version is the CLI version, `-1~`, and the code name:

```console
$ sudo apt-get install azure-cli=2.94.1-1~noble
```

Hold it so a routine upgrade does not move it:

```console
$ sudo apt-mark hold azure-cli
```

On RHEL and its relatives, import the key with `rpm --import`, add the `packages-microsoft-prod` repository and run `sudo dnf install azure-cli`; on Azure Linux, use `tdnf`. The apt and dnf packages carry their own embedded Python, so the system Python does not matter.

### macOS and Windows

On macOS, use Homebrew. Since 2.85.0, Microsoft also publishes a Homebrew cask, a signed prebuilt package that is the route to broker sign-in on macOS:

```console
$ brew install --cask azure-cli
```

On Windows, WinGet installs the 64-bit package and `--version` pins it. Release 2.94.1 retired the 32-bit Windows packages. In PowerShell:

```console
$ winget install --exact --id Microsoft.AzureCLI --version 2.94.1
```

Each GitHub release lists SHA-256 hashes for its Linux and macOS `.tar.gz` builds, the x64 MSI and the x64 ZIP. When you download a file by hand, compare its hash with that list before you install it.

Confirm the installed CLI and extension versions:

```console
$ az version
```

### Upgrade on Purpose

`az upgrade`, still a preview command, updates the CLI and by default every extension. On a workstation, run it when you choose to:

```console
$ az upgrade --yes
```

On a build agent, never run it: change the pinned version in the image and test it like any dependency. Container images at `mcr.microsoft.com/azure-cli` also carry per-version tags.

### Turn On Completion

Most Linux packages enable Bash completion. For zsh with Homebrew, add these lines to `~/.zshrc`:

```text
autoload bashcompinit && bashcompinit
source $(brew --prefix)/etc/bash_completion.d/az
```

For PowerShell, copy the completer block from Microsoft's Windows install page into your profile.

### Install on a Disconnected Machine

A machine with no internet path needs the CLI, any extensions, and settings that never try to reach the internet. On a connected machine with the same distribution and architecture, download the package without installing it:

```console
$ apt-get download azure-cli=2.94.1-1~noble
```

On RHEL, `dnf download azure-cli` does the same. Record the file's SHA-256 hash, carry it across, check the hash and install it with `sudo apt-get install ./<file>.deb`. On Windows, the x64 ZIP package needs no administrator rights: unzip it and run `bin\az.cmd`.

Extensions are Python wheel files. Download the wheel on the connected side and install it from the file:

```console
$ az extension add --source ./<extension-name>-<version>-py3-none-any.whl --yes
```

A team can host its own copy of Microsoft's extension index and point `extension.index_url` at it. Then turn off [dynamic install](#extensions) and [telemetry](#telemetry), which call out.

## Sign In

Every command needs an identity, and the right sign-in depends on who runs the command. People sign in interactively. Workloads on Azure use a managed identity. Pipelines outside Azure use a federated token. A stored secret is the last resort.

### Sign In as a Person

Start an interactive sign-in:

```console
$ az login
```

On Windows 10 and later, `az` has used **Web Account Manager (WAM)**, the sign-in broker built into Windows, by default since 2.61.0. On Linux and macOS, `az` opens a browser. Since 2.91.0, macOS has an opt-in broker in preview (`core.enable_broker_on_mac=true`) that needs a compatible broker such as Microsoft Intune Company Portal. If no browser can open, as over SSH, `az` falls back to the **device code flow**: it prints a code that you enter at `https://aka.ms/devicelogin` on another device. Force it:

```console
$ az login --use-device-code
```

If your account sees more than one subscription, `az` then shows the **subscription selector**, a numbered list across your tenants. Type a number, or press Enter to keep the one marked `*`. Service principals and managed identities never see it.

Name the tenant when you belong to several, so `az` does not try each in turn:

```console
$ az login --tenant <tenant-id>
```

With thousands of subscriptions, skip discovery (since 2.86.0; needs `--tenant` and a subscription ID):

```console
$ az login --tenant <tenant-id> --skip-subscription-discovery --subscription <subscription-id>
```

### Mandatory MFA Breaks Automated Sign-In

Starting in September 2025, Microsoft requires multifactor authentication (MFA) for Microsoft Entra **user** accounts that use the Azure CLI and other command-line tools. Service principals and managed identities are not affected.

The casualty is the old automation pattern `az login --username <user> --password <password>`. Its password flow cannot answer an MFA prompt, so a script signed in as a person, or as a "service account" synced from on-premises Active Directory, now fails with `AADSTS50076`. Move the script to a managed identity, a federated identity or a service principal with only the roles it needs, and delete the person's password from the pipeline.

A quieter failure appears when Conditional Access demands MFA only for writes: reads work, and the first create fails with `RequestDisallowedByPolicy`. Since 2.76.0 that error prints the exact `az logout` and `az login ... --claims-challenge` commands to run.

### Sign In as a Workload on Azure

A VM, container app, function or other resource with a managed identity signs in with no secret. Sign in as the system-assigned identity:

```console
$ az login --identity
```

Choose a user-assigned identity by client ID; `--object-id` and `--resource-id` select it the other ways:

```console
$ az login --identity --client-id <client-id>
```

If the identity has roles only on, say, a Key Vault and none on any subscription, add `--allow-no-subscriptions`.

### Sign In From CI Without Stored Keys

**Workload identity federation** lets a pipeline outside Azure sign in with a short-lived OpenID Connect (OIDC) token from its own platform. A federated credential on an app registration says "trust tokens from this issuer with this subject", and `az` exchanges the pipeline's token for an Azure token. Nothing long-lived exists to leak.

Create the federated credential from a JSON file. For GitHub Actions, the issuer is `https://token.actions.githubusercontent.com`, the audience is `api://AzureADTokenExchange`, and the subject names a branch (`repo:<org>/<repo>:ref:refs/heads/main`) or an environment (`repo:<org>/<repo>:environment:Production`):

```console
$ az ad app federated-credential create --id <app-id> --parameters credential.json
```

In GitHub Actions, `azure/login` does the exchange. Version 3 is the supported major version; pin it to a commit SHA in production. The job needs permission to request an OIDC token:

```yaml
permissions:
  id-token: write
  contents: read
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: azure/login@v3
        with:
          client-id: ${{ vars.AZURE_CLIENT_ID }}
          tenant-id: ${{ vars.AZURE_TENANT_ID }}
          subscription-id: ${{ vars.AZURE_SUBSCRIPTION_ID }}
      - run: az account show --query "{subscription:name, identity:user.name}" --output table
```

On other platforms that issue OIDC tokens, pass the token yourself from a variable, never echoing it:

```console
$ az login --service-principal --username <client-id> --tenant <tenant-id> --federated-token "$ID_TOKEN"
```

### Sign In With a Secret or Certificate

When federation is not possible, a service principal signs in with a certificate or a client secret. Prefer the certificate. The PEM file holds the private key followed by the certificate:

```console
$ az login --service-principal --username <client-id> --certificate ./sp.pem --tenant <tenant-id>
```

For a secret, keep it out of shell history. Read it without echo in Bash or zsh:

```console
$ read -rs AZURE_CLIENT_SECRET
```

Pass it joined to the flag with `=`, so a secret that starts with `-` is not read as an option:

```console
$ az login --service-principal --username <client-id> --password="$AZURE_CLIENT_SECRET" --tenant <tenant-id>
```

`--password` no longer accepts a certificate file; use `--certificate`.

### Token Storage Locations

A sign-in writes files to the configuration folder, so treat the folder as a credential:

| File | Holds |
| --- | --- |
| `azureProfile.json` | Signed-in accounts and subscriptions, and which is active |
| `msal_token_cache.json` | Access and refresh tokens; `.bin` and encrypted on Windows |
| `service_principal_entries.json` | Service principal secrets and certificate paths; `.bin` and encrypted on Windows |
| `config`, `clouds.config` | Settings, and the active and custom clouds |
| `cliextensions/` | Extensions, unless `AZURE_EXTENSION_DIR` points elsewhere |

On Linux and macOS these files are plaintext, so a client secret passed to `az login` sits on disk until you sign out. Never copy `~/.azure` between machines or bake it into an image.

### Sign Out and Revoke

Sign out removes the account and its tokens from the local cache:

```console
$ az logout
```

Remove every account from this configuration folder:

```console
$ az account clear
```

Both act only on your disk; they do not revoke a refresh token someone already copied. If a cache leaks, an administrator revokes the user's sessions in Microsoft Entra ID. If a service principal secret leaks, list the app's credentials to find the key ID:

```console
$ az ad app credential list --id <app-id>
```

Delete the leaked credential. Every system still using it stops working:

```console
$ az ad app credential delete --id <app-id> --key-id <key-id>
```

## Keep Tenants and Subscriptions Apart

The costliest `az` mistake is a correct command run against the wrong subscription. One sign-in can see many subscriptions in several tenants, and every command quietly uses the active one. The habits here make the target explicit.

Show the active account, subscription and tenant:

```console
$ az account show --query "{subscription:name, id:id, tenant:tenantId, identity:user.name}" --output table
```

List everything you can see. Add `--refresh` when a newly granted subscription is missing:

```console
$ az account list --query "[].{name:name, id:id, tenant:tenantId, default:isDefault}" --output table
```

### `az account set` or `--subscription`

`az account set` changes the stored active subscription. It persists in the configuration folder and affects every later command in every terminal that shares the folder, including a script running at the same moment. Moving to a subscription in another tenant also moves the active tenant:

```console
$ az account set --subscription <subscription-id>
```

`--subscription` on one command overrides the active subscription for that command only and changes nothing on disk:

```console
$ az group list --subscription <subscription-id> --output table
```

In scripts, use subscription IDs, never names, and either pass `--subscription` on every change or assert the active one before you start:

```bash
expected="<subscription-id>"
actual="$(az account show --query id --output tsv)"
if [ "$actual" != "$expected" ]; then
  echo "refusing to run: active subscription is $actual" >&2
  exit 1
fi
```

### One Configuration Folder per Context

`AZURE_CONFIG_DIR` gives each context its own sign-in, active subscription, settings and extensions. Production and development in two folders cannot leak into each other, and `az account set` in one terminal no longer changes another. Start a production shell with its own folder:

```console
$ export AZURE_CONFIG_DIR="$HOME/.azure-prod"
```

The first command finds no account and tells you to run `az login`, so you sign in to production on purpose. Tools that reuse the CLI sign-in follow the same variable: the SDKs' `AzureCliCredential` runs `az` itself, and `kubelogin` takes `--azure-config-dir`. Show the folder in your prompt.

Separate folders also prevent a concurrency problem. Microsoft warns that commands running at the same time on one machine can conflict when they write the same MSAL token cache, and recommends one `AZURE_CONFIG_DIR` per concurrent script. On a shared build agent, give each job a temporary folder and delete it afterward.

Three more habits help. Keep the subscription selector on for people, and set `core.login_experience_v2=off` only in an automation tool's own folder. Give people Reader in production by default, with change rights through a time-limited elevation. Put `CanNotDelete` locks on shared resource groups, as [the Azure manual](/docs/azure/#azure-resource-hierarchy-and-governance) explains.

## Configure the CLI

Configuration changes the CLI's defaults for a user, a folder or a shell. Use it to remove noise, but keep anything that picks a target, such as a resource group, visible in scripts.

Set the default output for an interactive workstation:

```console
$ az config set core.output=table
```

Read every value and the file it came from:

```console
$ az config get
```

Set a default resource group for one project folder and the folders below it:

```console
$ az config set defaults.group=rg-web --local
```

Remove a value:

```console
$ az config unset defaults.group
```

Environment variables are the cleanest form in CI because nothing is written to disk. The keys you meet most:

| Key | Effect |
| --- | --- |
| `core.output` | Default format: `json`, `jsonc`, `yaml`, `yamlc`, `table`, `tsv` or `none` |
| `core.only_show_errors` | Hides warnings, including preview and deprecation notices |
| `core.disable_confirm_prompt` | Answers yes to confirmation prompts |
| `core.collect_telemetry` | Usage data sent to Microsoft; on unless set to `false` |
| `core.login_experience_v2` | The subscription selector |
| `core.enable_broker_on_windows` | WAM sign-in on Windows |
| `core.output_newline` | `lf` or `native`; since 2.92.0, LF is the default under WSL and Git Bash |
| `defaults.group`, `defaults.location` | Used when a command omits `--resource-group` or `--location` |
| `extension.use_dynamic_install` | Whether a missing extension installs itself |

:::caution
`core.disable_confirm_prompt` also answers yes on `az group delete`. In scripts, pass `--yes` on the specific command instead, so the intent is visible where the deletion happens.
:::

### Persisted Parameters

**Persisted parameters** remember values such as a resource group from earlier commands in the same working directory and fill them in later. They are off until you run `az config param-persist on`. The reference now lists these commands as generally available, CLI versions from early 2026 such as 2.82.0 still print an experimental warning, and the separate how-to article was retired. Keep them off in scripts: a remembered value that no line of the script shows is a hidden target. Clear any stored values:

```console
$ az config param-persist delete --all --yes
```

### Extensions

Some command groups ship as **extensions**, Python wheels installed into `cliextensions`. The reference marks each group "Core", "Extension" or "Core and Extension"; `az graph`, `az costmanagement` and `az init` are extensions. Install one at a pinned version:

```console
$ az extension add --name resource-graph --version <version>
```

**Dynamic install** adds a missing extension the first time you run one of its commands. In a terminal, `az` asks first. With no terminal attached, as in most CI jobs, the default installs without asking, so a pipeline can download code at run time that you never tested. Turn it off in CI and install extensions at pinned versions when you build the image:

```console
$ az config set extension.use_dynamic_install=no
```

Extensions do not update with the CLI. `az upgrade` updates them by default; `az extension update --name <name>` updates one.

## Find the Command You Need

The CLI has thousands of commands, and you do not need to remember them. Every command has the shape `az <group> [<subgroup>...] <command> --<parameter> <value>`, and help works at every level.

Help on a group lists its subgroups and commands:

```console
$ az storage blob --help
```

Help on a command lists its arguments with defaults and allowed values, then examples:

```console
$ az vm create --help
```

Read the status first: **Preview** can change, **Experimental** can change or disappear, and **Deprecated** names the replacement. Arguments marked `[Required]` must appear; the global ones (`--debug`, `--only-show-errors`, `--output`, `--query`, `--subscription`, `--verbose`) work everywhere. The online reference at `learn.microsoft.com/cli/azure/` also covers extensions you have not installed.

`az find` searches commands and examples by keyword. It sends your term to a Microsoft service, so it needs network access:

```console
$ az find "storage account network rules"
```

`az interactive` starts a shell with completion and inline help. It is in preview and installs an extension on first run; treat it as a learning aid. The preview `az validate` extension checks a command or a script for wrong names, parameters and `--query` syntax without running anything or signing in. It always exits 0, so read its JSON result.

## Shape the Output

Scripts need values, not pages of JSON. Two global options do the work: `--query` picks what you want, and `--output` prints it in the right form.

| Format | Use it for |
| --- | --- |
| `json` | The default; feeding `jq` or another program |
| `jsonc`, `yamlc` | Colored JSON or YAML for reading |
| `table` | Reading lists. Hides `id`, `type` and `etag` unless you rename them in a query |
| `tsv` | Shell variables and loops: no quotes, no keys |
| `none` | Commands whose output holds a secret you do not need |

`tsv` has a trap: with several fields, the column order is not guaranteed. Name the fields in order with a list, such as `--query "[].[name, location]"`.

### Query With JMESPath

`--query` runs on your machine after the whole response arrives; it does not shrink what Azure sends. The everyday pieces are a field path (`location`), a projection over a list (`[].name`), a filter (`[?location=='westeurope']`), a renamed selection (`{Name:name}`) and functions such as `contains()`, `sort_by()` and `length()`. Field names are case sensitive. Strings go in single quotes; numbers and booleans in backticks. Always quote the whole query: in zsh an unquoted `[?...]` is a glob and fails before `az` runs.

Print one bare value for a variable:

```console
$ az group show --name rg-web --query location --output tsv
```

List running VMs with their sizes:

```console
$ az vm list --resource-group rg-web --show-details --query "[?powerState=='VM running'].{Name:name, Size:hardwareProfile.vmSize}" --output table
```

### Filter on the Server First

A `--query` filter still downloads everything. Narrow the request first where the command allows: `--resource-group` on most `list` commands, `--tag <key>=<value>` on `az resource list`, `--prefix` on `az storage blob list`. For questions across many subscriptions, use **Azure Resource Graph**, an indexed service that answers queries in KQL (Kusto Query Language). Its command comes from the `resource-graph` extension:

```console
$ az graph query --graph-query "Resources | where type =~ 'microsoft.compute/virtualmachines' | project name, location, resourceGroup" --first 1000
```

`--first` accepts 1 to 1,000 rows per call; page further with `--skip` or `--skip-token`. Data-plane lists page their own way: `az storage blob list` returns up to 5,000 blobs per call, and `--show-next-marker` adds a `nextMarker` that you pass to `--marker` on the next call.

### Hand Off to jq

When JMESPath gets awkward, keep `az` on JSON and use `jq`, which [the jq and yq manual](/docs/jq_yq/) covers. Print one tab-separated line per VM:

```console
$ az vm list --output json | jq -r '.[] | [.name, .resourceGroup] | @tsv'
```

Count role assignments by role:

```console
$ az role assignment list --all --output json | jq 'group_by(.roleDefinitionName) | map({role: .[0].roleDefinitionName, count: length})'
```

## Script Safely

A script acts on real resources with nobody watching. This section covers what `az` promises a script: exit codes, waiting, bulk work, previews and keeping secrets out of logs.

### Exit Codes and Reruns

`az` returns 0 on success and nonzero on failure. You meet three failure codes: 1 for most errors, including authentication and authorization failures; 2 when the parser rejects a command or argument; and 3 when a `show` command finds no such resource. Status 3 lets a script tell "missing" from "broken":

```bash
set -uo pipefail
az group show --name rg-web --output none 2>/dev/null
rc=$?
if [ "$rc" -eq 3 ]; then
  az group create --name rg-web --location westeurope --output none
elif [ "$rc" -ne 0 ]; then
  echo "az failed with status $rc" >&2
  exit "$rc"
fi
```

In PowerShell, a nonzero exit raises no exception; check `$LASTEXITCODE` after each call. Most create commands send a PUT that describes the desired resource, so a rerun converges rather than fails, but commands that generate credentials or role assignments can add a second copy. Move to Bicep or Terraform when a script grows past a few resources.

### Wait and Work in Bulk

`--no-wait` returns as soon as Azure accepts a long operation, so a script can start several at once. `az <group> wait` then polls, every 30 seconds by default, for up to 3,600 seconds unless you set `--interval` and `--timeout`. Wait for a VM created with `--no-wait`:

```console
$ az vm wait --resource-group rg-web --name vm-web-01 --created --timeout 1200
```

Most commands accept `--ids` with one or more full resource IDs and process them in parallel; `@-` reads the IDs from standard input. Start every deallocated VM in a resource group, the state that `az vm deallocate` and a stop from the portal leave behind:

```console
$ az vm list --resource-group rg-web --show-details --query "[?powerState=='VM deallocated'].id" --output tsv | az vm start --ids @-
```

In zsh, a variable holding several IDs does not split into separate arguments as it does in Bash, so `--ids $ids` passes one long argument. Pipe to `--ids @-`, or split with `${(f)ids}`.

### Preview, Then Protect

For template deployments, **what-if** asks Resource Manager to compare the template with what exists and print each change (Create, Delete, Modify, NoChange, NoEffect, Ignore, Deploy) without changing anything:

```console
$ az deployment group what-if --resource-group rg-web --template-file main.bicep
```

Preview and ask before applying, in one step:

```console
$ az deployment group create --resource-group rg-web --template-file main.bicep --confirm-with-what-if
```

What-if is a preview, not proof: defaults set during deployment can appear as false changes, it cannot resolve `reference()`, and Microsoft warns not to treat an empty change list as proof that everything was analyzed.

Before a script deletes anything, lock what must survive. A `CanNotDelete` lock blocks deletion by anyone, whatever their role, until the lock is removed:

```console
$ az lock create --name keep-rg-data --lock-type CanNotDelete --resource-group rg-data --notes "Holds production data"
```

Deleting a resource group deletes everything in it, and most resource types have no recycle bin. Put `--yes` only on the line you mean:

```console
$ az group delete --name rg-scratch --yes --no-wait
```

### Quoting in Bash, zsh, PowerShell and cmd

Most failures in scripts copied between shells are quoting failures:

| Shell | Inline JSON | Notes |
| --- | --- | --- |
| Bash, zsh | `'{"key":"value"}'` | Quote every `--query`; zsh globs brackets |
| PowerShell | `'{\"key\":\"value\"}'` | Quote `@file` values; `--%` stops PowerShell parsing the rest of the line |
| cmd | Double quotes only | Prefix each `az` line with `call` in a batch file |

Two habits avoid most of this. Pass JSON from a file with `@<file>`, which no shell touches; inline JSON that a shell mangled fails with `Failed to parse string as JSON`. When unsure what `az` received, add `--debug` and read the `Command arguments` line.

### Keep Secrets Out of History and Logs

- Read secrets from a secret store or with `read -rs`, never from the command line.
- Use `--output none` when a command returns a secret you do not need.
- Never use `--debug` in CI on a command that returns a secret; the log prints response bodies.
- Give each CI job a fresh `AZURE_CONFIG_DIR`.

## Everyday Tasks by Job

These are the commands that come up most, by job. [The Azure manual](/docs/azure/) explains the services behind them.

### Check Who You Are

Show the identity type; `servicePrincipal` means an app or managed identity:

```console
$ az account show --query "{type:user.type, name:user.name, subscription:name}" --output table
```

For a person, print the user principal name from Microsoft Graph:

```console
$ az ad signed-in-user show --query userPrincipalName --output tsv
```

List your roles in the active subscription, including inherited ones:

```console
$ az role assignment list --assignee <principal-id> --all --include-inherited --output table
```

### Compute

List VMs with power state and addresses; `--show-details` is slower:

```console
$ az vm list --resource-group rg-web --show-details --output table
```

Stop paying for compute. Deallocate releases the hardware; a plain stop keeps billing:

```console
$ az vm deallocate --resource-group rg-web --name vm-web-01
```

### Storage Copy and Sync

Pass `--auth-mode login` so storage commands use your Entra identity and a role such as Storage Blob Data Contributor, not the account key. Upload a folder:

```console
$ az storage blob upload-batch --account-name <account> --destination <container> --source ./site --auth-mode login
```

Download only matching blobs:

```console
$ az storage blob download-batch --account-name <account> --source <container> --destination ./restore --pattern "2026-12-*" --auth-mode login
```

`az storage blob sync` mirrors a folder into a container through AzCopy. It is in preview, and `--delete-destination` defaults to `true`, so it deletes blobs that are not in the source unless you pass `--delete-destination false`.

### Logs

Read who changed what in a resource group over the last day. The Activity Log returns 50 events unless you raise `--max-events`:

```console
$ az monitor activity-log list --resource-group rg-web --offset 1d --query "[].{time:eventTimestamp, op:operationName.value, who:caller}" --output table
```

Query a Log Analytics workspace in KQL. The command comes from the `log-analytics` extension, and `--workspace` takes the workspace GUID, not its resource ID:

```console
$ az monitor log-analytics query --workspace <workspace-guid> --analytics-query "AzureActivity | take 20" --timespan P1D
```

### Secrets

Read a Key Vault secret into a variable without printing it. You need a data-plane role such as Key Vault Secrets User; [the Azure manual](/docs/azure/#key-vault-returns-forbidden-although-you-own-the-vault) explains why owning the vault is not enough:

```console
$ db_password="$(az keyvault secret show --vault-name <vault> --name db-password --query value --output tsv)"
```

Store a secret from a file, so the value never appears in your history:

```console
$ az keyvault secret set --vault-name <vault> --name tls-key --file ./tls.key --output none
```

[The Secrets manual](/docs/secrets/) covers where secrets should live.

### Kubernetes Credentials

Write an AKS cluster's credentials to their own kubeconfig file:

```console
$ az aks get-credentials --resource-group rg-k8s --name aks-prod --file ~/.kube/aks-prod
```

Clusters with Microsoft Entra ID sign-in need `kubelogin`, a kubectl credential plugin that `az aks install-cli` installs with `kubectl`. Make kubectl reuse your `az` sign-in:

```console
$ kubelogin convert-kubeconfig -l azurecli
```

[The Kubernetes manual](/docs/kubernetes/) covers kubectl.

### Container Registry

Sign Docker in to Azure Container Registry with your Entra identity. The registry token lasts 3 hours:

```console
$ az acr login --name <registry>
```

With no Docker daemon, get the token and hand it to the tool. The username is the all-zero GUID:

```console
$ az acr login --name <registry> --expose-token --query accessToken --output tsv | docker login <registry>.azurecr.io --username 00000000-0000-0000-0000-000000000000 --password-stdin
```

Set `DOCKER_COMMAND=podman` to make `az acr login` drive Podman instead.

### Cost

CLI cost support is thin. `az consumption usage list`, a preview command, returns usage records for a date range; use the portal's Cost Management for analysis, as [the Azure manual](/docs/azure/#charges-that-surprise-you) describes:

```console
$ az consumption usage list --start-date 2026-12-01 --end-date 2026-12-16 --output table
```

## Prepare a Resource Group for a Lab

The rest of this manual's task sections build a small lab: a network, a VM, storage and a container, all inside one resource group, so one command removes it at the end. A **resource group** is the folder that holds related resources and sets their default region; deleting the group deletes everything in it. The examples use `rg-lab` in `westeurope`.

List the resource groups you can see, one name per line:

```console
$ az group list --query "[].name" --output tsv
```

List them with their region and state, which shows groups still being deleted:

```console
$ az group list --query "[].{Name:name, Location:location, State:properties.provisioningState}" --output table
```

Find groups whose name contains a word:

```console
$ az group list --query "[?contains(name, 'lab')].name" --output tsv
```

Ask whether a group exists. The command prints `true` or `false`:

```console
$ az group exists --name rg-lab
```

Create the group. Rerunning it with the same region changes nothing:

```console
$ az group create --name rg-lab --location westeurope
```

List what a group holds, with each resource's type:

```console
$ az resource list --resource-group rg-lab --query "[].{Name:name, Type:type}" --output table
```

### Register a Resource Provider

Each Azure service is a **resource provider**, such as `Microsoft.ContainerInstance`, and a subscription must be registered for a provider before it can create that provider's resources. A new subscription has only some registered. When a create fails with `MissingSubscriptionRegistration`, check the provider:

```console
$ az provider show --namespace Microsoft.ContainerInstance --query registrationState --output tsv
```

Register it and wait for the registration to finish. This needs a role that can register providers, such as Contributor on the subscription:

```console
$ az provider register --namespace Microsoft.ContainerInstance --wait
```

### Check Quota and Size Availability

A VM create also fails when the subscription has no quota left for that VM family in the region, or when the size is not offered to your subscription there. Show core usage against the limits in a region:

```console
$ az vm list-usage --location westeurope --output table
```

Show the sizes whose name starts with `Standard_D2s` in a region. A value in the `Restrictions` column, such as `NotAvailableForSubscription`, means you cannot use that size there:

```console
$ az vm list-skus --location westeurope --size Standard_D2s --resource-type virtualMachines --output table
```

## Build a Virtual Network

A VM needs a **virtual network** (VNet), a private address space, and a **subnet** inside it. A **network security group** (NSG) is the list of allow and deny rules that filters traffic to a subnet or a network interface. Build these yourself rather than letting `az vm create` invent them, so you choose the addresses and the open ports. [The Networking manual](/docs/networking/) covers addressing and CIDR notation.

### Create the Network and Subnets

Create a VNet with a first subnet for VMs:

```console
$ az network vnet create --resource-group rg-lab --name vnet-lab --address-prefixes 10.20.0.0/16 --subnet-name snet-vms --subnet-prefixes 10.20.1.0/24
```

Add a second subnet:

```console
$ az network vnet subnet create --resource-group rg-lab --vnet-name vnet-lab --name snet-apps --address-prefixes 10.20.2.0/24
```

List the VNets in a group:

```console
$ az network vnet list --resource-group rg-lab --query "[].{Name:name, Space:addressSpace.addressPrefixes[0]}" --output table
```

List the subnets with their prefix and attached NSG and route table:

```console
$ az network vnet subnet list --resource-group rg-lab --vnet-name vnet-lab --query "[].{Name:name, Prefix:addressPrefix, NSG:networkSecurityGroup.id, Routes:routeTable.id}" --output table
```

### Allow Only the Traffic You Need

An NSG starts with default rules that allow traffic inside the VNet and from the Azure load balancer, and deny everything else inbound. You add rules with a **priority** from 100 to 4096; Azure checks rules from the lowest number up and stops at the first match. Create an NSG:

```console
$ az network nsg create --resource-group rg-lab --name nsg-vms
```

Allow SSH from one administrator address only. Replace `203.0.113.10/32` with your own public address; a rule open to `*` or `Internet` on port 22 is scanned within minutes:

```console
$ az network nsg rule create --resource-group rg-lab --nsg-name nsg-vms --name allow-ssh-admin --priority 100 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes 203.0.113.10/32 --destination-port-ranges 22
```

Allow HTTPS from anywhere, at a later priority:

```console
$ az network nsg rule create --resource-group rg-lab --nsg-name nsg-vms --name allow-https --priority 110 --direction Inbound --access Allow --protocol Tcp --source-address-prefixes Internet --destination-port-ranges 443
```

Attach the NSG to the subnet, so it filters every VM in it:

```console
$ az network vnet subnet update --resource-group rg-lab --vnet-name vnet-lab --name snet-vms --network-security-group nsg-vms
```

List your rules. Add `--include-default` to see the built-in rules too:

```console
$ az network nsg rule list --resource-group rg-lab --nsg-name nsg-vms --output table
```

This deletes the rule at once, and any traffic it allowed stops. Delete a rule you no longer need:

```console
$ az network nsg rule delete --resource-group rg-lab --nsg-name nsg-vms --name allow-https
```

### Reserve a Public Address

A **public IP** is a separate resource that you attach to a VM's network interface. Use the Standard SKU: its address is static, and it lets traffic in only where an NSG rule allows it. Create one:

```console
$ az network public-ip create --resource-group rg-lab --name pip-lab-01 --sku Standard --allocation-method Static
```

Print the address:

```console
$ az network public-ip show --resource-group rg-lab --name pip-lab-01 --query ipAddress --output tsv
```

List every public IP in the group and what it is attached to. An empty `Attached` column means you pay for an address nothing uses:

```console
$ az network public-ip list --resource-group rg-lab --query "[].{Name:name, IP:ipAddress, Attached:ipConfiguration.id}" --output table
```

### Send Traffic Through a Firewall With a Route Table

A **route table** overrides Azure's default routing for a subnet, for example to send all outbound traffic through a firewall appliance. Create one:

```console
$ az network route-table create --resource-group rg-lab --name rt-vms
```

Add a default route that sends internet-bound traffic to an appliance at `10.20.0.4`:

```console
$ az network route-table route create --resource-group rg-lab --route-table-name rt-vms --name default-via-firewall --address-prefix 0.0.0.0/0 --next-hop-type VirtualAppliance --next-hop-ip-address 10.20.0.4
```

Attach it to a subnet. From this moment, VMs in the subnet lose internet access if the appliance is not forwarding:

```console
$ az network vnet subnet update --resource-group rg-lab --vnet-name vnet-lab --name snet-vms --route-table rt-vms
```

### Connect Two Networks With Peering

**VNet peering** joins two VNets so their VMs reach each other on private addresses, as in a hub and spoke layout. A peering is one-way, so you create it on both sides; it shows `Connected` only when both exist. Create the side in the hub, with the spoke's full resource ID:

```console
$ az network vnet peering create --resource-group rg-hub --vnet-name vnet-hub --name hub-to-lab --remote-vnet <lab-vnet-id> --allow-vnet-access
```

Create the matching side in the spoke:

```console
$ az network vnet peering create --resource-group rg-lab --vnet-name vnet-lab --name lab-to-hub --remote-vnet <hub-vnet-id> --allow-vnet-access
```

List the peerings on a VNet with their state:

```console
$ az network vnet peering list --resource-group rg-hub --vnet-name vnet-hub --query "[].{Name:name, State:peeringState}" --output table
```

This removes the connection between the two networks at once. Delete one side of a peering:

```console
$ az network vnet peering delete --resource-group rg-hub --vnet-name vnet-hub --name hub-to-lab
```

## Create and Operate Virtual Machines

With the network in place, a VM create needs an image, a size, an administrator name and an SSH public key. [The SSH manual](/docs/ssh/) covers creating keys.

### Create a Linux VM

List the image aliases the CLI knows, such as `Ubuntu2404` and `Debian11`:

```console
$ az vm image list --output table
```

Create a VM in the existing subnet with no public address and no NSG of its own, since the subnet's NSG already applies. The two delete options make `az vm delete` remove the OS disk and network interface with the VM:

```console
$ az vm create --resource-group rg-lab --name vm-lab-01 --image Ubuntu2404 --size Standard_D2s_v5 --admin-username azureuser --ssh-key-values ~/.ssh/id_ed25519.pub --vnet-name vnet-lab --subnet snet-vms --public-ip-address "" --nsg "" --os-disk-delete-option Delete --nic-delete-option Delete
```

Without `--nsg ""`, `az vm create` makes an NSG on the network interface that allows SSH from any address. Without `--public-ip-address ""`, it makes a public IP. To use the address you reserved earlier, pass `--public-ip-address pip-lab-01` instead. `--custom-data cloud-init.yaml` passes a cloud-init file that runs on first boot.

### Find a VM's State and Addresses

List the VMs in a group with their power state and addresses. `--show-details` makes extra calls, so it is slower:

```console
$ az vm list --resource-group rg-lab --show-details --query "[].{Name:name, Power:powerState, Private:privateIps, Public:publicIps}" --output table
```

Show one VM's private and public addresses:

```console
$ az vm list-ip-addresses --resource-group rg-lab --name vm-lab-01 --output table
```

Print only the power state, such as `VM running` or `VM deallocated`:

```console
$ az vm get-instance-view --resource-group rg-lab --name vm-lab-01 --query "instanceView.statuses[?starts_with(code, 'PowerState/')].displayStatus" --output tsv
```

Print the VM's full resource ID, which Bastion and `--ids` take:

```console
$ az vm show --resource-group rg-lab --name vm-lab-01 --query id --output tsv
```

Show the principal ID of the VM's managed identity, which you grant roles to:

```console
$ az vm identity show --resource-group rg-lab --name vm-lab-01 --query principalId --output tsv
```

### Start, Stop, Restart and Resize

Start a VM:

```console
$ az vm start --resource-group rg-lab --name vm-lab-01
```

Restart a VM, which reboots the guest without moving it to other hardware:

```console
$ az vm restart --resource-group rg-lab --name vm-lab-01
```

Power off the guest but keep the hardware. You keep paying for compute in this state; use `az vm deallocate`, shown earlier, to stop paying:

```console
$ az vm stop --resource-group rg-lab --name vm-lab-01
```

List the sizes this VM can move to on its current hardware cluster:

```console
$ az vm list-vm-resize-options --resource-group rg-lab --name vm-lab-01 --output table
```

Resize the VM. Azure restarts it to apply the new size:

```console
$ az vm resize --resource-group rg-lab --name vm-lab-01 --size Standard_D4s_v5
```

Open a port in the NSG on the VM's network interface. The command creates that NSG if there is none, then adds a rule at the priority you give:

```console
$ az vm open-port --resource-group rg-lab --name vm-lab-01 --port 443 --priority 1010
```

## Get Into a Virtual Machine

A VM you cannot reach over SSH is still reachable through Azure itself. These tools work when the network, the SSH daemon or the key is the problem.

### Run Commands Without SSH

**Run Command** sends a script to the VM's guest agent, which runs it as root on Linux and returns the output. It needs no open port and no key, only the guest agent running and a role that allows `Microsoft.Compute/virtualMachines/runCommand/action`, such as Virtual Machine Contributor. Run one command:

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts "uptime"
```

The result is JSON, and the script output sits in one message with `[stdout]` and `[stderr]` sections. Print only that message, here for a service's recent log:

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts "journalctl -u nginx -n 50 --no-pager" --query "value[0].message" --output tsv
```

Run a local script file. `@` reads the file, so no quoting is needed:

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts @check.sh
```

Restart a stuck service:

```console
$ az vm run-command invoke --resource-group rg-lab --name vm-lab-01 --command-id RunShellScript --scripts "systemctl restart nginx"
```

On Windows, use `--command-id RunPowerShellScript`. Each call takes at least several seconds, only one runs on a VM at a time, a script times out after 90 minutes, and only the last 4,096 bytes of output come back. Write long output to a file on the VM and read it in pieces.

### Read the Boot Log

**Boot diagnostics** stores the VM's serial console output, the same text a physical server prints on its console, so you can see a boot that never reaches SSH: a kernel panic, a failed mount, a cloud-init error. Turn it on with storage that Azure manages for you:

```console
$ az vm boot-diagnostics enable --resource-group rg-lab --name vm-lab-01
```

Read the last 50 lines of the boot log:

```console
$ az vm boot-diagnostics get-boot-log --resource-group rg-lab --name vm-lab-01 | tail -n 50
```

### Use the Serial Console

The **serial console** is an interactive text console on the VM's serial port, so you can log in at the boot prompt or the emergency shell when networking is broken. It needs boot diagnostics turned on and a local user with a password; an SSH-key-only user cannot log in at the console. Connect from the CLI; the command comes from the `serial-console` extension:

```console
$ az serial-console connect --resource-group rg-lab --name vm-lab-01
```

### Reset an SSH Key

When nobody holds the private key for the VM's user any more, replace the user's public key through the VM access extension. This overwrites the user's authorized key:

```console
$ az vm user update --resource-group rg-lab --name vm-lab-01 --username azureuser --ssh-key-value ~/.ssh/id_ed25519.pub
```

### Reach a Private VM Through Azure Bastion

**Azure Bastion** is a managed jump host in its own subnet of a VNet. It reaches VMs on their private addresses, so the VMs need no public IP. Connecting from your own terminal needs the Standard or Premium SKU with native client support turned on:

```console
$ az network bastion update --resource-group rg-hub --name <bastion-name> --enable-tunneling true
```

List the Bastion hosts you can see:

```console
$ az network bastion list --query "[].{Name:name, Group:resourceGroup, Sku:sku.name}" --output table
```

Open SSH to a VM through Bastion with your key. `<vm-id>` is the full resource ID that `az vm show --query id` prints:

```console
$ az network bastion ssh --resource-group rg-hub --name <bastion-name> --target-resource-id <vm-id> --auth-type ssh-key --username azureuser --ssh-key ~/.ssh/id_ed25519
```

For `scp`, `rsync` or Ansible, open a tunnel instead. It forwards local port 50022 to port 22 on the VM and runs until you press Ctrl+C:

```console
$ az network bastion tunnel --resource-group rg-hub --name <bastion-name> --target-resource-id <vm-id> --resource-port 22 --port 50022
```

In a second terminal, connect through the tunnel:

```console
$ ssh -p 50022 azureuser@127.0.0.1
```

### Check What the Network Does to a VM

When a VM is running but traffic does not arrive or leave, ask Azure which routes and rules really apply to its network interface. Both commands need the VM running. Find the interface name:

```console
$ az vm nic list --resource-group rg-lab --vm-name vm-lab-01 --query "[].id" --output tsv
```

Show the effective routes, the merge of system routes, route tables and peerings:

```console
$ az network nic show-effective-route-table --resource-group rg-lab --name <nic-name> --output table
```

Show the effective NSG rules from both the subnet and the interface:

```console
$ az network nic list-effective-nsg --resource-group rg-lab --name <nic-name>
```

## Work With Disks and Custom Images

Every VM has a managed OS disk, and most leftovers that cost money after a cleanup are disks. You also use disks to boot a VM from an image you built yourself.

List the disks in a group with their state and size:

```console
$ az disk list --resource-group rg-lab --query "[].{Name:name, State:diskState, SizeGB:diskSizeGb}" --output table
```

List only disks that no VM uses:

```console
$ az disk list --resource-group rg-lab --query "[?diskState=='Unattached'].name" --output tsv
```

This deletes the disk and its data permanently. Delete an unattached disk:

```console
$ az disk delete --resource-group rg-lab --name <disk-name> --yes
```

### Boot a VM From Your Own Image

To run an operating system image you built, such as one from a build pipeline, upload it as a VHD and create a managed disk from it. Azure accepts only fixed-size VHD files whose virtual size is a whole number of mebibytes. Convert a raw disk image, already sized to a whole number of MiB, with `qemu-img`:

```console
$ qemu-img convert -f raw -o subformat=fixed,force_size -O vpc image.raw image.vhd
```

Create a container for images in a storage account (the next section covers storage accounts):

```console
$ az storage container create --account-name <account> --name vhds --auth-mode login
```

Upload the VHD. A file ending in `.vhd` uploads as a page blob, the type a disk needs:

```console
$ az storage blob upload --account-name <account> --container-name vhds --name image.vhd --file ./image.vhd --auth-mode login
```

Create a managed disk from the blob. `--hyper-v-generation V2` is for images that boot with UEFI; use `V1` for BIOS boot:

```console
$ az disk create --resource-group rg-lab --name disk-custom-os --source https://<account>.blob.core.windows.net/vhds/image.vhd --os-type Linux --hyper-v-generation V2 --sku Standard_LRS
```

Create a VM that boots from that disk. You pass no image or administrator, because the disk already holds the operating system:

```console
$ az vm create --resource-group rg-lab --name vm-custom-01 --attach-os-disk disk-custom-os --os-type linux --size Standard_D2s_v5 --vnet-name vnet-lab --subnet snet-vms --public-ip-address "" --nsg ""
```

A disk serves one VM. To create many VMs from the same image, make an image resource from the disk and pass its name to `az vm create --image`:

```console
$ az image create --resource-group rg-lab --name img-custom --source disk-custom-os --os-type Linux --hyper-v-generation V2
```

List the images in a group:

```console
$ az image list --resource-group rg-lab --output table
```

## Store Files in Blob Storage

A **storage account** is the top-level namespace for Azure Storage, reached at `https://<account>.blob.core.windows.net`. Inside it, a **container** groups **blobs**, which are files. [The Object Storage manual](/docs/object_storage/) explains the model across providers.

### Create an Account and a Container

The account name must be 3 to 24 lowercase letters and digits and unique across Azure. Create an account that refuses anonymous access and old TLS:

```console
$ az storage account create --resource-group rg-lab --name <account> --location westeurope --sku Standard_LRS --kind StorageV2 --min-tls-version TLS1_2 --allow-blob-public-access false
```

List the accounts in a group:

```console
$ az storage account list --resource-group rg-lab --query "[].{Name:name, Kind:kind, Sku:sku.name}" --output table
```

With `--auth-mode login`, data commands use your Entra identity, which needs a data role on the account even if you own it. Grant yourself Storage Blob Data Contributor on the account; the assignment can take several minutes to apply:

```console
$ az role assignment create --assignee "$(az ad signed-in-user show --query id --output tsv)" --role "Storage Blob Data Contributor" --scope "$(az storage account show --resource-group rg-lab --name <account> --query id --output tsv)"
```

Create a container:

```console
$ az storage container create --account-name <account> --name backups --auth-mode login
```

List the containers:

```console
$ az storage container list --account-name <account> --auth-mode login --query "[].name" --output tsv
```

### Upload, List and Download Blobs

Upload one file. The command refuses to replace an existing blob unless you add `--overwrite`:

```console
$ az storage blob upload --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --file ./app.tar.gz --auth-mode login
```

List the blobs under a prefix with their sizes:

```console
$ az storage blob list --account-name <account> --container-name backups --prefix app/ --auth-mode login --query "[].{Name:name, Bytes:properties.contentLength}" --output table
```

Show when a blob last changed:

```console
$ az storage blob show --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --auth-mode login --query properties.lastModified --output tsv
```

Download a blob. This overwrites a local file of the same name without asking:

```console
$ az storage blob download --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --file ./restore/app.tar.gz --auth-mode login
```

This deletes the blob; without soft delete turned on, it cannot be recovered. Delete a blob:

```console
$ az storage blob delete --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --auth-mode login
```

### Share a Blob or Copy Between Accounts

A **shared access signature** (SAS) is a signed URL that grants limited access for a limited time. A **user delegation SAS** is signed with your Entra sign-in rather than the account key and lasts at most seven days. Create a read-only link to one blob:

```console
$ az storage blob generate-sas --account-name <account> --container-name backups --name app/app-2026-12-18.tar.gz --permissions r --expiry 2026-12-20T00:00Z --https-only --as-user --auth-mode login --full-uri --output tsv
```

Anyone holding the URL can use it until it expires, so send it only to the person who needs it. To copy a large blob from another account without downloading it, start a server-side copy from a source URL that carries a SAS:

```console
$ az storage blob copy start --account-name <account> --destination-container vhds --destination-blob image.vhd --source-uri "<source-url-with-sas>" --auth-mode login
```

The copy runs in Azure. Check its status until it reads `success`:

```console
$ az storage blob show --account-name <account> --container-name vhds --name image.vhd --auth-mode login --query properties.copy.status --output tsv
```

## Run a Container Without a VM

**Azure Container Instances** (ACI) runs a container, or a small group of containers, without a VM or a cluster. It suits a short job, a test endpoint or a build runner. The unit is a **container group**, and its name is what the commands take. Register `Microsoft.ContainerInstance` first if the subscription has never used it.

Run a public web container with a DNS name, reachable at `<label>.westeurope.azurecontainer.io`:

```console
$ az container create --resource-group rg-lab --name aci-hello --image mcr.microsoft.com/azuredocs/aci-helloworld --os-type Linux --cpu 1 --memory 1.5 --ports 80 --ip-address Public --dns-name-label <label>
```

List container groups with their state:

```console
$ az container list --resource-group rg-lab --query "[].{Name:name, State:provisioningState}" --output table
```

Print the running state of one group, such as `Running` or `Terminated`:

```console
$ az container show --resource-group rg-lab --name aci-hello --query instanceView.state --output tsv
```

Read a container's logs. With several containers in the group, name one with `--container-name`:

```console
$ az container logs --resource-group rg-lab --name aci-hello
```

Stream the logs as they arrive:

```console
$ az container logs --resource-group rg-lab --name aci-hello --follow
```

Open a shell in the running container. ACI runs a single process this way and does not pass arguments, so start a shell and type the commands there:

```console
$ az container exec --resource-group rg-lab --name aci-hello --exec-command "/bin/sh"
```

Restart the group, which pulls the image again:

```console
$ az container restart --resource-group rg-lab --name aci-hello
```

This removes the container group and anything written inside it. Delete it:

```console
$ az container delete --resource-group rg-lab --name aci-hello --yes
```

## Clean Up by Resource Group

A lab that lives in one resource group comes down with one command, which is the reason to keep it in one group. Check what you are about to delete first, because a group can hold resources someone else added.

List everything in the group:

```console
$ az resource list --resource-group rg-lab --output table
```

Confirm the subscription the command will act in:

```console
$ az account show --query "{subscription:name, id:id}" --output table
```

This deletes the resource group and every resource in it, including disks, storage accounts and their data, and it cannot be undone. A `CanNotDelete` lock stops it. Delete the group without waiting:

```console
$ az group delete --name rg-lab --yes --no-wait
```

Block until the deletion finishes, for a script that must not continue early:

```console
$ az group wait --name rg-lab --deleted
```

Deleting a group does not reach outside it. A peering that another VNet holds toward the deleted network stays behind in the `Disconnected` state; delete it with `az network vnet peering delete` on the surviving side. Role assignments granted at subscription scope to an identity in the group also stay until you remove them.

## Call Any API With `az rest`

New features often reach the REST API before they get commands. `az rest` sends any HTTP request with your sign-in. Without an `Authorization` header, it requests a token for the audience that matches the URL. A URL that starts with `/` goes to the active cloud's Resource Manager endpoint, and `{subscriptionId}` becomes the active subscription.

List resource groups through the raw API:

```console
$ az rest --method get --url "/subscriptions/{subscriptionId}/resourcegroups?api-version=2021-04-01" --query "value[].name"
```

Call Microsoft Graph for your own profile:

```console
$ az rest --method get --url https://graph.microsoft.com/v1.0/me
```

Send a body from a file, which avoids every quoting problem:

```console
$ az rest --method put --url "/subscriptions/{subscriptionId}/resourceGroups/rg-web/providers/Microsoft.Network/publicIPAddresses/pip-web?api-version=2024-05-01" --body @pip.json
```

For an endpoint `az` does not recognize, pass `--resource` with the token audience. To call an API from another tool, `az account get-access-token` returns a bearer token: anyone holding it acts as you until it expires, so never print or log it. Check only its expiry, as a POSIX timestamp:

```console
$ az account get-access-token --query expires_on --output tsv
```

## Debug, Proxies, Certificates and Clouds

When a message does not explain a failure, or the network to Azure is not the open internet, these are the controls.

### See What Was Sent

`--verbose` adds timing. `--debug` prints the parsed arguments and every request and response with headers and body. It masks the `Authorization` header but prints response bodies in full, so debugging a command that returns a secret or token writes it to the terminal and any CI log. Scrub the output before you share it:

```console
$ az group show --name rg-web --debug
```

### Proxies and Private Certificate Authorities

`az` honors `HTTPS_PROXY` and `HTTP_PROXY`. A proxy that inspects TLS presents certificates from its own certificate authority (CA), which the CLI's bundled CA list does not trust, and you see `certificate verify failed`. Build a PEM bundle with the public CAs plus the proxy's CA, and point `REQUESTS_CA_BUNDLE` at it:

```console
$ export REQUESTS_CA_BUNDLE=/etc/pki/azure-cli/ca-bundle.pem
```

Never turn off certificate verification instead; that hands your tokens to anyone in the path. [The TLS Certificates manual](/docs/tls_certificates/) covers building bundles.

### Telemetry

The CLI sends anonymous usage data to Microsoft unless you turn it off. Turn it off for one configuration folder, or set `AZURE_CORE_COLLECT_TELEMETRY=false` in a CI job:

```console
$ az config set core.collect_telemetry=false
```

### Sovereign and Government Clouds

Azure runs separate clouds with their own sign-in and API endpoints. `AzureCloud` is the default; `AzureUSGovernment` and `AzureChinaCloud` are built in, and recent releases added `AzureBleuCloud` (2.85.0) and `AzureDelosCloud` (2.92.0). List the clouds this CLI knows:

```console
$ az cloud list --output table
```

Switch to Azure Government, then run `az login`, because tokens from one cloud do not work in another:

```console
$ az cloud set --name AzureUSGovernment
```

Show the active cloud's Resource Manager endpoint, where `az rest` sends relative URLs:

```console
$ az cloud show --query endpoints.resourceManager --output tsv
```

`az cloud register` adds a private cloud, such as Azure Stack Hub, from its endpoints. The active cloud is stored in the configuration folder, so give each cloud its own `AZURE_CONFIG_DIR`. [The Azure manual](/docs/azure/#government-and-sovereign-clouds) explains who may use Azure Government.

## Choosing the Azure CLI or Azure PowerShell

Microsoft ships two command-line tools over the same APIs. The Azure CLI is one executable that runs in Bash, zsh, PowerShell and `cmd.exe` and prints JSON text. **Azure PowerShell** is the `Az` module, cmdlets that run only in PowerShell and return objects.

Choose the CLI when your team works in POSIX shells, when one script must run on Linux agents and laptops alike, or when you process JSON with `jq`. Choose Azure PowerShell when your team lives in PowerShell and wants typed objects. Each keeps its own sign-in state. For many resources, declare them in Bicep or Terraform and keep the CLI for inspection and glue; [the Pipelines manual](/docs/pipelines/) covers where that automation runs.

## Failure Modes and Fixes

Start with `az account show` and `az version`. A wrong account, subscription, cloud or CLI version explains more failures than anything below.

### Every Command Says to Run `az login`

`ERROR: Please run 'az login' to setup account.` means this shell's configuration folder holds no account, usually because `AZURE_CONFIG_DIR` points elsewhere or a CI step runs in a fresh container. Print the folder in use:

```console
$ echo "${AZURE_CONFIG_DIR:-$HOME/.azure}"
```

Sign in there. In CI, make sure sign-in and the command run in the same job and container.

### A Script That Used a User Account Now Fails Sign-In

The message contains `AADSTS50076` or `Interactive authentication is needed`. Mandatory MFA applies to the user account the script signs in as. Move the script to a managed identity, a federated credential or a service principal, as in [Sign In](#sign-in).

### Writes Fail With RequestDisallowedByPolicy and MFA Is Required

Reads work; creates or updates fail with `RequestDisallowedByPolicy` and `MFA is required`. Conditional Access wants MFA for that operation. Since 2.76.0 the error prints `az logout` and an `az login ... --claims-challenge` command; run them as printed. On an older CLI, upgrade first.

### Sign-In Warns About Another Tenant

`Authentication failed against tenant <tenant-id>` during `az login` means one of your tenants requires something, such as MFA, that this sign-in did not do. If you need that tenant, sign in to it with `az login --tenant <tenant-id>`.

### The Subscription Does Not Exist

`The subscription of '...' doesn't exist in cloud 'AzureCloud'.` If the value shows extra quotes (`'"`), a variable was filled without `--output tsv`. If the subscription is new, refresh the cached list:

```console
$ az account list --refresh --output table
```

Otherwise the active cloud is wrong; check `az cloud show --query name`.

### A Query Is Rejected

`argument --query: invalid jmespath_type value` almost always means quoting: a field name with a dash needs quotes inside the expression, and string literals need single quotes. In zsh, `no matches found` means the query was not quoted at all. Add `--debug` and read the `Command arguments` line.

### A Command Is Not Recognized

`'<name>' is misspelled or not recognized by the system.` exits with status 2. Either the name is wrong, and the message suggests the nearest match, or the command lives in an extension that is not installed and dynamic install is off. Check the reference for "Extension" and install it at a pinned version:

```console
$ az extension add --name <extension-name> --version <version>
```

If it is a new core command, compare `az version` with the release notes.

### A Create Fails With MissingSubscriptionRegistration

The subscription is not registered for the service's resource provider. The message names the namespace, such as `Microsoft.ContainerInstance`. Register it as in [Register a Resource Provider](#register-a-resource-provider), then rerun the create.

### A VM Is Running but SSH Times Out

Work from the inside out. First read the boot log with `az vm boot-diagnostics get-boot-log`: a VM stuck in an emergency shell or a failed cloud-init never starts SSH. Next ask the VM directly with `az vm run-command invoke ... --scripts "systemctl status ssh"`; if that answers, the guest is fine and the network is the problem. Then read the effective NSG rules and routes of its network interface, as in [Check What the Network Does to a VM](#check-what-the-network-does-to-a-vm). A rule that allows only another source address, or a `0.0.0.0/0` route to an appliance that drops traffic, is the usual cause.

### A Storage Command Says the Request Is Not Authorized

`AuthorizationPermissionMismatch` with `--auth-mode login` means your identity has no data role on the account. Owner and Contributor manage the account but cannot read its blobs. Grant Storage Blob Data Reader or Contributor, as in [Create an Account and a Container](#create-an-account-and-a-container), and wait a few minutes for it to apply.

### A Peering Shows Initiated or Disconnected

`Initiated` means only one side exists; create the matching peering on the other VNet. `Disconnected` means the other side was deleted, often with its resource group. Delete this side and create both again.

### Certificate Verify Failed Behind a Proxy

The error contains `SSLError` and `certificate verify failed`. A TLS-inspecting proxy or private CA signed the certificate. Set `REQUESTS_CA_BUNDLE` as in [Proxies and Private Certificate Authorities](#proxies-and-private-certificate-authorities). If the variable is set but empty, upgrade: releases before 2.94.0 treated an empty value as an invalid file path.

### Windows Sign-In Fails With Accounts Control Operation

`User cancelled the Accounts Control Operation` comes from the WAM broker, often in a remote desktop session. Run `az account clear`, fall back to browser sign-in, then run `az login`:

```console
$ az config set core.enable_broker_on_windows=false
```

## Quick Reference

| Task | Command |
| --- | --- |
| Sign in as a person | `az login` |
| Sign in as a managed identity | `az login --identity` |
| Sign in from CI with OIDC | `az login --service-principal --username <client-id> --tenant <tenant-id> --federated-token "$ID_TOKEN"` |
| Who and where am I | `az account show` |
| Set the active subscription | `az account set --subscription <subscription-id>` |
| Separate a context | `export AZURE_CONFIG_DIR=<folder>` |
| Set a default | `az config set <section>.<key>=<value>` |
| Stop runtime extension installs | `az config set extension.use_dynamic_install=no` |
| One value for a variable | `--query <path> --output tsv` |
| Act on many resources | `... --output tsv \| az <group> <command> --ids @-` |
| Preview a deployment | `az deployment group what-if --resource-group <rg> --template-file <file>` |
| Call any API | `az rest --method get --url "<url>"` |
| Run a command in a VM | `az vm run-command invoke -g <rg> -n <vm> --command-id RunShellScript --scripts "<command>"` |
| Read a VM's boot log | `az vm boot-diagnostics get-boot-log -g <rg> -n <vm>` |
| SSH through Bastion | `az network bastion ssh -g <rg> -n <bastion> --target-resource-id <vm-id> --auth-type ssh-key --username <user> --ssh-key <key>` |
| Delete a lab | `az group delete --name <rg> --yes --no-wait` |
| Switch cloud | `az cloud set --name AzureUSGovernment` |

| Exit status | Meaning |
| --- | --- |
| 0 | Success |
| 1 | An error, including authentication and authorization failures |
| 2 | The parser rejected the command or an argument |
| 3 | A `show` command found no such resource |

## Sources

- [Azure CLI releases](https://github.com/Azure/azure-cli/releases): version 2.94.1, its date and artifact hashes.
- [Azure CLI release notes](https://learn.microsoft.com/cli/azure/release-notes-azure-cli): the version-specific changes named in this manual.
- [Install on Linux](https://learn.microsoft.com/cli/azure/install-azure-cli-linux), [macOS](https://learn.microsoft.com/cli/azure/install-azure-cli-macos) and [Windows](https://learn.microsoft.com/cli/azure/install-azure-cli-windows): repositories, pinning, completion.
- [Sign in interactively](https://learn.microsoft.com/cli/azure/authenticate-azure-cli-interactively) and [MFA and automation](https://learn.microsoft.com/cli/azure/authenticate-azure-cli-mfa): WAM, brokers, the subscription selector, the MFA requirement.
- [Managed identity sign-in](https://learn.microsoft.com/cli/azure/authenticate-azure-cli-managed-identity) and [service principal sign-in](https://learn.microsoft.com/cli/azure/authenticate-azure-cli-service-principal): `--identity`, `--certificate`, secrets that start with a dash.
- [MSAL-based Azure CLI](https://learn.microsoft.com/cli/azure/msal-based-azure-cli): the token cache and plaintext storage on Linux and macOS.
- [GitHub Actions with OpenID Connect](https://learn.microsoft.com/azure/developer/github/connect-from-azure-openid-connect) and [azure/login](https://github.com/Azure/login): `id-token: write`, inputs, supported version.
- [Manage subscriptions](https://learn.microsoft.com/cli/azure/manage-azure-subscriptions-azure-cli): tenants, `az account set`, per-command `--subscription`.
- [Configuration](https://learn.microsoft.com/cli/azure/azure-cli-configuration) and [az config](https://learn.microsoft.com/cli/azure/config): precedence, keys, environment variables, `--local`, `param-persist`.
- [Extensions](https://learn.microsoft.com/cli/azure/azure-cli-extensions-overview): sources, private indexes, dynamic install.
- [The az reference index](https://learn.microsoft.com/cli/azure/reference-index): `az login`, `az find`, `az interactive`, `az rest`, `az upgrade`, `az validate`.
- [Output formats](https://learn.microsoft.com/cli/azure/format-output-azure-cli) and [JMESPath queries](https://learn.microsoft.com/cli/azure/use-azure-cli-successfully-query): formats and query syntax.
- [Tips for the Azure CLI](https://learn.microsoft.com/cli/azure/use-azure-cli-successfully): `--ids @-`, `--no-wait`, wait commands, `AZURE_CONFIG_DIR` for concurrency.
- [Quoting](https://learn.microsoft.com/cli/azure/use-azure-cli-successfully-quoting) and [Troubleshooting](https://learn.microsoft.com/cli/azure/use-azure-cli-successfully-troubleshooting): shell rules, `--debug`, MFA policy errors, proxies.
- [What-if](https://learn.microsoft.com/azure/azure-resource-manager/templates/deploy-what-if) and [az deployment group](https://learn.microsoft.com/cli/azure/deployment/group): change types, limits, `--confirm-with-what-if`.
- [az vm](https://learn.microsoft.com/cli/azure/vm), [az storage blob](https://learn.microsoft.com/cli/azure/storage/blob), [az graph](https://learn.microsoft.com/cli/azure/graph), [az lock](https://learn.microsoft.com/cli/azure/lock) and [az monitor activity-log](https://learn.microsoft.com/cli/azure/monitor/activity-log): flags and defaults in the task sections.
- [az network vnet](https://learn.microsoft.com/cli/azure/network/vnet), [az network nsg rule](https://learn.microsoft.com/cli/azure/network/nsg/rule) and [az container](https://learn.microsoft.com/cli/azure/container): flags for the network and container tasks.
- [Run scripts with action Run Command](https://learn.microsoft.com/azure/virtual-machines/linux/run-command), [Azure Serial Console for Linux](https://learn.microsoft.com/troubleshoot/azure/virtual-machines/linux/serial-console-linux) and [Bastion native client](https://learn.microsoft.com/azure/bastion/connect-vm-native-client-linux): Run Command limits, serial console requirements, `az network bastion ssh` and `tunnel`.
- [Upload a VHD to Azure](https://learn.microsoft.com/azure/virtual-machines/linux/upload-vhd) and [exec in Container Instances](https://learn.microsoft.com/azure/container-instances/container-instances-exec): fixed-size VHDs and the single-process limit of `az container exec`.
- [Container Registry authentication](https://learn.microsoft.com/azure/container-registry/container-registry-authentication) and [kubelogin with AKS](https://learn.microsoft.com/azure/aks/kubelogin-authentication): `--expose-token` and `convert-kubeconfig -l azurecli`.
- [Manage clouds](https://learn.microsoft.com/cli/azure/manage-clouds-azure-cli) and [Choose a command-line tool](https://learn.microsoft.com/cli/azure/choose-the-right-azure-command-line-tool): cloud switching; CLI compared with Azure PowerShell.

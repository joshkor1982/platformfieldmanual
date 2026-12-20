---
title: "Google Cloud CLI Field Manual"
description: "Install and pin gcloud, sign in without keys, keep projects apart with configurations, find any command, shape output for scripts, and recognize the errors you will meet."
sidebar:
  label: "Google Cloud CLI"
  order: 136
---

Download the [Google Cloud CLI PDF](/field-manuals/gcloud_cli.pdf) for offline use, the [EPUB](/field-manuals/epub/gcloud_cli.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#google-cloud-cli-field-manual).

## About This Manual

This manual teaches the Google Cloud CLI as a tool: the `gcloud` command, its companions `gcloud storage` and `bq`, and the status of the older `gsutil`. You learn to install and pin it, sign in safely, keep accounts and projects apart, find commands, shape output for scripts, and read its errors. It does not teach Google Cloud services; [the Google Cloud manual](/docs/gcp/) covers projects, IAM and the services, and this manual links there for concepts. You need a shell ([the Bash manual](/docs/bash/)) and, for the JSON examples, `jq` ([the jq and yq manual](/docs/jq_yq/)). If a command is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked against docs.cloud.google.com and the Google Cloud CLI release notes on 2026-12-17, and written against **Google Cloud CLI 596.0.0**, released 2026-12-15, the newest release on that date. The configuration, filter and format examples were run against a local install of release 582.0.0 with an empty configuration directory and no signed-in account, so no output here comes from a real project. Replace `example-project` with your own project ID. The [AWS CLI manual](/docs/aws_cli/) and the [Azure CLI manual](/docs/azure_cli/) cover the other two clouds the same way.

## Purpose and Scope

The Google Cloud CLI is a set of command-line tools that call Google Cloud's APIs (application programming interfaces) for you. Every Google Cloud service exposes an HTTPS API, such as `compute.googleapis.com` for Compute Engine. When you run `gcloud compute instances list`, the CLI works out which project and account to use, gets an OAuth 2.0 access token (a bearer credential that lasts one hour by default), sends HTTPS requests to the API, and prints the result. A `curl` call with the same token could do the same; the CLI builds the requests for you.

The download is a bundle of separate programs:

| Tool | What it does | Status on 2026-12-17 |
| --- | --- | --- |
| `gcloud` | Manages almost every Google Cloud service | The main tool |
| `gcloud storage` | Copies, syncs and lists Cloud Storage objects | Current; replaces `gsutil` |
| `bq` | Queries and manages BigQuery | Current |
| `gsutil` | The older Cloud Storage tool | Legacy; leaves the default install after March 2027, then only on PyPI |
| `gke-gcloud-auth-plugin` | Gives `kubectl` tokens for GKE clusters | Optional component |

`gcloud` is a Python program, and the installers bundle their own Python. Release 596.0.0 set the minimum to Python 3.11, and announced that 32-bit platforms stop receiving updates at the end of January 2027 and that from February 2027 the CLI ignores `CLOUDSDK_PYTHON`.

The rest of this manual uses six terms:

- A **property** is one named setting, such as `core/project` or `compute/region`. The `core/` prefix is optional.
- A **configuration** is a named set of properties, like a profile. One is active at a time.
- A **component** is an installable part of the bundle, such as `beta` or `kubectl`.
- A **release level** marks a command's stability: general availability (no prefix), `beta`, `alpha` or `preview`.
- A **principal** is the identity a call runs as: a user account, a service account (an identity for software) or a federated identity from another provider.
- **Application Default Credentials (ADC)** is the search that Google's client libraries and Terraform use to find credentials. It is separate from the `gcloud` sign-in, and that separation causes more confusion than anything else in this manual.

The figure follows one command from your shell to the API and back.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/gcloud_cli-light.svg" alt="How one gcloud command becomes an API call. You type a command such as gcloud compute instances list, with flags and CLOUDSDK_ environment variables. 1: gcloud resolves its settings: a flag beats an environment variable, which beats the active configuration. 2: gcloud picks a credential: an access token, a credential file, or the account you signed in with gcloud auth login. 3: if impersonation is set, gcloud trades that credential for a short-lived service account token. 4: gcloud sends an HTTPS request to the service API, such as compute.googleapis.com, which checks that the API is enabled in the project and that IAM allows the call. 5: the response comes back, and gcloud applies --filter and --format. 6: gcloud prints the result and exits 0 on success or non-zero on error. Separately, Terraform and the client libraries never read the gcloud sign-in; they read Application Default Credentials, a different file written by gcloud auth application-default login." width="760" height="459" loading="lazy" />
  <img class="fig-d" src="/diagrams/gcloud_cli-dark.svg" alt="" aria-hidden="true" width="760" height="459" loading="lazy" />
  <figcaption>gcloud resolves settings, then a credential, then calls the API. Terraform and client libraries take a separate path through Application Default Credentials.</figcaption>
</figure>

## Property and Credential Resolution Order

Most surprises come from a setting or credential you forgot you had. Two separate orders decide them.

For any **property**, the first source with a value wins: a command-line flag (`--project=example-project`), then an environment variable named `CLOUDSDK_<SECTION>_<PROPERTY>` (`CLOUDSDK_CORE_PROJECT`), then the active configuration, then a property set for the whole installation with `gcloud config set --installation`. The active configuration comes from `--configuration`, then `CLOUDSDK_ACTIVE_CONFIG_NAME`, then the one you last activated.

You can watch the order work. With a configuration whose project is `example-project-dev`, this prints `example-project-prod`, because the flag beats the variable, which beats the configuration:

```console
$ CLOUDSDK_CORE_PROJECT=example-project gcloud config get project --project=example-project-prod
```

For **credentials**, `gcloud` uses one principal per command and takes the first it finds:

| Order | Source |
| --- | --- |
| 1 | `CLOUDSDK_AUTH_ACCESS_TOKEN`, a raw access token |
| 2 | An access token file: `--access-token-file`, then `CLOUDSDK_AUTH_ACCESS_TOKEN_FILE`, then the `auth/access_token_file` property |
| 3 | A credential file: `CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE`, then the `auth/credential_file_override` property |
| 4 | The active account from `gcloud auth login` or `core/account` (`--account` overrides it) |

On a Compute Engine VM, Cloud Run service or Cloud Build step with none of these set, `gcloud` uses the attached service account through the metadata server. After choosing a credential, `gcloud` checks for impersonation: the `--impersonate-service-account` flag, then `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT`, then the `auth/impersonate_service_account` property.

`gcloud auth list` shows only stored accounts, not tokens, credential files or impersonation set through variables. A stray `CLOUDSDK_AUTH_ACCESS_TOKEN` makes every command run as someone the list does not mention.

**ADC** has its own order: the file named in `GOOGLE_APPLICATION_CREDENTIALS`, then the local ADC file from `gcloud auth application-default login`, then the attached service account from the metadata server.

## Install and Pin the CLI

The install method decides how you update, pin and add components later, so choose it once per fleet.

| Method | Best for | `gcloud components` works |
| --- | --- | --- |
| Versioned archive (`.tar.gz` or `.zip`) | Pinned versions, CI images, proxies, disconnected sites | Yes |
| APT (Debian, Ubuntu) or DNF (RHEL, Fedora) | Servers run by the package manager | No; install parts as packages |
| Homebrew cask `gcloud-cli` | macOS workstations | Yes |
| Windows installer | Windows workstations | Yes |
| Snap `google-cloud-cli` | Ubuntu desktops that want automatic updates | No; fixed contents |
| Docker image | Pinned CI jobs and throwaway runs | Depends on the tag |

### Linux or macOS From a Versioned Archive

The archive holds a self-contained `google-cloud-sdk` directory, and each release has its own file name, so the same URL always returns the same bytes. Download 596.0.0 for Linux on x86_64:

```console
$ curl -fsSLO https://dl.google.com/dl/cloudsdk/channels/rapid/downloads/google-cloud-cli-596.0.0-linux-x86_64.tar.gz
```

The install page publishes the SHA-256 checksum of the current release; for this file it is `c64d50ea75c37c62eff280e5915f39b53603426759b5fdcc53c24c3f86ff472d`. On macOS, the archives end in `darwin-arm.tar.gz` for Apple silicon and `darwin-x86_64.tar.gz` for Intel, and `shasum -a 256` replaces `sha256sum`. Compute the checksum of your download and compare:

```console
$ sha256sum google-cloud-cli-596.0.0-linux-x86_64.tar.gz
```

Older releases stay in the public `cloud-sdk-release` bucket, which returns MD5 and CRC32C hashes in its `x-goog-hash` response header. Read them without downloading the file:

```console
$ curl -sI https://storage.googleapis.com/cloud-sdk-release/google-cloud-cli-596.0.0-linux-x86_64.tar.gz
```

A matching hash proves the file is intact. The archives carry no separate signature, so who published it rests on the HTTPS connection to Google's domain.

Extract the archive where the CLI will live:

```console
$ tar -xf google-cloud-cli-596.0.0-linux-x86_64.tar.gz
```

Run the installer without prompts, with usage reporting off and the `PATH` and shell completion added to your profile:

```console
$ ./google-cloud-sdk/install.sh --quiet --usage-reporting=false --path-update=true --command-completion=true
```

Open a new shell and confirm the version:

```console
$ gcloud version
```

If you skipped the profile changes, source `path.zsh.inc` and `completion.zsh.inc` (or the `.bash.inc` files) from the install root in your shell profile. `gcloud info --format="value(installation.sdk_root)"` prints that root.

### Debian and Ubuntu

The APT repository is signed with Google's package key, so `apt-get` checks every package. Install the key:

```console
$ curl https://packages.cloud.google.com/apt/doc/apt-key.gpg | sudo gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg
```

Add the repository, bound to that key:

```console
$ echo "deb [signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" | sudo tee -a /etc/apt/sources.list.d/google-cloud-sdk.list
```

Install a pinned version. Package versions take the form `<version>-0`, and the repository keeps the last 365 days of releases:

```console
$ sudo apt-get update && sudo apt-get install google-cloud-cli=596.0.0-0
```

Stop routine upgrades from moving it:

```console
$ sudo apt-mark hold google-cloud-cli
```

On RHEL-family systems, Google publishes a DNF repository at `packages.cloud.google.com/yum/repos/cloud-sdk-el9-x86_64` (with `el10` and `aarch64` variants), checked with its RPM key; the install guide gives the `.repo` file, and `sudo dnf install google-cloud-cli` installs it.

### macOS, Windows and Containers

On macOS, Homebrew installs the `gcloud-cli` cask, and you update it afterward with the component manager:

```console
$ brew install --cask gcloud-cli
```

On Windows, `GoogleCloudSDKInstaller.exe` from `dl.google.com/dl/cloudsdk/channels/rapid/` is signed by Google LLC; check that `Get-AuthenticodeSignature` reports `Valid` before you run it. The installer always fetches the newest release, so pin with the versioned `.zip` archive and its `install.bat`.

Google publishes images at `gcr.io/google.com/cloudsdktool/google-cloud-cli`. The `:<version>-stable` tag is the small recommended image, and `:<version>` adds components. Pin a version tag, not the floating `:stable`:

```console
$ docker run --rm gcr.io/google.com/cloudsdktool/google-cloud-cli:596.0.0-stable gcloud version
```

### Pin, Upgrade and Roll Back

Google ships a new release most weeks, and the release notes mark breaking changes. Pin the version on every server and CI image, and upgrade on purpose after reading the notes. For archive, Homebrew and Windows installs, move to an exact version, forward or back:

```console
$ gcloud components update --version 596.0.0
```

Stop update checks on a pinned machine, for every configuration:

```console
$ gcloud config set component_manager/disable_update_check true --installation
```

In GitHub Actions, `google-github-actions/setup-gcloud@v3` takes an exact `version` input; its default, `latest`, is unpinned.

### Add Components

The default install has `gcloud` (general availability commands only), `bq`, `gsutil` and the core libraries. List the rest:

```console
$ gcloud components list
```

Install the beta commands and the GKE token plugin:

```console
$ gcloud components install beta gke-gcloud-auth-plugin
```

On an APT or DNF install, the component manager is turned off: `gcloud components install` refuses with `You cannot perform this action because the Google Cloud CLI component manager is disabled for this installation.` and names the package to install instead:

```console
$ sudo apt-get install google-cloud-cli-gke-gcloud-auth-plugin
```

### Install on a Disconnected Machine

Components download from the internet, so build the install on a connected machine with the same operating system and CPU architecture, then carry the whole directory. Extract the versioned archive there and add the components you need:

```console
$ ./google-cloud-sdk/install.sh --quiet --usage-reporting=false --path-update=false --additional-components beta gke-gcloud-auth-plugin
```

Pack the finished directory:

```console
$ tar -czf gcloud-596.0.0-offline.tar.gz google-cloud-sdk
```

On the disconnected machine, extract it, add `<sdk-root>/bin` to the `PATH`, and set `component_manager/disable_update_check` as above. `--help` and `gcloud topic` pages come from the installed code, so help works offline. A fleet with a package mirror can mirror the APT or DNF repository instead. Commands that do real work still need a path to Google's APIs.

## Sign In

Google keeps two credentials on your machine, and each tool reads only one of them. Learn which is which first.

### Two Credentials, Not One

| | `gcloud auth login` | `gcloud auth application-default login` |
| --- | --- | --- |
| Read by | `gcloud`, `gcloud storage`, `bq`, the GKE plugin | Client libraries, Terraform, most SDKs, your code |
| Stored in | The credential database in the configuration directory | `application_default_credentials.json` in the configuration directory |
| Follows the active configuration | Yes, each configuration names its account | No, one ADC file per user |
| Test it | `gcloud auth list` | `gcloud auth application-default print-access-token` |

So `gcloud` can work while Terraform fails, and switching configurations never changes what Terraform uses. `gcloud auth login --update-adc` writes both at once and overwrites any existing ADC file.

### Sign In as a Person

`gcloud init` signs you in and creates a first configuration in one guided step. To sign in an account directly, run this; it opens a browser:

```console
$ gcloud auth login
```

On a machine with no browser, such as a server over SSH, add `--no-browser`. It prints a `gcloud auth login --remote-bootstrap=` command to run on a trusted machine that has a browser and the CLI, then asks for the `https://localhost` URL that machine returns:

```console
$ gcloud auth login --no-browser
```

If the other machine has only a browser, `--no-launch-browser` prints a URL to open there and asks for the verification code it shows.

Sign in local code and Terraform separately:

```console
$ gcloud auth application-default login
```

Sign in once and write both credentials at the same time. This replaces any existing ADC file:

```console
$ gcloud auth login --update-adc
```

List the accounts `gcloud` holds; the active one carries a `*`:

```console
$ gcloud auth list
```

If your identity lives in an outside provider such as Okta, sign in through Workforce Identity Federation with `gcloud auth login --login-config=<file>`, using the login configuration file your administrator creates. Keep that file read-only; whoever can edit it can redirect your sign-in.

Anyone who can read your home directory can use stored credentials. Do not run `gcloud auth login` for automation on shared or long-lived machines.

### Act as a Service Account Without a Key

A **service account key** is a downloadable private key that works until someone deletes it. **Impersonation** replaces it: you stay signed in as yourself, and `gcloud` asks the IAM Service Account Credentials API for a short-lived token for the service account. It needs a signed-in identity first, and the credential it creates does not persist.

You need the Service Account Token Creator role (`roles/iam.serviceAccountTokenCreator`) on the service account itself, and the Service Account Credentials API enabled. An administrator grants the role:

```console
$ gcloud iam service-accounts add-iam-policy-binding deployer@example-project.iam.gserviceaccount.com --member="user:<email>" --role="roles/iam.serviceAccountTokenCreator"
```

Impersonate for one command:

```console
$ gcloud storage buckets list --impersonate-service-account=deployer@example-project.iam.gserviceaccount.com
```

Impersonate for every command in the active configuration, and undo it later with `gcloud config unset auth/impersonate_service_account`:

```console
$ gcloud config set auth/impersonate_service_account deployer@example-project.iam.gserviceaccount.com
```

Give local code the same identity with an impersonated ADC file, which the C#, Go, Java, Node.js and Python libraries support:

```console
$ gcloud auth application-default login --impersonate-service-account deployer@example-project.iam.gserviceaccount.com
```

For temporary extra privilege for a person, Google recommends Privileged Access Manager, its time-bound access request service, over impersonation.

### Workloads on Google Cloud

On a VM, a GKE node, Cloud Run or Cloud Build, do not sign in. `gcloud` and ADC both use the attached service account, limited by any access scopes on a VM. Give that account only the roles the workload needs, as [the Google Cloud manual](/docs/gcp/#identity-and-secrets) describes.

### CI Without Stored Keys

**Workload Identity Federation** lets a CI job trade the token its platform already issues, such as a GitHub Actions OIDC (OpenID Connect) token, for a short-lived Google token, so no secret is stored in CI. An administrator creates a workload identity pool and a provider that trusts the platform's token issuer, with an attribute condition that limits which repositories it accepts; [the Google Cloud manual](/docs/gcp/#identity-and-secrets) explains why GitHub needs that condition. The job then acts as the federated principal directly, which Google recommends, or impersonates a service account.

In GitHub Actions, `google-github-actions/auth@v3` does the exchange and writes a credential configuration file. It exports `CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE` for `gcloud` and `GOOGLE_APPLICATION_CREDENTIALS` for libraries, and deletes the file when the job ends. The checkout step must come first:

```yaml
jobs:
  deploy:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v7
      - uses: google-github-actions/auth@v3
        with:
          project_id: example-project
          workload_identity_provider: projects/123456789/locations/global/workloadIdentityPools/ci-pool/providers/github
      - uses: google-github-actions/setup-gcloud@v3
        with:
          version: "596.0.0"
      - run: gcloud storage ls gs://example-bucket
```

On other platforms, write the platform's token to a file and generate a credential configuration that reads it. The positional argument is the provider's full name; add `--service-account=<email>` only if the job must impersonate:

```console
$ gcloud iam workload-identity-pools create-cred-config projects/123456789/locations/global/workloadIdentityPools/ci-pool/providers/ci-provider --credential-source-file=/run/ci/oidc-token --output-file=gcp-credentials.json
```

Point `gcloud` at the file:

```console
$ gcloud auth login --cred-file=gcp-credentials.json
```

To find the provider name for an existing setup, list the pools in a project:

```console
$ gcloud iam workload-identity-pools list --location=global --project=example-project --format="table(name, displayName, state)"
```

Then list the providers in one pool:

```console
$ gcloud iam workload-identity-pools providers list --workload-identity-pool=ci-pool --location=global --project=example-project --format="table(name, displayName, state)"
```

`--cred-file` also accepts a service account key, and older guides use `gcloud auth activate-service-account --key-file`. Use a key only where federation is impossible, keep it in a secret manager, and rotate it.

### Credential File Locations

Everything sits in the configuration directory: `~/.config/gcloud` on Linux and macOS, `%APPDATA%\gcloud` on Windows, or the directory in `CLOUDSDK_CONFIG`.

| Path | Holds |
| --- | --- |
| `credentials.db` | Stored accounts and their refresh tokens |
| `access_tokens.db` | Cached access tokens |
| `application_default_credentials.json` | The ADC refresh token, in plain text |
| `configurations/config_<name>` | Each configuration's properties |
| `logs/` | A log of every command, kept 30 days by default |

Treat the whole directory as a secret; malware aimed at developers collects it. Organization administrators can set a Google Cloud session length between 1 and 24 hours so a stolen refresh token stops working.

### Sign Out and Revoke

Revoking invalidates the credential at Google's authorization server and removes it locally. Revoke every account `gcloud` has stored (or name one account in place of `--all`):

```console
$ gcloud auth revoke --all
```

`gcloud auth revoke` does not touch ADC. Revoke and delete the ADC file:

```console
$ gcloud auth application-default revoke
```

To cut off the CLI on every device, remove the Google Cloud SDK connection under Third-party apps and services in your Google Account. None of these revokes a leaked service account key; delete the key in IAM.

## Keep Accounts and Projects Apart

The costliest CLI mistake is a correct command run against the wrong project. Configurations, per-shell variables and a few habits prevent it.

### Named Configurations

Create one configuration per project or environment. Names use lowercase letters, digits and hyphens, and the new one becomes active unless you pass `--no-activate`:

```console
$ gcloud config configurations create prod
```

A new configuration starts empty. Set its account from those `gcloud auth list` shows:

```console
$ gcloud config set account <email>
```

Set its project:

```console
$ gcloud config set project example-project-prod
```

List all configurations:

```console
$ gcloud config configurations list
```

With a `dev` and a `prod` configuration and no account set, the output looks like this:

```text
NAME     IS_ACTIVE  ACCOUNT  PROJECT               COMPUTE_DEFAULT_ZONE  COMPUTE_DEFAULT_REGION
default  False
dev      True                example-project-dev
prod     False               example-project-prod
```

Show the properties the next command will use. Run this before anything destructive:

```console
$ gcloud config list
```

Print only the active project:

```console
$ gcloud config get project
```

Set the default region, so `compute` commands stop asking for it:

```console
$ gcloud config set compute/region europe-west4
```

Set the default zone in the same way:

```console
$ gcloud config set compute/zone europe-west4-a
```

Switch the active configuration for every terminal that has not set `CLOUDSDK_ACTIVE_CONFIG_NAME`. The next section explains why a per-shell choice is safer:

```console
$ gcloud config configurations activate prod
```

List the projects your account can see, with their numbers:

```console
$ gcloud projects list --format="table(projectId, name, projectNumber)"
```

### Select a Configuration per Shell

`gcloud config configurations activate` changes every terminal at once, which is how two windows end up pointing at production. Select the configuration per shell instead:

```console
$ export CLOUDSDK_ACTIVE_CONFIG_NAME=dev
```

Any property works the same way: `CLOUDSDK_CORE_PROJECT` or `CLOUDSDK_COMPUTE_REGION` overrides the configuration for that shell only. `direnv` can set `CLOUDSDK_ACTIVE_CONFIG_NAME` from a `.envrc` file, so the directory you are in decides the project. For a fully separate sandbox, such as a CI runner, point `CLOUDSDK_CONFIG` at another directory; it gets its own configurations and stored credentials.

### Quota Projects

Most APIs charge quota and billing to the project that owns the resource. A few **client-based APIs** charge the caller's project instead, called the **quota project**. A service account's quota project is its own project; a user account has none, and calls fail or warn until you set one. You need the Service Usage Consumer role on that project, and the API must be enabled there.

Set the quota project for `gcloud` (`--billing-project` does the same for one command and wins):

```console
$ gcloud config set billing/quota_project example-project
```

The ADC file has its own quota project, copied from your configuration when the file is created. Change it later:

```console
$ gcloud auth application-default set-quota-project example-project
```

### Habits That Prevent the Wrong Project

- Pass `--project` in every script, so it never depends on the configuration a person left active.
- Name configurations after environments and show the active one in your shell prompt.
- Do daily work as a low-privilege account and impersonate a deploy service account only for changes.
- Never put `CLOUDSDK_AUTH_ACCESS_TOKEN` in a shell profile. List which `CLOUDSDK_` variables are set without printing their values:

```console
$ env | grep -o '^CLOUDSDK_[A-Z_]*'
```

## Find the Right Command

`gcloud` has thousands of commands. Learn the shape once and search for the rest.

Every command follows the same pattern: an optional release level, a group for the product, subgroups for the resource, then a verb, then arguments and flags:

```text
gcloud [release-level] <group> [<subgroup> ...] <command> [POSITIONAL] [--flags]
gcloud beta compute instances create example-vm --zone=europe-west4-a
```

The verbs repeat everywhere: `list`, `describe`, `create`, `update`, `delete`. Flags shown as `GCLOUD_WIDE_FLAG` in a synopsis, such as `--project`, `--format` and `--quiet`, work on every command.

Print the full manual page for a command (`-h` prints a summary):

```console
$ gcloud compute instances create --help
```

Search the help text of every command when you know the job but not the name. The search runs against the installed help, so it works offline; here the first result is `gcloud compute start-iap-tunnel`:

```console
$ gcloud help -- iap tunnel
```

Read the supplementary topics, which explain the shared machinery. `gcloud topic --help` lists them; the ones you will use most are `configurations`, `filters`, `formats`, `projections`, `flags-file` and `escaping`:

```console
$ gcloud topic filters
```

**Release levels.** General availability commands change only with notice in the release notes. Beta commands can change without notice, and alpha and preview commands can change at any time. Their components are not in the default archive install, and an interactive run offers to install them. Install them ahead of time on machines that run scripts, and keep scripts on general availability commands where one exists.

## Shape the Output

The default output is a table for people, and its columns can change between releases. Scripts must ask for a fixed format. `--format` chooses the printer and fields, `--filter` chooses the records, and `--flatten` turns a list inside each record into separate records.

### Formats and Projections

| Format | Prints | Use it for |
| --- | --- | --- |
| `json` | The full resource | Piping to `jq` |
| `yaml` | The full resource; the default for `describe` | Reading one resource |
| `value(...)` | Tab-separated fields, no heading | Shell variables and loops |
| `csv(...)` | Comma-separated fields with a heading | Spreadsheets |
| `table(...)` | Aligned columns you choose | People |
| `flattened` | One `key: value` line per field | Finding field names |
| `none` | Nothing | Commands run for their effect |

To discover the field names of a resource, print one record in full:

```console
$ gcloud compute instances list --limit=1 --format=json
```

The parentheses after a format are a **projection**: the fields to print. Each field can take **transforms**, small functions such as `basename()`, `date()` and `len()`; `gcloud topic projections` lists them. Print each VM's name with the short zone name instead of its full URL:

```console
$ gcloud compute instances list --format="table(name, zone.basename(), status)"
```

Read one value into a shell variable. `value()` prints it bare:

```console
$ PROJECT_NUMBER=$(gcloud projects describe example-project --format="value(projectNumber)")
```

### Filters

A filter is a Boolean expression over the same field names: `=`, `!=`, `<`, `>`, `:` (matches a word, or with `*` tests presence), `~` (regular expression), joined by uppercase `AND`, `OR` and `NOT`. Quote the whole filter for the shell and use the other kind of quote inside it.

List running VMs labeled `env=dev`:

```console
$ gcloud compute instances list --filter="labels.env=dev AND status=RUNNING"
```

List disks no VM uses. `-users:*` means the `users` field is absent:

```console
$ gcloud compute disks list --filter="-users:*" --format="table(name, zone.basename(), sizeGb)"
```

List the owners of a project. `--flatten` turns the nested bindings into one record per member, so the filter and format can address each one:

```console
$ gcloud projects get-iam-policy example-project --flatten="bindings[].members" --filter="bindings.role=roles/owner" --format="value(bindings.members)"
```

The flags apply in a fixed order: `--flatten`, `--sort-by`, `--filter`, then `--limit`. Prefix a `--sort-by` field with `~` to sort descending, so this lists the five newest VMs:

```console
$ gcloud compute instances list --sort-by=~creationTimestamp --limit=5 --format="value(name, creationTimestamp)"
```

### Server-Side Filtering and Paging

Depending on the API, `gcloud` sends a filter to the server, applies it locally after downloading every record, or splits it. A local filter on a large list still downloads the whole list. Where a command has its own server-side query, prefer it: `gcloud logging read` takes a Cloud Logging query as its argument, and `gcloud asset search-all-resources` takes `--query`. Those use their service's syntax, not the `--filter` language.

List commands follow the API's pages for you and print every result. `--page-size` sets the records per API request, and `--limit` stops after that many records.

### Worked Examples With `jq`

`--format` covers most needs; use `jq` to reshape or compute. Print each VM's name, short zone and status as tab-separated values:

```console
$ gcloud compute instances list --format=json | jq -r '.[] | [.name, (.zone | split("/") | last), .status] | @tsv'
```

Show the active configuration's project. The configuration list is local, so this works without signing in:

```console
$ gcloud config configurations list --format=json | jq -r '.[] | select(.is_active) | .properties.core.project'
```

## Script It Safely

A script runs with nobody watching, so it must fail loudly, never stop at a prompt, and survive being run twice.

### Exit Status and Output Streams

Depend on the exit status: zero is success, and anything else is an error with possibly incomplete output. An unknown flag exits 2 and a failed call exits 1, but test only zero against non-zero.

Results go to standard output. Progress, warnings and errors go to standard error, and their wording changes between releases, so never parse them. `gcloud config get project` prints the project on standard output and `Your active configuration is: [dev]` on standard error. Start scripts with `set -euo pipefail`, which [the Bash manual](/docs/bash/) explains.

### No Prompts

Deletes ask for confirmation, and a disabled API triggers an offer to enable it. `--quiet` (or `-q`) takes the default answer for every prompt and fails where there is none. Set it for a whole job:

```console
$ export CLOUDSDK_CORE_DISABLE_PROMPTS=1
```

The default answer to "enable this API?" is no, so a quiet run fails instead of enabling anything, which is what automation should do.

### Long Operations

Creating a cluster or enabling an API starts a long-running **operation** on the server. `gcloud` waits for it by default. `--async` returns once the server accepts the request and prints the operation's name, so you can start several and wait once. Enable two APIs without waiting:

```console
$ gcloud services enable container.googleapis.com artifactregistry.googleapis.com --async
```

Wait for the operation it printed:

```console
$ gcloud services operations wait operations/<operation-id>
```

Other services have their own, such as `gcloud container operations wait` and `gcloud sql operations wait`; `gcloud help -- operations wait` finds them. Compute Engine has none, so poll the resource with `describe`.

### Quoting and Flags Files

List and dictionary flags use commas and equals signs as separators, so values containing them need escaping (`gcloud topic escaping`). When quoting gets hard, put the flags in YAML and pass `--flags-file`. Save this as `vm-flags.yaml`:

```yaml
--zone: europe-west4-a
--machine-type: e2-small
--labels:
  env: dev
  owner: platform
--metadata:
  startup-script: |
    #!/bin/bash
    echo "booted" > /var/tmp/booted
```

Create the VM. Flags after `--flags-file` on the command line override the file:

```console
$ gcloud compute instances create example-vm --flags-file=vm-flags.yaml
```

### Make Reruns Safe

Most `create` commands fail if the resource exists. Check first, so a rerun skips finished work:

```console
$ gcloud secrets describe app-db-password --project=example-project >/dev/null 2>&1 || gcloud secrets create app-db-password --replication-policy=automatic --project=example-project
```

Retry transient failures, such as HTTP 429 or 503, with a growing delay, and only for steps that are safe to repeat.

### Preview Before You Change

There is no global dry-run flag. `gcloud storage rsync --dry-run` lists what it would copy and delete, and `gcloud compute ssh --dry-run` prints the `ssh` command it would run. Elsewhere, run the matching `list` with the same `--filter` and read what it selects before the change. For infrastructure that needs a reviewed plan, use [Terraform](/docs/terraform/) rather than a script of `gcloud` commands.

### Batch Work Over Many Resources

Feed `value()` output into a loop. Stop every running VM labeled `env=dev`:

```console
$ gcloud compute instances list --project=example-project --filter="labels.env=dev AND status=RUNNING" --format="value(name, zone.basename())" | while read -r name zone; do gcloud compute instances stop "$name" --zone="$zone" --project=example-project --quiet; done
```

Run the loop one command at a time: Google's scripting guide states that running `gcloud` commands in parallel is not supported. `gcloud storage cp` and `rsync` already parallelize inside one command.

To find resources across many projects, ask Cloud Asset Inventory once instead of looping. It needs the Cloud Asset API and read access at the scope you search:

```console
$ gcloud asset search-all-resources --scope=organizations/<organization-id> --asset-types=compute.googleapis.com/Instance --format="value(name, location)"
```

### Keep Secrets Out of History and Logs

A secret on the command line lands in shell history, in `ps` output and in the `gcloud` log file. Read it into a variable without echoing it:

```console
$ read -rs DB_PASSWORD
```

Pass it on standard input; `--data-file=-` reads from there:

```console
$ printf '%s' "$DB_PASSWORD" | gcloud secrets versions add app-db-password --data-file=- --project=example-project
```

The `private` format attribute, as in `--format="value[private](payload.data)"`, keeps output out of the log file. Pass proxy passwords through `CLOUDSDK_PROXY_USERNAME` and `CLOUDSDK_PROXY_PASSWORD`, not `gcloud config set`. [The Secrets manual](/docs/secrets/) covers the wider practice.

## Everyday Tasks by Job

These come up week after week, grouped by job. [The Google Cloud manual](/docs/gcp/) explains the services behind them.

### Compute

List VMs with their zone and status:

```console
$ gcloud compute instances list --project=example-project --format="table(name, zone.basename(), status)"
```

Open SSH to a VM. `gcloud` creates and uploads a key the first time, and if the VM has no external address, it connects through Identity-Aware Proxy (IAP) TCP forwarding. `--tunnel-through-iap` forces IAP even when it has one:

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap
```

Forward another TCP port through IAP, here a database on 5432, to `localhost:5432`:

```console
$ gcloud compute start-iap-tunnel example-vm 5432 --local-host-port=localhost:5432 --zone=europe-west4-a
```

IAP needs a firewall rule for Google's IAP source range and the IAP-secured Tunnel User role; [the Google Cloud manual](/docs/gcp/#gcloud-compute-ssh-times-out-or-fails) walks through both. IAP closes sessions idle for an hour and is not for bulk transfer. [The SSH manual](/docs/ssh/) covers SSH itself.

### Copy and Sync Storage

`gcloud storage` replaces `gsutil`, parallelizes by default and supports newer features such as soft delete. Most commands map one to one (`gsutil cp` to `gcloud storage cp`), but the output differs, so check scripts that parse it.

Copy a file into a bucket:

```console
$ gcloud storage cp report.csv gs://example-bucket/reports/
```

Preview a sync of a directory to a bucket path:

```console
$ gcloud storage rsync ./site gs://example-bucket/site --recursive --dry-run
```

This command deletes every object under the destination that is not in the source. A swapped source and destination destroys data quickly, so run the `--dry-run` form first:

```console
$ gcloud storage rsync ./site gs://example-bucket/site --recursive --delete-unmatched-destination-objects
```

[The Object Storage manual](/docs/object_storage/) covers buckets and lifecycle rules.

### Logs and Secrets

Read recent errors. The argument is a Cloud Logging query filtered on the server, and `--freshness` (default one day) limits how far back to look:

```console
$ gcloud logging read 'resource.type="k8s_container" AND severity>=ERROR' --freshness=1h --limit=50 --project=example-project
```

Read the newest version of a secret into a file. Run `umask 077` first so only you can read it. `--out-file` writes raw bytes; printing to the terminal converts to UTF-8, which corrupts binary secrets:

```console
$ gcloud secrets versions access latest --secret=app-db-password --project=example-project --out-file=db-password
```

### Kubernetes Credentials

`kubectl` gets GKE tokens from `gke-gcloud-auth-plugin`, which must be on the `PATH`; `gke-gcloud-auth-plugin --version` checks it. Write a kubeconfig entry and make it the current context. `--location` is the control plane's region or zone:

```console
$ gcloud container clusters get-credentials example-cluster --location=europe-west4 --project=example-project
```

Add `--dns-endpoint` to use the control plane's DNS-based endpoint, or `--internal-ip` for its private address. The plugin gets its token from your `gcloud` sign-in, so the active configuration decides who you are in the cluster. [The Kubernetes manual](/docs/kubernetes/) covers `kubectl`.

### Container Registry

Register `gcloud` as Docker's credential helper for an Artifact Registry host. It writes a `credHelpers` entry in `~/.docker/config.json`, which wins over saved passwords. Run it as the user who runs `docker`:

```console
$ gcloud auth configure-docker europe-west4-docker.pkg.dev
```

This helper is slow with many registries, so CI often uses the standalone `docker-credential-gcr` helper, which reads ADC. Without a helper, log in with a 60-minute token from an impersonated service account:

```console
$ gcloud auth print-access-token --impersonate-service-account=deployer@example-project.iam.gserviceaccount.com | docker login -u oauth2accesstoken --password-stdin https://europe-west4-docker.pkg.dev
```

List images in a repository; the path is host, project, then repository:

```console
$ gcloud artifacts docker images list europe-west4-docker.pkg.dev/example-project/apps --include-tags
```

### APIs and Cost

Every API must be enabled in a project before anything can call it, which needs the Service Usage Admin role or equivalent. List what is on:

```console
$ gcloud services list --enabled --project=example-project
```

Enable one:

```console
$ gcloud services enable compute.googleapis.com --project=example-project
```

No `gcloud` command prints spend; that lives in Billing Reports and the billing export to BigQuery, which you can query with `bq`. The CLI shows which billing account a project uses:

```console
$ gcloud billing projects describe example-project
```

## Run a Compute Engine VM From Create to Delete

The everyday tasks above assume a VM already exists. This section walks one through its life: create it without a public address, let SSH in only through IAP, find it, work on it, watch it boot, and delete it. The examples use `example-vm` in `europe-west4-a` and the network named `default`.

### Create a VM With No Public Address

Find the current image in a family. Public images live in their own projects, such as `debian-cloud` and `ubuntu-os-cloud`:

```console
$ gcloud compute images describe-from-family debian-12 --project=debian-cloud --format="value(name)"
```

Create a small VM from the newest image in that family. `--no-address` gives it no external IP, and the network tag `ssh-iap` lets a firewall rule target it:

```console
$ gcloud compute instances create example-vm --zone=europe-west4-a --machine-type=e2-small --image-family=debian-12 --image-project=debian-cloud --no-address --tags=ssh-iap --shielded-secure-boot --project=example-project
```

A VM with no external address has no route to the internet unless its subnet's region has Cloud NAT. Package installs fail until you add NAT or a proxy.

### Let SSH In Only Through IAP

IAP TCP forwarding connects from Google's range `35.235.240.0/20`, so a firewall rule that allows port 22 from that range, and from nowhere else, lets `gcloud compute ssh` in while the internet sees nothing. Create the rule for VMs that carry the tag:

```console
$ gcloud compute firewall-rules create allow-iap-ssh --network=default --direction=INGRESS --allow=tcp:22 --source-ranges=35.235.240.0/20 --target-tags=ssh-iap --project=example-project
```

List the firewall rules in the project:

```console
$ gcloud compute firewall-rules list --project=example-project
```

List the VPC networks:

```console
$ gcloud compute networks list --project=example-project
```

List the subnets with their region and range:

```console
$ gcloud compute networks subnets list --project=example-project --format="table(name, region.basename(), ipCidrRange, network.basename())"
```

### Find a VM and Its Addresses

Find a VM from its external IP address, for example when a log names only the address:

```console
$ gcloud compute instances list --filter="networkInterfaces.accessConfigs.natIP:203.0.113.10" --format="value(name, zone.basename())" --project=example-project
```

Print a VM's internal address:

```console
$ gcloud compute instances describe example-vm --zone=europe-west4-a --format="value(networkInterfaces[0].networkIP)" --project=example-project
```

Print its status, such as `RUNNING` or `TERMINATED`:

```console
$ gcloud compute instances describe example-vm --zone=europe-west4-a --format="value(status)" --project=example-project
```

### Run Commands and Copy Files

Run one command over SSH and return, the way a script needs it. Put a user name in front of the VM name, as in `<user>@example-vm`, to sign in as someone other than your local user:

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap --command="sudo systemctl status nginx --no-pager" --project=example-project
```

Copy a file to your home directory on the VM:

```console
$ gcloud compute scp ./app.tar.gz example-vm:~/ --zone=europe-west4-a --tunnel-through-iap --project=example-project
```

Copy a directory back from the VM:

```console
$ gcloud compute scp --recurse example-vm:/var/log/app ./vm-logs --zone=europe-west4-a --tunnel-through-iap --project=example-project
```

When SSH fails and the message does not say why, the troubleshooter checks the network path, IAP permissions and the VM, and prints what it found:

```console
$ gcloud compute ssh example-vm --zone=europe-west4-a --tunnel-through-iap --troubleshoot --project=example-project
```

### Stop, Start and Reset

Stop a VM. You stop paying for its vCPUs and memory, but still pay for its disks:

```console
$ gcloud compute instances stop example-vm --zone=europe-west4-a --project=example-project
```

Start it again. A VM with an ephemeral external address can come back with a different one:

```console
$ gcloud compute instances start example-vm --zone=europe-west4-a --project=example-project
```

A reset is a hard power cycle, like pressing a server's reset button: the guest gets no chance to flush its disks or stop services. Reset a VM that no longer responds:

```console
$ gcloud compute instances reset example-vm --zone=europe-west4-a --project=example-project
```

### Watch a VM Boot

When a VM is running but never answers, read its serial port output, the text a physical server prints on its console during boot:

```console
$ gcloud compute instances get-serial-port-output example-vm --zone=europe-west4-a --project=example-project
```

To log in at the console itself, such as an emergency shell when networking is broken, first allow interactive serial access on the VM. Anyone with the right IAM role can then reach the console, so turn it off again when you finish:

```console
$ gcloud compute instances add-metadata example-vm --zone=europe-west4-a --metadata=serial-port-enable=TRUE --project=example-project
```

Connect to the serial console. Logging in needs a local user with a password:

```console
$ gcloud compute connect-to-serial-port example-vm --zone=europe-west4-a --project=example-project
```

### Delete the VM

This deletes the VM and, by default, its boot disk with all data on it. Add `--keep-disks=boot` to keep the disk:

```console
$ gcloud compute instances delete example-vm --zone=europe-west4-a --project=example-project
```

## Grant Roles and Run Services

Two more jobs come up often from the CLI: giving an identity a role in a project, and deploying a container to Cloud Run.

### Grant a Role in a Project

Create a service account for a workload:

```console
$ gcloud iam service-accounts create reader --display-name="Read-only reader" --project=example-project
```

List the service accounts in a project:

```console
$ gcloud iam service-accounts list --project=example-project --format="table(email, displayName)"
```

Grant it a role on the project. When the project policy already holds conditional bindings, `gcloud` asks about a condition; `--condition=None` answers that this binding has none, which a script needs:

```console
$ gcloud projects add-iam-policy-binding example-project --member="serviceAccount:reader@example-project.iam.gserviceaccount.com" --role="roles/pubsub.subscriber" --condition=None
```

Where the service supports it, grant the role on the one resource, such as a topic or bucket, rather than on the whole project.

### Deploy and Read a Cloud Run Service

**Cloud Run** runs a container image as a service that scales with requests. Deploy an image that only authenticated callers can reach:

```console
$ gcloud run deploy example-service --image=europe-west4-docker.pkg.dev/example-project/apps/web:1.0.0 --region=europe-west4 --no-allow-unauthenticated --project=example-project
```

List the services in a region:

```console
$ gcloud run services list --region=europe-west4 --project=example-project
```

Print a service's URL:

```console
$ gcloud run services describe example-service --region=europe-west4 --format="value(status.url)" --project=example-project
```

Read the service's recent log entries:

```console
$ gcloud run services logs read example-service --region=europe-west4 --limit=50 --project=example-project
```

Read only the text of the log lines through Cloud Logging, which accepts any filter:

```console
$ gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="example-service"' --limit=50 --format="value(textPayload)" --project=example-project
```

## Call an API That Has No Command

New API features often reach the REST API before `gcloud`. Call any Google API with `curl` and a token from the CLI. The token is your identity for its hour, so treat it like a password.

Read a project from the Resource Manager API. `printf` is a shell builtin, so the token reaches `curl` on standard input and never appears in the process list:

```console
$ printf 'Authorization: Bearer %s\n' "$(gcloud auth print-access-token)" | curl -sS -H @- https://cloudresourcemanager.googleapis.com/v1/projects/example-project
```

For a client-based API called as a user, add the header `x-goog-user-project: example-project` to name the quota project. To call a Cloud Run service that requires authentication, send an identity token from `gcloud auth print-identity-token` in place of the access token.

### Debug With Verbose Output

When an error does not say why, look at the HTTP traffic. `--log-http` prints every request and response to standard error:

```console
$ gcloud projects describe example-project --log-http
```

Since release 190.0.0, `--log-http` redacts OAuth tokens by default, but it prints full request and response bodies. On `gcloud secrets versions access`, the response body is the secret. The same traffic also goes to the log file under `logs/`. Read the output before you paste it into a ticket, and delete that log file after debugging anything sensitive.

`--verbosity=debug` prints debug logging, including the output format a command uses by default. `gcloud info` prints the install path, Python, configuration directory, account and project; add `--anonymize` before you share it.

## Proxies, Private CAs, Endpoints and Sovereign Clouds

Corporate networks and regulated environments change how the CLI reaches Google. These settings control that path.

**Proxies.** `gcloud` honors `http_proxy`, `https_proxy` and `no_proxy`. The `https_proxy` value must start with `http://`, because the CLI talks to proxies over HTTP. To use a different proxy for `gcloud` only, set `proxy/type` (`http`, `http_no_tunnel`, `socks4` or `socks5`), `proxy/address` and `proxy/port`; these override the environment variables and ignore `no_proxy`. Behind a proxy, install from a versioned archive, because the interactive installers download parts during setup. Set the proxy's address, then its type and port the same way:

```console
$ gcloud config set proxy/address proxy.example.com
```

**Private certificate authorities.** A proxy that inspects TLS re-signs traffic with its own certificate authority (CA), which `gcloud` rejects until you trust it. Point the CLI at that CA's PEM file; [the TLS Certificates manual](/docs/tls_certificates/) explains private CAs:

```console
$ gcloud config set core/custom_ca_certs_file /etc/ssl/certs/corp-ca.pem
```

**Private endpoints.** Each command group's endpoint is a property under `api_endpoint_overrides/`, which is how you send traffic to a Private Service Connect endpoint inside your VPC. `gcloud topic endpoint-override` explains the rest:

```console
$ gcloud config set api_endpoint_overrides/storage https://storage-example.p.googleapis.com/
```

**Telemetry.** The CLI sends anonymous usage statistics only if you opted in at install. `gcloud config set disable_usage_reporting true` turns them off, and `survey/disable_prompts` stops survey prompts.

**Government and sovereign clouds.** Google runs no separate government partition. Assured Workloads folders, including the FedRAMP and Impact Level packages, live in the ordinary cloud and use the same CLI; the controls apply to the folder, not the tool. Google Cloud Dedicated, the partner-operated sovereign offering, is a separate **universe** with its own API domain in place of `googleapis.com`. Set `core/universe_domain` to the domain the operator gives you (or pass `--universe-domain` to `install.sh` for the whole installation) and sign in with the workforce login configuration they provide. [The Google Cloud manual](/docs/gcp/#government-and-sovereign-clouds) describes the offerings.

## Failure Modes and Fixes

Read the line that starts with `ERROR: (gcloud.<command>)`: the part in parentheses names the command that failed, and the rest usually says which check refused it. [The Google Cloud manual](/docs/gcp/#failure-modes-and-fixes) covers service-side errors such as quota, IAM and networking.

### The Required Property Is Not Set

The message is `The required property [project] is not currently set.` (or `[zone]` or `[region]`). The active configuration has no value and no flag supplied one, often because a new configuration was activated empty or a script runs as another user. Run `gcloud config list`, then pass `--project` in the script or set the property in the right configuration.

### You Do Not Have an Active Account Selected

The message is `You do not currently have an active account selected.` A new configuration does not copy the account from the old one, and a fresh `CLOUDSDK_CONFIG` directory has no accounts at all. Run `gcloud auth list`, then `gcloud config set account <email>`, or sign in. If the message is `Your current active account [<email>] does not have any valid credentials`, the stored credential was revoked or deleted; run `gcloud auth login` again.

### Reauthentication Failed in a Script

The message ends in `Reauthentication failed. cannot prompt during non-interactive execution.` Your organization's session length expired the user sign-in, and the script cannot open a browser. Run `gcloud auth login` interactively. For anything unattended, stop using a person's credential: use the attached service account on Google Cloud, or Workload Identity Federation elsewhere.

### `gcloud` Works but Terraform or Your Code Fails

The library reports `Your default credentials were not found.` or an `invalid_grant` error. ADC is missing or expired, and `gcloud auth login` does not fix it, because it writes a different credential. Test ADC:

```console
$ gcloud auth application-default print-access-token
```

Renew it with `gcloud auth application-default login`. If `GOOGLE_APPLICATION_CREDENTIALS` is set, libraries read that file first and ignore your ADC file.

### Quota Project Warnings With User Credentials

`gcloud` warns `Your active project does not match the quota project in your local Application Default Credentials file.`, or a client-based API refuses user credentials or reports an API disabled in a project you did not expect. Set the quota project with `gcloud config set billing/quota_project <project-id>` for `gcloud` and `gcloud auth application-default set-quota-project <project-id>` for ADC. The API must be enabled there, and you need `serviceusage.services.use` on it.

### Impersonation Is Denied

The error includes `Permission 'iam.serviceAccounts.getAccessToken' denied on resource (or it may not exist).` In order of likelihood: you lack the Token Creator role on that specific service account (Service Account User is a different role), the email is misspelled, or the Service Account Credentials API is off. Read who holds roles on the account:

```console
$ gcloud iam service-accounts get-iam-policy deployer@example-project.iam.gserviceaccount.com
```

### An API Is Not Enabled

Interactively, `gcloud` asks `API [<service>] not enabled on project [<project>]. Would you like to enable and retry (this will take a few minutes)?`. With `--quiet` the answer is no, and the command fails with the API's "has not been used in project ... or it is disabled" error. Enable it on purpose with `gcloud services enable <service>`, wait a minute or two, and retry.

### Certificate Verification Fails Behind a Proxy

Commands fail with `[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed`. A TLS-inspecting proxy re-signs traffic; set `core/custom_ca_certs_file` to its CA. If the error is about the proxy connection, check that `https_proxy` starts with `http://`. Inspect the chain the CLI sees for one host:

```console
$ gcloud info --run-diagnostics --check-certs=compute.googleapis.com
```

### Docker Push Is Denied

`docker push` to `<location>-docker.pkg.dev` fails with a `denied:` message naming `artifactregistry.repositories.uploadArtifacts`. In order: Docker has no credential helper for that exact host (run `gcloud auth configure-docker` as the user who runs Docker), the repository does not exist (a push does not create it), the image path skips the repository segment, or the account lacks the Artifact Registry Writer role.

### `gcloud compute ssh` Through IAP Times Out

The command hangs, or fails with IAP error 4003 or 4033. Error 4033 means your account lacks the IAP-secured Tunnel User role or the VM is stopped; error 4003 means IAP reached the project but not port 22 on the VM, usually because no firewall rule allows `35.235.240.0/20` to the VM's network tag. Run the same command with `--troubleshoot`, and read the serial port output to see whether the VM finished booting. [The Google Cloud manual](/docs/gcp/#gcloud-compute-ssh-times-out-or-fails) walks through the fixes.

### A Command Changed the Wrong Project

No error appears; the work landed elsewhere. A `CLOUDSDK_CORE_PROJECT` or `CLOUDSDK_ACTIVE_CONFIG_NAME` variable, another terminal's `activate`, or a flags file overrode what you expected. Run `gcloud config list` and the `env | grep -o '^CLOUDSDK_[A-Z_]*'` check, clean up where the change landed, and adopt the habits in [Keep Accounts and Projects Apart](#keep-accounts-and-projects-apart).

## Quick Reference

| Task | Command |
| --- | --- |
| Version and components | `gcloud version` |
| Move to an exact version | `gcloud components update --version <version>` |
| Sign in the CLI | `gcloud auth login` |
| Sign in local code and Terraform | `gcloud auth application-default login` |
| Sign in from a credential file | `gcloud auth login --cred-file=<file>` |
| Impersonate for one command | `--impersonate-service-account=<email>` |
| Revoke stored accounts | `gcloud auth revoke --all` |
| New configuration | `gcloud config configurations create <name>` |
| Configuration for one shell | `export CLOUDSDK_ACTIVE_CONFIG_NAME=<name>` |
| Effective settings | `gcloud config list` |
| Quota project | `gcloud config set billing/quota_project <project-id>` |
| Search all help | `gcloud help -- <words>` |
| Output for `jq` or one bare value | `--format=json`, `--format="value(<field>)"` |
| No prompts | `--quiet` or `CLOUDSDK_CORE_DISABLE_PROMPTS=1` |
| Do not wait for an operation | `--async` |
| Show HTTP traffic | `--log-http` (bodies are not redacted) |
| Preview a sync | `gcloud storage rsync <dir> gs://<bucket>/<path> --recursive --dry-run` |
| GKE credentials | `gcloud container clusters get-credentials <cluster> --location=<location>` |
| Docker helper | `gcloud auth configure-docker <location>-docker.pkg.dev` |
| SSH through IAP | `gcloud compute ssh <vm> --zone=<zone> --tunnel-through-iap` |
| Run one command on a VM | `gcloud compute ssh <vm> --zone=<zone> --tunnel-through-iap --command="<command>"` |
| Copy a file to a VM | `gcloud compute scp <file> <vm>:~/ --zone=<zone> --tunnel-through-iap` |
| Read a VM's boot output | `gcloud compute instances get-serial-port-output <vm> --zone=<zone>` |
| Grant a project role | `gcloud projects add-iam-policy-binding <project-id> --member=<principal> --role=<role> --condition=None` |
| Read Cloud Run logs | `gcloud run services logs read <service> --region=<region>` |

| Variable | Effect |
| --- | --- |
| `CLOUDSDK_CONFIG` | A different configuration directory |
| `CLOUDSDK_ACTIVE_CONFIG_NAME` | The configuration for this shell |
| `CLOUDSDK_CORE_PROJECT` | Override the project |
| `CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE` | Use a credential file |
| `CLOUDSDK_AUTH_IMPERSONATE_SERVICE_ACCOUNT` | Impersonate for this shell |
| `CLOUDSDK_AUTH_ACCESS_TOKEN` | A raw token that wins over everything |
| `GOOGLE_APPLICATION_CREDENTIALS` | The file ADC reads first |

## Sources

- [Google Cloud SDK release notes](https://docs.cloud.google.com/sdk/docs/release-notes): release 596.0.0 of 2026-12-15 and the notices cited here.
- [Install the gcloud CLI](https://docs.cloud.google.com/sdk/docs/install-sdk) and [versioned archives](https://docs.cloud.google.com/sdk/docs/downloads-versioned-archives): packages, checksums and repositories.
- [Managing components](https://docs.cloud.google.com/sdk/docs/components): default and release-level components, rollback and package equivalents.
- [Authenticate for the gcloud CLI](https://docs.cloud.google.com/sdk/docs/authorizing): sign-in, credential priority and revocation.
- [How Application Default Credentials works](https://docs.cloud.google.com/docs/authentication/application-default-credentials) and [Troubleshoot your ADC setup](https://docs.cloud.google.com/docs/authentication/troubleshoot-adc): ADC order and errors.
- [Use service account impersonation](https://docs.cloud.google.com/docs/authentication/use-service-account-impersonation): required role, API and impersonated ADC.
- [Protecting developer credentials](https://docs.cloud.google.com/docs/security/bps-for-protecting-developer-credentials): what the CLI stores, token lifetimes and session length.
- [Workload Identity Federation with deployment pipelines](https://docs.cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines), [google-github-actions/auth](https://github.com/google-github-actions/auth) and [setup-gcloud](https://github.com/google-github-actions/setup-gcloud): CI federation.
- [Configurations](https://docs.cloud.google.com/sdk/docs/configurations), [properties](https://docs.cloud.google.com/sdk/docs/properties) and [Set the quota project](https://docs.cloud.google.com/docs/quotas/set-quota-project): precedence and quota projects.
- [gcloud CLI overview](https://docs.cloud.google.com/sdk/gcloud) and [Scripting gcloud CLI commands](https://docs.cloud.google.com/sdk/docs/scripting-gcloud): release levels and scripting rules.
- [gcloud topic filters](https://docs.cloud.google.com/sdk/gcloud/reference/topic/filters), [formats](https://docs.cloud.google.com/sdk/gcloud/reference/topic/formats) and [flags-file](https://docs.cloud.google.com/sdk/gcloud/reference/topic/flags-file): output and input syntax.
- [Proxy settings](https://docs.cloud.google.com/sdk/docs/proxy-settings) and [usage statistics](https://docs.cloud.google.com/sdk/docs/usage-statistics): proxy properties, custom CA and telemetry.
- [Transition from gsutil to gcloud storage](https://docs.cloud.google.com/storage/docs/gsutil-transition-to-gcloud): behavior differences and command mapping.
- [Artifact Registry Docker authentication](https://docs.cloud.google.com/artifact-registry/docs/docker/authentication), [GKE cluster access for kubectl](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/cluster-access-for-kubectl) and [IAP TCP forwarding](https://docs.cloud.google.com/iap/docs/using-tcp-forwarding): registry, cluster and SSH tasks.
- [Cloud SDK Docker images](https://github.com/GoogleCloudPlatform/cloud-sdk-docker): image tags and pinning.
- [gcloud compute instances create](https://docs.cloud.google.com/sdk/gcloud/reference/compute/instances/create), [gcloud compute scp](https://docs.cloud.google.com/sdk/gcloud/reference/compute/scp) and [gcloud compute connect-to-serial-port](https://docs.cloud.google.com/sdk/gcloud/reference/compute/connect-to-serial-port): flags for the VM tasks.
- [Interacting with the serial console](https://docs.cloud.google.com/compute/docs/troubleshooting/troubleshooting-using-serial-console): the `serial-port-enable` metadata and its risks.
- [gcloud run deploy](https://docs.cloud.google.com/sdk/gcloud/reference/run/deploy) and [gcloud projects add-iam-policy-binding](https://docs.cloud.google.com/sdk/gcloud/reference/projects/add-iam-policy-binding): Cloud Run and role grants, including `--condition=None`.

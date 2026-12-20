---
title: "AWS CLI Field Manual"
description: "Install and pin AWS CLI version 2, sign in without stored keys, keep accounts apart, shape output with --query and jq, script it safely, and read its errors."
sidebar:
  label: "AWS CLI"
  order: 135
---

Download the [AWS CLI PDF](/field-manuals/aws_cli.pdf) for offline use, the [EPUB](/field-manuals/epub/aws_cli.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#aws-cli-field-manual).

## About This Manual

This manual covers the AWS Command Line Interface (AWS CLI) version 2 as a tool: installing and pinning it, signing in as a person, a workload or a pipeline, keeping accounts apart, finding commands, shaping output for scripts, everyday jobs and its errors. It does not teach the AWS services; [the AWS manual](/docs/aws/) explains accounts, Regions, IAM and the service catalog. It leaves out the SDKs, AWS CloudShell and AWS Tools for PowerShell. You need a shell ([the Bash manual](/docs/bash/)) and, for the pipeline examples, `jq` ([the jq and yq manual](/docs/jq_yq/)). If a command is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked against docs.aws.amazon.com and the `aws/aws-cli` version 2 changelog on 2026-12-17, and written against **AWS CLI 2.44.2**, released 2026-12-16, the newest release on that date. Version 1 entered maintenance mode on 2026-07-15 and reaches end of support on 2027-07-15. The offline examples (help pages, `aws configure list`, and the error text for a missing profile, Region or credentials) were run against release 2.36.47 on macOS with an empty configuration.

## Purpose and Scope

The AWS CLI is one program, `aws`, that turns a command line into a signed HTTPS request to an AWS service API and prints the response.

Most commands are generated from AWS's JSON service models, one command per API operation: `aws ec2 describe-instances` is the EC2 `DescribeInstances` operation, and `--instance-ids` is its `InstanceIds` parameter. So the CLI covers nearly every API, and new operations arrive in new CLI releases, which ship several times a week. A few commands are hand-written on top of the APIs: `aws s3`, `aws logs tail`, `aws eks update-kubeconfig`, `aws ecr get-login-password`, `aws configure`, `aws sso` and `aws login`.

The rest of this manual uses these terms:

- A **profile** is a named group of settings in `~/.aws/config`: which account and role, which Region. You pick one per command or per shell.
- A **Region** is an AWS location such as `eu-west-1`. Most endpoints are regional, so the same command in another Region sees different resources.
- **Credentials** are an access key ID, a secret access key and, when temporary, a session token. Temporary credentials expire, usually within an hour; an IAM user's long-term keys never do.
- **STS** (AWS Security Token Service) hands out temporary credentials when you assume an IAM role.
- A **partition** is a group of Regions with its own accounts and endpoints: commercial AWS (`aws`), AWS GovCloud (US) (`aws-us-gov`), China (`aws-cn`). An account belongs to one partition.

### Request Path From Command to API Call

The figure follows `aws ec2 describe-instances --profile dev` from your keyboard to the EC2 endpoint and back.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/aws_cli-light.svg" alt="How one AWS CLI command becomes an API call. You type a command such as aws ec2 describe-instances. 1: the CLI parses it against the service model built into the CLI. 2: it resolves the profile and Region from flags, environment variables and the config file. 3: it finds credentials, taking the first source that answers; for a role, an IAM Identity Center profile or a console sign-in it first trades a token for temporary keys with AWS STS or the sign-in service. 4: it signs the request with Signature Version 4. 5: it sends the request over HTTPS to the regional service endpoint, here ec2.eu-west-1. 6: the JSON response comes back and is filtered by --query and formatted by --output. 7: the result goes to your terminal through the pager, or to a pipe." width="760" height="452" loading="lazy" />
  <img class="fig-d" src="/diagrams/aws_cli-dark.svg" alt="" aria-hidden="true" width="760" height="452" loading="lazy" />
  <figcaption>Settings and credentials (steps 2 and 3) decide which account you act in. Shaping the output happens on your machine, after AWS has already sent the response.</figcaption>
</figure>

The signature (Signature Version 4, or SigV4) is a hash of the request made with your secret key and the current time. AWS recomputes it and rejects the call if the key or your clock is wrong; the secret key never leaves your machine.

## Credential and Setting Resolution Order

Most surprises come from the CLI using a setting or credential you did not expect. It looks in several places and stops at the first that answers. The official order is:

| Order | Source | What sets it |
| --- | --- | --- |
| 1 | Command line options | `--profile`, `--region`, `--output` |
| 2 | Environment variables | `AWS_ACCESS_KEY_ID`, `AWS_PROFILE`, `AWS_REGION` and others |
| 3 | Assume role | `role_arn` in the selected profile |
| 4 | Assume role with web identity | `web_identity_token_file` in the profile, or `AWS_ROLE_ARN` with `AWS_WEB_IDENTITY_TOKEN_FILE` |
| 5 | IAM Identity Center | `sso_session` in the profile, after `aws sso login` |
| 6 | Credentials file | `~/.aws/credentials` |
| 7 | Custom process | `credential_process` in the profile |
| 8 | Config file | `~/.aws/config` |
| 9 | Container credentials | An Amazon ECS task role or Amazon EKS Pod Identity |
| 10 | EC2 instance profile | The role attached to the instance, read from the instance metadata service |

A profile made by `aws login` holds a `login_session` setting and resolves from the config file like the profile types above.

The Region follows the same idea: `--region`, then `AWS_REGION`, then the older `AWS_DEFAULT_REGION`, then `region` in the profile. On an EC2 instance with nothing set, the CLI reads the instance's own Region from instance metadata.

Three consequences catch people:

- **Exported keys beat `AWS_PROFILE`.** If `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` are set, the CLI uses them even when `AWS_PROFILE` names another profile. A `--profile` flag skips those variables. Old keys left in a shell are the usual way people act in the wrong account.
- **No profile means `[default]`.** If that profile can reach production, every forgotten flag reaches production.
- **On AWS compute, the machine's role is the fallback.** On an EC2 instance or in a container, a missing profile does not fail; it uses the instance or task role.

Show what the CLI resolved and where each value came from. The `TYPE` column names the source, `LOCATION` names the variable or file, and `--profile <name>` checks a named profile:

```console
$ aws configure list
```

In a shell with no configuration at all, every row is empty:

```text
NAME       : VALUE                    : TYPE             : LOCATION
profile    : <not set>                : None             : None
access_key : <not set>                : None             : None
secret_key : <not set>                : None             : None
region     : <not set>                : None             : None
```

Then confirm the account and identity with a call that needs no IAM permission:

```console
$ aws sts get-caller-identity
```

## Install and Pin the CLI

Install from AWS's own packages, which bundle their own Python. AWS maintains no package repository except the Linux `snap`, so distribution packages and Homebrew can lag behind.

### Linux

AWS recommends its install script (`https://awscli.amazonaws.com/v2/install.sh`), which verifies and installs for the current user. The manual method below lets you verify the package yourself and pin a version.

Download the package for x86_64 (use `awscli-exe-linux-aarch64.zip` on ARM):

```console
$ curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
```

Download its signature:

```console
$ curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip.sig" -o awscliv2.sig
```

Import the AWS CLI Team public key. Copy the key block from the installation page into `aws-cli.asc`, then check that its fingerprint is `FB5D B77F D5C1 18B8 0511 ADA8 A631 0ACC 4672 475C`:

```console
$ gpg --import aws-cli.asc
```

Verify the package. The output must include `Good signature from "AWS CLI Team <aws-cli@amazon.com>"`. A warning that the key is not certified with a trusted signature is expected, because your keyring has no chain of trust to the AWS key:

```console
$ gpg --verify awscliv2.sig awscliv2.zip
```

Unpack it:

```console
$ unzip -q awscliv2.zip
```

Install to `/usr/local/aws-cli` with a link in `/usr/local/bin`. Use `-i` and `-b` to choose other directories, and add `--update` to replace an earlier manual install:

```console
$ sudo ./aws/install
```

Confirm the version. The line starts with `aws-cli/2.`:

```console
$ aws --version
```

### macOS

The same script works on macOS 11 or later. For an all-users install, download the package:

```console
$ curl -fsSL "https://awscli.amazonaws.com/AWSCLIV2.pkg" -o AWSCLIV2.pkg
```

Install it to `/usr/local/aws-cli`, linked from `/usr/local/bin/aws`:

```console
$ sudo installer -pkg ./AWSCLIV2.pkg -target /
```

### Windows

The `AWSCLIV2.msi` package installs for all users and needs administrator rights; `AWSCLIV2-User.msi` installs for the current user only. For an unattended install, run the MSI silently from an elevated prompt:

```powershell
msiexec.exe /i https://awscli.amazonaws.com/AWSCLIV2.msi /qn
```

The PowerShell install script, `install.ps1`, carries an Authenticode signature. Download it and check that `Status` is `Valid` and that the signer is an Amazon organization before you run it:

```powershell
Get-AuthenticodeSignature .\install.ps1
```

### Pin a Version

Pinning keeps a pipeline from changing behavior the day AWS ships a release. Every installer has a versioned form: add a hyphen and the version to the file name. Download the Linux package for 2.44.2:

```console
$ curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64-2.44.2.zip" -o awscliv2.zip
```

The signature is `awscli-exe-linux-x86_64-2.44.2.zip.sig`; the macOS and Windows packages are `AWSCLIV2-2.44.2.pkg` and `AWSCLIV2-2.44.2.msi`. The official container images take the version as a tag:

```console
$ docker run --rm public.ecr.aws/aws-cli/aws-cli:2.44.2 --version
```

The same image is on Docker Hub as `amazon/aws-cli`. `latest` carries no compatibility promise.

### Upgrade

Since release 2.36.0, an install made by the script or an official installer updates itself to the newest release. It takes no version argument, so do not use it where you pin. Use `sudo` or an Administrator prompt for an all-users install:

```console
$ aws update
```

For a pinned install, repeat the verified download with the new version and run `sudo ./aws/install --bin-dir /usr/local/bin --install-dir /usr/local/aws-cli --update` with your existing directories. Read the changelog first: entries marked `feature` or `enhancement` can change defaults, as release 2.40.0 did for retries.

### Turn On Tab Completion

The installer ships a completer, `aws_completer`, beside `aws`. Find it:

```console
$ which aws_completer
```

For `zsh`, add these lines to the end of `~/.zshrc`, using the path that `which` printed. `bash` needs only the `complete` line in `~/.bashrc`:

```zsh
autoload bashcompinit && bashcompinit
autoload -Uz compinit && compinit
complete -C '/usr/local/bin/aws_completer' aws
```

Completion fills in services, operations, parameters and, for some parameters, resource names from your account.

### Install on a Disconnected Machine

The packages are self-contained, so an offline install is a file copy. Download the versioned package and its `.sig` on a connected machine, carry both and `aws-cli.asc` across, verify on the target, and install. Upgrades follow the same path, because `aws update` needs the internet. `help` and completion work offline; everything else needs a route to the AWS endpoints, directly, through a proxy or through VPC endpoints.

## Sign In

The right kind of credentials depends on who is calling: a person, a workload on AWS, or a pipeline. In each case the goal is temporary credentials that expire on their own, with no long-term key stored anywhere.

### People With IAM Identity Center

IAM Identity Center is AWS's single sign-on service. You sign in once in a browser, and the CLI gets temporary credentials for any account and role you are allowed. Create a profile with the wizard:

```console
$ aws configure sso
```

It asks for a session name, your start URL (`https://<portal>.awsapps.com/start`), the Identity Center Region and the scopes (accept the default), opens a browser, lists your accounts and roles, and asks for a Region, output format and profile name. In `~/.aws/config`, the `sso-session` section is the sign-in, shared by every profile that names it; each `profile` section picks one account and role:

```ini
[profile dev]
sso_session = example-sso
sso_account_id = 111122223333
sso_role_name = ReadOnly
region = eu-west-1
output = json

[sso-session example-sso]
sso_start_url = https://<portal>.awsapps.com/start
sso_region = us-east-1
sso_registration_scopes = sso:account:access
```

Sign in at the start of the day; one sign-in serves every profile on the session:

```console
$ aws sso login --profile dev
```

The sign-in lasts 8 hours by default (an administrator can set 15 minutes to 90 days), and the CLI renews role credentials within it. Since release 2.22.0 the CLI uses an authorization code flow, PKCE (Proof Key for Code Exchange), whose URL must open on the same machine. Over SSH, use the device flow, which prints a URL and code to open on any device:

```console
$ aws sso login --profile dev --use-device-code
```

`--no-browser` prints the URL instead of opening it.

### People Without IAM Identity Center

Release 2.32.0 added `aws login`, which reuses an AWS Management Console sign-in (an IAM user, a federated role or the root user) to get temporary credentials; AWS now lists it first among its recommended methods. The identity needs the `SignInLocalDevelopmentAccess` managed policy, and a session lasts at most 12 hours:

```console
$ aws login --profile console-dev
```

Without a browser, `--remote` prints a URL to open elsewhere and asks for the code it shows. The profile holds `login_session`, the ARN of the signed-in identity.

Long-term keys still work through `aws configure`, which writes them to `~/.aws/credentials` in plain text. Avoid them. If you must use one, `aws configure mfa-login` trades it and an MFA code for temporary credentials in a separate profile.

### Workloads Running on AWS

Code on AWS should use the role of what it runs on, with no profile and no key. The CLI finds these by itself, at the end of the [order above](#credential-and-setting-resolution-order):

- **EC2 instance:** the instance profile role, from the instance metadata service (IMDS) at `169.254.169.254`. `AWS_EC2_METADATA_DISABLED=true` stops the CLI asking.
- **ECS task:** the task role. ECS sets `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI` in the container.
- **EKS Pod Identity:** EKS sets `AWS_CONTAINER_CREDENTIALS_FULL_URI` and `AWS_CONTAINER_AUTHORIZATION_TOKEN_FILE` in the pod.
- **EKS IAM roles for service accounts:** EKS sets `AWS_ROLE_ARN` and `AWS_WEB_IDENTITY_TOKEN_FILE` for the web identity flow described next.

To assume another role from such a machine, use `credential_source` (`Ec2InstanceMetadata`, `EcsContainer` or `Environment`) in place of `source_profile`:

```ini
[profile deployer]
role_arn = arn:aws:iam::444455556666:role/Deployer
credential_source = Ec2InstanceMetadata
region = eu-west-1
```

### Pipelines Without Stored Keys

A CI system that issues OpenID Connect (OIDC) tokens needs no stored secret. The job receives a signed token naming its repository and branch, and STS swaps it for temporary credentials for a role whose trust policy accepts that token. [The AWS manual](/docs/aws/#let-a-ci-pipeline-deploy-without-stored-keys) sets up the role and trust policy, and [the Pipelines manual](/docs/pipelines/#actions-secrets-environments-and-oidc-cloud-logins) covers the GitHub Actions side.

On any CI system, the CLI needs only the token in a file and two variables. In this job script, `CI_OIDC_TOKEN` and `CI_JOB_ID` stand for the variables your CI system uses for the token and the job ID:

```bash
#!/usr/bin/env bash
set -euo pipefail
token_file=$(mktemp)
printf '%s' "$CI_OIDC_TOKEN" > "$token_file"
export AWS_ROLE_ARN=arn:aws:iam::111122223333:role/ci-deploy
export AWS_WEB_IDENTITY_TOKEN_FILE="$token_file"
export AWS_ROLE_SESSION_NAME="ci-$CI_JOB_ID"
export AWS_REGION=eu-west-1
export AWS_PAGER=""
aws sts get-caller-identity
```

The session name appears in CloudTrail, so each call can be traced to its run.

### Assume a Role From a Profile

To work in another account, or with more rights than your daily role, put the role in a profile. The CLI uses the source profile to call STS `AssumeRole`, caches the result and refreshes it:

```ini
[profile prod-admin]
role_arn = arn:aws:iam::444455556666:role/Admin
source_profile = dev
role_session_name = <your-name>
duration_seconds = 3600
mfa_serial = arn:aws:iam::111122223333:mfa/<your-name>
region = eu-west-1
```

`source_profile` can be an Identity Center profile. `duration_seconds` runs from 900 to the role's maximum (at most 43200) and defaults to 3600. `mfa_serial` makes the CLI ask for a one-time code; `external_id` serves roles that require one. Since release 2.42.0, `credential_cache = memory` keeps a role profile's credentials out of `~/.aws/cli/cache`.

### Get Credentials From Another Program

`credential_process` runs a program and reads credentials from its standard output, so a password manager or company tool can supply them. It must print JSON with `"Version": 1`, `AccessKeyId`, `SecretAccessKey` and, when temporary, `SessionToken` and `Expiration`. Use full paths; the setting expands neither `~` nor variables:

```ini
[profile vault-dev]
credential_process = /usr/local/bin/creds-helper --account dev
region = eu-west-1
```

The CLI does not cache the result, and the helper must not write secrets to standard error, which the CLI can log.

In reverse, `aws configure export-credentials` prints any profile's credentials, so an older tool that understands only `credential_process` or environment variables can use your Identity Center or `aws login` session. Print them as `export` lines:

```console
$ aws configure export-credentials --profile dev --format env
```

Other formats include `process`, `powershell`, `windows-cmd` and `fish`.

### Keep Long-Term Keys in the Keychain With aws-vault

When an account gives you only IAM user keys, **aws-vault** keeps them out of `~/.aws/credentials`. It is an open source helper, not part of the AWS CLI: it stores the keys in your operating system's keychain, and for each command it asks STS for temporary credentials and passes them to that one process as environment variables. The original project is no longer updated; the community fork at `github.com/ByteNess/aws-vault` carries new releases, and Homebrew installs that fork. The profile still lives in `~/.aws/config`, without keys.

Store a profile's keys in the keychain. It prompts for the access key ID and secret, so neither reaches your shell history:

```console
$ aws-vault add dev
```

List the profiles, which of them hold stored keys and which have a live session:

```console
$ aws-vault list
```

Run one command with temporary credentials for the profile:

```console
$ aws-vault exec dev -- aws sts get-caller-identity
```

By default `exec` trades the keys for a session token with STS `GetSessionToken`. Those session credentials cannot call IAM unless the session included MFA, so IAM calls fail with them. `--no-session` passes the stored keys instead, still only to that one process:

```console
$ aws-vault exec dev --no-session -- aws iam list-access-keys
```

Run any tool that reads the standard AWS variables, such as Terraform or Ansible, the same way:

```console
$ aws-vault exec dev -- terraform plan
```

Check which AWS variable names a process receives, without printing any value:

```console
$ aws-vault exec dev -- env | grep -o '^AWS_[A-Z_]*'
```

Replace the stored key with a new one; aws-vault creates the new key, saves it and deletes the old one:

```console
$ aws-vault rotate dev
```

Open the AWS console in a browser as the profile:

```console
$ aws-vault login dev
```

On macOS, aws-vault keeps its own keychain named `aws-vault`, which the `--keychain` flag or `AWS_VAULT_KEYCHAIN_NAME` changes. Prefer IAM Identity Center or `aws login` where you can; aws-vault makes long-term keys safer to hold, not short-lived.

### Credential File Locations on Disk

Every method leaves something in your home directory. Treat these paths as secrets and never commit them:

| Path | What it holds | Written by |
| --- | --- | --- |
| `~/.aws/config` | Profiles and settings; no secrets unless someone put keys here | `aws configure`, the wizards |
| `~/.aws/credentials` | Long-term keys, in plain text | `aws configure`, `aws configure mfa-login` |
| `~/.aws/sso/cache/` | The Identity Center access and refresh tokens | `aws sso login` |
| `~/.aws/login/cache/` | The console sign-in tokens | `aws login` |
| `~/.aws/cli/cache/` | Temporary role credentials | Role and web identity profiles |
| `~/.aws/cli/history/history.db` | Commands and their parameters, if `cli_history` is on | Every command |

`AWS_CONFIG_FILE`, `AWS_SHARED_CREDENTIALS_FILE` and `AWS_LOGIN_CACHE_DIRECTORY` move the first, second and fourth. AWS Credential Daemon, a local service that seals credentials instead of keeping plain files, is a developer preview.

### Sign Out and Revoke

Signing out deletes the cached tokens on your machine. Sign out of every Identity Center session:

```console
$ aws sso logout
```

Sign out of every `aws login` profile:

```console
$ aws logout --all
```

Neither revokes credentials already copied elsewhere; they stay valid until they expire. If a role's credentials leak, revoke the role's active sessions in the IAM console, which denies every token issued before that moment, and delete `~/.aws/cli/cache`. Deactivate a leaked long-term key at once, then delete it:

```console
$ aws iam update-access-key --user-name <user> --access-key-id <access-key-id> --status Inactive
```

## Keep Accounts Apart

Most teams work in several accounts. The CLI acts in whichever account the resolved credentials belong to, and nothing on screen says which. These habits keep development commands out of production.

- **Leave `[default]` without credentials,** so a command with no profile fails instead of acting somewhere.
- **Name profiles for account and power:** `dev`, `dev-admin`, `prod-readonly`, `prod-admin`. Use the read-only role all day.
- **Pass `--profile` in scripts and runbooks.** It is explicit, it shows in history, and it skips stray key variables.
- **Show `$AWS_PROFILE` in your shell prompt,** so the account is on screen before you press Enter.
- **Check the account before anything destructive.** A script can refuse to run anywhere else:

```bash
expected=111122223333
actual=$(aws sts get-caller-identity --query Account --output text)
if [ "$actual" != "$expected" ]; then
  echo "refusing to run: this is account $actual, expected $expected" >&2
  exit 1
fi
```

List every profile you have defined:

```console
$ aws configure list-profiles
```

## Find the Command You Need

The CLI has hundreds of services and thousands of operations, and its built-in help covers all of them offline. Every command has one shape:

```text
aws <service> <operation> [parameters] [global options]
```

The service is the API's short name (`ec2`, `iam`, `secretsmanager`) and the operation is the API operation in lower case with hyphens (`DescribeInstances` becomes `describe-instances`); parameters follow the same rule. Start from the API operation you need and translate the name.

List every service:

```console
$ aws help
```

List the operations of one service, including any `wait` subcommands:

```console
$ aws ec2 help
```

Read one operation: its parameters, which are required, examples and the output shape:

```console
$ aws ec2 describe-instances help
```

Since release 2.39.6, `--help` works the same. Since 2.31.0, `cli_help_output = browser` or `url` sends help to a browser or prints the online reference URL. The topic guides cover configuration variables, return codes and S3 transfer settings:

```console
$ aws help topics
```

Auto-prompt is an interactive mode that completes services, operations, parameters and some resource names as you type, with help on F3. Start it for one command:

```console
$ aws ec2 run-instances --cli-auto-prompt
```

`cli_auto_prompt = on-partial` in a profile starts it only when a command is incomplete or invalid. Never set `on` for a profile that scripts use.

Do not shorten parameter names. The CLI accepts an unambiguous prefix (`--change-set-n`), but a parameter added later can make it ambiguous and break the script.

## Shape the Output

Scripts need one value and people need a table. Four controls shape the result: the format, server-side filters, `--query` and paging.

### Choose a Format

`--output` (or the `output` setting, or `AWS_DEFAULT_OUTPUT`) chooses the format:

| Format | Use it for |
| --- | --- |
| `json` | The default; pipe it to `jq` or save it |
| `text` | Tab-separated values for `cut`, `read` and `xargs` |
| `table` | Reading at a terminal |
| `yaml` and `yaml-stream` | Reading nested data; `yaml-stream` starts printing before the last page arrives |
| `off` | Nothing on standard output; errors still reach standard error. Added in release 2.34.0 |

### Filter at AWS With `--filters`

A server-side filter is an API parameter: AWS returns only matching items, which saves time on large accounts. The name varies (`--filters` in EC2 and RDS, `--filter` in Cost Explorer, `--filter-expression` in DynamoDB). List running instances tagged `env=dev`:

```console
$ aws ec2 describe-instances --filters Name=tag:env,Values=dev Name=instance-state-name,Values=running
```

### Filter on Your Machine With `--query`

`--query` takes a JMESPath expression, a small query language for JSON, and applies it to the response on your machine. It can pick, rename, sort and count fields. Each expression below was checked against sample output.

Print one row per instance with three fields:

```console
$ aws ec2 describe-instances --query 'Reservations[].Instances[].[InstanceId,State.Name,InstanceType]' --output table
```

Give the fields names, and pull the `Name` tag out of the tag list:

```console
$ aws ec2 describe-instances --query "Reservations[].Instances[].{Id:InstanceId,Type:InstanceType,Name:Tags[?Key=='Name']|[0].Value}"
```

Keep only running instances and print their IDs:

```console
$ aws ec2 describe-instances --query "Reservations[].Instances[?State.Name=='running'][].InstanceId" --output text
```

Find the newest image you own, sorted by creation date:

```console
$ aws ec2 describe-images --owners self --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text
```

`[]` flattens a list, `[?...]` filters it, `{...}` builds an object, `|` pipes to the next expression, and `&` marks an expression a function such as `sort_by` applies to each item. Use `--filters` to cut the data at AWS and `--query` to pick fields.

With `--output text`, `--query` runs on each page separately, so `[0]` returns the first item of every page. Use `json` when the expression must see the whole result.

### Hand Off to `jq`

Use `jq` for logic JMESPath lacks, such as defaults for missing fields. Print a tab-separated line per instance, with `-` for a missing `Name` tag:

```console
$ aws ec2 describe-instances --output json | jq -r '.Reservations[].Instances[] | [.InstanceId, .State.Name, ((.Tags // []) | from_entries | .Name // "-")] | @tsv'
```

### Paging

List operations return results a page at a time, and the CLI follows every page by default, so one command can make many calls. `--page-size <n>` makes each call smaller without changing the output, which helps when calls time out. `--max-items <n>` prints at most n items plus a `NextToken` to pass to `--starting-token`; give `--page-size` the same number, or items can be skipped or repeated. `--no-paginate` makes one call.

### The Pager

Version 2 sends output to `less` (`more` on Windows), which can stop a script at `(END)`. Turn it off for one command with `--no-cli-pager`, or for good with `AWS_PAGER=""` or in the profile:

```ini
[default]
cli_pager =
```

## Script It Safely

In scripts, know how the CLI reports failure, how it waits and where it leaks secrets. Start in strict mode, as [the Bash manual](/docs/bash/#start-every-script-in-strict-mode) describes, and set `AWS_PAGER=""`.

### Exit Codes and Errors

Check the exit code, not the text:

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | `aws s3` only: one or more transfers failed |
| 2 | Parse failure; for `aws s3`, some files were skipped and the rest transferred |
| 130 | Interrupted with Ctrl+C |
| 252 | Invalid syntax, an unknown parameter or a bad parameter value |
| 253 | Bad environment or configuration, such as no credentials or no Region |
| 254 | The request reached AWS and the service returned an error |
| 255 | Any other failure, including a waiter that gave up |

Errors go to standard error. Since release 2.34.0, `--cli-error-format json` (or `cli_error_format`, or `AWS_CLI_ERROR_FORMAT`) prints the code and message as JSON so a script can branch on the code; `enhanced` is the default and `legacy` the old form:

```console
$ aws s3api head-object --bucket amzn-s3-demo-bucket --key missing.txt --cli-error-format json
```

### Wait for Long Operations

Create calls return long before the resource is ready. A waiter polls until it reaches the state you name. `instance-running` checks every 15 seconds and exits 255 after 40 checks:

```console
$ aws ec2 wait instance-running --instance-ids i-0123456789abcdef0
```

Each waiter's help gives its interval and limit; `cloudformation stack-create-complete` checks every 30 seconds up to 120 times. `aws cloudformation deploy` waits by itself.

### Build Complex Input From a File

Nested parameters are easier in a file. Any generated command prints a template of its inputs:

```console
$ aws ec2 run-instances --generate-cli-skeleton yaml-input > run.yaml
```

Fill in what you need, delete the rest, and run it. The file uses API names (`InstanceType`, not `--instance-type`):

```console
$ aws ec2 run-instances --cli-input-yaml file://run.yaml
```

`--cli-input-json` takes JSON; `aws s3` has no skeletons. Any single parameter can also read its value from a file with `file://` (text) or `fileb://` (raw bytes), which avoids quoting trouble.

### Quote for Your Shell

In `bash` and `zsh`, single-quote a `--query`, or double-quote it when it holds JMESPath string literals in single quotes. Single-quote inline JSON. PowerShell and `cmd.exe` differ; the AWS quoting page covers them, and `file://` avoids them.

### Preview Before You Change Things

EC2 operations accept `--dry-run`, which checks permissions and parameters without acting and reports as an error: `DryRunOperation` (`Request would have succeeded, but DryRun flag is set`) means the call would work, `UnauthorizedOperation` that it would be denied:

```console
$ aws ec2 terminate-instances --instance-ids i-0123456789abcdef0 --dry-run
```

`aws s3` transfers take `--dryrun` (one word) and print what they would do. `aws cloudformation deploy --no-execute-changeset` creates a change set and stops.

### Make Retries Safe

The CLI retries throttling and transient errors: the default `standard` mode makes up to 3 attempts in total, set by `max_attempts` and `retry_mode` or `AWS_MAX_ATTEMPTS` and `AWS_RETRY_MODE`. Connects and reads time out after 60 seconds (`--cli-connect-timeout`, `--cli-read-timeout`).

A retry must not create a second resource. `run-instances` takes `--client-token`, and a repeat with the same token returns the first result. Since release 2.33.0, `--no-overwrite` on `aws s3 cp`, `mv` and `sync` skips objects that already exist.

### Work on Many Resources at Once

One call that lists and one that acts on many beat a loop of single calls, which is slow and draws throttling. Stop every running development instance, 50 IDs per call:

```console
$ aws ec2 describe-instances --filters Name=tag:env,Values=dev Name=instance-state-name,Values=running --query 'Reservations[].Instances[].InstanceId' --output text | xargs -n 50 aws ec2 stop-instances --instance-ids
```

Run the left side alone first and read the list before you add the pipe.

### Keep Secrets Out of History and Logs

The CLI prints what AWS returns, and CI systems keep what you print.

- Pass secret values with `file://`, so they stay out of the command line, history and process list.
- Select only the field you need with `--query`, or use `--output off` when only the exit code matters.
- Leave `cli_history` off on shared machines; it records every command with its parameters.
- Never run `--debug` in CI; its log includes the session token and full response bodies.

### Shorten What You Repeat With Aliases

Aliases live in `~/.aws/cli/alias`, which starts with `[toplevel]`. An alias names another command, a `[command <service>]` section adds one under a service, and a value starting with `!` runs a shell command. This file adds `aws whoami` and `aws ec2 regions`:

```ini
[toplevel]
whoami = sts get-caller-identity

[command ec2]
regions = describe-regions --query Regions[].RegionName
```

Keep aliases out of shared scripts; the file is personal.

## Everyday Tasks by Job

These are the commands people run most, by job. [The AWS manual](/docs/aws/) explains each service.

### Current Identity Check

Print only the account number:

```console
$ aws sts get-caller-identity --query Account --output text
```

Print the full ARN, which names the role or user, for one profile without changing your shell:

```console
$ AWS_PROFILE=dev aws sts get-caller-identity --query Arn --output text
```

Test whether a profile still has a live session before a long script starts. A nonzero exit means sign in again:

```console
$ aws sts get-caller-identity --profile dev --query Account --output text
```

### Identity and Access Basics

IAM (Identity and Access Management) holds the users, roles and policies that decide what each identity may do. These read-only commands answer most "why can this identity do that" questions; [the AWS manual](/docs/aws/) explains the policy model.

List the IAM users in the account:

```console
$ aws iam list-users --query 'Users[].[UserName,CreateDate]' --output table
```

List a user's access keys with their status and age:

```console
$ aws iam list-access-keys --user-name <user> --query 'AccessKeyMetadata[].[AccessKeyId,Status,CreateDate]' --output table
```

List the managed policies attached to a role:

```console
$ aws iam list-attached-role-policies --role-name <role> --query 'AttachedPolicies[].PolicyArn' --output text
```

Show who may assume a role, from its trust policy:

```console
$ aws iam get-role --role-name <role> --query Role.AssumeRolePolicyDocument
```

Ask IAM whether an identity's policies allow an action on a resource, without trying it. The result is `allowed`, `explicitDeny` or `implicitDeny`:

```console
$ aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::111122223333:role/<role> --action-names s3:GetObject --resource-arns 'arn:aws:s3:::amzn-s3-demo-bucket/*' --query 'EvaluationResults[].[EvalActionName,EvalDecision]' --output text
```

To rotate a long-term key by hand, create the new key first. The secret appears only in this response, so send it straight to where it belongs:

```console
$ aws iam create-access-key --user-name <user>
```

After every system uses the new key, deactivate the old one as in [Sign Out and Revoke](#sign-out-and-revoke). This makes the old key unusable for good. Delete it:

```console
$ aws iam delete-access-key --user-name <user> --access-key-id <old-access-key-id>
```

### Compute

Open a shell on an instance through Systems Manager, with no SSH key or open port. It needs the Session Manager plugin locally; [the AWS manual](/docs/aws/#compute) lists the instance side:

```console
$ aws ssm start-session --target i-0123456789abcdef0
```

Find an instance from its public IP address, for example when a log or alert gives you only the address:

```console
$ aws ec2 describe-instances --region eu-west-1 --filters Name=ip-address,Values=203.0.113.10 --query 'Reservations[].Instances[].[InstanceId,State.Name,LaunchTime]' --output text
```

Use `Name=private-ip-address` for a private address. Start a stopped instance:

```console
$ aws ec2 start-instances --instance-ids i-0123456789abcdef0
```

Stop an instance. Anything on its instance store volumes is lost; EBS volumes keep their data:

```console
$ aws ec2 stop-instances --instance-ids i-0123456789abcdef0
```

Read the security group rules that apply to an instance's traffic:

```console
$ aws ec2 describe-security-groups --group-ids sg-0123456789abcdef0 --query 'SecurityGroups[].IpPermissions'
```

### See Why an Instance Will Not Boot

When an instance runs but never answers, its console output shows the boot messages, as a serial console on a physical server would. `--latest` asks for the most recent output, which Nitro-based instances support:

```console
$ aws ec2 get-console-output --instance-id i-0123456789abcdef0 --latest --output text
```

### Run Commands on Instances With Systems Manager

**Systems Manager Run Command** sends a command to the SSM Agent on one or many instances and keeps the output, with no SSH and no open port. The instance needs the agent, an instance role that allows Systems Manager, and a route to the Systems Manager endpoints. List the instances that the service sees, with `Online` meaning the agent is checking in:

```console
$ aws ssm describe-instance-information --query 'InstanceInformationList[].[InstanceId,PingStatus,PlatformName]' --output table
```

Send a shell command and keep the command ID it returns. `--comment` is stored with the command, so the history says why it ran:

```console
$ aws ssm send-command --instance-ids i-0123456789abcdef0 --document-name AWS-RunShellScript --parameters 'commands=["systemctl is-active nginx","uptime"]' --comment "check web service" --query Command.CommandId --output text
```

Read the output once the command finishes:

```console
$ aws ssm get-command-invocation --instance-id i-0123456789abcdef0 --command-id <command-id> --query StandardOutputContent --output text
```

The response holds at most 24,000 characters of output; for more, have `send-command` write to an S3 bucket with `--output-s3-bucket-name`. See what has been run on an instance and why:

```console
$ aws ssm list-commands --instance-id i-0123456789abcdef0 --query 'Commands[].[RequestedDateTime,Status,Comment]' --output text
```

To target a fleet, replace `--instance-ids` with `--targets Key=tag:env,Values=dev` and limit the blast with `--max-concurrency` and `--max-errors`.

### Forward a Port Through Session Manager

Session Manager can also carry a TCP port, so you reach a database or web console on a private instance without a bastion host. Forward local port 15432 to port 5432 on the instance; the session stays open until you press Ctrl+C:

```console
$ aws ssm start-session --target i-0123456789abcdef0 --document-name AWS-StartPortForwardingSession --parameters 'portNumber=["5432"],localPortNumber=["15432"]'
```

Reach a host behind the instance, such as a managed database endpoint, through the instance:

```console
$ aws ssm start-session --target i-0123456789abcdef0 --document-name AWS-StartPortForwardingSessionToRemoteHost --parameters 'host=["db.internal.example.com"],portNumber=["5432"],localPortNumber=["15432"]'
```

### Storage: `aws s3` Versus `aws s3api`

S3 has two command sets. `aws s3` is hand-written for moving files: it walks directories, uploads large files in parallel parts and compares source with destination. `aws s3api` maps the S3 API one to one, for policies, versioning, lifecycle, tags and conditional writes. Use `s3` to move data and `s3api` to configure buckets.

List the objects under a prefix with readable sizes:

```console
$ aws s3 ls s3://amzn-s3-demo-bucket/logs/ --recursive --human-readable --summarize
```

Create a bucket. Bucket names are global across all accounts, so pick one nobody else has:

```console
$ aws s3 mb s3://amzn-s3-demo-bucket --region eu-west-1
```

Upload one file. `cp` replaces an object of the same key without asking:

```console
$ aws s3 cp ./backup.tar.gz s3://amzn-s3-demo-bucket/backups/backup.tar.gz
```

Download one object to the current directory:

```console
$ aws s3 cp s3://amzn-s3-demo-bucket/backups/backup.tar.gz .
```

Upload a whole directory, keeping its layout:

```console
$ aws s3 cp ./logs s3://amzn-s3-demo-bucket/logs/ --recursive
```

Preview a recursive delete, which lists what would go:

```console
$ aws s3 rm s3://amzn-s3-demo-bucket/tmp/ --recursive --dryrun
```

This deletes every object under the prefix; in a bucket without versioning they cannot be recovered. Delete them:

```console
$ aws s3 rm s3://amzn-s3-demo-bucket/tmp/ --recursive
```

Preview a directory sync, which copies new and changed files only:

```console
$ aws s3 sync ./site s3://amzn-s3-demo-bucket/site --dryrun
```

This sync deletes every object under the prefix that is missing from `./site`. Read the `delete:` lines of a `--dryrun` first:

```console
$ aws s3 sync ./site s3://amzn-s3-demo-bucket/site --delete
```

`sync` compares size and modification time; `--exact-timestamps` and `--size-only` change that. Create a download link that expires in one hour (at most 604800 seconds, seven days):

```console
$ aws s3 presign s3://amzn-s3-demo-bucket/reports/report.csv --expires-in 3600
```

Turn on versioning, which only `s3api` can do:

```console
$ aws s3api put-bucket-versioning --bucket amzn-s3-demo-bucket --versioning-configuration Status=Enabled
```

[The Object Storage manual](/docs/object_storage/) covers S3 concepts across providers.

### Logs

Follow a CloudWatch Logs group from one hour ago, in short format:

```console
$ aws logs tail /aws/lambda/<function-name> --since 1h --follow --format short
```

Without `--since`, it starts ten minutes back; without `--follow`, it exits when done. `--filter-pattern` keeps matching events.

### Secrets and Parameters

Read a secret from Secrets Manager. Capture the value in a variable or pipe it on, rather than printing it into a log:

```console
$ aws secretsmanager get-secret-value --secret-id prod/db --query SecretString --output text
```

Read an encrypted Systems Manager parameter:

```console
$ aws ssm get-parameter --name /prod/db/password --with-decryption --query Parameter.Value --output text
```

Store a secret from a file, so the value never touches the command line:

```console
$ aws secretsmanager create-secret --name prod/db --secret-string file://db-secret.json
```

[The Secrets manual](/docs/secrets/) compares ways to deliver secrets to workloads.

### Kubernetes Credentials

Add an EKS cluster to your kubeconfig under a short context name instead of its ARN:

```console
$ aws eks update-kubeconfig --name <cluster-name> --region eu-west-1 --alias dev-cluster
```

The entry runs `aws eks get-token` whenever `kubectl` needs a token, so `kubectl` acts as whatever identity that resolves. With `--profile dev`, the entry sets `AWS_PROFILE=dev`. `--dry-run` prints instead of writing. [The Kubernetes manual](/docs/kubernetes/) covers `kubectl`.

### Container Registry

Log Docker in to Amazon ECR without the password passing through a variable. The token lasts 12 hours, and the Region must be the registry's:

```console
$ aws ecr get-login-password --region eu-west-1 | docker login --username AWS --password-stdin 111122223333.dkr.ecr.eu-west-1.amazonaws.com
```

### Cost

Show spending per service for the month so far. The end date is exclusive, so on 2026-12-17 use 2026-12-18. Each Cost Explorer request costs USD 0.01:

```console
$ aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2026-12-18 --granularity MONTHLY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE
```

## Call What the CLI Does Not Cover, and Debug It

Sometimes you need an operation the CLI lacks, or to see exactly what it sent.

### An Operation Your CLI Does Not Know

`Found invalid choice` for an operation that exists in the API reference means your CLI is older than it; upgrade. For a service model you received ahead of release, `aws configure add-model` installs it under `~/.aws/models` and its commands then work like built-in ones:

```console
$ aws configure add-model --service-model file://service-2.json --service-name example-preview
```

Your own APIs behind Amazon API Gateway with IAM authorization have no command at all. `curl` 7.75.0 and later signs requests with SigV4. Load your profile's temporary credentials into the shell:

```console
$ eval "$(aws configure export-credentials --profile dev --format env)"
```

Send the signed request, naming the Region and service (`execute-api` for API Gateway) and passing the session token as a header. `curl` hides `--user` from the process list only after it starts, so on a shared machine others can still catch it:

```console
$ curl --aws-sigv4 "aws:amz:eu-west-1:execute-api" --user "$AWS_ACCESS_KEY_ID:$AWS_SECRET_ACCESS_KEY" -H "x-amz-security-token: $AWS_SESSION_TOKEN" https://<api-id>.execute-api.eu-west-1.amazonaws.com/prod/items
```

### See What the CLI Did

`--debug` logs to standard error where the CLI looked for credentials and which source answered, how it parsed your parameters, the endpoint, and every request and raw response. Save it:

```console
$ aws s3 ls --debug 2> debug.txt
```

The log contains secrets: the headers carry your access key ID and session token, and the bodies carry whatever the call returned. Delete it when done, and strip the token and returned values before sharing any of it. The credential line and the endpoint URL line tell you which identity and Region the call used.

## Networks, Endpoints and Partitions

The defaults assume direct internet access to commercial AWS. Proxies, private certificate authorities, VPC endpoints and other partitions each need a setting.

**Proxies.** The CLI honors `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`, with Basic authentication in the URL but not NTLM or Kerberos. On EC2, add `169.254.169.254` to `NO_PROXY`, or the CLI cannot read the instance role.

**Private certificate authorities.** A TLS-inspecting proxy presents certificates from a company CA. Give the CLI a PEM bundle that includes it with `ca_bundle`, `AWS_CA_BUNDLE` or `--ca-bundle`, never `--no-verify-ssl`, which turns verification off. [The TLS Certificates manual](/docs/tls_certificates/) covers bundles.

**Endpoints.** `--endpoint-url` sends one command elsewhere, such as a VPC endpoint's DNS name or a local emulator. `endpoint_url` does it for a profile, and a `services` section or a variable such as `AWS_ENDPOINT_URL_S3` for one service; the flag wins, and `AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=true` ignores the rest. `use_fips_endpoint = true` (`AWS_USE_FIPS_ENDPOINT`) selects FIPS 140 validated endpoints where they exist, and `use_dualstack_endpoint` selects IPv6-capable ones.

**Partitions.** The Region selects the partition: `us-gov-west-1` and `us-gov-east-1` for AWS GovCloud (US), `cn-north-1` and `cn-northwest-1` for China, `eusc-de-east-1` for the AWS European Sovereign Cloud (`aws-eusc`, endpoints under `amazonaws.eu`). Accounts, credentials and ARNs do not cross partitions, so give each its own profiles. [The AWS manual](/docs/aws/#government-and-sovereign-clouds) describes GovCloud.

**Telemetry.** The AWS CLI documentation describes no usage reporting and no setting to turn it off. Each request carries a `User-Agent` header with the CLI, Python and operating system versions, visible in `--debug` output; `sdk_ua_app_id` adds your own application name.

## Move From Version 1

Version 1 has been in maintenance mode since 2026-07-15, with critical fixes only and no new services, operations or Regions; support ends on 2027-07-15. Both versions install `aws`, so check which one runs:

```console
$ aws --version
```

Version 1 prints `aws-cli/1.`. The changes that most often break version 1 scripts:

| Version 1 behavior | Version 2 behavior | Fix |
| --- | --- | --- |
| Binary parameters took raw text | Binary parameters take base64 | Use `fileb://`, or `--cli-binary-format raw-in-base64-out` |
| Output went straight to the terminal | Output goes through a pager | `AWS_PAGER=""` |
| Timestamps as the service sent them | ISO 8601 | `cli_timestamp_format = wire` to keep the old form |
| `http://` and `https://` parameter values were fetched | URLs are passed as plain strings | Download the file and use `file://` |
| `aws ecr get-login` | Removed | `aws ecr get-login-password` with `--password-stdin` |
| Python package from `pip` | Self-contained installer | Remove the `pip` install to avoid two `aws` commands on the path |

Version 1.44.0 and later have an upgrade debug mode that flags commands that will behave differently, and AWS publishes a tool that lints Bash scripts and rewrites most findings. The migration guide lists all 16 breaking changes.

## Failure Modes and Fixes

Start with `aws sts get-caller-identity` (who you are) and `aws configure list` (where each setting came from). Most failures below come down to one of them differing from what you assumed.

### `Unable to locate credentials`

Exit code 253. Causes, most likely first: no profile is selected and `[default]` has no credentials; `AWS_PROFILE` was set in another shell; on EC2, the instance has no role or `AWS_EC2_METADATA_DISABLED` is set. Check which profile this shell uses:

```console
$ aws configure list
```

Pass `--profile`, export `AWS_PROFILE`, or attach a role to the instance.

### `The config profile (dev) could not be found`

The name in `--profile` or `AWS_PROFILE` is not in the config file being read. Compare with `aws configure list-profiles` and check `AWS_CONFIG_FILE`. In `~/.aws/config` named profiles need the prefix (`[profile dev]`); in `~/.aws/credentials` they do not (`[dev]`).

### `You must specify a region`

No Region came from a flag, a variable or the profile. Set it in the profile:

```console
$ aws configure set region eu-west-1 --profile dev
```

### The Identity Center Session Expired

The messages are `The SSO session associated with this profile has expired or is otherwise invalid` and `Token has expired and refresh failed`. The sign-in reached its session length. Sign in again:

```console
$ aws sso login --profile dev
```

On a remote machine, add `--use-device-code`.

### `ExpiredToken` From a Call

`An error occurred (ExpiredToken)` means expired temporary credentials. If `aws configure list` shows `env`, they are exported in your shell, and the CLI cannot refresh keys it did not fetch. Clear them:

```console
$ unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
```

For a role profile, the sessions may have been revoked; delete `~/.aws/cli/cache` and retry.

### Calls Fail With `SignatureDoesNotMatch` or `InvalidClientTokenId`

Causes, most likely first: the clock is off by minutes, often in a virtual machine after a suspend; the keys were mistyped or mangled, especially secrets containing `+` or `/`; the keys belong to another partition. Check the clock:

```console
$ date -u
```

### Calls Fail With `AccessDenied` or `UnauthorizedOperation`

Check the identity before the policy. If `aws sts get-caller-identity` shows the wrong account or role, fix the profile. `is not authorized to perform: sts:AssumeRole` means the target role's trust policy does not accept you. Otherwise a policy denies the action; [the AWS manual](/docs/aws/#access-denied-on-a-call-that-should-work) shows how to decode and simulate it.

### `TargetNotConnected` From `aws ssm start-session`

Session Manager cannot reach the instance's agent. Check `aws ssm describe-instance-information`: if the instance is missing or not `Online`, the agent is stopped, the instance role lacks Systems Manager permissions, or the instance has no route to the Systems Manager endpoints. If the message is `SessionManagerPlugin is not found`, install the Session Manager plugin on your machine.

### IAM Calls Fail Under aws-vault

A call such as `aws iam list-users` fails with `InvalidClientTokenId` while `aws sts get-caller-identity` works. aws-vault passed session credentials from `GetSessionToken` without MFA, which IAM refuses. Add `--no-session` to `aws-vault exec`, or configure `mfa_serial` for the profile.

### `CERTIFICATE_VERIFY_FAILED`

The message is `[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed`. A proxy is re-signing TLS with a company CA; set `AWS_CA_BUNDLE` to a PEM file containing it. `SSL validation failed ... No such file or directory` means the bundle path is wrong.

### A Script Stops at `(END)`

The pager is waiting for a key. Set `AWS_PAGER=""` in the script or job, or add `--no-cli-pager`.

### `Invalid base64`

`Invalid base64:` followed by your value, typically from `aws lambda invoke --payload '{...}'`. Version 2 reads binary parameters as base64; add `--cli-binary-format raw-in-base64-out`, or pass the payload with `fileb://`.

### `Found invalid choice`

Exit code 252. The name is mistyped (the message lists close matches under `Maybe you meant`), or your CLI is older than the operation; check the changelog and upgrade.

### `aws --version` Shows the Wrong Version

Two installs are on the path, often version 1 from `pip` beside version 2, or Homebrew beside an official install. List them:

```console
$ which -a aws
```

Remove all but one and open a new terminal.

## Quick Reference

| Task | Command |
| --- | --- |
| Show version | `aws --version` |
| Update an official install | `aws update` |
| Set up an Identity Center profile | `aws configure sso` |
| Sign in | `aws sso login --profile <profile>` or `aws login --profile <profile>` |
| Sign out | `aws sso logout`, `aws logout --all` |
| Who am I | `aws sts get-caller-identity` |
| Run a command on instances | `aws ssm send-command --instance-ids <id> --document-name AWS-RunShellScript --parameters 'commands=["<command>"]'` |
| Read its output | `aws ssm get-command-invocation --instance-id <id> --command-id <command-id> --query StandardOutputContent --output text` |
| Forward a port | `aws ssm start-session --target <id> --document-name AWS-StartPortForwardingSession --parameters 'portNumber=["<port>"],localPortNumber=["<local-port>"]'` |
| Copy a file to S3 | `aws s3 cp <file> s3://<bucket>/<key>` |
| Run a tool with keychain keys | `aws-vault exec <profile> -- <command>` |
| Where settings come from | `aws configure list --profile <profile>` |
| Credentials for another tool | `aws configure export-credentials --profile <profile> --format env` |
| Help for one operation | `aws <service> <operation> help` |
| Input template | `aws <service> <operation> --generate-cli-skeleton yaml-input` |
| Wait for a state | `aws <service> wait <condition>` |
| Preview | `--dry-run` (EC2), `--dryrun` (`aws s3`) |
| Debug log | `aws <command> --debug 2> debug.txt` |

| Setting | Variable | Option | Effect |
| --- | --- | --- | --- |
| `region` | `AWS_REGION` | `--region` | Region to call |
| (profile name) | `AWS_PROFILE` | `--profile` | Profile to use |
| `output` | `AWS_DEFAULT_OUTPUT` | `--output` | Output format |
| `cli_pager` | `AWS_PAGER` | `--no-cli-pager` | Pager; empty turns it off |
| `cli_error_format` | `AWS_CLI_ERROR_FORMAT` | `--cli-error-format` | Error format |
| `ca_bundle` | `AWS_CA_BUNDLE` | `--ca-bundle` | Extra trusted CAs |
| `endpoint_url` | `AWS_ENDPOINT_URL` | `--endpoint-url` | Another endpoint |
| `max_attempts` | `AWS_MAX_ATTEMPTS` | | Total attempts per call |

## Sources

- [AWS CLI version 2 changelog](https://github.com/aws/aws-cli/blob/v2/CHANGELOG.rst) and [tags](https://github.com/aws/aws-cli/tags): release 2.44.2 and its date, and the releases that added each feature named here.
- [CLI v1 maintenance mode announcement](https://aws.amazon.com/blogs/developer/cli-v1-maintenance-mode-announcement/): version 1 dates.
- [Installing or updating the AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) and [past releases](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-version.html): installers, signature checks, versioned names, `aws update`.
- [Authentication and access credentials](https://docs.aws.amazon.com/cli/latest/userguide/cli-chap-authentication.html): recommended methods and the precedence order.
- [IAM Identity Center authentication](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) and [console credentials](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html): `aws sso login`, `aws login`, caches and sign-out.
- [Using an IAM role](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-role.html) and [external processes](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sourcing-external.html): role profiles, web identity, `credential_process`.
- [Container credential provider](https://docs.aws.amazon.com/sdkref/latest/guide/feature-container-credentials.html): ECS and EKS Pod Identity variables.
- [Config file settings](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-files.html), [environment variables](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-envvars.html) and [command line options](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-options.html): every setting, variable and default named here.
- [Filtering](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-filter.html), [output formats](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-output-format.html), [pagination](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-pagination.html) and [error output](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-error-format.html).
- [Return codes](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-returncodes.html) and [retries](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-retries.html).
- [Skeletons](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-skeleton.html), [aliases](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-alias.html), [auto-prompt](https://docs.aws.amazon.com/cli/latest/userguide/cli-usage-parameters-prompting.html) and [completion](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-completion.html).
- [Proxies](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-proxy.html) and [endpoints](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-endpoints.html).
- [Troubleshooting](https://docs.aws.amazon.com/cli/latest/userguide/cli-chap-troubleshooting.html): `--debug` contents and common errors.
- [Migration guide](https://docs.aws.amazon.com/cli/latest/userguide/cliv2-migration.html) and [breaking changes](https://docs.aws.amazon.com/cli/latest/userguide/cliv2-migration-changes.html): version 1 to 2.
- [AWS CLI command reference](https://docs.aws.amazon.com/cli/latest/reference/): every command and flag, waiter intervals, `--dry-run` results, the ECR token lifetime.
- [Systems Manager Run Command](https://docs.aws.amazon.com/systems-manager/latest/userguide/run-command.html) and [Session Manager port forwarding](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-sessions-start.html): `send-command`, output limits and the port forwarding documents.
- [GetSessionToken](https://docs.aws.amazon.com/STS/latest/APIReference/API_GetSessionToken.html): why session credentials without MFA cannot call IAM.
- [aws-vault](https://github.com/ByteNess/aws-vault): the maintained fork and its commands.
- [Opening the AWS European Sovereign Cloud](https://aws.amazon.com/blogs/aws/opening-the-aws-european-sovereign-cloud/): the `aws-eusc` partition and its Region.
- [curl manual](https://curl.se/docs/manpage.html#--aws-sigv4): `--aws-sigv4`, added in 7.75.0.

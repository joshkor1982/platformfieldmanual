---
title: "CI/CD Pipelines Field Manual"
description: "How CI/CD pipelines work in any system, then GitHub Actions and Tekton in depth: triggers, jobs, runners, caching, secrets and OIDC, and debugging failed runs."
sidebar:
  label: "CI/CD Pipelines"
  order: 77
---

Download the [CI/CD Pipelines PDF](/field-manuals/pipelines.pdf) for offline use, the [EPUB](/field-manuals/epub/pipelines.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cicd-pipelines-field-manual).

## About This Manual

This manual explains CI/CD pipelines in terms that hold for every system, then covers two systems in depth: GitHub Actions, the CI/CD service built into GitHub, and Tekton, which runs pipelines as Kubernetes objects on your own cluster. To write your first workflow, start at [Actions: Write a First Workflow](#actions-write-a-first-workflow), and check it before you push with [Actions: Check Workflow Files Before You Push](#actions-check-workflow-files-before-you-push). If a run failed, go to [Actions: Debug a Failed Run](#actions-debug-a-failed-run) or [Tekton: Debug a Failed TaskRun](#tekton-debug-a-failed-taskrun), then to [Failure Modes and Fixes](#failure-modes-and-fixes), which lists failures by the symptom you see.

GitLab CI/CD uses the same concepts and has its own manual, [the GitLab manual](/docs/gitlab/). What tests belong in which stage is in [the Testing manual](/docs/testing/), code review is in [the Reviewing Pull Requests manual](/docs/pr_review/), and deploying from Git with a GitOps controller is in [the Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/). The Tekton sections assume a working cluster and `kubectl` ([the Kubernetes manual](/docs/kubernetes/)). The manual was checked against the official GitHub and Tekton documentation on 2026-12-12. It was written against GitHub Actions as documented on that date, with the action versions listed in [Actions: Use and Pin Common Actions](#actions-use-and-pin-common-actions) and **GitHub CLI (`gh`) 2.106.1**, released 2026-12-04. It covers **Tekton Pipelines v1.19.0**, released 2026-11-30, and the long-term support release **v1.18.0**, released 2026-10-29, both on the stable `tekton.dev/v1` API, with **`tkn` 0.47.1**, released 2026-12-04. [Deploy Self-Hosted Actions Runners](#deploy-self-hosted-actions-runners) pins the two Helm charts of actions-runner-controller at version **0.15.1**. In examples, `<owner>/<repo>` is a GitHub repository and `registry.example.com` is a container registry.

## Purpose and Scope

**Continuous integration** (CI) means every change pushed to a shared repository is built and tested automatically, so a broken change is caught within minutes of the push. **Continuous delivery** (CD) extends that: a change that passes is packaged and made ready to deploy. With **continuous deployment**, the change is also deployed without a human step. A **pipeline** is the automation that does this work: a defined set of jobs that runs when something happens in the repository.

Every CI/CD system uses the same few ideas, under different names:

| Idea | What It Means | GitHub Actions | GitLab CI/CD | Tekton |
| --- | --- | --- | --- | --- |
| Definition | The file that describes the automation, kept in Git | Workflow file in `.github/workflows/` | `.gitlab-ci.yml` | `Pipeline` and `Task` objects |
| Trigger | The event that starts a run | `on:` | `workflow:rules` and `rules` | Tekton Triggers, `tkn`, or a created `PipelineRun` |
| Job | A unit of work that runs on one machine | Job | Job | `Task`, run as a `TaskRun` pod |
| Step | One command or action inside a job | Step | A line in `script` | Step, one container each |
| Runner | The machine or pod that executes jobs | Runner | GitLab Runner | Pods on the cluster's nodes |
| Artifact | Files a job saves for later jobs or people | `upload-artifact` and `download-artifact` | `artifacts:` | Workspace on a volume, or results |
| Cache | Files reused between runs to save time, allowed to miss | `actions/cache` | `cache:` | A persistent volume you manage |
| Secret | A credential injected at run time, kept out of Git | `secrets` context | Masked and protected variables | Kubernetes Secret |

A concrete example: a developer pushes a branch. The trigger fires, a runner checks out the commit, a `build` job compiles the program and saves the binary as an artifact, and a `test` job downloads that binary and runs the test suite. If both pass on the default branch, a `release` job downloads the same tested binary, copies it unchanged into a container image, pushes the image to a registry and writes the image digest into a deployment manifest. A GitOps controller then applies that manifest to the cluster. The figure shows this path, numbered in order.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/pipelines-light.svg" alt="One push through a CI/CD pipeline. 1: a git push to the repository triggers a run. 2: the build job, on its own runner, compiles the program and uploads the binary to the artifact store. 3: the test job, on a separate runner, downloads that same binary and runs the tests. 4: if the tests pass on the default branch, the release job runs. 5: it builds a container image and pushes it to the registry, and 6: it writes the image digest into the deployment manifest in Git. 7: a GitOps controller in the cluster pulls the manifest from Git and 8: applies it, so the workloads run the new image. The pipeline never connects to the cluster." width="760" height="495" loading="lazy" />
  <img class="fig-d" src="/diagrams/pipelines-dark.svg" alt="" aria-hidden="true" width="760" height="495" loading="lazy" />
  <figcaption>The build and test jobs run on separate runners, so the binary passes between them through the artifact store, not the cache. The pipeline only writes to the registry and to Git; the GitOps controller in the cluster pulls the change.</figcaption>
</figure>

### Rules That Hold in Every System

These practices apply in every system. The sections that follow show how GitHub Actions and Tekton express them.

- **Artifacts carry results; caches only save time.** A cache can be empty on any run, so never pass a build output through one.
- **Build once, promote the same artifact.** Deploy to production the exact image or binary that passed tests, identified by its digest (the content hash of the image), rather than rebuilding it. When the image wraps a tested binary, as in the example above, copy that binary in unchanged instead of compiling again, and run a smoke test against the image digest before you promote it.
- **Give each job the least privilege it needs.** Start tokens read-only and grant write access per job.
- **Never run untrusted code with secrets.** Code from a fork or an outside contributor runs without credentials.
- **Pin third-party code.** The owner of an action, component or task can point a tag such as `v7` at different code later. Pin by commit SHA (the full hash of a Git commit) or image digest where it matters.
- **Set a timeout on every job,** so a job that hangs costs minutes instead of hours.
- **Fail fast.** Run the cheapest checks, and the ones most likely to fail, first; [the Testing manual](/docs/testing/) lays out the stages.

Where the code lives usually decides the system: GitHub Actions for repositories on GitHub, GitLab CI/CD for repositories on GitLab. Tekton fits when you want pipelines to run entirely on your own Kubernetes cluster as ordinary objects, for example on a disconnected network.

## Actions: Write a First Workflow

In GitHub Actions, a **workflow** is one YAML file under `.github/workflows/`. Every workflow has the parts below; the numbered notes explain each part.

```yaml
name: ci                        # <1>
on:
  push:
    branches: [main]            # <2>
permissions:
  contents: read                # <3>
jobs:
  build:                        # <4>
    runs-on: ubuntu-latest      # <5>
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7          # <6>
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci                        # <7>
      - run: npm test
        env:
          CI: "true"                       # <8>
```

- `<1>` Display name in the Actions tab.
- `<2>` Trigger events; see the next section.
- `<3>` Permissions of `GITHUB_TOKEN`, the short-lived token GitHub creates for every run so steps can call the GitHub API. This line sets the permissions for every job; start from read-only.
- `<4>` Job ID; jobs run in parallel unless `needs` says otherwise.
- `<5>` Runner label, which picks the machine; see [Actions: Choose Where Jobs Run](#actions-choose-where-jobs-run).
- `<6>` A reusable **action**, a packaged step published in a repository, pinned here to a major version tag.
- `<7>` A shell step; each `run` is its own shell invocation.
- `<8>` Per-step environment variables.

Save the file as `.github/workflows/ci.yml`, commit it and push it to `main`. A run appears in the repository's Actions tab within seconds. List the latest runs from the CLI to confirm:

```console
$ gh run list --workflow ci.yml --limit 3
```

## Actions: Choose What Starts a Workflow

The `on:` key lists the events that start a workflow. Four triggers cover most work: `push` (a branch received commits), `pull_request` (a pull request was opened or updated), `workflow_dispatch` (a person started the run by hand) and `schedule` (a time of day). A `push` run tests the pushed branch itself. A `pull_request` run tests a preview merge: the commit that would result from merging the pull request into its base branch.

```yaml
on:
  push:
    branches: [main]
    paths: ["src/**", ".github/workflows/ci.yml"]
  pull_request:
    branches: [main]
  workflow_dispatch:
    inputs:
      environment:
        description: Target environment
        type: choice
        options: [staging, production]
        required: true
  schedule:
    - cron: "17 4 * * 1-5"
```

The filters and limits that matter:

- When you set both `branches` and `paths`, both filters must match. In the example, a push to `main` that changes only `README.md` starts no run.
- `schedule` uses cron syntax: `17 4 * * 1-5` means 04:17, Monday to Friday. Scheduled runs use only the workflow file on the default branch. Times are in UTC unless you add a `timezone` key with an IANA time zone name such as `America/New_York`. The shortest interval is every 5 minutes.
- In a public repository, GitHub disables scheduled workflows after 60 days with no repository activity.
- `workflow_dispatch` adds a Run workflow button once the file is on the default branch. Its inputs reach steps as `${{ inputs.environment }}`. The `${{ ... }}` syntax is an **expression**: GitHub evaluates it and substitutes the value before the step runs. `inputs`, `github`, `secrets` and `matrix` are **contexts**, named sets of values that expressions can read.

Start a manual run from the CLI:

```console
$ gh workflow run ci.yml --field environment=staging
```

By default the run uses the workflow file on the default branch. Run the version of the workflow on another branch or tag, for example to test a workflow change before it merges. The file on that ref must still declare `workflow_dispatch`:

```console
$ gh workflow run ci.yml --ref <branch>
```

Pass all inputs as one JSON object on standard input, which avoids quoting trouble with many inputs:

```console
$ echo '{"environment":"staging"}' | gh workflow run ci.yml --json
```

`gh workflow run` prints no run ID. Find the run it started, newest first on that branch, and keep its ID for the commands in [Actions: Debug a Failed Run](#actions-debug-a-failed-run):

```console
$ gh run list --workflow ci.yml --branch <branch> --limit 1 --json databaseId --jq '.[0].databaseId'
```

Print the workflow file as GitHub sees it on a branch, to confirm which triggers and inputs that version declares:

```console
$ gh workflow view ci.yml --ref <branch> --yaml
```

Stop a workflow from starting at all, for example a schedule that misbehaves, without deleting the file:

```console
$ gh workflow disable ci.yml
```

Turn it back on:

```console
$ gh workflow enable ci.yml
```

## Actions: Check Workflow Files Before You Push

A broken workflow file costs a push and a wait to discover, and some mistakes only show when a rarely used trigger fires. actionlint is an open source static checker for GitHub Actions workflow files. It catches YAML and syntax errors, unknown keys, type errors in `${{ }}` expressions, wrong `needs` references, unknown runner labels and untrusted input used directly in `run` scripts, and it runs shellcheck (a shell script linter) on every `run:` block when shellcheck is installed. It reads files only and needs no network or GitHub account.

Check every workflow in the repository. Run it from anywhere inside the clone; it finds `.github/workflows/` itself, and prints nothing when all files pass:

```console
$ actionlint
```

Check one file:

```console
$ actionlint .github/workflows/ci.yml
```

Print one line per problem, which suits grep and editors:

```console
$ actionlint -oneline
```

Run actionlint in CI too, so a pull request that breaks a workflow fails before it merges. Workflow changes that run under `pull_request_target` or `workflow_run` do not run from the pull request at all, so a local check is the only test they get before merge ([the Reviewing Pull Requests manual](/docs/pr_review/#check-changes-to-ci-workflows) explains why).

### Reproduce a Code Scanning Result Locally

CodeQL is GitHub's code analysis engine; a code scanning workflow runs it on every pull request and reports each finding as an alert. When a pull request fails code scanning, or you want to know whether a fix clears an alert before you push, run the same analysis on your machine with the CodeQL CLI, a separate download from GitHub. CodeQL first builds a database from the source, then runs a query suite against it. Interpreted languages such as Python, JavaScript and GitHub Actions workflows need no build, so `--build-mode=none` works for them.

Create a database for the Python code in the current checkout:

```console
$ codeql database create <db-dir> --language=python --build-mode=none --source-root=.
```

If the repository has a code scanning configuration file that excludes paths or adds queries, pass it so the local run matches CI:

```console
$ codeql database create <db-dir> --language=python --build-mode=none --source-root=. --codescanning-config=.github/codeql/codeql-config.yml
```

Run the security-and-quality suite, which is a superset of the default suite that code scanning uses, and write the results as SARIF, the standard JSON format for analysis results. `--download` fetches the query pack the first time:

```console
$ codeql database analyze <db-dir> codeql/python-queries:codeql-suites/python-security-and-quality.qls --download --format=sarif-latest --output=<file>.sarif
```

Print one line per finding: rule, file and line:

```console
$ jq -r '.runs[].results[] | [.ruleId, .locations[0].physicalLocation.artifactLocation.uri, .locations[0].physicalLocation.region.startLine] | @tsv' <file>.sarif
```

For workflow files, use `--language=actions` and the `codeql/actions-queries:codeql-suites/actions-security-and-quality.qls` suite. [The Open Source Repos manual](/docs/open_source_repos/#turn-on-and-triage-code-scanning) shows how to read and dismiss the alerts on GitHub.

## Actions: Order, Gate and Fan Out Jobs

A workflow with more than one job needs to say which job waits for which, when a job runs at all, and how one job becomes several. The example below tests on two operating systems and two Node.js versions, which the matrix turns into four jobs (2 x 2). The `deploy` job then runs only after all four pass, and only on `main`.

```yaml
jobs:
  test:
    runs-on: ${{ matrix.os }}
    timeout-minutes: 15
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest]
        node: [24, 26]
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: ${{ matrix.node }}
      - run: npm ci
      - run: npm test
  deploy:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - run: ./deploy.sh
      - run: ./notify.sh
        if: always()
        continue-on-error: true
```

Each job starts on a fresh runner with an empty workspace, so a checkout in the `test` job does nothing for `deploy`. The `deploy` job checks out the repository again to get `deploy.sh` and `notify.sh`, two scripts that live in your repository. When a deploy job ships build output, it also fetches that output with `actions/download-artifact`, as [Actions: Cache Dependencies, Pass Artifacts and Attest Builds](#actions-cache-dependencies-pass-artifacts-and-attest-builds) shows, rather than building it again.

The keys that cause the most surprises:

| Key | Behavior |
| --- | --- |
| `needs` | Job-level dependency; the job is skipped if a needed job fails. |
| `if` | Expression gate on a job or step; `always()` runs even after failures, `failure()` only after one. |
| `matrix` | Cross-product fan-out, at most 256 jobs per workflow run; `exclude` and `include` remove or add combinations. |
| `fail-fast` | Defaults to true: one failing matrix job cancels the rest. |
| `timeout-minutes` | Defaults to 360; set it low so a hung job fails quickly. |
| `continue-on-error` | The step or job can fail without failing the run. |

## Actions: Choose Where Jobs Run

A **runner** is the machine that executes a job. `runs-on` picks either a GitHub-hosted label or the labels of your own self-hosted runners. Common hosted labels are `ubuntu-latest` (currently Ubuntu 24.04), `ubuntu-26.04`, `ubuntu-24.04-arm`, `macos-latest` (currently macOS 26 on Apple silicon) and `windows-latest` (currently Windows Server 2025). A `-latest` label moves to a newer image over time, so pin a versioned label when a build depends on the operating system version.

A **self-hosted runner** is a machine you register with GitHub yourself, for example to reach a private network or to use special hardware. Target a self-hosted runner by its label set:

```yaml
runs-on: [self-hosted, linux, arm64]
```

Do not attach self-hosted runners to public repositories. Anyone can open a pull request, and the workflow would run their code on your machine.

Wherever the job runs, you can run the whole job inside a container image of your choice, so every run gets the same tools:

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    container:
      image: registry.example.com/build-tools:1.4
    steps:
      - uses: actions/checkout@v7
      - run: make
```

List the repository's self-hosted runners, with their labels and whether each is `online`, from the CLI:

```console
$ gh api repos/<owner>/<repo>/actions/runners
```

See which runner took a job, the labels the job asked for, and its state. The job ID comes from the jobs list in [Actions: Debug a Failed Run](#actions-debug-a-failed-run):

```console
$ gh api repos/<owner>/<repo>/actions/jobs/<job-id> --jq '{runner_name, labels, status, conclusion}'
```

## Deploy Self-Hosted Actions Runners

GitHub Actions itself is a hosted service with nothing to deploy. What you deploy is the fleet of self-hosted runners. The **actions-runner-controller** project (ARC) runs that fleet as Kubernetes pods that start when jobs are queued and stop when the jobs finish. ARC has two parts: a **controller**, which creates and removes the runner pods, and one or more **runner scale sets**, each a named group of runners with its own minimum and maximum size. ARC runs only on Kubernetes, and Helm is the only install path GitHub documents for it. To run a fixed number of long-lived runners on one host without Kubernetes, register them as ordinary self-hosted runners, as described in [Actions: Choose Where Jobs Run](#actions-choose-where-jobs-run); ARC is not involved.

### Install ARC With Helm

Two charts split the controller from the runners it manages. Both are published as OCI artifacts (charts stored in a container registry in the Open Container Initiative format) rather than in a traditional chart repository: [`gha-runner-scale-set-controller`](https://github.com/actions/actions-runner-controller/pkgs/container/actions-runner-controller-charts%2Fgha-runner-scale-set-controller) and [`gha-runner-scale-set`](https://github.com/actions/actions-runner-controller/pkgs/container/actions-runner-controller-charts%2Fgha-runner-scale-set), both at version 0.15.1 as of the check date. [The Helm manual](/docs/helm/) covers Helm itself.

Install the controller first, in its own namespace:

```console
$ helm install arc --namespace arc-systems --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller --version 0.15.1
```

Confirm the controller pod is running:

```console
$ kubectl get pods -n arc-systems
```

The runner scale set registers itself with GitHub using a token. A personal access token (classic) needs the `repo` scope for repository runners or the `admin:org` scope for organization runners; a GitHub App also works. Store the token in a Kubernetes Secret, and keep it off every command line: a value passed with `--set` or `--from-literal` lands in shell history and in the process list. The Secret must exist in the namespace where you install the scale set, so create that namespace first:

```console
$ kubectl create namespace arc-runners
```

Write the token to a file that only you can read. The command waits for input without echoing it: paste the token and press Enter. `read` and `printf` are shell builtins, so the token never appears in a process argument list or in your shell history:

```console
$ (umask 077; IFS= read -rs token; printf '%s' "$token" > github_token)
```

Create the Secret from that file. The key name must be `github_token`:

```console
$ kubectl create secret generic arc-runner-token -n arc-runners --from-file=github_token=github_token
```

Delete the plaintext copy once the Secret exists:

```console
$ rm github_token
```

Save the settings a lab changes in `values.yaml`. `githubConfigUrl` is a repository URL for repository runners, or an organization URL (`https://github.com/<org>`) for organization runners. `controllerServiceAccount` points at the controller you installed. The chart derives that name from the controller's release name (`<release>-gha-rs-controller`) and cannot discover it reliably at template time, so set it:

```yaml
# values.yaml
githubConfigUrl: https://github.com/<owner>/<repo>
githubConfigSecret: arc-runner-token
minRunners: 0
maxRunners: 5
controllerServiceAccount:
  namespace: arc-systems
  name: arc-gha-rs-controller
```

Install the runner scale set into its own namespace, separate from the controller as GitHub's documentation recommends:

```console
$ helm install arc-runner-set --namespace arc-runners --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set --version 0.15.1 -f values.yaml
```

The controller starts a **listener** pod for the new scale set in the controller's namespace. The listener keeps a connection open to GitHub and tells the controller when jobs are queued for this scale set. Confirm it shows `Running` next to the controller pod:

```console
$ kubectl get pods -n arc-systems
```

With `minRunners: 0`, the `arc-runners` namespace stays empty until a job is queued. A workflow targets these runners with the scale set's installation name, which is the Helm release name:

```yaml
runs-on: arc-runner-set
```

Push a workflow with that `runs-on` value, then watch a runner pod appear and finish:

```console
$ kubectl get pods -n arc-runners --watch
```

These installs are a lab starting point. Before production, move the GitHub token into a secret store your cluster already trusts (see [the Secrets manual](/docs/secrets/)), and scope the token or GitHub App to the smallest set of repositories the runner group needs. Set `minRunners` above zero only where the wait for a new runner pod is too long for your jobs.

## Actions: Use and Pin Common Actions

Most workflows are built from a small set of actions that GitHub publishes in its `actions` organization. The versions below were current on 2026-12-09:

| Action | Latest Release | Use |
| --- | --- | --- |
| `actions/checkout@v7` | v7.0.1 | Clone the repository; `fetch-depth: 0` for full history. |
| `actions/setup-node@v7` | v7.2.0 | Install a toolchain; `cache: npm` caches the package store. setup-python and setup-go follow the same pattern. |
| `actions/cache@v6` | v6.1.0 | Keyed cache for anything else. |
| `actions/upload-artifact@v7` | v7.0.2 | Save files from a job. |
| `actions/download-artifact@v8` | v8.0.2 | Fetch them in a later job; a hash mismatch fails the step. |
| `actions/attest@v4` | v4.2.2 | Signed build provenance for a built file or image. |

`actions/attest-build-provenance@v4` still works and is now a wrapper around `actions/attest`. Use `actions/attest` in new workflows.

Whoever controls an action's repository can move a tag such as `v7` to different code. On anything security-sensitive, pin the full 40-character commit SHA and keep the version in a comment so updates stay readable:

```yaml
- uses: actions/checkout@<40-character-commit-sha> # v7.0.1
```

An organization or repository can enforce this with the policy **Require actions to be pinned to a full-length commit SHA**. GitHub also supports a workflow dependency lockfile, `.github/workflows/actions.lock`, generated by the `gh actions-lock` CLI extension. The lockfile records the exact commit of every action, including the actions those actions use, and satisfies the same policy.

## Actions: Cache Dependencies, Pass Artifacts and Attest Builds

Three of the common actions move files. A cache saves downloaded dependencies between runs to save time, an artifact passes build output from one job to the next, and an attestation records how a file was built. The first rule in [Rules That Hold in Every System](#rules-that-hold-in-every-system) applies here: a cache can miss, an artifact cannot.

Cache a directory, with a key derived from the lockfile so the cache changes only when dependencies change:

```yaml
- uses: actions/cache@v6
  with:
    path: ~/.cargo/registry
    key: cargo-${{ runner.os }}-${{ hashFiles('**/Cargo.lock') }}
    restore-keys: cargo-${{ runner.os }}-
```

When no entry matches `key` exactly, `restore-keys` restores the newest entry whose key starts with that prefix.

Pass a build to a later job, which fetches it with `actions/download-artifact` and the same `name`:

```yaml
- uses: actions/upload-artifact@v7
  with:
    name: dist
    path: dist/
    retention-days: 7
```

**Build provenance** is a signed record of which repository, commit and workflow produced a file, so anyone who downloads the file can check where it came from. Attest provenance for a release binary. The job needs the `id-token: write`, `attestations: write` and `artifact-metadata: write` permissions:

```yaml
- uses: actions/attest@v4
  with:
    subject-path: dist/app
```

[The Cosign manual](/docs/cosign/) explains signing and verifying artifacts outside GitHub.

### Inspect and Clear Caches

A cache that holds bad content, such as a corrupted dependency download, keeps breaking builds until its key changes or it expires. The `gh cache` commands show what is stored and remove it.

List the repository's caches, most recently used first, with their keys and sizes:

```console
$ gh cache list --limit 50
```

List only the caches whose key starts with a prefix, such as every Cargo cache:

```console
$ gh cache list --key cargo-
```

Find what fills the cache allowance, largest first:

```console
$ gh cache list --sort size_in_bytes --order desc
```

:::caution
Deleting a cache makes the next run download and rebuild everything it held, so that run is slower.
:::

Delete one cache by its exact key:

```console
$ gh cache delete <key>
```

Delete every cache for one branch or pull request:

```console
$ gh cache delete --all --ref refs/heads/<branch>
```

### Download Artifacts From a Run

Artifacts outlive the runner that made them, until their retention period ends. Download every artifact of a run into the current directory, one subdirectory per artifact:

```console
$ gh run download <run-id>
```

Download only the artifacts whose names match a pattern, into a directory you choose:

```console
$ gh run download <run-id> --pattern '<glob>' --dir <dir>
```

## Actions: Secrets, Environments and OIDC Cloud Logins

Jobs that deploy or publish need credentials. Secrets reach steps only through the `secrets` context, and `GITHUB_TOKEN` gets only what `permissions` grants. GitHub replaces a secret's value with `***` in logs. [The Secrets manual](/docs/secrets/) covers where secrets should live in the first place.

```yaml
jobs:
  deploy:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v7
      - run: ./deploy.sh
        env:
          API_KEY: ${{ secrets.API_KEY }}
```

`id-token: write` lets the job request a short-lived **OIDC token** (OpenID Connect, a signed statement of who the job is) that a cloud provider exchanges for temporary credentials. With OIDC, no long-lived cloud keys need to live in secrets. Each major cloud publishes an official login action that does the exchange. The trust policy on the cloud side must match the token's `sub` (subject) claim, which looks like `repo:<owner>/<repo>:ref:refs/heads/main`. [The AWS manual](/docs/aws/), [the Google Cloud manual](/docs/gcp/) and [the Azure manual](/docs/azure/) cover the cloud side.

An **environment** (repository Settings, then Environments) groups its own secrets with protection rules such as required reviewers. A job that sets `environment: production` must pass whatever protection rules that environment has before it starts, then receives the environment's secrets. The name alone adds no approval step: if the environment does not exist yet, GitHub creates it with no protection rules. Configure required reviewers on the environment when you need an approval, and confirm they appear in its settings before you rely on them. Its OIDC `sub` claim changes to `repo:<owner>/<repo>:environment:production`, so the cloud trust policy must list that form.

Never put untrusted input, such as `${{ github.event.pull_request.title }}`, directly inside a `run` script. GitHub inserts the value into the script before the shell runs, so a crafted title becomes shell code. Pass it through an environment variable and use `"$TITLE"` in the script instead:

```yaml
- run: |
    printf 'Title: %s\n' "$TITLE"
  env:
    TITLE: ${{ github.event.pull_request.title }}
```

Set a repository secret from the CLI; it prompts for the value:

```console
$ gh secret set API_KEY
```

List the secrets that are already set (names only, never values):

```console
$ gh secret list
```

Set a secret from a file, such as a certificate or a multi-line key. Reading from standard input keeps the value out of your shell history and the process list:

```console
$ gh secret set <name> < <file>
```

Set a secret that only jobs in one environment receive:

```console
$ gh secret set <name> --env production
```

:::caution
A deleted secret is gone; GitHub cannot show you its value, and every workflow that reads it gets an empty string.
:::

Delete a secret:

```console
$ gh secret delete <name>
```

Variables hold settings that are not secret, such as a region or a feature flag. Workflows read them from the `vars` context, for example `${{ vars.REGION }}`, and GitHub shows their values. Set one:

```console
$ gh variable set <name> --body <value>
```

List variables with their values:

```console
$ gh variable list
```

### Approve a Deployment Waiting on an Environment

A job that targets an environment with required reviewers waits until one of them approves. The web interface shows a Review deployments button; from the CLI you need the environment's ID. List what a run is waiting for, with each environment's ID and name:

```console
$ gh api repos/<owner>/<repo>/actions/runs/<run-id>/pending_deployments --jq '.[] | [.environment.id, .environment.name] | @tsv'
```

Approve it. The comment is required and is recorded with the approval; use `-f state=rejected` to reject instead:

```console
$ gh api -X POST repos/<owner>/<repo>/actions/runs/<run-id>/pending_deployments -F 'environment_ids[]=<environment-id>' -f state=approved -f comment='<reason>'
```

## Actions: Share Jobs and Steps Across Repositories

When several repositories need the same pipeline logic, put it in one place instead of copying it. GitHub offers two mechanisms. A **reusable workflow** is a whole set of jobs that other workflows call; use it to standardize jobs across repositories. A **composite action** is a packaged list of steps; use it to remove duplicated steps inside jobs.

The caller references the reusable workflow by repository, path and version:

```yaml
jobs:
  release:
    uses: <owner>/workflows/.github/workflows/release.yml@v3
    with:
      environment: production
    secrets: inherit
```

The reusable workflow (`release.yml`) declares the `workflow_call` trigger and its inputs:

```yaml
on:
  workflow_call:
    inputs:
      environment:
        type: string
        required: true
```

A composite action lives in its own repository or directory. In this example the `<owner>/setup-build` repository holds two files at its root: `action.yml`, below, and the `install-tools.sh` script it runs. The calling repository holds only the workflow that uses the action.

```yaml
name: setup-build
description: Install the build tools every repository needs
runs:
  using: composite
  steps:
    - shell: bash
      env:
        ACTION_PATH: ${{ github.action_path }}
      run: |
        bash "$ACTION_PATH/install-tools.sh"
```

`name`, `description` and `runs` are required, and every `run` step in a composite action must declare `shell`. A `run` step starts in the caller's working directory, the calling repository's checkout, so `./install-tools.sh` would look for the script there. `github.action_path` is the directory where GitHub downloaded the action; passing it through an environment variable and quoting it finds the packaged script wherever the action lands. Use the action with `uses: <owner>/setup-build@v1`.

## Actions: Debug a Failed Run

When a run fails, work from the CLI: it gets you to the failing step's log faster than the web interface. Find the run first, then read only what failed.

List recent runs of one workflow. The ID column gives the `<run-id>` the next commands take:

```console
$ gh run list --workflow ci.yml --limit 10
```

List only failed runs:

```console
$ gh run list --workflow ci.yml --status failure --limit 10
```

List the runs for one commit, for example the head of a pull request:

```console
$ gh run list --commit <sha>
```

List the runs still going, across every workflow:

```console
$ gh run list --status in_progress
```

Print runs as tab-separated fields for a script or a quick scan: ID, workflow, event, status, conclusion and branch:

```console
$ gh run list --limit 20 --json databaseId,workflowName,event,status,conclusion,headBranch --jq '.[] | [.databaseId, .workflowName, .event, .status, .conclusion, .headBranch] | @tsv'
```

Show a run's jobs and failed steps:

```console
$ gh run view <run-id>
```

Show every step of every job, not only the failed ones:

```console
$ gh run view <run-id> --verbose
```

Print what the run tested: the event that started it, the branch and the exact commit:

```console
$ gh run view <run-id> --json event,headBranch,headSha
```

A long run has many jobs, and a full log is often thousands of lines. List the jobs with their IDs and results, so you can read one job at a time:

```console
$ gh api repos/<owner>/<repo>/actions/runs/<run-id>/jobs --jq '.jobs[] | [.id, .name, .conclusion] | @tsv'
```

Print the full log of one job:

```console
$ gh run view --job <job-id> --log
```

Print only the failed steps of one job:

```console
$ gh run view --job <job-id> --log-failed
```

A run that fails before any step runs, for example because the workflow file is invalid or an action is not allowed, has no step log. The reason is in the job's annotations. A job's ID is also its check run ID, so read them through the check runs API:

```console
$ gh api repos/<owner>/<repo>/check-runs/<job-id>/annotations --jq '.[] | [.annotation_level, .message] | @tsv'
```

Print only the logs of failed steps:

```console
$ gh run view <run-id> --log-failed
```

Watch a run until it finishes:

```console
$ gh run watch <run-id>
```

In a script, wait for the run and exit with a non-zero status if it fails, refreshing every 30 seconds instead of every 3 to spare your API budget:

```console
$ gh run watch <run-id> --exit-status --interval 30
```

Check a finished run by exit status alone, for example as the last step of a release script:

```console
$ gh run view <run-id> --exit-status
```

Download a run's artifacts for local inspection:

```console
$ gh run download <run-id> --name dist --dir ./out
```

Re-run only the failed jobs:

```console
$ gh run rerun <run-id> --failed
```

Re-run with debug logging turned on:

```console
$ gh run rerun <run-id> --debug
```

Re-run every job, including the ones that passed:

```console
$ gh run rerun <run-id>
```

Re-run one job, together with the jobs it needs:

```console
$ gh run rerun --job <job-id>
```

A re-run creates a new attempt of the same run. Read the log of an earlier attempt, for example to compare it with the latest:

```console
$ gh run view <run-id> --attempt 1 --log
```

Cancel a run, for example one started by a push you are about to replace:

```console
$ gh run cancel <run-id>
```

A cancel lets steps marked `if: always()` finish, so a run can stay in progress for a long time after you cancel it. Force the cancel when a run will not stop:

```console
$ gh run cancel <run-id> --force
```

:::caution
Deleting a run removes its logs and artifacts for good.
:::

Delete a run you no longer need, for example one that printed something it should not have:

```console
$ gh run delete <run-id>
```

To get step debug output on every run, set the repository variable or secret `ACTIONS_STEP_DEBUG` to `true`; if both exist, the secret takes precedence. `ACTIONS_RUNNER_DEBUG` does the same for the runner's own diagnostic logs.

Turn on step debug output for every run:

```console
$ gh variable set ACTIONS_STEP_DEBUG --body true
```

If the failure matches a symptom in [Failure Modes and Fixes](#failure-modes-and-fixes), go there for the cause and fix.

### Measure How Often a Workflow Fails

One red run is an incident; a workflow that fails one run in five is a flaky pipeline, and people learn to ignore it. Count the conclusions of the last 100 finished runs of a workflow on `main`:

```console
$ gh run list --workflow ci.yml --branch main --status completed --limit 100 --json conclusion --jq 'group_by(.conclusion) | map({(.[0].conclusion): length}) | add'
```

The output is a count per conclusion, for example `{"cancelled":3,"failure":12,"success":85}`. A failure rate that climbs with no code change points at the environment: runner images, rate limits, or an outside service.

## Deploy Tekton

Tekton is the second system this manual covers. Unlike GitHub Actions, you run it yourself: Tekton turns pipelines into Kubernetes objects, so it runs only on Kubernetes. It needs Kubernetes 1.28 or later. The official install is a set of plain release manifests that you apply with `kubectl`. The Tekton project maintains no Helm chart and plans none; the Tekton Operator, below, is its answer to managed installs. A third-party chart from the CD Foundation (`cdfoundation/tekton-helm-chart`) exists, but the Tekton project does not maintain it.

### Install Tekton From Release Manifests

Four releases a year are long-term support (LTS) releases, supported for a year. Other releases are supported for about a month, so pin an LTS release for anything long-lived.

Install the v1.18.0 LTS release:

```console
$ kubectl apply --filename https://infra.tekton.dev/tekton-releases/pipeline/previous/v1.18.0/release.yaml
```

Watch the components start. Installation is complete when every pod shows `1/1` ready:

```console
$ kubectl get pods --namespace tekton-pipelines --watch
```

This manifest install suits labs and single clusters. It has no storage to size and no replica counts to change beyond what `release.yaml` sets. Keep the exact `release.yaml` URL you applied with your cluster's other provisioning files, so a rebuild installs the same version.

To manage upgrades of several Tekton components as one unit (Pipelines, Triggers, Chains for signing, and the dashboard), install the **Tekton Operator** instead. It is also a plain-manifest install, pinned the same way. Install Operator v0.82.2:

```console
$ kubectl apply --filename https://infra.tekton.dev/tekton-releases/operator/previous/v0.82.2/release.yaml
```

Read the Operator's upgrade notes for each component you add before you rely on it.

The `tkn` CLI is a single binary from the `tektoncd/cli` releases page, also packaged in Homebrew as `tektoncd-cli`.

## Tekton: Define Tasks and Pipelines

With Tekton installed, you describe work as objects. A **Task** is an ordered list of **steps**, each a container, that run in one pod. A **Pipeline** connects tasks and passes data between them. Both are plain Kubernetes objects on `tekton.dev/v1`. Running one creates a **TaskRun** or **PipelineRun** object that records the result.

Save this Task as `build-task.yaml`. Tekton replaces each `$(...)` reference, such as `$(workspaces.source.path)`, with its value before the step runs:

```yaml
apiVersion: tekton.dev/v1
kind: Task
metadata:
  name: build
spec:
  workspaces:
    - name: source
  steps:
    - name: compile
      image: golang:1.27
      workingDir: $(workspaces.source.path)
      script: |
        go build -o app ./cmd/app
```

The step builds one program, the `main` package in `./cmd/app`, into a binary named `app`. Change that path to the directory of your repository's main package.

Save this Pipeline as `pipeline.yaml`. It clones a repository into a shared workspace, then runs the `build` Task on the same files:

```yaml
apiVersion: tekton.dev/v1
kind: Pipeline
metadata:
  name: ci
spec:
  params:
    - name: repo-url
      type: string
  workspaces:
    - name: shared
  tasks:
    - name: clone
      taskRef:
        name: git-clone
      params:
        - name: url
          value: $(params.repo-url)
      workspaces:
        - name: output
          workspace: shared
    - name: build
      runAfter: [clone]
      taskRef:
        name: build
      workspaces:
        - name: source
          workspace: shared
```

`runAfter` orders tasks that share no data dependency. A **result** is a small value a task writes for later tasks, and a result reference such as `$(tasks.clone.results.commit)` orders tasks without `runAfter`.

A `taskRef` by name needs that Task installed in the same namespace. `git-clone` comes from the Tekton catalog, a repository of shared tasks. Install version 0.9 of it into the current namespace:

```console
$ kubectl apply --filename https://raw.githubusercontent.com/tektoncd/catalog/main/task/git-clone/0.9/git-clone.yaml
```

Apply your own Task:

```console
$ kubectl apply --filename build-task.yaml
```

Apply the Pipeline:

```console
$ kubectl apply --filename pipeline.yaml
```

Instead of installing tasks ahead of time, a `taskRef` can fetch them at run time through a **resolver** (`hub`, `git`, `bundles` or `cluster`). The Tekton Hub is deprecated, and the hub resolver now reads from Artifact Hub by default.

## Tekton: Pass Data With Params and Workspaces

Before you start a run, you choose what goes into it. Tasks take two kinds of input. **Params** carry strings, arrays and objects into tasks, such as the repository URL. **Workspaces** carry files between tasks, such as the cloned source. A workspace is declared in the task, mapped in the pipeline, and bound to a real volume when the run starts.

The `--workspace` bindings you use most with `tkn`:

| Binding | Backing |
| --- | --- |
| `name=ws,claimName=<pvc>` | An existing PersistentVolumeClaim, shared across runs. |
| `name=ws,volumeClaimTemplateFile=workspace-template.yaml` | A fresh PersistentVolumeClaim per run, created from a template and cleaned up with the run. |
| `name=ws,emptyDir=""` | Scratch space inside one TaskRun only; the next task cannot see it. |
| `name=ws,secret=<name>` | A Secret, mounted read-only. |
| `name=ws,config=<name>` | A ConfigMap, mounted read-only. |

A **PersistentVolumeClaim** (PVC) is a Kubernetes request for storage; a StorageClass on the cluster provides the actual volume ([the Kubernetes manual](/docs/kubernetes/) covers both). A volume claim template gives every run a clean volume, which is the usual choice for CI. Save this as `workspace-template.yaml`:

```yaml
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
```

## Tekton: Start and Follow Runs With `tkn`

With the objects applied and the inputs chosen, `tkn` starts runs and reads their results without writing a PipelineRun file for every run.

List the pipelines in the namespace:

```console
$ tkn pipeline list
```

Start a pipeline, giving params and workspaces on the command line. This example uses an existing PVC named `ci-pvc`:

```console
$ tkn pipeline start ci --param repo-url=https://git.example.com/org/app.git --workspace name=shared,claimName=ci-pvc --showlog
```

Start it with a fresh volume from the template. `--use-param-defaults` takes the default of every param that has one without prompting; `repo-url` has no default, so pass it:

```console
$ tkn pipeline start ci --use-param-defaults --param repo-url=https://git.example.com/org/app.git --workspace name=shared,volumeClaimTemplateFile=workspace-template.yaml --showlog
```

Run it again with the values of the last run:

```console
$ tkn pipeline start ci --last
```

List recent pipeline runs:

```console
$ tkn pipelinerun list --limit 10
```

Stream the logs of the last run:

```console
$ tkn pipelinerun logs --last -f
```

Show logs for failed tasks and steps only:

```console
$ tkn pipelinerun logs <run> --log-failed
```

Describe a run: status, params, task order and failure messages:

```console
$ tkn pipelinerun describe <run>
```

Start a single task:

```console
$ tkn task start build --workspace name=source,claimName=ci-pvc --showlog
```

A **Tekton bundle** packages tasks and pipelines as an OCI image in a container registry, so clusters can pull versioned pipeline definitions the same way they pull images. Push a bundle:

```console
$ tkn bundle push registry.example.com/tekton/ci:1.0 -f pipeline.yaml -f build-task.yaml
```

List a bundle's contents:

```console
$ tkn bundle list registry.example.com/tekton/ci:1.0
```

## Tekton: Debug a Failed TaskRun

Every TaskRun is one pod, and every step is one container in it named `step-<name>`. Start with `tkn`, and go to the pod when `tkn` does not show enough.

List recent task runs to find the failure:

```console
$ tkn taskrun list --limit 10
```

Read the run's failure message first:

```console
$ tkn taskrun describe <taskrun>
```

Show only one step's log through `tkn`:

```console
$ tkn taskrun logs <taskrun> -s compile
```

Find the pods behind a pipeline run:

```console
$ kubectl get pods -l tekton.dev/pipelineRun=<run> -n <namespace>
```

Describe a pod that never started (image pulls, volumes, scheduling):

```console
$ kubectl describe pod <pod> -n <namespace>
```

Read one step's log straight from its container:

```console
$ kubectl logs <pod> -c step-compile -n <namespace>
```

## Failure Modes and Fixes

Each entry starts with the symptom you see, then gives the likely causes, the command that tells them apart, and the fix. GitHub Actions entries come first, then Tekton.

### Push Starts No Workflow Run

Symptom: you push and nothing appears in the Actions tab.

Confirm the workflow is registered, including disabled ones:

```console
$ gh workflow list --all
```

The usual causes, in order:

1. A `paths` or `branches` filter excludes your change (both must match).
2. A `workflow_dispatch` or `schedule` trigger sits in a file that has not reached the default branch yet.
3. GitHub disabled a scheduled workflow after 60 days without activity in a public repository.
4. The YAML fails to parse, which removes the workflow from the list.
5. Actions is turned off for the repository or for forks.

Fix the filter or the YAML, merge the file to the default branch, or enable the workflow or Actions in the repository settings.

### Run Fails at Once With No Jobs or Logs

Symptom: a run shows as failed within seconds, with no job logs, or its status is `startup_failure`. GitHub rejected the workflow before any job started.

List the runs that failed this way:

```console
$ gh run list --status startup_failure --limit 10
```

Open one; the summary shows the error annotation, such as an invalid key, a reusable workflow the repository cannot access, or an action the organization's policy does not allow:

```console
$ gh run view <run-id>
```

The causes, in order: a syntax or expression error in the workflow file; a `uses:` reference to an action or reusable workflow that does not exist, is private, or is not allowed by policy; an action that is not pinned by SHA where pinning is required (see [Action Blocked Because It Is Not Pinned](#action-blocked-because-it-is-not-pinned)); or, in a public repository, a `pull_request_target` workflow that the default event policy blocks. Run `actionlint` on the file, as in [Actions: Check Workflow Files Before You Push](#actions-check-workflow-files-before-you-push), fix what it reports, and push again.

### Manual Run Refused: Workflow Has No `workflow_dispatch` Trigger

Symptom: `gh workflow run` fails with `HTTP 422: Workflow does not have 'workflow_dispatch' trigger`, although you added the trigger. The command reads the workflow file from the default branch, or from the ref you pass with `--ref`, and that copy has no `workflow_dispatch`.

Check which copy declares the trigger:

```console
$ gh workflow view ci.yml --ref <branch> --yaml
```

Pass `--ref <branch>` for a branch whose copy has the trigger, or merge the change to the default branch first.

### Cancelled Run Stays In Progress

Symptom: you cancel a run, and it keeps running for many minutes. Steps and jobs with `if: always()` still run after a normal cancel, and a hung one holds the run open. Force the cancel, which skips those conditions:

```console
$ gh run cancel <run-id> --force
```

### Job Waits for a Runner and Never Starts

Symptom: the job shows "Waiting for a runner to pick up this job" and stays queued.

No online runner has every label in `runs-on`. A hosted label typo, an offline self-hosted runner, an ARC scale set at `maxRunners`, or a runner group that does not allow this repository all look the same. List the self-hosted runners with their status and labels:

```console
$ gh api repos/<owner>/<repo>/actions/runners --jq '.runners[] | {name, status, busy, labels: [.labels[].name]}'
```

This lists repository runners; for organization runners, query `orgs/<org>/actions/runners` instead. Fix the `runs-on` value to match a runner's labels exactly (for ARC, the scale set's installation name), bring the runner back online, or raise `maxRunners`. For ARC, also check that the listener pod in `arc-systems` is `Running`.

### Runner Scale Set Install Cannot Find the Controller

Symptom: `helm install` of the `gha-runner-scale-set` chart fails immediately with `No gha-rs-controller deployment found using label (app.kubernetes.io/part-of=gha-rs-controller)`. The chart looks up the controller's ServiceAccount at install time. Either the controller chart is not installed yet, or it was installed under a different release name than the chart expects.

Confirm the controller is running and read its ServiceAccount name:

```console
$ kubectl get serviceaccount -n arc-systems
```

Set `controllerServiceAccount.name` and `controllerServiceAccount.namespace` in the runner scale set's values to exactly what you found, as shown in [Deploy Self-Hosted Actions Runners](#deploy-self-hosted-actions-runners), rather than relying on discovery.

### Step Fails With Resource Not Accessible by Integration

Symptom: a step that calls the GitHub API, such as commenting on a pull request or pushing a tag, fails with HTTP 403 and `Resource not accessible by integration`.

`GITHUB_TOKEN` lacks the permission the call needs. Either the `permissions` block does not grant it, or the run comes from a fork pull request, where the token is read-only. Read the failing step's log to see which call failed:

```console
$ gh run view <run-id> --log-failed
```

Add only the permission that call needs to that job, for example `pull-requests: write` or `contents: write`. If the run comes from a fork, see the next entry.

### Secrets Are Empty in a Fork Pull Request

Symptom: `secrets.X` is empty and cloud logins fail, but only on pull requests from forks. This is by design: `pull_request` runs from forks get no secrets and a read-only `GITHUB_TOKEN`.

Confirm the pull request came from a fork:

```console
$ gh pr view <number> --json headRepositoryOwner
```

Fix by splitting the work. Build and test untrusted code on `pull_request` with no secrets. Move steps that need secrets to a separate workflow triggered by `workflow_run` (which starts after another workflow finishes), or to a job that runs only after a maintainer adds a label to the pull request and that does not execute the fork's code. A privileged `workflow_run` follow-up must check the triggering run's repository, commit and conclusion before it acts. Treat that run's artifacts and caches as untrusted input: read them as data, and never execute scripts or binaries from them in a job that holds secrets. The checkout guard below covers only checkout, not what the job does with downloaded artifacts. `pull_request_target` has secrets because it runs your base branch's workflow, so never check out and run the fork's code under it. `actions/checkout@v7` refuses to check out fork pull request code under `pull_request_target` and `workflow_run` unless you set `allow-unsafe-pr-checkout: true`.

### Action Blocked Because It Is Not Pinned

Symptom: the run fails before any step with a message that the action is not allowed because all actions must be pinned to a full-length commit SHA. The organization or repository enforces SHA pinning. Replace `@v7` with the full commit SHA of that release, keeping the version in a comment, or adopt the workflow dependency lockfile, which satisfies the policy. [Actions: Use and Pin Common Actions](#actions-use-and-pin-common-actions) shows both.

### Cache Misses Every Run

Symptom: `actions/cache` reports a miss on every run although nothing changed.

Find the key the run computed in the cache step's log:

```console
$ gh run view <run-id> --log
```

Keys must match exactly. A `hashFiles` over a file that CI regenerates produces a new key every run, so key on the lockfile, not the build output. Scope also applies: a run can restore caches from its own branch, from the default branch and, for pull requests, from the base branch, but not from sibling branches. Create shared caches on the default branch and rely on `restore-keys` prefixes for near matches. GitHub evicts entries unused for 7 days, and a repository holds 10 GB of cache by default.

### Artifact Upload Fails or Is Slow

Symptom: the upload fails with a storage quota error, or takes minutes.

See what you are producing before the upload step:

```console
$ du -sh dist/
```

Upload only the files you need: narrow `path`, set a short `retention-days`, and compress first. Artifacts share a storage allowance with GitHub Packages. Caches have their own allowance, and logs do not count.

### Cloud Login Fails With Not Authorized (OIDC)

Symptom: the cloud role exchange fails with an authorization error such as `Not authorized to perform sts:AssumeRoleWithWebIdentity`, even though `id-token: write` is set. The token's claims do not match the cloud trust policy.

Print the claims GitHub sends by decoding the token's payload in a temporary step:

```yaml
- run: |
    curl -s -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL" \
      | python3 -c 'import sys,json,base64; p=json.load(sys.stdin)["value"].split(".")[1]; print(base64.urlsafe_b64decode(p+"==").decode())'
```

Compare the printed `sub`, for example `repo:<owner>/<repo>:ref:refs/heads/main`, with the cloud trust policy character by character. Tag builds, environments and pull requests each produce a different `sub`, so the policy must list every form you deploy from. Remove the temporary step when you are done.

### One Push Queues Dozens of Jobs

Symptom: one push queues dozens of jobs, the bill rises and other jobs wait for free runners.

Count the jobs a run created:

```console
$ gh run view <run-id> --json jobs --jq '.jobs | length'
```

Remove combinations from the matrix with `exclude`, and cap parallel jobs with `max-parallel` under `strategy`. Add a workflow-level `concurrency` group with `cancel-in-progress: true`, so a new push cancels runs for older commits on the same branch:

```yaml
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true
```

### Steps Fail With Rate Limit Errors

Symptom: steps fail with `API rate limit exceeded`, or registry pulls fail with `429` or a Docker Hub pull limit message.

Check your remaining API budget:

```console
$ gh api rate_limit
```

Authenticate GitHub API calls in workflows with `GITHUB_TOKEN`: it allows 1,000 requests per hour per repository, against 60 per hour for anonymous calls. For registry pulls, log in before pulling and mirror frequently used images into your own registry. Hosted runners share outbound addresses, so anonymous pulls reach public limits quickly.

### Tekton TaskRun Stays Pending

Symptom: the TaskRun stays `Pending`; `tkn pipelinerun describe` shows a task that never started.

Find the pod with `kubectl get pods -l tekton.dev/pipelineRun=<run> -n <namespace>`, then check its events:

```console
$ kubectl describe pod <pod> -n <namespace>
```

If the events show `pod has unbound immediate PersistentVolumeClaims`, the workspace claim cannot bind: the StorageClass is missing or cannot provide the access mode. Check the claim:

```console
$ kubectl get pvc -n <namespace>
```

Fix the StorageClass, or switch the binding to a `volumeClaimTemplateFile` with an access mode the cluster can provide. Two parallel tasks that share one `ReadWriteOnce` claim from different nodes hang the same way, because only one node can mount that volume at a time.

### Tekton PipelineRun Fails With CouldntGetTask

Symptom: the PipelineRun fails at once, and `tkn pipelinerun describe` shows the reason `CouldntGetTask` for a task such as `git-clone`.

A `taskRef` by name finds Tasks only in the PipelineRun's own namespace. List the Tasks installed there:

```console
$ tkn task list -n <namespace>
```

Install the missing Task in that namespace, as shown in [Tekton: Define Tasks and Pipelines](#tekton-define-tasks-and-pipelines), or start the run in the namespace where the Task already exists. If the `taskRef` uses a resolver, check the resolver's parameters and that the cluster can reach the source.

### `tkn` Logs Are Empty

Symptom: `tkn pipelinerun logs` prints `Unable to get log` or nothing for a run that did execute.

Check whether the run's pods still exist:

```console
$ kubectl get pods -l tekton.dev/pipelineRun=<run> -n <namespace>
```

`tkn` reads logs from the pods, so once the pods are deleted the logs are gone. Capture logs at run time with `--showlog`, ship pod logs to your logging stack, or install **Tekton Results**, a Tekton component that stores run records and logs in a database. Keeping pods longer only delays the loss.

## Quick Reference

| Task | Command |
| --- | --- |
| List workflows, including disabled | `gh workflow list --all` |
| Start a manual run | `gh workflow run <file> --field <key>=<value>` |
| Recent runs of a workflow | `gh run list --workflow <file> --limit 10` |
| Jobs and failed steps of a run | `gh run view <run-id>` |
| Logs of failed steps | `gh run view <run-id> --log-failed` |
| Follow a run | `gh run watch <run-id>` |
| Re-run failed jobs | `gh run rerun <run-id> --failed` |
| Re-run with debug logging | `gh run rerun <run-id> --debug` |
| Download artifacts | `gh run download <run-id> --name <name> --dir <dir>` |
| Run a workflow from another branch | `gh workflow run <file> --ref <branch>` |
| ID of the newest run on a branch | `gh run list --workflow <file> --branch <branch> --limit 1 --json databaseId --jq '.[0].databaseId'` |
| Workflow file as GitHub sees it | `gh workflow view <file> --ref <branch> --yaml` |
| Disable or enable a workflow | `gh workflow disable <file>`, `gh workflow enable <file>` |
| Lint workflow files | `actionlint` |
| Failed runs only | `gh run list --workflow <file> --status failure` |
| Runs for one commit | `gh run list --commit <sha>` |
| Every step of a run | `gh run view <run-id> --verbose` |
| Jobs with IDs | `gh api repos/<owner>/<repo>/actions/runs/<run-id>/jobs --jq '.jobs[] \| [.id, .name, .conclusion] \| @tsv'` |
| One job's log | `gh run view --job <job-id> --log` |
| Why a run never started | `gh api repos/<owner>/<repo>/check-runs/<job-id>/annotations` |
| Wait for a run in a script | `gh run watch <run-id> --exit-status --interval 30` |
| Re-run one job | `gh run rerun --job <job-id>` |
| Cancel a run | `gh run cancel <run-id>`, add `--force` if it hangs |
| Failure count per conclusion | `gh run list --workflow <file> --status completed --limit 100 --json conclusion --jq 'group_by(.conclusion) \| map({(.[0].conclusion): length}) \| add'` |
| List caches | `gh cache list` |
| Delete a cache | `gh cache delete <key>` |
| Download all artifacts of a run | `gh run download <run-id>` |
| Set a secret | `gh secret set <name>` |
| Set a secret from a file | `gh secret set <name> < <file>` |
| Set a variable | `gh variable set <name> --body <value>` |
| Environments a run waits on | `gh api repos/<owner>/<repo>/actions/runs/<run-id>/pending_deployments` |
| Run CodeQL locally | `codeql database create <db-dir> --language=<language> --build-mode=none`, then `codeql database analyze` |
| List self-hosted runners | `gh api repos/<owner>/<repo>/actions/runners` |
| API budget | `gh api rate_limit` |
| Install the ARC controller | `helm install arc -n arc-systems --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller --version 0.15.1` |
| Install a runner scale set | `helm install arc-runner-set -n arc-runners --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set --version 0.15.1 -f values.yaml` |
| ARC controller and listener pods | `kubectl get pods -n arc-systems` |
| Install Tekton (LTS) | `kubectl apply --filename https://infra.tekton.dev/tekton-releases/pipeline/previous/v1.18.0/release.yaml` |
| Install the Tekton Operator | `kubectl apply --filename https://infra.tekton.dev/tekton-releases/operator/previous/v0.82.2/release.yaml` |
| Tasks in a namespace | `tkn task list -n <namespace>` |
| Start a pipeline and follow it | `tkn pipeline start <pipeline> --workspace <binding> --showlog` |
| Re-run with last values | `tkn pipeline start <pipeline> --last` |
| Logs of the last run | `tkn pipelinerun logs --last -f` |
| Failed tasks only | `tkn pipelinerun logs <run> --log-failed` |
| Why a run failed | `tkn pipelinerun describe <run>` |
| Why a task run failed | `tkn taskrun describe <taskrun>` |
| Pods behind a run | `kubectl get pods -l tekton.dev/pipelineRun=<run> -n <namespace>` |

| GitHub Actions Fact | Value |
| --- | --- |
| Default job timeout | 360 minutes |
| `fail-fast` default | true |
| Maximum jobs from one matrix | 256 per workflow run |
| Shortest schedule interval | 5 minutes, UTC unless `timezone` is set |
| Cache eviction | Unused for 7 days; 10 GB per repository by default |
| `GITHUB_TOKEN` API limit | 1,000 requests per hour per repository |
| ARC runner token scope (classic PAT) | `repo` for repository runners, `admin:org` for organization runners |

## Sources

- [Deploy runner scale sets](https://docs.github.com/en/actions/how-tos/manage-runners/use-actions-runner-controller/deploy-runner-scale-sets) and [get started with ARC](https://docs.github.com/en/actions/tutorials/use-actions-runner-controller/get-started): the controller and runner scale set Helm commands, namespaces, the listener pod, `runs-on` with the installation name, and `githubConfigSecret`.
- [Authenticate ARC to the GitHub API](https://docs.github.com/en/actions/tutorials/use-actions-runner-controller/authenticate-to-the-api): token scopes and the `github_token` Secret key.
- [actions-runner-controller releases](https://github.com/actions/actions-runner-controller/releases): the 0.15.1 chart and controller version.
- [Tekton Helm chart request](https://github.com/tektoncd/pipeline/issues/1542) and the [CD Foundation chart](https://github.com/cdfoundation/tekton-helm-chart): why no official Tekton chart exists.
- [Installing Tekton Operator](https://tekton.dev/docs/operator/install/): the managed-install alternative to the plain LTS manifest.
- [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax): keys, defaults for `timeout-minutes` and `fail-fast`, the 256-job matrix limit, and `concurrency`.
- [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows): filters, schedules and `timezone`, `workflow_dispatch`, and fork pull request behavior.
- [GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners): runner labels and what the `-latest` labels map to.
- [Secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) and [workflow dependency lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles): SHA pinning, lockfiles, script injection and self-hosted runner risks.
- [OpenID Connect in GitHub Actions](https://docs.github.com/en/actions/concepts/security/openid-connect): token claims, the environment form of `sub`, and cloud trust.
- [Dependency caching](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching): cache scope, `restore-keys`, eviction and size limits.
- [Enable debug logging](https://docs.github.com/en/actions/how-tos/monitor-workflows/enable-debug-logging): `ACTIONS_STEP_DEBUG` and `ACTIONS_RUNNER_DEBUG`.
- [Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) and [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions): request limits and what counts against storage.
- [actions/checkout releases](https://github.com/actions/checkout/releases) and [actions/attest](https://github.com/actions/attest): the v7 fork checkout guard, and attestation usage and permissions.
- [gh manual](https://cli.github.com/manual/gh_run) and [gh releases](https://github.com/cli/cli/releases): `gh run` and the 2.106.1 release.
- [gh workflow](https://cli.github.com/manual/gh_workflow), [gh cache](https://cli.github.com/manual/gh_cache), [gh secret](https://cli.github.com/manual/gh_secret) and [gh variable](https://cli.github.com/manual/gh_variable): `--ref`, `--json` inputs, cache filters, and environment secrets.
- [REST API: workflow jobs](https://docs.github.com/en/rest/actions/workflow-jobs), [workflow runs](https://docs.github.com/en/rest/actions/workflow-runs) and [check runs](https://docs.github.com/en/rest/checks/runs): job lists, pending deployment reviews, force cancel, and annotations.
- [actionlint](https://github.com/rhysd/actionlint): the checks it runs, its shellcheck integration and `-oneline`.
- [CodeQL CLI](https://docs.github.com/en/code-security/codeql-cli): `codeql database create`, `--build-mode=none`, `--codescanning-config` and `codeql database analyze`.
- [SARIF support for code scanning](https://docs.github.com/en/code-security/code-scanning/integrating-with-code-scanning/sarif-support-for-code-scanning): the result fields the `jq` filter reads.
- [Tekton Pipelines documentation](https://tekton.dev/docs/pipelines/) and [installation](https://tekton.dev/docs/installation/pipelines/): objects, workspaces, resolvers and install steps.
- [Tekton Pipelines releases](https://github.com/tektoncd/pipeline/blob/main/releases.md): v1.19.0, the v1.18 LTS line and the support policy.
- [PipelineRun status reasons](https://github.com/tektoncd/pipeline/blob/main/pkg/apis/pipeline/v1/pipelinerun_types.go): the `CouldntGetTask` reason.
- [Tekton catalog git-clone task](https://github.com/tektoncd/catalog/tree/main/task/git-clone/0.9): the `git-clone` 0.9 manifest, its `output` workspace and `url` param.
- [Hub resolver](https://github.com/tektoncd/pipeline/blob/main/docs/hub-resolver.md): Artifact Hub as default and the Tekton Hub deprecation.
- [tkn command reference](https://github.com/tektoncd/cli/tree/main/docs/cmd) and [tkn releases](https://github.com/tektoncd/cli/releases): flags shown here and the 0.47.1 release.

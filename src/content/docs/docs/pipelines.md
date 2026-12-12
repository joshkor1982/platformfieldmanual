---
title: "CI/CD Pipelines Field Manual"
description: "How CI/CD pipelines work in any system, then GitHub Actions and Tekton in depth: triggers, jobs, runners, caching, secrets and OIDC, and debugging failed runs."
sidebar:
  label: "CI/CD Pipelines"
  order: 61
---

Download the [CI/CD Pipelines PDF](/field-manuals/pipelines.pdf) for offline use, the [EPUB](/field-manuals/epub/pipelines.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#cicd-pipelines-field-manual).

## About This Manual

This manual explains CI/CD pipelines in terms that hold for every system, then covers two systems in depth: GitHub Actions, the CI/CD service built into GitHub, and Tekton, which runs pipelines as Kubernetes objects on your own cluster. GitLab CI/CD has its own manual, [the GitLab manual](/docs/gitlab/), which uses the same concepts. What tests belong in which stage is in [the Testing manual](/docs/testing/), code review is in [the Reviewing Pull Requests manual](/docs/pr_review/), and deploying from Git with a GitOps controller is in [the Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/). The Tekton sections assume a working cluster and `kubectl` ([the Kubernetes manual](/docs/kubernetes/)).

The manual was checked against the official GitHub and Tekton documentation on 2026-12-12. It was written against GitHub Actions as documented on that date, with the action versions listed in [Actions Worth Knowing](#actions-actions-worth-knowing) and **GitHub CLI (`gh`) 2.106.1**, released 2026-12-04. It covers **Tekton Pipelines v1.19.0**, released 2026-11-30, and the long-term support release **v1.18.0**, released 2026-10-29, both on the stable `tekton.dev/v1` API, with **`tkn` 0.47.1**, released 2026-12-04. [Deploy Self-Hosted Actions Runners](#deploy-self-hosted-actions-runners) also pins actions-runner-controller's two Helm charts at version **0.15.1**. `<owner>/<repo>` is a GitHub repository and `registry.example.com` a container registry.

## What It Is

**Continuous integration** (CI) means every change pushed to a shared repository is built and tested automatically, so a broken change is caught within minutes of the push. **Continuous delivery** (CD) extends that: a change that passes is packaged and made ready to deploy, and with continuous deployment it is deployed without a human step. A **pipeline** is the automation that does this: a defined set of jobs that runs when something happens in the repository.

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

A concrete example: a developer pushes a branch. The trigger fires, a runner checks out the commit, a `build` job compiles the program and saves the binary as an artifact, and a `test` job downloads that binary and runs the test suite. If both pass on the default branch, a `release` job builds a container image, pushes it to a registry and updates a deployment manifest, which a GitOps controller then applies.

### Rules That Hold in Every System

These practices apply whichever system you use; the sections that follow show how each system expresses them.

- **Artifacts carry results; caches only save time.** A cache may be empty on any run, so never pass a build output through one.
- **Build once, promote the same artifact.** Deploy to production the exact image or binary that passed tests, identified by digest, rather than rebuilding it.
- **Give each job the least privilege it needs.** Start tokens read-only and grant write access per job.
- **Never run untrusted code with secrets.** Code from a fork or an outside contributor runs without credentials.
- **Pin third-party code.** An action, component or task referenced by a movable tag can change under you; pin by commit SHA or digest where it matters.
- **Set a timeout on every job,** so a hang costs minutes instead of hours.
- **Fail fast.** Run the cheapest, most likely to fail checks first; [the Testing manual](/docs/testing/) lays out the stages.

Choosing a system is usually decided by where the code lives: GitHub Actions for repositories on GitHub, GitLab CI/CD for repositories on GitLab. Tekton fits when you want pipelines to run entirely on your own Kubernetes cluster as ordinary objects, for example on a disconnected network.

## Actions: Workflow Anatomy

In GitHub Actions, a **workflow** is one YAML file under `.github/workflows/`. Everything else hangs off this skeleton; the numbered notes explain each part.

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
- `<3>` Permissions of the automatic `GITHUB_TOKEN` for every job; start from read-only.
- `<4>` Job ID; jobs run in parallel unless `needs` says otherwise.
- `<5>` Runner label.
- `<6>` A reusable **action**, a packaged step published in a repository, pinned here to a major version tag.
- `<7>` A shell step; each `run` is its own shell invocation.
- `<8>` Per-step environment variables.

## Actions: Triggers That Matter

The `on:` key lists the events that start a workflow. Four triggers cover most work. `pull_request` runs against a preview merge of the pull request into its base branch; `push` runs against the pushed branch itself.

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

When you set both `branches` and `paths`, both filters must match. `schedule` runs only on the default branch, in UTC unless you add a `timezone` key with an IANA name such as `America/New_York`, and no more often than every 5 minutes. In a public repository, scheduled workflows are disabled after 60 days with no repository activity. `workflow_dispatch` adds a Run workflow button once the file is on the default branch, and its inputs reach steps as `${{ inputs.environment }}`.

Start a manual run from the CLI:

```console
$ gh workflow run ci.yml --field environment=staging
```

## Actions: Jobs and Steps

Jobs declare their order, conditions, fan-out and failure behavior.

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    strategy:
      fail-fast: false
      matrix:
        os: [ubuntu-latest, macos-latest]
        node: [24, 26]
    steps:
      - uses: actions/checkout@v7
      - run: ./test.sh ${{ matrix.node }}
  deploy:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - run: ./deploy.sh
      - run: ./notify.sh
        if: always()
        continue-on-error: true
```

The keys that cause the most surprises:

| Key | Behavior |
| --- | --- |
| `needs` | Job-level dependency; the job is skipped if a needed job fails. |
| `if` | Expression gate on a job or step; `always()` runs even after failures, `failure()` only after one. |
| `matrix` | Cross-product fan-out, at most 256 jobs per workflow run; `exclude` and `include` prune or extend it. |
| `fail-fast` | Defaults to true: one failing matrix job cancels the rest. |
| `timeout-minutes` | Defaults to 360; set it low so hangs fail quickly. |
| `continue-on-error` | The step or job can fail without failing the run. |

## Actions: Runners

A **runner** is the machine that executes a job. `runs-on` picks either a GitHub-hosted label or the labels of your own self-hosted runners. Common hosted labels are `ubuntu-latest` (currently Ubuntu 24.04), `ubuntu-26.04`, `ubuntu-24.04-arm`, `macos-latest` (currently macOS 26 on Apple silicon) and `windows-latest` (currently Windows Server 2025). A `-latest` label moves to a newer image over time, so pin a versioned label when a build depends on the operating system version.

Target a self-hosted runner by its label set:

```yaml
runs-on: [self-hosted, linux, arm64]
```

Do not attach self-hosted runners to public repositories: anyone can open a pull request, and the workflow would run their code on your machine.

Run the whole job inside a container on the runner:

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

List the repository's self-hosted runners from the CLI:

```console
$ gh api repos/<owner>/<repo>/actions/runners
```

## Deploy Self-Hosted Actions Runners

GitHub Actions itself is a hosted service with nothing to deploy; what you deploy is the self-hosted runner fleet behind `runs-on: [self-hosted, ...]`. The actions-runner-controller project (ARC) runs that fleet as Kubernetes pods that scale with queued jobs, so only the Kubernetes path applies; there is no Compose or plain-manifest distribution.

### On Kubernetes With Helm

Choose Helm; it is the only path GitHub documents for ARC. Two charts split the controller from the runners it manages, both published as OCI artifacts in the project's own registry rather than a traditional chart repository: [`gha-runner-scale-set-controller`](https://github.com/actions/actions-runner-controller/pkgs/container/actions-runner-controller-charts%2Fgha-runner-scale-set-controller) and [`gha-runner-scale-set`](https://github.com/actions/actions-runner-controller/pkgs/container/actions-runner-controller-charts%2Fgha-runner-scale-set), both at version 0.15.1 as of this check. Install the controller first, in its own namespace:

```console
$ helm install arc --namespace arc-systems --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller --version 0.15.1
```

Confirm the controller pod is running:

```console
$ kubectl get pods -n arc-systems
```

Create the GitHub token the runner scale set uses to register itself, as a Secret rather than a `--set` value that lands in shell history:

```console
$ kubectl create secret generic arc-runner-token -n arc-runners --from-literal=github_token=<token>
```

Save the settings a lab actually changes. `controllerServiceAccount` points at the controller you just installed; the chart derives the name from the controller release (`<release>-gha-rs-controller`) and cannot discover it automatically at template time:

```yaml
# values.yaml
githubConfigUrl: https://github.com/<org>/<repo>
githubConfigSecret: arc-runner-token
minRunners: 0
maxRunners: 5
controllerServiceAccount:
  namespace: arc-systems
  name: arc-gha-rs-controller
```

Install the runner scale set into its own namespace, separate from the controller as GitHub's own docs recommend:

```console
$ helm install arc-runner-set --namespace arc-runners --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set --version 0.15.1 -f values.yaml
```

Confirm the listener pod came up; it stays at rest until a job queues for this scale set's runner group:

```console
$ kubectl get pods -n arc-runners
```

### On Kubernetes With Manifests

Skip hand-written manifests: ARC publishes only the two OCI Helm charts above, with no plain-manifest install documented, so there is nothing official to apply instead.

### With Docker Compose

Docker Compose does not apply. ARC schedules runner pods on a Kubernetes cluster to answer autoscaling events from GitHub; a single Compose host has no equivalent to scale against. A fixed number of long-lived runners on one host is still a plain `docker run` of the runner image, which [Runners](#actions-runners) above already covers conceptually; it is not what ARC is for.

These two installs are a lab starting point. Before production, move the GitHub token into a secret store your cluster already trusts (see the [Secrets Field Manual](/docs/secrets/)), set `minRunners` above zero only where cold-start latency matters, and scope the token or GitHub App to the narrowest set of repositories the runner group needs.

## Actions: Actions Worth Knowing

These actions from GitHub's `actions` organization appear in most workflows. The versions were current on 2026-12-09:

| Action | Latest Release | Use |
| --- | --- | --- |
| `actions/checkout@v7` | v7.0.1 | Clone the repository; `fetch-depth: 0` for full history. |
| `actions/setup-node@v7` | v7.2.0 | Install a toolchain; `cache: npm` caches the package store. setup-python and setup-go follow the same pattern. |
| `actions/cache@v6` | v6.1.0 | Keyed cache for anything else. |
| `actions/upload-artifact@v7` | v7.0.2 | Save files from a job. |
| `actions/download-artifact@v8` | v8.0.2 | Fetch them in a later job; a hash mismatch now fails the step. |
| `actions/attest@v4` | v4.2.2 | Signed build provenance for a built file or image. |

`actions/attest-build-provenance@v4` still works and is now a wrapper around `actions/attest`; new workflows should use `actions/attest`.

A tag such as `v7` can be moved to different code by whoever controls the action's repository. Pin the full 40-character commit SHA on anything security-sensitive, with the version in a comment so updates stay readable. An organization or repository can enforce this with the policy **Require actions to be pinned to a full-length commit SHA**. GitHub also supports a workflow dependency lockfile, `.github/workflows/actions.lock`, generated by the `gh actions-lock` CLI extension, which records the exact commit of every action, including the actions those actions use, and satisfies the same policy.

Cache a directory with a key derived from the lockfile:

```yaml
- uses: actions/cache@v6
  with:
    path: ~/.cargo/registry
    key: cargo-${{ runner.os }}-${{ hashFiles('**/Cargo.lock') }}
    restore-keys: cargo-${{ runner.os }}-
```

Pass a build to a later job:

```yaml
- uses: actions/upload-artifact@v7
  with:
    name: dist
    path: dist/
    retention-days: 7
```

Attest provenance for a release binary. The job needs the `id-token: write`, `attestations: write` and `artifact-metadata: write` permissions:

```yaml
- uses: actions/attest@v4
  with:
    subject-path: dist/app
```

[The Cosign manual](/docs/cosign/) explains signing and verifying artifacts outside GitHub.

## Actions: Secrets and OIDC

Secrets reach steps only through the `secrets` context, and the automatic `GITHUB_TOKEN` gets only what `permissions` grants. [The Secrets manual](/docs/secrets/) covers where secrets should live in the first place.

```yaml
jobs:
  deploy:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    steps:
      - run: ./deploy.sh
        env:
          API_KEY: ${{ secrets.API_KEY }}
```

`id-token: write` lets the job request a short-lived **OIDC token** (OpenID Connect, a signed statement of who the job is) that a cloud provider exchanges for temporary credentials. No long-lived cloud keys need to live in secrets. Each major cloud publishes an official login action that does the exchange. The trust policy on the cloud side must match the token's `sub` (subject) claim, which looks like `repo:<owner>/<repo>:ref:refs/heads/main`. [The AWS manual](/docs/aws/), [the GCP manual](/docs/gcp/) and [the Azure manual](/docs/azure/) cover the cloud side.

Never put untrusted input, such as `${{ github.event.pull_request.title }}`, directly inside a `run` script; a crafted title becomes shell code. Pass it through an environment variable and use `"$TITLE"` in the script instead.

Set a repository secret from the CLI; it prompts for the value:

```console
$ gh secret set API_KEY
```

List what is already set:

```console
$ gh secret list
```

## Actions: Reusable Workflows and Composite Actions

Two mechanisms share pipeline logic across repositories. A **reusable workflow** is a whole set of jobs that other workflows call; use it to standardize jobs across repositories. A **composite action** is a packaged list of steps; use it to remove duplicated steps.

Caller side:

```yaml
jobs:
  release:
    uses: <owner>/workflows/.github/workflows/release.yml@v3
    with:
      environment: production
    secrets: inherit
```

Callee side (`release.yml`):

```yaml
on:
  workflow_call:
    inputs:
      environment:
        type: string
        required: true
```

Composite action (`action.yml` in its own directory or repository):

```yaml
name: setup-build
runs:
  using: composite
  steps:
    - run: ./install-tools.sh
      shell: bash
```

Every `run` step in a composite action must declare `shell`. Use it with `uses: <owner>/setup-build@v1`.

## Actions: Debugging

When a run fails, work from the CLI: it gets you to the failing step's log faster than the web interface.

List recent runs of one workflow:

```console
$ gh run list --workflow ci.yml --limit 10
```

Show a run's jobs and failed steps:

```console
$ gh run view <run-id>
```

Print only the logs of failed steps:

```console
$ gh run view <run-id> --log-failed
```

Watch a run until it finishes:

```console
$ gh run watch <run-id>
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

To get step debug output on every run, set the repository variable or secret `ACTIONS_STEP_DEBUG` to `true`; if both exist, the secret wins. `ACTIONS_RUNNER_DEBUG` does the same for the runner's own diagnostic logs.

Turn on step debug output for every run:

```console
$ gh variable set ACTIONS_STEP_DEBUG --body true
```

## Deploy Tekton

Tekton turns pipelines into Kubernetes objects, so it runs only on Kubernetes; Docker Compose does not apply. It needs Kubernetes 1.28 or later.

### On Kubernetes With Helm

Skip Helm: the Tekton project maintains no official chart. A maintainer confirmed on the project's own tracker that no Helm chart is planned; the Tekton Operator, covered in Manifests below, is the project's answer to managed installs instead. A third-party chart exists from the CD Foundation (`cdfoundation/tekton-helm-chart`), originally tuned for Jenkins X, but it is not maintained by the Tekton project and this manual does not use it.

### On Kubernetes With Manifests

This is the official path. Four releases a year are long-term support (LTS) releases, supported for a year; other releases are supported for about a month, so pin an LTS release for anything long-lived.

Install the v1.18.0 LTS release:

```console
$ kubectl apply --filename https://infra.tekton.dev/tekton-releases/pipeline/previous/v1.18.0/release.yaml
```

Watch the components start; installation is complete when every pod shows `1/1` ready:

```console
$ kubectl get pods --namespace tekton-pipelines --watch
```

This manifest install suits labs and single clusters. For managed upgrades of several Tekton components (Pipelines, Triggers, Chains, the dashboard) as one unit, install the Tekton Operator instead, itself a plain-manifest install, pinned the same way:

```console
$ kubectl apply --filename https://infra.tekton.dev/tekton-releases/operator/previous/v0.82.2/release.yaml
```

The `tkn` CLI is a single binary from the `tektoncd/cli` releases page, also packaged in Homebrew as `tektoncd-cli`.

### With Docker Compose

Docker Compose does not apply. Tekton runs every Task and Pipeline as pods on a Kubernetes cluster; there is no single-host form of the controller to run in a container.

A manifest install has no persistence to size and no replicas to raise beyond what the release.yaml already sets. Before relying on it, read the Tekton Operator's upgrade notes for whatever components you add, and keep the exact release.yaml you applied alongside your cluster's other provisioning files so a rebuild reproduces the same version.

## Tekton: Tasks and Pipelines

With Tekton installed, you describe work as objects. A **Task** is an ordered list of **steps**, each a container, that run in one pod. A **Pipeline** wires tasks together and passes data between them. Both are plain Kubernetes objects on `tekton.dev/v1`; running one creates a **TaskRun** or **PipelineRun** object that records the result.

```yaml
apiVersion: tekton.dev/v1
kind: Task
metadata:
  name: build
spec:
  params:
    - name: image
      type: string
  workspaces:
    - name: source
  steps:
    - name: compile
      image: golang:1.27
      workingDir: $(workspaces.source.path)
      script: |
        go build -o app ./...
```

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

`runAfter` orders tasks that share no data dependency; a result reference such as `$(tasks.clone.results.commit)` orders them implicitly. A `taskRef` by name needs that Task installed in the namespace. `git-clone` comes from the Tekton catalog; you can also fetch catalog tasks at run time through a **resolver** (`hub`, `git`, `bundles` or `cluster`). The Tekton Hub is deprecated, and the hub resolver now reads from Artifact Hub by default.

## Tekton: The `tkn` CLI

`tkn` starts runs and reads their results without writing YAML for every run.

List the pipelines in the namespace:

```console
$ tkn pipeline list
```

Start a pipeline, answering params and workspaces on the command line:

```console
$ tkn pipeline start ci --param repo-url=https://git.example.com/org/app.git --workspace name=shared,claimName=ci-pvc --showlog
```

Start it with every default and no prompts:

```console
$ tkn pipeline start ci --use-param-defaults --workspace name=shared,volumeClaimTemplateFile=workspace-template.yaml --showlog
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
$ tkn task start build --param image=app:dev --workspace name=source,claimName=ci-pvc --showlog
```

A **Tekton bundle** packages tasks and pipelines as an OCI image in a container registry, so clusters can pull versioned pipeline definitions the same way they pull images. Push a bundle:

```console
$ tkn bundle push registry.example.com/tekton/ci:1.0 -f pipeline.yaml -f build-task.yaml
```

List a bundle's contents:

```console
$ tkn bundle list registry.example.com/tekton/ci:1.0
```

## Tekton: Workspaces and Params

Tasks exchange two kinds of input. **Params** carry strings, arrays and objects into tasks. **Workspaces** carry files between them. A workspace is declared in the task, mapped in the pipeline, and bound to a real volume when the run starts.

The `--workspace` bindings you use most:

| Binding | Backing |
| --- | --- |
| `name=ws,claimName=<pvc>` | An existing PersistentVolumeClaim, shared across runs. |
| `name=ws,volumeClaimTemplateFile=tmpl.yaml` | A fresh PersistentVolumeClaim per run, created from a template and cleaned up with the run. |
| `name=ws,emptyDir=""` | Scratch space inside one TaskRun only; the next task cannot see it. |
| `name=ws,secret=<name>` | A Secret, mounted read-only. |
| `name=ws,config=<name>` | A ConfigMap, mounted read-only. |

A volume claim template gives every run a clean volume, which is the usual choice for CI:

```yaml
spec:
  accessModes:
    - ReadWriteOnce
  resources:
    requests:
      storage: 1Gi
```

## Tekton: Debugging Failed TaskRuns

Every TaskRun is one pod, and every step is one container in it named `step-<name>`. When `tkn` does not show enough, go to the pod.

List recent task runs to find the failure:

```console
$ tkn taskrun list --limit 10
```

Read the run's failure message first:

```console
$ tkn taskrun describe <taskrun>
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

Show only one step's log through `tkn`:

```console
$ tkn taskrun logs <taskrun> -s compile
```

## When It Breaks

### Runner Scale Set Install Cannot Find the Controller

Symptom: `helm install` of the `gha-runner-scale-set` chart fails immediately with `No gha-rs-controller deployment found using label (app.kubernetes.io/part-of=gha-rs-controller)`. The chart looks up the controller's ServiceAccount by label at install time, and either the controller chart is not installed yet or it was installed under a different release name than the chart expects.

Confirm the controller is running and read its ServiceAccount name:

```console
$ kubectl get serviceaccount -n arc-systems
```

Set `controllerServiceAccount.name` and `.namespace` in the runner scale set's values to match exactly what you found, as shown in [Deploy Self-Hosted Actions Runners](#deploy-self-hosted-actions-runners), rather than relying on discovery.

### Workflow Not Triggering

Symptom: you push and nothing appears in the Actions tab.

Confirm the workflow is registered, including disabled ones:

```console
$ gh workflow list --all
```

The usual causes, in order: a `paths` or `branches` filter that excludes your change (both must match); a `workflow_dispatch` or `schedule` trigger in a file that has not reached the default branch yet; a scheduled workflow that GitHub disabled after 60 days without activity in a public repository; YAML that fails to parse, which makes the workflow vanish from the list; or Actions turned off for the repository or for forks.

### Secrets Are Empty in a Fork Pull Request

Symptom: `secrets.X` is empty and cloud logins fail, but only on pull requests from forks. By design, `pull_request` runs from forks get no secrets and a read-only `GITHUB_TOKEN`.

Confirm the pull request came from a fork:

```console
$ gh pr view <number> --json headRepositoryOwner
```

Fix by splitting the work: build and test untrusted code on `pull_request` with no secrets, and move steps that need secrets to a separate `workflow_run` workflow or a label-gated job that does not execute the fork's code. `pull_request_target` has secrets because it runs your base branch's workflow; never check out and run the fork's code under it. `actions/checkout@v7` refuses to check out fork pull request code under `pull_request_target` and `workflow_run` unless you set `allow-unsafe-pr-checkout: true`.

### Action Blocked Because It Is Not Pinned

Symptom: the run fails before any step with a message that the action is not allowed because all actions must be pinned to a full-length commit SHA. The organization or repository enforces SHA pinning. Replace `@v7` with the full commit SHA of that release, keeping the version in a comment, or adopt the workflow dependency lockfile, which satisfies the policy.

### Cache Misses Every Run

Symptom: `actions/cache` reports a miss on every run although nothing changed.

Find the key the run computed in the cache step's log:

```console
$ gh run view <run-id> --log
```

Keys must match exactly. A `hashFiles` over a file that CI regenerates guarantees misses, so key on the lockfile, not the build output. Scope also applies: a run can restore caches from its own branch, from the default branch and, for pull requests, from the base branch, but not from sibling branches. Seed shared caches on the default branch and rely on `restore-keys` prefixes for near misses. Entries unused for 7 days are evicted, and a repository holds 10 GB of cache by default.

### Artifact Upload Fails or Crawls

Symptom: the upload fails with a storage quota error, or takes minutes.

See what you are producing before the upload step:

```console
$ du -sh dist/
```

Upload only the files you need: narrow `path`, set a short `retention-days`, and compress first. Artifacts share a storage allowance with GitHub Packages; caches have their own allowance, and logs do not count.

### OIDC Claim Mismatch

Symptom: the cloud role exchange fails with an authorization error such as `Not authorized to perform sts:AssumeRoleWithWebIdentity` even though `id-token: write` is set.

Print the claims GitHub sends by decoding the token's payload in a throwaway step:

```yaml
- run: |
    curl -s -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" "$ACTIONS_ID_TOKEN_REQUEST_URL" \
      | python3 -c 'import sys,json,base64; p=json.load(sys.stdin)["value"].split(".")[1]; print(base64.urlsafe_b64decode(p+"==").decode())'
```

Compare the printed `sub`, for example `repo:<owner>/<repo>:ref:refs/heads/main`, with the cloud trust policy character by character. Tag builds, environments and pull requests each produce a different `sub`, so the policy must list every shape you deploy from.

### Matrix Explosion

Symptom: one push queues dozens of jobs, the bill rises and runners starve.

Count the jobs a run spawned:

```console
$ gh run view <run-id> --json jobs --jq '.jobs | length'
```

Prune the cross-product with `exclude`, cap parallel jobs with `max-parallel` under `strategy`, and add a workflow-level `concurrency` group with `cancel-in-progress: true` so a new push cancels runs for commits that are already stale.

### Tekton TaskRun Pod Pending

Symptom: the TaskRun stays `Pending`; `tkn pipelinerun describe` shows a task that never started.

Check the pod's events:

```console
$ kubectl describe pod <pod> -n <namespace>
```

If the events show `pod has unbound immediate PersistentVolumeClaims`, the workspace claim cannot bind: the StorageClass is missing or cannot provide the access mode. Check the claim:

```console
$ kubectl get pvc -n <namespace>
```

Fix the StorageClass, or switch the binding to a `volumeClaimTemplateFile` with a mode the cluster can provision. Two parallel tasks that share one `ReadWriteOnce` claim from different nodes hang the same way.

### `tkn` Logs Are Empty

Symptom: `tkn pipelinerun logs` prints `Unable to get log` or nothing for a run that did execute.

Check whether the run's pods still exist:

```console
$ kubectl get pods -l tekton.dev/pipelineRun=<run> -n <namespace>
```

`tkn` reads logs from the pods, so once they are deleted the logs are gone. Capture logs at run time with `--showlog`, ship pod logs to your logging stack, or install Tekton Results to keep run history. Keeping pods longer only delays the loss.

### Rate Limits

Symptom: steps fail with `API rate limit exceeded`, or registry pulls fail with `429` or a Docker Hub pull limit message.

Check your remaining API budget:

```console
$ gh api rate_limit
```

Authenticate GitHub API calls in workflows with `GITHUB_TOKEN`: it allows 1,000 requests per hour per repository, against 60 per hour for anonymous calls. For registry pulls, log in before pulling and mirror frequently used images into your own registry; anonymous pulls from shared runner addresses use up public limits fast.

## Quick Reference

| Task | Command |
| --- | --- |
| List workflows, including disabled | `gh workflow list --all` |
| Start a manual run | `gh workflow run <file> --field <key>=<value>` |
| Recent runs of a workflow | `gh run list --workflow <file> --limit 10` |
| Logs of failed steps | `gh run view <run-id> --log-failed` |
| Follow a run | `gh run watch <run-id>` |
| Re-run failed jobs | `gh run rerun <run-id> --failed` |
| Re-run with debug logging | `gh run rerun <run-id> --debug` |
| Download artifacts | `gh run download <run-id> --name <name> --dir <dir>` |
| Set a secret | `gh secret set <name>` |
| API budget | `gh api rate_limit` |
| Install the ARC controller | `helm install arc -n arc-systems --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller --version 0.15.1` |
| Install a runner scale set | `helm install arc-runner-set -n arc-runners --create-namespace oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set --version 0.15.1 -f values.yaml` |
| Install Tekton (LTS) | `kubectl apply --filename https://infra.tekton.dev/tekton-releases/pipeline/previous/v1.18.0/release.yaml` |
| Install the Tekton Operator | `kubectl apply --filename https://infra.tekton.dev/tekton-releases/operator/latest/release.yaml` |
| Start a pipeline and follow it | `tkn pipeline start <pipeline> --workspace <binding> --showlog` |
| Re-run with last values | `tkn pipeline start <pipeline> --last` |
| Logs of the last run | `tkn pipelinerun logs --last -f` |
| Failed tasks only | `tkn pipelinerun logs <run> --log-failed` |
| Why a run failed | `tkn pipelinerun describe <run>` |
| Pods behind a run | `kubectl get pods -l tekton.dev/pipelineRun=<run> -n <namespace>` |

| GitHub Actions Fact | Value |
| --- | --- |
| Default job timeout | 360 minutes |
| `fail-fast` default | true |
| Maximum jobs from one matrix | 256 per workflow run |
| Shortest schedule interval | 5 minutes, UTC unless `timezone` is set |
| Cache eviction | Unused for 7 days; 10 GB per repository by default |
| `GITHUB_TOKEN` API limit | 1,000 requests per hour per repository |

## Sources

- [Deploy runner scale sets](https://docs.github.com/en/actions/how-tos/manage-runners/use-actions-runner-controller/deploy-runner-scale-sets) and [get started with ARC](https://docs.github.com/en/actions/tutorials/use-actions-runner-controller/get-started): the controller and runner scale set Helm commands, namespaces and `githubConfigSecret`.
- [actions-runner-controller releases](https://github.com/actions/actions-runner-controller/releases): the 0.15.1 chart and controller version.
- [Tekton Helm chart request](https://github.com/tektoncd/pipeline/issues/1542) and the [CD Foundation chart](https://github.com/cdfoundation/tekton-helm-chart): why no official Tekton chart exists.
- [Installing Tekton Operator](https://tekton.dev/docs/operator/install/): the managed-install alternative to the plain LTS manifest.
- [Workflow syntax](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax): keys, defaults for `timeout-minutes` and `fail-fast`, and the 256-job matrix limit.
- [Events that trigger workflows](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows): filters, schedules and `timezone`, `workflow_dispatch`, and fork pull request behavior.
- [GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners): runner labels and what the `-latest` labels map to.
- [Secure use reference](https://docs.github.com/en/actions/reference/security/secure-use) and [workflow dependency lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles): SHA pinning, lockfiles, script injection and self-hosted runner risks.
- [OpenID Connect in GitHub Actions](https://docs.github.com/en/actions/concepts/security/openid-connect): token claims and cloud trust.
- [Dependency caching](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching): cache scope, eviction and size limits.
- [Enable debug logging](https://docs.github.com/en/actions/how-tos/monitor-workflows/enable-debug-logging): `ACTIONS_STEP_DEBUG` and `ACTIONS_RUNNER_DEBUG`.
- [Rate limits for the REST API](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api) and [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions): request limits and what counts against storage.
- [actions/checkout releases](https://github.com/actions/checkout/releases) and [actions/attest](https://github.com/actions/attest): the v7 fork checkout guard, and attestation usage and permissions.
- [gh manual](https://cli.github.com/manual/gh_run) and [gh releases](https://github.com/cli/cli/releases): `gh run` and the 2.106.1 release.
- [Tekton Pipelines documentation](https://tekton.dev/docs/pipelines/) and [installation](https://tekton.dev/docs/installation/pipelines/): objects, workspaces, resolvers and install steps.
- [Tekton Pipelines releases](https://github.com/tektoncd/pipeline/blob/main/releases.md): v1.19.0, the v1.18 LTS line and the support policy.
- [Hub resolver](https://github.com/tektoncd/pipeline/blob/main/docs/hub-resolver.md): Artifact Hub as default and the Tekton Hub deprecation.
- [tkn command reference](https://github.com/tektoncd/cli/tree/main/docs/cmd) and [tkn releases](https://github.com/tektoncd/cli/releases): flags shown here and the 0.47.1 release.

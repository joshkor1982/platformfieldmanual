---
title: "GitLab Field Manual"
description: "Write GitLab 19.6 pipelines, run and register runners, drive GitLab from glab and the REST API, and back up and upgrade a self-managed instance."
sidebar:
  label: "GitLab"
  order: 76
---

Download the [GitLab PDF](/field-manuals/gitlab.pdf) for offline use, the [EPUB](/field-manuals/epub/gitlab.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#gitlab-field-manual).

## About This Manual

This manual covers daily GitLab work from a terminal: installing a self-managed instance, connecting runners, the `.gitlab-ci.yml` pipeline file, the `glab` command-line tool, the REST API, the container registry, and backing up and upgrading the instance. It is for an engineer who writes pipelines or runs GitLab. It assumes you know Git ([the Git manual](/docs/git/)) and the general ideas of CI/CD, which [the CI/CD Pipelines manual](/docs/pipelines/) teaches across systems; this manual covers how GitLab implements them. Code review practice is in [the Reviewing Pull Requests manual](/docs/pr_review/). To write your first pipeline, start at [Anatomy of `.gitlab-ci.yml`](#anatomy-of-gitlab-ciyml). When a pipeline does not start or a job does not run, go straight to [Failure Modes and Fixes](#failure-modes-and-fixes). Before an upgrade, read [Upgrade Along the Supported Path](#upgrade-along-the-supported-path).

The manual was checked against the official GitLab documentation on 2026-12-12 and written against **GitLab 19.6**, released 2026-11-19 (patch releases through 19.6.3), **GitLab Runner 19.6**, and **`glab` 1.138.0**. [Deploy GitLab](#deploy-gitlab) also pins the official Helm chart, `gitlab/gitlab` **10.6.4**, which installs GitLab 19.6.3. Self-managed commands assume the Linux package installation, formerly called Omnibus. Examples use `https://gitlab.example.com`, project ID `42`, and `<token>` for a personal access token.

## Purpose and Scope

GitLab is one application for the whole delivery path of a project: Git repository hosting, merge requests (GitLab's name for pull requests), issues, CI/CD pipelines, a container and package registry, and deployment environments. You use it as the hosted service GitLab.com, or run it yourself as GitLab Self-Managed.

CI/CD in GitLab has three parts:

- The **pipeline file**, `.gitlab-ci.yml` in the repository root, describes jobs: named units of work, each a list of shell commands.
- The **GitLab server** reads that file on every push, merge request or schedule, and creates a **pipeline**: the set of jobs that apply to that event, grouped into ordered **stages**.
- **GitLab Runner** is a separate program, installed wherever you want jobs to run. It asks the server for work, runs each job with an **executor** (for example, in a fresh Docker container), and sends back the log and any files the job saves.

A concrete example: you push a branch and open a merge request. GitLab reads `.gitlab-ci.yml`, creates a pipeline with `build`, `test` and `deploy` jobs, and queues them. A runner whose tags match picks up `build`, runs `make build` in a container, and uploads `dist/` as an **artifact**, a set of files saved to GitLab for later jobs. `test` then runs with that artifact. `deploy` waits for someone to click it. The figure shows which side opens each connection.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/gitlab-light.svg" alt="GitLab CI/CD in three lanes: you, the GitLab server and a runner host. You push commits over HTTPS or SSH to the GitLab server. The server reads .gitlab-ci.yml, creates a pipeline and keeps its state in PostgreSQL, uses Redis for caching and background work, and keeps artifacts in object storage. On a separate runner host, GitLab Runner dials the server over HTTPS to ask for jobs whose tags it matches; the server never connects to the runner. The runner starts each job in a fresh container through its Docker executor, then sends the job log and any artifacts back to the server. The next job gets a new container." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/gitlab-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The runner opens the connection and asks the server for work, so a runner works behind a firewall that allows only outbound HTTPS. The server never reaches into the runner host.</figcaption>
</figure>

`glab` is GitLab's official command-line tool. It does from the terminal what the web interface does: merge requests, pipelines, job logs and configuration checks.

## Deploy GitLab

This section installs GitLab Self-Managed. Skip it if you use GitLab.com. You run GitLab Self-Managed either as a Kubernetes release or as a single Docker container. Which one fits depends on whether you already operate a cluster. Kubernetes has one official path, the Helm chart. GitLab ships no plain manifests of its own, because the chart's templates are what the project tests and documents. Docker Compose is the project's own path for a single host. GitLab also installs as a Linux package directly on a host. The administration commands later in this manual assume that package, and the official Docker image runs the same package inside a container.

Every install runs the same application components. These names appear in pod names, logs and errors:

- **Puma** is the web application server. It answers browser and API requests.
- **Sidekiq** is the background job processor. It runs queued work such as sending email and processing pipelines.
- **Gitaly** stores the Git repositories and serves Git operations to the other components.
- **Toolbox** (Helm only) is a pod with administration tools: Rake tasks, backups and the Rails console. Database migrations run in a separate `migrations` Job.

### On Kubernetes With Helm

Choose Helm when you already run a Kubernetes cluster ([the Kubernetes manual](/docs/kubernetes/)) and want GitLab's components managed as one release ([the Helm manual](/docs/helm/) covers charts and releases). The project publishes the official chart, [`gitlab/gitlab` on charts.gitlab.io](https://charts.gitlab.io/), maintained by GitLab itself. Chart version numbers do not match GitLab version numbers; GitLab publishes a mapping between them. Chart **10.6.4** installs **GitLab 19.6.3**, the patch this manual is written against.

Add the chart repository:

```console
$ helm repo add gitlab https://charts.gitlab.io/
```

Update the local copy of its index:

```console
$ helm repo update gitlab
```

Since chart v10.0.0 the chart no longer bundles PostgreSQL, Redis or MinIO (an S3-compatible object store). The chart runs only GitLab's own components. It expects PostgreSQL, Redis and S3-compatible object storage that you already run (see [the Databases manual](/docs/databases/) and [the Object Storage manual](/docs/object_storage/)).

The chart reads passwords and storage settings from Kubernetes Secrets by name. You create four: one for the database password, one for the Redis password, one for the application's object storage, and one for the container registry, which configures its storage separately from the rest of the application.

The Secrets live in the `gitlab` namespace, so create it first:

```console
$ kubectl create namespace gitlab
```

Create the database password Secret:

```console
$ kubectl create secret generic gitlab-postgres -n gitlab --from-literal=password='<password>'
```

Create the Redis password Secret:

```console
$ kubectl create secret generic gitlab-redis -n gitlab --from-literal=password='<password>'
```

Save the connection details for the application's object storage (artifacts, LFS, uploads and packages), pointing at your S3-compatible endpoint:

```yaml
# object-storage.yaml
provider: AWS
region: us-east-1
endpoint: https://object-storage.example.test
aws_access_key_id: <access-key>
aws_secret_access_key: <secret-key>
path_style: true
```

Store that file as a Secret:

```console
$ kubectl create secret generic gitlab-object-storage -n gitlab --from-file=connection=object-storage.yaml
```

Save the registry's storage driver configuration. It uses the registry's native format, not the `appConfig.object_store` format above:

```yaml
# registry-storage.yaml
s3:
  accesskey: <access-key>
  secretkey: <secret-key>
  bucket: gitlab-registry
  region: us-east-1
  regionendpoint: https://object-storage.example.test
  v4auth: true
```

Store that file as a Secret:

```console
$ kubectl create secret generic registry-storage -n gitlab --from-file=config=registry-storage.yaml
```

Save the values a lab install changes. Set `global.hosts.domain` to a DNS name you control, because the chart builds URLs and requests certificates from it. Point the database and Redis hosts at the services you already run. The chart installs cert-manager's Let's Encrypt issuer for TLS certificates ([the cert-manager manual](/docs/cert_manager/) explains issuers), which needs an email address:

```yaml
# values.yaml
global:
  hosts:
    domain: gitlab.example.test
  edition: ce          # Community Edition; set "ee" if you hold an Enterprise license.
  psql:
    host: postgres.gitlab.svc.cluster.local
    password:
      secret: gitlab-postgres
      key: password
  redis:
    host: redis.gitlab.svc.cluster.local
    password:
      secret: gitlab-redis
      key: password
  appConfig:
    object_store:
      enabled: true
      connection:
        secret: gitlab-object-storage
        key: connection
  registry:
    bucket: gitlab-registry
registry:
  storage:
    secret: registry-storage
    key: config
certmanager-issuer:
  email: admin@example.test   # cert-manager's ACME account email for the Let's Encrypt issuer the chart installs.
gitlab-runner:
  install: false        # Register runners separately; see Install and Register Runners below.
```

Install the chart, pinned to the version that matches the GitLab release in this manual:

```console
$ helm install gitlab gitlab/gitlab --version 10.6.4 --namespace gitlab -f values.yaml
```

Confirm every component came up. A first install takes several minutes while database migrations run against the external database:

```console
$ kubectl get pods -n gitlab
```

Read the generated `root` password after the migrations finish:

```console
$ kubectl get secret gitlab-gitlab-initial-root-password -n gitlab -o jsonpath='{.data.password}' | base64 --decode
```

GitLab Runner has its own chart in the same repository, [`gitlab/gitlab-runner`](https://charts.gitlab.io/), for Kubernetes executor runners that connect to this instance or to GitLab.com. [Install and Register Runners](#install-and-register-runners) covers registration and tags, which work the same way for a chart install and a package install.

### On Kubernetes With Manifests

Use the Helm chart instead. It is the only Kubernetes install GitLab documents and tests. The chart generates a Gitaly StatefulSet, Puma and Sidekiq Deployments, and about a dozen Secrets and ConfigMaps. Hand-written copies of these fall behind every chart release.

### With Docker Compose

Choose Compose for a single host without Kubernetes, when you prefer a container to a system package. [The Docker manual](/docs/docker/) covers Docker and Compose themselves. The official image contains every bundled service, the same as the Linux package. You configure it through one block of Linux package settings (the `gitlab.rb` format) in the `GITLAB_OMNIBUS_CONFIG` environment variable.

Two settings in the file below need explaining. The built-in web server listens on the port named in `external_url`, so the URL names the published port `8929` directly. The `http://` scheme also turns off the built-in Let's Encrypt request that an `https://` URL starts, which cannot succeed for a lab domain that the internet cannot resolve.

```yaml
# compose.yaml
services:
  gitlab:
    image: gitlab/gitlab-ce:19.6.3-ce.0
    hostname: gitlab.example.test
    environment:
      GITLAB_OMNIBUS_CONFIG: |
        external_url 'http://gitlab.example.test:8929'
        gitlab_rails['gitlab_shell_ssh_port'] = 2224
    ports:
      - "127.0.0.1:8929:8929"
      - "127.0.0.1:2224:22"
    volumes:
      - gitlab-config:/etc/gitlab
      - gitlab-logs:/var/log/gitlab
      - gitlab-data:/var/opt/gitlab
    shm_size: "256m"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8929/-/liveness"]
      interval: 30s
      timeout: 10s
      retries: 5
      start_period: 180s
    restart: unless-stopped

volumes:
  gitlab-config:
  gitlab-logs:
  gitlab-data:
```

Use `gitlab/gitlab-ee:19.6.3-ee.0` instead if you hold an Enterprise license; both tags publish on the same schedule. Start the container. The first start takes several minutes, because the container runs `gitlab-ctl reconfigure` on its own:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Confirm the application answers, including its dependent services. By default the health check endpoints answer only requests from the GitLab host itself, so run the check inside the container:

```console
$ docker compose exec gitlab curl -sf 'http://localhost:8929/-/readiness?all=1'
```

Read the generated `root` password. GitLab deletes this file at the first container restart after 24 hours, so sign in and change the password before then:

```console
$ docker compose exec gitlab grep 'Password:' /etc/gitlab/initial_root_password
```

The Helm and Compose installs above are lab starting points. Before production, move the generated root password and OAuth secrets into a secret store ([the Secrets manual](/docs/secrets/)), serve GitLab over HTTPS with a real certificate ([the TLS Certificates manual](/docs/tls_certificates/)), and run PostgreSQL, Redis and object storage as services you back up and scale separately from GitLab. [Self-Managed Administration](#self-managed-administration) covers backup.

## Install and Register Runners

GitLab runs a job only when a runner picks it up, so a project needs at least one available runner before any pipeline does work. GitLab.com provides hosted runners. On Self-Managed, or for your own hardware, you install GitLab Runner yourself.

Install the runner on Debian or Ubuntu from GitLab's package repository. Download the repository setup script and read it before running it:

```console
$ curl -L "https://packages.gitlab.com/install/repositories/runner/gitlab-runner/script.deb.sh" -o script.deb.sh
```

Run the setup script:

```console
$ sudo bash script.deb.sh
```

Install the package:

```console
$ sudo apt install gitlab-runner
```

On Red Hat family systems, use `script.rpm.sh` and `sudo dnf install gitlab-runner`.

Registration connects an installed runner to GitLab. First create the runner in the UI (project, group, or Admin area, under CI/CD, Runners) or through the API. That is where you set its tags, description and whether it runs untagged jobs. GitLab then shows a **runner authentication token** that starts with `glrt-`. The older registration tokens are deprecated and scheduled for removal in GitLab 20.0; you still meet them in old scripts as `--registration-token`.

Register a Docker executor runner non-interactively:

```console
$ sudo gitlab-runner register --non-interactive --url "https://gitlab.example.com/" \
    --token "glrt-<token>" --executor docker --docker-image alpine:3.25 \
    --description "build-runner"
```

The executor decides how the runner isolates each job:

| Executor | Use |
| --- | --- |
| `docker` | One container per job. The usual choice. |
| `kubernetes` | One pod per job in a cluster. |
| `docker-autoscaler` | Docker jobs on cloud VMs that scale with demand. |
| `instance` | Autoscaled full VMs for jobs that need the whole machine. |
| `shell` | Runs jobs as the runner's user on the host. Simple, no isolation. |
| `ssh` | Runs jobs on a remote host over SSH. Among the least supported. |
| `custom` | Your own driver scripts. |

`shell`, `ssh`, `custom`, `virtualbox` and `parallels` are in maintenance mode: they receive security fixes but no new features. The `docker+machine` executor is deprecated; move to `docker-autoscaler`.

Tags route jobs to runners. A job runs only on a runner that carries every tag the job lists, and untagged jobs need a runner with **Run untagged jobs** turned on. For example, a job with `tags: [arm64, gpu]` waits until a runner tagged with both `arm64` and `gpu` is online.

List the runners registered on this host:

```console
$ sudo gitlab-runner list
```

Confirm the registered runners can still authenticate:

```console
$ sudo gitlab-runner verify
```

Check the service itself:

```console
$ sudo gitlab-runner status
```

Restart it after editing its configuration file:

```console
$ sudo gitlab-runner restart
```

Concurrency settings are in `/etc/gitlab-runner/config.toml`. The global `concurrent` setting caps jobs across all runners in the file, and a per-runner `limit` caps one runner. The runner's own log shows which jobs it picked up and why a clone failed. It is in the host's system journal.

Read the runner's log:

```console
$ sudo journalctl -u gitlab-runner
```

## Anatomy of `.gitlab-ci.yml`

With GitLab running and a runner connected, the next step is the pipeline file. Every pipeline starts from this one file. This compact example shows the keywords you use most; the numbered notes below it explain each one.

```yaml
stages: [build, test, deploy]            # <1>

default:                                  # <2>
  image: alpine:3.25
  interruptible: true

variables:                                # <3>
  APP_ENV: ci

build:
  stage: build
  script:
    - make build
  artifacts:                              # <4>
    paths: [dist/]
    expire_in: 1 week
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH

test:
  stage: test
  needs: [build]                          # <5>
  cache:                                  # <6>
    key:
      files: [go.sum]
    paths: [.cache/]
  script:
    - make test
  rules:                                  # <7>
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH

deploy:
  stage: deploy
  environment:
    name: production
    url: https://app.example.com
  script:
    - make deploy
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      when: manual                        # <8>
```

- `<1>` Stages run in order; jobs in one stage run in parallel.
- `<2>` Defaults apply to every job that does not override them. `image` is the container image each job runs in. `interruptible` lets a newer pipeline on the same branch cancel this one.
- `<3>` Top-level variables reach every job.
- `<4>` Artifacts upload to GitLab and pass to later jobs.
- `<5>` `needs` starts the job as soon as the named jobs finish, without waiting for the whole previous stage.
- `<6>` Cache is a best-effort speedup, keyed here on the lockfile's contents.
- `<7>` The first matching rule decides; no match means the job is left out of the pipeline. `build` carries the same rules as `test`, because `test` needs its artifact in every pipeline where `test` runs.
- `<8>` A manual gate: the pipeline waits for someone to start the job.

Validate the pipeline file in the current repository before pushing (install `glab` first, as [The `glab` CLI](#the-glab-cli) shows):

```console
$ glab ci lint
```

Lint checks the syntax only. Open a test merge request and confirm that `build` and `test` both appear in its pipeline.

## Rules That Decide Which Jobs Run

The example above used `rules` to keep `test` out of some pipelines. `rules` decide whether a job is added to a pipeline. GitLab evaluates them top to bottom, and the first match wins. A job with `rules` but no matching rule is left out. A job with no `rules` at all uses the default behavior, which leaves it out of merge request pipelines. Give jobs that depend on each other compatible rules, so a job never `needs` one that is missing from the pipeline.

Run a job only in merge request pipelines, and only when specific paths change:

```yaml
docs:
  script:
    - make docs
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
      changes:
        paths: [docs/**/*]
```

Leave a job out of tag pipelines and run it everywhere else:

```yaml
  rules:
    - if: $CI_COMMIT_TAG
      when: never
    - when: on_success
```

Beyond `if` and `changes`, `rules:exists` matches when named files exist in the repository, and `when: delayed` with `start_in` holds a job for a set time. Scheduled pipelines match `$CI_PIPELINE_SOURCE == "schedule"`.

`workflow:rules` work one level up: they decide whether a pipeline is created at all. This standard block creates pipelines for merge requests, the default branch and tags. It also prevents a duplicate branch pipeline for a branch with an open merge request:

```yaml
workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
    - if: $CI_COMMIT_TAG
```

The older `only` and `except` keywords still work, but you cannot combine them with `rules` in one job. Use `rules`.

## Variables

CI/CD variables carry settings and secrets into jobs as environment variables. They come from many places. When two sources define the same name, the source higher in this list wins:

1. Variables from a pipeline execution policy or scan execution policy (security policies linked to the project or to its group).
2. Variables entered when running a manual job.
3. Pipeline variables: the Run pipeline form, a schedule, the pipeline or trigger API, a push option, or an upstream pipeline.
4. Project variables set in Settings, CI/CD.
5. Group variables; the closest subgroup wins.
6. Instance variables.
7. Variables from `dotenv` report artifacts of jobs in `needs` or `dependencies`.
8. Variables in `.gitlab-ci.yml`: `rules:variables`, then job `variables`, then `workflow:rules:variables`, then top-level `variables`.
9. Deployment variables.
10. Predefined variables such as `CI_COMMIT_SHA`.

Variables set in the settings pages have three guards:

- **Protected** variables reach only pipelines on protected branches and protected tags.
- **Masked** variables show as `[MASKED]` in job logs. The value must be a single line with no spaces and at least 8 characters long. Masking hides the plain value only; a script that prints it encoded or escaped can still leak it.
- **Masked and hidden** variables are also unreadable in the settings page after you save them. You can choose this only when you create the variable.

A **file** type variable writes the value to a temporary file and sets the variable to that file's path. Tools such as `kubectl` and certificate-based clients expect a path, not the contents.

Create a protected, masked project variable through the API:

```console
$ curl -s -X POST -H "PRIVATE-TOKEN: <token>" "https://gitlab.example.com/api/v4/projects/42/variables" \
    -F key=DEPLOY_TOKEN -F value='<value>' -F protected=true -F masked=true
```

Create a file variable:

```console
$ curl -s -X POST -H "PRIVATE-TOKEN: <token>" "https://gitlab.example.com/api/v4/projects/42/variables" \
    -F key=KUBECONFIG_DATA -F value='<file-contents>' -F variable_type=file
```

A protected variable is empty in pipelines on unprotected branches, and GitLab gives no warning. This is a common cause of deploy jobs that fail only on feature branches.

The project's CI/CD setting **Minimum role to use pipeline variables** controls who may pass pipeline variables when starting a pipeline. It defaults to `maintainer` on GitLab Self-Managed and to `no_one_allowed` for new projects in new namespaces on GitLab.com.

:::caution
Setting `CI_DEBUG_TRACE: "true"` on a job prints every command it runs and exposes every variable and secret available to the job, masked ones included, in the job log. Only users with the Developer role or higher can view those logs, but delete the job log when you are done and rotate anything it printed.
:::

## Artifacts and Cache

Artifacts and cache both save files from a job, for different purposes. Artifacts are files uploaded to GitLab: the reliable way to pass results between jobs and to keep them for people to download. Cache is a per-runner speedup, such as downloaded dependencies, and a job may not find it. Never pass build outputs through cache. [The CI/CD Pipelines manual](/docs/pipelines/) explains the difference across systems.

This job keeps `dist/` without temporary files for one week. `when: always` uploads the artifacts even when the job fails, and `reports: junit` lets GitLab show test results in the merge request:

```yaml
build:
  script:
    - make build
  artifacts:
    paths: [dist/]
    exclude: [dist/**/*.tmp]
    expire_in: 1 week
    when: always
    reports:
      junit: report.xml
```

Later jobs download all artifacts from earlier stages by default. Restrict that to the jobs you name:

```yaml
deploy:
  dependencies: [build]
```

`needs: [build]` also downloads the artifacts of `build`, and starts the job early.

Key the cache on the lockfile, and set `policy: pull` in jobs that only read the cache and never update it:

```yaml
test:
  cache:
    key:
      files: [go.sum]
    paths: [.cache/]
    policy: pull
```

`expire_in` accepts values like `30 minutes`, `1 week` and `never`. By default, GitLab keeps the artifacts of the most recent successful pipeline on each ref even after they expire; a project setting turns that off.

## Reuse Configuration: Includes, Components and Templates

Large pipelines share configuration instead of copying it between projects. `include` pulls YAML in from other files. This example shows the four common sources:

- `local` is a file in the same repository.
- `project` is a file in another project, at a branch, tag or commit.
- `remote` is a file at a public URL.
- `template` is a template that ships with GitLab.

```yaml
include:
  - local: ci/common.yml
  - project: platform/ci-templates
    ref: main
    file: templates/build.yml
  - remote: https://ci.example.com/templates/scan.yml
  - template: Jobs/SAST.gitlab-ci.yml
```

A **CI/CD component** is a reusable, versioned unit of pipeline configuration with declared inputs, published from a project and listed in the CI/CD Catalog. Prefer a component over a raw `include: project` when the shared configuration needs versions and parameters. Use one by its full path and version:

```yaml
include:
  - component: $CI_SERVER_FQDN/my-org/security-components/secret-detection@1.0.0
    inputs:
      stage: build
```

The version can be a tag, a full commit SHA, or `~latest` for the newest catalog release. Pin a tag or SHA in production pipelines.

Reuse a hidden job (a job whose name starts with a dot, which never runs on its own) with `extends`. Keys merge, and the extending job wins:

```yaml
.go-job:
  image: golang:1.27
  before_script:
    - go mod download

test:
  extends: .go-job
  script:
    - go test ./...
```

`extends` replaces a whole list, such as `script`, instead of combining two lists. To insert another job's lines into a list, use `!reference`:

```yaml
.setup:
  script:
    - make deps

test:
  script:
    - !reference [.setup, script]
    - make test
```

## Environments and Deployments

Once a pipeline builds and tests, the last jobs deploy. An **environment** is a named deployment target, such as `staging` or `production`. Jobs with an `environment` keyword create deployments that GitLab tracks per environment, with history and a rollback button in the UI:

```yaml
deploy-staging:
  stage: deploy
  environment:
    name: staging
    url: https://staging.example.com
  script:
    - make deploy ENV=staging

deploy-production:
  stage: deploy
  environment:
    name: production
    url: https://app.example.com
  script:
    - make deploy ENV=production
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
      when: manual
```

`when: manual` is the deployment gate. A protected environment also restricts who may start the job. Adding `resource_group: production` to a job runs its deployments one at a time, so two pipelines never deploy at once. When a GitOps controller does the deploying, the pipeline's job ends at pushing an image and a manifest change; see [the Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/).

## The `glab` CLI

`glab` covers merge requests and pipelines from the terminal. Install it from your package manager or from the releases on its project page.

Sign in once per GitLab instance. You need a personal access token with at least the `api` and `write_repository` scopes; create one in your user settings under Access tokens, and save it to a file.

Authenticate against a self-managed instance with the token read from that file:

```console
$ glab auth login --hostname gitlab.example.com --stdin < token.txt
```

Create a merge request, with title and description filled from the commits:

```console
$ glab mr create --fill
```

List open merge requests:

```console
$ glab mr list
```

Merge one, squashing commits and deleting the source branch. If a pipeline is still running, `glab` sets the merge request to merge automatically when it succeeds, because `--auto-merge` defaults to true:

```console
$ glab mr merge 123 --squash --remove-source-branch
```

Show the current branch's latest pipeline in an interactive view:

```console
$ glab ci view
```

Print the pipeline status:

```console
$ glab ci status
```

Stream a job log live. With no argument it asks you to pick a job; a job ID or name also works:

```console
$ glab ci trace lint
```

Retry a failed job:

```console
$ glab ci retry lint
```

Run a new pipeline on a branch with a variable, in `key:value` form:

```console
$ glab ci run -b main --variables-env APP_ENV:staging
```

## The REST API With `curl`

Scripts and other systems drive GitLab through the REST API under `/api/v4`, which covers everything the UI does. Authenticate with the `PRIVATE-TOKEN` header and a personal access token with the `api` scope. Address projects by numeric ID or by URL-encoded path (`group%2Fproject`).

List recent pipelines:

```console
$ curl -s -H "PRIVATE-TOKEN: <token>" "https://gitlab.example.com/api/v4/projects/42/pipelines?per_page=5"
```

Get one pipeline's status:

```console
$ curl -s -H "PRIVATE-TOKEN: <token>" "https://gitlab.example.com/api/v4/projects/42/pipelines/1234" | jq .status
```

Trigger a pipeline with a pipeline trigger token (create the token under Settings, CI/CD, Pipeline trigger tokens). Passing variables needs the minimum role described in [Variables](#variables):

```console
$ curl -s -X POST -F token='<trigger-token>' -F ref=main \
    -F "variables[APP_ENV]=staging" \
    "https://gitlab.example.com/api/v4/projects/42/trigger/pipeline"
```

List a pipeline's jobs with their statuses:

```console
$ curl -s -H "PRIVATE-TOKEN: <token>" "https://gitlab.example.com/api/v4/projects/42/pipelines/1234/jobs" | jq '.[] | {name, status}'
```

Retry one job:

```console
$ curl -s -X POST -H "PRIVATE-TOKEN: <token>" "https://gitlab.example.com/api/v4/projects/42/jobs/<job-id>/retry"
```

Download the newest artifact archive from a ref, by job name:

```console
$ curl -s -L -H "PRIVATE-TOKEN: <token>" -o artifacts.zip \
    "https://gitlab.example.com/api/v4/projects/42/jobs/artifacts/main/download?job=build"
```

## Container Registry

Each project can have its own container image registry, so pipelines can build an image and push it next to the code. [The Docker manual](/docs/docker/) covers building images, and [the Harbor manual](/docs/harbor/) covers a standalone registry.

A CI job gets short-lived registry credentials in `$CI_REGISTRY_USER` and `$CI_REGISTRY_PASSWORD`, valid only while the job runs. Log in from a CI job with them:

```console
$ echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
```

Log in from a workstation with a personal access token (scope `read_registry`, plus `write_registry` to push):

```console
$ docker login registry.example.com
```

Image names start at the project path and may add up to two more levels below it:

| Valid Push Paths |
| --- |
| `registry.example.com/group/project:tag` |
| `registry.example.com/group/project/image:tag` |
| `registry.example.com/group/project/cache/image:tag` |

In a job, `$CI_REGISTRY_IMAGE` is the project's registry path; push to `$CI_REGISTRY_IMAGE:$CI_COMMIT_SHORT_SHA`.

Old image tags fill storage. A cleanup policy deletes them on a schedule (Settings, Packages and registries). Set one through the API. This example keeps the 10 newest tags per image, deletes the rest once they are older than 30 days, and runs weekly:

```console
$ curl -s -X PUT -H "PRIVATE-TOKEN: <token>" -H "Content-Type: application/json" \
    -d '{"container_expiration_policy_attributes":{"enabled":true,"cadence":"7d","keep_n":10,"older_than":"30d","name_regex":".*"}}' \
    "https://gitlab.example.com/api/v4/projects/42"
```

`cadence` accepts `1d`, `7d`, `14d`, `1month` and `3month`; `keep_n` accepts 1, 5, 10, 25, 50 or 100. Add `name_regex_keep` to protect tags such as `.*-main`.

## Self-Managed Administration

Running GitLab yourself means you own its health, backups and upgrades. The Linux package bundles every service (PostgreSQL, Redis, Gitaly, Puma, Sidekiq and others) and manages them with `gitlab-ctl`. The commands in this section run on the host of a Linux package install. On the Docker Compose install, run the same `gitlab-ctl`, `gitlab-rake` and `gitlab-backup` commands inside the container: put `docker compose exec gitlab` in place of `sudo`. Paths such as `/etc/gitlab` and `/var/opt/gitlab` are then inside the container's volumes, not on the host.

Show the state of every bundled service:

```console
$ sudo gitlab-ctl status
```

Apply changes made in `/etc/gitlab/gitlab.rb`:

```console
$ sudo gitlab-ctl reconfigure
```

Restart every service; add a service name to restart only that one:

```console
$ sudo gitlab-ctl restart
```

Follow the application log while reproducing a problem:

```console
$ sudo gitlab-ctl tail gitlab-rails
```

Print versions and component information:

```console
$ sudo gitlab-rake gitlab:env:info
```

Run the built-in self checks:

```console
$ sudo gitlab-rake gitlab:check SANITIZE=true
```

Verify that the secrets file can decrypt the database's encrypted columns:

```console
$ sudo gitlab-rake gitlab:doctor:secrets
```

### Back Up and Restore

A backup archive holds GitLab's database, Git repositories and the data GitLab stores on the local filesystem, such as uploads. Blobs kept in external object storage, including registry data stored there, are not in the archive; if you configured object storage, back it up with your storage provider and record a restore point consistent with the archive. Create a backup. It lands in `/var/opt/gitlab/backups` unless `gitlab_rails['backup_path']` says otherwise:

```console
$ sudo gitlab-backup create
```

On a busy host, use the copy strategy to avoid `file changed as we read it` failures. It copies data to a temporary location first, so it needs free disk space up to the size of the data again:

```console
$ sudo gitlab-backup create STRATEGY=copy
```

:::caution
The backup does not include the configuration directory `/etc/gitlab`, which holds `gitlab-secrets.json` and `gitlab.rb`, or the TLS and SSH keys and certificates. Without the secrets file, a restored database cannot decrypt its encrypted values. Back these up separately, to a different location than the archive.
:::

On the Helm chart, backups run from the Toolbox pod with `kubectl exec <toolbox-pod> -it -- backup-utility`, and the Rails secrets are also left out of the archive and must be saved separately. The chart's backup and restore documentation, linked in [Sources](#sources), has the full procedure, including how the chart handles its object storage buckets.

A restore needs a target running exactly the same GitLab version and edition (CE or EE) as the backup. The backup ID is the archive name without `_gitlab_backup.tar`.

If the instance uses external object storage, restore those buckets to the matching restore point before you restore the archive. Copy the archive into the backups directory:

```console
$ sudo cp <backup-id>_gitlab_backup.tar /var/opt/gitlab/backups/
```

Give it to the `git` user, which runs the restore:

```console
$ sudo chown git:git /var/opt/gitlab/backups/<backup-id>_gitlab_backup.tar
```

Stop the two services that write to the database. Stop Puma:

```console
$ sudo gitlab-ctl stop puma
```

Stop Sidekiq:

```console
$ sudo gitlab-ctl stop sidekiq
```

:::caution
Restore overwrites the live database and repositories with the backup's contents. Anything created since that backup is gone.
:::

Restore by backup ID:

```console
$ sudo gitlab-backup restore BACKUP=<backup-id>
```

Copy the original `gitlab-secrets.json` back into `/etc/gitlab/`, then apply the configuration:

```console
$ sudo gitlab-ctl reconfigure
```

Start every service:

```console
$ sudo gitlab-ctl start
```

Finish with `sudo gitlab-rake gitlab:check SANITIZE=true` and `sudo gitlab-rake gitlab:doctor:secrets`, shown above, to confirm the instance is healthy and can read its encrypted data. [The Backup and Recovery manual](/docs/backup_recovery/) covers testing restores as a routine.

### Upgrade Along the Supported Path

GitLab upgrades must pass through **required upgrade stops**: versions you must install, and let finish their background migrations, before going further. Background migrations are database changes that GitLab runs in batches after an upgrade, while the instance keeps serving. Since GitLab 17.5 the stops follow a fixed pattern at x.2, x.5, x.8 and x.11; for GitLab 19 they are 19.2, 19.5, 19.8 and 19.11. For example, a jump from 18.7 to 19.6 goes 18.7, 18.8, 18.11, 19.2, 19.5, 19.6. Plan the route with GitLab's Upgrade Path tool, linked in [Sources](#sources), and take a backup before each step.

Check that batched background migrations have finished before each next step (on 18.8 and earlier the task is `gitlab:background_migrations:status`):

```console
$ sudo gitlab-rake gitlab:background_migrations:list
```

## Failure Modes and Fixes

Each entry is named by what you see. It gives the likely causes, most likely first, the command that tells them apart, and the fix.

### Toolbox or Migrations Pod Crash Loops After a Helm Install

The `gitlab-toolbox` pod or the `-migrations` Job pod crash loops right after `helm install`, and `kubectl get pods -n gitlab` never reaches a steady state. Likely causes, in order: the external PostgreSQL host in `global.psql.host` is unreachable from the cluster, the password Secret's key does not match `global.psql.password.key`, or the database does not exist yet. Read the pod's own error, which names the connection it tried:

```console
$ kubectl logs -n gitlab job/gitlab-migrations
```

Confirm the Secret has the key the chart expects:

```console
$ kubectl get secret gitlab-postgres -n gitlab -o jsonpath='{.data}'
```

Fix the host or the Secret key, or create the database. Then let Helm retry the Job on the next `helm upgrade` instead of deleting pods by hand.

### Compose Container Stays Unhealthy After First Start

`docker compose ps` shows the container as `starting` or `unhealthy`. Likely causes, in order: the first `gitlab-ctl reconfigure` has not finished yet, the host is short of memory, or `external_url` names a port that does not match the published port. Read the container log, which shows reconfigure progress and errors:

```console
$ docker compose logs -f gitlab
```

Fix: wait while reconfigure still prints progress. If the log shows processes killed for lack of memory, give the host more memory. If the port in `external_url` differs from the port in `ports`, make them match and run `docker compose up -d` again.

### No Pipeline Appears After a Push

You push and no pipeline appears. Likely causes, in order: no `workflow:rules` entry matches the push, the commit message contains `[skip ci]` or `[ci skip]`, or the push used the `ci.skip` push option. Lint the configuration first:

```console
$ glab ci lint
```

Then check `workflow:rules`: a push that matches no workflow rule creates no pipeline, and GitLab shows no message. Inside jobs, a pipeline needs at least one job that survives its rules, and `rules` and `only`/`except` cannot be combined in one job. For merge request pipelines, jobs must match `$CI_PIPELINE_SOURCE == "merge_request_event"`. Check the last commit message for a skip keyword with `git log -1`.

### Job Stuck Pending

The job sits in pending with a message that it is stuck because no online runner can run it. Likely causes, in order: no runner carries every tag the job lists, the job is untagged and no runner runs untagged jobs, or the matching runner is offline or busy. Compare the job's tags with the runners' tags. List the runners on the host:

```console
$ sudo gitlab-runner list
```

Fix: add the missing tag to a runner (in the runner's settings in the UI), turn on **Run untagged jobs**, or drop the tag from the job. If tags match, the runner is busy or offline: run `sudo gitlab-runner verify`, and raise `concurrent` or the per-runner `limit` in `/etc/gitlab-runner/config.toml` before restarting the runner.

### Insufficient Permissions to Set Pipeline Variables

A manual run, schedule, trigger or `glab ci run` that passes variables fails with `Insufficient permissions to set pipeline variables`. Your role is below the project's **Minimum role to use pipeline variables**. Fix: move the value into a project or group variable, pass it as a pipeline input (`spec:inputs`) instead, or have an Owner lower the minimum role.

### Deploy Job Fails Only on Feature Branches

A deploy or publish job works on the default branch but fails on other branches with an empty token or a login error. The likely cause is a **protected** variable, which is empty on unprotected branches. Print whether the variable is set, without printing its value, by adding this line to the job's `script`:

```console
$ test -n "$DEPLOY_TOKEN" && echo set || echo empty
```

Fix: run the job only on protected branches with `rules`, protect the branch, or remove the protection from the variable if the value is safe on every branch.

### Cache Misses on a Different Runner

Jobs rebuild dependencies although an earlier job saved the cache. Cache is stored on each runner's host by default, so a job that lands on another runner finds nothing. Confirm which runner each job used in the header of its log. Fix: configure a shared cache in S3-compatible object storage in each runner's `config.toml` (the `[runners.cache]` section), or pin the cache-heavy jobs to one runner with tags.

### Artifact Upload Fails as Too Large

Upload fails with `too large archive`. The ceiling is the instance's maximum artifacts size (Admin area, Settings, CI/CD), which can be overridden per group and per project. Check what a job actually packaged, from an archive downloaded as in [The REST API With `curl`](#the-rest-api-with-curl):

```console
$ unzip -l artifacts.zip
```

Fix: shrink `artifacts:paths`, add `exclude`, or raise the limit.

### Registry Authentication Fails in CI

Pushes from CI fail with `denied: access forbidden` or a 401. Likely causes, in order: the job logs in with a personal token or stale credentials, the job pulls from another project that has not allowed it, or the image path is outside the project's registry namespace. Log in with the job's token pair, not a personal token:

```console
$ echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
```

Pulling from another project's registry fails until that project adds yours to its job token allowlist under Settings, CI/CD, Job token permissions. Pushes to a path outside the project's own registry namespace are always denied; push to a path under `$CI_REGISTRY_IMAGE`.

### Pages Return Error 500 After an Upgrade

Pages return 500 and the log blames missing columns or tables. Likely causes: database migrations did not run, background migrations have not finished, or you skipped a required upgrade stop. Check for pending database migrations:

```console
$ sudo gitlab-rake db:migrate:status
```

Check batched background migrations:

```console
$ sudo gitlab-rake gitlab:background_migrations:list
```

Let background migrations finish before the next upgrade step. Running reconfigure again reruns anything the package upgrade missed:

```console
$ sudo gitlab-ctl reconfigure
```

If you skipped a required upgrade stop, stop further upgrades and check GitLab's recovery guidance for your current migration state. Do not install the older package against the newer database: its migrations may already have run. If you must roll back, restore the matching pre-upgrade backup and configuration onto the exact original version and edition, then follow the supported stops in [Upgrade Along the Supported Path](#upgrade-along-the-supported-path).

### Error 500 on CI/CD Settings After a Restore

After a restore, the CI/CD settings pages, runners or variables return 500, while the rest of the site works. The likely cause is that `/etc/gitlab/gitlab-secrets.json` does not match the restored database, so GitLab cannot decrypt its encrypted columns. Confirm it:

```console
$ sudo gitlab-rake gitlab:doctor:secrets
```

Fix: copy the `gitlab-secrets.json` saved with the original instance into `/etc/gitlab/`, then run `sudo gitlab-ctl reconfigure` and `sudo gitlab-ctl restart`. If that file is lost, the encrypted values (CI/CD variables, runner tokens and similar) cannot be recovered and must be set again.

### Job Fails While Cloning the Repository

Jobs fail in the clone step with authentication or name resolution errors. Likely causes: the runner's token is no longer valid, or the runner cannot reach the URL GitLab gives it. Verify the runner's token:

```console
$ sudo gitlab-runner verify
```

If the error shows a wrong or unreachable URL (common when GitLab's external URL differs from what runners can reach), set `clone_url` in that runner's section of `/etc/gitlab-runner/config.toml` and restart the runner. A runner deleted in the UI keeps failing until you create it again and register with a fresh `glrt-` token.

### Push to a Protected Branch Is Rejected

Push fails with `You are not allowed to push code to protected branches on this project.` Check who may push under Settings, Repository, Protected branches. Fix: merge through a merge request instead, or have a Maintainer change **Allowed to push and merge** for that branch. Force pushes stay blocked unless the protection explicitly allows them.

## Quick Reference

| Task | Command or Keyword |
| --- | --- |
| Install with Helm | `helm install gitlab gitlab/gitlab --version 10.6.4 -n gitlab --create-namespace -f values.yaml` |
| Install with Compose | `docker compose up -d` |
| Initial root password (Helm) | `kubectl get secret gitlab-gitlab-initial-root-password -n gitlab -o jsonpath='{.data.password}' \| base64 --decode` |
| Initial root password (Compose) | `docker compose exec gitlab grep 'Password:' /etc/gitlab/initial_root_password` |
| Readiness check (on the GitLab host) | `curl -sf 'http://localhost:<port>/-/readiness?all=1'` |
| Register a runner | `sudo gitlab-runner register --non-interactive --url <url> --token glrt-<token> --executor docker` |
| Check runner authentication | `sudo gitlab-runner verify` |
| Runner log | `sudo journalctl -u gitlab-runner` |
| Validate `.gitlab-ci.yml` | `glab ci lint` |
| Decide whether a pipeline exists | `workflow:rules` |
| Decide whether a job runs | `rules:` with `if`, `changes`, `exists` |
| Start a job early | `needs: [<job>]` |
| Manual gate | `when: manual` |
| Run deployments one at a time | `resource_group: <name>` |
| Reuse versioned configuration | `include: - component: <fqdn>/<project>/<component>@<version>` |
| Insert another job's lines | `!reference [<job>, <key>]` |
| Show pipeline status | `glab ci status` |
| Follow a job log | `glab ci trace <job>` |
| Run a pipeline with a variable | `glab ci run -b <branch> --variables-env <key>:<value>` |
| Create a merge request | `glab mr create --fill` |
| Apply `gitlab.rb` changes | `sudo gitlab-ctl reconfigure` |
| Health check | `sudo gitlab-rake gitlab:check SANITIZE=true` |
| Check secrets can decrypt | `sudo gitlab-rake gitlab:doctor:secrets` |
| Back up | `sudo gitlab-backup create` |
| Back up a busy host | `sudo gitlab-backup create STRATEGY=copy` |
| Restore | `sudo gitlab-backup restore BACKUP=<backup-id>` |
| Background migrations | `sudo gitlab-rake gitlab:background_migrations:list` |

| Fact | Value |
| --- | --- |
| Runner authentication token prefix | `glrt-` |
| Registration tokens | Deprecated; removal planned for GitLab 20.0 |
| `glab` token scopes | `api` and `write_repository` |
| Masked variable minimum length | 8 characters, single line, no spaces |
| Skip a pipeline | `[skip ci]` or `[ci skip]` in the commit message |
| Required upgrade stops for GitLab 19 | 19.2, 19.5, 19.8, 19.11 |
| Files the backup leaves out | `/etc/gitlab/gitlab-secrets.json`, `/etc/gitlab/gitlab.rb` |

## Sources

- [GitLab 19.6 release notes](https://docs.gitlab.com/releases/19/gitlab-19-6-released/): the release, its date and the Runner 19.6 changes.
- [GitLab Helm chart](https://docs.gitlab.com/charts/) and [chart quickstart](https://docs.gitlab.com/charts/quickstart/): the official `gitlab/gitlab` chart, its repository and the minimal install flags.
- [Bundled chart migration](https://docs.gitlab.com/charts/installation/migration/bundled_chart_migration/) and [external object storage](https://docs.gitlab.com/charts/advanced/external-object-storage/): why chart v10.0.0 requires external PostgreSQL, Redis and object storage, and the `registry.storage` keys.
- [Back up a chart installation](https://docs.gitlab.com/charts/backup-restore/backup/): `backup-utility` in the Toolbox pod and saving the Rails secrets separately.
- [GitLab Runner Helm chart](https://charts.gitlab.io/): the separate `gitlab/gitlab-runner` chart for Kubernetes executor runners.
- [Install GitLab in a Docker container](https://docs.gitlab.com/install/docker/installation): the official Compose example, `GITLAB_OMNIBUS_CONFIG`, the image tag pattern and the initial root password file.
- [GitLab health check endpoints](https://docs.gitlab.com/administration/monitoring/health_check/): `/-/readiness`, `/-/liveness` and `/-/health`.
- [CI/CD YAML syntax reference](https://docs.gitlab.com/ci/yaml/): every `.gitlab-ci.yml` keyword in this manual.
- [Specify when jobs run with rules](https://docs.gitlab.com/ci/jobs/job_rules/): jobs with no `rules` default to `except: merge_requests`.
- [CI/CD pipelines](https://docs.gitlab.com/ci/pipelines/): skipping a pipeline with `[skip ci]` and the `ci.skip` push option.
- [CI/CD variables](https://docs.gitlab.com/ci/variables/): precedence, protected, masked and hidden variables, file variables, and the minimum role for pipeline variables.
- [Variables troubleshooting](https://docs.gitlab.com/ci/variables/variables_troubleshooting/): `CI_DEBUG_TRACE` and its exposure of secrets.
- [CI/CD components](https://docs.gitlab.com/ci/components/): `include: component`, versions and inputs.
- [Registering runners](https://docs.gitlab.com/runner/register/) and [the new runner creation workflow](https://docs.gitlab.com/ci/runners/new_creation_workflow/): `glrt-` tokens and the planned removal of registration tokens in GitLab 20.0.
- [Installing GitLab Runner from the package repository](https://docs.gitlab.com/runner/install/linux-repository/) and [executors](https://docs.gitlab.com/runner/executors/): install steps and executor support status.
- [GitLab CLI (`glab`) reference](https://docs.gitlab.com/cli/) and [`glab` authentication](https://docs.gitlab.com/cli/authentication/): `auth login`, the required token scopes, `mr merge`, `ci run` and the other commands shown.
- [REST API](https://docs.gitlab.com/api/rest/): authentication and project addressing.
- [CI/CD job token](https://docs.gitlab.com/ci/jobs/ci_job_token/): the job token allowlist and registry access.
- [Reduce container registry storage](https://docs.gitlab.com/user/packages/container_registry/reduce_container_registry_storage/): cleanup policy attributes and allowed values.
- [Back up GitLab](https://docs.gitlab.com/administration/backup_restore/backup_gitlab/) and [restore GitLab](https://docs.gitlab.com/administration/backup_restore/restore_gitlab/): `STRATEGY=copy`, what the backup omits, and the restore order.
- [Roll back to an earlier GitLab version](https://docs.gitlab.com/update/package/downgrade/): rollback requires a backup made on the exact version and edition you return to.
- [Upgrade paths](https://docs.gitlab.com/update/upgrade_paths/) and the [Upgrade Path tool](https://gitlab-com.gitlab.io/support/toolbox/upgrade-path/): required upgrade stops.
- [Background migrations](https://docs.gitlab.com/update/background_migrations/): the `list` task and its older `status` name.

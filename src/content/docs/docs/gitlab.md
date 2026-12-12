---
title: "GitLab Field Manual"
description: "Write GitLab 19.6 pipelines, run and register runners, drive GitLab from glab and the REST API, and back up and upgrade a self-managed instance."
sidebar:
  label: "GitLab"
  order: 55
---

Download the [GitLab PDF](/field-manuals/gitlab.pdf) for offline use, the [EPUB](/field-manuals/epub/gitlab.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#gitlab-field-manual).

## About This Manual

This manual covers daily GitLab work from a terminal: the `.gitlab-ci.yml` pipeline file, runners, the `glab` command-line tool, the REST API, the container registry, and backing up and upgrading a self-managed instance. It is for an engineer who writes pipelines or runs GitLab. It assumes you know Git ([the Git manual](/docs/git/)) and the general ideas of CI/CD, which [the CI/CD Pipelines manual](/docs/pipelines/) teaches across systems; this manual covers how GitLab implements them. Code review practice is in [the Reviewing Pull Requests manual](/docs/pr_review/).

The manual was checked against the official GitLab documentation on 2026-12-12 and written against **GitLab 19.6**, released 2026-11-19 (patch releases through 19.6.3), **GitLab Runner 19.6**, and **`glab` 1.138.0**. [Deploy GitLab](#deploy-gitlab) also pins the official Helm chart, `gitlab/gitlab` **10.6.4**, which installs GitLab 19.6.3. Self-managed commands assume the Linux package installation, formerly called Omnibus. Examples use `https://gitlab.example.com`, project ID `42`, and `<token>` for a personal access token.

## What It Is

GitLab is one application for the whole delivery path of a project: Git repository hosting, merge requests (GitLab's name for pull requests), issues, CI/CD pipelines, a container and package registry, and deployment environments. You use it as the hosted service GitLab.com, or run it yourself as GitLab Self-Managed.

CI/CD in GitLab has three parts:

- The **pipeline file**, `.gitlab-ci.yml` in the repository root, describes jobs: named units of work, each a list of shell commands.
- The **GitLab server** reads that file on every push, merge request or schedule, and creates a **pipeline**: the set of jobs that apply to that event, grouped into ordered **stages**.
- **GitLab Runner** is a separate program, installed wherever you want jobs to run. It asks the server for work, runs each job with an **executor** (for example, in a fresh Docker container), and sends back the log and any files the job saves.

A concrete example: you push a branch and open a merge request. GitLab reads `.gitlab-ci.yml`, creates a pipeline with `build`, `test` and `deploy` jobs, and queues them. A runner whose tags match picks up `build`, runs `make build` in a container, and uploads `dist/` as an artifact. `test` then runs with that artifact. `deploy` waits for someone to click it.

`glab` is GitLab's official command-line tool. It does from the terminal what the web interface does: merge requests, pipelines, job logs and configuration checks.

## Deploy GitLab

GitLab Self-Managed runs as either a Kubernetes release or a single Docker container; which one fits depends on whether you already operate a cluster. Kubernetes has one official path, the Helm chart; GitLab ships no plain manifests of its own, because the chart's templates are what the project tests and documents. Docker Compose is the project's own path for a single host.

### On Kubernetes With Helm

Choose Helm when you already run a Kubernetes cluster and want GitLab's own components (Gitaly, Puma, Sidekiq, the registry) managed as one release. The project publishes the official chart, [`gitlab/gitlab` on charts.gitlab.io](https://charts.gitlab.io/), maintained by GitLab itself; its version numbering tracks the application version through a published mapping, not a shared major number. Chart **10.6.4** installs **GitLab 19.6.3**, the patch this manual is written against. Add the repository and update it:

```console
$ helm repo add gitlab https://charts.gitlab.io/
```

```console
$ helm repo update gitlab
```

Since chart v10.0.0 the bundled PostgreSQL, Redis and MinIO subcharts are gone; the chart only runs GitLab's own application components and expects PostgreSQL, Redis and S3-compatible object storage you already run (see the [Databases Field Manual](/docs/databases/) and the [Object Storage Field Manual](/docs/object_storage/)). Create the two application Secrets the chart reads by name, and a separate one for the container registry, which configures its storage independently of the rest of the application:

```console
$ kubectl create secret generic gitlab-postgres -n gitlab --from-literal=password='<password>'
```

```console
$ kubectl create secret generic gitlab-redis -n gitlab --from-literal=password='<password>'
```

Save the connection details for the application's object storage (artifacts, LFS, uploads and packages), pointing at the S3-compatible endpoint from the Object Storage Field Manual:

```yaml
# object-storage.yaml
provider: AWS
region: us-east-1
endpoint: https://object-storage.example.test
aws_access_key_id: <access-key>
aws_secret_access_key: <secret-key>
path_style: true
```

```console
$ kubectl create secret generic gitlab-object-storage -n gitlab --from-file=connection=object-storage.yaml
```

Save the registry's own storage driver configuration; it uses the registry's native format, not the `appConfig.object_store` form above:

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

```console
$ kubectl create secret generic registry-storage -n gitlab --from-file=config=registry-storage.yaml
```

Save the settings a lab actually changes. Point `global.hosts.domain` at a real DNS name you control, because the chart issues certificates and builds URLs from it, and point the database and cache hosts at the services you already run:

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
  install: false        # Register runners separately; see Runners below.
```

Install the chart, pinned to the version that matches the GitLab release in this manual:

```console
$ helm install gitlab gitlab/gitlab --version 10.6.4 --namespace gitlab --create-namespace -f values.yaml
```

Confirm every component came up; a first install takes several minutes while migrations run against the external database:

```console
$ kubectl get pods -n gitlab
```

Read the generated `root` password once the Toolbox pod finishes migrations:

```console
$ kubectl get secret gitlab-gitlab-initial-root-password -n gitlab -o jsonpath='{.data.password}' | base64 --decode
```

GitLab Runner has its own chart in the same repository, [`gitlab/gitlab-runner`](https://charts.gitlab.io/), for registering Kubernetes executor runners against this instance or against GitLab.com; [Runners](#runners) covers registration and tags, which apply the same way regardless of chart or package install.

### On Kubernetes With Manifests

Skip hand-written manifests: the Helm chart is the only Kubernetes install GitLab documents and tests, and reproducing its Gitaly StatefulSet, Puma and Sidekiq Deployments, and the dozen Secrets and ConfigMaps it generates by hand would only trail the chart's own templates.

### With Docker Compose

Choose Compose for a single host without Kubernetes; this is the path the Linux package install elsewhere in this manual replaces when you prefer containers to a system package. The official image bakes in every bundled service the same way the package does, configured through one block of Omnibus settings. Omnibus derives nginx's listen port from `external_url`, so the URL below names the published port directly; a plain `http://` scheme also skips the built-in Let's Encrypt flow a `https://` URL would trigger, which cannot complete for a lab domain nobody can resolve:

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

Use `gitlab/gitlab-ee:19.6.3-ee.0` instead if you hold an Enterprise license; both tags publish on the same schedule. Bring the container up; the first start takes several minutes to run `gitlab-ctl reconfigure` on its own:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Confirm the application answers, including its dependent services:

```console
$ docker compose exec gitlab curl -sf 'http://localhost:8929/-/readiness?all=1'
```

These three paths are a lab starting point. Before production, move the generated root password and OAuth secrets into a secret store (see the [Secrets Field Manual](/docs/secrets/)), put real TLS in front of the HTTPS port (see the [TLS and Certificates Field Manual](/docs/tls_certificates/)), and move PostgreSQL, Redis and object storage to services you back up and scale independently of the GitLab release itself; [Self-Managed Administration](#self-managed-administration) covers backup either way.

## Anatomy of `.gitlab-ci.yml`

Every pipeline starts from one file. This compact example shows the keywords you use most; the numbered notes below it explain each one.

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
- `<2>` Defaults apply to every job that does not override them. `interruptible` lets a newer pipeline cancel this one.
- `<3>` Top-level variables reach every job.
- `<4>` Artifacts upload to GitLab and pass to later jobs.
- `<5>` `needs` starts the job as soon as the named jobs finish, without waiting for the whole previous stage.
- `<6>` Cache is a best-effort speedup, keyed here on the lockfile's contents.
- `<7>` The first matching rule decides; no match means the job is left out of the pipeline.
- `<8>` A manual gate: the pipeline waits for someone to start the job.

Validate the pipeline file in the current repository before pushing:

```console
$ glab ci lint
```

## Rules That Decide Which Jobs Run

`rules` decide whether a job is added to a pipeline. They are evaluated top to bottom and the first match wins; a job with `rules` but no matching rule is left out. A job with no `rules` at all runs in every pipeline.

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

`workflow:rules` work one level up: they decide whether a pipeline is created at all. This standard block creates pipelines for merge requests, the default branch and tags, and avoids a duplicate branch pipeline for a branch with an open merge request:

```yaml
workflow:
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
    - if: $CI_COMMIT_TAG
```

The older `only` and `except` keywords still work, but cannot be combined with `rules` in one job. Use `rules`.

## Variables

CI/CD variables carry settings and secrets into jobs as environment variables. They come from many places, and when two sources define the same name, the higher one in this list wins:

1. Variables from a pipeline execution policy or scan execution policy.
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

A **file** type variable writes the value to a temporary file and sets the variable to that file's path, which is what tools such as `kubectl` and certificate-based clients expect.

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

A protected variable is empty in pipelines on unprotected branches. That silent emptiness is a common cause of deploy jobs that fail only on feature branches.

Who may pass pipeline variables when starting a pipeline is controlled by **Minimum role to use pipeline variables** in the project's CI/CD settings. It defaults to `maintainer` on GitLab Self-Managed and to `no_one_allowed` for new projects in new namespaces on GitLab.com.

:::caution
Setting `CI_DEBUG_TRACE: "true"` on a job prints every command it runs and exposes every variable and secret available to the job, masked ones included, in the job log. Only users with the Developer role or higher can view those logs, but delete the job log when you are done and rotate anything it printed.
:::

## Artifacts and Cache

Artifacts and cache both save files from a job, for different purposes. Artifacts are the reliable contract between jobs and with GitLab. Cache is a per-runner speedup that may miss. Never pass build outputs through cache. [The CI/CD Pipelines manual](/docs/pipelines/) explains the distinction across systems.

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

Cache with a key tied to the lockfile, pull-only in jobs that never write it:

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

Large pipelines share configuration rather than copying it. `include` pulls YAML in from other files and projects:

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

Reuse a hidden job (a name that starts with a dot) with `extends`. Keys merge, and the extending job wins:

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

Splice specific lines from another job with `!reference`, which `extends` cannot do for list items:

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

An **environment** is a named deployment target, such as `staging` or `production`. Jobs with an `environment` keyword create deployments that GitLab tracks per environment, with history and a rollback button in the UI:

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

`when: manual` is the deployment gate, and a protected environment also restricts who may start it. Adding `resource_group: production` to a job serializes deployments, so two pipelines never deploy at once. When a GitOps controller does the deploying, the pipeline's job ends at pushing an image and a manifest change; see [the Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/).

## Runners

Jobs run only where a runner picks them up, so a project needs at least one available runner. GitLab.com provides hosted runners; on Self-Managed, or for your own hardware, you install GitLab Runner yourself.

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

Tags route jobs to runners. A job runs only on a runner that carries every tag the job lists, and untagged jobs need a runner with **Run untagged jobs** turned on.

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

Concurrency lives in `/etc/gitlab-runner/config.toml`: the global `concurrent` setting caps jobs across all runners in the file, and a per-runner `limit` caps one runner. The runner's own log (which jobs it picked up, why a clone failed) is in the host's system journal; `sudo journalctl -u gitlab-runner` shows it.

## The `glab` CLI

`glab` covers merge requests and pipelines from the terminal. Install it from your package manager or from the releases on its project page, then sign in once per GitLab instance.

Authenticate against a self-managed instance with a token read from a file:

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

Stream a job log live; with no argument it prompts you to pick a job, and a job ID or name works too:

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

Everything the UI does is also in the REST API under `/api/v4`, which is how scripts and other systems drive GitLab. Authenticate with the `PRIVATE-TOKEN` header, and address projects by numeric ID or by URL-encoded path (`group%2Fproject`).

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

Log in from a CI job with the job's own short-lived credentials:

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

A cleanup policy deletes old tags on a schedule (Settings, Packages and registries). Set one through the API; this keeps the 10 newest tags per image and deletes the rest once they are older than 30 days, checking weekly:

```console
$ curl -s -X PUT -H "PRIVATE-TOKEN: <token>" -H "Content-Type: application/json" \
    -d '{"container_expiration_policy_attributes":{"enabled":true,"cadence":"7d","keep_n":10,"older_than":"30d","name_regex":".*"}}' \
    "https://gitlab.example.com/api/v4/projects/42"
```

`cadence` accepts `1d`, `7d`, `14d`, `1month` and `3month`; `keep_n` accepts 1, 5, 10, 25, 50 or 100. Add `name_regex_keep` to protect tags such as `.*-main`.

## Self-Managed Administration

Running GitLab yourself means you own its health, backups and upgrades. The Linux package bundles every service (PostgreSQL, Redis, Gitaly, Puma, Sidekiq and others) and manages them with `gitlab-ctl`.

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

Create a full backup; it lands in `/var/opt/gitlab/backups` unless `gitlab_rails['backup_path']` says otherwise:

```console
$ sudo gitlab-backup create
```

On a busy host, use the copy strategy to avoid `file changed as we read it` failures. It copies data to a temporary location first and needs up to the same amount of free disk again:

```console
$ sudo gitlab-backup create STRATEGY=copy
```

:::caution
The backup does not include `/etc/gitlab/gitlab-secrets.json` or `/etc/gitlab/gitlab.rb`. Without the secrets file, a restored database cannot decrypt its encrypted values. Back both up separately, to a different location than the archive.
:::

A restore needs a target running exactly the same GitLab version and edition (CE or EE) as the backup. Copy the archive into the backups directory, owned by the `git` user, then stop the two services that write to the database.

Stop Puma, the web application server:

```console
$ sudo gitlab-ctl stop puma
```

Stop Sidekiq, the background job processor:

```console
$ sudo gitlab-ctl stop sidekiq
```

:::caution
Restore overwrites the live database and repositories with the backup's contents. Anything created since that backup is gone.
:::

Restore by backup ID, which is the archive name without `_gitlab_backup.tar`:

```console
$ sudo gitlab-backup restore BACKUP=<backup-id>
```

Then copy the original `gitlab-secrets.json` back into `/etc/gitlab/`, run `sudo gitlab-ctl reconfigure` and `sudo gitlab-ctl start`, and finish with `gitlab:check SANITIZE=true` and `gitlab:doctor:secrets`. [The Backup and Recovery manual](/docs/backup_recovery/) covers testing restores as a routine.

### Upgrade Along the Supported Path

GitLab upgrades must pass through **required upgrade stops**: versions you must install, and let finish their background migrations, before going further. Since GitLab 17.5 the stops follow a fixed pattern at x.2, x.5, x.8 and x.11; for GitLab 19 they are 19.2, 19.5, 19.8 and 19.11. A jump from 18.7 to 19.6, for example, goes 18.7, 18.8, 18.11, 19.2, 19.5, 19.6. Plan the route with GitLab's Upgrade Path tool, linked in [Sources](#sources), and take a backup before each step.

Check that batched background migrations have finished before each next step (on 18.8 and earlier the task is `gitlab:background_migrations:status`):

```console
$ sudo gitlab-rake gitlab:background_migrations:list
```

## When It Breaks

### Toolbox Pod Crash Loops After a Helm Install

Symptom: the `gitlab-toolbox` or a `-migrations` Job pod crash loops right after `helm install`, and `kubectl get pods -n gitlab` never reaches a steady state. Likely causes, in order: the external PostgreSQL host in `global.psql.host` is unreachable from the cluster, the password Secret's key does not match `global.psql.password.key`, or the database does not exist yet. Read the pod's own error, which names the connection it tried:

```console
$ kubectl logs -n gitlab job/gitlab-migrations
```

Confirm the Secret has the key the chart expects:

```console
$ kubectl get secret gitlab-postgres -n gitlab -o jsonpath='{.data}'
```

Fix the host, the Secret key, or create the database, then let Helm retry the Job on the next `helm upgrade` rather than deleting pods by hand.

### Pipeline Not Triggering

You push and no pipeline appears. Lint the configuration first:

```console
$ glab ci lint
```

Then check `workflow:rules`: a push that matches no workflow rule creates no pipeline, and GitLab says nothing. Inside jobs, `rules` and `only`/`except` never combine in one job, and a pipeline needs at least one job that survives its rules. For merge request pipelines, jobs must match `$CI_PIPELINE_SOURCE == "merge_request_event"`.

### Job Stuck Pending

The job sits in pending with a message that it is stuck because no online runner can run it. Compare the job's tags with the runners' tags. List the runners on the host:

```console
$ sudo gitlab-runner list
```

Fix: add the missing tag to a runner (in the runner's settings in the UI), turn on **Run untagged jobs**, or drop the tag from the job. If tags match, the runner is saturated or offline: run `sudo gitlab-runner verify`, and raise `concurrent` or the per-runner `limit` in `/etc/gitlab-runner/config.toml` before restarting the runner.

### Insufficient Permissions to Set Pipeline Variables

A manual run, schedule, trigger or `glab ci run` that passes variables fails with `Insufficient permissions to set pipeline variables`. Your role is below the project's **Minimum role to use pipeline variables**. Fix: move the value into a project or group variable, pass it as a pipeline input (`spec:inputs`) instead, or have an Owner lower the minimum role.

### Cache Misses Across Runners

Jobs rebuild dependencies although an earlier job saved the cache. Cache is stored on each runner's host by default, so a job that lands on another runner finds nothing. Confirm which runner each job used in the header of its log. Fix: configure a shared cache in S3-compatible object storage in each runner's `config.toml` (the `[runners.cache]` section), or pin the cache-heavy jobs to one runner with tags.

### Artifacts Too Large

Upload fails with `too large archive`. The ceiling is the instance's maximum artifacts size (Admin area, Settings, CI/CD), which can be overridden per group and per project. Shrink `artifacts:paths`, add `exclude`, or raise the limit. Check what a job actually packaged:

```console
$ unzip -l artifacts.zip
```

### Registry Authentication Fails in CI

Pushes from CI fail with `denied: access forbidden` or a 401. Log in with the job's token pair, not a personal token:

```console
$ echo "$CI_REGISTRY_PASSWORD" | docker login "$CI_REGISTRY" -u "$CI_REGISTRY_USER" --password-stdin
```

Pulling from another project's registry fails until that project adds yours to its job token allowlist under Settings, CI/CD, Job token permissions. Pushes to a path outside the project's own registry namespace are always denied.

### Errors 500 After an Upgrade

Pages return 500 and the log blames missing columns or tables. Check for pending database migrations:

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

If you skipped a required upgrade stop, go back to the stop, as in [Upgrade Along the Supported Path](#upgrade-along-the-supported-path).

### Runner Cannot Clone

Jobs fail in the clone step with authentication or name resolution errors. Verify the runner's token is still valid:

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
| Readiness check | `curl -sf 'http://<host>/-/readiness?all=1'` |
| Validate `.gitlab-ci.yml` | `glab ci lint` |
| Decide whether a pipeline exists | `workflow:rules` |
| Decide whether a job runs | `rules:` with `if`, `changes`, `exists` |
| Start a job early | `needs: [<job>]` |
| Manual gate | `when: manual` |
| Serialize deployments | `resource_group: <name>` |
| Reuse versioned configuration | `include: - component: <fqdn>/<project>/<component>@<version>` |
| Pull another file's lines | `!reference [<job>, <key>]` |
| Show pipeline status | `glab ci status` |
| Follow a job log | `glab ci trace <job>` |
| Run a pipeline with a variable | `glab ci run -b <branch> --variables-env <key>:<value>` |
| Create a merge request | `glab mr create --fill` |
| Check runner authentication | `sudo gitlab-runner verify` |
| Runner log | `sudo journalctl -u gitlab-runner` |
| Apply `gitlab.rb` changes | `sudo gitlab-ctl reconfigure` |
| Health check | `sudo gitlab-rake gitlab:check SANITIZE=true` |
| Back up | `sudo gitlab-backup create` |
| Restore | `sudo gitlab-backup restore BACKUP=<backup-id>` |
| Background migrations | `sudo gitlab-rake gitlab:background_migrations:list` |

| Fact | Value |
| --- | --- |
| Runner authentication token prefix | `glrt-` |
| Registration tokens | Deprecated; removal planned for GitLab 20.0 |
| Masked variable minimum length | 8 characters, single line, no spaces |
| Required upgrade stops for GitLab 19 | 19.2, 19.5, 19.8, 19.11 |
| Files the backup leaves out | `/etc/gitlab/gitlab-secrets.json`, `/etc/gitlab/gitlab.rb` |

## Sources

- [GitLab 19.6 release notes](https://docs.gitlab.com/releases/19/gitlab-19-6-released/): the release, its date and the Runner 19.6 changes.
- [GitLab Helm chart](https://docs.gitlab.com/charts/) and [chart quickstart](https://docs.gitlab.com/charts/quickstart/): the official `gitlab/gitlab` chart, its repository and the minimal install flags.
- [Bundled chart migration](https://docs.gitlab.com/charts/installation/migration/bundled_chart_migration/) and [external object storage](https://docs.gitlab.com/charts/advanced/external-object-storage/): why chart v10.0.0 requires external PostgreSQL, Redis and object storage, and the `registry.storage` keys.
- [GitLab Runner Helm chart](https://charts.gitlab.io/): the separate `gitlab/gitlab-runner` chart for Kubernetes executor runners.
- [Install GitLab in a Docker container](https://docs.gitlab.com/install/docker/installation): the official Compose example, `GITLAB_OMNIBUS_CONFIG` and the image tag pattern.
- [GitLab health check endpoints](https://docs.gitlab.com/administration/monitoring/health_check/): `/-/readiness`, `/-/liveness` and `/-/health`.
- [CI/CD YAML syntax reference](https://docs.gitlab.com/ci/yaml/): every `.gitlab-ci.yml` keyword in this manual.
- [CI/CD variables](https://docs.gitlab.com/ci/variables/): precedence, protected, masked and hidden variables, file variables, and the minimum role for pipeline variables.
- [Variables troubleshooting](https://docs.gitlab.com/ci/variables/variables_troubleshooting/): `CI_DEBUG_TRACE` and its exposure of secrets.
- [CI/CD components](https://docs.gitlab.com/ci/components/): `include: component`, versions and inputs.
- [Registering runners](https://docs.gitlab.com/runner/register/) and [the new runner creation workflow](https://docs.gitlab.com/ci/runners/new_creation_workflow/): `glrt-` tokens and the planned removal of registration tokens in GitLab 20.0.
- [Installing GitLab Runner from the package repository](https://docs.gitlab.com/runner/install/linux-repository/) and [executors](https://docs.gitlab.com/runner/executors/): install steps and executor support status.
- [GitLab CLI (`glab`) reference](https://docs.gitlab.com/cli/): `auth login`, `mr merge`, `ci run` and the other commands shown.
- [REST API](https://docs.gitlab.com/api/rest/): authentication and project addressing.
- [CI/CD job token](https://docs.gitlab.com/ci/jobs/ci_job_token/): the job token allowlist and registry access.
- [Reduce container registry storage](https://docs.gitlab.com/user/packages/container_registry/reduce_container_registry_storage/): cleanup policy attributes and allowed values.
- [Back up GitLab](https://docs.gitlab.com/administration/backup_restore/backup_gitlab/) and [restore GitLab](https://docs.gitlab.com/administration/backup_restore/restore_gitlab/): `STRATEGY=copy`, what the backup omits, and the restore order.
- [Upgrade paths](https://docs.gitlab.com/update/upgrade_paths/) and the [Upgrade Path tool](https://gitlab-com.gitlab.io/support/toolbox/upgrade-path/): required upgrade stops.
- [Background migrations](https://docs.gitlab.com/update/background_migrations/): the `list` task and its older `status` name.

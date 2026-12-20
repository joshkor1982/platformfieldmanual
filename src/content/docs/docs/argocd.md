---
title: "Argo CD Field Manual"
description: "Install Argo CD, then create, sync, diff, roll back, and debug GitOps Applications with the argocd CLI."
sidebar:
  label: "Argo CD"
  order: 79
---

Download the [Argo CD PDF](/field-manuals/argocd.pdf) for offline use, the [EPUB](/field-manuals/epub/argocd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#argo-cd-field-manual).

## About This Manual

This manual covers running Argo CD from the `argocd` command-line interface (CLI): a minimal install, connecting repositories and clusters, creating and syncing Applications, reading diffs and health, rolling back, limiting teams with projects, backing up, and fixing the failures you meet most. It does not cover high-availability sizing, Argo Rollouts or the source hydrator. It is for engineers who already deploy with `kubectl` and keep manifests in Git; if you do not, start with [the Kubernetes manual](/docs/kubernetes/) and [the Git manual](/docs/git/). To install, go to [Deploy Argo CD](#deploy-argo-cd). To ship a change, go to [Sync Applications](#sync-applications). To undo a bad deploy, go to [Roll Back a Bad Deploy](#roll-back-a-bad-deploy). When something fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked against the official Argo CD documentation on 2026-12-12 and written against **Argo CD 3.6**, using the newest patch on that date, 3.6.6, and the community Helm chart `argo/argo-cd` **10.20.9**, whose `appVersion` matches 3.6.6. The examples assume a Kubernetes cluster and the `kubectl` and `argocd` CLIs. In the examples, `<app>` is an Application name, `<project>` a project name, `<namespace>` a Kubernetes namespace, `<sha>` a Git commit hash, and `argocd.example.test` stands in for your Argo CD server.

## Argo CD Architecture and Terminology

Argo CD is a GitOps controller for Kubernetes. GitOps is a way of running systems in which the desired state lives as declarative files in a version-controlled source such as Git. A software agent running beside the system pulls that state and keeps moving the live system toward it. The OpenGitOps project states this as four principles: declarative, versioned and immutable, pulled automatically, and continuously reconciled. In practice, a change to production is a commit, and undoing it is a revert.

Argo CD is that agent. You tell it: "the YAML in `apps/web` on branch `main` of this repository belongs in namespace `web` of this cluster." Argo CD clones the repository, renders the manifests (plain YAML, [Helm](/docs/helm/) charts, or Kustomize overlays), compares the result with what is running, and applies the difference.

The rest of this manual uses these terms:

- An **Application** is the Argo CD object that pairs one source (a repository path or a chart) with one destination (a cluster and namespace). Applications live in the `argocd` namespace by default.
- **Sync** applies the rendered manifests to the destination. **Sync status** is `Synced` when live matches Git and `OutOfSync` when it does not.
- **Health** says whether the synced objects work. For example, a Deployment can be `Synced` but `Degraded` because its Pods crash.
- **Refresh** re-reads Git and the cluster and recomputes sync status. Argo CD refreshes on its own every 3 minutes by default: 120 seconds plus up to 60 seconds of jitter, a random extra delay so that all Applications do not refresh at the same moment. It also refreshes at once when a Git webhook arrives (an HTTP request your Git server sends on every push).
- An **AppProject** (project) limits which repositories, clusters, namespaces and resource kinds its Applications may use. It also carries roles and **sync windows**, time ranges in which syncs are allowed or denied.
- With **automated sync**, Argo CD syncs whenever it sees Git change. **Prune** lets it delete objects you removed from Git, and **self-heal** lets it revert manual changes made on the cluster. Both are off by default.

Argo CD runs as a few components in the `argocd` namespace:

- The API server (`argocd-server`) serves the web UI, the CLI and the API.
- The repo server (`argocd-repo-server`) clones repositories and renders manifests.
- The application controller (`argocd-application-controller`) compares, syncs and assesses health.
- Redis, an in-memory cache, holds rendered manifests.
- Dex (`argocd-dex-server`) connects Argo CD to your single sign-on (SSO) provider.
- The ApplicationSet controller generates Applications from templates.
- The notifications controller sends alerts about Application events.

The figure shows how the repo server, the application controller and the API server connect to Git, to you and to the clusters, and which side opens each connection.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/argocd-light.svg" alt="Argo CD in three lanes: outside, the cluster where Argo CD runs, and the other clusters. The application controller asks the repo server for rendered manifests. The repo server clones the repository from Git and renders them. The controller compares them with the live objects and applies the difference: to the cluster it runs in, called in-cluster at kubernetes.default.svc, and to each registered other cluster through that cluster's argocd-manager ServiceAccount. You run the argocd CLI, which calls the API server over HTTPS; the API server serves the web UI, the CLI and the API. Every red arrow starts inside Argo CD: it pulls from Git and applies to the clusters, and nothing in Git pushes into a cluster." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/argocd-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Every red arrow starts inside Argo CD: the repo server pulls from Git, and the application controller applies to its own cluster and to each registered cluster. Nothing in Git pushes into a cluster.</figcaption>
</figure>

Access is controlled by role-based access control (RBAC): rules that say which user or group may do which action on which object.

[Flux](/docs/flux/) implements the same GitOps principles. Pick Argo CD when teams want a web UI, SSO-backed RBAC and one control plane that deploys to many clusters. Pick Flux when you want lightweight per-cluster controllers configured only through Kubernetes objects, with no UI or API server to run.

## Deploy Argo CD

Argo CD's controllers reconcile only against a Kubernetes API, so Argo CD runs on Kubernetes alone; Docker Compose does not apply. Argo CD 3.6 is tested against Kubernetes 1.34 to 1.37, so check your cluster version first. The official manifests provide the project's documented installation layout. The community Helm chart is another option when values files and Helm release management fit your operations.

### On Kubernetes With Helm

The chart lives in the separate `argo-helm` project, and its README states "This is a community maintained chart." Its releases follow their own schedule, so check that the chart's `appVersion` matches the Argo CD release you want.

Add the chart repository:

```console
$ helm repo add argo https://argoproj.github.io/argo-helm
```

Update the local chart index:

```console
$ helm repo update
```

Save the settings a lab changes in a values file. `configs.params.create` turns on the `argocd-cmd-params-cm` ConfigMap. Chart users set server flags such as `server.insecure` in that ConfigMap; the chart has no dedicated value for them.

```yaml
# values.yaml
redis:
  enabled: true
dex:
  enabled: false   # skip the built-in SSO broker for a lab; see the Keycloak manual to add SSO later
server:
  service:
    type: ClusterIP   # change to LoadBalancer, or add an Ingress, for anything beyond kubectl port-forward
  extraArgs: []
configs:
  params:
    create: true
```

Install the chart pinned to a version whose `appVersion` matches the Argo CD release you intend to run, here chart 10.20.9 for Argo CD v3.6.6:

```console
$ helm install argocd argo/argo-cd --version 10.20.9 --namespace argocd --create-namespace -f values.yaml
```

Confirm every component came up:

```console
$ kubectl get pods -n argocd
```

Every Pod should reach `Running` with all containers ready within a few minutes. With the values above there is no Dex Pod. To add SSO later, see [the Keycloak manual](/docs/keycloak/).

### On Kubernetes With Manifests

The Argo CD project tests and documents this path, so prefer it over the Helm chart when you want the exact thing the release notes describe. A single-replica install is enough for a lab and for learning the CLI. For production, apply the high-availability (HA) manifests (`manifests/ha/install.yaml`) instead, and put the API server behind your ingress with TLS from [cert-manager](/docs/cert_manager/).

Create the namespace:

```console
$ kubectl create namespace argocd
```

Apply the install manifest for a pinned release. Server-side apply is required: it lets the Kubernetes API server track field ownership, instead of `kubectl` storing the whole object in an annotation that some of Argo CD's CustomResourceDefinitions (CRDs) are too large for. `--force-conflicts` lets this apply take ownership of fields another tool set earlier.

```console
$ kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.6/manifests/install.yaml
```

Confirm every component came up:

```console
$ kubectl get pods -n argocd
```

You should see the API server, repo server, application controller, Redis, Dex, ApplicationSet controller and notifications controller Pods, each `Running`. If the apply itself failed, see [Install Fails With Annotation Too Long](#install-fails-with-annotation-too-long).

These steps are a lab starting point. For production, move to the HA manifests or the chart's HA values, set real replica counts, put TLS in front of `argocd-server`, and keep repository and cluster credentials in a secret store rather than in plain Secret manifests. See [the Secrets manual](/docs/secrets/) and [the TLS Certificates manual](/docs/tls_certificates/).

## Install the CLI and Sign In

Every task after the install goes through the `argocd` CLI, which talks to the API server. This section installs the CLI, signs you in the first time, and shows how to manage sign-ins to several servers.

### Install the CLI

Install the CLI with Homebrew:

```console
$ brew install argocd
```

Or download the CLI binary for the same release on Linux:

```console
$ curl -fsSL -o argocd https://github.com/argoproj/argo-cd/releases/download/v3.6.6/argocd-linux-amd64
```

Install it on your path:

```console
$ sudo install -m 0755 argocd /usr/local/bin/argocd
```

Print the CLI version without contacting a server:

```console
$ argocd version --client
```

### Sign In the First Time

A new install has no ingress, so you reach the API server through a `kubectl` port-forward, which tunnels a local port to the Service. Leave this command running in its own terminal:

```console
$ kubectl port-forward svc/argocd-server -n argocd 8080:443
```

The install generates a password for the built-in `admin` account. Print it:

```console
$ argocd admin initial-password -n argocd
```

Log in through the port-forward:

```console
$ argocd login localhost:8080 --username admin
```

A new install serves a self-signed certificate, so the CLI warns about it and asks whether to proceed. Answer `y` for this lab sign-in. For anything beyond a lab, give the server a trusted certificate instead.

Change the password:

```console
$ argocd account update-password
```

Then delete the `argocd-initial-admin-secret` Secret. It holds only the generated password, in clear text, and Argo CD recreates it if a new admin password ever has to be generated.

```console
$ kubectl delete secret argocd-initial-admin-secret -n argocd
```

### Sign In to Other Servers and Switch Contexts

The CLI stores one context (server address plus your token) per server in `~/.config/argocd/config`, so you can work with several Argo CD installs from one machine.

Log in with a local account:

```console
$ argocd login argocd.example.test --username admin
```

Log in through SSO; the CLI opens a browser for the sign-in:

```console
$ argocd login argocd.example.test --sso
```

The CLI speaks gRPC, a protocol that runs over HTTP/2. If a load balancer or proxy between you and the server cannot pass HTTP/2, add the global `--grpc-web` flag, which wraps the same calls in plain HTTP:

```console
$ argocd login argocd.example.test --sso --grpc-web
```

Core mode skips the API server and runs the CLI directly against the Kubernetes API with your kubeconfig. Use it when the API server is down, or on installs that run without one:

```console
$ argocd login argocd.example.test --core
```

Show who you are and how you authenticated:

```console
$ argocd account get-user-info
```

List the stored contexts:

```console
$ argocd context
```

Switch to another context:

```console
$ argocd context argocd-staging.example.test
```

Log out of a context when you leave a shared machine:

```console
$ argocd logout argocd.example.test
```

## Connect Git and Helm Repositories

Argo CD needs read access to every repository an Application uses. Public repositories work without registration. Register each private repository once with its credentials. A credential template (`repocreds`) covers a whole URL prefix, so new repositories under that prefix need nothing more.

List registered repositories and their connection state:

```console
$ argocd repo list
```

Add an HTTPS Git repository with a username and an access token:

```console
$ argocd repo add https://git.example.test/org/fleet.git --username git --password <token>
```

Add a Git repository over SSH with a private key:

```console
$ argocd repo add git@git.example.test:org/fleet.git --ssh-private-key-path ~/.ssh/id_ed25519
```

Add an SSH repository on a nonstandard port; this form requires the `ssh://` URL style:

```console
$ argocd repo add ssh://git@git.example.test:2222/org/fleet.git --ssh-private-key-path ~/.ssh/id_ed25519
```

Add a Helm chart repository:

```console
$ argocd repo add https://charts.example.test --type helm --name charts
```

OCI registries are container registries (Open Container Initiative format) that can also store Helm charts. Add one that hosts Helm charts:

```console
$ argocd repo add registry.example.test/charts --type helm --name charts --enable-oci --username <user> --password <token>
```

Plain manifests published as OCI artifacts use `--type oci` with an `oci://` URL instead.

Add credentials for every repository under a URL prefix:

```console
$ argocd repocreds add https://git.example.test/org/ --username git --password <token>
```

List credential templates:

```console
$ argocd repocreds list
```

Argo CD stores repository credentials as Kubernetes Secrets in the `argocd` namespace. Keep the source of those Secrets out of plain Git; [the Secrets manual](/docs/secrets/) covers the options. If a repository shows `Failed`, see [Repository Connection Failed](#repository-connection-failed).

## Register Clusters to Deploy To

Argo CD can deploy to the cluster it runs in and to other clusters. The cluster it runs in is always available as the destination `https://kubernetes.default.svc`, and needs no registration. Register every other cluster once.

List the kubeconfig contexts you can choose from:

```console
$ kubectl config get-contexts -o name
```

Register the cluster behind one of those contexts:

```console
$ argocd cluster add <context-name>
```

This command creates a ServiceAccount named `argocd-manager` in the `kube-system` namespace of that cluster and binds it to an admin-level ClusterRole. Argo CD then uses that ServiceAccount's token to deploy and watch resources. You can restrict that role to write only to some namespaces and kinds, but Argo CD still needs cluster-wide `get`, `list` and `watch` rights.

List registered clusters and their connection state:

```console
$ argocd cluster list
```

## Create and Inspect Applications

With repositories and clusters in place, you create Applications. In production, define Applications as YAML in Git, often through an App of Apps (described below). The CLI forms in this section are for learning, labs and inspection.

List every application:

```console
$ argocd app list
```

List applications in one project:

```console
$ argocd app list --project <project>
```

Get one application's status, resources, and conditions:

```console
$ argocd app get <app>
```

Create an application from a repository path:

```console
$ argocd app create <app> --repo https://git.example.test/org/fleet.git --path apps/web --revision main --dest-server https://kubernetes.default.svc --dest-namespace web
```

If the destination namespace does not exist yet, add `--sync-option CreateNamespace=true` so the first sync creates it. Without it, the sync fails.

Create an application that syncs itself, prunes, and self-heals:

```console
$ argocd app create <app> --repo https://git.example.test/org/fleet.git --path apps/web --dest-server https://kubernetes.default.svc --dest-namespace web --sync-policy automated --auto-prune --self-heal
```

Override a Helm value on an existing Helm-based application:

```console
$ argocd app set <app> --helm-set replicaCount=3
```

A value set this way lives only in the Application object on the cluster, not in Git. Put lasting changes in the repository.

Block in a script until the application is synced and healthy. The timeout is in seconds, and the command exits nonzero when it expires:

```console
$ argocd app wait <app> --timeout 300
```

:::caution
`app delete` removes the Application, and with the default cascade it deletes every resource the application manages on the destination cluster.
:::

Delete an application and its resources:

```console
$ argocd app delete <app>
```

### Define an Application in Git

The same Application as a manifest is what you keep in Git. This one deploys `apps/web` to the `web` namespace with automated sync, prune and self-heal, and creates the namespace if needed:

```yaml
# web-app.yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: web
  namespace: argocd
  labels:
    fleet: root
  finalizers:
    - resources-finalizer.argocd.argoproj.io
spec:
  project: default
  source:
    repoURL: https://git.example.test/org/fleet.git
    targetRevision: main
    path: apps/web
  destination:
    server: https://kubernetes.default.svc
    namespace: web
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=true
```

A finalizer is a marker that makes Kubernetes wait, before it deletes an object, until a controller removes the marker. The `resources-finalizer.argocd.argoproj.io` finalizer makes a deleted Application delete its managed resources first. Without it, deleting the Application with `kubectl delete` leaves those resources running and unmanaged.

Apply the manifest to the cluster where Argo CD runs:

```console
$ kubectl apply -n argocd -f web-app.yaml
```

### App of Apps

An App of Apps is a root Application whose path contains only Application manifests, like the one above. Syncing the root creates the children, and each child then syncs its own workload. This lets you bootstrap a cluster with one command and keep every Application definition in Git. Give each child a common label in its manifest, such as `metadata.labels.fleet: <root-app>`, so you can act on the whole set from the CLI (see [Sync Applications](#sync-applications)).

### ApplicationSets

An ApplicationSet creates Applications from a template and a generator. A generator is a list of inputs, such as a list of clusters, the directories in a Git repository, or open pull requests; the ApplicationSet creates one Application per input. Manage ApplicationSets with their own command group.

List ApplicationSets:

```console
$ argocd appset list
```

Create one from its manifest:

```console
$ argocd appset create appset.yaml
```

## Sync Applications

Sync is where Git reaches the cluster. Most sync trouble comes from three places: prune, hooks, or a sync window. Hooks are resources, usually Jobs, that carry the `argocd.argoproj.io/hook` annotation and run at a set phase, such as `PreSync` (before the main apply) or `PostSync` (after it).

Sync one application:

```console
$ argocd app sync <app>
```

Preview a sync without touching the cluster:

```console
$ argocd app sync <app> --dry-run
```

:::caution
`--prune` deletes live resources that are no longer in Git. A bad revision, a path typo, or an empty render prunes all of the application's resources. Run the dry run first and read the delete list.
:::

Sync and delete what Git no longer defines:

```console
$ argocd app sync <app> --prune
```

Sync a single resource instead of the whole application, as `GROUP:KIND:NAME`. Leave the group empty for core kinds, as in `:Service:web`:

```console
$ argocd app sync <app> --resource apps:Deployment:web
```

Sync only what is out of sync, leaving the rest untouched:

```console
$ argocd app sync <app> --apply-out-of-sync-only
```

Sync every Application that carries a label, such as the children of an App of Apps:

```console
$ argocd app sync -l fleet=<root-app>
```

Argo CD 3.0 changed resource tracking from the `app.kubernetes.io/instance` label to an annotation. Older runbooks that select children with `-l app.kubernetes.io/instance=<root-app>` match nothing on a default 3.x install. Use a label you set yourself in Git.

Retry a failed sync automatically, with a longer wait before each new attempt:

```console
$ argocd app sync <app> --retry-limit 3
```

When a sync is refused, check the project's sync windows first; a deny window blocks syncs during its time range:

```console
$ argocd proj windows list <project>
```

Stop a sync operation that is stuck:

```console
$ argocd app terminate-op <app>
```

These sync flags change behavior, not only output:

| Flag | Effect |
| --- | --- |
| `--prune` | Delete live resources missing from Git. |
| `--dry-run` | Render and validate, apply nothing. |
| `--resource G:K:N` | Sync the named resources only. |
| `--apply-out-of-sync-only` | Skip resources already in sync. |
| `--server-side` | Use server-side apply for this sync. |
| `--replace` | Use `kubectl create` or `replace` instead of apply; loses merge behavior. |
| `--force` | Force apply; can delete and recreate resources. |
| `--async` | Return immediately instead of waiting. |
| `--retry-limit <n>` | Retry a failed sync with backoff. |

## See What Differs Between Git and the Cluster

A diff shows exactly what differs between the rendered target state (what Git says) and the live cluster. Read it before a sync to see what will change, and after a sync to find drift, meaning live changes nobody made in Git. The command exits 0 when there is no diff, 1 when a diff exists, and 2 on an error, so you can use it as a gate in a CI pipeline.

Show the live-versus-target diff:

```console
$ argocd app diff <app>
```

Diff against a specific revision:

```console
$ argocd app diff <app> --revision <sha>
```

Diff your local working tree before you push, rendering on the server:

```console
$ argocd app diff <app> --local ./apps/web --server-side-generate
```

With `--server-side-generate`, the CLI uploads files matching `*.yaml`, `*.yml`, `*.json`, `*.tpl` and `Chart.lock` by default (the last two were added in 3.6). Passing `--local-include` replaces that list rather than adding to it, so a Kustomize app that reads `.env` files must list every pattern it needs.

A **refresh** recomputes sync status from Git and the live cluster, and uses cached rendered manifests where Git has not changed. A **hard refresh** also discards the rendered-manifest cache and renders from scratch. Use a hard refresh when the repository changed but the diff looks stale.

Refresh while fetching status:

```console
$ argocd app get <app> --refresh
```

Hard refresh, invalidating the manifest cache:

```console
$ argocd app get <app> --hard-refresh
```

## Roll Back a Bad Deploy

Every sync records a history entry with its revision. Rollback re-applies one of those earlier entries, which gets the cluster back to a working state while you fix Git.

Show the deployment history and IDs:

```console
$ argocd app history <app>
```

:::caution
Rollback re-applies an old revision and changes nothing in Git. Argo CD refuses to roll back an application with automated sync enabled, so disable automation first. The application then shows `OutOfSync` until you revert the commit in Git and re-enable automation.
:::

Turn off automated sync:

```console
$ argocd app set <app> --sync-policy none
```

Roll back to a history ID from the list:

```console
$ argocd app rollback <app> <id>
```

Roll back to the immediately previous version by omitting the ID:

```console
$ argocd app rollback <app>
```

Then fix Git so the bad change does not come back. In your clone of the repository, revert the bad commit ([the Git manual](/docs/git/) covers revert):

```console
$ git revert <sha>
```

Push the revert to the branch the application tracks:

```console
$ git push origin main
```

Turn automated sync back on once Git holds the good state. Turning automated sync off also cleared prune and self-heal, so this command sets them again. Leave out `--auto-prune` and `--self-heal` if the application did not use them:

```console
$ argocd app set <app> --sync-policy automated --auto-prune --self-heal
```

## Find Out Why an Application Is Not Healthy

When an application is synced but not working, read its status in this order: which resources are unhealthy, what those resources say, and what the controller did.

These are the health states you read most:

| State | Meaning |
| --- | --- |
| `Healthy` | Resource is ready and serving. |
| `Progressing` | Not ready yet, still moving; a deadline turns it `Degraded`. |
| `Degraded` | Failed, or missed its progress deadline. |
| `Suspended` | Intentionally paused, such as a suspended CronJob. |
| `Missing` | In Git, not on the cluster. |
| `Unknown` | Health assessment failed or returned no status; see [Resources Show Unknown Health](#resources-show-unknown-health). |

List every resource the application manages, with health and sync state:

```console
$ argocd app resources <app>
```

Show the same resources as a parent-child tree, the way the UI draws them:

```console
$ argocd app get <app> --output tree
```

Follow logs from the application's Pods, filtered to one workload:

```console
$ argocd app logs <app> --kind Deployment --name web --follow
```

Show the last lines from a specific container:

```console
$ argocd app logs <app> --container app --tail 100
```

The CLI has no `app events` subcommand. Read the Application object's events from the cluster where Argo CD runs:

```console
$ kubectl describe application <app> -n argocd
```

Print the manifests Argo CD rendered for the application:

```console
$ argocd app manifests <app>
```

Print the manifests at a specific revision:

```console
$ argocd app manifests <app> --revision <sha>
```

Show the current or last operation when a sync misbehaves:

```console
$ argocd app get <app> --show-operation
```

### Read the Argo CD Component Logs

When the CLI output does not explain a failure, read the logs of the Argo CD components themselves. Each component logs a different part of the work.

Show recent API server logs (sign-in, RBAC and API errors):

```console
$ kubectl logs -n argocd deployment/argocd-server --tail 100
```

Show recent application controller logs, where sync and health decisions happen:

```console
$ kubectl logs -n argocd statefulset/argocd-application-controller --tail 100
```

Show recent repo server logs, where rendering and Git fetches happen:

```console
$ kubectl logs -n argocd deployment/argocd-repo-server --tail 100
```

## Limit Teams With Projects and RBAC

Projects are how Argo CD separates teams. A project limits what its applications may deploy, from which repositories, and to which clusters and namespaces. It also carries roles and sync windows. Every Application belongs to one project. The built-in `default` project allows everything, so create a tighter project for each team.

Create a project that allows one repository and one destination namespace:

```console
$ argocd proj create <project> --src https://git.example.test/org/fleet.git --dest https://kubernetes.default.svc,<namespace>
```

List projects:

```console
$ argocd proj list
```

Show one project's restrictions:

```console
$ argocd proj get <project>
```

Project roles give automation, such as a CI pipeline, a JSON Web Token (JWT) and a policy limited to that project. List a project's roles:

```console
$ argocd proj role list <project>
```

Argo CD RBAC rules live in the `argocd-rbac-cm` ConfigMap. Test what your login can do before you change any rule:

```console
$ argocd account can-i sync applications '<project>/<app>'
```

When a rule seems wrong, see [Permission Denied in One Client but Not the Other](#permission-denied-in-one-client-but-not-the-other).

## Back Up, Restore and Upgrade Argo CD

Your workloads are defined in Git, so you can rebuild them from Git. What Git does not hold is Argo CD's own state: registered repositories and clusters, credentials, projects, and settings. Back that state up, and back up the clusters themselves with a tool such as [Velero](/docs/velero/).

The `argocd admin` commands run against the Kubernetes API with your kubeconfig, not through the API server, so they work when the API server is down.

Export all Argo CD state (applications, projects, repositories, settings) as a backup:

```console
$ argocd admin export -n argocd > argocd-backup.yaml
```

The export includes Argo CD's Secrets, such as repository and cluster credentials, unencrypted. Store it as you would any Secret.

:::caution
Import overwrites live Argo CD state with the backup's contents, and `--prune` deletes whatever the backup does not contain. Run the dry run first on any cluster you care about.
:::

Preview a restore:

```console
$ argocd admin import --dry-run -n argocd argocd-backup.yaml
```

Restore from the backup:

```console
$ argocd admin import -n argocd argocd-backup.yaml
```

### Upgrade to a New Release

Argo CD ships a minor release every three months and patches only the three most recent minors, so plan to move up at least once in that window. On 2026-12-12, 3.6, 3.5 and 3.4 were supported. Before a minor upgrade, read the upgrade notes for every minor you cross. Argo CD 3.0 made breaking changes that still surprise teams moving from 2.x: annotation-based tracking (see [Sync Applications](#sync-applications)) and stricter RBAC (see [Permission Denied in One Client but Not the Other](#permission-denied-in-one-client-but-not-the-other)). Argo CD 3.6 changed diffing for applications that use server-side apply (see [CRD Sync Fails With Annotation Too Long](#crd-sync-fails-with-annotation-too-long)). Take an `argocd admin export` backup first.

With the manifest install, apply the same command as the install, with the new release tag in place of `v3.6.6`:

```console
$ kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/<new-tag>/manifests/install.yaml
```

With the Helm install, upgrade to the chart version whose `appVersion` matches the new release:

```console
$ helm upgrade argocd argo/argo-cd --version <chart-version> --namespace argocd -f values.yaml
```

Then run `kubectl get pods -n argocd` and wait until every Pod is `Running` again, and update the CLI to the same release.

## Failure Modes and Fixes

Each entry starts with the symptom you see, then gives the cause, the command that confirms it, and the fix.

### Install Fails With Annotation Too Long

Symptom: `kubectl apply -f install.yaml` fails at once with `metadata.annotations: Too long: must have at most 262144 bytes`, before Argo CD runs at all.

Cause: a plain `kubectl apply` stores the whole manifest in the `kubectl.kubernetes.io/last-applied-configuration` annotation, and the Application CRD alone exceeds that limit. Re-run with server-side apply, which the install command in [On Kubernetes With Manifests](#on-kubernetes-with-manifests) already uses:

```console
$ kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.6/manifests/install.yaml
```

If a runbook or script removes `--server-side` to work with an older `kubectl`, upgrade `kubectl` instead. The CRD does not fit in a client-side annotation with any `kubectl` version.

### Sync Fails Because the Namespace Does Not Exist

Symptom: the first sync of a new application fails, and the sync result says `namespaces "<namespace>" not found`.

Cause: Argo CD does not create the destination namespace unless you ask it to. Confirm the namespace is missing on the destination cluster:

```console
$ kubectl get namespace <namespace>
```

Fix: add the `CreateNamespace=true` sync option to the Application (see [Define an Application in Git](#define-an-application-in-git)), or set it on the existing application:

```console
$ argocd app set <app> --sync-option CreateNamespace=true
```

Then sync again.

### App Shows OutOfSync Again Right After Every Sync

Symptom: the application reports `OutOfSync` seconds after every successful sync, and never settles.

See exactly which fields differ:

```console
$ argocd app diff <app>
```

There are three usual causes:

1. A controller changes fields after apply, such as replicas under a HorizontalPodAutoscaler (HPA), injected sidecar containers, or defaults set by an admission webhook. Add an `ignoreDifferences` entry to the Application spec for that field.
2. Resources deleted from Git are still live. Sync with `--prune`.
3. Hook resources get a generated name on every render. Add the `argocd.argoproj.io/hook-delete-policy` annotation so each run cleans up the last one.

For the first cause, this entry in the Application spec tells Argo CD to ignore the replica count that an HPA manages:

```yaml
spec:
  ignoreDifferences:
    - group: apps
      kind: Deployment
      jsonPointers:
        - /spec/replicas
```

For the second cause, sync with prune:

```console
$ argocd app sync <app> --prune
```

### Resources Show Unknown Health

Symptom: resources show `Unknown` health and the application never turns `Healthy`. These are usually custom resources whose health check fails or returns no status.

Confirm which kinds are `Unknown`:

```console
$ argocd app resources <app>
```

Fix it by adding a health check for that kind in the `argocd-cm` ConfigMap, under the key `resource.customizations.health.<group>_<kind>`. Health checks are written in Lua, a small scripting language. They read the object as `obj` and return a status and a message. This example marks a `Widget` from the `example.com` group `Healthy` when its `Ready` condition is `True`:

```yaml
data:
  resource.customizations.health.example.com_Widget: |
    hs = {}
    hs.status = "Progressing"
    hs.message = "Waiting for Ready condition"
    if obj.status ~= nil and obj.status.conditions ~= nil then
      for i, condition in ipairs(obj.status.conditions) do
        if condition.type == "Ready" and condition.status == "True" then
          hs.status = "Healthy"
          hs.message = condition.message
        end
      end
    end
    return hs
```

After you change `argocd-cm`, hard refresh the application:

```console
$ argocd app get <app> --hard-refresh
```

### Sync Hangs on a PreSync Hook

Symptom: the operation phase stays at `Running`, with a PreSync hook (usually a Job) that never completes. Nothing else applies until the hook finishes.

Identify the hook and its state:

```console
$ argocd app get <app> --show-operation
```

Inspect the hook Job on the destination cluster:

```console
$ kubectl describe job <hook-job> -n <namespace>
```

Stop the stuck operation, fix the Job's image or permissions in Git, and sync again:

```console
$ argocd app terminate-op <app>
```

### Repository Connection Failed

Symptom: `argocd repo list` shows `Failed`, or syncs fail with `knownhosts: key is unknown` for SSH or `x509: certificate signed by unknown authority` for HTTPS.

Check the connection state and its message:

```console
$ argocd repo list
```

For the SSH error, Argo CD does not know the Git server's host key yet. `ssh-keyscan` does not authenticate the keys it collects, so verify them before you trust them. Obtain the Git server's host key fingerprint through an authenticated administrative channel, such as the Git server's admin page or its operator. Then collect the keys into a file:

```console
$ ssh-keyscan git.example.test > git-known-hosts
```

Print their fingerprints and compare them with the trusted source:

```console
$ ssh-keygen -lf git-known-hosts
```

When the fingerprints match, import the verified file:

```console
$ argocd cert add-ssh --batch --from git-known-hosts
```

For the HTTPS error, the Git server's certificate comes from a private certificate authority. Trust that certificate authority for the Git server:

```console
$ argocd cert add-tls git.example.test --from ./ca.crt
```

If neither error appears, check the credentials: re-add the repository with a valid token or key. [The SSH manual](/docs/ssh/) and [the TLS Certificates manual](/docs/tls_certificates/) cover host keys and private certificate authorities in depth.

### CLI Hangs or Fails Through a Load Balancer

Symptom: the web UI works, but `argocd login` or other CLI commands hang, time out, or fail with gRPC errors.

Cause: a load balancer, ingress or proxy between you and the server does not pass HTTP/2, which gRPC needs. Confirm it by retrying the same command with `--grpc-web`:

```console
$ argocd login argocd.example.test --sso --grpc-web
```

Fix: if that works, add `--grpc-web` to every command, or set it once for your shell with the `ARGOCD_OPTS` environment variable, which the CLI reads for default flags:

```console
$ export ARGOCD_OPTS='--grpc-web'
```

### Permission Denied in One Client but Not the Other

Symptom: an action works in the CLI and returns `permission denied` in the UI, or the reverse. Both clients use the same RBAC rules. The difference is nearly always the account or SSO group you are logged in as in each one.

Confirm the subject each client runs as:

```console
$ argocd account get-user-info
```

Test the exact permission:

```console
$ argocd account can-i sync applications '<project>/<app>'
```

Fix the policy in the `argocd-rbac-cm` ConfigMap (`policy.csv`), mapping the SSO group or account to a role that grants the action. Test the edited policy file before you apply it:

```console
$ argocd admin settings rbac can role:deployers sync application '<project>/<app>' --policy-file policy.csv
```

After an upgrade from 2.x, two 3.0 changes cause new denials. The `update` and `delete` actions on an application no longer cover its managed resources, so grant `update/*` or `delete/*` explicitly. Viewing Pod logs now always requires an explicit `logs, get` permission.

### Application Will Not Finish Deleting

Symptom: `argocd app delete` hangs, and the Application stays in a deleting state with no end. This usually happens because the destination cluster is unreachable, so the cascade delete cannot finish.

Check the finalizer holding it open:

```console
$ kubectl get application <app> -n argocd -o jsonpath='{.metadata.finalizers}'
```

First try to make the destination cluster reachable again (`argocd cluster list` shows its connection state); the delete then completes on its own.

:::caution
Removing the `resources-finalizer.argocd.argoproj.io` finalizer deletes only the Application object. Every resource it managed stays live on the destination cluster, unmanaged, and you must clean them up yourself.
:::

Release the stuck Application:

```console
$ kubectl patch application <app> -n argocd --type merge -p '{"metadata":{"finalizers":null}}'
```

### Diff Shows Old Content After a Force-Push

Symptom: someone force-pushed (rewrote history on the remote branch). Now syncs fail with a revision that no longer exists, or the diff shows content Git no longer contains.

Regenerate the manifests for the application with a hard refresh. Repeat it for each affected Application:

```console
$ argocd app get <app> --hard-refresh
```

Restart the repo server only when its logs point to a broken local clone or a stuck process. The restart discards the local clones, but it does not clear the manifest cache stored in Redis:

```console
$ kubectl rollout restart deployment/argocd-repo-server -n argocd
```

### CRD Sync Fails With Annotation Too Long

Symptom: syncing a large CRD fails with `metadata.annotations: Too long: must have at most 262144 bytes`. This is the same limit as [Install Fails With Annotation Too Long](#install-fails-with-annotation-too-long): client-side apply stores the whole object in the `kubectl.kubernetes.io/last-applied-configuration` annotation, and big CRDs exceed it.

Sync that application with server-side apply:

```console
$ argocd app sync <app> --server-side
```

To make it permanent, add the `ServerSideApply=true` sync option to the Application spec, or set the `argocd.argoproj.io/sync-options: ServerSideApply=true` annotation on the one resource in Git. Since 3.6, applications with this option also compute diffs on the Kubernetes API server. That adds load on the API server, and lets validating webhooks reject a change when Argo CD computes the diff, before any sync.

## Quick Reference

| Task | Command |
| --- | --- |
| Install (manifests) | `kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.6/manifests/install.yaml` |
| Install (Helm) | `helm install argocd argo/argo-cd --version 10.20.9 --namespace argocd --create-namespace -f values.yaml` |
| Verify the install | `kubectl get pods -n argocd` |
| First admin password | `argocd admin initial-password -n argocd` |
| Log in | `argocd login <server> --sso` (or `--username admin`; add `--grpc-web` through a proxy) |
| Who am I | `argocd account get-user-info` |
| Add a repository | `argocd repo add <url> --username git --password <token>` |
| Add a cluster | `argocd cluster add <context-name>` |
| List apps | `argocd app list` |
| App status | `argocd app get <app>` (`--refresh`, `--hard-refresh`) |
| Resource tree | `argocd app get <app> --output tree` |
| Diff | `argocd app diff <app>` (exit 1 means a diff exists) |
| Sync | `argocd app sync <app>` (`--dry-run`, `--prune`) |
| Sync a set by label | `argocd app sync -l <key>=<value>` |
| Wait for healthy | `argocd app wait <app> --timeout 300` |
| Stop a stuck sync | `argocd app terminate-op <app>` |
| History and rollback | `argocd app history <app>`, then `argocd app rollback <app> <id>` |
| Create a project | `argocd proj create <project> --src <repo-url> --dest <server>,<namespace>` |
| Check a permission | `argocd account can-i <action> applications '<project>/<app>'` |
| Back up | `argocd admin export -n argocd > argocd-backup.yaml` |

| Setting | Default |
| --- | --- |
| Refresh interval | 120 seconds plus up to 60 seconds of jitter (`timeout.reconciliation` in `argocd-cm`) |
| Automated prune and self-heal | Off |
| Resource tracking | Annotation (since 3.0) |
| Install namespace | `argocd` |
| In-cluster destination | `https://kubernetes.default.svc` |
| CLI config | `~/.config/argocd/config` |

## Sources

- [Argo CD command reference](https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd/) (every `argocd` command and flag used here, diff exit codes)
- [Getting started](https://argo-cd.readthedocs.io/en/stable/getting_started/) (install manifest, CLI install, initial password, port-forward login, `argocd cluster add` and the `argocd-manager` ServiceAccount)
- [`argo-helm` chart `argo-cd` on Artifact Hub](https://artifacthub.io/packages/helm/argo/argo-cd) (chart version, `appVersion`, and the values this manual sets)
- [Automated sync policy](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/) (prune and self-heal defaults, refresh interval, rollback restriction)
- [Sync options](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/) (`CreateNamespace=true`, server-side apply and other sync options)
- [Diffing customization](https://argo-cd.readthedocs.io/en/stable/user-guide/diffing/) (`ignoreDifferences`)
- [Resource health](https://argo-cd.readthedocs.io/en/stable/operator-manual/health/) (health states and Lua health checks)
- [RBAC configuration](https://argo-cd.readthedocs.io/en/stable/operator-manual/rbac/) (policy format and actions)
- [Upgrading 2.14 to 3.0](https://argo-cd.readthedocs.io/en/stable/operator-manual/upgrading/2.14-3.0/) (annotation tracking, fine-grained RBAC, logs RBAC)
- [Upgrading 3.5 to 3.6](https://argo-cd.readthedocs.io/en/stable/operator-manual/upgrading/3.5-3.6/) (server-side diff with server-side apply, `--local-include` defaults)
- [Release process and cadence](https://argo-cd.readthedocs.io/en/stable/developer-guide/release-process-and-cadence/) (quarterly minors, three supported minors)
- [Argo CD releases](https://github.com/argoproj/argo-cd/releases) (the 3.6 line and the 3.6.6 patch)
- [OpenSSH `ssh-keyscan` manual](https://man.openbsd.org/ssh-keyscan.1) (scanned host keys are not verified)
- [`argo-helm` chart source and README](https://github.com/argoproj/argo-helm/tree/main/charts/argo-cd) (the community-maintained disclaimer, chart version 10.20.9 and its `appVersion`)
- [OpenGitOps principles](https://opengitops.dev/) (the four GitOps principles)

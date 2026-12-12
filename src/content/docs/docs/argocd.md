---
title: "Argo CD Field Manual"
description: "Install Argo CD, then create, sync, diff, roll back, and debug GitOps Applications with the argocd CLI."
sidebar:
  label: "Argo CD"
  order: 57
---

Download the [Argo CD PDF](/field-manuals/argocd.pdf) for offline use, the [EPUB](/field-manuals/epub/argocd.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#argo-cd-field-manual).

## About This Manual

This manual covers running Argo CD from the `argocd` CLI: a minimal install, creating and syncing Applications, reading diffs and health, rolling back, managing repositories and projects, and diagnosing the failures you meet most. It does not cover high-availability sizing, Argo Rollouts or the source hydrator. It is for engineers who already deploy with `kubectl` and keep manifests in Git; if you do not, start with [the Kubernetes manual](/docs/kubernetes/) and [the Git manual](/docs/git/).

It was checked against the official Argo CD documentation on 2026-12-12 and written against **Argo CD 3.6**. Version 3.6.0 shipped on 2026-11-03, and the newest patch on the check date was 3.6.6 (2026-12-10); 3.6.5 was tagged but never published, after its release build failed on a missing platform in a pinned base image, so 3.6.6 carries everything that would have shipped in it. Argo CD ships a minor release every three months and patches only the three most recent minors, so 3.6, 3.5 and 3.4 were supported on that date; 3.6 is tested against Kubernetes 1.34 to 1.37. The Deploy Argo CD section also pins the community Helm chart, `argo/argo-cd` **10.20.9**, whose `appVersion` matches 3.6.6. In the examples, `<app>` is an Application name, `<project>` a project name, and `argocd.example.test` stands in for your API server.

## What Argo CD Is

Argo CD is a GitOps controller for Kubernetes. GitOps is a way of running systems in which the desired state lives as declarative files in a version-controlled source such as Git, and a software agent running beside the system pulls that state and continuously reconciles the live system toward it. The OpenGitOps project states this as four principles: declarative, versioned and immutable, pulled automatically, and continuously reconciled. A change to production is a commit; undoing it is a revert.

Argo CD is the agent. You tell it "the YAML in `apps/web` on branch `main` of this repository belongs in namespace `web` of this cluster." It clones the repository, renders the manifests (plain YAML, [Helm](/docs/helm/) charts, or Kustomize overlays), compares the result with what is running, and applies the difference.

The terms the rest of this manual uses:

- An **Application** is the Argo CD object that pairs one source (a repository path or a chart) with one destination (a cluster and namespace). Applications live in the `argocd` namespace by default.
- **Sync** applies the rendered manifests to the destination. **Sync status** is `Synced` when live matches Git and `OutOfSync` when it does not.
- **Health** says whether the synced objects work: a Deployment can be `Synced` but `Degraded` because its Pods crash.
- **Refresh** re-reads Git and the cluster and recomputes sync status. Argo CD refreshes on its own every 3 minutes by default (120 seconds plus up to 60 seconds of jitter), or at once when a Git webhook arrives.
- An **AppProject** (project) limits which repositories, clusters, namespaces and kinds its Applications may use, and carries roles and sync windows.
- With **automated sync**, Argo CD syncs whenever it sees Git change. **Prune** lets it delete objects you removed from Git, and **self-heal** lets it revert manual changes made on the cluster. Both are off by default.

Argo CD runs as a few components in the `argocd` namespace. The API server (`argocd-server`) serves the web UI, the CLI and the API. The repo server (`argocd-repo-server`) clones repositories and renders manifests. The application controller (`argocd-application-controller`) compares, syncs and assesses health. Redis caches rendered manifests, Dex brokers single sign-on, and the ApplicationSet controller generates Applications from templates.

[Flux](/docs/flux/) implements the same GitOps principles. Pick Argo CD when teams want a web UI, SSO-backed RBAC and one control plane that deploys to many clusters; pick Flux when you want lightweight per-cluster controllers configured only through Kubernetes objects, with no UI or API server to run.

## Deploy Argo CD

Argo CD's three controllers only reconcile against a Kubernetes API, so it runs on Kubernetes alone; Docker Compose does not apply. Use the official manifests when you want exactly what the project tests and documents. Use Helm only if your cluster already standardizes installs on Helm and you accept a chart the Argo project does not maintain itself.

### On Kubernetes With Helm

Choose Helm when your team manages every cluster add-on through one `helm install` workflow and is willing to track a chart release that lags or leads the core project independently. The chart lives in the separate `argo-helm` project; its own README says plainly, "This is a community maintained chart," so it is not the Argo CD maintainers' own packaging. Add the repository and update it:

```console
$ helm repo add argo https://argoproj.github.io/argo-helm
```

```console
$ helm repo update
```

Save the settings a lab actually changes. `configs.params.create` turns on the `argocd-cmd-params-cm` ConfigMap, which is where chart users set server flags such as `server.insecure` instead of a dedicated value:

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

### On Kubernetes With Manifests

This is the path the Argo CD project itself tests and documents, so prefer it over the Helm chart when you want the exact thing the release notes describe. A single-replica install is enough for a lab and for learning the CLI. For production, apply the HA manifests (`manifests/ha/install.yaml`) instead and put the API server behind your ingress with TLS from [cert-manager](/docs/cert_manager/).

Create the namespace:

```console
$ kubectl create namespace argocd
```

Apply the install manifest for a pinned release. Server-side apply is required because some CRDs exceed the client-side annotation limit:

```console
$ kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.6/manifests/install.yaml
```

Confirm every component came up:

```console
$ kubectl get pods -n argocd
```

These steps are a lab starting point. For production, move to the HA manifests or the chart's HA values, add real replica counts, put TLS in front of `argocd-server`, and keep repository and cluster credentials in a secret store rather than plain Secrets manifests; see [the Secrets manual](/docs/secrets/) and [the TLS Certificates manual](/docs/tls_certificates/).

## Install the CLI and Sign In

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

Reach the API server from your machine without an ingress (leave it running in its own terminal):

```console
$ kubectl port-forward svc/argocd-server -n argocd 8080:443
```

Print the initial `admin` password generated at install:

```console
$ argocd admin initial-password -n argocd
```

Log in through the port-forward:

```console
$ argocd login localhost:8080 --username admin
```

Change the password with `argocd account update-password`, then delete the `argocd-initial-admin-secret` Secret. It only holds the generated password in clear text, and Argo CD recreates it if a new admin password ever has to be generated.

## Login and Contexts

Every CLI command after install talks to the API server. The CLI stores one context per server in `~/.config/argocd/config`.

Log in with a local account:

```console
$ argocd login argocd.example.test --username admin
```

Log in through single sign-on:

```console
$ argocd login argocd.example.test --sso
```

Log in behind a proxy that cannot pass HTTP/2 by adding the global `--grpc-web` flag:

```console
$ argocd login argocd.example.test --sso --grpc-web
```

Skip the API server and run against the Kubernetes API with your kubeconfig (core mode, useful when the API server is down):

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

Change your own password:

```console
$ argocd account update-password
```

Log out of a context when you leave a shared machine:

```console
$ argocd logout argocd.example.test
```

## Apps

With a working login, you create Applications. In production, define them as YAML in Git (often through an App of Apps, below); the CLI forms here are for learning, labs and inspection.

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

Create one that syncs itself, prunes, and self-heals:

```console
$ argocd app create <app> --repo https://git.example.test/org/fleet.git --path apps/web --dest-server https://kubernetes.default.svc --dest-namespace web --sync-policy automated --auto-prune --self-heal
```

Override a Helm value on an existing Helm-based application:

```console
$ argocd app set <app> --helm-set replicaCount=3
```

A value set this way lives only in the Application object on the cluster, not in Git. Put lasting changes in the repository.

Block in a script until the application is synced and healthy; the timeout is in seconds and the command exits nonzero when it expires:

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

An ApplicationSet stamps out Applications from a generator, such as a list of clusters, the directories in a Git repository, or open pull requests. Manage them with their own command group.

List ApplicationSets:

```console
$ argocd appset list
```

Create one from its manifest:

```console
$ argocd appset create appset.yaml
```

### App of Apps

An App of Apps is a root Application whose path contains only Application manifests. Syncing the root creates the children; each child then syncs its own workload. This is how you bootstrap a cluster from one command and keep every Application definition in Git. Give each child a common label in its manifest, such as `metadata.labels.fleet: <root-app>`, so you can act on the whole set from the CLI (see [Syncing](#syncing)).

## Syncing

Sync is where Git reaches the cluster. Most sync trouble comes from prune, hooks (Jobs that run before or after a sync), or a sync window.

Sync one application:

```console
$ argocd app sync <app>
```

Preview a sync without touching the cluster:

```console
$ argocd app sync <app> --dry-run
```

:::caution
`--prune` deletes live resources that are no longer in Git. A bad revision, a path typo, or an empty render prunes the whole application's resources. Run the dry-run first and read the delete list.
:::

Sync and delete what Git no longer defines:

```console
$ argocd app sync <app> --prune
```

Sync a single resource instead of the whole application, as `GROUP:KIND:NAME` (leave the group empty for core kinds, as in `:Service:web`):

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

Argo CD 3.0 changed resource tracking from the `app.kubernetes.io/instance` label to an annotation, so older runbooks that select children with `-l app.kubernetes.io/instance=<root-app>` match nothing on a default 3.x install. Use a label you set yourself in Git.

Retry a flaky sync automatically, with backoff between attempts:

```console
$ argocd app sync <app> --retry-limit 3
```

Check the project's sync windows before blaming anything else; a deny window blocks syncs:

```console
$ argocd proj windows list <project>
```

Stop a sync operation that is stuck:

```console
$ argocd app terminate-op <app>
```

The sync flags that change behavior, not only output:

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

## Diff and Drift

Before or after a sync, diff shows exactly what differs between the rendered target state and the live cluster. The command exits 0 when there is no diff, 1 when a diff exists, and 2 on an error, which makes it usable as a CI gate.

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

A **refresh** recomputes sync status from Git and the live cluster, using cached rendered manifests where Git has not changed. A **hard refresh** also discards the rendered-manifest cache and renders from scratch; use it when the repository moved but the diff looks stale.

Refresh while fetching status:

```console
$ argocd app get <app> --refresh
```

Hard refresh, invalidating the manifest cache:

```console
$ argocd app get <app> --hard-refresh
```

## History and Rollback

Every sync records a history entry with its revision, which gives you a fast way back while you fix Git.

Show the deployment history and IDs:

```console
$ argocd app history <app>
```

:::caution
Rollback re-applies an old revision and changes nothing in Git. Argo CD refuses to roll back an application with automated sync enabled, so disable automation first; the application then shows `OutOfSync` until you revert the commit in Git and re-enable automation.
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

## Health and Troubleshooting

When an application is synced but not working, read status in this order: which resources, what they say, what the controller did.

The health states you will read all day:

| State | Meaning |
| --- | --- |
| `Healthy` | Resource is ready and serving. |
| `Progressing` | Not ready yet, still moving; a deadline turns it `Degraded`. |
| `Degraded` | Failed, or missed its progress deadline. |
| `Suspended` | Intentionally paused, such as a suspended CronJob. |
| `Missing` | In Git, not on the cluster. |
| `Unknown` | Health assessment failed or returned no status; see [When It Breaks](#when-it-breaks). |

List every resource the application manages, with health and sync state:

```console
$ argocd app resources <app>
```

Show the same resources as a parent-child tree, the way the UI draws them:

```console
$ argocd app get <app> --output tree
```

Tail logs from the application's Pods, filtered to one workload:

```console
$ argocd app logs <app> --kind Deployment --name web --follow
```

Show the last lines from a specific container:

```console
$ argocd app logs <app> --container app --tail 100
```

The CLI has no `app events` subcommand; read the Application object's events from the cluster where Argo CD runs:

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

## Repos and Credentials

Argo CD needs read access to every repository an Application uses. Register each repository once with its credentials; a credential template (`repocreds`) covers a whole URL prefix, so new repositories under it need nothing more.

List registered repositories and their connection state:

```console
$ argocd repo list
```

Add an HTTPS Git repository with a username and token:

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

Add a Helm repository:

```console
$ argocd repo add https://charts.example.test --type helm --name charts
```

Add an OCI registry that hosts Helm charts:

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

Repository credentials are stored as Kubernetes Secrets in the `argocd` namespace. Keep the source of those Secrets out of plain Git; [the Secrets manual](/docs/secrets/) covers the options.

## Projects

Projects are Argo CD's tenancy boundary. A project bounds what its applications may deploy, from where, and to where, and carries roles and sync windows. Every Application belongs to one; the built-in `default` project allows everything, so create tighter projects for each team.

List projects:

```console
$ argocd proj list
```

Show one project's restrictions:

```console
$ argocd proj get <project>
```

List a project's roles; roles carry JWT tokens and policies for automation:

```console
$ argocd proj role list <project>
```

Test what your login can do before blaming RBAC:

```console
$ argocd account can-i sync applications '<project>/<app>'
```

## Admin Operations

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

Tail the API server logs:

```console
$ kubectl logs -n argocd deployment/argocd-server --tail 100
```

Tail the application controller, where sync and health decisions happen:

```console
$ kubectl logs -n argocd statefulset/argocd-application-controller --tail 100
```

Tail the repo server, where rendering and Git fetches happen:

```console
$ kubectl logs -n argocd deployment/argocd-repo-server --tail 100
```

Before a minor upgrade, read the upgrade notes for every minor you cross. Argo CD 3.0 made breaking changes that still surprise teams moving from 2.x (annotation-based tracking and stricter RBAC, covered below), and 3.6 changed diffing for applications that use server-side apply.

## When It Breaks

### Install Fails With Annotation Too Long

Symptom: `kubectl apply -f install.yaml` fails immediately with `metadata.annotations: Too long: must have at most 262144 bytes`, before Argo CD runs at all.

Cause: a plain `kubectl apply` stores the whole manifest in the `kubectl.kubernetes.io/last-applied-configuration` annotation, and the Application CRD exceeds that limit on its own. Re-run with server-side apply, which the install command above already uses:

```console
$ kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.6/manifests/install.yaml
```

If a runbook or script strips `--server-side` to make an older `kubectl` happy, upgrade `kubectl` instead; the CRD does not fit in a client-side annotation regardless of version.

### OutOfSync That Will Not Converge

Symptom: the application reports `OutOfSync` seconds after every successful sync, forever.

See exactly which fields differ:

```console
$ argocd app diff <app>
```

Three usual causes. A controller mutates fields after apply (replicas under a HorizontalPodAutoscaler, injected sidecars, webhook defaults): add an `ignoreDifferences` entry to the Application spec for that field. Resources deleted from Git but still live: sync with `--prune`. Hook resources regenerated on every render (generated names): mark them with the `argocd.argoproj.io/hook-delete-policy` annotation so each run cleans up.

Apply the prune case:

```console
$ argocd app sync <app> --prune
```

### Health Stuck Unknown

Symptom: resources show `Unknown` health and the application never goes green, usually custom resources whose health check fails or returns no status.

Confirm which kinds are `Unknown`:

```console
$ argocd app resources <app>
```

Fix it by adding a Lua health check for that kind under `resource.customizations.health.<group>_<kind>` in the `argocd-cm` ConfigMap, then hard refresh:

```console
$ argocd app get <app> --hard-refresh
```

### Sync Stuck on a PreSync Hook

Symptom: the operation phase sits in `Running` with a PreSync hook (usually a Job) that never completes; nothing else applies until it does.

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

Symptom: `repo list` shows `Failed`, or syncs error with `knownhosts: key is unknown` for SSH or `x509: certificate signed by unknown authority` for HTTPS.

Check the connection state:

```console
$ argocd repo list
```

Trust the Git server's SSH host key:

```console
$ ssh-keyscan git.example.test | argocd cert add-ssh --batch
```

Trust a private certificate authority for the Git server:

```console
$ argocd cert add-tls git.example.test --from ./ca.crt
```

[The SSH manual](/docs/ssh/) and [the TLS Certificates manual](/docs/tls_certificates/) cover host keys and private certificate authorities in depth.

### Permission Denied in One Client but Not the Other

Symptom: an action works in the CLI and returns `permission denied` in the UI, or the reverse. Both clients use the same RBAC rules; the difference is almost always which account or SSO group you are logged in as in each.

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

After an upgrade from 2.x, two 3.0 changes cause new denials. The `update` and `delete` actions on an application no longer cover its managed resources; grant `update/*` or `delete/*` explicitly. Viewing Pod logs now always requires an explicit `logs, get` permission.

### Application Stuck Deleting

Symptom: `argocd app delete` hangs and the Application sits in a deleting state indefinitely, usually because the destination cluster is unreachable so the cascade cannot finish.

Check the finalizer holding it open:

```console
$ kubectl get application <app> -n argocd -o jsonpath='{.metadata.finalizers}'
```

:::caution
Removing the `resources-finalizer.argocd.argoproj.io` finalizer deletes only the Application object; every resource it managed stays live on the destination cluster, unmanaged, and you must clean them up yourself.
:::

Release the stuck Application:

```console
$ kubectl patch application <app> -n argocd --type merge -p '{"metadata":{"finalizers":null}}'
```

### Stale Diff After a Force-Push

Symptom: syncs fail with a revision that no longer exists, or the diff shows content Git no longer contains, after history was rewritten upstream.

Throw away the cached manifests for the application:

```console
$ argocd app get <app> --hard-refresh
```

If every application on that repository is affected, restart the repo server to drop its cache wholesale:

```console
$ kubectl rollout restart deployment/argocd-repo-server -n argocd
```

### CRD Sync Fails With Annotation Too Long

Symptom: syncing a large CRD fails with `metadata.annotations: Too long: must have at most 262144 bytes`. Client-side apply stores the whole object in the `kubectl.kubernetes.io/last-applied-configuration` annotation, and big CRDs exceed the limit.

Sync that application with server-side apply:

```console
$ argocd app sync <app> --server-side
```

To make it permanent, add the `ServerSideApply=true` sync option to the Application spec, or set the `argocd.argoproj.io/sync-options: ServerSideApply=true` annotation on the one resource in Git. Since 3.6, applications with this option also compute diffs server-side, which adds load on the Kubernetes API server and lets validating webhooks reject a change at diff time.

## Quick Reference

| Task | Command |
| --- | --- |
| Install (manifests) | `kubectl apply -n argocd --server-side --force-conflicts -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.6/manifests/install.yaml` |
| Install (Helm) | `helm install argocd argo/argo-cd --version 10.20.9 --namespace argocd --create-namespace -f values.yaml` |
| Verify the install | `kubectl get pods -n argocd` |
| Log in | `argocd login <server> --sso` (or `--username admin`) |
| Who am I | `argocd account get-user-info` |
| List apps | `argocd app list` |
| App status | `argocd app get <app>` (`--refresh`, `--hard-refresh`) |
| Resource tree | `argocd app get <app> --output tree` |
| Diff | `argocd app diff <app>` (exit 1 means a diff exists) |
| Sync | `argocd app sync <app>` (`--dry-run`, `--prune`) |
| Sync a set by label | `argocd app sync -l <key>=<value>` |
| Wait for healthy | `argocd app wait <app> --timeout 300` |
| Stop a stuck sync | `argocd app terminate-op <app>` |
| History and rollback | `argocd app history <app>`, then `argocd app rollback <app> <id>` |
| Check a permission | `argocd account can-i <action> applications '<project>/<app>'` |
| Back up | `argocd admin export -n argocd > backup.yaml` |

| Setting | Default |
| --- | --- |
| Refresh interval | 120 seconds plus up to 60 seconds of jitter (`timeout.reconciliation` in `argocd-cm`) |
| Automated prune and self-heal | Off |
| Resource tracking | Annotation (since 3.0) |
| Install namespace | `argocd` |
| CLI config | `~/.config/argocd/config` |

## Sources

- [Argo CD command reference](https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd/) (every `argocd` command and flag used here, diff exit codes)
- [Getting started](https://argo-cd.readthedocs.io/en/stable/getting_started/) (install manifest, CLI install, initial password, port-forward login)
- [`argo-helm` chart `argo-cd` on Artifact Hub](https://artifacthub.io/packages/helm/argo/argo-cd) (chart version, `appVersion`, and the values this manual sets)
- [Automated sync policy](https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/) (prune and self-heal defaults, refresh interval, rollback restriction)
- [Sync options](https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/) (server-side apply and other sync options)
- [Diffing customization](https://argo-cd.readthedocs.io/en/stable/user-guide/diffing/) (`ignoreDifferences`)
- [Resource health](https://argo-cd.readthedocs.io/en/stable/operator-manual/health/) (health states and Lua health checks)
- [RBAC configuration](https://argo-cd.readthedocs.io/en/stable/operator-manual/rbac/) (policy format and actions)
- [Upgrading 2.14 to 3.0](https://argo-cd.readthedocs.io/en/stable/operator-manual/upgrading/2.14-3.0/) (annotation tracking, fine-grained RBAC, logs RBAC)
- [Upgrading 3.5 to 3.6](https://argo-cd.readthedocs.io/en/stable/operator-manual/upgrading/3.5-3.6/) (server-side diff with server-side apply, `--local-include` defaults)
- [Release process and cadence](https://argo-cd.readthedocs.io/en/stable/developer-guide/release-process-and-cadence/) (quarterly minors, three supported minors)
- [Argo CD releases](https://github.com/argoproj/argo-cd/releases) (3.6.0 and 3.6.6 release dates, and the skipped 3.6.5)
- [`argo-helm` chart source and README](https://github.com/argoproj/argo-helm/tree/main/charts/argo-cd) (the community-maintained disclaimer, chart version 10.20.9 and its `appVersion`)
- [OpenGitOps principles](https://opengitops.dev/) (the four GitOps principles)

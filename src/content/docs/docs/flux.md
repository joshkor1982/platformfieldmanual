---
title: "Flux Field Manual"
description: "Bootstrap Flux, then reconcile, suspend, trace, upgrade, and debug GitOps delivery from the flux CLI."
sidebar:
  label: "Flux"
  order: 63
---

Download the [Flux PDF](/field-manuals/flux.pdf) for offline use, the [EPUB](/field-manuals/epub/flux.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#flux-field-manual).

## About This Manual

This manual covers Flux 2 from the `flux` CLI: bootstrapping a cluster from Git, defining sources, Kustomizations and Helm releases, day-to-day reconcile and suspend, image automation, upgrades, and diagnosing the failures you meet most. It does not cover multi-tenancy lockdown, sharding or the Flux Operator in depth. It is for engineers who already deploy with `kubectl` and keep manifests in Git; if you do not, start with [the Kubernetes manual](/docs/kubernetes/) and [the Git manual](/docs/git/).

It was checked against the official Flux documentation on 2026-12-12 and written against **Flux 2.10**. Version 2.10.0 shipped on 2026-10-26, and the newest patch on the check date was 2.10.2 (2026-12-10). Flux 2.10 supports Kubernetes 1.35 (1.35.2 or later), 1.36 (1.36.1 or later) and 1.37; the project supports only the three newest Kubernetes minors. Upgrade warnings for 2.9 and 2.10 are in [Upgrading Flux](#upgrading-flux). [Deploy Flux](#deploy-flux) covers installing the controllers with plain manifests, the official path, or with the community Helm chart `fluxcd-community/flux2` **2.20.0** (controller `appVersion` 2.10.0); Docker Compose does not apply, because Flux runs only as Kubernetes controllers.

## What Flux Is

Flux is a GitOps toolkit for Kubernetes. GitOps is a way of running systems in which the desired state lives as declarative files in a version-controlled source such as Git, and a software agent running beside the system pulls that state and continuously reconciles the live system toward it. The OpenGitOps project states this as four principles: declarative, versioned and immutable, pulled automatically, and continuously reconciled. A change to production is a commit; undoing it is a revert.

Flux is the agent, built as a set of Kubernetes controllers. Each controller watches its own custom resources and does one job. You describe what you want with those resources, commit them to Git, and the controllers make the cluster match. Every Flux object carries an `interval`: how often the controller rechecks its source and reapplies, so drift is corrected on a timer even when nothing changed in Git.

The objects the rest of this manual uses:

- A **source** fetches an artifact on an interval: a `GitRepository` (a branch, tag or commit), an `OCIRepository` (an artifact in a container registry), a `HelmRepository` (a chart index) or a `Bucket` (S3-compatible storage). The source-controller runs them.
- A **Kustomization** (the Flux object, `kustomize.toolkit.fluxcd.io`) applies one path from a source to the cluster, prunes what you remove from Git, and checks health. It is not the same thing as the `kustomization.yaml` file of the Kustomize tool, although the controller runs Kustomize on the path. The kustomize-controller runs them.
- A **HelmRelease** installs and upgrades a [Helm](/docs/helm/) chart with values you supply. The helm-controller runs them.
- **Alerts** and **Providers** send events to chat and incident tools, and **Receivers** accept webhooks that trigger an immediate reconcile. The notification-controller runs them.
- **Reconcile** is one pass of a controller: fetch, build, apply, check health, record status.

A concrete example: a `GitRepository` named `fleet` tracks `main` every minute, and a Kustomization named `apps` applies `./apps/production` from it every ten minutes. You merge a change to `main`; within a minute the source has the new commit, and the Kustomization applies it on its next pass, or at once if you run `flux reconcile`.

[Argo CD](/docs/argocd/) implements the same GitOps principles. Pick Flux when you want lightweight per-cluster controllers configured only through Kubernetes objects, with no UI or API server to run; pick Argo CD when teams want a web UI, SSO-backed RBAC and one control plane that deploys to many clusters.

## Deploy Flux

Flux runs only as a set of controllers on a Kubernetes cluster, so Docker Compose does not apply. Both methods below need the `flux` CLI on your machine first. Install it with Homebrew:

```console
$ brew install fluxcd/tap/flux
```

Or install it with the project's script on Linux:

```console
$ curl -s https://fluxcd.io/install.sh | sudo bash
```

Print the CLI version:

```console
$ flux --version
```

Check cluster prerequisites before touching anything:

```console
$ flux check --pre
```

### On Kubernetes With Helm

Choose Helm when your platform already deploys everything through Helm and you want flux-system managed the same way; most teams instead use the CLI's native install, covered next, because `flux bootstrap` wires the result to Git in one step. The Flux project itself publishes no Helm chart for its own controllers. A community chart, [`fluxcd-community/flux2` on Artifact Hub](https://artifacthub.io/packages/helm/fluxcd-community/flux2), maintained by the fluxcd-community on a best-effort basis, installs the same controllers. Its current release, chart 2.20.0, ships controller appVersion 2.10.0; a community chart release can lag the CLI's own patch version, so confirm the appVersion before you rely on a specific patch. The [Flux Operator](https://fluxoperator.dev/), a separate project this manual does not cover in depth, publishes its own official chart for teams that want declarative lifecycle management of the controllers instead.

Add the chart repository:

```console
$ helm repo add fluxcd-community https://fluxcd-community.github.io/helm-charts
```

Update the local chart index:

```console
$ helm repo update fluxcd-community
```

Save a values file with the controllers a lab needs; the image automation controllers stay off until you reach [Image Automation](#image-automation):

```yaml
# values.yaml
watchAllNamespaces: true   # Reconcile custom resources in every namespace, not only flux-system.
installCRDs: true          # Install the Flux CRDs with the chart.
sourceController:
  create: true
kustomizeController:
  create: true
helmController:
  create: true
notificationController:
  create: true
imageAutomationController:
  create: false             # Set true and add imageReflectionController.create to follow Image Automation.
imageReflectionController:
  create: false
multitenancy:
  enabled: false            # Set true to apply the multi-tenancy lockdown this manual does not cover.
```

Install the chart, pinned, into its own namespace:

```console
$ helm install flux-system fluxcd-community/flux2 --version 2.20.0 --namespace flux-system --create-namespace -f values.yaml
```

Confirm every controller pod is running:

```console
$ kubectl get pods -n flux-system
```

Run the same health check the CLI path uses:

```console
$ flux check
```

### On Kubernetes With Manifests

This is the official path, and the one `flux bootstrap` uses underneath, so prefer it unless something in your platform already standardized on Helm. Export the install manifests for a pinned version instead of hand-writing Deployments for each controller:

```console
$ flux install --version=v2.10.2 --namespace=flux-system --export > flux-system.yaml
```

Apply them:

```console
$ kubectl apply -f flux-system.yaml
```

Confirm every controller pod is running:

```console
$ kubectl get pods -n flux-system
```

Run Flux's own health check, which confirms the API versions, controller versions and cluster compatibility all agree:

```console
$ flux check
```

`flux bootstrap`, covered next, performs this same manifest install and then commits the manifests to a Git repository, so the cluster's install becomes self-managing. Running `flux install` directly, without bootstrap, suits a cluster where something else (this platform's own GitOps layer, or a packaging pipeline) already owns the Git side.

A lab install has no persistence to size and no replicas to raise; production hardening for Flux is mostly about the Git side it reconciles against, not the controllers themselves. Protect the deploy key or token bootstrap uses, as [the Secrets manual](/docs/secrets/) covers, and decrypt Secrets at apply time with SOPS rather than committing them in the clear, as [Kustomizations](#kustomizations) shows.

## Bootstrap a Cluster From Git

With the controllers reachable by one of the methods above, or installed fresh by the command below, bootstrap wires the cluster to a Git repository so Flux manages its own upgrades from Git. Running it again is safe; it upgrades the controllers when the CLI is newer.

Export a GitHub personal access token for bootstrap:

```console
$ export GITHUB_TOKEN=<token>
```

Bootstrap against a GitHub organization repository:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --branch=main --path=clusters/<cluster>
```

Bootstrap against a personal GitHub repository:

```console
$ flux bootstrap github --owner=<user> --repository=<repo> --personal --path=clusters/<cluster>
```

Bootstrap any Git server over SSH with a deploy key you provide:

```console
$ flux bootstrap git --url=ssh://git@git.example.test/org/fleet.git --branch=main --path=clusters/<cluster> --private-key-file=./identity
```

Bootstrap over HTTPS with token auth instead of a deploy key:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --path=clusters/<cluster> --token-auth
```

Include the image automation controllers at bootstrap:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --path=clusters/<cluster> --components-extra=image-reflector-controller,image-automation-controller
```

Grant the deploy key write access when image automation will push commits:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --path=clusters/<cluster> --read-write-key
```

Verify a finished installation:

```console
$ flux check
```

The Flux Operator is a supported alternative to `flux bootstrap`: it manages the Flux installation declaratively and can upgrade the controllers on its own. This manual uses the CLI bootstrap path; [Deploy Flux](#deploy-flux) covers installing the controllers without wiring them to Git.

:::caution
`flux uninstall` deletes the Flux components, CRDs, and every Flux custom resource on the cluster. Workloads already deployed keep running, but nothing reconciles them afterward.
:::

Remove Flux from a cluster:

```console
$ flux uninstall --namespace=flux-system
```

## Source Objects

Every other Flux object consumes a source, so you define sources first. A source fetches an artifact (Git tree, Helm index, OCI artifact, or bucket contents) on an interval and stores it inside the cluster for the other controllers.

Create a Git source tracking a branch:

```console
$ flux create source git fleet --url=https://git.example.test/org/fleet --branch=main --interval=1m
```

Create a Git source pinned to a semver tag range:

```console
$ flux create source git podinfo --url=https://git.example.test/org/podinfo --tag-semver=">=6.0.0 <7.0.0"
```

Create a Git source over SSH; Flux generates the deploy key and known hosts Secret for you:

```console
$ flux create source git fleet --url=ssh://git@git.example.test/org/fleet --branch=main
```

Git ref selection, one flag at a time; the most specific wins:

| Flag | Tracks |
| --- | --- |
| `--branch` | The tip of a branch; the usual choice for environments. |
| `--tag` | One exact tag; nothing moves until you retag. |
| `--tag-semver` | The highest tag inside a semver range. |
| `--commit` | One exact SHA; fully frozen. |

Create an HTTPS Helm repository source:

```console
$ flux create source helm charts --url=https://charts.example.test --interval=10m
```

Create an OCI artifact source for plain manifests:

```console
$ flux create source oci apps --url=oci://registry.example.test/manifests/apps --tag=latest --interval=5m
```

Create an OCI source that refuses any artifact without a valid [Cosign](/docs/cosign/) keyless signature from the expected CI identity:

```console
$ flux create source oci apps --url=oci://registry.example.test/manifests/apps --tag=latest --verify-provider=cosign --verify-issuer="^https://token.actions.githubusercontent.com$" --verify-subject="^https://github.com/<org>/<repo>/" --interval=5m
```

Create an S3-compatible bucket source:

```console
$ flux create source bucket cfg --bucket-name=cfg --endpoint=s3.example.test:9000 --access-key=<key> --secret-key=<secret> --interval=10m
```

List every source of every kind, cluster-wide:

```console
$ flux get sources all -A
```

List only Git sources:

```console
$ flux get sources git -A
```

Store Git credentials for an existing source:

```console
$ flux create secret git fleet-auth --url=https://git.example.test/org/fleet --username=<user> --password=<token>
```

Credentials end up as Kubernetes Secrets in the source's namespace. Keep them out of plain Git; [the Secrets manual](/docs/secrets/) covers the options.

## Kustomizations

With a source in place, a Kustomization says which path from it to apply, how often, and what must be healthy before it counts as done.

Create a Kustomization from a Git source:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps/production" --prune --interval=10m
```

Create one that waits for every applied workload to become healthy:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps/production" --prune --wait --health-check-timeout=3m --interval=10m
```

Create one with explicit health checks on named workloads:

```console
$ flux create kustomization infra --source=GitRepository/fleet --path="./infra" --prune --health-check="Deployment/ingress-nginx-controller.ingress-nginx" --health-check-timeout=2m
```

Chain Kustomizations so apps apply only after infra is ready:

```console
$ flux create kustomization apps --depends-on=infra --source=GitRepository/fleet --path="./apps/production" --prune --interval=10m
```

Create one from an OCI source:

```console
$ flux create kustomization apps --source=OCIRepository/apps --prune --interval=5m
```

Force every object into one namespace regardless of what the manifests say:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps" --target-namespace=apps --prune --interval=10m
```

Decrypt SOPS-encrypted Secrets at apply time, with the decryption key held in a cluster Secret:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps/production" --prune --decryption-provider=sops --decryption-secret=sops-age --interval=10m
```

List Kustomizations cluster-wide with their revisions:

```console
$ flux get kustomizations -A
```

Show what a Kustomization manages, as a tree:

```console
$ flux tree kustomization apps -n flux-system
```

## Helm Releases

A HelmRelease is Flux's version of `helm upgrade --install`: the helm-controller installs and upgrades a chart from a source, with values composed from files, ConfigMaps, and Secrets. Do not run `helm upgrade` by hand against a release Flux owns; the next reconcile undoes it.

Create a release from a Helm repository with a version range:

```console
$ flux create hr podinfo --source=HelmRepository/charts --chart=podinfo --chart-version=">6.0.0" --interval=10m
```

Create a release from a chart directory in Git:

```console
$ flux create hr podinfo --source=GitRepository/fleet --chart=./charts/podinfo --interval=10m
```

For a chart in an OCI registry, define an `OCIRepository` for the chart and point the release at it with `--chart-ref`. The source-controller selects the Helm chart layer of the artifact by default.

Create the OCI source for the chart:

```console
$ flux create source oci podinfo-chart --url=oci://registry.example.test/charts/podinfo --tag=<x.y.z> --interval=10m
```

Create the release from that source:

```console
$ flux create hr podinfo --chart-ref=OCIRepository/podinfo-chart.flux-system --interval=10m
```

Create a release with values from local YAML files:

```console
$ flux create hr podinfo --source=HelmRepository/charts --chart=podinfo --values=./values.yaml --values=./values-prod.yaml
```

Create a release that reads values from a Secret on the cluster:

```console
$ flux create hr podinfo --source=HelmRepository/charts --chart=podinfo --values-from=Secret/podinfo-values
```

Create a release into another namespace, creating it if needed:

```console
$ flux create hr podinfo --source=HelmRepository/charts --chart=podinfo --target-namespace=apps --create-target-namespace
```

List Helm releases cluster-wide:

```console
$ flux get helmreleases -A
```

Print the final merged values a release is running with:

```console
$ flux debug hr podinfo --show-values
```

:::note
`flux debug hr --show-values` prints secret values referenced by `valuesFrom` in clear text. Keep the output off shared terminals and out of tickets.
:::

By default a failed install or upgrade is not retried (`retries: 0` under `spec.install.remediation` and `spec.upgrade.remediation`); the release stays failed until the next change or a manual reset. Set a retry count in the HelmRelease when you want Flux to roll back and try again.

## Day to Day

Between incidents, you see everything, nudge a reconcile, pause an object, and preview a change before you push it.

Print the status of every Flux resource on the cluster:

```console
$ flux get all -A
```

List only the objects that are not ready:

```console
$ flux get all -A --status-selector ready=false
```

Apply a Kustomization now, without waiting for its interval:

```console
$ flux reconcile kustomization apps
```

Refresh the source first, then apply, when the change has just merged:

```console
$ flux reconcile kustomization apps --with-source
```

Refresh a source by itself:

```console
$ flux reconcile source git fleet
```

Trigger a Helm release reconcile:

```console
$ flux reconcile hr podinfo
```

Suspend a Kustomization during manual surgery so Flux stops reverting your changes:

```console
$ flux suspend kustomization apps
```

Resume it when you are done; resume triggers an immediate reconcile:

```console
$ flux resume kustomization apps
```

Suspend a Helm release the same way:

```console
$ flux suspend hr podinfo
```

Preview what a local change would do to the cluster before you push it; exit code 1 means differences were found:

```console
$ flux diff kustomization apps --path ./apps/production
```

Diff using a local copy of the Kustomization definition too:

```console
$ flux diff kustomization apps --path ./apps/production --kustomization-file ./apps.yaml
```

Render the manifests the way the controller builds them, without applying anything:

```console
$ flux build kustomization apps --path ./apps/production
```

Watch Kustomization status change during a rollout:

```console
$ flux get kustomizations -A --watch
```

## Image Automation

Image automation closes the loop from a container registry back to Git: when a new image tag appears, Flux commits the new tag to your manifests, and the normal reconcile deploys it. It needs the two extra controllers from bootstrap and a deploy key with write access.

Three objects do the work. An ImageRepository scans a registry for tags, an ImagePolicy picks the newest tag that matches a rule, and an ImageUpdateAutomation commits the result back to Git wherever a marker comment points at the policy.

Create a repository scanner:

```console
$ flux create image repository podinfo --image=registry.example.test/podinfo --interval=5m
```

Create a policy that tracks a semver range:

```console
$ flux create image policy podinfo --image-ref=podinfo --select-semver=">=6.0.0"
```

Create the automation that writes commits:

```console
$ flux create image update flux-system --git-repo-ref=flux-system --git-repo-path="./clusters/production" --checkout-branch=main --author-name=fluxbot --author-email=fluxbot@example.test
```

Without `--commit-template`, Flux writes a default commit message. Custom templates read the `.Changed` data (for example `{{ .Changed.Summary }}`, one line per image update). Older examples use `.Updated`, which is deprecated.

List every image automation object and the tag each policy resolved:

```console
$ flux get images all -A
```

Force a registry rescan:

```console
$ flux reconcile image repository podinfo
```

The automation only rewrites fields tagged with a marker comment in Git, for example `# {"$imagepolicy": "flux-system:podinfo"}` after an image field. Append `:tag` or `:name` to the policy reference to rewrite only that part of the image.

## Debugging

When something is not ready, work the chain in order: source fetched, artifact built, applied, healthy. Each command below answers one link. `flux events` and `flux logs` are marked preview upstream, so their output format can change between minor releases.

Show Kubernetes events from all Flux objects:

```console
$ flux events -A
```

Show events for one object:

```console
$ flux events --for Kustomization/apps
```

Stream controller logs, errors only:

```console
$ flux logs --level=error -A --follow
```

Show logs scoped to one object:

```console
$ flux logs --kind=Kustomization --name=apps --namespace=flux-system
```

Trace any workload back to the Flux object, source, and revision that manages it:

```console
$ flux trace -n apps deployment podinfo
```

Print a cluster-wide report of Flux resources, reconcile state, and artifact storage:

```console
$ flux stats -A
```

Check controller health after an incident:

```console
$ flux check
```

## Exporting Live Objects

Export turns live Flux objects into YAML you can commit, which is how you bring a cluster that was set up by hand under GitOps.

Export every Git source as YAML:

```console
$ flux export source git --all > sources.yaml
```

Export one Kustomization:

```console
$ flux export kustomization apps > apps.yaml
```

Export every Helm release:

```console
$ flux export helmrelease --all > releases.yaml
```

Generate YAML at create time instead of applying it, for any `flux create` command:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps/production" --prune --interval=10m --export > apps.yaml
```

## Upgrading Flux

Flux removes old API versions on a schedule, so an upgrade has an order: move the objects stored in the cluster to the current API versions, move the manifests in Git, then upgrade the controllers. `flux migrate` does the first two steps and must run before each minor upgrade.

Two recent releases break things you may meet:

- Flux 2.9 removed the `image.toolkit.fluxcd.io/v1beta2` and `notification.toolkit.fluxcd.io/v1beta2` APIs from the CRDs. Manifests that still use them fail to apply.
- Flux 2.10 promoted `Alert`, `Provider` and `Event` to `notification.toolkit.fluxcd.io/v1`. Converting a `v1beta3` object drops deprecated fields such as `Alert.spec.summary` and `Provider.spec.interval`; use `eventMetadata.summary` instead. The default Flux RBAC also stopped granting `create` on `serviceaccounts/token`, and the image tag database moved to Flux's artifact storage, so the first reconcile after the upgrade rescans every ImageRepository. Read the 2.10 release notes before you upgrade if you rely on workload identity.

Migrate every Flux object stored in the cluster to the latest API versions:

```console
$ flux migrate
```

Preview a migration of the manifests in a checked-out repository, without changing files:

```console
$ flux migrate -f . --dry-run
```

Migrate the manifests, then review and commit the diff:

```console
$ flux migrate -f .
```

Then upgrade the controllers by running your original bootstrap command with the new CLI, and confirm:

```console
$ flux check
```

## When It Breaks

### Install Fails Because a CRD Already Exists

Symptom: `flux install`, `flux bootstrap`, or a Helm install of the community chart fails with `CustomResourceDefinition "kustomizations.kustomize.toolkit.fluxcd.io" already exists`, usually after switching install methods on the same cluster.

Check which tool owns the CRDs:

```console
$ kubectl get crd kustomizations.kustomize.toolkit.fluxcd.io -o jsonpath='{.metadata.labels}'
```

A Helm-owned CRD carries `app.kubernetes.io/managed-by: Helm`; a manifest install carries Flux's own labels instead. Pick one installer per cluster. To move from a manifest install to the Helm chart, uninstall with the same method that created the resources first:

```console
$ flux uninstall --namespace=flux-system
```

Then install with the other method on a clean namespace, rather than layering one on top of the other.

### Kustomization Stuck Not Ready

Symptom: `READY False` with a message such as `health check failed after 2m0s` or `dependency 'flux-system/infra' is not ready`, and the message never changes.

List every failing object to find the first broken link:

```console
$ flux get all -A --status-selector ready=false
```

Read the events for the stuck object:

```console
$ flux events --for Kustomization/apps
```

Fix the failing workload or dependency it names, then force the chain:

```console
$ flux reconcile kustomization apps --with-source
```

### Source Fetch Fails

Symptom: a GitRepository shows `READY False` with `failed to checkout and determine revision`, `authentication required`, or `ssh: handshake failed: knownhosts: key mismatch` after a Git server move or key rotation.

Find the failing sources:

```console
$ flux get sources all -A --status-selector ready=false
```

Recreate the Git Secret; for SSH URLs this also refreshes the known hosts entry:

```console
$ flux create secret git flux-system --url=ssh://git@git.example.test/org/fleet.git --private-key-file=./identity
```

Retry the fetch:

```console
$ flux reconcile source git flux-system
```

### Helm Release Retries Exhausted

Symptom: `install retries exhausted` or `upgrade retries exhausted` in the HelmRelease status, and the controller stops attempting.

Read the release status and last failure:

```console
$ flux debug hr podinfo --show-status
```

Reset the failure counter so reconciliation resumes:

```console
$ flux reconcile hr podinfo --reset
```

Force a one-off upgrade when the release is wedged between revisions:

```console
$ flux reconcile hr podinfo --force
```

### Drift That Will Not Correct

Symptom: a field you set in Git keeps reverting seconds after each reconcile. The kustomize-controller applies server-side and takes fields back from people editing with `kubectl`, but another controller (a HorizontalPodAutoscaler, a VerticalPodAutoscaler, an operator) writes the field right back.

See who owns the contested field:

```console
$ kubectl get deployment podinfo -n apps --show-managed-fields -o yaml
```

If the other manager is a controller doing its job, remove the field from Git (for example, drop `replicas` when an autoscaler scales the workload). If it was a hand edit, reconcile to take ownership back:

```console
$ flux reconcile kustomization apps --with-source
```

### Suspended and Forgotten

Symptom: an object never updates, events show nothing recent, and the `SUSPENDED` column reads `True`. Someone paused it during an incident and never resumed it.

Find suspended Kustomizations cluster-wide:

```console
$ kubectl get kustomizations -A -o jsonpath='{range .items[?(@.spec.suspend==true)]}{.metadata.namespace}/{.metadata.name}{"\n"}{end}'
```

Resume the object; this also triggers an immediate reconcile:

```console
$ flux resume kustomization apps
```

Repeat the check for `helmreleases`, `gitrepositories`, and `imageupdateautomations`; each kind suspends independently.

### Image Automation Not Committing

Symptom: the ImagePolicy resolves a new tag but no commit appears in Git.

Check every link in the chain at once:

```console
$ flux get images all -A
```

Read the automation's events for push failures:

```console
$ flux events --for ImageUpdateAutomation/flux-system
```

A `push` or `permission` error means the deploy key is read-only; bootstrap again with write access:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --path=clusters/<cluster> --read-write-key
```

If events show a clean run but no file changes, the marker comments are missing: every image field the automation should rewrite needs `# {"$imagepolicy": "<namespace>:<policy>"}` on the same line in Git.

### Kustomize Build Failed

Symptom: the Kustomization reports `kustomize build failed` with an error such as `accumulating resources` or a missing file, usually right after a repository reorganization.

Reproduce the build locally against your working tree instead of guessing from the status message:

```console
$ flux build kustomization apps --path ./apps/production
```

The local build prints the same error with the offending file. Fix the `kustomization.yaml` resource list or the Kustomization's `--path`, push, and reconcile:

```console
$ flux reconcile kustomization apps --with-source
```

### No Matches for Kind After an Upgrade

Symptom: after upgrading the CLI or running bootstrap again, applies fail with `no matches for kind "ImagePolicy" in version "image.toolkit.fluxcd.io/v1beta2"`, or a CRD refuses to drop a stored version. Something still uses an API version that the new release removed.

Migrate the objects stored in the cluster first:

```console
$ flux migrate
```

Then migrate the manifests in Git and commit the result:

```console
$ flux migrate -f .
```

Then upgrade the controllers by running your bootstrap command again. Keep that order: stored versions, manifests, controllers.

## Quick Reference

| Task | Command |
| --- | --- |
| Check prerequisites | `flux check --pre` |
| Install with manifests, pinned | `flux install --version=v2.10.2 --namespace=flux-system --export \| kubectl apply -f -` |
| Install with Helm | `helm install flux-system fluxcd-community/flux2 --version 2.20.0 -n flux-system --create-namespace -f values.yaml` |
| Bootstrap | `flux bootstrap github --owner=<org> --repository=<repo> --path=clusters/<cluster>` |
| Verify the install | `flux check` |
| Everything not ready | `flux get all -A --status-selector ready=false` |
| Reconcile now | `flux reconcile kustomization <name> --with-source` |
| Pause and resume | `flux suspend kustomization <name>`, `flux resume kustomization <name>` |
| Preview a change | `flux diff kustomization <name> --path <dir>` (exit 1 means differences) |
| Render locally | `flux build kustomization <name> --path <dir>` |
| Events for an object | `flux events --for <Kind>/<name>` |
| Who manages a workload | `flux trace -n <ns> <kind> <name>` |
| Helm release values | `flux debug hr <name> --show-values` |
| Unstick a Helm release | `flux reconcile hr <name> --reset` |
| Before a minor upgrade | `flux migrate`, then `flux migrate -f .` |
| Export live objects | `flux export <kind> --all` |

| Setting | Default |
| --- | --- |
| Namespace | `flux-system` |
| Default components | source-controller, kustomize-controller, helm-controller, notification-controller |
| Extra components | image-reflector-controller, image-automation-controller, source-watcher |
| Source interval from `flux create source git` | 1 minute |
| Health check timeout | 2 minutes |
| Helm install and upgrade retries | 0 (no retry) |

## Sources

- [Flux CLI reference](https://fluxcd.io/flux/cmd/) (every `flux` command and flag used here, including `migrate`, `events` and `logs`)
- [Installation](https://fluxcd.io/flux/installation/) (CLI install, bootstrap, idempotent upgrades, Flux Operator as an alternative)
- [Flux components](https://fluxcd.io/flux/components/) (source, kustomize, helm, notification and image controllers and their APIs)
- [HelmRelease API](https://fluxcd.io/flux/components/helm/helmreleases/) (`chartRef` with OCIRepository, remediation retry defaults)
- [ImageUpdateAutomation API](https://fluxcd.io/flux/components/image/imageupdateautomations/) (commit template data and marker comments)
- [Flux 2.10.0 release notes](https://github.com/fluxcd/flux2/releases/tag/v2.10.0) (Kubernetes compatibility, notification v1, RBAC and image storage breaking changes)
- [Flux 2.9.0 release notes](https://github.com/fluxcd/flux2/releases/tag/v2.9.0) (removal of `v1beta2` image and notification APIs)
- [Flux releases](https://github.com/fluxcd/flux2/releases) (2.10.0, 2.10.1 and 2.10.2 release dates)
- [`flux install` reference](https://fluxcd.io/flux/cmd/flux_install/) (`--version`, `--components-extra`, `--export` and the `ghcr.io/fluxcd` registry default)
- [`flux2` chart on Artifact Hub](https://artifacthub.io/packages/helm/fluxcd-community/flux2) (community chart version, controller appVersion and toggles)
- [Flux Operator](https://fluxoperator.dev/) (the separate, officially referenced lifecycle-management alternative to `flux bootstrap`)
- [OpenGitOps principles](https://opengitops.dev/) (the four GitOps principles)

---
title: "Flux Field Manual"
description: "Bootstrap Flux, then reconcile, suspend, trace, upgrade, and debug GitOps delivery from the flux CLI."
sidebar:
  label: "Flux"
  order: 80
---

Download the [Flux PDF](/field-manuals/flux.pdf) for offline use, the [EPUB](/field-manuals/epub/flux.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#flux-field-manual).

## About This Manual

This manual covers Flux 2 from the `flux` CLI: bootstrapping a cluster from Git, defining sources, Kustomizations and Helm releases, day-to-day reconcile and suspend, image automation, alerts, upgrades, and diagnosing the failures you meet most. Multi-tenancy lockdown, sharding and the Flux Operator get only a short mention. It is for engineers who already deploy with `kubectl` and keep manifests in Git; if you do not, start with [the Kubernetes manual](/docs/kubernetes/) and [the Git manual](/docs/git/). To set up a new cluster, start at [Bootstrap a Cluster From Git](#bootstrap-a-cluster-from-git).

It was checked against the official Flux documentation on 2026-12-12 and written against **Flux 2.10**. Version 2.10.0 shipped on 2026-10-26, and the newest patch on the check date was 2.10.2 (2026-12-10). Flux 2.10 supports Kubernetes 1.35 (1.35.2 or later), 1.36 (1.36.1 or later) and 1.37; the project supports only the three newest Kubernetes minors. Upgrade warnings for 2.9 and 2.10 are in [Upgrade Flux Safely](#upgrade-flux-safely). [Deploy Flux](#deploy-flux) covers installing the controllers with plain manifests, the official path, or with the community Helm chart `fluxcd-community/flux2` **2.20.0** (controller `appVersion` 2.10.0).

## Flux Purpose and Scope

Flux is a GitOps toolkit for Kubernetes. GitOps is a way of running systems in which the desired state lives as declarative files in a version-controlled source such as Git. A software agent running beside the system pulls that state and continuously reconciles the live system toward it. The OpenGitOps project states this as four principles: declarative, versioned and immutable, pulled automatically, and continuously reconciled. A change to production is a commit; undoing it is a revert.

Flux is that agent, built as a set of Kubernetes controllers. A controller is a program in the cluster that watches one type of object and acts on it. Flux adds its own object types to the Kubernetes API through custom resource definitions (CRDs), and each controller watches its own custom resources and does one job. You describe what you want with those resources, commit them to Git, and the controllers make the cluster match. Sources and reconcilers carry an `interval` suited to their job: how often the controller rechecks its source or reapplies. A Kustomization corrects drift (a difference between the cluster and Git, for example after someone edits a Deployment with `kubectl`) on that timer even when nothing changed in Git. A HelmRelease corrects drift in its live resources only when you set `spec.driftDetection.mode: enabled`; drift detection is disabled by default. Notification objects such as Alerts have no such timer; they react to matching events.

The objects the rest of this manual uses:

- A **source** fetches an artifact on an interval. An artifact is a packed copy of the content the source points at, stored inside the cluster for the other controllers. The source kinds are `GitRepository` (a branch, tag or commit), `OCIRepository` (an artifact in a container registry), `HelmRepository` (a chart index) and `Bucket` (S3-compatible storage). The source-controller runs them.
- A **Kustomization** (the Flux object, `kustomize.toolkit.fluxcd.io`) applies one path from a source to the cluster, prunes (deletes from the cluster) what you remove from Git, and checks health. It is not the same thing as the `kustomization.yaml` file of the Kustomize tool, although the controller runs Kustomize on the path. The kustomize-controller runs them.
- A **HelmRelease** installs and upgrades a [Helm](/docs/helm/) chart with values you supply. The helm-controller runs them.
- **Alerts** and **Providers** send events to chat and incident tools, and **Receivers** accept webhooks that trigger an immediate reconcile. The notification-controller runs them.
- **Reconcile** is one pass of a controller: fetch, build, apply, check health, record status.

A concrete example: a `GitRepository` named `fleet` tracks `main` every minute, and a Kustomization named `apps` applies `./apps/production` from it every ten minutes. You merge a change to `main`. Within a minute the source has the new commit. When the source publishes a new revision, it triggers the Kustomization without waiting for the ten-minute interval; the interval governs drift correction when nothing new arrives. `flux reconcile kustomization apps --with-source` requests both steps at once. The figure shows that path, one controller per step.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/flux-light.svg" alt="How a change in Git reaches the cluster under Flux. 1: the source-controller in the flux-system namespace fetches the Git repository, or a Helm or OCI registry or a bucket, on an interval and stores the content as an artifact inside the cluster. 2: the kustomize-controller downloads that artifact for each Kustomization, and the helm-controller downloads chart artifacts for each HelmRelease. 3: each applies the result through the Kubernetes API server, which holds the live objects. The notification-controller sends events to a chat tool. Every step is a pull started inside the cluster; nothing outside pushes changes in." width="760" height="462" loading="lazy" />
  <img class="fig-d" src="/diagrams/flux-dark.svg" alt="" aria-hidden="true" width="760" height="462" loading="lazy" />
  <figcaption>Each controller does one step: the source-controller fetches and stores an artifact, then the kustomize-controller and helm-controller apply it. Flux pulls the change from inside the cluster, so nothing outside pushes it in.</figcaption>
</figure>

[Argo CD](/docs/argocd/) implements the same GitOps principles. Pick Flux when you want lightweight per-cluster controllers configured only through Kubernetes objects, with no UI or API server to run. Pick Argo CD when teams want a web UI, SSO-backed RBAC and one control plane that deploys to many clusters.

## Deploy Flux

Flux runs only as a set of controllers on a Kubernetes cluster, so Docker Compose does not apply. This section installs the controllers without connecting them to Git. If you want Flux to manage itself from a Git repository, which is the usual setup, you can skip to [Bootstrap a Cluster From Git](#bootstrap-a-cluster-from-git) after you install the CLI and run the prerequisite check.

Both methods below need the `flux` CLI on your machine first. Install it with Homebrew:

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

Check cluster prerequisites before you change anything. The check reads your current kubeconfig context and confirms the Kubernetes version is supported; it installs nothing:

```console
$ flux check --pre
```

### On Kubernetes With Helm

Choose Helm when your platform already deploys everything through Helm and you want `flux-system` managed the same way. Most teams instead use the CLI's native install, covered next, because `flux bootstrap` connects the result to Git in one step.

The Flux project itself publishes no Helm chart for its own controllers. A community chart, [`fluxcd-community/flux2` on Artifact Hub](https://artifacthub.io/packages/helm/fluxcd-community/flux2), maintained by the fluxcd-community on a best-effort basis, installs the same controllers. Its current release, chart 2.20.0, ships controller appVersion 2.10.0. A community chart release can lag the CLI's own patch version, so confirm the appVersion before you rely on a specific patch. The [Flux Operator](https://fluxoperator.dev/), a separate project this manual does not cover in depth, publishes its own official chart for teams that want declarative lifecycle management of the controllers instead.

Add the chart repository:

```console
$ helm repo add fluxcd-community https://fluxcd-community.github.io/helm-charts
```

Update the local chart index:

```console
$ helm repo update fluxcd-community
```

Save a values file with the controllers a lab needs. The image automation controllers stay off until you reach [Update Image Tags Automatically](#update-image-tags-automatically):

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
  create: false             # Set true and add imageReflectionController.create for image automation.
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

This is the official path, and the one `flux bootstrap` uses underneath, so prefer it unless your platform already standardized on Helm. Export the install manifests for a pinned version instead of hand-writing Deployments for each controller:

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

`flux install` deploys four controllers by default: source-controller, kustomize-controller, helm-controller and notification-controller. The `--components-extra` flag adds optional ones: image-reflector-controller and image-automation-controller for image automation, and source-watcher.

`flux bootstrap`, covered next, performs this same manifest install and then commits the manifests to a Git repository, so the cluster's install becomes self-managing. Running `flux install` directly, without bootstrap, suits a cluster where something else (another GitOps layer, or a packaging pipeline) already owns the Git side.

A lab install has no persistence to size and no replicas to raise. Production hardening covers both the Git side and the controllers. Protect the deploy key or token bootstrap uses, as [the Secrets manual](/docs/secrets/) covers, and control who can change the repository. Decrypt Secrets at apply time with SOPS rather than committing them unencrypted, as [Apply a Path With a Kustomization](#apply-a-path-with-a-kustomization) shows. Review the controllers' Kubernetes permissions and network access too: by default the reconcilers run with cluster-admin rights. On a shared cluster, configure reconciliation identities, tenant boundaries and cross-namespace reference policy before you treat a lab installation as production-ready, following the [Flux security documentation](https://fluxcd.io/flux/security/).

## Bootstrap a Cluster From Git

Bootstrap is the usual way to start with Flux. One command installs the controllers (or upgrades them if you already ran `flux install`), commits their manifests to a Git repository, and creates a `GitRepository` and a Kustomization, both named `flux-system`, that point back at that repository. From then on Flux manages its own installation from Git. Running bootstrap again is safe, and it upgrades the controllers when the CLI is newer. Rerun it with the complete set of flags you used the first time, so save that command: bootstrap regenerates the component manifest from the flags you pass, and a shorter command drops optional controllers.

After bootstrap, the repository holds the Flux manifests under the path you pass with `--path`:

```text
clusters/<cluster>/flux-system/
  gotk-components.yaml   # The controllers and CRDs.
  gotk-sync.yaml         # The flux-system GitRepository and Kustomization.
  kustomization.yaml     # The Kustomize file that lists the two above.
```

Anything else you commit under `clusters/<cluster>/` is applied by the `flux-system` Kustomization too. [Manage Flux Objects Through Git](#manage-flux-objects-through-git) uses that.

For GitHub, bootstrap needs a personal access token. A classic token needs every permission under `repo`, and admin rights on the repository if it already exists. A fine-grained token needs `Administration` read-only, `Contents` read and write, and `Metadata` read-only. Set `Administration` to read and write when bootstrap creates an SSH deploy key, which is the default (`--token-auth=false`). Bootstrap creates the repository if it does not exist.

Export the token for bootstrap:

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

Bootstrap over HTTPS with token auth instead of a deploy key. The token is then stored in the cluster as a Secret named `flux-system` in the `flux-system` namespace:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --path=clusters/<cluster> --token-auth
```

Include the image automation controllers at bootstrap:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --path=clusters/<cluster> --components-extra=image-reflector-controller,image-automation-controller
```

The GitHub deploy key is read-only by default. Image automation pushes commits, so it needs write access. Rerun your complete bootstrap command with `--read-write-key` added, keeping the branch, path, `--components-extra` and any other options from the original install. For the image automation install above, the command is:

```console
$ flux bootstrap github --owner=<org> --repository=<repo> --branch=main --path=clusters/<cluster> --components-extra=image-reflector-controller,image-automation-controller --read-write-key
```

Verify a finished installation:

```console
$ flux check
```

The Flux Operator is a supported alternative to `flux bootstrap`: it manages the Flux installation declaratively and can upgrade the controllers on its own. This manual uses the CLI bootstrap path. To remove Flux later, see [Remove Flux From a Cluster](#remove-flux-from-a-cluster).

## Manage Flux Objects Through Git

The `flux create` commands in the next sections apply an object straight to the cluster. That is useful to try something, but the object then exists only in the cluster, not in Git. On a bootstrapped cluster, add `--export` to any `flux create` command. The command then prints the YAML instead of applying it. Save that YAML under `clusters/<cluster>/` in the repository, commit, and push. The `flux-system` Kustomization applies it on its next reconcile.

Write a Kustomization to a file in the repository instead of applying it:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps/production" --prune --interval=10m --export > clusters/<cluster>/apps.yaml
```

A common repository layout keeps cluster entry points and workloads apart:

```text
clusters/<cluster>/flux-system/   # Written by bootstrap. Do not edit by hand.
clusters/<cluster>/apps.yaml      # Flux objects you add: sources, Kustomizations, HelmReleases.
apps/production/                  # Plain Kubernetes manifests the apps Kustomization applies.
infra/                            # Shared services such as an ingress controller.
```

Commit everything to Git, then run `flux reconcile kustomization flux-system --with-source` if you do not want to wait for the interval.

## Define Sources

Every other Flux object consumes a source, so you define sources first. A source fetches an artifact (Git tree, Helm index, OCI artifact, or bucket contents) on an interval and stores it inside the cluster for the other controllers. The `flux` CLI works in the `flux-system` namespace unless you pass `-n <namespace>`.

Create a Git source tracking a branch:

```console
$ flux create source git fleet --url=https://git.example.test/org/fleet --branch=main --interval=1m
```

Create a Git source pinned to a semver tag range:

```console
$ flux create source git podinfo --url=https://git.example.test/org/podinfo --tag-semver=">=6.0.0 <7.0.0"
```

Set one ref flag per source. If a `GitRepository` sets more than one ref, `commit` wins over everything, then `name` (set with `--ref-name`), then `semver`, then `tag`, then `branch`.

| Flag | Tracks |
| --- | --- |
| `--branch` | The tip of a branch; the usual choice for environments. |
| `--tag` | One exact tag; nothing moves until you retag. |
| `--tag-semver` | The highest tag inside a semver range. |
| `--ref-name` | One full Git reference, such as `refs/heads/main` or `refs/tags/v0.1.0`. |
| `--commit` | One exact SHA; fully frozen. |

### Connect to a Private Git Repository

A private repository needs credentials, which Flux keeps in a Kubernetes Secret in the source's namespace. Keep those Secrets out of plain Git; [the Secrets manual](/docs/secrets/) covers the options.

Over SSH, `flux create source git` generates an SSH key pair and scans the server's host key into a Secret for you. It prints the public key and asks you to confirm that you added it as a deploy key on the Git server before it continues:

```console
$ flux create source git fleet --url=ssh://git@git.example.test/org/fleet --branch=main
```

Over HTTPS, store a username and token in a Secret first:

```console
$ flux create secret git fleet-auth --url=https://git.example.test/org/fleet --username=<user> --password=<token>
```

Then point the source at that Secret:

```console
$ flux create source git fleet --url=https://git.example.test/org/fleet --branch=main --secret-ref=fleet-auth
```

### Helm, OCI and Bucket Sources

The other source kinds follow the same pattern: a name, a URL and an interval.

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

Create an S3-compatible bucket source. The access key and secret key on the command line land in your shell history, so prefer a Secret for anything beyond a lab:

```console
$ flux create source bucket cfg --bucket-name=cfg --endpoint=s3.example.test:9000 --access-key=<key> --secret-key=<secret> --interval=10m
```

### List Sources

List every source of every kind, cluster-wide:

```console
$ flux get sources all -A
```

List only Git sources:

```console
$ flux get sources git -A
```

The `REVISION` column shows the branch and commit SHA each source last fetched. Compare it with `git log` to see whether Flux has your latest commit.

## Apply a Path With a Kustomization

With a source in place, a Kustomization says which path from it to apply, how often, and what must be healthy before it counts as done. The flags below appear in most Kustomizations:

- `--prune` deletes objects from the cluster when you remove them from Git. Without it, an object whose manifest you delete stays in the cluster.
- `--wait` waits for every applied object to become healthy; `--health-check` waits only for the objects you name.
- `--health-check-timeout` sets how long to wait before the Kustomization reports failure.
- `--depends-on` holds this Kustomization until another one is ready.

Create a Kustomization from a Git source:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps/production" --prune --interval=10m
```

Create one that waits for every applied workload to become healthy:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps/production" --prune --wait --health-check-timeout=3m --interval=10m
```

Create one with explicit health checks on named workloads, written as `<Kind>/<name>.<namespace>`:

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

Set the namespace of every namespaced object to `apps`, regardless of what the manifests say. The controller does not create `apps`, so include a Namespace manifest or create it first. Cluster-scoped objects stay cluster-scoped, so this flag is not an access boundary; use the Kustomization's reconciliation permissions when you need one. Create the Kustomization with a target namespace:

```console
$ flux create kustomization apps --source=GitRepository/fleet --path="./apps" --target-namespace=apps --prune --interval=10m
```

Decrypt SOPS-encrypted Secrets at apply time, with the decryption key held in a cluster Secret. SOPS is a tool that encrypts the values in a YAML file so you can commit it safely; [Decrypt SOPS Files in Flux](/docs/secrets/#decrypt-sops-files-in-flux) in the Secrets manual covers creating the key Secret:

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

## Install Charts With a HelmRelease

A HelmRelease is Flux's version of `helm upgrade --install`: the helm-controller installs and upgrades a chart from a source, with values composed from files, ConfigMaps, and Secrets. Do not run `helm upgrade` by hand against a release Flux owns; the next reconcile undoes it.

Create a release from a Helm repository with a version range:

```console
$ flux create hr podinfo --source=HelmRepository/charts --chart=podinfo --chart-version=">6.0.0" --interval=10m
```

Create a release from a chart directory in Git. By default (`--reconcile-strategy=ChartVersion`), the source-controller builds a new chart artifact only when the `version` in `Chart.yaml` changes, so a commit that edits the chart without a version bump deploys nothing. `--reconcile-strategy=Revision` rebuilds the chart on every new Git revision, so every committed change deploys:

```console
$ flux create hr podinfo --source=GitRepository/fleet --chart=./charts/podinfo --reconcile-strategy=Revision --interval=10m
```

If you keep the default instead, increment the chart's version with every chart change.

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

Print the values composed from the current HelmRelease and the ConfigMaps and Secrets it references:

```console
$ flux debug hr podinfo --show-values
```

:::note
`flux debug hr --show-values` prints secret values referenced by `valuesFrom` in clear text. Keep the output off shared terminals and out of tickets.
:::

These are the desired inputs, not necessarily what is deployed: if the last reconcile failed or is still pending, they can differ from the running release. To see what is deployed, check the release's `READY` status with `flux get helmreleases`, then read the values Helm stored with the last release. This also prints secret values in clear text:

```console
$ helm get values <release-name> -n <namespace>
```

### Retry a Failed Install or Upgrade

By default a failed install or upgrade is not retried (`retries: 0` under `spec.install.remediation` and `spec.upgrade.remediation`). The release stays failed until the next change or a manual reset. Set a retry count in the HelmRelease when you want Flux to remediate (roll back or uninstall the failed attempt) and try again. A negative number retries forever:

```yaml
spec:
  install:
    remediation:
      retries: 3
  upgrade:
    remediation:
      retries: 3
```

## Update Image Tags Automatically

Image automation connects a container registry back to Git. When a new image tag appears, Flux commits the new tag to your manifests, and the normal reconcile deploys it. It needs the two extra controllers from bootstrap and a deploy key with write access, both shown in [Bootstrap a Cluster From Git](#bootstrap-a-cluster-from-git).

Three objects do the work. An ImageRepository scans a registry for tags. An ImagePolicy picks the newest tag that matches a rule. An ImageUpdateAutomation commits the result back to Git wherever a marker comment points at the policy.

Create a repository scanner:

```console
$ flux create image repository podinfo --image=registry.example.test/podinfo --interval=5m
```

Create a policy that tracks a semver range:

```console
$ flux create image policy podinfo --image-ref=podinfo --select-semver=">=6.0.0"
```

Mark each image field the automation may rewrite. The marker is a comment on the same line in Git that names the policy as `<namespace>:<policy>`:

```yaml
    spec:
      containers:
        - name: podinfo
          image: registry.example.test/podinfo:6.0.0 # {"$imagepolicy": "flux-system:podinfo"}
```

Append `:tag` or `:name` to the policy reference (for example `flux-system:podinfo:tag`) to rewrite only that part of the image, which suits Helm values files that keep the repository and tag in separate fields.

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

## Send Alerts to Chat

Without alerts, you learn about a failed reconcile only when you run `flux get`. The notification-controller sends Flux events to chat and incident tools. A Provider says where to send (the tool, its address and credentials). An Alert says which events to send: the objects to watch and a severity. Severity `error` sends only errors; `info`, the default, sends every event. Since Flux 2.10 both use `notification.toolkit.fluxcd.io/v1`.

This example sends errors to a Slack channel through the Slack API with a bot token. Store the token in a Secret under the `token` key:

```console
$ kubectl create secret generic slack-bot-token -n flux-system --from-literal=token=<bot-token>
```

Create the Provider:

```console
$ flux create alert-provider slack --type=slack --channel=<channel> --address=https://slack.com/api/chat.postMessage --secret-ref=slack-bot-token
```

Create an Alert that sends every error from every Kustomization and HelmRelease in the namespace. Quote the value so your shell does not expand the `*`:

```console
$ flux create alert apps --provider-ref=slack --event-severity=error --event-source='Kustomization/*,HelmRelease/*'
```

List the Alerts and their status:

```console
$ flux get alerts -A
```

List the Providers and their status:

```console
$ flux get alert-providers -A
```

The [Providers documentation](https://fluxcd.io/flux/components/notification/providers/) lists the other provider types, including generic webhooks and Git commit status.

## Check, Reconcile and Pause Objects

Between incidents, you check status, start a reconcile early, pause an object, and preview a change before you push it.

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

Refresh the source first, then apply, when the change merged a moment ago:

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

Suspend a Kustomization during manual repair work so Flux stops reverting your changes:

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

## Trace Why an Object Is Not Ready

When something is not ready, check each step in order: source fetched, artifact built, applied, healthy. Each command below answers one step. `flux events`, `flux logs` and `flux trace` are marked preview upstream, so their output format can change between minor releases. [Failure Modes and Fixes](#failure-modes-and-fixes) maps common symptoms to fixes.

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

## Bring a Hand-Built Cluster Under Git

Export turns live Flux objects into YAML you can commit. Use it when someone created Flux objects with `flux create` or `kubectl` and they exist only in the cluster. Commit the exported files under `clusters/<cluster>/`, as [Manage Flux Objects Through Git](#manage-flux-objects-through-git) describes.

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

## Upgrade Flux Safely

Flux removes old API versions on a schedule, so an upgrade has an order. First move the objects stored in the cluster to the current API versions. Then move the manifests in Git. Then upgrade the controllers. `flux migrate` does the first two steps, and the Flux documentation says to run it before every minor upgrade.

Two recent releases break things you may meet:

- Flux 2.9 removed the `image.toolkit.fluxcd.io/v1beta2` and `notification.toolkit.fluxcd.io/v1beta2` APIs from the CRDs. Manifests that still use them fail to apply.
- Flux 2.10 promoted `Alert`, `Provider` and `Event` to `notification.toolkit.fluxcd.io/v1`. Converting a `v1beta3` object drops deprecated fields such as `Alert.spec.summary` and `Provider.spec.interval`; use `eventMetadata.summary` instead. The default Flux RBAC also stopped granting `create` on `serviceaccounts/token`, and the image tag database moved to Flux's artifact storage, so the first reconcile after the upgrade rescans every ImageRepository. Read the 2.10 release notes before you upgrade if you rely on workload identity.

Upgrade the CLI first, because `flux migrate` targets the CLI's own minor version. With Homebrew:

```console
$ brew upgrade fluxcd/tap/flux
```

Migrate every Flux object stored in the cluster to the latest API versions. This needs cluster-admin permissions:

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

Then upgrade the controllers. On a bootstrapped cluster, run your original bootstrap command with the new CLI. On a cluster installed with the community Helm chart, run `helm upgrade` with the chart version that ships the new appVersion. Confirm the result:

```console
$ flux check
```

### Remove Flux From a Cluster

Uninstall removes Flux itself. Use it when you retire a cluster or move to another install method.

:::caution
`flux uninstall` deletes the Flux components, CRDs, and every Flux custom resource on the cluster. Workloads already deployed keep running, but nothing reconciles them afterward.
:::

Remove Flux from a cluster:

```console
$ flux uninstall --namespace=flux-system
```

## Failure Modes and Fixes

Start with `flux get all -A --status-selector ready=false`. It lists every object that is not ready, and the `MESSAGE` column usually names the entry below that applies. Fix the first broken step in the chain (source, then Kustomization, then workload) before the ones that depend on it.

### Change Merged to Git but the Cluster Did Not Change

Symptom: you pushed a commit, waited, and the cluster still runs the old version. No error appears.

Likely causes, most likely first: the interval has not passed yet; the object is suspended; the source tracks a different branch or tag than the one you pushed to; the change sits outside the Kustomization's `--path`; or an earlier object in a `--depends-on` chain is not ready.

Compare the revision the source fetched with your commit, and check the `SUSPENDED` column:

```console
$ flux get sources git -A
```

Check the Kustomization's revision and status:

```console
$ flux get kustomizations -A
```

If the source revision is old, the branch or ref is wrong or the fetch failed; see [Git Source Shows Authentication or Host Key Errors](#git-source-shows-authentication-or-host-key-errors). If the object is suspended, see [Object Never Updates and Shows Suspended](#object-never-updates-and-shows-suspended). Otherwise, force the source and the Kustomization to run now:

```console
$ flux reconcile kustomization apps --with-source
```

### Bootstrap Fails With a Permission Error

Symptom: `flux bootstrap github` stops with a `403`, `Resource not accessible by personal access token`, or a failure to create the deploy key or push to the repository.

Likely causes: the token is missing a permission, the token has expired, or your account is not an admin on an existing repository. Bootstrap needs to create a deploy key, which needs admin rights on the repository.

Check the token permissions against the list in [Bootstrap a Cluster From Git](#bootstrap-a-cluster-from-git). With a fine-grained token, `Administration` must be read and write unless you bootstrap with `--token-auth`. Create a new token, export it, and run the same bootstrap command again; bootstrap is safe to repeat.

### Install Fails Because a CRD Already Exists

Symptom: `flux install`, `flux bootstrap`, or a Helm install of the community chart fails with `CustomResourceDefinition "kustomizations.kustomize.toolkit.fluxcd.io" already exists`. This usually happens after switching install methods on the same cluster.

Check which tool owns the CRDs:

```console
$ kubectl get crd kustomizations.kustomize.toolkit.fluxcd.io -o jsonpath='{.metadata.labels}'
```

A Helm-owned CRD carries `app.kubernetes.io/managed-by: Helm`; a manifest install carries Flux's own labels instead. Pick one installer per cluster, rather than layering one on top of the other.

To move from a manifest install to the Helm chart, plan the recovery before you remove anything. `flux uninstall` deletes Flux's custom resources and, by default, the `flux-system` namespace, including the Secrets that hold its Git credentials. Before you uninstall:

1. Make sure every source, Kustomization, HelmRelease and notification object is defined in Git, or export the definitions.
2. Back up the credential Secrets securely, or arrange to reissue the deploy keys and tokens.

Uninstall with the same method that created the resources. This removes the Flux controllers, their custom resources and the `flux-system` namespace:

```console
$ flux uninstall --namespace=flux-system
```

Install with the other method on a clean namespace. Then restore the sources, Secrets and reconciliation objects, and confirm that each source reports the expected revision and that your workloads are still owned by the objects you restored.

### Kustomization Stays Not Ready

Symptom: `READY False` with a message such as `health check failed after 2m0s` or `dependency 'flux-system/infra' is not ready`, and the message never changes.

Likely causes: a workload the Kustomization applied never becomes healthy (a crashing pod, a missing image, a Pending pod); the health check timeout is shorter than the workload needs to start; or a Kustomization it depends on is itself not ready.

List every failing object to find the first broken step:

```console
$ flux get all -A --status-selector ready=false
```

Read the events for the stuck object:

```console
$ flux events --for Kustomization/apps
```

Fix the failing workload or dependency it names. If the workload is healthy but slow to start, raise `--health-check-timeout`. Then force the chain:

```console
$ flux reconcile kustomization apps --with-source
```

### Git Source Shows Authentication or Host Key Errors

Symptom: a GitRepository shows `READY False` with `failed to checkout and determine revision`, `authentication required`, or `ssh: handshake failed: knownhosts: key mismatch`. This often follows a Git server move or a key rotation.

The message tells the causes apart. `authentication required` means the key or token in the Secret is wrong, expired, or no longer registered on the Git server. `knownhosts: key mismatch` means the key the server presents differs from the one Flux trusts. The server may have rotated its key, or the connection may have reached a different host. Verify the expected fingerprint through the Git service's published keys or its administrator before you trust the new key; a key scan collects a key but does not authenticate it.

Find the failing sources:

```console
$ flux get sources all -A --status-selector ready=false
```

Recreate the Git Secret. For SSH URLs this also scans and stores the server's current host key, so compare the stored key with the verified fingerprint afterward. Make sure the matching public key is registered as a deploy key on the Git server:

```console
$ flux create secret git flux-system --url=ssh://git@git.example.test/org/fleet.git --private-key-file=./identity
```

Retry the fetch:

```console
$ flux reconcile source git flux-system
```

### Helm Release Stops With Retries Exhausted

Symptom: `install retries exhausted` or `upgrade retries exhausted` in the HelmRelease status, and the controller stops attempting. The cause is usually in the chart or the values: a bad value, a failing hook, or a workload that never becomes ready.

Read the release status and last failure:

```console
$ flux debug hr podinfo --show-status
```

Fix the cause in Git, then reset the failure counter so reconciliation resumes:

```console
$ flux reconcile hr podinfo --reset
```

Force a one-off upgrade when the release is stuck between revisions:

```console
$ flux reconcile hr podinfo --force
```

To make Flux retry on its own next time, set a retry count as shown in [Retry a Failed Install or Upgrade](#retry-a-failed-install-or-upgrade).

### A Field Keeps Reverting After Each Reconcile

Symptom: a field you set in Git keeps reverting seconds after each reconcile. The kustomize-controller applies server-side and takes fields back from people editing with `kubectl`. Another controller (a HorizontalPodAutoscaler, a VerticalPodAutoscaler, an operator) then writes the field again.

See who owns the contested field:

```console
$ kubectl get deployment podinfo -n apps --show-managed-fields -o yaml
```

If the other manager is a controller doing its job, remove the field from Git (for example, drop `replicas` when an autoscaler scales the workload). If it was a hand edit, reconcile to take ownership back:

```console
$ flux reconcile kustomization apps --with-source
```

### Object Never Updates and Shows Suspended

Symptom: an object never updates, events show nothing recent, and the `SUSPENDED` column reads `True`. Someone paused it during an incident and did not resume it.

Find suspended Kustomizations cluster-wide:

```console
$ kubectl get kustomizations -A -o jsonpath='{range .items[?(@.spec.suspend==true)]}{.metadata.namespace}/{.metadata.name}{"\n"}{end}'
```

Resume the object; this also triggers an immediate reconcile:

```console
$ flux resume kustomization apps
```

Repeat the check for `helmreleases`, `gitrepositories`, and `imageupdateautomations`; each kind suspends independently.

### Image Automation Does Not Commit

Symptom: the ImagePolicy resolves a new tag but no commit appears in Git.

Likely causes: the deploy key is read-only; the marker comments are missing or name the wrong policy; or the automation's `--git-repo-path` does not contain the files with the markers.

Check every step in the chain at once:

```console
$ flux get images all -A
```

Read the automation's events for push failures:

```console
$ flux events --for ImageUpdateAutomation/flux-system
```

For a `push` or `permission` error, read the complete message and check the credential, repository and branch permissions it names. Change the key's permissions only when the error shows that missing write access is the cause; then rerun your complete bootstrap command with `--read-write-key`, as [Bootstrap a Cluster From Git](#bootstrap-a-cluster-from-git) shows.

If events show a clean run but no file changes, check the automation's path and branch, the marker syntax, the policy reference, and whether the file already contains the selected image. Every image field the automation should rewrite needs `# {"$imagepolicy": "<namespace>:<policy>"}` on the same line in Git, inside the automation's path.

### Kustomization Reports Kustomize Build Failed

Symptom: the Kustomization reports `kustomize build failed` with an error such as `accumulating resources` or a missing file. This usually follows a repository reorganization.

Reproduce the build locally against your working tree instead of guessing from the status message:

```console
$ flux build kustomization apps --path ./apps/production
```

The local build prints the same error with the file that causes it. Fix the `kustomization.yaml` resource list or the Kustomization's `--path`, push, and reconcile:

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
| Write YAML instead of applying | add `--export` to any `flux create` command |
| Everything not ready | `flux get all -A --status-selector ready=false` |
| Reconcile now | `flux reconcile kustomization <name> --with-source` |
| Pause and resume | `flux suspend kustomization <name>`, `flux resume kustomization <name>` |
| Preview a change | `flux diff kustomization <name> --path <dir>` (exit 1 means differences) |
| Render locally | `flux build kustomization <name> --path <dir>` |
| Events for an object | `flux events --for <Kind>/<name>` |
| Who manages a workload | `flux trace -n <ns> <kind> <name>` |
| Helm release desired values | `flux debug hr <name> --show-values` |
| Unstick a Helm release | `flux reconcile hr <name> --reset` |
| Alert and Provider status | `flux get alerts -A`, `flux get alert-providers -A` |
| Before a minor upgrade | `flux migrate`, then `flux migrate -f .` |
| Export live objects | `flux export <kind> --all` |

| Setting | Default |
| --- | --- |
| Namespace | `flux-system` |
| Default components | source-controller, kustomize-controller, helm-controller, notification-controller |
| Extra components | image-reflector-controller, image-automation-controller, source-watcher |
| Source interval from `flux create source git` | 1 minute |
| Health check timeout from `flux create kustomization` | 2 minutes |
| Helm install and upgrade retries | 0 (no retry) |
| GitHub deploy key from bootstrap | Read-only (`--read-write-key` for write) |

## Sources

- [Flux CLI reference](https://fluxcd.io/flux/cmd/) (every `flux` command and flag used here, including `migrate`, `events`, `logs`, `trace`, `create alert` and `create alert-provider`)
- [Installation](https://fluxcd.io/flux/installation/) (CLI install, bootstrap, idempotent upgrades, Flux Operator as an alternative)
- [Bootstrap for GitHub](https://fluxcd.io/flux/installation/bootstrap/github/) (token permissions, read-only deploy key default, `--token-auth` Secret)
- [Flux components](https://fluxcd.io/flux/components/) (source, kustomize, helm, notification and image controllers and their APIs)
- [GitRepository API](https://fluxcd.io/flux/components/source/gitrepositories/) (ref precedence among branch, tag, semver, name and commit)
- [HelmRelease API](https://fluxcd.io/flux/components/helm/helmreleases/) (`chartRef` with OCIRepository, remediation retry defaults, drift detection disabled by default)
- [HelmChart API](https://fluxcd.io/flux/components/source/helmcharts/) (the `ChartVersion` and `Revision` reconcile strategies for charts in Git)
- [Kustomization API](https://fluxcd.io/flux/components/kustomize/kustomizations/) (source revision changes reconcile outside the interval; `targetNamespace` does not create the namespace)
- [Flux security](https://fluxcd.io/flux/security/) (cluster-admin reconcilers, impersonation and cross-namespace reference controls)
- [ImageUpdateAutomation API](https://fluxcd.io/flux/components/image/imageupdateautomations/) (commit template data and marker comments)
- [Notification Providers API](https://fluxcd.io/flux/components/notification/providers/) (Slack provider, `token` Secret key)
- [Notification Alerts API](https://fluxcd.io/flux/components/notification/alerts/) (event severity values, wildcard event sources)
- [Flux 2.10.0 release notes](https://github.com/fluxcd/flux2/releases/tag/v2.10.0) (Kubernetes compatibility, notification v1, RBAC and image storage breaking changes)
- [Flux 2.9.0 release notes](https://github.com/fluxcd/flux2/releases/tag/v2.9.0) (removal of `v1beta2` image and notification APIs)
- [Flux releases](https://github.com/fluxcd/flux2/releases) (2.10.0, 2.10.1 and 2.10.2 release dates)
- [`flux install` reference](https://fluxcd.io/flux/cmd/flux_install/) (`--version`, `--components-extra`, `--export` and the `ghcr.io/fluxcd` registry default)
- [`flux2` chart on Artifact Hub](https://artifacthub.io/packages/helm/fluxcd-community/flux2) (community chart version, controller appVersion and toggles)
- [Flux Operator](https://fluxoperator.dev/) (the separate, officially referenced lifecycle-management alternative to `flux bootstrap`)
- [OpenGitOps principles](https://opengitops.dev/) (the four GitOps principles)

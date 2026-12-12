---
title: "Helm Field Manual"
description: "Install, upgrade, render, roll back, and debug Helm charts and releases with the Helm 4 CLI."
sidebar:
  label: "Helm"
  order: 4
---

Download the [Helm PDF](/field-manuals/helm.pdf) for offline use, the [EPUB](/field-manuals/epub/helm.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#helm-field-manual).

## About This Manual

This manual covers the `helm` command line: installing charts, upgrading and rolling back releases, rendering and checking charts before they reach a cluster, and moving charts across an airgap. It does not teach chart authoring beyond what you need to debug one. It is for engineers who already run workloads with `kubectl`; if you do not, start with [the Kubernetes manual](/docs/kubernetes/). New to Helm? Read [What Helm Is](#what-helm-is), then [Deploy a Chart](#deploy-a-chart). A release is failing now? Go to [When It Breaks](#when-it-breaks). For the commands you use every day, see [Quick Reference](#quick-reference).

It was checked against the official Helm documentation, most recently on 2026-12-12, and written against **Helm 4.3**. The newest patch on that date was 4.3.3, a security release published 2026-12-06, so install that patch or later. Helm 4.0.0 shipped on 2025-11-12. Helm 3 is in maintenance: its final feature release, 3.22.0, shipped in September 2026, and security fixes end on 2027-02-10. Where a Helm 3 flag was renamed, the manual says so inline.

## What Helm Is

Helm is the package manager for Kubernetes. A Kubernetes application is usually a dozen YAML objects (a Deployment, a Service, a ConfigMap, a Secret, RBAC rules). Helm bundles those objects as templates, fills them in from a set of settings, applies the result to the cluster, and records what it applied so you can upgrade or undo it later.

The rest of this manual uses five terms:

- A **chart** is the package: a directory or `.tgz` file holding `Chart.yaml` (name and version), `values.yaml` (the default settings), `templates/` (Kubernetes YAML with Go template placeholders) and an optional `crds/` directory for CustomResourceDefinitions (CRDs, the schemas that add new object kinds to Kubernetes).
- **Values** are the settings that fill the templates. You override the chart's defaults with `-f values.yaml` files and `--set` flags.
- A **release** is one installed copy of a chart in one namespace, under a name you choose. You can install the same chart twice as two releases.
- A **revision** is one numbered version of a release. Every install, upgrade and rollback adds a revision. Helm stores each one as a Secret named `sh.helm.release.v1.<release>.v<revision>` in the release namespace.
- A **repository** is where charts are published: either an HTTP server with an `index.yaml` file that lists the charts, or an OCI registry. OCI (Open Container Initiative) is the standard that container image registries follow, so the same registry that stores your images can store your charts.

For example, `helm upgrade --install web <repo>/nginx -n web` creates release `web` at revision 1. Running it again with a new image tag creates revision 2, and `helm rollback web 1 -n web` creates revision 3 with the contents of revision 1.

Charts can also contain **hooks**: templates with a `helm.sh/hook` annotation that Helm runs at a fixed point in the release, such as before an upgrade or after an install. A database migration Job that must finish before new Pods start is a typical hook. Chart tests are hooks too; `helm test` runs them.

Helm runs entirely on your machine. It talks to the Kubernetes API server through your kubeconfig (the file, usually `~/.kube/config`, that holds cluster addresses and credentials), the same way `kubectl` does. There is no Helm component inside the cluster. GitOps controllers (programs in the cluster that apply whatever is committed to a Git repository) such as [Argo CD](/docs/argocd/) and [Flux](/docs/flux/) also consume Helm charts. When one of them owns a release, change the release through Git, not with `helm upgrade`. The controller can undo a manual change on its next sync.

## Install Helm

Install the CLI on the machine you run deployments from. On a workstation with internet access, a package manager is the quickest way.

Install with Homebrew on macOS or Linux:

```console
$ brew install helm
```

For a server or an airgapped transfer (an airgap is a network with no path to the internet), download the release tarball and its checksum from `get.helm.sh`, verify the tarball, and install the binary. Replace the version and platform with the ones you need.

Download the tarball:

```console
$ curl -fsSLO https://get.helm.sh/helm-v4.3.3-linux-amd64.tar.gz
```

Download its SHA-256 checksum file:

```console
$ curl -fsSLO https://get.helm.sh/helm-v4.3.3-linux-amd64.tar.gz.sha256sum
```

Check the tarball against the checksum. The output line must end in `OK`; if it does not, the download is damaged or altered, so download it again:

```console
$ sha256sum -c helm-v4.3.3-linux-amd64.tar.gz.sha256sum
```

Unpack it:

```console
$ tar -xzf helm-v4.3.3-linux-amd64.tar.gz
```

Install the binary on your path:

```console
$ sudo install -m 0755 linux-amd64/helm /usr/local/bin/helm
```

Print the client version to confirm. The output starts with `v4.3.3`:

```console
$ helm version --short
```

The GitHub release page also publishes a GPG signature (`.asc`) for each tarball. The Helm install guide shows how to import the maintainers' keys and check the signature with `gpg --verify`.

## Deploy a Chart

Every other example in this manual uses placeholders (`<repo>/<chart>`) because the commands apply to any chart. This section installs one real, actively maintained chart from start to finish, so you have a working release to practice the rest of the manual against. You need a cluster you are allowed to change and a kubeconfig that points at it.

The chart is [`podinfo/podinfo` on Artifact Hub](https://artifacthub.io/packages/helm/podinfo/podinfo), maintained in the podinfo project at `https://github.com/stefanprodan/podinfo`. podinfo is a small HTTP service built to exercise Helm and GitOps workflows, so it is a safe chart to practice on, and it ships test hooks you can run after install.

Add the chart repository:

```console
$ helm repo add podinfo https://stefanprodan.github.io/podinfo
```

Refresh the index:

```console
$ helm repo update
```

Confirm the version you are about to pin is still published:

```console
$ helm search repo podinfo/podinfo --versions
```

The newest line reads `podinfo/podinfo  7.0.0  7.0.0  Podinfo Helm chart for Kubernetes` (chart version 7.0.0, app version 7.0.0, as of 2026-12-12). The chart version numbers the package; the app version numbers the software inside it.

Save this as `values.yaml`. It holds the three settings most readers change first: how many Pods run, which app version they run, and how much CPU and memory they may use:

```yaml
# Pods to run.
replicaCount: 2
image:
  # Pin a specific app version instead of using the chart default.
  tag: "7.0.0"
resources:
  requests:
    cpu: 10m
    memory: 32Mi
  limits:
    memory: 64Mi
```

Install it, pinned to the version you confirmed, into its own namespace:

```console
$ helm upgrade --install podinfo podinfo/podinfo --version 7.0.0 -n pfm-demo --create-namespace -f values.yaml
```

Confirm both Pods came up. Each line shows `Running` and `1/1` in the `READY` column:

```console
$ kubectl get pods -n pfm-demo
```

Run the chart's own test hooks, which start a Pod that calls the running service and report pass or fail:

```console
$ helm test podinfo -n pfm-demo
```

Read the release's recorded status. A healthy release shows `STATUS: deployed` and `REVISION: 1`:

```console
$ helm status podinfo -n pfm-demo
```

This install has two replicas, small resource limits and no persistence, which suits a lab. Before you run any chart in production, read its full default values for TLS, persistence and resource limits with `helm show values`. Keep real credentials out of values files committed to Git; [the Secrets manual](/docs/secrets/) covers where they belong instead. [Uninstall a Release](#uninstall-a-release) covers removing the release cleanly when you are done with it.

## What Changed from Helm 3 to Helm 4

You will meet Helm 3 commands in older runbooks and CI jobs, so learn the renamed flags before the rest of the manual. Helm 4 still accepts `--atomic` and `--force`, but prints a deprecation warning. Helm 4 manages releases that Helm 3 created, with no migration step.

Three ideas in the table need a short explanation first:

- A **wait strategy** decides what Helm waits for before it reports success. `watcher` follows each object's status until it is ready. `hookOnly` waits only for hooks to finish. `legacy` checks readiness the way Helm 3 did, by asking the API server again at intervals until the objects are ready.
- **Server-side apply** sends the whole object to the API server, which records which tool (the field manager) owns each field. If two tools set the same field, the API server reports a conflict instead of letting one silently overwrite the other. **Client-side apply** computes a patch on your machine instead.
- A **post-renderer** is a program that edits the rendered YAML after Helm renders it and before Helm applies it, for example to add labels with Kustomize.

| Helm 3 | Helm 4 | Note |
| --- | --- | --- |
| `--atomic` | `--rollback-on-failure` | Same effect; also sets `--wait` to `watcher` when you do not set it. |
| `--wait` (on or off) | `--wait=watcher\|hookOnly\|legacy` | Bare `--wait` means `watcher`. Without the flag, Helm waits only for hooks (`hookOnly`). |
| `--force` | `--force-replace` | Replaces resources instead of patching them. |
| Client-side apply | Server-side apply for new releases | Upgrades and rollbacks keep the method the release already uses, so Helm 3 releases stay client-side. Override with `--server-side=true\|false\|auto`. |
| Plugins installed without checks | Plugin signatures verified by default | A plugin tarball needs a matching `.prov` file signed by a key in your keyring. See [Plugins and helm-diff](#plugins-and-helm-diff). |
| `--post-renderer <executable>` | `--post-renderer <plugin-name>` | Post-renderers must be packaged as plugins. |
| `helm registry login https://host/path` | `helm registry login host` | Pass only the registry host name. |

## Find a Chart and Read Its Defaults

Before you can install a chart by name, Helm needs the repository's index on your machine. These commands manage that local list of HTTP repositories. OCI registries need no `repo add`; [Charts Offline and OCI Registries](#charts-offline-and-oci-registries) covers them.

Add a chart repository:

```console
$ helm repo add <name> https://charts.example.test
```

Refresh every repository index. Run this before a search, because the local index does not update on its own:

```console
$ helm repo update
```

List configured repositories:

```console
$ helm repo list
```

Remove a repository:

```console
$ helm repo remove <name>
```

Search the local repository indexes for a chart:

```console
$ helm search repo <keyword>
```

List every available version of every match:

```console
$ helm search repo <keyword> --versions
```

Limit the search to a semantic version range. The range `^6.0.0` means 6.0.0 or newer, but older than 7.0.0:

```console
$ helm search repo <chart> --version '^6.0.0'
```

Print a chart's default values before you install it. This is the list of every setting you can override:

```console
$ helm show values <repo>/<chart>
```

Print a chart's metadata (name, chart version, app version, maintainers):

```console
$ helm show chart <repo>/<chart>
```

## Install and Upgrade Releases

With a chart found and its values read, you install it as a release. In practice you use one idempotent command (safe to run again, with the same result) for both the first install and every upgrade after it.

Install a release into its own namespace:

```console
$ helm install <release> <repo>/<chart> -n <namespace> --create-namespace
```

Install or upgrade in one idempotent command. This is the command most scripts and runbooks use:

```console
$ helm upgrade --install <release> <repo>/<chart> -n <namespace> --create-namespace -f values.yaml
```

Pin the chart version so a scripted upgrade never moves to a newer chart on its own:

```console
$ helm upgrade --install <release> <repo>/<chart> --version <x.y.z> -f values.yaml
```

Override single values on the command line:

```console
$ helm upgrade --install <release> <repo>/<chart> --set image.tag=<tag> --set replicaCount=3
```

Values precedence, lowest to highest: chart defaults, then `-f` files from left to right, then the `--set` family of flags. Keep environment differences in files and use `--set` only for one-off experiments. A value set once with `--set` is gone on the next upgrade that passes only files.

Force a value to stay a string. Plain `--set` converts `true`, `false`, `null` and integers such as `1234` to other types; `--set-string` never converts:

```console
$ helm upgrade --install <release> <repo>/<chart> --set-string podAnnotations.revision=0017
```

Pass a structured value as JSON instead of escaping it for `--set`:

```console
$ helm upgrade --install <release> <repo>/<chart> --set-json 'tolerations=[{"key":"edge","operator":"Exists"}]'
```

Load one value from a file, such as a certificate or a long script:

```console
$ helm upgrade --install <release> <repo>/<chart> --set-file tls.cert=./tls.crt
```

By default, Helm 4 returns as soon as the objects are applied and any hooks finish. It does not wait for Pods to become ready. The `watcher` wait strategy tracks each object's status until it is ready or `--timeout` (default 5 minutes) expires.

Wait for the workloads to become ready, and fail the release if they do not within the timeout:

```console
$ helm upgrade --install <release> <repo>/<chart> --wait=watcher --timeout 10m
```

Roll back automatically if the upgrade fails (Helm 3 called this `--atomic`):

```console
$ helm upgrade --install <release> <repo>/<chart> --rollback-on-failure --timeout 10m
```

Choose these flags on purpose. Without `--wait=watcher`, an upgrade that leaves a Pod crash-looping still ends with the release marked `deployed`. With it, the same upgrade fails, but your pipeline waits for up to `--timeout`. `--rollback-on-failure` adds automatic recovery, but it removes the failing state before you can look at it, so capture Kubernetes events before you retry.

## Inspect a Running Release

After an install, you need to see what Helm thinks is running. These commands read the release records Helm stored in the cluster. They show what Helm applied, not the live state of the objects; use `kubectl` to see the live state.

List releases in all namespaces:

```console
$ helm list -A
```

List only failed releases:

```console
$ helm list -A --failed
```

List releases stuck in a pending state:

```console
$ helm list -A --pending
```

`helm list` shows releases in every state by default. The state flags (`--deployed`, `--failed`, `--pending`, `--superseded`, `--uninstalled`, `--uninstalling`) narrow it; Helm 4 has no `--all` flag.

Show one release's status, revision, and notes:

```console
$ helm status <release> -n <namespace>
```

Show the values you supplied:

```console
$ helm get values <release> -n <namespace>
```

Show every computed value, defaults included:

```console
$ helm get values <release> -n <namespace> --all
```

Print the manifests Helm believes are deployed:

```console
$ helm get manifest <release> -n <namespace>
```

List the release's revision history:

```console
$ helm history <release> -n <namespace>
```

## Render and Check a Chart Before You Apply It

The fastest and safest place to catch a bad chart or a bad value is your own machine. Rendering runs the templates and prints the YAML without applying anything.

Render the chart locally and read the YAML:

```console
$ helm template <release> <repo>/<chart> -f values.yaml
```

Render only one template file:

```console
$ helm template <release> <repo>/<chart> --show-only templates/deployment.yaml
```

Write the rendered manifests to files, one per template, for review or a GitOps repository:

```console
$ helm template <release> <repo>/<chart> -f values.yaml --output-dir ./rendered
```

Render against the target cluster's Kubernetes version and API versions when the chart's templates change their output based on them:

```console
$ helm template <release> <repo>/<chart> --kube-version 1.37.0 --api-versions networking.k8s.io/v1
```

Lint a chart directory. Lint checks the chart's structure and templates and reports problems as `[ERROR]` or `[WARNING]` lines:

```console
$ helm lint <chart-dir> -f values.yaml
```

Simulate an upgrade without contacting the cluster:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=client
```

Simulate it server-side, so `lookup` calls and API capabilities come from the live cluster:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server
```

`--dry-run=client` renders from the chart alone and works with no cluster. `--dry-run=server` contacts the cluster, so template `lookup` functions (which read existing objects from the cluster) return real objects, and capability checks see the cluster's own versions. Trust only the server variant as a preview of a real upgrade. Both print rendered Secrets; add `--hide-secret` when the output goes to a shared log.

### Plugins and `helm-diff`

A dry run shows what Helm would apply, not what would change. The helm-diff plugin (third party, not part of Helm) compares a pending upgrade with the live release and prints the difference.

Helm 4 verifies plugin signatures by default. A plugin installed from a tarball needs a matching `.prov` provenance file (a signed file that records the tarball's checksum), signed by a key in your GPG keyring, or the install fails. Plugins installed from a Git URL cannot be verified, so Helm refuses them unless you pass `--verify=false`. Plugins installed from a local directory count as local development and skip the check. Helm 4.3 and later read the modern GnuPG keybox (`~/.gnupg/pubring.kbx`) directly.

Import the helm-diff maintainer's public key:

```console
$ curl -fsSL https://github.com/databus23.gpg | gpg --import
```

Install a pinned helm-diff release from its signed tarball (pick the asset for your platform):

```console
$ helm plugin install https://github.com/databus23/helm-diff/releases/download/v3.15.16/helm-diff-linux-amd64.tgz
```

List installed plugins:

```console
$ helm plugin list
```

Diff a pending upgrade against the deployed release:

```console
$ helm diff upgrade <release> <repo>/<chart> -f values.yaml
```

## Roll Back a Release

When an upgrade goes wrong, rollback re-applies an earlier revision's templates and values as a new revision. Pick the target from the history first.

Helm keeps 10 revisions per release by default and deletes older ones, so you can roll back only to a revision that `helm history` still lists. Change the limit with `--history-max <n>` on `helm upgrade`; `0` means no limit.

List revisions to pick a target:

```console
$ helm history <release> -n <namespace>
```

:::caution
Rollback rewrites the live workload to an earlier template and values. Databases and schema migrations do not roll back with it.
:::

Roll back to the previous revision:

```console
$ helm rollback <release> -n <namespace>
```

Roll back to a specific revision and wait for readiness:

```console
$ helm rollback <release> <revision> -n <namespace> --wait=watcher --timeout 10m
```

Let a failed rollback delete the resources it created:

```console
$ helm rollback <release> <revision> -n <namespace> --cleanup-on-fail
```

## Uninstall a Release

Uninstall removes a release and the objects it created. Read the warning before you put it in a script.

:::caution
Uninstall deletes every resource the release owns, in the namespace it runs in. PersistentVolumeClaims created from a StatefulSet's volume claim templates are not part of the release and survive; everything else is deleted.
:::

Remove a release:

```console
$ helm uninstall <release> -n <namespace>
```

Remove the resources but keep the release history for audit or rollback:

```console
$ helm uninstall <release> -n <namespace> --keep-history
```

See what an uninstall would remove, without removing it:

```console
$ helm uninstall <release> -n <namespace> --dry-run
```

Succeed even if the release is already gone, for idempotent scripts:

```console
$ helm uninstall <release> -n <namespace> --ignore-not-found
```

Choose the Kubernetes delete propagation, which decides what happens to objects the deleted ones own, such as the Pods of a ReplicaSet. `background` (the default) deletes the owner at once and lets Kubernetes delete the dependents afterward. `foreground` deletes the dependents first and the owner last; add `--wait` to make Helm return only after they are gone. `orphan` deletes the owner and leaves the dependents running:

```console
$ helm uninstall <release> -n <namespace> --cascade foreground
```

## Manage Chart Dependencies

A chart can include other charts, called subcharts or dependencies. For example, an application chart can include a database chart. Dependencies are declared in `Chart.yaml`, downloaded into the chart's `charts/` directory, and pinned to exact versions in `Chart.lock`. Resolve them before you package a chart or carry it across an airgap.

Resolve dependencies and write `Chart.lock`:

```console
$ helm dependency update <chart-dir>
```

Rebuild `charts/` exactly from the existing lock file (use this in CI and airgaps):

```console
$ helm dependency build <chart-dir>
```

List a chart's declared dependencies and their status:

```console
$ helm dependency list <chart-dir>
```

## Charts Offline and OCI Registries

On a disconnected network, you cannot reach a public chart repository. Pull and package charts on the connected side, carry the tarballs across, and install from a file or an internal registry on the far side. A chart tarball plus a values file is a complete deployment artifact that you can inspect. [The Zarf manual](/docs/zarf/) covers bundling charts together with their container images.

Download a chart tarball at a pinned version:

```console
$ helm pull <repo>/<chart> --version <x.y.z>
```

Download and unpack it for inspection or editing:

```console
$ helm pull <repo>/<chart> --version <x.y.z> --untar
```

Package a chart directory into a versioned tarball:

```console
$ helm package <chart-dir>
```

Install directly from the tarball, no repository needed:

```console
$ helm upgrade --install <release> ./<chart>-<x.y.z>.tgz -n <namespace> -f values.yaml
```

Helm also stores charts in OCI registries, which suits an airgap that already runs a container registry such as [Harbor](/docs/harbor/). OCI charts need no `helm repo add`; you address them by their full `oci://` path.

Log in to an OCI registry, passing only the host name:

```console
$ helm registry login registry.example.test -u <user>
```

Push a packaged chart:

```console
$ helm push <chart>-<x.y.z>.tgz oci://registry.example.test/charts
```

Pull a chart back out of the registry:

```console
$ helm pull oci://registry.example.test/charts/<chart> --version <x.y.z>
```

Install straight from the registry:

```console
$ helm upgrade --install <release> oci://registry.example.test/charts/<chart> --version <x.y.z>
```

A digest (`sha256:` followed by a hash) identifies one exact chart artifact in the registry. A version tag can be moved to different content; a digest cannot. Helm 4 installs by digest and rejects a chart whose content does not match it.

Install a chart pinned by digest:

```console
$ helm upgrade --install <release> oci://registry.example.test/charts/<chart>@sha256:<digest>
```

Read an OCI-hosted chart's defaults without installing:

```console
$ helm show values oci://registry.example.test/charts/<chart> --version <x.y.z>
```

Log out when you are done on a shared machine:

```console
$ helm registry logout registry.example.test
```

## Debug a Failing Render or Upgrade

When a render or an upgrade fails with an unclear error, make Helm print the rendered manifests and values it used. `--debug` adds that detail to the output.

Print the rendered manifests and computed values of a failing operation:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server --debug
```

Render a broken template with maximum detail:

```console
$ helm template <release> <chart-dir> --debug
```

Check what Helm stored for a suspect revision:

```console
$ helm get values <release> -n <namespace> --revision <n> --all
```

## When It Breaks

Each entry below is named by the error or symptom you see. Find yours, run the command that tells the causes apart, then apply the fix.

### Another Operation in Progress

Symptom: `Error: UPGRADE FAILED: another operation (install/upgrade/rollback) is in progress`. Either another Helm process is working on the release now, or an earlier Helm process stopped before it finished (a cancelled CI job, a lost connection) and left the newest revision in `pending-upgrade`, `pending-install`, or `pending-rollback`.

First make sure no other pipeline or person is running Helm against this release. If one is, wait for it to finish.

Confirm the stuck revision:

```console
$ helm history <release> -n <namespace>
```

Roll back to the last good revision, which clears the pending state:

```console
$ helm rollback <release> -n <namespace>
```

:::caution
Deleting a release Secret erases that revision from Helm's history. Do it only when rollback itself refuses to run, and delete only the pending revision's Secret.
:::

If rollback refuses, delete the pending revision's record:

```console
$ kubectl delete secret sh.helm.release.v1.<release>.v<revision> -n <namespace>
```

### Upgrade Times Out and Resources Are Not Ready

Symptom: an install or upgrade with `--wait=watcher` or `--rollback-on-failure` fails after the timeout with `resource <Kind>/<namespace>/<name> not ready` and `context deadline exceeded`. Likely causes, most common first: Pods crash on start, the image cannot be pulled, Pods cannot be scheduled (not enough CPU or memory, or no matching node), or the timeout is shorter than the application's normal start time.

See the state of each Pod:

```console
$ kubectl get pods -n <namespace>
```

`CrashLoopBackOff` points at the application or its values, `ImagePullBackOff` or `ErrImagePull` at the image name, tag or registry credentials, and `Pending` at scheduling. Read the warnings that explain which:

```console
$ kubectl events -n <namespace> --types=Warning
```

Fix the cause in your values and upgrade again. If the application is healthy but slow to start, raise `--timeout`. [The Kubernetes manual](/docs/kubernetes/) covers Pod failures in detail.

### Template or YAML Parse Error on Install

Symptom: the command fails before anything is applied, with an error such as `template: <chart>/templates/deployment.yaml:12:20: executing ... nil pointer evaluating interface {}.tag` or `YAML parse error on <chart>/templates/<file>.yaml`. A `nil pointer` error usually means a value the template expects is missing, often because a key in your values file is at the wrong level of nesting or is misspelled. A YAML parse error means the rendered output is not valid YAML, usually from wrong indentation in a value or template.

For a `nil pointer` error, compare your keys with the chart's own key names and nesting:

```console
$ helm show values <repo>/<chart>
```

For a YAML parse error, render with `--debug`. Helm then prints the invalid output above the error, so you can see the broken lines:

```console
$ helm template <release> <repo>/<chart> -f values.yaml --debug
```

Fix the key name, nesting or indentation in your values file and render again until the render succeeds.

### Upgrade Failed and the Release Shows Failed

Symptom: `helm list` shows the release `failed`; the workload may be part old version, part new version. The upgrade stopped partway, often because of a timeout or an error from the API server.

See which revisions are `deployed` and which `failed`:

```console
$ helm history <release> -n <namespace>
```

Roll back to the last `deployed` revision and wait for readiness:

```console
$ helm rollback <release> <revision> -n <namespace> --wait=watcher
```

Then find the real failure before you retry:

```console
$ kubectl events -n <namespace> --types=Warning
```

### Install Fails with Cannot Reuse a Name

Symptom: `Error: INSTALLATION FAILED: cannot reuse a name that is still in use`. A release with that name already exists in the namespace, perhaps in a `failed` state, or uninstalled with `--keep-history`.

See the release's history and state:

```console
$ helm history <release> -n <namespace>
```

Use `helm upgrade --install` instead of `helm install`. It upgrades the existing release, and it installs again over a release that was uninstalled with `--keep-history`. If the old release is not yours, choose a different name.

### Values Lost or Old Values Reappear

Symptom: an upgrade loses overrides without an error, or old values come back.

Compare what the release is running with what you think you set:

```console
$ helm get values <release> -n <namespace> --all
```

Two behaviors cause most of these. First, `helm upgrade -f values.yaml` replaces all previous user values, so an override set once with `--set` disappears. Second, `--reuse-values` keeps the old user values but also ignores new defaults that a newer chart version adds. Pass complete values files on every run. When you must keep the old values and still pick up the new chart's defaults, reset to the chart defaults and reapply the last release's values:

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> --reset-then-reuse-values -f values.yaml
```

### New CRDs Never Appear After an Upgrade

Symptom: a chart upgrade needs new or changed CRDs and they never appear; or an install fails with `no matches for kind`.

Helm installs the chart's `crds/` directory only when the CRDs do not exist yet. It never upgrades or deletes CRDs, by design, because deleting a CRD deletes every object of that kind. Apply changed CRDs yourself before the upgrade.

Check which CRDs the cluster has for the API group:

```console
$ kubectl get crd | grep <group>
```

Apply the chart's shipped CRDs server-side, which avoids the annotation size limit that large CRDs hit with client-side apply:

```console
$ kubectl apply --server-side -f <chart-dir>/crds/
```

Skip CRD installation entirely when something else owns them:

```console
$ helm upgrade --install <release> <repo>/<chart> --skip-crds
```

### OCI Push or Pull Returns 401 Unauthorized

Symptom: `Error: unauthorized` or a 401 on `helm push` or `helm pull oci://...`. Your login expired, you logged in to a different host name, or your token can pull but not push.

Log in again to that exact registry host:

```console
$ helm registry login registry.example.test -u <user>
```

For a lab registry that serves plain HTTP, say so explicitly:

```console
$ helm pull oci://registry.example.test:5000/charts/<chart> --version <x.y.z> --plain-http
```

Push rights are separate from pull rights on most registries; a token that pulls can still get a 401 on push. Issue a token with push scope for the repository path you use.

### Upgrade Fails with Field Is Immutable

Symptom: `UPGRADE FAILED: cannot patch ... field is immutable`. Kubernetes does not allow some fields to change after an object is created. Fields that often cause this: a Deployment's `spec.selector`, a Job's `spec.template`, a Service's `clusterIP`.

Identify the resource in the error message, then read it:

```console
$ kubectl get <kind> <name> -n <namespace> -o yaml
```

:::caution
Deleting the resource interrupts whatever it serves until the next upgrade recreates it.
:::

Delete the blocking resource and run the upgrade again:

```console
$ kubectl delete <kind> <name> -n <namespace>
```

For Jobs rendered by the chart, fix the chart instead: make the Job a hook with `"helm.sh/hook-delete-policy": before-hook-creation`, so Helm deletes and recreates it each run instead of patching it.

### Chart Not Found

Symptom: `Error: chart "<chart>" matching <version> not found` or `no chart version found for <chart>-<version>`. The local repository index is stale, the name is wrong, or that version was never published.

See which versions your local index knows:

```console
$ helm search repo <chart> --versions
```

Refresh the index and retry:

```console
$ helm repo update
```

For OCI charts there is no index to refresh: the reference must be the full `oci://` path with an explicit `--version`, and a 404 means the path or tag is wrong.

### Kubernetes Cluster Unreachable

Symptom: `Error: Kubernetes cluster unreachable`. Helm reaches the API server through your kubeconfig, so this is a `kubectl` problem that appears as a Helm error.

Check which context Helm will use:

```console
$ kubectl config current-context
```

Point Helm at the right context explicitly:

```console
$ helm list -A --kube-context <context>
```

If `kubectl` itself cannot reach the cluster, fix that first.

### Server-Side Apply Conflicts and Ownership Errors

Symptom: an upgrade reports a server-side apply conflict naming another field manager; an install fails with `invalid ownership metadata` because the resource already exists; or manual `kubectl` edits survive upgrades.

See who manages the disputed fields:

```console
$ kubectl get <kind> <name> -n <namespace> -o yaml --show-managed-fields
```

Releases that Helm 4 created use server-side apply, so a field that another manager (such as a `kubectl` edit) owns produces a conflict instead of a silent overwrite. Take the fields back:

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --force-conflicts
```

Adopt a resource that exists but was never Helm's:

```console
$ helm upgrade --install <release> <repo>/<chart> -n <namespace> --take-ownership
```

Releases created by Helm 3 keep client-side three-way merge under Helm 4. A three-way merge compares the last applied manifest, the live object and the new manifest, and changes only the fields the chart changed. So an edit made with `kubectl` survives upgrades until the chart itself changes that field. Diff before every upgrade on such releases.

### Plugin Install Fails Verification

Symptom: `helm plugin install` fails with `plugin source does not support verification. Use --verify=false to skip verification` (you gave it a Git URL), or because the tarball has no `.prov` file or the signing key is not in your keyring.

Confirm the signing key is in your keyring:

```console
$ gpg --list-keys
```

Install from the plugin's signed release tarball instead of its Git URL, after importing the maintainer's key. Pass `--verify=false` only for a plugin whose source you have reviewed and that publishes no signatures.

## Quick Reference

| Task | Command |
| --- | --- |
| Install or upgrade | `helm upgrade --install <release> <chart> -n <namespace> --create-namespace -f values.yaml --version <x.y.z>` |
| Run a chart's tests | `helm test <release> -n <namespace>` |
| Wait for readiness | add `--wait=watcher --timeout 10m` |
| Roll back on failure | add `--rollback-on-failure` (Helm 3: `--atomic`) |
| Preview against the cluster | add `--dry-run=server` |
| Render locally | `helm template <release> <chart> -f values.yaml` |
| Show a render error in detail | `helm template <release> <chart> -f values.yaml --debug` |
| Diff an upgrade | `helm diff upgrade <release> <chart> -f values.yaml` (helm-diff plugin) |
| List releases | `helm list -A` (`--failed`, `--pending`) |
| Release history | `helm history <release> -n <namespace>` |
| Values in use | `helm get values <release> -n <namespace> --all` |
| Roll back | `helm rollback <release> [<revision>] -n <namespace>` |
| Uninstall | `helm uninstall <release> -n <namespace>` |
| Pull for an airgap | `helm pull <chart> --version <x.y.z>` |
| Push to OCI | `helm push <chart>-<x.y.z>.tgz oci://<registry>/<path>` |
| Lock dependencies | `helm dependency update <chart-dir>` |

| Setting | Default |
| --- | --- |
| `--wait` | `hookOnly` when omitted; `watcher` when bare |
| `--timeout` | `5m0s` |
| `--history-max` | 10 revisions kept per release (`0` for no limit) |
| `--server-side` | `true` for new releases; `auto` (keep the release's method) on upgrade and rollback |
| `--cascade` on uninstall | `background` |
| Release record | Secret `sh.helm.release.v1.<release>.v<revision>` in the release namespace |

## Sources

- [Helm CLI reference](https://helm.sh/docs/helm/) (Helm 4.3 commands and flags: install, upgrade, rollback, uninstall, list, get, pull, push, template, plugin install; `--history-max` default)
- [Helm 4 overview](https://helm.sh/docs/overview/) (changes from Helm 3: renamed flags, server-side apply, plugins, post-renderers, registry login, install by digest)
- [Helm 3 end of life](https://helm.sh/blog/helm-v3-end-of-life) (final Helm 3 feature release and security-fix end date)
- [Installing Helm](https://helm.sh/docs/intro/install/) (package managers, binary releases, checksum and signature verification)
- [Helm releases](https://github.com/helm/helm/releases) (4.3.3 and 4.0.0 release dates, 3.22.0 as the final Helm 3 minor)
- [Helm source, v4.3.3](https://github.com/helm/helm/tree/v4.3.3) (exact error text for name reuse, pending operations, wait timeouts and YAML parse errors)
- [Chart hooks](https://helm.sh/docs/topics/charts_hooks/) (hook annotations, run points and delete policies)
- [Chart tests](https://helm.sh/docs/topics/chart_tests/) (test hooks run by `helm test`)
- [Custom resource definitions best practices](https://helm.sh/docs/chart_best_practices/custom_resource_definitions/) (CRDs installed once, never upgraded or deleted)
- [Registries](https://helm.sh/docs/topics/registries/) (OCI registry support)
- [Provenance and integrity](https://helm.sh/docs/topics/provenance/) (provenance files and keyring formats)
- [helm-diff](https://github.com/databus23/helm-diff) (third-party diff plugin and its signed Helm 4 install)
- [podinfo on Artifact Hub](https://artifacthub.io/packages/helm/podinfo/podinfo) and [podinfo chart repository](https://github.com/stefanprodan/podinfo) (the chart installed in Deploy a Chart, its values and test hooks)

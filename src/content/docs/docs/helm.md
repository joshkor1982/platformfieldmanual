---
title: "Helm Field Manual"
description: "Install, upgrade, render, roll back, and debug Helm charts and releases with the Helm 4 CLI."
sidebar:
  label: "Helm"
  order: 10
---

Download the [Helm PDF](/field-manuals/helm.pdf) for offline use, the [EPUB](/field-manuals/epub/helm.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#helm-field-manual).

## About This Manual

This manual covers the `helm` command line: installing charts, upgrading and rolling back releases, rendering and checking charts before they reach a cluster, and moving charts across an airgap. It does not teach chart authoring beyond what you need to debug a chart and validate its values. It is for engineers who already run workloads with `kubectl`; if you do not, start with [the Kubernetes manual](/docs/kubernetes/). If a release is failing now, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

It was checked against the official Helm documentation, most recently on 2026-12-12, and written against **Helm 4.3**. The newest patch on that date was 4.3.3, a security release published 2026-12-06, so install that patch or later. Helm 4.0.0 shipped on 2025-11-12. Helm 3 is in maintenance: its final feature release, 3.22.0, shipped in September 2026, and security fixes end on 2027-02-10. Where a Helm 3 flag was renamed, the manual says so inline.

## Helm Purpose and Scope

Helm is the package manager for Kubernetes. A Kubernetes application is usually a dozen YAML objects (a Deployment, a Service, a ConfigMap, a Secret, RBAC rules). Helm bundles those objects as templates, fills them in from a set of settings, applies the result to the cluster, and records what it applied so you can upgrade or undo it later.

The rest of this manual uses five terms:

- A **chart** is the package: a directory or `.tgz` file holding `Chart.yaml` (name and version), `values.yaml` (the default settings), `templates/` (Kubernetes YAML with Go template placeholders) and an optional `crds/` directory for CustomResourceDefinitions (CRDs, the schemas that add new object kinds to Kubernetes).
- **Values** are the settings that fill the templates. You override the chart's defaults with `-f values.yaml` files and `--set` flags.
- A **release** is one installed copy of a chart in one namespace, under a name you choose. You can install the same chart twice as two releases.
- A **revision** is one numbered version of a release. Every install, upgrade and rollback adds a revision. Helm stores each one as a Secret named `sh.helm.release.v1.<release>.v<revision>` in the release namespace.
- A **repository** is where charts are published: either an HTTP server with an `index.yaml` file that lists the charts, or an OCI registry. OCI (Open Container Initiative) is the standard that container image registries follow, so the same registry that stores your images can store your charts.

For example, `helm upgrade --install web <repo>/nginx -n web` creates release `web` at revision 1. Running it again with a new image tag creates revision 2, and `helm rollback web 1 -n web` creates revision 3 with the contents of revision 1.

Charts can also contain **hooks**: templates with a `helm.sh/hook` annotation that Helm runs at a fixed point in the release, such as before an upgrade or after an install. A database migration Job that must finish before new Pods start is a typical hook. Chart tests are hooks too; `helm test` runs them.

Helm runs entirely on your machine. It talks to the Kubernetes API server through your kubeconfig (the file, usually `~/.kube/config`, that holds cluster addresses and credentials), the same way `kubectl` does. There is no Helm component inside the cluster. The figure below shows the path of one install. GitOps controllers (programs in the cluster that apply whatever is committed to a Git repository) such as [Argo CD](/docs/argocd/) and [Flux](/docs/flux/) also consume Helm charts. When one of them owns a release, change the release through Git, not with `helm upgrade`. The controller can undo a manual change on its next sync.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/helm-light.svg" alt="One helm install in four lanes: the chart repository, your machine, the cluster, and the release namespace web. 1: the helm CLI on your machine pulls the chart from a repository, either an HTTP server with an index.yaml or an OCI registry, and renders the chart's templates with your values files and --set flags. 2: it sends the rendered objects over HTTPS to the Kubernetes API server, using the address and credentials in your kubeconfig. 3: the API server creates the workload objects in the release namespace and stores each revision of the release as a Secret named sh.helm.release.v1.web.v1, v2, v3 in that same namespace. No Helm component runs in the cluster: the release history is those Secrets." width="760" height="452" loading="lazy" />
  <img class="fig-d" src="/diagrams/helm-dark.svg" alt="" aria-hidden="true" width="760" height="452" loading="lazy" />
  <figcaption>Everything Helm does starts from the CLI on your machine; nothing of Helm runs in the cluster. The release history it uses for upgrades and rollbacks is just the Secrets it writes into the release namespace.</figcaption>
</figure>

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

Turn on tab completion in your current zsh session, so you can complete subcommands, flags and even release names from the cluster:

```console
$ source <(helm completion zsh)
```

Install the completion file once so every new zsh session has it. The first directory in `fpath` must be writable by you, and `compinit` must run in your `~/.zshrc`:

```console
$ helm completion zsh > "${fpath[1]}/_helm"
```

Print the paths and settings Helm is using, such as where it keeps its cache, its repository list and its registry login file. Check this first when Helm on one machine sees different repositories or credentials than on another:

```console
$ helm env
```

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
$ helm upgrade --install podinfo podinfo/podinfo --version 7.0.0 -n pfm-demo --create-namespace -f values.yaml --wait=watcher --timeout 5m
```

`--wait=watcher` makes Helm return only after the Pods are ready, or fail after five minutes. Without it, Helm reports `STATUS: deployed` as soon as it applies the objects, which records the release but says nothing about whether the workload is healthy. [Install and Upgrade Releases](#install-and-upgrade-releases) compares the wait strategies.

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

## Breaking Changes From Helm 3 to Helm 4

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

Add a private repository that needs a login. `--password-stdin` reads the password from standard input, so it never appears in your shell history or the process list. Set `REPO_PASSWORD` in your environment first, from your secrets manager:

```console
$ echo "$REPO_PASSWORD" | helm repo add <name> https://charts.example.test --username <user> --password-stdin
```

Refresh every repository index. Run this before a search, because the local index does not update on its own:

```console
$ helm repo update
```

Refresh only one repository. This is faster when you have many repositories configured, and it keeps one unreachable repository from slowing every refresh:

```console
$ helm repo update <name>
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

Search Artifact Hub, the public catalog of charts from many publishers, when you do not yet know which repository has the chart you need. This needs internet access, and it searches the catalog, not your configured repositories:

```console
$ helm search hub <keyword> --list-repo-url
```

Print a chart's default values before you install it. This is the list of every setting you can override:

```console
$ helm show values <repo>/<chart>
```

Read the defaults of the exact version you plan to install, because defaults change between chart versions:

```console
$ helm show values <repo>/<chart> --version <x.y.z>
```

Compare the defaults of two chart versions before an upgrade. Renamed keys, removed keys and changed defaults show up here, and your values file may need the same changes:

```console
$ diff <(helm show values <repo>/<chart> --version <old-version>) <(helm show values <repo>/<chart> --version <new-version>)
```

Print a chart's metadata (name, chart version, app version, maintainers):

```console
$ helm show chart <repo>/<chart>
```

Read the chart's README, which usually documents the important values, upgrade notes and breaking changes:

```console
$ helm show readme <repo>/<chart>
```

List the CustomResourceDefinitions the chart ships in its `crds/` directory. Helm installs these once and never upgrades them, so check them before you install a chart that adds new object kinds:

```console
$ helm show crds <repo>/<chart>
```

## Install and Upgrade Releases

With a chart found and its values read, you install it as a release. In practice you use one command for both the first install and every upgrade after it. `helm upgrade --install` handles a release that is absent or already exists, which keeps deployment scripts simple. Repeating it is not free of effects: each run creates a new revision, can rerun upgrade hooks, and can change templates that use random values or the revision number. Pin the chart and its inputs, check the chart's hooks, and decide on purpose what a repeated run should do.

Install a release into its own namespace:

```console
$ helm install <release> <repo>/<chart> -n <namespace> --create-namespace
```

Install or upgrade in one command. This is the command most scripts and runbooks use:

```console
$ helm upgrade --install <release> <repo>/<chart> -n <namespace> --create-namespace -f values.yaml
```

Pin the chart version so a scripted upgrade never moves to a newer chart on its own:

```console
$ helm upgrade --install <release> <repo>/<chart> --version <x.y.z> -f values.yaml
```

Layer values files: shared settings in the first file, one environment's differences in the second. When two files set the same key, the file to the right wins:

```console
$ helm upgrade --install <release> <repo>/<chart> -n <namespace> -f values.yaml -f values-prod.yaml
```

Install from a chart directory on your machine, such as a chart you are developing. `--dependency-update` downloads any subcharts that are missing from its `charts/` directory first:

```console
$ helm upgrade --install <release> <chart-dir> -n <namespace> -f values.yaml --dependency-update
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

Set one field of an item in a list by its index. Quote the argument so zsh does not treat the square brackets as a file pattern:

```console
$ helm upgrade --install <release> <repo>/<chart> --set 'ingress.hosts[0].host=app.example.test'
```

Pass a value exactly as written. `--set` splits on commas and reads dots as nesting, so a value such as a list of origins breaks apart; `--set-literal` keeps the whole string:

```console
$ helm upgrade --install <release> <repo>/<chart> --set-literal 'cors.allowedOrigins=https://a.example.test,https://b.example.test'
```

Three flags decide what happens to the values from the previous revision. By default, `helm upgrade` uses the new chart's defaults plus the values you pass on this run, and drops every value set on earlier runs. If you pass no `-f` or `--set` at all, it keeps the last release's values instead. `--reuse-values` starts from the last release's values and layers this run's values on top, which is convenient for a one-value change, but it also ignores any new defaults a newer chart version adds. `--reset-values` throws the old values away and uses only the chart defaults plus this run's flags. `--reset-then-reuse-values` starts from the new chart's defaults, then applies the last release's values, then this run's flags; [Values Lost or Old Values Reappear](#values-lost-or-old-values-reappear) shows it.

Change one value and keep every other value from the last revision, on the same chart version:

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> --version <x.y.z> --reuse-values --set image.tag=<tag>
```

Drop every value carried over from earlier revisions and start again from the chart defaults and your file:

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> --reset-values -f values.yaml
```

By default, Helm 4 returns as soon as the objects are applied and any hooks finish. It does not wait for Pods to become ready. The `watcher` wait strategy tracks each object's status until it is ready or `--timeout` (default 5 minutes) expires.

Wait for the workloads to become ready, and fail the release if they do not within the timeout:

```console
$ helm upgrade --install <release> <repo>/<chart> --wait=watcher --timeout 10m
```

Also wait for the chart's Jobs to complete, such as a database migration that is not a hook. Without `--wait-for-jobs`, Helm does not wait for Jobs to finish:

```console
$ helm upgrade --install <release> <repo>/<chart> --wait=watcher --wait-for-jobs --timeout 10m
```

Roll back automatically if the upgrade fails (Helm 3 called this `--atomic`):

```console
$ helm upgrade --install <release> <repo>/<chart> --rollback-on-failure --timeout 10m
```

Choose these flags on purpose. Without `--wait=watcher`, an upgrade that leaves a Pod crash-looping still ends with the release marked `deployed`. With it, the same upgrade fails, but your pipeline waits for up to `--timeout`. `--rollback-on-failure` adds automatic recovery, but it removes the failing state before you can look at it, so capture Kubernetes events before you retry.

Delete the new objects this upgrade created if it fails, so a failed upgrade does not leave half-created resources that block the next attempt:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --cleanup-on-fail
```

Record why you made the change. The text appears in the `DESCRIPTION` column of `helm history`, which helps whoever reads the history during an incident:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --description "<reason>"
```

Keep more revisions than the default of 10, so you can roll back further:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --history-max 20
```

Attach labels to the release record, such as the owning team. You can then filter `helm list` by them:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --labels team=<team>
```

:::caution
`--no-hooks` skips every pre-upgrade and post-upgrade hook, including database migrations and backups that the chart runs as hooks. `--force-replace` sends each whole object in place of the live one, which removes fields that other tools or controllers set on it and can restart Pods. Use either only when you know what the chart's hooks and resources do.
:::

Upgrade without running the chart's hooks, for example when a broken hook blocks every upgrade and you need to ship the fix for it:

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --no-hooks
```

Replace each object whole instead of patching it, when patches keep leaving stale fields behind (Helm 3 called this `--force`). It does not get around a `field is immutable` error:

```console
$ helm upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --force-replace
```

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

List releases in one namespace. Without `-n` or `-A`, Helm lists only the namespace your kubeconfig context points at, which is why a release can seem to be missing:

```console
$ helm list -n <namespace>
```

List releases whose names match a regular expression:

```console
$ helm list -A --filter '^<prefix>'
```

List releases by a label you attached with `--labels`:

```console
$ helm list -A -l team=<team>
```

List releases that were uninstalled with `--keep-history`, which still hold their history and can be rolled back:

```console
$ helm list -A --uninstalled
```

Print the list as JSON for a script or a report, for example to pipe into `jq`:

```console
$ helm list -A -o json
```

Show one release's status, revision, and notes:

```console
$ helm status <release> -n <namespace>
```

Print the status as JSON, which includes the release's description and timestamps, for a script that gates a pipeline on `deployed`:

```console
$ helm status <release> -n <namespace> -o json
```

Show the status of an earlier revision:

```console
$ helm status <release> -n <namespace> --revision <n>
```

Show the values you supplied:

```console
$ helm get values <release> -n <namespace>
```

Show every computed value, defaults included:

```console
$ helm get values <release> -n <namespace> --all
```

Save the values the release is running as a file. `-o yaml` leaves out the `USER-SUPPLIED VALUES:` header, so the file works as a values file. Use it when nobody kept the values in Git and you need them for the next upgrade:

```console
$ helm get values <release> -n <namespace> -o yaml > current-values.yaml
```

Print the manifests Helm believes are deployed:

```console
$ helm get manifest <release> -n <namespace>
```

Print the manifests of an earlier revision, to see what a rollback would apply:

```console
$ helm get manifest <release> -n <namespace> --revision <n>
```

Read the live state of every object in the release. Helm prints what it applied, and `kubectl` fetches each of those objects from the cluster, so you see which ones are missing or not ready:

```console
$ helm get manifest <release> -n <namespace> | kubectl get -n <namespace> -f -
```

Print the notes the chart showed after install, which often hold the service URL or the command that reads a generated password:

```console
$ helm get notes <release> -n <namespace>
```

Print the release's hooks, such as migration Jobs. `helm get manifest` leaves hooks out:

```console
$ helm get hooks <release> -n <namespace>
```

Print the release's chart name, chart version, app version, revision and status in one short block:

```console
$ helm get metadata <release> -n <namespace>
```

Print everything Helm stored for one revision: values, computed values, hooks, manifests and notes. Save it before a risky change:

```console
$ helm get all <release> -n <namespace> --revision <n>
```

List the release's revision history:

```console
$ helm history <release> -n <namespace>
```

Show only the newest revisions of a release with a long history:

```console
$ helm history <release> -n <namespace> --max 5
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

Fail the lint on warnings too, not only on errors. Use this in CI, so a warning cannot pile up unnoticed:

```console
$ helm lint <chart-dir> -f values.yaml --strict
```

Lint the chart's subcharts as well as the chart itself:

```console
$ helm lint <chart-dir> --with-subcharts
```

Include the chart's `crds/` directory in the rendered output. `helm template` leaves CRDs out by default, so add this when the output goes to a GitOps repository that must create them:

```console
$ helm template <release> <repo>/<chart> -f values.yaml --include-crds
```

Send the rendered objects to the cluster's API server for validation without saving them. Unlike Helm's own dry runs, a server-side `kubectl` dry run passes each object through the cluster's admission controllers, so it catches a policy that would reject the object:

```console
$ helm template <release> <repo>/<chart> -n <namespace> -f values.yaml | kubectl apply -n <namespace> --dry-run=server -f -
```

Simulate an upgrade without applying it, with server lookups turned off:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=client
```

Simulate it server-side, so `lookup` calls and API capabilities come from the live cluster:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server
```

Neither dry run works offline. `helm upgrade --install` reads the release history from the cluster to decide between install and upgrade, even with `--dry-run=client`. To render a chart with no cluster access, use `helm template` on a chart you have locally, as shown above. `--dry-run=client` avoids applying anything, but template `lookup` functions (which read existing objects from the cluster) return nothing. `--dry-run=server` lets `lookup` return real objects, and capability checks see the cluster's own versions, so its output is closer to what this cluster would receive. It still runs no hooks and applies nothing, so it does not prove that admission policies accept the objects or that the rollout succeeds. Follow it with your admission checks and a controlled deployment test. Both print rendered Secrets; add `--hide-secret` when the output goes to a shared log.

Run the server-side simulation with Secrets left out of the output, so you can paste it into a ticket or a shared CI log:

```console
$ helm upgrade --install <release> <repo>/<chart> -f values.yaml --dry-run=server --hide-secret
```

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

Show only the changed lines with three lines of context around each, and hide the contents of Secrets, so a large diff stays readable and safe to share:

```console
$ helm diff upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml -C 3 --suppress-secrets
```

Gate a pipeline on the diff. `--detailed-exitcode` makes the command exit with status 2 when there are changes, so a job can stop for approval or skip an upgrade that would change nothing:

```console
$ helm diff upgrade <release> <repo>/<chart> -n <namespace> -f values.yaml --detailed-exitcode
```

Compare two revisions of a release, to see exactly what an earlier upgrade changed:

```console
$ helm diff revision <release> <revision-a> <revision-b> -n <namespace>
```

Preview what a rollback to a revision would change before you run it:

```console
$ helm diff rollback <release> <revision> -n <namespace>
```

Remove a plugin. To move a plugin installed from a tarball to a newer release, remove it and install the newer signed tarball, because `helm plugin update` cannot update a plugin installed from a tarball URL:

```console
$ helm plugin uninstall diff
```

## Validate Values With a JSON Schema

Rendering catches a template that breaks. It does not catch a value that renders into valid YAML but is wrong: a replica count of `"3"` as a string, a Service type spelled `Loadbalancer`, a key misspelled as `replicaCont` that the chart silently ignores. A values schema catches these before anything reaches the cluster.

A values schema is a file named `values.schema.json` in the chart's root directory, beside `values.yaml`. It uses JSON Schema, a standard format for describing what a JSON document may contain: which keys are required, what type each value has, which values are allowed. Helm converts the values to JSON and checks them against the schema. If they do not match, Helm stops and prints every mismatch.

### Schema Validation Timing by Command

Helm checks the final values, after it merges the chart defaults, every `-f` file and every `--set` flag. So a bad `--set` fails the same way as a bad values file.

| Command | Checks the Schema |
| --- | --- |
| `helm install`, including `--dry-run` | Yes, before anything is applied |
| `helm upgrade`, including `--dry-run` | Yes, before anything is applied |
| `helm template` | Yes |
| `helm lint` | Yes |
| `helm package` | No; it packages a chart even when its own defaults fail the schema |

When a chart has subcharts, Helm checks the values against every subchart's schema too. A parent chart cannot pass a value that a subchart's schema forbids.

To turn validation off for one command, add `--skip-schema-validation`. The Helm documentation names one valid reason: a schema that refers to other schemas by URL (`$ref` with an `https://` address) cannot load them on a disconnected network. Copy the referenced schemas into the chart instead, so you do not need the flag.

### Write a Schema for a Small Chart

This is an optional exercise for chart authors. It builds a small chart named `web` locally, so you can test a schema without a cluster; the podinfo release stays the example for release operations. Create the chart's metadata as `web/Chart.yaml`:

```yaml
apiVersion: v2
name: web
version: 0.1.0
```

Create one template as `web/templates/web.yaml`, which renders a Deployment and a Service from the values:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}-web
spec:
  replicas: {{ .Values.replicaCount }}
  selector:
    matchLabels:
      app: {{ .Release.Name }}-web
  template:
    metadata:
      labels:
        app: {{ .Release.Name }}-web
    spec:
      containers:
        - name: web
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          ports:
            - containerPort: {{ .Values.service.port }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ .Release.Name }}-web
spec:
  type: {{ .Values.service.type }}
  selector:
    app: {{ .Release.Name }}-web
  ports:
    - port: {{ .Values.service.port }}
```

Save these defaults as `web/values.yaml`:

```yaml
replicaCount: 2
image:
  repository: registry.example.test/web
  tag: "1.0.0"
service:
  type: ClusterIP
  port: 8080
```

Save this schema as `web/values.schema.json`:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["replicaCount", "image", "service"],
  "additionalProperties": false,
  "properties": {
    "replicaCount": {
      "type": "integer",
      "minimum": 1
    },
    "image": {
      "type": "object",
      "required": ["repository", "tag"],
      "additionalProperties": false,
      "properties": {
        "repository": { "type": "string", "minLength": 1 },
        "tag": { "type": "string", "minLength": 1 }
      }
    },
    "service": {
      "type": "object",
      "required": ["type", "port"],
      "additionalProperties": false,
      "properties": {
        "type": { "enum": ["ClusterIP", "NodePort", "LoadBalancer"] },
        "port": { "type": "integer", "minimum": 1, "maximum": 65535 }
      }
    }
  }
}
```

The keywords that do most of the work:

- `type` sets the JSON type: `string`, `integer`, `number`, `boolean`, `object` or `array`. `integer` rejects `"3"` in quotes and `2.5`.
- `required` lists the keys that must be present in an object.
- `enum` lists the only values allowed, such as the three Service types.
- `minimum`, `maximum` and `minLength` set bounds. `minLength: 1` rejects an empty string.
- `additionalProperties: false` rejects any key the schema does not list, which is what catches a misspelled key. Leave it out of objects where users may add their own keys, such as `podAnnotations`.
- `$schema` names the JSON Schema version. Helm 4 accepts the 2020-12 version shown here; the Helm documentation's own example uses draft-07, which also works.

### Make a Value Required

A required key with a default in `values.yaml` is always present after the merge, so `required` never fails for it. To force every user to supply a value, such as the image repository, set its default to `null` or leave the key out of `values.yaml`. Helm drops keys whose value is `null` when it merges values, so the `required` check then fails until the user sets the key:

```yaml
image:
  repository: null   # required: set it with -f or --set
  tag: "1.0.0"
```

The chart's own defaults then fail `helm lint`. Lint such a chart with a values file that sets the key, as [Test the Schema in CI](#test-the-schema-in-ci) shows.

### Read a Validation Error

Helm lists every mismatch with a JSON pointer, the path to the value inside the values tree, such as `/service/port`. The order of the lines can change from run to run. Here is a values file with three mistakes, saved as `bad-values.yaml`:

```yaml
replicaCount: "3"
service:
  type: Ingress
  port: 70000
```

Render the chart with it. `helm template` needs no cluster; `KUBECONFIG=/dev/null` makes sure it never reads your real kubeconfig:

```console
$ KUBECONFIG=/dev/null helm template demo ./web -f bad-values.yaml
```

The command exits with status 1 and prints:

```text
Error: values don't meet the specifications of the schema(s) in the following chart(s):
web:
- at '/replicaCount': got string, want integer
- at '/service': validation failed
  - at '/service/port': maximum: got 70,000, want 65,535
  - at '/service/type': value must be one of 'ClusterIP', 'NodePort', 'LoadBalancer'
```

The same mistakes from `helm install` start with `Error: INSTALLATION FAILED:`, and `helm lint` reports them as `[ERROR] values.yaml:` lines. Other messages you will see:

| Message | Meaning |
| --- | --- |
| `missing property 'repository'` | A required key is absent or `null` |
| `additional properties 'replicaCont' not allowed` | A key the schema does not list, usually a misspelling |
| `minLength: got 0, want 1` | An empty string, often from `--set image.tag=` with no value |
| `got string, want integer` | A number in quotes, or a number passed with `--set-string` |

`--set replicaCount=3` passes, because `--set` turns `3` into an integer. `--set-string replicaCount=3` fails, because it keeps `"3"` a string.

Lint the chart with its own defaults. A chart whose defaults match the schema prints `1 chart(s) linted, 0 chart(s) failed`:

```console
$ KUBECONFIG=/dev/null helm lint ./web
```

### Generate a Starting Schema

For a chart with many values, writing the schema by hand from an empty file is slow. A generator reads `values.yaml` and writes a schema with the type of every default. You then add what a generator cannot know: which keys are required, which enums apply and what the bounds are.

One generator is the third-party `helm-values-schema-json` plugin (MIT license; version 2.6.1 released 2026-11-15). Its `helm schema` command reads `values.yaml` and writes `values.schema.json` in JSON Schema 2020-12 by default. `--no-additional-properties` sets `additionalProperties: false` on every object, and `--draft 7` writes draft-07 instead. The plugin publishes no provenance files, so Helm 4 refuses to install it unless you pass `--verify=false`; read [Plugins and helm-diff](#plugins-and-helm-diff) and review the plugin's source before you do. Generate the schema once, then edit it by hand and keep it in Git with the chart.

### Test the Schema in CI

A schema is code, and it needs tests in both directions: every real values file must pass, and known bad values must fail. Keep one values file per environment, such as `values/dev.yaml` and `values/prod.yaml`, and a folder of small files that must fail. Start each invalid file with an `# expect:` comment that names the JSON pointer of the field it breaks, so the test checks that the schema rejected it for that reason and not because of a missing file or a broken template. For example, save this as `tests/invalid/port-zero.yaml`:

```yaml
# expect: '/service/port'
service:
  type: ClusterIP
  port: 0
```

These steps work in any CI system; here they are as GitHub Actions steps:

```yaml
- name: Lint with every environment's values
  run: |
    for f in values/*.yaml; do
      helm lint ./web -f "$f" || exit 1
    done
- name: Invalid values must fail the schema
  run: |
    # A known-good render first, so a broken chart cannot pass as a rejection.
    KUBECONFIG=/dev/null helm template ci ./web -f values/dev.yaml > /dev/null
    shopt -s nullglob
    files=(tests/invalid/*.yaml)
    if [ "${#files[@]}" -eq 0 ]; then
      echo "no files in tests/invalid"
      exit 1
    fi
    for f in "${files[@]}"; do
      expect=$(sed -n 's/^# expect: //p' "$f")
      if [ -z "$expect" ]; then
        echo "$f has no '# expect:' line"
        exit 1
      fi
      if out=$(KUBECONFIG=/dev/null helm template ci ./web -f "$f" 2>&1); then
        echo "schema accepted $f"
        exit 1
      fi
      if ! grep -qF "$expect" <<< "$out"; then
        echo "$f failed, but not at $expect:"
        echo "$out"
        exit 1
      fi
    done
```

The second step fails the job when the schema accepts a file it should reject, for example after someone loosens a rule. It also fails, and prints Helm's output to the log, when a file is rejected for a different reason, when the folder is empty or when the chart does not render with good values. Neither step needs a cluster. [The Testing manual](/docs/testing/#order-tests-in-ci-by-cost-and-speed) covers where checks like these sit in a pipeline.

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
Uninstall deletes the resources recorded in the release manifest. That can include cluster-scoped resources and objects in namespaces other than the release namespace. Some things stay: resources annotated `helm.sh/resource-policy: keep`, hook resources (Helm does not manage them with the release) and CRDs installed from the chart's `crds/` directory. Kubernetes garbage collection then deletes the objects that the deleted resources own.

PersistentVolumeClaims (PVCs) generated from a StatefulSet's volume claim templates are not in the release manifest, but their survival depends on the StatefulSet's `persistentVolumeClaimRetentionPolicy`. They are retained by default; `whenDeleted: Delete` removes them with the StatefulSet, and the PersistentVolume's reclaim policy then decides what happens to the data. Before you uninstall a stateful workload, check that policy and confirm that you have a backup you can restore.
:::

Read what the release recorded before you remove it:

```console
$ helm get manifest <release> -n <namespace>
```

Check a StatefulSet's PVC retention policy:

```console
$ kubectl get statefulset <name> -n <namespace> -o jsonpath='{.spec.persistentVolumeClaimRetentionPolicy}'
```

Remove a release:

```console
$ helm uninstall <release> -n <namespace>
```

Remove the resources but keep the release history for audit or rollback:

```console
$ helm uninstall <release> -n <namespace> --keep-history
```

Preview an uninstall without removing anything. `--debug` logs each resource that would be deleted. The command still ends with a `release "<release>" uninstalled` line, but in a dry run nothing is deleted. The preview lists the release's own resources, not the dependents that garbage collection would remove later:

```console
$ helm uninstall <release> -n <namespace> --dry-run --debug
```

Succeed even if the release is already gone, for idempotent scripts:

```console
$ helm uninstall <release> -n <namespace> --ignore-not-found
```

Wait until the deleted resources are gone before the command returns, so a script that reinstalls the release next does not collide with objects that are still terminating:

```console
$ helm uninstall <release> -n <namespace> --wait --timeout 10m
```

Uninstall without running the chart's delete hooks, when a pre-delete hook hangs or fails and blocks the uninstall. The hooks often do cleanup or a final backup, so check what they do first:

```console
$ helm uninstall <release> -n <namespace> --no-hooks
```

Choose the Kubernetes delete propagation, which decides what happens to objects the deleted ones own, such as the Pods of a ReplicaSet. `background` (the default) deletes the owner at once and lets Kubernetes delete the dependents afterward. `foreground` deletes the dependents first and the owner last; add `--wait` to make Helm return only after they are gone. `orphan` deletes the owner and leaves the dependents running:

```console
$ helm uninstall <release> -n <namespace> --cascade foreground
```

## Create, Package and Test a Chart

When no published chart fits, or you ship your own application, you write a chart. Helm can start one for you, package it as a versioned tarball for a repository, and run its test hooks after install. The commands below cover that loop; [Validate Values With a JSON Schema](#validate-values-with-a-json-schema) covers checking its values.

Create a new chart directory from Helm's starter template. It includes a working Deployment, Service, Ingress, ServiceAccount, HorizontalPodAutoscaler and a test hook, which you edit down to what you need:

```console
$ helm create <chart>
```

Package the chart with the chart version and app version set at build time, so CI can stamp the release number without editing `Chart.yaml`:

```console
$ helm package <chart-dir> --version <x.y.z> --app-version <x.y.z>
```

Download the chart's dependencies and package it in one step, and write the tarball to a separate folder that CI can publish from:

```console
$ helm package <chart-dir> --dependency-update -d ./dist
```

Run the release's test hooks and print each test Pod's logs, so a failed test shows why it failed instead of only `FAILED`:

```console
$ helm test <release> -n <namespace> --logs
```

Run only one named test from a chart that ships several:

```console
$ helm test <release> -n <namespace> --filter name=<test>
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

On a disconnected network, you cannot reach a public chart repository. Pull and package charts on the connected side, carry the tarballs across, and install from a file or an internal registry on the far side. A chart tarball and a values file carry the chart's inputs, but not everything the release needs. Also carry every container image the rendered chart references, including hook and init-container images, and provide any CRDs, credentials and external services it depends on. Resolve chart dependencies on the connected side before you package, then test the bundle on a network with no public access. [The Zarf manual](/docs/zarf/) covers bundling charts together with their container images.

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

Download a chart into a folder you carry across, instead of the current directory:

```console
$ helm pull <repo>/<chart> --version <x.y.z> -d ./bundle
```

List every container image the chart renders with your values, including test hook images, so you know which images to carry across too. It does not find images that an operator pulls later at run time, so read the chart's README for those:

```console
$ helm template <release> ./<chart>-<x.y.z>.tgz -f values.yaml | grep 'image:' | sort -u
```

Serve your own HTTP chart repository from a folder of packaged charts. `helm repo index` writes the `index.yaml` that `helm repo add` reads; upload the folder to any static web server at the URL you give:

```console
$ helm repo index ./bundle --url https://charts.example.test
```

Helm also stores charts in OCI registries, which suits an airgap that already runs a container registry such as [Harbor](/docs/harbor/). OCI charts need no `helm repo add`; you address them by their full `oci://` path.

Log in to an OCI registry, passing only the host name:

```console
$ helm registry login registry.example.test -u <user>
```

Log in from a script or CI job without a prompt. `--password-stdin` reads the token from standard input, so it stays out of the command line, the shell history and the job log. Set `REGISTRY_TOKEN` from your CI system's secret store:

```console
$ echo "$REGISTRY_TOKEN" | helm registry login registry.example.test -u <user> --password-stdin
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

## Sign and Verify Charts

A chart carried across an airgap or pulled from a shared repository could be altered on the way. Helm can sign a chart with a GPG key: `helm package --sign` writes a provenance file, `<chart>-<x.y.z>.tgz.prov`, beside the tarball. The provenance file records the tarball's SHA-256 checksum and is signed with your private key. Anyone with your public key can then check that the tarball is the one you signed. Keep the `.prov` file next to the `.tgz` everywhere the chart goes.

Signing needs your private key in a keyring file. GnuPG 2.1 and later keep private keys in their own store, so export the key first. The exported file is your signing key: keep it out of Git and delete it when you finish:

```console
$ gpg --export-secret-keys '<key-name>' > ./signing-keyring.gpg
```

Package and sign the chart. `--key` takes part of the key's user ID, such as the name or email address, not its fingerprint:

```console
$ helm package --sign --key '<key-name>' --keyring ./signing-keyring.gpg <chart-dir>
```

Check a chart tarball against its `.prov` file and the signer's public key. Helm 4.3 and later read the modern GnuPG keybox directly; pass `--keyring` when the public key is not in the default keyring:

```console
$ helm verify <chart>-<x.y.z>.tgz --keyring <keyring>
```

Download a chart and its provenance file, and refuse the download if the signature does not check out:

```console
$ helm pull <repo>/<chart> --version <x.y.z> --verify --keyring <keyring>
```

Verify the chart as part of the install, so an altered tarball never reaches the cluster:

```console
$ helm upgrade --install <release> ./<chart>-<x.y.z>.tgz -n <namespace> --verify --keyring <keyring>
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

### Read the Release Record Without Helm

Every `helm` command that reads a release reads the Secrets named `sh.helm.release.v1.<release>.v<revision>`. When Helm itself fails, for example on a release stuck in a pending state, or when you need to know what a CI job left behind, read those Secrets with `kubectl`. Each one carries the labels `owner=helm`, `name`, `status` and `version`, and holds the whole release, compressed, in its `release` field.

List a release's revision Secrets with each revision's status as a column:

```console
$ kubectl get secret -n <namespace> -l owner=helm,name=<release> -L status,version
```

Decode one revision and print its status and description. The field is base64-encoded twice (once by Helm, once by Kubernetes) around gzip-compressed JSON, so it takes two decodes and a decompress. Change `.info` to `.config` for the values you supplied, or to `.manifest` for the applied YAML:

```console
$ kubectl get secret sh.helm.release.v1.<release>.v<revision> -n <namespace> -o jsonpath='{.data.release}' | base64 -d | base64 -d | gzip -d | jq '.info'
```

## Failure Modes and Fixes

Each entry below is named by the error or symptom you see. Find yours, run the command that tells the causes apart, then apply the fix.

### Another Operation in Progress

Symptom: `Error: UPGRADE FAILED: another operation (install/upgrade/rollback) is in progress`. Either another Helm process is working on the release now, or an earlier Helm process stopped before it finished (a cancelled CI job, a lost connection) and left the newest revision in `pending-upgrade`, `pending-install`, or `pending-rollback`.

First make sure no other pipeline or person is running Helm against this release. If one is, wait for it to finish.

Confirm the stuck revision, and find the newest revision whose status is `deployed` or `superseded` and that you know worked:

```console
$ helm history <release> -n <namespace>
```

If `helm history` itself fails, list the revisions and their status labels straight from the Secrets, as [Read the Release Record Without Helm](#read-the-release-record-without-helm) shows.

Roll back to that revision by number, which clears the pending state. Without a number, `helm rollback` targets the revision immediately before the current one, whatever its status, so always name the revision:

```console
$ helm rollback <release> <known-good-revision> -n <namespace> --wait=watcher
```

If the stuck revision is a `pending-install` at revision 1, there is nothing to roll back to. Inspect what the install created with `helm get manifest`, then uninstall the release and install it again.

:::caution
Deleting a release Secret erases that revision from Helm's history, and it does not undo any resources the stuck operation already applied. Do it only when rollback itself refuses to run, and delete only the pending revision's Secret. Save a copy of the Secret first, then inspect the live objects the stuck operation touched.
:::

Save the pending revision's record:

```console
$ kubectl get secret sh.helm.release.v1.<release>.v<revision> -n <namespace> -o yaml > pending-revision.yaml
```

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

### Values Don't Meet the Specifications of the Schema

Symptom: `helm install`, `helm upgrade`, `helm template` or `helm lint` stops with `values don't meet the specifications of the schema(s) in the following chart(s):`, followed by lines such as `- at '/service/port': maximum: got 70,000, want 65,535`. Nothing was applied to the cluster.

The chart's `values.schema.json` rejected the merged values. Each line names the path of one bad value and the rule it broke. The usual causes: a number in quotes, a value outside an allowed list, a misspelled key, or a required key you did not set. Render locally to see every error at once, without a cluster:

```console
$ KUBECONFIG=/dev/null helm template <release> <repo>/<chart> -f values.yaml
```

Fix each value at the path the error names; [Read a Validation Error](#read-a-validation-error) explains each message. If the error is from the chart's own defaults, or the schema loads a `$ref` URL your network cannot reach, the chart is at fault: report it to the chart's maintainers, and use `--skip-schema-validation` only for that one command.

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

Helm installs the chart's `crds/` directory only when the CRDs do not exist yet. It never upgrades or deletes CRDs from that directory, by design, because deleting a CRD deletes every object of that kind. CRDs that a chart renders from `templates/`, or that a separate controller manages, follow a different lifecycle. Find which mechanism your chart uses and follow its upgrade instructions. For a `crds/` chart, apply changed CRDs yourself before the upgrade.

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

Releases created by Helm 3 keep client-side three-way merge under Helm 4. For built-in resource types, a three-way merge compares the previous manifest, the live object and the new manifest. It restores a field the chart sets that someone changed by hand, such as a replica count edited with `kubectl`, even when the new chart keeps the same value, and it keeps additions the chart never set. Custom resources can merge differently. Do not rely on a manual edit surviving an upgrade, and diff before every upgrade on such releases.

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
| Run a chart's tests | `helm test <release> -n <namespace>` (add `--logs` to see why one failed) |
| Wait for readiness | add `--wait=watcher --timeout 10m` |
| Roll back on failure | add `--rollback-on-failure` (Helm 3: `--atomic`) |
| Preview against the cluster | add `--dry-run=server` |
| Render locally | `helm template <release> <chart> -f values.yaml` |
| Show a render error in detail | `helm template <release> <chart> -f values.yaml --debug` |
| Check values against the chart's schema | `helm lint <chart-dir> -f values.yaml` |
| Skip the values schema for one command | add `--skip-schema-validation` |
| Diff an upgrade | `helm diff upgrade <release> <chart> -f values.yaml` (helm-diff plugin) |
| List releases | `helm list -A` (`--failed`, `--pending`) |
| Release history | `helm history <release> -n <namespace>` |
| Values in use | `helm get values <release> -n <namespace> --all` |
| Save values in use as a file | `helm get values <release> -n <namespace> -o yaml > current-values.yaml` |
| Everything stored for a revision | `helm get all <release> -n <namespace> --revision <n>` |
| Roll back | `helm rollback <release> [<revision>] -n <namespace>` |
| Uninstall | `helm uninstall <release> -n <namespace>` |
| Pull for an airgap | `helm pull <chart> --version <x.y.z>` |
| Push to OCI | `helm push <chart>-<x.y.z>.tgz oci://<registry>/<path>` |
| Lock dependencies | `helm dependency update <chart-dir>` |
| Sign a chart | `helm package --sign --key '<key-name>' --keyring <keyring> <chart-dir>` |
| Verify a chart | `helm verify <chart>-<x.y.z>.tgz --keyring <keyring>` |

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
- [helm completion zsh](https://helm.sh/docs/helm/helm_completion_zsh/) (loading zsh completion for one session or every session)
- [Helm 4 overview](https://helm.sh/docs/overview/) (changes from Helm 3: renamed flags, server-side apply, plugins, post-renderers, registry login, install by digest)
- [Helm 3 end of life](https://helm.sh/blog/helm-v3-end-of-life) (final Helm 3 feature release and security-fix end date)
- [Installing Helm](https://helm.sh/docs/intro/install/) (package managers, binary releases, checksum and signature verification)
- [Helm releases](https://github.com/helm/helm/releases) (4.3.3 and 4.0.0 release dates, 3.22.0 as the final Helm 3 minor)
- [Helm source, v4.3.3](https://github.com/helm/helm/tree/v4.3.3) (exact error text for name reuse, pending operations, wait timeouts and YAML parse errors)
- [Charts: schema files](https://helm.sh/docs/topics/charts/#schema-files) (`values.schema.json`, the commands that validate it, subchart schemas and `--skip-schema-validation`)
- [JSON Schema 2020-12](https://json-schema.org/draft/2020-12) (the `type`, `required`, `enum`, bounds and `additionalProperties` keywords)
- [helm-values-schema-json](https://github.com/losisin/helm-values-schema-json) and [its releases](https://github.com/losisin/helm-values-schema-json/releases) (third-party schema generator, its flags and defaults, version 2.6.1 and its release assets)
- [Helm source, Secrets storage driver](https://github.com/helm/helm/blob/v4.3.3/pkg/storage/driver/secrets.go) and [its encoding](https://github.com/helm/helm/blob/v4.3.3/pkg/storage/driver/util.go) (release Secret labels and the gzip and base64 encoding of the release record)
- [Helm source, plugin HTTP installer](https://github.com/helm/helm/blob/v4.3.3/internal/plugin/installer/http_installer.go) (`helm plugin update` is not implemented for plugins installed from a tarball URL)
- [Chart hooks](https://helm.sh/docs/topics/charts_hooks/) (hook annotations, run points and delete policies)
- [Chart tests](https://helm.sh/docs/topics/chart_tests/) (test hooks run by `helm test`)
- [Helm 3 changes: three-way strategic merge patches](https://helm.sh/docs/v3/faq/changes_since_helm2/#improved-upgrade-strategy-3-way-strategic-merge-patches) (a manually changed field restored on upgrade)
- [Chart tips: keep a resource on uninstall](https://helm.sh/docs/howto/charts_tips_and_tricks/#tell-helm-not-to-uninstall-a-resource) (`helm.sh/resource-policy: keep`)
- [StatefulSet PVC retention](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/#persistentvolumeclaim-retention) (`persistentVolumeClaimRetentionPolicy` and its defaults)
- [Custom resource definitions best practices](https://helm.sh/docs/chart_best_practices/custom_resource_definitions/) (CRDs installed once, never upgraded or deleted)
- [Registries](https://helm.sh/docs/topics/registries/) (OCI registry support)
- [Provenance and integrity](https://helm.sh/docs/topics/provenance/) (provenance files and keyring formats, exporting the private key for `helm package --sign`, `helm verify`)
- [helm-diff](https://github.com/databus23/helm-diff) (third-party diff plugin and its signed Helm 4 install; `diff upgrade` flags `-C`, `--suppress-secrets` and `--detailed-exitcode`; `diff revision` and `diff rollback`)
- [podinfo on Artifact Hub](https://artifacthub.io/packages/helm/podinfo/podinfo) and [podinfo chart repository](https://github.com/stefanprodan/podinfo) (the chart installed in Deploy a Chart, its values and test hooks)

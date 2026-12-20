---
title: "UDS Field Manual"
description: "Install the uds CLI, bring up UDS Core in a lab, compose and deploy bundles of Zarf packages, plug applications into the platform with the Package resource, and fix the failures you meet."
sidebar:
  label: "UDS"
  order: 52
---

Download the [UDS PDF](/field-manuals/uds.pdf) for offline use, the [EPUB](/field-manuals/epub/uds.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#uds-field-manual).

## About This Manual

This manual covers UDS (Unified Defense Stack), the open source delivery platform maintained by Defense Unicorns, from the operator's chair: deploying UDS Core and application bundles, plugging an application into the platform, handling admission policy, signing what you ship, and operating the platform. It leaves out the commercial add-ons and the private `unicorn` image flavor, the CLI and operator source code, and the alpha Next bundle format beyond a summary. Read [the Kubernetes manual](/docs/kubernetes/), [the Helm manual](/docs/helm/), and [the Zarf manual](/docs/zarf/) first: every UDS bundle is a set of Zarf packages, and most packages carry Helm charts. To stand up a lab now, go to [Deploy UDS Core on a Lab Cluster](#deploy-uds-core-on-a-lab-cluster); when a deploy or a pod fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every command, flag, and field was checked on 2026-12-12 against the official documentation at [docs.defenseunicorns.com](https://docs.defenseunicorns.com/), the v0.43.0 and v1.19.0 repository tags, and the published OCI artifacts. The manual was written against **UDS CLI 0.43.0** and **UDS Core 1.19.0** (both published on GitHub on 2026-12-08), with the **Zarf v1.1.0** library and **Maru 0.7.0** task runner that UDS CLI 0.43.0 embeds. UDS is not a CNCF project: neither UDS nor Pepr appears on the CNCF landscape, where Defense Unicorns is listed as a member company. UDS Core and UDS CLI are licensed AGPL-3.0-or-later, with a commercial license also offered. The name history, the UDS Portal and Envoy Gateway components, and the bundle signing details were updated 2026-12-14 against the UDS Core 1.19.0 and UDS CLI 0.43.0 source. The `$` is the shell prompt; do not type it.

## Purpose and Scope

A Kubernetes platform is never one application. A secure cluster needs a service mesh, an identity provider, an admission policy engine, logging, metrics, runtime detection, and backup, and then your workloads on top, each with its own configuration and all of them in a specific order. In a disconnected network (often called an air-gapped network, because no cable connects it to the internet), every one of those pieces must also be carried in as files, because nothing can be pulled from the internet at deploy time.

Zarf solves the carrying problem for one application: it packs the charts, manifests, and images into one file and installs it with no network. UDS works one level higher. It composes many Zarf packages into one artifact with one deploy order and one configuration surface, and it ships a ready-made platform, UDS Core, built the same way. The project was first published as "Unicorn Delivery Service"; UDS Core 1.6 changed the name, and current releases and documentation call it the **Unified Defense Stack**. The documentation moved to `docs.defenseunicorns.com`. Older blog posts and READMEs use the first name for the same products.

A concrete example: a site needs Zarf's in-cluster registry, UDS Core, and two applications. Without UDS, an operator carries four Zarf packages into the disconnected network and runs four deploys in the right order with the right flags. With UDS, one `uds-bundle.yaml` lists the four packages and their settings, `uds create` turns it into one file, and `uds deploy` installs all four in order.

### The Words the Rest of the Manual Uses

- **UDS CLI (`uds`)**: one Go binary that builds and deploys bundles. It links Zarf in as a library and exposes it as `uds zarf ...`, including `uds zarf tools kubectl`, so a lab needs no separate Zarf or kubectl install.
- **Zarf package**: one application packed for delivery without network access, a `.tar.zst` file or an OCI artifact (a file stored in a container registry in the Open Container Initiative format, the same way images are stored). You author it with Zarf; UDS consumes it.
- **Bundle**: an OCI artifact that holds several Zarf packages, pinned by digest, plus the overrides and variables that configure them and the order they deploy in. The file `uds-bundle.yaml` (kind `UDSBundle`) defines it.
- **Override and variable**: an override changes a Helm value inside a package from the bundle, without rebuilding the package. A variable is an override whose value the deployer supplies at deploy time.
- **UDS Core**: a curated platform, shipped as Zarf packages: Istio (the service mesh that routes and encrypts traffic), Keycloak (the identity provider) and Authservice (which enforces login in the mesh), Pepr (which runs the admission policy and the UDS Operator), Prometheus, Grafana, Alertmanager, Blackbox Exporter, and Metrics Server (metrics, dashboards, and alerts), Loki and Vector (log storage and collection), Falco (runtime threat detection), Velero (backup), and the UDS Portal (a signed-in landing page at `portal.<your-domain>` that shows a tile for each application the user can open). An optional Envoy Gateway component, deployed only when a bundle turns it on, carries UDP ingress, which Istio does not support.
- **UDS Operator and Policy Engine**: two programs built on [Pepr](/docs/pepr/), the TypeScript admission and operator framework. The operator turns each application's `Package` resource into mesh, identity, and monitoring configuration. The Policy Engine is an admission webhook that mutates and rejects workloads against a security baseline.
- **`Package` resource**: a custom resource (`uds.dev/v1alpha1`, kind `Package`) that an application ships to declare what it needs from the platform: which service to expose, which traffic to allow, which single sign-on (SSO, one login for many applications) client to create, and which endpoints to scrape. It is not a Zarf package; a Zarf package usually *contains* one.
- **Flavor**: which images a UDS Core build uses. Since 1.19.0 there are two: `upstream` (public images from each open source project) and `unicorn` (curated images with cryptography validated under FIPS 140, the US government standard for cryptographic modules, distributed through a support agreement).

The rule to remember: **Zarf installs software, and the UDS Operator wires it together.** Zarf gets Keycloak running; the operator creates the Keycloak client your application needs. Zarf gets Istio running; the operator writes the routing that exposes your application through it. The two fail independently, so you debug them separately. The figure follows one application through both halves.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/uds-light.svg" alt="How UDS delivers an application, in three lanes. On your workstation, uds create turns uds-bundle.yaml into one bundle that holds Zarf packages pinned by digest. uds deploy reads the bundle and uds-config.yaml and has Zarf install the packages one at a time in list order: Zarf init with its in-cluster registry, then UDS Core with Istio, Keycloak and Pepr, then your application package, which carries a Package resource. In the cluster, the UDS Operator, part of UDS Core, reconciles that Package resource and writes the wiring: Istio routing and NetworkPolicy, a Keycloak client, and Prometheus monitors. Zarf installing and the operator wiring fail independently, so you debug them separately." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/uds-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Zarf only installs packages, one at a time in the bundle's list order. The routes, login client, and monitors come later, when the UDS Operator reads your app's Package resource.</figcaption>
</figure>

### Two Bundle Formats

UDS CLI 0.43.0 carries two command trees in one binary. **Legacy mode** is the default: it reads `uds-bundle.yaml` and uses top-level commands (`uds create`, `uds deploy`, `uds inspect`, `uds publish`, `uds pull`, `uds remove`). **Next mode** is an alpha preview behind the `NextMode` feature flag: it reads `bundle.uds.hcl` and `config.uds.hcl`, written in HCL (HashiCorp Configuration Language), and moves the commands under `uds bundle`. The project plans to make Next the default in its beta and remove Legacy after a migration window. This manual teaches Legacy, which is what production bundles and the UDS Core documentation use today, and summarizes Next in [Next Mode in Brief](#next-mode-in-brief). A common early mistake is running a command from one tree against a file from the other: `uds create` looks for `uds-bundle.yaml`, and the `uds bundle` commands that read `bundle.uds.hcl` exist only when the `NextMode` flag is on.

## Deploy UDS

With the pieces named, you can install them. UDS installs software through bundles of Zarf packages, so the deploy path is always the same three steps: install the `uds` CLI on your workstation, deploy UDS Core, then deploy your application bundles on top. Kubernetes is the only target.

There is no `helm install` for UDS Core and no plain-manifest install. Helm charts are inside the Zarf packages, and Zarf installs them as Helm releases during `uds deploy`; you configure them through bundle overrides, covered in [Write a Bundle](#write-a-bundle), not with `helm upgrade`. Docker Compose does not apply: UDS Core is a set of Kubernetes controllers, admission webhooks, and workloads that only run inside a cluster. Defense Unicorns publishes an experimental converter, compose-bridge-uds, that turns a Compose application into a Helm chart for a UDS package; its README states that it is not a supported product pathway, so do not plan a delivery around it.

### Install the UDS CLI

The project's recommended install is its Homebrew tap. Trust the formula first:

```console
$ brew trust --formula defenseunicorns/tap/uds
```

Add the tap:

```console
$ brew tap defenseunicorns/tap
```

Install the CLI:

```console
$ brew install uds
```

To pin a version, or on a machine without Homebrew, download the binary and checksum file from the [v0.43.0 release](https://github.com/defenseunicorns/uds-cli/releases/tag/v0.43.0). Binaries are named `uds-cli_v0.43.0_<OS>_<arch>` (for example `uds-cli_v0.43.0_Linux_amd64`), and `.deb` and `.rpm` packages sit beside them. Check the binary against `checksums.txt`; the line for your file must end in `OK`:

```console
$ sha256sum --ignore-missing -c checksums.txt
```

Install it onto your `PATH`:

```console
$ sudo install -m 0755 uds-cli_v0.43.0_Linux_amd64 /usr/local/bin/uds
```

Confirm the version. It prints `v0.43.0`:

```console
$ uds version
```

### Set Up Your Shell

Three small changes save typing for the rest of this manual. Tab completion lists subcommands and flags, so you do not have to remember them. Load completion for zsh in the current session:

```console
$ source <(uds completion zsh)
```

Install it for every new zsh session by writing the script into the first directory on your `fpath`, then open a new shell. `uds completion bash` and `uds completion fish` produce the same script for those shells:

```console
$ uds completion zsh > "${fpath[1]}/_uds"
```

The CLI carries its own `kubectl`, built into the binary, as `uds zarf tools kubectl`. Give it a short alias so a machine without a separate `kubectl` install works the same way:

```console
$ alias k='uds zarf tools kubectl'
```

This manual spells the full command out so you can copy it anywhere. Every command lists its own flags with `--help`. Read the deploy options:

```console
$ uds deploy --help
```

### Deploy UDS Core on a Lab Cluster

UDS Core publishes ready-made lab bundles to GitHub's container registry. Each one starts with a `uds-k3d` package that creates a local k3d cluster named `uds` with MetalLB (a load balancer for clusters without a cloud provider), a local storage provisioner, MinIO (an S3-compatible object store), and an NGINX front end. It then deploys Zarf's init package (which sets up Zarf's in-cluster registry) and UDS Core on top. The lab needs Docker, k3d (a tool that runs the k3s Kubernetes distribution inside Docker containers), and a machine that can give containers 4 CPU cores, 10 GiB of RAM, and 40 GiB of disk. Keep this cluster running through the application, `Package`, SSO and policy exercises that follow; [Delete the Lab Cluster](#delete-the-lab-cluster) removes it when you finish. Two sizes exist:

| Bundle | What it deploys | Use it for |
|---|---|---|
| `k3d-core-slim-dev` | The `core-base` layer (Istio, UDS Operator, Policy Engine) and the identity layer (Keycloak, Authservice) | Packaging and testing your own applications on a laptop |
| `k3d-core-demo` | The full `core` package: everything in the slim bundle plus logging, monitoring, runtime security, backup, the UDS Portal, Metrics Server, and Envoy Gateway | Seeing the whole platform, including Grafana |

Both are for local development and evaluation only, and both use the `upstream` flavor. Each also has a `-next` variant built in the Next format.

The bundle creates a cluster and points your kubeconfig at it. Confirm your current context first, so a typo cannot aim the deploy at a real cluster:

```console
$ uds zarf tools kubectl config current-context
```

Deploy the slim bundle, pinned to the UDS Core release. The short name resolves to `oci://ghcr.io/defenseunicorns/packages/uds/bundles/k3d-core-slim-dev:1.19.0`:

```console
$ uds deploy k3d-core-slim-dev:1.19.0 --confirm
```

Substitute `k3d-core-demo:1.19.0` for the full platform. The first run pulls several gigabytes of images and takes 10 to 15 minutes for the demo bundle.

Check the platform in three steps, because no single command proves it is healthy. First, wait until every running pod passes its readiness check. A pod can be `Running` and still not ready to serve:

```console
$ uds zarf tools kubectl wait --for=condition=Ready pod --all -A --field-selector=status.phase=Running --timeout=5m
```

Second, wait until every platform `Package` resource reaches the `Ready` phase:

```console
$ uds zarf tools kubectl wait --for=jsonpath='{.status.phase}'=Ready packages --all -A --timeout=10m
```

Read each `Package` with its observed generation. Every row should read `Ready`, with `OBSERVED` equal to `GENERATION`, which means the operator has processed the latest version of the resource:

```console
$ uds zarf tools kubectl get packages -A -o custom-columns=NAMESPACE:.metadata.namespace,NAME:.metadata.name,PHASE:.status.phase,GENERATION:.metadata.generation,OBSERVED:.status.observedGeneration
```

Third, send a real request through the platform. The lab uses the domain `uds.dev`, a public DNS name whose records resolve to `127.0.0.1`, so `https://keycloak.admin.uds.dev` reaches the cluster's admin gateway with no DNS changes. Open it in a browser and confirm the Keycloak page loads. The demo bundle also serves `https://grafana.admin.uds.dev`.

For a quick look at conspicuous pod states, such as `Pending` or `CrashLoopBackOff`, list every pod that is not `Running` or `Completed`. Empty output from this alone proves little: it also appears when expected workloads were never created, and it hides `Running` pods that are not ready:

```console
$ uds zarf tools kubectl get pods -A --no-headers | grep -Ev '(Running|Completed)'
```

### Deploy an Application Bundle

With Core running, deploy something onto it. Create a directory with this `uds-bundle.yaml`. It reuses a small public Zarf package of the podinfo demo application, and it changes the chart in two ways: a static override (`values`) baked in at create time, and a variable (`variables`) the deployer can set:

```yaml
# uds-bundle.yaml
kind: UDSBundle
metadata:
  name: podinfo-app
  description: podinfo deployed on top of UDS Core
  version: 0.1.0

packages:
  - name: podinfo
    repository: ghcr.io/defenseunicorns/uds-cli/podinfo
    ref: 0.0.2
    overrides:
      podinfo:            # Zarf component name
        podinfo:          # Helm chart name inside that component
          values:
            - path: replicaCount
              value: 2
          variables:
            - name: UI_MESSAGE
              path: ui.message
              description: Banner text on the podinfo page
              default: "hello from a UDS bundle"
```

The cluster already has Zarf's init package from the Core bundle, so this bundle does not repeat it. Put the deployer's values in a `uds-config.yaml` beside it. Variable names in this file are case-insensitive and are grouped by package name:

```yaml
# uds-config.yaml
variables:
  podinfo:
    ui_message: "configured in uds-config.yaml"
```

Build the bundle. UDS CLI pulls the package, pins it by digest, and writes `uds-bundle-podinfo-app-<arch>-0.1.0.tar.zst`:

```console
$ uds create . --confirm
```

List what the deployer can configure, before anything touches a cluster:

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --list-variables
```

Deploy it. Without `--confirm`, UDS prints a summary of every package, override, and variable and asks before it changes the cluster:

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst
```

Confirm the two replicas are running:

```console
$ uds zarf tools kubectl get pods -n podinfo
```

The application now runs, but nothing exposes it: UDS Core denies traffic by default. To expose it now, go to [Expose `podinfo` and Allow Its Traffic](#expose-podinfo-and-allow-its-traffic), which adds the `Package` resource that publishes it at `https://podinfo.uds.dev`; [Write a Bundle](#write-a-bundle), next, is the reference for the bundle file itself.

These steps are a lab starting point. For production:

- Deploy onto a cluster you provision separately, with no `uds-k3d` package.
- Use the `core` package from `ghcr.io/defenseunicorns/packages/uds/core`, pinned as `1.19.0-upstream`, with keyless signature verification ([Package Signatures](#package-signatures) shows the entry).
- Supply real TLS certificates and object storage through `uds-config.yaml`. See [the TLS Certificates manual](/docs/tls_certificates/) and [the Object Storage manual](/docs/object_storage/).
- Keep credentials out of the bundle, as [the Secrets manual](/docs/secrets/) describes.
- Restrict the admin gateway, as [Secure the Platform](#secure-the-platform) explains.

:::note
The official production guide for UDS Core 1.19.0 pulls the same package from the UDS Registry at `registry.defenseunicorns.com/public/core`. That registry needs a free account and a read token, and it refuses anonymous pulls. The `ghcr.io` path above still served `1.19.0-upstream` without a sign-in when this was checked on 2026-12-18. If you follow the official guide, sign in first:
:::

```console
$ printf '%s' "$UDS_REGISTRY_TOKEN" | uds zarf tools registry login registry.defenseunicorns.com --username <username> --password-stdin
```

## Write a Bundle

The podinfo bundle showed the shape; this section is the reference you write from. A bundle is entirely declarative: `uds deploy` never stops to ask about optional Zarf components, so everything the deploy needs is in the file or in deploy-time configuration.

### Packages and Their Order

Each entry under `packages` names one Zarf package and deploys in list order, top to bottom. An entry points at a registry with `repository` and `ref`, or at a local build with `path` and `ref`. The settings you use most:

| Key | What it does |
|---|---|
| `name` | The package name; deploy-time variables are grouped under it |
| `repository` and `ref` | An OCI repository and tag, for example `ghcr.io/zarf-dev/packages/init` and `v1.1.0` |
| `path` | A directory holding a locally built Zarf package, instead of `repository` |
| `optionalComponents` | Optional Zarf components to include; without this list they are skipped |
| `publicKey` or `keylessVerification` | How to verify the package's signature, covered in [Sign and Verify](#sign-and-verify) |
| `timeout` | How long to wait for the package to deploy, for example `10m` |
| `exports` and `imports` | Pass a Zarf variable set in one package to a later one |
| `overrides` | Helm values and variables for charts inside the package |

A typical platform bundle lists Zarf init, then UDS Core, then application packages. The UDS Core documentation recommends small, focused bundles (one for the platform layers, one per group of related applications) over one bundle for a whole environment, so a change to one application does not redeploy the platform.

When you run `uds create`, every `ref` is resolved and recorded as `<tag>@sha256:<digest>` in the built bundle. Running `uds inspect` on the artifact shows those digests. If someone later moves a tag to different content, the bundle you carry does not change.

### Overrides and Variables

An override reaches into a package by two names: the Zarf component that holds the chart, then the chart itself. Under the chart you can set:

- `values`: static Helm values, fixed when you create the bundle. Each has a dot-notation `path` into the chart's `values.yaml` and a `value`.
- `valuesFiles`: whole YAML files of values, for bulk changes. Later files win over earlier ones, and `values` win over all files.
- `variables`: a named setting with a `path`, an optional `default`, `sensitive: true` to mask the value in output, and `type: file` to load a file's contents instead of a literal.
- `namespace`: move the chart to another namespace, which lets one Zarf package deploy twice under two bundle names.

The deployer sets variables three ways. In increasing precedence: `uds-config.yaml` (a `shared` block applies to every package, a `variables` block to one), environment variables named `UDS_<VARIABLE>`, and `--set` on the command line. The full order, lowest first, is: the Zarf package default, a value imported from another package's export, `shared` in `uds-config.yaml`, `variables` in `uds-config.yaml`, the `UDS_` environment variable, then `--set`.

Set one variable from the environment:

```console
$ UDS_UI_MESSAGE="set from the environment" uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm
```

Scope a `--set` to one package by prefixing the package name:

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --set podinfo.UI_MESSAGE="set on the command line" --confirm
```

`uds-config.yaml` is read from the current directory, or from the path in the `UDS_CONFIG` environment variable. A relative file path inside it resolves from the config file's directory.

### Zarf Variables Versus Package Values

Overrides are not the only way configuration enters a package. Zarf packages can also declare their own variables, templated into manifests as `###ZARF_VAR_<NAME>###`, and `--set` and `uds-config.yaml` feed those too. Zarf v1.0.0 made the `v1beta1` package schema the default, and that schema takes structured **package values** instead of template variables. UDS CLI follows Zarf: for any package built on `v1beta1`, it drops Zarf variables before calling Zarf's deploy, in both Legacy and Next mode, and it does so without a warning.

The practical rule: bundle `overrides` (which render Helm values) work for every package, and Zarf variables only reach `v1alpha1` packages. When a value "stopped working" after a package was rebuilt, check the package's schema first:

```console
$ uds zarf package inspect definition oci://registry.example.test/apps/my-app:1.2.0
```

If the first line of the definition reads `apiVersion: zarf.dev/v1beta1`, move the setting into a bundle override or the package's values. [The Zarf manual](/docs/zarf/) covers package values.

### Publish, List, and Remove Bundles

A bundle tarball works for one transfer. To share a bundle between teams or sites, publish it to an OCI registry, and deployers pull or deploy it by reference. If the registry needs credentials, log in first, as [Pulling or Publishing Fails With an Authentication Error](#pulling-or-publishing-fails-with-an-authentication-error) shows.

Publish the tarball to a registry path. UDS adds the bundle name and version, so this bundle lands at `registry.example.test/bundles/podinfo-app:0.1.0`:

```console
$ uds publish uds-bundle-podinfo-app-amd64-0.1.0.tar.zst oci://registry.example.test/bundles
```

`uds create . -o oci://registry.example.test/bundles` builds and publishes in one step. Set the version at create time with `-v` (`--version`); the `--version` flag on `uds publish` is deprecated.

List the bundles deployed in the current cluster. This command is alpha. When a deployed package cannot be read or has incomplete bundle annotations, it reports an error rather than an incomplete list:

```console
$ uds list
```

Removing a bundle uninstalls every package it deployed and deletes the workloads in them. Back up any data you need first. Name the bundle by tarball or OCI reference:

```console
$ uds remove uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm
```

Add `--packages <name>` to remove only some packages from the bundle. Removal always needs `--confirm`.

This removes only the podinfo package and leaves the rest of the bundle in place. It uninstalls that package's workloads, so back up its data first:

```console
$ uds remove uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --packages podinfo --confirm
```

Build and publish in one step when the bundle goes straight to a registry:

```console
$ uds create . -o oci://registry.example.test/bundles --confirm
```

Deploy a published bundle by its reference. UDS pulls each package from the registry as it deploys it:

```console
$ uds deploy oci://registry.example.test/bundles/podinfo-app:0.1.0 --confirm
```

### Inspect a Bundle Before You Carry It

A bundle is easiest to fix before it leaves the connected network. `uds inspect` reads a bundle tarball, an OCI reference, or the `uds-bundle.yaml` file itself, and it never touches a cluster. With no flags it verifies the package signatures and prints the bundle definition, with every `ref` pinned to its digest:

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst
```

List every container image the bundle will carry, straight from the definition file, before you build anything. Use the list to confirm the images an accreditor or a registry mirror expects:

```console
$ uds inspect uds-bundle.yaml --list-images
```

Read the variables of a published bundle without downloading the whole artifact:

```console
$ uds inspect oci://registry.example.test/bundles/podinfo-app:0.1.0 --list-variables
```

A software bill of materials (SBOM) lists every package inside every image, which security reviewers ask for. Write the SBOMs from every Zarf package in the bundle into one tarball in the current directory:

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --sbom
```

Add `--extract` to get a folder of the SBOM files instead of a tarball. `--extract` only works together with `--sbom`:

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --sbom --extract
```

### Choose What a Deploy Does

`uds deploy` installs every package in list order unless you narrow it. These flags change that, and you use them most during upgrades and recovery.

Deploy only some packages by name. List them comma separated in one `--packages` flag; UDS reads only the first `--packages` value, so a second flag is ignored:

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --packages init,core --confirm
```

After a failed deploy, skip the packages that already deployed and continue from the one that failed:

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --resume --confirm
```

Raise the retry count for every package on a slow or unreliable cluster. The default is 3:

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --retries 5 --confirm
```

When someone changed a deployed resource by hand, Helm's server-side apply can refuse to take the field back. `--force-conflicts` makes Helm take ownership of the conflicting fields, which overwrites the hand edits:

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --force-conflicts --confirm
```

Point the deploy at one site's configuration with `UDS_CONFIG`, so one bundle serves several sites, each with its own `uds-config.yaml`:

```console
$ UDS_CONFIG=./site-a/uds-config.yaml uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --confirm
```

### Set CLI Options Once

Some flags belong to every `uds` command: `-l` (`--log-level`, one of `warn`, `info`, `debug`, `trace`), `-a` (`--architecture`), `--no-log-file`, `--no-progress`, `--no-color`, `--uds-cache` (default `~/.uds-cache`), `--tmpdir`, `--oci-concurrency` (default 3), `--insecure`, and `--skip-signature-validation`. Set them on the command line, or once in an `options` block of `uds-config.yaml`, where the key uses underscores. A flag you type wins over the file. Without `UDS_CONFIG`, UDS CLI looks for `uds-config.yaml` in the current directory and then in `~/.uds`:

```yaml
# uds-config.yaml
options:
  log_level: debug
  architecture: amd64
  oci_concurrency: 6
  no_progress: true
variables:
  podinfo:
    ui_message: "configured in uds-config.yaml"
```

The same options also read from `UDS_`-prefixed environment variables, such as `UDS_LOG_LEVEL`. Turn on debug logging for one deploy when the default output does not say why a package failed:

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm --log-level debug
```

In a CI job, spinners and color codes clutter the log. Turn both off:

```console
$ uds deploy uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --confirm --no-progress --no-color
```

On a shared build host, keep the cache, the scratch files, and the output inside the job's workspace, and skip the log file. The cache keeps bundle layers by digest between runs, so a persistent cache directory speeds up the next build. `uds logs` reads its log from the cache directory, so it has nothing to show after a run with `--no-log-file`:

```console
$ uds create . --confirm --output ./build --uds-cache ./cache --tmpdir ./tmp --no-log-file
```

Raise the number of layers fetched at once on a fast link:

```console
$ uds pull oci://registry.example.test/bundles/platform:0.2.0 -o ./transfer --oci-concurrency 6
```

### Iterate With Dev Deploy

Building a tarball and deploying it is slow when you change a package many times an hour. `uds dev deploy` (beta) shortens the loop for a lab cluster. Given a bundle directory, it builds any local Zarf package that has no tarball yet, builds the bundle, and deploys it without a prompt. It skips Zarf init packages and deploys in connected mode, so images come straight from their source registries instead of the in-cluster registry. Never point it at production. From the bundle directory:

```console
$ uds dev deploy .
```

Rebuild the local Zarf packages even when their tarballs already exist, after you change a `zarf.yaml`:

```console
$ uds dev deploy . --force-create
```

Try another version of one package without editing `uds-bundle.yaml`. The key is the package name in the bundle:

```console
$ uds dev deploy . --ref podinfo=<tag>
```

Choose the flavor of the local Zarf packages being built, for example `upstream`. `--flavor` and `--force-create` only work with a local bundle directory, not an OCI reference:

```console
$ uds dev deploy . --flavor upstream
```

## Plug an Application Into UDS Core

A bundle gets an application running; the `Package` resource makes it part of the platform. Each application namespace gets one `Package`, and UDS Core allows only one per namespace. It is usually shipped as a manifest or chart template inside the application's Zarf package. When it appears, the UDS Operator reconciles it and generates the plumbing: Istio `VirtualService` and `AuthorizationPolicy` objects for exposed services, Kubernetes `NetworkPolicy` objects for declared traffic, Keycloak clients (with their credentials in a Secret in your namespace), an Authservice configuration when you ask for one, and Prometheus `ServiceMonitor`, `PodMonitor`, and blackbox `Probe` resources. Application teams do not write Istio or Keycloak configuration by hand on a UDS cluster.

### Expose `podinfo` and Allow Its Traffic

This `Package` exposes podinfo through the tenant gateway, lets it call the Kubernetes API, and asks for its metrics to be scraped:

```yaml
# podinfo-package.yaml
apiVersion: uds.dev/v1alpha1
kind: Package
metadata:
  name: podinfo
  namespace: podinfo
spec:
  network:
    serviceMesh:
      mode: ambient                  # node-level mesh; "sidecar" is the alternative
    expose:
      - service: podinfo
        selector:
          app.kubernetes.io/name: podinfo
        gateway: tenant              # end-user gateway, serves *.<domain>
        host: podinfo                # becomes podinfo.uds.dev in the lab
        port: 9898
    allow:
      - direction: Egress
        selector:
          app.kubernetes.io/name: podinfo
        remoteGenerated: KubeAPI     # a generated remote: the API server
        description: "Kubernetes API"
  monitor:
    - selector:
        app.kubernetes.io/name: podinfo
      targetPort: 9898
      portName: http
      description: "podinfo metrics"
      kind: PodMonitor
```

Apply it for the lab. In a real delivery, put it in the application's Zarf package instead:

```console
$ uds zarf tools kubectl apply -f podinfo-package.yaml
```

Check its status. The printer columns show the phase, the SSO clients, the endpoints, and the monitors the operator created:

```console
$ uds zarf tools kubectl get package podinfo -n podinfo
```

When the status reads `Ready`, `https://podinfo.uds.dev` serves the page with the banner text you set at deploy. The monitor entry only produces scrapes when the monitoring layer is present, as in the demo bundle.

### UDS Core Package Network Policy

Every namespace that has a `Package` gets a default-deny network policy, and Istio denies ingress unless something allows it. Traffic flows only where a `Package` declares it, which keeps every application's external dependencies written down in one reviewable place.

- **`expose`** publishes a Service through a gateway. The `tenant` gateway serves end users on `*.<domain>`. The `admin` gateway serves platform interfaces such as Grafana and the Keycloak admin console on `*.admin.<domain>` and belongs on a restricted network. An optional `passthrough` gateway hands TLS to the application. The `selector` must match the pod labels and `port` the Service port; set `targetPort` when the container port differs.
- **`allow`** opens one flow. Set `direction` (`Ingress` or `Egress`) and `selector`, then one remote: `remoteNamespace` and `remoteSelector` for another workload, `remoteGenerated` for a generated target (`KubeAPI`, `KubeNodes`, `IntraNamespace`, `CloudMetadata`, `Anywhere`), `remoteCidr` for an address range, or `remoteHost` for an external host name. With `remoteHost`, `remoteProtocol` defaults to `TLS`; set `port` or `ports` as needed.
- **`serviceMesh.mode`** is `ambient` (a node-level proxy, with waypoint proxies added for layer 7 features) or `sidecar`. When an ambient workload requests Authservice, the operator provisions the waypoint for it.

To let podinfo call an external API at `api.example.com` over HTTPS, add an egress entry:

```yaml
    allow:
      - direction: Egress
        selector:
          app.kubernetes.io/name: podinfo
        remoteHost: api.example.com
        port: 443
        description: "Partner API"
```

[The Istio manual](/docs/istio/) explains the mesh underneath, and [the Networking manual](/docs/networking/) the address and port basics.

### Single Sign-On

Keycloak is the platform's identity provider and can federate to an external one. An `sso` entry makes the operator register a client with the right redirect URIs. You then choose one of two patterns:

- **Native SSO**: the application speaks OIDC (OpenID Connect, a login protocol built on OAuth 2.0) or SAML (Security Assertion Markup Language, an older XML-based login protocol) itself, using the client secret the operator writes into a Secret in its namespace. Choose it when the application has both public and protected routes or manages its own sessions.
- **Authservice**: set `enableAuthserviceSelector` to the pods' labels, and the browser login flow is enforced at the mesh before a request reaches the application, which receives the ID token (a signed token that names the logged-in user). Choose it for applications without trustworthy OIDC support of their own.

```yaml
  sso:
    - name: Podinfo SSO
      clientId: uds-core-podinfo
      redirectUris:
        - "https://podinfo.uds.dev/login"
      enableAuthserviceSelector:
        app.kubernetes.io/name: podinfo
      groups:
        anyOf:
          - "/UDS Core/Admin"
```

`groups.anyOf` is a coarse gate applied during browser login. It does not restrict machine clients using client credentials, so authorize those separately. UDS Core creates two groups, `/UDS Core/Admin` and `/UDS Core/Auditor` (read-only access to Grafana and logs). [The Keycloak manual](/docs/keycloak/) covers realms and clients in depth.

Keycloak's realm, theme, plugins, and certificate truststore come from **UDS Identity Config**, a separate project that builds the Keycloak configuration image UDS Core's identity layer consumes. Its README states that it is not designed or supported for use outside UDS. When the default realm does not fit, customize it through its documented options; do not reuse it with a standalone Keycloak.

### Automatic Behavior From UDS Core Layers

When the corresponding layers are installed, as in the full `k3d-core-demo` bundle or the `core` package, some platform behavior needs no `Package` entry. The slim lab bundle installs only the base and identity layers, so none of the following exists there; deploy the demo bundle, as [Deploy UDS Core on a Lab Cluster](#deploy-uds-core-on-a-lab-cluster) shows, to see it.

- **Logging layer:** Vector collects every container's standard output and error and ships it to Loki, so logs are searchable in Grafana from the first deploy.
- **Monitoring layer:** Prometheus scrapes the platform components; your application adds a `monitor` entry and can ship alert rules as `PrometheusRule` resources.
- **Runtime security layer:** Falco watches system calls on every node and sends its events to the logging stack.
- **Backup layer:** Velero takes a daily backup, as [Back Up and Restore](#back-up-and-restore) describes.
 [The Observability manual](/docs/observability/) and [the Falco manual](/docs/falco/) go deeper on each.

## Automate Package Work With UDS Tasks

Packaging an application for UDS repeats the same steps: build the Zarf package, deploy it to a lab cluster, test, publish. UDS repositories script these steps in a `tasks.yaml` file run by `uds run`, which is **Maru**, the task runner from the `defenseunicorns/maru-runner` project, built into the UDS CLI (UDS CLI 0.43.0 embeds Maru 0.7.0). Maru is maintained and also ships as a standalone `maru` binary on its releases page and in the Defense Unicorns Homebrew tap, for repositories that want tasks without the UDS CLI. Its syntax follows Zarf's `actions`: a task is a named list of actions, and each action is a shell `cmd` or another `task`.

This `tasks.yaml` builds the Zarf package in the current directory and deploys it:

```yaml
# tasks.yaml
variables:
  - name: PACKAGE_NAME
    default: my-app
  - name: PACKAGE_VERSION
    default: 0.1.0

tasks:
  - name: build
    description: Build the Zarf package in this directory
    actions:
      - cmd: ./uds zarf package create . --confirm -a ${UDS_ARCH}

  - name: deploy
    description: Deploy the package this file names to the current cluster
    actions:
      - cmd: test -f zarf-package-${PACKAGE_NAME}-${UDS_ARCH}-${PACKAGE_VERSION}.tar.zst || { echo "package archive not found" >&2; exit 1; }
      - cmd: ./uds zarf package deploy zarf-package-${PACKAGE_NAME}-${UDS_ARCH}-${PACKAGE_VERSION}.tar.zst --confirm

  - name: default
    description: Build, then deploy
    actions:
      - task: build
      - task: deploy
```

Set `PACKAGE_NAME` and `PACKAGE_VERSION` to the `metadata.name` and `metadata.version` in your `zarf.yaml`, so `deploy` picks the exact archive `build` wrote. A wildcard such as `zarf-package-*.tar.zst` matches every archive left from earlier builds, and Zarf accepts only one package source, so the deploy fails or picks the wrong one. Inside a task, call `./uds` and `./zarf` rather than bare `uds` and `zarf`: the runner resolves them to the running UDS binary and its embedded Zarf, so tasks work even when neither is on `PATH`. `UDS_ARCH` is set to your machine's architecture. List the tasks in the file:

```console
$ uds run --list
```

Run one task. A task named `default` also runs when you give no name:

```console
$ uds run build
```

Task variables declared under a top-level `variables` key take defaults and can be overridden with `UDS_`-prefixed environment variables (`UDS_VERSION=0.2.0 uds run build`). An `includes` block pulls tasks from other files or URLs, and `uds run --list-all` shows them; many UDS repositories include shared tasks from the `uds-common` repository. Pin remote includes to a tag rather than a branch, and vendor them for disconnected builds.

List the tasks in this file and in every included file. Included tasks appear as `<include>:<task>`:

```console
$ uds run --list-all
```

Print the task list as a Markdown table, ready to paste into a README:

```console
$ uds run --list=md
```

Run a task straight from an included file by its prefixed name:

```console
$ uds run <include>:<task>
```

Run a task from a file other than `tasks.yaml` in the current directory:

```console
$ uds run --file tasks/release.yaml publish
```

Set a task variable on the command line. `--set` wins over the `UDS_` environment variable and the default in the file:

```console
$ uds run build --set PACKAGE_VERSION=0.2.0
```

Check what a task would do without running it. The runner prints the commands instead of executing them:

```console
$ uds run deploy --dry-run
```

A task can also declare `inputs`, named parameters that a calling task passes with `with`. To call such a task directly, pass the input with `--with`, which Maru marks experimental:

```console
$ uds run <task> --with <input>=<value>
```

Package maintainers add **UDS Package Kit** (`uds-pk`, from `defenseunicorns/uds-pk`; version 0.3.2 was released 2026-12-10), a separate CLI for the release side of package work:

- `uds-pk release check`, `update-yaml`, and `github` or `gitlab` automate version bumps, tags, and releases from a `releaser.yaml` file.
- `uds-pk scan` and `compare-scans` scan a package's images with the Grype vulnerability scanner and compare the results with the last release.
- `uds-pk stig` produces STIG (Security Technical Implementation Guide) checklists, which [the STIGs manual](/docs/stigs/) explains.

The UDS Core documentation's "Create a UDS Package" guide starts from the `uds-packages/template` repository, which wires these tools together.

## Use the Embedded Zarf Tools

On a UDS cluster you need more than bundle commands: you check which Zarf packages are installed, read Helm releases, look inside the in-cluster registry, and wait for resources. The `uds` binary contains the whole Zarf v1.1.0 command line under `uds zarf` (short form `uds z`), and Zarf in turn carries `kubectl`, Helm, `yq`, a registry client built on crane, the Syft SBOM scanner, and the k9s terminal dashboard under `uds zarf tools`. Everything in this section works on a disconnected workstation with only the `uds` binary. [The Zarf manual](/docs/zarf/) teaches Zarf itself; this section covers the commands an operator reaches for on a UDS cluster.

Print the version of the embedded Zarf:

```console
$ uds zarf version
```

### Read Deployed Zarf Packages

A bundle deploys as a set of Zarf packages, and Zarf records each one in the cluster. `uds list` groups them by bundle; this lists every Zarf package, including those deployed outside any bundle:

```console
$ uds zarf package list
```

List the images inside a package, from a tarball, an OCI reference, or the name of a deployed package:

```console
$ uds zarf package inspect images oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2
```

Write a package's SBOMs into a directory:

```console
$ uds zarf package inspect sbom oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2 --output ./sbom
```

Render the manifests and charts a package would install, to review them before a deploy:

```console
$ uds zarf package inspect manifests oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2
```

Removing a Zarf package directly uninstalls its components in reverse order and deletes their workloads, outside any bundle bookkeeping. Prefer `uds remove` for bundle packages, and back up data first:

```console
$ uds zarf package remove podinfo --confirm
```

### Look Inside the In-Cluster Registry

On a disconnected cluster, Zarf's init package runs a registry in the `zarf` namespace, and the Zarf Agent, a mutating webhook, rewrites every pod's image to point at it. Check that the registry is running:

```console
$ uds zarf tools kubectl get pods -n zarf
```

Read the images a pod really pulls. After the Agent rewrites them they start with the in-cluster registry address, `127.0.0.1:31999` by default:

```console
$ uds zarf tools kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.containers[*].image}'
```

When a pod shows `ImagePullBackOff` with the original image name, the Agent skipped it. Read the namespace labels and look for `zarf.dev/agent=ignore`, which turns the rewrite off:

```console
$ uds zarf tools kubectl get namespace <namespace> --show-labels
```

List the repositories in the in-cluster registry. With no address, Zarf reads the registry location from the cluster and opens a tunnel to it:

```console
$ uds zarf tools registry catalog
```

Read the digest of an image in the in-cluster registry, to confirm it matches the digest the bundle pinned:

```console
$ uds zarf tools registry digest 127.0.0.1:31999/stefanprodan/podinfo:6.6.2
```

List the tags of a repository on an outside registry:

```console
$ uds zarf tools registry ls registry.example.test/stefanprodan/podinfo
```

Print the credentials Zarf created for its registry. The output contains passwords, so do not run it where the screen is recorded or shared:

```console
$ uds zarf tools get-creds registry
```

### Read Helm Releases

Zarf installs each chart as a Helm release, so Helm shows what was rendered and with which values. Use these to read, not to change: a `helm upgrade` by hand is undone by the next bundle deploy. List every release:

```console
$ uds zarf tools helm list -A
```

Show the values a release was installed with, which is where bundle overrides end up:

```console
$ uds zarf tools helm get values <release> -n <namespace>
```

Show a release's revision history, to see when each deploy changed it:

```console
$ uds zarf tools helm history <release> -n <namespace>
```

### Wait, Watch, and Query

`wait-for` blocks until a resource is reconciled, which is what scripts and tasks need between steps. Wait for the podinfo Deployment:

```console
$ uds zarf tools wait-for resource deployment podinfo -n podinfo
```

Wait for a condition written as a JSONPath expression, here a `Package` reaching `Ready`, with a longer timeout than the 5 minute default:

```console
$ uds zarf tools wait-for resource package podinfo '{.status.phase}'=Ready -n podinfo --timeout 10m
```

Open k9s, a terminal dashboard of the cluster, for watching a deploy come up:

```console
$ uds zarf tools monitor
```

Open it across all namespaces in read-only mode, so a stray keystroke cannot delete a pod:

```console
$ uds zarf tools monitor -A --readonly
```

`yq` reads YAML and JSON. List the package names in a bundle definition:

```console
$ uds zarf tools yq '.packages[].name' uds-bundle.yaml
```

Scan an image from its registry and print the packages it contains, without a container runtime:

```console
$ uds zarf tools sbom scan registry:ghcr.io/stefanprodan/podinfo:6.6.2
```

Clearing Zarf's cache deletes the cached images and Git repositories in Zarf's cache directory (`~/.zarf-cache` by default), so the next package build downloads them again. Run it when the cache disk fills:

```console
$ uds zarf tools clear-cache
```

## Admission Policy and Exemptions

The UDS Policy Engine sits in front of every workload the cluster admits. It is a Pepr module: a mutating webhook that fills in safe defaults, followed by a validating webhook that rejects what it cannot fix. [The Pepr manual](/docs/pepr/) explains the framework; this section covers what the engine enforces and how to grant an exception.

### Admission Policy Mutations and Rejections

Mutations run first. When a pod leaves the setting unset, the engine sets `allowPrivilegeEscalation: false`, sets `runAsNonRoot: true` with `runAsUser`, `runAsGroup`, and `fsGroup` defaulting to `1000` (override these with the `uds/user`, `uds/group`, and `uds/fsgroup` pod labels), and sets `capabilities.drop: ["ALL"]` on every container. This is why a pod with no security context deploys without errors but runs as user ID (UID) 1000.

Validations then deny what remains. The names below are the exemption names you type:

| Policy | Blocks |
|---|---|
| `DisallowPrivileged` | Privileged containers and privilege escalation |
| `RequireNonRootUser` | Containers running as root |
| `DropAllCapabilities`, `RestrictCapabilities` | Kept or added Linux capabilities |
| `DisallowHostNamespaces` | `hostPID`, `hostIPC`, `hostNetwork` |
| `RestrictHostPathWrite`, `RestrictVolumeTypes` | Writable `hostPath` volumes and non-core volume types |
| `RestrictHostPorts` | `hostPort` use |
| `DisallowNodePortServices`, `RestrictExternalNames` | NodePort and ExternalName Services |
| `RestrictSeccomp`, `RestrictProcMount`, `DisallowSELinuxOptions`, `RestrictSELinuxType` | Weakened kernel isolation |
| `RestrictIstioUser`, `RestrictIstioSidecarOverrides`, `RestrictIstioTrafficOverrides`, `RestrictIstioAmbientOverrides` | Ways to bypass the mesh |

The baseline follows the Kubernetes Pod Security Standards restricted profile, which [the Kubernetes Security manual](/docs/kubernetes_security/) explains.

### Trip a Policy on Purpose

Save a pod that asks for privileged mode:

```yaml
# privileged-pod.yaml
apiVersion: v1
kind: Pod
metadata:
  name: priv-test
  namespace: podinfo
spec:
  containers:
    - name: shell
      image: ghcr.io/stefanprodan/podinfo:6.6.2
      securityContext:
        privileged: true
```

Apply it. The API server returns an admission webhook denial and creates nothing:

```console
$ uds zarf tools kubectl apply -f privileged-pod.yaml
```

Show the matching deny event from the Policy Engine's logs:

```console
$ uds monitor pepr denied
```

### Grant an Exemption

Fix the workload first; an exemption lowers the cluster's security posture. When a workload needs the access to do its job (a node monitoring agent, for example), write an `Exemption` resource naming only the policies it needs. Exemptions live in the `uds-policy-exemptions` namespace by default, which keeps role-based access control (RBAC, the Kubernetes permissions on who can create them) in one place:

```yaml
# exemption.yaml
apiVersion: uds.dev/v1alpha1
kind: Exemption
metadata:
  name: node-agent
  namespace: uds-policy-exemptions
spec:
  exemptions:
    - policies:
        - DisallowPrivileged
        - RequireNonRootUser
      matcher:
        namespace: node-agent
        name: "^node-agent-.*"        # regular expression on the resource name
        kind: pod                     # pod (default) or service
      title: "Node metrics agent"
      description: "Reads host metrics; requires privileged access"
```

Ship it inside the workload's Zarf package, or apply it directly for a test:

```console
$ uds zarf tools kubectl apply -f exemption.yaml
```

List active exemptions:

```console
$ uds zarf tools kubectl get exemptions -n uds-policy-exemptions
```

When `ClusterConfig` allows exemptions outside that namespace, search every namespace so none is missed in a review:

```console
$ uds zarf tools kubectl get exemptions -A
```

Read one exemption in full, to see exactly which policies it waives and which resources it matches:

```console
$ uds zarf tools kubectl get exemption node-agent -n uds-policy-exemptions -o yaml
```

Each exempted pod carries an annotation of the form `uds-core.pepr.dev/uds-core-policies.<POLICY>: exempted`, which gives an auditor a searchable trail. Exemptions that must exist before the Policy Engine starts, such as those for a storage driver installed before Core, go in through bundle overrides on the Core package or through the separate `core-crds` layer deployed first.

## Inspect What UDS Core Built

The `Package` resource is a request; the operator answers it by creating Kubernetes and Istio objects. When an application misbehaves, read both sides: what the `Package` asked for, and what the operator generated from it. Everything in this section only reads the cluster unless a step says otherwise.

### Read a Package

List every `Package` with its phase. `pkg` is the short name the CRD registers:

```console
$ uds zarf tools kubectl get pkg -A
```

Print what an application asked for, as readable YAML. `jsonpath` prints the spec as JSON, and `yq -P` turns it into YAML. Name the `Package`: without a name, `kubectl` returns a list and the path prints nothing:

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.spec}' | uds zarf tools yq -P
```

Narrow it to the traffic rules when you debug a blocked connection. Read the `allow` list on both sides, the caller's egress and the receiver's ingress, because a flow needs both:

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.spec.network.allow}' | uds zarf tools yq -P
```

Read what the operator reports back: the phase, the conditions, the endpoints, the SSO clients and monitors it created, and how many network and authorization policies it wrote:

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.status}' | uds zarf tools yq -P
```

Read the spec, status, and recent events together:

```console
$ uds zarf tools kubectl describe package podinfo -n podinfo
```

### See the Objects the Operator Generated

The operator turns `expose` into an Istio `VirtualService` and `AuthorizationPolicy`, and `allow` into Kubernetes `NetworkPolicy` objects. List them:

```console
$ uds zarf tools kubectl get virtualservice,authorizationpolicy,networkpolicy -n podinfo
```

Every generated object names the `Package` as its owner. That is why you never edit them: the operator rewrites them on its next pass, and deleting the `Package` deletes them. Show each policy with its owner:

```console
$ uds zarf tools kubectl get networkpolicy -n podinfo -o custom-columns=POLICY:.metadata.name,OWNER_KIND:.metadata.ownerReferences[*].kind,OWNER:.metadata.ownerReferences[*].name
```

Generated network policies also carry the label `uds/package=<name>`. The default-deny policy starts with `deny-podinfo-` and each declared flow with `allow-podinfo-`. Select them by label:

```console
$ uds zarf tools kubectl get networkpolicy -n podinfo -l uds/package=podinfo
```

Istio encrypts traffic between workloads with mutual TLS (mTLS), where both sides prove their identity with certificates. UDS Core sets mesh-wide `STRICT` mode in a `PeerAuthentication` resource, so plain-text connections into the mesh are refused. List the mTLS policies:

```console
$ uds zarf tools kubectl get peerauthentication -A
```

List the Prometheus monitors the operator created from `monitor` entries. The command fails with an unknown resource type when the cluster has no Prometheus monitor CRDs:

```console
$ uds zarf tools kubectl get podmonitor,servicemonitor -n podinfo
```

An `sso` entry produces a Secret named `sso-client-<clientId>` in the application's namespace, holding the client ID, the client secret, and the redirect URIs. Print the non-secret fields without ever showing the client secret on screen:

```console
$ uds zarf tools kubectl get secret sso-client-uds-core-podinfo -n podinfo -o go-template='{{index .data "clientId" | base64decode}} {{index .data "redirectUris" | base64decode}}{{"\n"}}'
```

List the keys the Secret holds, without their values:

```console
$ uds zarf tools kubectl get secret sso-client-uds-core-podinfo -n podinfo -o go-template='{{range $k, $v := .data}}{{$k}}{{"\n"}}{{end}}'
```

### Prove a Connection Works

A rule in a `Package` is a claim; a request is the proof. Test a flow from inside the calling pod, so the request carries that pod's identity and passes through the same policies the application does. This asks a `backend` Service in the `backend` namespace from podinfo, and needs `wget` in the container. A refused or timed-out request means a rule is missing on one side:

```console
$ uds zarf tools kubectl exec -n podinfo deploy/podinfo -- wget -T 3 -qO- http://backend.backend.svc.cluster.local:8080
```

When a pod has several containers, add `-c <container>` to pick the one with a shell and `wget`. Compare the labels a rule selects with the real pod and Service labels:

```console
$ uds zarf tools kubectl get pods,svc -n podinfo --show-labels
```

### Reach an App Through the Gateway

Before DNS exists, you can still send a real HTTPS request through the tenant gateway. Read the gateway's load balancer address into a variable:

```console
$ gateway_ip=$(uds zarf tools kubectl get service tenant-ingressgateway -n istio-tenant-gateway -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
```

`curl --resolve` sends the request to that address while keeping the real host name, so the gateway routes it and the certificate name check still runs. `--cacert` names the CA that signed the gateway certificate. Expect the application's page:

```console
$ curl --fail --silent --show-error --max-time 15 --resolve "podinfo.example.com:443:$gateway_ip" --cacert root.pem https://podinfo.example.com/
```

### Check the Platform Components

Each platform service runs in its own namespace, so a symptom points at a namespace. When no application host name answers, check the tenant gateway pods first:

```console
$ uds zarf tools kubectl get pods -n istio-tenant-gateway
```

Read the gateway's recent log. Requests that reach it but find no route show here:

```console
$ uds zarf tools kubectl logs -n istio-tenant-gateway -l app=tenant-ingressgateway --tail=50
```

When users reach the sign-in page but cannot log in, check Keycloak:

```console
$ uds zarf tools kubectl get pods -n keycloak
```

Read its recent log, which shows login and database errors:

```console
$ uds zarf tools kubectl logs -n keycloak -l app.kubernetes.io/name=keycloak --tail=50
```

When users sign in but a protected application still refuses them, read the Authservice log:

```console
$ uds zarf tools kubectl logs -n authservice -l app.kubernetes.io/name=authservice --tail=50
```

List pods oldest first, which shows the order in which the bundle's packages came up:

```console
$ uds zarf tools kubectl get pods -A --sort-by=.metadata.creationTimestamp
```

Restarting a Deployment replaces its pods according to the Deployment's rollout strategy, for example after a Secret it reads at startup changed. It interrupts sessions held by the old pods:

```console
$ uds zarf tools kubectl rollout restart deployment/podinfo -n podinfo
```

Wait for the restart to finish:

```console
$ uds zarf tools kubectl rollout status deployment/podinfo -n podinfo --timeout=120s
```

## Watch the Operator and Policy Engine

When an application will not become `Ready`, or a pod is refused, the UDS CLI streams the operator's and Policy Engine's decisions from their Pepr logs.

Stream every operator and policy event:

```console
$ uds monitor pepr
```

Narrow it with one argument: `operator` for `Package` reconciliation, `policies` for all admission decisions, or `allowed`, `denied`, `mutated`, and `failed` for one outcome. Follow the operator live:

```console
$ uds monitor pepr operator --follow
```

Show only the last five minutes of denials:

```console
$ uds monitor pepr denied --since 5m
```

The `-n` (`--namespace`) flag of `uds monitor` limits monitoring to one namespace. In Next mode the same command is `uds core operator monitor`.

The streams come from two Pepr controllers in the `pepr-system` namespace: `pepr-uds-core` pods handle admission (mutate and validate), and `pepr-uds-core-watcher` pods run the operator that reconciles `Package` resources. Confirm both are running before you trust an empty stream:

```console
$ uds zarf tools kubectl get pods -n pepr-system
```

Show every admission decision, allowed, denied, and mutated, in one stream:

```console
$ uds monitor pepr policies
```

Show only the admissions that passed, to confirm a pod you expected to be checked was checked:

```console
$ uds monitor pepr allowed
```

Show denials together with operator errors, the quickest view of everything that went wrong:

```console
$ uds monitor pepr failed
```

Keep the stream open and print a time on every line, for watching a deploy as it happens:

```console
$ uds monitor pepr --follow --timestamps
```

Print the raw JSON log lines, to feed them to `jq` or a log search tool:

```console
$ uds monitor pepr --json
```

Show the last hour of denials in one application's namespace only:

```console
$ uds monitor pepr denied -n podinfo --since 1h
```

The stream summarizes the operator's log. Read the full recent log of the operator controller when the summary does not explain a reconcile error:

```console
$ uds zarf tools kubectl logs -n pepr-system -l app=pepr-uds-core-watcher --tail=50
```

The Policy Engine reaches the API server through admission webhook configurations, which tell Kubernetes to send each matching request to Pepr before it is stored. List them:

```console
$ uds zarf tools kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
```

A webhook's failure policy decides what happens when Pepr does not answer: `Fail` refuses the request, and `Ignore` admits it unchecked. UDS Core configures its Pepr module to reject on error, so its webhooks read `Fail`: while the admission pods are down, the requests they cover, such as new pods, are refused. Read the policy of each webhook:

```console
$ uds zarf tools kubectl get validatingwebhookconfigurations -o custom-columns=NAME:.metadata.name,POLICY:.webhooks[*].failurePolicy
```

A `Package` moves through a small set of phases: `Pending` while the operator works, `Ready` on success, `Retrying` or `Failed` on errors, and `Removing` or `RemovalFailed` during deletion. Its status also carries `observedGeneration`. When that number trails the resource's `metadata.generation`, the operator has not caught up with your latest change. Read both:

```console
$ uds zarf tools kubectl get package podinfo -n podinfo -o jsonpath='{.status.phase} {.status.observedGeneration} {.metadata.generation}{"\n"}'
```

Delete a `Package` rather than the Istio, Keycloak, or monitoring objects it produced. The operator holds a finalizer on it and cleans up what it created, including the Keycloak clients outside the cluster's object graph.

### Delete the Lab Cluster

When you have finished the application, `Package`, SSO and policy exercises, delete the lab cluster. This destroys the cluster and everything deployed in it:

```console
$ k3d cluster delete uds
```

## Sign and Verify

A bundle is built to move into a disconnected network and run where nobody can check it against its source, so its signatures are the only proof of where it came from. There are two layers: each Zarf package's own signature, and the bundle's signature over its `uds-bundle.yaml`, which pins each registry package by digest.

### Package Signatures

Each package entry declares how to verify it: `publicKey` (a cosign public key, inline) or `keylessVerification` (a certificate identity from Sigstore, the open source signing service, plus an OIDC issuer; together they pin the signer to a specific continuous integration (CI) workflow). UDS CLI checks package signatures when it creates, inspects, and deploys a bundle, and it stops on failure. A package that is signed but has no verification material in the bundle is an error, not a warning. UDS Core's published packages are keyless-signed by its release workflow:

```yaml
  - name: core
    repository: ghcr.io/defenseunicorns/packages/uds/core
    ref: 1.19.0-upstream
    keylessVerification:
      certificateIdentityRegexp: ^https://github\.com/defenseunicorns/uds-core/\.github/workflows/publish\.yaml@refs/tags/v[0-9]+\.[0-9]+\.[0-9]+$
      certificateOIDCIssuer: https://token.actions.githubusercontent.com
```

Keyless verification consults the public Rekor transparency log by default. A site that runs its own Sigstore infrastructure can supply `trustedRoot`, and `insecureIgnoreTlog: true` turns the log check off when no log is reachable; treat that as a documented risk decision. The global `--skip-signature-validation` flag (and `--insecure`) turns verification off entirely; treat any production use as a security finding to fix. [The Cosign manual](/docs/cosign/) explains keys, keyless signing, and transparency logs.

### Bundle Signatures

Sign the whole bundle at create time with a cosign key:

```console
$ uds create . --signing-key cosign.key --confirm
```

Verify the signature against the public key before you deploy:

```console
$ uds inspect uds-bundle-podinfo-app-amd64-0.1.0.tar.zst --key cosign.pub
```

`uds pull` accepts the same `--key` flag. Before it signs, `uds create` rewrites `uds-bundle.yaml` so that each package pulled from a registry has its `ref` pinned as `<tag>@sha256:<digest>`. It signs that file and stores the signature in the bundle as a `uds-bundle.yaml.sig` layer. A package changed after signing no longer matches the digest that the signed file names.

One limit matters more than any flag: **a valid bundle signature proves the bytes are the ones the author assembled, not that every package inside was verified against its own publisher.** A package the author added without a signature policy is still covered by the bundle signature. Next mode makes this visible: `uds bundle inspect` reports each package's verification posture as `verified`, `skipped`, or `unknown`. Read it before trusting a bundle in an environment that matters.

## Next Mode in Brief

This section is optional: the rest of the manual uses the default Legacy format, and you can go straight to [Operate UDS Core](#operate-uds-core) and return here when you evaluate Next. Next mode replaces `uds-bundle.yaml` with HCL files and tightens the trust defaults. It is alpha: its format, flags, and behavior can change between releases, so pin your CLI version if you build on it. Turn it on per command with an environment variable or with `--features=NextMode=true`:

```console
$ CLI_FEATURES=NextMode=true uds version
```

A Next bundle declares each package as a block with a `source`, a required `signature_verification` block (`verify = false`, a `public_key`, or a `keyless` identity), and `depends_on` for ordering:

```hcl
# bundle.uds.hcl
uds {
  bundle_api_version = "uds.dev/v1alpha1"
}

metadata {
  name        = "podinfo-next"
  description = "podinfo in the Next bundle format"
  version     = "0.1.0"
}

package "podinfo" {
  source = "oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2"
  signature_verification { verify = false }
}
```

Creating a Next bundle requires exactly one of `--signing-key`, `--keyless`, or `--unsigned`; you cannot forget to choose:

```console
$ CLI_FEATURES=NextMode=true uds bundle create --unsigned .
```

Deploying refuses the two unsafe cases. An unsigned bundle fails with `bundle is not signed, if you wish to deploy this unsigned bundle, re-run with --skip-signature-verification`, and a signed bundle with no trust material (`--public-key`, or `--certificate-identity` and `--certificate-oidc-issuer`) is refused as well. Inspect the per-package posture:

```console
$ CLI_FEATURES=NextMode=true uds bundle inspect uds-bundle-podinfo-next-amd64-0.1.0.tar.zst
```

| Task | Legacy (default) | Next (alpha) |
|---|---|---|
| Definition file | `uds-bundle.yaml` | `bundle.uds.hcl`, values in `config.uds.hcl` |
| Build | `uds create` | `uds bundle create` |
| Upload to a registry | `uds publish` | `uds bundle push` |
| Download | `uds pull` | `uds bundle pull` |
| Inspect | `uds inspect` | `uds bundle inspect` |
| Deploy an artifact | `uds deploy` | `uds bundle deploy` |
| Deploy from a definition during development | `uds dev deploy` | `uds bundle dev deploy` |
| Watch operator and policy events | `uds monitor pepr` | `uds core operator monitor` |

The UDS CLI documentation includes a Legacy to Next migration guide for when the format reaches beta.

## Check a Cluster Before You Deploy UDS Core

The lab bundle brings its own cluster. In production you deploy UDS Core onto a cluster someone else built, and a deploy that fails halfway through on a missing prerequisite costs far more time than checking first. Each check below is cheap and read-only, and each matches a requirement in the UDS Core 1.19.0 production prerequisites. Run them against the real cluster, not against the design document that describes it.

The UDS Core documentation states these requirements:

| Area | Requirement |
|---|---|
| Kubernetes | Any CNCF-conformant distribution that has not reached end of life, such as RKE2, K3s, EKS, or AKS |
| Capacity | At least 12 vCPUs and 32 GiB of memory across the worker nodes, and at least 100 GiB of persistent storage through the default storage class, as conservative minimums |
| Load balancer | A provisioner that gives `LoadBalancer` Services an external address, such as a cloud controller, MetalLB, or kube-vip; no other ingress controller competing with Istio |
| DNS | Wildcard records for the tenant domain (`*.example.com`) and the admin domain (`*.admin.example.com`) |
| TLS | A certificate and key for each gateway, with the full chain |
| Network policy | A CNI that enforces `NetworkPolicy` |
| Istio | Kernel modules loaded on every node, including `br_netfilter` |
| Falco | Kernel 5.8 or later, with BPF ring buffer support and BTF (BPF Type Format) exposed |
| Vector | Raised file and inotify limits: `fs.inotify.max_user_instances` 1024, `fs.inotify.max_user_watches` 1048576, and `fs.nr_open` and `fs.file-max` 13181250 |
| Time | NTP configured on every worker node |
| External services | Object storage for Loki and Velero, and an external PostgreSQL database for Keycloak |

### Capacity and Storage

Several Core components need persistent volumes, and without a default storage class their claims stay `Pending`. List the storage classes; one must show `(default)` after its name:

```console
$ uds zarf tools kubectl get storageclass
```

Read each node's CPU and memory, and add the worker rows to compare with the minimums:

```console
$ uds zarf tools kubectl get nodes -o custom-columns=NAME:.metadata.name,CPU:.status.capacity.cpu,MEMORY:.status.capacity.memory
```

### Load Balancer, Ingress, and DNS

The Istio gateways are `LoadBalancer` Services, so the cluster must hand them an address. If other `LoadBalancer` Services already have external addresses, a provisioner is working:

```console
$ uds zarf tools kubectl get svc -A --field-selector spec.type=LoadBalancer
```

Look for an ingress controller the distribution installed, such as the `ingress-nginx` that RKE2 ships. Disable it before you deploy Core:

```console
$ uds zarf tools kubectl get ingressclass
```

Prove each wildcard resolves. Any name under the domain works, because a wildcard record answers for all of them. Check the tenant domain:

```console
$ dig +short test.example.com
```

Check the admin domain:

```console
$ dig +short test.admin.example.com
```

After Core deploys, both gateway Services must show an `EXTERNAL-IP`; `<pending>` means the provisioner is not assigning addresses. The wildcard records point at these addresses:

```console
$ uds zarf tools kubectl get svc -n istio-tenant-gateway tenant-ingressgateway
```

[The How DNS Works manual](/docs/how_dns_works/) explains records and resolution.

### Build and Check the Gateway Certificates

Each gateway needs a certificate and key in PEM format. The certificate value must be the full chain: the server certificate first, then each intermediate in order, then the root CA. A gateway that sends only the server certificate fails the handshake with every client that lacks your intermediate. Build the tenant chain. This writes `tenant-fullchain.pem` and overwrites any file with that name:

```console
$ cat tenant.pem intermediate.pem root.pem > tenant-fullchain.pem
```

Count the certificates in the chain. This one prints `3`:

```console
$ grep -c 'BEGIN CERTIFICATE' tenant-fullchain.pem
```

Verify the chain against the root and check that it is valid for a host name under the wildcard. The command prints `OK`; a missing intermediate or a wrong name prints an error instead:

```console
$ openssl verify -CAfile root.pem -untrusted tenant-fullchain.pem -verify_hostname podinfo.example.com <(openssl x509 -in tenant-fullchain.pem)
```

Prove the key belongs to the certificate. The two public keys match only for a real pair, and the message prints only then:

```console
$ diff <(openssl x509 -in tenant.pem -pubkey -noout) <(openssl pkey -in tenant.key -pubout) && echo "tenant key matches"
```

Read the certificate's name, issuer, covered names, and expiry:

```console
$ openssl x509 -in tenant.pem -noout -subject -issuer -ext subjectAltName -enddate
```

The bundle variables for the gateway certificates (`tenant_tls_cert` and `admin_tls_cert`, with the keys in `tenant_tls_key` and `admin_tls_key`) take base64-encoded values on one line. Encode the chain. This works with both the GNU and macOS `base64`, and it overwrites `tenant-fullchain.b64`:

```console
$ base64 < tenant-fullchain.pem | tr -d '\n' > tenant-fullchain.b64
```

Repeat the steps for the admin chain, and encode both keys the same way. Keep the key files and their encoded copies out of version control. [The TLS Certificates manual](/docs/tls_certificates/) covers issuing and renewing them.

### Node Kernel and Limits

Istio, Falco, and Vector each depend on the node's kernel, and a node image built for another purpose often misses one setting. Run these checks on every node. Print the kernel version; Falco's modern eBPF probe needs 5.8 or later:

```console
$ uname -r
```

Check that the `br_netfilter` module is loaded. It prints the module name when it is:

```console
$ awk '$1 == "br_netfilter" {print $1}' /proc/modules
```

Empty output can also mean the kernel has the module compiled in, which works as well. Check the list of built-in modules:

```console
$ grep -E '/br_netfilter\.ko(\.(xz|zst|gz))?$' /lib/modules/"$(uname -r)"/modules.builtin
```

The other modules Istio needs, such as `xt_REDIRECT`, `xt_owner`, and `iptable_nat`, are checked the same way. Falco needs the kernel's type information exposed as BTF. The file exists when it is:

```console
$ ls -l /sys/kernel/btf/vmlinux
```

Falco also needs the BPF ring buffer. Look for `ringbuf` reported as available:

```console
$ sudo bpftool feature probe | grep -i ringbuf
```

Vector watches every container's log file and needs raised file and inotify limits. Read all four values and compare them with the table:

```console
$ sysctl fs.inotify.max_user_watches fs.inotify.max_user_instances fs.nr_open fs.file-max
```

### Node Time

Keycloak tokens and Loki's ring membership depend on agreeing clocks, so a node with drifting time causes short sessions and token failures that look like identity bugs. Ask systemd whether the clock is synchronized. It prints `yes`:

```console
$ timedatectl show --property=NTPSynchronized --value
```

Find which time service runs. The unit is `chronyd` on Red Hat family systems and `chrony` on Debian family systems:

```console
$ systemctl is-active chronyd chrony systemd-timesyncd
```

With chrony, list its time sources by address. The line starting `^*` is the source the clock follows; check that it is your approved server:

```console
$ chronyc -n sources -v
```

Read the current offset from that source:

```console
$ chronyc tracking
```

With systemd-timesyncd, read the server it uses:

```console
$ timedatectl show-timesync --property=ServerName --property=ServerAddress
```

[The Linux Hardening manual](/docs/linux_hardening/#time-sync-as-a-security-control) covers configuring time sync, and [the Linux and systemd manual](/docs/linux_systemd/) the services.

### Metrics Access

Prometheus scrapes the API server's `/metrics` endpoint with its own service account, not with your admin credentials, so a check run as admin proves nothing. Ask the API server whether that identity may read the endpoint. It prints `yes` or `no`:

```console
$ uds zarf tools kubectl auth can-i get /metrics --as=system:serviceaccount:<namespace>:<serviceaccount>
```

Read one real metric line as that identity, which proves the permission end to end. A `403 Forbidden` means the role binding is missing:

```console
$ uds zarf tools kubectl get --raw=/metrics --as=system:serviceaccount:<namespace>:<serviceaccount> | grep -m 1 '^apiserver_request_total'
```

[The Prometheus manual](/docs/prometheus/) covers scrape configuration.

### External Database

Production Keycloak keeps its state in an external PostgreSQL database with its own database and user. Test the exact login Keycloak will use, over TLS that checks the server's certificate and host name, before you hand the values to the bundle. `PGSSLMODE=verify-full` refuses a server whose certificate does not match, `PGSSLROOTCERT` names the CA that signed it, and `PGPASSFILE` reads the password from a file so it never appears in the command. `-w` fails instead of prompting. The query prints the user name:

```console
$ PGPASSFILE=./keycloak.pgpass PGSSLMODE=verify-full PGSSLROOTCERT=./db-ca.pem psql -X -w -h db.example.test -U keycloak -d keycloak -c 'SELECT current_user;'
```

Run it from a machine on the same network path as the cluster nodes; a test from your laptop proves nothing about the cluster's route. [The Databases manual](/docs/databases/) covers PostgreSQL itself.

### Identify the Cluster

When one bundle and several configuration files serve several clusters, confirm which cluster you are about to change. The `kube-system` namespace is created with the cluster and never deleted, so its unique ID (UID) works as a stable cluster identifier:

```console
$ uds zarf tools kubectl get namespace kube-system -o jsonpath='{.metadata.uid}{"\n"}'
```

Record the UID beside each site's `uds-config.yaml`, and compare before every production deploy.

## Operate UDS Core

The platform is running and applications are plugged in. Operating it means knowing where cluster-wide settings live, upgrading on a two-week cadence, keeping backups you have test-restored, keeping the platform secure, and doing all of it without a network.

### Find the Cluster-Wide Settings

`Package` and `Exemption` resources belong to applications. Settings that apply to the whole cluster live in one `ClusterConfig` resource (`uds.dev/v1alpha1`) named `uds-cluster-config`: the tenant and admin domains, custom CA certificates passed to platform components, the Kubernetes API and node address ranges used in generated network policies, policy settings such as whether exemptions may live outside `uds-policy-exemptions`, and the cluster's name and tags. Platform operators own it; application teams do not edit it. You change it through overrides and variables on the Core package in your bundle, then redeploy Core.

Read the current settings:

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o yaml
```

Read one part at a time when you only need an answer. The tenant and admin domains that every route is built on:

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.expose}{"\n"}'
```

The cluster's identity, its `clusterName` and `tags`:

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.attributes}{"\n"}'
```

The CA bundle settings that decide which certificate authorities platform components trust:

```console
$ uds zarf tools kubectl get clusterconfig uds-cluster-config -o jsonpath='{.spec.caBundle}{"\n"}'
```

A JSON merge patch changes only the fields you name and keeps every other setting; a list you name, such as `tags`, is replaced whole. The `ClusterConfig` is rendered from the Core package's `cluster` values, so the next deploy of Core overwrites a live patch. Use a patch to test a change in a lab, then make it lasting through a bundle override. This sets the cluster's name and tags:

```console
$ uds zarf tools kubectl patch clusterconfig uds-cluster-config --type=merge -p '{"spec":{"attributes":{"clusterName":"edge-01","tags":["edge","staging"]}}}'
```

### Upgrade

UDS Core publishes a minor release every two weeks, with patch releases for critical fixes, and patches the latest three minor versions. As a security-first project it can ship a security-related breaking change in a minor release, always flagged under breaking changes in the changelog and release notes, so read the release notes for every version between yours and the target, not only the newest.

Upgrade one minor version at a time; that is the path the project tests, and jumps across several minors are not tested. Upgrade Core separately from Zarf init and your applications: change the Core `ref` in your bundle, recreate it, and deploy only that package:

```console
$ uds deploy uds-bundle-platform-amd64-0.2.0.tar.zst --packages core --confirm
```

UDS Core does not test or support rolling back. Rehearse each upgrade on a staging cluster built from the same bundle and configuration, take a backup first, and recover by restoring from backup rather than deploying an older version. UDS CLI itself upgrades by replacing the binary; pin it in CI so a new release cannot change bundle behavior unannounced.

UDS Core 1.19.0 retired the `registry1` flavor: new releases publish only `upstream` and `unicorn` packages, so a bundle referencing `<version>-registry1` cannot pull 1.19.0. Choose a flavor and test the switch at your current version before you upgrade.

### Back Up and Restore

The backup layer runs Velero, which by default takes a daily backup at 03:00 UTC and keeps it for 10 days (`240h`). It needs object storage, configured through bundle overrides on the `velero` chart, and you adjust the schedule and retention the same way. A backup you have never restored may not restore when you need it, so restore a namespace into a staging cluster on a schedule. Keycloak's state lives in its PostgreSQL database, so in production point Keycloak at an external database and back that database up as well. [The Velero manual](/docs/velero/) and [the Backup and Recovery manual](/docs/backup_recovery/) cover the procedures.

### Secure the Platform

UDS Core ships with a strict baseline, but five settings depend on your site:

- **Restrict the admin gateway.** It serves Grafana and the Keycloak admin console. Put its load balancer on an internal network, VPN, or bastion subnet through bundle overrides on the `istio-admin-gateway` chart's service annotations; only the tenant gateway faces users.
- **Keep every Core package on one flavor**, and never run `upstream` where your accreditation requires curated images.
- **Pin and verify.** Pin every `ref`, keep `keylessVerification` or `publicKey` on every package, and keep the signed artifact you deployed so you can inspect it again later.
- **Treat exemptions as reviewed exceptions**: keep them in `uds-policy-exemptions`, give each a `title` and `description`, and review the list on a schedule.
- **Trust your own certificate authority.** A site that runs its own certificate authority (CA) distributes its CA bundle through the platform's trust-bundle settings in `ClusterConfig`, so Keycloak and the SSO flows accept internal certificates; see [the TLS Certificates manual](/docs/tls_certificates/).

### Run Disconnected

UDS is built for disconnected operation, and the workflow has three steps: build or pull, carry, deploy. On a connected machine, build or pull the bundle as a file. `uds create` writes a tarball, and `uds pull` turns a published bundle into one:

```console
$ uds pull oci://registry.example.test/bundles/platform:0.2.0 -o ./transfer
```

Carry the tarball, the `uds` binary for the target architecture, your `uds-config.yaml`, and the public keys you verify with into the disconnected network, with checksums, as [the Moving Data manual](/docs/moving_data/) describes. Inside the disconnected network, `uds deploy` installs everything from the file with no network access: the bundle's Zarf init package sets up the in-cluster registry, and every later package pushes its images there. Two details often cause failures. Build the bundle for the target's architecture with `-a amd64` or `-a arm64`, and plan how keyless verification will work without the public transparency log before you leave the network.

## Failure Modes and Fixes

Check in this order: confirm the kubeconfig context, inspect the artifact without a cluster (`uds inspect <bundle>`), then read the deploy output. UDS deploys one package at a time in order, so the output names the package that failed. `uds logs` prints the log of the most recent CLI operation:

```console
$ uds logs
```

### The Deploy Hit the Wrong Cluster

The cause is almost always a stale kubeconfig context; the lab bundles also switch your context to `k3d-uds`. Check before every deploy:

```console
$ uds zarf tools kubectl config current-context
```

Switch to the cluster you meant explicitly:

```console
$ uds zarf tools kubectl config use-context <context-name>
```

Keep production kubeconfigs out of the default path on lab machines, so a lab command cannot reach production.

### Create or Deploy Says the Package Is Signed but No Verification Material Was Provided

The package carries a signature and the bundle entry has neither `publicKey` nor `keylessVerification`. Read the publisher's signing identity (for UDS Core, the keyless identity in [Package Signatures](#package-signatures)) and add it to the entry. A keyless error naming the identity or issuer means one of the two required constraints is missing. Use `--skip-signature-validation` only after verifying the package another way.

### Deploy Fails With Bundle Architecture Mismatch

The bundle was built for a different CPU architecture than the cluster's nodes, and `uds deploy` checks the two before it changes anything. Compare the node architecture:

```console
$ uds zarf tools kubectl get nodes -o custom-columns=NAME:.metadata.name,ARCH:.status.nodeInfo.architecture
```

Rebuild with `uds create . -a amd64` (or `arm64`) for the target. The error suggests `--skip-architecture-check`; that flag is meant for development and testing, because images for the wrong architecture fail to start.

### Pulling or Publishing Fails With an Authentication Error

`uds create`, `uds pull`, `uds publish`, or `uds deploy` from an OCI reference stops with an unauthorized or denied error from the registry. The registry needs credentials that this machine does not have, or the stored credentials have expired. Log in to the registry, passing a token on standard input so it does not appear in your shell history:

```console
$ printf '%s' "$REGISTRY_TOKEN" | uds zarf tools registry login registry.example.test --username <username> --password-stdin
```

Retry the command. If it still fails, check that the account can read (for pull) or write (for publish) the repository path.

### A Package Times Out During Deploy

Usual causes, in order: slow image pushes into the in-cluster registry, a chart whose pods never become ready (a missing storage class or an unschedulable pod), or a Policy Engine denial that keeps a ReplicaSet from creating pods. Rule out the policy cause first:

```console
$ uds monitor pepr denied
```

Then read recent events in the package's namespace to see scheduling and image errors:

```console
$ uds zarf tools kubectl get events -n <namespace> --sort-by=.lastTimestamp
```

Fix the cause, or raise `timeout` on the package entry when the package is large and always slow to deploy. `uds deploy` already retries each package deploy 3 times by default; `--retries` changes that number. After a fix, `uds deploy --resume` skips packages that already deployed.

### An Override Has No Effect

The component or chart name under `overrides` does not match the Zarf package, so UDS has nowhere to apply it. Read the package definition and copy the exact component name, then the exact chart name, into the override:

```console
$ uds zarf package inspect definition oci://ghcr.io/defenseunicorns/uds-cli/podinfo:0.0.2
```

A file variable that arrives as a path rather than its contents is missing `type: file`.

### A Variable Stopped Working After a Package Upgrade

The package moved to the Zarf `v1beta1` schema, and UDS no longer passes Zarf variables (`###ZARF_VAR_<NAME>###`) to it. There is no error. Confirm the schema with `uds zarf package inspect definition` and move the value to a bundle override or the package's values, as [Zarf Variables Versus Package Values](#zarf-variables-versus-package-values) describes.

### The Package Resource Stays Pending

The operator cannot finish the SSO, network, or monitoring wiring, usually because a dependency (Keycloak, Istio, or the monitoring layer) is not ready, or because the spec has an error. Read the reconcile error directly:

```console
$ uds monitor pepr operator --since 10m
```

Confirm the platform pods are healthy first, fix the field the error names, and reapply. A `Retrying` phase means the operator hit an error and waits before it tries again.

### The App Is Not Reachable at Its Host Name

Causes in order: no `expose` entry, a `selector` that does not match the pod labels, a `port` that is not the Service port, or the wrong gateway. Compare the selector with the pods' real labels:

```console
$ uds zarf tools kubectl get pods -n podinfo --show-labels
```

Match the labels, set `port` to the Service port and `targetPort` to the container port when they differ, and check that the host name's gateway (`tenant` or `admin`) is the one you are browsing.

### A Pod Cannot Reach an External Service

Egress is denied by default. Add an `allow` entry with `direction: Egress`, the calling pods' `selector`, and `remoteHost` with `port: 443` for a named external API, or `remoteGenerated: KubeAPI` for the Kubernetes API.

### Pods Are Rejected at Admission

The Policy Engine denied the workload. The deny event names the policy:

```console
$ uds monitor pepr denied --since 15m
```

Fix the workload's security context first. Write an `Exemption`, as [Grant an Exemption](#grant-an-exemption) shows, only for access the workload needs to do its job, naming the specific policies.

### A Pod's Security Settings Changed After Admission

The Policy Engine's mutations set defaults the manifest left out: dropped capabilities, `runAsNonRoot`, and UID and GID 1000. An image that expects a specific user then fails at startup. Show the mutations:

```console
$ uds monitor pepr mutated --since 15m
```

Set the security context values the image needs explicitly, or use the `uds/user`, `uds/group`, and `uds/fsgroup` pod labels.

### Login Loops or Returns 403 After Keycloak

Either the user is not in a group listed in `groups.anyOf`, or a `redirectUris` entry does not match the exposed host. Add the user to the group in Keycloak, or align the redirect URI with `https://<host>.<domain>`. A machine client blocked by an Authservice-protected application needs an audience mapping for its service-account tokens; `groups.anyOf` never applies to it.

### The Lab Bundle Fails Partway on a Laptop

The container runtime has too little CPU, memory, or disk, or a stale `uds` cluster exists from an earlier run. Check what Docker can use:

```console
$ docker info --format '{{.NCPU}} CPUs, {{.MemTotal}} bytes'
```

Give the runtime at least 4 cores, 10 GiB of RAM, and 40 GiB of disk. On Windows Subsystem for Linux (WSL), which sees half the host's memory by default, use a host with 8 cores and 20 GiB. Delete the old cluster with `k3d cluster delete uds`, and deploy again.

## Choosing UDS

UDS fits when you deliver a full, secured Kubernetes platform and its applications into environments you cannot reach after deploy, and when the same baseline must hold across many clusters. It is opinionated: it brings its own mesh, identity provider, policy engine, and observability stack, and it expects applications to integrate through the `Package` resource.

- **UDS versus Zarf alone**: Zarf packs and deploys one application at a time. Use Zarf alone when you ship a handful of packages onto a platform someone else maintains; add UDS when you need multi-package bundles with deploy-time configuration, or the UDS Core platform itself.
- **UDS versus Helm with GitOps**: [Helm](/docs/helm/) with [Argo CD](/docs/argocd/) or [Flux](/docs/flux/) assumes the cluster can reach a Git server and a registry continuously. Where it can, GitOps gives continuous reconciliation that a bundle deploy does not. Where it cannot, UDS's single signed artifact is the simpler delivery path, and nothing stops you running GitOps inside a UDS cluster for application changes.
- **UDS Core versus assembling the stack yourself**: you can install Istio, Keycloak, [Kyverno](/docs/kyverno/), Prometheus, Loki, Falco, and Velero individually. You then own their integration, upgrades, and policy baseline. UDS Core trades that freedom for a tested combination with a fixed upgrade cadence and a `Package` resource in place of hand-written mesh and identity configuration.

## Quick Reference

| Command | Purpose |
|---|---|
| `uds version` | Print the CLI version |
| `uds deploy k3d-core-slim-dev:1.19.0 --confirm` | Lab cluster with Istio, Keycloak, and Pepr |
| `uds deploy k3d-core-demo:1.19.0 --confirm` | Lab cluster with the full UDS Core |
| `uds create . --confirm` | Build `uds-bundle-<name>-<arch>-<version>.tar.zst` from `uds-bundle.yaml` |
| `uds create . --signing-key cosign.key` | Build and sign a bundle |
| `uds inspect <bundle> --list-variables` | Show configurable overrides and variables |
| `uds inspect <bundle> --key cosign.pub` | Verify a bundle signature |
| `uds deploy <bundle>` | Deploy from a tarball or OCI reference, with a summary prompt |
| `uds deploy <bundle> --packages core` | Deploy or upgrade one package from a bundle |
| `uds deploy <bundle> --resume` | Skip packages that already deployed |
| `uds deploy <bundle> --set <pkg>.<VAR>=<value>` | Set a variable for one package |
| `uds publish <tarball> oci://<registry>/<path>` | Upload a bundle |
| `uds pull oci://<ref> -o <dir>` | Download a bundle as a tarball |
| `uds list` | Bundles deployed in the current cluster (alpha) |
| `uds remove <bundle> --confirm` | Remove a deployed bundle |
| `uds zarf tools registry login <registry> --username <user> --password-stdin` | Log in to an OCI registry |
| `uds monitor pepr [operator, policies, allowed, denied, mutated, failed]` | Stream operator and policy events |
| `uds logs` | Log of the most recent CLI operation |
| `uds run --list` | Tasks in `tasks.yaml` (`--list-all` adds included files) |
| `uds run <task>` | Run a task with the embedded Maru runner |
| `uds zarf tools kubectl get packages -A` | Every `Package` and its phase |
| `uds zarf tools kubectl get exemptions -n uds-policy-exemptions` | Active policy exemptions |
| `uds zarf tools kubectl get clusterconfig uds-cluster-config -o yaml` | Cluster-wide domains, CA certificates, and policy settings |
| `uds inspect uds-bundle.yaml --list-images` | Images a bundle will carry, before you build it |
| `uds inspect <bundle> --sbom --extract` | Write the bundle's SBOMs into a folder |
| `uds deploy <bundle> --packages init,core` | Deploy only the named packages (comma separated, one flag) |
| `uds dev deploy .` | Build and deploy a bundle directory to a lab cluster (beta) |
| `uds run --list-all` | Tasks including those from included files |
| `uds monitor pepr --follow --timestamps` | Live operator and policy stream with times |
| `uds completion zsh` | Shell completion script |
| `uds zarf package list` | Zarf packages deployed in the cluster |
| `uds zarf tools helm list -A` | Helm releases Zarf installed |
| `uds zarf tools registry catalog` | Repositories in the in-cluster registry |
| `uds zarf tools wait-for resource <kind> <name> -n <namespace>` | Wait until a resource is reconciled |
| `uds zarf tools monitor` | k9s terminal dashboard |
| `uds zarf tools kubectl get package <name> -n <namespace> -o jsonpath='{.spec}' \| uds zarf tools yq -P` | A `Package` spec as YAML |
| `uds zarf tools kubectl get networkpolicy -n <namespace> -l uds/package=<name>` | Network policies generated from a `Package` |
| `uds zarf tools kubectl get validatingwebhookconfigurations` | Admission webhooks and their failure policy |
| `uds zarf tools kubectl get namespace kube-system -o jsonpath='{.metadata.uid}'` | Stable cluster identifier |

| Setting | Meaning |
|---|---|
| `overrides.<component>.<chart>.values` | Static Helm values, fixed at create |
| `overrides.<component>.<chart>.variables` | Deploy-time values; `sensitive`, `type: file` |
| `uds-config.yaml`: `shared`, `variables` | Deployer configuration for all or one package |
| `UDS_<VAR>` | Environment variable override |
| `apiVersion: uds.dev/v1alpha1` | `Package`, `Exemption`, `ClusterConfig` |
| `expose`, `allow`, `serviceMesh.mode`, `sso`, `monitor` | `Package` building blocks |
| `upstream`, `unicorn` | UDS Core flavors since 1.19.0 |
| `CLI_FEATURES=NextMode=true` | Turn on Next mode for one command |

## Sources

- [UDS documentation](https://docs.defenseunicorns.com/): the current documentation home and the Unified Defense Stack name.
- [UDS CLI v0.43.0 release](https://github.com/defenseunicorns/uds-cli/releases/tag/v0.43.0) and [repository](https://github.com/defenseunicorns/uds-cli): version, binaries and checksums, the Zarf v1.1.0 dependency, Legacy and Next modes, and the command reference under `docs/reference/commands`.
- [UDS CLI installation](https://docs.defenseunicorns.com/cli/getting-started/installation/) and [Legacy quickstart](https://docs.defenseunicorns.com/cli/getting-started/quickstart/): the Homebrew install, `uds create`, `uds deploy`, and the troubleshooting for architecture mismatch and registry login.
- [UDS CLI command reference at v0.43.0](https://github.com/defenseunicorns/uds-cli/tree/v0.43.0/docs/reference/commands): flags for `uds publish`, `uds list`, `uds remove`, `uds deploy --retries` and `--skip-architecture-check`, and `uds monitor --namespace`.
- [Use bundle overrides](https://docs.defenseunicorns.com/cli/how-to-guides/use-bundle-overrides/): `values`, `valuesFiles`, `variables`, `uds-config.yaml`, and variable precedence.
- [Verify keyless package signatures](https://docs.defenseunicorns.com/cli/how-to-guides/verify-keyless-package-signatures/): `keylessVerification`, `trustedRoot`, and `insecureIgnoreTlog`.
- [UDS Core v1.19.0 release](https://github.com/defenseunicorns/uds-core/releases/tag/v1.19.0) and [1.19 release notes](https://docs.defenseunicorns.com/core/operations/release-notes/1-19/): the version and the `registry1` retirement.
- [UDS Core local demo](https://docs.defenseunicorns.com/core/getting-started/local-demo/overview/): lab requirements, `k3d-core-demo`, and the `uds.dev` domain.
- [UDS Core flavors](https://docs.defenseunicorns.com/core/concepts/platform/flavors/) and [functional layers](https://docs.defenseunicorns.com/core/concepts/platform/functional-layers/): `upstream` and `unicorn`, the layer list, and dependency order.
- [UDS Core production bundle guide](https://docs.defenseunicorns.com/core/getting-started/production/build-your-bundle/): Core `ref` format, keyless identity, object storage, TLS, and admin gateway overrides.
- [Package CR reference](https://docs.defenseunicorns.com/core/reference/operator-and-crds/packages-v1alpha1-cr/) and [networking concepts](https://docs.defenseunicorns.com/core/concepts/core-features/networking/): `expose`, `allow`, generated remotes, and gateways.
- [UDS Core CRDs](https://docs.defenseunicorns.com/core/concepts/configuration-and-packaging/crd-overviews/): `Package`, `Exemption`, and the single `ClusterConfig` resource and its settings.
- [Identity and authorization](https://docs.defenseunicorns.com/core/concepts/core-features/identity-and-authorization/): native SSO, Authservice, `groups.anyOf`, and the built-in groups.
- [Policy Engine reference](https://docs.defenseunicorns.com/core/reference/operator-and-crds/policy-engine/) and [policy exemptions](https://docs.defenseunicorns.com/core/how-to-guides/policy-and-compliance/create-policy-exemptions/): mutations, validations, exemption names, and the `Exemption` resource.
- [UDS Core upgrades](https://docs.defenseunicorns.com/core/operations/upgrades/overview/) and [versioning](https://docs.defenseunicorns.com/core/concepts/platform/versioning-and-releases/): release cadence, sequential upgrades, rollback guidance, and support window.
- [UDS Core backup and restore](https://docs.defenseunicorns.com/core/concepts/core-features/backup-restore/): the Velero default schedule and retention.
- [UDS Core supported distributions](https://docs.defenseunicorns.com/core/concepts/platform/supported-distributions/): conformant Kubernetes and the versions tested in CI.
- [Use UDS Runner](https://docs.defenseunicorns.com/cli/how-to-guides/use-uds-runner/) and [maru-runner](https://github.com/defenseunicorns/maru-runner): `uds run`, `tasks.yaml`, `./uds` inside tasks, `UDS_ARCH`, the standalone runner, and its maintenance status.
- [UDS Package Kit](https://github.com/defenseunicorns/uds-pk): release, scan, and STIG commands.
- [UDS Identity Config](https://github.com/defenseunicorns/uds-identity-config): the Keycloak configuration image and its UDS-only support scope.
- [compose-bridge-uds](https://github.com/defenseunicorns/compose-bridge-uds): the experimental Compose converter and its unsupported status.
- [CNCF landscape data](https://github.com/cncf/landscape/blob/master/landscape.yml): UDS and Pepr are not listed as CNCF projects.
- [UDS CLI v0.43.0 Legacy command source](https://github.com/defenseunicorns/uds-cli/tree/v0.43.0/internal/legacy/cli): the `options` keys of `uds-config.yaml`, the `~/.uds` search path, `UDS_` option variables, the comma-separated `--packages` list, `uds dev deploy` behavior, `uds inspect --sbom` and `--extract`, and the `uds z` alias.
- [Monitor a cluster](https://docs.defenseunicorns.com/cli/how-to-guides/monitor-cluster/): the two Pepr controllers, the `uds monitor pepr` streams, and `--follow`, `--json`, `--since`, and `--timestamps`.
- [maru-runner v0.7.0](https://github.com/defenseunicorns/maru-runner/tree/v0.7.0): `uds run` flags `--list=md`, `--list-all`, `--file`, `--set`, `--dry-run`, and `--with`, and running included tasks by prefixed name.
- [Zarf v1.1.0 command reference](https://github.com/zarf-dev/zarf/tree/v1.1.0/site/src/content/docs/commands): `package list`, `package inspect`, `package remove`, and the `tools` commands for `registry`, `helm`, `get-creds`, `wait-for`, `monitor`, `yq`, `sbom`, and `clear-cache`.
- [UDS Core production prerequisites](https://docs.defenseunicorns.com/core/getting-started/production/prerequisites/): capacity minimums, default storage class, load balancer, DNS, TLS, time sync, network policy, Istio kernel modules, Falco kernel requirements, and Vector limits.
- [Provision external services](https://docs.defenseunicorns.com/core/getting-started/production/provision-services/) and [configure TLS certificates](https://docs.defenseunicorns.com/core/how-to-guides/networking/configure-tls-certificates/): the full chain order, base64 encoding, the gateway TLS variables, and the external Keycloak database.
- [Deploy to production](https://docs.defenseunicorns.com/core/getting-started/production/deploy/): gateway `EXTERNAL-IP` checks, wildcard records, and the Keycloak and storage log checks.
- [ClusterConfig CR reference](https://docs.defenseunicorns.com/core/reference/operator-and-crds/clusterconfig-v1alpha1-cr/): `attributes`, `expose`, `caBundle`, `networking`, and `policy`.
- [UDS Core v1.19.0 operator source](https://github.com/defenseunicorns/uds-core/tree/v1.19.0/src/pepr/operator): generated object names, `uds/package` labels, owner references, the `sso-client-<clientId>` Secret, and the `pkg` short name.
- [Pepr webhook generation](https://github.com/defenseunicorns/pepr/blob/main/src/lib/assets/webhooks.ts): how `onError: reject` becomes `failurePolicy: Fail`.
- [Kubernetes field selectors](https://kubernetes.io/docs/concepts/overview/working-with-objects/field-selectors/): `spec.type` as a supported Service field.

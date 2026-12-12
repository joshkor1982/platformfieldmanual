---
title: "Zarf Field Manual"
description: "Package Kubernetes software on a connected network, carry one file across an air gap, and deploy, sign, verify, and upgrade it on the far side."
sidebar:
  label: "Zarf"
  order: 31
---

Download the [Zarf PDF](/field-manuals/zarf.pdf) for offline use, the [EPUB](/field-manuals/epub/zarf.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#zarf-field-manual).

## About This Manual

This manual covers Zarf from install to upgrade: preparing a cluster with `zarf init`, writing and building a package, carrying it into a disconnected network, deploying and inspecting it, signing and verifying it, and repairing the failures people hit most. It leaves out custom init packages, published component imports, and the Go SDK. You need a working Kubernetes cluster and kubeconfig ([the Kubernetes manual](/docs/kubernetes/)) and a basic grasp of Helm charts ([the Helm manual](/docs/helm/)).

It was written against **Zarf v1.1.0** (released 2026-12-03) and the **v1beta1** package schema that became the default in v1.0.0 (released 2026-11-10). Every command and flag was checked against the official documentation at [docs.zarf.dev](https://docs.zarf.dev) and the generated CLI reference at the v1.1.0 tag on 2026-12-12. Sample output appears only where it is deterministic.

## What It Is

Zarf is an open source package manager for delivering Kubernetes software into an air gap: a network with no route to the internet. A normal cluster pulls images from Docker Hub, charts from a Helm repository, and code from GitHub at the moment it needs them. A disconnected cluster cannot, so every one of those pulls fails.

Zarf moves all of those pulls to build time. On a connected machine, `zarf package create` reads a definition file, `zarf.yaml`, and downloads every chart, manifest, image, and Git repository it names into one compressed file, the **package**. You carry that one file across the gap on whatever media you have ([the Moving Data manual](/docs/moving_data/) covers checksummed transfer). On the far side, `zarf package deploy` installs it with no network access at all.

Five ideas carry the rest of the manual:

- **Package**: one `.tar.zst` file named `zarf-package-<name>-<arch>-<version>.tar.zst`, holding the definition, the images, the charts, and an SBOM (software bill of materials, a list of every library inside each image).
- **Component**: a named group of resources inside a package. A package deploys its components in order; optional components can be skipped at deploy time.
- **Init package**: a special package you deploy once per cluster with `zarf init`. It installs an in-cluster image registry, the Zarf Agent, and optionally a Git server, so the cluster has somewhere local to pull from.
- **Zarf Agent**: a Kubernetes mutating admission webhook (a hook that edits objects as the API server accepts them). It rewrites every pod's image reference from `ghcr.io/...` to the in-cluster registry, so unmodified charts work offline.
- **Package values**: structured configuration you set at deploy time, such as a domain name or a replica count, without rebuilding the package.

A concrete example: a team packages a web application chart and its two images on a laptop at the office, copies the 400 MB package to a USB drive, plugs it into a jump host inside the isolated site, and runs one deploy command. The cluster there never learns that the images came from `ghcr.io`.

Zarf owns packaging and delivery. When the far side needs a long-lived, multi-team registry with replication, scanning, quotas, and access control, run [Harbor](/docs/harbor/) there and point `zarf init` at it as an external registry. For signing concepts beyond Zarf's own commands, see [the Cosign manual](/docs/cosign/); for scanning the SBOMs and images a package carries, see [the Trivy manual](/docs/trivy/).

Zarf v1.0 introduced a new definition format. Definitions that start with `apiVersion: zarf.dev/v1beta1` use the new schema this manual teaches. Definitions with no `apiVersion` are the older **v1alpha1** schema, which you still meet in most existing repositories. v1alpha1 is deprecated: create-time commands will need `--features=v1alpha1=true` from February 2027, deploy-time commands from March 2027, and support ends in May 2027.

## Install the CLI

Zarf is one statically compiled binary with no runtime dependencies. Install it on the connected build machine and on the machine that will run deploys on the far side.

Install with Homebrew on macOS or Linux:

```console
$ brew install zarf-dev/tap/zarf
```

On a host without Homebrew, download the release binary for your platform (here Linux on x86-64):

```console
$ curl -LO https://github.com/zarf-dev/zarf/releases/download/v1.1.0/zarf_v1.1.0_Linux_amd64
```

Download the checksum file published with the release:

```console
$ curl -LO https://github.com/zarf-dev/zarf/releases/download/v1.1.0/checksums.txt
```

Check the binary against it; the matching line must say `OK`:

```console
$ sha256sum --ignore-missing -c checksums.txt
```

Install the binary onto your `PATH`:

```console
$ sudo install -m 0755 zarf_v1.1.0_Linux_amd64 /usr/local/bin/zarf
```

Print the CLI version:

```console
$ zarf version
```

Zarf bundles the tools it relies on, so `zarf tools kubectl`, `zarf tools helm`, and `zarf tools registry` (a wrapper around crane) work on a far-side host that has nothing else installed.

## Deploy Zarf

Zarf itself is prebuilt binaries, installed through Homebrew or a GitHub release as [Install the CLI](#install-the-cli) covers, so neither a Helm chart nor a Compose file applies to installing Zarf the program; it publishes no official chart or Compose file for itself. What Zarf deploys into Kubernetes is the init package and the packages you build, and the commands for that are Zarf's own, not `helm install` or `kubectl apply` run by hand. Internally the init package's components are Helm charts bundled inside the Zarf binary, but you never invoke Helm yourself; `zarf init` and `zarf package deploy` are the supported path, and the rest of this manual is their detail.

Prepare the cluster once. This deploys the in-cluster registry and the Zarf Agent, the init package covered in full in [Initialize a Cluster](#initialize-a-cluster) below:

```console
$ zarf init --confirm
```

Deploy a built package into the initialized cluster, covered in full in [Deploy Packages](#deploy-packages) below:

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst --confirm
```

Confirm what is deployed:

```console
$ zarf package list
```

## Initialize a Cluster

`zarf init` deploys the init package into the cluster your current kubeconfig context points at. Run it once per cluster, before any other deploy. Zarf always acts on the active context, so check it first.

Show the active context:

```console
$ zarf tools kubectl config current-context
```

Initialize with the default components (registry and agent):

```console
$ zarf init --confirm
```

Initialize with the optional Gitea Git server as well, for GitOps tools that need a Git source on the far side:

```console
$ zarf init --components=git-server --confirm
```

On a bare edge host with no cluster yet, the optional `k3s` component installs a single-node K3s cluster on the host and initializes it in the same run. It must run as root, not through `sudo`, so open a root shell first:

```console
$ sudo -i
```

In the root shell, initialize with K3s:

```console
$ zarf init --components=k3s --confirm
```

### Configure the Init Package With Values

From v1.0 the init package takes **values**, not variables or dedicated flags. Values are grouped under `registry`, `agent`, `gitServer`, and `k3s`. The `--storage-class` flag was removed in v1.0; set the storage class through values instead. New installs use the cluster's default storage class.

Write the values you need:

```yaml
# init-values.yaml
registry:
  persistence:
    size: 40Gi
    storageClass: fast
gitServer:
  persistence:
    storageClass: fast
```

Initialize with them:

```console
$ zarf init --values init-values.yaml --confirm
```

Set one value from the command line instead:

```console
$ zarf init --set-values registry.persistence.size=40Gi --confirm
```

### Use an External Registry

Use a registry you already run, such as Harbor, instead of the in-cluster one. Zarf skips the registry components and the agent rewrites images to point there:

```console
$ zarf init --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

A pull-only credential is optional; without `--registry-pull-username` and `--registry-pull-password`, Zarf uses the push credential for pulls too. On later `zarf init` runs, these values come from the saved cluster state and the flags are ignored; change them with `zarf tools update-creds`.

### Carry the Init Package Into an Air Gap

`zarf init` looks for `zarf-init-<arch>-<version>.tar.zst` in the current directory, then in the directory holding the `zarf` binary. Offline, it cannot download one, so you carry it in with the binary.

On the connected side, download the init package that matches the CLI version:

```console
$ zarf tools download-init -o .
```

Verify it before carrying it. Release init packages are signed with keyless Sigstore signing in the project's GitHub Actions release workflow:

```console
$ zarf package verify zarf-init-amd64-v1.1.0.tar.zst --certificate-identity "https://github.com/zarf-dev/zarf/.github/workflows/release.yml@refs/tags/v1.1.0" --certificate-oidc-issuer "https://token.actions.githubusercontent.com"
```

On the far side, with the tarball beside the binary, initialize:

```console
$ zarf init --confirm
```

Print the credentials init generated for the registry, agent, and Git server:

```console
$ zarf tools get-creds
```

Print only the registry push credential:

```console
$ zarf tools get-creds registry
```

## Write a Package Definition

A package starts as a directory with a `zarf.yaml` in it. This v1beta1 definition packages one Helm chart, one extra manifest, and their image, plus an optional debugging component:

```yaml
apiVersion: zarf.dev/v1beta1                     # <1>
kind: ZarfPackageConfig
metadata:
  name: web-stack                                # <2>
  version: 1.0.0
values:
  files:
    - values.yaml                                # <3>
components:
  - name: core                                   # <4>
    charts:
      - name: podinfo
        namespace: web
        helmRepository:                          # <5>
          url: https://stefanprodan.github.io/podinfo
          name: podinfo
          version: 6.4.0
        valuesFiles:
          - path: chart-values.yaml
        values:
          - sourcePath: ".site.message"          # <6>
            targetPath: ".ui.message"
    manifests:
      - name: extras
        namespace: web
        enableTemplating: true                   # <7>
        files:
          - configmap.yaml
    images:
      - name: ghcr.io/stefanprodan/podinfo:6.4.0 # <8>
  - name: debug-tools
    optional: true                               # <9>
    images:
      - name: docker.io/library/busybox:1.37.0
```

- `<1>` Selects the v1beta1 schema. Without this line Zarf reads the file as v1alpha1.
- `<2>` The package name becomes part of the tarball file name.
- `<3>` Default package values, in a file beside `zarf.yaml`. Deploy-time values override them.
- `<4>` Components deploy in the order listed.
- `<5>` Each chart has exactly one source: `helmRepository`, `oci`, `git`, or `local`. Zarf downloads it at create time and carries it inside the package.
- `<6>` Maps the package value `.site.message` onto the chart value `.ui.message`.
- `<7>` Opts this manifest into Go templating, so `{{ .Values.site.message }}` in `configmap.yaml` is filled in at deploy time.
- `<8>` The image list is what crosses the air gap. An image not listed here does not exist on the far side. Images come from their registry; `source: daemon` takes one from the local Docker Engine (25.0.0 or later) instead.
- `<9>` In v1beta1, components are required unless marked `optional: true`.

The matching `values.yaml`:

```yaml
site:
  message: "Hello from the far side"
```

A template in a manifest reads the value with Go template syntax:

```yaml
# configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: site
data:
  message: "{{ .Values.site.message }}"
```

### Reading Older v1alpha1 Definitions

Most existing packages still use v1alpha1. The differences you meet first: `required: true` instead of `optional`, chart `url` and `version` at the top level of the chart entry, `images` as plain strings, `variables` with `###ZARF_VAR_NAME###` placeholders instead of values, and `###ZARF_PKG_TMPL_NAME###` create-time templates filled with `zarf package create --set`. The v1beta1 schema rejects `variables` and `required` outright.

Convert a v1alpha1 definition; YAML comments and formatting are not preserved:

```console
$ zarf dev upgrade zarf.yaml > zarf-v1beta1.yaml
```

The converter refuses definitions that still use features v1beta1 removed (`variables`, `constants`, `dataInjections`, component `group`, `yolo`). Migrate those by hand first, following the Variables to Values guide listed in [Sources](#sources).

### Create-Time Templates

v1beta1 moves create-time templating into its own step. Name the definition `zarf.tpl.yaml`, write placeholders as `[[ .VERSION ]]`, and render it before building. Render with a value from the command line:

```console
$ zarf dev template --set VERSION=1.0.0
```

The command writes `zarf.gen.yaml` beside the template and validates it. Build from the rendered file:

```console
$ zarf package create zarf.gen.yaml --confirm
```

## Build Packages

Building happens on the connected side. Before building, make sure the image list is complete, because a missing image surfaces only on the far side, where you cannot fetch it.

List the images that the definition's charts and manifests reference:

```console
$ zarf dev find-images .
```

Show which manifest pulls in one specific image:

```console
$ zarf dev find-images . --why <image>
```

Lint the definition for schema errors and unpinned images:

```console
$ zarf dev lint .
```

Build the package:

```console
$ zarf package create . --confirm
```

Build for a different architecture than the build host:

```console
$ zarf package create . -a arm64 --confirm
```

Split the package into 500 MB parts for transfer media with a size limit:

```console
$ zarf package create . -m 500 --confirm
```

Skip SBOM generation when build time matters more than audit data:

```console
$ zarf package create . --skip-sbom --confirm
```

Build a differential package that carries only what changed since a previous build, which shrinks the transfer for small updates:

```console
$ zarf package create . --differential ./zarf-package-<name>-<arch>-<old-version>.tar.zst --confirm
```

The result is `zarf-package-<name>-<arch>-<version>.tar.zst` in the current directory, with SBOMs inside unless you skipped them.

## Inspect Packages

Inspect a package before you deploy it, especially one someone else built. Every inspect command works on a local tarball, an `oci://` reference, or (for most) the name of a deployed package.

Print a package's definition without unpacking it:

```console
$ zarf package inspect definition zarf-package-<name>-<arch>-<version>.tar.zst
```

List the images a package carries:

```console
$ zarf package inspect images zarf-package-<name>-<arch>-<version>.tar.zst
```

Render the Kubernetes manifests a package will apply:

```console
$ zarf package inspect manifests zarf-package-<name>-<arch>-<version>.tar.zst
```

Extract the SBOMs, for example to scan them with Trivy on the far side:

```console
$ zarf package inspect sbom zarf-package-<name>-<arch>-<version>.tar.zst --output ./sbom
```

List the packages deployed in the current cluster:

```console
$ zarf package list
```

## Deploy Packages

Deploying happens on the far side, against an initialized cluster. Zarf pushes the images into the cluster's registry, installs the charts and manifests, and records what it deployed in a Secret in the `zarf` namespace.

Deploy a package tarball:

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst --confirm
```

:::note
`--confirm` skips the reviews of the SBOM, the values, the optional components, and any breaking changes. Drop it when you deploy a package you did not build, and read what Zarf shows you.
:::

Choose optional components non-interactively; `*` globs and a leading `-` deselects:

```console
$ zarf package deploy <package.tar.zst> --components "debug-tools" --confirm
```

Override package values from a file:

```console
$ zarf package deploy <package.tar.zst> --values site-values.yaml --confirm
```

Override one value on the command line; booleans and integers are type-inferred:

```console
$ zarf package deploy <package.tar.zst> --set-values site.message="Maintenance tonight" --confirm
```

A v1alpha1 package takes variables instead, with `--set-variables NAME=value`. Older Zarf releases spelled that flag `--set`.

Give a slow cluster more time than the 15-minute default, and more than the default 3 attempts for image pushes and Helm operations:

```console
$ zarf package deploy <package.tar.zst> --timeout 30m --retries 5 --confirm
```

Deploy a split package by naming its first part; Zarf finds the rest in the same directory:

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst.part000 --confirm
```

Deploy over HTTPS; the SHA-256 checksum is required for remote tarballs:

```console
$ zarf package deploy https://packages.example.test/<package.tar.zst> --shasum <sha256> --confirm
```

## The Internal Registry and the Agent

This section explains how images reach pods on the far side, which is what you debug when a pull fails. `zarf package create` pulls every listed image into the tarball. `zarf package deploy` pushes them into the registry that `zarf init` set up (or your external one). The Zarf Agent then rewrites pod image references at admission to point at that registry. For tags that are not pinned to a digest, it appends a CRC32 hash of the original image name, so `ghcr.io/stefanprodan/podinfo:6.4.0` becomes `<registry>/stefanprodan/podinfo:6.4.0-zarf-298505108`. Same-named images from different source registries then cannot overwrite each other.

The agent mutates everything by default. To exclude a resource or a whole namespace, label it `zarf.dev/agent: ignore`. To make mutation opt-in instead, initialize with `--agent-mutation-policy labeled`; then only resources or namespaces labeled `zarf.dev/agent: mutate` are rewritten.

Open a tunnel to the in-cluster registry; the command prints the local address and keeps running:

```console
$ zarf connect registry
```

In a second terminal, log your local tooling in to it through the tunnel, using the push password from `zarf tools get-creds registry`:

```console
$ zarf tools registry login 127.0.0.1:<tunnel-port> -u zarf-push -p <password>
```

List the repositories in the Zarf registry:

```console
$ zarf tools registry catalog
```

List the tags in one repository:

```console
$ zarf tools registry ls 127.0.0.1:<tunnel-port>/<repository>
```

:::caution
Prune deletes image data from the registry. Images no deployed package references are removed, and they come back only by redeploying a package that carries them.
:::

Remove images no deployed package references:

```console
$ zarf tools registry prune --confirm
```

Push a package's images and repositories into infrastructure you run yourself, without deploying the package. This is how you feed a Harbor that serves clusters Zarf does not manage:

```console
$ zarf package mirror-resources <package.tar.zst> --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

Mirror only the images and skip Git repositories:

```console
$ zarf package mirror-resources <package.tar.zst> --images --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

## Publish and Pull From an OCI Registry

A package can live in an OCI registry (any registry that stores images, Harbor included) instead of on removable media. The `oci://` prefix marks the reference, and the registry needs a login first with `zarf tools registry login`.

Publish a built package:

```console
$ zarf package publish zarf-package-<name>-<arch>-<version>.tar.zst oci://registry.example.test/<project>
```

Deploy straight from the registry:

```console
$ zarf package deploy oci://registry.example.test/<project>/<name>:<version> --confirm
```

Pull the tarball back down for transfer or inspection:

```console
$ zarf package pull oci://registry.example.test/<project>/<name>:<version>
```

Initialize a cluster from the published v1beta1 init package:

```console
$ zarf init oci://ghcr.io/zarf-dev/packages/v1beta1/init:v1.1.0 --confirm
```

## Sign and Verify Packages

A signature lets the far side prove that a package came from you and did not change in transit. Zarf signs the package's `zarf.yaml`, which holds a checksum for every file in the package, and stores the signature inside the package as a Sigstore bundle, `zarf.bundle.sig`. Verification checks the signature and then every file against those checksums. Zarf uses Cosign underneath; [the Cosign manual](/docs/cosign/) explains keys, keyless signing, and trust roots in depth.

Generate a key pair (`cosign.key` and `cosign.pub`); the command prompts for a password:

```console
$ zarf tools gen-key
```

Sign at build time:

```console
$ zarf package create . --signing-key ./cosign.key --signing-key-pass <password> --confirm
```

Sign a package that is already built:

```console
$ zarf package sign zarf-package-<name>-<arch>-<version>.tar.zst --signing-key ./cosign.key
```

Verify a package explicitly; exit code 0 means valid:

```console
$ zarf package verify zarf-package-<name>-<arch>-<version>.tar.zst --key ./cosign.pub
```

Deploy only if the signature is valid:

```console
$ zarf package deploy <package.tar.zst> --key ./cosign.pub --verify=always --confirm
```

:::note
The default verification mode is `if-possible`: a signed package is checked when you supply a key, and an unsigned one deploys anyway. Set `--verify=always` wherever an unsigned package must not deploy. Cloud KMS keys (`awskms://`, `gcpkms://`, `azurekms://`, `hashivault://`) work anywhere a key path does, and `--keyless` signs with an OIDC identity instead of a key.
:::

## Connect to Services

Packages can expose services as named shortcuts; `zarf connect` opens a port-forward tunnel to one without you hunting for pod names.

List the shortcuts the deployed packages offer:

```console
$ zarf connect list
```

Tunnel to the in-cluster Git server:

```console
$ zarf connect git
```

Tunnel to a package-defined shortcut:

```console
$ zarf connect <connect-name>
```

Pin the local port instead of taking a random one:

```console
$ zarf connect <connect-name> --local-port 8080
```

Find shortcut names from the label Zarf uses:

```console
$ zarf tools kubectl get services -A -l zarf.dev/connect-name
```

The tunnel lives as long as the command runs; `Ctrl-C` closes it.

## Remove Packages and Zarf

Removal runs the package's remove actions and uninstalls its charts.

:::caution
Removing a package deletes the workloads it deployed. Data in PersistentVolumeClaims may survive, but the services stop.
:::

Remove a deployed package by name:

```console
$ zarf package remove <name> --confirm
```

Remove selected components only:

```console
$ zarf package remove <name> --components <component> --confirm
```

:::caution
`zarf destroy` removes the agent, the in-cluster registry with every image in it, and the Git server. Every deployed package breaks as soon as its pods need to pull an image again. Treat it as the last command you run against a cluster.
:::

Remove Zarf from the cluster:

```console
$ zarf destroy --confirm
```

## Upgrade Zarf in an Air Gap

The CLI and the init package are versioned together, and a mismatched pair is the most common upgrade failure. Upgrade both halves together, and everyone who deploys to the same cluster upgrades together.

:::caution
From v1.0, Zarf compresses the Secrets that record deployed packages. CLIs older than v1.0 cannot read them, so an old CLI fails against a cluster that a v1.x CLI has touched. Upgrade every operator's CLI before the first v1.x deploy to a shared cluster.
:::

Record what runs today:

```console
$ zarf version
```

On the connected side, fetch the init package that matches the new CLI:

```console
$ zarf tools download-init -v v<new-version> -o .
```

Carry the new `zarf` binary and the new `zarf-init-<arch>-v<new-version>.tar.zst` across together. Then re-initialize with the new binary. Init upgrades the registry and agent in place, reuses the registry mode and credentials saved in the cluster state, and leaves deployed packages alone:

```console
$ zarf init --confirm
```

A v1.x init package is configured with values. If your cluster was initialized with v1alpha1 variables, translate them using the migration guide attached to the init package:

```console
$ zarf package inspect documentation zarf-init-<arch>-v<new-version>.tar.zst --keys=migration
```

Confirm the agent and registry came back:

```console
$ zarf tools kubectl get pods -n zarf
```

Keep the old binary and old init package until the new pair has deployed one real package end to end.

## When It Breaks

### Init Package Missing on the Far Side

Symptom: `zarf init` on the disconnected host cannot find a local init package and offers to download one, which fails offline.

Check what is next to you:

```console
$ ls zarf-init-*
```

The file must match the CLI version and the cluster architecture. Fetch the right one on the connected side:

```console
$ zarf tools download-init -o .
```

Place it in the directory you run `zarf init` from, or beside the `zarf` binary; Zarf searches both.

### Pods Stuck in ImagePullBackOff After a Deploy

Symptom: the deploy completes or partly completes, then pods sit in `ImagePullBackOff` for an image that is not in the registry. The usual cause is an image referenced only at run time (by an operator, a Job, or chart logic that `zarf dev find-images` could not see when it rendered the templates), so it never entered the package.

Identify the image the cluster is trying to pull:

```console
$ zarf tools kubectl describe pod <pod> -n <namespace>
```

Check whether it is in the registry at all:

```console
$ zarf tools registry catalog
```

Add the missing image to the component's `images` list, rebuild on the connected side, carry the new package across, and deploy it again:

```console
$ zarf package create . --confirm
```

Catch these before shipping: deploy every new package once to a connected test cluster and compare the images it pulled with `zarf package inspect images`.

### Definition Fails Schema Validation

Symptom: `zarf package create` or `zarf dev lint` fails with errors such as `'variables' does not match any of the regexes` or `'required' does not match`.

Cause: the file declares `apiVersion: zarf.dev/v1beta1` but still uses v1alpha1 fields. v1beta1 has no `variables`, `constants`, or `required`; it uses `values` and `optional`.

Check which schema the file declares:

```console
$ grep apiVersion zarf.yaml
```

Either convert the fields (see [Reading Older v1alpha1 Definitions](#reading-older-v1alpha1-definitions)) or remove the `apiVersion` line to stay on v1alpha1 until you migrate.

### Registry Pushes Fail Mid-Deploy

Symptom: the image push phase of a deploy errors and retries, then the deploy dies, or pushes slow to a crawl and time out.

Check the registry pods:

```console
$ zarf tools kubectl get pods -n zarf
```

Check the registry volume claim and its size:

```console
$ zarf tools kubectl get pvc -n zarf
```

Retry with more patience:

```console
$ zarf package deploy <package.tar.zst> --retries 10 --timeout 30m --confirm
```

If the volume is full, prune unreferenced images and rerun the deploy. For a lasting fix, raise `registry.persistence.size` in the init values and run `zarf init` again:

```console
$ zarf tools registry prune --confirm
```

### Signature Verification Fails

Symptom: deploy or inspect of a signed package fails signature validation, or a package you expected to be checked deploys without any check.

Verify explicitly to separate a wrong key from a changed package:

```console
$ zarf package verify <package.tar.zst> --key ./cosign.pub
```

The wrong public key and a modified package fail the same way, so confirm the key pair first. With the right key, a failure means the package changed after signing: fetch a fresh copy and treat this one as suspect. If an unsigned package deployed without complaint, the mode was the default `if-possible`; set `--verify=always`. After a key rotation, re-sign the package with the new key:

```console
$ zarf package sign <package.tar.zst> --signing-key ./new-cosign.key --overwrite
```

### Architecture Mismatch

Symptom: the deploy refuses because the package architecture does not match the cluster nodes, or pods crash with `exec format error`.

Check what the package was built for:

```console
$ zarf package inspect definition <package.tar.zst>
```

Check what the nodes are:

```console
$ zarf tools kubectl get nodes -o jsonpath='{.items[*].status.nodeInfo.architecture}'
```

Rebuild for the right target:

```console
$ zarf package create . -a arm64 --confirm
```

The architecture is part of the file name, so a file named `zarf-package-web-stack-amd64-1.0.0.tar.zst` will not run on an arm64 edge host.

### Deploy Fails Before Any Component Runs

Symptom: the deploy fails immediately, unable to reach a cluster or to find Zarf's state in it.

Check which cluster the kubeconfig points at:

```console
$ zarf tools kubectl config current-context
```

Check whether that cluster was ever initialized:

```console
$ zarf tools kubectl get pods -n zarf
```

Switch to the intended context, or run `zarf init` if the cluster was never initialized. A laptop that talks to several clusters hits this first. If the error mentions reading package state after a CLI upgrade, see the caution in [Upgrade Zarf in an Air Gap](#upgrade-zarf-in-an-air-gap).

### Resuming After a Partial Deploy

Symptom: a deploy died partway: the transfer was interrupted, the cluster rebooted, or a later component failed after earlier ones landed.

See what Zarf recorded as deployed:

```console
$ zarf package list
```

Rerun the identical deploy command; image pushes and chart installs are safe to repeat:

```console
$ zarf package deploy <package.tar.zst> --confirm
```

If the package state is too damaged to converge, remove it and deploy fresh:

```console
$ zarf package remove <name> --confirm
```

## Quick Reference

| Task | Command |
| --- | --- |
| Show CLI version | `zarf version` |
| Fetch the matching init package | `zarf tools download-init -o .` |
| Initialize a cluster | `zarf init --confirm` |
| Initialize with init values | `zarf init --values init-values.yaml --confirm` |
| Initialize against an external registry | `zarf init --registry-url <host> --registry-push-username <u> --registry-push-password <p> --confirm` |
| Print generated credentials | `zarf tools get-creds` |
| Find images a definition needs | `zarf dev find-images .` |
| Lint a definition | `zarf dev lint .` |
| Convert v1alpha1 to v1beta1 | `zarf dev upgrade zarf.yaml > zarf-v1beta1.yaml` |
| Render a create-time template | `zarf dev template --set KEY=value` |
| Build a package | `zarf package create . --confirm` |
| Build for arm64, split into 500 MB parts | `zarf package create . -a arm64 -m 500 --confirm` |
| Show a package's definition | `zarf package inspect definition <pkg>` |
| List a package's images | `zarf package inspect images <pkg>` |
| Extract SBOMs | `zarf package inspect sbom <pkg> --output ./sbom` |
| Deploy | `zarf package deploy <pkg> --confirm` |
| Deploy with values | `zarf package deploy <pkg> --values <file> --set-values <key.path>=<value> --confirm` |
| Deploy only if signed | `zarf package deploy <pkg> --key cosign.pub --verify=always --confirm` |
| List deployed packages | `zarf package list` |
| Remove a package | `zarf package remove <name> --confirm` |
| Publish to OCI | `zarf package publish <pkg> oci://<host>/<project>` |
| Generate a signing key | `zarf tools gen-key` |
| Sign a package | `zarf package sign <pkg> --signing-key cosign.key` |
| Verify a package | `zarf package verify <pkg> --key cosign.pub` |
| Tunnel to the registry | `zarf connect registry` |
| Prune unreferenced images | `zarf tools registry prune --confirm` |
| Remove Zarf from a cluster | `zarf destroy --confirm` |

| Default or Limit | Value |
| --- | --- |
| Deploy `--timeout` | 15 minutes |
| Deploy `--retries` | 3 attempts |
| Verification mode `--verify` | `if-possible` |
| Init package search path | current directory, then the `zarf` binary's directory |
| Agent tag suffix | `-zarf-<crc32 of image name>` on non-digest tags |
| v1alpha1 support | warning now; opt-in flag from February 2027 (create) and March 2027 (deploy); ends May 2027 |

## Sources

- [Zarf documentation](https://docs.zarf.dev) (concepts, tutorials, and reference for v1.1.0)
- [Zarf v1.0.0 release page](https://docs.zarf.dev/v1.0/) (v1beta1 schema, v1alpha1 deprecation timeline, init values, removed `--storage-class`, compressed package state)
- [Migrating packages from v1alpha1 to v1beta1](https://docs.zarf.dev/best-practices/v1alpha1-to-v1beta1/) (field mappings, `zarf dev upgrade`, `zarf dev template`)
- [Variables to Values](https://docs.zarf.dev/best-practices/variables-to-values/) (migrating `###ZARF_VAR_###` variables to package values)
- [Package values reference](https://docs.zarf.dev/ref/package-values/) (`values.files`, `enableTemplating`, chart value mapping)
- [The init package](https://docs.zarf.dev/ref/init-package/) (registry, agent mutation and CRC32 suffix, init values, optional components)
- [Package signing](https://docs.zarf.dev/ref/package-signing/) (what is signed, `zarf.bundle.sig`, KMS and keyless signing)
- [Zarf CLI command reference](https://docs.zarf.dev/commands/zarf/) (flags and defaults for `init`, `package`, `dev`, `tools`, and `connect`)
- [Install Zarf](https://docs.zarf.dev/getting-started/install/) (Homebrew tap and release binaries)
- [Zarf releases](https://github.com/zarf-dev/zarf/releases) (v1.1.0 released 2026-12-03, v1.0.0 released 2026-11-10, init package verification identity)

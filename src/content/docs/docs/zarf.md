---
title: "Zarf Field Manual"
description: "Package Kubernetes software on a connected network, carry one file across an air gap, and deploy, sign, verify, and upgrade it on the far side."
sidebar:
  label: "Zarf"
  order: 49
---

Download the [Zarf PDF](/field-manuals/zarf.pdf) for offline use, the [EPUB](/field-manuals/epub/zarf.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#zarf-field-manual).

## About This Manual

This manual is for an operator who builds Zarf packages on a connected network and deploys them to a disconnected one. It leaves out custom init packages, published component imports, and the Go SDK. You need a working Kubernetes cluster and kubeconfig ([the Kubernetes manual](/docs/kubernetes/)) and a basic grasp of Helm charts ([the Helm manual](/docs/helm/)).

On 2026-12-12 its commands and flags were checked against the official documentation at [docs.zarf.dev](https://docs.zarf.dev) and the CLI reference at the v1.1.0 tag. It was written against **Zarf v1.1.0** (released 2026-12-03) and the **v1beta1** package schema that became the default in v1.0.0 (released 2026-11-10). The proxy registry mode and default NodePort details were updated 2026-12-14 against the v1.1.0 source.

## What It Is

Zarf is an open source package manager for delivering Kubernetes software into an air gap: a network with no route to the internet. A normal cluster pulls images from Docker Hub, charts from a Helm repository, and code from GitHub at the moment it needs them. A disconnected cluster cannot, so every one of those pulls fails.

Zarf moves all of those pulls to build time. This manual calls the network with internet access the **connected side** and the disconnected network the **far side**. On the connected side, `zarf package create` reads a definition file, `zarf.yaml`, and downloads every chart, manifest, image, and Git repository it names into one compressed file, the **package**. You carry that one file across the gap on whatever media you have ([the Moving Data manual](/docs/moving_data/) covers checksummed transfer). On the far side, `zarf package deploy` installs it without internet access. The deploying host and the cluster still need their local connections: the Kubernetes API, the in-cluster registry, and any other internal service the package uses.

The rest of the manual depends on five ideas:

- **Package**: one `.tar.zst` file named `zarf-package-<name>-<arch>-<version>.tar.zst`, holding the definition, the images, the charts, and an SBOM (software bill of materials, a list of every library inside each image).
- **Component**: a named group of resources inside a package. A package deploys its components in order. You can skip optional components at deploy time.
- **Init package**: a special package you deploy once per cluster with `zarf init`. It installs an in-cluster image registry, the Zarf Agent, and optionally a Git server, so the cluster has somewhere local to pull from.
- **Zarf Agent**: a Kubernetes mutating admission webhook (a hook that edits objects as the API server accepts them). It rewrites every pod's image reference from `ghcr.io/...` to the in-cluster registry, so unmodified charts work offline.
- **Package values**: structured configuration you set at deploy time, such as a domain name or a replica count, without rebuilding the package.

A concrete example: a team packages a web application chart and its two images on a laptop at the office. They copy the 400 MB package to a USB drive, plug it into a jump host inside the isolated site, and run one deploy command. The cluster there pulls every image from its own registry and never contacts `ghcr.io`. The figure shows that path end to end.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/zarf-light.svg" alt="Zarf in three lanes: the connected side, the air gap, and the far side. On the connected side, zarf package create on a build machine pulls the images, Helm charts, and Git repositories that zarf.yaml names from the internet and writes them into one package file, a .tar.zst. That file is the only thing that crosses the air gap, carried by hand to a jump host on the far side. There, zarf package deploy pushes the images into the in-cluster registry that zarf init set up, and installs the charts through the Kubernetes API server. As each pod is created, the API server calls the Zarf Agent, a mutating webhook that rewrites the pod's image references to the in-cluster registry. The kubelet then pulls every image from that registry, and nothing on the far side contacts the internet." width="760" height="416" loading="lazy" />
  <img class="fig-d" src="/diagrams/zarf-dark.svg" alt="" aria-hidden="true" width="760" height="416" loading="lazy" />
  <figcaption>Every internet pull happens on the connected side, at build time, and only the package file crosses the gap. On the far side, deploy pushes the images into the in-cluster registry, the Zarf Agent points each new pod at it, and the kubelet pulls from there.</figcaption>
</figure>

Zarf handles packaging and delivery. When the far side needs a long-lived, multi-team registry with replication, scanning, quotas, and access control, run [Harbor](/docs/harbor/) there and point `zarf init` at it as an external registry. When you deliver a whole platform as several packages, [the UDS manual](/docs/uds/) covers bundles, which group Zarf packages into one deployable unit. For signing concepts beyond Zarf's own commands, see [the Cosign manual](/docs/cosign/). For scanning the SBOMs and images a package carries, see [the Trivy manual](/docs/trivy/).

### Two Definition Formats

Zarf v1.0 introduced a new format for `zarf.yaml`, so you meet two formats in practice:

- **v1beta1**: the definition starts with `apiVersion: zarf.dev/v1beta1`. This is the format this manual teaches.
- **v1alpha1**: the definition has no `apiVersion` line. Most existing repositories still use it.

v1alpha1 is deprecated. Create-time commands will need `--features=v1alpha1=true` from February 2027, deploy-time commands from March 2027, and support ends in May 2027. [Read Older Definitions That Use v1alpha1](#read-older-definitions-that-use-v1alpha1) shows how to convert one.

## Install the CLI

Zarf is one statically compiled binary with no runtime dependencies. Install it on the connected build machine and on the machine that runs deploys on the far side.

Install with Homebrew on macOS or Linux:

```console
$ brew install zarf-dev/tap/zarf
```

On a host without Homebrew, download the release binary for your platform (here Linux on x86-64):

```console
$ curl -LO https://github.com/zarf-dev/zarf/releases/download/v1.1.0/zarf_v1.1.0_Linux_amd64
```

Download the checksum file published with the release. It lets you confirm the download is complete and unchanged:

```console
$ curl -LO https://github.com/zarf-dev/zarf/releases/download/v1.1.0/checksums.txt
```

Check the binary against it. The matching line must say `OK`:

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

Zarf bundles the tools it relies on, so `zarf tools kubectl`, `zarf tools helm`, and `zarf tools registry` work on a far-side host that has nothing else installed. `zarf tools registry` wraps crane, a command-line client that lists, copies, and deletes images in a registry.

## Deploy Zarf

Zarf has no server of its own to install. The `zarf` binary is the whole product, and it deploys two kinds of package into a cluster: the init package, once per cluster, and then your own packages. You do not run `helm install` or `kubectl apply` for either one. The packages hold Helm charts, and Zarf installs them for you. The three commands below show the whole lifecycle; the sections after this one explain each step.

Commands that build, deploy, or remove a package stop and ask you to confirm. The examples in this manual add `--confirm` to those commands. It answers yes to the prompts so the command runs without stopping.

Prepare the cluster once. This deploys the in-cluster registry and the Zarf Agent, as [Initialize a Cluster](#initialize-a-cluster) explains:

```console
$ zarf init --confirm
```

Deploy a built package into the initialized cluster, as [Deploy Packages](#deploy-packages) explains:

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst --confirm
```

Confirm what is deployed:

```console
$ zarf package list
```

## Initialize a Cluster

`zarf init` deploys the init package into the cluster. It gives the cluster a local registry to pull images from and the agent that points pods at it. Run it once per cluster, before any other deploy. Zarf always acts on the cluster your current kubeconfig context points at, so check the context first.

Show the active context:

```console
$ zarf tools kubectl config current-context
```

Initialize with the default components (registry and agent):

```console
$ zarf init --confirm
```

Initialize with the optional Gitea Git server as well. Gitea is a small self-hosted Git server. You need it when GitOps tools such as [Argo CD](/docs/argocd/) or [Flux](/docs/flux/) must read their configuration from a Git repository on the far side:

```console
$ zarf init --components=git-server --confirm
```

On a bare edge host with no cluster yet, the optional `k3s` component installs K3s, a single-binary Kubernetes distribution, as a single-node cluster on the host and initializes it in the same run. It must run as root, not through `sudo`, so open a root shell first:

```console
$ sudo -i
```

In the root shell, initialize with K3s:

```console
$ zarf init --components=k3s --confirm
```

### Configure the Init Package With Values

From v1.0 the init package takes **values**, not variables or dedicated flags. Values are grouped under `registry`, `agent`, `gitServer`, and `k3s`. The `--storage-class` flag was removed in v1.0, so set the storage class through values instead. New installs use the cluster's default storage class.

Write the values you need, for example a larger registry volume on a faster storage class:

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

You can use a registry you already run, such as Harbor, instead of the in-cluster one. Zarf then skips the registry components, and the agent rewrites images to point at your registry:

```console
$ zarf init --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

A pull-only credential is optional. Without `--registry-pull-username` and `--registry-pull-password`, Zarf uses the push credential for pulls too. Zarf saves these settings in its cluster state, a record Zarf keeps in the `zarf` namespace, so later `zarf init` runs ignore the flags. Change the credentials with `zarf tools update-creds`.

### Carry the Init Package Into an Air Gap

`zarf init` needs the init package file, `zarf-init-<arch>-<version>.tar.zst`. It looks in the current directory, then in the directory that holds the `zarf` binary. Offline, it cannot download one, so you carry it in with the binary.

On the connected side, download the init package that matches the CLI version:

```console
$ zarf tools download-init -o .
```

Verify it before you carry it. The project signs release init packages with keyless Sigstore signing: the signature is tied to the identity of the project's GitHub Actions release workflow instead of a long-lived key. The two flags name the identity and issuer you expect, and exit code 0 means the package is genuine:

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

With a cluster ready, you write the package. A package starts as a directory with a `zarf.yaml` in it, and that file lists everything the package must carry across the gap. This v1beta1 definition packages one Helm chart, one extra manifest, and their image, plus an optional debugging component:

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
          - path: chart-values.yaml              # <6>
        values:
          - sourcePath: ".site.message"          # <7>
            targetPath: ".ui.message"
    manifests:
      - name: extras
        namespace: web
        enableTemplating: true                   # <8>
        files:
          - configmap.yaml
    images:
      - name: ghcr.io/stefanprodan/podinfo:6.4.0 # <9>
  - name: debug-tools
    optional: true                               # <10>
    images:
      - name: docker.io/library/busybox:1.37.0
```

- `<1>` Selects the v1beta1 schema. Without this line Zarf reads the file as v1alpha1.
- `<2>` The package name becomes part of the tarball file name.
- `<3>` Default package values, in a file beside `zarf.yaml`. Deploy-time values override them.
- `<4>` Components deploy in the order listed.
- `<5>` Each chart has exactly one source: `helmRepository`, `oci`, `git`, or `local`. Zarf downloads it at create time and carries it inside the package.
- `<6>` A Helm values file for the chart, in a file beside `zarf.yaml`. Zarf carries it inside the package, so its settings are fixed at build time. Use it for chart settings the deployer never changes.
- `<7>` Maps the package value `.site.message` onto the chart value `.ui.message`.
- `<8>` Turns on Go templating for this manifest. Zarf replaces `{{ .Values.site.message }}` in `configmap.yaml` with the package value at deploy time.
- `<9>` The image list is what crosses the air gap. An image not listed here does not exist on the far side. Zarf pulls each image from its registry; `source: daemon` takes it from the local Docker Engine (25.0.0 or later) instead.
- `<10>` In v1beta1, components are required unless marked `optional: true`.

The matching `values.yaml` holds the package values that a deployer can override:

```yaml
site:
  message: "Hello from the far side"
```

The matching `chart-values.yaml` holds the fixed chart setting, here two replicas of podinfo:

```yaml
replicaCount: 2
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

### Read Older Definitions That Use `v1alpha1`

You will open v1alpha1 definitions in most existing repositories. These are the differences you meet first:

- `required: true` instead of `optional`.
- Chart `url` and `version` at the top level of the chart entry.
- `images` as plain strings.
- `variables` with `###ZARF_VAR_NAME###` placeholders instead of values.
- `###ZARF_PKG_TMPL_NAME###` create-time templates, filled with `zarf package create --set`.

The v1beta1 schema rejects `variables` and `required` outright.

Convert a v1alpha1 definition. The converter does not keep YAML comments or formatting:

```console
$ zarf dev upgrade zarf.yaml > zarf-v1beta1.yaml
```

The converter refuses definitions that still use features v1beta1 removed (`variables`, `constants`, `dataInjections`, component `group`, `yolo`). Migrate those by hand first, following the Variables to Values guide listed in [Sources](#sources).

### Create-Time Templates

A create-time template fills in a value when you build the package, not when you deploy it. Use it for things that change with every build, such as a version number from your CI pipeline, so one definition file builds many releases. v1beta1 makes this its own step: name the definition `zarf.tpl.yaml`, write placeholders as `[[ .VERSION ]]`, and render it before you build.

Render with a value from the command line:

```console
$ zarf dev template --set VERSION=1.0.0
```

The command writes `zarf.gen.yaml` beside the template and validates it. Build from the rendered file:

```console
$ zarf package create zarf.gen.yaml --confirm
```

## Build Packages

You build on the connected side. Before you build, make sure the image list is complete. A missing image shows up only on the far side, where you cannot fetch it.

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

The result is `zarf-package-<name>-<arch>-<version>.tar.zst` in the current directory, with SBOMs inside unless you skip them. Zarf keeps downloaded images in a cache, `~/.zarf-cache` by default, so later builds of the same images are faster.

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

Build a differential package, which leaves out the images and Git repositories that a previous package already carries, when they are pinned to a specific version or digest. The new package must have a higher version than the previous one. It shrinks the transfer for small updates. Deploy it only to a cluster where the previous package is already deployed, because the shared images are not inside it:

```console
$ zarf package create . --differential ./zarf-package-<name>-<arch>-<old-version>.tar.zst --confirm
```

## Inspect Packages

Inspect a package before you deploy it, especially one someone else built. Every inspect command works on a local tarball or an `oci://` reference, and most also accept the name of a deployed package.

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

You deploy on the far side, against an initialized cluster. Zarf pushes the images into the cluster's registry, installs the charts and manifests, and records what it deployed in a Secret in the `zarf` namespace.

A component can also run **actions**: arbitrary shell commands that its definition declares for create, deploy or remove time, under `onCreate`, `onDeploy` and `onRemove`. Deploy actions run on the deploying host with the same access as the `zarf` binary, so they can change things outside the cluster. Read them in the output of `zarf package inspect definition` before you deploy a package you did not write.

Deploy a package tarball:

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst --confirm
```

:::note
`--confirm` skips the reviews of the SBOM, the values, the optional components, and any breaking changes. Drop it when you deploy a package you did not build, and read what Zarf shows you.
:::

Choose optional components without a prompt. The list accepts `*` as a wildcard, and a leading `-` deselects a component:

```console
$ zarf package deploy <package.tar.zst> --components "debug-tools" --confirm
```

Override package values from a file:

```console
$ zarf package deploy <package.tar.zst> --values site-values.yaml --confirm
```

Override one value on the command line. Zarf reads `true`, `false`, and whole numbers as booleans and integers, and everything else as a string:

```console
$ zarf package deploy <package.tar.zst> --set-values site.message="Maintenance tonight" --confirm
```

A v1alpha1 package takes variables instead, with `--set-variables NAME=value`. Older Zarf releases spelled that flag `--set`.

Zarf waits for every resource to become ready, gives up after 15 minutes by default, and makes 3 attempts at image pushes, Git pushes, and Helm operations that fail once and can succeed on a second try. Give a slow cluster more time and more attempts:

```console
$ zarf package deploy <package.tar.zst> --timeout 30m --retries 5 --confirm
```

Deploy a split package by naming its first part. Zarf finds the other parts in the same directory:

```console
$ zarf package deploy zarf-package-<name>-<arch>-<version>.tar.zst.part000 --confirm
```

Deploy from an HTTPS URL. Remote tarballs require the SHA-256 checksum, so Zarf can confirm the download:

```console
$ zarf package deploy https://packages.example.test/<package.tar.zst> --shasum <sha256> --confirm
```

### Deploy a Newer Version of a Package

To upgrade an application, deploy the newer package with the same command you used for the first version. Zarf finds the existing Helm releases and runs a Helm upgrade instead of an install. If an upgrade fails, Zarf rolls the chart back to its last successful release and deletes resources the failed attempt created.

Helm upgrades do not change CustomResourceDefinitions (CRDs, the schemas that add new object kinds to Kubernetes). If the new chart version changes its CRDs, apply them yourself first, as [the Helm manual](/docs/helm/#new-crds-never-appear-after-an-upgrade) shows.

## The Internal Registry and the Agent

This section explains how images reach pods on the far side. It is what you debug when a pull fails. The path has three steps:

1. `zarf package create` pulls every listed image into the tarball.
2. `zarf package deploy` pushes them into the registry that `zarf init` set up (or your external one).
3. When a pod is created, the Zarf Agent rewrites its image references to point at that registry.

For tags that are not pinned to a digest, the agent also appends a CRC32 hash (a short checksum) of the original image name to the tag. For example, `ghcr.io/stefanprodan/podinfo:6.4.0` becomes `<registry>/stefanprodan/podinfo:6.4.0-zarf-298505108`. Same-named images from different source registries then cannot overwrite each other. To see the image a pod asked for before the rewrite, read the pod's `zarf.dev/original-image-<container-name>` annotation.

The agent rewrites only at creation. Pods that already exist keep their old image references until they are recreated.

The default mutation policy, `all`, mutates everything. To exclude a resource or a whole namespace, label it `zarf.dev/agent: ignore`. To make mutation opt-in instead, initialize with `--agent-mutation-policy labeled`. Then the agent rewrites only resources or namespaces labeled `zarf.dev/agent: mutate`. A label on a resource always wins over a label on its namespace.

`zarf init` labels every namespace that already exists with `zarf.dev/agent: ignore`, because Zarf cannot know that those namespaces' images are in its registry. Deploy packages into namespaces the package creates, or relabel an existing namespace as shown in [When It Breaks](#pods-stuck-in-imagepullbackoff-after-a-deploy).

Open a tunnel to the in-cluster registry. The command prints the local address and keeps running:

```console
$ zarf connect registry
```

In a second terminal, log your local tools in to the registry through the tunnel, using the push password from `zarf tools get-creds registry`:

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
Prune deletes image data from the registry. It removes images that no deployed package references, and they come back only when you redeploy a package that carries them.
:::

Remove images no deployed package references:

```console
$ zarf tools registry prune --confirm
```

Push a package's images and repositories into infrastructure you run yourself, without deploying the package. Use this to feed a Harbor that serves clusters Zarf does not manage:

```console
$ zarf package mirror-resources <package.tar.zst> --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

Mirror only the images and skip Git repositories:

```console
$ zarf package mirror-resources <package.tar.zst> --images --registry-url registry.example.test --registry-push-username <user> --registry-push-password <password> --confirm
```

## Publish and Pull From an OCI Registry

Removable media is not the only way to move a package. A package can also live in an OCI registry: any registry that follows the Open Container Initiative (OCI) format for images, Harbor included. This suits sites where a registry on the far side receives transfers, or where several sites pull the same release. The `oci://` prefix marks the reference. Log in to the registry first with `zarf tools registry login`.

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

A signature lets the far side prove that a package came from you and did not change in transit. Zarf signs the package's `zarf.yaml`, which holds a checksum for every file in the package. It stores the signature inside the package as a Sigstore bundle, `zarf.bundle.sig`. Verification checks the signature, then checks every file against those checksums. Zarf uses Cosign underneath; [the Cosign manual](/docs/cosign/) explains keys, keyless signing, and trust roots in depth.

Generate a key pair (`cosign.key` and `cosign.pub`). The command prompts for a password that protects the private key:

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

Verify a package explicitly. Exit code 0 means the signature and every file are valid:

```console
$ zarf package verify zarf-package-<name>-<arch>-<version>.tar.zst --key ./cosign.pub
```

Deploy only if the signature is valid:

```console
$ zarf package deploy <package.tar.zst> --key ./cosign.pub --verify=always --confirm
```

:::note
The default verification mode is `if-possible`: Zarf checks a signed package when you supply a key, and an unsigned package deploys anyway. Set `--verify=always` wherever an unsigned package must not deploy. Cloud KMS (key management service) keys (`awskms://`, `gcpkms://`, `azurekms://`, `hashivault://`) work anywhere a key path does. `--keyless` signs with an OIDC (OpenID Connect) login identity instead of a key.
:::

## Connect to Services

After a deploy, you often need to reach a service inside the cluster, for example a web interface or the registry. A package can name its services as shortcuts. `zarf connect` opens a port-forward tunnel (a local port that relays traffic to the service) to one of them, so you do not need to look up pod or service names.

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

The tunnel stays open while the command runs. Press `Ctrl-C` to close it.

## Remove Packages and Zarf

When an application is no longer needed, remove its package. Removal runs the package's `onRemove` actions and uninstalls its charts.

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
`zarf destroy` removes the agent, the in-cluster registry with every image in it, and the Git server. Every deployed package breaks as soon as its pods need to pull an image again. Run it only when you are retiring Zarf from the cluster.
:::

Remove Zarf from the cluster:

```console
$ zarf destroy --confirm
```

## Upgrade Zarf in an Air Gap

Upgrading Zarf itself means replacing two things: the `zarf` CLI and the init package in the cluster. They are versioned together, and a mismatched pair causes upgrade failures, so check both versions when an upgrade fails. Upgrade both together. Everyone who deploys to the same cluster upgrades at the same time.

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

Carry the new `zarf` binary and the new `zarf-init-<arch>-v<new-version>.tar.zst` across together. Then run init again with the new binary. Init upgrades the registry and agent in place, reuses the registry mode and credentials saved in the cluster state, and leaves deployed packages alone:

```console
$ zarf init --confirm
```

A v1.x init package is configured with values. If you initialized the cluster with v1alpha1 variables, translate them using the migration guide attached to the init package:

```console
$ zarf package inspect documentation zarf-init-<arch>-v<new-version>.tar.zst --keys=migration
```

Confirm the agent and registry came back:

```console
$ zarf tools kubectl get pods -n zarf
```

Keep the old binary and old init package until the new pair has deployed one real package end to end.

## When It Breaks

Each entry starts with what you see, then gives the likely causes, the command that tells them apart, and the fix.

### Deploy Fails Before Any Component Runs

Symptom: the deploy fails immediately, unable to reach a cluster or to find Zarf's state in it.

Causes to check: the kubeconfig points at the wrong cluster, which is easy to do on a laptop that has contexts for several clusters, or the cluster was never initialized.

Check which cluster the kubeconfig points at:

```console
$ zarf tools kubectl config current-context
```

Check whether that cluster was ever initialized:

```console
$ zarf tools kubectl get pods -n zarf
```

Fix: switch to the intended context, or run `zarf init` if the cluster was never initialized. If the error mentions reading package state after a CLI upgrade, an operator is using a CLI older than v1.0; see the caution in [Upgrade Zarf in an Air Gap](#upgrade-zarf-in-an-air-gap).

### `zarf init` Asks to Download the Init Package Offline

Symptom: `zarf init` on the disconnected host cannot find a local init package and offers to download one, which fails offline.

Cause: the init package is missing, is in another directory, or is for a different CLI version or architecture.

Check what is in the current directory:

```console
$ ls zarf-init-*
```

Fix: the file must match the CLI version and the cluster architecture. Fetch the right one on the connected side:

```console
$ zarf tools download-init -o .
```

Place it in the directory you run `zarf init` from, or beside the `zarf` binary. Zarf searches both.

### `zarf init` Stalls at the Seed Registry

Symptom: `zarf init` waits on the `zarf-seed-registry` component and then times out, and the registry pod in the `zarf` namespace cannot pull its image.

Cause: by default the registry runs in NodePort mode, where each node's kubelet pulls images from the registry through a NodePort on `127.0.0.1`. The default NodePort is 31999; `--registry-port` sets a different one. Clusters that use NFTables (the newer Linux packet filter) for that traffic, IPv6-only clusters, and firewalls that block traffic between nodes stop that connection.

List the pods in the `zarf` namespace:

```console
$ zarf tools kubectl get pods -n zarf
```

Read the events of the registry pod. A pull error for an image on `127.0.0.1:<port>` confirms the cause:

```console
$ zarf tools kubectl describe pod <registry-pod> -n zarf
```

Fix: allow the node-to-node traffic your network plugin needs (for example, UDP for VXLAN tunnels) and run init again. If the cluster cannot reach localhost NodePorts at all, use proxy mode, which sends registry traffic through a proxy on each node over mutual TLS. Proxy mode is an alpha feature in v1.1.0. On the first init, it also needs `--injector-image`, or init stops with `--injector-image is required for proxy registry mode when no previous proxy injector image is saved in cluster state`. The injector runs as a DaemonSet, so name an image that every node already has cached or can pull without Zarf's registry, such as the node's pause image. Later inits reuse the image saved in cluster state. Initialize in proxy mode:

```console
$ zarf init --registry-mode=proxy --injector-image=<image> --confirm
```

### Lint or Create Rejects `variables` or `required`

Symptom: `zarf package create` or `zarf dev lint` fails with errors such as `'variables' does not match any of the regexes` or `'required' does not match`.

Cause: the file declares `apiVersion: zarf.dev/v1beta1` but still uses v1alpha1 fields. v1beta1 has no `variables`, `constants`, or `required`; it uses `values` and `optional`.

Check which schema the file declares:

```console
$ grep apiVersion zarf.yaml
```

Fix: convert the fields (see [Read Older Definitions That Use v1alpha1](#read-older-definitions-that-use-v1alpha1)), or remove the `apiVersion` line to stay on v1alpha1 until you migrate.

### Build Runs Out of Disk Space

Symptom: `zarf package create` fails with `no space left on device` while it pulls images or writes the tarball.

Cause: a build needs room for the image cache (`~/.zarf-cache` by default), the temporary files in the system temporary directory, and the finished package. Large images fill a small disk fast.

Check how much space the cache uses:

```console
$ du -sh ~/.zarf-cache
```

Fix: clear the cache if it holds images from old builds:

```console
$ zarf tools clear-cache
```

Or put the cache and the temporary files on a larger disk:

```console
$ zarf package create . --cache /mnt/<large-disk>/zarf-cache --tmpdir /mnt/<large-disk>/tmp --confirm
```

### Pods Stuck in ImagePullBackOff After a Deploy

Symptom: the deploy completes or partly completes, then pods sit in `ImagePullBackOff`.

Causes, most likely first:

1. The image was never in the package. An operator, a Job, or chart logic referenced it only at run time, so `zarf dev find-images` could not see it when it rendered the templates.
2. The agent did not rewrite the pod. The namespace existed before `zarf init` and carries `zarf.dev/agent: ignore`, or the cluster uses the `labeled` mutation policy and the namespace has no `mutate` label.

Read the pod's events. The failed pull names the image and the error:

```console
$ zarf tools kubectl describe pod <pod> -n <namespace>
```

Print the images the pod is trying to pull, including init containers:

```console
$ zarf tools kubectl get pod <pod> -n <namespace> -o jsonpath='{.spec.initContainers[*].image}{"\n"}{.spec.containers[*].image}'
```

If the image still names its original registry, such as `ghcr.io`, the agent did not rewrite it (cause 2). If it names the Zarf registry with a `-zarf-` tag, the agent did rewrite it. That alone does not prove the image is missing: the pull error in the events tells you which. `manifest unknown` or `not found` points at a missing image or tag (cause 1); an authentication, TLS or connection error points at the path between the node and the registry, which [`zarf init` Stalls at the Seed Registry](#zarf-init-stalls-at-the-seed-registry) and [Image Pushes Fail or Slow Down During a Deploy](#image-pushes-fail-or-slow-down-during-a-deploy) cover. Repair that path instead of rebuilding.

For cause 1, check for the exact rewritten tag, not only the repository. With the registry tunnel from [The Internal Registry and the Agent](#the-internal-registry-and-the-agent) open, list the tags in the repository the pod names:

```console
$ zarf tools registry ls 127.0.0.1:<tunnel-port>/<repository>
```

Rebuild only after you confirm the tag the pod needs is absent. Add the missing image to the component's `images` list, rebuild on the connected side, carry the new package across, and deploy it again:

```console
$ zarf package create . --confirm
```

To catch these before shipping, deploy every new package once to a connected test cluster and compare the images it pulled with `zarf package inspect images`.

For cause 2, check the namespace labels:

```console
$ zarf tools kubectl get namespace <namespace> --show-labels
```

Label the namespace so the agent rewrites its pods:

```console
$ zarf tools kubectl label namespace <namespace> zarf.dev/agent=mutate --overwrite
```

The agent rewrites only new pods, so recreate the workload's pods:

```console
$ zarf tools kubectl rollout restart deployment/<name> -n <namespace>
```

### Image Pushes Fail or Slow Down During a Deploy

Symptom: the image push phase of a deploy errors and retries, then the deploy fails, or pushes slow down until they time out.

Cause: the registry pod is unhealthy, or its volume is full.

Check the registry pods:

```console
$ zarf tools kubectl get pods -n zarf
```

Check the registry volume claim and its size:

```console
$ zarf tools kubectl get pvc -n zarf
```

Fix: if the registry is healthy but slow, retry with more attempts and a longer timeout:

```console
$ zarf package deploy <package.tar.zst> --retries 10 --timeout 30m --confirm
```

If the volume is full, prune unreferenced images and run the deploy again. For a lasting fix, raise `registry.persistence.size` in the init values and run `zarf init` again:

```console
$ zarf tools registry prune --confirm
```

### Deploy Waits Then Times Out

Symptom: images push and charts install, then the deploy waits on a component and fails after 15 minutes.

Cause: Zarf waits for every resource in each chart to become ready. A pod that never becomes ready (crashing, `Pending` on storage, or failing to pull an image) holds the deploy until the timeout. A failed upgrade then rolls back.

List the pods in the component's namespace:

```console
$ zarf tools kubectl get pods -n <namespace>
```

Read the recent events in that namespace:

```console
$ zarf tools kubectl get events -n <namespace> --sort-by=.lastTimestamp
```

Fix: repair what the events show, then deploy again. For image pulls, see [Pods Stuck in ImagePullBackOff After a Deploy](#pods-stuck-in-imagepullbackoff-after-a-deploy). Raise `--timeout` only when the pods are progressing but slow, for example on a small edge host.

### A Deploy Stopped Partway Through

Symptom: a deploy did not finish. The transfer was interrupted, the cluster rebooted, or a later component failed after earlier ones succeeded.

Cause: the components that finished are in the cluster and the rest are not, so the cluster holds part of the package.

See what Zarf recorded as deployed:

```console
$ zarf package list
```

Record which components completed. Before you retry, read the package's deployment actions and chart hooks:

```console
$ zarf package inspect definition <package.tar.zst>
```

Image pushes are safe to repeat, and charts that already exist get a Helm upgrade instead of a second install. Actions and hooks are different: they can run arbitrary commands, and running one twice can repeat a change outside the cluster. When they are safe to replay, run the identical deploy command again:

```console
$ zarf package deploy <package.tar.zst> --confirm
```

When they are not, follow the package's own recovery procedure for the partial changes. Removing the package and deploying it fresh is not a general repair: removal runs `onRemove` actions and chart hooks and can delete resources that hold data. Before you remove it, find which resources own persistent data and take the backup they need.

:::caution
The next command deletes the workloads the package deployed and runs its remove actions.
:::

Remove the package:

```console
$ zarf package remove <name> --confirm
```

### Deploy Rejects the Architecture or Pods Fail With `exec format error`

Symptom: the deploy refuses because the package architecture does not match the cluster nodes, or pods crash with `exec format error`.

Cause: the package was built for one CPU architecture (for example `amd64`) and the nodes run another (for example `arm64`).

Check what the package was built for:

```console
$ zarf package inspect definition <package.tar.zst>
```

Check what the nodes are:

```console
$ zarf tools kubectl get nodes -o jsonpath='{.items[*].status.nodeInfo.architecture}'
```

Fix: rebuild for the right target:

```console
$ zarf package create . -a arm64 --confirm
```

The architecture is part of the file name, so a file named `zarf-package-web-stack-amd64-1.0.0.tar.zst` does not run on an arm64 edge host.

### Signature Verification Fails

Symptom: deploy or inspect of a signed package fails signature validation, or a package you expected to be checked deploys without any check.

Causes: the wrong public key, a package that changed after signing, or the default verification mode.

Verify explicitly to separate a wrong key from a changed package:

```console
$ zarf package verify <package.tar.zst> --key ./cosign.pub
```

Fix: the wrong public key and a modified package fail the same way, so confirm the key pair first. With the right key, a failure means the package changed after signing: fetch a fresh copy and treat this one as suspect. If an unsigned package deployed without complaint, the mode was the default `if-possible`; set `--verify=always`. After a key rotation, sign the package again with the new key:

```console
$ zarf package sign <package.tar.zst> --signing-key ./new-cosign.key --overwrite
```

## Quick Reference

| Task | Command |
| --- | --- |
| Show CLI version | `zarf version` |
| Fetch the matching init package | `zarf tools download-init -o .` |
| Initialize a cluster | `zarf init --confirm` |
| Initialize with init values | `zarf init --values init-values.yaml --confirm` |
| Initialize against an external registry | `zarf init --registry-url <host> --registry-push-username <u> --registry-push-password <p> --confirm` |
| Initialize in proxy registry mode (first init) | `zarf init --registry-mode=proxy --injector-image=<image> --confirm` |
| Print generated credentials | `zarf tools get-creds` |
| Find images a definition needs | `zarf dev find-images .` |
| Lint a definition | `zarf dev lint .` |
| Convert v1alpha1 to v1beta1 | `zarf dev upgrade zarf.yaml > zarf-v1beta1.yaml` |
| Render a create-time template | `zarf dev template --set KEY=value` |
| Build a package | `zarf package create . --confirm` |
| Build for arm64, split into 500 MB parts | `zarf package create . -a arm64 -m 500 --confirm` |
| Clear the build cache | `zarf tools clear-cache` |
| Show a package's definition | `zarf package inspect definition <pkg>` |
| List a package's images | `zarf package inspect images <pkg>` |
| Extract SBOMs | `zarf package inspect sbom <pkg> --output ./sbom` |
| Deploy or upgrade | `zarf package deploy <pkg> --confirm` |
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
| Image cache `--cache` | `~/.zarf-cache` |
| Registry mode `--registry-mode` | `nodeport` on first init, then the mode saved in cluster state |
| Agent mutation policy `--agent-mutation-policy` | `all` |
| Agent tag suffix | `-zarf-<crc32 of image name>` on non-digest tags |
| v1alpha1 support | warning now; opt-in flag from February 2027 (create) and March 2027 (deploy); ends May 2027 |

## Sources

- [Zarf documentation](https://docs.zarf.dev) (concepts, tutorials, and reference for v1.1.0)
- [Zarf v1.0.0 release page](https://docs.zarf.dev/v1.0/) (v1beta1 schema, v1alpha1 deprecation timeline, init values, removed `--storage-class`, compressed package state)
- [Migrating packages from v1alpha1 to v1beta1](https://docs.zarf.dev/best-practices/v1alpha1-to-v1beta1/) (field mappings, `zarf dev upgrade`, `zarf dev template`)
- [Variables to Values](https://docs.zarf.dev/best-practices/variables-to-values/) (migrating `###ZARF_VAR_###` variables to package values)
- [Package values reference](https://docs.zarf.dev/ref/package-values/) (`values.files`, `enableTemplating`, chart value mapping)
- [The init package](https://docs.zarf.dev/ref/init-package/) (registry modes and their NodePort limits, agent mutation rules, namespace labels set at init, CRC32 suffix, init values, optional components)
- [Package create reference](https://docs.zarf.dev/ref/create/) (differential packages)
- [Create differential packages](https://docs.zarf.dev/tutorials/9-package-create-differential/) (what a differential package omits, the higher-version rule)
- [Package deploy reference](https://docs.zarf.dev/ref/deploy/) (Helm install versus upgrade, CRDs on upgrade, readiness wait, 15-minute timeout, rollback)
- [Package signing](https://docs.zarf.dev/ref/package-signing/) (what is signed, `zarf.bundle.sig`, KMS and keyless signing)
- [Zarf CLI command reference](https://docs.zarf.dev/commands/zarf/) (flags and defaults for `init`, `package`, `dev`, `tools`, and `connect`, including `--cache`, `--tmpdir`, and `--registry-mode`)
- [Install Zarf](https://docs.zarf.dev/getting-started/install/) (Homebrew tap and release binaries)
- [Zarf releases](https://github.com/zarf-dev/zarf/releases) (v1.1.0 released 2026-12-03, v1.0.0 released 2026-11-10, init package verification identity)

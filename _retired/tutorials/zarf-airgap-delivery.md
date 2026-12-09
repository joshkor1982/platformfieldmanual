---
title: Package an App for the Airgap with Zarf
description: Build one signed tarball that carries images, charts, and config across a gap and deploys with the network off.
sidebar:
  order: 2
  badge: { text: 'solid', variant: 'success' }
---

The airgap problem is simple to state: everything the target needs must arrive together,
verified, or the delivery fails at the worst possible moment. Zarf packages a Kubernetes
application (images, Helm charts, manifests, and files) into one tarball defined by one YAML
file, and deploys it on the far side with no internet. This build packages a real app, turns
the network off, and deploys it.

Commands verified against the Zarf documentation for v0.88.0. Terms used below: the *init
package* bootstraps a disconnected cluster with its own registry; the *agent* is a webhook
that rewrites image references to that registry, so workloads built for the connected world
run unmodified.

## Prerequisites

- A workstation with Docker or Podman running, and `k3d` installed to stand up throwaway
  clusters.
- The `zarf` binary installed (on macOS: `brew install zarf-dev/tap/zarf`; releases exist for
  Linux).
- Internet on the build side only. The deploy side of this tutorial runs with the network
  off, on purpose.

## Step 1: Create a cluster and initialize it

Create a scratch cluster:

```sh
k3d cluster create airgap-lab
```

Download the init package that matches your Zarf version:

```sh
zarf tools download-init
```

Initialize the cluster, which deploys the in-cluster registry and the agent:

```sh
zarf init --confirm
```

Verify the bootstrap by listing what now runs in the `zarf` namespace:

```sh
zarf tools kubectl get pods -n zarf
```

You want the registry and agent pods `Running`. This is the moment the cluster becomes
self-sufficient: from here on it can receive images without the internet.

## Step 2: Define the package

Create a directory with a file named `zarf.yaml`:

```yaml
kind: ZarfPackageConfig
metadata:
  name: podinfo
  version: 0.0.1
  description: Podinfo with a chart, a deploy-time variable, and a wait

variables:
  - name: UI_MESSAGE
    description: Banner text podinfo displays
    default: Delivered through the airgap
    prompt: true

components:
  - name: podinfo
    required: true
    charts:
      - name: podinfo
        url: https://stefanprodan.github.io/podinfo
        version: 6.10.1
        namespace: podinfo
        valuesFiles:
          - podinfo-values.yaml
    images:
      - ghcr.io/stefanprodan/podinfo:6.10.1
    actions:
      onDeploy:
        after:
          - wait:
              cluster:
                kind: Deployment
                name: podinfo
                namespace: podinfo
                condition: Available
```

Beside it, create `podinfo-values.yaml`, where the deploy-time variable lands:

```yaml
ui:
  message: "###ZARF_VAR_UI_MESSAGE###"
```

The split matters: what is identity gets baked at create time, what is site-specific stays a
deploy-time variable. Never route secrets through create-time templates; they land in the
artifact as plain text.

## Step 3: Let the tooling check your work

Ask Zarf which images the chart actually needs, instead of guessing:

```sh
zarf dev find-images .
```

Compare its output against your `images` list; a missing image here is an
`ImagePullBackOff` on the far side later. Then lint the definition against the schema:

```sh
zarf dev lint .
```

Fix what it flags before building. A definition error caught here costs seconds; the same
error on the far side of a gap costs a trip.

## Step 4: Create the package, signed

Generate a signing keypair (skip if you already manage one):

```sh
zarf tools gen-key
```

Build the package and sign it in the same step:

```sh
zarf package create . --signing-key cosign.key --confirm
```

The output is `zarf-package-podinfo-<arch>-0.0.1.tar.zst`: every image, the chart, your
values, and a software bill of materials, under one signature. Verify it immediately, because
an artifact you have not verified is an artifact you cannot trust after transfer:

```sh
zarf package verify zarf-package-podinfo-*.tar.zst --key cosign.pub
```

## Step 5: Cross the gap

In production this is where the tarball rides whatever crosses your boundary: approved
removable media, a one-way transfer, a replicated registry. In the lab, simulate the gap
honestly. Turn your Wi-Fi off now, and leave it off through the next step.

Verify the package again on "the far side," exactly as a receiving site must:

```sh
zarf package verify zarf-package-podinfo-*.tar.zst --key cosign.pub
```

Offline verification works: the trust material travels with the artifact and the binary. A
checksum would only catch truncation; the signature is what catches tampering.

## Step 6: Deploy with the network off

Deploy the package; answer the variable prompt when it appears:

```sh
zarf package deploy zarf-package-podinfo-*.tar.zst
```

The wait action holds until the Deployment reports `Available`, so a success here means the
app is actually up, not just applied. Verify the variable landed:

```sh
zarf tools kubectl get deploy podinfo -n podinfo
```

Then tunnel to the app without any ingress and see your banner message:

```sh
zarf connect list
```

Watching a laptop with no network stand up a working application is the moment this tool
clicks.

## Step 7: Break it on purpose

Prove you can recognize the classic airgap failure. Remove the `images` entry from
`zarf.yaml`, rebuild, deploy to a fresh cluster, and watch the pods sit in
`ImagePullBackOff`. Confirm the registry is missing the image:

```sh
zarf tools registry catalog
```

The pod's image reference points at the internal registry, and the original reference is
preserved in a `zarf.dev/original-image-*` annotation on the pod: that annotation is your
first stop when debugging any mutated workload. Restore the entry, rebuild, redeploy, and
watch it recover.

## What you now have

A repeatable path from "app that assumes the internet" to one signed tarball that deploys
with the network off, with verification on both sides of the gap, an SBOM riding inside, and
the failure mode you will actually meet rehearsed once in the lab. For recurring deliveries,
Zarf's `--differential` flag builds a package that omits what the last delivery already
carried. The signing discipline underneath is its own tutorial:
[Signed Artifacts with Cosign](/tutorials/cosign-signed-artifacts/).

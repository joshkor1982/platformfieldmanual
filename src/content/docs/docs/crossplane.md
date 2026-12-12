---
title: "Crossplane Field Manual"
description: "Turn a Kubernetes cluster into a control plane with Crossplane: install providers, manage cloud resources, build custom APIs with composite resources and composition functions, and offer them as claims."
sidebar:
  label: "Crossplane"
  order: 36
---

Download the [Crossplane PDF](/field-manuals/crossplane.pdf) for offline use, the [EPUB](/field-manuals/epub/crossplane.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#crossplane-field-manual).

## About This Manual

This manual covers Crossplane as a control plane add-on to Kubernetes: installing it, installing providers, managing individual managed resources, building a custom API with composite resources (XRs) and composition functions, offering that API as a namespaced resource or a claim, and running Crossplane through an upgrade and on a disconnected network. It leaves out writing a provider or a composition function in Go, Upbound's commercial control plane product, and a line-by-line migration from Crossplane v1. You need a disposable Kubernetes cluster and cluster administrator access; [the Kubernetes manual](/docs/kubernetes/) covers `kubectl` and the objects Crossplane extends, and [the Helm manual](/docs/helm/) covers chart repositories and values files. If you provision AWS resources in the examples, [the AWS manual](/docs/aws/) explains the account and IAM vocabulary.

It was written against **Crossplane 2.5.0** (released 2026-11-24) and its Helm chart, also versioned 2.5.0, with the **Crossplane CLI 2.5.0** for local rendering, **provider-kubernetes 1.4.1** (released 2026-10-08), **provider-aws-s3 2.10.0** (released 2026-11-20), and **function-patch-and-transform 0.11.3** (released 2026-11-24). Every version, API group and command was checked against the official Crossplane documentation, the Helm chart and the project's GitHub releases on 2026-12-12. Crossplane is a **Graduated** project of the Cloud Native Computing Foundation (CNCF), the foundation that also hosts Kubernetes; the CNCF's project page shows it moved to Graduated, its highest maturity level, on 2025-10-28. Crossplane 2.x is a major rework of Crossplane 1.x: composite resources are namespaced by default and claims are no longer the normal way to offer an API. This manual teaches the 2.x model and covers claims as the compatibility path for a cluster still running 1.x-style configuration.

## What It Is

A Kubernetes cluster already does one thing well: you declare an object, and a controller keeps reconciling reality to match it. Crossplane extends that same control loop to anything with an API, most often a cloud provider, by adding custom resources and controllers that call out to AWS, Azure, Google Cloud, or any other system with a provider. Where [Terraform](/docs/terraform/) computes a plan and applies it once per run, Crossplane runs as a long-lived set of controllers inside the cluster, continuously comparing the object you declared with the real resource and correcting drift the moment it appears.

Four ideas carry the rest of this manual:

- **Provider**: a plugin, installed as a package, that adds a set of custom resource definitions (CRDs) and controllers for one external system. `provider-kubernetes` manages Kubernetes objects; `provider-aws-s3` manages Amazon S3 buckets.
- **Managed resource (MR)**: one object a provider manages, the Crossplane equivalent of a Terraform resource. Creating a `Bucket` managed resource creates a real S3 bucket.
- **Composite resource (XR)**: a custom object, defined by you, that composes one or more managed resources (or other XRs) into a single API. Asking for one `Database` XR might create a cloud SQL instance, a firewall rule and a Secret.
- **Composition and composition function**: a Composition is the template that says how an XR's fields turn into the managed resources that satisfy it; a composition function is the plugin, run in a pipeline, that does the actual templating.

A concrete example. A platform team wants application teams to request "a Postgres database" without naming a cloud provider, a disk size default, or a backup policy. The team defines a `Database` composite resource with a small schema (`size: small | large`), writes a Composition that runs a composition function to turn that schema into a real managed resource (an RDS instance, or a CloudSQL instance, depending on the cluster), and installs the provider for whichever cloud backs the cluster. An application team then creates one `Database` object in their own namespace. Crossplane creates the managed resource, watches it, and keeps it matching the Composition's template for as long as the `Database` object exists. The application team never writes a provider-specific field; the platform team owns that translation in one place.

### Where Crossplane Sits Next to Terraform

Crossplane and Terraform solve the same provisioning problem with different operating models, and most platforms that use one have a reason to also use the other. Terraform's `plan` and `apply` are explicit, operator-triggered steps; nothing changes between runs even if the real resource drifts, until someone runs `apply` again. Crossplane has no separate plan step: every managed resource is reconciled continuously by a controller that is always running, so drift is corrected (or at least reported) without a human re-running anything. Terraform's unit of reuse is a module, written in HCL and called by name and version; Crossplane's unit of reuse is a Composition, which becomes a real, RBAC-governed Kubernetes API that other teams call with `kubectl apply`, not a file they have to find and copy. [Choosing Crossplane](#choosing-crossplane) compares the two in more depth, once you have seen Crossplane's pieces in use.

## Deploy Crossplane

Crossplane runs as a Kubernetes add-on: a set of Deployments that extend the API server with new CRDs and controllers. The project supports one install method, Helm, and does not publish Compose or plain-manifest install paths. Docker Compose does not apply, because Crossplane extends a running Kubernetes API server; it has no standalone mode. A hand-written manifest install is unsupported for the same reason the chart exists: Crossplane's chart templates a large set of CRDs, RBAC rules and webhook configurations that change every release, and the project's own install guide offers only Helm and (for contributors) building from source.

### On Kubernetes With Helm

Choose Helm for every cluster; it is the only supported path, so there is no second option to weigh it against. The project publishes the official chart, [`crossplane-stable/crossplane` on the project's own chart repository](https://charts.crossplane.io/stable), listed on [Artifact Hub](https://artifacthub.io/packages/helm/crossplane/crossplane).

Add the chart repository:

```console
$ helm repo add crossplane-stable https://charts.crossplane.io/stable
```

Refresh the local index:

```console
$ helm repo update
```

Install the pinned chart version into its own namespace:

```console
$ helm install crossplane crossplane-stable/crossplane --version 2.5.0 --namespace crossplane-system --create-namespace
```

Confirm every Crossplane pod is running:

```console
$ kubectl get pods -n crossplane-system
```

Confirm the control plane reports its version:

```console
$ kubectl get deployment crossplane -n crossplane-system -o jsonpath='{.spec.template.spec.containers[0].image}'
```

The chart's `values.yaml` holds settings you actually change in a lab: `replicas` (default `1`), `provider.packages` (a list of Provider packages to install alongside Crossplane, so a first provider does not need a second `kubectl apply`), and `args` for the Crossplane pod's command-line flags, such as a custom package registry for a disconnected site:

```yaml
# values.yaml
replicas: 1
provider:
  # Install provider-kubernetes at install time instead of a separate step.
  packages:
    - xpkg.crossplane.io/crossplane-contrib/provider-kubernetes:v1.4.1
args: []
```

Install, or upgrade an existing release, with that file:

```console
$ helm upgrade --install crossplane crossplane-stable/crossplane --version 2.5.0 --namespace crossplane-system --create-namespace -f values.yaml
```

Preview exactly what the chart would render, without touching the cluster, which is also how this manual's chart values were checked:

```console
$ helm template crossplane crossplane-stable/crossplane --version 2.5.0 --namespace crossplane-system -f values.yaml
```

Install the Crossplane CLI, which drives local rendering and package builds, with the matching version:

```console
$ curl -sfL "https://cli.crossplane.io/install.sh" | XP_VERSION=v2.5.0 sh
```

These steps are a lab starting point. For production, pin `provider.packages` to digests rather than tags for anything that must not change under you, size the Crossplane pod's resources for the number of managed resources you expect to reconcile, and keep the values file that produced a running cluster in version control so a rebuild is a replay, not a rediscovery. [The Secrets manual](/docs/secrets/) covers keeping provider credentials out of that file.

## Install a Provider

Crossplane installs nothing that talks to a real cloud until you install a provider. A `Provider` is a package, an OCI image containing CRDs and a controller binary, that Crossplane's package manager pulls and runs as its own Deployment.

Install `provider-kubernetes`, pinned to a specific release, so Crossplane can manage any Kubernetes object, including objects outside its own cluster:

```console
$ cat <<'EOF' | kubectl apply -f -
apiVersion: pkg.crossplane.io/v1
kind: Provider
metadata:
  name: provider-kubernetes
spec:
  package: xpkg.crossplane.io/crossplane-contrib/provider-kubernetes:v1.4.1
EOF
```

Confirm the provider finished installing and reports healthy:

```console
$ kubectl get providers
```

A provider that never turns `HEALTHY` usually means the image pull failed or the version conflicts with the installed Crossplane release; `kubectl describe providerrevision` names the error.

A provider needs credentials before it can do anything, supplied through a `ProviderConfig`. For a provider managing the same cluster Crossplane runs in, use the provider pod's own identity instead of a Secret:

```yaml
apiVersion: kubernetes.m.crossplane.io/v1alpha1
kind: ProviderConfig
metadata:
  name: kubernetes-provider
spec:
  credentials:
    source: InjectedIdentity
```

For a provider managing a different account or cluster, reference a Secret instead. This example is `provider-kubernetes` authenticating to a remote cluster with a stored kubeconfig:

```yaml
apiVersion: kubernetes.m.crossplane.io/v1alpha1
kind: ClusterProviderConfig
metadata:
  name: remote-cluster
spec:
  credentials:
    source: Secret
    secretRef:
      namespace: crossplane-system
      name: cluster-kubeconfig
      key: kubeconfig
```

Every managed resource that provider creates names the `ProviderConfig` it should use in `spec.providerConfigRef.name`, which defaults to a `ProviderConfig` named `default` if you omit it. A cloud provider such as `provider-aws-s3` takes the same shape, with `source: Secret` pointing at a Secret holding an access key, or a cloud-native identity source where the cluster runs with one (IRSA on EKS, Workload Identity on GKE).

Install a cloud provider, pinned, the same way:

```console
$ cat <<'EOF' | kubectl apply -f -
apiVersion: pkg.crossplane.io/v1
kind: Provider
metadata:
  name: provider-aws-s3
spec:
  package: xpkg.crossplane.io/crossplane-contrib/provider-aws-s3:v2.10.0
EOF
```

Private registries need `spec.packagePullSecrets`, the Provider package equivalent of a pod's `imagePullSecrets`. Pin every provider to an exact version; `packagePullPolicy: Always` without a pin re-pulls whatever a floating tag currently points to on every reconcile.

## Managed Resources: The Base Layer

A managed resource is the most direct way to use Crossplane: one Kubernetes object, one real external object, kept in sync. You can create one by hand, though the next sections show why most platforms do not expose this layer directly to application teams.

Create an S3 bucket by applying its managed resource:

```yaml
apiVersion: s3.aws.m.upbound.io/v1beta1
kind: Bucket
metadata:
  name: example-bucket-pfm
  namespace: default
spec:
  forProvider:
    region: us-east-1
  providerConfigRef:
    name: default
```

Watch the two conditions every managed resource reports. `Synced` says whether Crossplane's last reconcile succeeded; `Ready` says whether the provider considers the external resource available:

```console
$ kubectl get bucket example-bucket-pfm -o jsonpath='{.status.conditions}'
```

`spec.forProvider` is the field Crossplane treats as the source of truth: a change made directly in the AWS console or CLI is drift, and Crossplane's next reconcile reverts it to match `spec.forProvider`, the same way `kubectl apply` reverts a hand-edited Deployment. `spec.managementPolicies` (default `["*"]`, meaning full management) narrows what Crossplane is allowed to do to the external resource; set it to `["Observe"]` to watch a resource Crossplane did not create without ever changing or deleting it, which is the adoption path for resources that already exist.

Deleting the managed resource normally deletes the external resource too. A finalizer holds the Kubernetes object until the provider confirms deletion finished, so `kubectl delete` on a managed resource with a slow-to-delete external resource (a database with deletion protection, for example) appears to hang rather than fail; that is expected, not stuck.

Managed resources work, but asking every application team to write a correct `Bucket` or `Instance` by hand reproduces the problem Terraform modules solve: nothing stops a team from choosing settings the platform team would reject. Composite resources are how Crossplane solves it with a real, enforced API instead of a reviewed file.

## Build an API With Composite Resources

A **CompositeResourceDefinition** (XRD) defines a new Kubernetes API: a kind, a schema, and where its instances live. Define a small `Database` API that platform users will actually call:

```yaml
apiVersion: apiextensions.crossplane.io/v2
kind: CompositeResourceDefinition
metadata:
  name: xdatabases.custom-api.example.org
spec:
  scope: Namespaced
  group: custom-api.example.org
  names:
    kind: XDatabase
    plural: xdatabases
  versions:
    - name: v1alpha1
      served: true
      referenceable: true
      schema:
        openAPIV3Schema:
          type: object
          properties:
            spec:
              type: object
              properties:
                size:
                  type: string
                  enum: ["small", "large"]
                region:
                  type: string
              required: ["size", "region"]
```

`spec.scope` decides where the composite resource it defines can live, and it is the field that changed the most between Crossplane 1.x and 2.x:

| Scope | Where the XR lives | What it can compose |
| --- | --- | --- |
| `Namespaced` (default in the `v2` XRD API) | A namespace, like any ordinary Kubernetes object | Only resources in that same namespace |
| `Cluster` | Cluster-wide, with no namespace | Resources in any namespace, or cluster-scoped resources; reserve this for platform-level APIs such as RBAC |
| `LegacyCluster` | Cluster-wide, using the `v1` XRD API | Anything, and it is the only scope that supports claims; this is the Crossplane 1.x behavior, kept for migration |

Apply the XRD:

```console
$ kubectl apply -f xdatabase-xrd.yaml
```

Confirm the new API exists and is ready to accept objects:

```console
$ kubectl get xrd xdatabases.custom-api.example.org
```

An XRD with no matching Composition accepts objects but creates nothing; the next section supplies the Composition.

## Compositions and Composition Functions

A **Composition** is the template that turns one `XDatabase` object into the managed resources that satisfy it. Since Crossplane 1.17 the only supported way to write that template is a **pipeline of composition functions**: small, independently versioned plugins, each one receiving the accumulated desired state from the steps before it and adding to it. The older inline `resources` field (sometimes called "patch and transform mode") is deprecated; `function-patch-and-transform` is the same patch-and-transform logic, moved into a function so it composes with every other function in the pipeline.

Install the function, pinned to its own release, independent of the Crossplane release:

```console
$ cat <<'EOF' | kubectl apply -f -
apiVersion: pkg.crossplane.io/v1
kind: Function
metadata:
  name: function-patch-and-transform
spec:
  package: xpkg.crossplane.io/crossplane-contrib/function-patch-and-transform:v0.11.3
EOF
```

Write the Composition. Its `compositeTypeRef` ties it to the `XDatabase` kind from the XRD; its one pipeline step calls the function just installed, with that function's own input schema (`pt.fn.crossplane.io/v1beta1`, kind `Resources`) telling it which managed resources to build and how to map the XR's fields onto them:

```yaml
apiVersion: apiextensions.crossplane.io/v1
kind: Composition
metadata:
  name: xdatabases.aws.custom-api.example.org
spec:
  compositeTypeRef:
    apiVersion: custom-api.example.org/v1alpha1
    kind: XDatabase
  mode: Pipeline
  pipeline:
    - step: patch-and-transform
      functionRef:
        name: function-patch-and-transform
      input:
        apiVersion: pt.fn.crossplane.io/v1beta1
        kind: Resources
        resources:
          - name: bucket
            base:
              apiVersion: s3.aws.m.upbound.io/v1beta1
              kind: Bucket
              spec:
                forProvider:
                  region: us-east-1
            patches:
              - type: FromCompositeFieldPath
                fromFieldPath: spec.region
                toFieldPath: spec.forProvider.region
```

Apply it:

```console
$ kubectl apply -f xdatabase-composition.yaml
```

A real database Composition would compose a managed database instance, a firewall rule and a connection Secret rather than a bucket; the shape above is kept small so the pipeline mechanics stay visible. Chain a second function in the same pipeline for logic patch-and-transform cannot express, such as `function-go-templating` for conditional resources or `function-auto-ready` to mark an XR ready without writing a readiness check by hand; each step receives the prior step's output and can add to or change it.

### Render a Composition Locally

Rendering runs the real pipeline, including the function's container, against sample input, without touching a cluster, and needs a container runtime such as Docker. Save a sample `XDatabase` as `xr.yaml`:

```yaml
apiVersion: custom-api.example.org/v1alpha1
kind: XDatabase
metadata:
  name: example
  namespace: default
spec:
  size: small
  region: us-east-1
```

Render the Composition against it with the Crossplane CLI:

```console
$ crossplane composition render xr.yaml xdatabase-composition.yaml
```

The command prints the composed resources (here, the `Bucket`) and the XR's own resulting status, exactly as the real reconciler would produce them, so a broken patch or a missing field shows up before anything reaches a cluster. Include the XR's full metadata and spec in the output with `--include-full-xr`, and surface a function's own warnings and errors with `--include-function-results`. This belongs in CI, run against every change to a Composition.

## Offer the API: Namespaced XRs and Claims

Once the XRD and Composition exist, create the composite resource directly, the normal Crossplane 2.x path:

```yaml
apiVersion: custom-api.example.org/v1alpha1
kind: XDatabase
metadata:
  name: payments-db
  namespace: team-payments
spec:
  size: small
  region: us-east-1
```

Because the XRD's `scope` is `Namespaced`, this object lives in `team-payments` like any other namespaced object, and ordinary Kubernetes RBAC (a Role bound in that namespace) is what controls who may create one. That is the Crossplane 2.x simplification: in 1.x, a composite resource was always cluster-scoped, so a namespace-scoped **claim** existed only to give application teams a namespaced object to point RBAC at, with Crossplane maintaining a one-to-one link between the claim and its XR. With namespaced XRs, that extra layer is no longer necessary, and `Namespaced` and `Cluster` scoped XRDs do not support claims at all.

Claims still exist for one reason: a cluster still running `LegacyCluster`-scoped XRDs, migrated from Crossplane 1.x or not yet converted. An XRD in that mode adds `claimNames`, which is what makes claims available for it:

```yaml
spec:
  scope: LegacyCluster
  claimNames:
    kind: Database
    plural: databases
```

A claim is created like any namespaced object, using the `claimNames.kind`, and Crossplane creates and links the cluster-scoped XR behind it automatically:

```yaml
apiVersion: custom-api.example.org/v1alpha1
kind: Database
metadata:
  name: payments-db
  namespace: team-payments
spec:
  size: small
  region: us-east-1
```

List every claim and the XR it links to:

```console
$ kubectl get databases.custom-api.example.org -n team-payments
```

If you are designing a new API today, use a `Namespaced` XRD and skip claims; they add a second object and a second set of RBAC rules for no benefit once XRs themselves can be namespaced. Keep `LegacyCluster` only for XRDs you inherited and have not yet migrated. The Crossplane v1.20 CLI's `crossplane beta upgrade check` command reads an existing cluster and reports what a move to namespaced XRs would change before you attempt it; run that check before converting any `LegacyCluster` XRD.

## Operate Through an Upgrade

Upgrade the chart first on a lab cluster that mirrors production, one minor version at a time; the project does not test skipping a minor release. Before upgrading, list every installed provider and function with its exact version, so a bad upgrade has something to roll back to:

```console
$ kubectl get providers,functions -o custom-columns='KIND:.kind,NAME:.metadata.name,PACKAGE:.spec.package,HEALTHY:.status.conditions[?(@.type=="Healthy")].status'
```

Run the upgrade against the new chart version with the same values file:

```console
$ helm upgrade crossplane crossplane-stable/crossplane --version <new-version> --namespace crossplane-system -f values.yaml
```

Read the release's upgrade notes before crossing a boundary that changes behavior; moving from a 1.x line to 2.x is the biggest one in this manual's scope and is covered by the project's dedicated upgrade guide, not by a chart flag. A chart rollback (`helm rollback`) restores the controller Deployments but does not retroactively fix composite resources or managed resources that already reconciled under the newer behavior, so test a representative set of XRs after any upgrade, not only the Deployment's readiness.

## Run Disconnected

Every piece Crossplane needs beyond the core chart, providers and functions, arrives as an OCI package, so a disconnected site needs a mirror that serves the same digests the cluster would otherwise pull from `xpkg.crossplane.io`. Point the Crossplane pod at your mirror with the `--registry` argument in the chart's `args`, and set `packagePullSecrets` on every `Provider` and `Function` object if the mirror requires authentication. Pin every package by digest, not tag, for a site that will not have a chance to notice a tag moved. A successful install with a warm local cache is not proof the mirror itself serves every image the chart and its packages need; rebuild from a cold cache before trusting the procedure, the same caution [the Zarf manual](/docs/zarf/) gives for packaging any disconnected site.

## Choosing Crossplane

Reach for Crossplane when the thing you are building is a platform API: a small set of fields that several teams call repeatedly, where the platform team owns the mapping from those fields to real infrastructure and wants that mapping enforced by Kubernetes RBAC and continuously reconciled rather than drifted. A composite resource is a real, schema-validated API server endpoint; nothing stops an application team from creating one as easily as they create a Deployment, which is the point.

Reach for [Terraform](/docs/terraform/) or [OpenTofu](/docs/terraform/#terraform-and-opentofu) when the thing you are building is the platform's own foundation: the VPC, the Kubernetes cluster itself, the accounts and the IAM structure that Crossplane will later run inside of. Terraform's explicit plan step is an advantage there, because a human should review a change to the network before anything applies it, and because that layer changes rarely enough that continuous reconciliation buys little. Terraform's provider ecosystem is also larger and often more current than Crossplane's equivalent providers, many of which (including the AWS, Azure and Google Cloud families) are generated from Terraform's own provider code through Upbound's "upjet" tooling, so a resource that Terraform supports today may lag before a matching Crossplane managed resource exists.

Many platforms run both: Terraform (or OpenTofu) for the cluster and the accounts underneath it, Crossplane running inside that cluster for everything the platform offers as a self-service API afterward. Treat the choice as "what owns this layer," not as a single tool for every layer.

## When It Breaks

### A Provider Never Turns Healthy

Symptom: `kubectl get providers` shows a provider stuck at `INSTALLED` with `HEALTHY` false or empty. Likely causes, in order: the image reference is wrong or the registry is unreachable, the package's digest does not match what was pulled, or the provider's controller container is crashing after it starts. Read the provider's revision for the real error:

```console
$ kubectl describe providerrevision -l pkg.crossplane.io/provider=<provider-name>
```

Fix the package reference or registry access, or read the provider pod's own logs if the revision shows it started but is unhealthy.

### A Managed Resource Stays Not Ready

Symptom: `Synced` is `True` but `Ready` never becomes `True`. Likely causes, in order: the external API is still provisioning (expected, and temporary), the `ProviderConfig` it references has invalid or expired credentials, or the external resource was deleted outside Crossplane and the provider cannot find it. Read the resource's conditions, including the message, not only the status:

```console
$ kubectl describe <managed-resource-kind> <name>
```

Fix the credentials in the referenced `ProviderConfig` Secret, or accept that a resource deleted out of band needs the managed resource deleted and recreated, since Crossplane cannot re-create what it believes still exists.

### An XR Creates Nothing

Symptom: you create a composite resource and no managed resource appears. Likely causes, in order: no Composition's `compositeTypeRef` matches the XR's kind and API version, the Composition's function pipeline errored, or the function package itself never became healthy. Check which Composition, if any, matched:

```console
$ kubectl get <xr-kind> <name> -o jsonpath='{.status.conditions}'
```

Render the same XR and Composition locally to see the function's own error instead of a reconciler summary:

```console
$ crossplane composition render xr.yaml composition.yaml --include-function-results
```

Fix the mismatched `compositeTypeRef`, the broken patch, or reinstall the function package.

### Helm Upgrade Refuses to Proceed

Symptom: `helm upgrade` to a new chart version fails with an error naming a resource Helm does not own, usually a CRD. Cause: Helm does not manage CRD upgrades the way it manages other resources, and a CRD whose schema changed between releases needs an explicit `kubectl replace` or the chart's own documented CRD upgrade step before the Deployment upgrade can proceed. Check which CRDs the new chart version expects to change by rendering it first:

```console
$ helm template crossplane crossplane-stable/crossplane --version <new-version> | grep -A2 'kind: CustomResourceDefinition'
```

Apply the CRD changes the release notes describe, then retry the chart upgrade.

### A Claim Never Links to Its Composite Resource

Symptom: a claim exists, but `kubectl get <claim-kind>` shows no `CONNECTION-SECRET` or ready status, and there is no matching XR. Likely causes, in order: the XRD's scope is not `LegacyCluster` or lacks `claimNames`, so claims are not offered for that kind, or the claim's namespace lacks the RBAC to create the linked XR. Confirm the XRD actually offers claims:

```console
$ kubectl get xrd <xrd-name> -o jsonpath='{.spec.claimNames}'
```

Add `claimNames` and set `scope: LegacyCluster` if this XRD is meant to support claims, or create the namespaced XR directly instead, which is the better fix for anything not already depending on claim behavior.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Helm chart | `helm install crossplane crossplane-stable/crossplane --version <v> -n crossplane-system --create-namespace` |
| Render the chart without applying it | `helm template crossplane crossplane-stable/crossplane --version <v> -f values.yaml` |
| Install the CLI | `curl -sfL "https://cli.crossplane.io/install.sh" \| XP_VERSION=v2.5.0 sh` |
| List providers and functions with health | `kubectl get providers,functions` |
| List composite resource APIs | `kubectl get xrd` |
| Render a Composition locally | `crossplane composition render xr.yaml composition.yaml` |
| Describe a managed resource's conditions | `kubectl describe <mr-kind> <name>` |
| List claims of one kind | `kubectl get <claim-kind> -n <namespace>` |

| Concept | Scope | Supports Claims |
| --- | --- | --- |
| `Namespaced` XRD (default in `v2`) | Namespace | No |
| `Cluster` XRD | Cluster-wide | No |
| `LegacyCluster` XRD | Cluster-wide | Yes, with `claimNames` |

| Object | Kind You Apply | What It Represents |
| --- | --- | --- |
| Provider | `Provider` (`pkg.crossplane.io/v1`) | A plugin adding CRDs and a controller for one external system |
| Managed resource | Provider-specific (for example `Bucket`) | One real external object |
| Composite resource definition | `CompositeResourceDefinition` | A new custom API, with its scope and schema |
| Composition | `Composition` | The function pipeline that satisfies that API |
| Function | `Function` (`pkg.crossplane.io/v1`) | One step's plugin in a Composition's pipeline |

## Sources

- [Crossplane documentation, latest](https://docs.crossplane.io/latest/): install steps, concepts and the composition reference this manual follows.
- [Crossplane v2.5.0 release](https://github.com/crossplane/crossplane/releases/tag/v2.5.0): release date and the changes this manual verifies against.
- [What's new in Crossplane v2](https://docs.crossplane.io/v2.0/whats-new/): namespaced XRs, the XRD `scope` field, claim removal and `LegacyCluster` compatibility.
- [Crossplane Helm chart, `crossplane-stable/crossplane`](https://artifacthub.io/packages/helm/crossplane/crossplane): chart values, versions and the install command.
- [Crossplane CLI documentation](https://docs.crossplane.io/cli/v2.5/): `crossplane composition render` and the package build commands.
- [Composition functions](https://docs.crossplane.io/latest/composition/composition-functions/) and [Compositions](https://docs.crossplane.io/latest/composition/compositions/): the function pipeline model and the `Pipeline` mode this manual's Composition uses.
- [Composite resource definitions](https://docs.crossplane.io/latest/composition/composite-resource-definitions/): the `scope` field's three values and `claimNames`.
- [Providers and provider packages](https://docs.crossplane.io/v2.4/packages/providers/): installing a `Provider`, `ProviderConfig` and private registry access.
- [`function-patch-and-transform`](https://github.com/crossplane-contrib/function-patch-and-transform): the patch-and-transform function this manual's Composition installs, with its release history.
- [Crossplane at the CNCF](https://www.cncf.io/projects/crossplane/): Sandbox, Incubating and Graduated dates.
- [`provider-kubernetes`](https://github.com/crossplane-contrib/provider-kubernetes): the provider this manual installs first, its `ProviderConfig` credential sources and release history.

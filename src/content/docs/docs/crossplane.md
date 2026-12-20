---
title: "Crossplane Field Manual"
description: "Turn a Kubernetes cluster into a control plane with Crossplane: install providers, manage cloud resources, build custom APIs with composite resources and composition functions, offer namespaced composite APIs to teams, and recognize legacy claims."
sidebar:
  label: "Crossplane"
  order: 51
---

Download the [Crossplane PDF](/field-manuals/crossplane.pdf) for offline use, the [EPUB](/field-manuals/epub/crossplane.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#crossplane-field-manual).

## About This Manual

This manual covers Crossplane 2.x on Kubernetes: installing it, installing providers, managing single cloud resources, building your own API with composite resources and composition functions, offering that API to other teams, upgrading, and running on a disconnected network. It leaves out writing a provider or a function in Go, Upbound's commercial products, and a step-by-step migration from Crossplane 1.x. You need a disposable Kubernetes cluster and cluster administrator access. [The Kubernetes manual](/docs/kubernetes/) covers `kubectl` and custom resources, [the Helm manual](/docs/helm/) covers chart repositories and values files, and [the AWS manual](/docs/aws/) explains the account and IAM terms used in the S3 examples. For a first install, start at [Deploy Crossplane](#deploy-crossplane). If something is failing, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every version, API group and command was checked on 2026-12-12 against the official Crossplane documentation, the Helm chart, the project source and the GitHub releases. The manual was written against **Crossplane 2.5.0** (released 2026-11-24) and its Helm chart 2.5.0, the **Crossplane CLI 2.5.0** (released separately, 2026-08-21), **provider-kubernetes 1.4.1** (released 2026-10-08), **provider-aws-s3 2.10.0** (released 2026-11-20) and **function-patch-and-transform 0.11.3** (released 2026-11-24). Crossplane is a Graduated project of the Cloud Native Computing Foundation (CNCF), the foundation that also hosts Kubernetes. It reached Graduated, the highest CNCF maturity level, on 2025-10-28.

## Purpose and Scope

Kubernetes already works one way: you declare an object, and a controller (a program that runs in a loop) keeps changing the real world until it matches the object. That loop is called reconciliation. Crossplane extends reconciliation to systems outside the cluster, most often a cloud provider. It adds custom resource definitions (CRDs, the Kubernetes feature that adds new object kinds) and controllers that call the AWS, Azure, Google Cloud or other APIs. The cluster becomes a control plane: one API that manages resources in many places.

Four ideas carry the rest of this manual:

- **Provider**: a plugin, installed as a package, that adds the CRDs and controller for one external system. `provider-kubernetes` manages Kubernetes objects. `provider-aws-s3` manages Amazon S3 buckets.
- **Managed resource (MR)**: one object that a provider manages, matched to one real external resource. Creating a `Bucket` managed resource creates a real S3 bucket.
- **Composite resource (XR)**: an object kind that you define, which creates one or more managed resources (or other XRs) behind it. You define the kind with a **CompositeResourceDefinition (XRD)**.
- **Composition and composition function**: a Composition is the template that turns the fields of one XR into the managed resources behind it. A composition function is a small plugin that does the templating. A Composition runs one or more functions in order, as a pipeline.

Here is a concrete example. A platform team wants application teams to request "a database" without choosing a cloud provider, a disk size or a backup policy. The platform team defines an `XDatabase` kind with two fields, `size` (`small` or `large`) and `region`. It writes a Composition that turns those fields into a real cloud database resource, and it installs the provider for that cloud. An application team creates one `XDatabase` object in its own namespace. Crossplane creates the managed resource, watches it, and keeps it matching the Composition for as long as the `XDatabase` object exists. The application team never writes a provider-specific field. The platform team owns that translation in one place. The figure shows the same path with a bucket in place of the database, the example the later sections build.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/crossplane-light.svg" alt="How Crossplane turns one composite resource into a real cloud resource. The XDatabase kind exists because the platform team applied an XRD. 1: an application team creates an XDatabase composite resource (XR) in its namespace, with a size and a region, and Crossplane selects the Composition whose compositeTypeRef names XDatabase. 2: the Composition runs its function pipeline, here function-patch-and-transform, which copies the XR's region onto a Bucket template. 3: Crossplane creates the Bucket managed resource (MR) from the desired state the pipeline returns. 4: the provider-aws-s3 controller watches the managed resource. 5: the provider calls the AWS API to create or update the real S3 bucket. The provider checks the bucket again on an interval and changes it back if someone edits it by hand. Synced and Ready conditions flow back up to the managed resource and the XR." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/crossplane-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Follow the red arrows from the XR you create to the real S3 bucket. The provider is the only part that talks to the cloud, and it keeps checking, which is how drift gets corrected.</figcaption>
</figure>

### Crossplane Compared to Terraform

Crossplane and [Terraform](/docs/terraform/) both create cloud resources from a declared state, but they run differently:

- **When changes happen.** Terraform changes resources only when someone runs `terraform apply`. If a resource drifts between runs, nothing happens until the next run. Crossplane controllers run all the time and check each resource on a regular interval, so drift is corrected without anyone running a command.
- **Preview.** Terraform shows a plan before it applies. Crossplane has no plan step. To preview a Composition, you render it locally (see [Render a Composition Before You Apply It](#render-a-composition-before-you-apply-it)).
- **Reuse.** Terraform reuses code through modules that callers copy or reference by version. Crossplane reuses through an XRD and a Composition, which become a real Kubernetes API. Other teams call it with `kubectl apply`, and Kubernetes role-based access control (RBAC) decides who may call it.

[Choosing Crossplane](#choosing-crossplane) compares the two for real decisions, after you have used the pieces.

### Crossplane 2 Model Changes

Crossplane 2.x changed the model that older guides and blog posts teach. Know these changes before you read older material:

- Composite resources are namespaced by default. In 1.x every XR was cluster-wide.
- Claims, a namespaced proxy object that 1.x used so teams could request a cluster-wide XR, are no longer needed for new APIs. They remain only for XRDs written with the older `v1` API.
- Crossplane 2 providers add namespaced managed resources, in new API groups that contain `.m.` (for example `s3.aws.m.upbound.io`). Most also keep the older cluster-wide kinds for existing users.
- Compositions always use a function pipeline. The old inline "patch and transform" mode (`mode: Resources`) was deprecated in 1.17 and removed in 2.0.
- Every package reference must name its registry in full (for example `xpkg.crossplane.io/...`). The default-registry setting is gone.

## Deploy Crossplane

Crossplane runs inside a Kubernetes cluster as two Deployments: the core `crossplane` pod and the `crossplane-rbac-manager` pod, which manages RBAC roles for the APIs that Crossplane creates. This manual follows the project's Helm installation path, the official chart `crossplane-stable/crossplane` from the project's chart repository, into an existing Kubernetes cluster. If you feed the chart into other deployment tooling, keep its installation and upgrade behavior together, including the init container and RBAC. Crossplane is not a standalone Compose service: it extends a running Kubernetes API server.

You need an actively supported Kubernetes version, `kubectl` pointed at the cluster, and Helm 3.2.0 or later.

### Install the Chart With Helm

Add the chart repository:

```console
$ helm repo add crossplane-stable https://charts.crossplane.io/stable
```

Refresh the local chart index:

```console
$ helm repo update
```

Install the pinned chart version into its own namespace:

```console
$ helm install crossplane crossplane-stable/crossplane --version 2.5.0 --namespace crossplane-system --create-namespace
```

Check that the pods are running. Expect one `crossplane-...` pod and one `crossplane-rbac-manager-...` pod, both `Running`. The core pod shows `Init:0/1` for a short time while its init container installs Crossplane's own CRDs:

```console
$ kubectl get pods -n crossplane-system
```

Print the image the core Deployment runs, to confirm the version:

```console
$ kubectl get deployment crossplane -n crossplane-system -o jsonpath='{.spec.template.spec.containers[0].image}'
```

The output is `xpkg.crossplane.io/crossplane/crossplane:v2.5.0`.

### Tune the Install With a Values File

A values file keeps your install settings in version control, so a rebuild repeats the same install. These chart values are the ones you change most often:

- `replicas` (default `1`): the number of core Crossplane pods.
- `provider.packages`: Provider packages to install with Crossplane, so the first provider needs no separate step. `function.packages` and `configuration.packages` do the same for functions and configuration packages.
- `args`: extra flags for the core Crossplane pod, such as `--poll-interval` (default `1m`), which sets how often Crossplane checks composite resources for drift.
- `registryCaBundleConfig.name` and `registryCaBundleConfig.key`: a ConfigMap that holds a certificate authority (CA) bundle, for a package registry whose certificate is signed by a private CA.

This file installs `provider-kubernetes` together with Crossplane:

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

Print the manifests that the chart would create, without contacting the cluster, to review a values change:

```console
$ helm template crossplane crossplane-stable/crossplane --version 2.5.0 --namespace crossplane-system -f values.yaml
```

These steps are a lab starting point. For production, pin packages by digest (`@sha256:...`) instead of tag, set the Crossplane pod's CPU and memory for the number of resources you expect to manage, and keep the values file in version control. [The Secrets manual](/docs/secrets/) covers keeping provider credentials out of that file.

### Install the Crossplane CLI

The Crossplane CLI renders Compositions on your workstation, traces resources in a cluster, and builds packages. It is released from its own repository with its own version numbers, so its version does not have to match the Crossplane version in the cluster.

Download CLI version 2.5.0 into the current directory:

```console
$ curl -sfL "https://cli.crossplane.io/install.sh" | XP_VERSION=v2.5.0 sh
```

Move the binary onto your `PATH`:

```console
$ sudo mv crossplane /usr/local/bin
```

Confirm the CLI runs. The `--client` flag prints only the CLI version and does not contact a cluster:

```console
$ crossplane version --client
```

## Install a Provider and Give It Credentials

Crossplane manages nothing outside its own API until you install a provider. A `Provider` object points at a package, an OCI image (the same image format as container images) that holds CRDs and a controller. Crossplane pulls the package and runs the controller as its own Deployment in `crossplane-system`.

### Install the Kubernetes Provider

`provider-kubernetes` lets Crossplane create any Kubernetes object, in its own cluster or in another cluster. Skip this step if you installed it through `provider.packages` in the values file.

Install it, pinned to an exact release:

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

Check that the provider installed and is healthy:

```console
$ kubectl get providers
```

`INSTALLED` turns `True` first and `HEALTHY` shows `Unknown` while the controller starts. Wait for `HEALTHY` to show `True`. If it stays `False` or `Unknown`, go to [A Provider Never Turns Healthy](#a-provider-never-turns-healthy).

### Let a Provider Use Its Own Identity

Every provider needs credentials before it can change anything. You supply them in a provider configuration object. Crossplane 2 providers offer two kinds:

- `ProviderConfig`: namespaced. Only managed resources in the same namespace can use it.
- `ClusterProviderConfig`: cluster-wide. Managed resources in any namespace can use it.

When `provider-kubernetes` manages the same cluster that Crossplane runs in, it can use the identity of its own pod, called `InjectedIdentity`, instead of a stored credential. That identity has no permissions by default. Give the provider a fixed service account name with a `DeploymentRuntimeConfig` (an object that customizes a provider's Deployment), and bind that account to a role.

Warning: this lab example binds the provider to `cluster-admin`, which lets it change anything in the cluster. In production, bind a role that allows only the object kinds the provider must manage.

```yaml
# provider-kubernetes-identity.yaml
apiVersion: pkg.crossplane.io/v1beta1
kind: DeploymentRuntimeConfig
metadata:
  name: provider-kubernetes
spec:
  serviceAccountTemplate:
    metadata:
      name: provider-kubernetes
---
apiVersion: pkg.crossplane.io/v1
kind: Provider
metadata:
  name: provider-kubernetes
spec:
  package: xpkg.crossplane.io/crossplane-contrib/provider-kubernetes:v1.4.1
  runtimeConfigRef:
    apiVersion: pkg.crossplane.io/v1beta1
    kind: DeploymentRuntimeConfig
    name: provider-kubernetes
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: provider-kubernetes-cluster-admin
subjects:
  - kind: ServiceAccount
    name: provider-kubernetes
    namespace: crossplane-system
roleRef:
  kind: ClusterRole
  name: cluster-admin
  apiGroup: rbac.authorization.k8s.io
```

Apply the file:

```console
$ kubectl apply -f provider-kubernetes-identity.yaml
```

Then create a `ProviderConfig` that uses the injected identity. It is namespaced, so it serves managed resources in the `default` namespace. The `ProviderConfig` kind exists only after the provider is healthy, so wait for `HEALTHY` to show `True` first:

```yaml
# provider-kubernetes-config.yaml
apiVersion: kubernetes.m.crossplane.io/v1alpha1
kind: ProviderConfig
metadata:
  name: kubernetes-provider
  namespace: default
spec:
  credentials:
    source: InjectedIdentity
```

Apply the file:

```console
$ kubectl apply -f provider-kubernetes-config.yaml
```

### Store Credentials for a Remote Cluster or Cloud Account

To manage a different cluster or a cloud account, store the credential in a Secret in `crossplane-system` and point a provider configuration at it.

For `provider-kubernetes` and a remote cluster, store a kubeconfig file for that cluster:

```console
$ kubectl create secret generic cluster-kubeconfig -n crossplane-system --from-file=kubeconfig=./remote-kubeconfig.yaml
```

Reference the Secret from a `ClusterProviderConfig`:

```yaml
# remote-cluster-config.yaml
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

Apply the file:

```console
$ kubectl apply -f remote-cluster-config.yaml
```

A managed resource names its configuration in `spec.providerConfigRef`, with both a `name` and a `kind` (`ProviderConfig` or `ClusterProviderConfig`). If you leave `providerConfigRef` out, the default is the `ClusterProviderConfig` named `default`.

### Install the AWS S3 Provider

The managed resource and Composition examples in this manual create S3 buckets, so they need `provider-aws-s3`. Install it, pinned:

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

Check the providers again:

```console
$ kubectl get providers
```

The list now has a second AWS provider, `crossplane-contrib-provider-family-aws`. Crossplane installs it as a dependency of `provider-aws-s3`. The family provider handles authentication for every AWS provider you install. Wait for both to show `HEALTHY` as `True`.

The AWS provider reads an AWS credentials file. Create `aws-credentials.ini` with an access key for a test account:

```ini
[default]
aws_access_key_id = <access-key-id>
aws_secret_access_key = <secret-access-key>
```

Store the file in a Secret under the key `creds`:

```console
$ kubectl create secret generic aws-secret -n crossplane-system --from-file=creds=./aws-credentials.ini
```

Create the `ClusterProviderConfig` named `default`, so managed resources that do not name a configuration use it:

```yaml
# aws-default-config.yaml
apiVersion: aws.m.upbound.io/v1beta1
kind: ClusterProviderConfig
metadata:
  name: default
spec:
  credentials:
    source: Secret
    secretRef:
      namespace: crossplane-system
      name: aws-secret
      key: creds
```

Apply the file:

```console
$ kubectl apply -f aws-default-config.yaml
```

A stored access key is the lab path. Where the cluster runs on a cloud with workload identity, use that instead of a Secret: IAM Roles for Service Accounts (IRSA) or EKS Pod Identity on Amazon EKS, or Workload Identity on Google Kubernetes Engine. The `AUTHENTICATION.md` file and the `examples/providerconfig` directory in the [`provider-upjet-aws` repository](https://github.com/crossplane-contrib/provider-upjet-aws) show each source.

### Pull Policy and Private Registries

Two settings on a `Provider` affect what runs:

- `spec.packagePullPolicy` defaults to `IfNotPresent`, which downloads a package only if it is not in Crossplane's cache. `Always` checks the registry every minute. With a tag that someone can move, `Always` can change the running provider without warning, so pin an exact version or digest.
- `spec.packagePullSecrets` lists Secrets for a private registry, the same idea as a pod's `imagePullSecrets`. The Secrets must be in the Crossplane namespace.

## Create a Managed Resource

A managed resource is the most direct way to use Crossplane: one Kubernetes object for one real external resource, kept in sync. This section creates one by hand so you see how reconciliation behaves. Later sections show why most platforms hide this layer behind their own API.

A general-purpose S3 bucket name must be unique across all accounts and Regions within its AWS partition, so change `example-bucket-pfm` to an available name. By default the external resource takes the same name as the Kubernetes object.

```yaml
# bucket.yaml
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
    kind: ClusterProviderConfig
```

Apply the file:

```console
$ kubectl apply -f bucket.yaml
```

### Check Synced and Ready

Every managed resource reports two conditions:

- `Synced`: the result of the latest reconciliation. Read its reason and message to tell success, a paused resource, a local configuration failure and an external API error apart.
- `Ready`: whether the provider reports the external resource as available.

List the bucket with its full resource name. The AWS provider installs both a namespaced `Bucket` (`s3.aws.m.upbound.io`) and an older cluster-wide `Bucket` (`s3.aws.upbound.io`), so the short name `bucket` can select the wrong one:

```console
$ kubectl get buckets.s3.aws.m.upbound.io -n default
```

Print the conditions with their messages:

```console
$ kubectl get buckets.s3.aws.m.upbound.io example-bucket-pfm -n default -o jsonpath='{.status.conditions}'
```

When both `SYNCED` and `READY` show `True`, the bucket exists in AWS.

### Drift Correction and Management Policies

`spec.forProvider` is the desired state. If someone changes the bucket in the AWS console or CLI, that change is drift. On the provider's next check, Crossplane changes the bucket back to match `spec.forProvider`. A Deployment behaves the same way when someone edits its pods by hand.

`spec.managementPolicies` limits what Crossplane may do to the external resource. The default is `["*"]`, full control. The other values are `Create`, `Update`, `Delete`, `LateInitialize` and `Observe`. For example, `["Create", "Delete", "Observe"]` lets Crossplane create and delete the resource but never change it. An empty list (`[]`) pauses the resource.

### Adopt a Resource That Already Exists

To bring an existing bucket under Crossplane without changing it, set `managementPolicies` to `["Observe"]` and set the `crossplane.io/external-name` annotation to the real bucket name. Crossplane then reads the bucket and reports its state, but never changes or deletes it:

```yaml
apiVersion: s3.aws.m.upbound.io/v1beta1
kind: Bucket
metadata:
  name: existing-bucket
  namespace: default
  annotations:
    crossplane.io/external-name: <existing-bucket-name>
spec:
  managementPolicies: ["Observe"]
  forProvider:
    region: us-east-1
```

When you are ready for Crossplane to manage it, change `managementPolicies` to `["*"]`.

### Delete a Managed Resource

Warning: deleting a managed resource with the default management policy also deletes the real external resource and its data.

Delete the bucket:

```console
$ kubectl delete buckets.s3.aws.m.upbound.io example-bucket-pfm -n default
```

Crossplane puts a finalizer on every managed resource. A finalizer is a marker that stops Kubernetes from removing an object until a controller finishes cleanup. The object stays until the provider confirms the external resource is gone. An asynchronous deletion can take time, and `kubectl delete` waits for it. Deletion protection, missing permissions or a nonempty resource (such as a bucket that still holds objects) can instead block deletion indefinitely. If the object does not go away, read the managed resource's conditions and the provider's events, and follow your approved retention or deletion procedure for that blocker instead of waiting. A paused resource (`managementPolicies: []`) cannot be deleted until you unpause it.

Managed resources work, but asking every application team to write a correct `Bucket` by hand has the same problem as copying Terraform code: nothing stops a team from choosing settings the platform team would reject. The next three sections solve it with an API you define.

## Define an API With a CompositeResourceDefinition

An XRD defines a new Kubernetes API: the kind, its schema, and its scope. This example defines the `XDatabase` kind from [Purpose and Scope](#purpose-and-scope). It is a teaching API: it keeps the name `XDatabase`, but the lab creates only an S3 bucket to demonstrate composition. The Composition patches `region`; the required `size` field is accepted but unused. The example provisions no database and no connection credentials. The XRD name must be `<plural>.<group>`:

```yaml
# xdatabase-xrd.yaml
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

`spec.scope` decides where the XRs of this kind live. You cannot change it after you create the XRD:

| Scope | Where the XR lives | What it can create | XRD API |
| --- | --- | --- | --- |
| `Namespaced` | In one namespace, like an ordinary Kubernetes object | Only resources in that same namespace | Default in `apiextensions.crossplane.io/v2` |
| `Cluster` | Cluster-wide, with no namespace | Resources in any namespace, and cluster-scoped resources; use it for platform-level APIs such as RBAC | `v2` or `v1` |
| `LegacyCluster` | Cluster-wide | Anything; the only scope that supports claims and XR connection Secrets. This is the Crossplane 1.x behavior | Only `apiextensions.crossplane.io/v1`, where it is the default. The `v1` XRD API is deprecated |

Apply the XRD:

```console
$ kubectl apply -f xdatabase-xrd.yaml
```

Check that the new API exists. Wait for `ESTABLISHED` to show `True`:

```console
$ kubectl get xrd xdatabases.custom-api.example.org
```

The API now accepts `XDatabase` objects, but it creates nothing for them until a Composition exists.

## Write a Composition With Functions

A Composition turns one `XDatabase` object into the managed resources behind it. In Crossplane 2.x, a Composition always runs a pipeline of composition functions. Each step receives the desired state from the step before it and can add to it or change it. `function-patch-and-transform` brings the 1.x patch-and-transform style into a function: it copies fields from the XR onto resource templates.

Install the function, pinned to its own release:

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

Check that the function is healthy:

```console
$ kubectl get functions
```

Write the Composition. `compositeTypeRef` ties it to the `XDatabase` kind. The one pipeline step calls the function you installed. The step's `input` uses the function's own schema (`pt.fn.crossplane.io/v1beta1`, kind `Resources`) to say which managed resources to create and which XR fields to copy onto them:

```yaml
# xdatabase-composition.yaml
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

The patch copies the XR's `spec.region` into the bucket's `spec.forProvider.region`. A real database Composition would create a database instance, a firewall rule and a connection Secret instead of a bucket, and would read `size`.

Apply the Composition:

```console
$ kubectl apply -f xdatabase-composition.yaml
```

Add more steps to the same pipeline for logic that patch-and-transform cannot express. For example, `function-go-templating` creates resources from Go templates, including conditional resources, and `function-auto-ready` marks the XR ready when all of its resources are ready.

### Render a Composition Before You Apply It

Rendering runs the real function pipeline on your workstation against a sample XR and prints the result. It does not contact a cluster. It needs Docker, because the CLI runs each function, and the Crossplane render engine, in a container.

Save a sample `XDatabase` as `xr.yaml`:

```yaml
# xr.yaml
apiVersion: custom-api.example.org/v1alpha1
kind: XDatabase
metadata:
  name: example
  namespace: default
spec:
  size: small
  region: us-east-1
```

Save the functions the pipeline uses as `functions.yaml`. It holds the same `Function` object you installed in the cluster:

```yaml
# functions.yaml
apiVersion: pkg.crossplane.io/v1
kind: Function
metadata:
  name: function-patch-and-transform
spec:
  package: xpkg.crossplane.io/crossplane-contrib/function-patch-and-transform:v0.11.3
```

Render the Composition against the sample XR:

```console
$ crossplane composition render xr.yaml xdatabase-composition.yaml functions.yaml
```

The output lists the resources the pipeline would create (here, one `Bucket` with `region: us-east-1`) and the XR's resulting status, as the real reconciler would produce them. Rendering exposes function errors and lets you inspect the generated resources before anything reaches a cluster. A patch whose source field is missing is skipped silently by default, so set `policy.fromFieldPath: Required` on patches that must have a value, and check the rendered fields you rely on. Rendering does not check cloud permissions or guarantee a successful deployment. Add `--include-full-xr` (`-x`) to print the XR's full spec and metadata, and `--include-function-results` (`-r`) to print the functions' warnings and messages. Run this command in continuous integration (CI) on every change to a Composition.

## Create Composite Resources and Claims

With the XRD and the Composition in place, application teams can use the API. In Crossplane 2.x they create the XR directly in their own namespace. Claims exist only for XRDs that still use the 1.x model.

### Create a Namespaced XR

Create the team's namespace:

```console
$ kubectl create namespace team-payments
```

Save the XR as `payments-db.yaml`:

```yaml
# payments-db.yaml
apiVersion: custom-api.example.org/v1alpha1
kind: XDatabase
metadata:
  name: payments-db
  namespace: team-payments
spec:
  size: small
  region: us-east-1
```

Apply it:

```console
$ kubectl apply -f payments-db.yaml
```

Check the XR. Wait for `SYNCED` and `READY` to show `True`:

```console
$ kubectl get xdatabases -n team-payments
```

Show the XR and every resource it created as a tree, with each one's status:

```console
$ crossplane resource trace xdatabases.custom-api.example.org payments-db -n team-payments
```

The XR lives in `team-payments` like any other namespaced object. A Role and RoleBinding in that namespace control who may create one, so you grant teams access with ordinary Kubernetes RBAC. Because the XRD's scope is `Namespaced`, the bucket it creates also lives in `team-payments`.

### Use Claims on a Cluster Upgraded From Crossplane 1

In 1.x, every XR was cluster-wide. A claim was a namespaced object that a team created instead, so RBAC could apply per namespace. Crossplane created the cluster-wide XR behind the claim and kept the two linked one to one. Namespaced XRs remove the need for that extra object, and the `v2` XRD API rejects claims.

You meet claims on a cluster upgraded from 1.x. Those XRDs use the `apiextensions.crossplane.io/v1` API with `LegacyCluster` scope, and `claimNames` turns claims on:

```yaml
apiVersion: apiextensions.crossplane.io/v1
kind: CompositeResourceDefinition
metadata:
  name: xdatabases.custom-api.example.org
spec:
  scope: LegacyCluster
  group: custom-api.example.org
  names:
    kind: XDatabase
    plural: xdatabases
  claimNames:
    kind: Database
    plural: databases
  # versions: as in the v2 example
```

A team creates a claim like any namespaced object, using the `claimNames.kind`. Crossplane creates the cluster-wide XR behind it:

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

List the claims in a namespace:

```console
$ kubectl get databases.custom-api.example.org -n team-payments
```

For a new API, use a `Namespaced` XRD with the `v2` API and skip claims. Keep `LegacyCluster` only for XRDs you inherited and have not migrated yet.

When you move a claim's users to a namespaced XR, the CLI command `crossplane xr generate claim.yaml` reads a claim's YAML file and prints a matching XR manifest. It is an alpha command, so turn alpha commands on first with `crossplane config set features.enableAlpha true`.

## Upgrade Crossplane, Providers and Functions

Upgrades change the controllers that reconcile every resource in the cluster, so test each one on a lab cluster that matches production first. Upgrade Crossplane one minor version at a time (for example 2.4 to 2.5), using the latest patch release of each minor version.

Before you upgrade, record every installed provider and function with its package and health, so you know what to return to:

```console
$ kubectl get providers,functions -o custom-columns='KIND:.kind,NAME:.metadata.name,PACKAGE:.spec.package,HEALTHY:.status.conditions[?(@.type=="Healthy")].status'
```

Upgrade the chart with the same values file:

```console
$ helm upgrade crossplane crossplane-stable/crossplane --version <new-version> --namespace crossplane-system -f values.yaml
```

The chart does not contain Crossplane's CRDs. The core pod's init container, `crossplane-init`, installs and updates them each time the pod starts. If the upgrade fails, look at that container first (see [The Crossplane Pod Fails to Start After an Upgrade](#the-crossplane-pod-fails-to-start-after-an-upgrade)).

A chart rollback (`helm rollback`) restores the Deployments, but it does not undo changes that the newer version already made to your XRs and managed resources. After any upgrade, check a representative set of XRs with `crossplane resource trace`, not only the pod status.

To upgrade a provider or function, change the version in `spec.package` and apply the object again. Crossplane creates a new package revision. With the default `revisionActivationPolicy: Automatic`, it activates the new revision and deactivates the old one. Set `revisionActivationPolicy: Manual` to install a new revision without activating it.

### Upgrade From Crossplane 1

Moving from 1.x to 2.x is the largest change in this manual's scope, and the project's [upgrade guide](https://docs.crossplane.io/latest/guides/upgrade-to-crossplane-v2/) covers it in full. In short:

- Upgrade to 1.20, the final 1.x release, first. Upgrade to 2.x only from 1.20.
- Run `crossplane beta upgrade check` from the 1.20 CLI against the cluster. It reports the resources that use features 2.x removed.
- Convert every Composition that uses `mode: Resources` to a function pipeline. The 1.20 CLI's `crossplane beta convert pipeline-composition` command does the conversion.
- Make every package reference fully qualified, including dependencies, and remove any `--registry` flag from the chart's `args`.

Existing `v1` XRDs keep working after the upgrade as `LegacyCluster` XRDs, with their claims.

## Run Crossplane Disconnected

On a disconnected network, the cluster cannot reach `xpkg.crossplane.io`. Every piece Crossplane needs arrives as an OCI image: the core image `xpkg.crossplane.io/crossplane/crossplane`, every provider, and every function. Copy all of them into a registry inside the network, keeping the same digests. [The Harbor manual](/docs/harbor/) covers running that registry, and [the Zarf manual](/docs/zarf/) covers carrying images into a disconnected site.

Point the Helm chart's `image.repository` value at the mirrored core image. For packages, create an `ImageConfig` that rewrites the public registry prefix to your mirror. With this object, `xpkg.crossplane.io/crossplane-contrib/provider-aws-s3:v2.10.0` is pulled from `registry.example.test/crossplane-contrib/provider-aws-s3:v2.10.0`:

```yaml
apiVersion: pkg.crossplane.io/v1beta1
kind: ImageConfig
metadata:
  name: mirror-rewrite
spec:
  matchImages:
    - prefix: xpkg.crossplane.io
  rewriteImage:
    prefix: registry.example.test
```

Crossplane rewrites the image before it applies any other `ImageConfig`. If the mirror needs a login, create a second `ImageConfig` that matches the rewritten prefix and sets `spec.registry.authentication.pullSecretRef` to a Secret of type `kubernetes.io/dockerconfigjson` in `crossplane-system`. If the mirror's certificate comes from a private CA, set the chart's `registryCaBundleConfig` values.

Do not use the `--registry` flag for this. Crossplane 2.x removed it, and the core pod exits at startup if the flag is set.

Pin every package by digest, because nobody at a disconnected site will see a tag move. A successful install with a warm local cache does not prove the mirror serves every image. Rebuild from an empty cache before you trust the procedure.

## Failure Modes and Fixes

Start with `kubectl get` on the object that is failing, then read its conditions and events with `kubectl describe`. For anything created by a Composition, `crossplane resource trace` shows every object in the tree and which one is failing.

### A Provider Never Turns Healthy

Symptom: `kubectl get providers` shows `INSTALLED` as `True`, but `HEALTHY` stays `False` or `Unknown`.

Likely causes, in order:

1. The package reference is wrong, or the registry is unreachable from the cluster.
2. The package needs a dependency that cannot be installed, or that conflicts with an installed package.
3. The provider's controller pod starts and then crashes.

Read the provider's package revisions for the real error:

```console
$ kubectl describe providerrevisions -l pkg.crossplane.io/package=<provider-name>
```

If the revision shows the pod started but is unhealthy, read the provider pod's logs:

```console
$ kubectl logs -n crossplane-system -l pkg.crossplane.io/provider=<provider-name>
```

Fix the package reference, the registry access or the pull Secret. For a crash, the log names the cause, often missing credentials or permissions.

### kubectl Says No Matches for Kind

Symptom: `kubectl apply` of a managed resource, XR or claim fails with `no matches for kind "<Kind>" in version "<group>/<version>"`.

Likely causes, in order:

1. The provider is not healthy yet, so its CRDs do not exist. Check `kubectl get providers`.
2. The `apiVersion` uses the wrong group. Crossplane 2 namespaced managed resources use the `.m.` groups (for example `s3.aws.m.upbound.io`), and an XR must use the group and version from its XRD.
3. The resource kind is not activated. In Crossplane 2.x, providers install a ManagedResourceDefinition (MRD) for each kind, and a ManagedResourceActivationPolicy (MRAP) decides which ones become usable CRDs. The Helm chart's default policy activates all of them, unless `provider.defaultActivations` was changed.
4. For a claim: the XRD offers no claims. Only a `LegacyCluster` XRD with `claimNames` creates a claim kind, and the `v2` XRD API offers neither.

List the MRDs and their state:

```console
$ kubectl get mrds
```

Show what each activation policy activated:

```console
$ kubectl get mrap -o jsonpath='{range .items[*]}{.metadata.name}: {.status.activated}{"\n"}{end}'
```

Check whether an XRD offers claims. An empty result means it offers none:

```console
$ kubectl get xrd <xrd-name> -o jsonpath='{.spec.claimNames}'
```

Wait for the provider, correct the `apiVersion`, or add the kind to an activation policy. For a claim on an XRD that offers none, create a namespaced XR instead. You cannot change an XRD's scope after you create it.

### A Managed Resource Shows Synced False

Symptom: `SYNCED` is `False`. The latest reconciliation failed, before or during the call to the external API.

Likely causes, in order:

1. The provider configuration is missing, or its credentials are wrong or expired.
2. The credentials lack permission for the action (for example, an AWS identity without `s3:CreateBucket`, or a `provider-kubernetes` service account without RBAC for the object kind).
3. A field in `spec.forProvider` has a value the external API rejects, such as a bucket name already in use.

Read the condition reason and message, which carry the error (often the external API's own):

```console
$ kubectl describe buckets.s3.aws.m.upbound.io <name> -n <namespace>
```

Fix the credentials Secret, the provider configuration name and kind in `spec.providerConfigRef`, the permissions, or the rejected field.

### A Managed Resource Stays Not Ready

Symptom: `SYNCED` is `True`, but `READY` never turns `True`.

Likely causes, in order:

1. The external resource is still being created. Some resources, such as databases, take many minutes. This is temporary.
2. The external resource was deleted outside Crossplane and the provider cannot find it.
3. The external resource exists but reports an error state.

Read the conditions, including the messages, not only the status:

```console
$ kubectl describe <managed-resource-kind> <name> -n <namespace>
```

Wait for slow resources. If the external resource disappeared, check the management policies, the pause state, the credentials and the provider's conditions. When the policies allow `Create`, the provider recreates the resource on its next reconcile; diagnose why that attempt fails before you delete and replace the managed resource. Recreating infrastructure does not restore lost data.

### An XR Creates Nothing

Symptom: you create a composite resource and no managed resource appears.

Likely causes, in order:

1. No Composition's `compositeTypeRef` matches the XR's kind and API version.
2. A step in the Composition's function pipeline returned an error.
3. A function package is not healthy, so the pipeline cannot run.

Trace the XR to see its conditions and any resources it created:

```console
$ crossplane resource trace <xr-kind>.<group> <name> -n <namespace>
```

Check that every function in the pipeline is healthy:

```console
$ kubectl get functions
```

Render the same XR and Composition locally to see the function's own error:

```console
$ crossplane composition render xr.yaml composition.yaml functions.yaml --include-function-results
```

Fix the `compositeTypeRef`, the broken patch, or the function package.

### The Crossplane Pod Fails to Start After an Upgrade

Symptom: after `helm upgrade`, the core `crossplane` pod stays in `Init`, shows `Init:Error`, or restarts in `CrashLoopBackOff`.

Likely causes, in order:

1. The init container could not install or update Crossplane's CRDs, its webhook configuration, or the packages listed in the values file.
2. The chart's `args` still contain `--registry`, which Crossplane 2.x rejects at startup.
3. A package reference, or a package dependency, is not fully qualified with its registry.

Read the init container's log:

```console
$ kubectl logs -n crossplane-system deployment/crossplane -c crossplane-init
```

Read the core container's log:

```console
$ kubectl logs -n crossplane-system deployment/crossplane -c crossplane
```

Remove `--registry` from the values file, fully qualify every package, or roll back with `helm rollback` and upgrade one minor version at a time.

### A Claim Never Links to Its Composite Resource

Symptom: a claim exists, but `kubectl get <claim-kind> -n <namespace>` never shows `READY` as `True`.

Likely causes, in order:

1. No Composition has a `compositeTypeRef` that matches the XR kind behind the claim, so the XR creates nothing.
2. One of the resources that the XR creates fails.

Trace the claim to see the XR behind it and every resource below that:

```console
$ crossplane resource trace <claim-kind>.<group> <name> -n <namespace>
```

List the Compositions:

```console
$ kubectl get compositions
```

Create a Composition for the XR kind, or fix the failing resource that the trace shows. If `kubectl apply` of the claim fails with `no matches for kind`, the XRD offers no claims at all; see [kubectl Says No Matches for Kind](#kubectl-says-no-matches-for-kind).

## Choosing Crossplane

Choose Crossplane when you are building a platform API: a small set of fields that several teams call repeatedly, where the platform team owns the mapping from those fields to real infrastructure. Crossplane enforces that mapping with Kubernetes RBAC and keeps the resources reconciled. An application team creates an XR the same way it creates a Deployment.

[Terraform](/docs/terraform/) or [OpenTofu](/docs/terraform/#terraform-and-opentofu) is a useful option for the platform's own foundation: the network, the Kubernetes cluster itself, the accounts and the IAM structure that Crossplane later runs inside. Crossplane cannot create the cluster it runs in; [the Cluster API manual](/docs/cluster_api/) covers building and running Kubernetes clusters themselves as objects. Terraform's plan step gives a person a change to review before it applies. Crossplane can also manage foundation resources from a separate management cluster when continuous reconciliation is worth having there. Choose the owner of each layer by its bootstrap dependencies, review requirements, recovery procedures and your team's operating model. Terraform's provider ecosystem is also larger. Many Crossplane providers, including the AWS, Azure and Google Cloud families, are generated from Terraform provider code by a tool called upjet, so a resource Terraform supports today can take time to appear as a Crossplane managed resource.

Many platforms use both: Terraform or OpenTofu for the cluster and the accounts under it, and Crossplane inside that cluster for everything the platform offers as a self-service API. [The Pulumi manual](/docs/pulumi/) covers a third option that writes infrastructure in general-purpose programming languages.

## Quick Reference

| Task | Command |
| --- | --- |
| Install the Helm chart | `helm install crossplane crossplane-stable/crossplane --version <version> -n crossplane-system --create-namespace` |
| Show chart manifests without applying them | `helm template crossplane crossplane-stable/crossplane --version <version> -f values.yaml` |
| Install the CLI | `curl -sfL "https://cli.crossplane.io/install.sh" \| XP_VERSION=v2.5.0 sh` |
| Print the CLI version | `crossplane version --client` |
| List providers and functions with health | `kubectl get providers,functions` |
| Read a provider's install errors | `kubectl describe providerrevisions -l pkg.crossplane.io/package=<provider-name>` |
| List managed resource kinds and activation | `kubectl get mrds` |
| List composite resource APIs | `kubectl get xrd` |
| List S3 buckets (namespaced) | `kubectl get buckets.s3.aws.m.upbound.io -n <namespace>` |
| Render a Composition locally | `crossplane composition render xr.yaml composition.yaml functions.yaml` |
| Trace an XR and everything it created | `crossplane resource trace <kind>.<group> <name> -n <namespace>` |
| Read the core init container log | `kubectl logs -n crossplane-system deployment/crossplane -c crossplane-init` |
| List claims of one kind | `kubectl get <claim-kind> -n <namespace>` |

| XRD scope | XRD API | Where the XR lives | Supports claims |
| --- | --- | --- | --- |
| `Namespaced` | `v2` (default) | One namespace | No |
| `Cluster` | `v2` or `v1` | Cluster-wide | No |
| `LegacyCluster` | `v1` only (default there) | Cluster-wide | Yes, with `claimNames` |

| Object | Kind you apply | What it represents |
| --- | --- | --- |
| Provider | `Provider` (`pkg.crossplane.io/v1`) | A package that adds CRDs and a controller for one external system |
| Provider configuration | `ProviderConfig` (namespaced) or `ClusterProviderConfig` | The credentials a provider uses |
| Managed resource | Provider-specific (for example `Bucket`) | One real external resource |
| Composite resource definition | `CompositeResourceDefinition` (`apiextensions.crossplane.io/v2`) | A new custom API, with its scope and schema |
| Composition | `Composition` (`apiextensions.crossplane.io/v1`) | The function pipeline that creates resources for that API |
| Function | `Function` (`pkg.crossplane.io/v1`) | The plugin that one pipeline step runs |
| Image config | `ImageConfig` (`pkg.crossplane.io/v1beta1`) | Registry rewrite, pull Secret or signature rules for package images |

| Setting | Default | Where |
| --- | --- | --- |
| Managed resource `providerConfigRef` | `ClusterProviderConfig` named `default` | Managed resource spec |
| `managementPolicies` | `["*"]` (full control) | Managed resource spec |
| `packagePullPolicy` | `IfNotPresent` | `Provider` or `Function` spec |
| `revisionActivationPolicy` | `Automatic` | `Provider` or `Function` spec |
| `--poll-interval` | `1m` | Core pod `args` |
| `replicas` | `1` | Helm values |

## Sources

- [Crossplane documentation, latest](https://docs.crossplane.io/latest/): concepts and the reference this manual follows.
- [Install Crossplane](https://docs.crossplane.io/latest/get-started/install/): Helm prerequisites, install commands and the expected pods.
- [Crossplane v2.5.0 release](https://github.com/crossplane/crossplane/releases/tag/v2.5.0): release date and changes.
- [What's new in Crossplane v2](https://docs.crossplane.io/v2.0/whats-new/): namespaced XRs and managed resources, and the end of claims for new APIs.
- [Upgrade to Crossplane v2](https://docs.crossplane.io/latest/guides/upgrade-to-crossplane-v2/): the 1.20 requirement, one minor version at a time, `crossplane beta upgrade check` and removed features.
- [Crossplane Helm chart, `crossplane-stable/crossplane`](https://artifacthub.io/packages/helm/crossplane/crossplane): chart values and versions.
- [Crossplane pods](https://docs.crossplane.io/latest/guides/pods/): the init container that installs CRDs and the core pod flags.
- [Crossplane CLI command reference](https://docs.crossplane.io/latest/cli/command-reference/) and [the CLI repository](https://github.com/crossplane/cli): `crossplane composition render`, `crossplane resource trace`, `crossplane version` and the install script.
- [Get started with managed resources](https://docs.crossplane.io/latest/get-started/get-started-with-managed-resources/): the AWS credentials Secret, `ClusterProviderConfig` and the namespaced `Bucket`.
- [Managed resources](https://docs.crossplane.io/latest/managed-resources/managed-resources/): `providerConfigRef` defaults, management policies, external names and finalizers.
- [Managed resource activation policies](https://docs.crossplane.io/latest/managed-resources/managed-resource-activation-policies/): MRDs, MRAPs and the chart's default activation.
- [Composition functions](https://docs.crossplane.io/latest/composition/composition-functions/) and [Compositions](https://docs.crossplane.io/latest/composition/compositions/): the function pipeline model.
- [Composite resource definitions](https://docs.crossplane.io/latest/composition/composite-resource-definitions/): the `scope` field and `claimNames`.
- [Providers](https://docs.crossplane.io/latest/packages/providers/): installing a `Provider`, pull policy, pull Secrets, revision activation and troubleshooting.
- [Image configs](https://docs.crossplane.io/latest/packages/image-configs/): rewriting package images to a mirror and registry authentication.
- [`function-patch-and-transform`](https://github.com/crossplane-contrib/function-patch-and-transform): the function this manual's Composition runs, its release history, and the `Optional` default for `fromFieldPath` patches.
- [General purpose bucket naming rules](https://docs.aws.amazon.com/AmazonS3/latest/userguide/bucketnamingrules.html): bucket names are unique within an AWS partition.
- [`provider-kubernetes`](https://github.com/crossplane-contrib/provider-kubernetes): `ProviderConfig` credential sources, the injected identity example and release history.
- [`provider-upjet-aws`](https://github.com/crossplane-contrib/provider-upjet-aws): the AWS provider family that publishes `provider-aws-s3`, its provider configuration examples and release history.
- [Crossplane at the CNCF](https://www.cncf.io/projects/crossplane/): Sandbox, Incubating and Graduated dates.

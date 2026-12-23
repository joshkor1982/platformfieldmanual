---
title: "Kyverno Field Manual"
description: "Validate, mutate, generate, and verify images at admission, then prove it with reports."
sidebar:
  label: "Kyverno"
  order: 62
---

Download the [Kyverno PDF](/field-manuals/kyverno.pdf) for offline use, the [EPUB](/field-manuals/epub/kyverno.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#kyverno-field-manual).

## About This Manual

This manual is for the engineer who must make a Kubernetes cluster refuse bad resources, correct incomplete ones, create the same defaults in every namespace, verify image signatures, and prove all of it with reports. It covers installing Kyverno, writing each policy type, exceptions, testing with the command-line interface (CLI), reports, safe rollout, performance, and migrating classic policies. It does not cover the Envoy and JSON (non-Kubernetes) uses of the engine. You need a working cluster and `kubectl`; the [Kubernetes Security manual](/docs/kubernetes_security/) explains the API request path and Pod Security Admission that this manual builds on.

It was checked against the official documentation and the v1.20.0 custom resource definitions (CRDs) on 2026-12-12 and written against **Kyverno v1.20.0** (released 2026-11-12) and its Helm chart 3.10.0. Where to go first: to install, read [Deploy Kyverno](#deploy-kyverno); to write a first policy, read [Policy Anatomy](#policy-anatomy); to upgrade an older install, read [Migrate From ClusterPolicy](#migrate-from-clusterpolicy); when deploys are failing, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

## Purpose and Scope

Kyverno is a policy engine for Kubernetes, a graduated project of the Cloud Native Computing Foundation (CNCF) since March 2026. You write policies as ordinary Kubernetes resources, and Kyverno applies them to every object that is created or changed in the cluster. A policy can reject an object ("every Deployment needs a `team` label"), change it ("add `team: unassigned` when the label is missing"), create other objects ("every new namespace gets a default-deny NetworkPolicy"), delete objects on a schedule, or check that a container image carries a valid signature.

Kyverno answers one question in the platform's security chain: may this object be admitted? Admission is the step where the Kubernetes API server decides whether to store a new or changed object. [Trivy](/docs/trivy/) scans images and manifests before deploy, Kyverno admits or denies at the API server, and [Falco](/docs/falco/) detects what running workloads do. Kyverno can refuse an image that Trivy never scanned or that nobody signed, but it cannot see what a container does once it starts.

Policies are written in CEL, the Common Expression Language that Kubernetes itself uses for validation rules. A CEL expression is a short, side-effect-free formula over the object, such as `object.spec.replicas <= 10`.

Validation and image-verification policies follow the same steps: write the policy as a Kubernetes resource, test it offline with the CLI, audit a narrow scope, confirm from the reports that it evaluated what you expect, then enforce it with `Deny`. Mutation, generation and deletion work differently: preview the patched output and the generated or deleted targets before you turn those effects on.

### Kyverno 1.20 CEL Policy API Change

Kyverno 1.20 changes which policy API the engine runs. If you used Kyverno before, read this first. The classic `kyverno.io/v1` `ClusterPolicy` and `Policy` kinds, the `CleanupPolicy` kinds, and the `kyverno.io` `PolicyException` are deprecated since 1.19 and **no longer execute** in 1.20. You can still read, list, export and delete the ones you have, and they show `Ready False` with the reason `Unsupported`. Kyverno's webhook refuses any create or update of them, and the Helm chart blocks an install or upgrade while any exist unless you set `upgrade.acknowledgeLegacyPoliciesNotEnforced=true`. The replacement is the `policies.kyverno.io/v1` family, written in CEL: `ValidatingPolicy`, `MutatingPolicy`, `GeneratingPolicy`, `DeletingPolicy`, and `ImageValidatingPolicy`. This manual writes every policy in that form and keeps one section, [Migrate From ClusterPolicy](#migrate-from-clusterpolicy), for reading the old form and converting it.

### Kyverno Admission Control Architecture

Kyverno is a dynamic admission controller: a webhook the API server calls before it stores an object. The API server authenticates and authorizes a request, applies defaults, then calls the registered admission webhooks before it persists anything. Mutating webhooks run first, serially, in lexical order of their names. Validating webhooks run after that, in parallel, and every one of them must approve. Kyverno registers one `MutatingWebhookConfiguration` and one `ValidatingWebhookConfiguration` for resources. It rewrites their `rules` so the API server sends only the kinds and operations that installed policies match. For example, if no policy matches Pods, no Pod request ever reaches Kyverno. The [Kubernetes Security manual](/docs/kubernetes_security/) walks the full request path.

Four controllers do the work. An `UpdateRequest` in the table is a queue object that Kyverno writes when work must happen after the admission request returns, such as creating a generated resource:

| Controller | Responsibility |
| --- | --- |
| `kyverno-admission-controller` | Serves the webhooks, evaluates policies against admission requests, manages webhook configuration and TLS certificates |
| `kyverno-background-controller` | Generates resources and mutates existing resources by reconciling `UpdateRequest` objects |
| `kyverno-reports-controller` | Runs background scans of existing resources and aggregates results into `PolicyReport` and `ClusterPolicyReport` |
| `kyverno-cleanup-controller` | Executes `DeletingPolicy` schedules and the `cleanup.kyverno.io/ttl` label |

A validating policy has two moments to act. At admission it can deny, warn, or record. In the background the reports controller re-evaluates existing resources every hour by default and writes the result into a report; background scans never block or delete anything, whatever the policy's action says.

Two webhook settings decide what happens when Kyverno itself is slow or down. `failurePolicy: Fail` (the default) makes the API server reject the request when the webhook does not answer. This is called fail closed. `Ignore` lets the request through, which is called fail open. `timeoutSeconds` (default 10, range 1 to 30) is how long the API server waits. A fail-closed webhook with no healthy endpoints blocks every matching request in the cluster; [Webhook Timeout Breaks All Deploys](#webhook-timeout-breaks-all-deploys) covers the recovery.

The figure shows the five steps of one write request and the work Kyverno does after it.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/kyverno-light.svg" alt="Where Kyverno sits in a write request. 1: the API server authenticates and authorizes the request and applies defaults. 2: it calls the mutating webhooks one at a time; Kyverno's admission controller evaluates the matching MutatingPolicy resources and returns a patch. 3: the API server then calls the validating webhooks in parallel. 4: Kyverno evaluates the matching ValidatingPolicy and ImageValidatingPolicy resources and answers allow, deny or warn. 5: only when every webhook allows does the API server store the object in etcd. If Kyverno does not answer within the timeout, the default failurePolicy Fail rejects the request and Ignore lets it through. After admission, Audit results go to the reports controller, which also rescans every existing resource every hour and writes PolicyReport objects. Work that must happen later, such as creating a generated resource, is queued as an UpdateRequest that the background controller reconciles." width="760" height="498" loading="lazy" />
  <img class="fig-d" src="/diagrams/kyverno-dark.svg" alt="" aria-hidden="true" width="760" height="498" loading="lazy" />
  <figcaption>The API server calls Kyverno twice, first to mutate and then to validate, and stores the object only after every webhook allows it. Reports and generated resources come later, from the other controllers.</figcaption>
</figure>

List the webhooks Kyverno currently has registered:

```console
$ kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations
```

## Deploy Kyverno

With the controllers named, install them. Kyverno is a Kubernetes admission controller, so it runs only on Kubernetes; Docker Compose does not apply. Helm is the supported path, and the project also ships a static manifest bundle for clusters that cannot run Helm.

### On Kubernetes With Helm

Choose Helm for every normal install and upgrade; it is the only path the project tests for upgrades. Kyverno runs in its own namespace, `kyverno`, and must not share one with other applications or with `kube-system`. The project publishes the official chart, [`kyverno/kyverno` on Artifact Hub](https://artifacthub.io/packages/helm/kyverno/kyverno). The 3.10.0 chart installs v1.20.0 and declares Kubernetes `>=1.25.0-0`, but the project tests and supports v1.20 only on Kubernetes v1.34 to v1.37. The [Helm manual](/docs/helm/) covers chart repositories and values files.

Add the chart repository:

```console
$ helm repo add kyverno https://kyverno.github.io/kyverno/
```

Refresh the index:

```console
$ helm repo update
```

Install a single-replica instance for a lab (not for production):

```console
$ helm install kyverno kyverno/kyverno --version 3.10.0 -n kyverno --create-namespace
```

Install for high availability (HA), meaning the webhook keeps answering when one pod or node fails. This command runs three admission replicas and two of each other controller:

```console
$ helm install kyverno kyverno/kyverno --version 3.10.0 -n kyverno --create-namespace --set admissionController.replicas=3 --set backgroundController.replicas=2 --set cleanupController.replicas=2 --set reportsController.replicas=2
```

Three is the minimum supported replica count for an HA admission controller. Admission replicas share webhook traffic, so they add capacity as well as availability. The background, reports, and cleanup controllers use leader election (only one replica works at a time), so their extra replicas are standby only. The chart turns on a `PodDisruptionBudget` for any controller with more than one replica.

Confirm every controller is up before you apply a policy:

```console
$ kubectl -n kyverno get pods
```

:::caution
`helm upgrade` to 3.10.0 is blocked by default when any legacy `kyverno.io` policy exists in the cluster, because the upgrade would silently stop enforcing them. [Migrate From ClusterPolicy](#migrate-from-clusterpolicy) covers the check and the acknowledgement flag. Do not pass the flag until the legacy policies are converted or you have accepted that they stop enforcing.
:::

Install the CLI on a workstation with Homebrew (or `kubectl krew install kyverno` for the plugin form):

```console
$ brew install kyverno
```

Print the CLI version, which should match the cluster's Kyverno release:

```console
$ kyverno version
```

Start every new validating or image-verification policy in `Audit` mode on a narrow namespace selector, as [Roll Out a Policy Safely](#roll-out-a-policy-safely) describes, before you enforce anything cluster-wide. Keep registry and webhook credentials that policies reference out of values files in git; the [Secrets manual](/docs/secrets/) covers how.

Uninstall with Helm, which runs a pre-delete hook that removes the webhooks:

```console
$ helm uninstall kyverno -n kyverno
```

:::caution
If the webhook configurations outlive the deployment, every matching request fails closed with no backend to answer. After any uninstall, list `validatingwebhookconfigurations` and `mutatingwebhookconfigurations` and delete the `kyverno-*` entries that remain.
:::

### On Kubernetes With Manifests

Use the static bundle only where Helm itself is unavailable; it has no supported upgrade path. The project attaches an `install.yaml` to every GitHub release, built from the same chart with its default values:

```console
$ kubectl create -f https://github.com/kyverno/kyverno/releases/download/v1.20.0/install.yaml
```

Confirm every controller comes up, the same way as after a Helm install:

```console
$ kubectl -n kyverno get pods
```

Moving to a newer release means deleting and reapplying the bundle, which drops any values you set by hand; plan to migrate to Helm before you need your first upgrade.

## Policy Anatomy

With Kyverno running, the next task is to write a policy. Every policy type shares one skeleton, so learn it once on the most common type. A `ValidatingPolicy` is cluster scoped; a `NamespacedValidatingPolicy` has the same spec and lives in one namespace, so a namespace owner can manage it without cluster-admin. The same pattern repeats for the other kinds (`NamespacedMutatingPolicy`, `NamespacedGeneratingPolicy`, `NamespacedDeletingPolicy`, `NamespacedImageValidatingPolicy`). Each policy is one unit of evaluation: there is no `rules` list and no rule names.

```yaml
apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: require-team-label
spec:
  validationActions:                       # <1>
    - Audit
  failurePolicy: Fail                      # <2>
  webhookConfiguration:
    timeoutSeconds: 10                     # <3>
  evaluation:
    admission:
      enabled: true                        # <4>
    background:
      enabled: true
  matchConstraints:                        # <5>
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['pods']
    excludeResourceRules: []
    namespaceSelector:
      matchExpressions:
        - key: kubernetes.io/metadata.name
          operator: NotIn
          values: ['kube-system', 'kyverno']
  matchConditions:                         # <6>
    - name: not-a-mirror-pod
      expression: "!has(object.metadata.annotations) || !('kubernetes.io/config.mirror' in object.metadata.annotations)"
  variables:                               # <7>
    - name: labels
      expression: "object.metadata.?labels.orValue({})"
  validations:                             # <8>
    - expression: "'team' in variables.labels && variables.labels['team'] != ''"
      message: "label 'team' is required"
```

- `<1>` `Audit` records a failure in the report, `Deny` rejects the request, `Warn` returns an HTTP 299 warning header. `Deny` and `Warn` cannot be combined.
- `<2>` What the API server does when Kyverno cannot answer or the policy itself errors. `Fail` blocks, `Ignore` admits. Default `Fail`.
- `<3>` Default 10 seconds, allowed 1 to 30.
- `<4>` Both default to `true`. Set `background.enabled: false` for any policy that reads `request.userInfo`, because background scans have no admission request.
- `<5>` The same matching fields as `ValidatingAdmissionPolicy`, the policy kind built into Kubernetes: API groups, versions, operations, and plural resource names. The empty string is the core group. Exclude rules win over include rules.
- `<6>` CEL filters applied after `matchConstraints`. Every expression must be true for the policy to apply.
- `<7>` Named CEL expressions, available as `variables.<name>` in later variables, match conditions, and validations.
- `<8>` Each expression must evaluate to `true` for the resource to pass. `messageExpression` can replace `message` with a computed string.

Inside expressions you have `object`, `oldObject` (null on CREATE), `request` (operation, `userInfo`, and so on), `namespaceObject`, `variables`, and `exceptions` (the values an active `PolicyException` grants). The Kubernetes CEL extensions are present: `?.` reads an optional field and `.orValue()` supplies the fallback. For example, `object.metadata.?labels.orValue({})` returns an empty map for a Pod without labels instead of failing.

Pod controllers are covered automatically, a feature Kyverno calls autogen. When a policy matches `pods`, Kyverno also generates variants for Deployments, DaemonSets, StatefulSets, ReplicaSets, ReplicationControllers, Jobs, and CronJobs, so the Deployment is rejected at `kubectl apply` instead of its Pods failing later. Narrow the list with `spec.autogen.podControllers.controllers` or turn it off with `spec.autogen.podControllers.enabled: false`.

Apply a policy:

```console
$ kubectl apply -f require-team-label.yaml
```

Each policy kind has a short name for `kubectl`: `vpol`, `mpol`, `gpol`, `dpol`, and `ivpol`. `PolicyException` and `PolicyReport` (`polr`) are the other two kinds you will type daily.

Confirm the policy compiled and the webhook was updated (the `READY` column reads `True`):

```console
$ kubectl get vpol require-team-label
```

When `READY` stays `False`, the compile error is in `.status.conditionStatus` of the policy object; [Policy Stays Not Ready](#policy-stays-not-ready) shows how to read it.

## Validate

Validation is the type you write most: each entry in `validations` is a CEL expression that must come out `true`. Write the condition that a good object meets, not the condition that breaks the rule. For example, "replicas may not exceed 10" is written `object.spec.replicas <= 10`.

Require a non-empty label on Deployments, with a computed message:

```yaml
apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: require-env-label
spec:
  validationActions: [Audit]
  matchConstraints:
    resourceRules:
      - apiGroups: ['apps']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['deployments']
  validations:
    - expression: "object.metadata.?labels[?'env'].orValue('') != ''"
      messageExpression: "'Deployment ' + object.metadata.name + ' is missing the env label'"
```

Check every container, including init and ephemeral containers, with a shared variable. The Kyverno policy library (the project's set of ready-made policies, covered in [Pod Security Standards](#pod-security-standards)) uses this pattern for every Pod Security control:

```yaml
spec:
  variables:
    - name: allContainers
      expression: >-
        object.spec.containers +
        object.spec.?initContainers.orValue([]) +
        object.spec.?ephemeralContainers.orValue([])
  validations:
    - expression: >-
        variables.allContainers.all(c,
          c.?securityContext.?privileged.orValue(false) == false)
      message: "Privileged containers are not allowed."
```

Compare the object with other objects in the cluster through the `resource` CEL library, which reads objects from the API server. Here the policy reads a ConfigMap of allowed registries. The `registries` key holds registry hostnames separated by commas, with no spaces and no trailing slash, and with the port when the registry uses one, such as `registry.example.test,mirror.example.test:5000`:

```yaml
spec:
  variables:
    - name: allContainers
      expression: >-
        object.spec.containers +
        object.spec.?initContainers.orValue([]) +
        object.spec.?ephemeralContainers.orValue([])
    - name: registries
      expression: >-
        resource.Get("v1", "configmaps", "platform-system", "allowed-registries")
          .data["registries"].split(",")
  validations:
    - expression: >-
        variables.allContainers.all(c,
          variables.registries.exists(r, r != '' && c.image.startsWith(r + '/')))
      message: "Images must come from an allowed registry."
```

The check compares the hostname plus a `/`, not a bare text prefix. A bare `startsWith(r)` also accepts a lookalike such as `registry.example.test.lookalike.test/app`, a different registry whose name begins with an allowed one. Keep that lookalike image as a failing fixture in your tests. An image with no registry part, such as `nginx`, fails the check, which is what you want when only listed registries are allowed.

Match on who is asking with `request.userInfo.username` or `request.userInfo.groups` in a match condition. Set `evaluation.background.enabled: false` on such a policy, because a background scan has no requester.

Match operations beyond CREATE and UPDATE when you need them. `DELETE` protects a resource from deletion; `object` is null on DELETE, so read `oldObject`. `CONNECT` covers `pods/exec` and `pods/portforward` when you list the subresource under `resources`.

`spec.auditAnnotations` attaches computed key-value pairs to the report entry without failing on them.

`spec.autogen.validatingAdmissionPolicy.enabled: true` makes Kyverno emit a Kubernetes `ValidatingAdmissionPolicy`, so the API server enforces the rule with no webhook in the path. In exchange you give up pod-controller autogen, exceptions, background reports, and the Kyverno CEL libraries.

Test every expression against a manifest before it reaches a cluster; [Test Policies With the CLI](#test-policies-with-the-cli) shows how.

## Mutate

Where validation refuses a bad object, mutation corrects it before the API server stores it. A `MutatingPolicy` changes the object before validation runs. Two patch types exist:

- `ApplyConfiguration` is a CEL object literal that Kyverno merges into the resource the same way `kubectl apply --server-side` merges fields. It is the readable default.
- `JSONPatch` is a list of RFC 6902 JSON Patch operations, such as `add`, `replace`, and `remove`, for exact control over arrays and keys.

Mutations in one policy run in order. `reinvocationPolicy: IfNeeded` runs them again when another mutation changed the object.

Add a default `team` label only when none exists; the match condition is the guard:

```yaml
apiVersion: policies.kyverno.io/v1
kind: MutatingPolicy
metadata:
  name: default-team-label
spec:
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['pods']
  matchConditions:
    - name: team-label-missing
      expression: "!has(object.metadata.labels) || !has(object.metadata.labels.team)"
  mutations:
    - patchType: ApplyConfiguration
      applyConfiguration:
        expression: >
          Object{
            metadata: Object.metadata{
              labels: Object.metadata.labels{
                team: "unassigned"
              }
            }
          }
```

The same shape sets any nested default: guard with `!has(object.spec.automountServiceAccountToken)` and return `Object{spec: Object.spec{automountServiceAccountToken: false}}`.

Add a label whose key contains a slash, which needs JSON Patch and an escaped path. The conditional creates the `labels` map when it is absent:

```yaml
spec:
  mutations:
    - patchType: JSONPatch
      jsonPatch:
        expression: >-
          has(object.metadata.labels)
            ? [JSONPatch{op: "add",
                         path: "/metadata/labels/" + jsonpatch.escapeKey("example.com/owner"),
                         value: "platform"}]
            : [JSONPatch{op: "add",
                         path: "/metadata/labels",
                         value: {"example.com/owner": "platform"}}]
```

`ApplyConfiguration` refuses to change atomic fields, which Kubernetes replaces as a whole instead of merging, such as a container's `args`. A merge there would silently drop values. Set `spec.evaluation.useServerSideApply: true` to allow it, or use `JSONPatch`.

Mutate existing resources, not only the one in the request. The trigger is the resource in `matchConstraints`; the targets are resolved from `targetMatchConstraints`, and the background controller applies the change asynchronously through an `UpdateRequest`. On its own, `targetMatchConstraints` selects every matching resource in the cluster, not only those near the trigger. Here a change to a namespace's labels marks every Deployment in that namespace; the `triggerNamespace` variable carries the trigger's name, and `targetMatchConditions` keeps only targets in it:

```yaml
apiVersion: policies.kyverno.io/v1
kind: MutatingPolicy
metadata:
  name: mark-managed-deployments
spec:
  evaluation:
    mutateExisting:
      enabled: true
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['UPDATE']
        resources: ['namespaces']
  matchConditions:
    - name: managed-namespace
      expression: "object.metadata.?labels[?'managed'].orValue('') == 'true'"
  targetMatchConstraints:
    resourceRules:
      - apiGroups: ['apps']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['deployments']
    namespaceSelector:
      matchLabels:
        managed: 'true'
  variables:
    - name: triggerNamespace
      expression: request.object.metadata.name
  targetMatchConditions:
    - name: same-namespace
      expression: object.metadata.namespace == variables.triggerNamespace
  mutations:
    - patchType: ApplyConfiguration
      applyConfiguration:
        expression: >
          Object{
            metadata: Object.metadata{
              labels: Object.metadata.labels{
                managed: "true"
              }
            }
          }
```

Without the `targetMatchConditions` entry, an update to one managed namespace would relabel the Deployments in every managed namespace, and each trigger would load the background controller with the whole cluster's targets. Test the boundary with two managed namespaces: update one, and confirm the Deployments in the other are untouched.

The background controller ships with minimal permissions, and Kyverno checks them when you create the policy. Grant what the targets need through an aggregated ClusterRole: a ClusterRole with a label that makes Kubernetes add its rules to the controller's own role. [Generate](#generate) shows the label. Then watch the queue:

```console
$ kubectl -n kyverno get updaterequests
```

Many requests stuck in `Pending` almost always mean a permission the controller lacks.

Preview any mutation offline. This command writes the patched resources to the `patched/` directory, so you can read the result before it reaches a cluster:

```console
$ kyverno apply <policy>.yaml --resource <manifest>.yaml --output-dir patched/
```

## Generate

Generation goes one step further and creates objects nobody asked for, which is how you give every namespace the same baseline. A `GeneratingPolicy` creates resources when a trigger appears. The trigger is matched like any other policy; the resources come from a CEL expression that calls `generator.Apply(namespace, [resources])`, or from a YAML `template`. The background controller performs the creation, so a missing permission in role-based access control (RBAC) is the usual failure. The [Kubernetes Security manual](/docs/kubernetes_security/) explains RBAC.

Generate a default-deny `NetworkPolicy` and a `ResourceQuota` into every new namespace that is not a system namespace:

```yaml
apiVersion: policies.kyverno.io/v1
kind: GeneratingPolicy
metadata:
  name: namespace-defaults
spec:
  evaluation:
    synchronize:
      enabled: true                        # <1>
    generateExisting:
      enabled: false                       # <2>
    orphanDownstreamOnPolicyDelete:
      enabled: false                       # <3>
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE']
        resources: ['namespaces']
  matchConditions:
    - name: not-system
      expression: "!object.metadata.name.startsWith('kube-') && object.metadata.name != 'kyverno'"
  variables:
    - name: nsName
      expression: object.metadata.name
    - name: defaults
      expression: >-
        [
          {
            "apiVersion": dyn("networking.k8s.io/v1"),
            "kind": dyn("NetworkPolicy"),
            "metadata": dyn({"name": "default-deny"}),
            "spec": dyn({
              "podSelector": dyn({}),
              "policyTypes": ["Ingress", "Egress"]
            })
          },
          {
            "apiVersion": dyn("v1"),
            "kind": dyn("ResourceQuota"),
            "metadata": dyn({"name": "default-quota"}),
            "spec": dyn({
              "hard": dyn({
                "pods": "50",
                "requests.cpu": "4",
                "requests.memory": "8Gi"
              })
            })
          }
        ]
  generate:
    - expression: generator.Apply(variables.nsName, variables.defaults)
```

- `<1>` Keep generated resources matching the policy; edits to them are reverted and changes to the policy propagate. Default `false`.
- `<2>` Set `true` once to run the policy against namespaces that already exist. Default `false`.
- `<3>` With synchronization on, deleting the policy deletes what it generated unless this is `true`.

Grant the background controller the verbs it needs with an aggregated ClusterRole. The documentation's example grants `create` and `update`; synchronization also deletes and re-creates, so grant the full set and confirm with `kubectl auth can-i`:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: kyverno:generate-namespace-defaults
  labels:
    rbac.kyverno.io/aggregate-to-background-controller: 'true'
rules:
  - apiGroups: ['networking.k8s.io']
    resources: ['networkpolicies']
    verbs: ['get', 'list', 'watch', 'create', 'update', 'delete']
  - apiGroups: ['']
    resources: ['resourcequotas']
    verbs: ['get', 'list', 'watch', 'create', 'update', 'delete']
```

Confirm the grant. The command prints `yes` when the background controller may create NetworkPolicies:

```console
$ kubectl auth can-i create networkpolicies --as system:serviceaccount:kyverno:kyverno-background-controller
```

[Generated Resources Do Not Appear](#generated-resources-do-not-appear) walks the failure.

To copy an existing object instead of writing a template, read the source into a variable, `resource.Get("v1", "secrets", "platform-system", "regcred")`, and pass it to `generator.Apply`. Reading a Secret needs `get` on that Secret for the background controller; the documentation grants it with a namespaced Role and RoleBinding rather than a ClusterRole.

Watch generation happen:

```console
$ kubectl get updaterequests -A
```

Statuses are `Pending`, `Completed`, `Failed`, and `Skip`. A `Failed` request carries the API error in its status.

## Verify Images

A signature proves who built an image; checking it at admission means an unsigned or tampered image never runs. Signing itself belongs to the [Cosign manual](/docs/cosign/); this section covers the cluster side. An `ImageValidatingPolicy` checks container image signatures and attestations at admission. An attestation is a signed statement about an image, such as its build provenance (where and how it was built) or its software bill of materials (SBOM, the list of packages inside it). The policy extracts the images from the matched resource (`images.containers`, `images.initContainers`, `images.ephemeralContainers`), filters them with `matchImageReferences`, and evaluates CEL functions against named attestors. By default it also rewrites tags to digests in the admitted object.

Verify a Cosign signature made with a known public key:

```yaml
apiVersion: policies.kyverno.io/v1
kind: ImageValidatingPolicy
metadata:
  name: verify-signed-images
spec:
  validationActions: [Deny]
  failurePolicy: Fail
  webhookConfiguration:
    timeoutSeconds: 15                     # <1>
  evaluation:
    background:
      enabled: false
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['pods', 'pods/ephemeralcontainers']
  matchImageReferences:
    - glob: 'registry.example.test/apps/*'  # <2>
  validationConfigurations:
    mutateDigest: true                     # <3>
    verifyDigest: true
    required: true
  attestors:
    - name: releaseKey
      cosign:
        key:
          data: |
            -----BEGIN PUBLIC KEY-----
            <public-key-pem>
            -----END PUBLIC KEY-----
  validations:
    - expression: >-
        (images.containers + images.initContainers + images.ephemeralContainers).map(image,
          verifyImageSignatures(image, [attestors.releaseKey])).all(count, count > 0)
      message: "Images must be signed with the release key."
```

- `<1>` Registry round trips are slow; raise the timeout above the 10 second default.
- `<2>` Only images matching a glob or CEL `expression` are checked; everything else is skipped even when the Pod matches.
- `<3>` `mutateDigest` pins the admitted Pod to a digest (default `true`), `verifyDigest` requires a digest (default `true`), `required` fails images that no check verified (default `true`).

`verifyImageSignatures` returns the number of valid signatures, so `count > 0` is the pass condition. Name attestors with letters, digits and underscores only: CEL reads `attestors.release-key` as `attestors.release` minus `key`, so a hyphenated name never reaches the attestor. Run the policy through `kyverno test` before you rely on it. The expression checks containers, init containers and ephemeral containers together. Match the `pods/ephemeralcontainers` subresource as well as `pods`: `kubectl debug` adds a debug container to a running pod through that subresource, a separate admission request, so a policy that matches only `pods` never sees it and lets an unsigned image from any registry run.

Verify a keyless signature instead of a key. A keyless signature is tied to the identity of the workflow that signed it, such as a continuous integration (CI) job, and is recorded in Rekor, the public Sigstore transparency log. The [Cosign manual](/docs/cosign/#sign-keylessly-with-the-public-sigstore-instance) explains the mechanism:

```yaml
spec:
  attestors:
    - name: ci
      cosign:
        keyless:
          identities:
            - issuer: https://token.actions.githubusercontent.com
              subject: https://github.com/<org>/<repo>/.github/workflows/release.yml@refs/heads/main
        ctlog:
          url: https://rekor.sigstore.dev
```

Require a signed SLSA provenance attestation and then check its content. SLSA (Supply-chain Levels for Software Artifacts) defines the provenance format. A valid signature alone is not enough, because it proves who signed the statement but not what the statement says:

```yaml
spec:
  attestations:
    - name: provenance
      intoto:
        type: https://slsa.dev/provenance/v1
  validations:
    - expression: >-
        images.containers.map(image,
          verifyAttestationSignatures(image, attestations.provenance, [attestors.ci])
        ).all(count, count > 0)
      message: "A signed SLSA v1 provenance attestation is required."
    - expression: >-
        images.containers.map(image,
          extractPayload(image, attestations.provenance).predicate.buildDefinition.buildType ==
          'https://actions.github.io/buildtypes/workflow/v1'
        ).all(valid, valid)
      message: "The attested build type must be the release workflow."
```

`extractPayload` only works after `verifyAttestationSignatures` succeeded for the same attestation; otherwise it errors. `referrer` attestations (OCI 1.1 artifact types such as an SBOM) take `referrer.type` instead of `intoto.type`.

Reach a private registry with `spec.credentials.secrets`, a list of Secrets that must live in the `kyverno` namespace, or `spec.credentials.providers` (`default`, `google`, `amazon`, `azure`, `github`) for cloud registry helpers.

:::note
Kyverno trusts the public Sigstore roots and the system certificate authority (CA) bundle, not the trust settings of the nodes' container runtime. An internal public key infrastructure (PKI) on the registry, or a private Rekor, needs the `cosign.ctlog` and `cosign.tuf` settings. The admission controller must also be able to reach the registry from inside the cluster. An air-gapped cluster (one with no network path to the internet) that cannot reach a registry should set `failurePolicy: Ignore` and `validationActions: [Audit]` until a registry mirror inside the cluster network is in place. Otherwise every Pod admission fails on the timeout. The CLI verifies the same policy offline with `kyverno apply <policy> --resource <pod> --registry`, using your local registry credentials.
:::

## Pod Security Standards

Most clusters start with the same validation set: the Pod Security Standards, which Kyverno ships as ready-made policies. The Kubernetes Pod Security Standards define three profiles: Privileged (no restrictions), Baseline (blocks known privilege escalations), and Restricted (current hardening best practice, inclusive of Baseline). Kyverno's policy library ships one `ValidatingPolicy` per control, in `Audit` mode, with pod-controller matching built in, and the `kyverno-policies` Helm chart packages the same set.

Baseline, twelve policies: `disallow-capabilities`, `disallow-host-namespaces`, `disallow-host-path`, `disallow-host-ports`, `disallow-host-probes`, `disallow-host-process`, `disallow-privileged-containers`, `disallow-proc-mount`, `disallow-selinux`, `restrict-apparmor-profiles`, `restrict-seccomp`, `restrict-sysctls`.

Restricted, seven more: `disallow-capabilities-strict`, `disallow-privilege-escalation`, `disallow-proc-mount-strict`, `require-run-as-non-root-user`, `require-run-as-nonroot`, `restrict-seccomp-strict`, `restrict-volume-types`.

Install the Baseline set in `Audit` mode with the chart:

```console
$ helm install kyverno-pss kyverno/kyverno-policies --namespace kyverno-policies --create-namespace
```

Move to Restricted and `Enforce` once the reports are clean:

```console
$ helm upgrade kyverno-pss kyverno/kyverno-policies --namespace kyverno-policies --reset-then-reuse-values --set podSecurityStandard=restricted --set validationFailureAction=Enforce
```

The chart keeps the value name `validationFailureAction` (`Audit` or `Enforce`) and maps it to `validationActions` on the rendered `ValidatingPolicy` objects. `validationFailureActionByPolicy` overrides one policy at a time, which is how you enforce most controls while one stays in audit. `podSecurityVersion` pins the checks to a Kubernetes version (`latest` by default), and `vpolExclude` adds namespaces, subjects, or CEL match conditions to every policy.

Apply the library directly with kustomize when you want the raw manifests in Git. The directory is `pod-security-vpol` in the `kyverno/policies` repository (the documentation still names the older `pod-security` path, which no longer exists on `main`):

```console
$ kustomize build https://github.com/kyverno/policies/pod-security-vpol/baseline | kubectl apply -f -
```

Run the library's own tests against the Restricted set before you trust it:

```console
$ kyverno test https://github.com/kyverno/policies/pod-security-vpol/restricted --git-branch main
```

Every library policy honors fine-grained exceptions: `disallow-capabilities` reads `exceptions.allowedValues` for individual capability names, and image-based exceptions appear as `exceptions.allowedImages`. [Exceptions](#exceptions) shows the shape. The library expects exceptions in a dedicated namespace, `policy-exceptions`, locked down with RBAC.

Also consider the built-in Pod Security Admission controller, which the [Kubernetes Security manual](/docs/kubernetes_security/) covers: a namespace label such as `pod-security.kubernetes.io/enforce: baseline` enforces the same profile with no webhook. Kyverno adds what the built-in cannot: pod-controller matching, per-control exceptions, reports for existing workloads, and messages that name the container and field.

## Exceptions

Some workloads cannot meet a policy yet. Record an exception for them instead of weakening the policy for everyone. A `PolicyException` exempts one or more resources from one or more policies, with an expiry, an owner, and optional compensating controls (a substitute check the exempted resource must pass instead). Exceptions are disabled by default and must be confined to a namespace you control, because anyone who can create one can switch a policy off for their workload.

Turn the feature on and restrict it to one namespace:

```console
$ helm upgrade kyverno kyverno/kyverno -n kyverno --version 3.10.0 --reuse-values --set features.policyExceptions.enabled=true --set features.policyExceptions.namespace=policy-exceptions
```

The equivalent container flags are `--enablePolicyException=true` and `--exceptionNamespace=policy-exceptions`; `*` allows every namespace, which you should not do outside a lab.

Grant an exception that expires, names its owner, and demands a compensating control:

```yaml
apiVersion: policies.kyverno.io/v1
kind: PolicyException
metadata:
  name: legacy-batch-runs-as-root
  namespace: policy-exceptions
spec:
  policyRefs:                              # <1>
    - name: require-run-as-nonroot
      kind: ValidatingPolicy
  matchConditions:                         # <2>
    - name: one-workload
      expression: "object.metadata.namespace == 'batch' && object.metadata.name.startsWith('legacy-report')"
  expiresAt: '2027-03-31T00:00:00Z'        # <3>
  properties:                              # <4>
    reason: vendor image runs as root; replacement due in Q1
    ticket: SEC-1234
    approved-by: security-lead@example.test
  validations:                             # <5>
    - expression: "object.metadata.?annotations[?'example.test/network-isolation'].orValue('') == 'strict'"
      message: "Compensating control: the workload must declare network-isolation=strict."
  reportResult: skip                       # <6>
```

- `<1>` One or more policies by kind and name. Kinds: `ValidatingPolicy`, `NamespacedValidatingPolicy`, `ImageValidatingPolicy`, `GeneratingPolicy`, and the mutating kinds. There are no rule names to list.
- `<2>` CEL over the resource being admitted. Always pin the namespace and the name; an exception that matches by label alone is an exception anyone can claim by adding the label. A name prefix such as `legacy-report` still matches any resource whose name starts with it, so anyone who can create workloads in `batch` can claim this exception. Limit who can create resources in that namespace.
- `<3>` RFC 3339. After this instant the exception is ignored for new requests. The object stays; see below for deleting it.
- `<4>` Free-form metadata. The documentation suggests `reason`, `ticket`, and `approved-by`.
- `<5>` Compensating controls evaluated only for `ValidatingPolicy` and `NamespacedValidatingPolicy`. If any is false the exception is not granted and the policy result stands. This example checks an annotation the workload's author writes, so on its own it records intent, not network isolation. It becomes a real control only when something the author cannot change enforces it, such as a default-deny NetworkPolicy that a `GeneratingPolicy` keeps in the namespace ([Generate](#generate)), with RBAC that stops the workload's owners from editing NetworkPolicies there.
- `<6>` How the report records the exempted resource: `skip` (default) or `pass`.

Grant a narrower exception that allows one value rather than the whole policy. The library's capability control consumes `exceptions.allowedValues`; the policy decides what the values mean:

```yaml
spec:
  policyRefs:
    - name: disallow-capabilities
      kind: ValidatingPolicy
  allowedValues: ['SYS_ADMIN']
  matchConditions:
    - name: one-workload
      expression: "object.metadata.namespace == 'team-a' && object.metadata.name == 'build-pod'"
```

Allow one image through an image policy with `spec.images`, a list of globs the policy reads as `exceptions.allowedImages`. Every image, value, and validation not listed stays enforced.

Remove the object itself when it expires by letting the cleanup controller delete it. The TTL label accepts a duration (`5m`, `4h`, `1d`) or an ISO 8601 date, and the controller needs `watch` and `delete` on `policyexceptions`:

```yaml
metadata:
  labels:
    cleanup.kyverno.io/ttl: '2027-03-31'
```

List every exception in the cluster, with owner and expiry:

```console
$ kubectl get policyexceptions -A -o custom-columns='NS:.metadata.namespace,NAME:.metadata.name,POLICY:.spec.policyRefs[*].name,EXPIRES:.spec.expiresAt,TICKET:.spec.properties.ticket'
```

Lock the namespace down. Only the platform or security team should hold `create`, `update`, and `delete` on `policyexceptions.policies.kyverno.io` in `policy-exceptions`; everyone else gets `get` and `list` so they can see what is exempt. Review the list on a schedule; an exception without a ticket or an expiry is a policy gap, not an exception.

## Test Policies With the CLI

Policies are code, so test them like code before they reach a cluster. The CLI runs the same engine as the cluster without a cluster. `kyverno apply` evaluates policies against manifests or against the live cluster; `kyverno test` compares results with expectations in a `kyverno-test.yaml`. Put both in CI (the [Pipelines manual](/docs/pipelines/) covers the CI side) so a policy change is reviewed like code.

Apply one policy to one manifest:

```console
$ kyverno apply require-env-label.yaml --resource deployment.yaml
```

Apply a directory of policies to a directory of manifests and fail the build on any violation:

```console
$ kyverno apply policies/ --resource manifests/
```

The older `--audit-warn` flag, which turned audit failures into warnings, currently has no effect on `ValidatingPolicy`. Keep policies that are still in rollout in their own directory and run them in a CI job that reports without blocking the merge.

Evaluate policies against everything in the current cluster context and write a report instead of denying anything:

```console
$ kyverno apply policies/ --cluster --policy-report
```

Supply admission-only data with `--userinfo <file>` for `request.userInfo` and `--set key=value` or `--values-file` for variables.

On a cluster that already runs many workloads, `--generate-exceptions` writes a `PolicyException` for every violation found. Each one gets a time to live (TTL) of 720 hours by default (`--generated-exception-ttl`). Treat the output as a starting inventory of what to fix, not as a policy decision.

A test lives in a directory with the policy, a `resource.yaml` holding good and bad fixtures, and the test file:

```yaml
apiVersion: cli.kyverno.io/v1alpha1
kind: Test
metadata:
  name: require-env-label
policies:
  - ../require-env-label.yaml
resources:
  - resource.yaml
results:
  - policy: require-env-label
    isValidatingPolicy: true               # <1>
    kind: Deployment
    resources:                             # <2>
      - good-deployment
    result: pass
  - policy: require-env-label
    isValidatingPolicy: true
    kind: Deployment
    resources:
      - bad-deployment-no-labels
      - bad-deployment-empty-env
    result: fail
```

- `<1>` Marks a `policies.kyverno.io` policy; there is no `rule` field because CEL policies have no named rules.
- `<2>` Names of resources in `resource.yaml`. Results are `pass`, `fail`, or `skip`; a mutation test adds `patchedResources`, a generation test adds `generatedResource`.

Run every test under the current directory:

```console
$ kyverno test .
```

Fail when a directory has no tests at all, which catches a renamed file:

```console
$ kyverno test . --require-tests
```

Run one case while you iterate with `--test-case-selector "policy=<policy>, rule=*, resource=<resource>"`, and emit `--output-format junit` for the CI dashboard.

Scaffold a test file from a policy and a fixture:

```console
$ kyverno create test -p require-env-label.yaml -r resource.yaml --pass require-env-label,,good-deployment,,Deployment --fail require-env-label,,bad-deployment-no-labels,,Deployment
```

The five comma-separated fields are policy name, rule name (empty for CEL policies), resource name, resource namespace, and resource kind. Add `--warnings-as-errors` to `kyverno test` and `kyverno apply` in CI so the CI job fails when someone adds a legacy policy back to the repository.

## Reports

Reports are how you prove a policy works and decide when it is safe to enforce. They describe the current state of the cluster against the policies: one `PolicyReport` per namespaced resource in its namespace, and one `ClusterPolicyReport` per cluster-scoped resource. They use the `wgpolicyk8s.io/v1alpha2` API, which is separate from the policy API. The short names are `polr` and `cpolr`. A report disappears when its resource does; reports are state, not history.

Results have five values: `pass`, `fail`, `warn` (a failed check on a policy annotated `policies.kyverno.io/scored: "false"`), `error` (the policy could not be evaluated), and `skip` (a `PolicyException` applied). A resource that did not match a policy produces nothing.

Two sources feed the reports. Admission results from `Audit` policies are written as the request is admitted. A `Deny` blocks the request, so there is no resource and nothing to report; look at Events and metrics for denials. Background scans then evaluate every existing resource against every policy with `evaluation.background.enabled: true`, every hour by default (`backgroundScanInterval`), so a policy applied today reports on workloads deployed last year.

List reports across the cluster with their counts:

```console
$ kubectl get policyreport -A
```

The columns are `KIND`, `NAME`, `PASS`, `FAIL`, `WARN`, `ERROR`, `SKIP`, and `AGE`; the name column is the resource the report describes.

List the cluster-scoped results the same way:

```console
$ kubectl get clusterpolicyreport
```

Read the failures in one namespace, with the policy and message:

```console
$ kubectl get polr -n <namespace> -o json | jq -r '.items[] | .scope.name as $r | .results[]? | select(.result == "fail") | [$r, .policy, .message] | @tsv'
```

Count failures per policy across the cluster. This is one of the numbers that decide whether a policy is ready for `Deny`; [Roll Out a Policy Safely](#roll-out-a-policy-safely) lists the others:

```console
$ kubectl get polr -A -o json | jq -r '[.items[].results[]? | select(.result == "fail") | .policy] | group_by(.) | map({policy: .[0], fails: length}) | .[]'
```

Switch one noisy policy's reports off with the label `reports.kyverno.io/disabled` on the policy (any value).

Reduce what gets stored at all, because every report is an object in [etcd](/docs/etcd/), the cluster's backing store. `--allowedResults` on the controllers defaults to `pass,fail,error,warn,skip`; restricting it to `fail,error,warn` cuts etcd usage on a large cluster. `--enableReporting` selects which rule types report (`validate,mutate,mutateExisting,generate,imageVerify`). Kyverno aggregates intermediate `EphemeralReport` and `ClusterEphemeralReport` objects in `reports.kyverno.io/v1`; they need no manual care.

:::note
Background reporting does not use the webhook namespace selector. A namespace excluded from the webhooks still gets scanned unless the policy's own `matchConstraints` excludes it, so you see audit results for namespaces that are never enforced.
:::

Policy Reporter, a Kyverno subproject, renders these reports as a dashboard and forwards new failures to chat and ticket systems. The next section uses these report counts to decide when a policy may move from `Audit` to `Deny`.

## Roll Out a Policy Safely

A policy that denies on day one blocks deploys you did not know about. Roll it out in stages and let the reports tell you when each stage is done. These stages apply to validation and image-verification policies, the kinds with `validationActions`. For a mutating, generating or deleting policy, preview the patched output with `kyverno apply` and check the targets it would create or delete before you enable it.

Before you begin, check two things. The policy passes `kyverno test` with both good and bad fixtures ([Test Policies With the CLI](#test-policies-with-the-cli)). `kyverno apply --cluster` against the target cluster shows what the policy would catch today.

Step 1, audit a few namespaces. Apply the policy with `validationActions: [Audit]` and a narrow `matchConstraints.namespaceSelector`, then wait one background scan interval (one hour by default):

```console
$ kubectl apply -f policy.yaml
```

Step 2, measure. A count of zero failures means nothing until you know the policy evaluated the resources it should. First confirm the policy is `READY` (use `ivpol` for an `ImageValidatingPolicy`):

```console
$ kubectl get vpol <policy>
```

Then count the policy's results by type across the namespaced reports:

```console
$ kubectl get polr -A -o json | jq '[.items[].results[]? | select(.policy == "<policy>") | .result] | group_by(.) | map({result: .[0], count: length})'
```

If the policy covers cluster-scoped resources, run the same count against the cluster reports:

```console
$ kubectl get cpolr -o json | jq '[.items[].results[]? | select(.policy == "<policy>") | .result] | group_by(.) | map({result: .[0], count: length})'
```

The goal for this stage is zero `fail` and zero `error` results, with a total close to the number of resources the policy should cover, from a scan that ran after your last change. `error` means the policy could not evaluate a resource, which is not a pass. Few or no results mean the policy was not evaluated; [Policy Reports Are Empty or Never Change](#policy-reports-are-empty-or-never-change) lists the causes. Review `skip` results, which come from exceptions, separately.

Step 3, fix or exempt every failure. A fix is a change to the workload. An exemption is a `PolicyException` with an owner and an expiry ([Exceptions](#exceptions)). Every failure ends up in one of these two groups.

Step 4, widen the selector until the policy covers the namespaces it should. Repeat the measurement each time.

Step 5 (optional), warn. Set `validationActions: [Audit, Warn]` for a week. The people running `kubectl apply` then see the message in their terminal while their requests still succeed.

Step 6, enforce. Switch to `validationActions: [Deny]` only when the policy is `READY`, its results cover the resources it should, `fail` and `error` have stayed at zero through a full scan interval, and CI runs the same policy with `kyverno apply` on every merge request.

Roll back by setting the action back to `Audit`. The policy keeps reporting and nothing is blocked. Do not delete the policy to roll back: deleting it also deletes its results from every report.

Roll out `failurePolicy` in stages too. Run a new `ImageValidatingPolicy`, or any policy that calls out of the cluster, with `failurePolicy: Ignore` first. Watch `kyverno_admission_review_duration_seconds` for the added latency ([Performance and Webhook Timeouts](#performance-and-webhook-timeouts)). Change to `Fail` once the dependency has stayed reachable and fast.

Exclude the namespaces that must never be blocked. The chart's default webhook `namespaceSelector` excludes `kube-system`, and the default `resourceFilters` in the `kyverno` ConfigMap skip `kube-system`, `kube-public`, `kube-node-lease`, Events, Nodes, API services, the review kinds, and Kyverno's own Deployments, Services, roles, and service accounts. Keep both intact.

## Performance and Webhook Timeouts

Every matching admission request waits for Kyverno. Latency you add here is latency on every `kubectl apply`, every autoscaler decision, and every controller reconcile in the cluster.

This section uses p99, the 99th percentile latency: 99 of every 100 requests finish faster than this value.

Match narrowly. A policy on `'*'` resources, or on every operation, makes the API server send every write in the cluster through the webhook; the documentation warns that one such policy in a large cluster has significant impact. Including `UPDATE` can mean several times the requests of `CREATE` alone, because status updates are updates. Match the kinds you govern, on the operations where the field can change.

Set each policy's timeout to match what it does. The webhook's registered timeout is the longest any matching policy asked for. A policy that calls a registry or `http.Get` needs 15 to 30 seconds and `failurePolicy: Ignore` until the dependency is stable; a pure CEL policy should finish in milliseconds.

Scale the admission controller horizontally: three replicas is both the HA minimum and the point where the project's benchmark keeps p99 under 650 ms at 500 concurrent creates with the full Pod Security set. The background, reports, and cleanup controllers gain nothing from extra replicas beyond failover; tune their workers instead (`--genWorkers`, default 10; `--backgroundScanWorkers`, default 2).

Give the admission controller memory. The chart's defaults are 128 MiB request and 384 MiB limit; the documentation recommends not setting a CPU limit. Each `OOMKilled` admission pod leaves the fail-closed webhook with one fewer endpoint to answer requests.

Raise the controller's rate limits if logs show client-side throttling. Defaults are `--clientRateLimitQPS=300` and `--clientRateLimitBurst=300`; the troubleshooting guide uses 500 for a reports controller that cannot keep up. Higher values move load onto the API server, so raise them in steps.

Scrape the metrics with [Prometheus](/docs/prometheus/). The chart creates `kyverno-svc-metrics` on port 8000, and `admissionController.serviceMonitor.enabled=true` adds a Prometheus `ServiceMonitor`. Watch these:

| Metric | What It Tells You |
| --- | --- |
| `kyverno_admission_review_duration_seconds` | End-to-end webhook latency, all policies combined; alert on p99 above 1 s for 5 minutes |
| `kyverno_admission_requests_total` | Request volume by kind, operation, and whether it was allowed |
| `kyverno_validating_policy_execution_duration_seconds` | Per-policy latency, so you can find the one slow policy |
| `kyverno_validating_policy_results_total` | Pass and fail counts by policy and execution cause |
| `kyverno_client_queries_total` | API calls Kyverno makes; a spike points at `resource.List` in a policy that runs on many requests |
| `kyverno_controller_drop_total` | Work items a controller gave up on after retries |

The histograms expose `_bucket`, `_sum`, and `_count`, so `histogram_quantile` over `kyverno_admission_review_duration_seconds_bucket` gives the p99 directly.

Watch the size of etcd. Reports scale with the number of resources times the number of policies; the project's measurements show etcd growing by hundreds of megabytes with ten thousand reports. Restrict `--allowedResults`, disable reports on policies nobody reads, and keep the `kube-apiserver` memory headroom the documentation asks for.

## Migrate From ClusterPolicy

Most repositories written before 2026 hold classic `kyverno.io/v1` policies. Read them, convert them, and do it before the 1.20 upgrade, because after the upgrade they no longer run.

A classic policy has `spec.rules`, each with `match`/`exclude`, and exactly one of `validate`, `mutate`, `generate`, or `verifyImages`. Validation is a YAML `pattern` with anchors (`?*` any non-empty value, `=(...)` equality, `^(...)` existence, `X(...)` negation) or a `deny` block of JMESPath conditions. JMESPath is a query language for JSON. `validationFailureAction` is `Audit` or `Enforce`. Variables are JMESPath in double braces, such as `{{ request.object.metadata.name }}`. The 1.11 to 1.19 releases added a `validate.cel` subrule inside the same `ClusterPolicy`, which is how CEL first arrived.

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: require-labels
spec:
  validationFailureAction: Enforce
  rules:
    - name: check-labels
      match:
        any:
          - resources:
              kinds:
                - Pod
      validate:
        message: 'Required labels missing'
        pattern:
          metadata:
            labels:
              app: '?*'
              version: '?*'
```

The same policy as a `ValidatingPolicy`:

```yaml
apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: require-app-version-labels
spec:
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['pods']
  validationActions:
    - Deny
  validations:
    - expression: >
        ['app', 'version'].all(label,
          object.metadata.?labels[label].orValue('') != ''
        )
      message: 'Required labels missing'
```

The mapping, from the migration guide:

| ClusterPolicy | CEL Policy |
| --- | --- |
| `validationFailureAction: Enforce` / `Audit` | `validationActions: [Deny]` / `[Audit]` |
| `rules[].match` kinds, names, namespaces, selectors | `matchConstraints.resourceRules` plus `namespaceSelector`, `objectSelector`, and CEL `matchConditions` |
| `rules[].exclude`, `preconditions`, `celPreconditions` | `matchConstraints.excludeResourceRules` and `matchConditions` |
| `rules[].context` (API calls, ConfigMaps) | `variables` with `resource.Get`, `resource.List`, `http.Get` |
| `validate.pattern`, `anyPattern`, `cel`, `deny` | `validations[].expression` (`deny` logic inverted) |
| `foreach` | CEL comprehensions: `all()`, `exists()`, `map()` |
| `mutate.patchStrategicMerge` / `patchesJson6902` | `MutatingPolicy` with `ApplyConfiguration` / `JSONPatch` |
| `generate` with `data` or `clone` | `GeneratingPolicy` with `generator.Apply` or a template |
| `verifyImages` | `ImageValidatingPolicy` |
| `PolicyException` `exceptions[].policyName` / `ruleNames` | `policyRefs[].name` / not applicable |
| `allowExistingViolations`, `failureActionOverrides` | Not supported; use a `PolicyException` |

The variable names change with the language: `{{ request.object }}` is `object`, `{{ request.oldObject }}` is `oldObject`, `{{ request.operation }}` is `request.operation`, and `{{ serviceAccountName }}` is `request.userInfo.username`. Existing CLI tests keep working against the converted policy; add `isValidatingPolicy: true` to each result.

Count the legacy policies still present:

```console
$ kubectl get clusterpolicies.kyverno.io,policies.kyverno.io -A
```

On 1.20, each of those reports `NotReady`, Kyverno emits a `LegacyPolicyPresent` warning on startup, and the gauge `kyverno_legacy_policies_total` stays above zero until they are gone. Export them before you delete anything, because deleting the CRD later deletes its stored objects:

```console
$ kubectl get clusterpolicies.kyverno.io -o yaml > legacy-clusterpolicies.yaml
```

Export the namespaced legacy policies too:

```console
$ kubectl get policies.kyverno.io -A -o yaml > legacy-policies.yaml
```

:::caution
`helm upgrade` to chart 3.10.0 refuses to proceed while legacy policies exist and names them. Passing `--set upgrade.acknowledgeLegacyPoliciesNotEnforced=true` lets the upgrade through, does not migrate or delete the legacy objects, and leaves them unenforced. Use it only after the converted policies are applied and green.
:::

Upgrade once the legacy inventory is empty, or acknowledged:

```console
$ helm upgrade kyverno kyverno/kyverno -n kyverno --version 3.10.0 --reuse-values
```

A YAML (non-Helm) install is not blocked. The legacy objects stay, marked `NotReady`, and you can downgrade to a release that still enforces them.

There is no automatic converter. Convert by hand, then check each result with the Kyverno Playground (the project's browser-based policy tester) and `kyverno apply`. The `kyverno migrate --resource validatingpolicies.policies.kyverno.io` command does not convert classic policies; it only rewrites stored objects to the current CRD version after an API version change.

## Failure Modes and Fixes

Each entry starts from what you see. It lists the likely causes, most likely first, then the commands that tell them apart, then the fix.

### Apply Is Denied by a Kyverno Policy

Symptom: `kubectl apply` fails with a message from a Kyverno webhook, or a Deployment is created but its Pods never appear.

Causes: the resource breaks a policy in `Deny` mode, or a Pod that a controller creates breaks it. In the second case the controller sees the denial, not you.

Read the message first. Kyverno returns the policy name and the `message` from the failing validation. When the failure is in a Pod created by a controller, run `kubectl describe` on the ReplicaSet or Job and read its events.

List recent policy violation events across the cluster:

```console
$ kubectl get events -A --field-selector reason=PolicyViolation
```

Run the manifest through the CLI with the cluster's policies to reproduce the denial offline:

```console
$ kyverno apply <policy>.yaml --resource <manifest>.yaml --detailed-results
```

Fix: change the resource so it meets the policy. If the resource must go through now, set the policy to `Audit` or grant a `PolicyException` with an expiry ([Exceptions](#exceptions)). Do not delete the policy; deleting it also erases its results from the reports.

### Webhook Timeout Breaks All Deploys

Symptom: every create or update of a matching kind fails with `context deadline exceeded` or a timeout calling the Kyverno webhook. In the worst case the Kyverno pods themselves cannot start, because a fail-closed policy matches Pods in the `kyverno` namespace.

Causes, most likely first:

- The admission controller is down or restarting, often `OOMKilled` (killed for using more memory than its limit).
- Someone removed the default exclusions, so a policy now matches the `kyverno` or `kube-system` namespace.
- The control plane cannot reach the webhook port 9443 on the nodes. This happens on private GKE or EKS clusters with a custom CNI (Container Network Interface) plugin.
- A policy calls a slow registry or `http.Get` and runs past its `timeoutSeconds`.

Check whether the admission controller is running at all:

```console
$ kubectl -n kyverno get pods
```

Read why an admission pod is not running or keeps restarting; look for `OOMKilled` in the last state:

```console
$ kubectl -n kyverno describe pod <admission-pod>
```

Break the deadlock when Kyverno is down and the API server is refusing everything. Deleting the webhook configurations stops all Kyverno admission checks until the controller re-creates them on start. Delete the validating side:

```console
$ kubectl delete validatingwebhookconfiguration kyverno-resource-validating-webhook-cfg
```

Then the mutating side:

```console
$ kubectl delete mutatingwebhookconfiguration kyverno-resource-mutating-webhook-cfg
```

Restart the controller so it re-registers:

```console
$ kubectl -n kyverno rollout restart deployment kyverno-admission-controller
```

Then fix the cause:

- Memory: raise the admission controller's memory limit.
- Exclusions: confirm `kube-system` is in the webhook `namespaceSelector`, and that the system namespaces and Kyverno's own resources are in the `resourceFilters` of the `kyverno` ConfigMap. Put back anything that was removed.
- Network: add the firewall or security group rule that lets the control plane reach port 9443, or set `hostNetwork` in the chart.
- Slow dependency: raise that policy's `timeoutSeconds` and set `failurePolicy: Ignore` until the dependency is fixed.

As a last resort while you repair, the chart value `features.forceFailurePolicyIgnore.enabled=true` forces every Kyverno webhook to `Ignore`. Revert it when the controller is healthy.

### Policy Stays Not Ready

Symptom: `kubectl get vpol` (or `mpol`, `gpol`, `ivpol`, `dpol`) shows `READY` as `False`, and the policy does nothing.

Cause: Kyverno could not compile the policy. The usual reasons are a CEL syntax error, a type error such as comparing a string with a number, or a reference to a variable that is not defined.

Read the policy's status, where Kyverno writes the compile error under `status.conditionStatus`:

```console
$ kubectl get vpol <policy> -o yaml
```

Fix the expression the message names, test it offline with `kyverno apply` ([Test Policies With the CLI](#test-policies-with-the-cli)), and apply the policy again.

### Policy Is Ready but Nothing Happens

Symptom: the policy is `READY`, the resource is created, nothing is denied and nothing appears in the report.

Causes, most likely first:

- The resource name is singular (`pod`) instead of plural (`pods`).
- The API group is wrong. For example, `deployments` live in `apps`, not the core group.
- The namespace is excluded by `resourceFilters`, the webhook selector, or the policy's own `namespaceSelector`.
- The requester is in `excludeGroups` (`system:nodes` by default) or `excludeUsernames`.
- A `matchCondition` is false because the field is absent and the expression did not use `?.`.
- The request is an `UPDATE` and the policy lists only `CREATE`.

Confirm the webhook asks for that kind and operation. If it is missing, the policy's `matchConstraints` do not say what you think:

```console
$ kubectl get validatingwebhookconfiguration kyverno-resource-validating-webhook-cfg -o yaml
```

Reproduce offline, which removes the webhook from the question:

```console
$ kyverno apply <policy>.yaml --resource <manifest>.yaml --detailed-results
```

When the offline run matches but the cluster does not, set the admission controller flag `--dumpPayload=true` and reproduce. Read the AdmissionReview (the request the API server sent) in the admission controller logs, where Secrets are redacted. Remove the flag afterward. `-v=4` adds variable resolution to the logs. Both settings are for troubleshooting only.

Read the admission controller logs:

```console
$ kubectl -n kyverno logs deployment/kyverno-admission-controller
```

### Mutation Does Not Appear on the Resource

Symptom: the resource is admitted but the label, default, or annotation is missing.

Causes, most likely first:

- The `MutatingPolicy` is not ready: a CEL type error leaves it not ready and nothing applies. Check `READY` in `kubectl get mpol`.
- The mutating webhook does not list the kind.
- Another mutating webhook or a controller overwrites your change after Kyverno runs, or a later Kyverno mutation changes the object after yours.
- A `matchCondition` guard such as "label missing" is false because the label exists with an empty value.
- The patch targets an atomic field (container `args`, projected volumes), which `ApplyConfiguration` cannot write.
- For mutate-existing policies, the background controller lacks a permission on the targets.

Preview the patch offline before you look any further; the patched resource lands in `patched/`:

```console
$ kyverno apply <policy>.yaml --resource <manifest>.yaml --output-dir patched/
```

For mutate-existing policies, read the update requests in the `kyverno` namespace:

```console
$ kubectl -n kyverno get updaterequests
```

Fix: for ordering problems, set `reinvocationPolicy: IfNeeded`. For atomic fields, turn on `evaluation.useServerSideApply` or use `JSONPatch`. For mutate-existing policies, grant the background controller the verbs the targets need through an aggregated ClusterRole ([Generate](#generate)).

### Policy Reports Are Empty or Never Change

Symptom: `kubectl get polr -A` shows nothing, or counts that never change.

Causes, most likely first:

- The reports controller is down or restarting.
- The policy has `evaluation.background.enabled: false`, or carries the `reports.kyverno.io/disabled` label.
- The policy is in `Deny` mode and denies everything it matches. Admission results are written only for admitted requests, so there is nothing to report at admission.
- The controller flags exclude the result: `--backgroundScan` is off, `--allowedResults` omits the result you expect, or `--enableReporting` omits the rule type.
- The scan has not run yet. Background scans run every `backgroundScanInterval` (default 1h).
- The reports controller lacks `get`, `list`, and `watch` on a custom resource kind, which produces `error` results or nothing.

Check the reports controller is running without restarts:

```console
$ kubectl -n kyverno get deployment kyverno-reports-controller
```

Look for throttling and permission errors:

```console
$ kubectl -n kyverno logs deployment/kyverno-reports-controller
```

Fix the policy or flag the checks point to. After a change, wait one scan interval, or restart the reports controller to trigger a scan.

### Signed Images Are Denied or Verification Times Out

Symptom: Pods with correctly signed images are denied, or verification takes so long the webhook times out.

Causes, most likely first:

- The admission controller cannot reach the registry or Rekor from inside the cluster, or does not trust the registry's CA.
- Credentials for a private registry are missing. Kyverno uses `spec.credentials.secrets` in the `kyverno` namespace or a `providers` helper, not the Pod's `imagePullSecrets`.
- The `matchImageReferences` glob does not match the exact reference in the Pod spec. For example, a bare `nginx` does not match a `docker.io/` pattern. An unmatched image is skipped silently, while `required: true` fails a matched image that no check verified.
- The registry is slow and the policy's `timeoutSeconds` is too short.

Separate the signature from reachability. Verify from a workstation with the same key or identity using `cosign verify` ([the Cosign manual](/docs/cosign/#verify-a-keyless-signature-by-identity)). If that passes, the problem is the controller's path to the registry or to Rekor.

Reproduce from the CLI, which uses your local registry credentials:

```console
$ kyverno apply <policy>.yaml --resource <pod>.yaml --registry --detailed-results
```

Fix the cause:

- A private CA needs the chart's CA bundle settings. A private Rekor needs `cosign.ctlog.url` and `rekorPubKey`.
- Add the registry Secret to `spec.credentials.secrets`, in the `kyverno` namespace.
- Correct the glob to match the exact image reference.
- Raise `timeoutSeconds` toward 30 for slow registries.
- In an air-gapped cluster, mirror signatures with the images and point `cosign.source.repository` at the mirror, or run with `failurePolicy: Ignore` and `Audit` until you can.

### Generated Resources Do Not Appear

Symptom: the trigger resource is created, but no downstream resource appears.

Causes, most likely first:

- The background controller lacks permission to create the generated kind. Generation runs in the background controller, not the admission controller, so grants to the admission controller do not help.
- The aggregated ClusterRole is missing the `rbac.kyverno.io/aggregate-to-background-controller: 'true'` label.
- The ClusterRole names the resource in singular form instead of plural.
- The trigger existed before the policy, and `generateExisting` is off.

List the update requests and read the `Failed` ones, which carry the API error in their status:

```console
$ kubectl get updaterequests -A
```

Check the controller's permission for the generated kind:

```console
$ kubectl auth can-i create <plural-resource> --as system:serviceaccount:kyverno:kyverno-background-controller
```

Fix the ClusterRole and repeat the check until it prints `yes`. For triggers that existed before the policy, set `evaluation.generateExisting.enabled: true`.

### Helm Upgrade Fails and Lists Legacy Policies

Symptom: `helm upgrade` to chart 3.10.0 stops with an error that names `kyverno.io` policies.

Cause: the chart refuses to upgrade while classic `ClusterPolicy` or `Policy` objects exist, because 1.20 no longer enforces them.

List the legacy policies the chart found:

```console
$ kubectl get clusterpolicies.kyverno.io,policies.kyverno.io -A
```

Fix: convert each one to a `policies.kyverno.io/v1` policy and apply it, as [Migrate From ClusterPolicy](#migrate-from-clusterpolicy) describes. Pass `--set upgrade.acknowledgeLegacyPoliciesNotEnforced=true` only after the converted policies are applied and their reports are clean.

## Quick Reference

| Task | Command or Field |
| --- | --- |
| Install HA | `helm install kyverno kyverno/kyverno --version 3.10.0 -n kyverno --create-namespace --set admissionController.replicas=3 --set backgroundController.replicas=2 --set cleanupController.replicas=2 --set reportsController.replicas=2` |
| Install from the static bundle | `kubectl create -f https://github.com/kyverno/kyverno/releases/download/v1.20.0/install.yaml` |
| Controllers and policies ready | `kubectl -n kyverno get pods`, then `kubectl get vpol,mpol,gpol,ivpol,dpol` |
| Compile error | `kubectl get vpol <policy> -o yaml`, read `status.conditionStatus` |
| Audit / Deny / Warn | `spec.validationActions: [Audit]`, `[Deny]`, `[Audit, Warn]` |
| Fail open / closed, timeout | `spec.failurePolicy: Ignore` / `Fail` (default); `spec.webhookConfiguration.timeoutSeconds: 10` (1 to 30) |
| Skip background scan | `spec.evaluation.background.enabled: false` |
| Match and filter | `matchConstraints.resourceRules[]` (plural `resources`); `matchConditions[].expression` |
| Optional field | `object.metadata.?labels[?'team'].orValue('')` |
| Every container | `object.spec.containers + object.spec.?initContainers.orValue([])` |
| Cluster lookup | `resource.Get("v1", "configmaps", "<ns>", "<name>")` |
| Mutate | `patchType: ApplyConfiguration` with `Object{...}`; `patchType: JSONPatch` with `[JSONPatch{op, path, value}]` |
| Generate | `generator.Apply(variables.ns, [variables.obj])`; RBAC label `rbac.kyverno.io/aggregate-to-background-controller: 'true'` |
| Verify signature | `images.containers.map(i, verifyImageSignatures(i, [attestors.<name>])).all(c, c > 0)` |
| Exceptions on | `--set features.policyExceptions.enabled=true --set features.policyExceptions.namespace=<ns>` |
| Exception expiry | `spec.expiresAt: '2027-03-31T00:00:00Z'`; label `cleanup.kyverno.io/ttl: '2027-03-31'` |
| Test offline | `kyverno apply <policy> --resource <manifest>`; `kyverno test . --require-tests` |
| Preview a mutation | `kyverno apply <policy> --resource <manifest> --output-dir patched/` |
| Reports | `kubectl get polr -A`; `kubectl get cpolr` |
| Denial events | `kubectl get events -A --field-selector reason=PolicyViolation` |
| Webhooks | `kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations` |
| Unblock cluster | delete `kyverno-resource-validating-webhook-cfg` and `kyverno-resource-mutating-webhook-cfg`, then `kubectl -n kyverno rollout restart deployment kyverno-admission-controller` |
| Generate queue | `kubectl get updaterequests -A` |
| Legacy inventory | `kubectl get clusterpolicies.kyverno.io,policies.kyverno.io -A` |
| p99 latency | `kyverno_admission_review_duration_seconds` (alert above 1 s) |

## Sources

- [https://kyverno.io/docs/](https://kyverno.io/docs/) (Kyverno documentation, v1.20.0)
- [https://kyverno.io/docs/introduction/how-kyverno-works/](https://kyverno.io/docs/introduction/how-kyverno-works/) (controllers, webhooks, reports)
- [https://kyverno.io/docs/installation/installation/](https://kyverno.io/docs/installation/installation/) (Helm commands, chart 3.10.0, HA replica counts, the static `install.yaml` bundle)
- [https://artifacthub.io/packages/helm/kyverno/kyverno](https://artifacthub.io/packages/helm/kyverno/kyverno) (the official chart listing, current and past chart versions)
- [https://kyverno.io/docs/installation/releases/](https://kyverno.io/docs/installation/releases/) (supported Kubernetes versions v1.34 to v1.37, patch support window)
- [https://www.cncf.io/announcements/2026/03/24/cloud-native-computing-foundation-announces-kyvernos-graduation/](https://www.cncf.io/announcements/2026/03/24/cloud-native-computing-foundation-announces-kyvernos-graduation/) (CNCF graduation)
- [https://kyverno.io/docs/installation/customization/](https://kyverno.io/docs/installation/customization/) (container flags, resource filters, webhook selectors, aggregated roles)
- [https://kyverno.io/docs/installation/scaling/](https://kyverno.io/docs/installation/scaling/) (benchmarks, wildcard warning, reports footprint)
- [https://kyverno.io/docs/installation/upgrading/](https://kyverno.io/docs/installation/upgrading/) (1.20 legacy policy gate and acknowledgement)
- [https://kyverno.io/docs/policy-types/validating-policy/](https://kyverno.io/docs/policy-types/validating-policy/) (ValidatingPolicy spec)
- [https://kyverno.io/docs/policy-types/mutating-policy/](https://kyverno.io/docs/policy-types/mutating-policy/) (MutatingPolicy, ApplyConfiguration, JSONPatch, mutate existing)
- [https://kyverno.io/docs/policy-types/generating-policy/](https://kyverno.io/docs/policy-types/generating-policy/) (GeneratingPolicy, generator.Apply)
- [https://kyverno.io/docs/policy-types/image-validating-policy/](https://kyverno.io/docs/policy-types/image-validating-policy/) (ImageValidatingPolicy, attestors, attestations)
- [https://kyverno.io/docs/policy-types/cel-libraries/](https://kyverno.io/docs/policy-types/cel-libraries/) (resource, http, image, and user libraries)
- [https://kyverno.io/docs/guides/migration-to-cel/](https://kyverno.io/docs/guides/migration-to-cel/) (ClusterPolicy to CEL field mapping, timeline)
- [https://kyverno.io/docs/guides/exceptions/](https://kyverno.io/docs/guides/exceptions/) (PolicyException, compensating controls)
- [https://kyverno.io/docs/guides/reports/](https://kyverno.io/docs/guides/reports/) (PolicyReport, results, flags)
- [https://kyverno.io/docs/guides/pod-security/](https://kyverno.io/docs/guides/pod-security/) (Pod Security Standards chart and profiles)
- [https://kyverno.io/docs/guides/ttl-cleanup/](https://kyverno.io/docs/guides/ttl-cleanup/) (cleanup.kyverno.io/ttl)
- [https://kyverno.io/docs/guides/troubleshooting/](https://kyverno.io/docs/guides/troubleshooting/) (symptoms and fixes)
- [https://kyverno.io/docs/guides/admission-controllers/](https://kyverno.io/docs/guides/admission-controllers/) (webhook ordering, failurePolicy, timeouts)
- [https://kyverno.io/docs/reference/metrics/](https://kyverno.io/docs/reference/metrics/) (metric names)
- [https://kyverno.io/docs/kyverno-cli/reference/kyverno\_apply/](https://kyverno.io/docs/kyverno-cli/reference/kyverno_apply/) and [kyverno\_test](https://kyverno.io/docs/kyverno-cli/reference/kyverno_test/) (CLI flags, including `--output-dir` and the current state of `--audit-warn`)
- [https://github.com/kyverno/kyverno/tree/v1.20.0/config/crds/policies.kyverno.io](https://github.com/kyverno/kyverno/tree/v1.20.0/config/crds/policies.kyverno.io) (CRD schemas: fields, enums, defaults)
- [https://github.com/kyverno/kyverno/tree/v1.20.0/charts/kyverno](https://github.com/kyverno/kyverno/tree/v1.20.0/charts/kyverno) (values defaults, legacy policy check)
- [https://github.com/kyverno/policies](https://github.com/kyverno/policies) (pod-security-vpol, test layout, EXCEPTIONS.md)
- [https://github.com/kyverno/kyverno/releases/tag/v1.20.0](https://github.com/kyverno/kyverno/releases/tag/v1.20.0) (release, 2026-11-12)

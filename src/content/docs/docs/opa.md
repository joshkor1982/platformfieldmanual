---
title: "Open Policy Agent Field Manual"
description: "Write and test Rego policy with Open Policy Agent, run OPA as a standalone decision service, and enforce ConstraintTemplates and Constraints on Kubernetes with Gatekeeper."
sidebar:
  label: "OPA"
  order: 49
---

Download the [Open Policy Agent PDF](/field-manuals/opa.pdf) for offline use, the [EPUB](/field-manuals/epub/opa.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#open-policy-agent-field-manual).

## About This Manual

This manual covers Open Policy Agent (OPA) as a general-purpose policy engine: writing and testing Rego, the policy language, running OPA as a standalone decision service behind a REST API, and Gatekeeper, the Kubernetes admission controller built on OPA's engine, with its own ConstraintTemplate and Constraint objects. It leaves out OPA's use as an Envoy or Istio external authorization plugin, its SQL and data-filtering features (Partial Evaluation against UCAST and SQL), and Styra's commercial products built around it. You need Docker and Docker Compose for the standalone sections and a disposable Kubernetes cluster for the Gatekeeper sections; [the Kubernetes Security manual](/docs/kubernetes_security/) covers the admission control path Gatekeeper plugs into, and [the Kyverno manual](/docs/kyverno/) covers Kubernetes's other mainstream policy engine, which this manual compares against directly.

This manual was written against **OPA 1.23.2** (released 2026-12-09) and **Gatekeeper 3.24.0** and its Helm chart, also versioned 3.24.0 (released 2026-12-09). Every command, flag and default was checked against the official OPA and Gatekeeper documentation on 2026-12-12, and the Rego examples and `opa test` output in this manual were run against OPA 1.23.2 in a container to confirm them. OPA is a **Graduated** project of the Cloud Native Computing Foundation (CNCF), the foundation that also hosts Kubernetes; the CNCF's project page shows it moved to Graduated, its highest maturity level, on 2021-01-29. Gatekeeper is not itself a separate CNCF project: it lives in the `open-policy-agent` GitHub organization and is governed by the same community, but the CNCF's project page for OPA does not list it as a separately hosted project, so treat Gatekeeper as part of the OPA ecosystem rather than as its own graduated or incubating entry.

## What It Is

A policy engine answers one narrow question: given this input, what does the rule say? OPA takes a JSON-like input document, evaluates a policy written in **Rego**, OPA's own query language, and returns a decision, also JSON. Nothing about OPA is specific to Kubernetes: the same engine can decide whether an API request is authorized, whether a Terraform plan is safe to apply, or whether a CI pipeline configuration meets a rule, by changing only what input you send it and what Rego you load.

A minimal policy, saved as `authz.rego`:

```rego
package authz

default allow := false

allow if {
	input.method == "GET"
}
```

Evaluate it against an input document:

```console
$ opa eval -d authz.rego -i input.json -f pretty 'data.authz.allow'
```

With `input.json` containing `{"method": "GET"}`, this prints `true`; with `{"method": "POST"}`, it prints `false`, because no rule makes `allow` true and the `default` takes over. That request-in, decision-out shape is everything OPA does; every section after this one is about how that shape gets wired into a real system.

A few ideas carry the rest of this manual:

- **Package**: a namespace for a set of rules, declared with `package <name>` at the top of a file, and the path OPA uses to address them (`package authz` makes the rule above addressable as `data.authz.allow`).
- **Rule**: a named piece of logic that produces a value. `allow := false` is a **complete rule**: it has one value. `violation contains msg if { ... }` is a **partial rule**: it can produce a set of values, one per way the body matches.
- **Input and data**: `input` is the request-specific document you send with each query; `data` is everything else OPA already knows, including other rules and any reference data you loaded alongside the policy.
- **Decision**: the value OPA returns. A decision can be a boolean (`allow`), a set of violation messages, or any other JSON value a rule computes.
- **Bundle**: a signed, versioned tarball of Rego files and data, the unit OPA downloads, reloads and audits in production instead of individual files.

## Rego Basics

Since OPA 1.0, every policy you write by default uses **Rego v1**: `if` is required to introduce a rule's body when the rule has one, and `contains` is required for a partial set rule, both shown above. Confirm which Rego version a build defaults to:

```console
$ opa version
```

A 1.23.2 binary reports `Rego Version: v1` in that output. Older policy written for Rego v0, before this default changed, used the same rule names with no `if` and different negation semantics; OPA still runs v0 modules that declare `import rego.v1` or are explicitly loaded with the v0 parser, which matters when you inherit policy written before 2025.

Write a rule that collects every reason a request is denied, using a partial set rule instead of a single boolean, so the caller sees every problem at once instead of only the first one found:

```rego
package authz

deny contains msg if {
	input.method == "DELETE"
	not input.user.is_admin
	msg := "only admins may delete"
}

deny contains msg if {
	count(input.path) == 0
	msg := "path is required"
}
```

Querying `data.authz.deny` against a request that fails both rules returns a set with both messages, not just one; a caller then checks `count(deny) == 0` to decide whether to allow the request. This "collect every violation" pattern is the same shape Gatekeeper's own Rego target uses, covered in [Gatekeeper: ConstraintTemplates and Constraints](#gatekeeper-constrainttemplates-and-constraints).

Use `default` to give a rule a defined value when nothing else sets one; without it, a rule that no body satisfies is `undefined`, not `false`, which matters because `undefined` and `false` behave differently to a caller checking truthiness in some languages. Compare two inputs against the same rule to see the difference directly in the terminal:

```console
$ opa eval -d authz.rego -i input.json 'data.authz.allow'
```

Format a file into Rego's canonical style, the `gofmt` of Rego, before committing it:

```console
$ opa fmt -l authz.rego
```

Running with `-l` (list) alone prints the filename only when it would change; drop `-l` and add `-w` to rewrite the file in place. Check a file for syntax and type errors without evaluating anything, which is cheap enough to run on every save:

```console
$ opa check authz.rego
```

## Test Policies With `opa test`

Rego tests are themselves Rego: a rule whose name starts with `test_` passes when it evaluates to `true` and fails otherwise, and the convention is to put them in a file whose name ends in `_test.rego`, in the same package with `_test` appended. Save this beside `authz.rego` as `authz_test.rego`:

```rego
package authz_test

import data.authz

test_delete_denied_for_non_admin if {
	authz.deny["only admins may delete"] with input as {
		"method": "DELETE",
		"user": {"is_admin": false},
	}
}

test_delete_allowed_for_admin if {
	count(authz.deny) == 0 with input as {
		"method": "DELETE",
		"user": {"is_admin": true},
		"path": ["x"],
	}
}
```

`with input as {...}` overrides the input for just that expression, so a test needs no separate input file. Run every test in the directory:

```console
$ opa test . -v
```

Against the policy and test above, this prints:

```text
data.authz_test.test_delete_denied_for_non_admin: PASS
data.authz_test.test_delete_allowed_for_admin: PASS
--------------------------------------------------------------------------------
PASS: 2/2
```

Each line also carries a parenthetical run time in microseconds, omitted above because it varies from run to run; what matters is that both report `PASS` and the summary line shows `2/2`.

A test that evaluates to `undefined` or any value other than `true` is reported `FAIL`; a runtime error (dividing by zero, comparing incompatible types) is reported `ERROR`, a distinct outcome from a failed assertion. Prefix a rule name `todo_` instead of `test_` to have the runner report it `SKIPPED`, a deliberate marker for a test you have written but not finished.

Measure which lines your tests actually exercise:

```console
$ opa test --coverage --format=json .
```

The JSON report lists covered and not-covered line ranges per file with an overall percentage; a rule body that is never true, or a branch no test input reaches, shows up as not covered even though the file parses and runs cleanly. Put `opa check`, `opa test` and `opa fmt -l` in CI on every change to a policy; none of them need a running server or a cluster, so they belong before anything that does.

## Deploy OPA and Gatekeeper

This manual covers OPA in two shapes: a standalone decision service you call over HTTP, and Gatekeeper, which embeds the same engine inside a Kubernetes admission webhook. Docker Compose applies to the standalone service, because OPA has no dependency on Kubernetes and runs as one ordinary container. Compose does not apply to Gatekeeper: it is a Kubernetes admission controller and custom resource set, so it runs only on a cluster, the same way [Cilium](/docs/cilium/) or [Kyverno](/docs/kyverno/) do.

### OPA as a Standalone Service With Docker Compose

The project publishes the `openpolicyagent/opa` image on Docker Hub, versioned to match each OPA release. The default tag has no shell or package manager, by design, to keep the image small and its attack surface narrow; this lab uses the `-debug` variant, which adds a small BusyBox userland, specifically so its healthcheck below has a `wget` to call. Prefer the default, shell-less tag outside this lab.

Put at least one policy file where the container can load it. Save this as `policies/authz.rego`:

```rego
package authz

default allow := false

allow if {
	input.method == "GET"
}
```

Write `compose.yaml`. The command tells OPA to run as a server, bind every interface on its default port, and load every policy under `/policies` at startup:

```yaml
services:
  opa:
    image: openpolicyagent/opa:1.23.2-debug
    command: ["run", "--server", "--addr=0.0.0.0:8181", "--log-level=info", "/policies"]
    ports:
      - "8181:8181"
    volumes:
      - ./policies:/policies:ro
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:8181/health"]
      interval: 10s
      timeout: 3s
      retries: 3
    restart: unless-stopped
```

Start it:

```console
$ docker compose up -d
```

Confirm the container reports healthy:

```console
$ docker compose ps
```

Confirm the server answers at all, which runs OPA's own built-in health check policy:

```console
$ curl -s http://localhost:8181/health
```

A healthy server returns `{}`. Prove the loaded policy actually decides something by posting an input to it:

```console
$ curl -s -X POST http://localhost:8181/v1/data/authz/allow -H 'Content-Type: application/json' -d '{"input":{"method":"GET"}}'
```

This returns `{"result":true}`; the same call with `"method":"POST"` returns `{"result":false}`, confirmed against the exact policy and compose file above.

### Gatekeeper on Kubernetes With Helm

The project publishes the official chart, [`gatekeeper/gatekeeper` on its own chart repository](https://open-policy-agent.github.io/gatekeeper/charts), also listed on [Artifact Hub](https://artifacthub.io/packages/helm/gatekeeper/gatekeeper). An official plain-manifest install also exists (`kubectl apply -f https://raw.githubusercontent.com/open-policy-agent/gatekeeper/v3.24.0/deploy/gatekeeper.yaml`), generated from the same chart; prefer Helm so upgrades and values changes stay declarative instead of a second `kubectl apply` of a large generated file.

Add the chart repository:

```console
$ helm repo add gatekeeper https://open-policy-agent.github.io/gatekeeper/charts
```

Refresh the local index:

```console
$ helm repo update
```

The chart's defaults are already production-shaped (three replicas, a 60-second audit interval); a values file lets you see and pin them rather than trust an unread default:

```yaml
# values.yaml
replicas: 3
auditInterval: 60
constraintViolationsLimit: 20
logLevel: INFO
```

Install the pinned chart version into its own namespace:

```console
$ helm install gatekeeper gatekeeper/gatekeeper --version 3.24.0 --namespace gatekeeper-system --create-namespace -f values.yaml
```

Confirm every Gatekeeper pod is running:

```console
$ kubectl get pods -n gatekeeper-system
```

Confirm the webhook configurations exist, which is what actually puts Gatekeeper in the request path:

```console
$ kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations -l gatekeeper.sh/system=yes
```

These steps are a lab starting point. For production, review `validatingWebhookFailurePolicy` (the chart defaults it to `Ignore`, meaning the API server admits a request Gatekeeper cannot reach in time, covered in [When It Breaks](#when-it-breaks)), size the audit controller for the number of resources in the cluster, and keep the values file in version control so a rebuild is a replay. [The Secrets manual](/docs/secrets/) covers keeping any external data provider credentials out of that file.

## Query OPA Over Its REST API

A standalone OPA server exposes the same decision-making this manual's `opa eval` examples run locally, over HTTP, so any service can call it instead of embedding the engine. The Data API, under `/v1/data`, is the one most callers use: a `GET` with no input reads a document as it currently stands, and a `POST` with a JSON body evaluates the matched rules against that body as `input`, exactly as shown in the Compose example above.

Manage policy modules directly through the Policy API, keyed by a name you choose:

```console
$ curl -X PUT http://localhost:8181/v1/policies/authz -H 'Content-Type: text/plain' --data-binary @authz.rego
```

List every policy currently loaded:

```console
$ curl -s http://localhost:8181/v1/policies
```

The Policy API is useful for a lab or a quick push, but most production deployments load policy from a **bundle** instead: a gzipped tarball of Rego and data files that OPA polls from an HTTP server (or a cloud object store) on an interval, verifies, and hot-reloads without a restart. Build one from a directory of policy files:

```console
$ opa build -b . -o bundle.tar.gz
```

Configuring OPA to poll a bundle server is a `--config-file` concern, not a command-line flag, and belongs with [the Pipelines manual](/docs/pipelines/)'s coverage of where that server and its signing keys live; this manual's scope stops at building the bundle and confirming `opa test` passes before it ships.

## Gatekeeper: ConstraintTemplates and Constraints

Gatekeeper splits a policy into two Kubernetes objects. A **ConstraintTemplate** holds the logic and declares the schema for its parameters; a **Constraint** is an instance of that template, naming which resources it applies to and supplying its parameters. This split is deliberate: a platform team publishes the template once, and application teams or other platform engineers create constraints against it without touching Rego.

By default, a ConstraintTemplate's `rego` field accepts Rego v0 syntax, the form Gatekeeper has used since before OPA defaulted to v1; the project phased this in deliberately so existing templates kept working. Save this template, which denies a Namespace missing any of a required set of labels:

```yaml
apiVersion: templates.gatekeeper.sh/v1
kind: ConstraintTemplate
metadata:
  name: k8srequiredlabels
spec:
  crd:
    spec:
      names:
        kind: K8sRequiredLabels
      validation:
        openAPIV3Schema:
          type: object
          properties:
            labels:
              type: array
              items:
                type: string
  targets:
    - target: admission.k8s.gatekeeper.sh
      rego: |
        package k8srequiredlabels

        violation[{"msg": msg, "details": {"missing_labels": missing}}] {
          provided := {label | input.review.object.metadata.labels[label]}
          required := {label | label := input.parameters.labels[_]}
          missing := required - provided
          count(missing) > 0
          msg := sprintf("you must provide labels: %v", [missing])
        }
```

Rego v1 syntax, with `contains` and `if`, is available but only under a different field, `targets[].code[].engine: Rego` with `source.version: "v1"`, not the legacy `rego` field; write new templates that way when the rest of your Rego already assumes v1. `spec.crd.spec.validation.openAPIV3Schema` must declare a `type` at every level (a structural schema), which is what lets the API server itself reject a Constraint whose `parameters` do not match, instead of Gatekeeper discovering the mistake at evaluation time.

Apply the template:

```console
$ kubectl apply -f k8srequiredlabels-template.yaml
```

Confirm the new `K8sRequiredLabels` kind exists:

```console
$ kubectl get constrainttemplates
```

Create a Constraint that enforces the template against every Namespace except the cluster's own system namespaces, requiring one label:

```yaml
apiVersion: constraints.gatekeeper.sh/v1beta1
kind: K8sRequiredLabels
metadata:
  name: ns-must-have-team-label
spec:
  enforcementAction: deny
  match:
    kinds:
      - apiGroups: [""]
        kinds: ["Namespace"]
    scope: Cluster
    excludedNamespaces: ["kube-*", "gatekeeper-system"]
  parameters:
    labels: ["team"]
```

Apply it:

```console
$ kubectl apply -f ns-must-have-team-label.yaml
```

Try creating a Namespace without the label; the API server rejects it with the Rego rule's own message. `enforcementAction` has three values: `deny` (the default, rejects the request), `dryrun` (evaluates and records a violation without blocking anything, the safe setting while a new constraint is rolling out), and `warn` (allows the request but returns a warning the client displays). Roll a new constraint out in `dryrun`, read its recorded violations, then move it to `deny`, the same staged approach [the Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) uses for a new admission policy.

`match.scope: Cluster` matters specifically because Namespace objects are themselves cluster-scoped; leaving `scope` at its default (`*`) can make a constraint match unexpected cluster-scoped resources through `namespaces` or `namespaceSelector`, which filter by an object's own namespace, not the kind of resource it is.

## Audit and Referential Data

Admission alone only catches a resource at the moment someone creates or updates it, so Gatekeeper runs a separate **audit** loop against every existing resource in the cluster, by default every 60 seconds (`--audit-interval`, the chart's `auditInterval` value), independent of whether a cluster-wide `dryrun` or `deny` enforcement action is set. Violations the audit finds appear on the Constraint's own status:

```console
$ kubectl get k8srequiredlabels ns-must-have-team-label -o jsonpath='{.status.violations}'
```

Only the most recent audit's violations are kept, capped by `--constraint-violations-limit` (default `20`, the chart's `constraintViolationsLimit`), because a Constraint object itself has the same size limit any Kubernetes API object does; `status.totalViolations` still counts everything found, even past the cap, so a Constraint reporting 20 listed violations and a much higher total is not actually smaller than it looks.

A constraint that must compare a resource against other resources, not only itself (uniqueness across every Pod in a namespace, for example) needs Gatekeeper's **sync** feature, because a single admission request only ever carries the one object being admitted. Add the kinds you need replicated into Gatekeeper's cache through a `Config` object, which must be named `config` and is a cluster singleton:

```yaml
apiVersion: config.gatekeeper.sh/v1alpha1
kind: Config
metadata:
  name: config
  namespace: gatekeeper-system
spec:
  sync:
    syncOnly:
      - group: ""
        version: "v1"
        kind: "Namespace"
```

A synced object becomes queryable in Rego under `data.inventory`, which is what lets a referential constraint's Rego ask "does any other object already have this value" instead of only "does this one object look right." Sync every kind a constraint actually reads and nothing more; each synced kind is extra memory held in every Gatekeeper pod.

## Running Disconnected

A standalone OPA server has no required network dependency at all once its image and policy files are local: the healthcheck above, the Data API, and `opa test` all run against what is already on disk, so a disconnected site needs only the image (mirrored to a local registry) and its policy bundle, carried across the same way you would carry any other artifact. If you do configure OPA to poll a remote bundle server, that server itself needs to be reachable on the disconnected side, or OPA keeps serving its last good bundle and logs the fetch failure, which is a safe default but one you should confirm rather than assume.

Gatekeeper's dependency is the usual Kubernetes one: the controller images (`openpolicyagent/gatekeeper` and `openpolicyagent/gatekeeper-crds`) must be in a registry the cluster can reach, pinned by digest for a site that gets no chance to notice a tag moved, and `enableExternalData` (on by default in the chart) should stay off unless an external data provider's own endpoint is also reachable from inside the cluster; an external data call that cannot reach its provider fails the same way a slow admission webhook does.

## Choosing OPA Gatekeeper

Both OPA Gatekeeper and [Kyverno](/docs/kyverno/) answer the same Kubernetes question, "may this object be admitted," as a validating (and in Gatekeeper's case, mutating) admission webhook, with an audit loop behind it. The real choice is what language your platform team wants to maintain policy in, and how much that policy needs to reach beyond Kubernetes.

Reach for Gatekeeper when policy already exists, or will exist, outside Kubernetes too: the same Rego, or the same skill at writing it, carries to a standalone OPA service fronting an internal API, a CI gate reading Terraform plan JSON, or an Envoy sidecar, because Gatekeeper is a thin Kubernetes-specific shell around the general OPA engine this manual's first half covers. Rego is also a real, general-purpose query language: it can express a rule that needs to reason over an arbitrary graph of related data (Gatekeeper's `data.inventory`, synced cluster objects) more directly than a per-field validation expression can, at the cost of a language most platform engineers have to learn specifically for this purpose.

Reach for Kyverno when the policy only ever needs to reason about Kubernetes objects, and the team writing it already knows Kubernetes YAML better than it knows (or wants to learn) a new query language. Kyverno's CEL-based `ValidatingPolicy` reads close to a Kubernetes-native validation rule, ships a ready-made Pod Security Standards policy library, and adds generation (creating other objects from a trigger) and existing-resource mutation as first-class policy types, neither of which OPA or Gatekeeper do natively; Gatekeeper's own mutation feature is narrower, limited to `Assign` and `AssignMetadata` object types rather than a general patch pipeline. Kyverno also has no standalone, non-Kubernetes mode at all: there is no equivalent of running it as a lone decision service the way [Deploy OPA and Gatekeeper](#deploy-opa-and-gatekeeper) runs OPA under Compose.

Many platforms end up running Kyverno for Kubernetes-native rules (labels, resource quotas, Pod Security) and OPA, standalone, for policy that genuinely spans more than one system; that split, not an exclusive choice, is usually the right call once a platform has more than one kind of policy to enforce.

## When It Breaks

### `opa test` Reports FAIL on a Rule That Looks Correct

Symptom: a test fails, but reading the policy by eye suggests it should pass.

Likely causes, in order: the rule evaluates to `undefined` rather than `false` because no branch matched and there is no `default`, the test's `with input as` block does not cover every field the rule reads, or a typo in a field name silently produces `undefined` instead of an error (Rego does not error on a missing map key by default). Run the rule directly with verbose evaluation to see what actually happened:

```console
$ opa eval -d authz.rego -i input.json --format=pretty --explain=full 'data.authz.allow'
```

Add a `default`, fix the input fixture, or correct the field name once `--explain=full` shows which expression never became true.

### Gatekeeper Admits an Object a Constraint Should Have Denied

Symptom: a resource that should violate a Constraint is created anyway, with no error.

Likely causes, in order: `validatingWebhookFailurePolicy` is `Ignore` (the chart's default) and the webhook timed out or was unreachable for that request, so the API server admitted the object without an answer from Gatekeeper; the Constraint's `match` criteria do not actually select the resource; or `enforcementAction` is `dryrun` or `warn`, not `deny`. Check whether Gatekeeper even saw the request:

```console
$ kubectl logs -n gatekeeper-system -l gatekeeper.sh/operation=webhook --tail=100
```

Confirm the Constraint's `enforcementAction` and `match` fields match what you expect, and raise `validatingWebhookTimeoutSeconds` or investigate pod resource pressure if timeouts are the actual cause; only switch `failurePolicy` to `Fail` once you trust the webhook's availability, because `Fail` blocks every matching request when Gatekeeper itself is down.

### A Constraint's Violations Never Update

Symptom: you fixed every known-bad resource, but `status.violations` on the Constraint still lists them.

Cause: the number you are reading is from the last audit run, not live; the audit loop runs on its own interval (`auditInterval`, default 60 seconds) and does not re-run on demand just because you fixed something. Confirm an audit has actually run since your fix by checking the controller's logs for the current audit cycle, or wait out one interval, then re-read:

```console
$ kubectl get <constraint-kind> <name> -o jsonpath='{.status.auditTimestamp}'
```

### A Referential Constraint Never Sees Other Objects

Symptom: a Rego rule that reads `data.inventory` always behaves as if no other objects exist.

Cause: the `Config` object is missing, misnamed, or its `syncOnly` list does not include the kind the rule reads; Gatekeeper only replicates what `Config` and any `SyncSet` objects name. Confirm the singleton exists and lists the right kind:

```console
$ kubectl get config.config.gatekeeper.sh config -n gatekeeper-system -o yaml
```

Add the missing `group`, `version` and `kind` entry to `syncOnly`; the object becomes queryable under `data.inventory` once the next sync cycle completes.

### A ConstraintTemplate Fails to Install

Symptom: `kubectl apply` on a ConstraintTemplate succeeds, but `kubectl get constrainttemplates` never shows the new kind, or Constraints of that kind are rejected.

Likely causes, in order: the `rego` field has a syntax error that only surfaces at compile time, the `openAPIV3Schema` is missing a `type` at some level (not a structural schema), or the template mixes the legacy `rego` field with a `code[]` entry in a way the two cannot both satisfy. Read the template's own status for the compile error:

```console
$ kubectl get constrainttemplate <name> -o jsonpath='{.status}'
```

Fix the Rego syntax, add the missing `type` declarations, or pick one of `rego` or `code[]` rather than both.

## Quick Reference

| Task | Command |
| --- | --- |
| Evaluate a query against an input file | `opa eval -d <policy.rego> -i <input.json> -f pretty '<query>'` |
| Check syntax and types without evaluating | `opa check <file-or-dir>` |
| Format Rego, listing files that would change | `opa fmt -l <file-or-dir>` |
| Run every test in a directory | `opa test <dir> -v` |
| Run tests with coverage | `opa test --coverage --format=json <dir>` |
| Build a bundle | `opa build -b <dir> -o bundle.tar.gz` |
| Run OPA as a server | `opa run --server --addr=0.0.0.0:8181 <policy-dir>` |
| Query the Data API | `curl -X POST http://<host>:8181/v1/data/<path> -d '{"input": {...}}'` |
| Install Gatekeeper | `helm install gatekeeper gatekeeper/gatekeeper --version 3.24.0 -n gatekeeper-system --create-namespace` |
| List constraint templates | `kubectl get constrainttemplates` |
| Read a constraint's violations | `kubectl get <constraint-kind> <name> -o jsonpath='{.status.violations}'` |

| Gatekeeper `enforcementAction` | Behavior |
| --- | --- |
| `deny` (default) | Rejects the admission request |
| `dryrun` | Records violations, admits the request anyway |
| `warn` | Admits the request, returns a warning to the client |

| Rego test outcome | Meaning |
| --- | --- |
| `PASS` | The `test_` rule evaluated to `true` |
| `FAIL` | The rule evaluated to `false` or `undefined` |
| `ERROR` | A runtime error occurred during evaluation |
| `SKIPPED` | The rule was prefixed `todo_` instead of `test_` |

## Sources

- [OPA releases](https://github.com/open-policy-agent/opa/releases): version numbers and release dates, including the Rego v1 default.
- [Gatekeeper releases](https://github.com/open-policy-agent/gatekeeper/releases) and [Helm chart](https://artifacthub.io/packages/helm/gatekeeper/gatekeeper): version numbers, release dates and chart values.
- [Policy language](https://www.openpolicyagent.org/docs/policy-language): Rego syntax, packages, rules, `default`, and the `if` and `contains` keywords.
- [Policy testing](https://www.openpolicyagent.org/docs/policy-testing): `opa test` conventions, `with ... as` input overrides, and `--coverage`.
- [REST API reference](https://www.openpolicyagent.org/docs/rest-api): the Data, Policy, Compile and Health APIs this manual's standalone section calls.
- [CLI reference](https://www.openpolicyagent.org/docs/cli): `opa eval`, `opa build`, `opa fmt`, `opa check`, and `opa run --server` flags.
- [`openpolicyagent/opa` on Docker Hub](https://hub.docker.com/r/openpolicyagent/opa): image tags, the shell-less default image, and the `-debug` variant this manual's Compose lab uses for its healthcheck.
- [Gatekeeper ConstraintTemplates](https://open-policy-agent.github.io/gatekeeper/website/docs/constrainttemplates): the `rego` field, the `code[]` Rego v1 path, and structural schema requirements.
- [Gatekeeper audit](https://open-policy-agent.github.io/gatekeeper/website/docs/audit) and [sync](https://open-policy-agent.github.io/gatekeeper/website/docs/sync): the audit interval, violation limits, the `Config` object and `data.inventory`.
- [Open Policy Agent at the CNCF](https://www.cncf.io/projects/open-policy-agent/): the Sandbox, Incubating and Graduated dates this manual's About section cites.

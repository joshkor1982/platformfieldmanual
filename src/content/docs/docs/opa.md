---
title: "Open Policy Agent Field Manual"
description: "Write and test Rego policy with Open Policy Agent, run OPA as a standalone decision service, and enforce ConstraintTemplates and Constraints on Kubernetes with Gatekeeper."
sidebar:
  label: "OPA"
  order: 67
---

Download the [Open Policy Agent PDF](/field-manuals/opa.pdf) for offline use, the [EPUB](/field-manuals/epub/opa.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#open-policy-agent-field-manual).

## About This Manual

This manual is for engineers who need policy decisions in their platform. It follows two tracks on one engine, Open Policy Agent (OPA): writing and testing Rego policy and running OPA as a standalone decision service, and enforcing policy on Kubernetes with Gatekeeper. It leaves out OPA as an Envoy or Istio authorization plugin, partial evaluation and commercial products built around OPA. You need Docker and Docker Compose for the standalone track and a disposable Kubernetes cluster for Gatekeeper. To write your first policy, start at [Purpose and Scope](#purpose-and-scope); if something fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Commands, flags and defaults were checked against the official OPA and Gatekeeper documentation on 2026-12-12, for **OPA 1.23.2** and **Gatekeeper 3.24.0** with its Helm chart, also 3.24.0. Both releases came out on 2026-12-09. The Rego examples and their output were run against OPA 1.23.2 in a container. OPA is a Graduated project of the Cloud Native Computing Foundation (CNCF), the foundation that also hosts Kubernetes. Graduated is the CNCF's highest maturity level, and OPA reached it on 2021-01-29. Gatekeeper lives in the same `open-policy-agent` GitHub organization and community, but the CNCF does not list it as a separate project.

## Purpose and Scope

A policy engine answers one narrow question: given this input, what does the rule say? OPA takes an input document in JSON, evaluates a policy written in **Rego**, OPA's own query language, and returns a decision, also in JSON. Nothing about OPA is specific to Kubernetes. The same engine can decide whether an API request is authorized, whether a Terraform plan is safe to apply, or whether a CI pipeline configuration follows a rule. You change only the input you send and the Rego you load.

The examples use the `opa` command-line tool. Download the binary for your platform from the [OPA releases page](https://github.com/open-policy-agent/opa/releases), or run any `opa` command inside the `openpolicyagent/opa` image.

Save this minimal policy as `authz.rego`:

```rego
package authz

default allow := false

allow if {
	input.method == "GET"
}
```

Save the request to check as `input.json`:

```json
{"method": "GET"}
```

Evaluate the policy against the input:

```console
$ opa eval -d authz.rego -i input.json -f pretty 'data.authz.allow'
```

`-d` loads the policy file, `-i` loads the input file, and `-f pretty` prints the result in a readable form. The last argument is the query: the value you want OPA to compute. This command prints `true`. Change the method in `input.json` to `"POST"` and the same command prints `false`, because no rule makes `allow` true and the `default` value applies. Every use of OPA has this shape: a request goes in, a decision comes out. The rest of the manual shows how to connect that shape to a real system. The figure shows the two ways it does so: a standalone OPA server that your services call over HTTP, and Gatekeeper, which the Kubernetes API server calls during admission.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/opa-light.svg" alt="Two ways to run the same OPA engine, in two lanes. In the standalone lane, your service sends a POST to /v1/data on the OPA server at port 8181 with a JSON input and gets a JSON decision back. OPA itself dials the bundle server every 60 to 120 seconds to download the latest policy bundle. In the Kubernetes lane, you send kubectl apply to the API server on port 6443. The API server calls the Gatekeeper admission webhook with an AdmissionReview of the object, and Gatekeeper answers allow or deny from its Constraints. Separately, the Gatekeeper audit controller lists existing objects from the API server every 60 seconds and writes violations to each Constraint's status." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/opa-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The red parts run the same engine. Notice who dials whom: your service and the API server ask for decisions, while OPA itself polls the bundle server for new policy.</figcaption>
</figure>

These terms appear in every later section:

- **Package**: a namespace for a set of rules, declared with `package <name>` at the top of a file. It is also the path OPA uses to address the rules: `package authz` makes the rule above addressable as `data.authz.allow`.
- **Rule**: a named piece of logic that produces a value. `allow := false` is a **complete rule**: it has one value. `deny contains msg if { ... }` is a **partial rule**: it produces a set of values, one for each way its body matches.
- **Input and data**: `input` is the document you send with each query. `data` is everything else OPA already knows, including other rules and any reference data you loaded with the policy.
- **Decision**: the value OPA returns. A decision can be a boolean (`allow`), a set of violation messages, or any other JSON value a rule computes.
- **Undefined**: the result of a complete rule when no rule body matches and the rule has no `default`. Undefined is not `false`; [Rego Basics](#rego-basics) shows the difference. A partial set rule with no members is an empty set, not undefined.
- **Bundle**: a compressed archive (a `.tar.gz` file) of Rego files and data, with a version, that OPA downloads and loads as one unit. A bundle can be signed so OPA verifies it before loading it.

## Rego Basics

This section shows how to write rules that collect every problem, how to turn them into one decision, why `default` matters, and how to keep files formatted and valid. Since OPA 1.0, OPA parses policy as **Rego v1** by default. Rego v1 requires the `if` keyword before a rule body and the `contains` keyword for a partial set rule, as in `authz.rego` above and the `deny` rules below. Check which Rego version your binary uses:

```console
$ opa version
```

A 1.23.2 binary prints `Rego Version: v1` in that output. Policy written before OPA 1.0 is often **Rego v0**, which has no `if` or `contains` keywords. OPA 1.x refuses to load a v0 file unless you pass `--v0-compatible`. A file that already starts with `import rego.v1` was written in v1 syntax and loads without the flag. [OPA Rejects an Older Policy With a Parse Error](#opa-rejects-an-older-policy-with-a-parse-error) shows how to convert an old file.

The `allow` rule above is an **allow list**: it says yes only to what it names. A policy can instead collect the reasons to say no in a **deny set**, so the caller sees every problem at once instead of only the first one. OPA does not connect a rule named `allow` to a rule named `deny`; the names mean nothing to it. Your caller reads one decision, so define that decision once, with an explicit precedence. Replace the contents of `authz.rego` with this version, in which `allow` is true only when the `deny` set is empty:

```rego
package authz

default allow := false

allow if {
	count(deny) == 0
}

deny contains msg if {
	input.method == "DELETE"
	not input.user.is_admin
	msg := "only admins may delete"
}

deny contains msg if {
	not input.path
	msg := "path is required"
}

deny contains msg if {
	input.path
	not is_array(input.path)
	msg := "path must be an array"
}

deny contains msg if {
	count(input.path) == 0
	msg := "path must not be empty"
}
```

The caller reads `data.authz.allow` and treats only `true` as permission; `data.authz.deny` tells it why a request was refused. A query for `data.authz.deny` against a request that breaks several rules returns a set with every message. Each requirement on the input needs its own rule. `count(input.path) == 0` alone fires only when `path` is present and empty: when the input has no `path`, `count(input.path)` is undefined and the rule body stops there without adding a message. That is why the missing and wrong-type cases have rules of their own. Gatekeeper uses the same "collect every violation" pattern, as [Gatekeeper: ConstraintTemplates and Constraints](#gatekeeper-constrainttemplates-and-constraints) shows.

Give a complete rule a `default` when the caller needs a value every time. Without a default, a complete rule that no body satisfies is undefined, not `false`. To see this, add a rule with no default to `authz.rego`:

```rego
is_get if {
	input.method == "GET"
}
```

With `{"method": "POST"}` in `input.json`, query the new rule:

```console
$ opa eval -d authz.rego -i input.json -f pretty 'data.authz.is_get'
```

The command prints `undefined`, while the same query for `data.authz.allow` prints `false`. Over the REST API the difference is larger: an undefined decision returns `{}` with no `result` key at all, so a caller that reads `result` gets nothing. Use an explicit default on a complete decision such as `allow` when the caller requires `true` or `false`. A partial set such as `deny` is different: with no members it evaluates to an empty set, so do not give it a conflicting complete default. Defaults cover only evaluation inside OPA. Decide separately how the caller treats a missing result, an evaluation error and a failed connection to OPA; refusing the request is the safe choice for an authorization check.

Format a file in Rego's standard style before you commit it. `opa fmt` does for Rego what `gofmt` does for Go: it rewrites spacing and layout to one standard form. List the files that would change:

```console
$ opa fmt -l authz.rego
```

`-l` (list) prints a filename only when formatting would change it. Replace `-l` with `-w` to rewrite the file in place. In CI, add `--fail` so the command exits non-zero when a file needs formatting:

```console
$ opa fmt -l --fail .
```

Check files for syntax and type errors without evaluating anything. The check is fast enough to run on every save:

```console
$ opa check authz.rego
```

## Test Policies With `opa test`

After the policy parses, prove it decides correctly. Rego tests are also Rego. A rule whose name starts with `test_` passes when it evaluates to `true` and fails otherwise. By convention, tests live in a file whose name ends in `_test.rego`, in a package named after the policy's package with `_test` added. Save this beside `authz.rego` as `authz_test.rego`:

```rego
package authz_test

import data.authz

test_delete_denied_for_non_admin if {
	not authz.allow with input as {
		"method": "DELETE",
		"user": {"is_admin": false},
		"path": ["x"],
	}
	authz.deny["only admins may delete"] with input as {
		"method": "DELETE",
		"user": {"is_admin": false},
		"path": ["x"],
	}
}

test_delete_allowed_for_admin if {
	authz.allow with input as {
		"method": "DELETE",
		"user": {"is_admin": true},
		"path": ["x"],
	}
}

test_get_denied_without_path if {
	not authz.allow with input as {"method": "GET"}
}

test_get_denied_with_empty_path if {
	not authz.allow with input as {"method": "GET", "path": []}
}

test_get_denied_with_malformed_path if {
	not authz.allow with input as {"method": "GET", "path": "x"}
}
```

Each test checks `allow`, the decision the caller reads, not only the `deny` set behind it, and the last three cover the missing, empty and wrong-type `path` cases. `with input as {...}` replaces the input for that one expression, so a test needs no separate input file. Run every test in the directory:

```console
$ opa test . -v
```

Against the policy and tests above, the command prints this output. Each `PASS` line also ends with the run time in parentheses, left out here because it changes from run to run. The tests can also print in a different order:

```text
authz_test.rego:5:
data.authz_test.test_delete_denied_for_non_admin: PASS
authz_test.rego:18:
data.authz_test.test_delete_allowed_for_admin: PASS
authz_test.rego:26:
data.authz_test.test_get_denied_without_path: PASS
authz_test.rego:30:
data.authz_test.test_get_denied_with_empty_path: PASS
authz_test.rego:34:
data.authz_test.test_get_denied_with_malformed_path: PASS
--------------------------------------------------------------------------------
PASS: 5/5
```

The runner reports one of four results for each test:

- `PASS`: the rule evaluated to `true`.
- `FAIL`: the rule evaluated to `false`, to undefined, or to any value other than `true`.
- `ERROR`: evaluation hit a runtime error, such as a division by zero or a comparison of incompatible types.
- `SKIPPED`: the test name has `todo_` in front of it, as in `todo_test_delete_logged`. Use this to mark a test you have written but not finished. A rule named only `todo_<name>`, without `test_`, is not a test, and the runner does not report it. A skipped test makes `opa test` exit non-zero unless you pass `--exit-zero-on-skipped`.

Measure which lines your tests reach:

```console
$ opa test --coverage --format=json .
```

The JSON report lists the covered and not-covered lines for each file and an overall `coverage` percentage. A rule body that no test input reaches shows as not covered, even though the file parses and runs. To fail a CI job when coverage drops, add `--threshold`, which makes the command exit non-zero below the given percentage:

```console
$ opa test --coverage --threshold 80 .
```

Against the files in this manual, coverage is 95.24 percent, so the command passes and prints the report. The `not_covered` list for `authz.rego` names the two lines of `is_get`, the one rule no test reaches. With `--threshold 99`, the same run fails with `Code coverage threshold not met: got 95.24 instead of 99.00`. Add a test that reaches a rule before you rely on it.

Run `opa check`, `opa test` and `opa fmt -l --fail` in CI on every policy change. None of them needs a server or a cluster, so run them before any step that does.

## Deploy OPA and Gatekeeper

After the policy passes its tests, run it where other systems can ask it for decisions. This manual covers two ways to run OPA: a standalone decision service you call over HTTP, and Gatekeeper, which puts the same engine inside a Kubernetes admission webhook. An **admission controller** is a component that the Kubernetes API server asks before it stores an object, so it can reject or change that object; [the Kubernetes Security manual](/docs/kubernetes_security/) explains that path. Docker Compose fits the standalone service, because OPA has no dependency on Kubernetes and runs as one ordinary container. Compose does not fit Gatekeeper. Gatekeeper is a Kubernetes admission controller with its own custom resources, so it runs only on a cluster, the same as [Cilium](/docs/cilium/) or [Kyverno](/docs/kyverno/), the other common Kubernetes policy engine.

### OPA as a Standalone Service With Docker Compose

The project publishes the `openpolicyagent/opa` image on Docker Hub, with a tag for each OPA release. The default tag has no shell or package manager, which keeps the image small and leaves an attacker less to work with. This lab uses the `-debug` tag, which adds a small BusyBox userland so the healthcheck below has a `wget` command to call. Outside a lab, use the default tag and check health from outside the container.

Put at least one policy file where the container can load it. Save this as `policies/authz.rego`:

```rego
package authz

default allow := false

allow if {
	input.method == "GET"
}
```

Write `compose.yaml`. The command runs OPA as a server and loads every policy under `/policies` at startup. OPA listens on `localhost:8181` by default, which a published container port cannot reach, so the command sets `--addr=0.0.0.0:8181` to listen on every interface inside the container. The `ports` entry publishes it on the host's loopback address only, so only clients on this host can reach it:

```yaml
services:
  opa:
    image: openpolicyagent/opa:1.23.2-debug
    command: ["run", "--server", "--addr=0.0.0.0:8181", "--log-level=info", "/policies"]
    ports:
      - "127.0.0.1:8181:8181"
    volumes:
      - ./policies:/policies:ro
    healthcheck:
      test: ["CMD", "wget", "--spider", "-q", "http://localhost:8181/health"]
      interval: 10s
      timeout: 3s
      retries: 3
    restart: unless-stopped
```

This server has no authentication. Any client that reaches port 8181 can read, replace or delete its policy, which is why the lab publishes it on loopback only. Before any remote client calls it, design secured access: turn on the `--authentication` and `--authorization` options of `opa run`, serve it over TLS, and restrict the network path, as the OPA security documentation describes.

Start the service:

```console
$ docker compose up -d
```

Confirm the container reports `healthy`:

```console
$ docker compose ps
```

Ask the server's health endpoint directly:

```console
$ curl -s http://localhost:8181/health
```

A healthy server returns `{}`. Confirm the loaded policy makes a decision by sending it an input:

```console
$ curl -s -X POST http://localhost:8181/v1/data/authz/allow -H 'Content-Type: application/json' -d '{"input":{"method":"GET"}}'
```

This returns `{"result":true}`. The same call with `"method":"POST"` returns `{"result":false}`.

### Gatekeeper on Kubernetes With Helm

Gatekeeper's official chart is `gatekeeper/gatekeeper`, published in the project's Helm repository at `https://open-policy-agent.github.io/gatekeeper/charts` and listed on [Artifact Hub](https://artifacthub.io/packages/helm/gatekeeper/gatekeeper). [The Helm manual](/docs/helm/) explains repositories, values and releases. A plain-manifest install also exists (`kubectl apply -f https://raw.githubusercontent.com/open-policy-agent/gatekeeper/v3.24.0/deploy/gatekeeper.yaml`), generated from the same chart. Prefer Helm: upgrades and value changes stay declarative, instead of a second `kubectl apply` of a large generated file.

Add the chart repository:

```console
$ helm repo add gatekeeper https://open-policy-agent.github.io/gatekeeper/charts
```

Refresh the local index:

```console
$ helm repo update
```

These values illustrate the chart's defaults: three webhook replicas and an audit every 60 seconds. They are a starting point, not a production design: validate placement, capacity, the webhook failure policy and recovery for your cluster. Write them into `values.yaml` so you can see and pin them instead of trusting a default you have not read:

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

Confirm the webhook configurations exist. These objects tell the API server to send requests to Gatekeeper:

```console
$ kubectl get validatingwebhookconfigurations,mutatingwebhookconfigurations -l gatekeeper.sh/system=yes
```

These steps are a lab starting point. Before production, decide on `validatingWebhookFailurePolicy`. The chart sets it to `Ignore`, which means the API server admits a request when Gatekeeper does not answer in time (the chart's `validatingWebhookTimeoutSeconds` is 3). Gatekeeper's audit then reports what got through. Size the audit controller for the number of objects in the cluster, and keep `values.yaml` in version control so a rebuild repeats the same install. [The Secrets manual](/docs/secrets/) covers keeping credentials, such as those for an external data provider, out of that file.

## Query OPA Over Its REST API

A standalone OPA server makes the same decisions as the `opa eval` examples, over HTTP, so any service can call it instead of embedding the engine. Most callers use the **Data API** under `/v1/data/<package path>/<rule>`. A `GET` reads a document as it is now. A `POST` with a JSON body evaluates the rules with the body's `input` field as `input`, as in the Compose example. When the rule is undefined for that input, or the path names no rule (a typo, for example), the response is `{}` with no `result` key.

The **Policy API** under `/v1/policies` adds, replaces and removes policy modules on a running server, each under an ID you choose. Save a second policy as `admin.rego`:

```rego
package admin

default allow := false

allow if input.user.role == "admin"
```

Push it to the server under the ID `admin`:

```console
$ curl -s -X PUT http://localhost:8181/v1/policies/admin -H 'Content-Type: text/plain' --data-binary @admin.rego
```

A successful push returns `{}`. The new module must not define rules that clash with a module already loaded. For example, a second module with `package authz` and its own `default allow` fails with `multiple default rules data.authz.allow found`. List every module the server has loaded:

```console
$ curl -s http://localhost:8181/v1/policies
```

The result includes `policies/authz.rego` from disk and `admin` from the API. Ask the new module for a decision:

```console
$ curl -s -X POST http://localhost:8181/v1/data/admin/allow -H 'Content-Type: application/json' -d '{"input":{"user":{"role":"admin"}}}'
```

This returns `{"result":true}`. Remove the module when you no longer need it:

```console
$ curl -s -X DELETE http://localhost:8181/v1/policies/admin
```

A successful delete returns `{}`. A module loaded from disk at startup comes back when OPA restarts; a module pushed through the API does not, unless you push it again.

### Load Policy From a Bundle Server

The Policy API suits a lab or a one-time push. Most production deployments load policy from a **bundle** instead. OPA downloads the bundle from an HTTP server or object store on an interval, checks it, and loads the new version without a restart. Build a bundle from a directory of policy and data files:

```console
$ opa build -b . -o bundle.tar.gz
```

Serve `bundle.tar.gz` from any HTTP server, then tell OPA where to find it in a configuration file. The `services` section names the server, and the `bundles` section names the file and how often to check it. Save this as `config.yaml`:

```yaml
services:
  bundle-server:
    url: https://bundles.example.com
bundles:
  authz:
    service: bundle-server
    resource: bundles/authz.tar.gz
    persist: true
    polling:
      min_delay_seconds: 60
      max_delay_seconds: 120
```

`persist: true` makes OPA save each bundle it activates to local disk (under `$PWD/.opa` unless you set `persistence_directory`). After a restart, OPA loads the saved bundle even when the bundle server is unreachable. Start the server with the configuration file, listening on this host's loopback address only:

```console
$ opa run --server --addr=127.0.0.1:8181 --config-file=config.yaml
```

OPA logs `Starting bundle loader.` at startup and logs each download or download error after that. To sign bundles and have OPA verify them, see the OPA bundle documentation listed in [Sources](#sources); [the Pipelines manual](/docs/pipelines/) covers the CI side of building and publishing artifacts.

## Gatekeeper: ConstraintTemplates and Constraints

Gatekeeper brings OPA to Kubernetes admission. It splits each policy into two Kubernetes objects. A **ConstraintTemplate** holds the Rego logic and declares a schema for its parameters. A **Constraint** is one use of that template: it names the resources it applies to and gives the parameter values. For example, one `K8sRequiredLabels` template can back one Constraint that requires a `team` label on Namespaces and another that requires an `owner` label on Deployments. A platform team publishes the template once, and other teams create Constraints from it without touching Rego.

Gatekeeper's Rego looks for a partial rule named `violation`. Each value it produces is one reason to reject the object. The input has two parts: `input.review.object` is the Kubernetes object under review, and `input.parameters` holds the Constraint's parameters.

### Write a ConstraintTemplate

The template's `rego` field takes Rego v0 syntax by default, so templates written before OPA 1.0 keep working. Save this template as `k8srequiredlabels-template.yaml`. It reports any object missing one of a required set of labels:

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

To write the same template in Rego v1 syntax, with `contains` and `if`, replace the `rego` field with a `code` entry whose source declares `version: "v1"`. Gatekeeper supports this since 3.19. Use it for new templates when the rest of your Rego is v1:

```yaml
  targets:
    - target: admission.k8s.gatekeeper.sh
      code:
        - engine: Rego
          source:
            version: "v1"
            rego: |
              package k8srequiredlabels

              violation contains {"msg": msg, "details": {"missing_labels": missing}} if {
                provided := {label | input.review.object.metadata.labels[label]}
                required := {label | label := input.parameters.labels[_]}
                missing := required - provided
                count(missing) > 0
                msg := sprintf("you must provide labels: %v", [missing])
              }
```

A `templates.gatekeeper.sh/v1` template needs a **structural schema**: `spec.crd.spec.validation.openAPIV3Schema` declares a `type` at every level. With a structural schema, the API server itself rejects a Constraint whose `parameters` do not match, instead of Gatekeeper finding the mistake later.

Apply the template:

```console
$ kubectl apply -f k8srequiredlabels-template.yaml
```

Confirm the template exists. Gatekeeper creates a new resource kind, `K8sRequiredLabels`, from it:

```console
$ kubectl get constrainttemplates
```

### Create a Constraint

Save this Constraint as `ns-must-have-team-label.yaml`. It applies the template to every Namespace except the system namespaces and requires a `team` label:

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

Create a Namespace without the label to test it:

```console
$ kubectl create namespace demo
```

The API server rejects the request with the Rego rule's message:

```text
Error from server ([ns-must-have-team-label] you must provide labels: {"team"}): admission webhook "validation.gatekeeper.sh" denied the request: [ns-must-have-team-label] you must provide labels: {"team"}
```

The `match` block decides which objects the Constraint checks. `kinds` names the API group and kind. `excludedNamespaces` skips the listed namespaces and accepts a prefix glob, so `kube-*` matches `kube-system` and `kube-public`. `scope` selects cluster-scoped objects (`Cluster`), namespaced objects (`Namespaced`) or both (`*`, the default). A Namespace is itself a cluster-scoped object, so this Constraint uses `Cluster`. Note that `namespaces`, `excludedNamespaces` and `namespaceSelector` also match cluster-scoped objects that have no namespace. When a Constraint is meant only for namespaced objects, such as Pods, set `scope: Namespaced` so it does not also catch cluster-scoped kinds.

`enforcementAction` has three values:

- `deny`, the default: reject the request.
- `dryrun`: evaluate and record a violation, but block nothing. Use this while a new Constraint rolls out.
- `warn`: allow the request and return a warning that `kubectl` prints.

Roll a new Constraint out in `dryrun`, read its violations as shown in [Audit and Referential Data](#audit-and-referential-data), fix what it finds, then change it to `deny`. [The Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) uses the same staged approach.

### Test Templates Without a Cluster

`opa test` cannot load a ConstraintTemplate, because the Rego sits inside YAML. Gatekeeper's `gator` command-line tool fills that gap: it reads templates, Constraints and sample objects from files and reports the violations, with no cluster. Download it from the [Gatekeeper releases page](https://github.com/open-policy-agent/gatekeeper/releases). Put the template, the Constraint and a sample Namespace without a `team` label in one directory, then run:

```console
$ gator test --filename=<directory>/
```

`gator test` prints each violation. It exits with status `1` when a Constraint with `enforcementAction: deny` finds a violation, the same objects the webhook would reject. Violations of `dryrun` or `warn` Constraints are printed but do not change the exit status. This makes `gator test` a CI gate beside `opa test`.

## Audit and Referential Data

Admission catches an object only when someone creates or updates it. Objects that existed before the Constraint, or that got through while the webhook was unreachable, need a second check. Gatekeeper's **audit** controller provides it: it checks every existing object against every Constraint, by default every 60 seconds (`--audit-interval`, the chart's `auditInterval` value). Audit checks every Constraint, whatever its `enforcementAction` is. This is how a `dryrun` Constraint collects its violations. Read a Constraint's violations from its status:

```console
$ kubectl get k8srequiredlabels ns-must-have-team-label -o jsonpath='{.status.violations}'
```

The status holds only the most recent audit's violations, capped by `--constraint-violations-limit` (default `20`, the chart's `constraintViolationsLimit`). The cap exists because a Constraint is a Kubernetes object with the same size limit as any other. `status.totalViolations` counts every violation found, even past the cap. A Constraint that lists 20 violations and reports a `totalViolations` of 500 has 500 problems, not 20.

### Let a Constraint See Other Objects

Some rules compare an object with other objects, not only with itself. For example, "every Ingress host must be unique" needs to know about every other Ingress. A single admission request carries only the object being admitted, so Gatekeeper must keep a copy of the other objects. This is called **sync**. A synced object becomes readable in Rego under `data.inventory`, so a rule can ask "does any other object already have this value?"

Tell Gatekeeper which kinds to sync with a `SyncSet` (available since Gatekeeper 3.15 and recommended by the Gatekeeper documentation) or with the older `Config` object. Gatekeeper syncs the union of both. The `Config` object must be named `config` and is a cluster singleton:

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

The same list as a `SyncSet`, which you can split across several objects:

```yaml
apiVersion: syncset.gatekeeper.sh/v1alpha1
kind: SyncSet
metadata:
  name: syncset-namespaces
spec:
  gvks:
    - group: ""
      version: "v1"
      kind: "Namespace"
```

Sync every kind a Constraint reads and nothing more. Each synced kind is extra memory in every Gatekeeper pod.

A referential rule compares against Gatekeeper's replicated inventory, which can lag the API server. Two concurrent requests can both pass a uniqueness check before either object appears in the cache. Use audit to find conflicts that slipped through, and when uniqueness must be guaranteed, use a separate allocation or reconciliation mechanism rather than admission alone.

## Running Disconnected

Some sites have no internet access. A standalone OPA server needs no network once its image and policy are local. The healthcheck, the Data API and `opa test` all use what is already on disk. A disconnected site needs the image, mirrored to a local registry, and the policy bundle, carried in like any other artifact. If OPA polls a bundle server, that server must be reachable from the disconnected side. When a download fails, OPA keeps the bundle it already has in memory and logs the error. After a restart, OPA has that bundle only if you set `persist: true`, as shown in [Load Policy From a Bundle Server](#load-policy-from-a-bundle-server). Test a restart with the bundle server down before you rely on it.

Gatekeeper needs what any Kubernetes workload needs: its images (`openpolicyagent/gatekeeper` and `openpolicyagent/gatekeeper-crds`) in a registry the cluster can reach. Pin them by digest, so a moved tag cannot change what runs. The chart sets `enableExternalData: true` by default. External data lets a template call an outside HTTP service during admission. Set it to `false` unless that service is reachable from inside the cluster; a call that cannot reach its provider fails the same way a slow admission webhook does.

## Choosing OPA Gatekeeper

Gatekeeper and [Kyverno](/docs/kyverno/) answer the same Kubernetes question, "may this object be admitted?", with an admission webhook and an audit loop behind it. The real choice is the language your platform team wants to maintain policy in, and how far that policy must reach beyond Kubernetes.

Choose Gatekeeper when policy already exists, or will exist, outside Kubernetes. The same Rego, and the same skill at writing it, carries over to a standalone OPA service in front of an internal API, a CI gate that reads Terraform plan JSON, or an Envoy authorization check. Gatekeeper is a thin Kubernetes layer around the general OPA engine that the first half of this manual covers. Rego is also a general query language, so it can express a rule that reasons over many related objects (Gatekeeper's `data.inventory`) more directly than a per-field validation expression can. The cost is a language most platform engineers must learn for this purpose.

Choose Kyverno when policy only ever needs to reason about Kubernetes objects, and the team writing it knows Kubernetes YAML better than it knows, or wants to learn, a new query language. Kyverno's `ValidatingPolicy` uses CEL (Common Expression Language), which reads close to a Kubernetes validation rule. Kyverno ships a ready-made Pod Security Standards policy library, and it can generate new objects from a trigger and mutate existing objects. Gatekeeper does not generate objects. Its mutation is limited to four mutator kinds: `Assign`, `AssignMetadata`, `ModifySet` (add or remove list entries) and `AssignImage` (change parts of an image reference). Kyverno also has Envoy and JSON modes for input that does not come from Kubernetes, which the Kyverno manual does not cover. For OPA, the standalone decision service shown in [Deploy OPA and Gatekeeper](#deploy-opa-and-gatekeeper) is the main design rather than an add-on.

Some platforms run both: Kyverno for Kubernetes-only rules (labels, resource quotas, Pod Security) and standalone OPA for policy that spans more than one system. Consider that split when distinct policy owners or integration needs justify it, and weigh the cost: two policy languages, two release cycles and two systems to debug in an incident.

## Failure Modes and Fixes

### `opa test` Reports FAIL on a Rule That Looks Correct

Symptom: a test fails, but the policy looks correct when you read it.

Likely causes, in order:

1. The rule is undefined rather than `false`, because no body matched and the rule has no `default`.
2. The test's `with input as` block leaves out a field the rule reads.
3. A field name has a typo. Rego does not raise an error on a missing key; the expression is undefined.

Evaluate the rule with a full trace to see which expression never became true:

```console
$ opa eval -d authz.rego -i input.json --format=pretty --explain=full 'data.authz.allow'
```

Add a `default`, fix the test input, or correct the field name, depending on what the trace shows.

### OPA Rejects an Older Policy With a Parse Error

Symptom: `opa run`, `opa check` or `opa test` stops with `` rego_parse_error: `if` keyword is required before rule body ``.

Cause: the file is Rego v0, written for OPA before 1.0, and OPA 1.x parses Rego v1 by default. Confirm that the file loads under the old syntax:

```console
$ opa check --v0-compatible <file.rego>
```

If that passes, convert the file to syntax that both versions accept. The command adds `import rego.v1` and the `if` and `contains` keywords, and writes the file in place:

```console
$ opa fmt --v0-v1 -w <file.rego>
```

Review the diff and run `opa test` before you commit. As a short-term measure, pass `--v0-compatible` to `opa run` to load old files unchanged.

### Requests to OPA in a Container Get No Reply

Symptom: OPA runs in a container with port 8181 published, but `curl http://localhost:8181/health` fails, for example with `curl: (52) Empty reply from server`.

Cause: since OPA 1.0, `opa run --server` listens on `localhost:8181` by default. Inside a container, `localhost` is the container itself, so traffic that arrives through the published port finds nothing listening. Read the address OPA reports in its first log line:

```console
$ docker compose logs opa
```

If the `Initializing server.` line shows `"addrs":["localhost:8181"]`, add `--addr=0.0.0.0:8181` to the `opa run` command, as the Compose file in [OPA as a Standalone Service With Docker Compose](#opa-as-a-standalone-service-with-docker-compose) does, and restart the container.

### The REST API Returns `{}` Instead of a Decision

Symptom: a `POST` to `/v1/data/...` returns `{}`, with no `result` key.

Likely causes, in order: the rule is undefined for this input and has no `default`; the URL path does not match the package and rule name (`package authz` and rule `allow` is `/v1/data/authz/allow`); or the request body is not wrapped in an `input` key. List the loaded modules to confirm the package exists:

```console
$ curl -s http://localhost:8181/v1/policies
```

Fix the path, wrap the body as `{"input": {...}}`, or add a `default` to the rule.

### Gatekeeper Admits an Object a Constraint Should Have Denied

Symptom: an object that breaks a Constraint is created anyway, with no error.

Likely causes, in order:

1. `validatingWebhookFailurePolicy` is `Ignore` (the chart default) and the webhook timed out or was unreachable for that request, so the API server admitted the object without an answer.
2. The Constraint's `match` block does not select the object.
3. `enforcementAction` is `dryrun` or `warn`, not `deny`.

Check whether the webhook pods saw the request:

```console
$ kubectl logs -n gatekeeper-system -l gatekeeper.sh/operation=webhook --tail=100
```

Read the Constraint's `enforcementAction` and `match` fields and correct them. If timeouts are the cause, raise `validatingWebhookTimeoutSeconds` or look for CPU or memory pressure on the webhook pods. Switch the failure policy to `Fail` only when you trust the webhook's availability, because `Fail` blocks every matching request while Gatekeeper is down.

### Every `kubectl apply` Fails With a Gatekeeper Webhook Error

Symptom: creating or updating any matched object fails with an error that names `validation.gatekeeper.sh`, such as `failed calling webhook` or a timeout, even for objects that follow every Constraint.

Cause: the failure policy is `Fail` and the Gatekeeper webhook pods are down, crashing, or unreachable from the API server. Check the pods first:

```console
$ kubectl get pods -n gatekeeper-system
```

Fix the pods if you can. If Gatekeeper blocks the cluster from recovering, Gatekeeper's emergency procedure removes all of its admission checks. Warning: the next command turns off every Gatekeeper validation in the cluster until you redeploy the webhook configuration:

```console
$ kubectl delete validatingwebhookconfigurations.admissionregistration.k8s.io gatekeeper-validating-webhook-configuration
```

Redeploy the webhook configuration, for example with `helm upgrade` of the same release and values, to turn Gatekeeper back on. After the next audit, read each Constraint's violations to find objects that got in while it was off.

### A Constraint's Violations Never Update

Symptom: you fixed every known bad object, but `status.violations` on the Constraint still lists them.

Cause: the status comes from the last audit run, not from a live check. Audit runs on its own interval (`auditInterval`, default 60 seconds) and does not run again because you changed something. Read when the last audit finished:

```console
$ kubectl get <constraint-kind> <name> -o jsonpath='{.status.auditTimestamp}'
```

Wait for one interval after your fix, then read the violations again. Gatekeeper also offers an on-demand audit through an `AuditTrigger` object. It is an alpha feature that is off by default; the Gatekeeper audit documentation explains how to turn it on.

### A Referential Constraint Never Sees Other Objects

Symptom: a Rego rule that reads `data.inventory` always behaves as if no other objects exist.

Cause: nothing syncs the kind the rule reads. Either the `Config` object is missing, is not named `config`, or does not list that kind in `syncOnly`, and no `SyncSet` lists it either. Confirm the `Config` singleton exists and lists the right kind:

```console
$ kubectl get config.config.gatekeeper.sh config -n gatekeeper-system -o yaml
```

Add the missing `group`, `version` and `kind` entry to `syncOnly` or to a `SyncSet`. The objects appear under `data.inventory` once Gatekeeper finishes syncing them.

### A ConstraintTemplate Fails to Install

Symptom: `kubectl apply` on a ConstraintTemplate succeeds, but the new kind never appears, or Constraints of that kind are rejected.

Likely causes, in order:

1. The Rego has a syntax error that appears only when Gatekeeper compiles it, for example v1 syntax in the `rego` field, which expects v0.
2. The `openAPIV3Schema` is missing a `type` at some level, so it is not a structural schema.

Read the template's status for the compile error:

```console
$ kubectl get constrainttemplate <name> -o jsonpath='{.status}'
```

Fix the Rego syntax or add the missing `type` declarations. If you moved to v1 syntax, check that the template has no `rego` field left: when a template has both a `rego` field and a Rego `code` entry, Gatekeeper uses the `rego` field and ignores the `code` entry. Run `gator test` against the template before you apply it again.

## Quick Reference

| Task | Command |
| --- | --- |
| Evaluate a query against an input file | `opa eval -d <policy.rego> -i <input.json> -f pretty '<query>'` |
| Check syntax and types without evaluating | `opa check <file-or-dir>` |
| Check a Rego v0 file | `opa check --v0-compatible <file-or-dir>` |
| Convert a Rego v0 file in place | `opa fmt --v0-v1 -w <file.rego>` |
| List files that need formatting, failing CI | `opa fmt -l --fail <file-or-dir>` |
| Run every test in a directory | `opa test <dir> -v` |
| Run tests with a coverage report | `opa test --coverage --format=json <dir>` |
| Fail when coverage is below a percentage | `opa test --coverage --threshold 80 <dir>` |
| Build a bundle | `opa build -b <dir> -o bundle.tar.gz` |
| Run OPA as a server on this host only | `opa run --server --addr=127.0.0.1:8181 <policy-dir>` |
| Run OPA with a bundle configuration | `opa run --server --addr=127.0.0.1:8181 --config-file=config.yaml` |
| Query the Data API | `curl -X POST http://<host>:8181/v1/data/<path> -d '{"input": {...}}'` |
| Push a policy module | `curl -X PUT http://<host>:8181/v1/policies/<id> --data-binary @<file.rego>` |
| Remove a pushed policy module | `curl -X DELETE http://<host>:8181/v1/policies/<id>` |
| Install Gatekeeper | `helm install gatekeeper gatekeeper/gatekeeper --version 3.24.0 -n gatekeeper-system --create-namespace` |
| List constraint templates | `kubectl get constrainttemplates` |
| Test templates and Constraints offline (exit `1` on a `deny` violation) | `gator test --filename=<dir>/` |
| Read a Constraint's violations | `kubectl get <constraint-kind> <name> -o jsonpath='{.status.violations}'` |
| Read when the last audit ran | `kubectl get <constraint-kind> <name> -o jsonpath='{.status.auditTimestamp}'` |

| Gatekeeper `enforcementAction` | Behavior |
| --- | --- |
| `deny` (default) | Rejects the admission request |
| `dryrun` | Records violations, admits the request |
| `warn` | Admits the request, returns a warning to the client |

| Rego test result | Meaning |
| --- | --- |
| `PASS` | The `test_` rule evaluated to `true` |
| `FAIL` | The rule evaluated to `false`, undefined or another value |
| `ERROR` | A runtime error occurred during evaluation |
| `SKIPPED` | The test name has `todo_` in front of it (`todo_test_<name>`) |

| Setting | Default | Where |
| --- | --- | --- |
| OPA server listen address | `localhost:8181` | `opa run --addr` |
| Gatekeeper audit interval | 60 seconds | chart `auditInterval` |
| Violations stored per Constraint | 20 | chart `constraintViolationsLimit` |
| Validating webhook failure policy | `Ignore` | chart `validatingWebhookFailurePolicy` |
| Validating webhook timeout | 3 seconds | chart `validatingWebhookTimeoutSeconds` |
| External data | on | chart `enableExternalData` |

## Sources

- [OPA releases](https://github.com/open-policy-agent/opa/releases): version numbers and release dates, including the Rego v1 default in OPA 1.0.
- [Gatekeeper releases](https://github.com/open-policy-agent/gatekeeper/releases) and [Helm chart](https://artifacthub.io/packages/helm/gatekeeper/gatekeeper): version numbers, release dates, chart values and the `gator` binary.
- [Policy language](https://www.openpolicyagent.org/docs/policy-language): Rego syntax, packages, rules, `default`, and the `if` and `contains` keywords.
- [Policy testing](https://www.openpolicyagent.org/docs/policy-testing): `opa test` conventions, `with ... as` input overrides, `todo_` skipped tests and `--coverage`.
- [REST API reference](https://www.openpolicyagent.org/docs/rest-api): the Data, Policy and Health APIs this manual's standalone section calls.
- [CLI reference](https://www.openpolicyagent.org/docs/cli): `opa eval`, `opa build`, `opa fmt`, `opa check`, `opa test` and `opa run` flags, including `--v0-compatible`.
- [Configuration](https://www.openpolicyagent.org/docs/configuration): the `services` and `bundles` sections, `persist` and `persistence_directory`.
- [Bundles](https://www.openpolicyagent.org/docs/management-bundles): bundle format, polling, signing and signature verification.
- [Security](https://www.openpolicyagent.org/docs/security): the `--authentication` and `--authorization` options of `opa run` and TLS for the server.
- [`openpolicyagent/opa` on Docker Hub](https://hub.docker.com/r/openpolicyagent/opa): image tags, the default image without a shell, and the `-debug` variant this manual's Compose lab uses for its healthcheck.
- [Gatekeeper ConstraintTemplates](https://open-policy-agent.github.io/gatekeeper/website/docs/constrainttemplates): the `rego` field, the `code` Rego v1 path (Gatekeeper 3.19 and later), which field wins when both are set, and structural schema requirements.
- [Gatekeeper how to use](https://open-policy-agent.github.io/gatekeeper/website/docs/howto): Constraint `match` fields, `scope`, and enforcement actions.
- [Gatekeeper audit](https://open-policy-agent.github.io/gatekeeper/website/docs/audit) and [sync](https://open-policy-agent.github.io/gatekeeper/website/docs/sync): the audit interval, violation limits, `AuditTrigger`, the `Config` and `SyncSet` objects, and `data.inventory`.
- [Gatekeeper mutation](https://open-policy-agent.github.io/gatekeeper/website/docs/mutation): the `Assign`, `AssignMetadata`, `ModifySet` and `AssignImage` mutators.
- [Gatekeeper gator CLI](https://open-policy-agent.github.io/gatekeeper/website/docs/gator): `gator test` for testing templates and Constraints without a cluster, and its exit codes per enforcement action.
- [Gatekeeper failing closed](https://open-policy-agent.github.io/gatekeeper/website/docs/failing-closed) and [emergency recovery](https://open-policy-agent.github.io/gatekeeper/website/docs/emergency): the default `Ignore` failure policy and how to remove the webhook in an emergency.
- [Open Policy Agent at the CNCF](https://www.cncf.io/projects/open-policy-agent/): the date OPA reached the Graduated maturity level.

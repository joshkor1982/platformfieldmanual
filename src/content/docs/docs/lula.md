---
title: "Lula Field Manual"
description: "Keep compliance controls as YAML in Git and flag pull requests that touch compliance-relevant code with the current Lula, and check OSCAL component definitions against real systems with Lula 1, gating CI on the evaluate step that catches drift."
sidebar:
  label: "Lula"
  order: 56
---

Download the [Lula PDF](/field-manuals/lula.pdf) for offline use, the [EPUB](/field-manuals/epub/lula.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#lula-field-manual).

## About This Manual

This manual covers Lula, the open-source compliance-as-code tool maintained by Defense Unicorns, and it starts with the fact that decides everything else: the name now covers two different tools. **The current Lula** ("GitOps for Compliance," repository `defenseunicorns/lula`, published on npm as `lula2`) keeps security controls as YAML files in Git, gives you a local web interface to edit and map them, and comments on pull requests that change compliance-relevant code. Its README says the project is in its early stages and to expect breaking changes. **Lula 1** (repository `defenseunicorns-labs/lula1`), the original Go tool that validates OSCAL component definitions against live systems, is in maintenance mode: its README says it is not receiving active updates or new features. The manual covers what the current Lula does and how to run it, Lula 1's validation model and its `validate`, `evaluate` and `compose` commands (clearly labeled as the maintenance-mode tool), running both locally and in CI, and when to choose which. It leaves the RMF, STIGs and OSCAL itself to [the Compliance manual](/docs/compliance/), which you should read first, and Rego and Kyverno policy writing to [the OPA manual](/docs/opa/) and [the Kyverno manual](/docs/kyverno/). Lula 1's Kubernetes checks assume you can use `kubectl`, which [the Kubernetes manual](/docs/kubernetes/) teaches.

Every version, command and flag was checked against both repositories, their release pages and the npm registry on 2026-12-12, and the Lula 1 examples were run with the v0.16.0 binary against local files. The manual was written against **the current Lula 0.9.5** (npm package `lula2`, released 2026-02-23; the last commit on `main` is from 2026-09-24), which needs **Node.js 22.20 or later**, and **Lula 1 v0.16.0** (released 2025-01-31, the last release), which reads and writes **OSCAL 1.1.3**. An earlier npm name for the current Lula, `lula-next`, stopped at 0.0.2 in August 2025; install `lula2`. Both projects are licensed Apache-2.0, and neither is a CNCF project. The `$` is the shell prompt; do not type it.

## What It Is

Compliance evidence goes stale the day after it is written. A team documents that its service encrypts traffic, someone changes a configuration file a month later, and nobody updates the spreadsheet the assessor reads. Compliance as code fixes that by putting controls, the claims about them, and the checks that prove them in the same Git repository as the system, so every change is reviewed and every claim can be tested.

The two Lulas attack that problem from opposite ends:

| | Current Lula | Lula 1 |
| --- | --- | --- |
| Status | Early-stage, breaking changes expected | Maintenance mode, no new features |
| Distribution | npm package `lula2`, run with `npx` | Go binary from GitHub releases |
| Data format | One YAML file per control, plus mapping files | OSCAL component definitions and assessment results |
| How it checks | Flags pull requests that change annotated code; people judge | Runs automated checks against a cluster, files or HTTP APIs |
| Main commands | `ui`, `crawl` | `validate`, `evaluate`, `tools compose` |

The current Lula exists because its maintainers concluded, in the project README, that OSCAL was too complex for most teams, that automated tests alone were not enough for real compliance verification, and that the format made review hard. So it stores controls as plain YAML, imports them from spreadsheets (including exports from eMASS, the DoD system of record for RMF packages), and asks people to review changes in pull requests. It does not read or write OSCAL.

Lula 1 takes the opposite approach: it treats compliance as a test suite. A few ideas carry its model:

- A **component definition** is an OSCAL document that says how one product satisfies controls, for example "the service encrypts transport" for SC-8.
- A **Lula Validation** is a YAML object linked to one of those control claims. It has a **domain**, which collects evidence (Kubernetes resources, a file, an HTTP response), and a **provider**, which judges the evidence with a policy (OPA Rego or Kyverno).
- **Assessment results** are the OSCAL output: one result per run, each control `satisfied` or `not-satisfied`.
- The **threshold** is the result Lula treats as the baseline. `lula evaluate` fails when a newer result is worse.

A concrete example: a component definition claims SC-8 for a service. Its linked validation reads the service's `config.yaml` (file domain) and runs a Rego rule that requires `transport.tls.enabled: true` (OPA provider). If someone turns TLS off, the next run marks SC-8 `not-satisfied`, and `lula evaluate` fails the pipeline. Admission controllers such as Kyverno or [Pepr](/docs/pepr/), the TypeScript admission and operator framework that UDS Core's policy engine is built on, stop a bad object at the door; Lula 1 instead reports, after the fact, whether the whole system still meets the control.

## Deploy Lula

Both Lulas are command-line tools you run where the evidence is, not services that live in a cluster. Neither repository ships a Helm chart, Kubernetes manifests, a Compose file or a container image, and Lula 1's release build produces only binaries, so Helm, manifests and Compose do not apply. You run Lula on a workstation and in CI, which this section covers.

### Run the Current Lula Locally

The current Lula is an npm package, so `npx` downloads and runs it without a global install. Pin the version, because the project expects breaking changes. Confirm it runs:

```console
$ npx --yes lula2@0.9.5 --version
0.9.5
```

Start the web interface against a control set directory inside a Git repository. `--no-open-browser` stops it from launching a browser, and the default port is 3000:

```console
$ npx --yes lula2@0.9.5 ui --dir ./compliance --port 3000 --no-open-browser
```

It prints `Lula is running at http://localhost:3000`. Running `npx lula2` with no subcommand also starts the interface.

:::caution
The web interface has no authentication and listens on every network interface, not only localhost, and anyone who reaches it can edit your control files. Run it on your own workstation, keep the port closed in the host firewall, and stop it when you finish.
:::

### Install Lula 1 Locally

Lula 1 is a single binary for Linux or macOS on amd64 or arm64. Install it from the `defenseunicorns-labs/lula1` release page and check the checksum. The Homebrew formula in the `defenseunicorns/tap` tap still points at the old repository's download URLs, which return 404, so do not use `brew install lula`.

Download the binary for your platform; this example is Linux amd64:

```console
$ curl -sfLO https://github.com/defenseunicorns-labs/lula1/releases/download/v0.16.0/lula_v0.16.0_Linux_amd64
```

Download the release checksums:

```console
$ curl -sfLO https://github.com/defenseunicorns-labs/lula1/releases/download/v0.16.0/checksums.txt
```

Verify the binary against them (on macOS, use `shasum -a 256 -c` instead of `sha256sum -c`):

```console
$ sha256sum -c checksums.txt --ignore-missing
lula_v0.16.0_Linux_amd64: OK
```

Install it into a directory on your `PATH` that you own, creating `~/.local/bin` first if it does not exist:

```console
$ install -m 0755 lula_v0.16.0_Linux_amd64 ~/.local/bin/lula
```

Confirm the version:

```console
$ lula version
v0.16.0
```

### Run Lula in CI

CI is where both Lulas earn their keep, because that is where a change meets review. The current Lula's `crawl` command reviews a pull request; it talks to the GitHub API and needs a token that can write to pull requests. This GitHub Actions workflow follows the project README, with the package version pinned:

```yaml
name: Lula Scan
on:
  pull_request:
    branches: ["main"]
    types: [opened, reopened, synchronize]
permissions:
  contents: read
  pull-requests: write
jobs:
  scan-pr:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - name: Run Lula crawl
        run: npx --yes lula2@0.9.5 crawl
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

Lula 1 runs as a gate: validate the component definition, then evaluate the new result against the threshold committed in the repository. The job installs the binary into the runner's home directory, so it needs no `sudo`:

```yaml
name: Compliance
on:
  pull_request:
    branches: ["main"]
permissions:
  contents: read
jobs:
  lula:
    runs-on: ubuntu-latest
    env:
      LULA_VERSION: v0.16.0
    steps:
      - uses: actions/checkout@v7
      - name: Install Lula 1
        run: |
          base="https://github.com/defenseunicorns-labs/lula1/releases/download/${LULA_VERSION}"
          curl -sfLO "${base}/lula_${LULA_VERSION}_Linux_amd64"
          curl -sfLO "${base}/checksums.txt"
          sha256sum -c checksums.txt --ignore-missing
          mkdir -p "$HOME/.local/bin"
          install -m 0755 "lula_${LULA_VERSION}_Linux_amd64" "$HOME/.local/bin/lula"
          echo "$HOME/.local/bin" >> "$GITHUB_PATH"
      - name: Validate the component definition
        run: lula validate -f compliance/component.yaml -o compliance/assessment-results.yaml --non-interactive
      - name: Gate on the threshold
        run: lula evaluate -f compliance/assessment-results.yaml
      - name: Keep the results
        if: always()
        uses: actions/upload-artifact@v7
        with:
          name: assessment-results
          path: compliance/assessment-results.yaml
```

The `evaluate` step is the gate; [Validate, Evaluate, and Catch Drift](#validate-evaluate-and-catch-drift) explains why `validate` alone never fails. A file-domain validation like the one in this manual needs no cluster. A Kubernetes-domain validation needs one in the job, such as a kind cluster created in an earlier step.

These steps are a starting point. For production, pin the actions by commit SHA, keep the threshold file under review like any other compliance record, and give the Kubernetes domain a read-only service account; [the Kubernetes Security manual](/docs/kubernetes_security/) covers building one, and [the Secrets manual](/docs/secrets/) covers handling the tokens.

## Manage Controls With the Current Lula

With the current Lula running, the core task is turning a control list into reviewed YAML. It keeps a control set as a directory tree in your repository:

```text
compliance/
  lula.yaml            control set metadata, written by the interface
  controls/
    AC/
      AC-1.yaml        one file per control
      AC-2_1.yaml      enhancements get their own files
    SC/
      SC-8.yaml
  mappings/
    SC/
      SC-8-mappings.yaml
```

### Import a Control Set

Most teams start from a spreadsheet: an eMASS control export, a CIS checklist, or one a program office hands you. In the interface's setup page you import a CSV or XLSX file and tell Lula which column holds the control ID; the repository's `samples/fake-controls.xlsx` is a safe file to practice with. Lula derives each control's family from its ID (`AC-2` goes under `AC/`), writes one YAML file per control, and records the column layout in `lula.yaml`. It also exports the set back to CSV or XLSX. The fields in each control file come from your spreadsheet's columns, so a typical one looks like this:

```yaml
id: SC-8
title: Transmission Confidentiality and Integrity
family: SC
implementation_status: Implemented
security_control_designation: Hybrid
control_implementation_narrative: |
  The platform terminates TLS 1.2 or later at ingress and encrypts
  service-to-service traffic with mutual TLS.
```

Because every control is a file, the review workflow is Git's: branch, edit in the interface or an editor, commit, open a pull request, and let reviewers read the diff. `CODEOWNERS` can require a compliance reviewer for anything under `compliance/`, and the interface shows each control's Git history.

### Map Controls to Code

A **mapping** links a control to the code or documents that implement it. Mappings live in `mappings/<family>/<control>-mappings.yaml` as a list, and each entry carries a UUID and a status of `planned`, `implemented` or `verified`:

```yaml
- uuid: 3c7f9a12-5b4e-4d8a-9e61-0f2b7c4d8a15
  control_id: SC-8
  justification: The server refuses TLS versions older than 1.2.
  source_entries:
    - location: src/server/tls.go
  status: implemented
```

To tie that mapping to the exact lines, wrap them in comments that carry the same UUID. The tag names are `@lulaStart` and `@lulaEnd`, and the UUID must be lowercase, because Lula matches only lowercase hexadecimal:

```go
// @lulaStart 3c7f9a12-5b4e-4d8a-9e61-0f2b7c4d8a15
cfg := &tls.Config{MinVersion: tls.VersionTLS12}
// @lulaEnd 3c7f9a12-5b4e-4d8a-9e61-0f2b7c4d8a15
```

### Review Pull Requests With `crawl`

`lula2 crawl` is how the annotations pay off. On a pull request it fetches each changed file at the base and head commits, compares the annotated blocks, and posts a summary listing every changed block's file, line range, UUID and SHA-256. It also warns when a pull request removes annotations or deletes a file that contained them. Unchanged and newly added blocks produce no finding.

By default it posts a review with **Request changes**, so a compliance reviewer must look before the pull request merges; `--post-mode=comment` posts an ordinary comment instead. Before posting, it removes its own previous comment or dismisses its previous review, so the pull request shows one current Lula finding. Inside GitHub Actions it reads the pull request from the workflow event. To run it from a workstation, set the pull request yourself:

```console
$ OWNER=example-org REPO=example-service PULL_NUMBER=42 GITHUB_TOKEN=$(gh auth token) npx --yes lula2@0.9.5 crawl --post-mode=comment
```

Know its limits before you rely on it. It works only with GitHub. In version 0.9.5 it reads one page of the pull request's changed-file list, which the GitHub API sizes at 30 files by default, so annotated files beyond the first 30 are not checked. It reports changes; it does not exit nonzero on them, so the review state, not the job status, is the signal.

## Lula 1: The Validation Model

The rest of this manual is Lula 1, the maintenance-mode tool. Use it when you need automated, OSCAL-native evidence that a running system still meets its controls, and pin v0.16.0, which is the last release.

A Lula 1 setup has two files. The component definition carries the control claim and a `links` entry with `rel: lula` that points at a validation, either a `#<uuid>` in the document's `back-matter`, a local file prefixed `file:`, or an `https:` URL (optionally suffixed `@<checksum>`). This one claims SC-8 and points at a local validation file. Note the catalog pinned to `oscal-content` v1.4.0, the last tag that carries OSCAL 1.1.3, which Lula 1 can read:

```yaml
component-definition:
  uuid: 5d4b3a2e-1f6c-4e8a-9b7d-0c2e4f6a8b10
  metadata:
    title: Example Service
    last-modified: "2026-12-12T00:00:00Z"
    version: "1.0.0"
    oscal-version: 1.1.3
  components:
    - uuid: 7a1c9e42-3b5d-4f60-8e21-6d9c0b4a2f37
      type: software
      title: Example Service
      description: An HTTP service that other services call.
      control-implementations:
        - uuid: 2e8f6d14-9a3c-4b57-a1e0-c5d7f9b3e862
          source: https://raw.githubusercontent.com/usnistgov/oscal-content/v1.4.0/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json
          description: Controls this service implements.
          implemented-requirements:
            - uuid: 9c3e1b7a-6d24-4f8e-b059-1a7e3c5d9f20
              control-id: sc-8
              description: The service encrypts all transport with TLS.
              links:
                - href: file:./validation.yaml
                  rel: lula
```

The validation names its domain and provider. This one uses the **file domain**, which parses a local or remote file (YAML, JSON, INI, TOML, HCL, XML and more, or any file as a plain string) and hands it to the policy under the `name` you give it. The **OPA provider** evaluates the Rego; `output.validation` names the rule that decides pass or fail, and `output.observations` lists values to record as evidence:

```yaml
metadata:
  name: transport-tls-enabled
  uuid: 3f9a2c71-8e4b-4d06-b1f5-7c2a9e8d4b63
domain:
  type: file
  file-spec:
    filepaths:
      - name: config
        path: config.yaml
provider:
  type: opa
  opa-spec:
    rego: |
      package validate
      import rego.v1

      default validate := false
      default msg := "transport.tls.enabled is not true"

      validate if {
        input.config.transport.tls.enabled == true
      }

      msg := "transport.tls.enabled is true" if validate
    output:
      validation: validate.validate
      observations:
        - validate.msg
```

The other domains follow the same shape:

| Domain | Collects | Notes |
| --- | --- | --- |
| `kubernetes` | Resources from the cluster in your current kubeconfig context, selected by group, version, resource and namespaces | Can also create test resources and wait for them; writes to the cluster when you ask it to |
| `api` | HTTP responses from the URLs you list | Requests flagged `executable` need confirmation before they run |
| `file` | Parsed contents of local or remote files | Paths are relative to the component definition |

The two providers are **OPA** (Rego policy, as above) and **Kyverno** (a Kyverno JSON `ValidatingPolicy`). Choose the one your team already reads; [the OPA manual](/docs/opa/) and [the Kyverno manual](/docs/kyverno/) cover the policy languages.

Lint both files before you run them. `lula tools lint` checks OSCAL documents against the schema:

```console
$ lula tools lint -f component.yaml
```

It reports `Successfully validated component.yaml is valid OSCAL version 1.1.3 component-definition`. Validation files are not OSCAL, so lint them with `lula dev lint`:

```console
$ lula dev lint -f validation.yaml
```

## Write and Test a Validation Without a Cluster

Before a Kubernetes validation touches a real cluster, test its policy against saved resources. `lula dev validate -r` feeds a JSON file to the provider in place of what the domain would collect, keyed by the resource `name`. This validation fails any pod in namespace `shop` that runs a privileged container:

```yaml
metadata:
  name: no-privileged-containers
  uuid: 6b1f0c2d-4e7a-4a93-8d15-2c9e7f3a5b81
domain:
  type: kubernetes
  kubernetes-spec:
    resources:
      - name: pods
        resource-rule:
          version: v1
          resource: pods
          namespaces: [shop]
provider:
  type: opa
  opa-spec:
    rego: |
      package validate
      import rego.v1

      default validate := false

      privileged contains pod.metadata.name if {
        some pod in input.pods
        some c in pod.spec.containers
        c.securityContext.privileged == true
      }

      validate if count(privileged) == 0

      msg := sprintf("privileged pods: %v", [privileged])
    output:
      validation: validate.validate
      observations:
        - validate.msg
```

Save a resources file with one compliant pod and one privileged pod as `resources.json`:

```json
{
  "pods": [
    {"metadata": {"name": "web-1"}, "spec": {"containers": [{"name": "web", "securityContext": {"privileged": false}}]}},
    {"metadata": {"name": "debug-1"}, "spec": {"containers": [{"name": "debug", "securityContext": {"privileged": true}}]}}
  ]
}
```

Run the validation and state that you expect it to fail (`-e=false`). The command exits `0` when the result matches the expectation:

```console
$ lula dev validate -f k8s-validation.yaml -r resources.json -e=false
```

The output records the evidence, `validate.msg: privileged pods: {"debug-1"}`, and `Validation completed with 0 passing and 1 failing results`. Without `-e=false`, the same run exits `1` with `expected result to be true got false`. Keep a passing and a failing resources file next to each validation, and run both in CI, so a policy edit that breaks the check is caught before it reaches a cluster. Lula 1 can also embed tests in the validation file itself and run them with `--run-tests`.

## Validate, Evaluate, and Catch Drift

This is the workflow Lula 1 exists for, and the part teams most often get wrong. Put `component.yaml` and `validation.yaml` from [Lula 1: The Validation Model](#lula-1-the-validation-model) in one directory, and start with TLS disabled. Save this as `config.yaml`:

```yaml
transport:
  tls:
    enabled: false
```

Run the validation. `--non-interactive` stops Lula from prompting; validations that would change a system (Kubernetes `create-resources`, `executable` API calls) run only with `--confirm-execution`:

```console
$ lula validate -f component.yaml --non-interactive
```

The findings table shows `sc-8 | not-satisfied`, Lula writes `assessment-results.yaml`, and the command still exits `0`. `validate` collects evidence; it does not judge whether things got worse.

Set `enabled: true` in `config.yaml` and validate again. The new run appends a second result to the same file, this time `sc-8 | satisfied`. Now evaluate:

```console
$ lula evaluate -f assessment-results.yaml
```

Lula compares the two results, reports `New threshold identified`, marks the satisfied result as the threshold (a `threshold` property set to `"true"` on that result), and prints `Evaluation Passed Successfully`. Compliance improved, so the threshold moved forward.

Now drift: set `enabled: false`, validate (exit `0` again), and evaluate once more:

```console
$ lula evaluate -f assessment-results.yaml
```

This time it prints a table showing `sc-8` going from `SATISFIED TO NOT SATISFIED`, with the recorded observation for each side (`transport.tls.enabled is true` before, `is not true` now), ends with `ERROR: failed to meet established threshold`, and exits `1`. That nonzero exit is your CI gate against the drift that happens three months after an ATO.

:::caution
If you wire only `lula validate` into CI, a control that regresses from satisfied to not satisfied never fails the build. Run both commands and gate on `lula evaluate`.
:::

A few details about evaluate:

- With only one result in the file, it warns `less than 2 results found for target ... no comparison possible` and exits `0`. Commit a threshold result so the first CI run has something to compare.
- Results are grouped by **target**, the `source` of each control implementation, so one file can track several frameworks. `--target` limits validate or evaluate to one.
- It also accepts two files: `lula evaluate -f threshold.yaml -f new.yaml`.
- `--summary` prints a summary of the comparison.

## Compose, Generate, and Report

Lula 1 includes tools for producing and moving OSCAL. Before you hand a component definition to another team or carry it into a disconnected environment, compose it. `lula tools compose` pulls every linked validation (local `file:` or remote `https:`) into the document's `back-matter` and rewrites the links to `#<uuid>`, so the file is self-contained:

```console
$ lula tools compose -f component.yaml -o component-composed.yaml
```

Start a new component definition from the catalog instead of typing control IDs by hand. `lula generate component` reads the catalog and writes a template for the controls you name:

```console
$ lula generate component -c https://raw.githubusercontent.com/usnistgov/oscal-content/v1.4.0/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json -r sc-8,sc-13 -o component.yaml
```

Point it at a catalog from `oscal-content` v1.5.0 or later, which carry OSCAL 1.2.x, and it fails with `ERROR: error creating catalog`. `lula generate` also writes `profile` and `system-security-plan` artifacts. `lula report` summarizes a component definition as a table, JSON or YAML:

```console
$ lula report -f component-composed.yaml
```

`lula tools uuidgen` prints a fresh UUID for new objects, and `lula console` opens a terminal interface for reading component definitions and assessment results.

## Validate Against a Cluster

The Kubernetes domain reads, and can write, the cluster in your current kubeconfig context. That makes it the most useful domain and the one that needs the most care. Point it at a lab or CI cluster, never at production with an administrator context. Check which context Lula will use before every run:

```console
$ kubectl config current-context
```

Then run the validation the same way as the file-domain example:

```console
$ lula validate -f component.yaml --non-interactive
```

Three habits keep cluster validations honest:

- Select resources narrowly with `namespaces` and, for one object, `name`. Use `kubectl api-resources` to find the `resource` and `version` values; the domain wants the API resource name (`pods`), not the kind (`Pod`).
- Use the `wait` field when a resource may not be ready yet, so a slow rollout does not read as a failure.
- Keep `create-resources` validations, which create objects to prove something such as "the admission policy rejects a privileged pod," in their own namespace, and run them only with `--confirm-execution` in a disposable cluster.

## Operate Lula

Lula has no state of its own beyond the files in your repository, so operating it means pinning versions, securing the few things it touches, and getting it into environments without internet access.

### Upgrades

Pin both tools. The current Lula expects breaking changes between releases, so read the release notes and test a new version on a branch before you bump the `lula2@<version>` in CI. Lula 1 has no newer release to move to; v0.16.0 is the version to pin, and you should plan for the day it no longer fits your OSCAL version, since it reads 1.1.x only.

### Security

- The current Lula's interface has no authentication and listens on every interface; keep it on your workstation.
- `crawl` needs a token with `pull-requests: write`. On a pull request from a fork, GitHub gives workflows a read-only token, so the post fails.
- Lula 1's Kubernetes domain acts with whatever your kubeconfig allows. Give it a service account that can only `get` and `list` the resources your validations read.
- Pin remote validations with an `@<checksum>` suffix on the `https:` link, or compose them in, so a changed remote file cannot change your result silently.

### Disconnected and Air-Gapped Use

Lula 1 suits a disconnected environment: one static binary, and validations that read local files or the local cluster. Compose component definitions before transfer so no validation link points at the internet, and carry the catalog file you pinned. If you deliver software with [Zarf](/docs/zarf/) or [UDS](/docs/uds/), the binary, its checksum and the composed component definition can travel in the same transfer as the rest of your package. The current Lula needs Node.js and the npm package; mirror the `lula2` package into an internal registry, or create a tarball with `npm pack lula2@0.9.5` on a connected machine, and install that tarball inside. Its `crawl` command needs the GitHub API, so it does not work without GitHub access.

## When It Breaks

Most Lula problems come from mixing up the two tools, the OSCAL version, or what each command's exit code means.

### `brew install lula` Fails With 404

The Homebrew formula still points at the old `defenseunicorns/lula` release URLs, which return 404 since Lula 1 moved to `defenseunicorns-labs/lula1`. Download the binary and `checksums.txt` from the `lula1` release page and verify the checksum, as in [Install Lula 1 Locally](#install-lula-1-locally).

### `ERROR: error creating catalog`

The catalog is OSCAL 1.2.x, and Lula 1 reads up to OSCAL 1.1.3. Check the URL: a `main` branch or an `oscal-content` tag of v1.5.0 or later is the cause. Pin `oscal-content` tag `v1.4.0` in the component definition's `source` and in `lula generate -c`.

### Lula Finds a Failure but CI Passes

Only `lula validate` is in the pipeline, and it exits `0` whenever it ran. Add `lula evaluate` after it and gate on its exit code.

### Evaluate Says No Comparison Possible

The message is `less than 2 results found for target ... no comparison possible`, and evaluate exits `0`. The assessment results file holds only one result for that target, usually because the threshold file was not committed or the job wrote to a fresh file. Commit a reviewed threshold result and have `validate -o` append to it.

### Lint Fails With `expected model to have 1 key, got 3`

You ran `lula tools lint` on a validation file. That command lints OSCAL documents only. Lint validations with `lula dev lint -f validation.yaml`.

### A Validation Is Not-Satisfied but the Config Looks Right

The policy is not reading the data you think it is. Check the input key: the file domain puts contents under the filepath `name` (`input.config` for `name: config`), and the Kubernetes domain uses the resource `name`. Save the resources the domain collected with `lula validate --save-resources`, or test the policy with `lula dev validate -r`, and read the observations in the output.

### `crawl` Throws `Set OWNER, REPO, and PULL_NUMBER`

`crawl` ran outside GitHub Actions without a pull request to read. Set `OWNER`, `REPO`, `PULL_NUMBER` and `GITHUB_TOKEN` in the environment, or run it in a `pull_request` workflow.

### `crawl` Ignores a Changed Block

Check, in order: the UUID in `@lulaStart` and `@lulaEnd` is lowercase and identical in both tags; the block existed before this pull request (new blocks are skipped); and the file is among the first 30 changed files in the pull request.

## Choosing Lula

Choose by the evidence you need, not by which tool is newer.

Choose **the current Lula** when your controls live in spreadsheets, your assessors want narrative and human review, and you want every change to a control statement, and every change to code that implements one, to go through a pull request. Accept that it is early-stage: pin the version and expect to adjust when it changes.

Choose **Lula 1** when you need automated, OSCAL-native evidence that a running system still meets specific technical controls, and a CI gate that fails on regression. Accept that it is in maintenance mode, reads OSCAL 1.1.x only, and will not gain features. The checks you write are Rego or Kyverno policies, so they survive a move to another engine.

Many teams use neither alone. Scanners such as OpenSCAP and Kubescape produce configuration evidence, admission engines such as Kyverno and Pepr prevent violations, and Lula connects the evidence to controls. [The Compliance manual](/docs/compliance/) shows where each piece lands in an authorization package.

## Quick Reference

| Command | What It Does |
| --- | --- |
| `npx --yes lula2@0.9.5 --version` | Run the current Lula and print its version |
| `npx --yes lula2@0.9.5 ui --dir <dir> --port 3000 --no-open-browser` | Start the control editor for a control set directory |
| `npx --yes lula2@0.9.5 crawl [--post-mode=comment]` | Review a GitHub pull request for changed annotated blocks |
| `@lulaStart <uuid>` and `@lulaEnd <uuid>` | Mark a code block that implements a mapping (lowercase UUID) |
| `lula version` | Print the Lula 1 version |
| `lula tools lint -f <oscal-file>` | Check an OSCAL document against the schema |
| `lula dev lint -f <validation>` | Check a Lula Validation file |
| `lula dev validate -f <validation> -r <resources.json> [-e=false]` | Test a validation against saved resources |
| `lula validate -f <component> -o <results> --non-interactive` | Run validations and append a result (exits 0 when it ran) |
| `lula evaluate -f <results>` | Compare with the threshold (exits 1 on regression) |
| `lula tools compose -f <component> -o <out>` | Inline linked validations into `back-matter` |
| `lula generate component -c <catalog> -r <ids>` | Start a component definition from a catalog |
| `lula report -f <component>` | Summarize a component definition |
| `lula tools uuidgen` | Print a new UUID |

| Fact | Value |
| --- | --- |
| Current Lula | npm `lula2` 0.9.5, Node.js 22.20 or later, early-stage |
| Lula 1 | v0.16.0 (2025-01-31), maintenance mode, OSCAL 1.1.3 |
| Catalog pin for Lula 1 | `oscal-content` tag `v1.4.0` |
| Lula 1 domains | `kubernetes`, `api`, `file` |
| Lula 1 providers | `opa`, `kyverno` |
| Helm, manifests, Compose, image | Not published by either project |

## Sources

- [defenseunicorns/lula](https://github.com/defenseunicorns/lula): the current Lula's README, early-stage status, commands, project layout, mapping format and crawl workflow.
- [lula2 on npm](https://www.npmjs.com/package/lula2): the package name, version 0.9.5 and its release date, and the Node.js engine requirement.
- [lula2 crawl source](https://github.com/defenseunicorns/lula/blob/main/cli/commands/crawl.ts): annotation matching, review and comment modes, cleanup of earlier posts, and the changed-file request.
- [defenseunicorns-labs/lula1](https://github.com/defenseunicorns-labs/lula1): Lula 1's README, maintenance status, domains and providers.
- [Lula 1 releases](https://github.com/defenseunicorns-labs/lula1/releases): v0.16.0 binaries, checksums and release date.
- [Lula 1 documentation](https://github.com/defenseunicorns-labs/lula1/tree/main/docs): validation reference, file, Kubernetes and API domains, OSCAL validation links, CLI command reference and the Simple Demo.
- [defenseunicorns/homebrew-tap](https://github.com/defenseunicorns/homebrew-tap): the `lula` formula and the download URLs it points at.
- [NIST OSCAL](https://pages.nist.gov/OSCAL/) and [usnistgov/oscal-content](https://github.com/usnistgov/oscal-content): the component definition and assessment results models, and the v1.4.0 tag that carries OSCAL 1.1.3.
- [Open Policy Agent documentation](https://www.openpolicyagent.org/docs/): the Rego language the OPA provider evaluates.
- [GitHub Actions: automatic token authentication](https://docs.github.com/en/actions/security-for-github-actions/security-guides/automatic-token-authentication): `GITHUB_TOKEN` permissions and the read-only token on fork pull requests.

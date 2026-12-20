---
title: "Lula Field Manual"
description: "Keep compliance controls as YAML in Git and flag pull requests that touch compliance-relevant code with the current Lula, and check OSCAL component definitions against real systems with Lula 1, gating CI on the evaluate step that catches drift."
sidebar:
  label: "Lula"
  order: 72
---

Download the [Lula PDF](/field-manuals/lula.pdf) for offline use, the [EPUB](/field-manuals/epub/lula.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#lula-field-manual).

## About This Manual

This manual covers Lula, the open-source compliance-as-code tool maintained by Defense Unicorns. The name now covers two tools. **The current Lula** (repository `defenseunicorns/lula`, npm package `lula2`) keeps security controls as YAML files in Git and flags changes to compliance-relevant code for human review. **Lula 1** (repository `defenseunicorns-labs/lula1`) is the original Go tool, now in maintenance mode. It runs automated checks against live systems and writes the results as OSCAL (Open Security Controls Assessment Language, the compliance document format published by NIST, the US National Institute of Standards and Technology). This manual covers both, locally and in CI (continuous integration, the pipeline that tests every change); [Choosing Lula](#choosing-lula) helps you pick. Read [the Compliance manual](/docs/compliance/) first: it explains the Risk Management Framework (RMF), STIGs (Security Technical Implementation Guides) and OSCAL. If you use Lula 1's cluster checks, its policies come from [the OPA manual](/docs/opa/) or [the Kyverno manual](/docs/kyverno/), and the `kubectl` skills from [the Kubernetes manual](/docs/kubernetes/).

Every version, command and flag was checked against both repositories, their release pages and the npm registry on 2026-12-12, and the Lula 1 examples were run with the v0.16.0 binary against local files. The manual was written against **the current Lula 0.9.5** (npm package `lula2`, released 2026-02-23; the last commit on `main` is from 2026-09-24), which needs **Node.js 22.20 or later**, and **Lula 1 v0.16.0** (released 2025-01-31, the last release), which reads and writes **OSCAL 1.1.3**. An earlier npm name for the current Lula, `lula-next`, stopped at 0.0.2 in August 2025; install `lula2`. Both projects are licensed Apache-2.0, and neither is a CNCF (Cloud Native Computing Foundation) project. The `$` is the shell prompt; do not type it.

## Purpose and Scope

A **control** is one security requirement that a system must meet. Most US Government systems use the controls in NIST SP 800-53, which have IDs such as `SC-8` (Transmission Confidentiality and Integrity). The letters name the control family, here `SC` for System and Communications Protection.

Written compliance evidence gets out of date quickly. A team documents that its service encrypts traffic. A month later someone changes a configuration file, and nobody updates the spreadsheet the assessor reads. **Compliance as code** solves this. You keep the controls, your claims about them, and the checks that prove them in the same Git repository as the system. Every change is then reviewed, and every claim can be tested.

The two Lulas solve that problem in different ways:

| | Current Lula | Lula 1 |
| --- | --- | --- |
| Status | Early-stage, breaking changes expected | Maintenance mode, no new features |
| Distribution | npm package `lula2`, run with `npx` | Go binary from GitHub releases |
| Data format | One YAML file per control, plus mapping files | OSCAL component definitions and assessment results |
| How it checks | Flags pull requests that change annotated code; people judge | Runs automated checks against a cluster, files or HTTP APIs |
| Main commands | `ui`, `crawl` | `validate`, `evaluate`, `tools compose` |

The current Lula's README says the project is in its early stages and to expect breaking changes. Its maintainers concluded that OSCAL is too complex for most teams, that automated tests alone are not enough for real compliance verification, and that the format makes review hard. So the current Lula stores controls as plain YAML. It imports them from spreadsheets, including exports from eMASS (Enterprise Mission Assurance Support Service, the US Department of Defense (DoD) system of record for RMF packages). It asks people to review changes in pull requests. It does not read or write OSCAL.

Lula 1's README says it is not receiving active updates or new features. Lula 1 treats compliance as a test suite. Four ideas make up its model:

- A **component definition** is an OSCAL document that says how one product satisfies controls, for example "the service encrypts transport" for SC-8.
- A **Lula Validation** is a YAML object linked to one of those control claims. It has a **domain**, which collects evidence (Kubernetes resources, a file, an HTTP response), and a **provider**, which judges the evidence with a policy written in Rego (the language of Open Policy Agent, OPA) or for Kyverno.
- **Assessment results** are the OSCAL output: one result per run, with each control marked `satisfied` or `not-satisfied`.
- The **threshold** is the result Lula treats as the baseline. `lula evaluate` fails when a newer result is worse than the threshold.

Here is a concrete example. A component definition claims SC-8 for a service. Its linked validation reads the service's `config.yaml` (file domain) and runs a Rego rule that requires `transport.tls.enabled: true` (OPA provider). If someone turns TLS off, the next run marks SC-8 `not-satisfied`, and `lula evaluate` fails the pipeline.

Lula 1 does not block changes. An **admission controller**, such as Kyverno or [Pepr](/docs/pepr/) (a TypeScript framework for Kubernetes admission control and operators), rejects a bad object when someone tries to create it. Lula 1 instead reports, after the change, whether the whole system still meets the control. The figure shows both tools side by side.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/lula-light.svg" alt="How the two Lulas check a control. Current Lula: a pull request edits code wrapped in @lulaStart and @lulaEnd comments; lula2 crawl compares each annotated block at the base and head commits and posts a GitHub review that requests changes, so a person judges the change. Lula 1: a component definition claims control sc-8 and links to a validation; lula validate runs the validation&#39;s file domain and OPA provider and appends a satisfied or not-satisfied result to assessment-results.yaml, exiting 0 either way when the run completes; lula evaluate compares the newest result with the threshold result and exits 1 when the control got worse, which fails CI." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/lula-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The current Lula hands the decision to a person through a pull request review. Lula 1 only fails a build at lula evaluate, when the newest result is worse than the threshold.</figcaption>
</figure>

## Deploy Lula

Both Lulas are command-line tools that you run where the evidence is. They are not services that run in a cluster. Neither repository ships a Helm chart, Kubernetes manifests, a Compose file or a container image, and Lula 1's release build produces only binaries. You run Lula on a workstation and in CI, which this section covers.

### Run the Current Lula Locally

The current Lula is an npm package, so `npx` (the npm package runner that comes with Node.js) downloads and runs it without a global install. Pin the version, because the project expects breaking changes.

Confirm that it runs:

```console
$ npx --yes lula2@0.9.5 --version
0.9.5
```

Start the web interface against a control set directory inside a Git repository. `--no-open-browser` stops it from launching a browser, and the default port is 3000:

```console
$ npx --yes lula2@0.9.5 ui --dir ./compliance --port 3000 --no-open-browser
```

It prints `Lula is running at http://localhost:3000`. Running `npx lula2` with no subcommand also starts the interface. To stop it, press Esc or Ctrl+C in the same terminal; it saves your mapping changes to disk before it exits.

:::caution
The web interface has no authentication and listens on every network interface, not only localhost. Anyone who reaches it can edit your control files. Run it on your own workstation, keep the port closed in the host firewall, and stop it when you finish.
:::

### Install Lula 1 Locally

Lula 1 is a single binary for Linux or macOS on amd64 or arm64. Install it from the `defenseunicorns-labs/lula1` release page and check the checksum. The Homebrew formula in the `defenseunicorns/tap` tap still points at the old repository's download URLs, which return 404, so do not use `brew install lula`.

Download the binary for your platform. This example is Linux amd64:

```console
$ curl -sfLO https://github.com/defenseunicorns-labs/lula1/releases/download/v0.16.0/lula_v0.16.0_Linux_amd64
```

Download the release checksums:

```console
$ curl -sfLO https://github.com/defenseunicorns-labs/lula1/releases/download/v0.16.0/checksums.txt
```

Verify the binary against them. On macOS, use `shasum -a 256 -c` instead of `sha256sum -c`:

```console
$ sha256sum -c checksums.txt --ignore-missing
lula_v0.16.0_Linux_amd64: OK
```

Install it into a directory on your `PATH` that you own. Create `~/.local/bin` first if it does not exist:

```console
$ install -m 0755 lula_v0.16.0_Linux_amd64 ~/.local/bin/lula
```

Confirm the version:

```console
$ lula version
v0.16.0
```

### Run Lula in CI

CI is where both Lulas are most useful, because CI is where a change meets review. The examples use GitHub Actions; [the Pipelines manual](/docs/pipelines/) explains workflows, triggers and tokens.

The current Lula's `crawl` command reviews a pull request. It talks to the GitHub API and needs a token that can write to pull requests. This GitHub Actions workflow follows the project README, with the package version pinned:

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

Lula 1 runs as a gate in two steps. It validates the component definition, then evaluates the new result against the threshold committed in the repository. The job installs the binary into the runner's home directory, so it needs no `sudo`:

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

The `evaluate` step is the gate. A `validate` run that completes exits `0` even when a control is not satisfied; it fails only on errors such as a malformed file or a validation that cannot run. [Catch Drift With Validate and Evaluate](#catch-drift-with-validate-and-evaluate) shows the difference. A file-domain validation like the one in this manual needs no cluster. A Kubernetes-domain validation needs a cluster in the job, such as one that kind (Kubernetes in Docker, a tool that runs a disposable cluster in containers) creates in an earlier step.

Use these steps as a starting point. For production, pin the actions by commit SHA, keep the threshold file under review like any other compliance record, and give the Kubernetes domain a read-only service account. [The Kubernetes Security manual](/docs/kubernetes_security/) covers building that account, and [the Secrets manual](/docs/secrets/) covers handling the tokens.

## Manage Controls With the Current Lula

With the current Lula running, your main task is to turn a control list into reviewed YAML. The current Lula keeps a control set as a directory tree in your repository:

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

### Import a Control Set From a Spreadsheet

Most teams start from a spreadsheet, such as an eMASS control export, a CIS (Center for Internet Security) checklist, or a list a program office hands you. On the interface's setup page, import a CSV or XLSX (Excel) file and tell Lula which column holds the control ID. The repository's `samples/fake-controls.xlsx` is a safe file to practice with.

Lula derives each control's family from its ID (`AC-2` goes under `AC/`), writes one YAML file per control, and records the column layout in `lula.yaml`. It can also export the set back to CSV or XLSX. The fields in each control file come from your spreadsheet's columns, so a typical file looks like this:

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

Because every control is a file, you review controls the same way you review code. Create a branch, edit in the interface or an editor, commit, open a pull request, and let reviewers read the diff. A GitHub `CODEOWNERS` file (which names the required reviewers for a path) can require a compliance reviewer for anything under `compliance/`. The interface also shows each control's Git history.

### Map Controls to Code

A **mapping** links a control to the code or documents that implement it. Mappings live in `mappings/<family>/<control>-mappings.yaml` as a list. Each entry carries a UUID (universally unique identifier) and a status of `planned`, `implemented` or `verified`:

```yaml
- uuid: 3c7f9a12-5b4e-4d8a-9e61-0f2b7c4d8a15
  control_id: SC-8
  justification: The server refuses TLS versions older than 1.2.
  source_entries:
    - location: src/server/tls.go
  status: implemented
```

To tie that mapping to the exact lines of code, wrap the lines in comments that carry the same UUID. The tag names are `@lulaStart` and `@lulaEnd`. The UUID must be lowercase, because Lula matches only lowercase hexadecimal:

```go
// @lulaStart 3c7f9a12-5b4e-4d8a-9e61-0f2b7c4d8a15
cfg := &tls.Config{MinVersion: tls.VersionTLS12}
// @lulaEnd 3c7f9a12-5b4e-4d8a-9e61-0f2b7c4d8a15
```

The web interface generates a lowercase UUID when you create a mapping, so copy it from the mapping file. If you write a mapping by hand, generate a lowercase UUID. On macOS, `uuidgen` prints uppercase, so convert it:

```console
$ uuidgen | tr '[:upper:]' '[:lower:]'
```

### Flag Pull Requests That Change Mapped Code

The `crawl` command uses the annotations from the previous section. On a pull request, it fetches each changed file at the base and head commits and compares the annotated blocks. It then posts a summary that lists every changed block's file, line range, UUID and SHA-256 hash. It also warns when a pull request removes annotations or deletes a file that contained them. Unchanged and newly added blocks produce no finding.

By default, `crawl` posts a review with **Request changes**, so a compliance reviewer must look before the pull request merges. `--post-mode=comment` posts an ordinary comment instead. Before it posts, it removes its own previous comment or dismisses its previous review, so the pull request shows one current Lula finding.

Inside GitHub Actions, `crawl` reads the pull request from the workflow event. To run it from a workstation, name the pull request yourself. This example uses the GitHub CLI (`gh`) to supply a token:

```console
$ OWNER=example-org REPO=example-service PULL_NUMBER=42 GITHUB_TOKEN=$(gh auth token) npx --yes lula2@0.9.5 crawl --post-mode=comment
```

Know these limits before you rely on `crawl`:

- It works only with GitHub.
- In version 0.9.5 it reads one page of the pull request's changed-file list, which the GitHub API sizes at 30 files by default. Annotated files beyond the first 30 are not checked.
- It reports changes but does not exit nonzero on them. The review state, not the job status, is the signal.

## Lula 1 Component Definition and Validation Files

This section and the four after it cover Lula 1, the maintenance-mode tool. Use it when you need automated, OSCAL-native evidence that a running system still meets its controls. Pin v0.16.0, which is the last release.

A Lula 1 setup has two files. The first is the component definition. It carries the control claim and a `links` entry with `rel: lula` that points at a validation. The link can be one of three forms:

- `#<uuid>`, which points at a validation in the document's `back-matter` section.
- A local file path prefixed `file:`.
- An `https:` URL, optionally suffixed `@<checksum>`.

This component definition claims SC-8 and points at a local validation file. Save it as `component.yaml`. OSCAL writes control IDs in lowercase (`sc-8`), so Lula 1 output shows them that way too. The catalog source is pinned to `oscal-content` v1.4.0, the last tag that carries OSCAL 1.1.3, which Lula 1 can read:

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

The second file is the validation, which names its domain and provider. Save it as `validation.yaml`, the name the component definition's link uses. This one uses the **file domain**. The file domain parses a local or remote file (YAML, JSON, INI, TOML, HCL, XML and more, or any file as a plain string) and passes it to the policy under the `name` you give it. The **OPA provider** evaluates the Rego. `output.validation` names the rule that decides pass or fail, and `output.observations` lists values to record as evidence:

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
| `kubernetes` | Resources from the cluster that `kubectl` currently points at (your current kubeconfig context), selected by group, version, resource and namespaces | Can also create test resources and wait for them; writes to the cluster when you ask it to |
| `api` | HTTP responses from the URLs you list | Requests flagged `executable` need confirmation before they run |
| `file` | Parsed contents of local or remote files | Paths are relative to the component definition |

The two providers are **OPA** (Rego policy, as above) and **Kyverno** (a Kyverno JSON `ValidatingPolicy`). Choose the one your team already reads. [The OPA manual](/docs/opa/) and [the Kyverno manual](/docs/kyverno/) cover the policy languages.

Lint both files before you run them. `lula tools lint` checks OSCAL documents against the schema:

```console
$ lula tools lint -f component.yaml
```

It reports `Successfully validated component.yaml is valid OSCAL version 1.1.3 component-definition`. Validation files are not OSCAL, so lint them with `lula dev lint`:

```console
$ lula dev lint -f validation.yaml
```

## Test a Validation Without a Cluster

Before a Kubernetes validation touches a real cluster, test its policy against saved resources. `lula dev validate -r` passes a JSON file to the provider in place of what the domain would collect. Each top-level key in the JSON is a resource `name` from the validation (here `pods`). This validation fails any pod in namespace `shop` that has a privileged container in its `containers`, `initContainers` or `ephemeralContainers` list. Save it as `k8s-validation.yaml`:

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
        some field in ["containers", "initContainers", "ephemeralContainers"]
        some c in object.get(pod.spec, field, [])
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

The output records the evidence, `validate.msg: privileged pods: {"debug-1"}`, and ends with `Validation completed with 0 passing and 1 failing results`. Without `-e=false`, the same run exits `1` with `expected result to be true got false`.

Keep a passing and a failing resources file next to each validation, and run both in CI. For this validation, also keep a failing file whose only privileged container is an init container, such as `{"name": "setup", "securityContext": {"privileged": true}}` under `initContainers`, and one for an ephemeral container, and confirm that each fails. A policy edit that breaks the check then fails before it reaches a cluster. Lula 1 can also embed tests in the validation file itself and run them with `--run-tests`.

## Catch Drift With Validate and Evaluate

**Drift** is a change that makes a running system stop meeting a control it met before. Catching drift is the job Lula 1 exists for, and teams often wire it up wrong. This walk-through uses the file-domain example, so it needs no cluster.

Put `component.yaml` and `validation.yaml` from [Lula 1 Component Definition and Validation Files](#lula-1-component-definition-and-validation-files) in one directory, and start with TLS disabled. Save this as `config.yaml`:

```yaml
transport:
  tls:
    enabled: false
```

Run the validation. `--non-interactive` stops Lula from prompting. Validations that would change a system (Kubernetes `create-resources`, `executable` API calls) run only with `--confirm-execution`:

```console
$ lula validate -f component.yaml --non-interactive
```

The findings table shows `sc-8 | not-satisfied`, and Lula writes `assessment-results.yaml`. The command still exits `0`, because `validate` records an unsatisfied control as a result, not as an error. It returns nonzero only when the command itself fails, for example on a malformed component definition or a validation that cannot run. It does not judge whether things got worse.

Set `enabled: true` in `config.yaml` and run the same `lula validate` command again. The new run appends a second result to the same file, this time `sc-8 | satisfied`. Now evaluate:

```console
$ lula evaluate -f assessment-results.yaml
```

Lula compares the two results and reports `New threshold identified`. It marks the satisfied result as the threshold (a `threshold` property set to `"true"` on that result) and prints `Evaluation Passed Successfully`. Compliance improved, so the threshold moved forward.

Now simulate drift. Set `enabled: false`, validate (it exits `0` again), and evaluate once more:

```console
$ lula evaluate -f assessment-results.yaml
```

This time Lula prints a table that shows `sc-8` going from `SATISFIED TO NOT SATISFIED`, with the recorded observation for each side (`transport.tls.enabled is true` before, `is not true` now). It ends with `ERROR: failed to meet established threshold` and exits `1`. That nonzero exit is your CI gate. It catches drift that happens months after the system received its Authority to Operate (ATO), the formal approval to run it.

:::caution
If you wire only `lula validate` into CI, a control that regresses from satisfied to not satisfied does not fail the build. Run `lula evaluate` after a successful `validate` and gate on it.
:::

These details about `evaluate` matter in CI:

- With only one result in the file, it warns `less than 2 results found for target ... no comparison possible` and exits `0`. Commit a threshold result so the first CI run has something to compare.
- Results are grouped by **target**, the `source` of each control implementation, so one file can track several frameworks. `--target` limits validate or evaluate to one target.
- It also accepts two files: `lula evaluate -f threshold.yaml -f new.yaml`.
- `--summary` prints a summary of the comparison.

## Validate a Running Cluster Safely

The file-domain example proves the workflow. The Kubernetes domain applies the same workflow to a live cluster. It reads, and can write to, the cluster in your current kubeconfig context. That makes it the most useful domain and the one that needs the most care. Point it at a lab or CI cluster, never at production with an administrator context.

Check which context Lula will use before every run:

```console
$ kubectl config current-context
```

Then run the validation the same way as the file-domain example:

```console
$ lula validate -f component.yaml --non-interactive
```

Three habits keep cluster validations accurate and safe:

- Select resources narrowly with `namespaces` and, for one object, `name`. Use `kubectl api-resources` to find the `group`, `resource` and `version` values. The domain wants the API resource name (`pods`), not the kind (`Pod`). Leave `group` empty for core resources such as pods, and set it for others, for example `group: apps` with `version: v1` and `resource: deployments`.
- Use the `wait` field when a resource may not be ready yet, so a slow rollout does not read as a failure.
- Keep `create-resources` validations in their own namespace. These validations create objects to prove something, such as "the admission policy rejects a privileged pod." Run them only with `--confirm-execution` in a disposable cluster.

To see exactly what the domain collected, add `--save-resources`. Lula writes the collected resources to a `resources` directory next to the assessment results:

```console
$ lula validate -f component.yaml --non-interactive --save-resources
```

## Compose, Generate, and Report

Once your validations work, you need to share component definitions with other teams and start new ones. Lula 1 includes a tool for each job.

Before you hand a component definition to another team or carry it into a disconnected environment, compose it. `lula tools compose` pulls every linked validation (local `file:` or remote `https:`) into the document's `back-matter` and rewrites the links to `#<uuid>`. The output no longer depends on the validation files, but it does not carry the evidence they read. Carry those inputs separately, such as this manual's `config.yaml`, at the paths the validations expect. Checks that query a cluster or an API still need access to that system:

```console
$ lula tools compose -f component.yaml -o component-composed.yaml
```

To start a new component definition, generate it from the catalog instead of typing control IDs by hand. `lula generate component` reads the catalog and writes a template for the controls you name:

```console
$ lula generate component -c https://raw.githubusercontent.com/usnistgov/oscal-content/v1.4.0/nist.gov/SP800-53/rev5/json/NIST_SP-800-53_rev5_catalog.json -r sc-8,sc-13 -o component.yaml
```

If you point it at a catalog from `oscal-content` v1.5.0 or later, which carry OSCAL 1.2.x, it fails with `ERROR: error creating catalog`. `lula generate` also writes `profile` and `system-security-plan` documents.

To summarize a component definition as a table, JSON or YAML, use `lula report`:

```console
$ lula report -f component-composed.yaml
```

Two smaller tools are also useful. `lula tools uuidgen` prints a new UUID for new objects, and `lula console` opens a terminal interface for reading component definitions and assessment results.

## Operate Lula

Lula has no state of its own beyond the files in your repository. Operating it means pinning versions, limiting what it can reach, and getting it into environments without internet access.

### Pin and Upgrade Versions

Pin both tools. The current Lula expects breaking changes between releases. Read the release notes and test a new version on a branch before you change `lula2@<version>` in CI. Lula 1 has no newer release to move to, so pin v0.16.0. Plan for the day it no longer fits your OSCAL version, because it reads OSCAL 1.1.x only.

### Limit What Lula Can Reach

- The current Lula's web interface has no authentication and listens on every interface. Keep it on your workstation.
- `crawl` needs a token with `pull-requests: write`. On a pull request from a fork, GitHub gives workflows a read-only token, so the post fails.
- Lula 1's Kubernetes domain acts with whatever your kubeconfig allows. Give it a service account that can only `get` and `list` the resources your validations read.
- Pin remote validations with an `@<checksum>` suffix on the `https:` link, or compose them in. Then a changed remote file cannot silently change your result.

### Run Lula Without Internet Access

Lula 1 works well in an air-gapped environment (a network with no internet connection). It is one static binary, and its validations read local files or the local cluster. Compose component definitions before transfer so no validation link points at the internet, and carry the catalog file you pinned and every input file the validations read, such as `config.yaml`. If you deliver software with [Zarf](/docs/zarf/) or [UDS](/docs/uds/), the binary, its checksum, the composed component definition and those inputs can travel in the same transfer as the rest of your package.

The current Lula needs Node.js 22.20 or later and the `lula2` package with its full dependency tree. `lula2` depends on other npm packages, such as Express and Octokit, so a tarball from `npm pack lula2@0.9.5` alone does not install offline. Either mirror `lula2@0.9.5` and every package it resolves to into an internal registry, or carry a populated npm cache across.

On a connected machine, install the package into a staging directory, which fills `./npm-cache` with every package the install needs:

```console
$ npm install --prefix lula-staging --cache ./npm-cache lula2@0.9.5
```

Before you transfer the cache, prove it is complete. Install from it into a fresh directory with `--offline`, which fails if any package is missing from the cache:

```console
$ npm install --offline --prefix lula --cache ./npm-cache lula2@0.9.5
```

Carry `npm-cache` across and run the same offline install inside. The command is then `lula/node_modules/.bin/lula2`.

The `crawl` command needs the GitHub API, so it does not work without GitHub access.

## Failure Modes and Fixes

Most Lula problems come from mixing up the two tools, the OSCAL version, or what each command's exit code means. The entries follow the order you meet the tools: install and start, the current Lula, then Lula 1.

### `brew install lula` Fails With 404

The Homebrew formula still points at the old `defenseunicorns/lula` release URLs, which return 404 since Lula 1 moved to `defenseunicorns-labs/lula1`. Download the binary and `checksums.txt` from the `lula1` release page and verify the checksum, as in [Install Lula 1 Locally](#install-lula-1-locally).

### The Current Lula Prints `EBADENGINE` or Crashes on Start

The current Lula needs Node.js 22.20 or later. On an older Node.js, npm warns `EBADENGINE` (unsupported engine), and the tool can fail when it starts. Check the version:

```console
$ node --version
```

If it is older than `v22.20.0`, install Node.js 22.20 or later and run the command again. In CI, set `node-version` in `actions/setup-node`.

### The Web Interface Fails With `EADDRINUSE`

The error `listen EADDRINUSE: address already in use :::3000` means another process, often an earlier Lula you did not stop, already listens on port 3000. Find the process:

```console
$ lsof -nP -iTCP:3000 -sTCP:LISTEN
```

Stop that process, or start Lula on another port with `--port 3001`.

### `crawl` Throws `Set OWNER, REPO, and PULL_NUMBER`

`crawl` ran outside GitHub Actions without a pull request to read. Set `OWNER`, `REPO`, `PULL_NUMBER` and `GITHUB_TOKEN` in the environment, or run it in a `pull_request` workflow. Inside Actions, the related error `PR number not found in GitHub event payload.` means the workflow ran on an event that is not a pull request, such as `push`. Trigger the job on `pull_request` only.

### `crawl` Fails With 403 `Resource not accessible by integration`

The token cannot write to the pull request. There are two likely causes:

1. The workflow's `permissions` block does not grant `pull-requests: write`.
2. The pull request comes from a fork, and GitHub gives fork pull requests a read-only token.

Check whether the pull request comes from a fork:

```console
$ gh pr view <number> --json isCrossRepository
```

If it prints `"isCrossRepository": false`, add `pull-requests: write` to the workflow. If it prints `true`, have a maintainer run `crawl` from a workstation with `OWNER`, `REPO` and `PULL_NUMBER` set, as in [Flag Pull Requests That Change Mapped Code](#flag-pull-requests-that-change-mapped-code).

### `crawl` Ignores a Changed Block

Check these causes in order:

1. The UUID in `@lulaStart` and `@lulaEnd` is not lowercase, or the two tags do not carry the identical UUID.
2. The block is new in this pull request. `crawl` skips new blocks.
3. The file is not among the first 30 changed files in the pull request.

### Lint Fails With `expected model to have 1 key, got 3`

You ran `lula tools lint` on a validation file. That command lints OSCAL documents only. Lint validations with `lula dev lint -f validation.yaml`.

### `ERROR: error creating catalog`

The catalog is OSCAL 1.2.x, and Lula 1 reads up to OSCAL 1.1.3. A catalog URL on the `main` branch or on an `oscal-content` tag of v1.5.0 or later causes this. Read the catalog's OSCAL version:

```console
$ curl -s <catalog-url> | jq -r '.catalog.metadata["oscal-version"]'
```

If it prints `1.2.x`, pin `oscal-content` tag `v1.4.0` (which prints `1.1.3`) in the component definition's `source` and in `lula generate -c`.

### Lula Finds a Failure but CI Passes

Only `lula validate` is in the pipeline, and it exits `0` whenever it completes, even with unsatisfied controls. Check whether any workflow runs `lula evaluate`:

```console
$ grep -rn "lula evaluate" .github/workflows/
```

If it prints nothing, add `lula evaluate` after `lula validate` and gate on its exit code, as in [Run Lula in CI](#run-lula-in-ci).

### Evaluate Says No Comparison Possible

The message is `less than 2 results found for target ... no comparison possible`, and evaluate exits `0`. The assessment results file holds only one result for that target. This usually happens because the threshold file was not committed or the job wrote to a new file. Commit a reviewed threshold result and have `validate -o` append to it.

### A Validation Is Not-Satisfied but the Config Looks Right

The policy is not reading the data you think it is. Check the input key: the file domain puts contents under the filepath `name` (`input.config` for `name: config`), and the Kubernetes domain uses the resource `name`. Save the resources the domain collected with `lula validate --save-resources`, or test the policy with `lula dev validate -r`, and read the observations in the output.

### A Kubernetes Validation Passes When It Should Fail

The domain probably collected nothing. A rule such as "no pod is privileged" passes on an empty list, because no item breaks it. Causes, most likely first: the kubeconfig points at the wrong cluster, the `namespaces` list is wrong, or `group`, `version` or `resource` does not match the API. Run with `--save-resources` and read the saved file. If the resource list is empty, fix the context or the `resource-rule`, using `kubectl config current-context` and `kubectl api-resources`. To catch this in the policy itself, add a condition such as `count(input.pods) > 0` to the rule that passes.

## Choosing Lula

Choose by the evidence you need, not by which tool is newer.

Choose **the current Lula** when:

- Your controls live in spreadsheets.
- Your assessors want narrative and human review.
- You want every change to a control statement, and every change to code that implements one, to go through a pull request.

Accept that it is early-stage. Pin the version and expect to adjust when it changes.

Choose **Lula 1** when you need automated, OSCAL-native evidence that a running system still meets specific technical controls, and a CI gate that fails on regression. Accept that it is in maintenance mode, reads OSCAL 1.1.x only, and will not gain features. The checks you write are Rego or Kyverno policies, so you can reuse them with another engine.

Many teams use Lula with other tools. Scanners such as OpenSCAP ([the STIGs manual](/docs/stigs/)) and [Kubescape](/docs/kubescape/) produce configuration evidence. Admission engines such as Kyverno and Pepr prevent violations. Lula connects the evidence to controls. [The Compliance manual](/docs/compliance/) shows where each piece fits in an authorization package.

## Quick Reference

| Command | What It Does |
| --- | --- |
| `npx --yes lula2@0.9.5 --version` | Run the current Lula and print its version |
| `npx --yes lula2@0.9.5 ui --dir <dir> --port 3000 --no-open-browser` | Start the web interface for a control set directory |
| `npx --yes lula2@0.9.5 crawl [--post-mode=comment]` | Review a GitHub pull request for changed annotated blocks |
| `@lulaStart <uuid>` and `@lulaEnd <uuid>` | Mark a code block that implements a mapping (lowercase UUID) |
| `uuidgen \| tr '[:upper:]' '[:lower:]'` | Generate a lowercase UUID for a hand-written mapping |
| `lula version` | Print the Lula 1 version |
| `lula tools lint -f <oscal-file>` | Check an OSCAL document against the schema |
| `lula dev lint -f <validation>` | Check a Lula Validation file |
| `lula dev validate -f <validation> -r <resources.json> [-e=false]` | Test a validation against saved resources |
| `lula validate -f <component> -o <results> --non-interactive` | Run validations and append a result (exits 0 when it completes, even with unsatisfied controls) |
| `lula validate ... --save-resources` | Also save the resources the domains collected |
| `lula validate ... --confirm-execution` | Allow validations that create resources or make `executable` API calls |
| `lula evaluate -f <results>` | Compare with the threshold (exits 1 on regression) |
| `kubectl config current-context` | Show which cluster the Kubernetes domain will read |
| `lula tools compose -f <component> -o <out>` | Inline linked validations into `back-matter` |
| `lula generate component -c <catalog> -r <ids>` | Start a component definition from a catalog |
| `lula report -f <component>` | Summarize a component definition |
| `lula tools uuidgen` | Print a new UUID |
| `npm install --offline --prefix lula --cache ./npm-cache lula2@0.9.5` | Install the current Lula from a carried npm cache, without internet access |

| Fact | Value |
| --- | --- |
| Current Lula | npm `lula2` 0.9.5, Node.js 22.20 or later, early-stage |
| Current Lula web interface | Port 3000 by default, all interfaces, no authentication |
| Lula 1 | v0.16.0 (2025-01-31), maintenance mode, OSCAL 1.1.3 |
| Catalog pin for Lula 1 | `oscal-content` tag `v1.4.0` |
| Lula 1 domains | `kubernetes`, `api`, `file` |
| Lula 1 providers | `opa`, `kyverno` |
| Helm, manifests, Compose, image | Not published by either project |

## Sources

- [defenseunicorns/lula](https://github.com/defenseunicorns/lula): the current Lula's README, early-stage status, commands, project layout, mapping format and crawl workflow.
- [lula2 on npm](https://www.npmjs.com/package/lula2): the package name, version 0.9.5 and its release date, the Node.js engine requirement and its runtime dependencies.
- [npm install](https://docs.npmjs.com/cli/v11/commands/npm-install/) and [npm config](https://docs.npmjs.com/cli/v11/using-npm/config/): the `--prefix`, `--cache` and `--offline` options.
- [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/#baseline): privileged settings checked on containers, init containers and ephemeral containers.
- [lula2 crawl source](https://github.com/defenseunicorns/lula/blob/main/cli/commands/crawl.ts): annotation matching, review and comment modes, cleanup of earlier posts, the pull request context errors, and the changed-file request.
- [lula2 server source](https://github.com/defenseunicorns/lula/blob/main/cli/server/server.ts): the web interface's listen address and the Esc and Ctrl+C shutdown that saves mappings.
- [defenseunicorns-labs/lula1](https://github.com/defenseunicorns-labs/lula1): Lula 1's README, maintenance status, domains and providers.
- [Lula 1 releases](https://github.com/defenseunicorns-labs/lula1/releases): v0.16.0 binaries, checksums and release date.
- [Lula 1 documentation](https://github.com/defenseunicorns-labs/lula1/tree/main/docs): validation reference, file, Kubernetes and API domains (including `group` and `wait`), OSCAL validation links, CLI command reference and the Simple Demo.
- [defenseunicorns/homebrew-tap](https://github.com/defenseunicorns/homebrew-tap): the `lula` formula and the download URLs it points at.
- [NIST OSCAL](https://pages.nist.gov/OSCAL/) and [usnistgov/oscal-content](https://github.com/usnistgov/oscal-content): the component definition and assessment results models, and the v1.4.0 tag that carries OSCAL 1.1.3.
- [Open Policy Agent documentation](https://www.openpolicyagent.org/docs/): the Rego language the OPA provider evaluates.
- [GitHub Actions: automatic token authentication](https://docs.github.com/en/actions/security-for-github-actions/security-guides/automatic-token-authentication): `GITHUB_TOKEN` permissions and the read-only token on fork pull requests.

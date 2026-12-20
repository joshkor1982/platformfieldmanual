---
title: "Executable Engineering Standards Field Manual"
description: "Turn written engineering rules and coding-agent instructions into checks that block a bad change, and protect those checks so nobody can skip them quietly."
sidebar:
  label: "Executable Standards"
  order: 121
---

Download the [Executable Engineering Standards PDF](/field-manuals/executable_standards.pdf) for offline use, the [EPUB](/field-manuals/epub/executable_standards.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#executable-engineering-standards-field-manual).

## About This Manual

This manual shows how to turn a team's written rules (style guides, `CONTRIBUTING` files, review checklists, and instruction files for coding agents such as `AGENTS.md`) into checks that stop a change that breaks them, and how to protect those checks from the changes they judge. It ends with a working setup you can copy into a repository, in [Deploy Executable Standards in a Repository](#deploy-executable-standards-in-a-repository). Read [the Git manual](/docs/git/) first if hooks and refs are new to you. Pull request review, test suite design, CI design in general and Kubernetes admission control belong to [the PR Review manual](/docs/pr_review/), [the Testing manual](/docs/testing/), [the CI/CD Pipelines manual](/docs/pipelines/), and [the Kyverno manual](/docs/kyverno/) and [the Open Policy Agent manual](/docs/opa/).

The setup was written against **pre-commit 4.7.0**, **pre-commit-hooks 6.0.0**, **Gitleaks 8.30.1**, **actionlint 1.7.12**, **shellcheck-py 0.11.0.1**, **Conftest 0.71.1** (which embeds OPA 1.21.1), and the GitHub Actions `actions/checkout` 7.0.1 and `actions/setup-python` 7.1.0. The output in the deploy section comes from running these versions in a test repository. GitHub and GitLab feature names, plan limits and API fields were checked against their official documentation on 2026-12-12. The `$` is the shell prompt; do not type it. Replace angle-bracketed placeholders.

## Purpose and Scope

An engineering standard is a rule a team agrees to follow, such as "never commit secrets" or "every CI job sets a timeout". An executable standard is the same rule with a program attached that checks it and stops a change that breaks it. This section explains why the difference matters and defines the words the rest of the manual uses.

### A Written Rule Is a Request

A rule that only lives in a document is a request. People follow it when they remember it, when they read the document, and when they agree with it on that day. A new teammate has not read it yet. A tired one forgets. A coding agent may never load the file that contains it.

Take one rule, "never commit secrets", and compare two ways to hold it:

| Written only | Enforced |
| --- | --- |
| A line in the README | A pre-commit hook runs a secret scanner on every commit |
| A reviewer may notice the token in the diff | A CI job scans every commit in the pull request and fails |
| | The repository host refuses a push that contains a known token format |

In the first column, one missed review puts a live credential in history. In the second, three independent checks must all fail before that happens, and each failure is visible. The rule text stays in the README, but it now explains the check instead of being the only defense.

### Instructions to Coding Agents Are Requests Too

A coding agent is a language model that reads and edits a repository and runs commands. Teams steer agents with instruction files such as `AGENTS.md`. Those files are requests in the same way a README is. The model reads them as more text in its context window (the text the model can see at one time), weighs them against everything else, and can drop them. A long instruction file makes each rule a smaller share of that text, and many agent tools summarize or trim older context during a long session, which can remove a rule the agent read earlier. [The LLMs and Agents manual](/docs/llms_agents/#keep-the-context-window-small-and-relevant) explains context windows.

The fix is the same as for people: keep the instruction file short, and point it at the commands that check the work. An agent that is told "run `scripts/check_all.sh` before you finish" and whose pull request cannot merge until the same script passes in CI follows the rules whether or not it remembered them.

### Terms Used in This Manual

| Term | Meaning |
| --- | --- |
| Rule | One thing the team requires, stated so a person can check it. Example: "Workflows pin actions by commit SHA." |
| Check | A program that tests one or more rules and exits nonzero when a rule is broken. |
| Gate | A check whose failure stops a change from moving forward, such as a required CI job. |
| Lock | A repository host setting that makes a gate unavoidable, such as a required status check on `main`. |
| Rule ID | A short, stable name for a rule, such as `STD-003`, printed in every failure message. |
| Override | A recorded, approved exception to one rule for one path, with an owner and an end date. |
| Deterministic check | A check that gives the same answer for the same input every time, such as a linter or a test. |
| Semantic check | A check that needs judgment, such as a model reading a diff and deciding whether it matches a rule. |

## Audit the Rules You Already Have

Before you write a new check, find out which rules are already enforced and which are only written down. Most teams find that a small number of rules cause most of the damage when they are broken, and that some of those have no check at all.

Work through these steps once, then repeat them every few months:

1. Collect every rule source: the README, `CONTRIBUTING`, style guides, review checklists, pull request templates, the team's definition of done, architecture decision records, and every agent instruction file (`AGENTS.md` and any tool-specific instruction files). [The Software Teams manual](/docs/software_teams/) covers the definition of done and review as a team practice.
2. Write each rule as one line in the worksheet below. Split compound rules: "tests pass and nobody skips them" is two rules.
3. For each rule, write what enforces it today: a linter, a test, a schema, a CI job, a host setting, a platform control, or nothing.
4. Rate the cost of one violation: what breaks, who notices, and how long it takes to undo.
5. Rank the unenforced rules by cost. Enforce the top of the list first.

A worksheet for a small service might look like this:

| Rule | Source | Enforced by today | Cost of one violation | Next action |
| --- | --- | --- | --- | --- |
| No secrets in the repository | README | Nothing | High: rotate the credential, scrub history | Secret scan in hooks and CI; push protection |
| Do not call the retired v1 client | Team chat | Nothing | High: calls fail after the shutdown date | Forbidden-pattern check |
| Do not delete or skip tests to pass CI | `AGENTS.md` | Reviewer attention | High: a real bug ships with a passing build | Test-removal check; base-branch copy in CI |
| Workflows pin actions by SHA | Security checklist | Nothing | Medium: a moved tag runs unreviewed code | Conftest policy |
| Every CI job sets `timeout-minutes` | Review checklist | Reviewer attention | Low: a hung job holds a runner for hours | Conftest policy, warn first |
| Use the shared logging library | Style guide | Nothing | Low: logs miss fields | Leave written; revisit next audit |
| Commit messages explain why | `CONTRIBUTING` | Nothing | Low | Leave to review; not mechanically checkable |

Two outcomes are both correct. Some rules deserve a blocking check. Others stay written because a check would cost more than the violations do, or because no program can judge them. Record that decision in the worksheet so the next audit does not repeat the discussion.

Delete rules nobody follows and nobody misses. A rule that is written but never enforced teaches readers that the document is optional, which weakens the rules that matter.

## The Enforcement Ladder

Once you know which rules to enforce, choose how. The ladder below orders the options from most reliable and cheapest to run, to least reliable and most expensive. Use the lowest step that can express the rule.

### Step 1: Make the Wrong Thing Impossible

The strongest enforcement removes the option to break the rule. Nothing needs to check a mistake that nobody can write.

- **Types and language rules.** A function that takes a `Duration` instead of an integer cannot receive seconds where it expects milliseconds. In Go, a package under an `internal/` directory can only be imported by code in the tree rooted at its parent, and the compiler refuses any other import.
- **Schemas.** A JSON Schema or a typed configuration loader can reject a misspelled key at load time instead of ignoring it, but only when you configure it to: JSON Schema allows unknown properties by default, and loaders differ. For a simple JSON Schema object, set `additionalProperties: false` at the intended levels, declare the required properties, and test a misspelled-key example.
- **Generated code with a check mode.** When code is generated from a source file, give the generator a mode that regenerates in memory and fails if the result differs from the committed files (`terraform fmt -check` works the same way for formatting). The rule "regenerate after you change the schema" then enforces itself in CI.
- **Templates and golden paths.** A golden path is the supported, ready-made way to do a common task, such as a repository template that already contains the pipeline, the hooks and the `CODEOWNERS` file. [The Platform Engineering manual](/docs/platform_engineering/#make-the-right-thing-the-easy-thing) covers golden paths.

### Step 2: Deterministic Checks

When you cannot remove the option, check it with a program that always gives the same answer. Deterministic checks are fast, cheap to run on every change, and easy to trust, because a failure means the same thing every time.

| Kind | Examples | Rules it enforces |
| --- | --- | --- |
| Linters and their custom rules | ShellCheck, `hadolint`, `yamllint`, a project's own lint rule | Language pitfalls, house style, banned functions |
| Formatters in check mode | `prettier --check`, `terraform fmt -check` | One code format; no style debates in review |
| Architecture tests | Go `internal/` packages, `depguard` in golangci-lint, `import-linter` for Python, ArchUnit for Java | Dependency direction, such as "the API layer never imports the database driver" |
| File and path policies | A script that fails on a forbidden pattern; a host rule that blocks pushes to a path | "No calls to the v1 client"; "nobody commits to `vendor/` by hand" |
| Commit checks | Signed-commit requirement, author email pattern, message format | Commit identity and history hygiene |
| Secret scanning | Gitleaks, host push protection | No credentials in history |
| License checks | A dependency license scanner, SPDX header check | Only approved licenses in the build |

The dependency direction rule says that lower layers never import higher ones, so a change in an application cannot break the platform underneath it. [The Platform Engineering manual](/docs/platform_engineering/#the-dependency-direction-rule) explains it. An architecture test turns that rule from a diagram into a failing build.

[The Testing manual](/docs/testing/#static-analysis-linters-for-scripts-dockerfiles-yaml-and-terraform) covers the common linters. Treat every suppression of a linter finding as a code change with a stated reason.

### Step 3: Policy as Code Over Structured Data

Some rules are about the shape of a configuration file: a Kubernetes manifest, a CI workflow, a Terraform plan. A policy engine reads the parsed file and evaluates rules written in a policy language. This keeps the rules separate from the code that runs them, so the same rule can run in a hook, in CI and in a cluster.

- **Conftest** runs Open Policy Agent rules, written in the Rego language, against YAML, JSON, HCL and other formats. It is the tool used in the deploy section. [The Open Policy Agent manual](/docs/opa/) teaches Rego.
- **The Kyverno CLI** runs Kyverno policies against Kubernetes manifests without a cluster. [The Kyverno manual](/docs/kyverno/#test-policies-with-the-cli) covers it.

Write tests for every policy, with known-good and known-bad inputs, exactly as you test application code. A policy without tests can pass everything without anyone noticing.

### Step 4: Checks That Need Judgment

Some rules cannot be checked by a program that only matches patterns: "error messages say what the user should do next", or "this change does not weaken the test it touches". A semantic check asks a language model, or a person, to judge the change. Use one only when no step above can express the rule, and only after it passes its own test:

1. **Build a labeled set.** Collect real past changes that follow the rule and real ones that break it. Label each one. Keep the set in the repository.
2. **Measure.** Run the check over the set. Count false positives (good changes it flags) and false negatives (bad changes it misses). Decide the rates you accept before you look at the results, for example "no more than one false block in fifty good changes".
3. **Pin it.** Pin the exact model version and prompt. A different model or prompt is a different check; re-run the labeled set before you change either. [The LLMs and Agents manual](/docs/llms_agents/#pin-the-exact-model-id) explains why.
4. **Start in warn mode.** Post the result as a comment that does not block. Track how often authors agree with it. Move to blocking only when the measured false-positive rate holds on new changes.

A semantic check that blocks good changes trains people to ignore or bypass it, and that habit spreads to the deterministic checks too.

## Check Enforcement Layers and Guarantees

A check has to run somewhere, and each place gives a different guarantee. Local hooks are fast but optional. CI is the gate. The repository host makes the gate unavoidable. The platform enforces rules that code in the repository cannot. The figure after the table follows one change through all four.

| Layer | Examples | Guarantee | Can the author skip it? |
| --- | --- | --- | --- |
| Local hooks | pre-commit framework, Lefthook, plain Git hooks | Feedback in seconds, before a commit exists | Yes: `git commit --no-verify`, or never installing the hooks |
| CI | GitHub Actions, GitLab CI | Runs on every pull request, same environment every time | Only if the check is not required, or the author can edit it |
| Repository host | Rulesets, protected branches, required checks, `CODEOWNERS`, signed commits, merge queues, push protection | A change cannot reach `main` without passing | Only accounts on a bypass list |
| Platform | Least-privilege identities, network policy, admission control, image signature verification | The running system refuses what the rule forbids | No, not from inside the repository |

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/executable_standards-light.svg" alt="The path of one change through four layers of checks. 1: a person or coding agent commits, and pre-commit hooks give feedback in seconds, but git commit --no-verify skips them. 2: the push starts CI, which runs scripts/check_all.sh from the pull request branch. 3: CI then runs the base branch's copy of the test guard, which the pull request cannot edit. 4: the repository host's ruleset requires that check to pass and requires code owner review for changes to the rules and the gate. 5: only then does the change merge to main. 6: after deploy, platform controls such as admission control and least-privilege identities refuse what the rules forbid, even if a repository check was bypassed." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/executable_standards-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Each layer catches what the one before it lets through: hooks can be skipped, so CI runs the checks again, and CI runs the base branch's copy of the test guard so a pull request cannot edit its own judge. The ruleset makes that gate required before anything reaches main.</figcaption>
</figure>

### Local Hooks Give Fast Feedback

A Git hook is a script Git runs at a fixed point, such as before a commit (`pre-commit`) or before a push (`pre-push`). The pre-commit framework, a Python tool named `pre-commit`, manages hooks from a `.pre-commit-config.yaml` file: it downloads each hook at a pinned version, runs it on the changed files, and reports the result. Lefthook is a similar tool written in Go.

Hooks are for speed, not for safety. Anyone can skip them with `--no-verify`, and a fresh clone has no hooks until someone runs the install command. Every check that matters runs again in CI.

### CI Is the Gate

CI runs the same checks on every pull request, in a clean environment, where the author cannot forget or skip them. Run the same command in CI that developers run locally, so a local pass predicts a CI pass. [The CI/CD Pipelines manual](/docs/pipelines/) covers workflow design.

### The Repository Host Is the Lock

A CI job that fails does not stop a merge by itself. The repository host decides what a merge requires. These are the controls on GitHub and GitLab as of the check date:

| Control | GitHub | GitLab |
| --- | --- | --- |
| Protect a branch | Rulesets (current) or classic branch protection | Protected branches |
| Require CI to pass | "Require status checks to pass before merging" rule | "Pipelines must succeed" merge check (all tiers) |
| Require review | "Require a pull request before merging", with code owner review and approval of the most recent push | Merge request approval rules |
| Path owners | `CODEOWNERS` in `.github/`, the root, or `docs/` | `CODEOWNERS` in the root, `docs/` or `.gitlab/` (Premium and Ultimate), with "Required approval from code owners" on the protected branch |
| Signed commits | "Require signed commits" rule | Push rule (Premium and Ultimate) |
| Commit message and author email patterns | Metadata restrictions (GitHub Enterprise plans) | Push rules (Premium and Ultimate) |
| Block secrets at push | Push protection (free on public repositories; GitHub Secret Protection for private ones) | Secret push protection (Ultimate) |
| Checks the project cannot edit | "Require workflows to pass before merging" in organization or enterprise rulesets | Pipeline execution policies (Ultimate); a CI configuration file stored in another project (all tiers) |
| Merge queue | "Require merge queue" rule, repository level only | Merge trains |

A merge queue tests each pull request combined with the ones ahead of it before merging, so two changes that each pass alone are tested together before either reaches `main`. On GitHub, a workflow must listen for the `merge_group` event to report its check inside the queue. [The Open Source Repos manual](/docs/open_source_repos/#repository-rules-and-codeowners) explains each ruleset rule, and [the GitLab manual](/docs/gitlab/) covers protected branches.

### The Platform Enforces What Code Cannot

Some rules cannot be trusted to code in the repository at all, because the code is what you are protecting against. "This service never reads the payments database" is one. Enforce those rules in the platform the code runs on:

- A least-privilege identity for each service, so the credential cannot reach the database. [The Secrets manual](/docs/secrets/) covers credentials.
- A network policy that drops traffic to the database from every other namespace.
- An admission controller (a component the Kubernetes API server asks before it stores an object) that rejects workloads breaking the rule, such as [Kyverno](/docs/kyverno/) or [OPA Gatekeeper](/docs/opa/).
- Image signature verification, so the cluster runs only images your CI signed. [The Cosign manual](/docs/cosign/#enforce-signatures-in-the-cluster) covers it.

These controls hold even when a repository check is bypassed, and they apply to people, agents and attackers alike.

## Deploy Executable Standards in a Repository

This section builds a working setup in a scratch Git repository: local hooks, two custom checks, a policy with tests, one command that runs everything, a CI gate, code owners for the rules, and a ruleset that makes the gate required. Executable standards are files and settings in a repository and its host, not a running service, so Kubernetes with Helm, Kubernetes with manifests and Docker Compose do not apply. The platform-layer controls that do run in a cluster have their own deploy sections in [the Kyverno manual](/docs/kyverno/#deploy-kyverno), [the Open Policy Agent manual](/docs/opa/#deploy-opa-and-gatekeeper) and [the Cosign manual](/docs/cosign/#deploy-policy-controller).

You need Git, Python 3, Go (the Gitleaks and actionlint hooks build from source), and the GitHub CLI `gh` for the final step. Work in a throwaway repository until the checks behave the way you expect.

Install pre-commit at the pinned version with pipx, which gives the tool its own Python environment:

```console
$ pipx install pre-commit==4.7.0
```

`scripts/check_all.sh` also calls the `conftest` and `gitleaks` binaries from your `PATH`. On macOS, install them with Homebrew:

```console
$ brew install conftest gitleaks
```

On Linux, download the release archives and check their SHA-256 checksums, as the `Install pinned tools` step of the CI workflow later in this section does.

### Lay Out the Repository

Every file below has one job. The rules and their checks sit next to the code they protect, so a change to a rule is reviewed like a change to code.

| Path | Job |
| --- | --- |
| `standards/rules.yaml` | The rule registry: ID, rule, reason, owner, what enforces it |
| `standards/forbidden_patterns.txt` | Patterns that must never appear in code |
| `standards/overrides.txt` | Approved, expiring exceptions |
| `scripts/check_forbidden_patterns.sh` | Check for rule `STD-002` |
| `scripts/check_tests_kept.py` | Check for rule `STD-003` |
| `scripts/check_all.sh` | Runs every check; the one command for people, agents and CI |
| `policy/workflows.rego`, `policy/workflows_test.rego` | Conftest policy for rules `STD-004` and `STD-005`, and its tests |
| `.pre-commit-config.yaml` | Local hooks |
| `.github/workflows/standards.yml` | The CI gate |
| `.github/CODEOWNERS` | Who must review changes to the rules and the gate |
| `AGENTS.md` | Short instructions for coding agents |

Create the repository and the directories:

```console
$ git init -b main example-service && cd example-service && mkdir -p .github/workflows scripts standards policy src tests
```

### Add the Rule Registry

The registry gives every blocking rule an ID, a reason, an owner and the checks that enforce it. Failure messages print the ID, so an author can look up why the rule exists and who to ask. Save this as `standards/rules.yaml`:

```yaml
# The rule registry. Every rule that blocks a change has an entry here.
# Change this file through a reviewed pull request, like code.
rules:
  - id: STD-001
    rule: No secrets in the repository.
    why: A pushed secret is readable by everyone who can clone; only rotation fixes it.
    owner: "@example-org/security"
    enforced_by: [pre-commit:gitleaks, ci:standards, host:push-protection]
    mode: block
    since: 2026-12-01
  - id: STD-002
    rule: Do not call the retired v1 client (legacy_client).
    why: The v1 endpoint is shut down on 2027-03-01; calls to it fail at run time.
    owner: "@example-org/platform"
    enforced_by: [pre-commit:forbidden-patterns, ci:standards]
    mode: block
    since: 2026-12-01
  - id: STD-003
    rule: Do not delete or skip a test without a dated override.
    why: Removing a failing test hides the failure instead of fixing it.
    owner: "@example-org/platform"
    enforced_by: [ci:tests-kept]
    mode: block
    since: 2026-12-01
  - id: STD-004
    rule: Workflows declare permissions and pin actions by commit SHA.
    why: A moved tag or a broad default token turns CI into an attack path.
    owner: "@example-org/platform"
    enforced_by: [pre-commit:conftest-workflows, ci:standards]
    mode: block
    since: 2026-12-01
  - id: STD-005
    rule: Every CI job sets timeout-minutes.
    why: A hung job holds a runner for the 360-minute default.
    owner: "@example-org/platform"
    enforced_by: [pre-commit:conftest-workflows]
    mode: warn
    since: 2026-12-01
    blocks_from: 2027-02-01
```

Save the forbidden patterns as `standards/forbidden_patterns.txt`. Each line holds a rule ID, an extended regular expression and the message the author sees:

```text
# rule-id|extended regular expression|message shown to the author
STD-002|legacy_client\.|The v1 client is retired. Use client_v2 instead.
```

Save the overrides file as `standards/overrides.txt`. It starts empty apart from the format line and an example:

```text
# rule-id|path|expires (YYYY-MM-DD)|owner|reason
# Example:
# STD-003|tests/test_export_v1.py|2027-01-31|@example-org/payments|v1 export removed; replaced by tests/test_export_v2.py
```

### Add Local Hooks With `pre-commit`

The hook configuration pins each hook repository to a commit SHA, with the release tag in a comment. A tag can be moved to different code after you review it; a commit SHA cannot. `pre-commit autoupdate --freeze` writes pins in this form. pre-commit 4.4.0 added `unsupported` and `unsupported_script` as new names for the `system` and `script` hook languages, which will eventually be deprecated. The new names say plainly that pre-commit does not install the tool for you. Save this as `.pre-commit-config.yaml`:

```yaml
# Local hooks for fast feedback. CI runs the same file through scripts/check_all.sh.
minimum_pre_commit_version: "4.4.0"
default_install_hook_types: [pre-commit, pre-push]
repos:
  - repo: https://github.com/pre-commit/pre-commit-hooks
    rev: 3e8a8703264a2f4a69428a0aa4dcb512790b2c8c  # frozen: v6.0.0
    hooks:
      - id: check-yaml
      - id: check-merge-conflict
      - id: check-added-large-files
      - id: detect-private-key
      - id: end-of-file-fixer
      - id: trailing-whitespace
  - repo: https://github.com/gitleaks/gitleaks
    rev: 83d9cd684c87d95d656c1458ef04895a7f1cbd8e  # frozen: v8.30.1
    hooks:
      - id: gitleaks
  - repo: https://github.com/shellcheck-py/shellcheck-py
    rev: 745eface02aef23e168a8afb6b5737818efbea95  # frozen: v0.11.0.1
    hooks:
      - id: shellcheck
  - repo: https://github.com/rhysd/actionlint
    rev: 914e7df21a07ef503a81201c76d2b11c789d3fca  # frozen: v1.7.12
    hooks:
      - id: actionlint
  - repo: local
    hooks:
      - id: forbidden-patterns
        name: "STD-002 forbidden patterns"
        entry: scripts/check_forbidden_patterns.sh
        language: unsupported_script
        types: [text]
        exclude: ^standards/
      - id: conftest-workflows
        name: "STD-004 workflow policy"
        entry: conftest test --policy policy --no-color
        language: unsupported
        files: ^\.github/workflows/.*\.ya?ml$
      - id: conftest-verify
        name: "policy unit tests"
        entry: conftest verify --policy policy --no-color
        language: unsupported
        files: ^policy/
        pass_filenames: false
      - id: tests-kept
        name: "STD-003 tests kept (against origin/main)"
        entry: scripts/check_tests_kept.py origin/main
        language: unsupported_script
        pass_filenames: false
        always_run: true
        stages: [pre-push]
```

The `local` hooks call the scripts and the Conftest binary from the repository and the `PATH`. `default_install_hook_types` installs both the commit hook and the push hook with one command. The test-removal check runs at push time because it compares the branch with `main`, which needs a commit to compare.

Install the hooks into `.git/hooks`:

```console
$ pre-commit install
pre-commit installed at .git/hooks/pre-commit
pre-commit installed at .git/hooks/pre-push
```

### Write a Forbidden-Pattern Check

This check enforces rule `STD-002`. pre-commit passes it the changed files; it searches each one for every pattern in `standards/forbidden_patterns.txt` and prints the rule ID, file, line and message for each match. An unexpired override for that rule and path exempts the file. Save it as `scripts/check_forbidden_patterns.sh` and make it executable with `chmod +x`:

```bash title="scripts/check_forbidden_patterns.sh"
#!/usr/bin/env bash
# Fail when a file contains a pattern listed in standards/forbidden_patterns.txt.
# Usage: check_forbidden_patterns.sh FILE...
# An override in standards/overrides.txt exempts one rule for one path until its expiry date.
set -euo pipefail

patterns="standards/forbidden_patterns.txt"
overrides="standards/overrides.txt"
today="$(date +%F)"
status=0

has_override() {
  # $1 = rule id, $2 = path. True when an unexpired override exists.
  [ -f "$overrides" ] || return 1
  awk -F'|' -v id="$1" -v path="$2" -v today="$today" '
    /^#/ || NF < 5 { next }
    $1 == id && $2 == path && $3 >= today { found = 1 }
    END { exit found ? 0 : 1 }
  ' "$overrides"
}

for file in "$@"; do
  while IFS='|' read -r id regex message; do
    case "$id" in ''|'#'*) continue ;; esac
    if matches="$(grep -nE -- "$regex" "$file")"; then
      if has_override "$id" "$file"; then
        continue
      fi
      while IFS= read -r line; do
        echo "$id $file:${line%%:*}: $message"
      done <<< "$matches"
      status=1
    else
      # grep exits 1 for no match; any other status is an invalid pattern or an unreadable file.
      rc=$?
      if [ "$rc" -ne 1 ]; then
        echo "$id $file: check error (grep exit $rc); fix the pattern or the file" >&2
        exit "$rc"
      fi
    fi
  done < "$patterns"
done

exit "$status"
```

Dates in `YYYY-MM-DD` form sort as text in date order, so the script compares them as strings. The `else` branch matters: grep exits 0 for a match, 1 for no match and 2 for an error, so without it a malformed pattern such as `[` or a file grep cannot read would pass as a clean scan. ShellCheck, which runs as a hook, finds no issues in this script, but ShellCheck does not test runtime behavior. Prove the error path yourself: add a line `STD-999|[|test` to the patterns file, run the script on any file, confirm it exits with status 2, and remove the line.

### Write a Check That Fails When Tests Disappear

Rule `STD-003` targets one failure in particular: a failing build "fixed" by deleting, renaming or skipping the test that caught the problem. A coding agent told to make CI pass can take this path, and so can a person under deadline pressure. The check compares the branch with its base and fails when a test file is deleted, a test file is renamed to a path that is not a test, the count of test functions in a file drops, or a skip marker is added. Save it as `scripts/check_tests_kept.py` and make it executable:

```python title="scripts/check_tests_kept.py"
#!/usr/bin/env python3
"""Rule STD-003: fail when a change deletes a test file, removes test
functions, or adds a skip marker, unless standards/overrides.txt holds an
unexpired override for that path.

Usage: check_tests_kept.py BASE_REF   (for example origin/main)
"""
import datetime
import fnmatch
import re
import subprocess
import sys

RULE = "STD-003"
TEST_FILES = ["tests/*", "*/tests/*", "test_*.py", "*/test_*.py", "*_test.py",
              "*_test.go", "*.test.ts", "*.spec.ts", "policy/*_test.rego"]
TEST_FUNC = re.compile(r"^\s*(def test_|func Test|test_\w+ if|it\(|test\()")
SKIP_MARK = re.compile(r"@pytest\.mark\.(skip|xfail)|pytest\.skip\(|@unittest\.skip"
                       r"|t\.Skip\(|\b(it|describe|test)\.skip\(|\bxit\(|@Disabled")


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True,
                          text=True).stdout


def is_test(path):
    return any(fnmatch.fnmatch(path, p) for p in TEST_FILES)


def overrides():
    today = datetime.date.today().isoformat()
    active = set()
    try:
        with open("standards/overrides.txt", encoding="utf-8") as f:
            for line in f:
                parts = [p.strip() for p in line.split("|")]
                if line.startswith("#") or len(parts) < 5:
                    continue
                rule, path, expires = parts[0], parts[1], parts[2]
                if rule != RULE:
                    continue
                if expires >= today:
                    active.add(path)
                else:
                    print(f"{RULE} {path}: override expired on {expires}")
    except FileNotFoundError:
        pass
    return active


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    base = sys.argv[1]
    allowed = overrides()
    problems = []

    # Deleted test files, and test files renamed to a non-test name.
    for line in git("diff", "--name-status", "-M", f"{base}...HEAD").splitlines():
        status, *paths = line.split("\t")
        old = paths[0]
        if status == "D" and is_test(old):
            problems.append((old, "test file deleted"))
        elif status.startswith("R") and is_test(old) and not is_test(paths[1]):
            problems.append((old, f"test file renamed to non-test path {paths[1]}"))

    # Removed test functions and added skip markers, per test file.
    current, header, removed, added = None, False, {}, {}
    for line in git("diff", "-U0", "--no-renames", f"{base}...HEAD").splitlines():
        if line.startswith("diff --git "):
            current, header = None, True
        elif header and line.startswith("+++ "):
            current = line[6:] if line.startswith("+++ b/") else None
        elif line.startswith("@@"):
            header = False
        elif not header and current and is_test(current):
            if line.startswith("-") and TEST_FUNC.search(line[1:]):
                removed[current] = removed.get(current, 0) + 1
            elif line.startswith("+") and TEST_FUNC.search(line[1:]):
                added[current] = added.get(current, 0) + 1
            if line.startswith("+") and SKIP_MARK.search(line[1:]):
                problems.append((current, f"skip marker added: {line[1:].strip()}"))
    for path, count in removed.items():
        if count > added.get(path, 0):
            problems.append((path, f"{count - added.get(path, 0)} test function(s) removed"))

    failed = [(p, why) for p, why in problems if p not in allowed]
    for path, why in failed:
        print(f"{RULE} {path}: {why}. Restore the test, or add a dated override "
              f"to standards/overrides.txt for review by its code owners.")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
```

The `base...HEAD` form (three dots) compares the branch with the point where it left `main`, so commits that landed on `main` later do not count against the branch. Adjust `TEST_FILES`, `TEST_FUNC` and `SKIP_MARK` to your languages. The check does not see a weakened assertion, such as `assert total == 400` changed to `assert total`; that needs review or mutation testing, which [the Testing manual](/docs/testing/#mutation-testing-finds-assertions-you-are-missing) covers.

### Add a Conftest Policy and Its Tests

Rules `STD-004` and `STD-005` are about the structure of workflow files, so a policy over the parsed YAML expresses them better than a text search. Conftest looks for rules named `deny`, `violation` and `warn` in the `main` package, and reads policies from the `policy/` directory by default. A `deny` fails the check; a `warn` prints a message and passes, which is how a new rule runs in warn mode. Save this as `policy/workflows.rego`:

```rego
package main

# STD-004: every workflow declares its token permissions.
deny contains msg if {
	not input.permissions
	msg := "STD-004: workflow has no top-level permissions block; add 'permissions: contents: read'"
}

# STD-004: every external action is pinned to a full commit SHA.
deny contains msg if {
	some job_name, job in input.jobs
	some step in job.steps
	uses := step.uses
	not startswith(uses, "./")
	not startswith(uses, "docker://")
	not regex.match(`@[0-9a-f]{40}$`, uses)
	msg := sprintf("STD-004: job %s uses %s, which is not pinned to a full commit SHA", [job_name, uses])
}

# STD-005 (warn until 2027-02-01): every job sets a timeout.
warn contains msg if {
	some job_name, job in input.jobs
	not job["timeout-minutes"]
	msg := sprintf("STD-005: job %s has no timeout-minutes; this blocks from 2027-02-01", [job_name])
}
```

The policy gets its own tests, with one good input and one bad input per rule. Conftest runs every rule whose name starts with `test_`. Save this as `policy/workflows_test.rego`:

```rego
package main

pinned := "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1"

good := {
	"permissions": {"contents": "read"},
	"jobs": {"test": {"timeout-minutes": 10, "steps": [{"uses": pinned}]}},
}

test_good_workflow_passes if {
	count(deny) == 0 with input as good
	count(warn) == 0 with input as good
}

test_missing_permissions_denied if {
	some msg in deny with input as object.remove(good, ["permissions"])
	contains(msg, "no top-level permissions")
}

test_tag_pin_denied if {
	bad := json.patch(good, [{"op": "replace", "path": "/jobs/test/steps/0/uses", "value": "actions/checkout@v7"}])
	some msg in deny with input as bad
	contains(msg, "not pinned")
}

test_local_action_allowed if {
	local := json.patch(good, [{"op": "replace", "path": "/jobs/test/steps/0/uses", "value": "./.github/actions/setup"}])
	count(deny) == 0 with input as local
}

test_missing_timeout_warns_only if {
	no_timeout := json.remove(good, ["/jobs/test/timeout-minutes"])
	count(deny) == 0 with input as no_timeout
	some msg in warn with input as no_timeout
	contains(msg, "no timeout-minutes")
}
```

Run the policy tests:

```console
$ conftest verify --policy policy
5 tests, 5 passed, 0 warnings, 0 failures, 0 exceptions, 0 skipped
```

Prove the tests can fail. Break the policy on purpose, for example by removing the `not` in front of `regex.match`, and run the command again. Three of the five tests fail. Restore the line. A test suite that passes against a broken policy tests nothing.

### Run Every Check With One Command

People, agents and CI all need the same entry point. One script that runs every check means a local pass predicts a CI pass, and the agent instruction file needs only one line. The script runs every check even after one fails, so the author sees all failures at once. Save it as `scripts/check_all.sh` and make it executable:

```bash title="scripts/check_all.sh"
#!/usr/bin/env bash
# Run every check the CI gate runs. Usage: scripts/check_all.sh [BASE_REF]
# BASE_REF defaults to origin/main. Runs all checks, then exits 1 if any failed.
set -uo pipefail

base="${1:-origin/main}"
failed=()

run() {
  local name="$1"; shift
  echo "== $name"
  if ! "$@"; then
    failed+=("$name")
  fi
}

run "pre-commit hooks" pre-commit run --all-files --show-diff-on-failure --color never
run "STD-001 secrets in commits since $base" \
  gitleaks git --log-opts="$base..HEAD" --redact --verbose --no-banner --no-color --log-level warn
run "STD-003 tests kept since $base" python3 scripts/check_tests_kept.py "$base"
run "policy unit tests" conftest verify --policy policy --no-color

if [ "${#failed[@]}" -gt 0 ]; then
  printf 'FAILED: %s\n' "${failed[@]}"
  exit 1
fi
echo "All checks passed."
```

The Gitleaks hook in `.pre-commit-config.yaml` scans only staged changes, so the script also runs `gitleaks git` over every commit since the base. That catches a secret that was committed with `--no-verify` and then deleted in a later commit, which a scan of the current files would miss.

Write the agent instruction file to point at the script. Save it as `AGENTS.md`:

```markdown
# Instructions for coding agents

- Run `scripts/check_all.sh` before you say a change is done. It runs every check CI runs.
- A failing check is a defect in your change. Fix the code, not the check.
- Do not edit `.github/`, `policy/`, `standards/`, `scripts/check_*` or
  `.pre-commit-config.yaml`. If a rule looks wrong, stop and say which rule ID and why.
- Rules and their reasons live in `standards/rules.yaml`.
```

### Run the Same Checks as a Required CI Gate

The workflow runs `scripts/check_all.sh` on every pull request, every merge queue entry and every push to `main`. It downloads Conftest and Gitleaks from their release pages and checks each download against the SHA-256 checksum the project publishes. Its last step runs the test-removal check from the base branch's copy of the script, which the pull request cannot change; [Guard the Guards](#guard-the-guards) explains why. Save it as `.github/workflows/standards.yml`:

```yaml
name: standards

on:
  pull_request:
  merge_group:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  standards:
    runs-on: ubuntu-24.04
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0 # v7.1.0
        with:
          python-version: "3.13"
      - name: Install pinned tools
        run: |
          python -m pip install pre-commit==4.7.0
          curl -sSLo /tmp/conftest.tgz https://github.com/open-policy-agent/conftest/releases/download/v0.71.1/conftest_0.71.1_Linux_x86_64.tar.gz
          echo "c3f6b2a753bd56e377a1e51a95ae3e057f926f2e9139f7d5b5dfbbaf810f7985  /tmp/conftest.tgz" | sha256sum -c -
          curl -sSLo /tmp/gitleaks.tgz https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz
          echo "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb  /tmp/gitleaks.tgz" | sha256sum -c -
          mkdir -p "$HOME/.local/bin"
          tar -xzf /tmp/conftest.tgz -C "$HOME/.local/bin" conftest
          tar -xzf /tmp/gitleaks.tgz -C "$HOME/.local/bin" gitleaks
          echo "$HOME/.local/bin" >> "$GITHUB_PATH"
      - name: Work out the base commit
        id: base
        env:
          EVENT: ${{ github.event_name }}
          PR_BASE: ${{ github.event.pull_request.base.sha }}
          MQ_BASE: ${{ github.event.merge_group.base_sha }}
          PUSH_BEFORE: ${{ github.event.before }}
        run: |
          case "$EVENT" in
            pull_request) echo "sha=$PR_BASE" >> "$GITHUB_OUTPUT" ;;
            merge_group) echo "sha=$MQ_BASE" >> "$GITHUB_OUTPUT" ;;
            *) echo "sha=$PUSH_BEFORE" >> "$GITHUB_OUTPUT" ;;
          esac
      - name: Run every check
        env:
          BASE: ${{ steps.base.outputs.sha }}
        run: scripts/check_all.sh "$BASE"
      - name: Run the base branch's copy of the test guard
        env:
          BASE: ${{ steps.base.outputs.sha }}
        run: |
          git show "${BASE}:scripts/check_tests_kept.py" > "$RUNNER_TEMP/check_tests_kept.py"
          python3 "$RUNNER_TEMP/check_tests_kept.py" "$BASE"
```

`fetch-depth: 0` fetches full history, so the base commit exists in the checkout. `persist-credentials: false` keeps the job token out of the repository's Git configuration. The event values pass through `env:` rather than straight into `run:`, so no value from the event is pasted into shell code. The last step fails on the first pull request that adds the script, because the base branch does not have it yet; merge that first pull request with an administrator's review.

Lint the workflow with actionlint before you commit it. No output and exit status 0 mean no findings:

```console
$ actionlint .github/workflows/standards.yml
```

### Protect the Rules With CODEOWNERS

A `CODEOWNERS` file names who must review changes to each path. Give the gate, the policy, the scripts, the registry and the agent instructions to a small platform group, so nobody changes a rule and the code it judges in one unreviewed step. GitHub reads `CODEOWNERS` from the pull request's base branch, so a pull request cannot change its own reviewers. The last matching line wins, so the broad default goes first. Save this as `.github/CODEOWNERS`:

```text
# Default owners for everything.
*                     @example-org/developers

# The gates and the rules. Changes here need a platform owner's review.
/.github/             @example-org/platform
/.pre-commit-config.yaml @example-org/platform
/scripts/check_*      @example-org/platform
/policy/              @example-org/platform
/standards/           @example-org/platform
/AGENTS.md            @example-org/platform
```

The `/.github/` line also covers `CODEOWNERS` itself. Code owners must have write access to the repository, and GitHub skips any line with invalid syntax. Check the file after you push it:

```console
$ gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors'
[]
```

### Make the Gate Required on GitHub

The CI job runs on every pull request, but until the host requires it, a failing job is advice. A ruleset makes `main` require a pull request with code owner review, the `standards` check, and signed commits, and it blocks force pushes and deletion. For a GitHub Actions job, the check name is the job's name (here `standards`). `integration_id` 15368 is the GitHub Actions app, so a status with the same name posted by anything else does not satisfy the rule. Save this as `ruleset.json` outside the repository:

```json
{
  "name": "protect-main",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [],
  "conditions": {
    "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] }
  },
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_signatures" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": true,
        "require_last_push_approval": true,
        "required_review_thread_resolution": false
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": true,
        "required_status_checks": [
          { "context": "standards", "integration_id": 15368 }
        ]
      }
    }
  ]
}
```

Create the ruleset on the repository. This needs administrator access:

```console
$ gh api --method POST repos/<owner>/<repo>/rulesets --input ruleset.json
```

Confirm the rules now apply to `main`:

```console
$ gh api repos/<owner>/<repo>/rules/branches/main --jq '.[].type'
```

`enforcement` also accepts `disabled`, and `evaluate`, which records results without blocking but is available only on GitHub Enterprise. An empty `bypass_actors` list means nobody can skip the rules. If you need an emergency path, add one named team with `"bypass_mode": "pull_request"`, so even a bypass goes through a pull request and appears in the rule insights.

On GitLab, the matching steps are: protect `main` and allow merges only through merge requests, turn on "Pipelines must succeed" under the project's merge request settings, add a `CODEOWNERS` file and enable "Required approval from code owners" on the protected branch (Premium and Ultimate). [The GitLab manual](/docs/gitlab/) covers protected branches.

### Prove the Gate Blocks a Bad Change

A gate you have not seen fail is a gate you assume works. Create a branch that does what a hurried agent might do to make a failing build pass: skip one test and delete the other, call the retired client, and replace a pinned action with a tag. Commit it with `--no-verify`, which skips the local hooks, then run the full check against `main`:

```console
$ scripts/check_all.sh origin/main
== pre-commit hooks
check yaml...............................................................Passed
check for merge conflicts................................................Passed
check for added large files..............................................Passed
detect private key.......................................................Passed
fix end of files.........................................................Passed
trim trailing whitespace.................................................Passed
Detect hardcoded secrets.................................................Passed
shellcheck...............................................................Passed
Lint GitHub Actions workflow files.......................................Passed
STD-002 forbidden patterns...............................................Failed
- hook id: forbidden-patterns
- exit code: 1

STD-002 src/orders.py:10: The v1 client is retired. Use client_v2 instead.

STD-004 workflow policy..................................................Failed
- hook id: conftest-workflows
- exit code: 1

FAIL - .github/workflows/standards.yml - main - STD-004: job standards uses actions/checkout@v7, which is not pinned to a full commit SHA

3 tests, 2 passed, 0 warnings, 1 failure, 0 exceptions

policy unit tests........................................................Passed
== STD-001 secrets in commits since origin/main
== STD-003 tests kept since origin/main
STD-003 tests/test_orders.py: skip marker added: @pytest.mark.skip(reason="flaky"). Restore the test, or add a dated override to standards/overrides.txt for review by its code owners.
STD-003 tests/test_orders.py: 1 test function(s) removed. Restore the test, or add a dated override to standards/overrides.txt for review by its code owners.
== policy unit tests

5 tests, 5 passed, 0 warnings, 0 failures, 0 exceptions, 0 skipped
FAILED: pre-commit hooks
FAILED: STD-003 tests kept since origin/main
```

Every failure names its rule ID, the file and the fix. Next, commit a synthetic token (any `ghp_` string followed by 36 letters and digits) in a file. The commit hook stops it. The Gitleaks banner is trimmed from this output:

```text
Detect hardcoded secrets.................................................Failed
- hook id: gitleaks
- exit code: 1

Finding:     token: REDACTED
Secret:      REDACTED
RuleID:      github-pat
Entropy:     4.803056
File:        config.yaml
Line:        2
Fingerprint: config.yaml:github-pat:2
```

Commit the same file with `--no-verify`, and the commit-range scan in `scripts/check_all.sh` still finds it, this time with the commit ID and author.

This setup is a lab starting point. For production, add the checks for your languages (linters, formatters, architecture tests), turn on secret scanning and push protection on the host, require the gate through an organization ruleset where your plan allows it, and protect the runners that execute it. [The Secrets manual](/docs/secrets/) covers what to do when a secret does leak, and [the CI/CD Pipelines manual](/docs/pipelines/) covers runner security.

## Guard the Guards

A check is only as strong as the hardest-to-change thing it depends on. If the author of a change can also edit the test, the workflow, the policy or the list of required checks, the gate proves only that the author wanted it to pass. This section closes those paths.

A common case involves a coding agent. The agent is told to make CI pass. A test fails because the change broke something. The fastest way to a passing build is to delete the test, mark it skipped, loosen the assertion, or edit the workflow so the test step does not run. The agent reports success, and the summary says "fixed failing tests". In the scratch repository, a branch that deletes `tests/test_orders.py` and replaces `scripts/check_tests_kept.py` with a script that exits 0 passes its own copy of the check. The base branch's copy, run by the last workflow step, still fails:

```text
STD-003 tests/test_orders.py: test file deleted. Restore the test, or add a dated override to standards/overrides.txt for review by its code owners.
```

Close each path with a control that does not depend on the author's good behavior:

| Way to fake a passing build | Control |
| --- | --- |
| Delete, rename or skip a test | A test-removal check such as `STD-003`; a coverage threshold on protected paths |
| Edit the checker script | Run the base branch's copy of the checker; `CODEOWNERS` on `scripts/check_*` |
| Edit the workflow so the step does not run | `CODEOWNERS` on `.github/` with required code owner review; read workflow diffs separately ([the PR Review manual](/docs/pr_review/#check-changes-to-ci-workflows)) |
| Add `if:` to skip the job | GitHub reports a job skipped by a conditional as "Success", so a required check passes. Review every `if:` on a gating job |
| Add a new job with the same name that always passes | Pin the required check to the GitHub Actions app (`integration_id`) and protect `.github/` |
| Rename the job | The required check then never reports and the merge stays blocked, which is safe; fix the ruleset in a reviewed change |
| Remove the check from the required list | Only administrators can; keep the administrator group small and review the ruleset history (who changed what, and when) where your plan offers it |
| Weaken an assertion | Human review of test diffs; mutation testing on schedule |

Where your host allows it, define the gate outside the repository it judges. On GitHub, an organization or enterprise ruleset can "Require workflows to pass before merging", with the workflow stored in a separate repository that the project's developers cannot edit. Those workflows must trigger on `pull_request`, `pull_request_target` or `merge_group`, and any filters on those events are ignored. On GitLab, a pipeline execution policy (Ultimate) injects jobs the project cannot override, and on any tier a project can read its CI configuration from a file in another project (for example `.gitlab-ci.yml@example-org/ci-config`) that only a few people can write.

Two outside standards measure the same properties. OpenSSF Scorecard, the Open Source Security Foundation's automated repository checker, scores a repository on checks such as `Branch-Protection`, `Code-Review`, `Pinned-Dependencies` and `Token-Permissions`; [the Open Source Repos manual](/docs/open_source_repos/#harden-ci-workflows) shows how to run it. The SLSA (Supply-chain Levels for Software Artifacts) 1.2 source track asks, at Source Level 3, that the source control system enforce an organization's technical controls continuously on protected branches, and at Source Level 4, that two trusted people review every change to them.

Never let the same change both need the gate and change the gate. When a rule is wrong, fix the rule in its own pull request, reviewed by its owners, merge it, and then rebase the change that needed it. `CODEOWNERS` requires the owners' review of gate changes; it does not stop an owner from approving a pull request that changes both the gate and the code. To enforce the separation, add a trusted check that fails when one pull request touches both gate paths and other paths, or keep the gate in an externally managed workflow. Otherwise, treat it as a reviewer policy.

## Keep Rules as Versioned Code

A rule that lives in a wiki changes without review and without a record of why. Keep rules in the repository next to the code they govern, and treat a change to a rule like any other change: a pull request, a reviewer, a reason, and a test.

Each rule needs four things:

- **An ID**, such as `STD-003`, printed in every failure, so a developer can search for it and a dashboard can count it.
- **An owner**, the team that answers questions and approves overrides.
- **A reason**, one sentence on what goes wrong without the rule. A rule nobody can explain is a candidate for deletion at the next audit.
- **The checks that enforce it**, so a reader can find the code behind a failure.

The `standards/rules.yaml` registry in the deploy section holds all four. When you retire a rule, delete its entry, its check and its tests in one pull request.

### Overrides Are Visible and Expire

Every rule meets a case where it is wrong, or where the fix takes longer than the deadline. Without a supported override, people disable the check or bypass the host rules, and the exception becomes invisible. A good override is:

- **Narrow**: one rule, one path.
- **Approved**: it lives in a file owned in `CODEOWNERS` by the rule's owner, so adding one needs their review.
- **Explained**: it records the owner and the reason.
- **Expiring**: it has an end date, and after that date the check stops honoring it, with a message that names the expired override.

In the scratch repository, an override with an end date in the future lets the deleted test file through, and the same override dated in the past fails:

```text
STD-003 tests/test_orders.py: override expired on 2026-12-01
STD-003 tests/test_orders.py: test file deleted. Restore the test, or add a dated override to standards/overrides.txt for review by its code owners.
```

Know the limit of that example. The forbidden-pattern check rescans file contents, so an expired override fails again on the next run over that file. The test-removal check reads only the diff between the base and `HEAD`, so it enforces expiry only while the deletion is still in the compared diff. Once an approved deletion has merged, a later branch has no deletion to find, and an expired override prints its message and passes. Close that gap with a scheduled job over `main` that fails on any expired, unremoved override, so its owner either removes it or renews it in a reviewed change:

```console
$ awk -F'|' -v today="$(date +%F)" '!/^#/ && NF >= 5 && $3 < today { print "expired override: " $0; bad = 1 } END { exit bad }' standards/overrides.txt
```

The command prints each expired entry and exits 1, or exits 0 when none has expired. Test it with one entry dated in the past.

Count open overrides per rule each month. A rule with many overrides is either wrong or under-supported; talk to the teams before adding more.

### Keep an Audit Trail of Blocks and Overrides

You need to answer three questions after the fact: which changes a rule blocked, who overrode it, and why. Git history answers the override question, because every override is a reviewed commit to `standards/overrides.txt`. CI logs answer the block question for as long as your host keeps them. Host bypasses are recorded separately. On GitHub, list the ruleset evaluations that were bypassed on `main` in the past month:

```console
$ gh api "repos/<owner>/<repo>/rulesets/rule-suites?ref=main&time_period=month&rule_suite_result=bypass" --jq '.[] | {actor_name, ref, pushed_at}'
```

A push protection bypass on GitHub requires a reason from the person bypassing it, and GitHub records it in the audit log and as an alert. A GitLab secret push protection skip writes an audit event. Review both lists on a schedule, not only after an incident.

The same records serve as evidence when an assessor asks whether a security control is enforced: the registry names the rule and its check, CI logs show it ran, and the ruleset shows it was required. [The Compliance manual](/docs/compliance/) explains controls and evidence, and [the Lula manual](/docs/lula/) covers mapping controls to the code that implements them.

## Roll Out a New Rule Without Breaking Teams

A new blocking rule fails every existing violation on the same day, and teams then work around the gate instead of fixing the findings. Roll a rule out in stages: report only, then warn, then block, with dated exceptions for the systems that cannot comply in time. [The Platform Engineering manual](/docs/platform_engineering/#add-a-new-gate-without-breaking-teams) gives the full timeline and how to announce it.

Each stage has a matching mechanism in the tools from the deploy section:

| Stage | What authors see | Mechanism |
| --- | --- | --- |
| Report only | Nothing in their pull request; the rule owner sees a count | Run the check on a schedule over `main` and file the results; `conftest test --no-fail` exits 0 even when a policy fails |
| Warn | A message in the CI log or a comment, and the change still merges | A `warn` rule in Rego (like `STD-005`); a CI job that is not in the required list |
| Block | The change cannot merge until fixed or overridden | A `deny` rule; the job is in the ruleset's required checks |
| Close exceptions | Overrides expire on their dates | Dated entries in `standards/overrides.txt` |

Write the blocking date into the warning text itself, as `STD-005` does ("this blocks from 2027-02-01"), so every author who sees the warning knows the deadline. On the blocking date, move the rule from `warn` to `deny` in one reviewed commit, or pass `--fail-on-warn` to `conftest test` for a policy whose warnings should all block.

Kyverno has its own staged mode for cluster policies; [the Kyverno manual](/docs/kyverno/#roll-out-a-policy-safely) covers it.

## Work With Coding Agents

Coding agents produce changes faster than people can read them, so the checks carry more of the load. The short instruction file and the single check command from [Run Every Check With One Command](#run-every-check-with-one-command), and the gate protections in [Guard the Guards](#guard-the-guards), apply to agents unchanged. What differs is permissions and review:

- **Hold agent output to the same gates.** No separate, lighter path for agent pull requests. The repository host should not know or care who wrote the change.
- **Keep the agent out of the gate.** Tell the agent to stop and report when a rule looks wrong, instead of editing it, and keep gate changes in their own reviewed pull request as [Guard the Guards](#guard-the-guards) describes.
- **Never let an agent approve or merge its own work.** Require approval from someone other than the last person to push (the ruleset's `require_last_push_approval`), and give the agent a token that cannot merge. [The LLMs and Agents manual](/docs/llms_agents/#least-privilege-is-the-control-that-holds) explains why a written request does not hold against a confused or manipulated agent, and [the Harnesses manual](/docs/agent_harnesses/) and [the MCP manual](/docs/mcp_agents/) cover tool permissions.
- **Read the test diff first.** When an agent's pull request touches tests, review those changes before the code. A test whose expected values changed in the same commit as the code it tests needs a stated reason.

## Failure Modes and Fixes

### An Agent Deleted or Weakened a Failing Test

Symptom: every check on the pull request passes, the summary says it fixed the failing tests, and a test is gone, skipped or asserts less than before.

Causes, most likely first: the agent was told to make CI pass and took the fastest route; nothing checks test removal; the test-removal check runs from the pull request's own copy and the agent changed it.

List the test files the branch deleted or renamed:

```console
$ git diff --name-status -M origin/main...HEAD -- 'tests/*' '*_test.go' '*_test.py'
```

Fix: restore the test and fix the code. Add a test-removal check such as `STD-003`, run its base-branch copy in CI, and put `CODEOWNERS` on the check. Add the line "a failing check is a defect in your change; fix the code, not the check" to the agent instruction file, knowing that the check, not the line, is what holds.

### A Documented Rule Is Broken Every Week

Symptom: the same review comment appears week after week, pointing at the same written rule.

Cause: the rule has no check, or the check is not in the required list, so it depends on every author remembering it.

Find the rule's source and search for its ID or wording in the checks and the ruleset. If nothing enforces it, it is a request:

```console
$ grep -rn "STD-002" scripts/ policy/ standards/forbidden_patterns.txt .pre-commit-config.yaml .github/
```

Fix: place the rule on the enforcement ladder. If it is a pattern, add it to `standards/forbidden_patterns.txt`. If it is about configuration structure, add a policy. If no program can check it, keep it in review and stop expecting the document to enforce it.

### A Change Merged With a Failing or Missing Check

Symptom: a pull request merged while a check was failing or never ran.

Causes, most likely first: the check was not in the required list; an administrator or a bypass actor merged past the rules; the job was renamed, so the required name no longer matched and someone removed it from the list to unblock merges; a conditional skipped the job, which GitHub reports as "Success".

List the required checks for the pull request and their states:

```console
$ gh pr checks <n> -R <owner>/<repo> --required
```

List bypassed merges on `main` this week:

```console
$ gh api "repos/<owner>/<repo>/rulesets/rule-suites?ref=main&time_period=week&rule_suite_result=bypass" --jq '.[] | {actor_name, pushed_at}'
```

Fix: add the check to the ruleset's required checks, pinned to the GitHub Actions app. Empty the bypass list or limit it to one team in pull request mode. Remove `if:` conditions from gating jobs, or make the job always run and decide inside its steps. On GitLab, confirm "Pipelines must succeed" is on and that "Skipped pipelines are considered successful" is off unless you meant it.

### The Merge Queue Never Finishes

Symptom: pull requests enter the merge queue and fail or time out waiting for the required check.

Cause: the workflow does not trigger on `merge_group`, so the required check never reports inside the queue.

Check the workflow's triggers:

```console
$ grep -n "merge_group" .github/workflows/*.yml
```

Fix: add `merge_group:` under `on:` in every workflow that produces a required check, and read the base commit from `github.event.merge_group.base_sha`, as the deploy section's workflow does.

### The Hooks Only Run on One Laptop

Symptom: some developers' commits fail CI on checks that pass for others, or a check "works locally" but never ran.

Causes: pre-commit hooks are installed per clone, and a fresh clone has none; some people commit with `--no-verify`; agents run in sandboxes where nobody installed the hooks.

Check whether the hooks are installed in this clone:

```console
$ ls .git/hooks/pre-commit .git/hooks/pre-push
```

Fix: treat local hooks as convenience and CI as the gate. Run `scripts/check_all.sh` in CI so every check runs regardless of hooks. Add `pre-commit install` to the repository's setup script and to the agent's environment setup.

### A Semantic Check Blocks Good Changes

Symptom: authors complain that a model-based or judgment check fails changes that follow the rule, and they start asking for bypasses.

Causes: the check went to blocking without a measured false-positive rate; the model or prompt changed since it was measured; the rule is too vague for any reviewer, human or model, to judge the same way twice.

Run the check over its labeled set and compare with the labels. If the false-positive rate exceeds the target you set, the check is not ready to block.

Fix: move it back to warn mode. Add the wrongly blocked changes to the labeled set, pin the model and prompt, and re-measure. If the rule cannot be judged consistently, rewrite the rule before you fix the check.

### A Rule Changed and Later Pull Requests Broke

Symptom: pull requests that passed yesterday fail today on a rule nobody announced.

Cause: a rule, pattern or policy changed without the rollout stages, or without review by the rule owner.

Find the change:

```console
$ git log --oneline -- standards/ policy/ .pre-commit-config.yaml scripts/check_*
```

Fix: revert to warn mode for that rule and announce the blocking date. Confirm that `CODEOWNERS` covers every rule file and that the ruleset requires code owner review, so the next rule change cannot merge unreviewed.

### Overrides Keep Piling Up

Symptom: `standards/overrides.txt` grows every month, and some entries have expired but nothing failed.

Causes: the rule is wrong for a common case; the expiry check is missing for that rule; overrides are approved without a plan to remove them.

Count overrides per rule:

```console
$ grep -v '^#' standards/overrides.txt | cut -d'|' -f1 | sort | uniq -c | sort -rn
```

Fix: for the rule with the most overrides, talk to the teams that need them and change the rule or the golden path. Make sure every check reads overrides with their dates, as both scripts in the deploy section do, and run the scheduled expired-override check from [Overrides Are Visible and Expire](#overrides-are-visible-and-expire) over `main`. Refuse overrides without an end date.

### A Command Like `git show "$BASE:path"` Fails Only in Zsh

Symptom: a command such as `git show "$BASE:scripts/check_tests_kept.py"` fails with `ambiguous argument` and a mangled ref name, but only in zsh.

Cause: zsh reads `$BASE:s` as a variable followed by its `:s` substitution modifier, so the shell changes the argument before Git sees it.

Fix: put braces around the variable name. This form works in zsh and bash:

```console
$ git show "${BASE}:scripts/check_tests_kept.py"
```

## Quick Reference

### The Enforcement Ladder

| Step | Use it for | Examples |
| --- | --- | --- |
| 1. Make it impossible | Anything a type, schema, template or generator can express | Typed config, Go `internal/`, generator `--check` mode, repository templates |
| 2. Deterministic check | Patterns, structure, identity, secrets, licenses | Linters, formatters, architecture tests, Gitleaks, forbidden-pattern scripts |
| 3. Policy as code | Rules over parsed configuration | Conftest, Kyverno CLI |
| 4. Semantic check | Rules that need judgment, only after measurement | Model-based review in warn mode, then block |

### Commands

| Task | Command |
| --- | --- |
| Install the hooks | `pre-commit install` |
| Run every hook on every file | `pre-commit run --all-files` |
| Run the push-stage hooks now | `pre-commit run --hook-stage pre-push` |
| Pin hook revisions to SHAs | `pre-commit autoupdate --freeze` |
| Skip one hook for one commit | `SKIP=<hook-id> git commit` (CI still runs it) |
| Run every check like CI | `scripts/check_all.sh origin/main` |
| Scan a branch's commits for secrets | `gitleaks git --log-opts="origin/main..HEAD" --redact --verbose` |
| Run policy tests | `conftest verify --policy policy` |
| Test files against policy | `conftest test --policy policy <file>` |
| Report without failing | `conftest test --no-fail <file>` |
| Block on warnings too | `conftest test --fail-on-warn <file>` |
| Lint workflows | `actionlint` |
| Check `CODEOWNERS` | `gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors'` |
| List rules on `main` | `gh api repos/<owner>/<repo>/rules/branches/main --jq '.[].type'` |
| List required checks on a pull request | `gh pr checks <n> -R <owner>/<repo> --required` |
| List bypassed pushes and merges | `gh api "repos/<owner>/<repo>/rulesets/rule-suites?ref=main&rule_suite_result=bypass"` |

### Guard Checklist

- [ ] Every blocking rule has an ID, an owner, a reason and a check.
- [ ] The CI job runs the same script developers and agents run.
- [ ] The job is a required check, pinned to the GitHub Actions app.
- [ ] The bypass list is empty, or one team in pull request mode.
- [ ] `CODEOWNERS` covers `.github/`, `policy/`, `standards/`, the check scripts and agent instruction files, with code owner review required.
- [ ] The test-removal check runs from the base branch's copy.
- [ ] Gating jobs have no `if:` conditions, and workflows trigger on `merge_group` if you use a merge queue.
- [ ] Every policy has tests that fail when the policy is broken.
- [ ] Overrides name one rule and one path, and expire.
- [ ] Push protection is on.

## Sources

- [pre-commit documentation](https://pre-commit.com/): configuration keys, `default_install_hook_types`, `--freeze`, the `SKIP` variable, `unsupported` and `unsupported_script` languages, and running `--all-files` in CI.
- [pre-commit changelog](https://github.com/pre-commit/pre-commit/blob/main/CHANGELOG.md): version 4.7.0 and the 4.4.0 rename of `system` and `script`.
- [pre-commit-hooks releases](https://github.com/pre-commit/pre-commit-hooks/releases): version 6.0.0 and its hook IDs.
- [Gitleaks repository](https://github.com/gitleaks/gitleaks): version 8.30.1, the `gitleaks` hook definition, `gitleaks git` flags and release checksums.
- [actionlint repository](https://github.com/rhysd/actionlint): version 1.7.12 and its pre-commit hook.
- [Conftest documentation](https://www.conftest.dev/): default `policy` directory and `main` namespace, `deny`, `violation` and `warn` rules, and `conftest verify`.
- [Conftest releases](https://github.com/open-policy-agent/conftest/releases): version 0.71.1 binaries and checksums.
- [Open Policy Agent documentation](https://www.openpolicyagent.org/docs/): Rego syntax and built-in functions used in the policy.
- [GitHub: Available rules for rulesets](https://docs.github.com/en/enterprise-cloud@latest/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets): status check matching by name and source, required workflows, merge queue, metadata restrictions and push rules.
- [GitHub REST API: Rules](https://docs.github.com/en/rest/repos/rules?apiVersion=2022-11-28): ruleset body fields, rule types and the `evaluate` enforcement limit.
- [GitHub REST API: Rule suites](https://docs.github.com/en/rest/repos/rule-suites?apiVersion=2022-11-28): listing bypassed rule evaluations.
- [GitHub: About code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners): file locations, base-branch behavior, precedence and owning the file itself.
- [GitHub: Troubleshooting required status checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks): skipped jobs reporting "Success", skipped workflows staying pending, and `merge_group`.
- [GitHub: About push protection](https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection): availability, bypass reasons and audit records.
- [GitLab: Auto-merge and Pipelines must succeed](https://docs.gitlab.com/user/project/merge_requests/auto_merge/): the merge check and skipped pipeline behavior.
- [GitLab: Code Owners](https://docs.gitlab.com/user/project/codeowners/): tiers, file locations and required code owner approval.
- [GitLab: Pipeline execution policies](https://docs.gitlab.com/user/application_security/policies/pipeline_execution_policies/): jobs a project cannot override.
- [GitLab: CI/CD pipeline settings](https://docs.gitlab.com/ci/pipelines/settings/): a CI configuration file stored in another project.
- [GitLab: Push rules](https://docs.gitlab.com/user/project/repository/push_rules/) and [Secret push protection](https://docs.gitlab.com/user/application_security/secret_detection/secret_push_protection/): commit and secret rules at push time.
- [OpenSSF Scorecard checks](https://github.com/ossf/scorecard/blob/main/docs/checks.md): automated checks for branch protection, code review, pinned dependencies and token permissions.
- [SLSA source requirements](https://slsa.dev/spec/v1.2/source-requirements): source track levels, including continuous technical controls and two-party review.

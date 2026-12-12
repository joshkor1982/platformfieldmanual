---
title: "Managing an Open Source Repository Field Manual"
description: "Run a public repository strangers can build, trust and contribute to: licenses, DCO, signed releases, SECURITY.md, repository rules, CI hardening and governance."
sidebar:
  label: "Open Source Repos"
  order: 104
---

Download the [Open Source Repos PDF](/field-manuals/open_source_repos.pdf) for offline use, the [EPUB](/field-manuals/epub/open_source_repos.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#managing-an-open-source-repository-field-manual).

## About This Manual

This manual covers the practice of running a public repository: the license you pick, the proof that a contribution and a release are what they claim to be, how you take a vulnerability report without leaking it, the rules that guard `main`, and the governance that lets a project outlive its founders. It is for a maintainer opening a repository to the public for the first time, or taking over one that grew without rules. You need working Git (see [the Git manual](/docs/git/)) and a GitHub account with admin rights on the repository. Reviewing an individual pull request is a separate skill, covered in [the PR Review manual](/docs/pr_review/).

The ideas are ecosystem-neutral; the commands target Git, the GitHub CLI (`gh`), cosign and OpenSSF Scorecard. They were checked against **Git 2.56**, **GitHub CLI 2.106.1** (released 4 December 2026), **cosign v3.1.6** (25 November 2026) and **Scorecard v5.7.0** (19 November 2026), and the GitHub features against GitHub's documentation, on 2026-12-09. Placeholders sit in angle brackets: `<owner>/<repo>` is a GitHub repository, `<tag>` is a release tag, `<org>` is a GitHub organization.

## What It Is: A Repository Strangers Can Use

A public repository is more than code anyone can read. It is the source and its full history, an issue tracker, a stream of pull requests from people you have never met, and the releases other people install. Running one well means a stranger can do three things without talking to you.

| A stranger can... | Which means |
| --- | --- |
| Build it | The README and `CONTRIBUTING` file are enough to clone, build and test |
| Trust it | The license is clear, releases are signed, and the supply chain is pinned and checkable |
| Contribute to it | The contribution path, the review gate and the security-report path are written down and open to a first-time contributor |

If any of the three still needs a private conversation with the current team, the repository is not done. A public dump with no license, no build instructions and no way to report a bug is worse than keeping it private: it looks usable, wastes everyone who tries, and still exposes whatever was in it.

One test settles most licensing and contribution questions: **inbound equals outbound**. The terms contributions arrive under match the terms your code ships under. If you ship under Apache-2.0, contributions arrive under Apache-2.0. Keeping those the same lets the project take outside work without a lawyer reading every patch.

## Licensing

A license is the legal permission that turns readable code into reusable code; without one, copyright law reserves every right to the author and nobody may legally reuse the code. Pick one license, apply it to every file, record the license of everything you ship, and never relicense code you did not write.

### Permissive Versus Copyleft

Licenses fall into two families. A permissive license lets downstream users do almost anything, including ship your code inside closed software. A copyleft license requires anyone who distributes a changed version to release those changes under the same license.

| | Permissive (Apache-2.0, MIT, BSD) | Copyleft (GPL, AGPL) |
| --- | --- | --- |
| Downstream may ship it inside closed software | Yes | No; the derivative must stay open |
| Downstream must publish their changes | No | Yes, when they distribute (or, under AGPL, serve over a network) |
| Best when you want | Wide adoption, vendor-neutral reuse | A commons that keeps growing |

**MIT**, in plain words: do almost anything with this code, including put it in a closed product, as long as you keep the copyright and permission notice. It does not mention patents.

**Apache-2.0**, in plain words: the same freedom as MIT, plus two things MIT leaves out. The first is an explicit patent grant: each contributor licenses to users any of their patents that their contribution needs, and anyone who sues claiming the work infringes a patent loses the patent license the work gave them. The second is a `NOTICE` mechanism: a defined file for copyright lines and attributions that must survive redistribution. The cost is small (keep a `LICENSE` and a `NOTICE` file, mark files you changed), and the legal clarity is why Apache-2.0 is a common default for projects that want wide adoption.

**AGPL**, in plain words: the GPL rule extended to network use. Under the plain GPL, running a modified version as a service for others is not distribution, so the obligation to share changes never triggers. AGPL closes that gap: if you modify the program and let users interact with it over a network, you must offer those users the corresponding source. It is the strongest copyleft in common use, and some commercial and government adopters avoid it for that reason. Choose it when keeping every network deployment's changes public matters more than maximizing adoption.

:::tip
Mixing a copyleft dependency into a permissive project is the most common licensing accident. The Free Software Foundation's GPL FAQ treats programs that link together as one combined work, while separate programs that talk at arm's length (pipes, sockets, command-line arguments) usually stay separate works. Decide where your boundary is deliberately, write it down, and get legal advice when a product depends on the answer.
:::

### SPDX Headers and the NOTICE File

SPDX (Software Package Data Exchange) is a standard list of license identifiers such as `Apache-2.0` and `MIT`. Put a one-line SPDX identifier at the top of every source file. It is machine-readable, survives copy and paste, and makes a loose file's license clear even outside its repository.

```text
// SPDX-License-Identifier: Apache-2.0
```

The repository's `LICENSE` file holds the full text; the per-file header points at it. You need both, and keep the `LICENSE` text unmodified so tools (including GitHub's license detection) recognize it. Keep a generated list of every dependency's license (a tool that reads your lockfile, such as `cargo-about` for Rust, does this for you) and a `NOTICE` file carrying your own copyright plus any attribution a dependency's license requires you to reproduce. Vendored code (a third-party file copied into your tree) keeps its original license and notice, unmodified.

## DCO Versus CLA

Before the first outside pull request arrives, decide how a contributor confirms they have the right to give you their code under your license. There are two common answers.

| | DCO | CLA |
| --- | --- | --- |
| What it is | A one-line certification added to each commit | A separate signed legal contract |
| Friction | A flag on the commit | A contributor cannot send a one-line fix until paperwork clears |
| Tracking | Nothing to track; the line travels with the commit | A bot or a database tracks who has signed |
| Fits | A project where inbound equals outbound | A project that needs to reassign or broadly relicense contributions |

The DCO (Developer Certificate of Origin, version 1.1) is a short text in which the contributor certifies they wrote the change, or otherwise have the right to submit it under the project's license. A contributor agrees to it by signing off each commit.

Add a sign-off to a commit:

```console
$ git commit -s -m "fix: handle empty input in the parser"
```

That writes a trailer at the bottom of the commit message:

```text
Signed-off-by: Jane Developer <jane@example.org>
```

Enforce it with a DCO check (for example, the DCO GitHub App) set as a required status check, and turn on the repository setting **Require contributors to sign off on web-based commits** so edits made in the browser carry the trailer too. For a permissive project, prefer the DCO: it is lighter, and a CLA buys little once inbound already equals outbound. Never invent a custom agreement in between; it combines the friction of a CLA with the ambiguity of neither.

### Signed Commits Are a Different Proof

A sign-off is a line anyone can type. A signed commit carries a cryptographic signature that GitHub checks against a key registered to the author's account, and marks as **Verified** when it matches. Require both: the sign-off records consent to the license, the signature records identity. [The Git manual](/docs/git/) owns signing setup with SSH and GPG keys.

Sign and sign off a commit in one step:

```console
$ git commit -S -s -m "fix: handle empty input in the parser"
```

Check that the commit's signature verifies locally:

```console
$ git log -1 --show-signature
```

Then require the **Require signed commits** rule on `main` (see [Repository Rules and CODEOWNERS](#repository-rules-and-codeowners)), so an unsigned or forged author line cannot land. Keep the record honest: when you take over someone else's patch, keep them as the author, and add a `Co-authored-by:` trailer only for people who wrote part of the change.

## Semantic Versioning and Releases

With contributions flowing in under clear terms, the next promise you make is to the people who install your releases. A version number is a promise about compatibility, not a count of commits. Semantic versioning (semver) states the promise as `MAJOR.MINOR.PATCH`.

| Bump | When | Promise to users |
| --- | --- | --- |
| `MAJOR` | A breaking change to the public interface | Upgrading may require their own code to change |
| `MINOR` | A backward-compatible addition | Upgrading is safe; new capability is available |
| `PATCH` | A backward-compatible fix | Upgrading is safe and fixes something |

Keep that promise honestly. A patch release that silently changes a default breaks the contract the version number made, and the next person who reads only the version number pays for it.

### Conventional Commits Drive the Changelog

A conventional commit puts a machine-readable type on the subject line. The specification defines `feat:` for a new capability and `fix:` for a bug fix, plus a `BREAKING CHANGE:` footer or a `!` after the type for anything that forces a major bump. Other types, such as `docs:` and `chore:`, are common conventions that tools also recognize.

```text
feat(parser)!: require explicit encoding on input

BREAKING CHANGE: callers that relied on the guessed encoding must
now pass --encoding explicitly.
```

A tool such as release-please reads that history and opens a pull request with the generated changelog and version bump already written, so a maintainer reviews and merges a release instead of hand-writing one. Decide your support window and write it down: for example, the current minor release and the one before it, with security fixes backported to both.

### Writing the Release

A release starts from a tag, a named pointer to one commit. A signed tag adds proof of who made it; an unsigned `-a` tag carries a message but no proof.

Create an annotated, signed tag:

```console
$ git tag -s v1.4.0 -m "v1.4.0"
```

Push the tag:

```console
$ git push origin v1.4.0
```

Verify a tag's signature before you build from it:

```console
$ git tag -v v1.4.0
```

Create the GitHub release from that tag, and refuse to create a new tag by accident:

```console
$ gh release create v1.4.0 --verify-tag --generate-notes
```

`--generate-notes` builds the notes from pull requests merged since the last release; pass `--notes-file <path>` instead when you maintain the changelog yourself. Never release from an unpushed branch or from a laptop with no record of how the artifact was built, and never replace a published release's artifacts; cut a new patch release instead.

GitHub can enforce that last rule. With **release immutability** turned on (repository or organization settings, generally available since October 2025), a published release's assets are locked, its tag cannot be moved or deleted, and GitHub signs a release attestation. Only the title and notes stay editable, so create the release as a draft, attach every asset, then publish. A user checks the attestation with:

```console
$ gh release verify v1.4.0 -R <owner>/<repo>
```

### Deprecation, Written Down

Say, before you remove anything, how much notice you give, how you announce it, and what users must do. A breaking change needs a written proposal, a deprecation window of at least one minor version with the old and new paths both working, and a migration note in the changelog. Nobody should discover a removal by having their build fail.

## Signed Releases and Provenance

A tag proves who cut the release; the user still needs proof about the files they download. They need two guarantees: **integrity**, that the artifact was not altered, and **authenticity**, that it came from you. A checksum alone proves neither, because an attacker who replaces the file replaces the checksum too; a signature over the checksums ties them to you. [The cosign manual](/docs/cosign/) covers signing container images and keys in depth.

### Sign a Manifest, Not Each File

List every release artifact and its hash in one manifest:

```console
$ sha256sum dist/* > SHA256SUMS
```

Sign the manifest keyless through Sigstore. Keyless signing exchanges an OIDC (OpenID Connect) identity token, typically your CI provider's, for a short-lived certificate, and records the signature in a public transparency log, so there is no long-lived private key to leak or rotate:

```console
$ cosign sign-blob --yes --bundle SHA256SUMS.sigstore.json SHA256SUMS
```

A user verifies against the signer's identity rather than a key you protect:

```console
$ cosign verify-blob --bundle SHA256SUMS.sigstore.json \
    --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/<tag>" \
    --certificate-oidc-issuer "https://token.actions.githubusercontent.com" \
    SHA256SUMS
```

Publish the exact verification command in your release notes, with the real identity and issuer filled in, and test it on a clean machine before you ship it. A verification path nobody can run is decoration.

### SBOMs and SLSA Levels

An SBOM (software bill of materials) is a machine-readable list of everything an artifact contains, so a user hit by a dependency vulnerability can ask "am I affected?" without unpacking your image. Publish one with each release where practical; [the Trivy manual](/docs/trivy/) shows how to generate one.

SLSA (Supply-chain Levels for Software Artifacts) grades how far a user can trust your build's provenance, the signed record of how an artifact was built. Version 1.2 of the specification has a Build track and a Source track; the Build track levels are the ones most projects start with.

| Build level | What it means |
| --- | --- |
| L0 | No guarantees; a build on a laptop with no record |
| L1: provenance exists | The build platform generates provenance; it prevents mistakes but is easy to forge |
| L2: hosted build platform | A hosted platform generates and signs the provenance, so forging it takes a deliberate attack |
| L3: hardened builds | The platform isolates runs from each other and keeps the signing secrets away from user-defined build steps |

You do not need L3 to start. On GitHub, the `actions/attest-build-provenance` action signs provenance for an artifact your workflow builds, and a user checks it with:

```console
$ gh attestation verify <file> --repo <owner>/<repo>
```

### Pin by Digest, Never by a Moving Tag

`:latest` and other floating tags mean the next build pulls different code, and nobody can say afterward what shipped. Pin every base image and dependency by its digest, the content hash that names one exact build. Resolve a tag to its digest:

```console
$ crane digest <registry>/<image>:<tag>
```

Then reference `<registry>/<image>@sha256:<digest>`, not the tag, anywhere it matters.

## SECURITY.md and Coordinated Disclosure

Releases you sign will one day contain a vulnerability, and how you receive the report decides how much harm it does. Coordinated disclosure means the reporter tells you privately, you fix it out of public view, and you both publish on an agreed date. Doing security in the open does not mean doing it in the issue tracker: the moment you write "this lets an attacker bypass the access check" in a public thread, every reader has a working attack against every unpatched deployment.

### A Skeleton That Works

GitHub shows a `SECURITY.md` file from the repository root, `.github/` or `docs/` on the repository's Security tab.

```markdown
# Security policy

## Reporting a vulnerability

Do not open a public issue. Use private vulnerability reporting on this
repository (Security tab, then Report a vulnerability), or email
security@example.org.

Include: a description and its impact; reproduction steps or a proof of
concept; affected versions or commits; and whether you have shared it
elsewhere.

## What to expect

| Step                                 | Target                         |
|--------------------------------------|--------------------------------|
| Acknowledgement                      | 3 working days                 |
| Triage and severity                  | 7 working days                 |
| Fix for a confirmed high or critical | 30 days, on a coordinated date |
| Public advisory                      | When the fix ships             |

## Scope

In scope: the code in this repository and the artifacts built from it.
Out of scope: upstream projects this software assembles (report those to
their own maintainers) and any deployment you do not own.

## Supported versions

State which releases still receive fixes.
```

The targets are examples; publish ones your maintainers can keep. Turn on private vulnerability reporting for the repository (Settings, then Security) so a first-time reporter has a button to click instead of hunting for an address, and the report never lands as a public issue.

### The Coordinated Path

1. The reporter sends the issue privately, and it arrives as a draft security advisory.
2. You confirm it, agree a disclosure date, and fix it in the advisory's temporary private fork, out of public view. A project with downstream operators may build fixed artifacts early and give trusted operators advance notice under embargo, so real deployments patch before the world knows.
3. On the agreed date, you merge the fix, publish the advisory and credit the reporter.

A GitHub security advisory can request a CVE (Common Vulnerabilities and Exposures) identifier when the issue warrants a tracked public ID. Keep the fix commit's message neutral and let the published advisory explain it, so the history does not announce the vulnerability before the advisory does.

Be explicit in `SECURITY.md` about scope: a bug in your own code is yours; a bug in a dependency you assemble belongs to that dependency's maintainers. Saying so saves a reporter from chasing the wrong team and saves you from owning the entire transitive dependency tree.

## Community Health Files

`SECURITY.md` is one of a standard set of files that let an outsider build, contribute and report without asking you. GitHub calls these community health files and links several of them from the repository's pages.

| File | What it must let a stranger do |
| --- | --- |
| `README` | Understand what the project is and how to build and test it |
| `CONTRIBUTING.md` | Follow the whole contribution process: build, test, checks, DCO, how a change merges |
| `CODE_OF_CONDUCT.md` | Know the behavior expected, and how to report a violation |
| `SECURITY.md` | Report a vulnerability privately |
| `SUPPORT.md` | Find where to ask a question instead of filing a bug |
| `GOVERNANCE.md` | See who decides, and how someone becomes a decider |
| `CHANGELOG` | Read what changed between releases, in human terms |
| `LICENSE` / `NOTICE` | Know the terms and the attributions that travel with the code |
| Issue and pull request templates | File a report or a change in the shape you need |
| `CODEOWNERS` | See who reviews which paths |

GitHub reads `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md` and `SUPPORT.md` from `.github/`, the root or `docs/`, in that order of precedence. An organization can set defaults for these files (and for issue templates) in a public repository named `.github`; any repository without its own copy uses the default. A license cannot be a default, because it must ship inside every clone and download.

The test for the README and `CONTRIBUTING.md`: a newcomer builds and tests from those two files alone, with no private knowledge. If they cannot, the gap is a bug in your documentation.

## Review and Merge Discipline

Contributions now arrive through pull requests, and every one is untrusted input. The trust boundary is not the person's intent; it is whether someone you trust has read the code. This section sets up the repository's gate; [the PR Review manual](/docs/pr_review/) covers how to review one pull request against it.

### Repository Rules and CODEOWNERS

A `CODEOWNERS` file maps paths to the people or teams who must review them. GitHub reads it from `.github/`, the root or `docs/`, and when several patterns match a file, the last matching line wins, so put the broad default first.

```text
*          @example-org/maintainers
/crypto/   @example-org/security-reviewers
```

Rulesets are GitHub's current way to guard a branch; classic branch protection rules still work and both can apply at once. A minimal gate that holds uses these ruleset rules:

| Rule | Setting |
| --- | --- |
| Require a pull request before merging | At least one approval; **Require review from Code Owners**; **Require approval of the most recent reviewable push**, so a late commit cannot slip in unreviewed |
| Require status checks to pass | Your CI and the DCO check, with **Require branches to be up to date before merging** |
| Require signed commits | Every commit on the branch carries a verified signature |
| Block force pushes | Published history cannot be rewritten |
| Allowed merge methods | Squash only, if you want one commit per pull request on `main` |

Leave the bypass list empty, or the rules are optional by construction.

List the ruleset rules that apply to `main` (this endpoint returns active ruleset rules only, not classic branch protection):

```console
$ gh api repos/<owner>/<repo>/rules/branches/main --jq '.[] | {type, parameters}'
```

Read the classic branch protection settings, which need admin access:

```console
$ gh api repos/<owner>/<repo>/branches/main/protection
```

Check the `CODEOWNERS` file for syntax errors and unknown owners:

```console
$ gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors'
```

### Running CI Against a Fork Safely

A fork's pull request runs your workflows, so decide what that code can reach. By default on a public repository, every first-time contributor's workflow runs wait for a maintainer to approve them; the stricter settings are **Require approval for all external contributors** and the looser **Require approval for first-time contributors who are new to GitHub**. Workflows triggered by `pull_request` from a fork get no secrets and a read-only token. Approve a run only after you read the change: a contributor can build trust with harmless changes and then send a harmful one.

The dangerous trigger is `pull_request_target`, which runs with the base repository's token and secrets. Three GitHub changes now narrow it:

1. Since 8 December 2025, a `pull_request_target` run always takes its workflow file and checkout commit from the default branch.
2. Since July 2026, `actions/checkout` (v7, and the v5 and v6 releases of 20 July 2026) refuses to check out a fork's pull request code in `pull_request_target` and `workflow_run` workflows unless the step sets `allow-unsafe-pr-checkout`.
3. Since 2 December 2026, GitHub blocks `pull_request_target` in public repositories by default unless an Actions event policy allows it (Settings, then Actions, then Policies, at repository or organization level). A blocked run fails with an error annotation and no job runs.

Treat `allow-unsafe-pr-checkout` and any policy exception as security decisions that need a written reason. The same rules that stop a malicious first-timer must still let an honest first-timer file a report and a pull request; if your rules block a new contributor from reporting a vulnerability, that is a bug in your process.

### Issue and Pull Request Hygiene

* Every pull request links the issue it closes with a closing keyword (`Closes #123`, `Fixes #123`), so the tracker records what fixed what.
* A closing reference does not copy assignees from the issue to the pull request; assign people explicitly on both.
* Labels come from a small, documented set: an area, a priority and a kind (bug, feature, docs, chore). Three short families beat a sprawling set nobody remembers.
* An issue closes only two ways: the merging pull request closes it by reference, or a maintainer closes it with a comment saying why.
* A stale pull request gets closed, not ignored. Ask once, wait a stated period, then close with a short note thanking the author and explaining how to reopen it. [The PR Review manual](/docs/pr_review/) shows how to triage a backlog.
* Label starter work `good first issue`; GitHub surfaces those issues to new contributors.

## CI Gates Worth Having

Your CI is part of your supply chain, because a workflow runs with a token and often with secrets. [The Pipelines manual](/docs/pipelines/) covers CI design in general; four rules close most of the holes specific to a public repository, and OpenSSF Scorecard, the Open Source Security Foundation's automated repository checker, tests all four through its `Pinned-Dependencies`, `Token-Permissions` and `Dangerous-Workflow` checks.

| Rule | What it requires |
| --- | --- |
| Pin every action by commit SHA | Reference external actions by the full 40-character SHA, with the version in a trailing comment. A tag can be moved to different code after you reviewed it; a commit SHA cannot |
| Read-only by default | Declare `permissions: contents: read` at the top of every workflow, so a job that needs no write scope does not get the default token's full scope |
| Write scopes on one job | Give a write scope (`contents`, `packages`, `id-token`, `attestations`) to the one job that needs it, never to the whole workflow |
| Trust the base, not the pull request | Under `pull_request_target`, never check out a `ref` taken from the pull request event, and never build or run the pull request's code |

Run a code scanner (CodeQL or an equivalent) on every pull request and every push to `main`, so every merged commit carries a result. Run every path-filtered workflow on `main` on a weekly schedule and file an issue for each one that fails: a path-filtered workflow runs only when a change touches its paths, so an upstream break can sit unnoticed until an unrelated change triggers it.

Run Scorecard against your own checkout before you push a workflow change:

```console
$ scorecard --local=. --checks=Pinned-Dependencies,Token-Permissions,Dangerous-Workflow --show-details
```

Run it against the published repository for the checks that read GitHub's own records, such as `Branch-Protection` and `Code-Review`:

```console
$ GITHUB_AUTH_TOKEN=$(gh auth token) scorecard --repo=github.com/<owner>/<repo> --show-details
```

After a release that should carry signature files, confirm the assets are there:

```console
$ gh release view <tag> -R <owner>/<repo> --json assets --jq '.assets[].name'
```

## Governance Basics

Rules and gates control what merges; governance controls who writes the rules. Write down who decides, how, and how someone becomes a decider. That document tells an outside contributor their work can matter, and it is the cheapest thing in this manual to get right on day one.

### Avoid Single-Vendor Control

If every maintainer works for one organization, and the trademark, the infrastructure and the final say all sit in one place, the project is open in license only. A maintainer set drawn from more than one organization lets the project survive any one employer's change of plans, which is why foundations require it before they call a project mature.

### A Maturity Ladder, in Plain Words

The CNCF (Cloud Native Computing Foundation) runs projects through sandbox, incubating and graduated stages. It is the most widely used public version of this idea, and your project does not need to join a foundation to use its criteria as a checklist. A selection of what the incubation and graduation applications ask for:

| Stage | What it adds |
| --- | --- |
| Sandbox | An acceptable open source license (Apache-2.0 for CNCF code) and a `MAINTAINERS` file listing each maintainer's name, ID and employer |
| Incubating | Discoverable governance documents; a maintainers list with affiliations; a documented maintainer lifecycle (onboarding, offboarding, emeritus); a documented release process; a public roadmap; at least three independent adopters; a security self-assessment; the OpenSSF Best Practices passing badge |
| Graduated | Everything above, kept current; maintainers from at least two organizations; a third-party security review with findings tracked to resolution; a release process written in `RELEASES.md` or equivalent |

The OpenSSF Best Practices badge is a free self-certification at bestpractices.dev: you answer a list of criteria (license, vulnerability reporting, tests, signed releases and more) and earn a passing, silver or gold badge. Scorecard's `CII-Best-Practices` check reads it.

Offboarding is the harder half in practice. Adding a maintainer is easy; removing access cleanly when someone leaves is the part that gets skipped under time pressure, and it is the part the ladder makes you write down.

### The Contributor Ladder

A written path from first contact to maintainer tells people a say is reachable.

| Role | What it means |
| --- | --- |
| Participant | Asks questions, files issues, joins discussions |
| Contributor | Sends changes: code, docs, tests, triage; no special rights |
| Member | Contributes regularly, sponsored by existing members, ideally from more than one employer |
| Reviewer | Owns review for one area of the project |
| Maintainer | Approves changes anywhere, sets direction, mentors others |

Write down how someone leaves a role too: what counts as inactive, how a person steps down, and an emeritus list so a former maintainer stays on the record.

### Deciding Without a Meeting

Decide in the open. Under lazy consensus, a proposal posted publicly with a stated deadline is accepted if nobody objects by then; it keeps work moving without a vote on every small change. Reserve a vote for when discussion has failed to converge, because a vote ends the search for a better option. Never decide project direction, scope or policy in a private channel; if a decision happens in a call or a chat, post it to the public record before it takes effect and give people who missed it a chance to object. Keep private only what must be private: security reports under embargo, code of conduct cases, and discussion of a maintainer candidate.

### Saying No Well

Some contributions will not fit, and letting them sit open is worse than declining them. When you decline, thank the person, say why it does not fit with a link to the scope or roadmap it misses, suggest a path if one exists (a plugin, a smaller change you would take), then close it. Every feature you accept is one you maintain for years.

## When It Breaks

Public repositories fail in a few repeatable ways: the backlog rots, a vulnerability report goes public, a license turns out to be wrong, or a secret ships in history. Each entry gives the symptom, the likely causes and the fix.

### Issues and Pull Requests Pile Up Unanswered

Symptom: reporters ask "any update?" on months-old issues, and pull requests sit with no review. Likely causes, most common first: nobody owns triage; there is no stated response time, so nobody knows what "late" is; or a stale bot closes items without a human reading them, which teaches contributors to stop reporting.

List unassigned issues, oldest first:

```console
$ gh issue list -R <owner>/<repo> --search "no:assignee sort:created-asc" --limit 50
```

List open pull requests that nobody has reviewed:

```console
$ gh pr list -R <owner>/<repo> --search "review:none sort:created-asc" --limit 50
```

Fix: name a weekly triage owner on a rota, state a first-response target in `CONTRIBUTING.md`, and close what you will not do with a reason. If you run a stale bot, have it label and ask before it closes, and exempt anything labeled as a confirmed bug or security issue. Sort the pull request backlog with [the PR Review manual's triage steps](/docs/pr_review/#triage-a-backlog).

### A Vulnerability Report Arrives as a Public Issue

Symptom: someone opens a public issue that describes an exploitable flaw. Likely causes: private vulnerability reporting is off, `SECURITY.md` is missing or hard to find, or the issue template offers no security route.

Check whether private vulnerability reporting is on:

```console
$ gh api repos/<owner>/<repo>/private-vulnerability-reporting
```

Fix: copy the details into a draft security advisory, then have an admin delete the public issue (a closed issue stays readable) and thank the reporter privately. Assume the details are already known and shorten your fix timeline. Then turn on private vulnerability reporting, link `SECURITY.md` from the README, and add a contact link that points to `SECURITY.md` in the issue template chooser (`.github/ISSUE_TEMPLATE/config.yml`).

### A Security Fix Leaks Before the Embargo Date

Symptom: a public commit, pull request or chat message describes the vulnerability before the agreed advisory date. Likely cause: the fix was developed on a public branch or discussed in a public issue. Fix: develop security fixes in the advisory's temporary private fork, keep the merge to public `main` for the agreed date, and if a leak has happened, publish the advisory and fix as soon as they are ready rather than waiting for the original date.

### A Dependency's License Conflicts With Yours

Symptom: a downstream user or a scanner reports a GPL or AGPL dependency inside your permissive project, or a dependency with no license at all. Likely causes: a dependency added without a license check, or a transitive dependency that changed its license in a new version.

List the license GitHub's dependency graph concluded for each dependency:

```console
$ gh api repos/<owner>/<repo>/dependency-graph/sbom --jq '.sbom.packages[] | [.name, .licenseConcluded] | @tsv'
```

Fix: replace the dependency, move it behind a separate-process boundary you have documented, or pin to the last version under the compatible license. Add a license check to CI so the next one fails a pull request instead of a release. Never relicense your project to absorb the conflict unless you hold the copyright to every line or have every contributor's agreement.

### GitHub Shows No License, or the Wrong One

Symptom: the repository page shows no license, or "Other". Likely causes: there is no `LICENSE` file at the root, or its text was edited so GitHub's detection no longer recognizes it.

Show the license GitHub detected:

```console
$ gh api repos/<owner>/<repo>/license --jq '.license.spdx_id'
```

`NOASSERTION` means GitHub found a file it could not match. Fix: restore the unmodified license text in `LICENSE` and put project-specific notices in `NOTICE` instead.

### A Secret Appears in Public History

Symptom: a scanner or a stranger finds a credential, token or internal hostname in a past commit. Likely cause: history was never scanned before the repository went public, or push protection was off. Fix: revoke and rotate the secret first; rewriting history does not un-leak a value that clones and mirrors already fetched. Then clean the history if you must, and turn on secret scanning and push protection so the next push with a secret is refused. [The Secrets manual](/docs/secrets/) covers rotation.

### A pull_request_target Workflow Fails Before Any Job Starts

Symptom: since 2 December 2026, a workflow triggered by `pull_request_target` in a public repository fails with an error annotation and no job logs. Likely cause: GitHub's default rule blocks the event, and no Actions event policy allows it.

List the organization's Actions policies (this endpoint needs REST API version `2026-03-10` and organization admin rights):

```console
$ gh api -H "X-GitHub-Api-Version: 2026-03-10" /orgs/<org>/actions/policies
```

Fix: first ask whether the workflow needs `pull_request_target` at all; most can use `pull_request` instead. If it does, a repository or organization admin allows the event in an Actions event policy that targets that workflow file only, and checks the policy insights page to see which runs the policy blocked. A run that never started cannot be re-run, so push a new commit or close and reopen the pull request to trigger it again.

### Releases Stall When One Maintainer Is Away

Symptom: a fix is merged but no release ships for weeks. Likely cause: only one person can cut a release, holds the signing identity, or knows the steps. Fix: write the release process down, move signing into CI with keyless signing so no person holds the key, and name and train a second maintainer for every release-critical role.

### Other Failures Covered Elsewhere

A signed commit that shows `unknown_key` or `bad_email`, a merge blocked by required checks on an out-of-date branch, and a dependency bot's major version bump are review problems; [the PR Review manual](/docs/pr_review/#when-it-breaks) owns their fixes.

## Quick Reference

### Before You Make a Repository Public

Run this checklist before the first public push. A public repository is read, cloned and mirrored the moment it is public, and you cannot recall what the first readers took.

1. One license chosen, unmodified `LICENSE` present, an SPDX header on every source file, third-party licenses recorded, nothing relicensed that you did not write.
2. DCO check required; signed commits required on `main`; no false author or co-author trailers in history.
3. The full Git history is clean, not only the current tree: no secret, no internal identifier, no private finding in any past commit.
4. Secret scanning and push protection on.
5. Community health files present and current: `README`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `GOVERNANCE.md`, `CHANGELOG`, templates, `CODEOWNERS`.
6. A stranger can build and test from `README` and `CONTRIBUTING.md` alone.
7. A ruleset on `main` requires code-owner review of the most recent push, signed commits and passing checks, blocks force pushes, and has no bypass; fork workflow runs need approval.
8. Private vulnerability reporting on; `SECURITY.md` scope separates your code from upstream; disclosure is coordinated.
9. Every external action pinned by commit SHA; `permissions: contents: read` at the top of every workflow; write scopes on one job; no `pull_request_target` without a written reason.
10. Images and dependencies pinned by digest; release artifacts signed over a checksum manifest; an SBOM published where practical; release immutability on; the verification command tested on a clean machine.
11. `GOVERNANCE.md` and a maintainers list state who decides, how, and how someone becomes a maintainer; control is not single-vendor.
12. A contributor ladder is published; starter issues carry `good first issue`.

### Commands

| Task | Command |
| --- | --- |
| Sign off a commit | `git commit -s -m "<message>"` |
| Sign and sign off a commit | `git commit -S -s -m "<message>"` |
| Check a commit's signature | `git log -1 --show-signature` |
| Create a signed tag | `git tag -s <tag> -m "<tag>"` |
| Verify a tag's signature | `git tag -v <tag>` |
| Push a tag | `git push origin <tag>` |
| Create a release with generated notes | `gh release create <tag> --verify-tag --generate-notes` |
| Verify a release attestation | `gh release verify <tag> -R <owner>/<repo>` |
| List a release's assets | `gh release view <tag> --json assets --jq '.assets[].name'` |
| Hash every release artifact | `sha256sum dist/* > SHA256SUMS` |
| Sign a manifest, keyless | `cosign sign-blob --yes --bundle <file>.sigstore.json <file>` |
| Verify a keyless signature | `cosign verify-blob --bundle <file>.sigstore.json --certificate-identity <identity> --certificate-oidc-issuer <issuer> <file>` |
| Verify build provenance | `gh attestation verify <file> --repo <owner>/<repo>` |
| Resolve a tag to its digest | `crane digest <registry>/<image>:<tag>` |
| List ruleset rules on `main` | `gh api repos/<owner>/<repo>/rules/branches/main` |
| Check `CODEOWNERS` errors | `gh api repos/<owner>/<repo>/codeowners/errors` |
| Is private reporting on? | `gh api repos/<owner>/<repo>/private-vulnerability-reporting` |
| Detected license | `gh api repos/<owner>/<repo>/license --jq '.license.spdx_id'` |
| Scan your checkout with Scorecard | `scorecard --local=. --show-details` |
| Scan the published repo with Scorecard | `GITHUB_AUTH_TOKEN=$(gh auth token) scorecard --repo=github.com/<owner>/<repo>` |

## Sources

- [Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0): patent grant, patent termination and the `NOTICE` file.
- [GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html): the remote network interaction clause.
- [GNU GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html): when linked and separate programs form one work.
- [Developer Certificate of Origin](https://developercertificate.org): the DCO 1.1 text.
- [Semantic Versioning 2.0.0](https://semver.org) and [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/): version and commit message rules.
- [Sigstore documentation](https://docs.sigstore.dev): keyless signing and `cosign verify-blob`.
- [SLSA v1.2 Build track](https://slsa.dev/spec/v1.2/build-track-basics): build levels L0 to L3.
- [GitHub: immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases): locked assets, protected tags, release attestations.
- [GitHub: available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets): rule names used in the review gate.
- [GitHub: about code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners): file locations and last-match precedence.
- [GitHub: creating a default community health file](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file): supported files, locations and organization defaults.
- [GitHub: configuring private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository): private reports and advisories.
- [GitHub: managing Actions settings for a repository](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository): fork approval options and defaults.
- [GitHub changelog: pull_request_target blocked by default December 2](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2): the default event rule for public repositories.
- [GitHub changelog: safer pull_request_target defaults for actions/checkout](https://github.blog/changelog/2026-06-18-safer-pull_request_target-defaults-for-github-actions-checkout): `allow-unsafe-pr-checkout`.
- [GitHub changelog: pull_request_target and environment branch protection changes](https://github.blog/changelog/2025-11-07-actions-pull_request_target-and-environment-branch-protections-changes/): workflow source from the default branch.
- [GitHub REST API: Actions policies](https://docs.github.com/en/rest/actions/policies): listing event policies.
- [OpenSSF Scorecard](https://github.com/ossf/scorecard): checks and command-line flags.
- [OpenSSF Best Practices badge](https://www.bestpractices.dev): self-certification criteria and levels.
- [CNCF sandbox](https://github.com/cncf/sandbox), [CNCF incubation application](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-incubation-application.md) and [graduation application](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-graduation-application.md): maturity criteria.
- [GitHub CLI manual](https://cli.github.com/manual/): `gh release`, `gh attestation` and `gh api`.

Checked and current as of 9 December 2026.

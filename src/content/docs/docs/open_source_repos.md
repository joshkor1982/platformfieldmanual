---
title: "Managing an Open Source Repository Field Manual"
description: "Licenses, DCO, signed releases, SECURITY.md, review discipline, CI gates, and governance for a public repository."
sidebar:
  label: "Open Source Repos"
  order: 51
---

## About This Manual

This manual covers the practice of running a public repository: the license you pick, the proof that a contribution and a release are what they claim to be, how you take a vulnerability report without leaking it, and the habits that make a project outlive its founders. The ideas are ecosystem-neutral; the commands target Git, the GitHub CLI (`gh`), and cosign, because they cover most of what you will actually type.

Commands were checked against **Git 2.55**, **GitHub CLI 2.106.1** (released 4 December 2026), **cosign v3.1.4**, and **OpenSSF Scorecard v5.7.0**, current as of 9 December 2026. Where a rule is a decision rather than a command, this manual uses a table instead of inventing a command that does not exist. Placeholders sit in angle brackets: `<owner>/<repo>` is a GitHub repository, `<tag>` is a release tag, `<key>` is a signing key.

## What "Done Right" Looks Like

A repository is open-sourced well when a stranger can do three things without talking to you.

| A stranger can... | Which means |
| --- | --- |
| Build it | The README and `CONTRIBUTING` are enough to clone, build, and test |
| Trust it | The license is clear, releases are signed, and the supply chain is pinned and checkable |
| Contribute to it | The contribution path, the review gate, and the security-report path are documented and open to a first-time contributor |

If any of the three still needs a private conversation with the current team, the repository is not done. A public dump with no license, no build instructions, and no way to report a bug is worse than keeping it private: it looks usable, wastes everyone who tries, and still leaks whatever was in it.

One test settles most licensing and contribution questions by itself: **inbound equals outbound**. The terms contributions arrive under should match the terms your code ships under. If you ship Apache-2.0, contributions arrive Apache-2.0. Keeping those the same is what lets the project take outside work without a lawyer reading every patch.

## Licensing

Pick one license, apply it to every file, record the license of everything you ship, and never relicense code you did not write. That is the whole chapter; the rest is detail.

### Permissive Versus Copyleft

| | Permissive (Apache-2.0, MIT, BSD) | Copyleft (GPL, AGPL) |
| --- | --- | --- |
| Downstream may ship it inside closed software | Yes | No; the derivative must stay open |
| Downstream must publish their changes | No | Yes, under the same license |
| Best when you want | Wide adoption, vendor-neutral reuse | A commons that keeps growing |

**MIT**, in plain words: do almost anything with this code, including put it in a closed product, as long as you keep the copyright notice. It says nothing about patents.

**Apache-2.0**, in plain words: the same freedom as MIT, plus two things MIT leaves implicit. An explicit patent grant: every contributor grants users a license to any patent their contribution needs, and if a contributor later sues a user over those patents, that contributor loses their own grant. And a `NOTICE` mechanism: a defined place for copyright lines and attributions that must survive redistribution. The cost is small (keep a `LICENSE` and a `NOTICE` file, state significant changes), and for a project that wants wide adoption and legal clarity, that trade is usually worth it. Apache-2.0 is the common default for exactly that reason.

**AGPL**, in plain words: GPL's rule (anyone who distributes a changed version must release the changes under the same license) extended to network use. Under plain GPL, running a modified version as a service for others is not "distribution," so the obligation never triggers; AGPL closes that gap and requires the source be offered to anyone who interacts with the service over a network. It is the strongest copyleft in common use, and it deters some commercial and government adopters for exactly that reason. Choose it when keeping every network deployment's changes public matters more than maximizing adoption.

:::tip
Mixing a copyleft dependency into a permissive project is the most common licensing accident. Running a GPL or AGPL component as a separate process (aggregation) usually keeps it clear of your own code, because the copyleft boundary sits at the link, not at the process. Decide this deliberately and write the boundary down; do not discover it from a lawyer later.
:::

### SPDX Headers and the NOTICE File

Put a one-line SPDX identifier at the top of every source file. It is machine-readable, survives copy-paste, and makes a loose file's license unambiguous even outside its repository.

```text
// SPDX-License-Identifier: Apache-2.0
```

The repository's `LICENSE` file holds the full text; the per-file header points at it. You need both. Keep a generated list of every dependency's license (a tool that reads your lockfile, such as `cargo-about` for Rust, does this for you) and a `NOTICE` file carrying your own copyright plus any attribution a dependency's license requires you to reproduce. Vendored code (a third-party file copied into your tree) keeps its original license and notice, unmodified; never relicense it.

## DCO Versus CLA

Both answer the same question: does the contributor have the right to give you this code under your license? Pick one before the first outside pull request arrives.

| | DCO | CLA |
| --- | --- | --- |
| What it is | A one-line certification added to each commit | A separate signed legal contract |
| Friction | None beyond a flag on the commit | A contributor cannot send a one-line fix until paperwork clears |
| Tracking | Nothing to track; the line travels with the commit | A bot or a database must track who has signed |
| Fits | A permissive project where inbound equals outbound | A project that needs to reassign or broadly relicense contributions |

A DCO sign-off certifies the Developer Certificate of Origin 1.1: the contributor wrote the change, or has the right to submit it under the project's license. Add it to a commit:

```console
$ git commit -s -m "fix: handle empty input in the parser"
```

That writes a trailer at the bottom of the commit message:

```text
Signed-off-by: Jane Developer <jane@example.org>
```

For a permissive project, prefer the DCO. It is lighter, and a CLA buys little once inbound already equals outbound. Never invent a bespoke agreement in between; it combines the friction of a CLA with the ambiguity of neither.

### Signed Commits Are a Different Proof

A DCO sign-off is a claim anyone can type. A signed commit is cryptographic proof the commit came from the holder of a key the forge has verified. Require both: the sign-off records consent to the license, the signature records identity.

Sign a commit with a configured key:

```console
$ git commit -S -s -m "fix: handle empty input in the parser"
```

Make it the default so you cannot forget it:

```console
$ git config --global commit.gpgsign true
```

Check that a commit verified:

```console
$ git log -1 --show-signature
```

Require signed, verified commits on `main` through branch protection, so a forged author line cannot land. A few authorship rules keep the record honest once this is in place: preserve the original author when you shepherd someone else's patch, reset to the immediate parent of your own work rather than a remote base when you clean up history, and never add a co-author or "generated by" trailer for work that trailer did not do.

## Semantic Versioning and Releases

A version number is a promise about compatibility, not a count of commits. Semantic versioning (semver) states the promise as `MAJOR.MINOR.PATCH`.

| Bump | When | Promise to users |
| --- | --- | --- |
| `MAJOR` | A breaking change to the public interface | Upgrading may require their own code to change |
| `MINOR` | A backward-compatible addition | Upgrading is safe; new capability is available |
| `PATCH` | A backward-compatible fix | Upgrading is safe and fixes something |

Keep that promise honestly. A "patch" release that silently changes a default breaks the contract the version number made, and the next person who reads only the version number gets hurt by it.

### Conventional Commits Drive the Changelog

A conventional commit puts a machine-readable type on the subject line: `feat:` for a new capability, `fix:` for a bug fix, `chore:` for maintenance, `BREAKING CHANGE:` in the body or a `!` after the type for anything that forces a major bump.

```text
feat(parser)!: require explicit encoding on input

BREAKING CHANGE: callers that relied on the guessed encoding must
now pass --encoding explicitly.
```

A tool such as release-please reads that history and opens a pull request with the generated changelog and version bump already written, so a maintainer reviews and merges a release instead of hand-writing one. Decide your support window and write it down: typically the current minor release and the one before it, with security fixes backported to both.

### Writing the Release

Create and push an annotated, signed tag:

```console
$ git tag -s v1.4.0 -m "v1.4.0"
$ git push origin v1.4.0
```

`-s` signs the tag with your configured key; an unsigned `-a` tag carries a message but no proof of who made it. Verify a tag's signature before you build from it:

```console
$ git tag -v v1.4.0
```

Create the GitHub release from that tag:

```console
$ gh release create v1.4.0 --generate-notes
```

`--generate-notes` builds the notes from merged pull requests since the last tag; pass `--notes-file <path>` instead when you maintain the changelog yourself. Never release from an unpushed branch, never from a laptop with no record of how the artifact was built, and never hand-edit a published release's artifacts after the fact; cut a new patch release instead.

### Deprecation, Written Down

Say, before you remove anything, how much notice you give, how you announce it, and what users must do. A breaking change needs a written proposal, a deprecation window of at least one minor version with the old and new paths both working, and a migration note in the changelog. Nobody should discover a removal by having their build fail.

## Signed Tags, Signatures, and Provenance

A user needs two separate guarantees before installing anything: **integrity**, that the artifact was not altered, and **authenticity**, that it came from you. A checksum alone proves neither, because an attacker who replaces the file replaces the checksum too; a signature over the checksums is what ties them to you.

### Sign a Manifest, Not Each File

List every release artifact and its hash in one manifest, then sign the manifest once:

```console
$ sha256sum dist/* > SHA256SUMS
```

Sign it keyless, through Sigstore's OIDC flow, which is now the common default because there is no long-lived private key to leak or rotate:

```console
$ cosign sign-blob --yes --bundle SHA256SUMS.sigstore.json SHA256SUMS
```

The signer's identity (typically your CI provider's OIDC token) is recorded in a public transparency log at signing time, so a reader verifies against that identity rather than a key you have to protect:

```console
$ cosign verify-blob --bundle SHA256SUMS.sigstore.json \
    --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/<tag>" \
    --certificate-oidc-issuer "https://token.actions.githubusercontent.com" \
    SHA256SUMS
```

Publish the exact verification command in your release notes, with the real identity and issuer filled in, and test it yourself on a clean machine before you ship it. A verification path nobody can actually run is decoration.

### SBOMs and SLSA Levels

An SBOM (software bill of materials) is a machine-readable list of everything an artifact contains, so a user hit by a dependency vulnerability can ask "am I affected?" without unpacking your image. Publish one with each release where practical.

SLSA grades how trustworthy your build and its provenance are.

| Level | What it means |
| --- | --- |
| 0 | No guarantees; a build on a laptop with no record |
| 1 | The build produces provenance describing how it was made, even if nothing enforces it |
| 2 | The build runs on a hosted service that signs the provenance, so tampering after the build shows |
| 3 | The build is isolated and the provenance is unforgeable; the build platform itself vouches for the source and steps |

You do not need level 3 to start. Generating signed build provenance from your CI puts most projects at a defensible level and gives users something real to check.

### Pin by Digest, Never by a Moving Tag

`:latest` and a floating tag mean the next build pulls different code, and nobody can say afterward what shipped. Pin every dependency and base image by its digest:

```console
$ crane digest <registry>/<image>:<tag>
```

Then reference `<registry>/<image>@sha256:<digest>`, not the tag, anywhere it matters.

## SECURITY.md and Coordinated Disclosure

Give reporters a private channel, never discuss an unfixed vulnerability in public, and disclose on a date you agree with the reporter. Doing security in the open does not mean doing it in the issue tracker; the moment you write "this lets an attacker bypass the access check" in a public thread, you have handed every reader a working attack against every unpatched deployment, and that is the single most common way a well-meaning maintainer causes harm.

### A Skeleton That Works

```markdown
# Security policy

## Reporting a vulnerability

Do not open a public issue. Use private vulnerability reporting on this
repository (Security -> Report a vulnerability), or email <security-address>.

Include: a description and its impact; reproduction steps or a proof of
concept; affected versions or commits; and whether you have shared it
elsewhere.

## What to expect

| Step                                 | Target           |
|---------------------------------------|-------------------|
| Acknowledgement                       | 3 working days    |
| Triage and severity                   | 7 working days    |
| Fix for a confirmed high or critical  | 30 days, on a coordinated date |
| Public advisory                       | When the fix ships |

## Scope

In scope: the code in this repository and the artifacts built from it.
Out of scope: upstream projects this software assembles (report those to
their own maintainers) and any deployment you do not own.

## Supported versions

State which releases still receive fixes.
```

Enable GitHub's private vulnerability reporting on the repository so a first-time reporter has somewhere to click without hunting for an email address, and so the report never lands as a public issue by default.

### The Coordinated Path

1. The reporter sends the issue privately.
2. You confirm it, agree a disclosure date, and fix it out of public view. For a project with downstream operators, you may pre-build fixed artifacts and give trusted operators advance notice under embargo, so real deployments can patch before the world knows.
3. On the agreed date, you merge the fix, publish the advisory, and credit the reporter.

Open a GitHub Security Advisory (which can mint a CVE) when the issue warrants a tracked public identifier, and link it from the advisory, not from the commit that fixed it ahead of time, so the commit history does not announce the vulnerability before the advisory does.

Be explicit in `SECURITY.md` about scope: a bug in your own code is yours; a bug in a dependency you merely assemble belongs to that dependency's maintainers. Saying so saves a reporter from chasing the wrong team and saves you from owning the entire transitive dependency tree.

## Community Health Files

A public repository needs a standard set of files that let an outsider build, contribute, and report without ever asking you.

| File | What it must let a stranger do |
| --- | --- |
| `README` | Understand what the project is and how to build and test it |
| `CONTRIBUTING` | Follow the whole contribution process: build, test, gates, DCO, how a change merges |
| `CODE_OF_CONDUCT` | Know the behavior expected, and how to report a violation |
| `SECURITY.md` | Report a vulnerability privately |
| `GOVERNANCE` | See who decides, and how someone becomes a decider |
| `CHANGELOG` | Read what changed between releases, in human terms |
| `LICENSE` / `NOTICE` | Know the terms and the attributions that travel with the code |
| Issue and PR templates | File a report or a change in the shape you actually need |
| `CODEOWNERS` | Understand, implicitly, who reviews what |

The test for the README and `CONTRIBUTING`: a newcomer builds and tests from those two files alone, with no private knowledge. If they cannot, the gap is a bug in your documentation, not a reasonable assumption about your readers.

## Review and Merge Discipline

Treat an outside contribution as untrusted input, because it is. The trust boundary is not the person's intent; it is whether anyone you trust has read the code.

### CODEOWNERS and the Review Gate

Route review of a path to the right people:

```text
*    @your-org/maintainers
/crypto/    @your-org/security-reviewers
```

List the branch rules currently enforced on `main`:

```console
$ gh api repos/<owner>/<repo>/rules/branches/main --jq '.[] | {type, parameters}'
```

A minimal gate that actually holds requires: at least one approving review from a code owner, that approval dated after the last push (so a late commit cannot slip in unreviewed), signed and verified commits, a DCO sign-off, passing status checks, and a squash merge to keep history readable. No administrator bypass, or the rule is optional by construction.

### Running CI Against a Fork Safely

Do not let an unreviewed fork's pull request run your CI with your secrets. On GitHub, a fork's first run waits for a maintainer to approve it by default; keep that setting on. Review the change before you approve the run, not after: a contributor can build trust with harmless changes and then send a harmful one, so keep the full review on security-sensitive paths regardless of who sent it. The same rules that stop a malicious first-timer must still let an honest first-timer file a report and a pull request; if your rate limits or permissions block a never-before contributor from reporting a vulnerability, that is a security bug in your process.

### Issue and Pull Request Hygiene

* Every pull request links the issue it closes with a closing keyword (`Closes #123`, `Fixes #123`), so the tracker can tell what fixed what automatically.
* A closing reference does not copy assignees. Assign the reporter and everyone who worked the issue explicitly, on both the issue and the pull request.
* Labels come from a small, documented set: an area, a priority, and a kind (bug, feature, docs, chore). Three short families beat a sprawling set nobody remembers.
* An issue closes only two ways: the merging pull request closes it by reference, or a maintainer closes it with a comment saying why. Closing silently erases the reasoning the next person needs.
* A stale pull request gets closed, not ignored. Ask once, wait a stated period, then close with a short note thanking the author and explaining how to reopen it.

## CI Gates Worth Having

Your CI is part of your supply chain, because a workflow runs with a token and often with secrets. Four rules close most of the real holes, and OpenSSF Scorecard checks all four.

| Rule | What it requires |
| --- | --- |
| Pin every action by commit SHA | Reference external actions by the full 40-character SHA, with the version in a trailing comment. A tag can be moved to different code after you reviewed it; a commit SHA cannot |
| Read-only by default | Declare `permissions: contents: read` at the top of every workflow, so a job that needs no write scope does not get the repository's default token's full scope |
| Write scopes on one job | Give a write scope (`contents`, `packages`, `id-token`, `attestations`) to the one job that needs it, never to the whole workflow |
| Trust the base, not the pull request | Under `pull_request_target`, which runs with the base repository's token and secrets, never check out a `ref` taken from the pull request event, and never build or run the pull request's own code |

Run a code scanner (CodeQL or an equivalent) on every pull request and every push to `main`, so every merged commit carries a result. Run every path-filtered workflow on `main` once a week and file an issue for each one that is red; a path-filtered workflow runs only when a change touches its paths, so an upstream break (a package removed from a mirror, for example) can sit broken until an unrelated change happens to trigger it again.

Run Scorecard against your own checkout before you push a workflow change:

```console
$ scorecard --local=. --checks=Pinned-Dependencies,Token-Permissions,Dangerous-Workflow --show-details
```

Run it against the published repository for the checks that read GitHub's own records:

```console
$ GITHUB_AUTH_TOKEN=$(gh auth token) scorecard --repo=github.com/<owner>/<repo> --show-details
```

After a release that should carry per-asset signatures, confirm the assets actually got them:

```console
$ gh release view <tag> -R <owner>/<repo> --json assets --jq '.assets[].name'
```

## Governance Basics

Write down who decides, how, and how someone becomes a decider. That single document is what tells an outside contributor their work can matter, and it is the cheapest thing in this manual to get right on day one.

### Avoid Single-Vendor Lock

If every maintainer works for one organization, and the trademark, the infrastructure, and the final say all sit in one place, the project is open in license only. Spreading the maintainer set is not just optics: projects that start with maintainers from more than one organization graduate through foundation maturity ladders at roughly twice the rate of single-organization projects, because the project survives any one employer's change of heart.

### A Maturity Ladder, in Plain Words

The CNCF's sandbox, incubating, and graduated ladder is the most widely used public version of this idea; your own project does not need to join a foundation to use the ladder as a checklist.

| Stage | What it adds |
| --- | --- |
| Sandbox | A `GOVERNANCE.md` naming roles and how decisions are made; a `MAINTAINERS.md` listing current and former maintainers |
| Incubating | A documented release process, a public roadmap, a verifiable adopters list, enrollment in a security best-practices self-assessment |
| Graduated | Maintainers from more than one organization; an independent third-party security audit with published results; an offboarding process as careful as onboarding |

Offboarding is the harder half in practice. Adding a maintainer is easy; removing access cleanly when someone leaves is the part that gets skipped under time pressure, and it is exactly the part a maturity ladder forces you to write down.

### The Contributor Ladder

A written path from first contact to maintainer tells people a say is actually reachable.

| Role | What it means |
| --- | --- |
| Participant | Asks questions, files issues, joins discussions |
| Contributor | Sends changes: code, docs, tests, triage; no special rights |
| Member | Contributes regularly, sponsored by existing members, ideally from more than one employer |
| Reviewer | Owns review for one area of the project |
| Maintainer | Approves changes anywhere, sets direction, mentors others |

Write down how someone leaves a role too: what counts as inactive, how a person steps down, and keep an emeritus list so a former maintainer stays on the record rather than quietly disappearing from it.

### Deciding Without a Meeting

Decide in the open. Under lazy consensus, a proposal posted publicly with a stated deadline is accepted if nobody objects by then; it keeps work moving without a vote on every small change. Reserve a vote for when discussion has genuinely failed to converge, because a vote ends the search for a better option. Never decide project direction, scope, or policy in a private channel; if a decision happens in a call or a chat, post it to the public record before it takes effect and give people who missed it a chance to object. Keep private only what must be private: security reports under embargo, code of conduct cases, and discussion of a maintainer candidate.

### Saying No Well

Some contributions will not fit, and letting them sit open is worse than declining them. When you decline: thank the person for the work, say why it does not fit with a link to the scope or roadmap it misses, suggest a path if one exists (a plugin, a smaller change you would take), then close it. "No is temporary, yes is forever": every feature you accept is one you maintain for years.

## Common Failures

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| A past commit in the public history contains a real secret or a private hostname | History was never scanned before the repository went public | Rotate the secret immediately; rewriting history does not un-leak a secret already fetched by a mirror, so treat it as compromised and revoked, then clean the history going forward |
| A contributor's signed commit shows `unknown_key` or `bad_email` | The signing key's registered identity does not match the commit's author email | Add the matching email to the key (GPG) or re-register the key (SSH signing) on the forge, then re-sign and push the commit |
| A green CI check ran against an outdated workflow | The branch is behind `main` and required checks have not run against the new merge base | Update the branch and wait for checks to rerun before merging |
| A dependency bot pull request bumps a major version with thousands of changed lines | A "dependency bump" that is actually a behavior change, reviewed like a patch | Read the release notes, size the real change, and give it a runtime test, not only a green CI check |
| A security fix leaks before the embargo date | The fix was discussed, referenced, or merged in a public issue or commit before the agreed date | Prepare and merge security fixes on a private branch or fork; only the agreed-date merge touches public `main` |
| A maintainer's departure stalls releases for weeks | No second person could cut a release or sign a tag | Name and train a second maintainer for every release-critical role before you need them, not after |
| A workflow run shows `startup_failure` with no log | A public repository defaults to blocking `pull_request_target` unless an organization policy allows the specific workflow | An organization owner lists the allowed workflow paths and events in the Actions policy; a run that never started cannot be re-run, so push a new commit or reopen the pull request to trigger it again |

## Before You Make a Repository Public

Run this checklist before the first public push.

1. One license chosen, `LICENSE` present, an SPDX header on every source file, third-party licenses recorded, nothing relicensed that you did not write.
2. DCO required; signed, verified commits required on `main`; no false author or co-author trailers anywhere in history.
3. The full git history is clean, not only the current tree: no secret, no real internal identifier, no private finding in any past commit.
4. Secret scanning and push protection on.
5. An automated leak or policy scan runs on every change if the repository has anything sensitive to keep out.
6. Community health files present and current: `README`, `CONTRIBUTING`, `CODE_OF_CONDUCT`, `SECURITY.md`, `GOVERNANCE`, `CHANGELOG`, templates, `CODEOWNERS`.
7. A stranger can build and test from `README` and `CONTRIBUTING` alone.
8. Branch protection requires code-owner review after the last push, signed commits, DCO, and passing checks, with no administrator bypass; fork CI runs need approval and get no secrets.
9. `SECURITY.md` gives a private channel a first-time reporter can actually use; scope separates your code from upstream; disclosure is coordinated.
10. Every external action pinned by commit SHA; `permissions: contents: read` at the top of every workflow; write scopes on one job; no `ref` from the pull request event under `pull_request_target`.
11. Dependencies pinned by digest, never `:latest`; release artifacts signed over a checksum manifest; an SBOM published where practical; the verification command tested on a clean machine.
12. `GOVERNANCE.md` and `MAINTAINERS.md` state who decides, how, and how someone becomes a maintainer; control is not single-vendor.
13. A contributor ladder is published; starter issues carry a label such as `good first issue`.

:::tip
If you cannot tick a box, do not push and fix it first. A public repository is read, cloned, and mirrored the moment it is public, and you cannot recall what the first readers already took.
:::

## Cheat Sheet

| Task | Command |
| --- | --- |
| Sign off a commit | `git commit -s -m "<message>"` |
| Sign and sign off a commit | `git commit -S -s -m "<message>"` |
| Always sign commits | `git config --global commit.gpgsign true` |
| Check a commit's signature | `git log -1 --show-signature` |
| Create a signed tag | `git tag -s <tag> -m "<tag>"` |
| Verify a tag's signature | `git tag -v <tag>` |
| Push a tag | `git push origin <tag>` |
| Create a release with generated notes | `gh release create <tag> --generate-notes` |
| List a release's assets | `gh release view <tag> --json assets --jq '.assets[].name'` |
| Hash every release artifact | `sha256sum dist/* > SHA256SUMS` |
| Sign a manifest, keyless | `cosign sign-blob --yes --bundle <file>.sigstore.json <file>` |
| Verify a keyless signature | `cosign verify-blob --bundle <file>.sigstore.json --certificate-identity <identity> --certificate-oidc-issuer <issuer> <file>` |
| Resolve a tag to its digest | `crane digest <registry>/<image>:<tag>` |
| List required branch checks | `gh api repos/<owner>/<repo>/rules/branches/main --jq '.[] | {type, parameters}'` |
| Scan your checkout with Scorecard | `scorecard --local=. --show-details` |
| Scan the published repo with Scorecard | `GITHUB_AUTH_TOKEN=$(gh auth token) scorecard --repo=github.com/<owner>/<repo>` |

## Sources

- Apache License, Version 2.0: [https://www.apache.org/licenses/LICENSE-2.0](https://www.apache.org/licenses/LICENSE-2.0)
- GNU Affero General Public License v3.0: [https://www.gnu.org/licenses/agpl-3.0.html](https://www.gnu.org/licenses/agpl-3.0.html)
- Developer Certificate of Origin: [https://developercertificate.org](https://developercertificate.org)
- Semantic Versioning 2.0.0: [https://semver.org](https://semver.org)
- Conventional Commits: [https://www.conventionalcommits.org](https://www.conventionalcommits.org)
- Sigstore and cosign documentation: [https://docs.sigstore.dev](https://docs.sigstore.dev)
- SLSA specification: [https://slsa.dev](https://slsa.dev)
- GitHub private vulnerability reporting: [https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories)
- OpenSSF Scorecard: [https://github.com/ossf/scorecard](https://github.com/ossf/scorecard)
- CNCF project maturity levels: [https://github.com/cncf/toc/blob/main/process/graduation_criteria.md](https://github.com/cncf/toc/blob/main/process/graduation_criteria.md)
- CHAOSS community health metrics: [https://chaoss.community](https://chaoss.community)

Checked and current as of 9 December 2026.

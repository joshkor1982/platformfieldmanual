---
title: "Managing an Open Source Repository Field Manual"
description: "Run a public repository strangers can build, trust and contribute to: licenses, DCO, signed releases, SECURITY.md, repository rules, CI hardening and governance."
sidebar:
  label: "Open Source Repos"
  order: 124
---

Download the [Open Source Repos PDF](/field-manuals/open_source_repos.pdf) for offline use, the [EPUB](/field-manuals/epub/open_source_repos.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#managing-an-open-source-repository-field-manual).

## About This Manual

This manual covers how to run a public repository: the license you pick, the proof that a contribution and a release are what they claim to be, how you receive a vulnerability report without leaking it, the rules that guard `main`, and the governance that lets a project continue after its founders leave. It is for a maintainer who opens a repository to the public for the first time, or who takes over one that grew without rules. You need working Git (see [the Git manual](/docs/git/)) and a GitHub account with admin rights on the repository. Reviewing one pull request is a separate skill, covered in [the PR Review manual](/docs/pr_review/). To make a repository public this week, start at the checklist in [Before You Make a Repository Public](#before-you-make-a-repository-public). If a vulnerability report has arrived, go to [SECURITY.md and Coordinated Disclosure](#securitymd-and-coordinated-disclosure). When something has already gone wrong, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

The ideas apply to any language ecosystem. The commands use Git, the GitHub CLI (`gh`, GitHub's command-line client), cosign (the Sigstore project's signing tool) and OpenSSF Scorecard (a tool that checks a repository's security practices). They were checked against **Git 2.56**, **GitHub CLI 2.106.1** (released 4 December 2026), **cosign v3.1.6** (25 November 2026) and **Scorecard v5.7.0** (19 November 2026), and the GitHub features against GitHub's documentation, on 2026-12-09. Placeholders sit in angle brackets: `<owner>/<repo>` is a GitHub repository, `<tag>` is a release tag, `<org>` is a GitHub organization.

## Purpose and Scope: A Repository Strangers Can Use

A public repository is more than code anyone can read. It is the source and its full history, an issue tracker, a stream of pull requests from people you have never met, and the releases other people install. Running one well means a stranger can do three things without talking to you.

| A stranger can... | Which means |
| --- | --- |
| Build it | The README and `CONTRIBUTING` file are enough to clone, build and test |
| Trust it | The license is clear, releases are signed, and the supply chain is pinned and checkable |
| Contribute to it | The contribution path, the review rules and the security-report path are written down and open to a first-time contributor |

If any of the three still needs a private conversation with the current team, the repository is not ready. A public repository with no license, no build instructions and no way to report a bug is worse than a private one. It looks usable, it wastes the time of everyone who tries it, and it still exposes everything that was in it.

One test settles most licensing and contribution questions: **inbound equals outbound**. The terms that contributions arrive under (inbound) match the terms your code ships under (outbound). For example, if you ship under Apache-2.0, contributions arrive under Apache-2.0. When the two match, the project can accept outside work without a lawyer reading every patch.

The rest of the manual follows the order you set a repository up in: creating it, the license, how contributors confirm their rights, versions and releases, release signing, security reports, the standard project files, the rules on `main`, CI hardening, and governance. The figure traces one change through the middle of that order, from a contributor's commit to a user's verified download.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/open_source_repos-light.svg" alt="The chain of proof from an outside contribution to a verified download, in four lanes. 1: a contributor writes a commit that is both signed (identity) and signed off under the DCO (consent to the license) and opens a pull request from a fork. 2: the repository ruleset on main holds the pull request until CI and the DCO check pass and a code owner approves. 3: only then does it merge into main, which accepts signed commits only and blocks force pushes. 4: a maintainer cuts a signed tag from main. 5: the release job, the only job with id-token: write, builds from the tag and 6: signs one SHA256SUMS manifest keyless through Sigstore, then publishes the release. 7: a user verifies the manifest signature against the workflow identity with cosign verify-blob, and 8: checks each downloaded file against the manifest with sha256sum --check." width="760" height="480" loading="lazy" />
  <img class="fig-d" src="/diagrams/open_source_repos-dark.svg" alt="" aria-hidden="true" width="760" height="480" loading="lazy" />
  <figcaption>Each red card is a signature anyone can check: the contributor's commit, the maintainer's tag and the release manifest. A change reaches main only through the ruleset gate, and a user trusts a download only after the manifest signature verifies.</figcaption>
</figure>

## Create the Repository Private, Then Open It

Create the repository private, set it up with everything in this manual, and make it public only when the checklist in [Before You Make a Repository Public](#before-you-make-a-repository-public) passes. A private repository can be fixed quietly; a public one is copied the moment it opens.

Create a private repository on GitHub from the local repository in the current directory, add it as `origin`, and push:

```console
$ gh repo create <owner>/<repo> --private --description "<one-line description>" --source . --remote origin --push
```

Set the description, the project's home page and the topics people search by:

```console
$ gh repo edit <owner>/<repo> --description "<one-line description>" --homepage https://example.com --add-topic <topic>
```

Review the settings that matter before you open it: visibility, default branch, detected license and whether GitHub found a security policy:

```console
$ gh repo view <owner>/<repo> --json visibility,defaultBranchRef,licenseInfo,isSecurityPolicyEnabled
```

:::caution
Making a repository public exposes its full history, every branch and tag, to anyone at once, and you cannot recall copies people make. `--accept-visibility-change-consequences` accepts GitHub's list of side effects without showing it, so read that list in the repository's settings first.
:::

Make the repository public:

```console
$ gh repo edit <owner>/<repo> --visibility public --accept-visibility-change-consequences
```

Audit which repositories of an organization are public, with when each last changed and whether it is archived:

```console
$ gh repo list <org> --visibility public --limit 200 --json name,pushedAt,isArchived --jq '.[] | [.name, .pushedAt, .isArchived] | @tsv'
```

:::caution
An archived repository is read-only: nobody can push, open issues or merge until an owner unarchives it.
:::

Retire a repository you no longer maintain, so users see that it is finished rather than abandoned:

```console
$ gh repo archive <owner>/<repo> --yes
```

## Choose and Apply a License

A license is the legal permission that makes readable code reusable. Without one, copyright law reserves every right to the author, and nobody may legally reuse the code. Pick one license, apply it to every file, record the license of everything you ship, and never relicense code you did not write.

### Permissive Versus Copyleft

Licenses fall into two families. A permissive license lets downstream users do almost anything, including ship your code inside closed-source software. A copyleft license requires anyone who distributes a changed version to release those changes under the same license. The GNU General Public License (GPL) is the best-known copyleft license.

| | Permissive (Apache-2.0, MIT, BSD) | Copyleft (GPL, AGPL) |
| --- | --- | --- |
| Downstream may ship it inside closed software | Yes | No; the derived work must stay open |
| Downstream must offer source for their changes | No | Yes, to the people who receive a copy (and, under AGPL, to users of a modified version over a network) |
| Best when you want | Wide adoption, reuse by any vendor | Recipients to keep the covered source and redistribution rights |

**MIT**, in plain words: do almost anything with this code, including put it in a closed product, as long as you keep the copyright and permission notice. It does not mention patents.

**Apache-2.0**, in plain words: the same freedom as MIT, plus two things MIT leaves out. The first is an explicit patent grant: each contributor licenses to users any of their patents that their contribution needs, and anyone who sues claiming the work infringes a patent loses the patent license the work gave them. The second is a `NOTICE` mechanism: when a work includes a `NOTICE` file, the applicable copyright lines and attributions in it must survive redistribution. The cost is small (include the license, preserve applicable notices, mark files you changed), and this legal clarity is why Apache-2.0 is a common default for projects that want wide adoption.

**AGPL** (GNU Affero General Public License), in plain words: the GPL rule extended to network use. Under the plain GPL, the obligation to provide source applies when you convey copies; running a modified version as a service for others is not conveying, so it does not apply. AGPL adds that case: if you modify the program and let users interact with it over a network, you must offer those users the corresponding source. Neither license requires you to publish private modifications to the general public. AGPL is the strongest copyleft license in common use, and some commercial and government adopters avoid it for that reason. Choose it when you want users of a modified network service to be able to get its source, and accept that fewer organizations will adopt the project.

:::tip
Mixing a copyleft dependency into a permissive project is a common licensing mistake. The Free Software Foundation's GPL FAQ treats programs that link together as one combined work. Separate programs that communicate only through pipes, sockets or command-line arguments usually stay separate works. Decide where your boundary is, write it down, and get legal advice when a product depends on the answer.
:::

### Add the LICENSE, SPDX Headers and NOTICE Files

The repository's `LICENSE` file holds the full license text. Keep that text unmodified, so tools (including GitHub's license detection) recognize it.

Write the unmodified Apache-2.0 text to `LICENSE` from GitHub's license templates:

```console
$ gh repo license view Apache-2.0 > LICENSE
```

The Apache-2.0 text ends with an appendix that shows the notice to attach to your own source files, with `[yyyy] [name of copyright owner]` placeholders. The appendix is part of the license text, so leave it unchanged in `LICENSE`.

SPDX (Software Package Data Exchange) is a standard list of license identifiers such as `Apache-2.0` and `MIT`. Put a one-line SPDX identifier at the top of every source file. It is machine-readable, it stays with the code when someone copies a file, and it makes a single file's license clear even outside its repository.

```text
// SPDX-License-Identifier: Apache-2.0
```

You need both: the `LICENSE` file holds the terms, and the per-file header points at them. Also keep a generated list of every dependency's license (a tool that reads your lockfile, such as `cargo-about` for Rust, builds it for you). If a dependency ships `NOTICE` attributions, reproduce the applicable ones; section 4(d) of Apache-2.0 lets you carry them in a `NOTICE` file, in the documentation or in a display the software generates. An original project may keep its own `NOTICE` file for its copyright lines, but Apache-2.0 does not require you to create one. Vendored code (a third-party file copied into your tree) keeps its original license and notice, unmodified.

## Contributor Sign-Off: DCO Versus CLA

With a license in place, decide how a contributor confirms they have the right to give you their code under that license. Make this decision before the first outside pull request arrives. There are two common answers:

* The **DCO** (Developer Certificate of Origin, version 1.1) is a short text in which the contributor certifies they wrote the change, or otherwise have the right to submit it under the project's license. A contributor agrees to it by adding a sign-off line to each commit.
* A **CLA** (Contributor License Agreement) is a separate legal contract that each contributor signs once, usually giving the project broad rights over their contributions.

| | DCO | CLA |
| --- | --- | --- |
| What it is | A one-line certification added to each commit | A separate signed legal contract |
| Effort for a contributor | A flag on the commit | A contributor cannot send a one-line fix until the paperwork is done |
| Tracking | Nothing to track; the line travels with the commit | A bot or a database tracks who has signed |
| Fits | A project where inbound equals outbound | A project that needs to reassign or broadly relicense contributions |

Add a sign-off to a commit:

```console
$ git commit -s -m "fix: handle empty input in the parser"
```

That writes a trailer at the bottom of the commit message:

```text
Signed-off-by: Jane Developer <jane@example.org>
```

Enforce it with a DCO check (for example, the DCO GitHub App) set as a required status check. Also turn on the repository setting **Require contributors to sign off on web-based commits**, so edits made in the browser carry the trailer too. For a permissive project, prefer the DCO: it is lighter, and a CLA adds little once inbound already equals outbound. Do not write a custom agreement of your own. It asks contributors for the same effort as a CLA, and its terms are less clear than either standard.

### Require Signed Commits Too

A sign-off is a line anyone can type. A signed commit carries a cryptographic signature that GitHub verifies against the signer's registered key and marks **Verified** when it matches. The signer may be the committer, or GitHub itself for a commit made in the web interface, rather than the recorded author. Keep the three records distinct: the author field records who wrote the change, the sign-off records the author's DCO certification, and the signature records who created the commit. Require both sign-off and signature. [The Git manual](/docs/git/) owns signing setup with SSH and GPG keys.

Sign and sign off a commit in one step:

```console
$ git commit -S -s -m "fix: handle empty input in the parser"
```

Check that the commit's signature verifies locally:

```console
$ git log -1 --show-signature
```

GitHub marks a commit **Verified** only when your account holds the public key and the commit's email is an identity on that key. Register an SSH public key as a signing key. An SSH key you added only for authentication does not count:

```console
$ gh ssh-key add ~/.ssh/id_ed25519.pub --type signing --title "<title>"
```

For a GPG key, export the public key to a file:

```console
$ gpg --armor --export <key-id> > <key-id>.asc
```

Register it with your account:

```console
$ gh gpg-key add <key-id>.asc
```

If `gh` reports a missing scope for either command, run the `gh auth refresh -s <scope>` command it prints, then try again. List the GPG keys GitHub holds for you:

```console
$ gh gpg-key list
```

Check what GitHub concluded for a pushed commit. `verified` is `true` only for a good signature, and `reason` names the problem otherwise (`unsigned`, `unknown_key`, `bad_email` and others):

```console
$ gh api repos/<owner>/<repo>/commits/<sha> --jq '.commit.verification | {verified, reason}'
```

Then turn on the **Require signed commits** rule on `main` (see [Repository Rules and CODEOWNERS](#repository-rules-and-codeowners)), so an unsigned commit cannot land. Keep the author record honest: when you take over someone else's patch, keep them as the author, and add a `Co-authored-by:` trailer only for people who wrote part of the change.

## Semantic Versioning and Releases

With contributions arriving under clear terms, the next promise you make is to the people who install your releases. A version number is a promise about compatibility, not a count of commits. Semantic versioning (semver) states the promise as `MAJOR.MINOR.PATCH`.

| Bump | When | Promise to users |
| --- | --- | --- |
| `MAJOR` | A breaking change to the public interface | Upgrading may require their own code to change |
| `MINOR` | A backward-compatible addition | Upgrading is safe; new capability is available |
| `PATCH` | A backward-compatible fix | Upgrading is safe and fixes something |

A version that starts with `0` (such as `0.9.2`) is for initial development, and the semver specification allows anything to change in it at any time. Release `1.0.0` when other people depend on your public interface.

Keep the promise. A patch release that silently changes a default breaks the promise the version number made, and users who upgrade on the version number alone get a breaking change they did not expect.

### Generate the Changelog From Conventional Commits

A conventional commit puts a machine-readable type on the subject line. The specification defines `feat:` for a new capability and `fix:` for a bug fix, plus a `BREAKING CHANGE:` footer or a `!` after the type for anything that forces a major bump. Other types, such as `docs:` and `chore:`, are common conventions that tools also recognize.

```text
feat(parser)!: require explicit encoding on input

BREAKING CHANGE: callers that relied on the guessed encoding must
now pass --encoding explicitly.
```

A tool such as release-please reads that history and opens a pull request with the generated changelog and the version bump already written. A maintainer then reviews and merges a release instead of writing one by hand. Decide your support window and write it down: for example, the current minor release and the one before it, with security fixes backported to both.

### Tag and Publish a Release

A release starts from a tag, a named pointer to one commit. An annotated tag (`git tag -a`) carries a message but no proof of who made it. A signed tag adds that proof.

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

Create the GitHub release from that tag. `--verify-tag` makes the command stop if the tag does not exist on GitHub, instead of creating a new tag from the default branch:

```console
$ gh release create v1.4.0 --verify-tag --generate-notes
```

`--generate-notes` builds the notes from pull requests merged since the last release; pass `--notes-file <path>` instead when you maintain the changelog yourself. To attach files, list them after the tag (for example, `dist/*`). Never release from an unpushed branch, or from a laptop with no record of how the artifact was built. Never replace a published release's artifacts; cut a new patch release instead.

GitHub can enforce that last rule. With **release immutability** turned on (repository or organization settings, generally available since October 2025), a published release's assets are locked, its tag cannot be moved or deleted, and GitHub signs a release attestation, a signed statement of which tag and assets the release contains. Only the title and notes stay editable after you publish. A draft release is not locked, so attach every asset before you publish. When you pass files to `gh release create`, it creates a draft, uploads the files, and then publishes, in that order.

To build the release by hand instead, create it as a draft:

```console
$ gh release create v1.4.0 --draft --verify-tag --generate-notes
```

Upload the assets to the draft:

```console
$ gh release upload v1.4.0 dist/* SHA256SUMS SHA256SUMS.sigstore.json
```

Publish the draft:

```console
$ gh release edit v1.4.0 --draft=false
```

`SHA256SUMS` is the checksum manifest and `SHA256SUMS.sigstore.json` is its signature; [Signed Releases and Provenance](#signed-releases-and-provenance) shows how to create both. A user checks the release attestation with:

```console
$ gh release verify v1.4.0 -R <owner>/<repo>
```

Check that a file a user downloaded is an asset of that release, through the same attestation:

```console
$ gh release verify-asset v1.4.0 <file> -R <owner>/<repo>
```

### Work With Releases From the Command Line

These commands cover the release chores that follow the first publish. List the latest releases with their tags, dates and whether each is a draft, prerelease or the latest:

```console
$ gh release list -R <owner>/<repo> --limit 5
```

Show one release's notes and assets:

```console
$ gh release view v1.4.0 -R <owner>/<repo>
```

Create a release from a signed tag, attach every file in `dist/`, and take the notes from your changelog file:

```console
$ gh release create v1.4.0 dist/* --verify-tag --title "v1.4.0" --notes-file <file>
```

Publish a release candidate as a prerelease, so it does not become the latest release users see first:

```console
$ gh release create v1.5.0-rc.1 --verify-tag --prerelease --generate-notes
```

Replace the notes of a published release, for example to add the verification command; with release immutability on, the notes and title stay editable:

```console
$ gh release edit v1.4.0 --notes-file <file>
```

Download the assets that match a pattern into a directory, as a user would:

```console
$ gh release download v1.4.0 -R <owner>/<repo> --pattern '<glob>' --dir <dir>
```

Download the source archive GitHub generates for the tag:

```console
$ gh release download v1.4.0 -R <owner>/<repo> --archive tar.gz
```

Print the tag of the release GitHub marks as latest:

```console
$ gh api repos/<owner>/<repo>/releases/latest --jq .tag_name
```

### Announce Deprecations Before Removal

Before you remove anything, state how much notice you give, how you announce it, and what users must do. A breaking change needs a written proposal, a deprecation window of at least one minor version in which the old and new paths both work, and a migration note in the changelog. No user should learn about a removal from a failed build.

## Signed Releases and Provenance

A signed tag proves who cut the release, but the user still needs proof about the files they download. They need two guarantees: **integrity**, that the artifact was not altered, and **authenticity**, that it came from you. A checksum alone proves neither, because an attacker who replaces the file can replace the checksum too. A signature over the checksums ties them to you. [The cosign manual](/docs/cosign/) covers signing container images and managing keys in depth.

### Sign a Manifest, Not Each File

A manifest is one file that lists every release artifact and its hash. Signing the manifest covers every file in it with one signature.

Write the manifest from inside `dist/`, so it lists bare file names that match the release asset names users download:

```console
$ (cd dist && sha256sum *) > SHA256SUMS
```

Sigstore is a free, public signing service. Keyless signing through Sigstore exchanges an OIDC (OpenID Connect) identity token, usually the one your CI provider issues to the running job, for a short-lived certificate. Sigstore then records the signature in a public transparency log. There is no long-lived private key to leak or rotate. In GitHub Actions, the job that signs needs the `id-token: write` permission to request that token.

Sign the manifest keyless:

```console
$ cosign sign-blob --yes --bundle SHA256SUMS.sigstore.json SHA256SUMS
```

A user verifies against the signer's identity instead of a key you protect. For a GitHub Actions signature, the identity is the URL of the workflow file plus the Git ref it ran on, and the issuer is GitHub's token service:

```console
$ cosign verify-blob --bundle SHA256SUMS.sigstore.json \
    --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/<tag>" \
    --certificate-oidc-issuer "https://token.actions.githubusercontent.com" \
    SHA256SUMS
```

Then the user puts the downloaded assets and the verified `SHA256SUMS` in one directory and checks them from that directory. Each asset they intend to use must show `OK`. `--ignore-missing` skips manifest lines for files that are not in the directory, so it verifies nothing about an asset they did not download:

```console
$ sha256sum --check --ignore-missing SHA256SUMS
```

Publish the exact verification command in your release notes, with the real identity and issuer filled in, and test it on a clean machine before you ship. If users cannot run the verification command, the signature protects nobody.

After the release is published, confirm the signature files are attached:

```console
$ gh release view <tag> -R <owner>/<repo> --json assets --jq '.assets[].name'
```

### SBOMs and SLSA Levels

An SBOM (software bill of materials) is a machine-readable list of everything an artifact contains. When a dependency has a vulnerability, a user can check the SBOM to see whether they are affected, without unpacking your image. Publish one with each release where practical; [the Trivy manual](/docs/trivy/) shows how to generate one.

SLSA (Supply-chain Levels for Software Artifacts) grades how far a user can trust your build's provenance, the signed record of how an artifact was built. Version 1.2 of the specification has a Build track and a Source track; most projects start with the Build track levels.

| Build level | What it means |
| --- | --- |
| L0 | No guarantees; a build on a laptop with no record |
| L1: provenance exists | The build platform generates provenance; it prevents mistakes but is easy to forge |
| L2: hosted build platform | A hosted platform generates and signs the provenance, so forging it takes a deliberate attack |
| L3: hardened builds | The platform isolates runs from each other and keeps the signing secrets away from user-defined build steps |

You do not need L3 to start. On GitHub, the `actions/attest` action (the older `actions/attest-build-provenance` is now a wrapper around it) signs provenance for an artifact your workflow builds, and a user checks it with:

```console
$ gh attestation verify <file> --repo <owner>/<repo>
```

`--repo` accepts an attestation from any workflow in that repository. Require the one release workflow instead, so a file built by some other workflow in the repository fails verification:

```console
$ gh attestation verify <file> --repo <owner>/<repo> --signer-workflow <owner>/<repo>/.github/workflows/release.yml
```

Verify a container image by digest; `gh` looks the attestation up on GitHub:

```console
$ gh attestation verify oci://<registry>/<image>@sha256:<digest> --repo <owner>/<repo>
```

### Pin by Digest, Never by a Moving Tag

`:latest` and other floating tags mean the next build can pull different code, and nobody can say afterward what shipped. Pin every base image and dependency by its digest, the content hash that names one exact build. `crane` (a command-line tool for container registries) resolves a tag to its digest:

```console
$ crane digest <registry>/<image>:<tag>
```

Then reference `<registry>/<image>@sha256:<digest>`, not the tag, everywhere the exact build matters: Dockerfiles, deployment manifests and CI.

## SECURITY.md and Coordinated Disclosure

Releases you sign will one day contain a vulnerability, and the way you receive the report decides how much harm it does. Coordinated disclosure means the reporter tells you privately, you fix the problem out of public view, and you both publish on an agreed date. Open development does not mean discussing vulnerabilities in the issue tracker. The moment you write "this lets an attacker bypass the access check" in a public thread, every reader has a working attack against every unpatched deployment.

### Write the Security Policy File

`SECURITY.md` is the file that tells a reporter how to reach you privately. GitHub shows a `SECURITY.md` file from the repository root, `.github/` or `docs/` on the repository's Security tab. Start from this template:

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

The targets are examples; publish targets your maintainers can meet. Turn on private vulnerability reporting for the repository (Settings, then Security), so a first-time reporter has a button to click instead of an address to search for, and the report never lands as a public issue.

Turn on private vulnerability reporting from the command line instead (needs admin rights on the repository):

```console
$ gh api -X PUT repos/<owner>/<repo>/private-vulnerability-reporting
```

### Handle a Report From Receipt to Advisory

A private report becomes a security advisory: GitHub's record of the vulnerability, which stays private until you publish it.

1. The reporter sends the issue privately, and it arrives as a draft security advisory.
2. You confirm it, agree on a disclosure date, and fix it in the advisory's temporary private fork, out of public view. A project with downstream operators may build fixed artifacts early and give trusted operators the details under embargo (an agreement to keep them private until the disclosure date), so real deployments patch before the details are public.
3. On the agreed date, you merge the fix, publish the advisory and credit the reporter.

A GitHub security advisory can request a CVE (Common Vulnerabilities and Exposures) identifier, a public tracking ID, when the issue needs one. Keep the fix commit's message neutral and let the published advisory explain it, so the history does not announce the vulnerability before the advisory does.

The advisory steps also work from the command line, which helps when you track several reports at once. These calls need admin or security manager rights on the repository. List the repository's advisories with their state and severity; drafts and reports in triage are visible only to people with those rights:

```console
$ gh api repos/<owner>/<repo>/security-advisories --jq '.[] | [.ghsa_id, .state, .severity, .summary] | @tsv'
```

Request a CVE identifier for an advisory. GitHub reviews the request before it assigns one:

```console
$ gh api -X POST repos/<owner>/<repo>/security-advisories/<ghsa-id>/cve
```

:::caution
Publishing makes the advisory and its details public at once, and it cannot be made private again. Publish only on the agreed date, after the fix is released.
:::

Publish the advisory on the disclosure date:

```console
$ gh api -X PATCH repos/<owner>/<repo>/security-advisories/<ghsa-id> -f state=published
```

State the scope in `SECURITY.md`: a bug in your own code is yours; a bug in a dependency you assemble belongs to that dependency's maintainers. This tells a reporter which team to contact, and it keeps you from owning every transitive dependency (the dependencies of your dependencies).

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

The test for the README and `CONTRIBUTING.md`: a newcomer builds and tests from those two files alone, with no private knowledge. If they cannot, treat the gap as a bug in your documentation.

GitHub scores a public repository against part of this list: the README, license, code of conduct, contributing guide, and issue and pull request templates. Print the health percentage and which of those files it found (`true`) or is missing (`false`):

```console
$ gh api repos/<owner>/<repo>/community/profile --jq '{health_percentage, files: (.files | map_values(. != null))}'
```

## Protect Main With Review and Merge Rules

Contributions now arrive through pull requests, and every one is untrusted input. What makes a change trusted is not the author's intent; it is that someone you trust has read the code. This section sets up the repository's rules that enforce that review. [The PR Review manual](/docs/pr_review/) covers how to review one pull request against them.

### Repository Rules and CODEOWNERS

A `CODEOWNERS` file maps paths to the people or teams who must review them. GitHub reads it from `.github/`, the root or `docs/`. When several patterns match a file, the last matching line wins, so put the broad default first.

```text
*          @example-org/maintainers
/crypto/   @example-org/security-reviewers
```

In this example, a change under `/crypto/` needs a security reviewer, and every other change needs a maintainer.

A ruleset is a named set of rules that GitHub applies to branches or tags. Rulesets are GitHub's current way to guard a branch. Classic branch protection rules still work, and both can apply at once. Create a ruleset under Settings, then Rules, then Rulesets. A minimal set of rules for `main`:

| Rule | Setting |
| --- | --- |
| Require a pull request before merging | At least one approval; **Require review from Code Owners**; **Require approval of the most recent reviewable push**, so a commit pushed after the approval cannot merge without review |
| Require status checks to pass | Your CI and the DCO check, with **Require branches to be up to date before merging** |
| Require signed commits | Every commit on the branch carries a verified signature |
| Block force pushes | Published history cannot be rewritten |
| Allowed merge methods | Squash only, if you want one commit per pull request on `main` |

Leave the bypass list empty. Anyone on the bypass list can merge without following the rules.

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

An empty list (`[]`) means GitHub found no errors.

### Manage Rulesets and Merge Settings From the Command Line

The web settings are fine for one repository. For several repositories, or to keep a record of what you changed, read and change rulesets from the command line, and keep a copy of each ruleset before you edit it.

List the repository's rulesets, including those set at the organization level that also apply:

```console
$ gh ruleset list -R <owner>/<repo>
```

Show one ruleset's rules, targets and bypass list:

```console
$ gh ruleset view <ruleset-id> -R <owner>/<repo>
```

Show every rule that applies to a branch, from all rulesets combined. The branch need not exist yet, so you can check what a new release branch will get:

```console
$ gh ruleset check main -R <owner>/<repo>
```

List organization-wide rulesets:

```console
$ gh ruleset list --org <org>
```

Confirm the bypass list is empty. An empty array (`[]`) means nobody can skip the rules:

```console
$ gh api repos/<owner>/<repo>/rulesets/<ruleset-id> --jq '.bypass_actors'
```

To change a ruleset, save the current version first, so you can put it back:

```console
$ gh api repos/<owner>/<repo>/rulesets/<ruleset-id> > ruleset-before.json
```

The saved JSON also holds read-only fields such as `id` and `created_at`. Keep only the fields a ruleset update takes, then edit `ruleset-new.json`:

```console
$ jq '{name, target, enforcement, bypass_actors, conditions, rules}' ruleset-before.json > ruleset-new.json
```

:::caution
An update replaces the ruleset's whole rule list. A rule missing from your file is removed, and a wrong bypass entry can lock maintainers out of `main` or let everyone past it.
:::

Apply the edited ruleset:

```console
$ gh api -X PUT repos/<owner>/<repo>/rulesets/<ruleset-id> --input ruleset-new.json
```

Create the same ruleset on another repository from that file:

```console
$ gh api -X POST repos/<owner>/<repo>/rulesets --input ruleset-new.json
```

The merge methods a repository allows are a repository setting, not a rule. Allow squash merges only, and delete the head branch after each merge:

```console
$ gh repo edit <owner>/<repo> --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false --delete-branch-on-merge
```

Check the result:

```console
$ gh repo view <owner>/<repo> --json squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed,deleteBranchOnMerge
```

### Run CI on Fork Pull Requests Safely

A pull request from a fork runs your workflows, so decide what that code can reach. The setting is under Settings, then Actions, then General, in **Approval for running fork pull request workflows from contributors**. By default on a public repository, every first-time contributor's workflow runs wait for a maintainer to approve them. The stricter option is **Require approval for all external contributors**, and the looser one is **Require approval for first-time contributors who are new to GitHub**. Workflows triggered by `pull_request` from a fork get no secrets and a read-only token. Approve a run only after you read the change: a contributor can send harmless changes first to build trust, and then send a harmful one.

The dangerous trigger is `pull_request_target`, which runs with the base repository's token and secrets. Three GitHub changes now restrict it:

1. Since 8 December 2025, a `pull_request_target` run always takes its workflow file and checkout commit from the default branch.
2. Since July 2026, `actions/checkout` (v7, and the v5 and v6 releases of 20 July 2026) refuses to check out a fork's pull request code in `pull_request_target` and `workflow_run` workflows unless the step sets `allow-unsafe-pr-checkout`.
3. Since 2 December 2026, GitHub blocks `pull_request_target` in public repositories by default unless an Actions event policy allows it (Settings, then Actions, then Policies, at repository or organization level). A blocked run fails with an error annotation and no job runs.

Treat `allow-unsafe-pr-checkout` and any policy exception as security decisions that need a written reason. The same rules that stop a malicious first-time contributor must still let an honest one file a report and a pull request. If your rules block a new contributor from reporting a vulnerability, treat that as a bug in your process.

### Keep Issues and Pull Requests Tidy

These habits keep the tracker readable for contributors and for the maintainers who come after you.

* Every pull request links the issue it closes with a closing keyword (`Closes #123`, `Fixes #123`), so the tracker records what fixed what.
* A closing reference does not copy assignees from the issue to the pull request; assign people explicitly on both.
* Labels come from a small, documented set: an area, a priority and a kind (bug, feature, docs, chore). Three short families are easier to apply than a long list nobody remembers.
* An issue closes in only two ways: the merging pull request closes it by reference, or a maintainer closes it with a comment that says why.
* A stale pull request gets closed, not ignored. Ask once, wait a stated period, then close it with a short note that thanks the author and explains how to reopen it. [The PR Review manual](/docs/pr_review/) shows how to triage a backlog.
* Label starter work `good first issue`; GitHub shows those issues to new contributors.

The GitHub CLI handles labels and issues without the web interface. List the repository's labels:

```console
$ gh label list -R <owner>/<repo>
```

Create a label with a color (six hexadecimal digits, no `#`) and a description that says when to use it:

```console
$ gh label create "kind/bug" -R <owner>/<repo> --color d73a4a --description "Something does not work as documented"
```

Copy the whole label set from another repository, so every repository in a project uses the same labels:

```console
$ gh label clone <source-owner>/<source-repo> -R <owner>/<repo>
```

List the starter issues a newcomer would see:

```console
$ gh issue list -R <owner>/<repo> --label "good first issue"
```

File an issue with its body from a file, labeled and assigned in one step:

```console
$ gh issue create -R <owner>/<repo> --title "<title>" --body-file issue.md --label <label> --assignee <login>
```

Assign an issue and label it after triage:

```console
$ gh issue edit <n> -R <owner>/<repo> --add-assignee <login> --add-label <label>
```

Because a closing reference does not copy assignees, assign the same people on the pull request:

```console
$ gh pr edit <n> -R <owner>/<repo> --add-assignee <login>
```

Close an issue you will not do, with the reason GitHub records and a comment that explains it:

```console
$ gh issue close <n> -R <owner>/<repo> --reason "not planned" --comment "<why>"
```

## Harden CI Workflows

Your CI is part of your supply chain, because a workflow runs with a token and often with secrets. [The Pipelines manual](/docs/pipelines/) covers CI design in general. Four rules prevent most of the attacks that are specific to a public repository. OpenSSF Scorecard, the Open Source Security Foundation's automated repository checker, tests all four through its `Pinned-Dependencies`, `Token-Permissions` and `Dangerous-Workflow` checks.

| Rule | What it requires |
| --- | --- |
| Pin every action by commit SHA | Reference external actions by the full 40-character SHA, with the version in a trailing comment. A tag can be moved to different code after you reviewed it; a commit SHA cannot |
| Read-only by default | Declare `permissions: contents: read` at the top of every workflow, so a job that needs no write scope does not get the default token's full scope |
| Write scopes on one job | Give a write scope (`contents`, `packages`, `id-token`, `attestations`) to the one job that needs it, never to the whole workflow |
| Trust the base, not the pull request | Under `pull_request_target`, never check out a `ref` taken from the pull request event, and never build or run the pull request's code |

The first two rules look like this at the top of a workflow file. Replace the placeholder with the action's real commit SHA and version; [the PR Review manual](/docs/pr_review/#check-a-pinned-action-is-the-release-it-claims) shows how to check that a SHA matches the release it claims.

```yaml
permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@<40-character-commit-sha> # v<version>
```

Run a code scanner (CodeQL or an equivalent) on every pull request and every push to `main`, so every merged commit has a scan result. Also run every path-filtered workflow on `main` on a weekly schedule, and file an issue for each one that fails. A path-filtered workflow runs only when a change touches its paths, so a break caused by an upstream change can go unnoticed until an unrelated change triggers the workflow.

Scorecard is a separate command-line tool that you install from its project page. Run it against your own checkout before you push a workflow change:

```console
$ scorecard --local=. --checks=Pinned-Dependencies,Token-Permissions,Dangerous-Workflow --show-details
```

Run it against the published repository for the checks that read GitHub's own records, such as `Branch-Protection` and `Code-Review`:

```console
$ GITHUB_AUTH_TOKEN=$(gh auth token) scorecard --repo=github.com/<owner>/<repo> --show-details
```

### Make the Default Token Read-Only

The `permissions:` block in each workflow is the first line of defense; the repository's default for `GITHUB_TOKEN` is the second, and it applies to every workflow that declares no block. Show the default and whether workflows may approve pull requests:

```console
$ gh api repos/<owner>/<repo>/actions/permissions/workflow
```

Set the default to read-only, and stop workflows from approving pull requests, which would let a workflow satisfy a review rule on its own:

```console
$ gh api -X PUT repos/<owner>/<repo>/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
```

Show whether Actions is on and which actions the repository allows to run:

```console
$ gh api repos/<owner>/<repo>/actions/permissions
```

### Turn On and Triage Code Scanning

Code scanning runs an analyzer, usually CodeQL, on every push and pull request and records each finding as an alert on the Security tab. Default setup is the simplest way to turn it on: GitHub picks the languages and runs the analysis without a workflow file in your repository. The code scanning API needs the `security_events` scope, or `public_repo` for a public repository; [the PR Review manual](/docs/pr_review/#gh-api-returns-http-403-or-404) covers a 403 from a missing scope.

Show whether default setup is on and which languages it scans:

```console
$ gh api repos/<owner>/<repo>/code-scanning/default-setup --jq '{state, languages}'
```

Turn on default setup:

```console
$ gh api -X PATCH repos/<owner>/<repo>/code-scanning/default-setup -f state=configured
```

List the open alerts with number, rule, severity, file and line. Security rules carry a `security_severity_level`; quality rules fall back to `severity`:

```console
$ gh api --paginate "repos/<owner>/<repo>/code-scanning/alerts?state=open&per_page=100" --jq '.[] | [.number, .rule.id, (.rule.security_severity_level // .rule.severity), .most_recent_instance.location.path, .most_recent_instance.location.start_line] | @tsv'
```

List the open alerts on a pull request's merge commit, which is what a reviewer needs before approving:

```console
$ gh api --paginate "repos/<owner>/<repo>/code-scanning/alerts?ref=refs/pull/<n>/merge&state=open&per_page=100" --jq '.[] | [.number, .rule.id, .most_recent_instance.location.path] | @tsv'
```

Read one alert: the rule's description, the message, and where it points:

```console
$ gh api repos/<owner>/<repo>/code-scanning/alerts/<number> --jq '{rule: .rule.id, description: .rule.description, message: .most_recent_instance.message.text, location: .most_recent_instance.location}'
```

Fix what is real. When an alert is wrong, dismiss it with one of the reasons GitHub accepts (`false positive`, `won't fix` or `used in tests`) and a comment that a later reader can check, such as the line that makes the code safe:

```console
$ gh api -X PATCH repos/<owner>/<repo>/code-scanning/alerts/<number> -f state=dismissed -f dismissed_reason="false positive" -f dismissed_comment="<why it is safe>"
```

When alerts appear or vanish unexpectedly, look at the recent analyses: when each ran, for which ref and language category, how many results it found, and any error:

```console
$ gh api "repos/<owner>/<repo>/code-scanning/analyses?per_page=10" --jq '.[] | [.created_at, .category, .ref, .results_count, .error] | @tsv'
```

[The CI/CD Pipelines manual](/docs/pipelines/#reproduce-a-code-scanning-result-locally) shows how to run the same analysis on your machine before you push a fix.

### Turn On Secret Scanning and Triage Its Alerts

Secret scanning searches every push, and the full history, for credentials from known providers. Push protection goes further and refuses a push that contains one. Both are free for public repositories. Turn on secret scanning:

```console
$ gh repo edit <owner>/<repo> --enable-secret-scanning
```

Turn on push protection, which needs secret scanning on first:

```console
$ gh repo edit <owner>/<repo> --enable-secret-scanning-push-protection
```

List open secret scanning alerts with their type and date:

```console
$ gh api --paginate "repos/<owner>/<repo>/secret-scanning/alerts?state=open" --jq '.[] | [.number, .secret_type_display_name, .created_at] | @tsv'
```

Show where an alert's secret appears: the file, the line and the commit:

```console
$ gh api repos/<owner>/<repo>/secret-scanning/alerts/<number>/locations --jq '.[] | .details | [.path, .start_line, .commit_sha] | @tsv'
```

Rotate the credential first ([the Secrets manual](/docs/secrets/#rotate-a-credential-without-an-outage) shows how). Then close the alert with the reason that matches what you did: `revoked`, `false_positive`, `wont_fix` or `used_in_tests`:

```console
$ gh api -X PATCH repos/<owner>/<repo>/secret-scanning/alerts/<number> -f state=resolved -f resolution=revoked -f resolution_comment="<what you rotated>"
```

### Turn On Dependabot and Triage Its Alerts

Dependabot alerts tell you when a dependency in your lockfiles has a published vulnerability, and Dependabot security updates open pull requests that move to a fixed version. Turn on the alerts:

```console
$ gh api -X PUT repos/<owner>/<repo>/vulnerability-alerts
```

Check that they are on. The call prints nothing and succeeds when they are; it fails with HTTP 404 when they are off:

```console
$ gh api repos/<owner>/<repo>/vulnerability-alerts
```

Turn on security updates, so Dependabot opens the fix pull requests:

```console
$ gh api -X PUT repos/<owner>/<repo>/automated-security-fixes
```

List open alerts with severity, package, manifest and the first fixed version:

```console
$ gh api --paginate "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100" --jq '.[] | [.number, .security_advisory.severity, .dependency.package.name, .dependency.manifest_path, (.security_vulnerability.first_patched_version.identifier // "no fix")] | @tsv'
```

Dismiss an alert that does not apply, with one of GitHub's reasons (`fix_started`, `inaccurate`, `no_bandwidth`, `not_used` or `tolerable_risk`) and a comment:

```console
$ gh api -X PATCH repos/<owner>/<repo>/dependabot/alerts/<number> -f state=dismissed -f dismissed_reason=not_used -f dismissed_comment="<why>"
```

[The PR Review manual](/docs/pr_review/#trace-a-dependency-to-its-importer) shows how to judge whether a vulnerable dependency is really used.

## Governance: Who Decides

Rules and CI control what merges; governance controls who writes the rules. Write down who decides, how they decide, and how someone becomes a decider. That document tells an outside contributor their work can matter, and it costs little to write on day one.

### Avoid Single-Vendor Control

If every maintainer works for one organization, and the trademark, the infrastructure and the final say all sit in one place, the project is open in license only. A maintainer set drawn from more than one organization lets the project survive when any one employer changes its plans. This is why foundations require it before they call a project mature.

### Use the CNCF Maturity Ladder as a Checklist

The CNCF (Cloud Native Computing Foundation) moves projects through sandbox, incubating and graduated stages. It is the most widely used public version of a maturity ladder, and your project does not need to join a foundation to use its criteria as a checklist. [The CNCF Landscape manual](/docs/cncf_landscape/#the-maturity-ladder) explains what each level signals to a user. Here is a selection of what the sandbox, incubation and graduation applications ask a project to have:

| Stage | What it adds |
| --- | --- |
| Sandbox | An acceptable open source license (Apache-2.0 for CNCF code) and a `MAINTAINERS` file listing each maintainer's name, ID and employer |
| Incubating | Governance documents people can find; a maintainers list with affiliations; a documented maintainer lifecycle (onboarding, offboarding, emeritus); a documented release process; a public roadmap; at least three independent adopters; a security self-assessment; the OpenSSF Best Practices passing badge |
| Graduated | Everything above, kept current; maintainers from at least two organizations; a third-party security review with findings tracked to resolution; a release process written in `RELEASES.md` or equivalent |

The OpenSSF Best Practices badge is a free self-certification at bestpractices.dev. You answer a list of criteria (license, vulnerability reporting, tests, signed releases and more) and earn a passing, silver or gold badge. Scorecard's `CII-Best-Practices` check reads it.

Offboarding is the harder half in practice. Adding a maintainer is easy. Removing access cleanly when someone leaves is the step teams skip under time pressure, and the ladder requires you to write it down.

### The Contributor Ladder

A contributor ladder is a written path from first contact to maintainer. It shows people that a say in the project is open to them.

| Role | What it means |
| --- | --- |
| Participant | Asks questions, files issues, joins discussions |
| Contributor | Sends changes: code, docs, tests, triage; no special rights |
| Member | Contributes regularly, sponsored by existing members, ideally from more than one employer |
| Reviewer | Owns review for one area of the project |
| Maintainer | Approves changes anywhere, sets direction, mentors others |

Also write down how someone leaves a role: what counts as inactive, how a person steps down, and an emeritus list (former maintainers, kept on the record by name).

### Remove Access When Someone Leaves

Offboarding fails quietly: a former maintainer keeps write access for years because nobody looked. Review access whenever someone leaves a role, and on a schedule. List the people added to the repository directly, with their role:

```console
$ gh api --paginate "repos/<owner>/<repo>/collaborators?affiliation=direct" --jq '.[] | [.login, .role_name] | @tsv'
```

List outside collaborators, people with access who are not members of the organization:

```console
$ gh api --paginate "repos/<owner>/<repo>/collaborators?affiliation=outside" --jq '.[].login'
```

List the teams with access and their permission:

```console
$ gh api repos/<owner>/<repo>/teams --jq '.[] | [.slug, .permission] | @tsv'
```

:::caution
Removing a collaborator takes away their access at once. For a private repository, it can also delete their forks of it.
:::

Remove a collaborator who has left the role, then add them to the emeritus list:

```console
$ gh api -X DELETE repos/<owner>/<repo>/collaborators/<login>
```

### Make Decisions in Public

Decide in the open. Under lazy consensus, a proposal posted publicly with a stated deadline is accepted if nobody objects by then. For example, "I plan to drop support for version 1.2 on 15 March; object here before then." It keeps work moving without a vote on every small change. Hold a vote only when discussion has failed to reach agreement, because a vote ends the search for a better option. Never decide project direction, scope or policy in a private channel. If a decision happens in a call or a chat, post it to the public record before it takes effect, and give people who missed it a chance to object. Keep private only what must be private: security reports under embargo, code of conduct cases, and discussion of a maintainer candidate.

### Decline a Contribution

Some contributions will not fit, and leaving them open with no answer is worse than declining them. When you decline, thank the person, and say why it does not fit, with a link to the scope or roadmap it misses. Suggest another path if one exists (a plugin, or a smaller change you would accept), then close it. Every feature you accept is one you maintain for years.

## Failure Modes and Fixes

Public repositories fail in a few repeatable ways: the backlog grows with no answers, a check blocks honest contributors, a vulnerability report goes public, a license turns out to be wrong, or a secret ships in history. Each entry gives the symptom, the likely causes, the command that tells them apart and the fix.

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

Fix: name a weekly triage owner on a rotation, state a first-response target in `CONTRIBUTING.md`, and close what you will not do with a reason. If you run a stale bot, have it label and ask before it closes, and exempt anything labeled as a confirmed bug or security issue. Sort the pull request backlog with [the PR Review manual's triage steps](/docs/pr_review/#triage-a-backlog).

### The DCO Check Fails on a Pull Request

Symptom: the DCO status check fails and blocks the merge. Likely causes, most common first: one or more commits have no `Signed-off-by:` trailer; or the email in the sign-off does not match the commit's author email, for example because the contributor commits with a work address and signs off with a personal one.

Show each commit's author email next to its sign-off:

```console
$ git log --format='%h %ae | %(trailers:key=Signed-off-by,valueonly,separator=; )' origin/main..HEAD
```

A commit with nothing after the `|` has no sign-off. A commit whose two emails differ has a mismatch.

Fix: the contributor adds the sign-off and pushes again. The `git commit --amend` and `git rebase` commands below rewrite commits, so add `-S` to each if you sign commits and `commit.gpgsign` is not set; otherwise the rewritten commits lose their signatures. For only the last commit, amend it:

```console
$ git commit --amend --no-edit -s
```

For several commits, add the sign-off to every commit since `main`:

```console
$ git rebase --signoff origin/main
```

Rewritten commits replace the ones on the pull request branch, so push them with `--force-with-lease`, which refuses to overwrite commits that someone else pushed in the meantime:

```console
$ git push --force-with-lease
```

For an email mismatch, fix only the affected commits, and keep other contributors' authorship and sign-offs. List each commit since `main` with its author and its sign-off lines, and find the ones where they disagree:

```console
$ git log --format='%h %an <%ae>%n%(trailers:key=Signed-off-by)' origin/main..HEAD
```

Set the right address with `git config user.email <address>`. Start an interactive rebase and change `pick` to `edit` on each of your own commits that needs fixing:

```console
$ git rebase -i origin/main
```

At each stop, set the author to your corrected identity and add a matching sign-off. Use `--reset-author` only on commits you wrote yourself, because it replaces the author with the current committer:

```console
$ git commit --amend --no-edit --reset-author -s
```

Continue to the next stop, then push with `--force-with-lease` again:

```console
$ git rebase --continue
```

### A Vulnerability Report Arrives as a Public Issue

Symptom: someone opens a public issue that describes an exploitable flaw. Likely causes: private vulnerability reporting is off, `SECURITY.md` is missing or hard to find, or the issue template offers no security route.

Check whether private vulnerability reporting is on; the response is `{"enabled":true}` or `{"enabled":false}`:

```console
$ gh api repos/<owner>/<repo>/private-vulnerability-reporting
```

Fix: copy the details into a draft security advisory, then have an admin delete the public issue (a closed issue stays readable), and thank the reporter privately. Assume the details are already known and shorten your fix timeline. Then turn on private vulnerability reporting, link `SECURITY.md` from the README, and add a contact link that points to `SECURITY.md` in the issue template chooser (`.github/ISSUE_TEMPLATE/config.yml`).

### A Security Fix Leaks Before the Embargo Date

Symptom: a public commit, pull request or chat message describes the vulnerability before the agreed advisory date. Likely cause: the fix was developed on a public branch or discussed in a public issue. Fix: develop security fixes in the advisory's temporary private fork, and keep the merge to public `main` for the agreed date. If a leak has already happened, publish the advisory and the fix as soon as they are ready, instead of waiting for the original date.

### A Dependency's License Conflicts With Yours

Symptom: a downstream user or a scanner reports a GPL or AGPL dependency inside your permissive project, or a dependency with no license at all. Likely causes: a dependency added without a license check, or a transitive dependency that changed its license in a new version.

List the license GitHub's dependency graph concluded for each dependency:

```console
$ gh api repos/<owner>/<repo>/dependency-graph/sbom --jq '.sbom.packages[] | [.name, .licenseConcluded] | @tsv'
```

Fix: replace the dependency, move it behind a separate-process boundary you have documented, or pin to the last version under the compatible license. Add a license check to CI, so the next conflict fails a pull request instead of a release. Never relicense your project to absorb the conflict unless you hold the copyright to every line or have every contributor's agreement.

### GitHub Shows No License, or the Wrong One

Symptom: the repository page shows no license, or "Other". Likely causes: there is no `LICENSE` file at the root, or its text was edited so GitHub's detection no longer recognizes it.

Show the license GitHub detected:

```console
$ gh api repos/<owner>/<repo>/license --jq '.license.spdx_id'
```

`NOASSERTION` means GitHub found a file it could not match. Fix: restore the unmodified license text in `LICENSE` (see [Add the LICENSE, SPDX Headers and NOTICE Files](#add-the-license-spdx-headers-and-notice-files)), and put project-specific notices in `NOTICE` instead.

### A Secret Appears in Public History

Symptom: a scanner or a stranger finds a credential, token or internal hostname in a past commit. Likely cause: history was never scanned before the repository went public, or push protection was off.

Find every commit that added or removed the value, across all branches:

```console
$ git log --all --oneline -S '<leaked-value>'
```

Fix: revoke and rotate the secret first. Rewriting history does not remove a value that clones and mirrors already fetched. [The Secrets manual](/docs/secrets/#rotate-a-credential-without-an-outage) covers rotation. Then clean the history if you must ([the Git manual](/docs/git/#remove-a-secret-from-a-commit) shows how), and turn on secret scanning and push protection so GitHub refuses the next push that contains a secret.

### Release Signature Verification Fails

Symptom: `cosign verify-blob` fails on a release you signed in CI, and the error says the expected identity does not match the certificate. Likely causes, most common first: the `--certificate-identity` names a different Git ref than the one the workflow ran on (for example `refs/heads/main` instead of `refs/tags/<tag>`); the workflow file path or name differs; or the user downloaded a bundle from a different release.

Show the identity that actually signed the bundle (the URI in the certificate's subject alternative name). This needs OpenSSL; the LibreSSL build that ships with macOS does not support `-ext`:

```console
$ jq -r '.verificationMaterial.certificate.rawBytes' SHA256SUMS.sigstore.json | base64 -d | openssl x509 -inform DER -noout -ext subjectAltName
```

Fix: if the identity is the real release workflow at the real tag, correct the published verification command to match it. If the identity is anything else, do not trust the artifact: report it and investigate how a different workflow signed it.

### A pull_request_target Workflow Fails Before Any Job Starts

Symptom: since 2 December 2026, a workflow triggered by `pull_request_target` in a public repository fails with an error annotation and no job logs. Likely cause: GitHub's default rule blocks the event, and no Actions event policy allows it.

List the organization's Actions policies (this endpoint needs REST API version `2026-03-10` and organization admin rights):

```console
$ gh api -H "X-GitHub-Api-Version: 2026-03-10" /orgs/<org>/actions/policies
```

Fix: first ask whether the workflow needs `pull_request_target` at all; most can use `pull_request` instead. If it does, a repository or organization admin allows the event in an Actions event policy that targets that workflow file only, and checks the policy insights page to see which runs the policy blocked. A run that never started cannot be re-run, so push a new commit or close and reopen the pull request to trigger it again.

### Releases Stall When One Maintainer Is Away

Symptom: a fix is merged but no release ships for weeks. Likely cause: only one person can cut a release, holds the signing identity, or knows the steps. Fix: write the release process down, move signing into CI with keyless signing so no person holds the key, and name and train a second maintainer for every release-critical role.

### Push Protection Rejects a Push

Symptom: `git push` fails, and the remote's message says the push cannot contain secrets, naming the secret type, the commit and the path. Push protection found a credential in one of the commits you are pushing, not only in the last one. Nothing reached the remote, so the secret is not public, but it is in your local history.

List the commits you are trying to push, to find the one the message names:

```console
$ git log --oneline @{upstream}..HEAD
```

Fix: remove the secret from that commit before you push again; amending a later commit does not help, because the earlier commit still holds it. [Remove a Secret From a Commit](/docs/git/#remove-a-secret-from-a-commit) in the Git manual shows how for a local-only commit. If the value is real, rotate it anyway: it has been on your disk and possibly in other clones. Use the bypass link in the message only for a confirmed false positive or test value, because it records your reason with your name.

### A Ruleset Change Locks Maintainers Out

Symptom: after a ruleset edit, maintainers cannot merge, every push to `main` is refused, or a required check that no workflow produces blocks every pull request. Likely causes: a rule list that lost a rule or gained one by mistake; a required status check whose name does not match any job; or a bypass list that no longer holds the admins who fix such mistakes.

Show the rules that now apply to `main`:

```console
$ gh ruleset check main -R <owner>/<repo>
```

Fix: put back the copy you saved before the edit, keeping only the fields an update takes. Repository and organization admins can still edit rulesets while the rules block their pushes:

```console
$ jq '{name, target, enforcement, bypass_actors, conditions, rules}' ruleset-before.json | gh api -X PUT repos/<owner>/<repo>/rulesets/<ruleset-id> --input -
```

To test a ruleset change before you enforce it, set `"enforcement": "evaluate"` in the file. Evaluate mode, available only with GitHub Enterprise, records what the rules would have blocked on the rule insights page without blocking anything.

### Other Failures Covered Elsewhere

A signed commit that shows `unknown_key` or `bad_email` and a merge blocked by required checks on an out-of-date branch are review problems; [the PR Review manual's Failure Modes and Fixes section](/docs/pr_review/#failure-modes-and-fixes) owns their fixes. To judge a dependency bot's major version bump, see [Size a Major Version Bump](/docs/pr_review/#size-a-major-version-bump) in the same manual.

## Quick Reference

### Before You Make a Repository Public

Run this checklist before the first public push. People can read, clone and mirror a public repository the moment it is public, and you cannot recall what they took.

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
| Write the Apache-2.0 license text | `gh repo license view Apache-2.0 > LICENSE` |
| Sign off a commit | `git commit -s -m "<message>"` |
| Sign and sign off a commit | `git commit -S -s -m "<message>"` |
| Add a missing sign-off to the last commit | `git commit --amend --no-edit -s` |
| Add sign-offs to every commit since `main` | `git rebase --signoff origin/main` |
| List authors and sign-offs since `main` | `git log --format='%h %an <%ae>%n%(trailers:key=Signed-off-by)' origin/main..HEAD` |
| Fix your own author email and sign-off at a rebase stop | `git commit --amend --no-edit --reset-author -s` |
| Check a commit's signature | `git log -1 --show-signature` |
| Create a signed tag | `git tag -s <tag> -m "<tag>"` |
| Verify a tag's signature | `git tag -v <tag>` |
| Push a tag | `git push origin <tag>` |
| Create a release with generated notes | `gh release create <tag> --verify-tag --generate-notes` |
| Create a draft release | `gh release create <tag> --draft --verify-tag --generate-notes` |
| Upload assets to a release | `gh release upload <tag> <file>...` |
| Publish a draft release | `gh release edit <tag> --draft=false` |
| Verify a release attestation | `gh release verify <tag> -R <owner>/<repo>` |
| List a release's assets | `gh release view <tag> --json assets --jq '.assets[].name'` |
| Hash every release artifact | `(cd dist && sha256sum *) > SHA256SUMS` |
| Sign a manifest, keyless | `cosign sign-blob --yes --bundle <file>.sigstore.json <file>` |
| Verify a keyless signature | `cosign verify-blob --bundle <file>.sigstore.json --certificate-identity <identity> --certificate-oidc-issuer <issuer> <file>` |
| Check downloaded files against the manifest (assets and manifest in one directory) | `sha256sum --check --ignore-missing SHA256SUMS` |
| Verify build provenance | `gh attestation verify <file> --repo <owner>/<repo>` |
| Resolve a tag to its digest | `crane digest <registry>/<image>:<tag>` |
| List ruleset rules on `main` | `gh api repos/<owner>/<repo>/rules/branches/main` |
| Check `CODEOWNERS` errors | `gh api repos/<owner>/<repo>/codeowners/errors` |
| Turn on private reporting | `gh api -X PUT repos/<owner>/<repo>/private-vulnerability-reporting` |
| Is private reporting on? | `gh api repos/<owner>/<repo>/private-vulnerability-reporting` |
| Detected license | `gh api repos/<owner>/<repo>/license --jq '.license.spdx_id'` |
| Find commits that contain a value | `git log --all --oneline -S '<value>'` |
| Scan your checkout with Scorecard | `scorecard --local=. --show-details` |
| Scan the published repo with Scorecard | `GITHUB_AUTH_TOKEN=$(gh auth token) scorecard --repo=github.com/<owner>/<repo>` |
| Create a private repo from a local one | `gh repo create <owner>/<repo> --private --source . --remote origin --push` |
| Make a repository public | `gh repo edit <owner>/<repo> --visibility public --accept-visibility-change-consequences` |
| Public repos of an organization | `gh repo list <org> --visibility public --limit 200` |
| Register an SSH signing key | `gh ssh-key add <file>.pub --type signing` |
| Register a GPG key | `gh gpg-key add <key-id>.asc` |
| GitHub's verdict on a commit signature | `gh api repos/<owner>/<repo>/commits/<sha> --jq '.commit.verification'` |
| List releases | `gh release list -R <owner>/<repo>` |
| Download release assets | `gh release download <tag> -R <owner>/<repo> --pattern '<glob>'` |
| Verify a downloaded asset | `gh release verify-asset <tag> <file> -R <owner>/<repo>` |
| Require the release workflow | `gh attestation verify <file> --repo <owner>/<repo> --signer-workflow <owner>/<repo>/.github/workflows/release.yml` |
| List security advisories | `gh api repos/<owner>/<repo>/security-advisories` |
| Request a CVE | `gh api -X POST repos/<owner>/<repo>/security-advisories/<ghsa-id>/cve` |
| Community health score | `gh api repos/<owner>/<repo>/community/profile` |
| Rulesets on a repo | `gh ruleset list -R <owner>/<repo>` |
| All rules on a branch | `gh ruleset check main -R <owner>/<repo>` |
| Save a ruleset | `gh api repos/<owner>/<repo>/rulesets/<ruleset-id> > ruleset-before.json` |
| Replace a ruleset | `gh api -X PUT repos/<owner>/<repo>/rulesets/<ruleset-id> --input ruleset-new.json` |
| Squash merges only | `gh repo edit <owner>/<repo> --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false` |
| Labels | `gh label list`, `gh label create <name> --color <hex>`, `gh label clone <owner>/<repo>` |
| Starter issues | `gh issue list --label "good first issue"` |
| Close an issue as not planned | `gh issue close <n> --reason "not planned" --comment "<why>"` |
| Default token permissions | `gh api repos/<owner>/<repo>/actions/permissions/workflow` |
| Turn on code scanning default setup | `gh api -X PATCH repos/<owner>/<repo>/code-scanning/default-setup -f state=configured` |
| Open code scanning alerts | `gh api --paginate "repos/<owner>/<repo>/code-scanning/alerts?state=open&per_page=100"` |
| Dismiss a code scanning alert | `gh api -X PATCH repos/<owner>/<repo>/code-scanning/alerts/<number> -f state=dismissed -f dismissed_reason="false positive"` |
| Turn on secret scanning and push protection | `gh repo edit <owner>/<repo> --enable-secret-scanning`, then `--enable-secret-scanning-push-protection` |
| Open secret scanning alerts | `gh api --paginate "repos/<owner>/<repo>/secret-scanning/alerts?state=open"` |
| Turn on Dependabot alerts and updates | `gh api -X PUT repos/<owner>/<repo>/vulnerability-alerts`, `gh api -X PUT repos/<owner>/<repo>/automated-security-fixes` |
| Open Dependabot alerts | `gh api --paginate "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100"` |
| Direct collaborators and roles | `gh api --paginate "repos/<owner>/<repo>/collaborators?affiliation=direct"` |

## Sources

- [Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0): patent grant, patent termination, and the section 4(d) `NOTICE` conditions.
- [GNU Affero General Public License v3.0](https://www.gnu.org/licenses/agpl-3.0.html): the remote network interaction clause.
- [GNU GPL FAQ](https://www.gnu.org/licenses/gpl-faq.html): when linked and separate programs form one work, and why private modifications need not be published.
- [Developer Certificate of Origin](https://developercertificate.org): the DCO 1.1 text.
- [DCO GitHub App](https://github.com/dcoapp/app): the sign-off check and its author email match.
- [Semantic Versioning 2.0.0](https://semver.org) and [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/): version and commit message rules, including major version zero.
- [Git documentation: git-rebase](https://git-scm.com/docs/git-rebase) and [git-commit](https://git-scm.com/docs/git-commit): `--signoff`, `--amend` and `-S`.
- [Sigstore documentation](https://docs.sigstore.dev): keyless signing and `cosign verify-blob`.
- [SLSA v1.2 Build track](https://slsa.dev/spec/v1.2/build-track-basics): build levels L0 to L3.
- [GitHub: immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases): locked assets, protected tags, release attestations.
- [GitHub: available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets): rule names used for `main`.
- [GitHub: about code owners](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners): file locations and last-match precedence.
- [GitHub: creating a default community health file](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file): supported files, locations and organization defaults.
- [GitHub: configuring private vulnerability reporting](https://docs.github.com/en/code-security/security-advisories/working-with-repository-security-advisories/configuring-private-vulnerability-reporting-for-a-repository): private reports and advisories.
- [GitHub REST API: private vulnerability reporting](https://docs.github.com/en/rest/repos/repos#enable-private-vulnerability-reporting-for-a-repository): the enable and check endpoints.
- [GitHub: managing Actions settings for a repository](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository): fork approval options and defaults.
- [GitHub changelog: pull_request_target blocked by default December 2](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2): the default event rule for public repositories.
- [GitHub changelog: safer pull_request_target defaults for actions/checkout](https://github.blog/changelog/2026-06-18-safer-pull_request_target-defaults-for-github-actions-checkout): `allow-unsafe-pr-checkout`.
- [GitHub changelog: pull_request_target and environment branch protection changes](https://github.blog/changelog/2025-11-07-actions-pull_request_target-and-environment-branch-protections-changes/): workflow source from the default branch.
- [GitHub REST API: Actions policies](https://docs.github.com/en/rest/actions/policies): listing event policies.
- [OpenSSF Scorecard](https://github.com/ossf/scorecard): checks and command-line flags.
- [OpenSSF Best Practices badge](https://www.bestpractices.dev): self-certification criteria and levels.
- [CNCF sandbox](https://github.com/cncf/sandbox), [CNCF incubation application](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-incubation-application.md) and [graduation application](https://github.com/cncf/toc/blob/main/.github/ISSUE_TEMPLATE/template-graduation-application.md): maturity criteria.
- [GitHub CLI manual](https://cli.github.com/manual/): `gh release`, `gh repo license`, `gh attestation` and `gh api`.
- [gh repo](https://cli.github.com/manual/gh_repo), [gh ruleset](https://cli.github.com/manual/gh_ruleset), [gh label](https://cli.github.com/manual/gh_label), [gh issue](https://cli.github.com/manual/gh_issue), [gh ssh-key](https://cli.github.com/manual/gh_ssh-key) and [gh gpg-key](https://cli.github.com/manual/gh_gpg-key): repository settings, ruleset inspection, labels, issues and signing keys.
- [GitHub REST API: repository rulesets](https://docs.github.com/en/rest/repos/rules): reading, creating and replacing rulesets.
- [GitHub: about rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets): enforcement statuses, including evaluate mode.
- [GitHub REST API: repository security advisories](https://docs.github.com/en/rest/security-advisories/repository-advisories): listing, publishing and requesting a CVE.
- [GitHub REST API: community profile](https://docs.github.com/en/rest/metrics/community): the health percentage and the files it checks.
- [GitHub REST API: GitHub Actions permissions](https://docs.github.com/en/rest/actions/permissions): the default `GITHUB_TOKEN` permissions and pull request approval setting.
- [GitHub REST API: code scanning](https://docs.github.com/en/rest/code-scanning/code-scanning): default setup, alerts, dismissal reasons, analyses and token scopes.
- [GitHub REST API: secret scanning](https://docs.github.com/en/rest/secret-scanning/secret-scanning): alerts, locations and resolutions.
- [GitHub: about push protection](https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection): what a blocked push means and the bypass record.
- [GitHub REST API: Dependabot alerts](https://docs.github.com/en/rest/dependabot/alerts) and [repositories](https://docs.github.com/en/rest/repos/repos#enable-vulnerability-alerts): alerts, dismissal reasons, and turning on alerts and security updates.
- [GitHub REST API: collaborators](https://docs.github.com/en/rest/collaborators/collaborators): listing by affiliation and removing access.
- [GitHub REST API: commits](https://docs.github.com/en/rest/commits/commits): the `verification` object on each commit.

Checked and current as of 9 December 2026.

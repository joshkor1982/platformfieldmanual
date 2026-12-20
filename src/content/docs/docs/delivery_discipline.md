---
title: "Delivery Discipline Field Manual"
description: "The baseline below which you are not doing continuous delivery: trunk-based development, one pipeline as the only path to production, immutable artifacts, rollback on demand, and shipping each change with the test that would catch its failure. Plus how to keep the rules honest on regulated and disconnected systems."
sidebar:
  label: "Delivery Discipline"
  order: 78
---

Download the [Delivery Discipline PDF](/field-manuals/delivery_discipline.pdf) for offline use, the [EPUB](/field-manuals/epub/delivery_discipline.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#delivery-discipline-field-manual).

## About This Manual

This manual is about the discipline of continuous delivery, not the tools that run it. The [CI/CD Pipelines Field Manual](/docs/pipelines/) shows you how to write a pipeline in GitHub Actions or Tekton; this one tells you what that pipeline has to do before you can honestly say you deliver continuously. It is short on purpose. The whole point of a baseline is that you can check it: a practice is either in place or it is not. The one hands-on part, [Check a Change Before You Publish It](#check-a-change-before-you-publish-it), gives the commands for the checks you run yourself: reading your staged diff, dry runs, the pipeline's gates run locally, and proving that a download or your own release is the one you meant.

Read it when a team claims to "do CD" and you want to know whether that is true, when you are setting up delivery for a new platform, or when a delivery rule you inherited does not fit a regulated or disconnected system and you need to know which part of it is load-bearing.

## Purpose and Scope

Two terms get blurred, so separate them first. **Continuous integration** is about getting work together safely and often. **Continuous delivery** is about getting that work to production safely and in one standard way. A team can do the first and not the second. Neither is a tool you install; both are a set of habits a pipeline enforces.

This manual adopts [MinimumCD](https://minimumcd.org/) as its working baseline. Use its checklist to make gaps visible: instead of debating whether a team "really" does CD, check each item, and treat each unchecked item as work to do. Where this manual adapts an item for slow validation or disconnected operation, record the reason for the adaptation.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/delivery_discipline-light.svg" alt="A change moving left to right through one path. A commit on the trunk carries its own test. A continuous-integration gate runs that test and a review; if it is red, all feature work stops until it is green. The one pipeline is the only route to every environment, and it decides releasability. It promotes a single immutable artifact, with configuration travelling beside it, into production. A rollback switch sits under production, available on demand, as long as the data contract allows the old version to read what the new one wrote." width="800" height="266" loading="lazy" />
  <img class="fig-d" src="/diagrams/delivery_discipline-dark.svg" alt="" aria-hidden="true" width="800" height="266" loading="lazy" />
  <figcaption>One path, left to right. The test travels in the commit, the CI gate stops the line when it is red, the pipeline is the only way to production, and rollback is a switch, not a rebuild. Nothing reaches an environment except through the pipeline.</figcaption>
</figure>

## The Baseline

Two short lists. If you cannot tick every line, name the gap and close it.

**Continuous integration.** You practice trunk-based development. Work integrates to the trunk at least daily. Automated tests run on a change before it merges, and again against the rest of the work on merge. A red main build stops all feature work until it is green. New work does not break work already delivered.

**Continuous delivery, on top of that.** The pipeline is the only way to deploy to any environment. The pipeline's verdict on releasability is final. Every artifact it produces meets your own definition of deployable. The artifact is immutable after commit, with no human edits downstream. Configuration deploys with the artifact rather than being applied by hand later. There is a production-like environment to test in. You can roll back on demand.

Trunk-based development is the branching rule that makes the integration list possible. Every change lands on the trunk, and any branch you cut comes from the trunk, returns to it within a day or two, and is deleted on merge. The long-lived branch is the exact thing the rule exists to prevent, because it hides divergence until the merge, when it is most expensive to fix.

## The Change Ships With Its Proof

One habit holds the baseline together: the test that would catch a change's failure ships in the same commit as the change, and is reviewed with it. Split them, and a later commit sails through a suite that no longer matches what the code is supposed to do, so a green run tells you only that nothing changed its mind, not that the behavior is correct. "We will add tests later" is usually "we will never add tests." Decide what proof a change needs before you write it, not after it breaks in production.

Read this narrowly. It means the checks needed to detect *this* change's failure modes, not every test in one commit. Run slow load or end-to-end suites separately when their run time requires it, and keep fast, relevant contract and integration checks in the change gate. State which failures the slower cadence can discover only after merge.

## Translate the Rules, Do Not Just Recite Them

The baseline is written for a connected, fast-moving team. On regulated and disconnected systems you keep the intent and adjust the letter. Three places need translation.

**Daily integration versus slow required validation.** Where a change must clear a review board, a long qualification, or hardware in the loop, you cannot always merge daily. Keep small batches integrated as often as your slowest mandatory check allows, behind flags, instead of a branch that lives for a quarter. The rule is against hidden divergence, not magic about the number one.

**One pipeline, with a break-glass.** "The pipeline is the only way to deploy" is right as a default and reckless as an absolute. A disconnected site will one day have no route back to the pipeline, and someone has to act. The rule you actually want is sharper: no undocumented, unlogged human deploys, ever, and the manual path for the bad day is itself written down, rehearsed, and audited. "A human can never touch it" and "a human can touch it only through a logged, rehearsed procedure" are different rules, and only the second survives contact with an island.

**Rollback on demand is a data contract, not a checkbox.** You can roll back code in seconds only if the old version can still read what the new one wrote. A green "rollback on demand" next to an irreversible migration is a lie you will discover at the worst time. Expand the schema in one release and contract it in a later one, so a rollback never lands on data the running code cannot read.

## Limits of the Delivery Baseline

The baseline keeps many bad changes from reaching production, but no pipeline detects every failure. Some appear only under real load, with real data, or through interactions between services. Pair prevention with canaries, alerts tied to user symptoms, and a rollback you can trigger in one step.

Measure both change-failure rate and time to restore service. Reducing one does not remove the need to improve the other.

State what your test environment represents and what it omits. For a fleet of edge sites, a canary slice of production can exercise conditions that staging cannot reproduce.

## Check a Change Before You Publish It

The baseline describes what the pipeline enforces. Some checks belong to you, before the pipeline ever sees the change, because once a commit is pushed to a shared or public repository you cannot take it back: a token, an internal host name or a home directory path in a pushed commit is published, even if the next commit removes it. Other checks belong to the moment you take in someone else's artifact, because an immutable artifact is only worth promoting if it is the one you meant. This section gives those checks as commands you run yourself. Each check reduces a risk; none replaces the pipeline's own gates.

### Read Your Own Staged Diff Before You Commit

The staged diff is exactly what the next commit will contain. Read it the way a reviewer would, and search it with tools for what eyes miss. A clean search proves the patterns you searched for are absent from the added lines; it does not prove the change is free of every secret or name, so pair it with a secret scanner.

Summarize what is staged: which files change, and by how many lines. A file you did not mean to touch shows up here:

```console
$ git diff --cached --stat
```

List only the staged file names, and look for files that should never be committed, such as `.env`, private keys or scratch files:

```console
$ git diff --cached --name-only
```

Search the added lines for IPv4 addresses and home directory paths. `-U0` drops context lines, and `grep '^+'` keeps only additions:

```console
$ git diff --cached -U0 | grep '^+' | grep -nE '([0-9]{1,3}\.){3}[0-9]{1,3}|/home/|/Users/'
```

Search the added lines for names that must not be published, such as internal host names, customer names or your own user name. Keep the list of names in your own notes, not in the repository:

```console
$ git diff --cached -U0 | grep '^+' | grep -niE '<name-1>|<name-2>'
```

Check for whitespace errors and leftover conflict markers. Git exits nonzero and names the line when it finds either:

```console
$ git diff --cached --check
```

Scan the commits that are not yet on the main branch for secrets. Gitleaks matches known token and key formats and exits 1 when it finds one:

```console
$ gitleaks git --no-banner --log-opts="origin/main..HEAD" .
```

Scan the working tree as files, including files Git does not track yet, with any finding's secret value hidden in the output:

```console
$ gitleaks dir --no-banner --redact .
```

### Rehearse the Change With a Dry Run

A dry run asks the tool what it would do, without doing it. It catches the change that would replace a database, open a firewall or delete a branch, while undoing it is still free. Every dry run has blind spots, listed with each command below: treat a clean dry run as a prediction, not a result. The [Testing manual](/docs/testing/#terraform-plan-checks) shows how to gate a plan with policy instead of reading it.

Save a Terraform plan to a file. The apply that follows can then use exactly this plan. A plan cannot see cloud rules that only reject a change at apply time, and it shows many values as `(known after apply)`:

```console
$ terraform plan -out=plan.tfplan
```

Run an Ansible playbook in check mode, with a diff of each file it would change. Tasks that run commands (`command`, `shell`) are skipped in check mode unless they set `creates` or `removes`, so a playbook built mostly from them predicts little. The [Ansible manual](/docs/ansible/) covers check mode:

```console
$ ansible-playbook -i <inventory> site.yml --check --diff
```

Compare a manifest with what is live in the cluster. `kubectl diff` exits 0 when nothing would change, 1 when something would, and above 1 on an error:

```console
$ kubectl diff -f <manifest>.yaml
```

Send a manifest through the API server's validation and admission without saving it. `--dry-run=server` catches schema errors and admission policy refusals that a client-side check cannot see:

```console
$ kubectl apply --dry-run=server -f <manifest>.yaml
```

See what a push would update on the remote, without sending anything. It catches a push to the wrong remote or the wrong branch:

```console
$ git push --dry-run origin <branch>
```

### Run the Gates the Pipeline Will Run, Locally

A red pipeline costs a round trip and someone else's attention. Run the same checks before you push, so the pipeline confirms what you already know. A local pass does not prove the pipeline will pass: the runner's tool versions and environment can differ, which is why the pipeline stays the authority. The [Testing manual](/docs/testing/#order-tests-in-ci-by-cost-and-speed) covers which checks belong in which stage.

Run Go's static checks:

```console
$ go vet ./...
```

Run the Go tests with the race detector and without the test cache. `-count=1` forces every test to run instead of reporting an earlier `(cached)` result:

```console
$ go test -race -count=1 ./...
```

Lint every shell script you changed:

```console
$ shellcheck <script>.sh
```

After you push and open a pull request, watch its checks to the end instead of refreshing a web page. `--fail-fast` stops watching at the first failure:

```console
$ gh pr checks <number> --watch --fail-fast
```

Watch one workflow run and take its result as the command's exit status, so a script can wait on it:

```console
$ gh run watch <run-id> --exit-status
```

### Prove a Download Is the One You Meant

Before you install a tool or promote an artifact you did not build, prove it is the file its publisher released. A checksum match proves the file is complete and matches the checksum file. It proves nothing about who wrote the checksum file: if an attacker can replace the download, they can replace the checksum beside it. A signature on the checksum file, or on the artifact, proves who published it. The [Cryptography manual](/docs/cryptography/) explains hashes and signatures, and the [Cosign and Sigstore Field Manual](/docs/cosign/) covers keyless signing.

Download the release file. `-fsSL` fails on HTTP errors, stays quiet, and follows redirects; `-O` keeps the file's own name:

```console
$ curl -fsSLO https://example.com/releases/<tool>-<version>-linux-amd64.tar.gz
```

Download the checksum file the publisher lists beside it:

```console
$ curl -fsSLO https://example.com/releases/SHA256SUMS
```

Check the download against it on Linux. `--ignore-missing` skips the lines for files you did not download; a pass prints `<file>: OK`:

```console
$ sha256sum --check --ignore-missing SHA256SUMS
```

Make the same check on macOS:

```console
$ shasum -a 256 --check --ignore-missing SHA256SUMS
```

When the publisher gives one hash on a web page instead of a file, compare it directly. The line must be the hash, two spaces, then the file name:

```console
$ echo "<sha256-hex>  <tool>-<version>-linux-amd64.tar.gz" | sha256sum --check
```

When the checksum file is signed with OpenPGP, inspect the publisher's public key before you trust it. `--show-keys` prints the key's fingerprint without importing it; compare the fingerprint with the one the publisher lists on its documentation site:

```console
$ gpg --show-keys --with-fingerprint <publisher-key>.asc
```

Import the key once the fingerprint matches:

```console
$ gpg --import <publisher-key>.asc
```

Verify the signature on the checksum file. A pass prints `Good signature from` followed by the publisher's name:

```console
$ gpg --verify SHA256SUMS.asc SHA256SUMS
```

When the publisher signs with Sigstore, verify the file against its bundle and the identity that must have signed it. Naming the identity and the issuer is what makes the check mean anything; any account can produce a valid signature of its own:

```console
$ cosign verify-blob --bundle <file>.sigstore.json --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/v<version>" --certificate-oidc-issuer https://token.actions.githubusercontent.com <file>
```

Verify a container image by digest in the same way, before you promote it:

```console
$ cosign verify --certificate-identity "https://github.com/<owner>/<repo>/.github/workflows/release.yml@refs/tags/v<version>" --certificate-oidc-issuer https://token.actions.githubusercontent.com registry.example.test/<app>@sha256:<digest>
```

For a file built by GitHub Actions with artifact attestations, verify that it was built in the repository you expect:

```console
$ gh attestation verify <file> --repo <owner>/<repo>
```

### Prove Your Own Release Is What You Meant to Ship

The same proof applies in the other direction, to what you publish. Check that your commits and tags carry valid signatures, that a binary was built from the commit you think, and that nothing private was compiled into it. Then download your own published release and verify it with the steps above, the way a user will.

Verify the signature on the latest commit. A pass names the key and says the signature is good:

```console
$ git verify-commit HEAD
```

Print the signature status in one character, which suits a quick check of several commits. `G` is a good signature; `N` means no signature:

```console
$ git log -1 --format='%h %G? %s'
```

Verify the signature on a release tag:

```console
$ git verify-tag v<version>
```

Read the build information embedded in a Go binary: the Go version, every module version, and the source revision it was built from. `vcs.modified=true` means it was built from a working tree with uncommitted changes:

```console
$ go version -m <binary>
```

Search a binary for text that must not ship in it, such as home directory paths, internal names or test addresses. The count must be 0:

```console
$ strings <binary> | grep -ciE '/home/|/Users/|<internal-name>'
```

## Failure Modes and Fixes

These symptoms show that part of the baseline has slipped.

### People Merge on a Red Main

The "red stops work" rule is the first one dropped under a deadline, and the cheapest to audit. Look at this month's merges and find the unrelated feature merges made while main was red. Exclude fixes and reverts intended to restore it. Unrelated feature work that continued through the failure shows that the stop rule is not being enforced, whatever the wiki says.

### The Same Version Behaves Differently Across Environments

Compare the deployed image digests first. If they differ, investigate a moved tag or a rebuild per environment: build once, pin the digest, and promote that one immutable artifact. If they match, compare configuration, secrets, the platform manifest selected from a multi-platform image, the runtime and external dependencies. A matching digest identifies the artifact, not the whole running environment. See the [Cosign and Sigstore Field Manual](/docs/cosign/) for signing those promotions.

### A Rollback Made Things Worse

The new version wrote data the old version cannot read. Separate code rollback from data recovery, and never ship an irreversible migration in the same release as the code that depends on it.

### Configuration Drifts Between Environments

Configuration is being applied by hand after deploy. Version environment-specific configuration and deploy it through the same reviewed pipeline as the immutable artifact. Record both the artifact digest and the configuration revision for each deployment.

### A Secret or Private Name Reached a Pushed Commit

Assume it is published, even if you push a fix a minute later: clones, forks, caches and the hosting service's own records can keep the old commit. Revoke or rotate the secret first, at its issuer, because removing it from history does not make it secret again. Then decide with the repository's owner whether to rewrite history. Close the gap with the checks in [Read Your Own Staged Diff Before You Commit](#read-your-own-staged-diff-before-you-commit), and add a secret scan to the pipeline so the next one fails the build.

## Quick Reference

| Claim | How to check it is true |
|---|---|
| We do CI | Trunk-based, daily integration, tests before and on merge, red stops work |
| We do CD | One pipeline is the only path, immutable artifact, config ships with it, rollback on demand |
| Our tests mean something | The catching test ships in the change's own commit, reviewed with it |
| We can roll back | The old version can read what the new one wrote (expand then contract) |
| Our pipeline is the only path | No unlogged human deploys; the break-glass path is written and rehearsed |
| Our test environment is realistic | You can state what it does and does not represent; a canary covers the rest |
| Nothing private is in this commit | The added lines of `git diff --cached` are searched for names, addresses and paths, and `gitleaks` finds nothing |
| This change does what we think | A dry run (`terraform plan`, `--check --diff`, `kubectl diff`, `--dry-run=server`) shows only the expected changes |
| This download is the publisher's | The checksum matches, and a signature from a key or identity you checked covers it |
| This release is what we meant to ship | Commits and tags verify, `go version -m` names the release commit, and the published files verify like a user's download |

## Sources

- [MinimumCD](https://minimumcd.org/) for the baseline definition of continuous integration and continuous delivery.
- The [DORA research program](https://dora.dev/) for why change-failure rate and time-to-restore are measured together, not one without the other.
- [git diff](https://git-scm.com/docs/git-diff), [git verify-commit](https://git-scm.com/docs/git-verify-commit), [git verify-tag](https://git-scm.com/docs/git-verify-tag), [git log pretty formats](https://git-scm.com/docs/pretty-formats) and [git push](https://git-scm.com/docs/git-push): `--cached`, `--check`, signature verification, `%G?` and `--dry-run`.
- [Gitleaks](https://github.com/gitleaks/gitleaks): the `git` and `dir` scan commands, `--log-opts`, `--redact` and the exit code on a finding.
- [Terraform plan](https://developer.hashicorp.com/terraform/cli/commands/plan) and [Ansible check mode](https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_checkmode.html): what a plan and check mode can and cannot predict.
- [kubectl diff](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_diff/) and [kubectl apply](https://kubernetes.io/docs/reference/kubectl/generated/kubectl_apply/): diff exit codes and server-side dry run.
- [gh pr checks](https://cli.github.com/manual/gh_pr_checks), [gh run watch](https://cli.github.com/manual/gh_run_watch) and [gh attestation verify](https://cli.github.com/manual/gh_attestation_verify): watching checks and verifying artifact attestations.
- [GnuPG manual](https://www.gnupg.org/documentation/manuals/gnupg/): `--show-keys`, `--with-fingerprint`, `--import` and `--verify`.
- [GNU coreutils, sha2 utilities](https://www.gnu.org/software/coreutils/manual/html_node/sha2-utilities.html): `sha256sum --check` and `--ignore-missing`.
- [Go command, go version](https://pkg.go.dev/cmd/go#hdr-Print_Go_version): `-m` and the embedded build information.
- The [CI/CD Pipelines Field Manual](/docs/pipelines/) for building the pipeline, the [Testing Field Manual](/docs/testing/) for the proof that ships with each change, and the [Cosign and Sigstore Field Manual](/docs/cosign/) for signing promoted artifacts.

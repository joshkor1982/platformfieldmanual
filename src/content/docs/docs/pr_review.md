---
title: "Reviewing Pull Requests Field Manual"
description: "Review a pull request by checking its claims yourself: triage a backlog, find work that already landed, test main plus the change, and size the blast radius before you approve."
sidebar:
  label: "PR Review"
  order: 101
---

Download the [PR Review PDF](/field-manuals/pr_review.pdf) for offline use, the [EPUB](/field-manuals/epub/pr_review.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#reviewing-pull-requests-field-manual).

## About This Manual

This manual shows you how to review pull requests on GitHub by checking every claim yourself, from the first pass over a backlog of dozens to a close read of one change. It covers the commands and the order to run them in; the team habits around review (how fast to respond, how to word a comment, when to pair instead) live in [the Software Teams manual](/docs/software_teams/), and setting up the repository's rules lives in [the Open Source Repos manual](/docs/open_source_repos/). You need everyday Git (see [the Git manual](/docs/git/)), the GitHub CLI signed in to an account that can read the repository, and `jq` (see [the jq and yq manual](/docs/jq_yq/)).

Commands were checked against **Git 2.56**, **GitHub CLI (`gh`) 2.106.1** (released 4 December 2026), **jq 1.8.2**, **gitleaks v8.30.1**, **Trivy v0.77.0** and **crane v0.22.1**, on 2026-12-09. Placeholders sit in angle brackets: `<owner>/<repo>` is a GitHub repository, `<n>` is a pull request number, `<sha>` is a commit ID, `<file>` is a path, `<base>` is the commit the pull request branched from.

## What a Review Is For

A pull request is a proposal to merge one branch (the **head**) into another (the **base**, usually `main`). GitHub shows the commits, the diff, the **checks** (CI jobs that ran on the head), and the **reviews** (each one an approval, a request for changes, or a comment, tied to the commit the reviewer saw). The repository's rules decide which checks are **required** and whose approval counts; a `CODEOWNERS` file names the people who must approve changes to particular paths.

A review answers one question: is this change still needed, and is it safe to merge into today's `main`? Everything a pull request shows you is a claim. The description says what the change does, a green check says some tests passed on some commit, and an approval says someone liked some version of the code. Each can be stale or wrong.

Here is a typical case. A pull request titled "fix: reject an empty config file" has green checks and one approval. Since it was opened, `main` has gained 40 commits, one of which fixed the same bug another way, and the author pushed a new commit after the approval. None of that shows on the pull request's front page; each fact takes one command to find. This manual gives you those commands and the order to run them in.

Two terms come up throughout. The **merge base** is the newest commit that `main` and the pull request branch share; the pull request's own changes are everything after it. The **merged tree** is what `main` will contain after the merge: today's `main` plus the change, which is not the same as the branch the checks ran on.

## The Review Loop

Review in this order. Each step can end the review early, so the cheap steps come first.

| Step | Question | Ends the review when |
| --- | --- | --- |
| 1. Intake | What does it claim, who reviewed which commit, what is red? | It is a draft nobody is working on |
| 2. Already on main? | Did this change, or an equivalent, land another way? | Yes: close it and cite the commit |
| 3. Still valid? | Does the problem still exist on today's `main`? | No: close it as stale |
| 4. Read the diff | Does the code do what the description claims? | A claim has no code behind it |
| 5. Test the merged tree | Do the repository's checks pass on `main` plus this change? | A check fails |
| 6. Blast radius | What restarts, migrates or breaks for other consumers? | The risk needs an owner's decision |
| 7. Security | Secrets, workflow triggers, new dependencies, images? | Any finding |
| 8. Verdict | Merge, fix, decide or close? | Always: write it down |

### Keep Five Rules

* Trust nothing you can check. "Tests pass" and "non-breaking" are claims. Run the tests, and find the code that makes "non-breaking" true.
* Review the merged result, not the branch. `main` has moved since the branch was cut, so a green branch can still break on merge.
* Read the tests before the code. They say what the author believes the change does, and a missing test shows you where to look.
* Know whose approval counts. `CODEOWNERS` and the branch rules decide who must approve a path.
* Write down what you did not run. "Not run: the ARM build" is a finding too.

### Review One Pull Request in Ten Minutes

This pass runs steps 1 to 5 with raw commands; later sections explain each one in depth.

Clone the repository; every later command runs inside the clone:

```console
$ gh repo clone <owner>/<repo>
```

Fetch `main` and every pull request head as local refs under `refs/pr/`:

```console
$ git fetch origin main '+refs/pull/*/head:refs/pr/*'
```

Read the description, state, checks summary and review decision:

```console
$ gh pr view <n> -R <owner>/<repo>
```

List each review with the commit it was made on:

```console
$ gh api repos/<owner>/<repo>/pulls/<n>/reviews --jq '.[] | [.submitted_at, .user.login, .state, .commit_id[0:10]] | @tsv'
```

Test-merge the pull request into `main` in memory, without touching your checkout; the command prints the tree the merge would produce:

```console
$ git merge-tree --write-tree origin/main refs/pr/<n>
```

Print `main`'s own tree; if the two IDs match, the merge changes nothing and the work is already on `main`:

```console
$ git rev-parse 'origin/main^{tree}'
```

Read the change from where it branched:

```console
$ git diff origin/main...refs/pr/<n>
```

Then build the merged tree and run the checks there, as [Test the Merged Tree](#test-the-merged-tree) shows.

:::tip
The three dots in `origin/main...refs/pr/<n>` diff from the merge base, so you see only the pull request's own changes. Two dots would also show everything `main` gained since, reversed.
:::

### Scripts Worth Writing

Once you review often, wrap the repeated sequences in small scripts on your `PATH`. The examples in this manual use the seven scripts below. Each one is listed in full in [The Scripts](#the-scripts) at the end of this manual. All of them are read-only: they read from GitHub and your local clone and never push, comment, or merge.

| Script | What it does | Built from |
| --- | --- | --- |
| `pr-sweep.sh` | Test-merges every open pull request and prints one row each | `gh pr list`, `git merge-tree`, `git rev-list --count` |
| `pr-overlap.sh` | Lists files touched by more than one open pull request | `git diff --name-only` per pull request |
| `pr-intake.sh` | One-screen summary: metadata, mergeability, reviews and their commits | `gh pr view --json`, the reviews API |
| `pr-superseded.sh` | Looks for the same work already on `main` | `git log`, `gh pr list --state merged --search`, `git grep` |
| `pr-merged-tree.sh` | Builds `main` plus the change in a worktree and prints its path | `git worktree add`, `git merge --no-commit` |
| `pr-regress.sh` | Runs the same checks on `main` and on the merged tree, side by side | Your test runners |
| `pr-probes.sh` | Runs every mechanical probe in [Run the Same Probes Every Time](#run-the-same-probes-every-time) | All of the above |

## Triage a Backlog

With the single-review loop in hand, scale it up. A backlog hides three kinds of pull request: ones already done another way, ones nobody needs any more, and ones still worth merging. Sort mechanically first, then spend your reading time on the third kind.

### List Open Pull Requests, Oldest First

```console
$ gh pr list -R <owner>/<repo> --state open --limit 1000 \
    --json number,createdAt,author,isDraft,title \
    --jq 'sort_by(.createdAt)[] | [.number, .createdAt[0:10], .author.login, .isDraft, .title] | @tsv'
```

Count them by author:

```console
$ gh pr list -R <owner>/<repo> --state open --limit 1000 --json author \
    --jq '.[].author.login' | sort | uniq -c | sort -rn
```

### Test-Merge Every Pull Request Against Main

`git merge-tree --write-tree` merges two commits in memory and prints the resulting tree. Run it for every open pull request and compare each result with `main`'s tree, as in the ten-minute review. A sweep script that does this for the whole backlog can print:

```console
$ pr-sweep.sh <owner>/<repo> | column -t -s$'\t'
PR  AGE  BEHIND  FILES  MAIN_TOUCHED  TEST_MERGE      TITLE
23  23   8       1      0             clean:1,+13,-5  docs: clarify the install steps
26  22   8       2      2             CONFLICT:2      fix(config): validate the listen address
40  8    7       2      2             NOOP            fix(deps): bump url to 2.5.9
```

| Column | What it tells you |
| --- | --- |
| `BEHIND` | Commits `main` gained since the branch was cut. Hundreds means the author wrote against a different codebase |
| `FILES` / `MAIN_TOUCHED` | How many of the pull request's files `main` has changed since. High overlap means re-read everything against today's code |
| `NOOP` | Merging changes nothing. Close it and cite where the work landed |
| `clean:F,+A,-D` | Merges cleanly and still changes F files, adding A lines and deleting D. Still a candidate |
| `CONFLICT:N` | Needs a rebase. Decide whether that is mechanical or a rewrite |

### Find Duplicates and Stacks

Two open pull requests that touch the same file are duplicates, a stack that must merge in order, or a future conflict. An overlap script can list them by file:

```console
$ pr-overlap.sh <owner>/<repo>
2	docs/install.md	#27 #23
2	Cargo.lock	#51 #40
```

Compare two suspected duplicates commit by commit:

```console
$ git range-diff origin/main..refs/pr/23 origin/main..refs/pr/27
```

Check whether one pull request is stacked on another; a head that contains another pull request's head builds on it:

```console
$ git merge-base --is-ancestor refs/pr/<lower> refs/pr/<upper> && echo stacked
```

### Sort Into Verdicts

| Verdict | Use when |
| --- | --- |
| Already on main | `NOOP`, or the supersession check finds the equivalent commit. Close and cite it |
| Stale | The code it changes is gone, a later design replaced it, or a draft has sat untouched for weeks. Close with the reason, or ask the author |
| Valid, ready | Still needed, merges cleanly, checks pass on the merged tree, right reviewers |
| Valid, needs work | Still needed; name the exact rebase, fix or test |
| Needs decision | A product or architecture call. State the question and your recommendation |

## Intake: Read the Claims Before the Code

For each pull request that survives triage, start by collecting what it claims and what GitHub already knows about it.

### Get the One-Screen Summary

An intake script collects the metadata and every review with its commit. One possible output:

```console
$ pr-intake.sh <owner>/<repo> <n>
== Metadata
fix(config): validate the listen address
author <author>   draft false   opened 2026-11-10   last activity 2026-11-28
main <- fix/listen-address at 5fff52ec81   +24/-3 in 2 files
mergeable CONFLICTING   state DIRTY   review APPROVED

== Reviews (a review on an older head may not cover the current code)
2026-11-18T13:29  <reviewer>  APPROVED  on 3a1c9e07b2
```

Compare the commit each review was made on with the current head. An approval on an older commit says nothing about what was pushed after it, unless the repository dismisses stale approvals on push.

### See Which Checks Are Required

List only the required checks and their state:

```console
$ gh pr checks <n> -R <owner>/<repo> --required
```

List the ruleset rules on `main`: required reviews, code owners, required checks, and whether stale reviews are dismissed on push. This endpoint returns ruleset rules only; [the Open Source Repos manual](/docs/open_source_repos/#repository-rules-and-codeowners) covers classic branch protection and what each rule means.

```console
$ gh api repos/<owner>/<repo>/rules/branches/main --jq '.[] | {type, parameters}'
```

### Read Why a Check Failed

A red check is not automatically the pull request's fault. Read the failing steps before you blame the change:

```console
$ gh run view <run-id> -R <owner>/<repo> --log-failed | tail -40
```

If the same check fails on `main` or on unrelated pull requests, the cause is the environment. List `main`'s recent runs:

```console
$ gh run list -R <owner>/<repo> --branch main --limit 10 \
    --json workflowName,conclusion,createdAt \
    --jq '.[] | [.createdAt[0:16], .workflowName, .conclusion] | @tsv'
```

### Check Every Commit Is Signed and Verified

GitHub checks each commit's signature and records a verification reason. List the reason for every commit in the pull request:

```console
$ gh api repos/<owner>/<repo>/pulls/<n>/commits \
    --jq '.[] | [.sha[0:10], .commit.author.email, .commit.verification.reason] | @tsv'
```

`valid` is the only good answer. `unsigned`, `unknown_key` and `bad_email` each name what the author must fix; [When It Breaks](#a-signed-commit-shows-bad_email-or-unknown_key) covers the last two.

### List the Claims

Write the description's claims as a short list: "fixes X", "non-breaking", "tests pass", "no runtime effect". Each one becomes a check in the next sections.

## Find Work That Already Landed

The first claim to test is that the change is still needed. A fix often lands twice: once in the pull request you are reading, and once in a later commit by someone who did not see it. A `NOOP` test merge proves it, but most duplicates are not byte-identical, so search.

### Run the Supersession Check

A supersession script combines the searches below. One possible output:

```console
$ pr-superseded.sh <owner>/<repo> <n>
== Commits on main since the PR's base that touch its files
b444a6f fix(install): verify the downloaded archive checksum (#43)

== Merged pull requests with words from this title
  #43  2026-11-27  fix(install): verify the downloaded archive checksum

== Added lines main already has (high = probably landed another way)
  3 of 3 distinctive added lines are already on main
```

All added lines on `main` plus a matching merged pull request means close it. None on `main` means the work is still outstanding.

### Search Main by Hand

Find the commit that added or removed a string:

```console
$ git log --oneline -S'<distinctive string>' origin/main
```

Find commits whose diff matches a pattern, which also catches edits:

```console
$ git log --oneline -G'<regex>' origin/main -- <file>
```

Record the merge base in a shell variable for the next commands:

```console
$ base=$(git merge-base origin/main refs/pr/<n>)
```

List what `main` did to the pull request's files since it branched:

```console
$ git log --oneline "$base..origin/main" -- $(git diff --name-only "$base" refs/pr/<n>)
```

Check whether a commit's patch already exists on `main` under another ID; a leading `-` means `main` has an equivalent patch:

```console
$ git cherry -v origin/main refs/pr/<n>
```

:::caution
A squash merge folds several commits into one new patch, so `git cherry` reports `+` (not on `main`) for work that did land. Trust the test merge and the added-lines count over `git cherry`.
:::

Search merged pull requests by keyword:

```console
$ gh pr list -R <owner>/<repo> --state merged --search "<keywords>" --limit 10
```

### Check the Problem Still Exists

The pull request may be unneeded even if nothing replaced it, because the code it fixes was deleted. Check that each file it modifies still exists on `main`:

```console
$ git diff --name-only --diff-filter=M origin/main...refs/pr/<n> |
    while read -r f; do git cat-file -e "origin/main:$f" 2>/dev/null || echo "gone: $f"; done
```

Reproduce the bug on `main` when it is cheap: run the pull request's new test against `main`'s code, as [Prove the Test Fails Without the Fix](#prove-the-test-fails-without-the-fix) shows. A test that passes on `main` shows the bug is already fixed there.

## Read the Diff Against the Code

Once you know the change is still needed, read what it does. A diff shows the lines that changed; a review asks what those lines do in the code around them, and to everything that calls them.

### Start With the Shape

```console
$ git diff --stat origin/main...refs/pr/<n>
```

Sort the files into risky and plain: code, CI workflows, infrastructure, configuration, migrations, generated files and security paths get a close read; prose gets a skim.

### Read the Tests First

Show only test files (a pathspec `*` matches across directories):

```console
$ git diff origin/main...refs/pr/<n> -- '*test*'
```

Ask: does a test fail without the fix? Does it test the failure the description names, or only the happy path? [The Testing manual](/docs/testing/) covers what a good test proves.

### Read Whole Functions, Not Hunks

`-W` widens each hunk to the whole function it sits in:

```console
$ git diff -W origin/main...refs/pr/<n> -- <file>
```

Show moved code in its own colors, so a move does not look like a rewrite:

```console
$ git diff --color-moved=zebra origin/main...refs/pr/<n>
```

Show word-level changes in configuration and prose:

```console
$ git diff --word-diff=color origin/main...refs/pr/<n> -- <file>
```

Open the file as it is on the pull request's head:

```console
$ git show refs/pr/<n>:<file> | less
```

### Find Every Caller

For each function, flag, setting or field the change touches, find who uses it on `main`:

```console
$ git grep -n '<symbol>' origin/main
```

Match whole words only, so `<symbol>` does not also match longer names:

```console
$ git grep -nw '<symbol>' origin/main
```

A renamed or removed symbol with callers left on `main` is a break. A new field with no reader is harmless, and that is worth stating.

:::note
Do not rely on `\b` in `git grep -E` patterns: support depends on the platform's regex library, and with the system Git on macOS it silently matches nothing. Use `-w`, or `-P` for Perl-compatible patterns.
:::

### See What Main Changed Under It

A clean merge can still combine two changes into a broken one, or drop the pull request's edit into a file `main` no longer reads. Using the `base` variable from [Search Main by Hand](#search-main-by-hand), read the commits `main` made to a file since the branch was cut:

```console
$ git log -p "$base..origin/main" -- <file>
```

List files `main` deleted or renamed in the pull request's directories since it branched:

```console
$ git log --oneline --diff-filter=DR --name-status "$base..origin/main" -- <dir>
```

### See What Changed Since Your Last Review

After a force-push, fetch again to update `refs/pr/<n>`, then compare the old and new versions of the series. Your old head is in your reflog or your review notes:

```console
$ git range-diff origin/main <old-head> refs/pr/<n>
```

### Check Claims Against Code

For each claim on your list, find the line that makes it true and note `file:line`. A guard you cannot find does not exist.

| Claim | Look for |
| --- | --- |
| "never overwrites" | A check before the write, and a test that tries to overwrite |
| "idempotent" | A second run that changes nothing; run it twice |
| "behind a flag" | The flag's default, and every place that reads it |
| "non-breaking" | Every consumer of the changed interface, old and new values |
| "no runtime effect" | No image, configuration, template or unit file in the diff |

## Test the Merged Tree

Reading tells you what the code should do; running it tells you what it does. The pull request's checks ran on its branch. What ships is `main` plus the branch, so test that.

### Build Main Plus the Change

Add a worktree, a second checkout of the same repository in its own directory, at `main`:

```console
$ git worktree add --detach ../pr-<n>-merged origin/main
```

Change into it:

```console
$ cd ../pr-<n>-merged
```

Merge the pull request without committing, so nothing is recorded and commit signing never prompts:

```console
$ git merge --no-commit --no-ff refs/pr/<n>
```

On a conflict, `git status` lists the conflicted files; record them as a finding, then run `git merge --abort`.

### Run the Repository's Own Checks

Run what CI runs for the files the change touches. Read the workflow to find the exact commands:

```console
$ grep -n 'run:' .github/workflows/ci.yml | head -40
```

Typical checks by language follow. Run Go's static checks:

```console
$ go vet ./...
```

Run the Go tests:

```console
$ go test ./...
```

Run one Rust crate's tests against the committed lockfile:

```console
$ cargo test --locked -p <crate>
```

Run the Python tests under a path:

```console
$ python3 -m pytest <path> -q
```

Lint a shell script:

```console
$ shellcheck -S warning <script>.sh
```

Run generators in check mode; a generated file edited by hand is a finding:

```console
$ <generator> --check
```

### Separate Regressions From Old Failures

A failing test is not automatically the pull request's fault. Run the same checks on `main` and on the merged tree, and compare. A regression script can print:

```console
$ pr-regress.sh <n>
CHECK                     MAIN    MERGED  VERDICT
unittest api              PASS    PASS    ok
cargo test core           PASS    PASS    ok
```

Such a script picks checks from the touched files (a test runner per package or crate, a linter per script) and accepts your own command after `--`:

```console
$ pr-regress.sh <n> -- make check
```

| Main | Merged | Meaning |
| --- | --- | --- |
| PASS | FAIL | Regression: the pull request broke it |
| FAIL | FAIL | Already broken on `main`; not this pull request's fault |
| FAIL | PASS | The pull request fixes it |
| SKIPPED | SKIPPED | The tool is missing; install it, the result is unknown |

:::caution
A missing tool looks exactly like a failing test. Read the log behind every `FAIL` before you report it.
:::

### Prove the Test Fails Without the Fix

Put the pull request's test on `main`'s code. It should fail; if it passes, the test does not test the fix.

Add a worktree at `main`:

```console
$ git worktree add --detach ../pr-<n>-before origin/main
```

Change into it:

```console
$ cd ../pr-<n>-before
```

Copy in only the pull request's test file:

```console
$ git checkout refs/pr/<n> -- <path/to/test>
```

Then run that one test with the project's test runner.

### Clean Up

Return to the main clone, then remove each worktree you added (this deletes the worktree directory and any uncommitted changes in it):

```console
$ git worktree remove --force ../pr-<n>-merged
```

Clear stale worktree records:

```console
$ git worktree prune
```

Every review ends with a "Not run" line: the ARM build, the integration suite that needs hardware, the deploy. That line tells the next person where the risk still is.

## Check the Blast Radius

Passing checks say the code works; they do not say what happens to everything around it. Blast radius is what changes outside the diff when the pull request merges and deploys. Say it in one sentence before the verdict, even when the answer is "no runtime effect."

### Ask the Runtime Questions

| Question | Where to look |
| --- | --- |
| Does a container or service restart? | Image tags or digests, environment, compose files, unit files, templates |
| Does data migrate? | Schema versions, migration files, backfill scripts: dry-run default, idempotent, never overwrites, has a rollback |
| Do sessions, tokens or certificates change? | Identity, auth and crypto paths; anything that forces sign-in again |
| Does it reach other sites or environments? | Shared defaults versus per-site overrides; prove the scope |
| What does rollback cost? | A pin revert, a data restore, or a manual fix on every host |

Find whether a change touches deployable artifacts:

```console
$ git diff --name-only origin/main...refs/pr/<n> |
    grep -E 'Dockerfile|compose|\.service$|templates/|group_vars|values.*\.ya?ml|migrations?/'
```

### Find Settings Nobody Sets

A new version of a service may read settings your deployment does not provide, and refuse to start on its next rollout. Compare the setting names the new source reads with the names your deployment files set.

Collect every quoted `UPPER_SNAKE_CASE` name in the new source:

```console
$ git -C <service-repo> grep -hoE '"[A-Z][A-Z0-9]*_[A-Z0-9_]+"' <new-ref> -- <src-dir> | tr -d '"' | sort -u > new.txt
```

Collect every such name in your deployment files:

```console
$ git grep -hoE '[A-Z][A-Z0-9]*_[A-Z0-9_]+' origin/main -- <deploy-dir> | sort -u > set.txt
```

Print the names the source reads and the deployment never sets:

```console
$ comm -23 new.txt set.txt
```

Every name in the output either has a safe default in the code, or breaks the deployment. Run the same comparison for the old version; names only the new version reads are the ones to chase.

### Check CI Changes Twice

A workflow change can block every future pull request, or let bad code through. List the workflow files the pull request changes:

```console
$ git diff --name-only origin/main...refs/pr/<n> -- .github/workflows/
```

List the workflows that run from the default branch rather than from the pull request:

```console
$ grep -lE 'pull_request_target|workflow_run' .github/workflows/*.yml
```

:::caution
A `pull_request_target` or `workflow_run` workflow runs the default branch's copy of itself, not the pull request's. A green check on a pull request that edits such a workflow never ran the new version. Read those changes by hand.
:::

A pull request can also edit the checker that judges it. Read which script a workflow runs, and whether it is checked out from the pull request or from `main`:

```console
$ grep -nE 'run:|ref:|repository:' .github/workflows/<workflow>.yml
```

Then check whether the pull request changes that script:

```console
$ git diff --name-only origin/main...refs/pr/<n> | grep -F '<checker path>'
```

If the pull request changes the checker and the workflow runs the pull request's own copy of it, the check proves nothing about this pull request.

### Find the Owners

Find the `CODEOWNERS` lines that cover the changed paths:

```console
$ git show origin/main:.github/CODEOWNERS | grep -E '<changed path prefix>'
```

Confirm GitHub can parse the file; a nonzero count means some rules are silently ignored:

```console
$ gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors | length'
```

If the paths belong to another team, your approval will not satisfy the rule and should not. Route it to them.

### Check the Decision Records

If the repository keeps architecture decision records, check that the change does not contradict an accepted one, and that the one it follows has not been superseded:

```console
$ git grep -il '<topic>' origin/main -- docs/adr/
```

## Security and Dependencies

The last pass before the verdict looks for what an attacker, or an unlucky dependency, could bring in. The [Trivy manual](/docs/trivy/) covers dependency and image scanning in depth, and the [Cosign manual](/docs/cosign/) covers checking signatures.

### Scan the Commits for Secrets

Scan only the pull request's commits with gitleaks:

```console
$ gitleaks git --no-banner --log-opts="origin/main..refs/pr/<n>" .
```

### Read Workflow Changes for Privilege

Look for added lines with triggers and permissions that give pull request code a write token or secrets:

```console
$ git diff origin/main...refs/pr/<n> -- .github/workflows/ |
    grep -nE '^\+.*(pull_request_target|workflow_run|permissions|write-all|secrets\.|ref: .*head|allow-unsafe-pr-checkout)'
```

:::caution
`pull_request_target` together with a checkout of the pull request's head runs outside code with secrets. Current `actions/checkout` releases refuse that unless the step sets `allow-unsafe-pr-checkout`; treat that input in a diff as a blocker until someone justifies it.
:::

### Check a Pinned Action Is the Release It Claims

Dependency bots pin actions by commit SHA with the version in a comment. Confirm the tag points at that SHA:

```console
$ gh api repos/<action-owner>/<action>/git/ref/tags/<tag> --jq .object.sha
```

An annotated tag returns the tag object's SHA, not the commit's; if the result does not match, resolve the tag object with `gh api repos/<action-owner>/<action>/git/tags/<tag-object-sha> --jq .object.sha`.

### Trace a Dependency to Its Importer

Find why a Go module is in the build:

```console
$ go mod why -m <module>
```

Find what pulls a Rust crate in:

```console
$ cargo tree -i <crate> --depth 3
```

A vulnerable package that arrives through another project's dependency cannot be fixed with a version bump here. Name the upstream that must move.

### Compare an Image Before and After

When the pull request changes an image pin, compare the old and new images. Resolve a tag to its digest:

```console
$ crane digest <registry>/<image>:<tag>
```

Scan that digest for high and critical vulnerabilities (see [the Trivy manual](/docs/trivy/)):

```console
$ trivy image -q --scanners vuln --severity HIGH,CRITICAL <registry>/<image>@sha256:<digest>
```

Check the image's user and creation date, which a new build can change:

```console
$ crane config <registry>/<image>@sha256:<digest> | jq '{created, user: .config.User}'
```

### Size a Major Version Bump

A bump across a major version is a behavior change. Read the release notes, then count the source change between the two versions in the dependency's own repository:

```console
$ git diff --stat <old-tag> <new-tag> -- <path>
```

A "dependency bump" that brings thousands of lines of new behavior needs a runtime test, not only green CI.

## Run the Same Probes Every Time

The sections above each hold a probe: a cheap, mechanical check. Most review findings come from running all of them on every pull request, in the same order, whether or not you suspect anything. A probe script can run them in one pass and flag leads:

```console
$ pr-probes.sh <owner>/<repo> <n>
== 1. Does it still change anything? (test merge into main)
  [!] NOOP: merging changes nothing. The work is already on main.
== 3. Does every approval cover the current head?
  [!] approval on an older commit: <reviewer> approved 3a1c9e07b2
== 5. Did CI run the code it changes?
  [!] .github/workflows/policy-check.yml runs from main (pull_request_target or workflow_run): its new version did not run on this PR
```

Every `[!]` line is a lead, not a verdict. Read the code behind it, write down what you found, and keep the notes with the review.

| Finding | Signal | Probe |
| --- | --- | --- |
| Work already on main | A test merge leaves `main`'s tree unchanged; the added lines already exist on `main` | [Find Work That Already Landed](#find-work-that-already-landed) |
| Duplicate pull request | Two open pull requests touch the same files with similar titles | `pr-overlap.sh`, then `git range-diff` |
| Stacked pull request | One head contains another | `git merge-base --is-ancestor refs/pr/<a> refs/pr/<b>` |
| Stale approval | The approved commit is not the current head | The reviews API's `commit_id` |
| Description does not match the diff | "Test only" or "docs" with code or dozens of files; commits from someone else's branch | `git diff --stat`, `git log --oneline origin/main..refs/pr/<n>` |
| Green check that never ran the change | Edits to a `pull_request_target` workflow; skipped jobs; a test job that collected zero tests | [Check CI Changes Twice](#check-ci-changes-twice); `gh run view <id> --log \| grep -iE 'collected 0\|no test files'` |
| Test that does not test the fix | The new test also passes on `main`'s code | [Prove the Test Fails Without the Fix](#prove-the-test-fails-without-the-fix) |
| Check that can pass itself | The pull request edits the checker that judges it, and CI runs the pull request's copy | [Check CI Changes Twice](#check-ci-changes-twice) |
| Regression | A check passes on `main` and fails on the merged tree | [Separate Regressions From Old Failures](#separate-regressions-from-old-failures) |
| Semantic conflict | Clean merge, but `main` changed or moved what the change relies on | [See What Main Changed Under It](#see-what-main-changed-under-it) |
| Removed thing still used | A deleted function, file or setting still named on `main` | `git grep -nw <name> origin/main` |
| Pattern bug | A match that also hits longer words: `grep healthy` matches `unhealthy` | Feed it the near miss: `echo unhealthy \| grep -q healthy && echo matched` |
| Dangling reference | A path, document or record ID the change cites does not exist on `main` | `git cat-file -e origin/main:<path>` |
| Stale numbers in docs | Counts and versions in prose that `main` has since changed | Recount by hand: `ls .github/workflows/*.yml \| wc -l` |
| Two sources of truth | The same version or digest pinned in two places with no check that they match | `git grep -n '<value>' origin/main` |
| Environmental failure | The same check fails on `main`, or on unrelated pull requests | `gh run list --branch main --json workflowName,conclusion` |
| Upgrade that is really a feature | A version bump with thousands of changed lines or new required settings | [Size a Major Version Bump](#size-a-major-version-bump) |
| Rollout trap | A new default or required setting that refuses an existing installation on its next run | [Find Settings Nobody Sets](#find-settings-nobody-sets) |
| Unverified commit | Signature reason is not `valid` | [Check Every Commit Is Signed and Verified](#check-every-commit-is-signed-and-verified) |
| Abandoned work | Draft, no activity for weeks, author gone quiet | `gh pr view <n> --json updatedAt,isDraft` |

## Write the Verdict and the Comment

The probes and checks are done; now turn them into a decision the author can act on.

### Lead With the Outcome

Write the verdict in the first line: merge, merge after a fix, close, or a decision someone must make. Blockers come before suggestions, and optional points carry a `Nit:` prefix. Google's code review guide sets the bar for approval as a change that definitely improves the overall health of the code, even if it is not perfect, and asks for a first response within one business day; [the Software Teams manual](/docs/software_teams/#code-review-as-teaching) covers review as a team habit.

### Use This Template

```markdown
<Verdict in one sentence.>

**Verified**
- <What you ran, with the command and the count: "42 tests pass on main plus this change">
- <Claims you confirmed in code, with file:line>

**Blast radius**: <what restarts, migrates, or changes, or "no runtime effect">

**Blockers**
- <The exact fix needed>

**Suggestions** (your call)
- <Nits>

**Not run**: <what you did not test, and why>
```

Put the commands in a fenced block the author can copy. Use made-up fixture values such as `example.com` and `192.0.2.10`, never real hostnames, addresses or credentials.

### Close a Pull Request Kindly

Say why, and point at what replaced it:

```markdown
Closing this: <commit or #pr> landed the same fix on main on <date>, so this
branch no longer changes anything (a test merge into main is empty). Thanks
for the work; reopen if I have missed a difference.
```

### Merge Only When It Is Yours to Merge

Check mergeability and the review decision:

```console
$ gh pr view <n> -R <owner>/<repo> --json mergeable,mergeStateStatus,reviewDecision,headRefOid
```

Check which merge methods the repository allows:

```console
$ gh api repos/<owner>/<repo> --jq '{squash: .allow_squash_merge, merge: .allow_merge_commit, rebase: .allow_rebase_merge}'
```

Merge with the repository's method, and only if the head is still the commit you reviewed (`--match-head-commit` refuses the merge if someone pushed since):

```console
$ gh pr merge <n> -R <owner>/<repo> --squash --delete-branch --match-head-commit <sha>
```

Check that the alerts or issues it should close did close. For a dependency update, count the open Dependabot alerts:

```console
$ gh api "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100" --jq length
```

## When It Breaks

These are the failures reviewers hit most often, by what you see.

### A pull_request_target Workflow Fails Before Any Job Starts

Since 2 December 2026, GitHub blocks the `pull_request_target` event in public repositories by default unless an Actions event policy allows it; a blocked run fails with an error annotation and no job logs. The fix is a repository or organization setting, not a change to the pull request; [the Open Source Repos manual](/docs/open_source_repos/#a-pull_request_target-workflow-fails-before-any-job-starts) covers the policy and how to trigger the run again.

### A Signed Commit Shows bad_email or unknown_key

`bad_email` means the commit's author email is not an identity on the signing key as GitHub stores it; `unknown_key` means the key is not registered on the author's account at all. Compare the emails on the author's registered GPG keys with the commit.

List the key IDs and emails GitHub holds for the author:

```console
$ gh api users/<login>/gpg_keys --jq '.[] | {key_id, emails: [.emails[].email]}'
```

Show the commit's author email and signer:

```console
$ git log -1 --format='%ae %GS' <sha>
```

Fix: add the commit's email as an identity on the key locally, upload the updated key to GitHub, then re-sign the commits (for example with an interactive rebase that amends each one) and push them. GitHub stores each commit's verification when it is first pushed and keeps it, so fixing the key does not change the result for commits already pushed; only new, re-signed commits verify. For SSH signing keys, register the key as a signing key, not only as an authentication key.

### Merge Says "Required Status Checks Are Expected"

The branch is behind `main` and the rules require it to be up to date, so the required checks have not run on the new merge base.

Update the branch with `main`:

```console
$ gh pr update-branch <n> -R <owner>/<repo>
```

Wait for the required checks to finish:

```console
$ gh pr checks <n> -R <owner>/<repo> --watch --required
```

Then merge.

### An Approval Disappeared After a Push

The ruleset has **Dismiss stale pull request approvals when new commits are pushed**, or **Require approval of the most recent reviewable push**, and the author pushed after the approval. That is the rule working. Re-review the new commits with `git range-diff`, as in [See What Changed Since Your Last Review](#see-what-changed-since-your-last-review), then approve again.

### A Loop Over $files Runs Once

zsh, the default shell on macOS, does not split an unquoted variable on spaces, so a loop over `$files` sees one long word. Command substitution does split, so the simplest fix is to loop over the command directly:

```console
$ for f in $(git diff --name-only origin/main...refs/pr/<n>); do echo "$f"; done
```

When the list is already in a variable, split it explicitly with zsh's `${=name}` form:

```console
$ for f in ${=files}; do echo "$f"; done
```

### gh Refuses a Mix of --jq and --arg

`gh api --jq` takes a filter only and has no `--arg` option. Pipe the JSON to `jq` when you need variables:

```console
$ gh api repos/<owner>/<repo>/pulls/<n> | jq --arg x "<value>" '{x: $x, title}'
```

## Quick Reference

| Task | Command |
| --- | --- |
| Fetch every PR head | `git fetch origin main '+refs/pull/*/head:refs/pr/*'` |
| Backlog, oldest first | `gh pr list --state open --json number,createdAt,title --jq 'sort_by(.createdAt)[]'` |
| Reviews and their commit | `gh api repos/<owner>/<repo>/pulls/<n>/reviews --jq '.[] \| [.user.login, .state, .commit_id]'` |
| Test-merge one PR | `git merge-tree --write-tree origin/main refs/pr/<n>` |
| Main's tree, to compare | `git rev-parse 'origin/main^{tree}'` |
| Commits ahead of main by patch | `git cherry -v origin/main refs/pr/<n>` |
| Who added a string | `git log --oneline -S'<text>' origin/main` |
| PR's own changes | `git diff origin/main...refs/pr/<n>` |
| Size of the change | `git diff --stat origin/main...refs/pr/<n>` |
| Whole functions | `git diff -W origin/main...refs/pr/<n> -- <file>` |
| Moved code | `git diff --color-moved=zebra origin/main...refs/pr/<n>` |
| File on the PR head | `git show refs/pr/<n>:<file>` |
| Callers of a symbol | `git grep -nw '<symbol>' origin/main` |
| Main's changes under it | `git log -p <base>..origin/main -- <file>` |
| Changes since last review | `git range-diff origin/main <old-head> refs/pr/<n>` |
| Worktree at main | `git worktree add --detach ../pr-<n>-merged origin/main` |
| Merge without committing | `git merge --no-commit --no-ff refs/pr/<n>` |
| Required checks only | `gh pr checks <n> --required` |
| Why a check failed | `gh run view <run-id> --log-failed` |
| Ruleset rules on main | `gh api repos/<owner>/<repo>/rules/branches/main` |
| Commit verification | `gh api repos/<owner>/<repo>/pulls/<n>/commits --jq '.[].commit.verification.reason'` |
| Code owners | `git show origin/main:.github/CODEOWNERS` |
| Secrets in the commits | `gitleaks git --log-opts="origin/main..refs/pr/<n>" .` |
| Privileged triggers | `grep -lE 'pull_request_target\|workflow_run' .github/workflows/*.yml` |
| Action tag to SHA | `gh api repos/<o>/<a>/git/ref/tags/<tag> --jq .object.sha` |
| Go importer | `go mod why -m <module>` |
| Rust importer | `cargo tree -i <crate>` |
| Image digest | `crane digest <image>:<tag>` |
| Image scan | `trivy image -q --severity HIGH,CRITICAL <image>@<digest>` |
| Update a behind branch | `gh pr update-branch <n>` |
| Merge the reviewed head only | `gh pr merge <n> --squash --delete-branch --match-head-commit <sha>` |
| Remove a worktree | `git worktree remove --force <path>` |

## The Scripts

These are the seven scripts this manual uses. Each one runs inside a clone of the repository you review, uses `gh` for GitHub, and only reads: nothing here pushes, comments, approves, or merges. They run in bash on macOS and Linux.

You need bash, git 2.38 or later, and the GitHub CLI signed in. `pr-probes.sh` also needs `jq`.

Make a directory on your `PATH` for them:

```console
$ mkdir -p ~/bin
```

Save each script below into `~/bin` under its name, then make them executable:

```console
$ chmod +x ~/bin/pr-*.sh
```

### pr-sweep.sh

Test-merges every open pull request against `main` and prints one row each, oldest first. It needs git 2.38 or later for `git merge-tree --write-tree`:

```bash title="pr-sweep.sh"
#!/usr/bin/env bash
# pr-sweep.sh: one line per open pull request, oldest first, showing whether it
# still applies to main. Needs git 2.38 or later (merge-tree --write-tree).
#
#   pr-sweep.sh <owner>/<repo>        run inside a clone of that repository
#
# Columns: PR, age in days, commits main gained since the PR's base, files the
# PR touches, how many of those main has changed since, and the test merge:
#   NOOP           merging changes nothing: the work is already on main
#   clean:F,+A,-D  merges cleanly and would still change F files
#   CONFLICT:N     N conflict messages from the test merge
set -euo pipefail

repo="${1:?usage: pr-sweep.sh <owner>/<repo>}"
git fetch --quiet origin main '+refs/pull/*/head:refs/pr/*'
main=$(git rev-parse origin/main)
main_tree=$(git rev-parse "${main}^{tree}")
now=$(date +%s)

printf 'PR\tAGE\tBEHIND\tFILES\tMAIN_TOUCHED\tTEST_MERGE\tTITLE\n'
gh pr list -R "$repo" --state open --limit 1000 \
  --json number,createdAt,title \
  --jq 'sort_by(.createdAt)[] | [.number, .createdAt, .title] | @tsv' |
while IFS=$'\t' read -r n created title; do
  head="refs/pr/$n"
  git rev-parse --quiet --verify "$head" >/dev/null || continue
  created_s=$(date -j -u -f '%Y-%m-%dT%H:%M:%SZ' "$created" +%s 2>/dev/null ||
              date -u -d "$created" +%s)
  age=$(( (now - created_s) / 86400 ))
  base=$(git merge-base "$main" "$head")
  behind=$(git rev-list --count "$base..$main")
  files=$(git diff --name-only "$base" "$head")
  nfiles=$(printf '%s\n' "$files" | grep -c . || true)
  touched=0
  while IFS= read -r f; do
    [ -n "$f" ] || continue
    [ -n "$(git rev-list -1 "$base..$main" -- "$f")" ] && touched=$((touched + 1))
  done <<<"$files"
  if out=$(git merge-tree --write-tree "$main" "$head" 2>/dev/null); then
    tree=$(head -1 <<<"$out")
    if [ "$tree" = "$main_tree" ]; then
      result=NOOP
    else
      result="clean:$(git diff --shortstat "$main_tree" "$tree" |
        sed -E 's/ files? changed//; s/ insertions?\(\+\)//; s/ deletions?\(-\)//; s/ //g')"
    fi
  else
    result="CONFLICT:$(grep -c '^CONFLICT' <<<"$out" || true)"
  fi
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
    "$n" "$age" "$behind" "$nfiles" "$touched" "$result" "${title:0:60}"
done
```

### pr-overlap.sh

Lists every file that more than one open pull request touches, so you can spot duplicates and stacks:

```bash title="pr-overlap.sh"
#!/usr/bin/env bash
# pr-overlap.sh: which open pull requests touch the same files. Overlapping PRs
# are duplicates, a stack that must merge in order, or a future conflict.
#
#   pr-overlap.sh <owner>/<repo>               run inside a clone
set -euo pipefail

repo="${1:?usage: pr-overlap.sh <owner>/<repo>}"
git fetch --quiet origin main '+refs/pull/*/head:refs/pr/*'

gh pr list -R "$repo" --state open --limit 1000 --json number --jq '.[].number' |
while read -r n; do
  git rev-parse --quiet --verify "refs/pr/$n" >/dev/null || continue
  base=$(git merge-base origin/main "refs/pr/$n")
  git diff --name-only "$base" "refs/pr/$n" | sed "s/^/$n\t/"
done |
awk -F'\t' '
  { prs[$2] = prs[$2] ? prs[$2] " #" $1 : "#" $1; count[$2]++ }
  END { for (f in count) if (count[f] > 1) printf "%d\t%s\t%s\n", count[f], f, prs[f] }' |
sort -rn
```

### pr-intake.sh

Prints the one-screen summary you read before any code: metadata, reviews and the commit each one covers, checks, files, linked issues, and the body:

```bash title="pr-intake.sh"
#!/usr/bin/env bash
# pr-intake.sh: everything you need before reading a pull request's code, on
# one screen. Read-only.
#
#   pr-intake.sh <owner>/<repo> <pr-number>
set -euo pipefail

repo="${1:?usage: pr-intake.sh <owner>/<repo> <pr-number>}"
n="${2:?usage: pr-intake.sh <owner>/<repo> <pr-number>}"

echo "== Metadata"
gh pr view "$n" -R "$repo" \
  --json title,author,isDraft,createdAt,updatedAt,baseRefName,headRefName,headRefOid,mergeable,mergeStateStatus,reviewDecision,additions,deletions,changedFiles \
  --jq '"\(.title)
author \(.author.login)   draft \(.isDraft)   opened \(.createdAt[0:10])   last activity \(.updatedAt[0:10])
\(.baseRefName) <- \(.headRefName) at \(.headRefOid[0:10])   +\(.additions)/-\(.deletions) in \(.changedFiles) files
mergeable \(.mergeable)   state \(.mergeStateStatus)   review \(.reviewDecision // "none")"'

echo
echo "== Reviews (a review on an older head may not cover the current code)"
gh api "repos/$repo/pulls/$n/reviews" \
  --jq '.[] | "\(.submitted_at[0:16])  \(.user.login)  \(.state)  on \(.commit_id[0:10])"'

echo
echo "== Checks"
gh pr checks "$n" -R "$repo" 2>/dev/null |
  awk -F'\t' '{count[$2]++} $2 == "fail" {print "  FAIL " $1} END {for (s in count) printf "  %s %d\n", s, count[s]}' || true

echo
echo "== Files"
gh pr view "$n" -R "$repo" --json files \
  --jq '.files[] | "  +\(.additions)\t-\(.deletions)\t\(.path)"'

echo
echo "== Linked issues"
gh pr view "$n" -R "$repo" --json closingIssuesReferences \
  --jq '.closingIssuesReferences[] | "  #\(.number) \(.title)"'

echo
echo "== Body"
gh pr view "$n" -R "$repo" --json body --jq .body | head -60
```

### pr-superseded.sh

Checks whether a pull request's work already landed on `main`, by commit history, by similar merged titles, and by its added lines:

```bash title="pr-superseded.sh"
#!/usr/bin/env bash
# pr-superseded.sh: is this pull request's work already on main? Lists what main
# did to the same files since the PR branched, merged PRs with similar titles,
# and which of the PR's added lines main already contains. Read-only.
#
#   pr-superseded.sh <owner>/<repo> <pr-number>     run inside a clone
set -euo pipefail

repo="${1:?usage: pr-superseded.sh <owner>/<repo> <pr-number>}"
n="${2:?usage: pr-superseded.sh <owner>/<repo> <pr-number>}"
git fetch --quiet origin main "+refs/pull/$n/head:refs/pr/$n"
head="refs/pr/$n"
base=$(git merge-base origin/main "$head")

echo "== Commits on main since the PR's base that touch its files"
files=()
while IFS= read -r f; do files+=("$f"); done < <(git diff --name-only "$base" "$head")
git log --oneline --no-merges "$base..origin/main" -- "${files[@]}" | head -25

echo
echo "== Merged pull requests with words from this title"
title=$(gh pr view "$n" -R "$repo" --json title --jq .title)
words=$(sed -E 's/^[a-z]+(\([^)]*\))?!?: //' <<<"$title" | tr -c 'A-Za-z0-9-' ' ' |
  tr ' ' '\n' | awk 'length > 4' | head -4 | tr '\n' ' ')
gh pr list -R "$repo" --state merged --search "$words" --limit 10 \
  --json number,title,mergedAt --jq '.[] | "  #\(.number)  \(.mergedAt[0:10])  \(.title)"'

echo
echo "== Added lines main already has (high = probably landed another way)"
total=0; found=0
while IFS= read -r line; do
  [ "${#line}" -ge 25 ] || continue          # skip short, generic lines
  total=$((total + 1))
  if git grep -qF -- "$line" origin/main -- "${files[@]}" 2>/dev/null; then
    found=$((found + 1))
  fi
done < <(git diff "$base" "$head" | sed -n 's/^+[[:space:]]*//p' | grep -v '^++' | sort -u)
echo "  $found of $total distinctive added lines are already on main"
```

### pr-merged-tree.sh

Builds `main` plus the pull request in a throwaway worktree and prints the path. The merge is staged, not committed, so nothing asks you to sign:

```bash title="pr-merged-tree.sh"
#!/usr/bin/env bash
# pr-merged-tree.sh: build the tree you would get if the pull request merged
# into today's main, in a throwaway worktree, so you test what will actually
# ship. The merge is staged, not committed, so no signing prompt. Prints the
# worktree path. Remove it with:
#   git worktree remove --force <path>
#
#   pr-merged-tree.sh <pr-number> [<dir>]      run inside a clone
set -euo pipefail

n="${1:?usage: pr-merged-tree.sh <pr-number> [<dir>]}"
dir="${2:-${TMPDIR:-/tmp}/pr-$n-merged}"
git fetch --quiet origin main "+refs/pull/$n/head:refs/pr/$n"
git worktree add --quiet --detach "$dir" origin/main
if ! git -C "$dir" merge --quiet --no-ff --no-commit "refs/pr/$n" >/dev/null 2>&1; then
  echo "CONFLICT: the PR does not merge into main; conflicted files:" >&2
  git -C "$dir" diff --name-only --diff-filter=U >&2
  git -C "$dir" merge --abort
  git worktree remove --force "$dir"
  exit 1
fi
echo "$dir"
```

### pr-regress.sh

Runs the same checks on `main` and on the merged tree and compares them. It detects Go, Rust, Python, and shell checks from the touched files, or runs the command you pass after `--`:

```bash title="pr-regress.sh"
#!/usr/bin/env bash
# pr-regress.sh: run the same checks on main and on main plus the pull request,
# then compare. A check that fails only with the pull request is a regression.
# A check that fails on both was already broken; the pull request does not own
# it. Read-only on GitHub; builds two throwaway worktrees.
#
#   pr-regress.sh <pr-number>                       detect checks from the touched files
#   pr-regress.sh <pr-number> -- <command> [args]   run your own command on both trees
#
# Detected checks, one per touched area:
#   Go      go vet, then go test, for each touched package
#   Rust    cargo test --locked in each touched crate
#   Python  pytest in each touched directory that holds tests
#   Shell   shellcheck -S warning on each touched script
# Logs go to $TMPDIR/pr-<n>-regress/.
set -uo pipefail

n="${1:?usage: pr-regress.sh <pr-number> [-- <command>]}"
shift
custom=()
if [ "${1:-}" = "--" ]; then shift; custom=("$@"); fi

git fetch --quiet origin main "+refs/pull/$n/head:refs/pr/$n" || exit 1
work="${TMPDIR:-/tmp}/pr-$n-regress"
rm -rf "$work"; git worktree prune; mkdir -p "$work/logs"
git worktree add --quiet --detach "$work/main" origin/main
git worktree add --quiet --detach "$work/merged" origin/main
cleanup() { git worktree remove --force "$work/main"; git worktree remove --force "$work/merged"; }
trap cleanup EXIT
if ! git -C "$work/merged" merge --quiet --no-ff --no-commit "refs/pr/$n" >/dev/null 2>&1; then
  echo "CONFLICT: resolve the merge first; conflicted files:"
  git -C "$work/merged" diff --name-only --diff-filter=U
  exit 1
fi

# Build the list of checks: "label|directory|command".
checks=()
nearest() { # nearest ancestor directory of $2 (in tree $1) that holds file $3
  local d; d=$(dirname "$2")
  while :; do
    [ -f "$1/$d/$3" ] && { echo "$d"; return; }
    [ "$d" = "." ] && return 1
    d=$(dirname "$d")
  done
}
if [ "${#custom[@]}" -gt 0 ]; then
  checks+=("custom|.|${custom[*]}")
else
  changed=$(git -C "$work/merged" diff --cached --name-only --diff-filter=AMR origin/main)
  while IFS= read -r f; do
    case "$f" in
      *.go|*/go.mod|go.mod)
        mod=$(nearest "$work/merged" "$f" go.mod) || continue
        pkg=$(dirname "${f#"$mod"/}"); [ "$mod" = "." ] && pkg=$(dirname "$f")
        case "$f" in *go.mod) pkg=".";; esac
        checks+=("go vet $mod/$pkg|$mod|go vet ./$pkg/..." "go test $mod/$pkg|$mod|go test ./$pkg/...") ;;
      *.rs|*Cargo.toml|*Cargo.lock)
        crate=$(nearest "$work/merged" "$f" Cargo.toml) || continue
        checks+=("cargo test $crate|$crate|cargo test --locked -q") ;;
      *.py)
        dir=$(dirname "$f")
        if compgen -G "$work/merged/$dir/test_*.py" >/dev/null ||
           compgen -G "$work/merged/$dir/*_test.py" >/dev/null ||
           [ -d "$work/merged/$dir/tests" ]; then
          if python3 -m pytest --version >/dev/null 2>&1; then
            checks+=("pytest $dir|$dir|python3 -m pytest -q")
          else
            checks+=("unittest $dir|$dir|python3 -m unittest discover -s . -p 'test_*.py'")
          fi
        fi ;;
      *.sh)
        checks+=("shellcheck $f|.|shellcheck -S warning $f") ;;
    esac
  done <<<"$changed"
fi
if [ "${#checks[@]}" -eq 0 ]; then
  echo "No checks detected for the touched files. Pass one: pr-regress.sh $n -- <command>"
  exit 0
fi

log_of() { echo "$work/logs/$(printf '%s' "$1" | tr -c 'A-Za-z0-9' '_')-$2.log"; }
run() { # tree label dir command -> prints PASS, FAIL, SKIPPED or ABSENT; writes a log
  local tree=$1 label=$2 dir=$3 cmd=$4 log tool
  log=$(log_of "$label" "$tree")
  tool=${cmd%% *}
  if ! command -v "$tool" >/dev/null 2>&1; then echo "$tool is not installed" >"$log"; echo SKIPPED; return; fi
  if [ ! -d "$work/$tree/$dir" ]; then echo "ABSENT"; return; fi
  if (cd "$work/$tree/$dir" && bash -c "$cmd") >"$log" 2>&1; then echo PASS; else echo FAIL; fi
}

printf '%-50s %-7s %-7s %s\n' CHECK MAIN MERGED VERDICT
regressions=0
for c in $(printf '%s\n' "${checks[@]}" | sort -u | tr ' ' '\037'); do
  c=$(tr '\037' ' ' <<<"$c")
  IFS='|' read -r label dir cmd <<<"$c"
  before=$(run main "$label" "$dir" "$cmd")
  after=$(run merged "$label" "$dir" "$cmd")
  case "$before/$after" in
    PASS/PASS)   verdict="ok" ;;
    PASS/FAIL)   verdict="REGRESSION"; regressions=$((regressions + 1)) ;;
    ABSENT/FAIL) verdict="NEW CHECK FAILS"; regressions=$((regressions + 1)) ;;
    FAIL/PASS)   verdict="fixed by this PR" ;;
    FAIL/FAIL)   verdict="already failing on main" ;;
    ABSENT/PASS) verdict="new, passes" ;;
    SKIPPED/*)   verdict="not run: $(head -1 "$(log_of "$label" main)")" ;;
    *)           verdict="$before/$after" ;;
  esac
  printf '%-50s %-7s %-7s %s\n' "${label:0:50}" "$before" "$after" "$verdict"
  if [ "$after" = FAIL ]; then
    printf '%52s %s\n' "why:" "$(grep -v '^[[:space:]]*$' "$(log_of "$label" merged)" | tail -1 | cut -c1-90)"
  fi
done
echo "Logs: $work/logs"
[ "$regressions" -eq 0 ]
```

### pr-probes.sh

Runs the ten mechanical probes from [Run the Same Probes Every Time](#run-the-same-probes-every-time) and prints only what needs a human look. It also needs `jq`:

```bash title="pr-probes.sh"
#!/usr/bin/env bash
# pr-probes.sh: run the mechanical probes on one pull request and print only
# what needs a human look. Each probe is cheap; together they find most of
# what a careful reviewer finds before reading a line of code. Read-only.
#
#   pr-probes.sh <owner>/<repo> <pr-number>        run inside a clone
set -euo pipefail

repo="${1:?usage: pr-probes.sh <owner>/<repo> <pr-number>}"
n="${2:?usage: pr-probes.sh <owner>/<repo> <pr-number>}"
git fetch --quiet origin main "+refs/pull/$n/head:refs/pr/$n"
main=$(git rev-parse origin/main)
head=$(git rev-parse "refs/pr/$n")
base=$(git merge-base "$main" "$head")
flag() { printf '  [!] %s\n' "$*"; }
ok() { printf '  ok  %s\n' "$*"; }

pr_json=$(gh pr view "$n" -R "$repo" --json headRefOid,files,isDraft,updatedAt)
reviews=$(gh api "repos/$repo/pulls/$n/reviews")

echo "== 1. Does it still change anything? (test merge into main)"
if out=$(git merge-tree --write-tree "$main" "$head" 2>/dev/null); then
  if [ "$(head -1 <<<"$out")" = "$(git rev-parse "$main^{tree}")" ]; then
    flag "NOOP: merging changes nothing. The work is already on main."
  else
    ok "merges cleanly and still changes $(git diff --name-only "$main" "$(head -1 <<<"$out")" | wc -l | tr -d ' ') files"
  fi
else
  conflicted=$(git merge-tree --write-tree --name-only "$main" "$head" 2>/dev/null |
    sed -n '2,/^$/p' | grep . | tr '\n' ' ' || true)
  flag "conflicts with main in: $conflicted"
fi

echo "== 2. Has main moved under it?"
behind=$(git rev-list --count "$base..$main")
files=()
while IFS= read -r f; do files+=("$f"); done < <(git diff --name-only "$base" "$head")
moved=$(git log --oneline --no-merges "$base..$main" -- "${files[@]}" | wc -l | tr -d ' ')
if [ "$moved" -gt 0 ]; then
  flag "$behind commits behind; $moved of them touch this PR's files: read them (git log -p $base..origin/main -- <file>)"
else
  ok "$behind commits behind; none touch its files"
fi

echo "== 3. Does every approval cover the current head?"
stale=$(jq -r --arg h "$head" '.[] | select(.state == "APPROVED" and .commit_id != $h) | "\(.user.login) approved \(.commit_id[0:10])"' <<<"$reviews")
if [ -n "$stale" ]; then flag "approval on an older commit: $stale"; else ok "no stale approvals"; fi

echo "== 4. Is every commit signed and verified?"
bad=$(gh api "repos/$repo/pulls/$n/commits" --jq '.[] | select(.commit.verification.reason != "valid") | "\(.sha[0:10]) \(.commit.verification.reason)"')
if [ -n "$bad" ]; then flag "unverified: $bad"; else ok "all commits verified"; fi

echo "== 5. Did CI run the code it changes?"
for wf in $(printf '%s\n' "${files[@]}" | grep -E '^\.github/workflows/.*\.ya?ml$' || true); do
  if git show "$main:$wf" 2>/dev/null | grep -qE 'pull_request_target|workflow_run'; then
    flag "$wf runs from main (pull_request_target or workflow_run): its new version did not run on this PR"
  fi
done
skipped=$(gh pr checks "$n" -R "$repo" 2>/dev/null | awk -F'\t' '$2 == "skipping"' | cut -f1 | head -5 | tr '\n' ';' || true)
[ -n "$skipped" ] && flag "skipped checks (does a path filter hide a relevant job?): $skipped"

echo "== 6. Does it add or change a test?"
tests=$(printf '%s\n' "${files[@]}" | grep -ciE '(^|/)(tests?|spec)/|_test\.|test_|\.test\.' || true)
code=$(printf '%s\n' "${files[@]}" | grep -ciE '\.(go|rs|py|ts|js|sh|java|c|cc|cpp)$' || true)
if [ "$code" -gt 0 ] && [ "$tests" -eq 0 ]; then
  flag "$code code files changed and no test files: ask how it was verified"
else
  ok "$tests test files, $code code files"
fi

echo "== 7. Does it hand-edit a generated file?"
for f in "${files[@]}"; do
  marker=$(git show "$head:$f" 2>/dev/null | head -5 |
    grep -iE 'generated by|@generated|code generated|do not edit' | head -1 || true)
  [ -n "$marker" ] && flag "$f is generated ($(sed -E 's/^[^A-Za-z@]*//' <<<"${marker:0:70}")): rerun its generator and confirm the output matches"
done

echo "== 8. Does it remove something main still uses?"
removed=$(git diff "$base" "$head" |
  sed -nE 's/^-[[:space:]]*(pub )?(func|def|fn|function|class) +([A-Za-z_][A-Za-z0-9_]*).*/\3/p' | sort -u)
for sym in $removed; do
  if ! git diff "$base" "$head" | grep -qE "^\+.*(func|def|fn|function|class) +$sym\b"; then
    users=$(git grep -l -w "$sym" "$main" 2>/dev/null | grep -vxFf <(printf '%s\n' "${files[@]/#/$main:}") | head -3 | tr '\n' ' ' || true)
    [ -n "$users" ] && flag "removes $sym, still referenced on main in: $users"
  fi
done
while IFS= read -r gone; do
  [ -n "$gone" ] || continue
  refs=$(git grep -l -F "$(basename "$gone")" "$main" 2>/dev/null | head -3 | tr '\n' ' ' || true)
  [ -n "$refs" ] && flag "deletes $gone, its name still appears on main in: $refs"
done < <(git diff --name-only --diff-filter=D "$base" "$head")

echo "== 9. Does it touch deployable or privileged paths?"
printf '%s\n' "${files[@]}" | grep -E 'Dockerfile|compose|\.service$|templates/|group_vars|migrations?/|CODEOWNERS|\.github/workflows/' |
  sed 's/^/  [?] review blast radius: /' || ok "no deploy, migration or CI paths"

echo "== 10. Is it abandoned?"
jq -r '"  draft \(.isDraft), last activity \(.updatedAt[0:10])"' <<<"$pr_json"
```

## Sources

- [GitHub CLI manual](https://cli.github.com/manual/): `gh pr`, `gh run`, `gh api` and their flags.
- [Git documentation](https://git-scm.com/docs): `git merge-tree`, `git range-diff`, `git cherry`, `git worktree` and `git grep`.
- [GitHub REST API: pull request reviews](https://docs.github.com/en/rest/pulls/reviews): the `commit_id` on each review.
- [GitHub REST API: repository rules](https://docs.github.com/en/rest/repos/rules): rules for a branch, rulesets only.
- [GitHub: available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets): stale approval dismissal, most recent push approval, up-to-date branches.
- [GitHub: about commit signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification): verification reasons and persistent verification.
- [GitHub changelog: pull_request_target blocked by default December 2](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2): the default event rule.
- [GitHub changelog: safer pull_request_target defaults for actions/checkout](https://github.blog/changelog/2026-06-18-safer-pull_request_target-defaults-for-github-actions-checkout): `allow-unsafe-pr-checkout`.
- [Google engineering practices: the standard of code review](https://google.github.io/eng-practices/review/reviewer/standard.html) and [speed of code reviews](https://google.github.io/eng-practices/review/reviewer/speed.html): the approval bar, `Nit:` and the one-business-day response.
- [gitleaks](https://github.com/gitleaks/gitleaks): the `git` scan mode and `--log-opts`.
- [Trivy documentation](https://trivy.dev): image scanning flags.
- [crane (go-containerregistry)](https://github.com/google/go-containerregistry/blob/main/cmd/crane/doc/crane.md): `crane digest` and `crane config`.

Checked and current as of 9 December 2026.

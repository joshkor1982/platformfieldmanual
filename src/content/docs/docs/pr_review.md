---
title: "Reviewing Pull Requests Field Manual"
description: "Triage a backlog, find work that already landed, test the merged tree, and check blast radius before you approve."
sidebar:
  label: "PR Review"
  order: 52
---

## About This Manual

A review answers one question: is this change still needed, and is it safe to merge into today's main? A pull request's description, its green checks, and an earlier approval are claims. This manual shows you how to check each one yourself, from the first pass over a backlog to an expert read of one pull request.

Commands match **Git 2.55**, the **GitHub CLI (`gh`) 2.106.1**, **jq 1.8.2**, **gitleaks v8.30.1**, **Trivy v0.77.0**, and **crane v0.22.1**, checked current as of 9 December 2026. Placeholders sit in angle brackets: `<owner>/<repo>` is a GitHub repository, `<n>` is a pull request number, `<sha>` is a commit ID, `<file>` is a path, `<base>` is the commit the pull request branched from.

A handful of named scripts (`pr-sweep.sh`, `pr-intake.sh`, `pr-superseded.sh`, `pr-merged-tree.sh`, `pr-probes.sh`, `pr-regress.sh`, `pr-overlap.sh`) appear throughout as shorthand for a sequence of the raw commands this manual gives you. Write them once, in whatever language you like, save them on your `PATH`, and the one-liners under each heading are what they wrap. None of them write anything; they only read from GitHub and your local clone.

## Quick Start: The Review Loop

Review in this order. Each step can end the review early, so the cheap steps come first.

| Step | Question | Ends the review when |
| --- | --- | --- |
| 1. Intake | What does it claim, who reviewed which commit, what is red? | It is a draft nobody is working on |
| 2. Already on main? | Did this change, or an equivalent, land another way? | Yes: close it and cite the commit |
| 3. Still valid? | Does the problem still exist on today's main? | No: close it as stale |
| 4. Read the diff | Does the code do what the description claims? | A claim has no code behind it |
| 5. Test the merged tree | Do the repository's gates pass on main plus this change? | A gate fails |
| 6. Blast radius | What restarts, migrates, or breaks for other consumers? | The risk needs an owner's decision |
| 7. Security | Secrets, workflow triggers, new dependencies, images? | Any finding |
| 8. Verdict | Merge, fix, decide, or close? | Always: write it down |

### Keep Five Rules

* Trust nothing you can check. "Tests pass" and "non-breaking" are claims. Run the tests, and find the code that makes "non-breaking" true.
* Review the merged result, not the branch. Main has moved since the branch was cut, so a green branch can still break on merge.
* Read the tests before the code. They say what the author believes the change does, and a missing test shows you where to look.
* Know whose approval counts. `CODEOWNERS` decides who must approve a path.
* Write down what you did not run. "Not run: the ARM build" is a finding too.

### Review One Pull Request in Ten Minutes

Get a clone and fetch every pull request head as a local ref:

```console
$ gh repo clone <owner>/<repo> && cd <repo>
$ git fetch origin main '+refs/pull/*/head:refs/pr/*'
```

Read the one-screen summary:

```console
$ pr-intake.sh <owner>/<repo> <n>
```

Check whether the work already landed:

```console
$ pr-superseded.sh <owner>/<repo> <n>
```

Read the change from where it branched:

```console
$ git diff origin/main...refs/pr/<n>
```

Build main plus the change, then run the gates there:

```console
$ cd "$(pr-merged-tree.sh <n>)"
```

:::tip
The three dots in `origin/main...refs/pr/<n>` diff from the merge base, so you see only the pull request's own changes. Two dots would also show everything main gained since, reversed.
:::

## The Probes: Find What Others Miss

Most review findings are not insights. They come from cheap, mechanical probes run on every pull request, in the same order, whether or not you suspect anything.

```console
$ pr-probes.sh <owner>/<repo> <n>
== 1. Does it still change anything? (test merge into main)
  [!] NOOP: merging changes nothing. The work is already on main.
== 3. Does every approval cover the current head?
  [!] approval on an older commit: <reviewer> approved 5fff52ec81
== 5. Did CI run the code it changes?
  [!] .github/workflows/leak-gate.yml runs from main (pull_request_target or workflow_run): its new version did not run on this PR
```

Every `[!]` line is a lead, not a verdict. Read the code behind it.

### The Probe Catalogue

| Finding | Signal | Probe |
| --- | --- | --- |
| Work already on main | A test merge leaves main's tree unchanged; the added lines already exist on main | `pr-sweep.sh`, `pr-superseded.sh`, `git cherry -v origin/main refs/pr/<n>` |
| Duplicate pull request | Two open pull requests touch the same files with similar titles | `pr-overlap.sh`, then `git range-diff` |
| Stacked pull request | One head contains another | `git merge-base --is-ancestor refs/pr/<a> refs/pr/<b>` |
| Stale approval | The approved commit is not the current head | The probe script's approval check |
| Description does not match the diff | "Test only" or "docs" with code or dozens of files; commits from someone else's branch | `git diff --stat`, `git log --oneline origin/main..refs/pr/<n>` |
| Green check that never ran the change | Edits to a `pull_request_target` workflow; skipped jobs; a test job that collected zero tests | The CI-ran check below; `gh run view <id> --log \| grep -iE 'collected 0\|no test files'` |
| Test that does not test the fix | The new test also passes on main's code | See [Prove the Test Fails Without the Fix](#prove-the-test-fails-without-the-fix) |
| Gate that can pass itself | The pull request edits the checker that judges it, and CI runs the checker from the pull request's own head | `git diff --name-only` against the paths in the workflow's `run:` lines |
| Regression | A check passes on main and fails on main plus the change | `pr-regress.sh <n>` |
| Semantic conflict | Clean merge, but main changed or moved what the change relies on | `git log --diff-filter=DR --name-status <base>..origin/main` |
| Removed thing still used | A deleted function, file, or setting still named on main | `git grep -w <name> origin/main` |
| Pattern bug | A match that also hits longer words: `grep healthy` matches `unhealthy` | Feed it the near miss: `echo unhealthy \| grep -q healthy && echo matched` |
| Dangling reference | A path, document, or record ID the change cites does not exist on main | `git cat-file -e origin/main:<path>` |
| Stale numbers in docs | Counts and versions in prose that main has since changed | Recount by hand: `ls .github/workflows/*.yml \| wc -l` |
| Two sources of truth | The same version or digest pinned in two places with no check that they match | `git grep -n '<value>' origin/main` |
| Environmental failure | The same check fails on main, or on unrelated pull requests | `gh run list --branch main --json workflowName,conclusion` |
| Upgrade that is really a feature | A version bump with thousands of changed lines or new required settings | See [Size a Major Version Bump](#size-a-major-version-bump) |
| Rollout trap | A new default that refuses an existing installation on its next run | Read every changed default; ask what happens to a host already deployed |
| Unverified commit | Signature reason is not `valid` | See [Check Every Commit Is Signed and Verified](#check-every-commit-is-signed-and-verified) |
| Abandoned work | Draft, no activity for weeks, author gone quiet | The probe script's activity check |

### Find Settings Nobody Sets

A new version of a service may read settings your deployment does not provide. List every quoted `UPPER_SNAKE_CASE` name in the new source, then every such name in your deployment files, and compare:

```console
$ git -C <service-repo> grep -hoE '"[A-Z][A-Z0-9]*_[A-Z0-9_]+"' <new-ref> -- <src-dir> |
    tr -d '"' | sort -u > new.txt
$ git grep -hoE '[A-Z][A-Z0-9]*_[A-Z0-9_]+' origin/main -- <deploy-dir> | sort -u > set.txt
$ comm -23 new.txt set.txt
```

Every name in the output either has a safe default in the code, or breaks the deployment. Run the same comparison for the old version; names only the new version reads are the ones to chase.

:::note
`git grep -E` does not support `\b`. Leave word boundaries out of the pattern.
:::

### Find What Main Moved Under a Pull Request

A clean merge can still drop work into a file main no longer reads. List files main deleted or renamed in the pull request's directories since it branched:

```console
$ base=$(git merge-base origin/main refs/pr/<n>)
$ git log --oneline --diff-filter=DR --name-status "$base..origin/main" -- <dir>
```

### Find a Gate That Can Pass Itself

Read which script a workflow runs, and whether it is checked out from the pull request or from main:

```console
$ grep -nE 'run:|ref:|repository:' .github/workflows/<workflow>.yml
$ git diff --name-only origin/main...refs/pr/<n> | grep -F '<checker path>'
```

If the pull request changes the checker and the workflow runs the pull request's own copy of it, the check proves nothing about this pull request.

Run the probes in the same order every time, write down every `[!]` and what you found behind it, and keep the notes with the review. The order matters less than doing all of them: the finding you skip is the one that ships.

## Triage a Backlog

A backlog hides three kinds of pull request: ones already done another way, ones nobody needs any more, and ones still worth merging. Sort mechanically first, then spend your reading time on the third kind.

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

`git merge-tree --write-tree` merges two commits in memory and prints the resulting tree, without touching your checkout. If that tree equals main's tree, the pull request changes nothing: its work is already on main.

```console
$ pr-sweep.sh <owner>/<repo> | column -t -s$'\t'
PR  AGE  BEHIND  FILES  MAIN_TOUCHED  TEST_MERGE         TITLE
23  23   8       1      0             clean:1,13,5       docs(licensing): INTENT.md says ...
26  22   8       2      2             CONFLICT:2         fix(pins): audit subscriber ...
40  8    7       2      2             NOOP               fix(deps): url 2.5.9 and ...
```

| Column | What it tells you |
| --- | --- |
| `BEHIND` | Commits main gained since the branch was cut. Hundreds means the author wrote against a different codebase |
| `FILES` / `MAIN_TOUCHED` | How many of the pull request's files main has changed since. High overlap means re-read everything against today's code |
| `NOOP` | Merging changes nothing. Close it and cite where the work landed |
| `clean:F,+A,-D` | Merges cleanly and still changes F files. Still a candidate |
| `CONFLICT:N` | Needs a rebase. Decide whether that is mechanical or a rewrite |

### Find Duplicates and Stacks

Two open pull requests that touch the same file are duplicates, a stack that must merge in order, or a future conflict:

```console
$ pr-overlap.sh <owner>/<repo>
2	INTENT.md	#27 #23
2	arms/Cargo.lock	#51 #40
```

Compare two suspected duplicates directly:

```console
$ git range-diff origin/main..refs/pr/23 origin/main..refs/pr/27
```

Find which pull request a stack builds on; a head that contains another pull request's head is stacked on it:

```console
$ git merge-base --is-ancestor refs/pr/<lower> refs/pr/<upper> && echo stacked
```

### Sort Into Verdicts

| Verdict | Use when |
| --- | --- |
| Already on main | `NOOP`, or the supersession check finds the equivalent commit. Close and cite it |
| Stale | The code it changes is gone, a later design replaced it, or a draft has sat untouched for weeks. Close with the reason, or ask the author |
| Valid, ready | Still needed, merges cleanly, gates pass on the merged tree, right reviewers |
| Valid, needs work | Still needed; name the exact rebase, fix, or test |
| Needs decision | A product or architecture call. State the question and your recommendation |

## Intake: Read the Claims Before the Code

### Get the One-Screen Summary

```console
$ pr-intake.sh <owner>/<repo> <n>
== Metadata
fix(pins): audit subscriber image to the 8 November build
author <author>   draft false   opened 2026-11-10   last activity 2026-11-28
main <- fix/audit-subscriber-pin at 5fff52ec81   +2/-2 in 2 files
mergeable CONFLICTING   state DIRTY   review APPROVED

== Reviews (a review on an older head may not cover the current code)
2026-11-18T13:29  <reviewer>  APPROVED  on 5fff52ec81
```

Compare the commit each review was made on with the current head. An approval on an older commit says nothing about what was pushed after it.

### See Which Checks Are Required

```console
$ gh pr checks <n> -R <owner>/<repo> --required
```

List the branch rules on main: required reviews, code owners, required checks, and whether stale reviews are dismissed on push:

```console
$ gh api repos/<owner>/<repo>/rules/branches/main \
    --jq '.[] | {type, parameters}'
```

### Read Why a Check Failed

A red check is not automatically the pull request's fault. Read the failing step before you blame the change:

```console
$ gh run view <run-id> -R <owner>/<repo> --log-failed | tail -40
```

If the same check fails on main or on unrelated pull requests, the cause is the environment. Check main's recent runs:

```console
$ gh run list -R <owner>/<repo> --branch main --limit 10 \
    --json workflowName,conclusion,createdAt \
    --jq '.[] | [.createdAt[0:16], .workflowName, .conclusion] | @tsv'
```

### Check Every Commit Is Signed and Verified

```console
$ gh api repos/<owner>/<repo>/pulls/<n>/commits \
    --jq '.[] | [.sha[0:10], .commit.author.email, .commit.verification.reason] | @tsv'
```

`valid` is the only good answer. `unsigned`, `unknown_key`, and `bad_email` each name what the author must fix.

### List the Claims

Write the body's claims as a short list: "fixes X," "non-breaking," "tests pass," "no runtime effect." Each one becomes a check in the next sections.

## Find Work That Already Landed

A fix often lands twice: once in the pull request you are reading, and once in a later commit by someone who did not see it. A `NOOP` from the sweep proves it, but most duplicates are not byte-identical, so search.

### Run the Supersession Check

```console
$ pr-superseded.sh <owner>/<repo> <n>
== Commits on main since the PR's base that touch its files
b444a6f fix(bootstrap): verify what bootstrap downloads (#43)

== Merged pull requests with words from this title
  #43  2026-11-27  fix(bootstrap): verify what bootstrap downloads

== Added lines main already has (high = probably landed another way)
  3 of 3 distinctive added lines are already on main
```

All added lines on main plus a matching merged pull request means close it. None on main means the work is still outstanding.

### Search Main by Hand

Find the commit that added or removed a string:

```console
$ git log --oneline -S'<distinctive string>' origin/main
```

Find commits whose diff matches a pattern, which also catches edits:

```console
$ git log --oneline -G'<regex>' origin/main -- <file>
```

List what main did to the pull request's files since it branched:

```console
$ base=$(git merge-base origin/main refs/pr/<n>)
$ git log --oneline "$base..origin/main" -- $(git diff --name-only "$base" refs/pr/<n>)
```

Check whether a commit's patch already exists on main under another ID; a leading `-` means main has an equivalent patch:

```console
$ git cherry -v origin/main refs/pr/<n>
```

:::caution
A squash merge folds several commits into one new patch, so `git cherry` reports `+` (not on main) for work that did land. Trust the test merge and the added-lines count over `git cherry`.
:::

Search merged pull requests by keyword:

```console
$ gh pr list -R <owner>/<repo> --state merged --search "<keywords>" --limit 10
```

### Check the Problem Still Exists

The pull request may be unneeded even if nothing replaced it, because the code it fixes was deleted. Check that each changed file still exists:

```console
$ git diff --name-only --diff-filter=M origin/main...refs/pr/<n> |
    while read -r f; do git cat-file -e "origin/main:$f" 2>/dev/null || echo "gone: $f"; done
```

Reproduce the bug on main when it is cheap: run the pull request's new test against main's code. A test that passes on main shows the bug is already fixed there.

## Read the Diff Against the Code

A diff shows the lines that changed. A review asks what those lines do in the code around them, and to everything that calls them.

### Start With the Shape

```console
$ git diff --stat origin/main...refs/pr/<n>
```

Sort the files into risky and plain: code, CI workflows, infrastructure, configuration, migrations, generated files, and security paths get a close read; prose gets a skim.

### Read the Tests First

```console
$ git diff origin/main...refs/pr/<n> -- '*test*' '*_test.go' 'tests/'
```

Ask: does a test fail without the fix? Does it test the failure the description names, or only the happy path?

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

Open the file as it will be after the merge:

```console
$ git show refs/pr/<n>:<file> | less
```

### Find Every Caller

For each function, flag, setting, or field the change touches, find who uses it on main:

```console
$ git grep -n '<symbol>' origin/main
```

A renamed or removed symbol with callers left on main is a break. A new field with no reader is harmless, and that is worth stating.

### See What Main Changed Under It

If main changed the same files since the branch was cut, read those commits. A clean merge can still combine two changes into a broken one:

```console
$ base=$(git merge-base origin/main refs/pr/<n>)
$ git log -p "$base..origin/main" -- <file>
```

### See What Changed Since Your Last Review

After a force-push, compare the old and new versions of the series:

```console
$ git range-diff origin/main <old-head> refs/pr/<n>
```

Fetch again first to update `refs/pr/<n>`; your old head is still in your reflog or in the review's own notes.

### Check Claims Against Code

For each claim on your list, find the line that makes it true and note `file:line`. A guard you cannot find does not exist.

| Claim | Look for |
| --- | --- |
| "never overwrites" | A check before the write, and a test that tries to overwrite |
| "idempotent" | A second run that changes nothing; run it twice |
| "behind a flag" | The flag's default, and every place that reads it |
| "non-breaking" | Every consumer of the changed interface, old and new values |
| "no runtime effect" | No image, configuration, template, or unit file in the diff |

## Test the Merged Tree

The pull request's checks ran on its branch. What ships is main plus the branch. Test that.

### Build Main Plus the Change

```console
$ wt=$(pr-merged-tree.sh <n>)
$ cd "$wt"
```

A merged-tree script stages the merge without committing, so commit signing never prompts. On a conflict it lists the conflicted files and cleans up.

### Run the Repository's Own Gates

Run what CI runs for the files the change touches. Read the workflow to find the exact commands:

```console
$ grep -n 'run:' .github/workflows/ci.yml | head -40
```

Typical gates by language:

```console
$ go vet ./... && go test ./...
```

```console
$ cargo test --locked -p <crate>
```

```console
$ python3 -m pytest <path> -q
```

```console
$ shellcheck -S warning <script>.sh
```

Run generators in check mode; a generated file edited by hand is a finding:

```console
$ <generator> --check
```

### Separate Regressions From Old Failures

A failing test is not automatically the pull request's fault. Run the same checks on main and on main plus the change, and compare:

```console
$ pr-regress.sh <n>
CHECK                     MAIN    MERGED  VERDICT
unittest ops/api          PASS    PASS    ok
cargo test core           PASS    PASS    ok
```

A regression script picks checks from the touched files: a language's test runner per package or crate, and a linter per script. Pass your own command after `--`:

```console
$ pr-regress.sh <n> -- make check
```

| Main | Merged | Meaning |
| --- | --- | --- |
| PASS | FAIL | Regression: the pull request broke it |
| FAIL | FAIL | Already broken on main; not this pull request's fault |
| FAIL | PASS | The pull request fixes it |
| SKIPPED | SKIPPED | The tool is missing; install it, the result is unknown |

:::caution
A missing tool looks exactly like a failing test. Read the log behind every `FAIL` before you report it.
:::

### Prove the Test Fails Without the Fix

Put the pull request's test on main's code. It should fail; if it passes, the test does not test the fix:

```console
$ git worktree add --detach /tmp/pr-<n>-before origin/main
$ cd /tmp/pr-<n>-before
$ git checkout refs/pr/<n> -- <path/to/test>
$ <run that test>
```

### Clean Up

```console
$ cd - && git worktree remove --force "$wt"
$ git worktree prune
```

Every review ends with a "Not run" line: the ARM build, the integration suite that needs hardware, the deploy. That line tells the next person where the risk still is.

## Check the Blast Radius

Blast radius is what changes for everything outside the diff when it merges and deploys. Say it in one sentence before the verdict, even when the answer is "no runtime effect."

### Ask the Runtime Questions

| Question | Where to look |
| --- | --- |
| Does a container or service restart? | Image tags or digests, environment, compose files, unit files, templates |
| Does data migrate? | Schema versions, migration files, backfill scripts: dry-run default, idempotent, never overwrites, has a rollback |
| Do sessions, tokens, or certificates change? | Identity, auth, and crypto paths; anything that forces sign-in again |
| Does it reach other sites or environments? | Shared defaults versus per-site overrides; prove the scope |
| What does rollback cost? | A pin revert, a data restore, or a manual fix on every host |

Find whether a change touches deployable artifacts:

```console
$ git diff --name-only origin/main...refs/pr/<n> |
    grep -E 'Dockerfile|compose|\.service$|templates/|group_vars|values.*\.ya?ml|migrations?/'
```

### Check CI Changes Twice

A workflow change can block every future pull request, or let bad code through. Find which workflows change and what triggers them:

```console
$ git diff --name-only origin/main...refs/pr/<n> -- .github/workflows/
$ grep -lE 'pull_request_target|workflow_run' .github/workflows/*.yml
```

:::caution
A `pull_request_target` workflow runs main's copy of itself, not the pull request's. A green check on a pull request that edits such a workflow never ran the new version. Read those changes by hand.
:::

### Find the Owners

```console
$ git show origin/main:.github/CODEOWNERS | grep -E '<changed path prefix>'
$ gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors | length'
```

If the paths belong to another team, your approval will not satisfy the rule and should not. Route it to them.

### Check the Decision Records

If the repository keeps architecture decision records, check that the change does not contradict an accepted one, and that the one it follows has not been superseded:

```console
$ git grep -il '<topic>' origin/main -- docs/adr/
```

## Security and Dependencies

### Scan the Commits for Secrets

```console
$ gitleaks git --no-banner --log-opts="origin/main..refs/pr/<n>" .
```

### Read Workflow Changes for Privilege

Look for triggers and permissions that give pull request code a write token or secrets:

```console
$ git diff origin/main...refs/pr/<n> -- .github/workflows/ |
    grep -nE '^\+.*(pull_request_target|workflow_run|permissions|write-all|secrets\.|ref: .*head)'
```

:::caution
`pull_request_target` together with a checkout of the pull request's head runs outside code with secrets. Block it unless the job only reads the code as data.
:::

### Check a Pinned Action Is the Release It Claims

Dependency bots pin actions by commit SHA with the version in a comment. Confirm the tag points at that SHA:

```console
$ gh api repos/<action-owner>/<action>/git/ref/tags/<tag> --jq .object.sha
```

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

Resolve a tag to its digest, then scan both pins:

```console
$ crane digest <registry>/<image>:<tag>
$ trivy image -q --scanners vuln --severity HIGH,CRITICAL <registry>/<image>@sha256:<digest>
```

Check the image's user and creation date, which a new build can change:

```console
$ crane config <registry>/<image>@sha256:<digest> | jq '{created, user: .config.User}'
```

### Size a Major Version Bump

A bump across a major version is a behavior change. Read the release notes, then count the source change between the two versions:

```console
$ git diff --stat <old-tag> <new-tag> -- <path>
```

A "dependency bump" that brings thousands of lines of new behavior needs a runtime test, not only green CI.

## Write the Verdict and the Comment

### Lead With the Outcome

Write the verdict in the first line: merge, merge after a fix, close, or a decision someone must make. Blockers come before suggestions.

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

Put the commands in a fenced block the author can copy. Use made-up fixture values, never real hostnames, addresses, or credentials.

### Close a Pull Request Kindly

Say why, and point at what replaced it:

```markdown
Closing this: <commit or #pr> landed the same fix on main on <date>, so this
branch no longer changes anything (a test merge into main is empty). Thanks
for the work; reopen if I have missed a difference.
```

### Merge Only When It Is Yours to Merge

Check these before merging:

```console
$ gh pr view <n> -R <owner>/<repo> --json mergeable,mergeStateStatus,reviewDecision
$ gh api repos/<owner>/<repo> --jq '{squash: .allow_squash_merge, merge: .allow_merge_commit, rebase: .allow_rebase_merge}'
```

Then merge with the repository's method:

```console
$ gh pr merge <n> -R <owner>/<repo> --squash --delete-branch
```

Check that the alerts or issues it should close did close:

```console
$ gh api "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100" --jq length
```

## When It Breaks

### A Workflow Ends in startup_failure With No Log

The run never started. On a public repository, check for this message on the run page: "GitHub restricts `pull_request_target` on public repositories by default." An organization owner allows it with an Actions policy that names the workflow paths and events. List the policies:

```console
$ gh api -H "X-GitHub-Api-Version: 2026-03-10" /orgs/<org>/actions/policies
```

A run that never started cannot be re-run. Close and reopen the pull request, or push a new commit, to trigger it again.

### A Signed Commit Shows bad_email

The commit's email is not an identity on the signing key as GitHub stores it. Compare the key's emails on GitHub with the commit:

```console
$ gh api users/<login>/gpg_keys --jq '.[] | {key_id, emails: [.emails[].email]}'
$ git log -1 --format='%ae %GS'
```

After adding an identity to the key locally, replace the key on GitHub, then re-sign and push the commit. GitHub keeps the verification it stored when the commit was first pushed.

### Merge Says "Required Status Checks Are Expected"

The branch is behind main and the required checks have not run on the new merge base. Update the branch, wait for the checks, then merge:

```console
$ gh pr update-branch <n> -R <owner>/<repo>
$ gh pr checks <n> -R <owner>/<repo> --watch --required
```

### A Loop Over $files Runs Once

zsh does not split a variable on spaces. Run loops with bash, or use an array:

```console
$ bash -c 'for f in $(git diff --name-only origin/main...refs/pr/<n>); do echo "$f"; done'
```

### gh Refuses a Mix of --jq and --arg

`gh --jq` takes a filter only. Pipe to `jq` for variables:

```console
$ gh api repos/<owner>/<repo>/pulls/<n> | jq --arg x "<value>" '{x: $x, title}'
```

## Cheat Sheet

| Task | Command |
| --- | --- |
| Fetch every PR head | `git fetch origin main '+refs/pull/*/head:refs/pr/*'` |
| Backlog, oldest first | `gh pr list --state open --json number,createdAt,title --jq 'sort_by(.createdAt)[]'` |
| Test-merge all PRs | `pr-sweep.sh <owner>/<repo>` |
| PRs touching the same files | `pr-overlap.sh <owner>/<repo>` |
| One-screen intake | `pr-intake.sh <owner>/<repo> <n>` |
| Already on main? | `pr-superseded.sh <owner>/<repo> <n>` |
| All mechanical probes | `pr-probes.sh <owner>/<repo> <n>` |
| Regression or old failure? | `pr-regress.sh <n>` |
| Test-merge one PR | `git merge-tree --write-tree --name-only origin/main refs/pr/<n>` |
| Commits ahead of main by patch | `git cherry -v origin/main refs/pr/<n>` |
| Who added a string | `git log --oneline -S'<text>' origin/main` |
| PR's own changes | `git diff origin/main...refs/pr/<n>` |
| Size of the change | `git diff --stat origin/main...refs/pr/<n>` |
| Whole functions | `git diff -W origin/main...refs/pr/<n> -- <file>` |
| Moved code | `git diff --color-moved=zebra origin/main...refs/pr/<n>` |
| File after merge | `git show refs/pr/<n>:<file>` |
| Callers of a symbol | `git grep -n '<symbol>' origin/main` |
| Main's changes under it | `git log -p <base>..origin/main -- <file>` |
| Changes since last review | `git range-diff origin/main <old-head> refs/pr/<n>` |
| Merged tree to test | `cd "$(pr-merged-tree.sh <n>)"` |
| Required checks only | `gh pr checks <n> --required` |
| Why a check failed | `gh run view <run-id> --log-failed` |
| Branch rules | `gh api repos/<owner>/<repo>/rules/branches/main` |
| Commit verification | `gh api repos/<owner>/<repo>/pulls/<n>/commits --jq '.[].commit.verification.reason'` |
| Reviews and their commit | `gh api repos/<owner>/<repo>/pulls/<n>/reviews` |
| Code owners | `git show origin/main:.github/CODEOWNERS` |
| Secrets in the commits | `gitleaks git --log-opts="origin/main..refs/pr/<n>" .` |
| Privileged triggers | `grep -lE 'pull_request_target\|workflow_run' .github/workflows/*.yml` |
| Action tag to SHA | `gh api repos/<o>/<a>/git/ref/tags/<tag> --jq .object.sha` |
| Go importer | `go mod why -m <module>` |
| Rust importer | `cargo tree -i <crate>` |
| Image digest | `crane digest <image>:<tag>` |
| Image scan | `trivy image -q --severity HIGH,CRITICAL <image>@<digest>` |
| Update a behind branch | `gh pr update-branch <n>` |
| Merge | `gh pr merge <n> --squash --delete-branch` |
| Remove a worktree | `git worktree remove --force <path>` |

## Sources

- GitHub CLI manual: [https://cli.github.com/manual/](https://cli.github.com/manual/)
- `git merge-tree`, `git range-diff`, and `git worktree` documentation: [https://git-scm.com/docs](https://git-scm.com/docs)
- gitleaks: [https://github.com/gitleaks/gitleaks](https://github.com/gitleaks/gitleaks)
- Trivy: [https://trivy.dev](https://trivy.dev)
- crane (go-containerregistry): [https://github.com/google/go-containerregistry](https://github.com/google/go-containerregistry)
- GitHub REST API reference for pull requests, branch rules, and Actions policies: [https://docs.github.com/en/rest](https://docs.github.com/en/rest)

Checked and current as of 9 December 2026.

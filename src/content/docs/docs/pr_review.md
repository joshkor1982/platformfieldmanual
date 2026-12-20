---
title: "Reviewing Pull Requests Field Manual"
description: "Review a pull request by checking its claims yourself: triage a backlog, find work that already landed, test main plus the change, and size the blast radius before you approve."
sidebar:
  label: "PR Review"
  order: 120
---

Download the [PR Review PDF](/field-manuals/pr_review.pdf) for offline use, the [EPUB](/field-manuals/epub/pr_review.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#reviewing-pull-requests-field-manual).

## About This Manual

This manual shows you how to review pull requests on GitHub by checking every claim yourself, from the first pass over a backlog of dozens to a close read of one change. It covers the commands and the order to run them in; the team habits around review (how fast to respond, how to word a comment, when to pair instead) live in [the Software Teams manual](/docs/software_teams/), and setting up the repository's rules lives in [the Open Source Repos manual](/docs/open_source_repos/). You need everyday Git (see [the Git manual](/docs/git/)), the GitHub CLI signed in to an account that can read the repository, and `jq` (see [the jq and yq manual](/docs/jq_yq/)). To review one pull request now, start at [Review One Pull Request in Ten Minutes](#review-one-pull-request-in-ten-minutes). To clear a pile of open pull requests, start at [Triage a Backlog](#triage-a-backlog). To post your review, or to open a pull request of your own, see [Post the Review From the Command Line](#post-the-review-from-the-command-line) and [Open and Update Your Own Pull Requests](#open-and-update-your-own-pull-requests). When a command or a merge fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Commands were checked against **Git 2.56**, **GitHub CLI (`gh`) 2.106.1** (released 4 December 2026), **jq 1.8.2**, **gitleaks v8.30.1**, **Trivy v0.77.0** and **crane v0.22.1**, on 2026-12-09. Placeholders sit in angle brackets: `<owner>/<repo>` is a GitHub repository, `<n>` is a pull request number, `<sha>` is a commit ID, `<file>` is a path, `<base>` is the commit the pull request branched from.

## Pull Request Review Purpose and Key Terms

A pull request (PR) is a proposal to merge one branch (the **head**) into another (the **base**, usually `main`). GitHub shows the commits, the diff, the **checks**, and the **reviews**. Checks are the continuous integration (CI) jobs, the automated builds and tests that ran on some commit for the pull request; a green check passed and a red check failed. Which commit depends on the workflow: an ordinary `pull_request` workflow tests a merge of the head into the base as the base stood when the run started, while a `push` workflow or a step that checks out the head explicitly tests the branch alone. Each review is an approval, a request for changes, or a comment, tied to the commit the reviewer saw. The repository's rules decide which checks are **required** and whose approval counts; a `CODEOWNERS` file names the people who must approve changes to particular paths.

A review answers one question: is this change still needed, and is it safe to merge into today's `main`? Everything a pull request shows you is a claim. The description says what the change does, a green check says some tests passed on some commit, and an approval says someone accepted some version of the code. Each can be out of date or wrong.

Here is a typical case. A pull request titled "fix: reject an empty config file" has green checks and one approval. Since it was opened, `main` has gained 40 commits, one of which fixed the same bug another way, and the author pushed a new commit after the approval. None of that shows on the pull request page; each fact takes one command to find. This manual gives you those commands and the order to run them in.

Three terms come up throughout. The **merge base** is the newest commit that `main` and the pull request branch share; the pull request's own changes are everything after it. The **merged tree** is what `main` will contain after the merge: today's `main` plus the change. The checks ran on the branch, or on a merge with an older `main`, so they may not have seen it. The **blast radius** is everything outside the diff that changes when the pull request merges and deploys: services that restart, data that migrates, other teams that call the changed code.

The figure shows the typical case above as commits: the approval and the green checks each point at a commit on the branch, and neither points at the merged tree.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/pr_review-light.svg" alt="Where a pull request's claims come from and what actually lands. The pull request branch starts at the merge base, the newest commit it shares with main. A reviewer approved an early commit on the branch; the author then pushed again, and the CI checks ran on that newer head commit. Meanwhile main gained 40 commits of its own. Merging combines main today with the pull request's changes into the merged tree, which no check and no reviewer has seen yet, so that merged tree is what you build and test." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/pr_review-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>The approval and the CI checks each describe an older state. The figure shows checks on the branch head; an ordinary pull_request workflow tests a merge with main as it stood when the run started. Only the merged tree, main today plus the change, is what lands, so that is what you build and test.</figcaption>
</figure>

## The Review Loop

Review in this order. Each step can end the review early, so the cheap steps come first. This table is the one review sequence in the manual; each step links to the section that does it.

| Step | Question | Ends the review when |
| --- | --- | --- |
| 1. [Intake](#intake-read-the-claims-before-the-code) | What does it claim, who reviewed which commit, what is red? | It is a draft nobody is working on |
| 2. [Already on main?](#find-work-that-already-landed) | Did this change, or an equivalent, land another way? | You confirmed it did: close it and cite the commit |
| 3. [Still valid?](#check-the-problem-still-exists) | Does the problem still exist on today's `main`? | No: close it as stale |
| 4. [Read the diff](#read-the-diff-against-the-code) | Does the code do what the description claims? | A claim has no code behind it |
| 5. [Test the merged tree](#test-the-merged-tree) | Do the repository's checks pass on `main` plus this change? | A check fails because of the change |
| 6. [Blast radius](#check-the-blast-radius) | What restarts, migrates or breaks for other consumers? | The risk needs an owner's decision |
| 7. [Security](#security-and-dependencies) | Secrets, workflow triggers, new dependencies, images? | Any finding |
| 8. [Verdict](#write-the-verdict-and-the-comment) | Merge, fix, decide or close? | Always: write it down |

### Keep Five Rules

* Check every claim you can check. "Tests pass" and "non-breaking" are claims. Run the tests, and find the code that makes "non-breaking" true.
* Review the merged result, not the branch. `main` has moved since the branch was created, so a green branch can still break on merge.
* Read the tests before the code. They say what the author believes the change does, and a missing test shows you where to look.
* Know whose approval counts. `CODEOWNERS` and the branch rules decide who must approve a path.
* Write down what you did not run. "Not run: the ARM build" is a finding too.

### Review One Pull Request in Ten Minutes

This pass is a first look, not a complete review. It covers steps 1, 2 and 4 with raw commands and stops before anything runs the pull request's code. Record its result as incomplete until you finish steps 3 and 5 to 8.

Clone the repository; every later command runs inside the clone:

```console
$ gh repo clone <owner>/<repo>
```

GitHub publishes the head of every pull request, including pull requests from forks, as a hidden ref (a Git reference, like a branch name) called `refs/pull/<n>/head`. Fetch `main` and every pull request head, and store each head locally as `refs/pr/<n>` (the `+` updates a ref even after the author force-pushes):

```console
$ git fetch origin main '+refs/pull/*/head:refs/pr/*'
```

Read the description, state, checks summary and review decision:

```console
$ gh pr view <n> -R <owner>/<repo>
```

List each review with the commit it was made on:

```console
$ gh api --paginate repos/<owner>/<repo>/pulls/<n>/reviews --jq '.[] | [.submitted_at, .user.login, .state, .commit_id[0:10]] | @tsv'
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

Stop here and note what is still open. The next step, building the merged tree and running its checks, runs the pull request's code; [Test the Merged Tree](#test-the-merged-tree) shows how to do that safely.

:::tip
The three dots in `origin/main...refs/pr/<n>` diff from the merge base, so you see only the pull request's own changes. Two dots would also show everything `main` gained since, reversed.
:::

### Wrap the Repeated Steps in Scripts

Once you review often, put the repeated command sequences in small scripts on your `PATH`. The examples in this manual use the seven scripts below. Each one is listed in full in [Install the Review Scripts](#install-the-review-scripts), after the review chapters. None of them pushes, comments or merges. Five only read from GitHub and fetch refs into your clone. `pr-merged-tree.sh` creates a worktree, and `pr-regress.sh` creates worktrees and runs the pull request's code, so run it only where [Run the Repository's Own Checks](#run-the-repositorys-own-checks) says. You can follow every section without them; each section also shows the raw commands.

| Script | What it does | Built from |
| --- | --- | --- |
| `pr-sweep.sh` | Test-merges every open pull request and prints one row each | `gh pr list`, `git merge-tree`, `git rev-list --count` |
| `pr-overlap.sh` | Lists files touched by more than one open pull request | `git diff --name-only` per pull request |
| `pr-intake.sh` | One-screen summary: metadata, mergeability, reviews and their commits | `gh pr view --json`, the reviews API |
| `pr-superseded.sh` | Looks for the same work already on `main` | `git log`, `gh pr list --state merged --search`, `git grep` |
| `pr-merged-tree.sh` | Builds `main` plus the change in a worktree and prints its path | `git worktree add`, `git merge --no-commit` |
| `pr-regress.sh` | Runs the same checks on the base branch and on the merged tree, side by side | Your test runners |
| `pr-probes.sh` | Runs every mechanical probe in [Run the Same Probes Every Time](#run-the-same-probes-every-time) | All of the above |

## Triage a Backlog

When many pull requests are open, run the cheap steps of the loop across all of them before you read any one closely. A backlog holds three kinds of pull request: ones already done another way, ones nobody needs any more, and ones still worth merging. Sort them with commands first, then spend your reading time on the third kind.

### List Open Pull Requests, Oldest First

Old pull requests are the most likely to be out of date or already replaced, so start with them. List every open pull request with its number, open date, author, draft flag and title:

```console
$ gh pr list -R <owner>/<repo> --state open --limit 1000 \
    --json number,createdAt,author,isDraft,title \
    --jq 'sort_by(.createdAt)[] | [.number, .createdAt[0:10], .author.login, .isDraft, .title] | @tsv'
```

Count them by author, which shows whose queue to ask about first:

```console
$ gh pr list -R <owner>/<repo> --state open --limit 1000 --json author \
    --jq '.[].author.login' | sort | uniq -c | sort -rn
```

`--search` takes GitHub's search syntax, so one flag answers most backlog questions. List the open pull requests that ask for your review:

```console
$ gh pr list -R <owner>/<repo> --search "review-requested:@me"
```

List open pull requests nobody has reviewed yet, oldest first:

```console
$ gh pr list -R <owner>/<repo> --search "review:none sort:created-asc"
```

List the pull requests a dependency bot opened. `--app` filters by the GitHub App that authored them:

```console
$ gh pr list -R <owner>/<repo> --app dependabot
```

List open pull requests with one label:

```console
$ gh pr list -R <owner>/<repo> --label <label>
```

List the pull requests that target a branch other than `main`, such as a release branch:

```console
$ gh pr list -R <owner>/<repo> --base <branch>
```

Find the pull request for a branch, whatever its state:

```console
$ gh pr list -R <owner>/<repo> --head <branch> --state all
```

Search pull requests across every repository of an organization, for example to find a fix that landed somewhere else:

```console
$ gh search prs "<keywords>" --owner <org> --merged --limit 20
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
| `BEHIND` | Commits `main` gained since the branch was created. Hundreds means the author wrote against a different codebase |
| `FILES` / `MAIN_TOUCHED` | How many of the pull request's files `main` has changed since. High overlap means re-read everything against today's code |
| `NOOP` | Merging changes nothing. Close it and cite where the work landed |
| `clean:F,+A,-D` | Merges cleanly and still changes F files, adding A lines and deleting D. Still a candidate |
| `CONFLICT:N` | Needs a rebase. Decide whether that is mechanical or a rewrite |

### Find Duplicates and Stacks

Two open pull requests that touch the same file are one of three things. They are duplicates (two fixes for the same problem), a stack (a series where each pull request builds on the one before and must merge in order), or a future conflict. An overlap script can list them by file, with the number of pull requests first:

```console
$ pr-overlap.sh <owner>/<repo>
2	docs/install.md	#27 #23
2	Cargo.lock	#51 #40
```

Compare two suspected duplicates commit by commit:

```console
$ git range-diff origin/main..refs/pr/23 origin/main..refs/pr/27
```

Each output line pairs a commit from the first range with one from the second. `=` means the two commits make the same change, `!` means they differ (the difference follows), and `<` or `>` marks a commit that exists in only one range.

Check whether one pull request is stacked on another; a head that contains another pull request's head builds on it:

```console
$ git merge-base --is-ancestor refs/pr/<lower> refs/pr/<upper> && echo stacked
```

A stacked pull request usually targets the branch of the one below it, so it shows only its own commits. Print each open pull request's base and head branches to see the stack:

```console
$ gh pr list -R <owner>/<repo> --json number,baseRefName,headRefName --jq '.[] | [.number, .baseRefName, .headRefName] | @tsv'
```

When the lower pull request merges, point the upper one at `main` so it can merge next. GitHub does this on its own when the lower branch is deleted after it merges; otherwise do it yourself:

```console
$ gh pr edit <upper> -R <owner>/<repo> --base main
```

### Sort Into Verdicts

Give every pull request in the backlog one of these five verdicts. Only the "Valid" rows need the close read in the rest of this manual.

| Verdict | Use when |
| --- | --- |
| Already on main | `NOOP`, or the search in [Find Work That Already Landed](#find-work-that-already-landed) finds a commit that you confirmed does the same thing, including deletions, call sites and configuration. Close and cite it |
| Stale | The code it changes is gone, a later design replaced it, or a draft has sat untouched for weeks. Close with the reason, or ask the author |
| Valid, ready | Still needed, merges cleanly, checks pass on the merged tree, right reviewers |
| Valid, needs work | Still needed; name the exact rebase, fix or test |
| Needs decision | A product or architecture call. State the question and your recommendation |

## Intake: Read the Claims Before the Code

For each pull request that survives triage, start by collecting what it claims and what GitHub already knows about it. This costs a minute and often tells you what to read first.

### Get the One-Screen Summary

An intake script collects the metadata and every review with its commit. One possible output (the script also prints checks, files, linked issues and the description, not shown here):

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

`mergeable CONFLICTING` means the branch does not merge cleanly into `main`. `state` is GitHub's merge state: `DIRTY` means conflicts block the merge, `BEHIND` means the branch is out of date with `main`, `BLOCKED` means a rule (a review or a required check) blocks it, and `CLEAN` means it can merge.

Compare the commit each review was made on with the current head (`5fff52ec81` above). The approval on `3a1c9e07b2` is a stale approval: it says nothing about what was pushed after it, unless the repository dismisses stale approvals on push.

### Read a Pull Request Without Cloning It

Sometimes you need a quick read before you decide whether a pull request deserves a clone, or the repository is too big to clone for one look. `gh` reads everything from the API.

Print the diff:

```console
$ gh pr diff <n> -R <owner>/<repo>
```

List only the names of the changed files:

```console
$ gh pr diff <n> -R <owner>/<repo> --name-only
```

Print the description followed by the conversation, including earlier reviewers' summaries:

```console
$ gh pr view <n> -R <owner>/<repo> --comments
```

Inline review comments, the ones attached to a line of the diff, are not in that output. List them with their file and line:

```console
$ gh api --paginate repos/<owner>/<repo>/pulls/<n>/comments --jq '.[] | [.path, (.line // .original_line), .user.login, .body[0:80]] | @tsv'
```

Compare any two branches, tags or commits on GitHub: how far apart they are and which files differ. The file list stops at 300 files:

```console
$ gh api repos/<owner>/<repo>/compare/<base>...<head> --jq '{ahead_by, behind_by, files: [.files[].filename]}'
```

### See Which Checks Are Required

Only required checks block a merge, so a red optional check and a missing required one mean different things. List only the required checks and their state:

```console
$ gh pr checks <n> -R <owner>/<repo> --required
```

A ruleset is a named set of rules that GitHub applies to matching branches. List the ruleset rules on `main`: required reviews, code owners, required checks, and whether stale reviews are dismissed on push. This endpoint returns ruleset rules only; [the Open Source Repos manual](/docs/open_source_repos/#repository-rules-and-codeowners) covers classic branch protection and what each rule means.

```console
$ gh api repos/<owner>/<repo>/rules/branches/main --jq '.[] | {type, parameters}'
```

### Read Why a Check Failed

A red check is not always the pull request's fault. Find the run ID in the check's link or in `gh pr checks <n>`, then read the last 40 lines of the failing steps before you blame the change:

```console
$ gh run view <run-id> -R <owner>/<repo> --log-failed | tail -40
```

List only the failing checks with their links, which hold the run ID. `bucket` groups each check's state into `pass`, `fail`, `pending`, `skipping` or `cancel`:

```console
$ gh pr checks <n> -R <owner>/<repo> --json name,bucket,link --jq '.[] | select(.bucket == "fail") | [.name, .link] | @tsv'
```

`gh pr checks` shows the checks on the current head only. To see what ran on an older commit, such as the one a reviewer approved, list that commit's check runs:

```console
$ gh api repos/<owner>/<repo>/commits/<sha>/check-runs --jq '.check_runs[] | [.name, .status, .conclusion] | @tsv'
```

Some CI systems outside GitHub Actions report commit statuses instead of check runs. List those for the same commit:

```console
$ gh api repos/<owner>/<repo>/commits/<sha>/status --jq '.statuses[] | [.context, .state] | @tsv'
```

If the same check fails on `main` or on unrelated pull requests, the cause is the environment. List `main`'s recent runs:

```console
$ gh run list -R <owner>/<repo> --branch main --limit 10 \
    --json workflowName,conclusion,createdAt \
    --jq '.[] | [.createdAt[0:16], .workflowName, .conclusion] | @tsv'
```

### Check Every Commit Is Signed and Verified

A signed commit carries a cryptographic signature that proves which key made it. Many repositories require signed commits on `main`, so an unverified commit can block the merge. GitHub checks each commit's signature and records a verification reason. List the reason for every commit in the pull request; `--paginate` fetches every page, not only the first:

```console
$ gh api --paginate repos/<owner>/<repo>/pulls/<n>/commits \
    --jq '.[] | [.sha[0:10], .commit.author.email, .commit.verification.reason] | @tsv'
```

This endpoint lists at most 250 commits. Compare the number of lines with the pull request's commit count, `git rev-list --count origin/main..refs/pr/<n>`; for a longer pull request, check the remaining commits through the repository's commits API and say which range you covered.

`valid` is the only good answer. `unsigned`, `unknown_key` and `bad_email` each name what the author must fix; [Failure Modes and Fixes](#a-signed-commit-shows-bad_email-or-unknown_key) covers the last two.

### List the Claims

Write the description's claims as a short list: "fixes X", "non-breaking", "tests pass", "no runtime effect". Each one becomes a check in the next sections, and [Check Claims Against Code](#check-claims-against-code) shows what to look for behind each.

## Find Work That Already Landed

The first claim to test is that the change is still needed. A fix often lands twice: once in the pull request you are reading, and once in a later commit by someone who did not see it. A `NOOP` test merge proves it. Most duplicates are written differently, though, so the test merge does not catch them; search `main` as well.

### Check Whether Main Already Has the Change

A pull request is superseded when another commit on `main` already does its work. A supersession script combines the searches below. One possible output:

```console
$ pr-superseded.sh <owner>/<repo> <n>
== Commits on main since the PR's base that touch its files
b444a6f fix(install): verify the downloaded archive checksum (#43)

== Merged pull requests with words from this title
  #43  2026-11-27  fix(install): verify the downloaded archive checksum

== Added lines main already has (high = probably landed another way)
  3 of 3 distinctive added lines are already on main
```

Every count here is a lead, not proof. All added lines on `main` plus a matching merged pull request is a strong lead that the work landed. Before you close, compare the complete behavior: deletions, call sites and configuration as well as added lines, because the same lines in another function do not make the behavior equivalent. Only a `NOOP` test merge, where the merged tree equals `main`'s tree, proves the pull request changes nothing. None on `main` means the work is probably still outstanding. A count in between means part of the work may have landed: read the listed commits to see which part.

### Search Main by Hand

When you do not use the script, or want to follow up a lead it printed, run the searches yourself. Pick a distinctive string from the pull request's added lines, such as an error message or a new function name. Find the commit that added or removed that string:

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
A squash merge combines several commits into one new patch, so `git cherry` reports `+` (not on `main`) for work that did land. Trust the test merge and the added-lines count over `git cherry`.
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

Reproduce the bug on `main` when it is cheap: run the pull request's new test against `main`'s code, as [Prove the Test Fails Without the Fix](#prove-the-test-fails-without-the-fix) shows. A test that passes on `main` is inconclusive until you show that it reproduces the original failure on an affected revision, such as the pull request's merge base.

## Read the Diff Against the Code

Once you know the change is still needed, read what it does. A diff shows the lines that changed; a review asks what those lines do in the code around them, and to everything that calls them.

### Start With the Shape

Before you read any line, see which files change and by how much:

```console
$ git diff --stat origin/main...refs/pr/<n>
```

Sort the files into risky and plain: code, CI workflows, infrastructure, configuration, migrations, generated files and security paths get a close read; prose gets a skim.

### Read the Tests First

Tests say what the author believes the change does. Show only test files (in a Git pathspec, the path filter after `--`, `*` matches across directories):

```console
$ git diff origin/main...refs/pr/<n> -- '*test*'
```

Ask: does a test fail without the fix? Does it test the failure the description names, or only the normal case where every input is valid? [The Testing manual](/docs/testing/) covers what a good test proves.

### Read Whole Functions, Not Hunks

A diff shows each change as a hunk: the changed lines plus three lines of context. That is often too little to judge the change. `-W` widens each hunk to the whole function it sits in:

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

To browse the whole head in your editor, check it out into its own worktree. This only writes files; it runs none of the pull request's code, but your editor's extensions or a build triggered on open might, so treat the directory as untrusted:

```console
$ gh pr checkout <n> -R <owner>/<repo> --worktree ../pr-<n>-head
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

Callers can also live in other repositories, such as a client library or a deployment repository that sets the changed flag. GitHub's code search covers every repository you can read, without cloning any of them. Search one organization for a symbol and print the repository and path of each hit:

```console
$ gh search code "<symbol>" --owner <org> --json repository,path --jq '.[] | [.repository.nameWithOwner, .path] | @tsv'
```

Code search indexes the default branch only, and it returns at most 100 results per page and 1,000 in total, so treat an empty result as "not found on default branches", not as proof of no callers.

:::note
Do not rely on `\b` in `git grep -E` patterns: support depends on the platform's regex library, and with the system Git on macOS it silently matches nothing. Use `-w`, or `-P` for Perl-compatible patterns.
:::

### See What Main Changed Under It

A clean merge can still combine two changes into a broken one, or drop the pull request's edit into a file `main` no longer reads. This is a semantic conflict: Git sees no overlapping lines, but the code no longer works. For example, `main` renames a setting while the pull request adds a new reader of the old name. Using the `base` variable from [Search Main by Hand](#search-main-by-hand), read the commits `main` made to a file since the branch was created:

```console
$ git log -p "$base..origin/main" -- <file>
```

List files `main` deleted or renamed in the pull request's directories since it branched:

```console
$ git log --oneline --diff-filter=DR --name-status "$base..origin/main" -- <dir>
```

### See What Changed Since Your Last Review

When the author pushes again after your review, you only need to read what changed. After a force-push (a push that rewrites the branch's history), fetch again to update `refs/pr/<n>`, then compare the old and new versions of the series. Git keeps no reflog (history of a ref's old values) for `refs/pr/` refs by default, so write down the head commit ID in your review notes each time you review. That ID is `<old-head>`:

```console
$ git range-diff origin/main <old-head> refs/pr/<n>
```

### Check Claims Against Code

For each claim on your list from [List the Claims](#list-the-claims), find the line that makes it true and note `file:line`. If you cannot find the guard a claim needs, treat it as missing.

| Claim | Look for |
| --- | --- |
| "never overwrites" | A check before the write, and a test that tries to overwrite |
| "idempotent" (safe to run twice) | A second run that changes nothing; run it twice |
| "behind a flag" | The flag's default, and every place that reads it |
| "non-breaking" | Every consumer of the changed interface, old and new values |
| "no runtime effect" | No image, configuration, template or unit file in the diff |

## Test the Merged Tree

Reading tells you what the code should do; running it tells you what it does. What ships is today's `main` plus the branch, and the pull request's checks may have tested something else. Find out which tree a run tested before you trust it. Print the run's trigger event and the head commit it was for:

```console
$ gh run view <run-id> -R <owner>/<repo> --json event,headSha
```

For a `pull_request` run, the checkout step tested a merge commit GitHub made, and the step's log names it:

```console
$ gh run view <run-id> -R <owner>/<repo> --log | grep -m1 'HEAD is now at'
```

Fetch that commit, if GitHub still has it:

```console
$ git fetch origin <merge-sha>
```

Print its parents, the base commit and the head commit it combined:

```console
$ git log -1 --format='%P' <merge-sha>
```

If the first parent is not today's `origin/main`, or the second is not the current head, the run tested an older combination; rerun the checks, or test the merged tree yourself as this section shows. This section uses `main` as the base. For a pull request that targets another branch, such as a release branch, use that branch everywhere `main` appears.

### Build Main Plus the Change

Add a worktree, a second checkout of the same repository in its own directory, at `main` ([the Git manual](/docs/git/#worktrees-and-submodules) covers worktrees). Your own checkout stays as it was:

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

On a conflict, `git status` lists the conflicted files; record them as a finding, then run `git merge --abort`. If the worktree already exists from an earlier review, `git worktree add` refuses; see [A Worktree Path Already Exists](#a-worktree-path-already-exists).

### Run the Repository's Own Checks

Running a check runs the pull request's code: its tests, build scripts and generators. A worktree is a separate checkout, not a security boundary, so code from an untrusted author can read anything your account can.

:::caution
Before you run checks on code from someone you do not already trust, move to a disposable, restricted environment, such as a throwaway virtual machine or container. Give it no workstation credentials: no GitHub token, no SSH agent socket, no cloud credentials, no host directory mounts and no privileged container runtime or Docker socket. Fetch metadata with `gh` outside that environment, and copy out only the logs you need.
:::

Run what CI runs for the files the change touches, inside the merged worktree. Read the workflow file to find the exact commands (the file name varies by repository):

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

A failing test is not always the pull request's fault. Run the same checks on `main` and on the merged tree, and compare. A regression script can print the comparison; its `BASE` column is the pull request's base branch, `main` here:

```console
$ pr-regress.sh <n>
CHECK                     BASE    MERGED  VERDICT
unittest api              PASS    PASS    ok
cargo test core           PASS    PASS    ok
```

Such a script picks checks from the touched files (a test runner per package or crate, a linter per script) and accepts your own command after `--`:

```console
$ pr-regress.sh <n> -- make check
```

| Base | Merged | Meaning |
| --- | --- | --- |
| PASS | FAIL | Candidate regression: read the log to confirm the pull request caused the failure |
| FAIL | FAIL | Both runs failed. Compare the individual failures in the two logs: equal exit statuses do not mean the same failure, and the merged tree can fail an old test and a new one. Unresolved until you compare |
| FAIL | PASS | The failure no longer reproduces. Confirm the cause before you credit the pull request: a skipped assertion or a flaky dependency can also pass |
| ABSENT | PASS | The check's directory is new in this pull request, and its check passes |
| ABSENT | FAIL | The check's directory is new, and its check fails: this pull request's problem |
| SKIPPED | SKIPPED | The tool is missing; install it, the result is unknown |

Assign a cause only when both logs show the same identified failure over the same test scope. Exit status alone does not establish cause.

:::caution
A missing tool or library can look exactly like a failing test. Read the log behind every `FAIL` before you report it.
:::

### Prove the Test Fails Without the Fix

Put the pull request's test on `main`'s code. It should fail. If it passes, either `main` already fixed the bug or the test does not reproduce it; run the same test on the merge base, where the bug existed, to tell the two apart.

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

Then run that one test with the project's test runner. A failure that names the bug is the result you want. If it passes on `main` and fails on the merge base, `main` fixed the bug some other way. If it passes on both, the test does not reproduce the bug; ask the author for one that fails without the fix. A failure for another reason, such as a missing helper the pull request also adds, means you need to copy that helper too, or that the test is coupled to the change in a way worth questioning.

### Clean Up

Return to the main clone, then remove each worktree you added. This deletes the worktree directory and any uncommitted changes in it. Remove the merged worktree:

```console
$ git worktree remove --force ../pr-<n>-merged
```

Remove the worktree you used to prove the test:

```console
$ git worktree remove --force ../pr-<n>-before
```

Clear the records of any worktree directory you deleted by other means:

```console
$ git worktree prune
```

## Check the Blast Radius

Passing checks say the code works; they do not say what happens to everything around it. The blast radius is what changes outside the diff when the pull request merges and deploys. Say it in one sentence before the verdict, even when the answer is "no runtime effect."

### Ask the Runtime Questions

Answer each question below with a file in the diff or "no". A question you cannot answer goes in the verdict as a risk for an owner to decide.

| Question | Where to look |
| --- | --- |
| Does a container or service restart? | Image tags or digests, environment, compose files, unit files, templates |
| Does data migrate? | Schema versions, migration files, backfill scripts: dry-run default, idempotent, never overwrites, has a rollback |
| Do sessions, tokens or certificates change? | Identity, auth and crypto paths; anything that forces sign-in again |
| Does it reach other sites or environments? | Shared defaults versus per-site overrides; prove the scope |
| What does rollback cost? | A pin revert, a data restore, or a manual fix on every host |

Find whether a change touches deployable artifacts (container builds, compose files, systemd units, templates, Ansible variables, Helm values and database migrations). No output means none of these paths changed:

```console
$ git diff --name-only origin/main...refs/pr/<n> |
    grep -E 'Dockerfile|compose|\.service$|templates/|group_vars|values.*\.ya?ml|migrations?/'
```

### Find Settings Nobody Sets

A new version of a service may read settings your deployment does not provide, and refuse to start on its next rollout. This check applies when the pull request bumps the version of a service your repository deploys. Compare the setting names the new source reads with the names your deployment files set. Settings are usually environment variables named in `UPPER_SNAKE_CASE`, such as `API_TOKEN_FILE`.

Collect every quoted `UPPER_SNAKE_CASE` name in the new source, where `<service-repo>` is a local clone of the service and `<new-ref>` is the new version's tag:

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

Every name in the output either has a safe default in the code, or breaks the deployment. Run the same comparison for the old version; the names only the new version reads are the ones to investigate first.

### Check Changes to CI Workflows

GitHub Actions workflows are the YAML files under `.github/workflows/` that define CI. A workflow change can block every future pull request, or let bad code through, so read it with more care than ordinary code. List the workflow files the pull request changes:

```console
$ git diff --name-only origin/main...refs/pr/<n> -- .github/workflows/
```

Most workflows run the pull request's own copy of the workflow file. Two triggers do not. List the workflows that use them and so run from the default branch rather than from the pull request:

```console
$ grep -lE 'pull_request_target|workflow_run' .github/workflows/*.yml
```

:::caution
A `pull_request_target` or `workflow_run` workflow runs the default branch's copy of itself, not the pull request's. A green check on a pull request that edits such a workflow never ran the new version. Read those changes by hand.
:::

A pull request can also edit the checker that judges it, for example a policy script that CI runs. Read which script a workflow runs, and whether it is checked out from the pull request or from `main`:

```console
$ grep -nE 'run:|ref:|repository:' .github/workflows/<workflow>.yml
```

Then check whether the pull request changes that script:

```console
$ git diff --name-only origin/main...refs/pr/<n> | grep -F '<checker path>'
```

If the pull request changes the checker and the workflow runs the pull request's own copy of it, the check proves nothing about this pull request.

### Find the Owners

The owners of a path know its consumers and its risks, and the rules may require their approval. Find the `CODEOWNERS` lines that cover the changed paths:

```console
$ git show origin/main:.github/CODEOWNERS | grep -E '<changed path prefix>'
```

Confirm GitHub can parse the file; a count above zero means GitHub ignores some rules without warning:

```console
$ gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors | length'
```

If the paths belong to another team, your approval will not satisfy the rule and should not. Route it to them.

### Check the Decision Records

An architecture decision record (ADR) is a short document that records a design decision, its status and its reasons. If the repository keeps them, check that the change does not contradict an accepted one, and that the one it follows has not been superseded:

```console
$ git grep -il '<topic>' origin/main -- docs/adr/
```

## Security and Dependencies

The last pass before the verdict looks for what an attacker, or a compromised or vulnerable dependency, could bring in: a leaked secret, a workflow that hands out write access, a third-party action or package that is not what it claims, or an image with known vulnerabilities. [The Trivy manual](/docs/trivy/) covers dependency and image scanning in depth, and [the Cosign manual](/docs/cosign/) covers checking signatures. [The Secrets manual](/docs/secrets/#rotate-a-credential-without-an-outage) covers rotating a credential after a leak.

### Scan the Commits for Secrets

A secret committed in any commit stays in the history even if a later commit deletes it. gitleaks is an open source scanner that searches Git history for keys, tokens and passwords. Scan only the pull request's commits, from the merge base to the head:

```console
$ gitleaks git --no-banner --log-opts="origin/main..refs/pr/<n>" .
```

### Read Workflow Changes for Privilege

A workflow's trigger and its `permissions` block decide what the code it runs can do. Look for added lines with triggers and permissions that give pull request code a write token or secrets. No output means the diff adds none of them:

```console
$ git diff origin/main...refs/pr/<n> -- .github/workflows/ |
    grep -nE '^\+.*(pull_request_target|workflow_run|permissions|write-all|secrets\.|ref: .*head|allow-unsafe-pr-checkout)'
```

:::caution
`pull_request_target` together with a checkout of the pull request's head runs code from outside contributors with the repository's secrets. Current `actions/checkout` releases refuse that unless the step sets `allow-unsafe-pr-checkout`; treat that input in a diff as a blocker until someone justifies it.
:::

### Check a Pinned Action Is the Release It Claims

Dependency bots such as Dependabot and Renovate open pull requests that update versions. They pin each action by commit SHA (the 40-character hexadecimal commit ID), with the version in a comment, for example `uses: actions/checkout@<sha> # v6.0.0`. A tag can be moved to another commit; a SHA cannot. Confirm the tag points at that SHA:

```console
$ gh api repos/<action-owner>/<action>/git/ref/tags/<tag> --jq .object.sha
```

An annotated tag (a tag stored as its own object, with a message) returns the tag object's SHA, not the commit's. If the result does not match, resolve the tag object to its commit:

```console
$ gh api repos/<action-owner>/<action>/git/tags/<tag-object-sha> --jq .object.sha
```

A SHA that matches neither the tag nor the commit behind it is a blocker: the pin is not the release the comment names.

### Trace a Dependency to Its Importer

When a pull request bumps a dependency to fix a vulnerability, check that this project controls the version. A transitive dependency arrives through another package you depend on. Find why a Go module is in the build:

```console
$ go mod why -m <module>
```

Find what pulls a Rust crate in:

```console
$ cargo tree -i <crate> --depth 3
```

Trace the dependency and read the version constraints on the path to it. A compatible fixed version may be selectable here: Go builds use the highest version any module requires, so a requirement in this `go.mod` can raise it, and `cargo update -p <crate>` can move a crate in `Cargo.lock` within the ranges its dependents allow. If an upstream constraint blocks the fixed version, name the upstream change, replacement or other mitigation that is needed.

### Compare an Image Before and After

When the pull request changes an image pin, compare the old and new images. A digest is the SHA-256 hash of an image's manifest; unlike a tag, it always names the same image. crane is a command-line tool for container registries. Resolve a tag to its digest:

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

In semantic versioning, a new major version (2.x to 3.x) may break existing users, so a bump across a major version is a behavior change. Read the release notes, then count the source change between the two versions in the dependency's own repository:

```console
$ git diff --stat <old-tag> <new-tag> -- <path>
```

A "dependency bump" that brings thousands of lines of new behavior needs a runtime test, not only green CI.

## Run the Same Probes Every Time

The sections above each hold a probe: a cheap, mechanical check. Run all of them on every pull request, whether or not you suspect anything; the problems you do not suspect are the ones a selective review misses. The table below indexes them by finding, the signal that reveals it, and the section or command that finds it. A probe script can run ten of these probes in one pass and print leads (output trimmed to the flagged lines):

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
| Green check that never ran the change | Edits to a `pull_request_target` workflow; skipped jobs; a test job that collected zero tests | [Check Changes to CI Workflows](#check-changes-to-ci-workflows); `gh run view <id> --log \| grep -iE 'collected 0\|no test files'` |
| Test that does not test the fix | The new test also passes on `main`'s code and on the merge base | [Prove the Test Fails Without the Fix](#prove-the-test-fails-without-the-fix) |
| Check that can pass itself | The pull request edits the checker that judges it, and CI runs the pull request's copy | [Check Changes to CI Workflows](#check-changes-to-ci-workflows) |
| Candidate regression | A check passes on `main` and fails on the merged tree | [Separate Regressions From Old Failures](#separate-regressions-from-old-failures) |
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
| Abandoned work | Draft, no activity for weeks, no reply from the author | `gh pr view <n> --json updatedAt,isDraft` |

## Write the Verdict and the Comment

The probes and checks are done; now turn them into a decision the author can act on.

### Lead With the Outcome

Write the verdict in the first line: merge, merge after a fix, close, or a decision someone must make. Blockers come before suggestions, and optional points carry a `Nit:` prefix (a nit is a small point the author may ignore).

End with a "Not run" line: the ARM build, the integration suite that needs hardware, the deploy. That line tells the next person where the risk still is.

Google's code review guide sets the bar for approval as a change that definitely improves the overall health of the code, even if it is not perfect. It also asks for a first response within one business day. [The Software Teams manual](/docs/software_teams/#code-review-as-teaching) covers review as a team habit.

### Use This Template

Every review comment follows the same shape, so the author always finds the verdict, the evidence and the blockers in the same place:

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

### Post the Review From the Command Line

Write the review in a file, read it once more, then post it. A file keeps Markdown and code blocks intact, where a quoted `--body` string fights the shell. `gh` posts as whichever account is active, so check that first; a review posted from a bot or a second account carries the wrong name and may not count toward the rules.

Print the account `gh` will post as:

```console
$ gh api user --jq .login
```

If you are signed in to more than one account, switch to the right one:

```console
$ gh auth switch --user <login>
```

Post a review that comments without approving or blocking:

```console
$ gh pr review <n> -R <owner>/<repo> --comment --body-file review.md
```

Post a review that requests changes, which blocks the merge where the rules require approval:

```console
$ gh pr review <n> -R <owner>/<repo> --request-changes --body-file review.md
```

Approve, with the review text:

```console
$ gh pr review <n> -R <owner>/<repo> --approve --body-file review.md
```

Add an ordinary comment to the conversation, for example a follow-up after the author replies:

```console
$ gh pr comment <n> -R <owner>/<repo> --body-file reply.md
```

Fix a typo in your last comment instead of posting a second one:

```console
$ gh pr comment <n> -R <owner>/<repo> --edit-last --body-file reply.md
```

### Close a Pull Request Kindly

When a pull request is already on `main` or no longer needed, close it with a short comment. Say why, point at what replaced it, and tell the author how to disagree:

```markdown
Closing this: <commit or #pr> landed the same fix on main on <date>, so this
branch no longer changes anything (a test merge into main is empty). Thanks
for the work; reopen if I have missed a difference.
```

Close the pull request with that comment in one step:

```console
$ gh pr close <n> -R <owner>/<repo> --comment "<reason>"
```

### Merge Only When It Is Yours to Merge

Approving and merging are separate decisions. Merge only when the repository's rules make it your call (you own the paths, or the owners approved) and the head is still the commit you reviewed. Check mergeability, the review decision, and the current head commit:

```console
$ gh pr view <n> -R <owner>/<repo> --json mergeable,mergeStateStatus,reviewDecision,headRefOid
```

Check which merge methods the repository allows:

```console
$ gh api repos/<owner>/<repo> --jq '{squash: .allow_squash_merge, merge: .allow_merge_commit, rebase: .allow_rebase_merge}'
```

Merge with the repository's method, and only if the head is still the commit you reviewed (`--match-head-commit` refuses the merge if someone pushed since). The example squashes; use `--merge` or `--rebase` instead when that is the allowed method:

```console
$ gh pr merge <n> -R <owner>/<repo> --squash --delete-branch --match-head-commit <sha>
```

`gh pr merge` also has `--admin`, which merges past unmet rules such as missing approvals or failing required checks. It exists for emergencies the rules did not foresee; using it for routine merges turns the rules into suggestions, so leave it out of your normal workflow.

When the checks are still running, turn on auto-merge instead. GitHub merges with the method you name as soon as every rule is met, and does nothing if a check fails. The repository must allow auto-merge:

```console
$ gh pr merge <n> -R <owner>/<repo> --auto --squash
```

Turn auto-merge off again, for example when you find a problem after you enabled it:

```console
$ gh pr merge <n> -R <owner>/<repo> --disable-auto
```

Confirm the merge happened, who merged it, and the commit it created on `main`:

```console
$ gh pr view <n> -R <owner>/<repo> --json state,mergedAt,mergedBy,mergeCommit --jq '[.state, .mergedAt, .mergedBy.login, .mergeCommit.oid] | @tsv'
```

Before you tell anyone it landed, check it yourself. Fetch `main`:

```console
$ git fetch origin main
```

Check that the merge commit is on it; `on main` prints only when it is:

```console
$ git merge-base --is-ancestor <merge-sha> origin/main && echo "on main"
```

Check that the alerts or issues it should close did close. For a dependency update, count the open Dependabot alerts (Dependabot is GitHub's dependency scanner; the count stops at 100, one page of results) and compare it with the count before the merge:

```console
$ gh api "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100" --jq length
```

## Open and Update Your Own Pull Requests

The other side of review is the pull request you send. A reviewer who has to ask what the change does, which issue it fixes, or how to test it reviews more slowly and less well. Push the branch first, then open the pull request with a title, a body from a file and the right people attached. [The Git manual](/docs/git/#the-daily-loop) covers the commits and the push.

Open a pull request from a pushed branch into `main`, with the body from a file, assigned to yourself:

```console
$ gh pr create -R <owner>/<repo> --base main --head <branch> --title "<title>" --body-file pr.md --assignee @me
```

Open it as a draft, which tells reviewers it is not ready and keeps it from merging:

```console
$ gh pr create -R <owner>/<repo> --base main --head <branch> --title "<title>" --body-file pr.md --draft
```

For a one-commit change, take the title and body from the commit message:

```console
$ gh pr create --fill
```

Mark a draft ready for review:

```console
$ gh pr ready <n> -R <owner>/<repo>
```

Turn it back into a draft, for example when review finds a larger problem:

```console
$ gh pr ready <n> -R <owner>/<repo> --undo
```

Replace the title and body after you change the approach:

```console
$ gh pr edit <n> -R <owner>/<repo> --title "<title>" --body-file pr.md
```

Ask for a review, add a label and assign someone, in one command:

```console
$ gh pr edit <n> -R <owner>/<repo> --add-reviewer <login> --add-label <label> --add-assignee <login>
```

A closing keyword in the body, such as `Closes #123`, closes the issue when the pull request merges. Check which issues GitHub linked:

```console
$ gh pr view <n> -R <owner>/<repo> --json closingIssuesReferences --jq '.closingIssuesReferences[] | [.number, .title] | @tsv'
```

Bring your branch up to date with `main` by rebasing it on GitHub, instead of adding a merge commit. GitHub rewrites the branch, so pull or reset your local copy afterwards:

```console
$ gh pr update-branch <n> -R <owner>/<repo> --rebase
```

If CI did not start for your latest push, for example after a lost webhook, push an empty commit (`git commit --allow-empty`, see [the Git manual](/docs/git/#the-daily-loop)) rather than closing and reopening the pull request.

## Install the Review Scripts

The review steps above repeat for every pull request, so this section gives the seven scripts this manual uses, in full. Each one runs inside a clone of the repository you review and uses `gh` for GitHub. Nothing here pushes, comments, approves, or merges. `pr-regress.sh` runs the pull request's code, so run it only in the restricted environment that [Run the Repository's Own Checks](#run-the-repositorys-own-checks) describes. Each script's header says what its output means; the review sections explain each result and its limits. They run in bash on macOS and Linux; you can call them from zsh, because each script starts bash itself.

You need bash, git 2.38 or later, and the GitHub CLI signed in. `pr-probes.sh` also needs `jq`.

Make a directory for them:

```console
$ mkdir -p ~/bin
```

If `~/bin` is not already on your `PATH`, add this line to `~/.zshrc` (zsh) or `~/.bashrc` (bash), then open a new terminal:

```bash
export PATH="$HOME/bin:$PATH"
```

Save each script below into `~/bin` under its name, then make them executable:

```console
$ chmod +x ~/bin/pr-*.sh
```

### pr-sweep.sh

Test-merges every open pull request that targets `main` (or the base branch you name) and prints one row each, oldest first. It needs git 2.38 or later for `git merge-tree --write-tree`:

```bash title="pr-sweep.sh"
#!/usr/bin/env bash
# pr-sweep.sh: one line per open pull request, oldest first, showing whether it
# still applies to main. Needs git 2.38 or later (merge-tree --write-tree).
#
#   pr-sweep.sh <owner>/<repo> [<base-branch>]   run inside a clone of that repository
#
# Lists only pull requests that target <base-branch> (default main), so each
# one is compared with the branch it would merge into.
# Columns: PR, age in days, commits main gained since the PR's base, files the
# PR touches, how many of those main has changed since, and the test merge:
#   NOOP           merging changes nothing: the work is already on main
#   clean:F,+A,-D  merges cleanly and would still change F files
#   CONFLICT:N     N conflict messages from the test merge
set -euo pipefail

repo="${1:?usage: pr-sweep.sh <owner>/<repo> [<base-branch>]}"
base_branch="${2:-main}"
case "$(git remote get-url origin)" in
  *"/$repo" | *"/$repo.git" | *":$repo" | *":$repo.git") ;;
  *) echo "origin is not $repo; run this inside a clone of it" >&2; exit 2 ;;
esac
git fetch --quiet origin "$base_branch" '+refs/pull/*/head:refs/pr/*'
main=$(git rev-parse "origin/$base_branch")
main_tree=$(git rev-parse "${main}^{tree}")
now=$(date +%s)

printf 'PR\tAGE\tBEHIND\tFILES\tMAIN_TOUCHED\tTEST_MERGE\tTITLE\n'
gh pr list -R "$repo" --state open --base "$base_branch" --limit 1000 \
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
# one screen. Read-only on GitHub.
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
gh api --paginate "repos/$repo/pulls/$n/reviews" \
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
# and which of the PR's added lines main already contains. Every result is a
# lead to read, not proof. Read-only on GitHub.
#
#   pr-superseded.sh <owner>/<repo> <pr-number>     run inside a clone
set -euo pipefail

repo="${1:?usage: pr-superseded.sh <owner>/<repo> <pr-number>}"
n="${2:?usage: pr-superseded.sh <owner>/<repo> <pr-number>}"
base_ref=$(gh pr view "$n" -R "$repo" --json baseRefName --jq .baseRefName)
git fetch --quiet origin "$base_ref" "+refs/pull/$n/head:refs/pr/$n"
target="origin/$base_ref"
head="refs/pr/$n"
base=$(git merge-base "$target" "$head")

echo "== Commits on main since the PR's base that touch its files"
files=()
while IFS= read -r f; do files+=("$f"); done < <(git diff --name-only "$base" "$head")
git log --oneline --no-merges "$base..$target" -- "${files[@]}" | head -25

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
  if git grep -qF -- "$line" "$target" -- "${files[@]}" 2>/dev/null; then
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
# into today's base branch (usually main), in a throwaway worktree, so you test what will actually
# ship. The merge is staged, not committed, so no signing prompt. Prints the
# worktree path. Remove it with:
#   git worktree remove --force <path>
#
#   pr-merged-tree.sh <pr-number> [<dir>]      run inside a clone
set -euo pipefail

n="${1:?usage: pr-merged-tree.sh <pr-number> [<dir>]}"
dir="${2:-${TMPDIR:-/tmp}/pr-$n-merged}"
base_ref=$(gh pr view "$n" --json baseRefName --jq .baseRefName)
git fetch --quiet origin "$base_ref" "+refs/pull/$n/head:refs/pr/$n"
git worktree add --quiet --detach "$dir" "origin/$base_ref"
if ! git -C "$dir" merge --quiet --no-ff --no-commit "refs/pr/$n" >/dev/null 2>&1; then
  echo "CONFLICT: the PR does not merge into $base_ref; conflicted files:" >&2
  git -C "$dir" diff --name-only --diff-filter=U >&2
  git -C "$dir" merge --abort
  git worktree remove --force "$dir"
  exit 1
fi
echo "$dir"
```

### pr-regress.sh

Runs the same checks on the pull request's base branch and on the merged tree and compares them. It detects Go, Rust, Python, and shell checks from the touched files, or runs the command you pass after `--`. It passes file paths and your command's arguments to each tool as separate arguments, so paths with spaces work, and it writes each run to a new directory instead of reusing an old one:

```bash title="pr-regress.sh"
#!/usr/bin/env bash
# pr-regress.sh: run the same checks on the pull request's base branch and on
# the base plus the pull request, then compare. Every verdict is a lead; see
# "Separate Regressions From Old Failures" for what each one means. This runs
# the pull request's code, so use it only in a disposable environment that
# holds none of your credentials.
#
#   pr-regress.sh <pr-number>                       detect checks from the touched files
#   pr-regress.sh <pr-number> -- <command> [args]   run your own command on both trees
#
# Detected checks, one per touched area:
#   Go      go vet, then go test, for each touched package
#   Rust    cargo test --locked in each touched crate
#   Python  pytest (or unittest) in each touched directory that holds tests
#   Shell   shellcheck -S warning on each touched script
# Each run gets a new directory under $TMPDIR (or /tmp) holding the logs and the
# repository, base and head IDs. The two worktrees are removed on exit.
# Exit status: 0 nothing flagged, 1 a candidate regression, a new failing check
# or a merge conflict, 2 incomplete (no checks found, a tool missing, a check
# failing on both trees, or a setup error). 0 is not an approval.
set -uo pipefail

n="${1:?usage: pr-regress.sh <pr-number> [-- <command> [args]]}"
case "$n" in '' | *[!0-9]*) echo "not a pull request number: $n" >&2; exit 2 ;; esac
shift
custom=()
if [ "${1:-}" = "--" ]; then shift; custom=("$@"); fi

base_ref=$(gh pr view "$n" --json baseRefName --jq .baseRefName) || exit 2
git fetch --quiet origin "$base_ref" "+refs/pull/$n/head:refs/pr/$n" || exit 2
base_sha=$(git rev-parse --verify "origin/$base_ref^{commit}") || exit 2
head_sha=$(git rev-parse --verify "refs/pr/$n^{commit}") || exit 2
work=$(mktemp -d "${TMPDIR:-/tmp}/pr-$n-regress.XXXXXX") || exit 2
mkdir "$work/logs"
printf 'repo %s\nbase %s %s\nhead %s\n' \
  "$(git remote get-url origin)" "$base_ref" "$base_sha" "$head_sha" | tee "$work/ids.txt"

created=()
cleanup() {
  local t
  for t in ${created[@]+"${created[@]}"}; do git worktree remove --force "$t"; done
}
trap cleanup EXIT
for t in base merged; do
  git worktree add --quiet --detach "$work/$t" "$base_sha" || exit 2
  created+=("$work/$t")
done
if ! git -C "$work/merged" merge --quiet --no-ff --no-commit "$head_sha" >/dev/null 2>&1; then
  echo "CONFLICT: resolve the merge first; conflicted files:"
  git -C "$work/merged" diff --name-only --diff-filter=U
  exit 1
fi

# The checks, as parallel arrays: label, kind, directory, path argument.
labels=(); kinds=(); dirs=(); args=()
add_check() { # label kind dir arg; skips a label already listed
  local i
  for ((i = 0; i < ${#labels[@]}; i++)); do [ "${labels[$i]}" = "$1" ] && return; done
  labels+=("$1"); kinds+=("$2"); dirs+=("$3"); args+=("$4")
}
nearest() { # nearest ancestor directory of $2 (in tree $1) that holds file $3
  local d; d=$(dirname "$2")
  while :; do
    [ -f "$1/$d/$3" ] && { echo "$d"; return; }
    [ "$d" = "." ] && return 1
    d=$(dirname "$d")
  done
}
if [ "${#custom[@]}" -gt 0 ]; then
  add_check "custom: ${custom[*]}" custom . ""
else
  while IFS= read -r -d '' f; do
    case "$f" in
      *.go | */go.mod | go.mod)
        mod=$(nearest "$work/merged" "$f" go.mod) || continue
        pkg=$(dirname "${f#"$mod"/}"); [ "$mod" = "." ] && pkg=$(dirname "$f")
        case "$f" in *go.mod) pkg=".";; esac
        add_check "go vet $mod/$pkg" govet "$mod" "./$pkg/..."
        add_check "go test $mod/$pkg" gotest "$mod" "./$pkg/..." ;;
      *.rs | *Cargo.toml | *Cargo.lock)
        crate=$(nearest "$work/merged" "$f" Cargo.toml) || continue
        add_check "cargo test $crate" cargo "$crate" "" ;;
      *.py)
        dir=$(dirname "$f"); has_tests=no
        for t in "$work/merged/$dir"/test_*.py "$work/merged/$dir"/*_test.py; do
          [ -e "$t" ] && { has_tests=yes; break; }
        done
        [ -d "$work/merged/$dir/tests" ] && has_tests=yes
        if [ "$has_tests" = yes ]; then
          if python3 -m pytest --version >/dev/null 2>&1; then
            add_check "pytest $dir" pytest "$dir" ""
          else
            add_check "unittest $dir" unittest "$dir" ""
          fi
        fi ;;
      *.sh)
        add_check "shellcheck $f" shellcheck . "./$f" ;;
    esac
  done < <(git -C "$work/merged" diff --cached -z --name-only --diff-filter=AMR "$base_sha")
fi
if [ "${#labels[@]}" -eq 0 ]; then
  echo "No checks detected for the touched files. Pass one: pr-regress.sh $n -- <command>"
  exit 2
fi

run() { # tree index -> prints PASS, FAIL, SKIPPED or ABSENT; writes a log
  local tree=$1 i=$2 log="$work/logs/$2-$1.log" tool=""
  case "${kinds[$i]}" in
    govet | gotest) tool=go ;; cargo) tool=cargo ;;
    pytest | unittest) tool=python3 ;; shellcheck) tool=shellcheck ;;
  esac
  if [ -n "$tool" ] && ! command -v "$tool" >/dev/null 2>&1; then
    echo "$tool is not installed" >"$log"; echo SKIPPED; return
  fi
  if [ ! -d "$work/$tree/${dirs[$i]}" ]; then echo ABSENT; return; fi
  if (
    cd "$work/$tree/${dirs[$i]}" || exit 1
    case "${kinds[$i]}" in
      govet) go vet "${args[$i]}" ;;
      gotest) go test "${args[$i]}" ;;
      cargo) cargo test --locked -q ;;
      pytest) python3 -m pytest -q ;;
      unittest) python3 -m unittest discover -s . -p 'test_*.py' ;;
      shellcheck) shellcheck -S warning "${args[$i]}" ;;
      custom) "${custom[@]}" ;;
    esac
  ) >"$log" 2>&1; then echo PASS; else echo FAIL; fi
}

printf '%-50s %-7s %-7s %s\n' CHECK BASE MERGED VERDICT
regressions=0; incomplete=0
for ((i = 0; i < ${#labels[@]}; i++)); do
  before=$(run base "$i"); after=$(run merged "$i")
  case "$before/$after" in
    PASS/PASS) verdict="ok" ;;
    ABSENT/PASS) verdict="new, passes" ;;
    PASS/FAIL) verdict="candidate regression"; regressions=$((regressions + 1)) ;;
    ABSENT/FAIL) verdict="new check fails"; regressions=$((regressions + 1)) ;;
    FAIL/PASS) verdict="no longer fails: confirm the cause" ;;
    FAIL/FAIL) verdict="both fail: compare the logs"; incomplete=$((incomplete + 1)) ;;
    SKIPPED/*) verdict="not run: $(head -1 "$work/logs/$i-base.log")"; incomplete=$((incomplete + 1)) ;;
    *) verdict="$before/$after"; incomplete=$((incomplete + 1)) ;;
  esac
  printf '%-50s %-7s %-7s %s\n' "${labels[$i]:0:50}" "$before" "$after" "$verdict"
  if [ "$after" = FAIL ]; then
    printf '%52s %s\n' "why:" "$(grep -v '^[[:space:]]*$' "$work/logs/$i-merged.log" | tail -1 | cut -c1-90)"
  fi
done
echo "Logs and IDs: $work"
[ "$regressions" -eq 0 ] || exit 1
[ "$incomplete" -eq 0 ] || exit 2
```

### pr-probes.sh

Runs the ten mechanical probes from [Run the Same Probes Every Time](#run-the-same-probes-every-time) and prints only what needs a human look. It also needs `jq`:

```bash title="pr-probes.sh"
#!/usr/bin/env bash
# pr-probes.sh: run the mechanical probes on one pull request and print only
# what needs a human look. Each probe is cheap; together they show where to
# read closely before you read a line of code. Read-only.
#
#   pr-probes.sh <owner>/<repo> <pr-number>        run inside a clone
set -euo pipefail

repo="${1:?usage: pr-probes.sh <owner>/<repo> <pr-number>}"
n="${2:?usage: pr-probes.sh <owner>/<repo> <pr-number>}"
case "$(git remote get-url origin)" in
  *"/$repo" | *"/$repo.git" | *":$repo" | *":$repo.git") ;;
  *) echo "origin is not $repo; run this inside a clone of it" >&2; exit 2 ;;
esac
pr_json=$(gh pr view "$n" -R "$repo" --json baseRefName,headRefOid,isDraft,updatedAt)
base_ref=$(jq -r .baseRefName <<<"$pr_json")
git fetch --quiet origin "$base_ref" "+refs/pull/$n/head:refs/pr/$n"
main=$(git rev-parse "origin/$base_ref")
head=$(git rev-parse "refs/pr/$n")
base=$(git merge-base "$main" "$head")
flag() { printf '  [!] %s\n' "$*"; }
ok() { printf '  ok  %s\n' "$*"; }
printf 'base %s %s\nhead %s\n' "$base_ref" "$main" "$head"

# --paginate fetches every page; --slurp and add combine them into one array.
reviews=$(gh api --paginate --slurp "repos/$repo/pulls/$n/reviews" | jq 'add // []')

echo "== 1. Does it still change anything? (test merge into main)"
if out=$(git merge-tree --write-tree "$main" "$head" 2>/dev/null); then
  if [ "$(head -1 <<<"$out")" = "$(git rev-parse "$main^{tree}")" ]; then
    flag "NOOP: merging changes nothing. The work is already on $base_ref."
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
bad=$(gh api --paginate "repos/$repo/pulls/$n/commits" --jq '.[] | select(.commit.verification.reason != "valid") | "\(.sha[0:10]) \(.commit.verification.reason)"')
count=$(git rev-list --count "$base..$head")
[ -n "$bad" ] && flag "unverified: $bad"
if [ "$count" -gt 250 ]; then
  flag "$count commits; the API lists only the first 250, so check the rest another way"
elif [ -z "$bad" ]; then
  ok "all $count commits verified"
fi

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

## Failure Modes and Fixes

These are the failures reviewers hit most often, named by what you see. Each entry gives the likely causes in order, the command that tells them apart, and the fix.

### Git Says the Pull Request Ref Is an Unknown Revision

Symptom: a command that names `refs/pr/<n>` fails with `fatal: ambiguous argument` and `unknown revision or path not in the working tree`, or `git merge-tree` prints `refs/pr/<n> - not something we can merge`.

Causes, most likely first: you have not fetched since the pull request opened; `origin` is your fork, which has no pull request refs (GitHub publishes them only in the repository the pull request targets); or the number belongs to an issue, not a pull request.

Ask the remote whether it has the pull request's head. A commit ID in the output means the ref exists there:

```console
$ git ls-remote origin 'refs/pull/<n>/head'
```

Fix: if the ref exists, fetch again with the refspec from [Review One Pull Request in Ten Minutes](#review-one-pull-request-in-ten-minutes). If it does not, list your remotes and fetch from the one that points at the target repository (`gh repo clone` of a fork names it `upstream`):

```console
$ git remote -v
```

### The Local Pull Request Head Is Older Than GitHub's

Symptom: your diff or test result does not match what the pull request page shows, often after the author pushed again.

Cause: `refs/pr/<n>` is the head as of your last fetch. Print your local head:

```console
$ git rev-parse refs/pr/<n>
```

Print the head GitHub has now:

```console
$ gh pr view <n> -R <owner>/<repo> --json headRefOid --jq .headRefOid
```

Fix: if the two IDs differ, fetch again. The leading `+` in the refspec lets the fetch replace a head that the author force-pushed. Then use [See What Changed Since Your Last Review](#see-what-changed-since-your-last-review) to read only the new commits.

### `git merge-tree` Prints a Usage Message Instead of a Tree

Symptom: `git merge-tree --write-tree` prints an error about an unknown option, or a usage summary, and no tree ID.

Cause: Git older than 2.38, which does not have the `--write-tree` mode. Print your version:

```console
$ git --version
```

Fix: install Git 2.38 or later from your package manager or from git-scm.com. The scripts in this manual need the same version.

### A Worktree Path Already Exists

Symptom: `git worktree add` fails with `fatal: '../pr-<n>-merged' already exists`, or with `is a missing but already registered worktree`.

Cause: a worktree from an earlier review of the same pull request is still there, or its directory was deleted without `git worktree remove`, so Git still holds a record of it. List the worktrees Git knows about:

```console
$ git worktree list
```

Fix: if the path is listed and its directory exists, remove it as in [Clean Up](#clean-up). If the directory is gone, clear the stale record, then add the worktree again:

```console
$ git worktree prune
```

### Merge Is Blocked Waiting for Required Checks

Symptom: the merge box lists a required check as "Expected" with "Waiting for status to be reported", or as "Pending", and `gh pr merge` refuses.

Causes, most likely first: the checks have not finished on the current head; the branch is behind `main` and the rules require it to be up to date; or the workflow that produces the check never ran, because a path filter, a branch filter or a commit message skipped it. GitHub keeps the check of a skipped workflow in the "Pending" state, and it blocks the merge.

Print the merge state. `BEHIND` means the branch must be updated first:

```console
$ gh pr view <n> -R <owner>/<repo> --json mergeStateStatus --jq .mergeStateStatus
```

List the required checks and their state. A required check that is missing from the list, or that never leaves pending, points at a workflow that did not run:

```console
$ gh pr checks <n> -R <owner>/<repo> --required
```

If the branch is behind, update it with the latest `main`:

```console
$ gh pr update-branch <n> -R <owner>/<repo>
```

Wait for the required checks to finish, then merge:

```console
$ gh pr checks <n> -R <owner>/<repo> --watch --required
```

If a skipped workflow is the cause, a repository admin removes the path or branch filter from the required workflow, or requires a check that always runs. Do not bypass the rule to merge.

### An Approval Disappeared After a Push

Symptom: the pull request had an approval, the author pushed, and the approval no longer counts.

Cause: the ruleset has **Dismiss stale pull request approvals when new commits are pushed** or **Require approval of the most recent reviewable push**, and the author pushed after the approval. That is the rule working. Print the review settings of the ruleset's pull request rule:

```console
$ gh api repos/<owner>/<repo>/rules/branches/main --jq '.[] | select(.type == "pull_request") | .parameters'
```

`dismiss_stale_reviews_on_push` or `require_last_push_approval` set to `true` confirms the cause.

Fix: re-review the new commits with `git range-diff`, as in [See What Changed Since Your Last Review](#see-what-changed-since-your-last-review), then approve again.

### A Signed Commit Shows bad_email or unknown_key

Symptom: the commit verification reason from [Check Every Commit Is Signed and Verified](#check-every-commit-is-signed-and-verified) is `bad_email` or `unknown_key`.

Cause: `bad_email` means the commit's author email is not an identity on the signing key as GitHub stores it; `unknown_key` means the key is not registered on the author's account at all. Compare the emails on the author's registered GPG keys with the commit.

List the key IDs and emails GitHub holds for the author:

```console
$ gh api users/<login>/gpg_keys --jq '.[] | {key_id, emails: [.emails[].email]}'
```

Show the commit's author email and signer:

```console
$ git log -1 --format='%ae %GS' <sha>
```

Fix: add the commit's email as an identity on the key locally, upload the updated key to GitHub, then re-sign the commits (for example with an interactive rebase that amends each one) and push them. GitHub stores each commit's verification when it is first pushed and keeps it, so fixing the key does not change the result for commits already pushed; only new, re-signed commits verify. For SSH signing keys, register the key as a signing key, not only as an authentication key. [The Git manual](/docs/git/#sign-commits-with-a-gpg-key) covers setting up signing.

### A pull_request_target Workflow Fails Before Any Job Starts

Symptom: a workflow triggered by `pull_request_target` fails with an error annotation and no job logs.

Cause: since 2 December 2026, GitHub blocks the `pull_request_target` event in public repositories by default unless an Actions event policy allows it.

Fix: this is a repository or organization setting, not a change to the pull request. [The Open Source Repos manual](/docs/open_source_repos/#a-pull_request_target-workflow-fails-before-any-job-starts) gives the command that lists the policies, the policy change, and how to trigger the run again.

### `gh api` Returns HTTP 403 or 404

Symptom: a `gh api` command from this manual fails with `HTTP 403` or `HTTP 404`, although you can open the repository in a browser.

Causes, most likely first: your account lacks the role the endpoint needs; the token lacks a scope the endpoint needs; or the owner or repository name is wrong. A scope is a permission granted to a token. The default `gh auth login` grants the `repo` scope, which includes `security_events`. A token you set yourself in the `GH_TOKEN` environment variable may have fewer scopes; the Dependabot alerts endpoint, for example, needs `repo` or `security_events`, or `public_repo` for public repositories only. GitHub answers 404 instead of 403 for private resources you cannot see, so a 404 does not prove the path is wrong.

Show the signed-in account, where its token comes from, and its scopes:

```console
$ gh auth status
```

Fix: if a scope is missing from a token that `gh auth login` created, add the scope to it (this opens a browser sign-in):

```console
$ gh auth refresh -s security_events
```

If the token comes from `GH_TOKEN`, `gh auth refresh` cannot change it; create a new token with the scope and set `GH_TOKEN` to it. If the scopes are right, ask a repository admin for the role the endpoint needs.

### A Review or Comment Posted Under the Wrong Account

Symptom: your review, comment or pull request appears under another name, such as a second personal account or a bot. Causes, most likely first: `gh` has more than one account signed in and the wrong one is active; or a `GH_TOKEN` or `GITHUB_TOKEN` variable in your shell overrides the stored account. `gh auth status` lists every account, marks the active one, and names the variable when a token comes from the environment:

```console
$ gh auth status
```

Fix: switch to the right account with `gh auth switch --user <login>`, or unset the variable in that shell. Then edit or delete the wrong post and post it again; GitHub does not move a comment from one account to another.

### `gh pr create` Says There Are No Commits Between the Branches

Symptom: `gh pr create` fails with `No commits between main and <branch>`. Causes: the branch was never pushed, or was pushed before your last commits; or `--base` names a branch that already contains every commit. Show the commits your branch has that `main` on the remote does not:

```console
$ git log --oneline origin/main..<branch>
```

Fix: if the list is empty, there is nothing to propose. If it is not, push the branch with `git push -u origin <branch>` and run `gh pr create` again.

### Merge Refused: Head Branch Was Modified

Symptom: `gh pr merge --match-head-commit <sha>` fails with `Head branch was modified. Review and try the merge again.` Someone pushed to the pull request after you reviewed it, so the head is no longer `<sha>`. This is the guard working. Print the head now:

```console
$ gh pr view <n> -R <owner>/<repo> --json headRefOid --jq .headRefOid
```

Fix: read what changed since your review with `git range-diff`, as in [See What Changed Since Your Last Review](#see-what-changed-since-your-last-review), then merge with the new head commit.

### A Loop Over $files Runs Once

Symptom: a `for f in $files` loop in your terminal runs once, with every file name in one long word.

Cause: zsh, the default shell on macOS, does not split an unquoted variable on spaces or newlines. bash does. Command substitution does split in zsh, so the simplest fix is to loop over the command directly:

```console
$ for f in $(git diff --name-only origin/main...refs/pr/<n>); do echo "$f"; done
```

When the list is already in a variable, split it explicitly with zsh's `${=name}` form:

```console
$ for f in ${=files}; do echo "$f"; done
```

### `gh api` Rejects the `--arg` Flag

Symptom: `gh api ... --jq ... --arg` fails with `unknown flag: --arg`.

Cause: `gh api --jq` takes a filter only and has no `--arg` option. Pipe the JSON to `jq` when you need variables:

```console
$ gh api repos/<owner>/<repo>/pulls/<n> | jq --arg x "<value>" '{x: $x, title}'
```

## Quick Reference

The commands below appear in the sections above, in review order. Replace `<owner>/<repo>`, `<n>` and the other placeholders with your values; add `-R <owner>/<repo>` to `gh pr` commands when you run them outside a clone.

| Task | Command |
| --- | --- |
| Fetch every PR head | `git fetch origin main '+refs/pull/*/head:refs/pr/*'` |
| Local head versus GitHub's | `git rev-parse refs/pr/<n>`, then `gh pr view <n> --json headRefOid` |
| Backlog, oldest first | `gh pr list --state open --json number,createdAt,title --jq 'sort_by(.createdAt)[]'` |
| Reviews and their commit | `gh api --paginate repos/<owner>/<repo>/pulls/<n>/reviews --jq '.[] \| [.user.login, .state, .commit_id]'` |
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
| Merge state (`BEHIND`, `DIRTY`, `BLOCKED`, `CLEAN`) | `gh pr view <n> --json mergeStateStatus` |
| Why a check failed | `gh run view <run-id> --log-failed` |
| Ruleset rules on main | `gh api repos/<owner>/<repo>/rules/branches/main` |
| Commit verification (first 250 commits) | `gh api --paginate repos/<owner>/<repo>/pulls/<n>/commits --jq '.[].commit.verification.reason'` |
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
| List worktrees | `git worktree list` |
| Remove a worktree | `git worktree remove --force <path>` |
| Account and token scopes | `gh auth status` |
| Pull requests waiting on you | `gh pr list --search "review-requested:@me"` |
| Unreviewed, oldest first | `gh pr list --search "review:none sort:created-asc"` |
| Dependency bot pull requests | `gh pr list --app dependabot` |
| Pull request for a branch | `gh pr list --head <branch> --state all` |
| Search merged PRs across an org | `gh search prs "<keywords>" --owner <org> --merged` |
| Diff without a clone | `gh pr diff <n>`, add `--name-only` for file names |
| Conversation | `gh pr view <n> --comments` |
| Inline review comments | `gh api --paginate repos/<owner>/<repo>/pulls/<n>/comments` |
| Compare two refs on GitHub | `gh api repos/<owner>/<repo>/compare/<base>...<head>` |
| Failing checks with links | `gh pr checks <n> --json name,bucket,link --jq '.[] \| select(.bucket == "fail")'` |
| Checks on an older commit | `gh api repos/<owner>/<repo>/commits/<sha>/check-runs` |
| Callers in other repositories | `gh search code "<symbol>" --owner <org>` |
| PR head in its own directory | `gh pr checkout <n> --worktree <path>` |
| Who you will post as | `gh api user --jq .login` |
| Switch accounts | `gh auth switch --user <login>` |
| Post a review from a file | `gh pr review <n> --comment --body-file review.md` (or `--approve`, `--request-changes`) |
| Comment from a file | `gh pr comment <n> --body-file reply.md` |
| Close with a reason | `gh pr close <n> --comment "<reason>"` |
| Merge when the rules are met | `gh pr merge <n> --auto --squash` |
| Confirm a merge | `gh pr view <n> --json state,mergedAt,mergedBy,mergeCommit` |
| Open a pull request | `gh pr create --base main --head <branch> --title "<title>" --body-file pr.md` |
| Draft to ready, and back | `gh pr ready <n>`, `gh pr ready <n> --undo` |
| Retarget a stacked PR | `gh pr edit <n> --base main` |
| Request a reviewer | `gh pr edit <n> --add-reviewer <login>` |

## Sources

- [GitHub CLI manual](https://cli.github.com/manual/): `gh pr`, `gh run`, `gh api` and their flags.
- [Git documentation](https://git-scm.com/docs): `git merge-tree`, `git range-diff`, `git cherry`, `git worktree` and `git grep`.
- [GitHub REST API: pull request reviews](https://docs.github.com/en/rest/pulls/reviews): the `commit_id` on each review.
- [GitHub REST API: repository rules](https://docs.github.com/en/rest/repos/rules): rules for a branch, rulesets only.
- [GitHub: available rules for rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets): stale approval dismissal, most recent push approval, up-to-date branches.
- [GitHub: troubleshooting required status checks](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks): "Expected" checks, skipped workflows that stay pending, and up-to-date branches.
- [GitHub REST API: Dependabot alerts](https://docs.github.com/en/rest/dependabot/alerts): the scopes the alerts endpoint needs.
- [GitHub: scopes for OAuth apps](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps): `security_events` as part of the `repo` scope.
- [GitHub: about commit signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification): verification reasons and persistent verification.
- [GitHub changelog: pull_request_target blocked by default December 2](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2): the default event rule.
- [GitHub changelog: safer pull_request_target defaults for actions/checkout](https://github.blog/changelog/2026-06-18-safer-pull_request_target-defaults-for-github-actions-checkout): `allow-unsafe-pr-checkout`.
- [Google engineering practices: the standard of code review](https://google.github.io/eng-practices/review/reviewer/standard.html) and [speed of code reviews](https://google.github.io/eng-practices/review/reviewer/speed.html): the approval bar, `Nit:` and the one-business-day response.
- [gitleaks](https://github.com/gitleaks/gitleaks): the `git` scan mode and `--log-opts`.
- [Trivy documentation](https://trivy.dev): image scanning flags.
- [crane (go-containerregistry)](https://github.com/google/go-containerregistry/blob/main/cmd/crane/doc/crane.md): `crane digest` and `crane config`.
- [gh pr](https://cli.github.com/manual/gh_pr), [gh search](https://cli.github.com/manual/gh_search) and [gh auth switch](https://cli.github.com/manual/gh_auth_switch): list filters, `--app`, `checkout --worktree`, review and comment flags, auto-merge, and account switching.
- [GitHub: searching issues and pull requests](https://docs.github.com/en/search-github/searching-on-github/searching-issues-and-pull-requests): `review-requested:`, `review:none` and `sort:` qualifiers.
- [GitHub REST API: pull request review comments](https://docs.github.com/en/rest/pulls/comments), [compare two commits](https://docs.github.com/en/rest/commits/commits#compare-two-commits), [check runs](https://docs.github.com/en/rest/checks/runs) and [commit statuses](https://docs.github.com/en/rest/commits/statuses): inline comments, the 300-file compare limit, and checks per commit.
- [GitHub REST API: search code](https://docs.github.com/en/rest/search/search#search-code): default-branch indexing and the 1,000-result limit.
- [GitHub: changing the base branch of a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/changing-the-base-branch-of-a-pull-request): automatic retargeting when a base branch is deleted.
- [GitHub: automatically merging a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/incorporating-changes-from-a-pull-request/automatically-merging-a-pull-request): auto-merge and the repository setting it needs.

Checked and current as of 9 December 2026.

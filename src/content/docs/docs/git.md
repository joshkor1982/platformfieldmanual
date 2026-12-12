---
title: "Git Field Manual"
description: "Commit, branch, rebase, search history, undo mistakes, sign your work and recover lost commits with Git 2.56, offline and from the command line."
sidebar:
  label: "Git"
  order: 54
---

Download the [Git PDF](/field-manuals/git.pdf) for offline use, the [EPUB](/field-manuals/epub/git.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#git-field-manual).

## About This Manual

This manual covers the Git command line you use every day and the commands that get you out of trouble: setup and commit signing, the daily commit loop, branches, merge and rebase, reading and searching history, undoing mistakes, stash, bisect, remotes, tags, worktrees and recovery. It is for an engineer who is comfortable in a shell and wants exact commands that work with no network. Hosting platforms are in [the GitLab manual](/docs/gitlab/), automated builds in [the CI/CD Pipelines manual](/docs/pipelines/), and code review in [the Reviewing Pull Requests manual](/docs/pr_review/). If you push over SSH, set up a key first with [the SSH manual](/docs/ssh/).

The manual was checked against the official documentation at git-scm.com on 2026-12-09 and written against **Git 2.56.1**, released 2026-10-26. Everything works on Git 2.40 or later unless a section names a newer version. Git 3.0 has no release date yet; when it ships, new repositories default to a branch named `main`, SHA-256 object names and the reftable reference format, and existing repositories keep working as they are. Placeholders sit in angle brackets: `<branch>`, `<sha>`, `<path>`, `<remote>` and `<tag>` mean what they say.

## What It Is

Git is a version control system: it records snapshots of a set of files over time, so you can see what changed, when, by whom and why, and go back to any earlier state. It is distributed, which means every clone holds the full history. You can commit, branch, read the log and recover mistakes with no server at all; the network matters only when you exchange work with another copy.

A handful of ideas explain every command in this manual:

- A **commit** is a snapshot of the whole project plus a message, an author, a date and a pointer to its parent commit. Git names each commit by a hash of its contents, shown in short form such as `3f9a2c1`. Today that hash is SHA-1 by default; `git init --object-format=sha256` creates a SHA-256 repository.
- A **branch** is a movable name that points at one commit. Committing on a branch moves the name forward to the new commit.
- **HEAD** is the commit you have checked out, usually by way of a branch.
- Your files live in three places. The **working tree** is the files on disk. The **index**, also called the staging area, holds what the next commit will contain. The **repository** in `.git/` holds every commit.
- A **remote** is a named URL for another copy of the repository, usually called `origin`. A **remote-tracking branch** such as `origin/main` is your local record of where that remote's branch was at your last fetch.

A concrete example: you edit `app.conf`, run `git add app.conf` to copy that change into the index, run `git commit` to record a snapshot, and run `git push` to send the new commit to `origin`. Until the push, the commit exists only on your machine.

In a platform, Git holds the source of truth: application code, infrastructure definitions and, with GitOps, the desired state of clusters. [The Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/) show controllers that deploy straight from a Git repository.

## Install and Configure Git

Most systems ship Git through the package manager. Distribution packages often lag the upstream release, so check what you have before relying on a feature that names a version.

Show the installed version:

```console
$ git --version
```

Install Git on Debian or Ubuntu:

```console
$ sudo apt install git
```

Install Git on Fedora or Red Hat Enterprise Linux:

```console
$ sudo dnf install git
```

On macOS, `xcode-select --install` installs Apple's build of Git, and Homebrew's `brew install git` installs the current upstream release.

Git records a name and an email in every commit you make, so set both before your first commit.

Set your name:

```console
$ git config --global user.name "<your name>"
```

Set your email:

```console
$ git config --global user.email "<you@example.com>"
```

Git 2.x still names the first branch of a new repository `master` and prints a hint about it. Set the name you want for new repositories:

```console
$ git config --global init.defaultBranch main
```

The next settings make daily work smoother. Make `git pull` rebase your local commits instead of creating a merge commit:

```console
$ git config --global pull.rebase true
```

Stash dirty files automatically around a rebase:

```console
$ git config --global rebase.autostash true
```

Prune remote-tracking branches that were deleted on the remote, on every fetch:

```console
$ git config --global fetch.prune true
```

Let the first push of a new branch create its upstream automatically (Git 2.37 and later):

```console
$ git config --global push.autoSetupRemote true
```

List every setting and the file it came from:

```console
$ git config --list --show-origin
```

### Sign Commits With an SSH Key

A signature proves that a commit came from the holder of a key, and hosting platforms show signed commits as verified. SSH signing (Git 2.34 and later) reuses the key you already authenticate with.

Tell Git to sign with SSH:

```console
$ git config --global gpg.format ssh
```

Point Git at your public key:

```console
$ git config --global user.signingkey ~/.ssh/id_ed25519.pub
```

Sign every commit without typing `-S`:

```console
$ git config --global commit.gpgsign true
```

Sign every annotated tag:

```console
$ git config --global tag.gpgsign true
```

To verify SSH signatures locally, Git needs an allowed signers file that maps each identity to its public key, one line per identity:

```text
you@example.com ssh-ed25519 AAAAC3Nza<rest-of-public-key>
```

Tell Git where that file lives:

```console
$ git config --global gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers
```

Verify the signature on the last commit:

```console
$ git verify-commit HEAD
```

### Sign Commits With a GPG Key

GPG signing works the same way with an OpenPGP key from GnuPG. Leave `gpg.format` unset, or set it to `openpgp`.

List your secret keys with long key IDs:

```console
$ gpg --list-secret-keys --keyid-format=long
```

Use one key ID for signing:

```console
$ git config --global user.signingkey <key-id>
```

Sign one commit explicitly:

```console
$ git commit -S -m "<message>"
```

Show signatures in the log:

```console
$ git log --show-signature -3
```

## Start a Repository

You either copy an existing repository or create a new one. Cloning copies the full history and sets up `origin` for you.

Clone a repository:

```console
$ git clone <url>
```

Create a new repository in the current directory:

```console
$ git init
```

A `.gitignore` file in the repository root lists paths Git should never track, one pattern per line, such as `*.log` or `build/`. Commit it like any other file.

## The Daily Loop

Most days are the same loop: check what changed, stage it, commit it, and exchange commits with the remote.

Show the branch, its upstream and one line per changed file:

```console
$ git status -sb
```

Stage one file:

```console
$ git add <path>
```

Stage interactively, hunk by hunk:

```console
$ git add -p
```

Stage everything, including deletions:

```console
$ git add -A
```

Commit with a one-line message:

```console
$ git commit -m "<message>"
```

Commit all changes to tracked files without staging first:

```console
$ git commit -am "<message>"
```

Push the current branch:

```console
$ git push
```

Push a new branch and set its upstream:

```console
$ git push -u origin <branch>
```

Pull with rebase, keeping your local commits on top:

```console
$ git pull --rebase
```

See what you are about to push:

```console
$ git log --oneline @{upstream}..HEAD
```

## Branching and Merging

Branches are cheap, so make one for each piece of work and merge it back when it is done.

List local branches with their upstreams and last commits:

```console
$ git branch -vv
```

Create a branch and switch to it:

```console
$ git switch -c <branch>
```

Switch back to the previous branch:

```console
$ git switch -
```

Merge a branch into the current one:

```console
$ git merge <branch>
```

Merge with a merge commit even when a fast-forward is possible:

```console
$ git merge --no-ff <branch>
```

Abort a conflicted merge and return to the state before it:

```console
$ git merge --abort
```

List branches already merged into the current branch:

```console
$ git branch --merged
```

Delete a merged branch:

```console
$ git branch -d <branch>
```

:::caution
`-D` deletes a branch whether or not it is merged. Commits on it become unreachable and survive only in the reflog until garbage collection.
:::

Force-delete an unmerged branch:

```console
$ git branch -D <branch>
```

Rename the current branch:

```console
$ git branch -m <new-name>
```

Delete a branch on the remote:

```console
$ git push origin --delete <branch>
```

## Rebase

Merging joins two lines of history with a merge commit. Rebasing instead replays your commits, one by one, on top of another commit, which gives a straight history and new commit IDs.

:::caution
Rebase rewrites commits. Never rebase commits that others have already pulled; rewrite only branches you own.
:::

Replay the current branch onto main:

```console
$ git rebase main
```

Edit the last five commits interactively:

```console
$ git rebase -i HEAD~5
```

Git opens an editor with one line per commit. Change the word at the start of a line to choose what happens to that commit:

| Action | Effect |
| --- | --- |
| `pick` | Keep the commit as is. |
| `reword` | Keep it, and stop to edit the message. |
| `edit` | Stop at it so you can amend the content. |
| `squash` | Fold it into the previous commit and combine the messages. |
| `fixup` | Fold it into the previous commit and discard this message. |
| `drop` | Delete the commit. |

Mark a new commit as a fix for an earlier one:

```console
$ git commit --fixup <sha>
```

Fold all fixup commits into place automatically:

```console
$ git rebase -i --autosquash main
```

Move a branch from one base to another, taking only its own commits:

```console
$ git rebase --onto <new-base> <old-base> <branch>
```

When one branch is built on another (a stack), rebase the top branch and move every branch in the stack with it (Git 2.38 and later):

```console
$ git rebase --update-refs main
```

After fixing a conflict and staging the file, continue:

```console
$ git rebase --continue
```

Skip the commit that conflicts:

```console
$ git rebase --skip
```

Abort and return to the state before the rebase:

```console
$ git rebase --abort
```

## Inspecting History

Reading history answers most questions about a repository: what changed, who changed it, and in which commit.

Show one line per commit, with a graph and branch labels:

```console
$ git log --oneline --graph --decorate --all
```

Show the last ten commits with the files each changed:

```console
$ git log --stat -10
```

Show full patches for the last three commits:

```console
$ git log -p -3
```

Show commits by one author since a date:

```console
$ git log --author="<name>" --since="2026-09-01" --oneline
```

Show the history of one file, following renames:

```console
$ git log --follow --oneline -- <path>
```

Show one commit in full:

```console
$ git show <sha>
```

Show one file as it was at a commit:

```console
$ git show <sha>:<path>
```

Show unstaged changes:

```console
$ git diff
```

Show staged changes, which is what the next commit will contain:

```console
$ git diff --staged
```

Show everything that differs between two branches:

```console
$ git diff main..<branch>
```

Show only the names of changed files:

```console
$ git diff --name-only main..<branch>
```

Show who last touched lines 10 to 40 of a file:

```console
$ git blame -L 10,40 <path>
```

Blame while ignoring whitespace and following code moved between files:

```console
$ git blame -w -C <path>
```

Count commits per author:

```console
$ git shortlog -sn
```

## Searching

When you know what changed but not where or when, search the diffs, the tree or the commit messages.

Find commits that added or removed a string anywhere in their diff:

```console
$ git log -S"<string>" --oneline
```

Find commits whose diff matches a regular expression:

```console
$ git log -G"<regex>" --oneline
```

Limit either search to one file:

```console
$ git log -S"<string>" --oneline -- <path>
```

Search the working tree for a pattern, with line numbers:

```console
$ git grep -n "<pattern>"
```

Search the tree as it was at another commit or branch:

```console
$ git grep -n "<pattern>" <branch>
```

Search commit messages:

```console
$ git log --grep="<pattern>" --oneline
```

## Undoing Things

Git can undo almost anything, but the right command depends on whether the change is uncommitted, committed locally or already pushed. `git reset` moves the current branch to another commit, and its mode decides what happens to the index and your files:

| Mode | Touches | Use For |
| --- | --- | --- |
| `--soft` | HEAD only | Redo commits; changes stay staged. |
| `--mixed` | HEAD and index | The default. Unstage; changes stay in files. |
| `--hard` | HEAD, index and files | Throw work away. Destructive. |

Discard unstaged changes to one file:

```console
$ git restore <path>
```

Unstage a file, keeping the change in the working tree:

```console
$ git restore --staged <path>
```

Restore a file to its content at an older commit:

```console
$ git restore --source=<sha> <path>
```

Undo the last commit but keep everything staged:

```console
$ git reset --soft HEAD~1
```

Undo the last commit and unstage it, keeping the files:

```console
$ git reset HEAD~1
```

:::caution
`reset --hard` destroys uncommitted work in tracked files with no undo. Commit or stash first if anything in the tree matters.
:::

Throw away the last commit and all uncommitted changes:

```console
$ git reset --hard HEAD~1
```

Undo a commit that is already pushed by adding a new commit that reverses it:

```console
$ git revert <sha>
```

Revert a range without committing yet; the older commit itself is not reverted:

```console
$ git revert --no-commit <old-sha>..<new-sha>
```

:::caution
Amending rewrites the last commit. Do it only before pushing, or be prepared to force-push.
:::

Add staged changes to the previous commit, keeping its message:

```console
$ git commit --amend --no-edit
```

Preview which untracked files a clean would delete:

```console
$ git clean -nd
```

:::caution
`clean -fd` permanently deletes untracked files and directories. They were never committed, so nothing can bring them back.
:::

Delete untracked files and directories:

```console
$ git clean -fd
```

## Stash

A stash saves uncommitted changes and cleans the working tree, so you can switch tasks and come back later.

Stash tracked changes with a label:

```console
$ git stash push -m "<label>"
```

Stash untracked files too:

```console
$ git stash -u
```

List stashes:

```console
$ git stash list
```

Show the newest stash as a patch:

```console
$ git stash show -p
```

Apply a stash and keep it in the list:

```console
$ git stash apply stash@{1}
```

Apply the newest stash and drop it if it applies cleanly:

```console
$ git stash pop
```

Delete one stash:

```console
$ git stash drop stash@{1}
```

Turn a stash into a branch rooted where it was made:

```console
$ git stash branch <branch> stash@{0}
```

## Bisect

Bisect finds the commit that broke something by binary search through history. You need one known bad commit and one known good one; Git checks out the commit halfway between them and asks you which it is.

Start the search:

```console
$ git bisect start
```

Mark the current commit bad:

```console
$ git bisect bad
```

Mark a known good point:

```console
$ git bisect good <tag>
```

Test each commit Git checks out, then answer with `git bisect good` or `git bisect bad` until Git names the first bad commit. A script can answer for you: exit code 0 means good, 125 means skip this commit, and any other code from 1 to 127 means bad.

Run the search unattended:

```console
$ git bisect run <test-command>
```

Return to where you started:

```console
$ git bisect reset
```

## Remotes and Syncing

Remotes are the other copies you exchange commits with. Fetching downloads their commits into remote-tracking branches without touching your work; pushing sends yours.

List remotes with their URLs:

```console
$ git remote -v
```

Add a remote:

```console
$ git remote add <remote> <url>
```

Change a remote's URL:

```console
$ git remote set-url <remote> <url>
```

Fetch from every remote and prune deleted branches:

```console
$ git fetch --all --prune
```

Set the upstream for the current branch:

```console
$ git branch -u origin/<branch>
```

Show commits on the remote branch that you do not have yet:

```console
$ git log --oneline HEAD..origin/<branch>
```

:::caution
A force push overwrites the remote branch. `--force-with-lease` refuses if someone pushed since your last fetch; bare `--force` overwrites their work silently. Never bare-force a shared branch.
:::

Force-push safely after a rewrite:

```console
$ git push --force-with-lease origin <branch>
```

Also refuse when the lease matches but you never integrated the remote's commits locally (Git 2.30 and later):

```console
$ git push --force-with-lease --force-if-includes origin <branch>
```

## Tags and Releases

A tag is a fixed name for one commit, used to mark releases. An annotated tag also stores a tagger, a date and a message, and can be signed.

Create an annotated tag:

```console
$ git tag -a v1.4.0 -m "<message>"
```

Create a signed tag:

```console
$ git tag -s v1.4.0 -m "<message>"
```

List tags matching a pattern:

```console
$ git tag -l "v1.*"
```

Push one tag:

```console
$ git push origin v1.4.0
```

Push every local tag:

```console
$ git push origin --tags
```

Describe the current commit relative to the nearest tag, for example `v1.4.0-3-g621d945` (three commits after `v1.4.0`):

```console
$ git describe --tags --always
```

Verify a signed tag:

```console
$ git verify-tag v1.4.0
```

Delete a tag locally:

```console
$ git tag -d v1.4.0
```

Delete it on the remote:

```console
$ git push origin --delete v1.4.0
```

## Worktrees and Submodules

A worktree checks out a second branch in a second directory from the same repository: no second clone, and no stashing to switch tasks.

Add a worktree for an existing branch:

```console
$ git worktree add ../hotfix <branch>
```

Add a worktree on a new branch:

```console
$ git worktree add -b <branch> ../hotfix
```

List worktrees:

```console
$ git worktree list
```

Remove one:

```console
$ git worktree remove ../hotfix
```

A submodule is a different thing: a pointer from your repository to a specific commit of another repository, checked out in a subdirectory.

Clone a repository with its submodules in one step:

```console
$ git clone --recurse-submodules <url>
```

Initialize and fetch submodules in an existing clone:

```console
$ git submodule update --init --recursive
```

Show each submodule's pinned commit and state:

```console
$ git submodule status
```

## Recovery

Committed work is hard to lose. The **reflog** is a local log of every position HEAD and each branch has held. By default `git gc` keeps reflog entries for 90 days, and entries for commits no branch reaches any more for 30 days. If you committed something in the last few weeks, you can almost certainly get it back.

Show where HEAD has been:

```console
$ git reflog
```

Show where one branch has been:

```console
$ git reflog show <branch>
```

Put a rescued commit on a new branch without moving anything:

```console
$ git branch rescue <sha>
```

Copy one lost commit onto the current branch:

```console
$ git cherry-pick <sha>
```

:::caution
Resetting to a reflog entry moves the branch and, with `--hard`, replaces your files. Check that `git status` is clean first.
:::

Move the branch back to where HEAD was two moves ago:

```console
$ git reset --hard HEAD@{2}
```

List objects that no branch, tag or reflog reaches:

```console
$ git fsck --unreachable
```

Copy dangling commits and blobs into `.git/lost-found/` for inspection:

```console
$ git fsck --lost-found
```

### Get Out of a Detached HEAD

Checking out a tag or a raw commit detaches HEAD: new commits there belong to no branch. Nothing is lost while you are still on them.

Keep the work by creating a branch where you stand:

```console
$ git switch -c <branch>
```

Or abandon the detour and go back:

```console
$ git switch -
```

## When It Breaks

### I Pushed a Bad Commit

The commit is on the remote and others may already have it. Prefer a revert, which adds a new commit; rewrite history only if the team agrees.

Revert it in place:

```console
$ git revert <sha>
```

Publish the fix:

```console
$ git push
```

:::caution
The rewrite path deletes the commit from the remote for everyone and breaks every clone that has it.
:::

If the team agrees to rewrite, drop it locally:

```console
$ git reset --hard <last-good-sha>
```

Then overwrite the remote safely:

```console
$ git push --force-with-lease origin <branch>
```

### I Committed to the Wrong Branch

Note the stray commit's ID:

```console
$ git log -1 --oneline
```

Switch to the right branch:

```console
$ git switch <right-branch>
```

Copy the commit over:

```console
$ git cherry-pick <sha>
```

Return to the wrong branch:

```console
$ git switch -
```

:::caution
The next command discards that commit from this branch. Confirm the cherry-pick landed first.
:::

Remove it from the wrong branch:

```console
$ git reset --hard HEAD~1
```

### A Merge Has Conflicts in Many Files

Symptom: `CONFLICT (content): Merge conflict in <path>` on more files than you expected, and each fix seems to create another.

See every conflicted file at once:

```console
$ git status
```

If the merge was a mistake, back out cleanly:

```console
$ git merge --abort
```

Take their whole version of one file:

```console
$ git checkout --theirs -- <path>
```

Take your whole version of one file:

```console
$ git checkout --ours -- <path>
```

During a rebase the two sides swap: `--ours` is the branch you are rebasing onto, and `--theirs` is your own commit being replayed.

Mark the file resolved:

```console
$ git add <path>
```

Finish the merge:

```console
$ git merge --continue
```

Record every resolution so Git replays it the next time the same conflict appears:

```console
$ git config --global rerere.enabled true
```

### Push Rejected as Non-Fast-Forward

Symptom: `Your branch and 'origin/<branch>' have diverged`, or a push fails with `non-fast-forward`. Someone else pushed commits you do not have.

See both sides:

```console
$ git log --oneline --graph HEAD origin/<branch>
```

Replay your commits on top of theirs:

```console
$ git pull --rebase
```

Then push normally:

```console
$ git push
```

### Push Fails With `Permission denied (publickey)`

Symptom: `git push` or `git fetch` over SSH prints `Permission denied (publickey)`. The server did not accept any key your SSH client offered. Test the SSH connection on its own:

```console
$ ssh -T git@<git-host>
```

If the test also fails, the problem is the key, not Git: load the key into your agent, or add the public key to your account on the hosting platform. [The SSH manual](/docs/ssh/) covers keys, agents and `~/.ssh/config`. If the test succeeds, check that the remote URL uses the host and account you expect with `git remote -v`.

### Commit Signing Fails

Symptom: `error: gpg failed to sign the data` followed by `fatal: failed to write commit object`. With GPG signing, the usual cause is that the agent cannot find a terminal to ask for your passphrase. Tell GnuPG which terminal to use, and add the same line to your shell profile:

```console
$ export GPG_TTY=$(tty)
```

Other causes, in order: `user.signingkey` names a key that is not in your keyring (check with `gpg --list-secret-keys --keyid-format=long`), or the key has expired. With SSH signing, check that `user.signingkey` points at a file that exists.

### I Reset Hard to the Wrong Commit

You ran `reset --hard` to the wrong place. The reflog still records the old tip.

Find the position before the reset:

```console
$ git reflog
```

Go back to it:

```console
$ git reset --hard HEAD@{1}
```

Uncommitted changes destroyed by the reset are not in the reflog; only committed or stashed work comes back.

### A Dropped Stash Is Gone

You popped or dropped a stash you still needed. A stash is stored as a commit, and a dropped one stays in the repository, unreachable, until garbage collection removes it.

List unreachable commits that look like stashes (a stash commit is a merge commit, and its subject starts with `WIP on <branch>:` or, when you gave a label, `On <branch>: <label>`):

```console
$ git fsck --unreachable | grep commit | cut -d' ' -f3 | xargs git log --merges --no-walk --oneline
```

Inspect a candidate:

```console
$ git stash show -p <sha>
```

Put it back in the stash list:

```console
$ git stash store -m "recovered" <sha>
```

### Git Says the Index Is Corrupt

Symptom: `fatal: index file corrupt`, `error: bad signature 0x00000000`, or `index file smaller than expected`. The index is a cache of the staging area; your commits and working files are intact.

Move the corrupt index aside:

```console
$ mv .git/index .git/index.bak
```

Rebuild it from HEAD, leaving the working tree alone:

```console
$ git reset
```

Everything you had staged now shows as unstaged; stage it again and continue.

## Quick Reference

| Task | Command |
| --- | --- |
| Short status | `git status -sb` |
| Stage hunk by hunk | `git add -p` |
| Show staged changes | `git diff --staged` |
| Create and switch to a branch | `git switch -c <branch>` |
| Push a new branch | `git push -u origin <branch>` |
| Pull, keeping local commits on top | `git pull --rebase` |
| Commits not yet pushed | `git log --oneline @{upstream}..HEAD` |
| Graph of all branches | `git log --oneline --graph --decorate --all` |
| Find commits that added or removed a string | `git log -S"<string>" --oneline` |
| Who changed these lines | `git blame -L <start>,<end> <path>` |
| Unstage a file | `git restore --staged <path>` |
| Discard changes to a file | `git restore <path>` |
| Undo the last local commit, keep changes | `git reset --soft HEAD~1` |
| Undo a pushed commit | `git revert <sha>` |
| Fold fixups into place | `git rebase -i --autosquash main` |
| Rebase a stack of branches | `git rebase --update-refs main` |
| Safe force push | `git push --force-with-lease --force-if-includes origin <branch>` |
| Save work in progress | `git stash push -m "<label>"` |
| Find the commit that broke something | `git bisect start`, then `git bisect run <test-command>` |
| Second checkout of the same repository | `git worktree add ../<dir> <branch>` |
| Where HEAD has been | `git reflog` |
| Rescue a lost commit | `git branch rescue <sha>` |
| Leave a detached HEAD, keeping work | `git switch -c <branch>` |
| Verify a signature | `git verify-commit <sha>`, `git verify-tag <tag>` |

| Setting | Effect |
| --- | --- |
| `init.defaultBranch` | Name of the first branch in new repositories. |
| `pull.rebase true` | `git pull` rebases instead of merging. |
| `fetch.prune true` | Fetch deletes remote-tracking branches removed on the remote. |
| `push.autoSetupRemote true` | First push of a branch sets its upstream. |
| `commit.gpgsign true` | Sign every commit. |
| `gpg.format ssh` | Sign with an SSH key instead of GPG. |
| `rerere.enabled true` | Reuse recorded conflict resolutions. |
| `gc.reflogExpire` | Reflog retention; default 90 days. |
| `gc.reflogExpireUnreachable` | Retention for unreachable reflog entries; default 30 days. |

## Sources

- [Git reference manual](https://git-scm.com/docs): the official documentation for every command in this manual.
- [Git 2.56.1 release notes](https://github.com/git/git/blob/v2.56.1/Documentation/RelNotes/2.56.1.adoc) and the [git-scm.com home page](https://git-scm.com/): the current release and its date.
- [Upcoming breaking changes](https://git-scm.com/docs/BreakingChanges): the Git 3.0 defaults for branch name, SHA-256 and reftable, with no release date set.
- [git-config](https://git-scm.com/docs/git-config): configuration keys, including `gpg.format`, `gpg.ssh.allowedSignersFile` and `push.autoSetupRemote`.
- [git-rebase](https://git-scm.com/docs/git-rebase): interactive actions, `--onto`, `--autosquash` and `--update-refs`.
- [git-reset](https://git-scm.com/docs/git-reset) and [git-restore](https://git-scm.com/docs/git-restore): reset modes and restore sources.
- [git-push](https://git-scm.com/docs/git-push): `--force-with-lease` and `--force-if-includes`.
- [git-bisect](https://git-scm.com/docs/git-bisect): the exit codes `git bisect run` understands.
- [git-gc](https://git-scm.com/docs/git-gc): reflog retention defaults of 90 and 30 days.
- [git-stash](https://git-scm.com/docs/git-stash), [git-reflog](https://git-scm.com/docs/git-reflog) and [git-fsck](https://git-scm.com/docs/git-fsck): stash storage and the recovery paths.
- [Pro Git, second edition](https://git-scm.com/book/en/v2): the official book, for the concepts behind commits, branches and remotes.
- [GnuPG agent documentation](https://www.gnupg.org/documentation/manuals/gnupg/Invoking-GPG_002dAGENT.html): why `GPG_TTY` must be set for passphrase prompts.

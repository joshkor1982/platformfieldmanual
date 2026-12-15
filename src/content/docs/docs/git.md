---
title: "Git Field Manual"
description: "Commit, branch, rebase, search history, undo mistakes, sign your work and recover lost commits with Git 2.56, offline and from the command line."
sidebar:
  label: "Git"
  order: 75
---

Download the [Git PDF](/field-manuals/git.pdf) for offline use, the [EPUB](/field-manuals/epub/git.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#git-field-manual).

## About This Manual

This manual covers the Git command line you use every day and the commands you need to recover from mistakes: setup and commit signing, the daily commit loop, branches, remotes, merge and rebase, reading and searching history, undoing changes, stash, bisect, tags, worktrees and recovery. It is for an engineer who is comfortable in a shell and wants exact commands that work with no network. Hosting platforms are in [the GitLab manual](/docs/gitlab/), automated builds in [the CI/CD Pipelines manual](/docs/pipelines/), and code review in [the Reviewing Pull Requests manual](/docs/pr_review/). If you push over SSH, set up a key first with [the SSH manual](/docs/ssh/). If something went wrong, start at [When It Breaks](#when-it-breaks). For everyday commands, read [The Daily Loop](#the-daily-loop) and keep [Quick Reference](#quick-reference) open.

The manual was checked against the official documentation at git-scm.com on 2026-12-09 and written against **Git 2.56.1**, released 2026-10-26. Everything works on Git 2.40 or later unless a section names a newer version. Git 3.0 has no release date yet; when it ships, new repositories default to a branch named `main`, SHA-256 object names and the reftable reference format (branch and tag names stored in binary table files under `.git/reftable/` instead of one small file per name), and existing repositories keep working as they are. Placeholders sit in angle brackets, such as `<branch>`, `<sha>`, `<path>`, `<remote>` and `<tag>`. Replace each one with your own value.

## What It Is

Git is a version control system: it records snapshots of a set of files over time, so you can see what changed, when, by whom and why, and go back to any earlier state. Git is distributed: a normal full clone holds the repository's fetched history and objects locally, so you can commit, branch, read the log and recover mistakes with no server at all. Shallow clones omit older history, and partial clones may fetch omitted objects on demand. Before you rely on these workflows offline, prepare a full clone and initialize any submodules you need. After that, the network matters only when you exchange work with another copy.

A small set of ideas explains every command in this manual:

- A **commit** is a snapshot of the whole project plus a message, an author, a date and a pointer to its parent commit. Git names each commit by a hash of its contents: a fixed-length fingerprint that changes if any byte of the commit changes. Git shows it in short form, such as `3f9a2c1`. Today the hash algorithm is SHA-1 by default; `git init --object-format=sha256` creates a repository that uses SHA-256 instead.
- A **branch** is a movable name that points at one commit. Committing on a branch moves the name forward to the new commit.
- **HEAD** is the commit you have checked out, usually by way of a branch.
- Your files live in three places. The **working tree** is the files on disk. The **index**, also called the staging area, holds what the next commit will contain. The **repository** in `.git/` holds every commit.
- A **remote** is a named URL for another copy of the repository, usually called `origin`. A **remote-tracking branch** such as `origin/main` is your local record of where that remote's branch was at your last fetch.
- A branch's **upstream** is the remote-tracking branch it pushes to and pulls from by default. For example, your local `main` usually has `origin/main` as its upstream.

A concrete example: you edit `app.conf`, run `git add app.conf` to copy that change into the index, run `git commit` to record a snapshot, and run `git push` to send the new commit to `origin`. Until the push, the commit exists only on your machine. The figure shows those steps and the two that bring in other people's work.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/git-light.svg" alt="The four places a change lives in Git, top to bottom: the working tree, the index, the repository in .git/ and a remote. 1: git add copies a change from the working tree into the index. 2: git commit records the index as a new commit on the local branch main. 3: git push sends the new commits to the remote origin. 4: git fetch copies the remote's new commits into the remote-tracking branch origin/main. 5: git merge or git rebase brings those commits into main. Steps 1, 2 and 5 work offline; only push and fetch use the network. git pull is fetch followed by merge or rebase." width="760" height="462" loading="lazy" />
  <img class="fig-d" src="/diagrams/git-dark.svg" alt="" aria-hidden="true" width="760" height="462" loading="lazy" />
  <figcaption>Add, commit, merge and rebase all happen inside your own clone; only push and fetch talk to the remote. origin/main is your local record of the remote, so it changes only when you fetch or push.</figcaption>
</figure>

In a platform, Git holds the source of truth: application code, infrastructure definitions and, with GitOps, the desired state of clusters. GitOps is a deployment model in which a controller keeps a cluster matching what a Git repository declares. [The Argo CD manual](/docs/argocd/) and [the Flux manual](/docs/flux/) show controllers that deploy straight from a Git repository.

### Name a Commit

Many commands take a commit as an argument. You can name it by its hash, by a branch or tag, or by its position relative to another commit. These forms appear throughout the manual:

| You Write | It Means |
| --- | --- |
| `<sha>` | A commit by its hash. A unique prefix such as `3f9a2c1` is enough. |
| `HEAD~1` | The parent of HEAD. `HEAD~5` is five commits back. |
| `origin/main` | Where `main` on `origin` was at your last fetch. |
| `@{upstream}` | The upstream of the current branch, for example `origin/main`. |
| `HEAD@{2}` | Where HEAD was two moves ago, read from the reflog (see [Recover Lost Commits](#recover-lost-commits)). |
| `stash@{0}` | The newest stash. `stash@{1}` is the one before it. |
| `A..B` | In `git log`: the commits that B has and A does not. |

## Install and Configure Git

Before you commit anything, install Git and tell it who you are. Most systems ship Git through the package manager. Distribution packages often lag the upstream release, so check what you have before you rely on a feature that names a version.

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

The next four settings describe one common workflow, not a universal default. Read [Rewrite Local History With Rebase](#rewrite-local-history-with-rebase) and check your team's conventions before you apply them, and use repository-local settings (drop `--global` inside the repository) when projects need different pull or push behavior. The first makes `git pull` rebase your local commits on top of the remote's commits instead of creating a merge commit.

```console
$ git config --global pull.rebase true
```

Stash uncommitted changes automatically before a rebase and restore them after it. Restoring the stash can conflict with the rebased code; Git then keeps the stash in the stash list so you can resolve it by hand:

```console
$ git config --global rebase.autostash true
```

On every fetch, delete remote-tracking branches whose branch was deleted on the remote:

```console
$ git config --global fetch.prune true
```

Let the first push of a new branch create its upstream automatically (Git 2.37 and later):

```console
$ git config --global push.autoSetupRemote true
```

Settings live in several files: system, global (your user) and local (one repository). List every setting and the file it came from:

```console
$ git config --list --show-origin
```

### Sign Commits With an SSH Key

A signature proves that a commit came from the holder of a key. Hosting platforms show signed commits as verified when you add the public key to your account there as a signing key. SSH signing (Git 2.34 and later) reuses the SSH key you already use to log in to the hosting platform.

Tell Git to sign with SSH:

```console
$ git config --global gpg.format ssh
```

Point Git at your public key:

```console
$ git config --global user.signingkey ~/.ssh/id_ed25519.pub
```

When `user.signingkey` names the public key, Git signs through a running SSH agent, so the matching private key must be loaded there. List the keys the agent holds:

```console
$ ssh-add -l
```

Load your signing key if it is missing:

```console
$ ssh-add ~/.ssh/id_ed25519
```

If your signing workflow deliberately does not use an agent, set `user.signingkey` to the private key path instead.

Sign every commit without typing `-S`:

```console
$ git config --global commit.gpgsign true
```

Sign every annotated tag:

```console
$ git config --global tag.gpgsign true
```

To verify SSH signatures locally, Git needs an allowed signers file, such as `~/.ssh/allowed_signers`. It maps each identity to its public key, one line per identity:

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

GPG signing works the same way with an OpenPGP key. OpenPGP is the standard for signed and encrypted data, and GnuPG (GNU Privacy Guard, the `gpg` command) is the program that implements it. Leave `gpg.format` unset, or set it to `openpgp`.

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

With Git configured, you need a repository to work in. You either copy an existing repository or create a new one. Cloning copies the full history and sets up `origin` for you.

Clone a repository:

```console
$ git clone <url>
```

Create a new repository in the current directory:

```console
$ git init
```

A `.gitignore` file in the repository root lists paths Git should never track, one pattern per line, such as `*.log` or `build/`. Commit it like any other file. A `.gitignore` pattern does not affect files Git already tracks.

Stop tracking a file that is already committed, and keep it on disk so the `.gitignore` pattern can take effect:

```console
$ git rm --cached <path>
```

## The Daily Loop

Most days follow the same loop: check what changed, stage it, commit it, and exchange commits with the remote. Staging means copying a change into the index so the next commit includes it.

Show the branch, its upstream and one line per changed file:

```console
$ git status -sb
```

Stage one file:

```console
$ git add <path>
```

Stage interactively, hunk by hunk. A hunk is one block of changed lines inside a file, so you can commit some changes in a file and leave others for later:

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

Commit all changes to tracked files without staging first. New, untracked files are not included:

```console
$ git commit -am "<message>"
```

Push the current branch:

```console
$ git push
```

Push a new branch and set `origin/<branch>` as its upstream:

```console
$ git push -u origin <branch>
```

`git pull` is two steps in one: a fetch, which downloads new commits from the remote, followed by a merge or a rebase that brings them into your branch. Pull with rebase, keeping your local commits on top:

```console
$ git pull --rebase
```

See the commits you are about to push, which are the commits your branch has and its upstream does not:

```console
$ git log --oneline @{upstream}..HEAD
```

## Branching and Merging

The daily loop works on one branch. Branches cost almost nothing to create, so make one for each piece of work and merge it back when it is done.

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

A merge brings the commits of another branch into the current one. If the current branch has no new commits since the other branch started, Git moves the branch name forward to the other branch's tip. That is a fast-forward, and it creates no new commit. Otherwise Git creates a merge commit, a commit with two parents that joins the two lines of history. If both branches changed the same lines, the merge stops with a conflict; [A Merge Has Conflicts in Many Files](#a-merge-has-conflicts-in-many-files) shows how to resolve it.

Merge a branch into the current one:

```console
$ git merge <branch>
```

Merge with a merge commit even when a fast-forward is possible, so the history shows where the branch was joined:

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
`-D` deletes a branch whether or not it is merged. Commits on it become unreachable and survive only in the reflog until garbage collection removes them (see [Recover Lost Commits](#recover-lost-commits)).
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

## Work With Remotes

So far, push and pull have used the upstream that clone or `push -u` set up. This section covers the remotes themselves. Fetching downloads a remote's commits into remote-tracking branches without touching your work. Pushing sends your commits.

List remotes with their URLs:

```console
$ git remote -v
```

Add a remote:

```console
$ git remote add <remote> <url>
```

Change a remote's URL, for example to switch from HTTPS to SSH:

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

### Force-Push After You Rewrite Commits

When you rebase or amend commits that you already pushed, a normal push fails, because the remote branch has commits your branch no longer contains. A force push replaces the remote branch with yours.

:::caution
A force push overwrites the remote branch. `--force-with-lease` refuses if someone pushed since your last fetch; plain `--force` overwrites their work with no warning. Never use plain `--force` on a shared branch.
:::

Force-push safely after a rewrite:

```console
$ git push --force-with-lease origin <branch>
```

`--force-with-lease` compares the remote branch with your `origin/<branch>`. If a background fetch, such as one your editor runs, updated `origin/<branch>`, the check passes even though you never looked at the new commits. Add `--force-if-includes` to also refuse the push when the remote has commits that you fetched but never integrated into your branch (Git 2.30 and later):

```console
$ git push --force-with-lease --force-if-includes origin <branch>
```

## Rewrite Local History With Rebase

Merging joins two lines of history with a merge commit. Rebasing instead replays your commits, one by one, on top of another commit. The result is a straight history, and every replayed commit gets a new hash.

:::caution
Rebase rewrites commits. Never rebase commits that others have already pulled; rewrite only branches you own. If you already pushed the branch, push the rebased branch with `--force-with-lease`, as [Force-Push After You Rewrite Commits](#force-push-after-you-rewrite-commits) describes.
:::

Replay the current branch onto main:

```console
$ git rebase main
```

Edit the last five commits interactively:

```console
$ git rebase -i HEAD~5
```

Git opens an editor with one line per commit, oldest first. Change the word at the start of a line to choose what happens to that commit, then save and close the editor:

| Action | Effect |
| --- | --- |
| `pick` | Keep the commit as is. |
| `reword` | Keep it, and stop to edit the message. |
| `edit` | Stop at it so you can amend the content. |
| `squash` | Combine it with the previous commit and keep both messages for editing. |
| `fixup` | Combine it with the previous commit and discard this message. |
| `drop` | Delete the commit. |

Mark a new commit as a fix for an earlier one:

```console
$ git commit --fixup <sha>
```

Move each fixup commit next to its target and mark it `fixup` automatically:

```console
$ git rebase -i --autosquash main
```

Move a branch from one base to another, taking only its own commits:

```console
$ git rebase --onto <new-base> <old-base> <branch>
```

When one branch is built on another (a stack), rebase the top branch and update the branch names that point to the commits being rebased (Git 2.38 and later). Branches checked out in another worktree are not updated, so check `git worktree list` and the resulting branch graph before you assume the whole stack moved:

```console
$ git rebase --update-refs main
```

A rebase stops when a replayed commit conflicts. Fix the file, stage it with `git add <path>`, and continue:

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

## Read History and Diffs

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

Show everything that differs between the tips of two branches, including changes made on main since the branch started:

```console
$ git diff main..<branch>
```

Show only what a branch changed since it split from main, which is what a merge of that branch would add:

```console
$ git diff main...<branch>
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

## Search History and Files

When you know what changed but not where or when, search the diffs, the files or the commit messages.

Find commits that change the number of occurrences of a literal string in a file. A commit that moves or replaces a line but keeps the same count does not match:

```console
$ git log -S"<string>" --oneline
```

Find commits whose added or removed lines match a regular expression, even when the count stays the same:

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

Search the files as they were at another commit or branch:

```console
$ git grep -n "<pattern>" <branch>
```

Search commit messages:

```console
$ git log --grep="<pattern>" --oneline
```

## Undo a Change

Git can undo almost anything, but the right command depends on where the change is. Find your case first:

| Where the Change Is | Command |
| --- | --- |
| Changed in a file, not staged | `git restore <path>` |
| Staged, not committed | `git restore --staged <path>` |
| Committed, not pushed | `git reset` or `git commit --amend` |
| Committed and pushed | `git revert <sha>` |

`git reset` moves the current branch to another commit. Its mode decides what happens to the index and your files:

| Mode | Touches | Use For |
| --- | --- | --- |
| `--soft` | HEAD only | Redo commits; changes stay staged. |
| `--mixed` | HEAD and index | The default. Unstage; changes stay in files. |
| `--hard` | HEAD, index and files | Discard work. Destructive. |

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
`reset --hard` discards changes to tracked files with no undo, and can delete untracked files or directories that obstruct paths restored from the target commit. Back up work you need first. Plain `git stash` skips untracked files; use `git stash -u` to include them, and copy ignored files separately when they matter.
:::

Discard the last commit and all uncommitted changes:

```console
$ git reset --hard HEAD~1
```

Undo a commit that is already pushed by adding a new commit that reverses it:

```console
$ git revert <sha>
```

Revert several commits and stage the result without committing, so you can commit once. The range `<old-sha>..<new-sha>` covers the commits after `<old-sha>` up to and including `<new-sha>`; `<old-sha>` itself is not reverted:

```console
$ git revert --no-commit <old-sha>..<new-sha>
```

:::caution
Amending rewrites the last commit. Do it only before pushing, or plan to force-push.
:::

Add staged changes to the previous commit, keeping its message:

```console
$ git commit --amend --no-edit
```

Untracked files are files Git has never tracked, such as build output. Preview which untracked files a clean would delete:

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

## Set Work Aside With Stash

A stash saves uncommitted changes and cleans the working tree, so you can switch tasks and come back later. Stashes form a list, newest first, named `stash@{0}`, `stash@{1}` and so on.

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

Apply the newest stash and drop it if it applies cleanly. If it conflicts, Git keeps the stash in the list:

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

## Find the Commit That Broke Something

`git bisect` finds the commit that introduced a bug by binary search through history. You need one known bad commit and one known good one, such as the last release tag. Git checks out the commit halfway between them and asks you which it is. Each answer halves the range, so about 1,000 commits take about 10 steps.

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

## Tag Releases

A tag is a fixed name for one commit, used to mark releases. Unlike a branch, a tag does not move when you commit. An annotated tag also stores a tagger, a date and a message, and can be signed. A lightweight tag, made with `git tag <name>` and no options, is only a name.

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

`git push` does not send tags unless you name them. Push one tag:

```console
$ git push origin v1.4.0
```

Push every local tag:

```console
$ git push origin --tags
```

Describe the current commit relative to the nearest tag, for example `v1.4.0-3-g621d945` (three commits after `v1.4.0`, at commit `621d945`):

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

A worktree checks out a second branch in a second directory from the same repository. You need no second clone, and you do not need to stash to switch tasks. Git checks out a branch in only one worktree at a time.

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

## Recover Lost Commits

Once work is committed, Git keeps it for weeks even after a bad reset, rebase or branch delete. The **reflog** is a local log of every position HEAD and each branch has held. Garbage collection (`git gc`, which Git also runs automatically from time to time) removes old entries and data. By default it keeps reflog entries for 90 days, and entries for commits that no branch reaches any more for 30 days. If you committed something in the last few weeks, you can usually get it back.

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

Copy one lost commit onto the current branch. A cherry-pick applies the changes of one commit as a new commit:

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

Objects that no branch, tag or reflog entry reaches stay in the repository until `git gc` prunes them. By default it prunes only those older than two weeks (the `gc.pruneExpire` setting).

List objects that no branch, tag or reflog reaches:

```console
$ git fsck --unreachable
```

Copy dangling commits and blobs into `.git/lost-found/` for inspection. A dangling object is an unreachable object that no other object points to, and a blob is the stored contents of one file:

```console
$ git fsck --lost-found
```

### Get Out of a Detached HEAD

Checking out a tag, or a commit by its hash, detaches HEAD: new commits there belong to no branch. Nothing is lost while you are still on them.

Keep the work by creating a branch where you stand:

```console
$ git switch -c <branch>
```

Or leave without keeping the commits, and go back to the previous branch:

```console
$ git switch -
```

## When It Breaks

Each entry starts from the message or situation you see, then gives the cause and the fix.

### I Pushed a Bad Commit

The commit is on the remote and others may already have it. Prefer a revert, which adds a new commit that undoes it. Rewrite history only if the team agrees.

Find the hash of the bad commit:

```console
$ git log --oneline -10
```

Revert it in place:

```console
$ git revert <sha>
```

If the bad commit is a merge commit, the revert fails with `error: commit <sha> is a merge but no -m option was given.` Tell Git which parent to keep. Parent 1 is the branch the merge was made on, so this undoes everything the merged branch brought in:

```console
$ git revert -m 1 <sha>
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

You made a commit on the wrong branch and have not pushed it.

Note the stray commit's hash:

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

### I Committed a Secret

A password, token or key is in a commit. What to do depends on whether you pushed it.

Start by comparing your branch with its locally recorded upstream. If your commit appears in this list, it has not reached that one upstream branch:

```console
$ git log --oneline @{upstream}..HEAD
```

This comparison does not prove that the secret was never published. It cannot see a push to another branch or remote, or a push followed by a rewrite. Check your push history and every relevant remote and branch. If publication is known or uncertain, rotate the credential first. Use the local amend below only when you can establish that the credential stayed local.

If it is local only and it is the last commit, remove the file from the index, keeping it on disk. Add the path to `.gitignore` so it is not staged again:

```console
$ git rm --cached <path>
```

Rewrite the last commit without the file:

```console
$ git commit --amend --no-edit
```

If the secret is one line in a file you must keep tracking, delete the line, stage the file with `git add <path>`, and amend the same way. If the secret is in an earlier local-only commit, mark that commit `edit` in an interactive rebase (see [Rewrite Local History With Rebase](#rewrite-local-history-with-rebase)), remove the secret at the stop, amend, and run `git rebase --continue`.

If you already pushed it, treat the value as public: rotate the credential first, then clean the history. Deleting the file in a new commit does not help, because the old commit still holds the value. [A Secret Was Committed to Git](/docs/secrets/#a-secret-was-committed-to-git) in the Secrets manual gives the full procedure.

### Switch or Merge Refused: Local Changes Would Be Overwritten

Symptom: `error: Your local changes to the following files would be overwritten by checkout:` (or `by merge:`), followed by `Aborting`. You have uncommitted changes in files that the other branch or the merge would change. Git stops so it does not destroy them.

See which files hold the uncommitted changes:

```console
$ git status
```

Then choose one: commit the changes, discard them with `git restore <path>`, or set them aside, switch, and bring them back.

Set the changes aside:

```console
$ git stash push -m "<label>"
```

After the switch or merge, bring them back:

```console
$ git stash pop
```

### A Merge Has Conflicts in Many Files

Symptom: `CONFLICT (content): Merge conflict in <path>` on more files than you expected, and each fix seems to create another. Git marks each conflict in the file between `<<<<<<<` and `>>>>>>>` lines, with `=======` between your side and theirs.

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

The rerere setting (reuse recorded resolution) records every resolution, so Git replays it the next time the same conflict appears, for example during a repeated rebase. Turn it on:

```console
$ git config --global rerere.enabled true
```

### Push Rejected as Non-Fast-Forward

Symptom: `Your branch and 'origin/<branch>' have diverged`, a push fails with `non-fast-forward`, or `git pull` stops with `fatal: Need to specify how to reconcile divergent branches.` Someone else pushed commits you do not have, and your branch has commits they do not have.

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

The `pull.rebase true` setting in [Install and Configure Git](#install-and-configure-git) makes `git pull` rebase every time, so the `reconcile divergent branches` message stops.

### Pull or Merge Refused: Unrelated Histories

Symptom: `fatal: refusing to merge unrelated histories`. The two branches share no commit. The usual cause is a repository created on the hosting platform with a README while you ran `git init` locally. A remote URL that points at the wrong repository gives the same message.

Confirm the remote is the repository you meant:

```console
$ git remote -v
```

If it is, fetch its commits:

```console
$ git fetch origin
```

Then join the two histories once with a merge commit:

```console
$ git merge --allow-unrelated-histories origin/<branch>
```

### Git Reports Dubious Ownership

Symptom: `fatal: detected dubious ownership in repository at '<path>'`. The repository directory belongs to a different user than the one running Git. This is common in containers, CI jobs, mounted volumes and after a `sudo git clone`. Git refuses to read the configuration of a repository someone else owns, because that configuration could run commands as you.

Compare the directory's owner with your user:

```console
$ ls -ld <path>
```

If the directory should belong to you, fix the ownership:

```console
$ sudo chown -R "$(id -u):$(id -g)" <path>
```

If the shared ownership is intended, mark that one directory as safe:

```console
$ git config --global --add safe.directory <path>
```

### Push Fails With `Permission denied (publickey)`

Symptom: `git push` or `git fetch` over SSH prints `Permission denied (publickey)`. The server did not accept any key your SSH client offered. Test the SSH connection on its own:

```console
$ ssh -T git@<git-host>
```

If the test also fails, the problem is the key, not Git: load the key into your agent, or add the public key to your account on the hosting platform. [The SSH manual](/docs/ssh/) covers keys, agents and `~/.ssh/config`. If the test succeeds, check that the remote URL uses the host and account you expect with `git remote -v`.

### Commit Signing Fails

Symptom: `error: gpg failed to sign the data` followed by `fatal: failed to write commit object`.

Check whether GnuPG can sign at all, outside Git. If this also fails, the problem is GnuPG, not Git:

```console
$ echo test | gpg --clearsign
```

With GPG signing, the usual cause is that the agent cannot find a terminal to ask for your passphrase. Tell GnuPG which terminal to use, and add the same line to your shell profile:

```console
$ export GPG_TTY=$(tty)
```

Other causes, in order: `user.signingkey` names a key that is not in your keyring (check with `gpg --list-secret-keys --keyid-format=long`), or the key has expired. With SSH signing, check that `user.signingkey` points at a file that exists and, when it names a public key, that `ssh-add -l` lists the matching private key in a running agent; load it with `ssh-add <private-key-path>`.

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

You popped or dropped a stash you still needed. A stash is stored as a commit, and a dropped one stays in the repository as an unreachable commit until `git gc` prunes it. By default `git gc` prunes only unreachable objects older than two weeks (`gc.pruneExpire`), so recover the stash soon.

List unreachable commits that look like stashes. A stash commit is a merge commit, and its subject starts with `WIP on <branch>:` or, when you gave a label, `On <branch>: <label>`:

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

Before you rebuild, copy the working tree somewhere safe if it holds work you cannot recreate. Then resolve the index path. In a linked worktree `.git` is a file, not a directory, so do not hard-code `.git/index`:

```console
$ index_path=$(git rev-parse --git-path index)
```

Move the corrupt index to a unique backup name:

```console
$ mv "$index_path" "$index_path.corrupt.$(date +%Y%m%d%H%M%S)"
```

Rebuild it from HEAD, leaving the working files as they are:

```console
$ git reset
```

Your working-tree edits now show as unstaged; stage them again and continue. A version you staged and then edited further in the working tree is not restored by the rebuild. If such a version matters, inspect the backup index and the dangling blobs that `git fsck --dangling` lists, and read one with `git show <sha>`.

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
| What a branch changed since it split from main | `git diff main...<branch>` |
| Find commits that change how often a string occurs | `git log -S"<string>" --oneline` |
| Who changed these lines | `git blame -L <start>,<end> <path>` |
| Unstage a file | `git restore --staged <path>` |
| Discard changes to a file | `git restore <path>` |
| Stop tracking a file, keep it on disk | `git rm --cached <path>` |
| Undo the last local commit, keep changes | `git reset --soft HEAD~1` |
| Undo a pushed commit | `git revert <sha>` |
| Undo a pushed merge commit | `git revert -m 1 <sha>` |
| Combine fixup commits with their targets | `git rebase -i --autosquash main` |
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
| `rebase.autostash true` | Stash and restore uncommitted changes around a rebase. |
| `fetch.prune true` | Fetch deletes remote-tracking branches removed on the remote. |
| `push.autoSetupRemote true` | First push of a branch sets its upstream. |
| `commit.gpgsign true` | Sign every commit. |
| `gpg.format ssh` | Sign with an SSH key instead of GPG. |
| `rerere.enabled true` | Reuse recorded conflict resolutions. |
| `safe.directory <path>` | Trust a repository owned by another user. |
| `gc.reflogExpire` | Reflog retention; default 90 days. |
| `gc.reflogExpireUnreachable` | Retention for unreachable reflog entries; default 30 days. |
| `gc.pruneExpire` | Age before `git gc` deletes unreachable objects; default two weeks. |

## Sources

- [Git reference manual](https://git-scm.com/docs): the official documentation for every command in this manual.
- [Git 2.56.1 release notes](https://github.com/git/git/blob/v2.56.1/Documentation/RelNotes/2.56.1.adoc) and the [git-scm.com home page](https://git-scm.com/): the current release and its date.
- [Upcoming breaking changes](https://git-scm.com/docs/BreakingChanges): the Git 3.0 defaults for branch name, SHA-256 and reftable, with no release date set.
- [git-config](https://git-scm.com/docs/git-config): configuration keys, including `gpg.format`, `gpg.ssh.allowedSignersFile`, `push.autoSetupRemote`, `safe.directory` and `gc.pruneExpire`.
- [gitrevisions](https://git-scm.com/docs/gitrevisions): the ways to name a commit, including `HEAD~1`, `@{upstream}`, `HEAD@{2}` and ranges.
- [git-diff](https://git-scm.com/docs/git-diff): two-dot and three-dot comparisons between branches.
- [git-merge](https://git-scm.com/docs/git-merge): fast-forward merges, `--no-ff` and `--allow-unrelated-histories`.
- [git-rebase](https://git-scm.com/docs/git-rebase): interactive actions, `--onto`, `--autosquash` and `--update-refs`.
- [git-reset](https://git-scm.com/docs/git-reset) and [git-restore](https://git-scm.com/docs/git-restore): reset modes and restore sources.
- [git-revert](https://git-scm.com/docs/git-revert): reverting ranges and merge commits with `-m`.
- [git-push](https://git-scm.com/docs/git-push): `--force-with-lease` and `--force-if-includes`.
- [git-bisect](https://git-scm.com/docs/git-bisect): the exit codes `git bisect run` understands.
- [git-gc](https://git-scm.com/docs/git-gc): reflog retention defaults of 90 and 30 days and the two-week prune grace period.
- [git-stash](https://git-scm.com/docs/git-stash), [git-reflog](https://git-scm.com/docs/git-reflog) and [git-fsck](https://git-scm.com/docs/git-fsck): stash storage and the recovery paths.
- [Pro Git, second edition](https://git-scm.com/book/en/v2): the official book, for the concepts behind commits, branches and remotes.
- [GnuPG agent documentation](https://www.gnupg.org/documentation/manuals/gnupg/Invoking-GPG_002dAGENT.html): why `GPG_TTY` must be set for passphrase prompts.

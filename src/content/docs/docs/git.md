---
title: "Git Field Manual"
description: "Commit, branch, rebase, search history, undo mistakes, sign your work and recover lost commits with Git 2.56, offline and from the command line."
sidebar:
  label: "Git"
  order: 75
---

Download the [Git PDF](/field-manuals/git.pdf) for offline use, the [EPUB](/field-manuals/epub/git.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#git-field-manual).

## About This Manual

This manual covers the Git command line you use every day and the commands you need to recover from mistakes: setup and commit signing, the daily commit loop, branches, remotes, merge and rebase, reading and searching history, undoing changes, stash, bisect, tags, worktrees and recovery, plus shallow, sparse and offline copies, cherry-picks and patch files, and finding large files in history. It is for an engineer who is comfortable in a shell and wants exact commands that work with no network. Hosting platforms are in [the GitLab manual](/docs/gitlab/), automated builds in [the CI/CD Pipelines manual](/docs/pipelines/), and code review in [the Reviewing Pull Requests manual](/docs/pr_review/). If you push over SSH, set up a key first with [the SSH manual](/docs/ssh/). If something went wrong, start at [Failure Modes and Fixes](#failure-modes-and-fixes). For everyday commands, read [The Daily Loop](#the-daily-loop) and keep [Quick Reference](#quick-reference) open.

The manual was checked against the official documentation at git-scm.com on 2026-12-09 and written against **Git 2.56.1**, released 2026-10-26. Everything works on Git 2.40 or later unless a section names a newer version. Git 3.0 has no release date yet; when it ships, new repositories default to a branch named `main`, SHA-256 object names and the reftable reference format (branch and tag names stored in binary table files under `.git/reftable/` instead of one small file per name), and existing repositories keep working as they are. Placeholders sit in angle brackets, such as `<branch>`, `<sha>`, `<path>`, `<remote>` and `<tag>`. Replace each one with your own value.

## Purpose and Scope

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

Read one setting and the file it came from. This answers "why does Git use that email here" in one line:

```console
$ git config --show-origin --get user.email
```

A setting without `--global` applies to the current repository only and wins over the global value. Use a different email for one repository, such as a project that needs your work address:

```console
$ git config user.email "<you@example.com>"
```

Override a setting for a single command with `-c`. Nothing is written to any file, so the next command is back to normal. Commit once under another email:

```console
$ git -c user.email="<you@example.com>" commit -m "<message>"
```

### Fix HTTPS Credentials and URL Rewrites

Over HTTPS, Git asks a **credential helper** for your username and token instead of prompting every time. A helper is a small program that stores credentials, such as the macOS keychain or the GitHub CLI. When pushes fail with `Authentication failed` or HTTP 403 although your token is good, the usual cause is a second helper, or a stale stored token, that Git consults first.

List every configured helper and the file that sets it. Helpers run in the order shown:

```console
$ git config --show-origin --get-all credential.helper
```

On macOS, store credentials in the login keychain:

```console
$ git config --global credential.helper osxkeychain
```

If you sign in to GitHub with the GitHub CLI (`gh`), let it supply Git's credentials for GitHub, so Git uses the same token as `gh`:

```console
$ gh auth setup-git
```

Remove every global helper, for example before you set up one helper cleanly:

```console
$ git config --global --unset-all credential.helper
```

A URL rewrite (`url.<base>.insteadOf`) silently replaces the start of every matching remote URL. It is how you make every clone of one host use SSH even when you paste an HTTPS URL. Rewrite HTTPS URLs for one host to SSH:

```console
$ git config --global url."git@<git-host>:".insteadOf "https://<git-host>/"
```

A forgotten rewrite explains a remote that connects over a protocol you never typed. List every rewrite in your global configuration:

```console
$ git config --global --get-regexp '^url\.'
```

### Share Hooks Through the Repository

A hook is a script Git runs at a fixed point, such as `pre-commit` before each commit or `commit-msg` after you write the message. Git looks for hooks in `.git/hooks/`, which is never committed. To share hooks with the team, commit them to a directory such as `.githooks/` and point Git at it. Each person runs this once per clone:

```console
$ git config core.hooksPath .githooks
```

Show which hooks directory the repository uses; no output means the default `.git/hooks/`:

```console
$ git config --get core.hooksPath
```

`git commit --no-verify` skips the `pre-commit` and `commit-msg` hooks for one commit. Use it only when a hook itself is broken, and make sure CI runs the same check, because nothing else will catch what the hook would have:

```console
$ git commit --no-verify -m "<message>"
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

A hosting platform verifies a GPG signature only when your account holds the public key. Print the public key in ASCII form, ready to paste into the platform's GPG key settings:

```console
$ gpg --armor --export <key-id>
```

### Check and Repair Signatures on a Branch

`--show-signature` prints a block of GnuPG output per commit, which is hard to scan. The `%G?` placeholder prints one letter per commit instead, so you can check a whole branch at a glance before you push to a repository that requires signed commits:

| Letter | Meaning |
| --- | --- |
| `G` | Good signature from a key you trust |
| `U` | Good signature, but the key's trust is unknown |
| `N` | No signature |
| `E` | Cannot check, usually because the public key is missing |
| `B` | Bad signature: the commit changed after signing |
| `X`, `Y`, `R` | Expired signature, expired key, revoked key |

Show the signature status, signer and subject of every commit you have not pushed:

```console
$ git log --format='%h %G? %GS %s' @{upstream}..HEAD
```

Show the same for the last ten commits, with the author's email, which must match an identity on the signing key for the platform to mark the commit verified:

```console
$ git log --format='%h %G? %ae %s' -10
```

Sign one commit with a specific key, without changing `user.signingkey`:

```console
$ git commit -S<key-id> -m "<message>"
```

Sign and sign off in one step. `-s` adds the `Signed-off-by:` line that a Developer Certificate of Origin check requires ([the Open Source Repos manual](/docs/open_source_repos/#contributor-sign-off-dco-versus-cla) explains it):

```console
$ git commit -S -s -m "<message>"
```

Add a signature to the last commit without changing its content or message:

```console
$ git commit --amend --no-edit -S
```

:::caution
The next command rewrites every commit on the branch since `origin/main`, so each gets a new hash. Use it only on a branch you own, then push with `--force-with-lease`.
:::

Re-sign every commit on the current branch since it left `origin/main`. `--exec` runs the command after Git replays each commit:

```console
$ git rebase --exec 'git commit --amend --no-edit -S' origin/main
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

Stop tracking a whole directory, such as build output that was committed by mistake, and keep it on disk:

```console
$ git rm -r --cached <dir>
```

When a file will not show up in `git status`, find out which ignore rule hides it. The output names the ignore file, the line number and the pattern; no output means no rule ignores the path:

```console
$ git check-ignore -v <path>
```

List untracked files that no rule ignores, which is exactly what `git add -A` would pick up:

```console
$ git ls-files --others --exclude-standard
```

Check whether Git tracks one file. The command fails with `did not match any file(s) known to git` when it does not:

```console
$ git ls-files --error-unmatch <path>
```

Rename or move a tracked file so the change is staged as a rename:

```console
$ git mv <old-path> <new-path>
```

## Clone Only What You Need

A normal clone downloads every commit and every version of every file. On a slow link, in a CI job that builds one commit, or in a very large repository, you often need much less. Git has three tools for that, and they combine:

| Tool | What It Leaves Out | Good For |
| --- | --- | --- |
| Shallow clone (`--depth`) | Older commits | CI builds and one-off reads of the latest code |
| Partial clone (`--filter=blob:none`) | File contents, until a checkout needs them | Large repositories where you still want the full log |
| Sparse checkout | Directories you do not ask for, on disk | Monorepos where you work in one or two directories |

Each saves time and space now and costs something later. A shallow clone cannot show older history or find a merge base with a branch it never fetched, and a partial clone fetches missing file contents from the remote on demand, so it fails offline. Use a full clone for work you must do without a network.

Clone only the latest commit of the default branch:

```console
$ git clone --depth 1 <url>
```

Clone only the snapshot of one tag or branch, for example to build a release. `--branch` accepts a tag name and leaves you on a detached HEAD at that tag:

```console
$ git clone --depth 1 --branch <tag> <url>
```

Check whether the current clone is shallow; the answer is `true` or `false`:

```console
$ git rev-parse --is-shallow-repository
```

Turn a shallow clone into a full one by fetching the rest of the history:

```console
$ git fetch --unshallow
```

Clone every commit but no file contents; Git downloads the contents of the files each checkout needs:

```console
$ git clone --filter=blob:none <url>
```

Clone for a sparse checkout, which starts with only the files in the repository root on disk:

```console
$ git clone --filter=blob:none --sparse <url>
```

Inside the clone, choose the directories you want. Git checks out those directories and the files in the root:

```console
$ git sparse-checkout set <dir> <dir>
```

Add one more directory later:

```console
$ git sparse-checkout add <dir>
```

Show which directories the checkout includes:

```console
$ git sparse-checkout list
```

Go back to a full working tree:

```console
$ git sparse-checkout disable
```

### Export a Snapshot Without History

Sometimes you need the files of one commit and no repository at all, for example to hand a source tarball to someone or copy a tree onto a machine without Git. `git archive` writes the tracked files of a commit, tag or branch into one archive. Create a compressed tarball of a tag, with every path under one top directory:

```console
$ git archive --format=tar.gz --prefix=<name>/ -o <name>.tar.gz <tag>
```

Extract only some paths of a commit into another directory, without touching your working tree:

```console
$ git archive <ref> <path> | tar -xf - -C <dir>
```

### Move a Repository Without a Network

A **bundle** is a single file that holds commits and branch names, and Git can clone or fetch from it as if it were a remote. Carry it on removable media to a disconnected network, or keep it as an offline backup. Bundle every branch and tag:

```console
$ git bundle create <file>.bundle --all
```

On the receiving side, check that the bundle is complete and that you have any commits it depends on:

```console
$ git bundle verify <file>.bundle
```

Clone from the bundle, naming the branch to check out:

```console
$ git clone --branch <branch> <file>.bundle <dir>
```

Bundle only the commits on one branch that no remote has yet, which is a small file that saves unpushed work. The receiving clone must already have the commits the remotes had, or `git bundle verify` reports them as missing:

```console
$ git bundle create <file>.bundle <branch> --not --remotes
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

A good commit message has a short subject line and a body that says why. Each `-m` becomes its own paragraph, so give the subject first and the body second:

```console
$ git commit -m "<subject>" -m "<body>"
```

Take the message from a file instead, which keeps a long message and its line breaks exactly as written:

```console
$ git commit -F <file>
```

Record a commit that changes no files. This is the usual way to start CI again on a branch, for example after a webhook was lost, without touching the code:

```console
$ git commit --allow-empty -m "<message>"
```

Before you commit, check what is staged. List staged files with a status letter each: `A` added, `M` modified, `D` deleted, `R` renamed:

```console
$ git diff --staged --name-status
```

Check the staged changes for trailing whitespace and leftover conflict markers. No output means none; CI linters often fail on exactly these:

```console
$ git diff --staged --check
```

Show how many lines each changed file gains and loses, unstaged changes only:

```console
$ git diff --stat
```

In a script, use the porcelain format, which stays stable across Git versions: two status columns and a path per line. An empty result means a clean tree:

```console
$ git status --porcelain
```

Let a script test for unstaged changes by exit status alone: `0` means none, `1` means there are some, and nothing is printed:

```console
$ git diff --quiet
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

Pull only if Git can fast-forward, which never creates a merge commit and never replays your commits. On a branch you only read, such as `main` in a deployment checkout, this is the safe pull; it stops with an error if the branch has diverged:

```console
$ git pull --ff-only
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

Print only the name of the current branch, which is handy in scripts and prompts. A detached HEAD prints nothing:

```console
$ git branch --show-current
```

List local and remote-tracking branches together:

```console
$ git branch -a
```

List remote branches with the newest commit first, with date and author, to find active work and abandoned branches:

```console
$ git for-each-ref --sort=-committerdate --format='%(committerdate:short) %(authorname) %(refname:short)' refs/remotes/origin
```

Find which remote branches already contain a commit, for example to see where a fix has landed:

```console
$ git branch -r --contains <sha>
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

Merge only if it is a fast-forward, and stop with an error otherwise. Use it when the current branch should never gain a merge commit:

```console
$ git merge --ff-only <branch>
```

Stage everything a branch changed as one set of changes, without a merge commit, then record it with `git commit`. The result is one commit with a single parent, and Git does not record that the branch was merged:

```console
$ git merge --squash <branch>
```

Test whether a merge would conflict before you run it. `git merge-tree` (Git 2.38 and later) merges in memory without touching the working tree or the index. It exits with `1` and lists the conflicted files when the merge would conflict:

```console
$ git merge-tree --write-tree --name-only HEAD <branch>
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

Look at an old commit without creating a branch. You are on a detached HEAD until you switch back (see [Get Out of a Detached HEAD](#get-out-of-a-detached-head)):

```console
$ git switch --detach <sha>
```

:::caution
The next two commands move a branch name. Commits that only the old position reached survive only in the reflog (see [Recover Lost Commits](#recover-lost-commits)).
:::

Point a branch that is not checked out at another commit, without switching to it:

```console
$ git branch -f <branch> <sha>
```

Reset a local branch to match its remote branch exactly and switch to it, dropping any local commits on it:

```console
$ git switch -C <branch> origin/<branch>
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

Print one remote's URL, for a script or to confirm which repository you push to:

```console
$ git remote get-url origin
```

Show what the remote knows: its default branch, which remote branches you track, and what `git pull` and `git push` do for each local branch. This command contacts the remote:

```console
$ git remote show origin
```

Rename a remote, for example `origin` to `upstream` after you fork:

```console
$ git remote rename <old> <new>
```

Remove a remote and its remote-tracking branches:

```console
$ git remote remove <remote>
```

Ask the remote which branches it has, without fetching anything:

```console
$ git ls-remote --heads origin
```

Ask which tags it has:

```console
$ git ls-remote --tags origin
```

Fetch one branch only:

```console
$ git fetch origin <branch>
```

A clone made with `--depth` or `--single-branch` records only one branch, so `git fetch origin <branch>` for another branch updates `FETCH_HEAD` but creates no `origin/<branch>`. Name the destination explicitly to get a remote-tracking branch:

```console
$ git fetch origin '+refs/heads/<branch>:refs/remotes/origin/<branch>'
```

Fetch one tag and nothing else, for example to build a release in a minimal clone:

```console
$ git fetch --no-tags origin tag <tag>
```

Fetch every tag the remote has:

```console
$ git fetch --tags origin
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

Count how far apart your branch and its remote are. The first number is commits only the remote has (behind); the second is commits only you have (ahead):

```console
$ git rev-list --left-right --count origin/<branch>...HEAD
```

Push the commit you are on to a branch with a different name on the remote, creating it if needed. The full `refs/heads/` name avoids any doubt about whether you mean a branch or a tag:

```console
$ git push origin HEAD:refs/heads/<branch>
```

Push a local branch to a remote branch of another name:

```console
$ git push origin <local-branch>:<remote-branch>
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

When you have no remote-tracking branch to compare against, for example a branch you fetched by commit or refspec, give the lease explicitly. The push succeeds only if the remote branch is still exactly `<expected-sha>`:

```console
$ git push --force-with-lease=<branch>:<expected-sha> origin <branch>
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

Continue a rebase without opening an editor for each commit message. `-c core.editor=true` replaces the editor with a command that does nothing, so Git keeps each message as it is:

```console
$ git -c core.editor=true rebase --continue
```

Run your tests after every replayed commit, so each commit on the branch builds on its own. The rebase stops at the first commit whose test fails, and you fix it there:

```console
$ git rebase --exec "<test-command>" origin/main
```

After a rebase, check what it changed. This compares the commits as they were before the rebase (`@{1}`, the branch's previous position) with the rebased ones, commit by commit, against the upstream (`@{u}`):

```console
$ git range-diff @{u} @{1} @
```

### Squash a Branch Into One Commit

An interactive rebase squashes commits one decision at a time. To turn a whole branch into one commit at once, move the branch back to where it left `main` while keeping every change staged, then commit.

:::caution
Do this only when every commit on the branch is yours. The new commit has your name as author, so squashing someone else's commits into it records their work as yours. If you only want to fold your own last few commits, reset to the parent of the first one instead.
:::

Move the branch back to the point where it left `origin/main`, keeping all changes staged:

```console
$ git reset --soft $(git merge-base origin/main HEAD)
```

Record everything as one commit:

```console
$ git commit -m "<message>"
```

## Copy Commits With Cherry-Pick

A cherry-pick takes the change one commit made and applies it as a new commit on the current branch. Use it to backport a fix to a release branch, or to rescue one good commit from a branch you are abandoning. The copy gets a new hash, so Git does not know the two commits are related.

Copy a commit and add a `(cherry picked from commit <sha>)` line to its message, which tells later readers where the change came from:

```console
$ git cherry-pick -x <sha>
```

Copy a range of commits, oldest first. The `^` includes `<first-sha>` itself:

```console
$ git cherry-pick <first-sha>^..<last-sha>
```

Apply a commit's change to the working tree and index without committing, so you can combine it with other edits:

```console
$ git cherry-pick -n <sha>
```

A cherry-pick stops on a conflict the same way a rebase does. Fix the files, stage them with `git add <path>`, and continue:

```console
$ git cherry-pick --continue
```

Give up and return to the state before the cherry-pick:

```console
$ git cherry-pick --abort
```

Before you copy, check which commits of a branch already exist on `main` under another hash. A `-` line means `main` already has an equivalent patch; a `+` line means it does not:

```console
$ git cherry -v main <branch>
```

## Move Changes as Patch Files

A patch is a text file that describes a change. Patches move work between clones that cannot reach each other, such as a laptop and a machine on a disconnected network, or attach a change to a ticket for review.

Save your uncommitted changes to tracked files as a patch:

```console
$ git diff > <file>.patch
```

Check that a patch applies cleanly to this tree, without changing anything:

```console
$ git apply --check <file>.patch
```

Apply it. `--3way` falls back to a three-way merge when the context has moved, and leaves conflict markers instead of failing outright:

```console
$ git apply --3way <file>.patch
```

`git format-patch` writes each commit as its own patch file, with author, date and message, so the receiver can recreate the commits. Write one file per commit on your branch since `origin/main`:

```console
$ git format-patch origin/main..HEAD -o <dir>
```

Write one commit as a patch:

```console
$ git format-patch -1 <sha> -o <dir>
```

On the receiving clone, apply the patch files as commits, keeping the original authors and messages:

```console
$ git am <dir>/*.patch
```

If a patch does not apply, stop and return to the state before `git am` started:

```console
$ git am --abort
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

Count commits per author with their emails, which shows when one person commits under two addresses:

```console
$ git shortlog -sne
```

### Choose What the Log Prints

`--oneline` is a fixed format. `--format` prints exactly the fields you name, one commit per line, which suits a quick audit and a script alike. The placeholders you use most:

| Placeholder | Prints |
| --- | --- |
| `%h`, `%H` | Short and full commit hash |
| `%an`, `%ae` | Author name and email |
| `%cs`, `%cI` | Committer date as `YYYY-MM-DD`, and in strict ISO 8601 form |
| `%s`, `%b`, `%B` | Subject, body, and the whole raw message |
| `%P` | Parent hashes; a merge commit has two |
| `%G?`, `%GS` | Signature status letter and signer (see [Check and Repair Signatures on a Branch](#check-and-repair-signatures-on-a-branch)) |
| `%n` | A line break |

Show hash, date, author and subject for the last 20 commits:

```console
$ git log --format='%h %cs %an %s' -20
```

Print one commit's full message and nothing else, for example to reuse it:

```console
$ git show -s --format=%B <sha>
```

Show the files a commit changed and how much, without the patch:

```console
$ git show --stat <sha>
```

Show only the names of the files a commit changed:

```console
$ git show --name-only --format= <sha>
```

Show what one commit did to one file:

```console
$ git show <sha> -- <path>
```

Show the history of `main` as one line per merge, skipping the commits inside each merged branch:

```console
$ git log --first-parent --oneline main
```

### Track a File or a Function Through History

Find the commit that created a file:

```console
$ git log --diff-filter=A --format='%h %cs %an %s' -- <path>
```

Find the commit that deleted a file. A deleted file no longer exists, so `--follow` cannot help; this works with the old path:

```console
$ git log --diff-filter=D --oneline -- <path>
```

Bring a deleted file back from the parent of the commit that deleted it (`~1` means the parent):

```console
$ git restore --source=<sha>~1 <path>
```

Find a file on any branch, even one you have not checked out, when you know its name but not its directory:

```console
$ git log --all --oneline -- '**/<file-name>'
```

Show every change to one function, with the patches, by naming the function and the file. Git treats the name as a regular expression and uses the first function definition that matches, so make it specific:

```console
$ git log -L :<function>:<path>
```

Show every change to a range of lines, here lines 10 to 40:

```console
$ git log -L 10,40:<path>
```

### Answer Questions About Commits and Branches

Find where your branch left `main`, the merge base:

```console
$ git merge-base origin/main HEAD
```

Check whether a commit is already on `main`. The command prints nothing and only sets the exit status, so the `echo` runs only when it is:

```console
$ git merge-base --is-ancestor <sha> origin/main && echo "on main"
```

Count the commits on your branch that `main` does not have:

```console
$ git rev-list --count origin/main..HEAD
```

Find the first commit of the repository, which has no parent:

```console
$ git rev-list --max-parents=0 HEAD
```

Print the short hash of HEAD, for a build label or a log line:

```console
$ git rev-parse --short HEAD
```

Print the top directory of the repository you are in, from any subdirectory:

```console
$ git rev-parse --show-toplevel
```

Print what kind of object a name refers to: `commit`, `tag` (an annotated tag), `tree` or `blob`:

```console
$ git cat-file -t <name>
```

Print an object's raw content, such as a commit's tree, parents and message:

```console
$ git cat-file -p <sha>
```

Check whether a path exists at a commit, by exit status only:

```console
$ git cat-file -e <ref>:<path>
```

List every file at a commit without checking it out:

```console
$ git ls-tree -r --name-only <ref>
```

### Compare Commits and Files

Show the name and status letter of every file that differs between two commits:

```console
$ git diff --name-status <old-sha> <new-sha>
```

Show what changed in one path between two commits:

```console
$ git diff <old-sha> <new-sha> -- <path>
```

Compare two files that need not be in any repository, with Git's diff output:

```console
$ git diff --no-index <file-a> <file-b>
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

Search every branch and tag, not only the current branch, for commits that change how often a string occurs:

```console
$ git log --all -S"<string>" --oneline
```

List only the names of files that contain a pattern:

```console
$ git grep -l "<pattern>"
```

Limit a search to certain files with a pathspec after `--`, here YAML files:

```console
$ git grep -n "<pattern>" -- '*.yml'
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

:::caution
The next command discards every local commit on the branch that the remote does not have, and every uncommitted change to tracked files. Run `git fetch` first so `origin/<branch>` is current.
:::

Make the current branch match its remote branch exactly, for example on a deployment checkout that drifted:

```console
$ git reset --hard origin/<branch>
```

Undo a commit that is already pushed by adding a new commit that reverses it:

```console
$ git revert <sha>
```

Revert several commits and stage the result without committing, so you can commit once. The range `<old-sha>..<new-sha>` covers the commits after `<old-sha>` up to and including `<new-sha>`; `<old-sha>` itself is not reverted:

```console
$ git revert --no-commit <old-sha>..<new-sha>
```

Revert a commit and keep the default message, without opening an editor:

```console
$ git revert --no-edit <sha>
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

`-x` also covers ignored files, such as build output, caches and local environment files. Preview what a full clean would delete:

```console
$ git clean -ndx
```

:::caution
`clean -fdx` also deletes ignored files, including local configuration and `.env` files you never committed. Read the preview first.
:::

Delete untracked and ignored files, leaving only the files Git tracks:

```console
$ git clean -fdx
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

Stash the changes to some files only, leaving the rest in place:

```console
$ git stash push -m "<label>" -- <path> <path>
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

Take one file out of a stash without applying the rest:

```console
$ git restore --source=stash@{0} <path>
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

Start, mark the bad commit and mark the good one in a single command:

```console
$ git bisect start <bad-sha> <good-sha>
```

Skip a commit you cannot test, for example one that does not build. Git picks a nearby commit instead:

```console
$ git bisect skip
```

Print every answer given so far, to keep in the bug report or replay later with `git bisect replay <file>`:

```console
$ git bisect log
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

A tag goes on HEAD unless you name a commit. Tag a specific commit, for example the one CI built and tested:

```console
$ git tag -s v1.4.0 -m "<message>" <sha>
```

List tags matching a pattern:

```console
$ git tag -l "v1.*"
```

List version tags newest first. `v:refname` sorts by version number, so `v1.10.0` comes after `v1.9.0`, not before it:

```console
$ git tag -l "v*" --sort=-v:refname
```

Find which releases include a commit, for example to tell users which version has a fix:

```console
$ git tag --contains <sha>
```

Print the newest tag reachable from HEAD, the release your current code builds on:

```console
$ git describe --tags --abbrev=0
```

Print the commit a tag points at. For an annotated tag, this skips the tag object and prints the commit:

```console
$ git rev-list -n 1 v1.4.0
```

`git push` does not send tags unless you name them. Push one tag:

```console
$ git push origin v1.4.0
```

Push every local tag:

```console
$ git push origin --tags
```

Push the branch together with the annotated tags that point into it, and no unrelated tags:

```console
$ git push --follow-tags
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

Add a worktree on a new branch that starts from `origin/main` rather than from your current commit, which is how you start a fix while your own branch is half done:

```console
$ git worktree add -b <branch> ../<dir> origin/main
```

Add a worktree at a commit with no branch at all, for reading or building an old version:

```console
$ git worktree add --detach ../<dir> <sha>
```

List worktrees:

```console
$ git worktree list
```

Remove one:

```console
$ git worktree remove ../hotfix
```

`git worktree remove` refuses when the worktree has uncommitted changes or untracked files.

:::caution
`--force` deletes the worktree directory with any uncommitted work in it.
:::

Remove a worktree whose changes you do not need:

```console
$ git worktree remove --force ../<dir>
```

If you deleted a worktree directory by hand, Git still lists it and refuses to reuse its branch. Clear the records of worktrees whose directories are gone:

```console
$ git worktree prune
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

Add another repository as a submodule at a path. Commit the new `.gitmodules` file and the path together:

```console
$ git submodule add <url> <path>
```

Move a submodule to the newest commit of its tracked branch. The new pinned commit shows as a change in the parent repository, which you review and commit like any other:

```console
$ git submodule update --remote <path>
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

Show the reflog with timestamps, to find the state just before a command you ran at a known time:

```console
$ git reflog --date=iso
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

## Find Large Files and Shrink a Repository

A clone that takes minutes, or a push that a hosting platform rejects for size, usually comes from a few large files committed once, such as a disk image, a database dump or a build archive. Deleting the file in a new commit does not help: every clone still downloads the old version, because history keeps it. Find what is large first, then decide whether to rewrite history.

Show how much space the repository's objects take. `size-pack` is the compressed size of history on disk:

```console
$ git count-objects -vH
```

List the 20 largest files anywhere in history, with their size in bytes and their path. This reads every object, so it takes a while on a big repository:

```console
$ git rev-list --objects --all | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' | awk '$1 == "blob"' | sort -k3 -n | tail -20
```

List every path that has ever existed in any branch, including files deleted long ago. Scan it for names that should never have been committed, such as `.env`, `.pem` or `terraform.tfstate` files:

```console
$ git log --all --format= --name-only | sort -u
```

Find the commits that touched one of those paths:

```console
$ git log --all --oneline -- <path>
```

If the file held a secret, rotate the secret first; [A Secret Was Committed to Git](/docs/secrets/#a-secret-was-committed-to-git) in the Secrets manual owns that procedure. For a file that is only large, git-filter-repo, the history rewriting tool the Git project recommends over `git filter-branch`, can remove it. It is a separate install. Its rewriting commands refuse to run anywhere but a fresh clone, so work in a new clone. Write a report of the largest paths and the deleted paths in history, under `.git/filter-repo/analysis/`; this step changes nothing:

```console
$ git filter-repo --analyze
```

:::caution
The next command rewrites every commit that contains a large file, so every commit hash from that point on changes. Everyone must re-clone afterwards, open pull requests break, and you must force-push every branch and tag. Agree on it with everyone who uses the repository first.
:::

Remove every file larger than 10 MB from all history:

```console
$ git filter-repo --strip-blobs-bigger-than 10M
```

After any history rewrite in an older clone, such as a rebase that dropped a large commit, the old objects stay on disk until the reflog expires them.

:::caution
The next two commands delete the reflog and every unreachable object at once, which removes your ability to recover anything with [Recover Lost Commits](#recover-lost-commits). Run them only when you are sure the rewrite is right.
:::

Expire every reflog entry now:

```console
$ git reflog expire --expire=now --all
```

Delete every unreachable object now:

```console
$ git gc --prune=now
```

## Failure Modes and Fixes

Each entry starts from the message or situation you see, then gives the cause and the fix.

### Revert or Rewrite a Pushed Bad Commit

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

### Move a Commit to the Correct Branch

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

### Remove a Secret From a Commit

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

### Push Over HTTPS Fails With Authentication Failed

Symptom: `git push` or `git fetch` over HTTPS prints `Authentication failed`, `HTTP 403` or `Permission to <owner>/<repo>.git denied`, although the token or account works in the browser. Causes, most likely first: a credential helper returns an old or expired token it stored earlier; a second helper, set in another configuration file, answers before the one you expect; or the stored token belongs to a different account.

List the helpers and the files that set them:

```console
$ git config --show-origin --get-all credential.helper
```

Tell every helper to forget the stored credential for that host. The command reads the description from standard input, and the empty line ends it:

```console
$ printf 'protocol=https\nhost=<git-host>\n\n' | git credential reject
```

The next push asks for credentials again, or gets them from the helper you meant to use. If an unexpected URL rewrite sends the push somewhere else, `git config --global --get-regexp '^url\.'` shows it.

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

If `GPG_TTY` is set and signing still hangs or fails, the agent may be stuck with an old terminal or a stale cache. Stop it; GnuPG starts a fresh agent on the next signature:

```console
$ gpgconf --kill gpg-agent
```

Other causes, in order: `user.signingkey` names a key that is not in your keyring (check with `gpg --list-secret-keys --keyid-format=long`), or the key has expired. With SSH signing, check that `user.signingkey` points at a file that exists and, when it names a public key, that `ssh-add -l` lists the matching private key in a running agent; load it with `ssh-add <private-key-path>`.

### Undo a Hard Reset to the Wrong Commit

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

### Git Ignores My Changes to a Tracked File

Symptom: you edit a file that Git tracks, and `git status` and `git diff` show nothing. The file is not in `.gitignore`, because ignore rules never apply to tracked files. The usual cause is a flag in the index: someone ran `git update-index --skip-worktree` or `--assume-unchanged` on the file, often to keep local settings out of commits. The Git FAQ advises against both for that purpose, because Git may still overwrite the file or refuse a pull.

List tracked files with their flags. A line that starts with `S` has the skip-worktree flag; a line that starts with a lowercase letter has the assume-unchanged flag:

```console
$ git ls-files -v | grep -E '^(S|[a-z])'
```

Clear the skip-worktree flag on a file:

```console
$ git update-index --no-skip-worktree <path>
```

Clear the assume-unchanged flag on a file:

```console
$ git update-index --no-assume-unchanged <path>
```

To keep local settings out of commits, commit a template such as `app.conf.example`, ignore the real `app.conf` in `.gitignore`, and copy the template once per clone.

### A Shallow Clone Cannot Find a Commit or Merge Base

Symptom: in a CI job or a `--depth 1` clone, `git merge-base` prints nothing, `git log origin/main..HEAD` lists far too many commits, `git describe` finds no tag, or a command fails with `fatal: bad object <sha>`. The clone is shallow, so the commits that command needs were never fetched.

Confirm that the clone is shallow:

```console
$ git rev-parse --is-shallow-repository
```

Fetch the rest of the history:

```console
$ git fetch --unshallow
```

In GitHub Actions, `actions/checkout` makes a depth-1 clone by default; set `fetch-depth: 0` on the step when the job needs history or tags, as [the CI/CD Pipelines manual](/docs/pipelines/#actions-use-and-pin-common-actions) notes.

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
| Signature status of unpushed commits | `git log --format='%h %G? %GS %s' @{upstream}..HEAD` |
| Re-sign the last commit | `git commit --amend --no-edit -S` |
| Why a path is ignored | `git check-ignore -v <path>` |
| Latest commit only | `git clone --depth 1 <url>` |
| Snapshot of one tag | `git clone --depth 1 --branch <tag> <url>` |
| Make a shallow clone full | `git fetch --unshallow` |
| Check out only some directories | `git clone --filter=blob:none --sparse <url>`, then `git sparse-checkout set <dir>` |
| Fetch one tag | `git fetch --no-tags origin tag <tag>` |
| Branches and tags on the remote | `git ls-remote --heads origin`, `git ls-remote --tags origin` |
| Ahead and behind counts | `git rev-list --left-right --count origin/<branch>...HEAD` |
| Push HEAD to a named branch | `git push origin HEAD:refs/heads/<branch>` |
| Pull without merging or rebasing | `git pull --ff-only` |
| Would a merge conflict? | `git merge-tree --write-tree --name-only HEAD <branch>` |
| Is a commit on main? | `git merge-base --is-ancestor <sha> origin/main` |
| Which releases include a commit | `git tag --contains <sha>` |
| Newest version tags | `git tag -l "v*" --sort=-v:refname` |
| One line per commit, your fields | `git log --format='%h %cs %an %s'` |
| When a file was deleted | `git log --diff-filter=D --oneline -- <path>` |
| History of one function | `git log -L :<function>:<path>` |
| Copy a commit, recording its origin | `git cherry-pick -x <sha>` |
| Commits as patch files | `git format-patch origin/main..HEAD -o <dir>` |
| Apply patch files as commits | `git am <dir>/*.patch` |
| Source tarball of a tag | `git archive --format=tar.gz --prefix=<name>/ -o <name>.tar.gz <tag>` |
| Whole repository in one file | `git bundle create <file>.bundle --all` |
| Test every commit on a branch | `git rebase --exec "<test-command>" origin/main` |
| Compare a branch before and after a rebase | `git range-diff @{u} @{1} @` |
| Repository size on disk | `git count-objects -vH` |
| Forget a stored HTTPS credential | `printf 'protocol=https\nhost=<git-host>\n\n' \| git credential reject` |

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
| `credential.helper` | Program that stores HTTPS credentials; several can apply, in order. |
| `url.<base>.insteadOf` | Rewrite the start of matching remote URLs, for example HTTPS to SSH. |
| `core.hooksPath` | Directory Git runs hooks from instead of `.git/hooks/`. |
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
- [git-log pretty formats](https://git-scm.com/docs/pretty-formats): the `--format` placeholders, including the `%G?` signature letters.
- [git-clone](https://git-scm.com/docs/git-clone), [git-sparse-checkout](https://git-scm.com/docs/git-sparse-checkout) and [partial clone](https://git-scm.com/docs/partial-clone): `--depth`, `--filter=blob:none`, `--sparse` and cone mode.
- [git-fetch](https://git-scm.com/docs/git-fetch): refspecs and the `tag <tag>` form.
- [git-archive](https://git-scm.com/docs/git-archive) and [git-bundle](https://git-scm.com/docs/git-bundle): snapshots and offline transfer.
- [git-cherry-pick](https://git-scm.com/docs/git-cherry-pick), [git-format-patch](https://git-scm.com/docs/git-format-patch), [git-am](https://git-scm.com/docs/git-am) and [git-apply](https://git-scm.com/docs/git-apply): copying commits and moving patches.
- [git-range-diff](https://git-scm.com/docs/git-range-diff): the `@{u} @{1} @` comparison after a rebase.
- [git-merge-tree](https://git-scm.com/docs/git-merge-tree): in-memory merges and their exit status.
- [git-check-ignore](https://git-scm.com/docs/git-check-ignore) and [git-ls-files](https://git-scm.com/docs/git-ls-files): ignore rules and index flags.
- [gitcredentials](https://git-scm.com/docs/gitcredentials) and [git-credential](https://git-scm.com/docs/git-credential): credential helpers and `reject`.
- [githooks](https://git-scm.com/docs/githooks): hook names and `core.hooksPath`.
- [Git FAQ](https://git-scm.com/docs/gitfaq): why skip-worktree and assume-unchanged do not ignore changes to tracked files.
- [git-filter-repo](https://github.com/newren/git-filter-repo) and [git-filter-branch](https://git-scm.com/docs/git-filter-branch): `--analyze`, `--strip-blobs-bigger-than`, the fresh clone check, and the Git project's recommendation of filter-repo.
- [GitHub CLI `gh auth setup-git`](https://cli.github.com/manual/gh_auth_setup-git): the GitHub CLI as a Git credential helper.
- [GnuPG agent documentation](https://www.gnupg.org/documentation/manuals/gnupg/Invoking-GPG_002dAGENT.html): why `GPG_TTY` must be set for passphrase prompts.

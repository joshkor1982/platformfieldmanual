---
title: "PFM CLI Field Manual"
description: "Install pfm, the whole library in one offline program, then search it in plain words, read, copy and run commands, and let scripts and coding agents use it."
sidebar:
  label: "PFM CLI"
  order: 138
---

Download the [PFM CLI PDF](/field-manuals/pfm_cli.pdf) for offline use, the [EPUB](/field-manuals/epub/pfm_cli.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#pfm-cli-field-manual).

## About This Manual

This manual covers `pfm`, the Platform Field Manual as a terminal program: installing it, finding things, reading, copying and running commands, and using it from scripts and coding agents. It does not teach the tools the commands belong to; each has its own manual. You need a terminal and a little shell ([the Shell and Coreutils manual](/docs/shell_coreutils/)). To download it, go to [the PFM CLI page](/cli/). If something is wrong, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

This guide covers `pfm` 1.12.0. The language picker and shell pane require that version or later. Run `pfm --version` to check your copy.

## Purpose and Scope

`pfm` is one file that holds the whole library: every manual, every command, and the search. You copy it to a machine and run it. It has no installer, no database and nothing else to download, and it never uses the network itself, so it works the same on a plane, in a closed network or on a server you reached over SSH.

It works in two ways:

- **On screen.** `pfm` on its own opens a full-screen view. You search, read, copy a command or run it, and you stay in one place.
- **In a shell.** `pfm search`, `pfm commands` and `pfm show` print text or JSON and exit. Scripts and coding agents use these.

A few words come up throughout:

- A **manual** covers one tool or topic, such as Kubernetes or Git.
- A **shelf** is a group of manuals, such as Networking. The shelves are the categories on this site.
- An **everyday command** is one from [the Command Bible](/docs/command_bible/): short, common and labeled with what it does. `pfm` also holds every other command in the manuals.
- A **blank** is a name in angle brackets, such as `<namespace>`, that you replace with your own.
- A **problem** is one entry from a manual's "Failure Modes and Fixes" section: what you see, why, and the fix.
- A **tool** is a program worth installing, from this site's [Cool Resources](/resources/). `pfm` holds those that a terminal can use.
- A **caution** says what a command can destroy or break.

### From a Question to a Result

The figure follows one question, "restart a deployment", from your words to a command that has run.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/pfm_cli-light.svg" alt="From a question to a result in pfm. 1: you type what you need, such as restart a deployment, and pfm searches the manuals packed inside it, with no network. 2: enter opens the best answer in its manual. There, c copies the command. 3: r takes the command to a screen where you fill in the blanks and check the line. 4: enter runs it in a shell on your computer, with your own tools and sign-ins. 5: the output appears in your terminal, and enter returns you to the manual." width="760" height="356" loading="lazy" />
  <img class="fig-d" src="/diagrams/pfm_cli-dark.svg" alt="" aria-hidden="true" width="760" height="356" loading="lazy" />
  <figcaption>Search, then enter to read (1, 2), r to check (3), enter to run (4), and the output comes back to your terminal (5).</figcaption>
</figure>

Nothing runs until you press `enter` on the finished line. A command then uses the tools, files and sign-ins already on your machine, as if you had typed it yourself.

## Install It

Each edition has a ready-made file for each kind of computer. These links always lead to the newest edition.

### Mac

Download and unpack it in one step, for a Mac with Apple silicon (use `pfm-macos-intel.tar.gz` for an Intel Mac):

```console
$ curl -fsSL https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-macos-arm64.tar.gz | tar -xz
```

Move it to a directory on your `PATH`, so `pfm` works from anywhere:

```console
$ sudo mv pfm /usr/local/bin/
```

Use `curl` as shown. The program is not notarized by Apple, so macOS blocks a copy that a web browser downloaded until you allow it under System Settings, Privacy & Security.

### Linux

Download and unpack it, for an x86-64 machine (use `pfm-linux-arm64.tar.gz` for ARM):

```console
$ curl -fsSL https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-linux-amd64.tar.gz | tar -xz
```

Put it on your `PATH`:

```console
$ sudo install -m 0755 pfm /usr/local/bin/pfm
```

It is a static program, so it needs no packages and does not care which distribution you run.

### Windows

Download `pfm-windows-amd64.zip` from [the release page](https://github.com/joshkor1982/platformfieldmanual/releases/latest), unpack it, and run `pfm.exe` in Windows Terminal. Commands run in Bash if you have it and in `cmd` if you do not. The manuals are written for Bash, so many commands need it.

### A Machine With No Internet

Download the file on a connected computer, along with the checksums:

```console
$ curl -fsSLO https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-checksums.txt
```

Carry both across, then check that the file arrived intact (on a Mac, use `shasum -a 256` in place of `sha256sum`):

```console
$ sha256sum --check --ignore-missing pfm-checksums.txt
```

A checksum shows that the file is whole, not who made it. Each download is also signed with the workflow and commit that built it. Before you carry it across, check that with the [GitHub CLI](https://cli.github.com/):

```console
$ gh attestation verify pfm-linux-amd64.tar.gz --repo joshkor1982/platformfieldmanual
```

### Check, Update and Remove

Print the edition you have:

```console
$ pfm --version
```

`pfm` never checks for updates, because it never uses the network. To get newer manuals, download the newer edition over the old file. To remove it, delete the file. The only thing it leaves behind is the settings file in [Settings](#settings).

## Find What You Need

`pfm` opens on a start screen with seven choices. Pick one with the arrow keys and `enter`, or press the key printed beside it, which works from the other screens too:

```console
$ pfm
```

### Search in Plain Words

Press `s` and type what you need, such as `undo last commit` or `disk full`. Results appear as you type, best first, from commands and from the text of every manual. You do not need exact words: the search knows common synonyms and forgives a typing slip. Adding a word narrows the answer.

Use `up` and `down` to choose a result and read it under the list. Press `enter` once when you are done typing and again to open the result in its manual. Press `esc` while editing to restore the previous search.

### Find Out Why Something Broke

Press `4` for every problem in every manual, then `/` and what you see, such as `notready` or `x509`. Each row gives the symptom and the manual. `enter` opens the fix, and `r` there runs its first command.

Search finds problems too. Words that describe a failure, such as `image will not pull`, put the fix above the everyday commands.

### Filter a List

Press `/` in a list to keep only the rows that contain every word you type. Press `esc` while typing to cancel an edit, or after typing to clear the filter. In the command list, `a` switches between the everyday commands and all of them.

### Go Straight to a Manual

Press `:` and type a name. Short names work, so `:k8s` opens Kubernetes. Press `tab` to complete a name.

## Read a Manual

`enter` on a manual opens it. These keys move around in it:

| Key | What it does |
| --- | --- |
| `up` `down`, `pgup` `pgdn` | Scroll |
| `]` `[` | Next and previous section |
| `i` | Contents |
| `/` then `n` `N` | Find words, then the next and previous match |
| `l` | Links to other manuals |
| `x` | Every command in this manual |
| `esc` | Back to where you were |

## Copy or Run a Command

In a manual, press `tab` to pick a command and `tab` again for the next one. In a list of commands, the selected row is the one picked.

Press `c` to copy it. Over SSH, `pfm` asks your own terminal to set the clipboard, so the command lands on the computer in front of you.

Press `r` to run it. `pfm` takes you through three steps:

1. **Fill in the blanks.** It asks for each one, such as `<namespace>`.
2. **Check the line.** Use one simple value in each blank. If you need spaces or shell syntax, replace that value in the full command editor and quote it for your shell. Check the command, the directory and any caution. Enlarge the window if they do not fit.
3. **Press `enter`.** A caution or an edit to the final line adds a confirmation step. Type `yes` and press `enter` again to run it. Press `esc` to cancel.

The output appears in your terminal, and `enter` brings you back to the manual. `ctrl+c` stops the command and not `pfm`.

Three things to know before you run one:

- **It is real.** The command acts on whatever your machine is signed in to. Before a `kubectl` or `helm` command, check which cluster that is:

```console
$ kubectl config current-context
```

- **The tool must be installed.** `pfm` holds the manuals, not `helm` or `terraform`.
- **Each reviewed command gets its own shell.** The `r` and `R` commands start in the directory where you opened `pfm`. Changes from `cd` and `export` last only until that command ends.

## Work Beside the Manual

On macOS and Linux, press `F2` or `Ctrl+G` to open a shell below the manual. Type a command and press `enter` to run it immediately with your permissions. Press the same shortcut to switch back and search while the command runs. The shell keeps its directory, variables and output. Use `pgup` and `pgdn` to scroll, `Ctrl+C` to interrupt a command and `exit` to close the shell.

On any platform, press uppercase `R` or type `:run echo hello` for one command. Check the command and directory, press `enter`, then type `yes` and press `enter` to run. Use `esc` to cancel. Press `enter` after the command finishes to return to the same page.

The pane needs at least 40 columns and 15 rows. Open it by typing `:shell` if your keyboard uses the function keys for other tasks. It uses Bash with a plain prompt, falling back to `sh`. Use a separate terminal for full-screen programs. Type `:q!` in the manual to close both panes.

## Install a Tool

Press `5` for the tools, and `/` to narrow them down, such as `yaml`. `enter` opens a tool's page: what it is for, each way to install it, and the first commands to try.

`r` installs the selected tool. `pfm` picks the command that fits your system from those on the page: a package manager you have first, then a download script, then a container or a cluster. You see the command before it runs, and a script from the internet also needs a typed `yes`. If none of them fits, `pfm` says so, and the page still shows them all.

The list works offline. Installing needs a connection, because the install command downloads the tool, so without one you see that command's own error.

## Use It From a Shell

These commands print and exit.

Find commands and pages that match:

```console
$ pfm search rotate certificates
```

Find only commands:

```console
$ pfm commands rollout restart
```

Find the fix for a failure:

```console
$ pfm problems image will not pull
```

Find a tool and every way to install it:

```console
$ pfm tools yaml
```

List the section names of a manual:

```console
$ pfm contents kubernetes
```

Print one section:

```console
$ pfm show kubernetes --section "Pod Stuck Terminating"
```

Print a whole manual through a pager:

```console
$ pfm show helm | less
```

`pfm search`, `pfm commands` and `pfm problems` print the best 20 matches; add `--all` for the rest.

### Structured Output

Add `--json` to `search`, `commands`, `problems`, `tools`, `contents`, `show` or `list`. Each command comes with its manual, its section and, if it has one, its caution. This prints only the command text of the best match, using [jq](/docs/jq_yq/):

```console
$ pfm commands rollout restart --json | jq -r '.[0].command'
```

The exit status tells a script what happened:

| Status | Meaning |
| --- | --- |
| 0 | Something matched |
| 1 | Nothing matched |
| 2 | A mistake in the command, such as an unknown manual |

## Use It With a Coding Agent

A coding agent can guess at a flag or look it up. With `pfm` it looks up a checked command, offline, and reads one section instead of a whole manual. Put this in the project's instructions file, such as `AGENTS.md` or `CLAUDE.md`:

```text
For platform tools (Kubernetes, Helm, Terraform, AWS and others), look up commands
with `pfm` before relying on memory. It is offline and only prints text.
  pfm search <words> --json                  commands and sections that match
  pfm problems <words> --json                what goes wrong, and which section fixes it
  pfm contents <manual>                      section names
  pfm show <manual> --section "<name>"       read one section
Tell me about any "caution" before you run that command.
```

These subcommands only print. They never run a command from a manual, so they are safe to allow without asking each time. [The Coding Agent Teams manual](/docs/coding_agent_teams/) covers instructions files and permissions.

## Settings

Press uppercase `L` to choose a language. Use the arrow keys or `/` to filter by name or code, then press `enter` to save. Press `esc` to go back without saving. Run `pfm languages` to list the available codes. You can also type `:lang ja` or `:lang en` and press `enter` to save a choice. Use `pfm --lang ja` or `pfm --lang en` for just one session. Without a saved choice, `pfm` checks `LC_ALL`, `LC_MESSAGES` and `LANG` in order. It uses the first nonempty setting and falls back to English for other languages.

English, German, Spanish, French, Hindi, Japanese and Portuguese have translated menus, detailed help and prompts. Other languages include navigation, key actions and quick help. Embedded manuals and any untranslated messages remain in English. Common search phrases work as shortcuts. For example, `pfm --lang ja search ディスク容量不足` finds the same results as `pfm search disk full`. Commands and JSON stay the same.

Press `t` to go from light to dark to automatic, which follows your terminal. To choose for one run only:

```console
$ pfm --theme light
```

The language and color choices are saved in the same file.

| System | File |
| --- | --- |
| Mac | `~/Library/Application Support/pfm/config.json` |
| Linux | `~/.config/pfm/config.json`, or under `$XDG_CONFIG_HOME` |
| Windows | `%AppData%\pfm\config.json` |

## Failure Modes and Fixes

### `pfm` Is Not Found

The shell prints `command not found: pfm`. The file is not in a directory on your `PATH`, or the shell started before you moved it there. Show the directories your shell searches:

```console
$ echo "$PATH"
```

Move the file into one of them and open a new terminal, or run it by its path, such as `./pfm`.

### macOS Will Not Open It

A message says Apple could not verify the program. A web browser marks what it downloads, and macOS checks marked files. Download it again with `curl` as in [Mac](#mac), or allow it under System Settings, Privacy & Security.

### `cannot execute binary file` or `bad CPU type`

You have the file for another kind of processor. Show yours, then download the match:

```console
$ uname -m
```

`arm64` and `aarch64` need the ARM file; `x86_64` needs the Intel or `amd64` one.

### It Says to Make the Window Bigger

The screens need at least 40 columns and 11 rows. Make the window larger or the font smaller. The start screen shows the logo when there is room.

### `browsing needs a terminal`

You ran `pfm` in a script or a pipe, where there is no screen to draw on. Use `pfm search`, `pfm commands` or `pfm show` there.

### The Copied Command Does Not Paste

On Linux, copying needs `wl-copy`, `xclip` or `xsel`; install one of them. Without one, and over SSH, `pfm` asks the terminal to set the clipboard, and some terminals ignore the request or need it turned on in their settings. Inside tmux, allow it:

```console
$ tmux set -s set-clipboard on
```

### A Command Fails When You Run It

`pfm` reports the exit status, and the real message is the tool's own output above it. Check, in order: the tool is installed, every example value in the line was changed to yours, you are signed in to the right place, and any file the command reads, such as `values.yaml`, is in the directory where you started `pfm`.

### The Colors Are Wrong or Hard to Read

Automatic mode asks the terminal for its background, and a few terminals do not answer. Press `t` until it looks right; the choice is saved.

## Quick Reference

| Key | What it does |
| --- | --- |
| `s` | Search everything |
| `0` | Start screen |
| `1` `2` `3` | Manuals, commands, shelves |
| `4` | Problems and their fixes |
| `5` | Tools to install |
| `:` | Go to a manual by name |
| `/` | Filter a list, or find words in a manual |
| `tab` | Pick the next command in a manual |
| `c` | Copy the command |
| `r` | Run the command, or install the tool |
| `R` | Write and review one command |
| `F2` or `Ctrl+G` | Switch between the manual and a live shell on macOS and Linux |
| `t` | Light, dark or automatic colors |
| `L` | Switch and save the language |
| `?` | Every key |
| `esc` | Back |
| `q` | Back, or quit from the start screen |

| Type | To get |
| --- | --- |
| `pfm` | The start screen |
| `pfm kubernetes` | That manual |
| `pfm rotate certificates` | That search |
| `pfm search <words>` | Matches, printed |
| `pfm commands <words>` | Matching commands, printed |
| `pfm problems <words>` | Matching problems, printed |
| `pfm tools <words>` | Matching tools and how to install them |
| `pfm contents <manual>` | Its section names |
| `pfm show <manual> --section "<name>"` | One section |
| `pfm list` | Every manual |
| `--json` | Structured output |
| `--theme light` | Colors for this run, also `dark` and `auto` |
| `pfm languages` | List the language codes |
| `--lang ja` | Japanese for this session. Use any listed code |

## Sources

- [The `pfm` source and its README](https://github.com/joshkor1982/platformfieldmanual/tree/main/cli): every key, option and behavior in this manual.
- [Platform Field Manual releases](https://github.com/joshkor1982/platformfieldmanual/releases): the downloads and their checksums.
- [Go `os.UserConfigDir`](https://pkg.go.dev/os#UserConfigDir): where settings are kept on each system.
- [Apple, open an app from an unknown developer](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac): allowing a program that is not notarized.
- [xterm control sequences](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html): OSC 52, the request that sets the clipboard through the terminal.
- [tmux, the clipboard](https://github.com/tmux/tmux/wiki/Clipboard): `set-clipboard` and terminal support.

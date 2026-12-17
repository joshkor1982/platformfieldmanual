# pfm

The Platform Field Manual in your terminal: search every manual and command, read, copy, and run. It is one file, works offline, and uses the site's light and dark colors.

## Download

Every manual is inside the program, so there is nothing else to install and nothing to fetch later. It never uses the network itself and never opens a browser. Each edition's [release page](https://github.com/joshkor1982/platformfieldmanual/releases/latest) carries these files:

| Computer | File |
| --- | --- |
| Mac with Apple silicon | `pfm-macos-arm64.tar.gz` |
| Mac with Intel | `pfm-macos-intel.tar.gz` |
| Linux, x86-64 | `pfm-linux-amd64.tar.gz` |
| Linux, ARM | `pfm-linux-arm64.tar.gz` |
| Windows | `pfm-windows-amd64.zip` |

Download and unpack it in one step, here for a Mac with Apple silicon:

```console
$ curl -fsSL https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-macos-arm64.tar.gz | tar -xz
```

Run it:

```console
$ ./pfm
```

To type `pfm` from any directory, move it to one on your `PATH`:

```console
$ sudo mv pfm /usr/local/bin/
```

For a machine with no internet, download the file on another computer and carry it over. `pfm-checksums.txt` on the release page holds each file's SHA-256 checksum. To get newer manuals, download the newer edition.

On a Mac, download with `curl` as shown. The program is not notarized by Apple, so macOS blocks a copy downloaded in a web browser until you allow it under System Settings, Privacy & Security.

## Build It Yourself

You need Go 1.26 or later and Python 3. From this directory, build it and put it in `~/.local/bin`:

```console
$ make install
```

To build without installing, run `make build`. The program is then `bin/pfm`.

Before you send a change, run what the pipeline runs: formatting, tests, the race detector and a scan for known vulnerabilities.

```console
$ make check
```

## Use

Browse everything:

```console
$ pfm
```

Open one manual:

```console
$ pfm kubernetes
```

Print matches without opening the browser:

```console
$ pfm search rotate certificates
```

It opens on a start screen with seven choices and how it works. Press `s` and say what you need in plain words, such as `undo last commit`. Results appear as you type, and small typing slips are forgiven. Press `/` to filter, `:` to go somewhere by name, `c` to copy a command, `r` to run one, `t` to change the colors, and `?` for every key. Press `4` for every "When It Breaks" entry in the library, and `5` for handy tools, which `r` installs with the command that fits your computer. The lists work offline. Installing a tool needs a connection.

### Run a Command

Press `r` on a command. `pfm` asks for each blank, such as `<namespace>`, then shows the finished command for you to check. Edit it there if you need to: many commands use example names and addresses, such as `10.0.0.1`. Press `enter` to run it, or `esc` to leave. A command with a caution shows it and asks you to type `yes`. The output appears in your terminal, and `enter` brings you back to the manual.

Commands run in Bash when it is installed, because the manuals are written for it, and otherwise in your own shell. Each runs in its own shell, so `cd` and `export` do not last after it ends; copy those instead.

## Use It With an Agent or a Script

A coding agent can look things up with the same program, offline, and read one section instead of a whole manual. Add `--json` for structured output. Find commands for a task; each result names its manual and section, and carries its caution if it has one:

```console
$ pfm commands force delete pod --json
```

Read only that section:

```console
$ pfm show kubernetes --section "Pod Stuck Terminating"
```

To tell an agent about it, put this in its instructions file, such as `AGENTS.md` or `CLAUDE.md`:

```text
For platform tools (Kubernetes, Helm, Terraform, AWS and others), look up commands
with `pfm` before relying on memory. It is offline and only prints text.
  pfm search <words> --json                  commands and sections that match
  pfm contents <manual>                      section names
  pfm show <manual> --section "<name>"       read one section
Tell me about any "caution" before you run that command.
```

The exit status is 0 when something matched, 1 when nothing did, and 2 for a mistake in the command.

## How It Is Built

`scripts/build_cli_data.py` packs the manuals in `src/content/docs/docs` and the Command Bible into one compressed file, and Go embeds that file in the program. Every `make build` regenerates it, so git does not track it. After you edit a manual, build again.

| Directory | What it holds |
| --- | --- |
| `internal/library` | The manuals, the commands and the search |
| `internal/markdown` | Markdown to terminal text |
| `internal/theme` | The site's colors, copied from `src/styles/pro.css` |
| `internal/ui` | The screens and keys |
| `internal/config` | The saved theme |
| `docs/adr` | Why it works this way, and the design requirements a change must meet |

In `internal/ui`, `app.go` handles keys and the stack of screens, and `chrome.go` draws the header, frame and footer. Each kind of screen has its own file: `start.go`, `table.go`, `reader.go` and `runner.go`. The lists themselves are in `tables.go`. Read [the design requirements](docs/adr/0001-one-calm-offline-screen-for-finding-and-running-commands.md) before you change a screen.

The logo is five lines of text in `internal/theme/logo.go`. After you add a shelf to the website, give it an emoji in `internal/ui/emoji.go`.

Check a change:

```console
$ make test
```

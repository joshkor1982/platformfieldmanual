# pfm

[Platform Field Manual](https://platformfieldmanual.com/cli/) puts the library in
your terminal. One file lets you search, read, copy and run commands offline.
The interface follows your terminal’s light or dark theme.

[Read the CLI manual](https://platformfieldmanual.com/docs/pfm_cli/) ·
[PDF](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm_cli.pdf) ·
[EPUB](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm_cli.epub)

The language picker, split shell and custom command editor require `pfm` 1.12.0
or later. Run `pfm --version` to check your copy or [build it yourself](#build-it-yourself).

## Download

Choose your platform on the [download page](https://platformfieldmanual.com/cli/#download) or get the files and checksums from the [latest release](https://github.com/joshkor1982/platformfieldmanual/releases/latest). Browsing and searching work without a connection. Commands you run can use the network.

| Computer | File |
| --- | --- |
| Mac with Apple silicon | [`pfm-macos-arm64.tar.gz`](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-macos-arm64.tar.gz) |
| Mac with Intel | [`pfm-macos-intel.tar.gz`](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-macos-intel.tar.gz) |
| Linux, x86-64 | [`pfm-linux-amd64.tar.gz`](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-linux-amd64.tar.gz) |
| Linux, ARM | [`pfm-linux-arm64.tar.gz`](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-linux-arm64.tar.gz) |
| Windows | [`pfm-windows-amd64.zip`](https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-windows-amd64.zip) |

## Install

On a Mac with Apple silicon, download and unpack the archive in one step.

```sh
curl -fsSL https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-macos-arm64.tar.gz | tar -xz
```

On Linux x86-64, use the Linux archive.

```sh
curl -fsSL https://github.com/joshkor1982/platformfieldmanual/releases/latest/download/pfm-linux-amd64.tar.gz | tar -xz
```

On Windows, extract the ZIP file and run `pfm.exe` in Windows Terminal. On macOS and Linux, start the unpacked program with the following command.

```console
$ ./pfm
```

On macOS or Linux, move `pfm` to a directory on your `PATH` to run it from anywhere.

```console
$ sudo mv pfm /usr/local/bin/
```

For a machine with no internet, download the file on another computer and carry it over. `pfm-checksums.txt` on the release page holds each file's SHA-256 checksum. To get newer manuals, download the newer edition.

On a Mac, download with `curl` as shown. The program is not notarized by Apple, so macOS blocks a copy downloaded in a web browser until you allow it under System Settings, Privacy & Security.

## Build It Yourself

You need Go 1.26 or later, Python 3 and Make. Run this from the `cli` directory to install `pfm` in `~/.local/bin`.

```console
$ make install
```

To build without installing, run `make build`. The program is then `bin/pfm`.

Run `make check-local` for the tests, formatting, vet, module verification and race detector. It works offline with cached dependencies and a C compiler.

The tests enforce 85% total statement coverage. Run `make fuzz FUZZTIME=10s` to exercise the five fuzz targets beyond their saved inputs.

Before submitting a change, run the full CI check. Install the pinned linter once with `make install-lint`. The live Go vulnerability check needs a connection.

```console
$ make check
```

## Use

Run `pfm` to browse the library or `pfm kubernetes` to open a manual.
Use `pfm search rotate certificates` to print matches and exit.

| Action | Keys |
| --- | --- |
| Find | Press `s`, type `undo last commit` and press `Enter` to finish typing. |
| Read | Press `Enter` on a result to open its section. Use `/` to find words on the page. |
| Copy | Press `c` to copy the selected command. |
| Run | Press `r` to fill in the blanks and review the command and directory. |
| Fix | Press `4` to browse the “Failure Modes and Fixes” entries from every manual. |
| Install | Press `5` to find a tool and `r` to review its installer. Installation needs a connection. |

Press `:` to go somewhere by name, `t` to change the theme or `?` for keyboard help.
Press `Esc` while editing to restore the previous search.

### Grey Suggestions

While you type a command, `pfm` shows the rest of the closest command from the library in grey after the cursor. Type `helm up` in the search box, the `R` command box or after `:run`, and `grade --install <release> <repo>/<chart>` appears. Keep typing to ignore it.

| Key | What it does |
| --- | --- |
| `tab` | Take the whole suggestion. Also `right` or `end` at the end of the line |
| `ctrl+right` or `alt+f` | Take only its next word |
| `ctrl+n` | Open the suggested next command for review |

Suggestions come from the commands in this copy of the library. They prefer the manual you are reading, then commands you copied or ran in this session. Taking one only fills in text. If it has blanks, `pfm` asks for each value, shows any caution, and you still type `yes` before it runs.

After a command finishes, one grey line under the page names the command to run next, such as `helm status web -n prod` after `helm upgrade`. The values you typed for matching blanks, such as the release, are already filled in. Press `ctrl+n` to review it, or ignore the line. It goes away when you leave the page. After a success, the next command is usually the following one in the same topic of the manual. After a failure, a suggestion appears only when a rule has one. While you type, a value you give in place of a blank does not end the grey text: after `kubectl logs web-1` and a space, the rest of the command is offered. A table of rules in `internal/library/next_rules.go` overrides that for common cases, with one answer after success and another after a failure.

Type `:suggest off` to turn suggestions off and `:suggest on` to turn them back on. The choice is saved. With `NO_COLOR` set, grey text would look typed, so the suggestion appears at the bottom right instead of after the cursor.

The split shell (`F2`) shows no suggestions. What you type there goes straight to Bash, and `pfm` does not know which line ran or how it ended.

### Language

Run `pfm languages` to list the language codes. Press `L` inside pfm, filter with `/` or move with the arrow keys, then press `enter` to save. Press `esc` to cancel. You can also save a code directly with `:lang hi` or `:lang en`. Use `--lang` for one session. With no saved choice, pfm uses the first nonempty value of `LC_ALL`, `LC_MESSAGES` and `LANG`. Regional settings such as `pt_BR.UTF-8` select their base language. Unsupported settings use English.

English, German, Spanish, French, Hindi, Japanese and Portuguese include the full interface, detailed help and an online CLI guide. The other 58 languages include navigation, common actions, key safety prompts and a quick guide. Embedded manuals and untranslated warnings remain in English. Commands and JSON keep their source text.

Try `pfm --lang hi search डिस्क भर गई`, `pfm --lang pt search disco cheio`, or `pfm --lang ja commands デプロイを再起動`. These phrases match known English searches. Use English keywords when no shortcut matches.

### Work Beside the Manual

On macOS and Linux, press `F2` or `Ctrl+G` to open a shell below the manual. Type a command and press `enter` to run it immediately with your permissions. Press the same shortcut to switch back and search while the command runs. The shell keeps its directory, variables and output. Use `pgup` and `pgdn` to scroll, `Ctrl+C` to interrupt a command and `exit` to close the shell.

On any platform, press uppercase `R` or type `:run echo hello` for one command. Check the command and directory, press `enter`, then type `yes` and press `enter` to run. Use `esc` to cancel. Press `enter` after the command finishes to return to the same page.

The pane needs 40 columns and 15 rows. You can also open it with `:shell`. It uses Bash without personal startup files, or `sh` when Bash is unavailable. The text view keeps the last 500 lines in memory and filters terminal control sequences. Use a regular terminal for full-screen editors. Close the shell before quitting, or type `:q!` in the manual to quit both.

### Run a Command

Press `r` on a command. Fill each blank with a single value such as `web-1` or `repo/app:v2`. For a path with spaces or a shell expression, enter a simple value first, then replace it in the full command editor. Use shell quoting there.

Read the full command, directory and any caution. Enlarge the window if they cannot fit. Press `enter` to proceed or `esc` to cancel. Cautions and edits to the final command require you to type `yes` and press `enter` again. The command runs with your permissions in the displayed directory. Press `enter` after it finishes to return.

Commands run in Bash when it is installed, because the manuals are written for it, and otherwise in your own shell. Both `r` and `R` start a fresh shell in the original directory. Use the shell pane for changes that should persist between commands.

## Use It With an Agent or a Script

Scripts and coding agents can search offline and read one section at a time. Add `--json` for structured output. Each command result includes its manual, section and any caution.

```console
$ pfm commands force delete pod --json
```

Use the section name to read the relevant part of a manual.

```console
$ pfm show kubernetes --section "Pod Stuck Terminating"
```

You can add these instructions to an agent’s `AGENTS.md` or `CLAUDE.md` file.

```text
For platform tools (Kubernetes, Helm, Terraform, AWS and others), look up commands
with `pfm` before relying on memory. These offline commands only print results.
  pfm search <words> --json                  commands and sections that match
  pfm contents <manual>                      section names
  pfm show <manual> --section "<name>"       read one section
Tell me about any "caution" before you run that command.
```

Search, commands and problems return up to 20 results by default. Use `--all` for the full set of ranked matches.

The exit status is 0 when something matched, 1 when nothing did, and 2 for a mistake in the command.

## How It Is Built

`scripts/build_cli_data.py` packs the manuals in `src/content/docs/docs` and the Command Bible into one compressed file, and Go embeds that file in the program. Every `make build` regenerates it, so git does not track it. After you edit a manual, build again.

| Directory | What it holds |
| --- | --- |
| `internal/library` | The manuals, the commands and the search |
| `internal/markdown` | Markdown to terminal text |
| `internal/theme` | The site's colors, copied from `src/styles/pro.css` |
| `internal/ui` | The screens and keys |
| `internal/config` | Saved language, theme and suggestions setting |
| `internal/locale` | Languages, translated prompts, search phrases and warnings |
| `docs/adr` | Why it works this way, and the design requirements a change must meet |

In `internal/ui`, `app.go` handles keys and navigation. `chrome.go` draws the frame, header and footer. The start screen, lists, reader and command editor live in `start.go`, `table.go`, `reader.go` and `runner.go`.

The command editor uses `review.go` to check what fits on screen and `session.go` to run a single command. `suggest.go` draws the grey suggestions. `internal/library/complete.go` finds them, and `internal/library/next.go` with its rules in `next_rules.go` picks the next command. The interactive shell uses `pane.go` for the process and `transcript.go` for the text view. The text and JSON renderers live in `print.go`.

Read [the design requirements](docs/adr/0001-one-calm-offline-screen-for-finding-and-running-commands.md) before you change a screen.

The logo is five lines of text in `internal/theme/logo.go`. After you add a shelf to the website, give it an emoji in `internal/ui/emoji.go`.

Run `make test` from the `cli` directory after a change.

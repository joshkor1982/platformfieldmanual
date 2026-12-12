---
title: "Shell and Coreutils Field Manual"
description: "Bash and the GNU text tools: exit codes, pipes, quoting, find, grep, sed, awk, xargs, and the one-liners you type every day."
sidebar:
  label: "Shell and Coreutils"
  order: 101
---

Download the [Shell and Coreutils PDF](/field-manuals/shell_coreutils.pdf) for offline use, the [EPUB](/field-manuals/epub/shell_coreutils.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#shell-and-coreutils-field-manual).

## About This Manual

This manual covers the shell you work in every day and the small tools you chain together in it: exit codes, pipes and redirection, quoting, `find`, `grep`, `sed`, `awk`, `xargs`, the sorting and cutting tools, job control, and the header that makes a script fail safely. It is for an engineer who can open a terminal and wants to stop guessing at the syntax. Regular expression syntax itself lives in [the Regex manual](/docs/regex/); this manual shows how each tool uses a pattern and links there for the pattern language. Keeping a long job alive across a dropped connection lives in [the tmux manual](/docs/tmux/).

Commands were checked against the GNU manuals on 2026-12-09, and the behaviors described were run against GNU tools on Debian and against BSD tools on macOS. The reference releases are **bash 5.3** (released 2025-07-05), **GNU coreutils 9.12** (2026-09-14), **GNU grep 3.12** (2025-04-10), **GNU sed 4.10** (2026-04-21), **gawk 5.4.2** (2026-11-16), and **GNU findutils 4.11.0** (2026-07-11). Every flag shown also works on the older GNU releases in current long-term-support distributions, and on bash 4.0 and later unless a section says otherwise. Placeholders sit in angle brackets: `<file>` is a path, `<pattern>` is a regular expression, `<cmd>` is any command.

## What It Is

A **shell** is the program that reads the commands you type, expands them, and runs them. bash is the reference shell on Linux servers and in most scripts. It is not the only one: macOS uses zsh as its login shell and ships an old bash 3.2, and `/bin/sh` on Debian and Ubuntu is dash, a smaller shell that runs POSIX scripts but rejects bash features. The examples here assume bash.

The tools you run from the shell follow one model. Each process gets three streams: **standard input** (stdin, what it reads), **standard output** (stdout, its results), and **standard error** (stderr, its diagnostics). Most text tools read lines from stdin, transform them, and write lines to stdout. A **pipe** (`|`) connects one tool's stdout to the next tool's stdin, so small tools combine into one job:

```console
$ cut -d: -f7 /etc/passwd | sort | uniq -c | sort -rn
```

That pipeline pulls the login-shell field from every account, sorts the shells, counts each one, and lists the most common first. Every section that follows teaches one piece of a line like that.

The tools come in two families with the same names. **GNU coreutils**, grep, sed, gawk, and findutils are what every mainstream Linux distribution ships. macOS and the BSDs ship their own versions, whose flags differ in small, sharp ways. This manual describes GNU behavior and notes the BSD difference only where it bites. On macOS, Homebrew's `coreutils`, `gnu-sed`, `grep`, `gawk`, and `findutils` packages install the GNU versions with a `g` prefix (`gsed`, `gfind`).

## Exit Codes

Every command returns an **exit status** when it finishes, and scripts make every decision from it. Zero means success; anything else means failure. The shell keeps the last status in `$?`.

Print the exit status of the last command:

```console
$ echo $?
```

| Status | Meaning |
| --- | --- |
| `0` | Success |
| `1` to `125` | Command-specific failure |
| `126` | Found but not executable (permissions, wrong architecture) |
| `127` | Command not found |
| `128+n` | Killed by signal `n` (`137` is `SIGKILL`, `130` is `SIGINT` from `Ctrl-C`) |

Run a command only if the previous one succeeded:

```console
$ mkdir -p /srv/app && cd /srv/app
```

Run a command only if the previous one failed:

```console
$ ping -c 1 192.0.2.10 || echo "host down"
```

`&&` and `||` are evaluated left to right, so `cmd1 && cmd2 || cmd3` runs `cmd3` when either `cmd1` or `cmd2` fails. Group with braces when you mean something else:

```console
$ { cmd1 && cmd2; } || cmd3
```

Invert a status, turning `0` into `1` and any failure into `0`:

```console
$ ! grep -q ERROR app.log
```

## Pipes and Redirection

Exit codes tell you whether a command worked; redirection decides where its output goes. Every stage of a pipe runs at the same time, each reading from the stage before it.

Filter the account list down to accounts whose shell is bash:

```console
$ grep 'bash$' /etc/passwd | cut -d: -f1
```

Write stdout to a file, truncating the file first:

```console
$ ls -la > listing.txt
```

Append stdout to a file instead:

```console
$ echo "deploy at $(date -Iseconds)" >> deploy.log
```

Write stderr to a file and leave stdout on the terminal:

```console
$ ./build.sh 2> build-errors.log
```

Send stdout to a file and stderr to the same place:

```console
$ ./build.sh > build.log 2>&1
```

Order matters. Redirections apply left to right, and `2>&1` copies wherever stdout points at that moment. Written as `2>&1 > build.log`, stderr still goes to the terminal.

Send both streams to one file with the bash shorthand (`&>>` appends):

```console
$ ./build.sh &> build.log
```

`&>` is a bash feature; in a `#!/bin/sh` script, use `> file 2>&1`.

Discard output entirely:

```console
$ noisy-command > /dev/null 2>&1
```

Feed a file to a command's stdin:

```console
$ sort < names.txt
```

Watch a command's output while also saving it:

```console
$ ./build.sh 2>&1 | tee build.log
```

`tee` copies stdin to the named file and to stdout, so the pipe keeps working downstream. `tee -a` appends.

Check the exit status of every stage, not only the last, by reading `PIPESTATUS` immediately after the pipeline:

```console
$ cmd1 | cmd2 | cmd3; echo "${PIPESTATUS[@]}"
```

Without `pipefail` (see [Safe Scripting Headers](#safe-scripting-headers)), `$?` after a pipeline is only the last command's status. A `grep` that found nothing, feeding a `wc -l` that succeeded, looks like success. In zsh the array is lowercase, `pipestatus`, and its indexes start at 1.

## Quoting Rules

Before it runs a command, the shell expands the line: variables, command substitutions, globs (filename patterns such as `*.log`), and word splitting on whitespace. Quoting controls how much of that happens, and most shell bugs are quoting bugs.

**No quotes.** The shell splits the result on whitespace and expands glob characters (`*`, `?`, `[...]`) against filenames. A variable holding `my file.txt` becomes two arguments, and an empty variable disappears entirely.

**Double quotes.** Variables (`$var`) and command substitutions (`$(cmd)`) still expand, but the result stays one word, and glob characters stay literal. This is the default to reach for:

```console
$ echo "Deploying $app_name to $(hostname)"
```

**Single quotes.** Nothing expands. The shell passes exactly what is between the quotes, `$` and backslashes included. Use them for literal strings and for every regular expression:

```console
$ grep -E 'ERROR|WARN' app.log
```

**Backslash.** Removes the special meaning of the next character. `\$` is a literal dollar sign, and `\ ` is a literal space inside an unquoted word.

**`$'...'`.** ANSI-C quoting: the shell interprets escapes such as `\n` and `\t` inside the string, which plain single quotes do not:

```console
$ printf '%s' $'line one\nline two\n'
```

A **heredoc** feeds a block of text to a command's stdin. `<<EOF` expands variables inside the block; `<<'EOF'` (quoted delimiter) passes the block through exactly as written, which is what you want when generating a script:

```console
$ cat <<'EOF' > script-template.sh
#!/usr/bin/env bash
echo "Home is $HOME on the machine that runs this"
EOF
```

When a variable might be empty or contain spaces, quote it: `"$var"`, not `$var`. Inside bash's `[[ ]]` test, variables are not word-split, but quoting there costs nothing and keeps the habit.

## Look at Files With `head`, `tail`, and `wc`

Before you filter a file, look at it. These coreutils show its start, its end, and its size.

Print the first 20 lines:

```console
$ head -n 20 app.log
```

Print the last 50 lines:

```console
$ tail -n 50 app.log
```

Follow a log as it grows, and keep following when log rotation replaces the file:

```console
$ tail -F app.log
```

Plain `tail -f` follows the open file, so after rotation it watches the renamed old file and shows nothing new. `-F` reopens the name.

Count lines:

```console
$ wc -l app.log
```

## `find`

When you know roughly what a file is but not where it is, `find` walks a directory tree and tests every entry. Tests are evaluated left to right and joined with an implicit AND.

Find files by name under the current directory. Quote the pattern so the shell does not expand it first:

```console
$ find . -name '*.log'
```

Match the name case-insensitively:

```console
$ find . -iname '*.log'
```

Restrict to regular files, excluding directories and symlinks:

```console
$ find . -type f -name '*.conf'
```

Limit how deep the search goes:

```console
$ find . -maxdepth 2 -type d
```

Find files last modified more than seven days ago:

```console
$ find /var/log -type f -mtime +7
```

`find` drops the fractional part of a file's age in days before it compares. `-mtime +7` therefore matches files at least 8 full days old, `-mtime -7` matches files less than 7 days old, and `-mtime 7` matches files between 7 and 8 days old. For a cutoff in minutes, use `-mmin`.

Find files larger than 100 MiB:

```console
$ find . -type f -size +100M
```

Sizes round up to the unit, so `-size -1M` matches only empty files. Use `-size -1024k` when you mean "under one mebibyte".

Find files by permission, here anything writable by other users:

```console
$ find /srv -type f -perm -o+w
```

Run a command once per match:

```console
$ find . -name '*.sh' -exec chmod +x {} \;
```

Run the command with as many matches per invocation as fit, which is far faster on large trees:

```console
$ find . -name '*.sh' -exec chmod +x {} +
```

Combine tests with `-o` (or) and `!` (not), grouping with escaped parentheses:

```console
$ find . \( -name '*.tmp' -o -name '*.bak' \) -print
```

Skip a directory entirely, rather than only filtering its files from the output:

```console
$ find . -path ./node_modules -prune -o -name '*.js' -print
```

:::caution
`-delete` removes every match with no undo, and its position matters: `find` evaluates the expression left to right, so `find . -delete -name '*.tmp'` deletes everything under the current directory. Run the command with `-print` first, read the list, then replace `-print` with `-delete` at the end.
:::

Delete the files you listed:

```console
$ find /tmp/build -type f -name '*.tmp' -delete
```

## `grep`

`find` locates files; `grep` searches inside them. It prints every input line that matches a pattern. By default the pattern is a POSIX basic regular expression; `-E` switches to extended syntax, and [the Regex manual](/docs/regex/) explains both.

Search recursively through a directory tree:

```console
$ grep -r 'deprecated' ./src
```

Print only the names of files that match:

```console
$ grep -rl 'deprecated' ./src
```

Count matching lines per file (a line with three matches counts once):

```console
$ grep -rc 'ERROR' ./logs
```

Print lines that do not match, here stripping comment lines:

```console
$ grep -v '^#' app.conf
```

Match whole words only, so `cat` does not match `concatenate`:

```console
$ grep -w 'cat' animals.txt
```

Ignore case:

```console
$ grep -i 'error' app.log
```

Use extended regular expressions, so `+`, `?`, `|`, and `()` work without backslashes:

```console
$ grep -E '^(ERROR|FATAL): ' app.log
```

Print only the matched text, here anything shaped like an IPv4 address:

```console
$ grep -oE '([0-9]{1,3}\.){3}[0-9]{1,3}' access.log
```

Use Perl-compatible syntax for lookarounds. `-P` is a GNU extension and needs a grep built with PCRE2; BSD grep has no `-P`:

```console
$ grep -oP '(?<=user=)\w+' access.log
```

Show line numbers:

```console
$ grep -n 'panic' app.log
```

Show three lines of context around each match (`-B` for before only, `-A` for after only):

```console
$ grep -C 3 'panic' app.log
```

Search only files whose names match a glob, inside a recursive search:

```console
$ grep -r --include='*.log' 'ERROR' /var/log
```

Skip a directory in a recursive search:

```console
$ grep -r --exclude-dir=.git 'deprecated' .
```

Treat the pattern as a fixed string, so dots and brackets match themselves:

```console
$ grep -F '192.0.2.10' access.log
```

`grep -q` prints nothing and only sets the exit status: `0` for a match, `1` for no match, `2` for an error such as a missing file. Scripts test it directly in `if`.

## `sed`

`sed` is a stream editor: it reads input line by line, applies editing commands, and writes the result. Its everyday use is substitution in files and pipelines.

Substitute the first match on each line:

```console
$ sed 's/foo/bar/' input.txt
```

Substitute every match on each line:

```console
$ sed 's/foo/bar/g' input.txt
```

Edit a file in place and keep a backup with a suffix. GNU and BSD `sed` both accept this form:

```console
$ sed -i.bak 's/foo/bar/g' config.ini
```

Edit in place with no backup on GNU `sed`. BSD `sed` needs `-i ''`, with the empty suffix as a separate argument, and GNU `sed` misreads that form:

```console
$ sed -i 's/foo/bar/g' config.ini
```

Delete lines that match a pattern:

```console
$ sed '/^#/d' config.ini
```

Print only matching lines, suppressing the default output:

```console
$ sed -n '/ERROR/p' app.log
```

Print a range of lines by number:

```console
$ sed -n '10,20p' app.log
```

Print everything between two patterns, inclusive:

```console
$ sed -n '/START/,/END/p' input.txt
```

Reorder parts of a match with capture groups, here turning `42-abc` into `abc-42`:

```console
$ sed -E 's/^([0-9]+)-([a-z]+)$/\2-\1/' input.txt
```

Reuse the whole match with `&`, here wrapping it in brackets:

```console
$ sed 's/error/[&]/' app.log
```

Apply several edits in one pass:

```console
$ sed -e 's/foo/bar/g' -e '/^$/d' input.txt
```

When the pattern or replacement contains slashes, pick another delimiter instead of escaping them:

```console
$ sed 's|/usr/local|/opt|g' paths.txt
```

## `awk`

`sed` edits lines; `awk` understands columns. It splits each line into fields (`$1`, `$2`, through `$NF`, the last) and runs an action on every line, optionally guarded by a pattern. The examples work in gawk, mawk, and BSD awk.

Print specific fields, split on runs of whitespace by default:

```console
$ awk '{print $1, $3}' data.txt
```

Set a different field separator:

```console
$ awk -F: '{print $1}' /etc/passwd
```

Print fields only from lines that match a pattern:

```console
$ awk '/ERROR/ {print $1, $NF}' app.log
```

Print lines where a field passes a comparison:

```console
$ awk -F, '$3 > 100 {print $1}' data.csv
```

Sum a column:

```console
$ awk -F, '{sum += $2} END {print sum}' data.csv
```

Count occurrences of each value in the first field:

```console
$ awk '{count[$1]++} END {for (k in count) print count[k], k}' access.log
```

The `for (k in count)` order is unspecified; pipe the output to `sort -rn` for a ranking.

Print the number of fields before each line, which exposes malformed rows:

```console
$ awk -F, '{print NF, $0}' data.csv
```

Set the output separator when you reassemble fields:

```console
$ awk -F, 'BEGIN {OFS="\t"} {print $1, $2}' data.csv
```

Run a longer program from a file:

```console
$ awk -f report.awk data.csv
```

`-F,` splits on every comma, including commas inside quoted CSV fields. For real CSV, use gawk 5.3 or later with `--csv`, or a CSV-aware tool.

## `xargs`

Many commands take file names as arguments, not on stdin. `xargs` bridges the gap: it reads items from stdin and turns them into arguments, batching as many per invocation as fit.

Pass a list of files to a command, safely. `-print0` and `-0` separate names with a null byte, so names with spaces or newlines survive:

```console
$ find . -name '*.log' -print0 | xargs -0 rm
```

Without `-0`, `xargs` splits on whitespace and treats quotes specially, so `find . -name '*.log' | xargs rm` breaks on the first file name with a space in it.

Search the files a `find` selected:

```console
$ find . -name '*.log' -print0 | xargs -0 grep -l 'FATAL'
```

Run one invocation per item instead of batching:

```console
$ find . -name '*.yaml' -print0 | xargs -0 -n 1 yamllint
```

Place each item at a specific spot in the command. `-I{}` also means one invocation per input line:

```console
$ xargs -I{} ssh {} uptime < hosts.txt
```

Run up to four invocations in parallel:

```console
$ xargs -P 4 -I{} ssh {} 'systemctl is-active app' < hosts.txt
```

Skip running the command when the input is empty. GNU `xargs` otherwise runs it once with no arguments; BSD `xargs` already skips it and accepts `-r` for compatibility:

```console
$ find . -name '*.tmp' -print0 | xargs -0 -r rm
```

Print each command to stderr before running it, to see exactly what happens:

```console
$ xargs -t -I{} ssh {} uptime < hosts.txt
```

## Sort and Slice Text With `sort`, `uniq`, `cut`, and `tr`

These four do one job each and appear in most pipelines: put lines in order, collapse duplicates, pull out columns, and change characters.

Sort lines alphabetically:

```console
$ sort names.txt
```

Sort numerically; plain `sort` puts `10` before `9`:

```console
$ sort -n sizes.txt
```

Sort by the third colon-separated field, numerically. `-k3,3` limits the key to field 3; `-k3` alone means "from field 3 to the end of the line":

```console
$ sort -t: -k3,3n /etc/passwd
```

Sort in reverse:

```console
$ sort -r names.txt
```

Sort and drop duplicate lines in one pass:

```console
$ sort -u names.txt
```

Sort human-readable sizes such as `2K` and `1.5G` in the right order:

```console
$ du -sh * | sort -h
```

`sort` orders text by the current locale's rules, so the same file can sort differently on two machines. Set `LC_ALL=C` for plain byte order, which is also faster:

```console
$ LC_ALL=C sort names.txt
```

`uniq` collapses only duplicates on adjacent lines, so sort first. Count how many times each line occurs:

```console
$ sort names.txt | uniq -c
```

Rank the most frequent lines, the one-liner behind most log questions:

```console
$ sort access.txt | uniq -c | sort -rn | head
```

Show only lines that appear more than once:

```console
$ sort names.txt | uniq -d
```

Show only lines that appear exactly once:

```console
$ sort names.txt | uniq -u
```

`cut` extracts fields by a single-character delimiter, or character ranges. It treats every delimiter as a field boundary, so it mishandles columns padded with several spaces; use `awk` once fields are irregular.

Extract fields by delimiter:

```console
$ cut -d: -f1,3 /etc/passwd
```

Extract a character range:

```console
$ cut -c 1-10 file.txt
```

`tr` translates or deletes characters. It reads only stdin and works on characters, not fields or lines.

Translate lowercase to uppercase:

```console
$ echo 'Hello World' | tr '[:lower:]' '[:upper:]'
```

Delete carriage returns, converting a Windows text file to Unix line endings:

```console
$ tr -d '\r' < windows-file.txt > unix-file.txt
```

Squeeze runs of a character down to one:

```console
$ echo 'too    many     spaces' | tr -s ' '
```

Delete everything except a set, by complementing it:

```console
$ echo 'abc123def456' | tr -cd '0-9'
```

## Process Substitution

Some tools insist on file names, such as `diff` comparing two files. **Process substitution** lets a command's output stand in for a file name, so you can feed live output to those tools without temporary files.

Compare the sorted contents of two files:

```console
$ diff <(sort file1.txt) <(sort file2.txt)
```

Compare two remote documents:

```console
$ diff <(curl -s https://example.org/a.txt) <(curl -s https://example.org/b.txt)
```

Write to a process instead of a file, here saving a compressed copy of the output:

```console
$ ./build.sh | tee >(gzip > build.log.gz) > /dev/null
```

Process substitution works in bash, zsh, and ksh. It is not part of POSIX, and dash, the `/bin/sh` on Debian and Ubuntu, rejects it with `Syntax error: "(" unexpected`. A script that uses it needs `#!/usr/bin/env bash`.

## Job Control

Long commands tie up the terminal. Job control lets you push them to the background, bring them back, and stop them. A **job** is a command or pipeline the current shell is tracking.

Start a job in the background:

```console
$ ./long-task.sh &
```

List the jobs in the current shell:

```console
$ jobs
```

Bring the most recent background job to the foreground:

```console
$ fg
```

To move a running foreground job to the background, press `Ctrl-Z` to suspend it, then resume it in the background:

```console
$ bg
```

Bring a specific job to the foreground by its job number:

```console
$ fg %2
```

Send a signal to a job by number instead of PID:

```console
$ kill %1
```

Start a job that ignores the hangup signal and keeps its output in a file:

```console
$ nohup ./long-task.sh > task.log 2>&1 &
```

Remove a job from the shell's job table without stopping it, so the shell does not pass a hangup on to it:

```console
$ disown %1
```

Wait for a background job to finish; `$?` then holds its exit status:

```console
$ wait %1
```

For anything you will want to watch again, a tmux session is the better tool; see [the tmux manual](/docs/tmux/).

## Safe Scripting Headers

Everything above applies to scripts, where mistakes run unattended. Every script that is not a one-off starts with the same lines:

```bash
#!/usr/bin/env bash
set -euo pipefail
```

`set -e` exits as soon as a command fails, instead of continuing with bad state. It does not fire for a command tested by `if` or `while`, for any command in a `&&` or `||` list except the last, or for a command inverted with `!`. It is not a substitute for checking the commands that matter.

`set -u` treats an unset variable as an error instead of expanding it to an empty string, which catches typos in variable names. It does not catch a variable that is set but empty.

`set -o pipefail` makes a pipeline's status the status of the last (rightmost) command that failed, or zero if all succeeded, instead of only the final command's status.

Some teams add `IFS=$'\n\t'`, which stops word splitting on spaces. It hides unquoted-variable bugs rather than fixing them and changes how `read` and `"$*"` behave, so quoting is still the real fix.

Clean up temporary files on every exit, success or failure, with a trap:

```bash
tmpfile=$(mktemp)
cleanup() {
  rm -f "$tmpfile"
}
trap cleanup EXIT
```

Refuse to run without a required argument:

```bash
[[ -n "${1:-}" ]] || { echo "usage: $0 <host>" >&2; exit 1; }
```

Lint every script before it ships. ShellCheck catches the quoting and word-splitting mistakes this manual warns about:

```console
$ shellcheck deploy.sh
```

## When It Breaks

### An Empty Variable Made a Command Hit the Wrong Path

Symptom: `rm -rf $dir/` deleted the wrong thing, because `$dir` was unset or empty and the command became `rm -rf /`.

Make an unset variable a hard error:

```bash
set -u
```

`set -u` does not catch a variable that is set to an empty string. For destructive commands, quote the expansion and require a value with `:?`, which stops the script with your message when the variable is unset or empty:

```bash
rm -rf "${dir:?dir must be set}/"
```

### A Pipeline Reports Success When an Early Stage Failed

Symptom: a script's `$?` is `0` even though a stage of a pipeline failed, for example a `grep` that matched nothing feeding a `wc -l` that succeeded.

Turn on `pipefail` so any failing stage fails the pipeline:

```bash
set -o pipefail
```

Find which stage failed:

```console
$ cmd1 | cmd2 | cmd3; echo "${PIPESTATUS[@]}"
```

`grep` exits `1` when it finds nothing, so under `pipefail` a filter that legitimately matches zero lines also fails the pipeline. Wrap it as `{ grep 'x' || true; }` where zero matches is acceptable.

### A Glob Passes a Literal `*` to the Command

Symptom: `cp *.log /backup/` fails with `cannot stat '*.log': No such file or directory`, because nothing in the directory matched and the command received the pattern itself.

bash passes an unmatched glob through unchanged by default. Make an unmatched glob an error instead:

```console
$ shopt -s failglob
```

Or make an unmatched glob expand to nothing:

```console
$ shopt -s nullglob
```

`nullglob` has its own trap: with no match, `ls *.log` becomes `ls` and lists the whole directory. Prefer `failglob` interactively and test for matches explicitly in scripts.

### `sed -i` Works on Linux but Fails on macOS

Symptom: `sed -i 's/foo/bar/' file.txt` works on Linux, and on macOS fails with an error such as `invalid command code f` or `command c expects \ followed by text`. The reverse case, `sed -i '' ...` on Linux, fails with `can't read s/foo/bar/: No such file or directory`.

BSD `sed` requires an argument after `-i`, so it takes your script as the backup suffix and your file name as the script; the error quotes the file name's first letter as a command. GNU `sed` reads `-i ''` as no suffix followed by an empty script. Supply a suffix, which both accept:

```console
$ sed -i.bak 's/foo/bar/' file.txt
```

Or install GNU sed on macOS and call it by name:

```console
$ gsed -i 's/foo/bar/' file.txt
```

[The Regex manual](/docs/regex/) covers the pattern differences between the two `sed` implementations.

### A Loop Over Hosts Stops After the First One

Symptom: `while read -r host; do ssh "$host" uptime; done < hosts.txt` runs on the first host and then exits without an error.

`ssh` reads stdin to forward it to the remote command, and inside the loop stdin is `hosts.txt`. The first `ssh` swallows the rest of the list, so `read` finds nothing left. Any command that reads stdin (`ssh`, `ffmpeg`, a tool that prompts) does the same. Tell `ssh` not to read stdin:

```console
$ while read -r host; do ssh -n "$host" uptime; done < hosts.txt
```

For any other command, redirect its stdin from `/dev/null` inside the loop.

### A Script Fails With `$'\r': command not found`

Symptom: a script that looks correct fails with `$'\r': command not found`, or `bad interpreter: /bin/bash^M`.

The file has Windows line endings (carriage return plus line feed), usually from an editor or a copy through a Windows machine. bash treats the carriage return as part of each command. Strip them:

```console
$ tr -d '\r' < deploy.sh > deploy-unix.sh
```

Set your editor and Git (`core.autocrlf`, or a `.gitattributes` entry such as `*.sh text eol=lf`) to keep shell scripts in Unix line endings.

### `find -exec` Is Slow on a Large Tree

Symptom: `find ... -exec cmd {} \;` over a large tree takes minutes.

`\;` starts the command once per match. `+` passes as many matches per invocation as the system's argument limit allows:

```console
$ find . -name '*.log' -exec gzip {} +
```

### A Background Job Dies When the Connection Drops

Symptom: a job started with `&` stops when the SSH session closes or the network drops.

When the terminal hangs up, the shell receives `SIGHUP` and passes it to its jobs, which then exit. Start the job immune to the hangup:

```console
$ nohup ./long-task.sh > task.log 2>&1 &
```

Or run it inside tmux, where it keeps running no matter which terminal is attached; see [the tmux manual](/docs/tmux/). For a job that must survive reboots too, run it as a systemd service, described in [the Linux and systemd manual](/docs/linux_systemd/).

## Quick Reference

| Task | Command |
| --- | --- |
| Last exit status | `echo $?` |
| Every stage's status | `echo "${PIPESTATUS[@]}"` |
| Stdout and stderr to one file | `cmd > out.log 2>&1` or `cmd &> out.log` |
| See output and save it | `cmd 2>&1 \| tee out.log` |
| Follow a rotating log | `tail -F app.log` |
| Compare two command outputs | `diff <(cmd1) <(cmd2)` |
| Files older than 7 full days | `find . -type f -mtime +7` |
| Find and run in batches | `find . -name '*.sh' -exec chmod +x {} +` |
| Null-safe file list to a command | `find . -name '*.log' -print0 \| xargs -0 <cmd>` |
| Recursive search, file names only | `grep -rl '<pattern>' .` |
| Fixed-string search | `grep -F '<text>' <file>` |
| In-place edit, GNU and BSD | `sed -i.bak 's/a/b/g' <file>` |
| Print columns | `awk '{print $1, $3}' <file>` |
| Sum a column | `awk -F, '{s += $2} END {print s}' <file>` |
| Top values | `sort <file> \| uniq -c \| sort -rn \| head` |
| Sort by one numeric field | `sort -t: -k3,3n <file>` |
| Byte-order sort | `LC_ALL=C sort <file>` |
| Parallel runs | `xargs -P 4 -I{} <cmd> {} < list.txt` |
| Strip carriage returns | `tr -d '\r' < in > out` |
| Script header | `set -euo pipefail` |
| Suspend, background, foreground | `Ctrl-Z`, `bg`, `fg` |
| Survive a hangup | `nohup <cmd> > out.log 2>&1 &` or `disown` |

## Sources

- [GNU Bash Reference Manual](https://www.gnu.org/software/bash/manual/bash.html): redirection, quoting, `pipefail`, `set -e` exceptions, `PIPESTATUS`, job control, and `SIGHUP` handling.
- [Bash 5.3 release announcement](https://lists.gnu.org/archive/html/bug-bash/2025-07/msg00005.html): bash 5.3 release date.
- [GNU Coreutils Manual](https://www.gnu.org/software/coreutils/manual/coreutils.html): `sort` keys and locale, `uniq`, `cut`, `tr`, `tail -F`, `head`, `wc`; [release tarballs](https://ftp.gnu.org/gnu/coreutils/) for version 9.12.
- [GNU grep Manual](https://www.gnu.org/software/grep/manual/grep.html): options, exit status, `-P`; [release tarballs](https://ftp.gnu.org/gnu/grep/) for version 3.12.
- [GNU sed Manual](https://www.gnu.org/software/sed/manual/sed.html): `-i`, addresses, and the `s` command; [release tarballs](https://ftp.gnu.org/gnu/sed/) for version 4.10.
- [GNU Awk User's Guide](https://www.gnu.org/software/gawk/manual/gawk.html): fields, patterns, arrays, and `--csv`; [release tarballs](https://ftp.gnu.org/gnu/gawk/) for version 5.4.2.
- [GNU Findutils Manual](https://www.gnu.org/software/findutils/manual/html_mono/find.html): `find` tests, `-mtime` rounding, `-delete`, and `xargs`; [release tarballs](https://ftp.gnu.org/gnu/findutils/) for version 4.11.0.
- [OpenSSH ssh(1)](https://man.openbsd.org/ssh.1): the `-n` option.
- [ShellCheck](https://www.shellcheck.net/): static analysis for shell scripts.

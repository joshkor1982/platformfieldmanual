---
title: "Shell and Coreutils Field Manual"
description: "Bash as the reference shell: pipes, exit codes, find, grep, sed, awk, xargs, and the one-liners you actually type."
sidebar:
  label: "Shell and Coreutils"
  order: 50
---

## About This Manual

This manual covers the shell you work in every day: bash as the reference shell, plus the GNU tools that sit behind most of the commands you chain together (`find`, `grep`, `sed`, `awk`, `sort`, `cut`, `tr`, `xargs`). It was written against **bash 5.3** (current stable, released 2025-07-30), **GNU coreutils 9.12**, and **GNU grep 3.12**. `sed`, `awk` (gawk), and `findutils` are assumed at their current GNU releases; every flag shown here has been stable for over a decade and works on any bash 4.x or later system.

Every command was checked against the GNU manuals and the bash reference manual on 2026-12-09.

Two families of tools answer to the same names on different systems. macOS ships BSD `sed`, `awk`, `find`, and a BSD-flavored `grep` by default, and their flags differ from GNU's in small, sharp ways (`sed -i` wants an argument on BSD, nothing on GNU). This manual is written for GNU tools, which is what you get on every mainstream Linux distribution and what `brew install coreutils`, `gnu-sed`, and `findutils` give you on macOS (prefixed with `g`, unless you put them first in `PATH`). Where a flag is GNU-only, it says so.

Placeholders sit in angle brackets. `<file>` is a path, `<pattern>` is a regular expression, `<cmd>` is any command.

## Exit Codes

Every command returns an exit status when it finishes. Zero means success; anything else means failure. The shell keeps the last one in `$?`.

Check the exit status of the last command:

```console
$ echo $?
```

| Range | Meaning |
| --- | --- |
| `0` | Success |
| `1`-`125` | Command-specific failure |
| `126` | Found but not executable (permissions, wrong architecture) |
| `127` | Command not found |
| `128+n` | Killed by signal `n` (`137` = killed by `SIGKILL`, `130` = `SIGINT`) |

Run a command only if the previous one succeeded:

```console
$ mkdir -p /srv/app && cd /srv/app
```

Run a command only if the previous one failed:

```console
$ ping -c1 10.0.0.1 || echo "host down"
```

`&&` and `||` short-circuit left to right; `cmd1 && cmd2 || cmd3` runs `cmd3` whenever `cmd1` fails, not only when `cmd2` fails. Group with braces when that matters:

```console
$ { cmd1 && cmd2; } || cmd3
```

Negate a status, which turns `0` into `1` and anything nonzero into `0`:

```console
$ ! grep -q ERROR app.log
```

## Pipes and Redirection

A pipe connects one command's stdout to the next command's stdin. Each stage runs concurrently, not in sequence.

Filter a process list down to one column:

```console
$ ps aux | grep nginx | awk '{print $2}'
```

Send stdout to a file, truncating it first:

```console
$ ls -la > listing.txt
```

Append stdout to a file instead of truncating it:

```console
$ echo "deploy at $(date -Iseconds)" >> deploy.log
```

Send stderr to a file, leaving stdout on the terminal:

```console
$ ./build.sh 2> build-errors.log
```

Merge stderr into stdout, then redirect the combined stream:

```console
$ ./build.sh > build.log 2>&1
```

Order matters: `2>&1` must come after the stdout redirect, or stderr still points at the old stdout (the terminal) at the moment it is duplicated.

Send both streams to the same file in one step (bash 4+, GNU):

```console
$ ./build.sh &> build.log
```

Discard output entirely:

```console
$ noisy-command > /dev/null 2>&1
```

Feed a file to a command's stdin:

```console
$ sort < names.txt
```

Watch a pipeline's output while also saving it to a file:

```console
$ ./build.sh 2>&1 | tee build.log
```

`tee` writes stdin to the named file and also passes it through to stdout, so the pipe keeps working downstream.

Check every exit code in a pipeline, not just the last one, by reading `PIPESTATUS` right after it runs:

```console
$ cmd1 | cmd2 | cmd3; echo "${PIPESTATUS[@]}"
```

Without `pipefail` (covered below), `$?` after a pipeline is only the last command's status; a `grep` that found nothing upstream of a `cat` that succeeded looks like total success.

## Quoting Rules

The shell expands things before it runs a command: variables, command substitutions, globs, and word splitting on whitespace. Quoting controls how much of that happens.

No quotes: the shell splits the result on whitespace and expands any glob characters (`*`, `?`, `[...]`) against matching filenames. This is almost never what you want for a variable that might contain spaces or be empty.

Double quotes: variables (`$var`) and command substitutions (`$(cmd)`) still expand, but the result is kept as one word, and globs inside the quotes are left as literal characters. This is the default you should reach for.

```console
$ echo "Deploying $app_name to $(hostname)"
```

Single quotes: nothing expands. What is between the quotes is exactly what the shell sees, including `$` and backticks. Use this for literal strings, regular expressions, and anything with characters you do not want the shell touching.

```console
$ grep 'ERROR\|WARN' app.log
```

Backslash: escapes the single character that follows it, stripping any special meaning it has. `\$` is a literal dollar sign; `\ ` is a literal space inside an unquoted word.

`$'...'`: ANSI-C quoting. The shell interprets backslash escapes like `\n` and `\t` inside the string, which plain single quotes do not do.

```console
$ printf '%s' $'line one\nline two\n'
```

Heredocs take the same rule: `<<EOF` expands variables inside the block, `<<'EOF'` (quoted delimiter) does not.

```console
$ cat <<'EOF' > script-template.sh
#!/usr/bin/env bash
echo "literal \$HOME, not expanded"
EOF
```

When a variable might be unset or contain spaces, quote it, always: `"$var"`, not `$var`. The one common exception is inside `[[ ]]`, where bash does not word-split, but quoting there costs nothing and reads the same either way.

## find

`find` walks a directory tree and matches files against tests, left to right, combined with implicit AND.

Find files by name under the current directory:

```console
$ find . -name '*.log'
```

Match case-insensitively:

```console
$ find . -iname '*.LOG'
```

Restrict to regular files, excluding directories and symlinks:

```console
$ find . -type f -name '*.conf'
```

Limit how deep the search goes:

```console
$ find . -maxdepth 2 -type d
```

Find files older than 7 days by modification time:

```console
$ find /var/log -type f -mtime +7
```

`+7` means more than 7 days ago, `-7` means less than 7 days ago, `7` means exactly between 7 and 8 days ago. The same `+`/`-` convention applies to `-size`.

Find files larger than 100 MB:

```console
$ find . -type f -size +100M
```

Find files by permission, here anything world-writable:

```console
$ find /srv -type f -perm -o+w
```

Delete what matches, carefully:

```console
$ find /tmp/build -type f -name '*.tmp' -delete
```

Run `find` without `-delete` first and read the list before adding it; there is no undo.

Run a command once per match:

```console
$ find . -name '*.sh' -exec chmod +x {} \;
```

Run a command once with every match batched onto its argument list, which is far faster for large result sets:

```console
$ find . -name '*.sh' -exec chmod +x {} +
```

Combine tests with `-a` (default, usually omitted), `-o` (or), and `!` (not), grouping with escaped parentheses:

```console
$ find . \( -name '*.tmp' -o -name '*.bak' \) -delete
```

Prune a directory out of the walk entirely, rather than just excluding its files from the result:

```console
$ find . -path './node_modules' -prune -o -name '*.js' -print
```

## grep

`grep` prints the lines of its input that match a pattern.

Search recursively through a directory tree:

```console
$ grep -r 'TODO' ./src
```

Show only filenames, not matching lines:

```console
$ grep -rl 'TODO' ./src
```

Count matches per file:

```console
$ grep -rc 'ERROR' ./logs
```

Invert the match, showing lines that do not match:

```console
$ grep -v '^#' app.conf
```

Match whole words only, so `grep -w cat` skips `concatenate`:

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

Use Perl-compatible regular expressions for lookaheads and non-greedy matching (GNU grep only):

```console
$ grep -P '(?<=user=)\w+' access.log
```

Show line numbers:

```console
$ grep -n 'panic' app.log
```

Show context around each match: 3 lines before, after, or both:

```console
$ grep -C3 'panic' app.log
```

Print only the matched text, not the whole line:

```console
$ grep -o '[0-9]\{1,3\}\.[0-9]\{1,3\}\.[0-9]\{1,3\}\.[0-9]\{1,3\}' access.log
```

Search only files matching a glob, inside a recursive search:

```console
$ grep -r --include='*.log' 'ERROR' /var/log
```

Exclude a directory from a recursive search:

```console
$ grep -r --exclude-dir=.git 'TODO' .
```

Match against a null-separated list, pairing with `find -print0`:

```console
$ find . -name '*.log' -print0 | xargs -0 grep -l 'FATAL'
```

## sed

`sed` reads input line by line and applies editing commands to each line as it passes through.

Substitute the first match on each line:

```console
$ sed 's/foo/bar/' input.txt
```

Substitute every match on each line, not just the first:

```console
$ sed 's/foo/bar/g' input.txt
```

Edit a file in place, keeping a backup with a suffix (GNU and BSD both support this form):

```console
$ sed -i.bak 's/foo/bar/g' config.ini
```

Edit in place with no backup (GNU; BSD requires `-i ''` with the empty string as a separate argument):

```console
$ sed -i 's/foo/bar/g' config.ini
```

Delete lines matching a pattern:

```console
$ sed '/^#/d' config.ini
```

Print only the lines matching a pattern, suppressing default output:

```console
$ sed -n '/ERROR/p' app.log
```

Print a range of lines by number:

```console
$ sed -n '10,20p' app.log
```

Operate only within a range bounded by two patterns:

```console
$ sed -n '/START/,/END/p' input.txt
```

Use a backreference to keep part of the match:

```console
$ sed -E 's/^([0-9]+)-([a-z]+)$/\2-\1/' input.txt
```

Use `&` to reuse the whole match in the replacement:

```console
$ sed 's/error/[&]/' app.log
```

Chain several edits with `-e`:

```console
$ sed -e 's/foo/bar/g' -e '/^$/d' input.txt
```

Use extended regex syntax, so you can skip escaping `+`, `?`, and `()`:

```console
$ sed -E 's/(foo|bar)+/baz/g' input.txt
```

## awk

`awk` splits each input line into fields and runs an action for every line, optionally guarded by a pattern.

Print specific fields (whitespace-delimited by default):

```console
$ awk '{print $1, $3}' data.txt
```

Set a custom field separator:

```console
$ awk -F: '{print $1}' /etc/passwd
```

Print only lines matching a pattern, like grep, but field-aware:

```console
$ awk '/ERROR/ {print $1, $NF}' app.log
```

Print only lines where a field compares a certain way:

```console
$ awk -F, '$3 > 100 {print $1}' data.csv
```

Sum a column:

```console
$ awk -F, '{sum += $2} END {print sum}' data.csv
```

Count occurrences and print a frequency table:

```console
$ awk '{count[$1]++} END {for (k in count) print k, count[k]}' access.log
```

Print the last field of every line, whatever the field count:

```console
$ awk '{print $NF}' data.txt
```

Print the number of fields on each line, useful for finding malformed rows:

```console
$ awk '{print NF, $0}' data.csv
```

Change the output field separator when reassembling fields:

```console
$ awk -F, 'BEGIN {OFS="\t"} {print $1, $2}' data.csv
```

Run a short script from a file instead of the command line:

```console
$ awk -f report.awk data.csv
```

## xargs

`xargs` reads items from stdin and builds command lines from them, which is how you turn a list into repeated invocations.

Pass a list of files to a command, batching as many as fit on one command line:

```console
$ find . -name '*.log' | xargs rm
```

Use null-separated input to survive filenames with spaces or newlines:

```console
$ find . -name '*.log' -print0 | xargs -0 rm
```

Run one invocation per item instead of batching:

```console
$ find . -name '*.yaml' | xargs -n1 yamllint
```

Substitute each item into a specific position in the command:

```console
$ cat hosts.txt | xargs -I{} ssh {} uptime
```

Run several invocations in parallel:

```console
$ cat hosts.txt | xargs -P4 -I{} ssh {} 'systemctl status app'
```

Skip running the command at all when there is no input (GNU default behavior is to run it once with no arguments otherwise, for some commands):

```console
$ find . -name '*.tmp' | xargs -r rm
```

Print what would run without running it:

```console
$ cat hosts.txt | xargs -I{} echo ssh {} uptime
```

## sort, uniq, cut, tr

Sort lines alphabetically:

```console
$ sort names.txt
```

Sort numerically, which plain sort gets wrong on multi-digit numbers:

```console
$ sort -n sizes.txt
```

Sort by a specific field, with a custom delimiter:

```console
$ sort -t: -k3 -n /etc/passwd
```

Sort in reverse:

```console
$ sort -r names.txt
```

Sort and drop duplicate lines in one pass:

```console
$ sort -u names.txt
```

Sort "human" numbers like `2K` and `1.5G` in the right order:

```console
$ du -sh * | sort -h
```

`uniq` only collapses duplicates that are adjacent, so sort first:

```console
$ sort names.txt | uniq
```

Count how many times each line occurs:

```console
$ sort names.txt | uniq -c
```

Show only lines that appear more than once:

```console
$ sort names.txt | uniq -d
```

Show only lines that appear exactly once:

```console
$ sort names.txt | uniq -u
```

`cut` extracts fixed fields or character ranges; it does not understand variable-width whitespace well, so prefer `awk` once fields are irregular.

Extract fields by delimiter:

```console
$ cut -d: -f1,3 /etc/passwd
```

Extract a character range:

```console
$ cut -c1-10 file.txt
```

`tr` transliterates or deletes characters; it operates on characters, not fields or lines.

Translate characters from one set to another:

```console
$ echo 'Hello World' | tr 'a-z' 'A-Z'
```

Delete a set of characters:

```console
$ tr -d '\r' < windows-file.txt > unix-file.txt
```

Squeeze repeated characters down to one:

```console
$ echo 'too    many     spaces' | tr -s ' '
```

Delete everything except a set of characters, by complementing the set:

```console
$ echo 'abc123def456' | tr -cd '0-9'
```

## Process Substitution

Process substitution lets a command's output stand in for a filename, which is how you feed two live streams to a tool that expects files.

Diff the output of two commands without writing either to disk:

```console
$ diff <(sort file1.txt) <(sort file2.txt)
```

Feed a generated stream in as if it were a file:

```console
$ diff <(curl -s https://example.org/a.txt) <(curl -s https://example.org/b.txt)
```

Write to a process instead of a file, splitting output two ways:

```console
$ ./build.sh | tee >(gzip > build.log.gz) > /dev/null
```

Process substitution is a bashism; it does not work under `sh` or POSIX-mode scripts, and `#!/bin/sh` on Debian and Ubuntu is dash, which will reject it.

## Job Control

A job is a process (or pipeline) the shell is tracking in the current session.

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

Send a running foreground job to the background: press `Ctrl-Z` to suspend it, then:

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

Detach a job from the shell so it survives the shell exiting, without a job-control framework like `tmux` (see the tmux manual for the better answer to this):

```console
$ nohup ./long-task.sh > task.log 2>&1 &
```

Remove a job from the shell's job table without killing it, so the shell exiting does not send it `SIGHUP`:

```console
$ disown %1
```

Wait for a background job to finish and capture its exit code:

```console
$ wait %1
```

## Safe Scripting Headers

Every script that is not a one-off starts the same way.

```bash
#!/usr/bin/env bash
set -euo pipefail
IFS=$'\n\t'
```

`set -e` exits immediately if any command returns nonzero, instead of plowing ahead. It does not fire inside `if`, `while`, `&&`/`||` conditions, or on any command but the last in a pipeline, so it is not a substitute for checking the commands that matter.

`set -u` treats an unset variable as an error instead of silently expanding to an empty string, which catches typos in variable names before they delete the wrong directory.

`set -o pipefail` makes a pipeline's exit status the first nonzero status in it, rather than only the last command's. Combine with `-e` so a failed `grep` early in a pipe actually stops the script.

`IFS=$'\n\t'` narrows word splitting to newlines and tabs, so a variable containing a space does not get split into two words during an unquoted expansion you missed.

Run cleanup on any exit, success or failure, with a trap:

```bash
cleanup() {
  rm -f "$tmpfile"
}
trap cleanup EXIT
```

Run a check before trusting external input in a script's arguments:

```bash
[[ -n "${1:-}" ]] || { echo "usage: $0 <host>" >&2; exit 1; }
```

Lint every script before it ships. ShellCheck catches the quoting and word-splitting mistakes this section exists to prevent:

```console
$ shellcheck deploy.sh
```

## When It Breaks

### A Variable Expands to Nothing and the Command Runs Anyway

Symptom: `rm -rf $dir/` deletes the wrong thing, or deletes everything, because `$dir` was empty.

Add `set -u` so an unset variable is a hard error instead of an empty string:

```bash
set -u
```

Quote every variable expansion, so even a set-but-empty variable does not vanish into word splitting:

```bash
rm -rf "${dir:?dir must be set}/"
```

### A Pipeline Looks Like It Succeeded but Didn't

Symptom: a script's `$?` is `0` even though an early stage of a pipe failed; a `grep` found nothing and you only checked the final `wc -l`.

Turn on pipefail so the pipeline's exit status reflects any failing stage:

```bash
set -o pipefail
```

Confirm which stage actually failed:

```console
$ cmd1 | cmd2 | cmd3; echo "${PIPESTATUS[@]}"
```

### A Glob Expands to a Literal `*`

Symptom: `cp *.log /backup/` copies a file named literally `*.log` because the current directory has no files ending in `.log`.

Set `nullglob` so a non-matching glob expands to nothing instead of its literal text:

```console
$ shopt -s nullglob
```

Or set `failglob` so a non-matching glob is a hard error instead of a silent literal:

```console
$ shopt -s failglob
```

### `sed -i` Fails With "extra characters at the end of n command"

Symptom: a `sed -i 's/.../.../' file` that works on Linux errors out on macOS, or the reverse.

BSD `sed` (macOS default) requires an argument to `-i`, even if empty; GNU `sed` treats a bare `-i` as no backup. Write it portably by always supplying a suffix:

```console
$ sed -i.bak 's/foo/bar/' file.txt
```

Or install GNU sed and call it explicitly:

```console
$ gsed -i 's/foo/bar/' file.txt
```

### A Script Hangs Reading From stdin

Symptom: a script that worked at the command line hangs forever when run from cron or CI.

Cron and CI typically connect stdin to `/dev/null` or close it; a command inside the script that reads from stdin without you intending it (often `ssh` without `-n`, or a tool defaulting to interactive mode) blocks waiting for input that will never arrive.

Redirect stdin explicitly for any remote command run inside a non-interactive script:

```console
$ ssh -n host 'uptime'
```

### `find -exec` Is Slow

Symptom: a `find ... -exec cmd {} \;` over a large tree takes minutes.

`\;` forks the command once per match. Switch to `+`, which batches matches onto as few command lines as the OS argument limit allows:

```console
$ find . -name '*.log' -exec gzip {} +
```

### A Background Job Dies When the Terminal Closes

Symptom: a job started with `&` and left running stops the moment you close the SSH session.

The shell sends `SIGHUP` to its jobs when it exits. Either start the job immune to that signal:

```console
$ nohup ./long-task.sh &
```

Or run it inside tmux, so the session keeps running independent of any one terminal attaching to it (see the tmux manual).

## Cheat Sheet

| Task | Command |
| --- | --- |
| Last exit code | `echo $?` |
| Pipeline exit codes | `echo "${PIPESTATUS[@]}"` |
| Stdout and stderr to one file | `cmd &> out.log` |
| Save output while still seeing it | `cmd \| tee out.log` |
| Diff two live streams | `diff <(cmd1) <(cmd2)` |
| Find files by age | `find . -mtime +7` |
| Find and batch-run | `find . -name '*.sh' -exec chmod +x {} +` |
| Recursive search, filenames only | `grep -rl 'pattern' .` |
| In-place edit (GNU) | `sed -i 's/a/b/g' file` |
| Print fields | `awk '{print $1, $3}' file` |
| Sum a column | `awk -F, '{s+=$2} END{print s}' file` |
| Parallel xargs | `cat list.txt \| xargs -P4 -I{} cmd {}` |
| Numeric sort | `sort -n file` |
| Dedup with counts | `sort file \| uniq -c` |
| Extract delimited field | `cut -d: -f1 file` |
| Safe script header | `set -euo pipefail` |
| Suspend / background / foreground | `Ctrl-Z`, `bg`, `fg` |
| Survive shell exit | `nohup cmd &` or `disown` |

## Sources

- GNU Bash Reference Manual: [https://www.gnu.org/software/bash/manual/bash.html](https://www.gnu.org/software/bash/manual/bash.html)
- GNU Coreutils Manual: [https://www.gnu.org/software/coreutils/manual/coreutils.html](https://www.gnu.org/software/coreutils/manual/coreutils.html)
- GNU grep Manual: [https://www.gnu.org/software/grep/manual/grep.html](https://www.gnu.org/software/grep/manual/grep.html)
- GNU sed Manual: [https://www.gnu.org/software/sed/manual/sed.html](https://www.gnu.org/software/sed/manual/sed.html)
- GNU Awk User's Guide: [https://www.gnu.org/software/gawk/manual/gawk.html](https://www.gnu.org/software/gawk/manual/gawk.html)
- GNU Findutils Manual: [https://www.gnu.org/software/findutils/manual/html_mono/find.html](https://www.gnu.org/software/findutils/manual/html_mono/find.html)
- ShellCheck: [https://www.shellcheck.net/](https://www.shellcheck.net/)

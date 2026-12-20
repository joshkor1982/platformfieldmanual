---
title: "Shell and Coreutils Field Manual"
description: "Bash and the GNU text tools: exit codes, pipes, quoting, find, grep, sed, awk, xargs, and the one-liners you type every day."
sidebar:
  label: "Shell and Coreutils"
  order: 118
---

Download the [Shell and Coreutils PDF](/field-manuals/shell_coreutils.pdf) for offline use, the [EPUB](/field-manuals/epub/shell_coreutils.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#shell-and-coreutils-field-manual).

## About This Manual

Use this manual to read and compose Bash command lines, handle exit statuses and process text with GNU tools. The examples assume Bash and identify the macOS differences that matter. For a failing command, start with [Failure Modes and Fixes](#failure-modes-and-fixes).

Commands were checked against the GNU manuals on 2026-12-09, and the behaviors described were run against GNU tools on Debian and against BSD tools on macOS. The reference releases are **Bash 5.3** (released 2025-07-05), **GNU coreutils 9.12** (2026-09-14), **GNU grep 3.12** (2025-04-10), **GNU sed 4.10** (2026-04-21), **gawk 5.4.2** (2026-11-16), and **GNU findutils 4.11.0** (2026-07-11). Every flag shown also works on the older GNU releases in current long-term-support distributions, and on Bash 4.0 and later unless a section says otherwise. Placeholders sit in angle brackets: `<file>` is a path, `<pattern>` is a regular expression, `<cmd>` is any command.

## Purpose and Scope

A **shell** is the program that reads the commands you type, expands them, and runs them. Bash is the reference shell on Linux servers and in most scripts. It is not the only one: macOS uses zsh as its login shell and ships an old Bash 3.2, and `/bin/sh` on Debian and Ubuntu is dash, a smaller shell that runs POSIX scripts but rejects Bash features. POSIX is the standard that defines the common core of Unix shells and tools; a script that uses only POSIX features runs in any of them. The examples here assume Bash.

The tools you run from the shell follow one model. Each process gets three streams: **standard input** (stdin, what it reads), **standard output** (stdout, its results), and **standard error** (stderr, its diagnostics). Most text tools read lines from stdin, transform them, and write lines to stdout. A **pipe** (`|`) connects one tool's stdout to the next tool's stdin, so small tools combine into one job:

```console
$ cut -d: -f7 /etc/passwd | sort | uniq -c | sort -rn
```

That pipeline pulls the login-shell field from every account, sorts the shells, counts each one, and lists the most common first. Every section that follows teaches one piece of a line like that. The figure shows how the shell wires the four stages together and where each stream ends up.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/shell_coreutils-light.svg" alt="The pipeline cut -d: -f7 /etc/passwd | sort | uniq -c | sort -rn. cut reads the file named as its argument and writes the login-shell field of each line to its stdout. Each pipe connects one stage's stdout to the next stage's stdin: cut feeds sort, sort feeds uniq -c, and uniq -c feeds sort -rn. Only the last stage's stdout reaches the terminal, as the counted shells, most common first. Each stage's stderr does not enter the pipe; it goes straight to the terminal. All four stages run at the same time, and $? holds the exit status of the last stage, sort -rn." width="760" height="466" loading="lazy" />
  <img class="fig-d" src="/diagrams/shell_coreutils-dark.svg" alt="" aria-hidden="true" width="760" height="466" loading="lazy" />
  <figcaption>Each pipe carries only stdout into the next stage's stdin, so error messages from any stage skip the pipe and land on your terminal. Only the last stage's output and exit status come back to you.</figcaption>
</figure>

The tools come in two families with the same names. **GNU coreutils**, grep, sed, gawk, and findutils are what every mainstream Linux distribution ships. macOS and the BSDs ship their own versions, whose flags differ in small ways that break scripts. This manual describes GNU behavior and notes the BSD difference where it changes the result. On macOS, Homebrew's `coreutils`, `gnu-sed`, `grep`, `gawk`, and `findutils` packages install the GNU versions with a `g` prefix (`gsed`, `gfind`).

To check which family your `sed` belongs to, ask it for its version. GNU `sed` prints a banner that starts with `sed (GNU sed)`; BSD `sed` rejects the option with `illegal option -- -`:

```console
$ sed --version
```

## Exit Codes

Every command returns an **exit status** (also called an exit code) when it finishes, and scripts make every decision from it. Zero means success; anything else means failure. The shell keeps the last status in `$?`.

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

`&&` and `||` are evaluated left to right, so `cmd1 && cmd2 || cmd3` runs `cmd3` when either `cmd1` or `cmd2` fails. When the fallback belongs only to a failure of `cmd1`, write an `if`, so a failure of `cmd2` does not trigger `cmd3`:

```console
$ if cmd1; then cmd2; else cmd3; fi
```

To try `cmd3` only after `cmd1` succeeds and `cmd2` then fails, group the last two with braces:

```console
$ cmd1 && { cmd2 || cmd3; }
```

Invert a status, turning `0` into `1` and any failure into `0`:

```console
$ ! grep -q ERROR app.log
```

## Redirect Output and Connect Commands With Pipes

Exit statuses tell you whether a command worked; redirection decides where its output goes. The shell numbers the three streams: `0` is stdin, `1` is stdout, and `2` is stderr. `>` is short for `1>`, and `2>` redirects stderr. Every stage of a pipe runs at the same time, each reading from the stage before it.

Filter the account list down to accounts whose shell is Bash:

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

Send both streams to one file with the Bash shorthand (`&>>` appends):

```console
$ ./build.sh &> build.log
```

`&>` is a Bash feature; in a `#!/bin/sh` script, use `> file 2>&1`.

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

The shell, not the command, opens the file named in a redirection. That matters with `sudo`: in `sudo echo x > /etc/<file>`, `sudo` runs `echo` as root, but your own shell opens the file and fails. Write a root-owned file through `sudo tee` instead, which opens the file as root:

```console
$ echo 'net.ipv4.ip_forward = 1' | sudo tee /etc/sysctl.d/90-forward.conf
```

Write a whole root-owned configuration file the same way, with a heredoc (see [Quoting Rules](#quoting-rules)) feeding `sudo tee`. This replaces the file if it exists. The quoted `'EOF'` keeps `$` in the text literal, and `> /dev/null` stops `tee` from echoing the file to the terminal:

```console
$ sudo tee /etc/systemd/journald.conf.d/50-size.conf > /dev/null <<'EOF'
[Journal]
SystemMaxUse=500M
EOF
```

Check the exit status of every stage, not only the last, by reading `PIPESTATUS` immediately after the pipeline:

```console
$ cmd1 | cmd2 | cmd3; echo "${PIPESTATUS[@]}"
```

Without `pipefail` (see [Make a Script Fail Safely](#make-a-script-fail-safely)), `$?` after a pipeline is only the last command's status. A `grep` that found nothing, feeding a `wc -l` that succeeded, looks like success. In zsh the array is lowercase, `pipestatus`, and its indexes start at 1.

## Quoting Rules

Before it runs a command, the shell expands the line: variables, command substitutions, globs (filename patterns such as `*.log`), and word splitting on whitespace. Quoting controls how much of that happens. When a command receives the wrong arguments, check the quoting first.

**No quotes.** The shell splits the result on whitespace and expands glob characters (`*`, `?`, `[...]`) against filenames. A variable holding `my file.txt` becomes two arguments, and an empty variable disappears entirely.

**Double quotes.** Variables (`$var`) and command substitutions (`$(cmd)`, which runs `cmd` and puts its output in its place) still expand, but the result stays one word, and glob characters stay literal. Use double quotes by default:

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

To print a value exactly as it is, use `printf` rather than `echo`. `echo` treats a value such as `-n` as an option, and zsh's `echo` turns `\t` and `\n` inside the value into a tab and a newline while Bash's does not. `printf '%s\n'` prints the value and one newline in every shell:

```console
$ printf '%s\n' "$value"
```

When a variable might be empty or contain spaces, quote it: `"$var"`, not `$var`. Inside Bash's `[[ ]]` test command, variables are not word-split, but quote them there too so the habit holds everywhere. [The Bash manual](/docs/bash/#quote-every-expansion) covers quoting arrays and other expansions inside scripts.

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

Follow a log and show only the lines that match. `grep` normally holds its output in a buffer when it writes to a pipe, so add `--line-buffered` when another command reads its output:

```console
$ tail -F app.log | grep --line-buffered 'ERROR'
```

Count lines:

```console
$ wc -l app.log
```

Print the first 300 bytes instead of lines, which is the safe way to peek at a file that may be one enormous line, such as minified JSON or an HTML error page:

```console
$ head -c 300 response.json
```

Print everything from line 2 on, which drops the header row of a CSV file or a command's column headings. `+2` means "starting at line 2", not "the last 2":

```console
$ tail -n +2 data.csv
```

Print a file's size in bytes. Reading the file on standard input makes `wc` print only the number, without the file name, on both GNU and BSD systems:

```console
$ wc -c < image.img
```

## Find Files With `find`

When you know roughly what a file is but not where it is, `find` walks a directory tree and tests every entry. Tests are evaluated left to right, and a file must pass every test to be listed.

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

Sizes round up to the unit, so `-size -1M` matches only empty files. For files smaller than one mebibyte, count in bytes with the `c` suffix:

```console
$ find . -type f -size -1048576c
```

`-size -1024k` is not the same: a file of 1,048,575 bytes rounds up to 1024 KiB, so that test excludes it.

Find files by permission, here anything writable by other users. The leading `-` in `-o+w` means "this bit is set, whatever the other bits are":

```console
$ find /srv -type f -perm -o+w
```

Run a command once per match. `{}` stands for the current file name, and `\;` ends the command:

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

Leave out every file under a directory such as `.git` without pruning. `-not -path` filters the output, but `find` still walks the directory, so prefer `-prune` on very large trees:

```console
$ find . -type f -name '*.yaml' -not -path '*/.git/*'
```

Find files modified in the last 60 minutes, the first question after "what changed on this box":

```console
$ find /etc -type f -mmin -60
```

Find files modified after a given date and time. `-newermt` compares against a timestamp you write out; GNU `find` and the `find` in macOS both accept it:

```console
$ find . -type f -newermt '2026-12-01 09:00'
```

Find files newer than a reference file, such as a marker you touched before an install:

```console
$ find /usr/local -type f -newer /tmp/before-install
```

Find empty files and empty directories, which often mark a failed download or a half-finished job:

```console
$ find . -empty
```

List only what sits directly inside a directory, without the directory itself. `-mindepth 1` drops the starting point and `-maxdepth 1` stops the descent:

```console
$ find /srv/releases -mindepth 1 -maxdepth 1
```

List the files that changed most recently, newest first. `-print0` and `xargs -0` keep names with spaces whole, and `ls -lt` sorts by modification time:

```console
$ find . -type f -mmin -1440 -print0 | xargs -0 ls -lt | head
```

Run a small shell program on batches of files when the command needs a pipe or a redirect. `find` passes the names as arguments after a placeholder `sh`, which becomes `$0`, and `for f do` loops over the rest:

```console
$ find . -type f -name '*.conf' -exec sh -c 'for f do printf "%s: %s lines\n" "$f" "$(wc -l < "$f")"; done' sh {} +
```

:::caution
`-delete` removes every match with no undo, and its position matters: `find` evaluates the expression left to right, so `find . -delete -name '*.tmp'` deletes everything under the current directory. Run the command with `-print` first, read the list, then replace `-print` with `-delete` at the end.
:::

Delete the files you listed. This removes them permanently:

```console
$ find /tmp/build -type f -name '*.tmp' -delete
```

## Search Inside Files With `grep`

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

Use Perl-compatible syntax for lookarounds. A lookaround matches only when other text comes before or after the match, without including that text: here `(?<=user=)\w+` prints the word after `user=` but not `user=` itself. `-P` is a GNU extension and needs a grep built with PCRE2 (the Perl Compatible Regular Expressions library); BSD grep has no `-P`:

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

Print only the lines of a configuration file that take effect, dropping comments, indented comments and blank lines:

```console
$ grep -vE '^[[:space:]]*(#|$)' /etc/ssh/sshd_config
```

List the files that do not contain a pattern, such as the scripts that are missing a strict-mode line:

```console
$ grep -L 'set -euo pipefail' *.sh
```

Stop at the first match in each file, which is fast on large logs when you only need to know where something first appears:

```console
$ grep -m 1 'ERROR' app.log
```

Search for many fixed strings at once, one per line in a file, such as a list of known-bad addresses:

```console
$ grep -F -f blocklist.txt access.log
```

Count every occurrence instead of every matching line. `-c` counts a line with three matches once, while `-o` prints each match on its own line for `wc -l` to count:

```console
$ grep -o 'ERROR' app.log | wc -l
```

Search several files and tally what matched, without file names in front of each hit. `-h` drops the names, so identical matches from different files count together:

```console
$ grep -rhoE 'timeout-minutes: [0-9]+' .github/workflows | sort | uniq -c | sort -rn
```

`grep -q` prints nothing and only sets the exit status: `0` for a match, `1` for no match, `2` for an error such as a missing file. Scripts test it directly in `if`. One exception: with `-q`, `grep` exits `0` as soon as it finds a match, even if it also hit an error, such as a missing file among several, so a `0` does not prove that every input was read.

## Edit Text With `sed`

`grep` shows the lines you want; `sed` changes them. `sed` is a stream editor: it reads input line by line, applies editing commands, and writes the result to stdout. Its everyday use is substitution in files and pipelines. Without `-i`, `sed` never changes the input file, so you can test an edit safely before you apply it.

Substitute the first match on each line:

```console
$ sed 's/foo/bar/' input.txt
```

Substitute every match on each line:

```console
$ sed 's/foo/bar/g' input.txt
```

`-i` edits the file in place and overwrites it. Run the same command without `-i` first and read the output.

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

Print one line by its number, such as the line an error message names:

```console
$ sed -n '42p' app.conf
```

Print only the last line:

```console
$ sed -n '$p' app.log
```

The next command deletes line 3 of the file in place and keeps the original as `hosts.bak`. Print the line with `sed -n '3p' hosts` first:

```console
$ sed -i.bak '3d' hosts
```

Remove trailing spaces and tabs from every line:

```console
$ sed -E 's/[[:space:]]+$//' notes.txt
```

Change the interpreter on line 1 only, for example after a virtual environment moved. The `1` address limits the substitution to the first line:

```console
$ sed -i.bak '1s|^#!/usr/bin/python$|#!/usr/bin/env python3|' tool.py
```

Hide every value in a `KEY=value` file before you paste it into a ticket, keeping the keys so the reader sees which settings exist:

```console
$ sed 's/=.*/=<redacted>/' app.env
```

Add a line after every line that matches. GNU `sed` accepts the text on the same line as the `a` (append) command:

```console
$ sed '/^\[server\]/a timeout=30' app.ini
```

BSD `sed` on macOS rejects that one-line form with `command a expects \ followed by text`. It needs a backslash and a newline after `a`, which also works in GNU `sed`, so use it in scripts that must run on both:

```console
$ sed '/^\[server\]/a\
timeout=30
' app.ini
```

The same rule applies to `i` (insert before) and `c` (change the line). When an edit needs this kind of logic on both systems, `perl -pe` behaves the same everywhere; [the Perl manual](/docs/perl/#edit-files-in-place-with-one-liners) has insert, delete and multi-line recipes.

## Work With Columns Using `awk`

`sed` edits lines; `awk` understands columns. It splits each line into fields (`$1`, `$2`, through `$NF`, the last; `$0` is the whole line) and runs an action in braces on every line. A pattern before the braces limits the action to lines that match: in `/ERROR/ {print $1}`, `/ERROR/` is the pattern and `print $1` is the action. The examples work in gawk, mawk, and BSD awk.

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

Sum a column. The `END` block runs once, after the last line:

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

Set the output separator when you reassemble fields. The `BEGIN` block runs once, before the first line:

```console
$ awk -F, 'BEGIN {OFS="\t"} {print $1, $2}' data.csv
```

Run a longer program from a file:

```console
$ awk -f report.awk data.csv
```

`-F,` splits on every comma, including commas inside quoted CSV fields. For CSV files with quoted fields, use gawk 5.3 or later with `--csv`, or a CSV-aware tool.

## Turn Input Into Arguments With `xargs`

Many commands take file names as arguments, not on stdin. `xargs` connects the two: it reads items from stdin and turns them into arguments, batching as many per invocation as fit.

Pass a list of files to a command, safely. `-print0` and `-0` separate names with a null byte, so names with spaces or newlines survive. This example deletes every matching file:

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

Place each item at a specific spot in the command. `-I{}` replaces `{}` with the item and also means one invocation per input line. Here `hosts.txt` holds one host name per line:

```console
$ xargs -I{} ssh {} uptime < hosts.txt
```

Run up to four invocations in parallel. Output appears in the order the runs finish, not the order of `hosts.txt`, and lines from different runs can mix:

```console
$ xargs -P 4 -I{} ssh {} 'systemctl is-active app' < hosts.txt
```

Skip running the command when the input is empty. GNU `xargs` otherwise runs it once with no arguments; BSD `xargs` already skips it and accepts `-r` for compatibility:

```console
$ find . -name '*.tmp' -print0 | xargs -0 -r rm
```

Print each command to stderr before running it, to see exactly what runs:

```console
$ xargs -t -I{} ssh {} uptime < hosts.txt
```

Edit every file that contains a string, and only those files. `grep -rl` lists them, `--null` ends each name with a null byte for `xargs -0`, and `sed -i.bak` edits each in place with a backup. Write `--null` in full: GNU `grep` also accepts `-Z` for it, but in the BSD `grep` on macOS, `-Z` means "decompress the input":

```console
$ grep -rl --null 'old\.example\.test' . | xargs -0 sed -i.bak 's/old\.example\.test/new.example.test/g'
```

The next command stops whatever process listens on TCP port 8080. `lsof -t` prints only process IDs, one per line, and `xargs` hands them to `kill`. Run `lsof -i tcp:8080` first to see what you are about to stop:

```console
$ lsof -ti tcp:8080 | xargs kill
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

Sort version strings so `v1.10.0` comes after `v1.9.2`, which a plain text sort gets wrong. GNU `sort` and the `sort` in current macOS both have `-V`:

```console
$ sort -V versions.txt
```

`uniq` collapses only duplicates on adjacent lines, so sort first. Count how many times each line occurs:

```console
$ sort names.txt | uniq -c
```

Rank the most frequent values, here the client addresses in the first field of a web server access log. This pipeline answers most "what happens most often" questions about a log:

```console
$ cut -d' ' -f1 access.log | sort | uniq -c | sort -rn | head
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

Some tools need file names, not stdin, such as `diff` comparing two files. **Process substitution** lets a command's output stand in for a file name, so you can feed live output to those tools without temporary files.

Compare the sorted contents of two files:

```console
$ diff <(sort file1.txt) <(sort file2.txt)
```

The commands inside `<( )` run in the background, and their exit status is lost: `diff` reports only its own result, and `pipefail` does not cover a process substitution. If both commands fail and print nothing, `diff` compares two empty inputs and reports them equal. Use process substitution where the inner commands cannot fail in a way that matters, such as `sort` on local files.

For two remote documents, download each into its own file first. `-f` makes `curl` exit with an error on an HTTP failure status, so you can check each download before you compare. Download the first document:

```console
$ curl -fsS -o a.txt https://example.org/a.txt
```

Download the second:

```console
$ curl -fsS -o b.txt https://example.org/b.txt
```

If both downloads exit `0`, compare them:

```console
$ diff a.txt b.txt
```

`>( )` works in the other direction, writing to a process instead of a file. This saves a compressed copy of the output:

```console
$ ./build.sh | tee >(gzip > build.log.gz) > /dev/null
```

The shell does not wait for that `gzip`, and its status is not part of the pipeline's result, so the file may still be incomplete when the next command runs. When the log is a required artifact, use an ordinary pipeline instead. Under `set -o pipefail`, it fails if either stage fails, and `gzip` has finished writing when it returns:

```console
$ ./build.sh | gzip > build.log.gz
```

Process substitution works in Bash, zsh, and ksh. It is not part of POSIX, and dash, the `/bin/sh` on Debian and Ubuntu, rejects it with `Syntax error: "(" unexpected`. A script that uses it needs `#!/usr/bin/env bash`.

## Compare Files and Directories

Before you replace a configuration file, restore a backup or trust a copy, you compare it with what you have. `diff` shows how two text files differ, `cmp` says whether two files of any kind are byte for byte the same, and `comm` splits two sorted lists into what is unique to each and what they share. `diff` and `cmp` exit `0` when the files are the same, `1` when they differ and `2` on an error, so scripts can test them directly.

Show the differences in unified format, the format of patches and code review. Lines that start with `-` are only in the first file, lines that start with `+` only in the second, and the lines around them are unchanged context:

```console
$ diff -u app.conf.bak app.conf
```

Save the differences as a patch file to review or to apply to another copy:

```console
$ diff -u app.conf.orig app.conf > app.conf.patch
```

The next command applies that patch to another copy of the file and changes it in place. Add `--dry-run` first to see whether it applies cleanly:

```console
$ patch app.conf < app.conf.patch
```

List which files differ between two directory trees, and which exist in only one, without the line-by-line detail:

```console
$ diff -rq release-1.4/ release-1.5/
```

Show every line that differs between the two trees:

```console
$ diff -r release-1.4/ release-1.5/
```

Check whether two files are identical, including binary files such as images and archives. `-s` prints nothing, so only the exit status answers:

```console
$ cmp -s image-a.img image-b.img && echo same
```

`comm` compares two sorted lists. Its three output columns are lines only in the first file, lines only in the second, and lines in both, and `-1`, `-2` and `-3` hide a column. Print the lines that appear only in the first list, such as hosts in the inventory that are missing from the monitoring list:

```console
$ comm -23 <(sort inventory.txt) <(sort monitored.txt)
```

Print the lines only in the second list:

```console
$ comm -13 <(sort inventory.txt) <(sort monitored.txt)
```

Print the lines in both lists:

```console
$ comm -12 <(sort inventory.txt) <(sort monitored.txt)
```

## Pack and Unpack Archives With `tar`

Releases, backups and file copies between machines usually travel as one `tar` archive. `tar` bundles a directory tree, with its permissions and timestamps, into one file, and a compression flag shrinks it. The flags read as letters: `c` creates, `t` lists, `x` extracts and `f` names the archive file. `z` compresses with gzip (`.tar.gz` or `.tgz`), `J` with xz (`.tar.xz`), and `--zstd` with zstd (`.tar.zst`). GNU `tar` on Linux and `bsdtar` on macOS share every form in this section.

Create a compressed archive of a directory:

```console
$ tar -czf app-backup.tar.gz app/
```

Leave out files that match a pattern. Put `--exclude` before the paths, because GNU `tar` applies it only to the names that follow it:

```console
$ tar -czf app-backup.tar.gz --exclude='*.log' app/
```

List what an archive holds without extracting it. Do this before extracting anything you downloaded, so you know where its files will land:

```console
$ tar -tzf app-backup.tar.gz
```

Extract into a directory you choose with `-C`. The directory must exist, and extracted files replace any files with the same names there:

```console
$ tar -xzf app-backup.tar.gz -C /srv/restore
```

Extract one file from the archive, by the path that `tar -tzf` lists:

```console
$ tar -xzf app-backup.tar.gz app/conf/app.conf
```

Print one file from the archive to standard output without writing anything to disk, to read or compare it:

```console
$ tar -xzf app-backup.tar.gz -O app/conf/app.conf
```

Drop the top-level directory that most release archives wrap their files in. `--strip-components=1` removes the first path element from every name:

```console
$ tar -xzf tool-1.2.3-linux-amd64.tar.gz --strip-components=1 -C /opt/tool
```

Create an xz archive, which is smaller and slower to make than gzip:

```console
$ tar -cJf app-backup.tar.xz app/
```

Create a zstd archive, which compresses fast and well. GNU `tar` runs the `zstd` program for this, so install `zstd` first:

```console
$ tar --zstd -cf app-backup.tar.zst app/
```

When you extract, both GNU `tar` and `bsdtar` recognize gzip, xz and zstd archives by their content, so `tar -xf app-backup.tar.zst` works without naming the compression.

Archive exactly the files a `find` selects. `--null -T -` reads a null-separated list of names from standard input, so names with spaces survive:

```console
$ find /etc -name '*.conf' -print0 | tar --null -T - -czf conf-backup.tar.gz
```

Copy a directory tree to another machine over SSH without an intermediate file. The local `tar` writes the archive to standard output (`-f -`), `ssh` carries it, and the remote `tar` extracts it from standard input. The target directory must exist on the remote side:

```console
$ tar -C /srv/app -cf - . | ssh <user>@<host> 'tar -C /srv/app -xf -'
```

For repeated copies that should send only what changed, use `rsync`. Disk images often ship compressed on their own, without `tar`. Decompress a zstd image, keeping the compressed file:

```console
$ zstd -d image.img.zst
```

Decompress an xz image, keeping the compressed file with `-k`:

```console
$ xz -dk image.img.xz
```

Test that a gzip archive is intact before you rely on it. `gzip -t` reads the whole file and exits non-zero if it is damaged:

```console
$ gzip -t app-backup.tar.gz
```

On macOS, `tar` stores extended attributes and resource data as extra `._` files and headers that Linux tools do not understand. Create archives meant for Linux with both turned off:

```console
$ COPYFILE_DISABLE=1 tar --no-xattrs -czf app-backup.tar.gz app/
```

## Verify Files With Checksums

A checksum is a short fingerprint of a file's exact bytes. If one byte changes, the fingerprint changes completely. Use SHA-256 checksums to confirm that a download, a copy or a disk write produced exactly the file you meant. Linux has `sha256sum` in coreutils. macOS has `shasum`, a Perl program that ships with the system, and `shasum -a 256` gives the same result.

Print the SHA-256 checksum of a file on Linux:

```console
$ sha256sum ubuntu.iso
```

Print the same checksum on macOS:

```console
$ shasum -a 256 ubuntu.iso
```

Record the checksums of a set of files in one list, the format release pages publish:

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

Check every file in a list against its recorded checksum. Each file prints `OK` or `FAILED`, and the exit status is non-zero if any file failed:

```console
$ sha256sum -c SHA256SUMS
```

Check the same list on macOS:

```console
$ shasum -a 256 -c SHA256SUMS
```

Check only the files you downloaded from a list that names many. Both `sha256sum` and `shasum` accept `--ignore-missing`:

```console
$ sha256sum -c --ignore-missing SHA256SUMS
```

Check one file against a checksum copied from a release page. The line needs the checksum, two spaces and the file name, and `-c -` reads it from standard input:

```console
$ echo '<sha256>  tool-1.2.3-linux-amd64.tar.gz' | sha256sum -c -
```

Print only the checksum, without the file name, to store or compare in a script:

```console
$ sha256sum ubuntu.iso | cut -d' ' -f1
```

Hash a string with `printf '%s'`, not `echo`. `echo` adds a newline, which is part of what gets hashed, so the result does not match a hash computed elsewhere:

```console
$ printf '%s' 'hello' | sha256sum
```

Prove that an image was written to a disk correctly. Hash exactly as many bytes of the device as the image holds, then compare the result with `sha256sum image.img`. Name the device you wrote to, such as `/dev/sdb`; this command only reads it:

```console
$ sudo head -c "$(wc -c < image.img)" /dev/<disk> | sha256sum
```

## Encode and Decode base64

base64 turns any bytes into plain letters, digits, `+`, `/` and `=`, so binary data such as a certificate or a key can travel inside JSON, YAML or an environment variable. It is an encoding, not encryption: anyone can decode it. GNU `base64` wraps its output at 76 characters. The `base64` in macOS does not wrap, and it does not accept a file name argument, so read files with `<` to use one command on both.

Encode a file:

```console
$ base64 < ca.pem > ca.pem.b64
```

Encode a file as one unbroken line on Linux, which is what a YAML field or an environment variable needs. `-w 0` turns wrapping off:

```console
$ base64 -w 0 < ca.pem
```

Decode a file. Both GNU `base64` and the `base64` in current macOS accept `-d`, and both ignore the newlines of wrapped input:

```console
$ base64 -d < ca.pem.b64 > ca.pem
```

Decode a short string:

```console
$ printf '%s' 'aGVsbG8=' | base64 -d
```

Decode a base64 field from an API response, such as a file's `content` from a code-hosting API:

```console
$ jq -r '.content' file-response.json | base64 -d
```

## Find What Is Filling a Disk

A full disk stops databases, logs and package installs. Work from the top down: which filesystem is full, then which directory, then which files. `df` reports per filesystem, `du` adds up what directories hold, and `find` names the large files.

Show the size, use and free space of every mounted filesystem, in human-readable units:

```console
$ df -h
```

Show only the filesystem that holds a path:

```console
$ df -h /var
```

Show the largest directories one level below `/var`, biggest last. `-x` stays on that one filesystem, so a mounted disk under it does not count, and `-d 1` limits the depth. GNU and BSD `du` both accept these flags:

```console
$ sudo du -xh -d 1 /var 2>/dev/null | sort -h | tail -15
```

Repeat the command one level down in the largest directory until you reach the files. Then list every file larger than 1 GiB on the root filesystem:

```console
$ sudo find / -xdev -type f -size +1G -exec ls -lh {} +
```

A virtual machine disk or a database file can be sparse: it reports a large size but occupies less disk. Compare the apparent size, which `ls -l` shows, with the space the file really uses. On Linux, ask GNU `du` for the apparent size; on macOS the flag is `-A`:

```console
$ du -h --apparent-size disk.qcow2
```

If `df` reports the disk full but `du` cannot find the space, see [The Disk Is Full but `du` Does Not Add Up](#the-disk-is-full-but-du-does-not-add-up).

## Run Commands With a Time Limit and Retry

A command that waits on the network can hang forever, and a service you started a moment ago may not answer for a few seconds. These forms bound the wait and retry until something is ready.

Stop a command if it runs longer than 30 seconds. `timeout` sends `SIGTERM`, and its exit status is `124` when the time ran out:

```console
$ timeout 30 ./healthcheck.sh
```

Send `SIGKILL` if the command is still running 5 seconds after the `SIGTERM`, for a program that ignores the polite signal:

```console
$ timeout -k 5 30 ./job.sh
```

`timeout` is part of GNU coreutils. macOS does not ship it; Homebrew's `coreutils` package installs it as `gtimeout`, and [the Perl manual](/docs/perl/#use-perl-where-linux-and-macos-tools-differ) shows a Perl replacement that works on a stock Mac.

Retry a command up to five times, waiting longer after each failure. `break` leaves the loop on the first success. The loop itself always ends with status `0`, so check the result again afterward, or use the retry function in [the Bash manual](/docs/bash/#retry-and-wait-with-a-deadline) when a script must fail after the last attempt:

```console
$ for i in 1 2 3 4 5; do curl -fsS -o /dev/null https://example.com/health && break; echo "attempt $i failed" >&2; sleep $((i * 2)); done
```

Wait until a service answers its health check. `until` repeats the body while the command fails:

```console
$ until curl -fsS -o /dev/null http://127.0.0.1:8080/healthz; do sleep 2; done
```

Wait the same way, but give up after two minutes. `timeout` runs the whole loop in a child shell and exits `124` if the service never answers:

```console
$ timeout 120 sh -c 'until curl -fsS -o /dev/null http://127.0.0.1:8080/healthz; do sleep 2; done'
```

Wait for a machine to accept SSH connections after a reboot. `nc -z` connects to the port and exits `0` as soon as it opens, without sending data:

```console
$ until nc -z 192.0.2.10 22; do sleep 2; done
```

Wait for a machine to answer ping, the first sign it is back on the network:

```console
$ until ping -c 1 192.0.2.10 > /dev/null 2>&1; do sleep 2; done
```

## Run Commands in the Background With Job Control

A long command blocks the terminal until it finishes. Job control lets you move them to the background, bring them back, and stop them. A **job** is a command or pipeline the current shell is tracking. Each job has a job number, written `%1`, `%2`, and so on, which `jobs` lists.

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

Send a signal to a job by its job number instead of its process ID (PID). With no signal named, `kill` sends `SIGTERM`, which asks the process to exit:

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

## Make a Script Fail Safely

Everything above applies to scripts, where mistakes run with nobody watching. Every script that you keep and run again starts with the same lines:

```bash
#!/usr/bin/env bash
set -euo pipefail
```

`set -e` exits as soon as a command fails, instead of continuing with bad state. It does not stop the script for a command tested by `if` or `while`, for any command in a `&&` or `||` list except the last, or for a command inverted with `!`. A function called in one of those places runs with `set -e` off for its whole body, so `deploy || echo failed` runs every line of `deploy` even after one fails. It is not a substitute for checking the commands that matter; [Start Every Script in Strict Mode](/docs/bash/#start-every-script-in-strict-mode) in the Bash manual covers every exception.

`set -u` treats an unset variable as an error instead of expanding it to an empty string, which catches typos in variable names. It does not catch a variable that is set but empty.

`set -o pipefail` makes a pipeline's status the status of the last (rightmost) command that failed, or zero if all succeeded, instead of only the final command's status.

Some teams add `IFS=$'\n\t'`, which stops word splitting on spaces. It hides unquoted-variable bugs rather than fixing them and changes how `read` and `"$*"` behave, so quoting is still the real fix.

Clean up temporary files on every exit, success or failure, with a trap. A trap runs a command when the shell receives a signal or, with `EXIT`, when the script ends for any reason:

```bash
tmpfile=$(mktemp)
cleanup() {
  rm -f "$tmpfile"
}
trap cleanup EXIT
```

Refuse to run without a required argument. `${1:-}` expands to an empty string when no first argument was given, so `set -u` does not stop the script before it can print the usage message:

```bash
[[ -n "${1:-}" ]] || { echo "usage: $0 <host>" >&2; exit 1; }
```

When a script does something you did not expect, trace it. `bash -x` prints each command, after expansion, with a `+` in front before it runs, so you see the exact arguments every command received:

```console
$ bash -x deploy.sh
```

Lint every script before it ships. ShellCheck catches the quoting and word-splitting mistakes this manual warns about:

```console
$ shellcheck deploy.sh
```

[The Bash manual](/docs/bash/#start-every-script-in-strict-mode) explains each of these settings in depth, with error traps, argument parsing, and tests for scripts.

## Write Commands That Work on Linux and macOS

A command copied from a Linux runbook often fails on a Mac, and the reverse, because the GNU and BSD tools spell the same job differently. The table lists the differences you meet most; the commands after it show both forms. Where no single form exists, write the script for one family and install it there, or use Perl, which behaves the same on both ([the Perl manual](/docs/perl/#use-perl-where-linux-and-macos-tools-differ)).

| Job | GNU (Linux) | BSD (macOS) |
| --- | --- | --- |
| Edit in place, no backup | `sed -i 's/a/b/' f` | `sed -i '' 's/a/b/' f` |
| Edit in place, either system | `sed -i.bak 's/a/b/' f` | `sed -i.bak 's/a/b/' f` |
| Null after each file name | `grep -rl --null` (or `-Z`) | `grep -rl --null` (`-Z` means decompress) |
| Epoch to date | `date -u -d @1700000000` | `date -u -r 1700000000` |
| Date to epoch | `date -d '<date>' +%s` | `date -j -f '<format>' '<date>' +%s` |
| Yesterday | `date -d yesterday +%F` | `date -v-1d +%F` |
| Permissions, owner, size | `stat -c '%a %U:%G %s %n' f` | `stat -f '%Lp %Su:%Sg %z %N' f` |
| One-line base64 | `base64 -w 0 < f` | `base64 < f` |
| Time limit | `timeout 30 cmd` | `gtimeout 30 cmd` (Homebrew) |
| Apparent file size | `du --apparent-size f` | `du -A f` |

Print the current time in UTC as an ISO 8601 timestamp, the format logs and APIs expect. This form works on both:

```console
$ date -u +%Y-%m-%dT%H:%M:%SZ
```

Print the current time as seconds since the Unix epoch, on both:

```console
$ date +%s
```

Convert an epoch timestamp to a readable date with GNU `date`. `@` marks the number as epoch seconds:

```console
$ date -u -d @1700000000 +%Y-%m-%dT%H:%M:%SZ
```

Convert it with BSD `date`, where `-r` takes epoch seconds:

```console
$ date -u -r 1700000000 +%Y-%m-%dT%H:%M:%SZ
```

Convert a written date to epoch seconds with GNU `date`, which parses most common formats on its own:

```console
$ date -u -d '2026-12-01 10:00:00' +%s
```

Convert it with BSD `date`. `-j` stops it from trying to set the clock, and `-f` gives the input format. Spell out every field down to the seconds: BSD `date` fills any field the format leaves out from the current time, so a format without `%S` gives a different answer each second:

```console
$ date -u -j -f '%Y-%m-%d %H:%M:%S' '2026-12-01 10:00:00' +%s
```

Print yesterday's date with GNU `date`:

```console
$ date -d yesterday +%F
```

Print it with BSD `date`, where `-v` adjusts a field:

```console
$ date -v-1d +%F
```

Print a file's permissions in octal, owner, group, size and name with GNU `stat`:

```console
$ stat -c '%a %U:%G %s %n' app.conf
```

Print the same with BSD `stat`:

```console
$ stat -f '%Lp %Su:%Sg %z %N' app.conf
```

Print a file's modification time as epoch seconds with GNU `stat`, for age checks in scripts:

```console
$ stat -c %Y app.conf
```

Print it with BSD `stat`:

```console
$ stat -f %m app.conf
```

Resolve a path to its absolute form, following every symbolic link, such as a `current` link that points at a release directory. GNU `readlink` and the `readlink` in current macOS both accept `-f`:

```console
$ readlink -f /srv/app/current
```

To run a Linux script unchanged on a Mac, install the GNU tools with Homebrew and put their unprefixed names first on `PATH` for that one command. The `coreutils` package keeps them in a `gnubin` directory; `gnu-sed`, `grep` and `findutils` each have their own:

```console
$ PATH="$(brew --prefix coreutils)/libexec/gnubin:$PATH" ./build.sh
```

## Failure Modes and Fixes

Each entry starts from the error or behavior you see, then gives the cause, the command that confirms it, and the fix.

### An Empty Variable Made a Command Hit the Wrong Path

Symptom: `rm -rf $dir/` deleted the wrong thing, because `$dir` was unset or empty and the command became `rm -rf /`.

Stop any automation that runs the script before you investigate. Do not rerun the script to diagnose it: `bash -x` runs every command again, with tracing, so it repeats the damage, and its trace can print expanded passwords and tokens. Read the script and its existing logs first. To see how the arguments expand, copy the script into an empty scratch directory and replace the destructive command with one that only prints its arguments, for example `printf '<%s>\n' rm -rf "$dir/"`. Output such as `</>` confirms that the variable was empty. Add the checks below before any real rerun, and run with `bash -x` only once you know what the script changes and which arguments carry secrets.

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

`grep` exits `1` when it finds nothing, so under `pipefail` a filter that legitimately matches zero lines also fails the pipeline. `{ grep 'x' || true; }` hides that, but it also hides real errors such as a missing file. Accept only `0` and `1`, and pass any other status on:

```bash
cmd1 | { if grep 'x'; then :; else rc=$?; [ "$rc" -eq 1 ] || exit "$rc"; fi; } | wc -l
```

### A Glob Passes a Literal `*` to the Command

Symptom: `cp *.log /backup/` fails with `cannot stat '*.log': No such file or directory`, because nothing in the directory matched and the command received the pattern itself.

Check whether the pattern matches anything. `compgen -G` prints the matches and exits `1` when there are none:

```console
$ compgen -G '*.log'
```

Bash passes an unmatched glob through unchanged by default. Make an unmatched glob an error instead:

```console
$ shopt -s failglob
```

Or make an unmatched glob expand to nothing:

```console
$ shopt -s nullglob
```

`nullglob` has its own risk: with no match, `ls *.log` becomes `ls` and lists the whole directory. Prefer `failglob` interactively and test for matches explicitly in scripts; [the Bash manual](/docs/bash/#loop-over-files-and-lines-safely) shows a loop that handles no matches.

### A Command Fails With `Argument list too long`

Symptom: `rm *.log`, `cp *.jpg <dir>/` or a similar command fails with `Argument list too long` in a directory that holds many files.

The shell expands the glob into one argument per file, and the kernel limits the total size of the arguments and environment passed to a new process. Print the limit in bytes:

```console
$ getconf ARG_MAX
```

Let `find` hand the files over in batches that fit, instead of expanding them all at once:

```console
$ find . -maxdepth 1 -name '*.log' -exec rm {} +
```

`xargs -0` with `find -print0` does the same, as shown in [Turn Input Into Arguments With `xargs`](#turn-input-into-arguments-with-xargs).

### `sudo` With a Redirect Fails With `Permission denied`

Symptom: `sudo echo 'x' > /etc/<file>` fails with `Permission denied`, although `sudo` works for other commands.

Your own shell opens the file before `sudo` starts, so the file is opened without root rights. Only `echo` runs as root. Let a command that runs as root open the file:

```console
$ echo 'x' | sudo tee /etc/<file> > /dev/null
```

Use `sudo tee -a` to append instead of overwriting.

### A Script Fails With `Permission denied` When You Run It

Symptom: `./deploy.sh` fails with `Permission denied`, and `$?` is `126`.

The likely causes, in order: the file has no execute permission, or the filesystem that holds it is mounted with `noexec`. Check the permission bits first; an `x` must appear in the user field, as in `-rwxr-xr-x`:

```console
$ ls -l deploy.sh
```

Add the execute bit:

```console
$ chmod +x deploy.sh
```

If the bit is set and the script still fails, check the mount options of the filesystem that holds it, and look for `noexec` in the output:

```console
$ findmnt -no OPTIONS -T deploy.sh
```

On a `noexec` filesystem, run the script through the interpreter instead, or move it to a filesystem that allows execution:

```console
$ bash deploy.sh
```

### A Command Is Not Found Although It Is Installed

Symptom: the shell prints `<cmd>: command not found` and `$?` is `127`, but you know the tool is installed. Often it works without `sudo` and fails with it.

The shell finds commands by searching the directories in `PATH`, in order. The likely causes: the tool's directory is not in your `PATH`, or `sudo` replaced your `PATH` with the fixed `secure_path` value from `/etc/sudoers`, which many distributions set. Ask the shell where it finds the command:

```console
$ command -v <cmd>
```

Print the directories the shell searches:

```console
$ echo "$PATH"
```

Print the `PATH` that `sudo` uses:

```console
$ sudo printenv PATH
```

Fix it by adding the tool's directory to `PATH` in your shell profile, or by calling the tool with its full path, for example `sudo /usr/local/bin/<cmd>`.

### `sed -i` Works on Linux but Fails on macOS

Symptom: `sed -i 's/foo/bar/' file.txt` works on Linux, and on macOS fails with an error such as `invalid command code f` or `command c expects \ followed by text`. The reverse case, `sed -i '' ...` on Linux, fails with `can't read s/foo/bar/: No such file or directory`.

BSD `sed` requires an argument after `-i`, so it takes your script as the backup suffix and your file name as the script; the error quotes the file name's first letter as a command. GNU `sed` reads `-i ''` as no suffix followed by an empty script. Run `sed --version` to see which one you have: GNU prints a version, and BSD rejects the option. Supply a suffix, which both accept:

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

`ssh` reads stdin to forward it to the remote command, and inside the loop stdin is `hosts.txt`. The first `ssh` reads the rest of the list, so `read` finds nothing left. Any command that reads stdin (`ssh`, `ffmpeg`, a tool that prompts) does the same. Tell `ssh` not to read stdin:

```console
$ while read -r host; do ssh -n "$host" uptime; done < hosts.txt
```

For any other command, redirect its stdin from `/dev/null` inside the loop.

### A Script Fails With `$'\r': command not found`

Symptom: a script that looks correct fails with `$'\r': command not found`, or `bad interpreter: /bin/bash^M`.

The file has Windows line endings (carriage return plus line feed), usually from an editor or a copy through a Windows machine. Bash treats the carriage return as part of each command. Confirm it; `file` reports `with CRLF line terminators`:

```console
$ file deploy.sh
```

Strip the carriage returns into a new file:

```console
$ tr -d '\r' < deploy.sh > deploy-unix.sh
```

Then move `deploy-unix.sh` over the original and run `chmod +x` on it, because the new file does not keep the execute bit. Set your editor and Git (`core.autocrlf`, or a `.gitattributes` entry such as `*.sh text eol=lf`) to keep shell scripts in Unix line endings; [the Git manual](/docs/git/) covers Git configuration.

### `uniq` Leaves Duplicates in the Output

Symptom: `uniq` or `uniq -c` lists the same value on two or more lines.

The likely causes, in order: the input was not sorted, so the duplicates were not on adjacent lines; or the lines differ in characters you cannot see, such as a trailing space or a carriage return. Show the hidden characters: a carriage return appears as `^M` and the end of each line as `$`:

```console
$ cat -vet names.txt
```

Sort before `uniq`, and strip carriage returns with `tr -d '\r'` or trailing spaces with `sed 's/ *$//'` first.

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

### The Disk Is Full but `du` Does Not Add Up

Symptom: writes fail with `No space left on device`, but `df -h` shows free space, or `du` over the whole filesystem finds far less data than `df` reports as used.

The likely causes, in order. First, a process still holds a deleted file open: deleting a large log that a service is writing frees nothing until the service closes it, and `du` no longer sees the file. Second, the filesystem has run out of inodes, the per-file records, because of millions of small files, so it cannot create a file even with free blocks. Check the inodes; an `IUse%` of 100% confirms the second cause:

```console
$ df -i /var
```

List open files whose link count is below 1, which means they were deleted while still open. The `SIZE/OFF` column shows what each one holds:

```console
$ sudo lsof +L1
```

Restart the process that holds the deleted file, or have it reopen its logs, and the space returns. For inode exhaustion, find the directory with millions of entries, usually a cache, a mail queue or session files, and clean it out.

### zsh Says `no matches found`

Symptom: in zsh, the default shell on macOS, a command fails before it runs with `zsh: no matches found: https://example.com/api?page=2` or `no matches found: *.log`.

zsh treats `?`, `*` and `[` as filename patterns, and when a pattern matches no file, zsh stops with this error instead of passing the text on as Bash does. URLs with query strings, `find -name *.log` without quotes, and `scp host:/path/*.log` all trigger it. Quote the argument, which also protects a `&` in a URL from starting a background job:

```console
$ curl 'https://example.com/api?page=2&per_page=100'
```

### zsh Passes a Comment to the Command

Symptom: a command pasted into an interactive zsh session, such as `rm -rf build # clean up`, treats `#`, `clean` and `up` as extra arguments.

Interactive zsh does not treat `#` as the start of a comment unless the `interactivecomments` option is set. Scripts are not affected. Turn the option on for the current session, and add the same line to `~/.zshrc`:

```console
$ setopt interactivecomments
```

### A Loop in zsh Runs Once for a List of Words

Symptom: `hosts="web-1 web-2"; for h in $hosts; do ssh "$h" uptime; done` runs once, with `h` set to the whole string, in zsh, while the same line loops twice in Bash.

zsh does not split an unquoted variable on spaces. Store the list in an array, which works the same way in zsh and Bash:

```console
$ hosts=(web-1 web-2); for h in "${hosts[@]}"; do ssh -n "$h" uptime; done
```

In zsh alone, `${=hosts}` splits a string on demand.

### Linux `tar` Warns About `LIBARCHIVE.xattr` or Unpacks `._` Files

Symptom: extracting an archive made on a Mac prints `tar: Ignoring unknown extended header keyword 'LIBARCHIVE.xattr...'`, or leaves files named `._app.conf` next to the real ones.

The `tar` in macOS stored extended attributes, macOS file metadata, in the archive. Rebuild the archive on the Mac with them turned off:

```console
$ COPYFILE_DISABLE=1 tar --no-xattrs -czf app-backup.tar.gz app/
```

## Quick Reference

| Task | Command |
| --- | --- |
| Last exit status | `echo $?` |
| Every stage's status | `echo "${PIPESTATUS[@]}"` |
| Stdout and stderr to one file | `cmd > out.log 2>&1` or `cmd &> out.log` |
| See output and save it | `cmd 2>&1 \| tee out.log` |
| Write a root-owned file | `echo '<text>' \| sudo tee <file>` |
| Follow a rotating log | `tail -F app.log` |
| Follow a log, matching lines only | `tail -F app.log \| grep --line-buffered '<pattern>'` |
| Compare two command outputs | `diff <(cmd1) <(cmd2)` |
| Files older than 7 full days | `find . -type f -mtime +7` |
| Find and run in batches | `find . -name '*.sh' -exec chmod +x {} +` |
| Null-safe file list to a command | `find . -name '*.log' -print0 \| xargs -0 <cmd>` |
| Recursive search, file names only | `grep -rl '<pattern>' .` |
| Fixed-string search | `grep -F '<text>' <file>` |
| In-place edit, GNU and BSD | `sed -i.bak 's/a/b/g' <file>` |
| GNU or BSD tool | `sed --version` |
| Print columns | `awk '{print $1, $3}' <file>` |
| Sum a column | `awk -F, '{s += $2} END {print s}' <file>` |
| Most frequent values in field 1 | `cut -d' ' -f1 <file> \| sort \| uniq -c \| sort -rn \| head` |
| Sort by one numeric field | `sort -t: -k3,3n <file>` |
| Byte-order sort | `LC_ALL=C sort <file>` |
| Parallel runs | `xargs -P 4 -I{} <cmd> {} < list.txt` |
| Strip carriage returns | `tr -d '\r' < in > out` |
| Show hidden characters | `cat -vet <file>` |
| Where a command is found | `command -v <cmd>` |
| Argument size limit | `getconf ARG_MAX` |
| Script header | `set -euo pipefail` |
| Trace a script | `bash -x <script>` |
| Suspend, background, foreground | `Ctrl-Z`, `bg`, `fg` |
| Survive a hangup | `nohup <cmd> > out.log 2>&1 &` or `disown` |
| Skip a header line | `tail -n +2 <file>` |
| Files changed after a time | `find . -type f -newermt '2026-12-01 09:00'` |
| Live lines of a config file | `grep -vE '^[[:space:]]*(#\|$)' <file>` |
| Edit every file that matches | `grep -rl --null '<a>' . \| xargs -0 sed -i.bak 's/<a>/<b>/g'` |
| Print line N | `sed -n '42p' <file>` |
| Unified diff, directory diff | `diff -u a b`, `diff -rq dirA dirB` |
| Lines only in the first list | `comm -23 <(sort a) <(sort b)` |
| Create, list, extract an archive | `tar -czf x.tar.gz dir/`, `tar -tzf x.tar.gz`, `tar -xzf x.tar.gz -C <dir>` |
| Copy a tree over SSH | `tar -C <src> -cf - . \| ssh <host> 'tar -C <dest> -xf -'` |
| Clean archive from macOS | `COPYFILE_DISABLE=1 tar --no-xattrs -czf x.tar.gz dir/` |
| Checksum, verify a list | `sha256sum <file>`, `sha256sum -c SHA256SUMS` (macOS: `shasum -a 256`) |
| Decode base64 | `base64 -d < <file>` |
| Largest directories | `sudo du -xh -d 1 <dir> \| sort -h \| tail` |
| Deleted files still open | `sudo lsof +L1` |
| Inodes in use | `df -i <dir>` |
| Time limit | `timeout 30 <cmd>` (exit `124` on timeout) |
| Wait until ready | `until <check>; do sleep 2; done` |
| ISO 8601 UTC now | `date -u +%Y-%m-%dT%H:%M:%SZ` |
| Epoch to date | `date -u -d @<n>` (GNU), `date -u -r <n>` (BSD) |
| Quote URLs in zsh | `curl '<url>?a=1&b=2'` |

## Sources

- [GNU Bash Reference Manual](https://www.gnu.org/software/bash/manual/bash.html): redirection, quoting, `pipefail`, `set -e` exceptions, `set -x`, `PIPESTATUS`, `compgen`, `failglob` and `nullglob`, job control, and `SIGHUP` handling.
- [Bash 5.3 release announcement](https://lists.gnu.org/archive/html/bug-bash/2025-07/msg00005.html): Bash 5.3 release date.
- [GNU Coreutils Manual](https://www.gnu.org/software/coreutils/manual/coreutils.html): `sort` keys and locale, `uniq`, `cut`, `tr`, `tail -F`, `head`, `wc`, `cat -v`, `tee`; [release tarballs](https://ftp.gnu.org/gnu/coreutils/) for version 9.12.
- [GNU grep Manual](https://www.gnu.org/software/grep/manual/grep.html): options, exit status, `-P`, `--line-buffered`; [release tarballs](https://ftp.gnu.org/gnu/grep/) for version 3.12.
- [GNU sed Manual](https://www.gnu.org/software/sed/manual/sed.html): `-i`, addresses, and the `s` command; [release tarballs](https://ftp.gnu.org/gnu/sed/) for version 4.10.
- [GNU Awk User's Guide](https://www.gnu.org/software/gawk/manual/gawk.html): fields, patterns, `BEGIN` and `END`, arrays, and `--csv`; [release tarballs](https://ftp.gnu.org/gnu/gawk/) for version 5.4.2.
- [GNU Findutils Manual](https://www.gnu.org/software/findutils/manual/html_mono/find.html): `find` tests, `-mtime` rounding, `-delete`, `-exec ... +`, and `xargs`; [release tarballs](https://ftp.gnu.org/gnu/findutils/) for version 4.11.0.
- [POSIX exec](https://pubs.opengroup.org/onlinepubs/9799919799/functions/exec.html): the `ARG_MAX` limit on the size of arguments and environment, and the `E2BIG` error that the shell reports as `Argument list too long`; [POSIX getconf](https://pubs.opengroup.org/onlinepubs/9799919799/utilities/getconf.html) for reading system limits.
- [sudoers manual](https://www.sudo.ws/docs/man/sudoers.man/): the `secure_path` option.
- [OpenSSH ssh(1)](https://man.openbsd.org/ssh.1): the `-n` option.
- [ShellCheck](https://www.shellcheck.net/): static analysis for shell scripts.
- [GNU tar manual](https://www.gnu.org/software/tar/manual/tar.html): create, list and extract, `-C`, `--exclude` position, `--strip-components`, `--null -T`, `-O` and compression detection on extract.
- [libarchive bsdtar(1)](https://man.freebsd.org/cgi/man.cgi?query=bsdtar): the macOS `tar`, its `--no-xattrs` option and `--zstd`.
- [GNU Diffutils manual](https://www.gnu.org/software/diffutils/manual/diffutils.html): `diff -u`, `diff -r`, `cmp`, exit statuses and `patch`.
- [GNU Coreutils: sha2 utilities and base64](https://www.gnu.org/software/coreutils/manual/html_node/sha2-utilities.html): `sha256sum -c`, `--ignore-missing`, and the check-file format; [base64 invocation](https://www.gnu.org/software/coreutils/manual/html_node/base64-invocation.html) for `-w` and `-d`; [timeout invocation](https://www.gnu.org/software/coreutils/manual/html_node/timeout-invocation.html) for `-k` and exit status 124; [du invocation](https://www.gnu.org/software/coreutils/manual/html_node/du-invocation.html) for `-x`, `-d` and `--apparent-size`.
- [FreeBSD date(1)](https://man.freebsd.org/cgi/man.cgi?query=date) and [stat(1)](https://man.freebsd.org/cgi/man.cgi?query=stat): the BSD `-r`, `-j`, `-f`, `-v` and `stat -f` forms that macOS shares.
- [lsof manual page](https://github.com/lsof-org/lsof/blob/master/Lsof.8): `+L1` for files deleted while open, and `-t` for process IDs only.
- [zsh options](https://zsh.sourceforge.io/Doc/Release/Options.html): `NOMATCH`, `INTERACTIVE_COMMENTS` and `SH_WORD_SPLIT`.

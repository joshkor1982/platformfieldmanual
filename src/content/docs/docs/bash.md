---
title: "Bash Field Manual"
description: "Write Bash scripts that fail safely: strict mode and its traps, quoting, parameter expansion, arrays, functions, trap, getopts, ShellCheck, bats-core tests, and running a script as a Kubernetes Job, a CronJob or a Compose service."
sidebar:
  label: "Bash"
  order: 109
---

Download the [Bash PDF](/field-manuals/bash.pdf) for offline use, the [EPUB](/field-manuals/epub/bash.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#bash-field-manual).

## About This Manual

This manual covers Bash as a scripting language for platform work: strict mode, quoting, parameter expansion, arrays, functions, tests and arithmetic, loops, exit codes, `trap`, `getopts`, here-documents, subshells, reading input, portability, file descriptors, background jobs, `shopt` globbing, `printf`, ShellCheck, bats-core, and running a finished script on Kubernetes or Docker Compose. It also covers the interactive shell: history, aliases and finding out what a name runs. It is for an engineer who types commands at a prompt and now writes scripts that run with nobody watching. The commands a script calls (`find`, `grep`, `sed`, `awk`, `xargs`), pipes and redirection are in [the Shell and Coreutils manual](/docs/shell_coreutils/); read it first or alongside this one. To start a new script, read [Start Every Script in Strict Mode](#start-every-script-in-strict-mode) and [Quote Every Expansion](#quote-every-expansion). To fix a script that fails, go to [Failure Modes and Fixes](#failure-modes-and-fixes). To run a finished script once or on a schedule, go to [Deploy a Bash Script](#deploy-a-bash-script).

Everything was checked on 2026-12-12 against the GNU Bash Reference Manual and the projects' release notes. The manual was written against **Bash 5.3**, released 2025-07-05 and at patch level 5.3.20 when checked, with notes for the **Bash 3.2.57** that macOS ships as `/bin/bash`. Tooling covers **ShellCheck 0.12.0** (2026-12-02) and **bats-core 1.14.0** (2026-07-21), and the deploy examples pin the official `bash:5.3.20-alpine3.25` image.

## Bash Definition and Expansion Order

Bash is a shell: a program that reads commands, expands them, and runs them. A **script** is a file of those commands. Its first line, the **shebang**, names the interpreter:

```bash
#!/usr/bin/env bash
```

`/usr/bin/env bash` runs the first `bash` on `PATH`, which matters on macOS, where `/bin/bash` is the old 3.2 and a current Bash from Homebrew lives elsewhere. A script that starts with `#!/bin/sh` runs under whatever `/bin/sh` is on that machine. On Debian and Ubuntu that is dash, a small shell that follows POSIX (the standard that defines a portable `sh`) and has none of Bash's extra features, so Bash features in such a script break there.

One idea explains most Bash bugs: **expansion happens before the command runs**. Bash substitutes variables and command output, splits the result into words, expands wildcards against file names, and only then runs the command. If `$dir` holds `my files`, then `rm -r $dir` runs `rm` with two arguments, `my` and `files`. The command never sees your variable, only what expansion produced. The figure shows the same line expanded with and without quotes.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/bash-light.svg" alt="How Bash turns the script line rm -r $dir into arguments, where dir holds the text my files. 1: Bash substitutes the variable, giving rm -r my files. 2: because $dir was not quoted, Bash splits the result into words on the characters in IFS. 3: it matches any wildcard in the words against file names. 4: only then does rm run, and it receives two path arguments, my and files, so it tries to delete two wrong paths. If the line quotes the variable as &quot;$dir&quot;, Bash skips splitting and matching, and rm receives one path, my files." width="760" height="366" loading="lazy" />
  <img class="fig-d" src="/diagrams/bash-dark.svg" alt="" aria-hidden="true" width="760" height="366" loading="lazy" />
  <figcaption>Splitting and glob matching happen after substitution, so an unquoted variable can become several arguments before the command starts. Quoting the variable skips both steps.</figcaption>
</figure>

Use Bash to connect commands: run them in order, pass the output of one to the next, and act on whether each one succeeded. Once a script needs real data structures, JSON handling beyond a `jq` call ([the jq and yq manual](/docs/jq_yq/)), or more than a few hundred lines, move it to Python or Go.

## Start Every Script in Strict Mode

By default, Bash keeps running after a command fails, expands a misspelled variable to nothing, and reports success for a pipeline whose early commands failed. The examples in this manual start with these two lines to catch several of those mistakes:

```bash
#!/usr/bin/env bash
set -euo pipefail
```

Each flag changes one default, and each has limits. Understand the exceptions below and handle expected failures explicitly; these options do not replace an error-handling design.

Every command returns an **exit status**, a number from 0 to 255: 0 means success, and anything else means failure. **`set -e`** (long name `errexit`) exits the script when a command returns a non-zero status, so a failed `cd` does not leave the next line running in the wrong directory. Bash ignores a failure in these places:

- A command tested by `if`, `while` or `until`, or negated with `!`, never triggers an exit.
- In `a && b` or `a || b`, only the last command can trigger an exit.
- A function called from such a test runs **with errexit off for its whole body**. `deploy || echo "deploy failed"` runs every line of `deploy`, even after one fails.
- `local var=$(cmd)` and `export var=$(cmd)` return the status of `local` or `export`, so a failing `cmd` is ignored. Plain `var=$(cmd)` does exit.
- Command substitutions do not inherit `-e` unless you set `shopt -s inherit_errexit` (Bash 4.4 and later).
- `((count++))` returns status 1 when the value was 0, so on Bash 4.1 and later the first increment of a counter that starts at 0 stops the script. Write `count=$((count + 1))`.

Here `f` keeps running after `false`, and `f failed` never prints:

```console
$ bash -c 'set -e; f() { false; echo "still running"; }; f || echo "f failed"'
still running
```

A function also returns the status of its last command. A function that ends in `[[ test ]] && action` returns 1 when the test is false, and the caller exits:

```bash
check() {
  [[ -n ${DEBUG:-} ]] && echo "debug on"
}
check   # exits the script when DEBUG is empty
```

Use `if` for conditional actions. Treat `set -e` as a backup that catches the failures you did not plan for, not as your error handling; [Handle Errors and Exit Codes](#handle-errors-and-exit-codes) covers the failures you expect.

**`set -u`** (long name `nounset`) makes expanding an unset variable an error, which turns a typo such as `$hostnmae` into a clear failure. It does not catch a variable set to the empty string. Give optional variables an explicit default: `${DEBUG:-}`. On Bash before 4.4, including macOS `/bin/bash`, `"${arr[@]}"` on an empty array also fails with `unbound variable`.

**`set -o pipefail`** makes a pipeline fail when any command in it fails, not only the last. It has a side effect. A command that stops reading early, such as `grep -q`, closes the pipe. The command still writing to the pipe then receives `SIGPIPE` (the signal for writing to a closed pipe) and exits with status 141, so the pipeline fails even though the match was found:

```console
$ bash -c 'set -o pipefail; yes | grep -q y; echo "status=$?"'
status=141
```

Capture the output in a variable first, then test the variable, for example `units=$(systemctl list-units)` followed by `[[ $units == *nginx* ]]`. ShellCheck 0.12.0 warns about this pattern as SC2337.

Try strict mode on an existing script before you add the line to it. Options given to `bash` apply to the whole script, so you see which line would stop it:

```console
$ bash -euo pipefail script.sh
```

Give a script execute permission, so you can run it as `./script.sh` and its shebang picks the interpreter:

```console
$ chmod +x script.sh
```

List every `set -o` option and whether it is on in the current shell, to check what a sourced file or your profile turned on:

```console
$ set -o
```

## Quote Every Expansion

Strict mode stops a script that fails; quoting stops one that succeeds at the wrong thing. In ordinary command arguments, Bash splits an **unquoted** parameter or command substitution on the characters in `IFS`, the internal field separator variable (space, tab and newline by default), and then expands any `*`, `?` or `[` in the pieces against file names. Double quotes turn both steps off and still expand variables. Assignment values, such as `x=$value`, and the inside of `[[ ]]` follow different rules, covered below. [The Shell and Coreutils manual](/docs/shell_coreutils/#quoting-rules) covers the quote types; this section covers scripts.

Quote every variable and command substitution in arguments unless you deliberately need splitting or pattern matching. `--` ends option parsing, so a file named `-rf` is not read as flags:

```bash
cp -- "$src" "$dest/"
```

`"$@"` expands to all of a script's or function's arguments, each kept as one word. `"$*"` joins them into one string, and unquoted `$*` splits them again:

```console
$ show() { printf '[%s]' "$@"; echo; }; set -- "a b" c; show "$@"; show "$*"; show $*
[a b][c]
[a b c]
[a][b][c]
```

Build a command line in an array, never in a string, which loses the boundaries between arguments when it expands:

```bash
args=(--silent --fail --max-time 5)
if [[ -n ${TOKEN:-} ]]; then
  args+=(--header "Authorization: Bearer $TOKEN")
fi
curl "${args[@]}" "$url"
```

Never rebuild a command with `eval`: anything in the text, including a file name someone else chose, becomes code.

## Transform Values With Parameter Expansion

Parameter expansion changes a value without starting another process, and replaces most calls to `sed`, `basename` and `dirname` inside scripts.

| Form | Result |
| --- | --- |
| `${var:-default}` | `default` when `var` is unset or empty |
| `${var:=default}` | Same, and also assigns it to `var` |
| `${var:?message}` | Exits with `message` when `var` is unset or empty |
| `${var:+alt}` | `alt` when `var` is set and not empty |
| `${#var}` | Length in characters |
| `${var#pat}`, `${var##pat}` | Remove the shortest or longest match from the front |
| `${var%pat}`, `${var%%pat}` | Remove the shortest or longest match from the end |
| `${var/old/new}`, `${var//old/new}` | Replace the first or every match |
| `${var:offset:length}` | Substring |
| `${var^^}`, `${var,,}` | Uppercase, lowercase (Bash 4.0 and later) |

Without the colon, `${var-default}` tests only for unset. The patterns are shell wildcards, not regular expressions:

```console
$ path=/srv/backups/db-2026-12-12.tar.gz; echo "${path##*/} ${path%/*} ${path%%.*}"
db-2026-12-12.tar.gz /srv/backups /srv/backups/db-2026-12-12
```

Require a value before a destructive command. If `backup_dir` is empty, `rm -rf -- "$backup_dir/old"` deletes `/old`. With `:?`, the script exits with the message instead. This command deletes the `old` directory under `$backup_dir`:

```bash
rm -rf -- "${backup_dir:?backup_dir is not set}/old"
```

### Try Each Expansion at the Prompt

Each line below runs as written at a Bash prompt, so you can check an expansion before you put it in a script.

Use a default when a variable is unset or empty, the usual way to give an optional setting a value:

```console
$ echo "${LOG_LEVEL:-info}"
```

Stop with a message when a required value is empty. In a script, this ends the script before the value is used:

```console
$ backup_dir=; echo "${backup_dir:?backup_dir is not set}"
```

Print the length of a value, to check a limit such as the 63 characters of a Kubernetes name:

```console
$ s=example.test; echo "${#s}"
```

Take part of a value by offset and length, here the version number without its leading `v`:

```console
$ v=v1.28.3; echo "${v:1:4}"
```

Replace every match in a value, here every hyphen with an underscore to build an environment variable name:

```console
$ v=a-b-c; echo "${v//-/_}"
```

Change a value to uppercase or lowercase, to compare input without caring about case (Bash 4.0 and later):

```console
$ env=Prod; echo "${env^^} ${env,,}"
```

Expand the variable whose name another variable holds, which is called indirect expansion:

```console
$ name=HOME; echo "${!name}"
```

Print a value quoted so that it can be pasted back into a shell as one word, to log a command line that contains spaces or quotes (Bash 4.4 and later):

```console
$ v="a b'c"; echo "${v@Q}"
```

Set a variable for one command only. The child process sees it, and your shell keeps its old value:

```console
$ LOG_LEVEL=debug bash -c 'echo "$LOG_LEVEL"'
```

## Store Lists in Arrays

Arrays hold lists of hosts, files and arguments without the splitting problems of space-separated strings. An **indexed array** is numbered from 0:

```bash
hosts=(web-1 web-2 "db 1")
hosts+=(cache-1)
echo "${hosts[0]} ${#hosts[@]}"
for h in "${hosts[@]}"; do echo "$h"; done
```

Always expand the whole array as `"${hosts[@]}"`, which keeps `db 1` as one element. Read a file into an array, one line per element, with `mapfile -t hosts < hosts.txt` (Bash 4.0 and later).

An **associative array** maps string keys to values (Bash 4.0 and later). Declare it with `declare -A` first. Without the declaration, Bash creates an indexed array and treats the keys as arithmetic: unset names collapse to index 0 without `set -u`, names of existing variables select other indices, and under `set -u` an unset name stops the script with `unbound variable`:

```bash
declare -A port=([http]=80 [https]=443)
port[ssh]=22
for name in "${!port[@]}"; do
  printf '%s=%s\n' "$name" "${port[$name]}"
done
```

`"${!port[@]}"` lists the keys in no guaranteed order. `[[ -v port[ssh] ]]` tests whether a key exists (Bash 4.3 and later).

### Work With Arrays at the Prompt

These one-liners show each array operation on its own, so you can check the result before you rely on it in a script.

Create an array and print how many elements it holds. The quoted `"db 1"` stays one element:

```console
$ hosts=(web-1 web-2 "db 1"); echo "${#hosts[@]}"
```

Append an element and loop over the whole array, one element per pass:

```console
$ hosts+=(cache-1); for h in "${hosts[@]}"; do echo "$h"; done
```

Take a slice: two elements starting at index 1:

```console
$ echo "${hosts[@]:1:2}"
```

Print the last element with a negative index (Bash 4.3 and later):

```console
$ echo "${hosts[-1]}"
```

Read a file into an array, one line per element, without splitting lines on spaces (Bash 4.0 and later):

```console
$ mapfile -t hosts < hosts.txt
```

Read a command's output into an array, here the names of the pods in the current namespace:

```console
$ mapfile -t pods < <(kubectl get pods -o name)
```

Split a comma-separated string into an array. Setting `IFS` in front of `read` changes it for that command only:

```console
$ IFS=, read -r -a parts <<< "a,b,c"; declare -p parts
```

Join an array into one string with a comma between elements. The subshell keeps the changed `IFS` from leaking into your shell:

```console
$ (IFS=,; echo "${hosts[*]}")
```

Create an associative array and print each key with its value:

```console
$ declare -A port=([http]=80 [https]=443); for k in "${!port[@]}"; do echo "$k=${port[$k]}"; done
```

Test whether a key exists before you read it, so `set -u` does not stop the script (Bash 4.3 and later):

```console
$ [[ -v port[https] ]] && echo "https is set"
```

Expand an array that may be empty without an `unbound variable` error under `set -u` on Bash before 4.4:

```console
$ set -u; arr=(); echo "[${arr[@]+"${arr[@]}"}]"; set +u
```

## Write Functions With Local Scope

A function takes arguments as `$1`, `$2` and `"$@"`, like a script, and returns a status from 0 to 255. Variables are global unless declared `local`, and a called function sees its caller's locals, so declare every variable a function uses:

```bash
backup_file() {
  local src=$1
  local dest_dir=${2:-/var/backups}
  local stamp
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  cp -- "$src" "$dest_dir/${src##*/}.$stamp"
}
```

`stamp` is declared on one line and assigned on the next, because `local stamp=$(date ...)` would hide the status of `date`. ShellCheck reports that as SC2155.

A function returns data by printing it, and the caller captures the output:

```bash
config_path() {
  printf '%s/%s.conf\n' "${CONFIG_DIR:-/etc/app}" "$1"
}
path=$(config_path web)
```

`return` ends a function; `exit` ends the script. Send messages meant for people to standard error (stderr), the second output stream, so they never mix with the data a caller captures from standard output (stdout). Most scripts define these two helpers first:

```bash
log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }
die() { log "error: $*"; exit 1; }
```

Define a function at the prompt and call it, to try one before you add it to a script:

```console
$ greet() { local name=${1:-world}; echo "hello $name"; }; greet ops
```

Print a function's definition as Bash sees it, to check what a sourced library or your profile defined:

```console
$ declare -f greet
```

Export a function so that child Bash processes, such as `bash -c` or `xargs` running `bash`, can call it:

```console
$ export -f greet; bash -c 'greet child'
```

Print the line, function and file that called the current function. `caller` is the start of a stack trace in an error handler:

```console
$ f() { caller 0; }; g() { f; }; g
```

## Test Conditions and Do Arithmetic

`if` runs any command and branches on its exit status, so `if grep -q '^ERROR' app.log; then` needs no brackets. For strings and files, use Bash's `[[ ]]`, which does not split its variables or expand wildcards in them, and supports `&&`, `||`, patterns and regular expressions. The older `[ ]` is a plain command that needs every variable quoted; keep it for POSIX `sh`.

| Test | True when |
| --- | --- |
| `[[ -z $s ]]`, `[[ -n $s ]]` | String is empty, not empty |
| `[[ $a == "$b" ]]` | Strings are equal (quoted right side compares literally) |
| `[[ $a == web-* ]]` | `$a` matches the wildcard pattern |
| `[[ $a =~ ^v[0-9]+$ ]]` | `$a` matches the extended regular expression |
| `[[ -f $p ]]`, `-d`, `-e` | Regular file, directory, exists |
| `[[ -r $p ]]`, `-w`, `-x`, `-s` | Readable, writable, executable, not empty |
| `[[ -v name ]]` | Variable is set (Bash 4.2 and later) |

After a successful `=~`, the match and its groups are in `BASH_REMATCH`. Leave the regular expression unquoted, because a quoted right side matches as a literal string. [The Regex manual](/docs/regex/) covers the syntax.

Compare numbers with `(( ))`, where variable names need no `$`:

```bash
if (( attempts >= max_attempts )); then
  die "gave up after $attempts attempts"
fi
```

Arithmetic is integer only, and a leading zero means octal (base 8), so `08` from `date +%m` fails with `value too great for base`. Force base 10:

```console
$ m=08; echo $(( 10#$m + 1 ))
9
```

Branch on a value with `case`, which matches wildcard patterns:

```bash
case $env in
  prod | production) replicas=3 ;;
  staging) replicas=2 ;;
  *) replicas=1 ;;
esac
```

Each test below runs at the prompt and prints a word only when the test is true.

Test whether a regular file exists:

```console
$ [[ -f hosts.txt ]] && echo "file exists"
```

Test whether a variable is empty or unset, with a default that keeps `set -u` quiet:

```console
$ [[ -z ${TOKEN:-} ]] && echo "TOKEN is empty"
```

Match a value against a wildcard pattern. The right side is not quoted, so `*` is a pattern, not a literal star:

```console
$ host=web-3; [[ $host == web-* ]] && echo "web tier"
```

Match a regular expression and use the captured groups from `BASH_REMATCH`, here the major and minor parts of a version:

```console
$ [[ v1.28.3 =~ ^v([0-9]+)\.([0-9]+) ]] && echo "${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
```

Compare numbers in `(( ))`, where `>` means greater than, not redirection:

```console
$ free_gb=12; (( free_gb < 20 )) && echo "low disk"
```

Check that the shell runs as root before a step that needs it. `EUID` is the effective user ID, and root is 0:

```console
$ (( EUID == 0 )) || echo "run this as root"
```

Branch on a value with `case` on one line, each pattern ending in `;;`:

```console
$ env=prod; case $env in prod) echo 3 ;; staging) echo 2 ;; *) echo 1 ;; esac
```

Do integer arithmetic. `/` drops the remainder, `%` gives it, and `**` is a power:

```console
$ echo $(( 7 / 2 )) $(( 7 % 2 )) $(( 2 ** 10 ))
```

Convert a hexadecimal value to decimal with a base prefix:

```console
$ echo $(( 16#ff ))
```

Measure how long a step takes with `SECONDS`, which counts seconds since the shell started:

```console
$ start=$SECONDS; sleep 2; echo "took $(( SECONDS - start ))s"
```

## Loop Over Files and Lines Safely

A bad loop repeats its mistake for every item. Two rules cover most cases: let the shell expand **globs** (wildcard patterns such as `*.log`) instead of parsing the output of `ls`, and read lines with `read -r`.

Loop over matching files with a glob, with `nullglob` set so that no matches means no iterations instead of one pass over the literal pattern:

```bash
shopt -s nullglob
for f in /var/log/app/*.log; do
  gzip -- "$f"
done
```

`for f in $(ls *.log)` splits names on spaces and breaks them. For subdirectories, set `shopt -s globstar` (Bash 4.0 and later) and use `**/*.log`, or use `find` with null-separated names:

```bash
while IFS= read -r -d '' f; do
  sha256sum -- "$f"
done < <(find /srv/data -type f -name '*.tar.gz' -print0)
```

Process substitution keeps the loop's variables, but a failure of `find` does not become the loop's exit status, even under `set -euo pipefail`. When the script needs the complete list, write it to a file in the private temporary directory that [Clean Up With `trap`](#clean-up-with-trap) creates as `$workdir`, check the status of `find`, then read the file:

```bash
if find /srv/data -type f -name '*.tar.gz' -print0 > "$workdir/files"; then
  while IFS= read -r -d '' f; do
    sha256sum -- "$f"
  done < "$workdir/files"
else
  die "cannot enumerate backup files"
fi
```

Read a file line by line. `IFS=` keeps leading spaces, `-r` keeps backslashes, and `|| [[ -n $line ]]` handles a last line with no newline:

```bash
while IFS= read -r line || [[ -n $line ]]; do
  printf 'got: %s\n' "$line"
done < input.txt
```

Feed a loop from a file or from process substitution, `< <(cmd)`, which hands the loop a command's output as if it were a file. Do not feed it from a pipe. Each command in a pipeline runs in a **subshell**, a copy of the shell, so variables set inside `cmd | while ...` are lost when the loop ends:

```console
$ count=0; printf 'a\nb\n' | while read -r l; do count=$((count + 1)); done; echo "$count"
0
```

The same loop written `while ...; done < <(printf 'a\nb\n')` prints 2. [Know When You Are in a Subshell](#know-when-you-are-in-a-subshell) lists every place Bash starts one. When a command inside the loop also reads stdin, such as `ssh`, see [the Shell and Coreutils manual](/docs/shell_coreutils/#a-loop-over-hosts-stops-after-the-first-one).

The same loops fit on one line at the prompt, which is how you run them once by hand.

Loop over a range of numbers with brace expansion:

```console
$ for i in {1..5}; do echo "node-$i"; done
```

Loop with a C-style counter, when the limit is in a variable. Brace expansion cannot use a variable:

```console
$ n=3; for (( i = 0; i < n; i++ )); do echo "$i"; done
```

Loop over matching files, with no pass at all when nothing matches:

```console
$ shopt -s nullglob; for f in *.log; do gzip -- "$f"; done
```

Loop over files in every subfolder with `**` (Bash 4.0 and later):

```console
$ shopt -s globstar; for f in **/*.yaml; do echo "$f"; done
```

Read a file line by line, keeping spaces and backslashes:

```console
$ while IFS= read -r line; do printf '%s\n' "$line"; done < hosts.txt
```

Split each line into fields on a separator, here the name and user ID from `/etc/passwd`. `_` takes the fields you skip:

```console
$ while IFS=: read -r user _ uid _; do echo "$user $uid"; done < /etc/passwd
```

Loop over file names from `find` safely, including names with spaces or newlines:

```console
$ while IFS= read -r -d '' f; do echo "$f"; done < <(find . -type f -name '*.conf' -print0)
```

Feed a loop with process substitution, so a counter set inside it keeps its value after `done`. This prints 2, where the pipe version above prints 0:

```console
$ count=0; while read -r _; do count=$((count + 1)); done < <(printf 'a\nb\n'); echo "$count"
```

## Handle Errors and Exit Codes

Strict mode catches the failures you did not plan for. This section handles the failures you expect. [The Shell and Coreutils manual](/docs/shell_coreutils/#exit-codes) lists what common exit statuses mean. Give your scripts a small, documented set so that cron and Kubernetes can react: 0 for success, 1 for "ran and found a problem", 2 for a usage error.

Test a command in `if` rather than reading `$?` later, after another command may have replaced it:

```bash
if ! curl --silent --fail --output /dev/null "$url"; then
  die "health check failed for $url"
fi
```

Allow an expected failure on purpose, and only that failure. `grep -c` exits 1 when it counts zero matches and 2 when it cannot read the file. Appending `|| true` hides both, so a missing log looks like a clean one. Accept status 1 and keep read errors fatal:

```bash
if errors=$(grep -c ERROR app.log); then
  :
else
  status=$?
  (( status == 1 )) || die "cannot count errors in app.log (grep status $status)"
fi
```

To find which line failed in a long script, add an **ERR trap**, a command Bash runs whenever a command fails in a way that would trigger `set -e`. (The next section covers `trap`.) `set -E` makes functions inherit it:

```bash
set -Eeuo pipefail
trap 'echo "error: line $LINENO: $BASH_COMMAND exited $?" >&2' ERR
```

If line 5 of the script runs `false` inside a function, the trap prints `error: line 5: false exited 1` and the script exits with status 1.

Save a command's status in a variable on the very next line, before another command replaces `$?`:

```console
$ grep -q ERROR app.log; status=$?; echo "grep returned $status"
```

Try the ERR trap on one line to see what it reports. The `\$` keeps `LINENO` and `BASH_COMMAND` from expanding until the trap runs:

```console
$ bash -c 'set -Ee; trap "echo \"error: line \$LINENO: \$BASH_COMMAND\" >&2" ERR; true; false'
```

Turn an exit status above 128 into the name of the signal that ended the process, here 143:

```console
$ kill -l 143
```

## Clean Up With `trap`

A script that creates temporary files or takes a lock must undo that however it ends. A **signal** is a notice the kernel sends to a process: Ctrl-C sends `SIGINT`, and `SIGTERM` is the standard request to stop. `trap` runs a command when the shell receives a signal or exits. The `EXIT` trap runs on every exit: normal completion, `exit`, a `set -e` failure, and termination by `SIGINT` or `SIGTERM`. Nothing runs on `SIGKILL`, which ends the process at once.

Create a private working directory and remove it on exit:

```bash
workdir=$(mktemp -d)
cleanup() {
  rm -rf -- "$workdir"
}
trap cleanup EXIT
```

`mktemp -d` creates a directory with an unpredictable name that only you can read; never build temporary names from `$$` in a shared `/tmp`. Set the trap right after creating the resource, and use a function or single quotes so variables expand when the trap runs.

Try the cleanup pattern on one line. The directory exists while the command runs and is gone after it exits, however it exits:

```console
$ bash -c 'd=$(mktemp -d); trap "rm -rf -- \"$d\"" EXIT; touch "$d/work"; echo "working in $d"'
```

Create a temporary file from a template in `TMPDIR`, or in `/tmp` when it is unset. The `X` characters become random letters, and only you can read the file:

```console
$ mktemp "${TMPDIR:-/tmp}/report.XXXXXX"
```

A process killed by a signal exits with 128 plus the signal number: 130 for `SIGINT` (Ctrl-C), 137 for `SIGKILL`, 143 for `SIGTERM`. Kubernetes and Docker stop a container with `SIGTERM`, then `SIGKILL` after a grace period. A Bash script running as the container's first process (process ID 1, or PID 1) ignores `SIGTERM` unless it traps it, and Bash runs a trap only after the current foreground command finishes. To stop promptly, trap the signal and wait on background work, because `wait` returns as soon as a trapped signal arrives:

```bash
trap 'exit 0' TERM INT
sleep 300 &
wait $!
```

## Retry and Wait With a Deadline

Platform scripts wait on other things: a service that takes a few seconds to start, a network call that fails now and then, a machine coming back from a reboot. A retry hides a passing failure, and a deadline turns an endless wait into a clear error. Every wait needs both.

This function runs a command up to a set number of times, doubling the pause after each failure, and returns the command's last status when every attempt fails, so `set -e` or an `if` sees the failure:

```bash
retry() {
  local attempts=$1 delay=$2
  shift 2
  local n=1
  until "$@"; do
    local status=$?
    if (( n >= attempts )); then
      log "giving up after $n attempts: $*"
      return "$status"
    fi
    log "attempt $n failed with status $status, retrying in ${delay}s"
    sleep "$delay"
    n=$((n + 1))
    delay=$((delay * 2))
  done
}

retry 5 2 curl --silent --fail --output /dev/null https://example.com/health
```

`"$@"` keeps each argument of the command whole, so arguments with spaces survive. `local status=$?` comes first inside the loop body, before any other command replaces `$?`.

This function waits for a TCP port to accept connections, up to a deadline in seconds. `SECONDS` is a Bash variable that counts the seconds since the shell started, so the loop needs no external clock. Opening `/dev/tcp/<host>/<port>` makes Bash itself connect to that port; it is a Bash feature, not a real file, and dash and zsh do not have it:

```bash
wait_for_port() {
  local host=$1 port=$2 limit=${3:-60}
  local deadline=$((SECONDS + limit))
  until (exec 3<>"/dev/tcp/$host/$port") 2>/dev/null; do
    if (( SECONDS >= deadline )); then
      log "timed out after ${limit}s waiting for $host:$port"
      return 1
    fi
    sleep 1
  done
}

wait_for_port 127.0.0.1 5432 30
```

The connection opens in a subshell, `( ... )`, so the file descriptor closes when the subshell exits. At the prompt, the same check with the `timeout` command waits up to 30 seconds for a port and exits `124` if it never opens:

```console
$ timeout 30 bash -c 'until (exec 3<>/dev/tcp/127.0.0.1/8080) 2>/dev/null; do sleep 1; done'
```

[The Shell and Coreutils manual](/docs/shell_coreutils/#run-commands-with-a-time-limit-and-retry) has the one-line forms of these waits with `curl`, `nc` and `ping`.

## Parse Arguments With `getopts`

This section puts the earlier sections together in one complete script. A script with options needs named flags, a help message and clear errors. `getopts` is a **builtin**, a command built into the shell (POSIX `sh` has it too), that parses short options such as `-f file -v`.

The option string lists the accepted letters; a letter followed by `:` takes a value, delivered in `OPTARG`. A leading `:` turns on silent mode, in which `getopts` sets the option variable to `:` for a missing value and `?` for an unknown option, and you print the errors. After the loop, `shift $((OPTIND - 1))` leaves the remaining arguments in `"$@"`.

This script checks that every URL in a list answers. Save it as `scripts/check-endpoints.sh`:

```bash
#!/usr/bin/env bash
# check-endpoints.sh: check that every URL in a list answers.
# Exit status: 0 all answered, 1 at least one failed, 2 usage error.
set -euo pipefail

timeout=5
verbose=0
url_file=""

usage() {
  cat <<USAGE
Usage: ${0##*/} -f <url-file> [-t <seconds>] [-v]

Check every URL in <url-file>, one per line. Blank lines and
text after # are ignored.

  -f <url-file>  file of URLs to check (required)
  -t <seconds>   timeout for each request (default: ${timeout})
  -v             print every result, not only failures
  -h             show this help
USAGE
}

log() {
  printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2
}

die() {
  log "error: $*"
  exit 2
}

probe() {
  local url=$1
  if command -v curl >/dev/null 2>&1; then
    curl --silent --fail --output /dev/null --max-time "$timeout" "$url"
  else
    wget -q -T "$timeout" -O /dev/null "$url"
  fi
}

while getopts ':f:t:vh' opt; do
  case $opt in
    f) url_file=$OPTARG ;;
    t) timeout=$OPTARG ;;
    v) verbose=1 ;;
    h) usage; exit 0 ;;
    :) die "option -$OPTARG needs a value" ;;
    *) die "unknown option -$OPTARG" ;;
  esac
done
shift $((OPTIND - 1))

if [[ -z $url_file ]]; then
  usage >&2
  exit 2
fi
[[ -r $url_file ]] || die "cannot read $url_file"
[[ $timeout =~ ^[0-9]+$ ]] || die "timeout must be whole seconds: $timeout"

failed=()
checked=0
while IFS= read -r line || [[ -n $line ]]; do
  line=${line%%#*}
  line=${line//[[:space:]]/}
  [[ -n $line ]] || continue
  checked=$((checked + 1))
  if probe "$line"; then
    if ((verbose)); then
      log "ok $line"
    fi
  else
    log "FAIL $line"
    failed+=("$line")
  fi
done <"$url_file"

log "checked=$checked failed=${#failed[@]}"
((${#failed[@]} == 0))
```

Some choices are deliberate. `probe` prefers `curl` and falls back to `wget`, so the script runs on a laptop and in an Alpine Linux image, which has only the BusyBox `wget`. (Alpine is a small distribution common in container images; BusyBox is one small program that provides its basic commands.) `${line//[[:space:]]/}` also strips the carriage return a Windows editor leaves. `if ((verbose))` avoids `((verbose)) && log`, which would return 1. The last line is the exit status. The script uses no Bash 4 features, so it runs on macOS `/bin/bash`.

Save the list of URLs as `scripts/urls.txt`:

```text
# Endpoints to check, one per line.
https://example.com/
https://example.org/
```

Run the script with every result printed:

```console
$ bash scripts/check-endpoints.sh -v -f scripts/urls.txt
```

Each line goes to stderr and starts with a UTC timestamp. When both URLs answer, you see one `ok` line per URL, then `checked=2 failed=0`, and the exit status is 0. Check the status with `echo $?` right after the run.

`getopts` handles only single letters. For long options such as `--file`, loop with `while (( $# ))`, `case "$1"` and `shift`.

Watch `getopts` parse a command line at the prompt. `set --` sets the positional arguments it reads:

```console
$ set -- -v -f urls.txt; while getopts ':f:v' opt; do echo "$opt ${OPTARG:-}"; done
```

## Feed Text With Here-Documents

The `usage` function uses a **here-document**: text fed to a command's standard input (stdin), ending at a line that holds only the delimiter. With an unquoted delimiter (`<<EOF`), variables and `$(...)` expand inside; with a quoted one (`<<'EOF'`), the text passes through exactly, which is what you want when writing out a file that contains `$`. `<<-` strips leading **tab** characters, not spaces, so editors that turn tabs into spaces break it.

Write a configuration file with values from variables:

```bash
cat > "$workdir/app.conf" <<EOF
listen = ${LISTEN_ADDR:-127.0.0.1:8080}
log_level = ${LOG_LEVEL:-info}
EOF
```

A **here-string**, `<<<`, feeds one string to stdin without a pipe, so it runs in the current shell:

```bash
read -r major minor _ <<< "${version//./ }"
```

## Run a Local Script on a Remote Host

Here-documents and standard input also carry whole scripts to other machines. You often need to run a check or a fix on a host where the script is not installed. `bash -s` reads the script from standard input, and `ssh` passes your local standard input to the remote command, so the script runs there without being copied first. [The SSH manual](/docs/ssh/) covers connecting and keys.

Run a local script on a remote host:

```console
$ ssh <user>@<host> 'bash -s' < check-disk.sh
```

Pass arguments to the script. Everything after `--` becomes `$1`, `$2` and so on inside it:

```console
$ ssh <user>@<host> 'bash -s -- -v /var' < check-disk.sh
```

Run the script as root. The script itself is standard input, so `sudo` cannot read a password from it; `-n` makes `sudo` fail at once instead of waiting for a password that never comes, which works when the remote account may run `sudo` without one:

```console
$ ssh <user>@<host> 'sudo -n bash -s' < check-disk.sh
```

Send a few commands without a script file. The quoted `'EOF'` stops your local shell from expanding `$` in the block, so every expansion happens on the remote host:

```console
$ ssh <user>@<host> bash -s <<'EOF'
set -euo pipefail
df -h /
systemctl is-active nginx
EOF
```

With an unquoted `EOF`, variables in the block expand on your machine before the text is sent, which is what you want only when you mean to send local values.

## Know When You Are in a Subshell

A variable that loses its value after a pipe is the most common subshell problem. A **subshell** is a copy of the shell that runs as a separate process; it starts with copies of every variable, and its changes are discarded when it exits. These run in a subshell:

- `( commands )` and `$(commands)`.
- Every command in a pipeline, except the last one when a script sets `shopt -s lastpipe` (Bash 4.2 and later).
- A background job, `cmd &`.

Use one on purpose to change directory for a few commands without affecting the script: `(cd "$build_dir" && make)`. Braces, `{ cmd1; cmd2; }`, group commands in the current shell instead.

**Process substitution**, `<(cmd)`, hands a command's output to another command as a file name; [the Shell and Coreutils manual](/docs/shell_coreutils/#process-substitution) covers it. Bash 5.3 adds `${ cmd; }`, a command substitution that runs in the current shell without forking; scripts that must run on older Bash cannot use it.

## Read Input Safely

Scripts read from arguments, the environment and stdin. Treat all three as untrusted and validate before use.

Read a secret without echoing it, then print the newline the user's Enter did not:

```bash
read -r -s -p "Token: " token; echo
```

Add `-t 30` to `read` to give up after 30 seconds instead of waiting forever when nobody answers.

Validate against what you expect with an allow-list pattern, which is safer than stripping bad characters:

```bash
[[ ${#ns} -le 63 && $ns =~ ^[a-z0-9]([-a-z0-9]*[a-z0-9])?$ ]] || die "not a valid namespace: $ns"
```

The test applies the Kubernetes rules for a namespace name: at most 63 characters, lowercase letters, digits and hyphens, starting and ending with a letter or digit. It checks syntax only; it does not prove that the namespace exists or that the caller may use it.

Pass secrets to commands through files or stdin, never as arguments, which other users can read in the process list. [The Secrets manual](/docs/secrets/) covers where secrets should come from.

## Stay Portable Across Bash Versions and `sh`

Outside your own machine, a script can run under dash as `/bin/sh` in Debian-based images, BusyBox `sh` in Alpine images, or Bash 3.2 on a Mac. Choose a target and write the shebang to match.

A script that needs Bash says `#!/usr/bin/env bash`, and its image must include Bash; Alpine does not by default. A script for any POSIX `sh` gives up `[[ ]]`, arrays, process substitution, `{1..5}` and `&>`. POSIX.1-2024 added `set -o pipefail`, but older `sh` implementations, including the dash on many current systems, reject it with `Illegal option -o pipefail`.

| Feature | Minimum Bash |
| --- | --- |
| `+=` on strings and arrays | 3.1 |
| `declare -A`, `mapfile`, `${var^^}`, `globstar` | 4.0 |
| `[[ ]]` and `(( ))` honor `set -e` | 4.1 |
| `[[ -v name ]]`, `shopt -s lastpipe` | 4.2 |
| Namerefs (`declare -n`), `wait -n`, `[[ -v arr[key] ]]` | 4.3 |
| Empty `"${arr[@]}"` under `set -u`, `inherit_errexit`, `${var@Q}` | 4.4 |
| `EPOCHSECONDS`, `EPOCHREALTIME` | 5.0 |
| `${ cmd; }` command substitution, `GLOBSORT` | 5.3 |

On a Mac, install a current Bash with `brew install bash` and keep the `env` shebang so it is found first. Test against the old version by running a script with `/bin/bash` explicitly, or in the official image with `docker run --rm -v "$PWD:/w" bash:3.2 bash /w/script.sh`. Check the version from inside a script that depends on a feature:

```bash
if (( BASH_VERSINFO[0] < 4 )); then
  echo "this script needs bash 4 or later" >&2
  exit 1
fi
```

Print the version of the Bash you are running, to check it against this table:

```console
$ echo "$BASH_VERSION"
```

Differences between GNU and BSD commands are in [the Shell and Coreutils manual](/docs/shell_coreutils/#sed--i-works-on-linux-but-fails-on-macos).

Run a script under the Bash 3.2 that macOS ships, in the official image, to catch Bash 4 features before a Mac user does:

```console
$ docker run --rm -v "$PWD:/w" bash:3.2 bash /w/script.sh
```

## Redirect Output and File Descriptors

Every process starts with three open files: standard input (file descriptor 0), standard output (1) and standard error (2). Redirection points them somewhere else. [The Shell and Coreutils manual](/docs/shell_coreutils/) covers the portable `> file 2>&1` forms; these are the Bash forms you meet in scripts.

Send standard output and standard error to one file with Bash's short form, which `sh` does not support:

```console
$ ./build.sh &> build.log
```

Print a message to standard error, so it reaches the person running the script and stays out of the data a caller captures:

```console
$ echo "error: bad input" >&2
```

Feed one string to a command's standard input with a here-string, here to split a version into parts without a pipe or a subshell:

```console
$ version=1.28.3; read -r major minor _ <<< "${version//./ }"; echo "$major $minor"
```

Open file descriptor 3 for appending to a log, write to it, and close it again. A script opens it once at the top and writes `>&3` wherever it logs:

```console
$ exec 3>> run.log; echo "step 1 done" >&3; exec 3>&-
```

Stop `>` from overwriting an existing file in this shell, which protects you from a typo that would empty a file. `>|` still overwrites on purpose:

```console
$ set -o noclobber
```

## Run Jobs in the Background

A **job** is a command the shell started and still tracks. Background jobs let one shell run several commands at once, and `wait` collects their results. The interactive commands `fg`, `bg` and `disown` work on job numbers such as `%1`.

Start a command in the background and print its process ID, which `$!` holds until the next background command:

```console
$ sleep 300 & echo "started $!"
```

List the shell's jobs with their process IDs and states:

```console
$ jobs -l
```

Bring job 1 to the foreground, so it reads from the terminal and Ctrl-C stops it:

```console
$ fg %1
```

Resume a job you stopped with Ctrl-Z, running it in the background:

```console
$ bg %1
```

Remove job 1 from the shell's job table, so closing the terminal does not send it `SIGHUP` and stop it:

```console
$ disown %1
```

Wait for one background process and get its exit status, which a bare `wait` with no arguments does not report:

```console
$ sleep 1 & pid=$!; wait "$pid"; echo "status $?"
```

Wait for whichever background job finishes first and get its status (Bash 4.3 and later):

```console
$ (sleep 1; exit 3) & (sleep 2) & wait -n; echo "first finished with $?"
```

Compress every log file in parallel, never more than four at a time. `jobs -rp` lists the running jobs, and `wait -n` frees a slot:

```console
$ for f in *.log; do gzip -- "$f" & (( $(jobs -rp | wc -l) >= 4 )) && wait -n; done; wait
```

Run a command on many hosts in parallel, up to four at once, with `xargs -P`. `ssh -n` keeps each connection from reading standard input, which parallel jobs must not share:

```console
$ xargs -P 4 -I{} ssh -n {} uptime < hosts.txt
```

## Use the Interactive Shell

The same Bash that runs scripts is the prompt you type at. History, aliases and command lookup make that prompt faster and show you what a name runs.

### Reuse Commands From History

Show the last 20 commands with their history numbers:

```console
$ history 20
```

Show history with the date and time each command ran. Put the `HISTTIMEFORMAT` setting in your profile to keep it on:

```console
$ HISTTIMEFORMAT='%F %T ' history 10
```

Run the previous command again as root, when it failed with `Permission denied`:

```console
$ sudo !!
```

Reuse the last argument of the previous command, such as the folder you just created:

```console
$ cd !$
```

Run the previous command again with one string replaced, such as a different host name:

```console
$ fc -s web-1=web-2
```

Keep duplicate commands out of history, along with any command you start with a space, so a one-off command you do not want kept never reaches the history file:

```console
$ export HISTCONTROL=ignoreboth
```

Write this session's new commands to the history file now, instead of when the shell exits, so another terminal can see them:

```console
$ history -a
```

### Define Aliases and Load Profile Files

Define an alias, a short name for a longer command, for this shell:

```console
$ alias k=kubectl
```

Remove an alias, when it hides a command you want to run directly:

```console
$ unalias k
```

Load your profile again after you edit it, so the current shell picks up new aliases and functions:

```console
$ source ~/.bashrc
```

Load a file of shared functions into the current shell or script. `source` runs the file in the current shell, so its functions and variables stay defined:

```console
$ source lib/common.sh
```

Start a shell that reads no profile or rc file, to find out whether your profile causes a problem:

```console
$ bash --norc --noprofile
```

### Find Out What a Name Runs

Print only the kind of a name: `alias`, `function`, `builtin`, `keyword` or `file`:

```console
$ type -t cd
```

Run the real command and skip an alias or function with the same name:

```console
$ command ls
```

List the paths Bash remembered for commands it already ran. Bash runs the remembered path even after you install a newer copy elsewhere on `PATH`:

```console
$ hash
```

Forget every remembered path, after you install or move a program and Bash still runs the old one:

```console
$ hash -r
```

Fail early with a clear message when a script needs a tool that is not installed:

```console
$ command -v jq >/dev/null 2>&1 || echo "jq is required" >&2
```

List every command, function, alias and builtin whose name starts with a prefix, the same list Tab completion uses:

```console
$ compgen -c kube
```

Print the help for a Bash builtin, which has no manual page of its own:

```console
$ help trap
```

## Control Globbing With `shopt`

`shopt` turns Bash's optional behaviors on and off, and several of them change how wildcards match. Set them near the top of a script, on their own lines, because some must be on before Bash reads the lines that use them.

Turn on extended patterns such as `!(pattern)`, `+(pattern)` and `@(a|b)`. Run it on its own line: Bash reads a whole line before running it, so a pattern on the same line as `shopt -s extglob` is a syntax error:

```console
$ shopt -s extglob
```

List everything in the folder except log files, with the extended pattern `!(...)`. Check the list before you pass the same pattern to `rm`:

```console
$ ls -d !(*.log)
```

Make wildcards include file names that start with a dot, which `*` skips by default:

```console
$ shopt -s dotglob
```

Make a pattern that matches nothing an error instead of passing the literal pattern to the command:

```console
$ shopt -s failglob
```

Check whether an option is on, without printing anything, for use in a test:

```console
$ shopt -q extglob && echo "extglob is on"
```

Create several folders in one command with brace expansion, which Bash expands before any file is matched:

```console
$ mkdir -p logs/{app,db,web}
```

Copy a file to a backup next to it. `app.conf{,.bak}` expands to `app.conf app.conf.bak`:

```console
$ cp app.conf{,.bak}
```

## Format Output With `printf`

`printf` prints exactly what its format says, the same on every system, while `echo` handles backslashes and options differently between shells. Use it for any output a person or a program reads.

Print aligned columns. `%-10s` pads a string to 10 characters on the left, and the format repeats for each extra pair of arguments:

```console
$ printf '%-10s %5s\n' NAME PORT web 80 db 5432
```

Pad a number with zeros, for file names that sort in order:

```console
$ printf '%03d\n' 7
```

Print the current time without starting `date`. `%(...)T` takes a `strftime` format, and `-1` means now (Bash 4.2 and later):

```console
$ printf '%(%Y-%m-%dT%H:%M:%S)T\n' -1
```

Store formatted output in a variable without a subshell, here a date stamp for a file name:

```console
$ printf -v stamp '%(%Y%m%d)T' -1; echo "backup-$stamp.tar.gz"
```

Print the current Unix time from a Bash variable, with no external command (Bash 5.0 and later):

```console
$ echo "$EPOCHSECONDS"
```

## Trace and Inspect a Script

When a script misbehaves, look at what it does before you change it. These commands show a script's structure, each command as it runs, and the exact contents of a variable.

Check a script for syntax errors without running any of it. `-n` reads and parses the file and reports the first error with its line number:

```console
$ bash -n script.sh
```

Trace every command with the file name and line number in front of it. Bash prints the `PS4` prompt before each traced command, and the default `+ ` does not say where the command came from:

```console
$ PS4='+ ${BASH_SOURCE}:${LINENO}: ' bash -x script.sh
```

Save the trace to a file and keep the script's normal output on the terminal. The trace goes to standard error, along with the script's own error messages:

```console
$ bash -x script.sh 2> trace.log
```

To trace only the part of a script you suspect, turn tracing on and off around it:

```bash
set -x
rsync -a -- "$src/" "$dest/"
set +x
```

Show a variable exactly, including an array's elements and an associative array's keys. `declare -p` prints the variable as the Bash code that would recreate it:

```console
$ declare -p hosts
```

Show hidden characters in a value, such as a trailing carriage return or a tab. `%q` prints the value quoted so that every character is visible:

```console
$ printf '%q\n' "$line"
```

Find out what a name runs: an alias, a function, a builtin or a file on `PATH`, in the order Bash would try them:

```console
$ type -a ls
```

Reproduce the bare environment that cron and some CI runners give a script. `env -i` starts the script with no inherited variables except those you set:

```console
$ env -i PATH=/usr/bin:/bin bash script.sh
```

Trace commands in the current shell, then turn tracing off again, to see how Bash expands a line before it runs:

```console
$ set -x; echo "${HOME%/*}"; set +x
```

Print each line of a script as Bash reads it, before expansion, which shows where a quoting or here-document problem starts:

```console
$ bash -v script.sh
```

Send the trace to its own file through file descriptor 4, so it does not mix with the script's error messages (Bash 4.1 and later):

```console
$ BASH_XTRACEFD=4 bash -x script.sh 4> trace.log
```

Print how deep in subshells a command runs. `0` is the main shell, and each `( )`, pipe stage or `$( )` adds one:

```console
$ echo "$BASH_SUBSHELL"; ( echo "$BASH_SUBSHELL" )
```

## Lint Every Script With ShellCheck

Quoting bugs pass review because the script works in the one test its author ran. To **lint** a script is to check it for likely bugs without running it. ShellCheck is the standard linter for shell scripts: it reports each problem with a code, such as SC2086, and a wiki page explaining it.

Install it with `sudo apt install shellcheck` or `brew install shellcheck`; distribution packages may lag the current release. Check a script; no output and exit status 0 mean no findings:

```console
$ shellcheck scripts/check-endpoints.sh
```

Run the pinned official image to get the same version everywhere, including continuous integration (CI) jobs:

```console
$ docker run --rm -v "$PWD:/mnt" koalaman/shellcheck:v0.12.0 scripts/check-endpoints.sh
```

Follow the files a script loads with `source` or `.`, so ShellCheck checks the variables and functions they define instead of reporting them as missing:

```console
$ shellcheck -x scripts/check-endpoints.sh
```

Report only warnings and errors, skipping style and information notes, which is a sensible first gate for an older code base:

```console
$ shellcheck -S warning scripts/*.sh
```

Check a script written for POSIX `sh` against the rules of `sh`, not Bash:

```console
$ shellcheck --shell=sh install.sh
```

Lint every shell script under the current directory. `-print0` and `xargs -0` keep file names with spaces whole:

```console
$ find . -name '*.sh' -type f -print0 | xargs -0 shellcheck
```

Count findings by code across a set of scripts, to see which mistakes a code base makes most. `-f gcc` prints one finding per line:

```console
$ shellcheck -f gcc scripts/*.sh | grep -oE 'SC[0-9]+' | sort | uniq -c | sort -rn
```

ShellCheck can write the fixes it knows, such as adding quotes, as a patch. The next command changes the script in place; commit or copy it first and review the diff afterward:

```console
$ shellcheck -f diff scripts/check-endpoints.sh | patch -p1
```

| Code | Meaning | Fix |
| --- | --- | --- |
| SC2086 | Unquoted variable will split and glob | `"$var"` |
| SC2046 | Unquoted `$(...)` will split and glob | Quote it, or read into an array |
| SC2155 | `local x=$(cmd)` hides the exit status | Declare, then assign |
| SC2164 | `cd` without handling failure | `cd dir \|\| exit` |
| SC2337 | `grep -q` in a pipeline under `pipefail` | Capture output first |

Silence one finding with a directive on the line above it, and say why:

```bash
# shellcheck disable=SC2086  # $opts is meant to split into flags
tool $opts
```

Put project-wide settings, such as `external-sources=true`, in a `.shellcheckrc` at the repository root, and fail the build on findings; [the Pipelines manual](/docs/pipelines/) shows how to add the job.

## Test Scripts With `bats-core`

ShellCheck finds likely bugs in how a script is written; tests show that it does the right thing. bats-core runs test files in which each test is a Bash block marked `@test`, and a test passes when every command in it succeeds.

Install it with Homebrew; on Linux use the distribution's `bats` package, the `install.sh` in the `v1.14.0` release, or the `bats/bats:1.14.0` image:

```console
$ brew install bats-core
```

The main helper is `run`: it runs a command, stores its exit status in `$status` and its combined stdout and stderr in `$output`, and never fails the test itself, so you assert afterward. `setup` runs before every test, and `$BATS_TEST_TMPDIR` is a fresh directory per test.

This file tests the endpoint script without the network. `setup` puts a fake `curl` first on `PATH` that fails for any URL containing `down`, a technique called **stubbing**. Save it as `test/check-endpoints.bats`:

```bash
#!/usr/bin/env bats

setup() {
  SCRIPT="$BATS_TEST_DIRNAME/../scripts/check-endpoints.sh"
  # Put a fake curl first on PATH: it fails for any URL containing "down".
  mkdir -p "$BATS_TEST_TMPDIR/bin"
  cat >"$BATS_TEST_TMPDIR/bin/curl" <<'STUB'
#!/usr/bin/env bash
for arg in "$@"; do
  [[ $arg == *down* ]] && exit 22
done
exit 0
STUB
  chmod +x "$BATS_TEST_TMPDIR/bin/curl"
  PATH="$BATS_TEST_TMPDIR/bin:$PATH"
}

@test "prints usage and exits 2 without -f" {
  run bash "$SCRIPT"
  [ "$status" -eq 2 ]
  [[ $output == *Usage:* ]]
}

@test "exits 0 when every URL answers, skipping comments and blanks" {
  printf 'https://a.example.com\n# a comment\n\nhttps://b.example.com\n' >"$BATS_TEST_TMPDIR/urls.txt"
  run bash "$SCRIPT" -f "$BATS_TEST_TMPDIR/urls.txt"
  [ "$status" -eq 0 ]
  [[ $output == *"checked=2 failed=0"* ]]
}

@test "exits 1 and names the URL that failed" {
  printf 'https://up.example.com\nhttps://down.example.com' >"$BATS_TEST_TMPDIR/urls.txt"
  run bash "$SCRIPT" -f "$BATS_TEST_TMPDIR/urls.txt"
  [ "$status" -eq 1 ]
  [[ $output == *"FAIL https://down.example.com"* ]]
}
```

The third test's list has no final newline, which proves the `|| [[ -n $line ]]` guard works. Run every test file in the directory:

```console
$ bats test/
1..3
ok 1 prints usage and exits 2 without -f
ok 2 exits 0 when every URL answers, skipping comments and blanks
ok 3 exits 1 and names the URL that failed
```

Run only the tests whose names match a regular expression, while you work on one behavior:

```console
$ bats -f 'URL that failed' test/
```

Print the captured `$output` of every failing test, so you see what the script said without adding `echo` lines to the test:

```console
$ bats --print-output-on-failure test/
```

Add the time each test took, to find the slow ones:

```console
$ bats -T test/
```

Write a JUnit XML report for a CI system to display, alongside the normal output. The report directory must exist:

```console
$ bats --report-formatter junit --output reports/ test/
```

Two 1.14.0 changes affect older suites. `run` now honors `set -e` inside the functions it calls, so a function that used to carry on past a failure now stops. And `bats` fails when it finds no tests, unless you pass `--allow-empty-suite`. [The Testing manual](/docs/testing/) covers where script tests fit in a test strategy.

## Deploy a Bash Script

A tested script still needs somewhere to run: a Kubernetes **Job** for a one-off run, a **CronJob** for a schedule, or a Docker Compose service on one host. Helm does not apply, because a script has no chart of its own; a chart you already maintain can carry the same Job and ConfigMap as templates, as [the Helm manual](/docs/helm/) shows.

The examples run `check-endpoints.sh` in the official `bash:5.3.20-alpine3.25` image, which has Bash and BusyBox `wget`. The script is mounted from a **ConfigMap**, a Kubernetes object that holds text files, so the image stays pinned and the script changes without a build.

### On Kubernetes With Manifests

Create a namespace:

```console
$ kubectl create namespace ops-scripts
```

Store the script and its URL list in a ConfigMap. When either file changes, rerun the command with `--dry-run=client -o yaml | kubectl apply -f -` appended:

```console
$ kubectl create configmap check-endpoints -n ops-scripts --from-file=scripts/check-endpoints.sh --from-file=scripts/urls.txt
```

Save this Job as `job.yaml`. It runs the script once:

```yaml
apiVersion: batch/v1
kind: Job
metadata:
  name: check-endpoints
  namespace: ops-scripts
spec:
  # Retry a failed pod twice, then mark the Job failed.
  backoffLimit: 2
  # Stop the whole Job after five minutes, retries included.
  activeDeadlineSeconds: 300
  # Delete the finished Job and its pods after an hour.
  ttlSecondsAfterFinished: 3600
  template:
    metadata:
      labels:
        app.kubernetes.io/name: check-endpoints
    spec:
      restartPolicy: Never
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        # 65534 is the "nobody" user in the image.
        runAsUser: 65534
        runAsGroup: 65534
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: check
          image: bash:5.3.20-alpine3.25
          command: ["bash", "/scripts/check-endpoints.sh"]
          args: ["-f", "/scripts/urls.txt", "-v"]
          resources:
            requests:
              cpu: 50m
              memory: 32Mi
            limits:
              memory: 64Mi
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          volumeMounts:
            - name: scripts
              mountPath: /scripts
              readOnly: true
      volumes:
        - name: scripts
          configMap:
            name: check-endpoints
```

The settings that matter for a script:

- `command` runs `bash` with the script as its argument, because ConfigMap files are mounted with mode `0644` and cannot be executed directly.
- The script's exit status decides the outcome: 0 completes the Job, anything else is a failure. `backoffLimit` sets how many retries a failure gets, with a growing delay between them; the default of 6 is too many for a check that fails the same way each time.
- `restartPolicy: Never` starts a new pod per retry, keeping every attempt's logs, and `activeDeadlineSeconds` stops a hung run.
- The security context runs as a non-root user with a read-only root filesystem and no Linux capabilities. A script that needs scratch space should mount an `emptyDir` volume at `/tmp`.

Apply the Job:

```console
$ kubectl apply -f job.yaml
```

Wait for it to finish:

```console
$ kubectl wait -n ops-scripts --for=condition=complete job/check-endpoints --timeout=120s
```

Read the script's output:

```console
$ kubectl logs -n ops-scripts job/check-endpoints
```

To run on a schedule, wrap the same pod template in a CronJob. Save this as `cronjob.yaml`:

```yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: check-endpoints
  namespace: ops-scripts
spec:
  # Every 15 minutes.
  schedule: "*/15 * * * *"
  timeZone: "Etc/UTC"
  # Skip a run while the previous one is still going.
  concurrencyPolicy: Forbid
  # Skip a run that could not start within five minutes.
  startingDeadlineSeconds: 300
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      backoffLimit: 2
      activeDeadlineSeconds: 300
      template:
        metadata:
          labels:
            app.kubernetes.io/name: check-endpoints
        spec:
          restartPolicy: Never
          automountServiceAccountToken: false
          securityContext:
            runAsNonRoot: true
            runAsUser: 65534
            runAsGroup: 65534
            seccompProfile:
              type: RuntimeDefault
          containers:
            - name: check
              image: bash:5.3.20-alpine3.25
              command: ["bash", "/scripts/check-endpoints.sh"]
              args: ["-f", "/scripts/urls.txt"]
              resources:
                requests:
                  cpu: 50m
                  memory: 32Mi
                limits:
                  memory: 64Mi
              securityContext:
                allowPrivilegeEscalation: false
                readOnlyRootFilesystem: true
                capabilities:
                  drop: ["ALL"]
              volumeMounts:
                - name: scripts
                  mountPath: /scripts
                  readOnly: true
          volumes:
            - name: scripts
              configMap:
                name: check-endpoints
```

`concurrencyPolicy` decides what happens when a run is due while the last is still going. The default, `Allow`, starts another, so two copies can work on the same data at once; `Forbid` skips the new run; `Replace` stops the old one. Use `Forbid` for any script that is not safe to run twice at once. Without `timeZone`, the schedule follows the controller's local time zone.

Apply the CronJob:

```console
$ kubectl apply -f cronjob.yaml
```

Start one run now to test it, instead of waiting for the schedule:

```console
$ kubectl create job -n ops-scripts --from=cronjob/check-endpoints check-endpoints-manual
```

List the CronJob and the Jobs it created:

```console
$ kubectl get cronjob,jobs -n ops-scripts
```

[The Kubernetes manual](/docs/kubernetes/) covers Jobs, pod security and resources in depth.

### With Docker Compose

On one host, run the script as a long-lived service that repeats the check. Save this as `compose.yaml` next to the `scripts` directory:

```yaml
services:
  check-endpoints:
    image: bash:5.3.20-alpine3.25
    user: "65534:65534"
    read_only: true
    tmpfs:
      - /tmp
    volumes:
      - ./scripts:/scripts:ro
    # $$ writes a literal $ past Compose's own variable interpolation.
    command:
      - bash
      - -c
      - |
        trap 'exit 0' TERM INT
        while true; do
          if bash /scripts/check-endpoints.sh -f /scripts/urls.txt; then
            touch /tmp/last-ok
          fi
          sleep 300 &
          wait $$!
        done
    healthcheck:
      test:
        - CMD
        - bash
        - -c
        - >-
          [[ -e /tmp/last-ok ]] &&
          (( EPOCHSECONDS - $$(stat -c %Y /tmp/last-ok) < 900 ))
      interval: 60s
      timeout: 5s
      retries: 1
      start_period: 30s
    restart: unless-stopped
```

The loop checks every five minutes and touches `/tmp/last-ok` after each success; the health check reports unhealthy when that file is missing or older than 15 minutes. The `trap` stops the loop promptly while it waits on the background `sleep`. During an endpoint check, Bash defers the trap until the foreground script finishes, so a stop can take as long as the slowest check. Set the service's `stop_grace_period` longer than the maximum check duration, or run the checker in the background and forward the signal to it, if shutdown must be bounded. The script keeps no state, so it needs no named volume, and `/tmp` is an in-memory `tmpfs` because the root filesystem is read-only.

Validate the file:

```console
$ docker compose config --quiet
```

Start the service:

```console
$ docker compose up -d
```

Check that it is running and, after the first interval, healthy:

```console
$ docker compose ps
```

Read the script's output:

```console
$ docker compose logs check-endpoints
```

These steps are a lab starting point. For production, ship the script in a versioned image so you know which version ran, alert on failed Jobs instead of reading logs, and mount credentials from Kubernetes Secrets as files, as [the Secrets manual](/docs/secrets/) describes. [The Docker manual](/docs/docker/) covers Compose health checks.

## Failure Modes and Fixes

Each entry below is named by what you see. It gives the likely causes, the command that tells them apart, and the fix.

### Running `./script.sh` Fails With `Permission denied`

Symptom: `bash: ./script.sh: Permission denied` (zsh prints `zsh: permission denied: ./script.sh`), and the exit status is 126.

Causes, most likely first: the file has no execute permission, often after a copy, a download or a Git checkout that did not record the mode; or the file sits on a filesystem mounted with `noexec`, which some systems use for `/tmp`. List the file's permissions. In a mode such as `-rwxr-xr-x`, the `x` in the first `rwx` group means the owner can run the file:

```console
$ ls -l script.sh
```

If the `x` is there, show the mount options of the filesystem that holds the file and look for `noexec`. `findmnt` is a Linux command; on macOS, run `mount` and find the line for that filesystem:

```console
$ findmnt -T script.sh -o TARGET,OPTIONS
```

Fix a missing permission with `chmod +x script.sh`, and record it in Git with `git update-index --chmod=+x script.sh` so the next checkout keeps it. On a `noexec` filesystem, run the script through the interpreter, `bash script.sh`, or move it.

### Script Fails With `$'\r': command not found`

Symptom: a script that looks correct fails with `$'\r': command not found`, `bad interpreter`, or `cd` reports a directory that exists as missing.

The file has Windows line endings: each line ends with a carriage return (`\r`) before the newline, and Bash treats the carriage return as part of the command. [The Shell and Coreutils manual](/docs/shell_coreutils/#a-script-fails-with-r-command-not-found) shows how to strip them and how to set Git to keep scripts in Unix line endings.

### Script Works by Hand but Fails in Cron

Symptom: the script runs from your terminal, but from cron it reports `command not found`, cannot find its files, or does nothing.

Causes, most likely first: cron's `PATH` is minimal (typically `/usr/bin:/bin`); cron starts in your home directory; cron does not read your shell profile; the crontab line runs the script with `sh`; or an unescaped `%` in the line became a newline. Capture cron's environment with a temporary crontab line:

```text
* * * * * env > /tmp/cron-env.txt 2>&1
```

Then reproduce the failure at your prompt by running the script with only cron's `PATH` and from your home directory:

```console
$ cd ~ && env -i HOME="$HOME" PATH=/usr/bin:/bin /bin/sh -c '/opt/scripts/job.sh'
```

Fix it in the script: set `PATH` near the top, `cd "$(dirname "$0")"` before using relative paths, keep the Bash shebang, and log output with `>> /var/log/job.log 2>&1`. For new scheduled work, a systemd timer ([the Linux and systemd manual](/docs/linux_systemd/)) or a CronJob records failures for you.

### Script Stops Partway Through With No Error Message

Symptom: the script exits non-zero and prints nothing about why.

`set -e` stopped it at a quiet failure: a `grep` that matched nothing, `((count++))` at zero, or a function ending in a false `[[ ]] && ...`. Trace each command as it runs; the last one printed is the command that failed:

```console
$ bash -x scripts/check-endpoints.sh -f scripts/urls.txt
```

Add the ERR trap from [Handle Errors and Exit Codes](#handle-errors-and-exit-codes) so future failures name their line.

### A File Name With Spaces Becomes Two Arguments

Symptom: a command reports `No such file or directory` for pieces of one name, such as `my` and `files` for a directory called `my files`.

An expansion is not quoted, so Bash split the value on spaces before the command ran. ShellCheck names the line, usually as SC2086 or SC2046:

```console
$ shellcheck script.sh
```

Put double quotes around the variable or command substitution, as [Quote Every Expansion](#quote-every-expansion) shows: `rm -r -- "$dir"`.

### A Variable Set in a `while` Loop Loses Its Value After `done`

Symptom: a counter or list that the loop fills is back to its old value after `done`.

The loop is fed by a pipe, `cmd | while ...`, so it ran in a subshell and its changes were discarded. To confirm, print `$BASH_SUBSHELL` inside the loop: `1` or more means a subshell, `0` means the current shell. Feed the loop with process substitution instead, `while ...; done < <(cmd)`, as [Loop Over Files and Lines Safely](#loop-over-files-and-lines-safely) shows.

### A Pipeline Fails With Status 141

Symptom: under `set -o pipefail`, a pipeline such as `cmd | grep -q pattern` fails with status 141, or the script stops there, even though the pattern is in the output.

`grep -q` (or `head`) stopped reading early, and the command writing to it was ended by `SIGPIPE`. The `PIPESTATUS` array holds the exit status of every command in the last pipeline. Run the pipeline on its own in Bash, with your commands in place of `yes | grep -q y`, and print the array:

```console
$ bash -c 'yes | grep -q y; echo "${PIPESTATUS[@]}"'
141 0
```

The output `141 0`, a `141` for the writer and `0` for the reader, confirms it. Capture the output in a variable first and test the variable, as [Start Every Script in Strict Mode](#start-every-script-in-strict-mode) shows.

### An Empty Array Fails With `unbound variable`

Symptom: the script works on Linux but fails on a Mac or in an old image with `arr[@]: unbound variable`.

Bash before 4.4 treats an empty array as unset under `set -u`. Check which Bash ran it with `bash --version`. Run a current Bash, or guard the expansion with `${arr[@]+"${arr[@]}"}`, which expands to nothing for an empty array.

### Bash Syntax Fails With `invalid option` or `"(" unexpected`

Symptom: `declare -A` fails with `invalid option`, `${var^^}` with `bad substitution`, or the first array or `[[ ]]` with `Syntax error: "(" unexpected` or `[[: not found`.

The first two mean Bash 3.2 ran the script; the last two mean dash or BusyBox `sh` ran it. Check the shebang and how the script was started, because `sh script.sh` ignores the shebang. Use `#!/usr/bin/env bash` and run it as `./script.sh` or `bash script.sh`, or rewrite it for POSIX `sh` and lint with `shellcheck --shell=sh`.

### The Job Pod Fails With `permission denied`

Symptom: the pod shows `StartError`, and its events report `exec: "/scripts/check-endpoints.sh": permission denied`.

The container command is the script path, and ConfigMap files are not executable. Read the events:

```console
$ kubectl describe pod -n ops-scripts -l job-name=check-endpoints
```

Run the script through the interpreter, `command: ["bash", "/scripts/check-endpoints.sh"]`, as the manifests above do.

### Reapplying the Job Fails With `field is immutable`

Symptom: `kubectl apply -f job.yaml` after an edit fails with `The Job "check-endpoints" is invalid: spec.template: Invalid value: ... field is immutable`.

A Job's pod template cannot change once the Job exists. Delete the old Job and its pods, then apply again:

```console
$ kubectl delete job -n ops-scripts check-endpoints
```

For repeated work, use the CronJob; each new run uses its current template.

### Scheduled Runs Overlap

Symptom: two copies of a scheduled script run at once and corrupt each other's output.

Runs take longer than the interval, and `concurrencyPolicy` is the default `Allow`. Compare run durations with the schedule:

```console
$ kubectl get jobs -n ops-scripts
```

Set `concurrencyPolicy: Forbid` and bound each run with `activeDeadlineSeconds`. Under plain cron, take a lock: `flock -n /run/lock/job.lock /opt/scripts/job.sh` exits at once while another copy holds it. `flock` is part of util-linux, so it is on Linux hosts but not on macOS. Use the same command in the crontab line:

```console
$ flock -n /run/lock/job.lock /opt/scripts/job.sh
```

## Quick Reference

| Task | Syntax |
| --- | --- |
| Script header | `#!/usr/bin/env bash` then `set -euo pipefail` |
| Make a script executable | `chmod +x script.sh` |
| Trace execution | `bash -x script.sh` |
| Status of each pipeline command | `echo "${PIPESTATUS[@]}"` |
| Default, required value | `${VAR:-default}`, `${VAR:?message}` |
| Pass all arguments through | `"$@"` |
| Build a command safely | `args=(...); cmd "${args[@]}"` |
| Numeric and regex tests | `(( a > b ))`, `[[ $s =~ ^v[0-9]+$ ]]` |
| Read lines safely | `while IFS= read -r line \|\| [[ -n $line ]]; do ...; done < file` |
| Null-safe `find` loop | `while IFS= read -r -d '' f; do ...; done < <(find ... -print0)` |
| Temporary directory | `d=$(mktemp -d); trap 'rm -rf -- "$d"' EXIT` |
| Report the failing line | `set -E; trap '... $LINENO ...' ERR` |
| Stop promptly on `SIGTERM` | `trap 'exit 0' TERM; sleep N & wait $!` |
| Parse options | `while getopts ':f:v' opt; do case $opt in ...; esac; done` |
| Lint, test | `shellcheck script.sh`, `bats test/` |
| Run once on Kubernetes | `kubectl apply -f job.yaml` |
| Trigger a CronJob now | `kubectl create job --from=cronjob/<name> <name>-manual` |
| Syntax check only | `bash -n script.sh` |
| Trace with file and line | `PS4='+ ${BASH_SOURCE}:${LINENO}: ' bash -x script.sh` |
| Show a variable exactly | `declare -p var`, `printf '%q\n' "$var"` |
| Cron-like environment | `env -i PATH=/usr/bin:/bin bash script.sh` |
| Retry with backoff | `retry 5 2 <cmd>` (function in [Retry and Wait With a Deadline](#retry-and-wait-with-a-deadline)) |
| Wait for a TCP port | `timeout 30 bash -c 'until (exec 3<>/dev/tcp/<host>/<port>) 2>/dev/null; do sleep 1; done'` |
| Run a local script remotely | `ssh <host> 'bash -s -- <args>' < script.sh` |
| Lint, following `source` | `shellcheck -x script.sh` |
| Warnings and errors only | `shellcheck -S warning *.sh` |
| Run matching tests, show output | `bats -f '<regex>' test/`, `bats --print-output-on-failure test/` |
| Both streams to one file | `cmd &> file.log` |
| Background job, then its status | `cmd & pid=$!; wait "$pid"; echo $?` |
| First job to finish | `wait -n` (Bash 4.3 and later) |
| Jobs in the foreground, background | `fg %1`, `bg %1`, `disown %1` |
| Rerun with a change | `sudo !!`, `fc -s old=new` |
| History with times | `HISTTIMEFORMAT='%F %T ' history 10` |
| Extended and recursive globs | `shopt -s extglob`, `shopt -s globstar` |
| Time stamp without `date` | `printf '%(%Y-%m-%dT%H:%M:%S)T\n' -1` |
| What a name is, forget cached paths | `type -t <name>`, `hash -r` |
| Trace to a separate file | `BASH_XTRACEFD=4 bash -x script.sh 4> trace.log` |

| Exit status | Meaning |
| --- | --- |
| `0`, `1`, `2` | Success, failure, usage error (Bash builtins also use 2 for misuse) |
| `126`, `127` | Not executable, not found |
| `130`, `137`, `143` | Killed by `SIGINT`, by `SIGKILL`, by `SIGTERM` |
| `141` | Killed by `SIGPIPE`, common under `pipefail` |

## Sources

- [GNU Bash Reference Manual](https://www.gnu.org/software/bash/manual/bash.html): `set -e` exceptions, `pipefail`, `nounset`, parameter expansion, arrays, `[[ ]]`, arithmetic, `getopts`, here-documents, `trap` and signals.
- [Bash 5.3 release announcement](https://lists.gnu.org/archive/html/bug-bash/2025-07/msg00005.html) and [Bash 5.3 patches](https://ftp.gnu.org/gnu/bash/bash-5.3-patches/): the release date and patch level 20.
- [Bash NEWS file](https://cgit.git.savannah.gnu.org/cgit/bash.git/plain/NEWS?h=bash-5.3): the version that introduced each feature in the portability table.
- [Official `bash` container image](https://hub.docker.com/_/bash): the `5.3.20-alpine3.25` and `3.2` tags.
- [ShellCheck v0.12.0 release](https://github.com/koalaman/shellcheck/releases/tag/v0.12.0) and [ShellCheck wiki](https://www.shellcheck.net/wiki/): release date, SC2337, every SC code, directives and `.shellcheckrc`.
- [bats-core v1.14.0 release](https://github.com/bats-core/bats-core/releases/tag/v1.14.0) and [bats-core documentation](https://bats-core.readthedocs.io/): release date, `run` and `set -e`, `--allow-empty-suite`, `setup`, `$BATS_TEST_TMPDIR` and installation.
- [GNU Bash Reference Manual: Job Control](https://www.gnu.org/software/bash/manual/html_node/Job-Control.html), [History Interaction](https://www.gnu.org/software/bash/manual/html_node/Using-History-Interactively.html), [The Shopt Builtin](https://www.gnu.org/software/bash/manual/html_node/The-Shopt-Builtin.html) and [Bash Builtins](https://www.gnu.org/software/bash/manual/html_node/Bash-Builtins.html): `jobs`, `fg`, `bg`, `disown`, `wait -n`, history expansion and `fc`, `extglob`, `globstar`, `dotglob`, `failglob`, `printf -v`, `%(...)T`, `mapfile`, `caller`, `compgen` and `help`.
- [Bash Variables](https://www.gnu.org/software/bash/manual/html_node/Bash-Variables.html): `BASH_XTRACEFD`, `BASH_SUBSHELL`, `EPOCHSECONDS`, `HISTCONTROL`, `HISTTIMEFORMAT` and `SECONDS`.
- [POSIX.1-2024 Shell Command Language](https://pubs.opengroup.org/onlinepubs/9799919799/utilities/V3_chap02.html): what portable `sh` guarantees, including `set -o pipefail`.
- [ShellCheck manual page](https://github.com/koalaman/shellcheck/blob/master/shellcheck.1.md): `-x`, `-S`, `--shell`, and the `gcc` and `diff` output formats.
- [flock(1) manual page](https://man7.org/linux/man-pages/man1/flock.1.html): `flock -n` and its util-linux origin.
- [findmnt(8) manual page](https://man7.org/linux/man-pages/man8/findmnt.8.html): `findmnt -T` and the `noexec` mount option.
- [Kubernetes Jobs](https://kubernetes.io/docs/concepts/workloads/controllers/job/) and [CronJob](https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/): `backoffLimit`, `activeDeadlineSeconds`, `ttlSecondsAfterFinished`, `timeZone`, `concurrencyPolicy` and `startingDeadlineSeconds`.
- [Compose file reference: services](https://docs.docker.com/reference/compose-file/services/) and [interpolation](https://docs.docker.com/reference/compose-file/interpolation/): `command`, `healthcheck`, `read_only`, `tmpfs`, `restart` and `$$`.

---
title: "Command Bible Volume 5 Field Manual"
description: "Command Bible Volume 5, Languages, the Shell and Practice: its everyday commands, one line each under a label that says what it does."
sidebar:
  label: "Command Bible Vol 5"
  order: 143
---

Download the [Command Bible Volume 5 PDF](/field-manuals/command_bible_volume_5.pdf) for offline use, the [EPUB](/field-manuals/epub/command_bible_volume_5.epub) for an e-reader, or get the whole book from [the Command Bible](/docs/command_bible/).

## About This Manual

This is volume 5 of 5 of [the Command Bible](/docs/command_bible/), the library with the prose taken out. It holds 1,071 everyday commands from 21 manuals on these shelves: Languages and Scripting; Linux and the Shell; Engineering Practice; AI and Agents. Each command sits under a short label that says what it does, and each tool's section links its full manual, which explains the why, the setup and the rare cases.

The Command Bible's first page explains how to read an entry, lists every tool by volume, and holds the commands to start with when something breaks. In short: `$ ` is the prompt, words in angle brackets such as `<pod>` are placeholders for your own values, and a warning line comes before every command that deletes or overwrites something. This volume matches the library's edition 1.14.0, verified against its manuals on 2026-12-20.

## Languages and Scripting

### Bash

The full [Bash manual](/docs/bash/) explains each of these.

#### Start a Script Safely

**Check Syntax Without Running**

```console
$ bash -n script.sh
```

**Run a Script in Strict Mode Without Editing It**

```console
$ bash -euo pipefail <script.sh>
```

**Make a Script Executable**

```console
$ chmod +x <script.sh>
```

**List Shell Options and Their State**

```console
$ set -o
```

**Print the Bash Version**

```console
$ echo "$BASH_VERSION"
```

**See set -e Ignored in a Tested Function**

```console
$ bash -c 'set -e; f() { false; echo "still running"; }; f || echo "f failed"'
```

**See pipefail Report a SIGPIPE**

```console
$ bash -c 'set -o pipefail; yes | grep -q y; echo "status=$?"'
```

#### Parameter Expansion

**Strip Path Parts with Parameter Expansion**

```console
$ path=/srv/backups/db-2026-12-12.tar.gz; echo "${path##*/} ${path%/*} ${path%%.*}"
```

**Use a Default for an Unset Variable**

```console
$ echo "${LOG_LEVEL:-info}"
```

**Stop When a Required Value Is Empty**

```console
$ backup_dir=; echo "${backup_dir:?backup_dir is not set}"
```

**Print a Value's Length**

```console
$ s=example.test; echo "${#s}"
```

**Take a Substring**

```console
$ v=v1.28.3; echo "${v:1:4}"
```

**Replace Every Match in a Value**

```console
$ v=a-b-c; echo "${v//-/_}"
```

**Change a Value to Upper or Lower Case**

```console
$ env=Prod; echo "${env^^} ${env,,}"
```

**Expand a Variable Named by Another**

```console
$ name=HOME; echo "${!name}"
```

**Quote a Value for Reuse in a Shell**

```console
$ v="a b'c"; echo "${v@Q}"
```

**Set a Variable for One Command**

```console
$ LOG_LEVEL=debug bash -c 'echo "$LOG_LEVEL"'
```

**Show How $@ and $* Split Arguments**

```console
$ show() { printf '[%s]' "$@"; echo; }; set -- "a b" c; show "$@"; show "$*"; show $*
```

#### Arrays and Associative Arrays

**Create an Array and Count It**

```console
$ hosts=(web-1 web-2 "db 1"); echo "${#hosts[@]}"
```

**Append to an Array and Loop over It**

```console
$ hosts+=(cache-1); for h in "${hosts[@]}"; do echo "$h"; done
```

**Print an Array's Last Element**

```console
$ echo "${hosts[-1]}"
```

**Read a File into an Array**

```console
$ mapfile -t hosts < <file>
```

**Read Command Output into an Array**

```console
$ mapfile -t pods < <(kubectl get pods -o name)
```

**Split a String into an Array**

```console
$ IFS=, read -r -a parts <<< "a,b,c"; declare -p parts
```

**Join an Array with Commas**

```console
$ (IFS=,; echo "${hosts[*]}")
```

**Loop over an Associative Array**

```console
$ declare -A port=([http]=80 [https]=443); for k in "${!port[@]}"; do echo "$k=${port[$k]}"; done
```

**Test Whether a Key Exists**

```console
$ [[ -v port[https] ]] && echo "https is set"
```

**Expand a Possibly Empty Array Under set -u**

```console
$ set -u; arr=(); echo "[${arr[@]+"${arr[@]}"}]"; set +u
```

#### Tests and Arithmetic

**Test Whether a File Exists**

```console
$ [[ -f <file> ]] && echo "file exists"
```

**Test Whether a Variable Is Empty**

```console
$ [[ -z ${TOKEN:-} ]] && echo "TOKEN is empty"
```

**Match a Wildcard Pattern**

```console
$ host=web-3; [[ $host == web-* ]] && echo "web tier"
```

**Match a Regex and Use Its Groups**

```console
$ [[ v1.28.3 =~ ^v([0-9]+)\.([0-9]+) ]] && echo "${BASH_REMATCH[1]}.${BASH_REMATCH[2]}"
```

**Compare Numbers**

```console
$ free_gb=12; (( free_gb < 20 )) && echo "low disk"
```

**Check for Root**

```console
$ (( EUID == 0 )) || echo "run this as root"
```

**Branch with case on One Line**

```console
$ env=prod; case $env in prod) echo 3 ;; staging) echo 2 ;; *) echo 1 ;; esac
```

**Do Integer Arithmetic**

```console
$ echo $(( 7 / 2 )) $(( 7 % 2 )) $(( 2 ** 10 ))
```

**Force Base 10 for a Leading Zero**

```console
$ m=08; echo $(( 10#$m + 1 ))
```

**Time a Step with SECONDS**

```console
$ start=$SECONDS; sleep 2; echo "took $(( SECONDS - start ))s"
```

#### Loops

**Loop over a Range**

```console
$ for i in {1..5}; do echo "node-$i"; done
```

**Loop with a C-Style Counter**

```console
$ n=3; for (( i = 0; i < n; i++ )); do echo "$i"; done
```

**Loop over Files Only When They Match**

Warning: Replaces each .log file with a compressed .log.gz file.

```console
$ shopt -s nullglob; for f in *.log; do gzip -- "$f"; done
```

**Loop over Files in Every Subfolder**

```console
$ shopt -s globstar; for f in **/*.yaml; do echo "$f"; done
```

**Read a File Line by Line**

```console
$ while IFS= read -r line; do printf '%s\n' "$line"; done < <file>
```

**Split Each Line into Fields**

```console
$ while IFS=: read -r user _ uid _; do echo "$user $uid"; done < /etc/passwd
```

**Loop over find Results Safely**

```console
$ while IFS= read -r -d '' f; do echo "$f"; done < <(find . -type f -name '*.conf' -print0)
```

**Keep Loop Variables with Process Substitution**

```console
$ count=0; while read -r _; do count=$((count + 1)); done < <(printf 'a\nb\n'); echo "$count"
```

**See a Piped Loop Lose Its Variables**

```console
$ count=0; printf 'a\nb\n' | while read -r l; do count=$((count + 1)); done; echo "$count"
```

#### Functions

**Define and Call a Function**

```console
$ greet() { local name=${1:-world}; echo "hello $name"; }; greet ops
```

**Print a Function's Definition**

```console
$ declare -f <function>
```

**Export a Function to Child Shells**

```console
$ export -f greet; bash -c 'greet child'
```

**Print the Caller of a Function**

```console
$ f() { caller 0; }; g() { f; }; g
```

#### Exit Codes and Traps

**Save an Exit Status Before It Changes**

```console
$ grep -q ERROR app.log; status=$?; echo "grep returned $status"
```

**Show Each Pipeline Stage's Status**

```console
$ bash -c 'yes | grep -q y; echo "${PIPESTATUS[@]}"'
```

**Report the Failing Line with an ERR Trap**

```console
$ bash -c 'set -Ee; trap "echo \"error: line \$LINENO: \$BASH_COMMAND\" >&2" ERR; true; false'
```

**Name the Signal Behind an Exit Status**

```console
$ kill -l 143
```

**Clean Up a Temp Folder on Exit**

```console
$ bash -c 'd=$(mktemp -d); trap "rm -rf -- \"$d\"" EXIT; touch "$d/work"; echo "working in $d"'
```

**Create a Private Temp File**

```console
$ mktemp "${TMPDIR:-/tmp}/report.XXXXXX"
```

#### Redirection

**Send Both Streams to a File in Bash**

```console
$ <command> &> <file>.log
```

**Print a Message to stderr**

```console
$ echo "error: bad input" >&2
```

**Feed a String with a Here-String**

```console
$ version=1.28.3; read -r major minor _ <<< "${version//./ }"; echo "$major $minor"
```

**Write a Log Through File Descriptor 3**

```console
$ exec 3>> run.log; echo "step 1 done" >&3; exec 3>&-
```

**Refuse to Overwrite Files with >**

```console
$ set -o noclobber
```

#### Background Jobs

**Start a Background Job and Print Its PID**

```console
$ sleep 300 & echo "started $!"
```

**List Jobs with Their PIDs**

```console
$ jobs -l
```

**Bring a Job to the Foreground**

```console
$ fg %1
```

**Resume a Stopped Job in the Background**

```console
$ bg %1
```

**Detach a Job from the Shell**

```console
$ disown %1
```

**Wait for a Job and Get Its Status**

```console
$ sleep 1 & pid=$!; wait "$pid"; echo "status $?"
```

**Wait for the First Job to Finish**

```console
$ (sleep 1; exit 3) & (sleep 2) & wait -n; echo "first finished with $?"
```

**Run at Most Four Jobs at Once**

Warning: Replaces each .log file with a compressed .log.gz file.

```console
$ for f in *.log; do gzip -- "$f" & (( $(jobs -rp | wc -l) >= 4 )) && wait -n; done; wait
```

**Run SSH on Many Hosts in Parallel**

```console
$ xargs -P 4 -I{} ssh -n {} uptime < hosts.txt
```

#### Retry and Wait

**Wait for a TCP Port with a Deadline**

```console
$ timeout 30 bash -c 'until (exec 3<>/dev/tcp/127.0.0.1/8080) 2>/dev/null; do sleep 1; done'
```

#### History

**Show Recent History**

```console
$ history 20
```

**Show History with Times**

```console
$ HISTTIMEFORMAT='%F %T ' history 10
```

**Rerun the Last Command as Root**

Warning: Runs the previous command again as root; check it with history first.

```console
$ sudo !!
```

**Reuse the Last Argument**

```console
$ cd !$
```

**Rerun the Last Command with a Change**

```console
$ fc -s web-1=web-2
```

**Keep Duplicates and Space-Prefixed Commands Out of History**

```console
$ export HISTCONTROL=ignoreboth
```

**Save History Now**

```console
$ history -a
```

#### Aliases and Startup Files

**Define an Alias**

```console
$ alias k=kubectl
```

**Reload Your Profile**

```console
$ source ~/.bashrc
```

**Load a Library of Functions**

```console
$ source <file>.sh
```

**Start Bash Without Startup Files**

```console
$ bash --norc --noprofile
```

#### Find What a Name Runs

**Show What a Name Runs**

```console
$ type -a ls
```

**Print the Kind of a Name**

```console
$ type -t <name>
```

**List Remembered Command Paths**

```console
$ hash
```

**Forget Remembered Command Paths**

```console
$ hash -r
```

**Fail Early When a Tool Is Missing**

```console
$ command -v jq >/dev/null 2>&1 || echo "jq is required" >&2
```

**List Commands Starting with a Prefix**

```console
$ compgen -c <prefix>
```

**Read Help for a Builtin**

```console
$ help <builtin>
```

#### Globbing and shopt

**Turn On Extended Globs**

```console
$ shopt -s extglob
```

**List Everything Except Log Files**

```console
$ ls -d !(*.log)
```

**Include Dot Files in Globs**

```console
$ shopt -s dotglob
```

**Fail When a Glob Matches Nothing**

```console
$ shopt -s failglob
```

**Create Several Folders with Braces**

```console
$ mkdir -p logs/{app,db,web}
```

**Copy a File to a Backup Beside It**

```console
$ cp <file>{,.bak}
```

#### Output Formatting and Options

**Print Aligned Columns**

```console
$ printf '%-10s %5s\n' NAME PORT web 80 db 5432
```

**Pad a Number with Zeros**

```console
$ printf '%03d\n' 7
```

**Print the Time Without date**

```console
$ printf '%(%Y-%m-%dT%H:%M:%S)T\n' -1
```

**Store Formatted Output in a Variable**

```console
$ printf -v stamp '%(%Y%m%d)T' -1; echo "backup-$stamp.tar.gz"
```

**Print the Unix Time from Bash**

```console
$ echo "$EPOCHSECONDS"
```

**Try getopts at the Prompt**

```console
$ set -- -v -f urls.txt; while getopts ':f:v' opt; do echo "$opt ${OPTARG:-}"; done
```

**Run the Endpoint Checker Verbosely**

```console
$ bash scripts/check-endpoints.sh -v -f scripts/urls.txt
```

#### Trace and Inspect

**Trace with File and Line Numbers**

```console
$ PS4='+ ${BASH_SOURCE}:${LINENO}: ' bash -x script.sh
```

**Save a Trace to a File**

```console
$ bash -x script.sh 2> trace.log
```

**Send the Trace to Its Own File Descriptor**

```console
$ BASH_XTRACEFD=4 bash -x <script.sh> 4> trace.log
```

**Trace Commands at the Prompt**

```console
$ set -x; echo "${HOME%/*}"; set +x
```

**Print Script Lines as Bash Reads Them**

```console
$ bash -v <script.sh>
```

**Print the Subshell Depth**

```console
$ echo "$BASH_SUBSHELL"; ( echo "$BASH_SUBSHELL" )
```

**Show a Variable Exactly**

```console
$ declare -p hosts
```

**Show Hidden Characters in a Value**

```console
$ printf '%q\n' "$line"
```

**Run in a Bare Environment**

```console
$ env -i PATH=/usr/bin:/bin bash script.sh
```

**Run Under the macOS Bash 3.2**

```console
$ docker run --rm -v "$PWD:/w" bash:3.2 bash /w/script.sh
```

#### Run Scripts on Remote Hosts

**Run a Local Script on a Remote Host**

```console
$ ssh <user>@<host> 'bash -s' < check-disk.sh
```

**Pass Arguments to a Remote Script**

```console
$ ssh <user>@<host> 'bash -s -- -v /var' < check-disk.sh
```

**Run a Remote Script as Root**

```console
$ ssh <user>@<host> 'sudo -n bash -s' < check-disk.sh
```

**Send a Block of Commands to a Remote Host**

```console
$ ssh <user>@<host> bash -s <<'EOF'
```

#### Linting and Testing

**Lint a Script with ShellCheck**

```console
$ shellcheck <file>
```

**Lint and Follow Sourced Files**

```console
$ shellcheck -x scripts/check-endpoints.sh
```

**Report Only Warnings and Errors**

```console
$ shellcheck -S warning scripts/*.sh
```

**Lint a POSIX sh Script**

```console
$ shellcheck --shell=sh install.sh
```

**Lint Every Script in a Tree**

```console
$ find . -name '*.sh' -type f -print0 | xargs -0 shellcheck
```

**Count Findings by Code**

```console
$ shellcheck -f gcc scripts/*.sh | grep -oE 'SC[0-9]+' | sort | uniq -c | sort -rn
```

**Apply ShellCheck's Fixes**

Warning: Changes the script in place; commit or copy it first.

```console
$ shellcheck -f diff scripts/check-endpoints.sh | patch -p1
```

**Run ShellCheck from a Pinned Image**

```console
$ docker run --rm -v "$PWD:/mnt" koalaman/shellcheck:v0.12.0 scripts/check-endpoints.sh
```

**Install Bats-core**

```console
$ brew install bats-core
```

**Run a Bats Test Suite**

```console
$ bats test/
```

**Run Only Matching Tests**

```console
$ bats -f 'URL that failed' test/
```

**Print Output of Failing Tests**

```console
$ bats --print-output-on-failure test/
```

**Time Each Test**

```console
$ bats -T test/
```

**Write a JUnit Report**

```console
$ bats --report-formatter junit --output reports/ test/
```

#### Kubernetes Jobs and CronJobs

**Create a Namespace**

```console
$ kubectl create namespace <namespace>
```

**Store a Script in a ConfigMap**

```console
$ kubectl create configmap check-endpoints -n ops-scripts --from-file=scripts/check-endpoints.sh --from-file=scripts/urls.txt
```

**Apply a Kubernetes Manifest**

```console
$ kubectl apply -f <file>
```

**Trigger a CronJob Run Manually**

```console
$ kubectl create job -n <namespace> --from=cronjob/<name> <job-name>
```

**List CronJobs and Jobs**

```console
$ kubectl get cronjob,jobs -n <namespace>
```

#### Job Status and Logs

**Wait for a Job to Complete**

```console
$ kubectl wait -n <namespace> --for=condition=complete job/<name> --timeout=120s
```

**Read a Job's Logs**

```console
$ kubectl logs -n <namespace> job/<name>
```

**Describe a Job's Pod**

```console
$ kubectl describe pod -n <namespace> -l job-name=<name>
```

**Delete a Job to Reapply It**

Warning: Deletes the job object and its pod history.

```console
$ kubectl delete job -n <namespace> <name>
```

#### Docker Compose

**Validate a Compose File**

```console
$ docker compose config --quiet
```

**Start Services with Docker Compose**

```console
$ docker compose up -d
```

**Check Docker Compose Status**

```console
$ docker compose ps
```

**Read a Compose Service's Logs**

```console
$ docker compose logs <service>
```

#### Script Troubleshooting

**Check a Script's Execute Permission**

```console
$ ls -l <file>
```

**Check for a Noexec Mount**

```console
$ findmnt -T <file> -o TARGET,OPTIONS
```

**Run a Script in Debug Trace Mode**

```console
$ bash -x <script> -f <file>
```

**Reproduce a Cron Failure**

```console
$ cd ~ && env -i HOME="$HOME" PATH=/usr/bin:/bin /bin/sh -c '/opt/scripts/job.sh'
```

**Prevent Overlapping Runs with a Lock**

```console
$ flock -n /run/lock/job.lock /opt/scripts/job.sh
```

### Python

The full [Python manual](/docs/python/) explains each of these.

#### Interpreter and Versions

**Print the Python Version**

```console
$ python3 --version
```

**Check Which Python Interpreter Is Running**

```console
$ python3 -c "import sys; print(sys.executable)"
```

**List Every python3 on PATH**

```console
$ which -a python3
```

**Fail Unless Python Is 3.12 or Newer**

```console
$ python3 -c "import sys; sys.exit(sys.version_info < (3, 12))"
```

**Show Where Packages Install**

```console
$ python3 -c "import sysconfig; print(sysconfig.get_paths()['purelib'])"
```

**Show the Module Search Path**

```console
$ python3 -m site
```

**Install a Python Version with uv**

```console
$ uv python install <version>
```

**Pin the Project's Python Version**

```console
$ uv python pin <version>
```

**Show Python's Default Text Encoding**

```console
$ python3 -c "import locale; print(locale.getpreferredencoding(False))"
```

**Check Whether the GIL Is Enabled**

```console
$ python3 -c "import sys; print(sys._is_gil_enabled())"
```

#### Virtual Environments and Setup

**Create a Virtual Environment**

```console
$ python3 -m venv .venv
```

**Activate a Virtual Environment**

```console
$ source .venv/bin/activate
```

**Leave a Virtual Environment**

```console
$ deactivate
```

**Check Whether You Are in a Virtual Environment**

```console
$ python3 -c "import sys; print(sys.prefix == sys.base_prefix)"
```

**Run a Venv's Python Without Activating**

```console
$ <venv>/bin/python <script.py>
```

**Create a Venv with the Newest pip**

```console
$ python3 -m venv --upgrade-deps .venv
```

**Recreate a Virtual Environment in Place**

Warning: Removes every package installed in the environment.

```console
$ python3 -m venv --clear .venv
```

**Show a Venv's Base Interpreter**

```console
$ cat .venv/pyvenv.cfg
```

**Create a Venv with uv for a Python Version**

```console
$ uv venv --python <version>
```

**Install the venv Module on Debian or Ubuntu**

```console
$ sudo apt install python3-venv
```

#### Install Packages with pip

**Install a Package with pip**

```console
$ python -m pip install <package>
```

**Install an Exact Version**

```console
$ python -m pip install '<package>==<version>'
```

**Install from a Requirements File**

```console
$ python -m pip install -r requirements.txt
```

**Install with a Constraints File**

```console
$ python -m pip install -c constraints.txt -r requirements.txt
```

**Upgrade a Package**

```console
$ python -m pip install --upgrade <package>
```

**Upgrade pip Itself**

```console
$ python -m pip install --upgrade pip
```

**Preview an Install Without Changing Anything**

```console
$ python -m pip install --dry-run <package>
```

**Uninstall a Package Without a Prompt**

Warning: Packages that depend on it stay installed and fail at import.

```console
$ python -m pip uninstall -y <package>
```

**Install the Current Project in Editable Mode**

```console
$ python -m pip install -e .
```

**Install Only Packages with Matching Hashes**

```console
$ python -m pip install --require-hashes -r requirements.txt
```

**Install from a Private Index**

```console
$ PIP_INDEX_URL=https://pypi.example.test/simple python -m pip install <package>
```

**Trust a Private CA for One Install**

```console
$ python -m pip install --cert <ca-bundle.pem> <package>
```

**Install Without the pip Cache**

```console
$ python -m pip install --no-cache-dir -r requirements.txt
```

**Bootstrap pip with ensurepip**

```console
$ python3 -m ensurepip --upgrade
```

#### Inspect Installed Packages

**Show an Installed Package**

```console
$ python3 -m pip show <package>
```

**List Installed Packages**

```console
$ python -m pip list
```

**List Outdated Packages**

```console
$ python -m pip list --outdated
```

**List Files a Package Installed**

```console
$ python -m pip show -f <package>
```

**Freeze Installed Versions to a File**

Warning: Overwrites requirements.txt.

```console
$ python -m pip freeze > requirements.txt
```

**Check for Broken Dependencies**

```console
$ python -m pip check
```

**List Versions Available on the Index**

```console
$ python -m pip index versions <package>
```

**Print a Package Version from Python**

```console
$ python3 -c "import importlib.metadata as m; print(m.version('<package>'))"
```

**Show Which File a Module Loads From**

```console
$ python3 -c "import <module>; print(<module>.__file__)"
```

**Show the Dependency Tree with uv**

```console
$ uv tree
```

**Show Why a Package Is Installed**

```console
$ uv tree --invert --package <package>
```

**List pip Settings in Effect**

```console
$ python -m pip config list
```

**Show pip Cache Location and Size**

```console
$ python -m pip cache info
```

**Empty the pip Cache**

Warning: Deletes every cached download; later installs fetch again.

```console
$ python -m pip cache purge
```

#### Projects with uv

**Start a Project with uv**

```console
$ uv init --bare
```

**Add a Dependency with uv**

```console
$ uv add <package>
```

**Add Development Tools with uv**

```console
$ uv add --dev pytest mypy
```

**Remove a Dependency with uv**

```console
$ uv remove <package>
```

**Sync Dependencies with uv**

```console
$ uv sync
```

**Sync Exactly What the Lock Records**

```console
$ uv sync --locked
```

**Sync Without Dev Dependencies**

```console
$ uv sync --no-dev
```

**Upgrade One Locked Package**

```console
$ uv lock --upgrade-package <package>
```

#### Command-Line Tools with pipx and uvx

**Install a CLI Tool with pipx**

```console
$ pipx install ruff
```

**List pipx Tools**

```console
$ pipx list
```

**Upgrade Every pipx Tool**

```console
$ pipx upgrade-all
```

**Run the Newest Release of a Tool**

```console
$ uvx ruff@latest check .
```

#### Offline Installs

**Export Locked Dependencies to Requirements**

```console
$ uv export --format requirements.txt --no-dev -o requirements.txt
```

**Download Wheels for an Offline Install**

```console
$ python3 -m pip download --only-binary=:all: -d wheels -r requirements.txt
```

**Download Wheels for Another Platform**

```console
$ python3 -m pip download --only-binary=:all: --platform manylinux2014_x86_64 --python-version <version> -d wheels -r requirements.txt
```

**Build a Wheel for a Package Without One**

```console
$ python3 -m pip wheel --no-deps -w wheels <package>==<version>
```

**Print a Wheel's Hash Line**

```console
$ python -m pip hash wheels/<file>.whl
```

**Install Packages from Local Wheels**

```console
$ python -m pip install --no-index --find-links wheels -r requirements.txt
```

#### Run Code and Interpreter Options

**Run Inline Code with Arguments**

```console
$ python3 -c "import sys; print(sum(int(x) for x in sys.argv[1:]))" 3 4 5
```

**Open the REPL After a Script Runs**

```console
$ python3 -i <script.py>
```

**Run in Isolated Mode**

```console
$ python3 -I <script.py>
```

**Run Without Writing pycache**

```console
$ python3 -B <script.py>
```

**Run with Asserts Removed**

```console
$ python3 -O <script.py>
```

**Turn Warnings into Errors**

```console
$ python3 -W error <script.py>
```

**Run in Development Mode**

```console
$ python3 -X dev <script.py>
```

**Disable Output Buffering When Piping**

```console
$ python3 -u <file> | cat
```

#### Environment Variables

**Import from a src Folder Without Installing**

```console
$ PYTHONPATH=src python3 -m <package>
```

**Unbuffer Output for Every Process**

```console
$ PYTHONUNBUFFERED=1 python3 <script.py>
```

**Stop Writing pyc Files**

```console
$ PYTHONDONTWRITEBYTECODE=1 python3 <script.py>
```

**Turn Warnings into Errors in Child Processes**

```console
$ PYTHONWARNINGS=error python3 <script.py>
```

**Force UTF-8 Mode**

```console
$ PYTHONUTF8=1 python3 <script.py>
```

**Use a Custom CA Bundle**

```console
$ SSL_CERT_FILE=<ca-bundle.pem> python3 <script.py>
```

#### Standard Library Tools

**Pretty Print JSON from Stdin**

```console
$ echo '{"b":2,"a":1}' | python3 -m json.tool --sort-keys
```

**Validate a JSON File**

```console
$ python3 -m json.tool <file>.json > /dev/null
```

**Serve over HTTP on Localhost Only**

```console
$ python3 -m http.server 8000 --bind 127.0.0.1
```

**Create a Zip Archive**

```console
$ python3 -m zipfile -c <archive>.zip <dir>/
```

**Extract a Zip Archive**

```console
$ python3 -m zipfile -e <archive>.zip <dir>/
```

**List a tar Archive**

```console
$ python3 -m tarfile -l <archive>.tar.gz
```

**Extract a tar Archive**

```console
$ python3 -m tarfile -e <archive>.tar.gz <dir>/
```

**Time a Snippet**

```console
$ python3 -m timeit -s "import json" "json.dumps({'a': 1})"
```

**Generate a UUID**

```console
$ python3 -m uuid
```

**Generate a Secure Random Token**

```console
$ python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

**Print a Month's Calendar**

```console
$ python3 -m calendar 2026 12
```

**Convert a Unix Timestamp to UTC**

```console
$ python3 -c "import datetime; print(datetime.datetime.fromtimestamp(1700000000, datetime.UTC).isoformat())"
```

**Convert CSV to JSON**

```console
$ python3 -c "import csv, json, sys; print(json.dumps(list(csv.DictReader(sys.stdin)), indent=2))" < <file>.csv
```

**Percent-Encode a String for a URL**

```console
$ python3 -c "import urllib.parse, sys; print(urllib.parse.quote(sys.argv[1], safe=''))" '<text>'
```

**Open an SQLite Database**

```console
$ python3 -m sqlite3 <file>.db
```

#### Network Checks

**Check a TCP Port Accepts Connections**

```console
$ python3 -c "import socket; socket.create_connection(('<host>', <port>), timeout=3)"
```

**Request a URL and Print the Status**

```console
$ python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=5).status)"
```

**Resolve a Host Name**

```console
$ python3 -c "import socket; print(socket.gethostbyname('<host>'))"
```

**Print a Server's TLS Certificate**

```console
$ python3 -c "import ssl; print(ssl.get_server_certificate(('<host>', 443)))"
```

**Check Python's Default CA Paths**

```console
$ python3 -c "import ssl; print(ssl.get_default_verify_paths())"
```

#### Debugging and Profiling

**Debug a Script from Its First Line**

```console
$ python3 -m pdb <script.py>
```

**Stop in the Debugger on an Uncaught Exception**

```console
$ python3 -m pdb -c continue <script.py>
```

**Attach the Debugger to a Running Process**

```console
$ sudo python3 -m pdb -p <pid>
```

**Turn Off Every breakpoint Call**

```console
$ PYTHONBREAKPOINT=0 python3 <script.py>
```

**Print Tracebacks on a Hard Crash**

```console
$ python3 -X faulthandler <script.py>
```

**Show Where a Leaked File Was Opened**

```console
$ python3 -X dev -X tracemalloc=10 <script.py>
```

**Find Slow Imports**

```console
$ python3 -X importtime -c "import <module>"
```

**Profile a Script by Cumulative Time**

```console
$ python3 -m cProfile -s cumtime <script.py>
```

**Save a Profile to a File**

```console
$ python3 -m cProfile -o <file>.prof <script.py>
```

**List asyncio Tasks in a Running Process**

```console
$ python3 -m asyncio ps <pid>
```

**Check Syntax Without Running**

```console
$ python3 -m py_compile <script.py>
```

#### Testing and Linting

**Run Tests with uv**

```console
$ uv run pytest
```

**Run Tests with pytest via uvx**

```console
$ uvx pytest -q
```

**Stop at the First Failing Test**

```console
$ uvx pytest -x
```

**Run Tests Matching a Name**

```console
$ uvx pytest -k <expression>
```

**Rerun Only the Last Failures**

```console
$ uvx pytest --lf
```

**Show the Slowest Tests**

```console
$ uvx pytest --durations=10
```

**Debug a Failing Test**

```console
$ uvx pytest --pdb
```

**Write a JUnit Report from pytest**

```console
$ uvx pytest --junit-xml=<dir>/junit.xml
```

**Measure Test Coverage**

```console
$ uv run --with coverage coverage run -m pytest
```

**Show Lines Tests Missed**

```console
$ uv run --with coverage coverage report -m
```

**Run unittest Tests Without pytest**

```console
$ python3 -m unittest discover -s tests -v
```

**Run Docstring Examples as Tests**

```console
$ python3 -m doctest -v <file>.py
```

**Type Check with mypy**

```console
$ uvx mypy --strict <file>
```

**Type Check with the Locked mypy**

```console
$ uv run mypy --strict <file>
```

**Lint with Ruff**

```console
$ uvx ruff check .
```

**Apply Ruff's Safe Fixes**

Warning: Edits files in place; commit first and review the diff.

```console
$ uvx ruff check --fix .
```

**Check Formatting Without Changing Files**

```console
$ uvx ruff format --check .
```

**Format Code with Ruff**

Warning: Rewrites files in place.

```console
$ uvx ruff format .
```

**Find Bare except Clauses with Ruff**

```console
$ uvx ruff check --select E722 .
```

**Find shell=True Calls with Ruff**

```console
$ uvx ruff check --select S602 .
```

**Find Suppressed Type Errors**

```console
$ grep -rnE "type: ignore|cast\(" --include='*.py' .
```

#### Packaging and Distribution

**Build a Wheel and Source Distribution**

```console
$ uv build
```

**List the Files in a Wheel**

```console
$ python3 -m zipfile -l <file>.whl
```

**Check Package Metadata Before Upload**

```console
$ uvx twine check dist/*
```

**Bundle a Package as One pyz File**

```console
$ python3 -m zipapp <dir> -m '<package>:main' -p '/usr/bin/env python3' -o <tool>.pyz
```

**Precompile Modules to Bytecode**

```console
$ python3 -m compileall -q <dir>/
```

#### Deploy a Service

**Build the Service Image**

```console
$ docker build -t <image>:<tag> .
```

**Start a Service with Docker Compose**

```console
$ docker compose up -d
```

**Check Docker Compose Status**

```console
$ docker compose ps
```

**Check a Health Endpoint**

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### Go

The full [Go manual](/docs/go/) explains each of these.

#### Setup and Dependencies

**Check the Go Version**

```console
$ go version
```

**Inspect Go Environment Settings**

```console
$ go env GOPROXY GOTOOLCHAIN GOPATH
```

**Initialize a Go Module**

```console
$ go mod init <module>
```

**Tidy Module Dependencies**

```console
$ go mod tidy
```

**Add or Upgrade a Dependency**

```console
$ go get <module>@<version>
```

**Vendor Dependencies**

```console
$ go mod vendor
```

**List Modules in the Build**

```console
$ go list -m all
```

**List Modules With Available Upgrades**

```console
$ go list -m -u all
```

**List Every Version of a Module**

```console
$ go list -m -versions <module>
```

**Explain Why a Module Is Needed**

```console
$ go mod why -m <module>
```

**Show Who Requires a Module**

```console
$ go mod graph | grep <module>
```

**Verify the Module Cache**

```console
$ go mod verify
```

**Show Needed Tidy Changes Without Writing**

```console
$ go mod tidy -diff
```

**Upgrade All Dependencies**

Warning: Rewrites go.mod and go.sum with newer minor and patch releases.

```console
$ go get -u ./...
```

**Take Only Patch Upgrades**

```console
$ go get -u=patch ./...
```

**Read Documentation in the Terminal**

```console
$ go doc net/http.Client
```

**Delete the Module Cache**

Warning: Deletes every downloaded module; the next build needs the module proxy.

```console
$ go clean -modcache
```

#### Format and Test

**List Unformatted Files**

```console
$ gofmt -l .
```

**Show a Formatting Diff**

```console
$ gofmt -d <file>
```

**Format Files in Place**

```console
$ gofmt -w .
```

**Format Every Package**

```console
$ go fmt ./...
```

**Run Every Test**

```console
$ go test ./...
```

**Hide Packages With No Tests**

```console
$ go test ./... 2>&1 | grep -v 'no test files'
```

**Run Tests Without the Cache**

```console
$ go test -count=1 ./...
```

**Run Race-Checked Tests Without the Cache**

```console
$ go test -race -count=1 ./...
```

**Run Matching Tests Verbosely**

```console
$ go test -run 'TestParse|TestValidate' -v ./internal/<package>
```

**Show Test Coverage**

```console
$ go test -cover ./...
```

**Write a Coverage Profile**

```console
$ go test -coverprofile=cover.out ./...
```

**Show Coverage per Function**

```console
$ go tool cover -func=cover.out
```

**Profile One Test**

```console
$ go test -run '^TestSlowPath$' -count=5 -cpuprofile cpu.out ./internal/<package>
```

**Expire Cached Test Results**

```console
$ go clean -testcache
```

#### Build and Cross-Compile

**Compile Every Package**

```console
$ go build ./...
```

**Build the Current Package**

```console
$ go build -o bin/<name> .
```

**Run the Current Package**

```console
$ go run . --help
```

**Run a Command Package**

```console
$ go run ./cmd/<name>
```

**Stamp a Version at Build Time**

```console
$ go build -ldflags "-X main.version=v0.1.0" -o bin/trackd ./cmd/trackd
```

**List Supported Targets**

```console
$ go tool dist list
```

**Build a Windows Binary**

```console
$ CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -o bin/<name>.exe ./cmd/<name>
```

**Vet Code as Built for Linux**

```console
$ GOOS=linux CGO_ENABLED=0 go vet ./...
```

**List Packages a Target Build Pulls In**

```console
$ GOOS=windows CGO_ENABLED=0 go list -deps -f '{{.ImportPath}}' ./cmd/<name>
```

**Show a Binary's Build Information**

```console
$ go version -m ./bin/trackd
```

#### Build, Test and Troubleshooting

**Vet Code for Suspicious Constructs**

```console
$ go vet ./...
```

**Build a Binary**

```console
$ go build -o <bin> ./cmd/<name>
```

**Run Tests with the Race Detector**

```console
$ go test -race ./...
```

**Scan for Known Vulnerabilities**

```console
$ go tool govulncheck ./...
```

**Inspect a CPU Profile**

```console
$ go tool pprof -top -nodecount=5 cpu.out
```

**Dump Goroutine Stacks**

```console
$ curl -s 'http://127.0.0.1:6060/debug/pprof/goroutine?debug=1' | head -40
```

**Scan Once Without Changing go.mod**

```console
$ go run golang.org/x/vuln/cmd/govulncheck@latest ./...
```

**Scan a Built Binary**

```console
$ go tool govulncheck -mode=binary ./bin/<name>
```

**Lint With golangci-lint**

```console
$ golangci-lint run ./...
```

### Rust

The full [Rust manual](/docs/rust/) explains each of these.

#### Install and Setup

**Check the Rust Compiler Version**

```console
$ rustc --version
```

**Check the Cargo Version**

```console
$ cargo --version
```

**Update the Toolchain**

```console
$ rustup update
```

**Create a New Project**

```console
$ cargo new <project>
```

**Show the Active Toolchain**

```console
$ rustup show
```

**Install an Exact Toolchain**

```console
$ rustup toolchain install 1.100.1
```

**Run Cargo With a Specific Toolchain**

```console
$ cargo +1.100.1 build --locked
```

**Add Clippy and Rustfmt**

```console
$ rustup component add clippy rustfmt
```

**Add a Cross-Compile Target**

```console
$ rustup target add aarch64-unknown-linux-gnu
```

**List Installed Targets**

```console
$ rustup target list --installed
```

**Build for Another Target**

```console
$ cargo build --release --target aarch64-unknown-linux-gnu
```

#### Dependencies and Code Quality

**Add a Dependency with Features**

```console
$ cargo add <crate> --features <feature>
```

**Show the Feature Dependency Tree**

```console
$ cargo tree -e features
```

**Check the Code Without Building**

```console
$ cargo check
```

**Format the Code**

```console
$ cargo fmt
```

**Lint with Clippy**

```console
$ cargo clippy --all-targets -- -D warnings
```

**Check Formatting Across the Workspace**

```console
$ cargo fmt --all -- --check
```

**Lint the Workspace as CI Does**

```console
$ cargo clippy --workspace --all-targets --locked -- -D warnings
```

**Build the Workspace**

```console
$ cargo build --workspace --locked
```

**Show Build Times per Crate**

```console
$ cargo build --release --timings
```

**Show What Depends on a Crate**

```console
$ cargo tree -i <crate>
```

**Show Direct Dependents Only**

```console
$ cargo tree -i <crate> --depth 1
```

**Show Dependents on Every Platform**

```console
$ cargo tree --locked --target all -i <crate>
```

**Show Which Features Are On**

```console
$ cargo tree --locked --target all -e features -i <crate>
```

**List Duplicate Crates**

```console
$ cargo tree -d
```

#### Focused Test Runs

**Test the Workspace as CI Does**

```console
$ cargo test --workspace --locked
```

**Test One Package**

```console
$ cargo test --locked -p <package>
```

**Run Tests Matching a Name**

```console
$ cargo test --locked -p <package> <filter>
```

**Run One Integration Test File**

```console
$ cargo test --locked -p <package> --test <name>
```

**Run Library Unit Tests Only**

```console
$ cargo test --locked -p <package> --lib
```

**Skip a Test**

```console
$ cargo test --locked -- --skip <test-name>
```

**Show Test Output**

```console
$ cargo test --locked -p <package> <test-name> -- --nocapture
```

**Print One Character per Test**

```console
$ cargo test --locked -q
```

**Test in a Separate Target Directory**

```console
$ CARGO_TARGET_DIR=/tmp/<project>-target cargo test --locked
```

#### Audit Dependencies

**Install cargo-audit**

```console
$ cargo install cargo-audit --locked
```

**Check for Advisories**

```console
$ cargo audit
```

**Check Another Lock File**

```console
$ cargo audit -f <path>/Cargo.lock
```

**Report Advisories as JSON**

```console
$ cargo audit --json
```

**Accept One Advisory**

```console
$ cargo audit --ignore <advisory-id>
```

**Update One Crate**

```console
$ cargo update <crate>
```

**Pin One Crate to a Version**

```console
$ cargo update <crate> --precise <version>
```

**Install cargo-deny**

```console
$ cargo install cargo-deny --locked
```

**Write a Starting deny.toml**

```console
$ cargo deny init
```

**Run All cargo-deny Checks**

```console
$ cargo deny check
```

**Check Licenses and Advisories**

```console
$ cargo deny check licenses advisories
```

#### Test, Run and Offline Build

**Run the Test Suite**

```console
$ cargo test
```

**Run Doc Tests**

```console
$ cargo test --doc
```

**Run the Project**

```console
$ cargo run
```

**Vendor Dependencies**

```console
$ cargo vendor
```

**Build Offline from a Lockfile**

```console
$ cargo build --release --frozen
```

### Perl

The full [Perl manual](/docs/perl/) explains each of these.

#### Version, Syntax and Modules

**Check the Perl Version**

```console
$ perl -v
```

**Check a Script's Syntax**

```console
$ perl -c <script.pl>
```

**Look Up a Function's Documentation**

```console
$ perldoc -f split
```

**Show the Full Build Configuration**

```console
$ perl -V
```

**Check If a Module Is in Core**

```console
$ corelist JSON::PP
```

**Install Modules from CPAN**

```console
$ cpanm JSON::PP Path::Tiny
```

**Install a Distribution's Declared Dependencies**

```console
$ cpanm --installdeps .
```

**Check That a Module Loads**

```console
$ perl -MJSON::PP -e 1
```

#### One-liners for Text Processing

**Grep Lines Matching a Pattern**

```console
$ perl -ne 'print if /ERROR/' app.log
```

**Substitute Text Globally**

```console
$ perl -pe 's/\bWARN\b/WARNING/g' app.log
```

**Extract a Field Like Awk**

```console
$ perl -lane 'print $F[2]' app.log
```

**Sum a Value Across Lines**

```console
$ perl -ne '$sum += $1 if /latency_ms=(\d+)/; END { print "$sum\n" }' app.log
```

**Edit Files in Place with a Backup**

```console
$ perl -i.bak -pe 's/^(\w+\s+)127\.0\.0\.1$/${1}host.example.test/' *.conf
```

**Split on a Comma Like Awk -F**

```console
$ perl -F, -lane 'print "$F[0] -> $F[4]"' tracks.csv
```

**Count Lines by a Field Value**

```console
$ perl -lane '$c{$F[1]}++; END { print "$_ $c{$_}" for sort keys %c }' app.log
```

**Join Indented Continuation Lines**

```console
$ perl -0777 -pe 's/\n\s+/ /g' app.log
```

#### Target Lines and Ranges

**Print Matching Lines with Line Numbers**

```console
$ perl -ne 'print "$.: $_" if /TODO/' app.conf
```

**Edit Only One Line by Number**

```console
$ perl -i.bak -pe 's/^port=.*/port=8443/ if $. == 12' app.conf
```

**Delete One Line by Number**

Warning: Removes line 12 from the file; check the number first.

```console
$ perl -i.bak -ne 'print unless $. == 12' app.conf
```

**Print Every Block Between Two Markers**

```console
$ perl -ne 'print if /^-----BEGIN CERTIFICATE-----/ .. /^-----END CERTIFICATE-----/' bundle.pem
```

#### Edit Config Files

**Print Only the Live Lines of a Config**

```console
$ perl -ne 'print unless /^\s*(#|$)/' sshd_config
```

**Insert a Line Before a Section Header**

```console
$ perl -i.bak -pe 'print "# managed by ops\n" if /^\[server\]/' app.ini
```

**Insert a Line After a Section Header**

```console
$ perl -i.bak -pe '$_ .= "timeout=30\n" if /^\[server\]/' app.ini
```

**Set a Directive Whether Commented or Not**

```console
$ sudo perl -i.bak -pe 's/^#?\s*(PermitRootLogin)\s.*/$1 no/' /etc/ssh/sshd_config
```

**Change a YAML Value and Keep Its Indent**

```console
$ perl -i.bak -pe 's/^(\s*replicas:\s*)\d+/${1}3/' deployment.yaml
```

**Remove Trailing Whitespace**

```console
$ perl -i.bak -pe 's/[ \t]+$//' notes.md
```

#### Edit Across Lines

**Delete a Multi-Line Block**

Warning: Deletes the whole matched block from the file.

```console
$ perl -0777 -i.bak -pe 's/^variable "old_name" \{\n.*?^\}\n\n?//ms' variables.tf
```

**Comment Out a Multi-Line Block**

```console
$ perl -0777 -i.bak -pe 's/^(variable "old_name" \{\n.*?^\}\n)/$1 =~ s{^}{# }gmr/mse' variables.tf
```

#### Edit Many Files at Once

**Replace Text in Every File That Contains It**

```console
$ grep -rl --null 'old\.example\.test' . | xargs -0 perl -pi.bak -e 's/old\.example\.test/new.example.test/g'
```

**Replace Text in Files Found by ripgrep**

```console
$ rg -l -0 'old\.example\.test' | xargs -0 perl -pi.bak -e 's/old\.example\.test/new.example.test/g'
```

**Replace Text in Files Selected by Name**

```console
$ find . -name '*.conf' -type f -exec perl -pi.bak -e 's/old\.example\.test/new.example.test/g' {} +
```

**Count the Replacements an Edit Made**

```console
$ perl -i.bak -pe '$n += s/old\.example\.test/new.example.test/g; END { print STDERR "$n replacements\n" }' *.conf
```

**Remove the Backup Files**

Warning: Deletes every .bak file under the current directory, including older backups.

```console
$ find . -name '*.bak' -type f -delete
```

#### Count, Deduplicate and Extract

**Remove Repeated Lines and Keep the Order**

```console
$ perl -ne 'print unless $seen{$_}++' hosts.txt
```

**Print Every Match on Each Line**

```console
$ perl -lne 'print $1 while /href="([^"]+)"/g' page.html
```

**Print Named Captures in a New Order**

```console
$ perl -nE 'say "$+{user} $+{ip}" if /user=(?<user>\S+) from (?<ip>[\d.]+)/' auth.log
```

**Filter Records by a Numeric Field**

```console
$ perl -F: -lane 'print $F[0] if $F[2] >= 1000' /etc/passwd
```

**Print Paragraphs That Match**

```console
$ perl -00 -ne 'print if /ERROR/' app.log
```

#### Find Hidden Characters

**List Lines with En or Em Dashes**

```console
$ perl -CSD -ne 'print "$ARGV:$.: $_" if /[\x{2013}\x{2014}]/; close ARGV if eof' *.md
```

**List Lines with Non-ASCII Characters**

```console
$ perl -ne 'print "$ARGV:$.: $_" if /[^\x00-\x7F]/; close ARGV if eof' *.md
```

**Fail When a File Holds a Dash**

```console
$ perl -CSD -ne 'exit 1 if /[\x{2013}\x{2014}]/' *.md
```

**List Files That Start with a Byte-Order Mark**

```console
$ perl -ne 'print "$ARGV\n" if $. == 1 && /^\xEF\xBB\xBF/; close ARGV if eof' *.yaml
```

**Remove a Byte-Order Mark**

```console
$ perl -i.bak -pe 's/^\xEF\xBB\xBF// if $. == 1' config.yaml
```

**Redact IPv4 Addresses**

```console
$ perl -pe 's/\b(?:\d{1,3}\.){3}\d{1,3}\b/<ip>/g' app.log
```

**Restart Line Numbers for Each File**

```console
$ perl -ne 'print "$ARGV:$.: $_" if /TODO/; close ARGV if eof' *.conf
```

#### Portable Helpers for Linux and macOS

**Sleep for a Fraction of a Second**

```console
$ perl -e 'select(undef, undef, undef, 0.25)'
```

**Run a Command with a Time Limit**

```console
$ perl -e 'alarm shift; exec @ARGV' 5 nc -z 192.0.2.10 22
```

**Print the Current Epoch Time**

```console
$ perl -le 'print time'
```

**Convert an Epoch Time to ISO 8601**

```console
$ perl -MPOSIX -le 'print strftime("%Y-%m-%dT%H:%M:%SZ", gmtime(1700000000))'
```

**Read a JSON Field Without jq**

```console
$ perl -MJSON::PP -0777 -ne 'print decode_json($_)->{name}, "\n"' service.json
```

**Replace Spaces in File Names**

```console
$ perl -e 'for (@ARGV) { (my $n = $_) =~ s/ /_/g; next if $n eq $_; if (-e $n) { warn "skip $_: $n exists\n"; next } rename $_, $n or warn "$_: $!\n" }' *
```

#### Fix Common Failures

**Show a Script's First Line Byte by Byte**

```console
$ head -1 script.pl | od -c
```

**Strip Windows Line Endings**

Warning: Edits the file in place with no backup.

```console
$ perl -pi -e 's/\r$//' script.pl
```

### YAML

The full [YAML manual](/docs/yaml/) explains each of these.

#### Install and Lint

**Install yamllint**

```console
$ pipx install yamllint
```

**Lint a Directory of YAML**

```console
$ yamllint .
```

**Lint Strictly**

```console
$ yamllint --strict .
```

**Lint a Single File**

```console
$ yamllint <file>
```

#### Validate and Render

**Dry-Run a Manifest on the Client**

```console
$ kubectl apply --dry-run=client -f deployment.yaml
```

**Dry-Run a Manifest on the Server**

```console
$ kubectl apply --dry-run=server -f deployment.yaml
```

**Render a Helm Chart**

```console
$ helm template <release> <chart> -f <values>
```

**Validate a Compose File**

```console
$ docker compose config
```

#### Inspect and Extract Values

**Inspect a Field's Schema**

```console
$ kubectl explain deployment.spec.template.spec.containers
```

**Extract a Value with yq**

```console
$ yq -o=json '.stringData.token' <file>
```

**Resolve YAML Merge Keys**

```console
$ yq 'explode(.)' <file>
```

**View a Range of Lines**

```console
$ cat -n <file> | sed -n '<start>,<end>p'
```

### Regex

The full [Regex manual](/docs/regex/) explains each of these.

#### Search and Count with grep and awk

**Match a POSIX Character Class**

```console
$ echo 'abc123' | grep -oE '[[:digit:]]+'
```

**Search Lines with Extended Regex**

```console
$ grep -E 'status=(429|5[0-9]{2})' app.log
```

**Extract and Count Matches**

```console
$ grep -oE 'status=[0-9]+' app.log | sort | uniq -c
```

**Match a Repeat Count in BRE**

```console
$ echo caaat | grep -o 'a\{2\}'
```

**Match a Repeat Count in ERE**

```console
$ echo caaat | grep -oE 'a{2}'
```

**Extract Links from a Page**

```console
$ grep -oE 'https?://[^"<>[:space:]]+' page.html | sort -u
```

**Match Any Pattern from a File**

```console
$ grep -E -f patterns.txt app.log
```

**Print Lines That Are Not Comments or Blank**

```console
$ grep -vE '^[[:space:]]*(#|$)' app.conf
```

**Drop Health Checks with a Second grep**

```console
$ grep 'status=' app.log | grep -v 'path=/health'
```

**Count Matching Fields with awk**

```console
$ awk '$2 ~ /^(WARN|ERROR)$/ { n++ } END { print n }' app.log
```

**Extract a Value with awk match**

```console
$ awk '{ if (match($0, /ms=[0-9]+/)) print substr($0, RSTART + 3, RLENGTH - 3) }' app.log
```

**Split Fields on a Regex in awk**

```console
$ echo 'a=1,b=2' | awk -F '[=,]' '{ print $2, $4 }'
```

**Match Case-Insensitively in awk**

```console
$ echo 'ERROR: disk full' | awk 'tolower($0) ~ /error/'
```

**Print One INI Section**

```console
$ awk '/^\[server\]/ { f = 1; next } /^\[/ { f = 0 } f' app.ini
```

**Strip Carriage Returns When grep Finds Nothing**

```console
$ tr -d '\r' < windows.log > unix.log
```

#### Rewrite with sed

**Rewrite Captured Groups with sed**

```console
$ echo '2026-10-28' | sed -E 's/([0-9]+)-([0-9]+)-([0-9]+)/\3.\2.\1/'
```

**Extract a Captured Field with sed**

```console
$ sed -n -E 's/.*status=([0-9]+).*/\1/p' app.log
```

**Redact Secrets in a Log Line**

```console
$ echo 'GET /login?user=bob&token=abc123 password=hunter2 ok' | sed -E 's/(password|token)=[^&[:space:]]+/\1=REDACTED/g'
```

**Replace IPv4 Addresses**

```console
$ sed -E 's/([0-9]{1,3}\.){3}[0-9]{1,3}/<ip>/g' app.log
```

#### Search and Extract with Ripgrep and `jq`

**Extract Text After a Marker**

```console
$ echo 'user=alice password=hunter2' | rg -oP 'password=\K\S+'
```

**Search with Ripgrep**

```console
$ rg -N 'status=5\d\d' app.log
```

**Extract with a Ripgrep Lookbehind**

```console
$ rg -N -o -P '(?<=status=)5\d\d' app.log
```

**Preview a Replacement with Ripgrep**

```console
$ rg -N -o 'id=(\w+)' -r '$1' app.log
```

**Exclude Lines with a Negative Lookahead**

```console
$ rg -N -P '^(?!.*path=/health).*status=' app.log
```

**Match Across Two Lines**

```console
$ rg -N -U 'status=429.*\n.*ERROR' app.log
```

**Search Only YAML Files**

```console
$ rg -t yaml 'image:'
```

**Search Only Files Matching a Glob**

```console
$ rg -g '*.tf' 'source\s*='
```

**Skip a Directory**

```console
$ rg -g '!vendor/' 'image:'
```

**Search Ignored and Hidden Files Too**

```console
$ rg -uu 'image:'
```

**List Files That Match**

```console
$ rg -l 'deprecated'
```

**Count Matching Lines per File**

```console
$ rg -c 'ERROR'
```

**Show Context Around Whole-Word Matches**

```console
$ rg -w -C 1 'ERROR' app.log
```

**Show Why Ripgrep Skipped Files**

```console
$ rg --debug 'pattern' . 2>&1 | grep 'ignoring'
```

**Test a String Against a Pattern**

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | test("^web-"; "i")'
```

**Capture Named Groups in jq**

```console
$ echo '{"name":"web-01.example.test"}' | jq '.name | capture("^(?<role>[a-z]+)-(?<n>\\d+)")'
```

#### Find Invisible Characters

**Find En and Em Dashes**

```console
$ rg -n '[\x{2013}\x{2014}]' docs/
```

**Find Non-Breaking Spaces**

```console
$ rg -n '\x{00A0}' docs/
```

**Find Any Non-ASCII Character**

```console
$ rg -n '[^\x00-\x7F]' docs/
```

**Fail When a File Holds a Dash**

```console
$ ! rg -q '[\x{2013}\x{2014}]' docs/
```

#### Test Patterns in Bash and Python

**Capture Groups in a Bash Test**

```console
$ v=v1.24.3; re='^v([0-9]+)\.([0-9]+)\.([0-9]+)$'; [[ $v =~ $re ]] && echo "minor=${BASH_REMATCH[2]}"
```

**Time a Pattern on Growing Input**

```console
$ python3 -c "import re, timeit; [print(n, round(timeit.timeit(lambda: re.search(r'(a+)+\$', 'a' * n + '!'), number=1), 4)) for n in (16, 18, 20, 22)]"
```

### `jq` and `yq`

The full [jq and yq manual](/docs/jq_yq/) explains each of these.

#### Install and Check Version

**Install jq**

```console
$ brew install jq
```

**Check the jq Version**

```console
$ jq --version
```

**Install yq**

```console
$ brew install yq
```

**Check the yq Version**

```console
$ yq --version
```

#### Query and Transform JSON with `jq`

**Filter Objects by a Field**

```console
$ echo '[{"n":"a","up":true},{"n":"b","up":false}]' | jq -c '.[] | select(.up)'
```

**Sort an Array by a Field**

```console
$ echo '[{"n":"b","t":2},{"n":"a","t":1}]' | jq -c 'sort_by(.t) | map(.n)'
```

**Group an Array by a Field**

```console
$ echo '[{"n":"b","v":1},{"n":"a","v":2},{"n":"b","v":3}]' | jq -c 'group_by(.n)'
```

**Print Raw Strings**

```console
$ echo '{"name":"web"}' | jq -r '.name'
```

**Pass a Shell Variable into a Filter**

```console
$ echo '{"items":[{"ns":"prod","n":"a"},{"ns":"dev","n":"b"}]}' | jq -r --arg ns "$NS" '.items[] | select(.ns == $ns) | .n'
```

**Count Objects Across Multiple Inputs**

```console
$ printf '{"id":1}\n{"id":2}\n' | jq -s 'length'
```

**Check a Value's Type**

```console
$ kubectl get pods -o json | jq '.items[0] | type'
```

#### Validate and Inspect

**Diff Two JSON Files with Sorted Keys**

```console
$ diff <(jq -S '.' before.json) <(jq -S '.' after.json)
```

**Validate That a File Is Valid JSON**

```console
$ jq empty response.json
```

**List Pod Names from kubectl JSON**

```console
$ kubectl get pods -n <ns> -o json | jq -r '.items[].metadata.name'
```

#### Shape Results for People and Scripts

**Print One Readable Line per Record**

```console
$ jq -r '.[] | "\(.name): \(.id)"' repos.json
```

**Count Records That Match**

```console
$ jq '[.[] | select(.state == "open")] | length' repos.json
```

**Write CSV Rows**

```console
$ jq -r '.[] | [.name, .id, .state] | @csv' repos.json
```

**Join Values into One Line**

```console
$ jq -r '[.[].name] | join(",")' repos.json
```

**Join Mixed Values and Keep Nulls Visible**

```console
$ jq -r '.[] | [.id, .state, .name] | map(tostring) | join(" ")' repos.json
```

**Select by a String Prefix**

```console
$ jq -r '.[] | select(.name | startswith("web-")) | .name' repos.json
```

**Count Records per Value**

```console
$ jq -c 'group_by(.owner) | map({owner: .[0].owner, count: length})' repos.json
```

**Find the Largest Record**

```console
$ jq -c 'max_by(.size) | {name, size}' repos.json
```

**Sum a Field**

```console
$ jq '[.[].size] | add' repos.json
```

**List Distinct Values**

```console
$ jq -c '[.[].owner] | unique' repos.json
```

**Build a Lookup Object from an Array**

```console
$ jq -c 'map({(.name): .id}) | add' repos.json
```

**Keep Records Newer Than 14 Days**

```console
$ jq -r '.[] | select(.created_at | fromdateiso8601 > (now - 14 * 86400)) | .name' repos.json
```

**Keep Keys with a Prefix**

```console
$ echo '{"APP_PORT":"80","HOME":"/root","APP_ENV":"prod"}' | jq -c 'with_entries(select(.key | startswith("APP_")))'
```

**Remove a Prefix from a String**

```console
$ echo '{"ref":"refs/heads/main"}' | jq -r '.ref | ltrimstr("refs/heads/")'
```

**Print Every Path as Dotted Text**

```console
$ echo '{"a":{"b":[{"c":1},{"d":"x"}]}}' | jq -r 'paths(scalars) | map(tostring) | join(".")'
```

**Turn Lines of Text into a JSON Array**

```console
$ printf 'web-1\nweb-2\n' | jq -R -n -c '[inputs]'
```

#### Build, Change and Merge JSON

**Build a Request Body from Shell Values**

```console
$ jq -n -c --arg name 'web "blue"' --argjson port 8080 '{name: $name, port: $port}'
```

**Put a File's Text into a Field**

```console
$ jq -n --rawfile body notes.md '{title: "Release notes", body: $body}'
```

**Update Matching Array Elements**

```console
$ jq '.items |= map(if .name == "web" then .replicas = 3 else . end)' config.json
```

**Strip Server-Managed Fields**

```console
$ kubectl get deployment <name> -n <ns> -o json | jq 'del(.metadata.managedFields, .metadata.uid, .status)'
```

**Delete a Key at Every Depth**

```console
$ echo '{"id":1,"a":{"id":2,"b":[{"id":3,"k":"v"}]}}' | jq -c 'del(.. | .id?)'
```

**Add or Replace Top-Level Keys**

```console
$ jq '. + {"enabled": true}' settings.json
```

**Deep-Merge Two Files**

```console
$ jq -s '.[0] * .[1]' base.json override.json
```

**Back Up a File Before Editing**

```console
$ cp settings.json settings.json.bak
```

**Edit a JSON File Safely**

Warning: Replaces settings.json with the edited copy.

```console
$ jq '.log_level = "debug"' settings.json > settings.json.tmp && mv settings.json.tmp settings.json
```

**Compare JSON While Ignoring a Field**

```console
$ diff <(jq -S 'del(.updated)' old.json) <(jq -S 'del(.updated)' new.json)
```

**Decode a Base64 Field**

```console
$ jq -r '.content | gsub("\n"; "") | @base64d' file-response.json
```

**Fail When a List Is Empty**

```console
$ jq -e '.items | length > 0' response.json > /dev/null
```

#### Work with YAML via `yq`

**Read a Value from YAML**

```console
$ yq '.spec.replicas' <file>
```

**Set a Value in YAML in Place**

```console
$ yq -i '.spec.replicas = 3' <file>
```

**Delete a Field from YAML in Place**

Warning: Deletes the field from the file in place with no backup.

```console
$ yq -i 'del(.metadata.annotations)' <file>
```

**Convert YAML to JSON**

```console
$ yq -p=yaml -o=json '.' <file>
```

**Convert JSON to YAML**

```console
$ yq -p=json -o=yaml '.' <file>
```

#### More Everyday `yq` Edits

**Remove a List Element by Name**

```console
$ yq -i '.spec.template.spec.containers |= map(select(.name != "debug"))' deployment.yaml
```

**Remove One Environment Variable**

```console
$ yq -i '(.spec.template.spec.containers[] | select(.name == "app") | .env) |= map(select(.name != "DEBUG"))' deployment.yaml
```

**Set a Key That Holds Dots and Slashes**

```console
$ yq -i '.metadata.annotations["example.com/owner"] = "team-a"' deployment.yaml
```

**Find Every Image at Any Depth**

```console
$ yq '.. | select(has("image")) | .image' deployment.yaml
```

**Create a YAML File from Nothing**

```console
$ yq -n '.server.port = 8080 | .server.host = "0.0.0.0"' > server.yaml
```

**Rewrite Flow Style as Block YAML**

```console
$ yq -P '.' flow.yaml
```

**Sort Keys at Every Depth**

```console
$ yq -P 'sort_keys(..)' values.yaml
```

**Print YAML Without Comments**

```console
$ yq '... comments=""' values.yaml
```

**Expand Anchors and Aliases**

```console
$ yq 'explode(.)' ci.yaml
```

**Load a File into a ConfigMap Key**

```console
$ yq -i '.data["app.conf"] = load_str("app.conf")' configmap.yaml
```

**Print YAML Rows as TSV**

```console
$ yq -r '.[] | [.name, .port] | @tsv' services.yaml
```

**Read Markdown Front Matter**

```console
$ yq --front-matter=extract '.title' page.md
```

**Edit Markdown Front Matter**

```console
$ yq -i --front-matter=process '.draft = false' page.md
```

**Fail When a YAML Condition Is False**

```console
$ yq -e '.spec.replicas >= 2' deployment.yaml
```

#### Multi-Document Manifests

**List Document Kinds in a Manifest**

```console
$ yq '[document_index, .kind] | @tsv' manifests.yaml
```

**Print Only One Kind**

```console
$ yq 'select(.kind == "Deployment")' manifests.yaml
```

**List Images in Every Deployment**

```console
$ yq 'select(.kind == "Deployment") | .spec.template.spec.containers[].image' manifests.yaml
```

**Split a Manifest into One File per Object**

Warning: Overwrites files with the same names in the current directory.

```console
$ yq -s '.kind + "-" + .metadata.name' manifests.yaml
```

**Deep-Merge a Base and an Overlay**

```console
$ yq eval-all '. as $item ireduce ({}; . * $item)' base.yaml overlay.yaml
```

## Linux and the Shell

### Linux and `systemd`

The full [Linux and systemd manual](/docs/linux_systemd/) explains each of these.

#### System Resource Checks

**Check Uptime and Load Average**

```console
$ uptime
```

**Check Memory Usage**

```console
$ free -h
```

**Check Disk Space Usage**

```console
$ df -h
```

**Watch Live Process Activity**

```console
$ top
```

**List Block Devices**

```console
$ lsblk
```

**Find What Is Using Disk Space**

```console
$ sudo du -xh -d1 /var | sort -h
```

#### Unit Status and Configuration

**Check a Unit's Status**

```console
$ systemctl status <unit>
```

**Show a Unit's Configuration**

```console
$ systemctl cat <unit>
```

**List Failed Units**

```console
$ systemctl list-units --failed
```

**Check Whether a Unit Is Running**

```console
$ systemctl is-active <unit>
```

**Check Whether a Unit Starts at Boot**

```console
$ systemctl is-enabled <unit>
```

**List Units That Start at Boot**

```console
$ systemctl list-unit-files --state=enabled
```

**Show a Unit's Restart Count and Last Result**

```console
$ systemctl show <unit> -p ActiveState -p SubState -p Result -p NRestarts
```

**Show What a Unit Pulls In**

```console
$ systemctl list-dependencies <unit>
```

**List Local Overrides of Packaged Configuration**

```console
$ systemd-delta
```

#### Unit Lifecycle Management

**Start a Unit**

```console
$ sudo systemctl start <unit>
```

**Stop a Unit**

```console
$ sudo systemctl stop <unit>
```

**Restart a Unit**

```console
$ sudo systemctl restart <unit>
```

**Enable and Start a Unit**

```console
$ sudo systemctl enable --now <unit>
```

**Override a Unit's Configuration**

```console
$ sudo systemctl edit <unit>
```

**Reload Unit Definitions**

```console
$ sudo systemctl daemon-reload
```

**Disable and Stop a Unit**

```console
$ sudo systemctl disable --now <unit>
```

**Mask a Unit So Nothing Can Start It**

```console
$ sudo systemctl mask <unit>
```

**Unmask a Unit**

```console
$ sudo systemctl unmask <unit>
```

**Return a Unit to Its Packaged Definition**

Warning: Deletes your drop-ins and overrides for the unit and unmasks it.

```console
$ sudo systemctl revert <unit>
```

**Clear a Unit's Failure and Start Limit**

```console
$ sudo systemctl reset-failed <unit>
```

#### Logs

**Read a Unit's Logs**

```console
$ journalctl -u <unit>
```

**Follow a Unit's Logs**

```console
$ journalctl -u <unit> -n 100 -f
```

**Show Warnings and Above**

```console
$ journalctl -p warning
```

**Show Logs Since Last Boot**

```console
$ journalctl -b
```

**Read a Unit's Log After a Failed Start**

```console
$ journalctl -xeu <unit>
```

**Read Several Units Together**

```console
$ journalctl -u <unit> -u <other-unit> --since "-1h"
```

**Print Log Messages Only, for Scripts**

```console
$ journalctl -u <unit> -o cat --no-pager
```

**Read the Previous Boot**

```console
$ journalctl -b -1
```

**Read the Previous Boot's Kernel Warnings**

```console
$ journalctl -b -1 -k -p warning
```

**List the Boots the Journal Holds**

```console
$ journalctl --list-boots
```

**Show Journal Disk Usage**

```console
$ journalctl --disk-usage
```

**Shrink the Journal to a Size Cap**

Warning: Permanently deletes the oldest log entries.

```console
$ sudo journalctl --rotate --vacuum-size=500M
```

#### Timers and Transient Jobs

**List Timers and Their Next Run**

```console
$ systemctl list-timers --all
```

**Test a Calendar Expression**

```console
$ systemd-analyze calendar "Mon *-*-* 02:00:00"
```

**Run a Job With a Time Limit**

```console
$ sudo systemd-run --unit=<name> -p RuntimeMaxSec=12h <command>
```

**Arm an Automatic Rollback Timer**

```console
$ sudo systemd-run --on-active=5min --unit=rollback /usr/local/sbin/rollback.sh
```

**Check the Rollback Timer**

```console
$ systemctl list-timers rollback.timer
```

**Cancel the Rollback**

```console
$ sudo systemctl stop rollback.timer
```

#### Remove a Service Completely

**List Unit Files Matching a Name**

```console
$ systemctl list-unit-files '<pattern>*'
```

**Find the Package That Owns a Unit File**

```console
$ dpkg -S /usr/lib/systemd/system/<unit>
```

**Find the Package That Owns a Unit File on RHEL**

```console
$ rpm -qf /usr/lib/systemd/system/<unit>
```

**Remove a Package and Its Configuration**

Warning: Deletes the package's configuration files as well as the package.

```console
$ sudo apt purge <package>
```

**Delete a Hand-Installed Unit File**

Warning: Deletes the unit file; confirm it belongs to the product you are removing.

```console
$ sudo rm /etc/systemd/system/<unit>
```

**Clear Every Failed Unit Record**

```console
$ sudo systemctl reset-failed
```

**Confirm No Matching Units Remain**

```console
$ systemctl list-units --all '<pattern>*'
```

**List Removed Packages That Left Configuration**

```console
$ dpkg -l | grep '^rc'
```

#### Processes

**List All Processes**

```console
$ ps aux
```

**Find Processes by Name**

```console
$ pgrep -af '<pattern>'
```

**Ask a Process to Terminate**

```console
$ kill -TERM <pid>
```

#### Disks and Filesystems

**Show Filesystems, Labels and UUIDs**

```console
$ lsblk -f
```

**Print a Filesystem's UUID**

```console
$ sudo blkid -s UUID -o value /dev/<partition>
```

**List Signatures on a Disk**

```console
$ sudo wipefs /dev/<device>
```

**Erase Old Signatures From a Disk**

Warning: Destroys the partition table and filesystem signatures on the device.

```console
$ sudo wipefs -a /dev/<device>
```

**Create a GPT Partition Filling a Disk**

Warning: Replaces the partition table and everything on the device.

```console
$ sudo parted -s /dev/<device> mklabel gpt mkpart data ext4 0% 100%
```

**Format a Partition as ext4**

Warning: Destroys any data on the partition.

```console
$ sudo mkfs.ext4 -L data /dev/<partition>
```

**Check fstab Before Rebooting**

```console
$ sudo findmnt --verify
```

**Mount a Filesystem From fstab**

```console
$ sudo mount /var/lib/data
```

**Show One Mount's Source and Options**

```console
$ findmnt /var/lib/data
```

**Preview Growing a Partition**

```console
$ sudo growpart -N /dev/<device> <partition-number>
```

**Grow a Partition Into Free Space**

```console
$ sudo growpart /dev/<device> <partition-number>
```

**Grow an ext4 Filesystem**

```console
$ sudo resize2fs /dev/<partition>
```

**Grow an XFS Filesystem**

```console
$ sudo xfs_growfs /
```

**Grow an LVM Physical Volume**

```console
$ sudo pvresize /dev/<partition>
```

**Grow a Logical Volume and Its Filesystem**

```console
$ sudo lvextend -r -l +100%FREE /dev/<volume-group>/<logical-volume>
```

**Find Processes Holding Deleted Files**

```console
$ sudo lsof +L1
```

#### Kernel Modules and Parameters

**Check Whether a Module Is Loaded**

```console
$ lsmod | grep br_netfilter
```

**Show a Module's Details**

```console
$ modinfo br_netfilter
```

**Load a Kernel Module**

```console
$ sudo modprobe br_netfilter
```

**Read a Kernel Parameter**

```console
$ sysctl net.ipv4.ip_forward
```

**Set a Kernel Parameter Until Reboot**

```console
$ sudo sysctl -w net.ipv4.ip_forward=1
```

**Apply Every sysctl File**

```console
$ sudo sysctl --system
```

#### Network and DNS

**Find What Is Listening on a Port**

```console
$ sudo lsof -nP -i :443
```

**Show Network Interfaces and Addresses**

```console
$ ip addr
```

**List Listening Sockets**

```console
$ sudo ss -tulpn
```

**Check DNS Resolver Configuration**

```console
$ resolvectl status
```

#### Users and Machine Identity

**Create a User With a Home Directory**

```console
$ sudo useradd -m -s /bin/bash <user>
```

**Set a User's Password**

```console
$ sudo passwd <user>
```

**Add a User to a Group**

```console
$ sudo usermod -aG <group> <user>
```

**Check Every sudoers File**

```console
$ sudo visudo -c
```

**Show Hostname and Machine ID**

```console
$ hostnamectl
```

**Set the Hostname**

```console
$ sudo hostnamectl set-hostname <new-hostname>
```

**Print the Machine ID**

```console
$ cat /etc/machine-id
```

**Delete a Cloned Machine ID**

Warning: The machine then looks like a different system to anything keyed on the old ID.

```console
$ sudo rm /etc/machine-id
```

**Generate a New Machine ID**

```console
$ sudo systemd-machine-id-setup
```

#### First Boot and Time

**Check cloud-init Status**

```console
$ cloud-init status --long
```

**Wait for cloud-init to Finish**

```console
$ cloud-init status --wait
```

**Read cloud-init Command Output**

```console
$ sudo tail -n 50 /var/log/cloud-init-output.log
```

**Validate the Received User Data**

```console
$ sudo cloud-init schema --system --annotate
```

**Validate a User Data File**

```console
$ cloud-init schema --config-file user-data
```

**Show Slow First-Boot Stages**

```console
$ sudo cloud-init analyze blame
```

**Rerun First Boot From Scratch**

Warning: Reboots and reapplies user data, which can recreate users and replace SSH host keys.

```console
$ sudo cloud-init clean --logs --reboot
```

**Check Whether the Clock Is Synchronized**

```console
$ timedatectl show -p NTPSynchronized --value
```

**Set the Time Zone**

```console
$ sudo timedatectl set-timezone Etc/UTC
```

**List Chrony Time Sources**

```console
$ chronyc sources -v
```

**Show chrony Tracking**

```console
$ chronyc tracking
```

**Step a Skewed Clock**

Warning: Moves the clock at once, which can disturb databases and running jobs.

```console
$ sudo chronyc makestep
```

#### Package Repair and Holds

**List Pending Upgrades**

```console
$ apt list --upgradable
```

**Show Candidate Versions and Pins**

```console
$ apt-cache policy <package>
```

**Hold a Package at Its Version**

```console
$ sudo apt-mark hold <package>
```

**List Held Packages**

```console
$ apt-mark showhold
```

**Release a Held Package**

```console
$ sudo apt-mark unhold <package>
```

**Lock a Package Version on RHEL**

```console
$ sudo dnf versionlock add <package>
```

**Show a Package's Install State**

```console
$ dpkg -l <package>
```

**Reinstall a Package**

```console
$ sudo apt install --reinstall <package>
```

**Find Who Holds the dpkg Lock**

```console
$ sudo lsof /var/lib/dpkg/lock-frontend
```

**Finish Interrupted Package Installs**

```console
$ sudo dpkg --configure -a
```

**Fix Broken Package Dependencies**

```console
$ sudo apt --fix-broken install
```

**Install Without Interactive Prompts**

```console
$ sudo DEBIAN_FRONTEND=noninteractive apt-get install -y <package>
```

**Find Which Package Owns a File**

```console
$ dpkg -S /usr/sbin/sshd
```

**Clear dnf Cached Metadata**

```console
$ sudo dnf clean all
```

#### System Info, Packages and Boot

**Show Your User and Group IDs**

```console
$ id
```

**Install a Package**

```console
$ sudo apt install <package>
```

**Check the System Clock and Time Zone**

```console
$ timedatectl
```

**Find What Is Slowing Down Boot**

```console
$ systemd-analyze blame
```

### Shell and Coreutils

The full [Shell and Coreutils manual](/docs/shell_coreutils/) explains each of these.

#### Output Redirection and Logging

**Check the Last Command's Exit Code**

```console
$ echo $?
```

**Append a Timestamped Line to a Log**

```console
$ echo "deploy at $(date -Iseconds)" >> deploy.log
```

**Redirect Stdout and Stderr to One File**

```console
$ ./build.sh > build.log 2>&1
```

**Discard All Output**

```console
$ noisy-command > /dev/null 2>&1
```

**Tee Output to a File**

```console
$ ./build.sh 2>&1 | tee build.log
```

**Write a Root-Owned File via sudo**

```console
$ echo 'net.ipv4.ip_forward = 1' | sudo tee /etc/sysctl.d/90-forward.conf
```

**Expand a Variable in a String**

```console
$ echo "Deploying $app_name to $(hostname)"
```

**Write a Root-Owned Config File from a Heredoc**

Warning: Replaces the file if it already exists.

```console
$ sudo tee /etc/systemd/journald.conf.d/50-size.conf > /dev/null <<'EOF'
```

**Print a Value Exactly**

```console
$ printf '%s\n' "$value"
```

#### Reading Files

**Show the First Lines of a File**

```console
$ head -n 20 app.log
```

**Show the Last Lines of a File**

```console
$ tail -n 50 app.log
```

**Follow a File as It Grows**

```console
$ tail -F app.log
```

**Count Lines in a File**

```console
$ wc -l app.log
```

**Show the First Bytes of a File**

```console
$ head -c 300 response.json
```

**Skip a Header Line**

```console
$ tail -n +2 data.csv
```

**Print a File's Size in Bytes**

```console
$ wc -c < image.img
```

#### Finding and Deleting Files

**Find Files by Name**

```console
$ find . -name '*.log'
```

**Find Files Older Than N Days**

```console
$ find /var/log -type f -mtime +7
```

**Run a Command on Every Matching File**

```console
$ find . -name '*.sh' -exec chmod +x {} \;
```

**Find Files Outside a Directory**

```console
$ find . -type f -name '*.yaml' -not -path '*/.git/*'
```

**Find Files Changed in the Last Hour**

```console
$ find /etc -type f -mmin -60
```

**Find Files Changed After a Date**

```console
$ find . -type f -newermt '2026-12-01 09:00'
```

**Find Files Newer Than a Reference File**

```console
$ find /usr/local -type f -newer /tmp/before-install
```

**Find Empty Files and Directories**

```console
$ find . -empty
```

**List Only a Directory's Direct Children**

```console
$ find /srv/releases -mindepth 1 -maxdepth 1
```

**List Recently Changed Files Newest First**

```console
$ find . -type f -mmin -1440 -print0 | xargs -0 ls -lt | head
```

**Run a Shell Snippet on Batches of Files**

```console
$ find . -type f -name '*.conf' -exec sh -c 'for f do printf "%s: %s lines\n" "$f" "$(wc -l < "$f")"; done' sh {} +
```

**Delete Matching Files**

Warning: Deletes every matching file permanently.

```console
$ find /tmp/build -type f -name '*.tmp' -delete
```

**Search Inside Found Files Safely**

```console
$ find . -name '*.log' -print0 | xargs -0 grep -l 'FATAL'
```

#### Searching with grep

**Search Recursively for a Pattern**

```console
$ grep -r 'deprecated' ./src
```

**Search Case-Insensitively**

```console
$ grep -i 'error' app.log
```

**Show Line Numbers for Matches**

```console
$ grep -n 'panic' app.log
```

**Show Context Around a Match**

```console
$ grep -C 3 'panic' app.log
```

**Print Only Matching Lines**

```console
$ sed -n '/ERROR/p' app.log
```

**Print Only the Live Lines of a Config**

```console
$ grep -vE '^[[:space:]]*(#|$)' /etc/ssh/sshd_config
```

**List Files That Lack a Pattern**

```console
$ grep -L 'set -euo pipefail' *.sh
```

**Stop at the First Match**

```console
$ grep -m 1 'ERROR' app.log
```

**Search for Many Fixed Strings from a File**

```console
$ grep -F -f blocklist.txt access.log
```

**Count Every Occurrence**

```console
$ grep -o 'ERROR' app.log | wc -l
```

**Tally Matches Across Files**

```console
$ grep -rhoE 'timeout-minutes: [0-9]+' .github/workflows | sort | uniq -c | sort -rn
```

#### Editing and Extracting with sed and awk

**Replace Every Match on Each Line**

```console
$ sed 's/foo/bar/g' input.txt
```

**Edit a File with a Backup**

```console
$ sed -i.bak 's/foo/bar/g' config.ini
```

**Print a Range of Lines**

```console
$ sed -n '10,20p' app.log
```

**Print One Line by Number**

```console
$ sed -n '42p' app.conf
```

**Print the Last Line**

```console
$ sed -n '$p' app.log
```

**Delete a Line in Place**

Warning: Removes line 3 from the file; the original stays in hosts.bak.

```console
$ sed -i.bak '3d' hosts
```

**Remove Trailing Whitespace**

```console
$ sed -E 's/[[:space:]]+$//' notes.txt
```

**Change the Interpreter Line**

```console
$ sed -i.bak '1s|^#!/usr/bin/python$|#!/usr/bin/env python3|' tool.py
```

**Redact Values in a KEY=value File**

```console
$ sed 's/=.*/=<redacted>/' app.env
```

**Append a Line After a Match with GNU sed**

```console
$ sed '/^\[server\]/a timeout=30' app.ini
```

**Edit Every File That Contains a String**

```console
$ grep -rl --null 'old\.example\.test' . | xargs -0 sed -i.bak 's/old\.example\.test/new.example.test/g'
```

**Print Specific Columns**

```console
$ awk '{print $1, $3}' data.txt
```

**Set a Custom Field Delimiter**

```console
$ awk -F: '{print $1}' /etc/passwd
```

**Sum a Column**

```console
$ awk -F, '{sum += $2} END {print sum}' data.csv
```

**Count Occurrences by Field**

```console
$ awk '{count[$1]++} END {for (k in count) print count[k], k}' access.log
```

#### Sorting, Counting and Field Extraction

**Count Duplicate Lines**

```console
$ sort names.txt | uniq -c
```

**Rank Values by Frequency**

```console
$ cut -d' ' -f1 access.log | sort | uniq -c | sort -rn | head
```

**Extract Specific Fields**

```console
$ cut -d: -f1,3 /etc/passwd
```

**Translate Character Case**

```console
$ echo 'Hello World' | tr '[:lower:]' '[:upper:]'
```

**Sort Version Strings**

```console
$ sort -V versions.txt
```

**Diff the Sorted Output of Two Commands**

```console
$ diff <(sort file1.txt) <(sort file2.txt)
```

#### Comparing Files and Directories

**Show Differences in Unified Format**

```console
$ diff -u app.conf.bak app.conf
```

**Save Differences as a Patch**

```console
$ diff -u app.conf.orig app.conf > app.conf.patch
```

**Apply a Patch**

Warning: Changes app.conf in place; try --dry-run first.

```console
$ patch app.conf < app.conf.patch
```

**List Which Files Differ Between Trees**

```console
$ diff -rq release-1.4/ release-1.5/
```

**Show Every Difference Between Trees**

```console
$ diff -r release-1.4/ release-1.5/
```

**Check Two Files Are Identical**

```console
$ cmp -s image-a.img image-b.img && echo same
```

**Print Lines Only in the First List**

```console
$ comm -23 <(sort inventory.txt) <(sort monitored.txt)
```

**Print Lines Only in the Second List**

```console
$ comm -13 <(sort inventory.txt) <(sort monitored.txt)
```

**Print Lines in Both Lists**

```console
$ comm -12 <(sort inventory.txt) <(sort monitored.txt)
```

#### Archives with tar

**Create a Compressed Archive**

```console
$ tar -czf app-backup.tar.gz app/
```

**Create an Archive Without Some Files**

```console
$ tar -czf app-backup.tar.gz --exclude='*.log' app/
```

**List an Archive's Contents**

```console
$ tar -tzf app-backup.tar.gz
```

**Extract into a Chosen Directory**

Warning: Replaces files with the same names in the target directory.

```console
$ tar -xzf app-backup.tar.gz -C /srv/restore
```

**Extract One File**

```console
$ tar -xzf app-backup.tar.gz app/conf/app.conf
```

**Print One File from an Archive**

```console
$ tar -xzf app-backup.tar.gz -O app/conf/app.conf
```

**Extract Without the Top Directory**

```console
$ tar -xzf tool-1.2.3-linux-amd64.tar.gz --strip-components=1 -C /opt/tool
```

**Create an xz Archive**

```console
$ tar -cJf app-backup.tar.xz app/
```

**Create a zstd Archive**

```console
$ tar --zstd -cf app-backup.tar.zst app/
```

**Archive the Files find Selects**

```console
$ find /etc -name '*.conf' -print0 | tar --null -T - -czf conf-backup.tar.gz
```

**Copy a Directory Tree over SSH**

```console
$ tar -C /srv/app -cf - . | ssh <user>@<host> 'tar -C /srv/app -xf -'
```

**Decompress a zstd Image**

```console
$ zstd -d image.img.zst
```

**Decompress an xz Image and Keep It**

```console
$ xz -dk image.img.xz
```

**Test a gzip Archive**

```console
$ gzip -t app-backup.tar.gz
```

**Create a Clean Archive on macOS**

```console
$ COPYFILE_DISABLE=1 tar --no-xattrs -czf app-backup.tar.gz app/
```

#### Checksums and base64

**Print a SHA-256 Checksum on Linux**

```console
$ sha256sum ubuntu.iso
```

**Print a SHA-256 Checksum on macOS**

```console
$ shasum -a 256 ubuntu.iso
```

**Record Checksums for Many Files**

```console
$ sha256sum *.tar.gz > SHA256SUMS
```

**Verify a Checksum List**

```console
$ sha256sum -c SHA256SUMS
```

**Verify a Checksum List on macOS**

```console
$ shasum -a 256 -c SHA256SUMS
```

**Verify Only the Files You Have**

```console
$ sha256sum -c --ignore-missing SHA256SUMS
```

**Verify One File Against a Published Checksum**

```console
$ echo '<sha256>  tool-1.2.3-linux-amd64.tar.gz' | sha256sum -c -
```

**Print Only the Checksum**

```console
$ sha256sum ubuntu.iso | cut -d' ' -f1
```

**Hash a String Without a Newline**

```console
$ printf '%s' 'hello' | sha256sum
```

**Verify an Image Written to a Disk**

```console
$ sudo head -c "$(wc -c < image.img)" /dev/<disk> | sha256sum
```

**Encode a File as base64**

```console
$ base64 < ca.pem > ca.pem.b64
```

**Encode as One Line on Linux**

```console
$ base64 -w 0 < ca.pem
```

**Decode a base64 File**

```console
$ base64 -d < ca.pem.b64 > ca.pem
```

**Decode a base64 String**

```console
$ printf '%s' 'aGVsbG8=' | base64 -d
```

**Decode a base64 API Field**

```console
$ jq -r '.content' file-response.json | base64 -d
```

#### Disk Usage

**Show Free Space on Every Filesystem**

```console
$ df -h
```

**Show Free Space for One Path**

```console
$ df -h /var
```

**Show the Largest Directories**

```console
$ sudo du -xh -d 1 /var 2>/dev/null | sort -h | tail -15
```

**Find Files Larger Than 1 GiB**

```console
$ sudo find / -xdev -type f -size +1G -exec ls -lh {} +
```

**Show a File's Apparent Size**

```console
$ du -h --apparent-size disk.qcow2
```

**Check Inode Use**

```console
$ df -i /var
```

**Find Deleted Files Still Held Open**

```console
$ sudo lsof +L1
```

#### Time Limits and Retries

**Stop a Command After 30 Seconds**

```console
$ timeout 30 ./healthcheck.sh
```

**Kill a Command That Ignores SIGTERM**

```console
$ timeout -k 5 30 ./job.sh
```

**Retry a Command with Backoff**

```console
$ for i in 1 2 3 4 5; do curl -fsS -o /dev/null https://example.com/health && break; echo "attempt $i failed" >&2; sleep $((i * 2)); done
```

**Wait Until a Service Answers**

```console
$ until curl -fsS -o /dev/null http://127.0.0.1:8080/healthz; do sleep 2; done
```

**Wait for a Service with a Deadline**

```console
$ timeout 120 sh -c 'until curl -fsS -o /dev/null http://127.0.0.1:8080/healthz; do sleep 2; done'
```

**Wait for SSH After a Reboot**

```console
$ until nc -z 192.0.2.10 22; do sleep 2; done
```

**Wait for a Host to Answer Ping**

```console
$ until ping -c 1 192.0.2.10 > /dev/null 2>&1; do sleep 2; done
```

#### Process and Job Control

**Run a Command per Input Line**

```console
$ xargs -I{} ssh {} uptime < hosts.txt
```

**Stop the Process on a Port**

Warning: Stops every process listening on that port.

```console
$ lsof -ti tcp:8080 | xargs kill
```

**List Background Jobs**

```console
$ jobs
```

**Run a Command Immune to Hangup**

```console
$ nohup ./long-task.sh > task.log 2>&1 &
```

**Trace a Script's Execution**

```console
$ bash -x <script>.sh
```

#### Linux and macOS Differences

**Print UTC Time in ISO 8601**

```console
$ date -u +%Y-%m-%dT%H:%M:%SZ
```

**Print the Epoch Time**

```console
$ date +%s
```

**Convert Epoch to Date with GNU date**

```console
$ date -u -d @1700000000 +%Y-%m-%dT%H:%M:%SZ
```

**Convert Epoch to Date with BSD date**

```console
$ date -u -r 1700000000 +%Y-%m-%dT%H:%M:%SZ
```

**Convert a Date to Epoch with GNU date**

```console
$ date -u -d '2026-12-01 10:00:00' +%s
```

**Convert a Date to Epoch with BSD date**

```console
$ date -u -j -f '%Y-%m-%d %H:%M:%S' '2026-12-01 10:00:00' +%s
```

**Print Yesterday with GNU date**

```console
$ date -d yesterday +%F
```

**Print Yesterday with BSD date**

```console
$ date -v-1d +%F
```

**Show File Details with GNU stat**

```console
$ stat -c '%a %U:%G %s %n' app.conf
```

**Show File Details with BSD stat**

```console
$ stat -f '%Lp %Su:%Sg %z %N' app.conf
```

**Print Modification Epoch with GNU stat**

```console
$ stat -c %Y app.conf
```

**Print Modification Epoch with BSD stat**

```console
$ stat -f %m app.conf
```

**Resolve a Path Through Symlinks**

```console
$ readlink -f /srv/app/current
```

**Run a Script with GNU Tools on macOS**

```console
$ PATH="$(brew --prefix coreutils)/libexec/gnubin:$PATH" ./build.sh
```

**Edit in Place on GNU sed Only**

```console
$ sed -i 's/foo/bar/g' config.ini
```

**Edit in Place with GNU sed on macOS**

```console
$ gsed -i 's/foo/bar/' file.txt
```

#### zsh Fixes

**Quote a URL with Query Parameters**

```console
$ curl 'https://example.com/api?page=2&per_page=100'
```

**Allow Comments at the zsh Prompt**

```console
$ setopt interactivecomments
```

**Loop over a List in zsh and Bash**

```console
$ hosts=(web-1 web-2); for h in "${hosts[@]}"; do ssh -n "$h" uptime; done
```

#### Script Checks

**Lint a Shell Script**

```console
$ shellcheck <script>.sh
```

**Locate a Command's Binary**

```console
$ command -v <cmd>
```

**Check the Maximum Argument List Size**

```console
$ getconf ARG_MAX
```

### `tmux`

The full [tmux manual](/docs/tmux/) explains each of these.

#### Install and Sessions

**Check the tmux Version**

```console
$ tmux -V
```

**List Sessions**

```console
$ tmux ls
```

**Start a Named Session**

```console
$ tmux new -s <session>
```

**Attach or Create a Session**

```console
$ tmux new -A -s <session>
```

**Attach to a Session**

```console
$ tmux attach -t <session>
```

**Reattach and Detach Other Clients**

```console
$ tmux attach -d -t <session>
```

#### Windows and Panes

**Open a New Window**

```console
$ tmux new-window -t <session> -n <name>
```

**Split the Window into Panes**

```console
$ tmux split-window -t <session> -h
```

**Send Keystrokes to a Pane**

```console
$ tmux send-keys -t <session>:<window>.<pane> '<command>' Enter
```

**Capture a Pane's Contents**

```console
$ tmux capture-pane -p -t <session>:<window>.<pane>
```

#### Configuration and Cleanup

**Reload the Configuration File**

```console
$ tmux source-file ~/.tmux.conf
```

**Kill a Session**

Warning: Ends every process running in that session.

```console
$ tmux kill-session -t <session>
```

**Kill the tmux Server**

Warning: Ends all sessions and every process running inside them.

```console
$ tmux kill-server
```

## Engineering Practice

### PR Review

The full [PR Review manual](/docs/pr_review/) explains each of these.

#### Triage a Backlog

**Fetch Every Pull Request Head**

```console
$ git fetch origin main '+refs/pull/*/head:refs/pr/*'
```

**List Pull Requests Waiting on You**

```console
$ gh pr list -R <owner>/<repo> --search "review-requested:@me"
```

**List Unreviewed Pull Requests Oldest First**

```console
$ gh pr list -R <owner>/<repo> --search "review:none sort:created-asc"
```

**List Dependency Bot Pull Requests**

```console
$ gh pr list -R <owner>/<repo> --app dependabot
```

**List Pull Requests With a Label**

```console
$ gh pr list -R <owner>/<repo> --label <label>
```

**List Pull Requests Into Another Branch**

```console
$ gh pr list -R <owner>/<repo> --base <branch>
```

**Find the Pull Request for a Branch**

```console
$ gh pr list -R <owner>/<repo> --head <branch> --state all
```

**Search Merged Pull Requests Across an Org**

```console
$ gh search prs "<keywords>" --owner <org> --merged --limit 20
```

**Test-Merge a Pull Request in Memory**

```console
$ git merge-tree --write-tree origin/main refs/pr/<n>
```

**Compare Two Pull Requests Commit by Commit**

```console
$ git range-diff origin/main..refs/pr/23 origin/main..refs/pr/27
```

**Retarget a Stacked Pull Request**

```console
$ gh pr edit <upper> -R <owner>/<repo> --base main
```

#### Review a Pull Request

**View a Pull Request's Details**

```console
$ gh pr view <n> -R <owner>/<repo>
```

**Check Required CI Status**

```console
$ gh pr checks <n> -R <owner>/<repo> --required
```

**See the Shape of a Diff**

```console
$ git diff --stat origin/main...refs/pr/<n>
```

**Diff Only the Test Changes**

```console
$ git diff origin/main...refs/pr/<n> -- '*test*'
```

**Find Every Caller of a Symbol**

```console
$ git grep -n '<symbol>' origin/main
```

**Build the Merged Tree in a Worktree**

```console
$ git worktree add --detach ../pr-<n>-merged origin/main
```

**Read a Diff Without Cloning**

```console
$ gh pr diff <n> -R <owner>/<repo>
```

**List Changed Files Without Cloning**

```console
$ gh pr diff <n> -R <owner>/<repo> --name-only
```

**Read the Conversation**

```console
$ gh pr view <n> -R <owner>/<repo> --comments
```

**List Inline Review Comments**

```console
$ gh api --paginate repos/<owner>/<repo>/pulls/<n>/comments --jq '.[] | [.path, (.line // .original_line), .user.login, .body[0:80]] | @tsv'
```

**Compare Two Refs on GitHub**

```console
$ gh api repos/<owner>/<repo>/compare/<base>...<head> --jq '{ahead_by, behind_by, files: [.files[].filename]}'
```

**List Reviews and Their Commits**

```console
$ gh api --paginate repos/<owner>/<repo>/pulls/<n>/reviews --jq '.[] | [.submitted_at, .user.login, .state, .commit_id[0:10]] | @tsv'
```

**List Failing Checks With Links**

```console
$ gh pr checks <n> -R <owner>/<repo> --json name,bucket,link --jq '.[] | select(.bucket == "fail") | [.name, .link] | @tsv'
```

**List Checks on an Older Commit**

```console
$ gh api repos/<owner>/<repo>/commits/<sha>/check-runs --jq '.check_runs[] | [.name, .status, .conclusion] | @tsv'
```

**List Commit Statuses**

```console
$ gh api repos/<owner>/<repo>/commits/<sha>/status --jq '.statuses[] | [.context, .state] | @tsv'
```

**Read Why a Check Failed**

```console
$ gh run view <run-id> -R <owner>/<repo> --log-failed | tail -40
```

**Search Other Repositories for Callers**

```console
$ gh search code "<symbol>" --owner <org> --json repository,path --jq '.[] | [.repository.nameWithOwner, .path] | @tsv'
```

**Check Out the Head in a Worktree**

```console
$ gh pr checkout <n> -R <owner>/<repo> --worktree ../pr-<n>-head
```

**Diff Whole Functions**

```console
$ git diff -W origin/main...refs/pr/<n> -- <file>
```

**See Changes Since Your Last Review**

```console
$ git range-diff origin/main <old-head> refs/pr/<n>
```

**Scan the Pull Request for Secrets**

```console
$ gitleaks git --no-banner --log-opts="origin/main..refs/pr/<n>" .
```

#### Post the Review

**Show the Account gh Posts As**

```console
$ gh api user --jq .login
```

**Switch gh Accounts**

```console
$ gh auth switch --user <login>
```

**Post a Comment Review From a File**

```console
$ gh pr review <n> -R <owner>/<repo> --comment --body-file review.md
```

**Request Changes From a File**

```console
$ gh pr review <n> -R <owner>/<repo> --request-changes --body-file review.md
```

**Approve With Review Text**

```console
$ gh pr review <n> -R <owner>/<repo> --approve --body-file review.md
```

**Comment From a File**

```console
$ gh pr comment <n> -R <owner>/<repo> --body-file reply.md
```

**Edit Your Last Comment**

```console
$ gh pr comment <n> -R <owner>/<repo> --edit-last --body-file reply.md
```

**Close With a Reason**

```console
$ gh pr close <n> -R <owner>/<repo> --comment "<reason>"
```

#### Merge

**Check Merge State and Head**

```console
$ gh pr view <n> -R <owner>/<repo> --json mergeable,mergeStateStatus,reviewDecision,headRefOid
```

**Merge Only the Reviewed Head**

```console
$ gh pr merge <n> -R <owner>/<repo> --squash --delete-branch --match-head-commit <sha>
```

**Merge When the Rules Are Met**

```console
$ gh pr merge <n> -R <owner>/<repo> --auto --squash
```

**Turn Off Auto-Merge**

```console
$ gh pr merge <n> -R <owner>/<repo> --disable-auto
```

**Confirm a Merge**

```console
$ gh pr view <n> -R <owner>/<repo> --json state,mergedAt,mergedBy,mergeCommit --jq '[.state, .mergedAt, .mergedBy.login, .mergeCommit.oid] | @tsv'
```

**Check a Merge Commit Is on Main**

```console
$ git merge-base --is-ancestor <merge-sha> origin/main && echo "on main"
```

**Update a Branch That Is Behind**

```console
$ gh pr update-branch <n> -R <owner>/<repo>
```

#### Open Your Own Pull Request

**Open a Pull Request From a File**

```console
$ gh pr create -R <owner>/<repo> --base main --head <branch> --title "<title>" --body-file pr.md --assignee @me
```

**Open a Draft Pull Request**

```console
$ gh pr create -R <owner>/<repo> --base main --head <branch> --title "<title>" --body-file pr.md --draft
```

**Open a Pull Request From the Commit**

```console
$ gh pr create --fill
```

**Mark a Draft Ready**

```console
$ gh pr ready <n> -R <owner>/<repo>
```

**Turn a Pull Request Back Into a Draft**

```console
$ gh pr ready <n> -R <owner>/<repo> --undo
```

**Replace the Title and Body**

```console
$ gh pr edit <n> -R <owner>/<repo> --title "<title>" --body-file pr.md
```

**Request a Reviewer and Label**

```console
$ gh pr edit <n> -R <owner>/<repo> --add-reviewer <login> --add-label <label> --add-assignee <login>
```

**List Linked Issues**

```console
$ gh pr view <n> -R <owner>/<repo> --json closingIssuesReferences --jq '.closingIssuesReferences[] | [.number, .title] | @tsv'
```

**Rebase the Branch on GitHub**

```console
$ gh pr update-branch <n> -R <owner>/<repo> --rebase
```

### Executable Standards

The full [Executable Standards manual](/docs/executable_standards/) explains each of these.

#### Policy Enforcement Tools

**Install pre-commit**

```console
$ pipx install pre-commit==<version>
```

**Install the Git Hooks**

```console
$ pre-commit install
```

**Run the Policy's Own Tests**

```console
$ conftest verify --policy policy
```

**Lint a GitHub Actions Workflow**

```console
$ actionlint .github/workflows/<workflow>.yml
```

### Testing

The full [Testing manual](/docs/testing/) explains each of these.

#### Run Tests and Linters

**Run All Go Tests**

```console
$ go test ./...
```

**Run Tests with Race Detection and Shuffle**

```console
$ go test -race -shuffle=on ./...
```

**Run Python Tests Quietly**

```console
$ pytest -q
```

**Lint a Shell Script**

```console
$ shellcheck <script>.sh
```

**Generate a Coverage Profile**

```console
$ go test -coverprofile=cover.out ./...
```

**Validate Terraform Configuration**

```console
$ terraform validate
```

**Run Go Tests Without the Test Cache**

```console
$ go test -count=1 ./...
```

#### Work in a Throwaway Place

**Create a Private Temporary Directory**

```console
$ work=$(mktemp -d)
```

**Copy Test Data Into the Temporary Directory**

```console
$ cp -a <data-dir> "$work/"
```

**Make a Consistent Copy of a Live SQLite Database**

```console
$ sqlite3 <app>.db ".backup '$work/<app>.db'"
```

**Record Checksums of Your Real Settings Files**

```console
$ shasum -a 256 ~/.gitconfig ~/.kube/config > "$work/real-config.sha256"
```

**Run a Tool With a Fake Home Directory**

```console
$ HOME="$work/home" git config --global user.name "Test User"
```

**Run a Tool With an Empty Environment**

```console
$ env -i HOME="$work/home" PATH=/usr/bin:/bin <tool> --version
```

**Check Your Real Settings Files Are Unchanged**

```console
$ shasum -a 256 -c "$work/real-config.sha256"
```

**Open a Shell in a Disposable Container With Work Mounted Read-Only**

```console
$ docker run --rm -it -v "$PWD":/src:ro -w /src <image> sh
```

**Run a Command in a Container With No Network**

```console
$ docker run --rm --network none -v "$PWD":/src:ro -w /src <image> <command>
```

**Read a Tool's Help From Its Image Without Installing It**

```console
$ docker run --rm --entrypoint <binary> <image> --help
```

**Start a Labeled Test Container in the Background**

```console
$ docker run -d --label purpose=test --name <test-name> <image>
```

**List Labeled Test Containers**

```console
$ docker ps -a --filter label=purpose=test
```

#### Disposable Local Clusters

**Create a k3d Cluster Without Changing Your Kubeconfig**

```console
$ k3d cluster create <test-name> --kubeconfig-update-default=false
```

**Write a k3d Cluster's Kubeconfig to a File**

```console
$ k3d kubeconfig get <test-name> > "$work/kubeconfig"
```

**Point kubectl at the Test Kubeconfig**

```console
$ export KUBECONFIG="$work/kubeconfig"
```

**Create a kind Cluster With Its Own Kubeconfig**

```console
$ kind create cluster --name <test-name> --kubeconfig "$work/kubeconfig" --wait 120s
```

**Load a Local Image Into a kind Cluster**

```console
$ kind load docker-image <image>:<tag> --name <test-name>
```

**Import a Local Image Into a k3d Cluster**

```console
$ k3d image import <image>:<tag> -c <test-name>
```

**Delete a k3d Cluster**

Warning: Destroys the cluster and every workload and volume in it.

```console
$ k3d cluster delete <test-name>
```

**Delete a kind Cluster**

Warning: Destroys the cluster and every workload and volume in it.

```console
$ kind delete cluster --name <test-name> --kubeconfig "$work/kubeconfig"
```

**List k3d Clusters**

```console
$ k3d cluster list
```

**List kind Clusters**

```console
$ kind get clusters
```

#### Background Test Servers

**Check Whether a Port Is Free**

```console
$ lsof -nP -iTCP:18080 -sTCP:LISTEN
```

**Start a Server in the Background With a Log**

```console
$ ./<server> --port 18080 > "$work/server.log" 2>&1 &
```

**Save the Background Process ID**

```console
$ pid=$!
```

**Wait Up to 30 Seconds for a Server to Answer**

```console
$ timeout 30 sh -c 'until curl -fs -o /dev/null http://127.0.0.1:18080/healthz; do sleep 1; done'
```

**Read the End of the Server Log**

```console
$ tail -n 50 "$work/server.log"
```

**Check the Started Process Is Still Running**

```console
$ kill -0 "$pid"
```

**Stop Exactly the Process You Started**

```console
$ kill "$pid"
```

**Wait for the Stopped Process to Exit**

```console
$ wait "$pid"
```

**Start a Server That Survives Closing the Terminal**

```console
$ nohup ./<server> --port 18080 > "$work/server.log" 2>&1 &
```

**Write the Background Process ID to a File**

```console
$ echo "$!" > "$work/server.pid"
```

**Stop a Server by the Process ID in a File**

```console
$ kill "$(cat "$work/server.pid")"
```

#### Ask a Service With curl

**Print Only the HTTP Status Code**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18080/
```

**Fail on HTTP Errors**

```console
$ curl -fsS http://127.0.0.1:18080/healthz
```

**Follow Redirects and Print the Final URL**

```console
$ curl -sSL -o /dev/null -w '%{http_code} %{url_effective}\n' http://example.com/
```

**Show Response Headers Only**

```console
$ curl -sS -D - -o /dev/null https://example.com/
```

**Send a Browser Origin Header**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://example.org' http://127.0.0.1:18080/<form-path>
```

**Post JSON to an API**

```console
$ curl -fsS -X POST -H 'Content-Type: application/json' -d '{"name": "test-item"}' http://127.0.0.1:18080/api/items
```

**Time Each Phase of a Request**

```console
$ curl -s -o /dev/null -w 'dns %{time_namelookup} connect %{time_connect} tls %{time_appconnect} first-byte %{time_starttransfer} total %{time_total}\n' https://example.com/
```

**Test a Name Against a Chosen Address**

```console
$ curl -sS -o /dev/null -w '%{http_code}\n' --resolve app.example.com:443:192.0.2.20 https://app.example.com/healthz
```

#### Wait With a Limit

**Poll a Check With a Time Limit and Report the Result**

```console
$ timeout 60 sh -c 'until curl -fs -o /dev/null http://127.0.0.1:18080/healthz; do sleep 2; done'; echo "exit status: $?"
```

**Wait for a Ready Line in a Log**

```console
$ timeout 60 sh -c 'until grep -q "listening on" <log-file>; do sleep 1; done'
```

**Wait for Another Process to Finish**

```console
$ timeout 600 sh -c 'while kill -0 <pid> 2>/dev/null; do sleep 5; done'
```

**Wait for a PostgreSQL Container to Accept Connections**

```console
$ timeout 60 sh -c 'until docker exec <container> pg_isready -q; do sleep 1; done'
```

**Read a Container's Health Status**

```console
$ docker inspect -f '{{.State.Health.Status}}' <container>
```

**Wait for a Rollout With a Timeout**

```console
$ kubectl -n <namespace> rollout status deployment/<deployment> --timeout=120s
```

**Wait for Labeled Pods to Be Ready**

```console
$ kubectl -n <namespace> wait --for=condition=Ready pod -l app=<app> --timeout=120s
```

**Wait for a Job to Complete**

```console
$ kubectl -n <namespace> wait --for=condition=Complete job/<job> --timeout=300s
```

**Wait for a Field to Reach a Value**

```console
$ kubectl -n <namespace> wait --for=jsonpath='{.status.phase}'=Ready <kind>/<name> --timeout=120s
```

**Wait for an Object to Be Deleted**

```console
$ kubectl -n <namespace> wait --for=delete pod/<pod> --timeout=60s
```

#### Compare Before and After

**Save a Copy of a File Before Editing It**

```console
$ cp -p /etc/<app>/config.yaml "$work/config.yaml.before"
```

**Show What Changed in a File**

```console
$ diff -u "$work/config.yaml.before" /etc/<app>/config.yaml
```

**List Files That Differ Between Two Trees**

```console
$ diff -rq <dir-a> <dir-b>
```

**Compare Two JSON Files by Content**

```console
$ diff <(jq -S . before.json) <(jq -S . after.json)
```

**Prove Two Files Are Identical**

```console
$ cmp -s <file-a> <file-b> && echo identical || echo different
```

**Write a Checksum Manifest of a Directory**

```console
$ (cd <source-dir> && find . -type f -exec shasum -a 256 {} + | sort -k 2) > "$work/manifest.sha256"
```

**Check a Copy Against a Checksum Manifest**

```console
$ (cd <copy-dir> && shasum -a 256 -c "$work/manifest.sha256")
```

**Count Rows in a Table**

```console
$ psql 'service=<service-name>' -At -c 'SELECT count(*) FROM <table>'
```

**Count Files in a Tree**

```console
$ find <dir> -type f | wc -l
```

**Archive a Configuration Directory**

```console
$ sudo tar -czf "$work/<app>-config.tar.gz" -C /etc <app>
```

**List an Archive's Contents**

```console
$ tar -tzf "$work/<app>-config.tar.gz"
```

**Restore an Archive Into a Scratch Directory**

```console
$ mkdir "$work/restore" && tar -xzf "$work/<app>-config.tar.gz" -C "$work/restore"
```

**Compare a Restored Copy With the Original**

```console
$ sudo diff -r /etc/<app> "$work/restore/<app>"
```

**Record an Archive's Checksum**

```console
$ shasum -a 256 "$work/<app>-config.tar.gz" > "$work/<app>-config.tar.gz.sha256"
```

#### Read Structured Output

**List Pods That Are Not Running**

```console
$ kubectl -n <namespace> get pods -o json | jq -r '.items[] | select(.status.phase != "Running") | .metadata.name'
```

**Turn a JSON Field Into a Pass or Fail**

```console
$ curl -fsS http://127.0.0.1:18080/healthz | jq -e '.status == "ok"'
```

**Count JSON Items With Python**

```console
$ curl -fsS http://127.0.0.1:18080/api/items | python3 -c 'import json, sys; print(len(json.load(sys.stdin)))'
```

**List Filesystems More Than 80 Percent Full**

```console
$ df -P | awk 'NR > 1 && $5+0 > 80 {print $6, $5}'
```

**Print a Time Window From a Log**

```console
$ sed -n '/2026-12-01T10:00/,/2026-12-01T10:05/p' <app>.log
```

**Print a Range of Lines**

```console
$ sed -n '130,150p' <file>
```

**Count Responses by HTTP Status**

```console
$ awk '{print $9}' access.log | sort | uniq -c | sort -rn
```

**Count Matching Lines**

```console
$ grep -c 'ERROR' <app>.log
```

#### Make It Fail and Repeat It

**Print a Command's Exit Status**

```console
$ bash archive.sh; echo "exit status: $?"
```

**Check a Failure Prints the Expected Message**

```console
$ bash archive.sh 2>&1 | grep -F 'usage:'
```

**Check a Read-Only Identity Is Refused a Write**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' -X PUT --data test --netrc-file "$work/read-only.netrc" https://api.example.test/items/<id>
```

**Stop a Dependency on Purpose**

```console
$ docker stop <dependency-container>
```

**Request With a Time Limit While a Dependency Is Down**

```console
$ curl -s -o /dev/null -w '%{http_code}\n' --max-time 10 http://127.0.0.1:18080/api/items
```

**Start the Dependency Again**

```console
$ docker start <dependency-container>
```

**Run a Command on Each CPU Architecture**

```console
$ for p in linux/amd64 linux/arm64; do docker run --rm --platform "$p" <image> uname -m; done
```

**Apply a Manifest a Second Time to Prove It Settles**

```console
$ kubectl apply -f <manifest>.yaml
```

**Run a Playbook a Second Time to Prove It Settles**

```console
$ ansible-playbook -i <inventory> site.yml
```

#### Clean Up

**Find Processes You Started by Command Line**

```console
$ pgrep -f '<server> --port 18080'
```

**Remove All Labeled Test Containers**

Warning: Stops and deletes every container that carries the test label.

```console
$ docker rm -f $(docker ps -aq --filter label=purpose=test)
```

**Print the Work Directory Path**

```console
$ echo "$work"
```

**Remove the Work Directory**

Warning: Deletes the work directory and every copy and backup in it.

```console
$ rm -rf -- "$work"
```

### Software Teams

The full [Software Teams manual](/docs/software_teams/) explains each of these.

#### Code Ownership History

**Find Who Has Changed a Path Recently**

```console
$ git shortlog -sn --since="12 months ago" HEAD -- <path>
```

### Open Source Repos

The full [Open Source Repos manual](/docs/open_source_repos/) explains each of these.

#### Create and Open the Repository

**Create a Private Repository From a Local One**

```console
$ gh repo create <owner>/<repo> --private --description "<one-line description>" --source . --remote origin --push
```

**Set Description, Home Page and Topics**

```console
$ gh repo edit <owner>/<repo> --description "<one-line description>" --homepage https://example.com --add-topic <topic>
```

**Review Settings Before Going Public**

```console
$ gh repo view <owner>/<repo> --json visibility,defaultBranchRef,licenseInfo,isSecurityPolicyEnabled
```

**Make a Repository Public**

Warning: Exposes the full history to anyone, and copies cannot be recalled.

```console
$ gh repo edit <owner>/<repo> --visibility public --accept-visibility-change-consequences
```

**List Public Repositories of an Organization**

```console
$ gh repo list <org> --visibility public --limit 200 --json name,pushedAt,isArchived --jq '.[] | [.name, .pushedAt, .isArchived] | @tsv'
```

**Archive a Repository**

Warning: Makes the repository read-only until an owner unarchives it.

```console
$ gh repo archive <owner>/<repo> --yes
```

**Write the Apache-2.0 License Text**

```console
$ gh repo license view Apache-2.0 > LICENSE
```

**Check the Community Health Score**

```console
$ gh api repos/<owner>/<repo>/community/profile --jq '{health_percentage, files: (.files | map_values(. != null))}'
```

#### Signing and Releases

**Sign Off a Commit for DCO**

```console
$ git commit -s -m "<message>"
```

**Create a Signed Tag**

```console
$ git tag -s <version> -m "<version>"
```

**Publish a Release from a Verified Tag**

```console
$ gh release create <version> --verify-tag --generate-notes
```

**Sign a Release Manifest**

```console
$ cosign sign-blob --yes --bundle SHA256SUMS.sigstore.json SHA256SUMS
```

**Verify a Build Attestation**

```console
$ gh attestation verify <file> --repo <owner>/<repo>
```

**Check a Commit's Signature**

```console
$ git log -1 --show-signature
```

**Sign and Sign Off a Commit**

```console
$ git commit -S -s -m "fix: handle empty input in the parser"
```

**Add a Missing Sign-Off to Every Commit**

```console
$ git rebase --signoff origin/main
```

**Register an SSH Signing Key**

```console
$ gh ssh-key add ~/.ssh/id_ed25519.pub --type signing --title "<title>"
```

**Register a GPG Key**

```console
$ gh gpg-key add <key-id>.asc
```

**Show GitHub's Signature Verdict**

```console
$ gh api repos/<owner>/<repo>/commits/<sha> --jq '.commit.verification | {verified, reason}'
```

**Verify a Tag Signature**

```console
$ git tag -v v1.4.0
```

**List Recent Releases**

```console
$ gh release list -R <owner>/<repo> --limit 5
```

**Create a Release With Assets and Notes**

```console
$ gh release create v1.4.0 dist/* --verify-tag --title "v1.4.0" --notes-file <file>
```

**Publish a Prerelease**

```console
$ gh release create v1.5.0-rc.1 --verify-tag --prerelease --generate-notes
```

**Replace Release Notes**

```console
$ gh release edit v1.4.0 --notes-file <file>
```

**Download Release Assets by Pattern**

```console
$ gh release download v1.4.0 -R <owner>/<repo> --pattern '<glob>' --dir <dir>
```

**Verify a Release Attestation**

```console
$ gh release verify v1.4.0 -R <owner>/<repo>
```

**Verify a Downloaded Release Asset**

```console
$ gh release verify-asset v1.4.0 <file> -R <owner>/<repo>
```

**Verify Provenance From the Release Workflow**

```console
$ gh attestation verify <file> --repo <owner>/<repo> --signer-workflow <owner>/<repo>/.github/workflows/release.yml
```

**Check Downloads Against the Manifest**

```console
$ sha256sum --check --ignore-missing SHA256SUMS
```

#### Security Reports and Advisories

**Turn On Private Vulnerability Reporting**

```console
$ gh api -X PUT repos/<owner>/<repo>/private-vulnerability-reporting
```

**List Security Advisories**

```console
$ gh api repos/<owner>/<repo>/security-advisories --jq '.[] | [.ghsa_id, .state, .severity, .summary] | @tsv'
```

**Request a CVE for an Advisory**

```console
$ gh api -X POST repos/<owner>/<repo>/security-advisories/<ghsa-id>/cve
```

**Publish an Advisory**

Warning: Makes the advisory public at once; it cannot be made private again.

```console
$ gh api -X PATCH repos/<owner>/<repo>/security-advisories/<ghsa-id> -f state=published
```

#### Rules on Main

**List Rulesets**

```console
$ gh ruleset list -R <owner>/<repo>
```

**Show One Ruleset**

```console
$ gh ruleset view <ruleset-id> -R <owner>/<repo>
```

**Show Every Rule on a Branch**

```console
$ gh ruleset check main -R <owner>/<repo>
```

**Check the Ruleset Bypass List**

```console
$ gh api repos/<owner>/<repo>/rulesets/<ruleset-id> --jq '.bypass_actors'
```

**Save a Ruleset Before Editing**

```console
$ gh api repos/<owner>/<repo>/rulesets/<ruleset-id> > ruleset-before.json
```

**Replace a Ruleset From a File**

Warning: Replaces the whole rule list; a missing rule is removed.

```console
$ gh api -X PUT repos/<owner>/<repo>/rulesets/<ruleset-id> --input ruleset-new.json
```

**Allow Squash Merges Only**

```console
$ gh repo edit <owner>/<repo> --enable-squash-merge --enable-merge-commit=false --enable-rebase-merge=false --delete-branch-on-merge
```

**Check CODEOWNERS for Errors**

```console
$ gh api repos/<owner>/<repo>/codeowners/errors --jq '.errors'
```

#### Issues and Labels

**List Labels**

```console
$ gh label list -R <owner>/<repo>
```

**Create a Label**

```console
$ gh label create "kind/bug" -R <owner>/<repo> --color d73a4a --description "Something does not work as documented"
```

**Copy Labels From Another Repository**

```console
$ gh label clone <source-owner>/<source-repo> -R <owner>/<repo>
```

**List Starter Issues**

```console
$ gh issue list -R <owner>/<repo> --label "good first issue"
```

**List Unassigned Issues Oldest First**

```console
$ gh issue list -R <owner>/<repo> --search "no:assignee sort:created-asc" --limit 50
```

**File an Issue From a File**

```console
$ gh issue create -R <owner>/<repo> --title "<title>" --body-file issue.md --label <label> --assignee <login>
```

**Assign and Label an Issue**

```console
$ gh issue edit <n> -R <owner>/<repo> --add-assignee <login> --add-label <label>
```

**Close an Issue as Not Planned**

```console
$ gh issue close <n> -R <owner>/<repo> --reason "not planned" --comment "<why>"
```

#### Harden CI and Scanning

**Show Default Token Permissions**

```console
$ gh api repos/<owner>/<repo>/actions/permissions/workflow
```

**Make the Default Token Read-Only**

```console
$ gh api -X PUT repos/<owner>/<repo>/actions/permissions/workflow -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false
```

**Show Code Scanning Default Setup**

```console
$ gh api repos/<owner>/<repo>/code-scanning/default-setup --jq '{state, languages}'
```

**Turn On Code Scanning Default Setup**

```console
$ gh api -X PATCH repos/<owner>/<repo>/code-scanning/default-setup -f state=configured
```

**List Open Code Scanning Alerts**

```console
$ gh api --paginate "repos/<owner>/<repo>/code-scanning/alerts?state=open&per_page=100" --jq '.[] | [.number, .rule.id, (.rule.security_severity_level // .rule.severity), .most_recent_instance.location.path, .most_recent_instance.location.start_line] | @tsv'
```

**Dismiss a Code Scanning Alert**

```console
$ gh api -X PATCH repos/<owner>/<repo>/code-scanning/alerts/<number> -f state=dismissed -f dismissed_reason="false positive" -f dismissed_comment="<why it is safe>"
```

**Turn On Secret Scanning**

```console
$ gh repo edit <owner>/<repo> --enable-secret-scanning
```

**Turn On Push Protection**

```console
$ gh repo edit <owner>/<repo> --enable-secret-scanning-push-protection
```

**List Open Secret Scanning Alerts**

```console
$ gh api --paginate "repos/<owner>/<repo>/secret-scanning/alerts?state=open" --jq '.[] | [.number, .secret_type_display_name, .created_at] | @tsv'
```

**Resolve a Secret Scanning Alert**

```console
$ gh api -X PATCH repos/<owner>/<repo>/secret-scanning/alerts/<number> -f state=resolved -f resolution=revoked -f resolution_comment="<what you rotated>"
```

**Turn On Dependabot Alerts**

```console
$ gh api -X PUT repos/<owner>/<repo>/vulnerability-alerts
```

**Turn On Dependabot Security Updates**

```console
$ gh api -X PUT repos/<owner>/<repo>/automated-security-fixes
```

**List Open Dependabot Alerts**

```console
$ gh api --paginate "repos/<owner>/<repo>/dependabot/alerts?state=open&per_page=100" --jq '.[] | [.number, .security_advisory.severity, .dependency.package.name, .dependency.manifest_path, (.security_vulnerability.first_patched_version.identifier // "no fix")] | @tsv'
```

**Scan Workflows With Scorecard**

```console
$ scorecard --local=. --checks=Pinned-Dependencies,Token-Permissions,Dangerous-Workflow --show-details
```

#### Access and Governance

**List Direct Collaborators and Roles**

```console
$ gh api --paginate "repos/<owner>/<repo>/collaborators?affiliation=direct" --jq '.[] | [.login, .role_name] | @tsv'
```

**List Outside Collaborators**

```console
$ gh api --paginate "repos/<owner>/<repo>/collaborators?affiliation=outside" --jq '.[].login'
```

**List Teams With Access**

```console
$ gh api repos/<owner>/<repo>/teams --jq '.[] | [.slug, .permission] | @tsv'
```

**Remove a Collaborator**

Warning: Removes their access at once.

```console
$ gh api -X DELETE repos/<owner>/<repo>/collaborators/<login>
```

### CNCF Landscape

The full [CNCF Landscape manual](/docs/cncf_landscape/) explains each of these.

#### Helm and Kubernetes Checks

**Check the Helm Version**

```console
$ helm version --short
```

**List Deployments with Their Images**

```console
$ kubectl get deployments -n <namespace> -o 'custom-columns=NAME:.metadata.name,IMAGE:.spec.template.spec.containers[*].image'
```

**Check Whether a Repository Is Still Maintained**

```console
$ curl -s https://api.github.com/repos/<owner>/<repo> | jq '{archived, pushed_at}'
```

**Check Pod Resource Usage**

```console
$ kubectl top pods -n <namespace>
```

## AI and Agents

### LLMs and Agents

The full [LLMs and Agents manual](/docs/llms_agents/) explains each of these.

#### Local Model Management

**List Loaded Models**

```console
$ ollama ps
```

**List Models from the API**

```console
$ curl -s http://localhost:11434/v1/models
```

**Read a Compose Service's Logs**

```console
$ docker compose logs <service>
```

### Generative AI on Kubernetes

The full [Generative AI on Kubernetes manual](/docs/genai_kubernetes/) explains each of these.

#### GPU and Container Checks

**Check GPU Memory Usage**

```console
$ nvidia-smi -q -d MEMORY
```

**Check GPU Capacity Across Nodes**

```console
$ kubectl describe nodes | grep -E "^Name:|nvidia.com/gpu"
```

**Read a Crashed Container's Previous Logs**

```console
$ kubectl -n <namespace> logs deploy/<name> --previous --tail=50
```

### MCP Agents

The full [MCP Agents manual](/docs/mcp_agents/) explains each of these.

#### MCP Server Discovery

**List an MCP Server's Tools**

```console
$ npx -y @modelcontextprotocol/inspector@<version> --cli <command> --method tools/list
```

**Search the MCP Server Registry**

```console
$ curl -s 'https://registry.modelcontextprotocol.io/v0.1/servers?search=<query>&limit=5'
```

### Harnesses, Graphs, and Loops

The full [Harnesses, Graphs, and Loops manual](/docs/agent_harnesses/) explains each of these.

#### Temporal Workflow Inspection

**Show a Temporal Workflow's History**

```console
$ temporal workflow show -w <workflow-id>
```

**Check Workers Polling a Task Queue**

```console
$ temporal task-queue describe --task-queue <queue>
```

## The Other Volumes

- [Volume 1: Clusters, Containers and Networks](/docs/command_bible_volume_1/): Start Here; Orchestration and Management; Runtime; Networking.
- [Volume 2: Machines, Provisioning and Identity](/docs/command_bible_volume_2/): Hardware; Provisioning; Identity and Access.
- [Volume 3: Security, Delivery and Cloud](/docs/command_bible_volume_3/): Policy and Scanning; App Definition and Delivery; Cloud Providers.
- [Volume 4: Data, Messaging and Observability](/docs/command_bible_volume_4/): Data and Storage; Streaming and Messaging; Observability and Analysis.

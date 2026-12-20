---
title: "Python Field Manual"
description: "Python for platform tooling: environments with uv, the idioms reviewers expect, type hints, threads and asyncio, testing with pytest, two hands-on tools, and deploying a Python service."
sidebar:
  label: "Python"
  order: 110
---

Download the [Python PDF](/field-manuals/python.pdf) for offline use, the [EPUB](/field-manuals/epub/python.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#python-field-manual).

## About This Manual

This manual covers Python as the language for platform tooling, automation scripts and small services. It explains how Python thinks, how to set up projects with `uv`, the idioms a reviewer expects, the standard library modules you use most, type checking with `mypy`, error handling for unattended scripts, threads and `asyncio`, and testing with `pytest`. Then you build two small tools, test them, and deploy a Python service with Docker Compose and Kubernetes. It is for an engineer who already writes code in another language; it is not a first programming course. [The Shell and Coreutils manual](/docs/shell_coreutils/) covers the shell pipelines this manual compares against, and [the Docker manual](/docs/docker/) and [the Kubernetes manual](/docs/kubernetes/) cover the tools the deploy section uses. To set up a project, start at [Set Up a Project Environment](#set-up-a-project-environment). To fix a failure, go to [Failure Modes and Fixes](#failure-modes-and-fixes).

Every version here was checked against the official Python, uv, mypy and pytest release pages on 2026-12-12. This manual is written against the **CPython 3.14** series; its latest patch, **3.14.11**, was released on 2026-12-08. **CPython 3.15** is the newest feature release (latest patch 3.15.3, released the same day); where 3.15 changes behavior that this manual relies on, the text says so. The current tools are **uv 0.13.15** (released 2026-12-12), **mypy 2.4.1** and **pytest 9.2.0**. The lab output shown comes from CPython 3.14.7 and uv 0.10.11 on macOS arm64, with `pytest` 9.2.0 and `mypy` 2.4.1 fetched through `uvx`.

## Purpose and Scope

Python is an interpreted language: you run the source file directly with the `python3` program, with no separate build step. If you come from a compiled language, the first difference is that Python checks only the syntax before the program starts. A typo in an attribute name is not caught in advance. You find it when execution reaches that line. In Go or Rust, the compiler runs these checks for you. In Python, you add them yourself with type hints, a linter and tests. Four ideas explain most of the language.

First, everything is an object, including functions, classes and modules. A function is a value: you can pass it to another function, store it in a dict and return it. A class is an object that creates other objects. This is why callbacks, decorators and plugin registries are common in Python: they pass ordinary values around.

Second, a variable is a name bound to an object, not a box that holds a copy. Assignment never copies; it points another name at the same object. For example, after `a = [1]` and `b = a`, the call `b.append(2)` changes the list that `a` also names, so `a` is now `[1, 2]`. This surprises most people who come from languages that copy values on assignment, and it causes the mutable default argument bug described in [Failure Modes and Fixes](#a-default-argument-keeps-old-data-between-calls).

Third, the data model is a set of named hooks. Python defines built-in behavior through dunder methods, which are methods whose names start and end with a double underscore, such as `__len__`, `__iter__` and `__enter__`. `len(x)` calls `x.__len__()`, a `for` loop calls `__iter__`, and a `with` block calls `__enter__` and `__exit__`. When you know the hooks, the built-in syntax is predictable.

Fourth, readability is the shared rule. Python usually has one preferred way to write a thing, and teams enforce it with formatters and linters. Code that ignores the common idioms is harder for the next person to change.

If you know Go, the trade-off is this: Python gives up compile-time checks and raw speed. In return you get a large standard library, a REPL (read-eval-print loop, the interactive prompt you get when you run `python3` with no arguments) to test ideas in, and much less code for the same automation task. You add the checks back with `mypy`, `ruff` (a linter) and `pytest`.

## Set Up a Project Environment

Before you write code, you decide which interpreter runs it and where its packages go. This section sets up an isolated environment for each project, so one project's packages never break another project or the host. The figure shows where each piece lives and what `uv sync` does with it.

<figure class="pfm-fig">
  <img class="fig-l" src="/diagrams/python-light.svg" alt="How a Python project gets its own environment. 1: uv sync reads the dependencies declared in pyproject.toml. 2: it writes the exact resolved versions to uv.lock, which you commit. 3: it installs those versions into the project's .venv directory, which has its own site-packages folder and links to a base interpreter instead of copying it. The system Python belongs to the operating system and gets no project packages. Command-line tools such as ruff and mypy run through pipx or uvx, each in its own separate environment." width="760" height="376" loading="lazy" />
  <img class="fig-d" src="/diagrams/python-dark.svg" alt="" aria-hidden="true" width="760" height="376" loading="lazy" />
  <figcaption>Project packages go only into .venv, built from pyproject.toml and pinned by uv.lock. The system Python and the tool environments never receive them.</figcaption>
</figure>

### Find the Interpreter and Its Version

A host often has several Python interpreters: the operating system's, one from Homebrew or a package repository, and ones that `uv` manages. Before you debug an install or a script, find out which one answers to `python3` and what version it is.

Print the version of the `python3` on your `PATH`, the first thing to check when a script needs a newer feature:

```console
$ python3 --version
```

Print the full version with the compiler and build date, which tells two builds of the same version apart:

```console
$ python3 -VV
```

List every `python3` on your `PATH` in the order the shell searches them, to see which one a bare `python3` runs and which ones it hides:

```console
$ which -a python3
```

Exit with status 1 when the interpreter is older than 3.12, so an install script can stop early with a clear check instead of failing later on new syntax:

```console
$ python3 -c "import sys; sys.exit(sys.version_info < (3, 12))"
```

Print the `site-packages` folder this interpreter installs into, to see where a package went or why another interpreter cannot import it:

```console
$ python3 -c "import sysconfig; print(sysconfig.get_paths()['purelib'])"
```

Print the module search path, `sys.path`, and whether the per-user `site-packages` folder is on it, when an import finds the wrong copy of a module:

```console
$ python3 -m site
```

When the host has no suitable Python, `uv` can download and manage one for you without touching the system Python. Install CPython 3.14:

```console
$ uv python install 3.14
```

Pin the project to that version. `uv` writes it to a `.python-version` file that every later `uv` command in the project reads, so the whole team runs the same series:

```console
$ uv python pin 3.14
```

Print the path of the interpreter `uv` would use in the current directory, to confirm the pin and the `.venv` agree:

```console
$ uv python find
```

### Use a Virtual Environment, Not the System Python

The `python3` that comes with the operating system is the system Python. It belongs to the operating system and its package manager, so do not install your own packages into it. If you install packages into it with `sudo pip`, you can replace a version that a system tool depends on and break the host. Recent Debian and Ubuntu releases and Homebrew block this with an `externally-managed-environment` error. On a locked-down host you may also have no write access. Give every project its own environment instead.

A virtual environment, or venv, is a directory that holds links to an interpreter and its own `site-packages` folder, the folder where installed packages go. Activating a venv puts its `python` and `pip` first on your `PATH`, so installs go into the project, not the host.

Create the environment in a `.venv` directory inside the project:

```console
$ python3 -m venv .venv
```

Activate it in the current shell:

```console
$ source .venv/bin/activate
```

Install a package into it. `httpx` is a third-party HTTP client, used here as an example:

```console
$ python -m pip install httpx
```

:::note
Activation is optional: it only changes `PATH` in the current shell. `.venv/bin/python script.py` runs the same interpreter without activating anything. Use that form in a systemd unit or a cron job, where no shell runs the activate script.
:::

### Manage a Virtual Environment

A virtual environment is a folder you can throw away and rebuild, so treat it as disposable and keep what defines it in `requirements.txt` or `pyproject.toml`. These commands cover its everyday life.

Leave the active environment and return to the interpreter your shell had before:

```console
$ deactivate
```

Run a script with the environment's interpreter without activating it, the form to use in a systemd unit, a crontab line or a container entry point:

```console
$ .venv/bin/python script.py
```

Create an environment and upgrade its `pip` to the newest release in the same step, so you do not install with the older `pip` that the interpreter bundled:

```console
$ python3 -m venv --upgrade-deps .venv
```

Empty an existing environment and create it again in the same folder, when packages are in a state you no longer trust. Every package in it is removed:

```console
$ python3 -m venv --clear .venv
```

Give the environment a prompt name, so the shell shows `(tracktools)` instead of `(.venv)` and you can tell projects apart:

```console
$ python3 -m venv --prompt tracktools .venv
```

Show which base interpreter and version an environment was built from. An environment points at that interpreter, so an upgrade or removal of it breaks the environment:

```console
$ cat .venv/pyvenv.cfg
```

Create an environment with `uv` for a chosen Python version, which also works on hosts that lack the `venv` module or the version you need:

```console
$ uv venv --python 3.12
```

### Manage Dependencies With `uv` and `pyproject.toml`

`pip` is the package installer that ships with Python. `uv` is a faster replacement that also creates the environment, installs the Python version you ask for, and writes a lock file. A lock file records the exact version of every package, including the packages your packages depend on, so every install gets the same set. This manual uses `uv` for new work. Both tools read the same project file.

A project's name and dependencies live in `pyproject.toml`, the standard project file, the way `go.mod` describes a Go module. This minimal one declares the project, the Python versions it supports, one runtime dependency, and a `dev` group for tools that only developers need:

```toml
[project]
name = "tracktools"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = ["httpx>=0.28"]

[dependency-groups]
dev = ["pytest>=8", "mypy>=1.13"]
```

Create the environment, resolve every dependency and write `uv.lock` with one command:

```console
$ uv sync
```

Run a command inside the project environment:

```console
$ uv run pytest
```

`uv run` needs no activate step. If the environment is out of date with `pyproject.toml` or `uv.lock`, it updates the environment first.

To add a runtime dependency later, name it with `uv add`. It updates `pyproject.toml` and `uv.lock` and installs the package. `uv add --dev <tool>` adds to the `dev` group instead:

```console
$ uv add httpx
```

Commit `uv.lock` so that a rebuild on another machine, or offline on an edge device, installs the same versions.

Remove a dependency you no longer use. `uv` takes it out of `pyproject.toml` and `uv.lock` and uninstalls it from the environment:

```console
$ uv remove httpx
```

Upgrade one locked package to its newest allowed version and leave every other pin alone, the safe way to take a single security fix:

```console
$ uv lock --upgrade-package httpx
```

Install exactly what `uv.lock` records and fail if the lock no longer matches `pyproject.toml`. Use this in CI and image builds, where a silent re-lock would ship versions nobody reviewed:

```console
$ uv sync --locked
```

Install the runtime dependencies only, without the `dev` group, for a production environment or a container image:

```console
$ uv sync --no-dev
```

Run a script with an extra package that the project does not declare, for a one-off task. `uv` adds the package for this run only:

```console
$ uv run --with rich script.py
```

Use `uv`'s faster `pip`-compatible interface in a project that is not managed by `uv`, such as one that only has a `requirements.txt`. Activate the environment first:

```console
$ uv pip install -r requirements.txt
```

Resolve a short list of direct dependencies in `requirements.in` into a fully pinned `requirements.txt`, for a project that keeps requirements files instead of `uv.lock`:

```console
$ uv pip compile requirements.in -o requirements.txt
```

### Run Command-Line Tools With `pipx` and `uvx`

A command-line tool written in Python, such as a linter or a formatter, is not a dependency of your project. It is a program you run. If you install it into your project environment, its dependencies can conflict with your project's. `pipx` installs each tool into its own environment and puts only the tool's command on your `PATH`. `uvx` (short for `uv tool run`) does the same on demand: it downloads the tool, caches it and runs it. Later runs reuse the cached or installed version rather than checking for a newer one; `uvx <tool>@latest` asks for the newest release, and `uvx <tool>@<version>` for a specific one.

Install `ruff` so it stays on your `PATH`:

```console
$ pipx install ruff
```

Run `mypy` once without installing it:

```console
$ uvx mypy --strict script.py
```

Run the newest release of a tool, instead of the version `uvx` cached on an earlier run:

```console
$ uvx ruff@latest check .
```

Run a pinned version of a tool, so a lint result does not change when the tool releases new rules:

```console
$ uvx ruff@0.17.7 check .
```

List the tools `pipx` installed and the commands each one provides:

```console
$ pipx list
```

Upgrade every tool `pipx` installed, each in its own environment:

```console
$ pipx upgrade-all
```

Remove a tool and its environment:

```console
$ pipx uninstall ruff
```

`uv` can also install a tool for good, the same job as `pipx install`. Install `ruff` this way:

```console
$ uv tool install ruff
```

List the tools `uv` installed:

```console
$ uv tool list
```

:::tip
On a connected workstation, use `uvx <tool>` when you need a tool once and `pipx install <tool>` when you want it on your `PATH` for good. Neither can download from a package index that the host cannot reach; [Install Packages on a Disconnected Host](#install-packages-on-a-disconnected-host) shows how to carry packages in.
:::

## Install and Inspect Packages With `pip`

`uv` is the faster tool for project work, but `pip` is on every host that has Python, and most Dockerfiles, CI jobs and runbooks call it. Run it as `python -m pip`, not as a bare `pip`: the `-m` form installs into the interpreter you name, so packages never land in a different Python than the one that runs your code. Run these commands inside an active virtual environment.

### Install, Upgrade and Remove Packages

Install an exact version, so the same install on another host gets the same code. Quote the argument so the shell does not read `=` or `<` in it:

```console
$ python -m pip install 'httpx==0.28.1'
```

Install every package a requirements file lists, the usual way to rebuild an environment from a pinned list:

```console
$ python -m pip install -r requirements.txt
```

Install from a requirements file while a constraints file caps the versions of everything, including dependencies you do not list yourself. Teams use one shared constraints file to keep several services on the same versions:

```console
$ python -m pip install -c constraints.txt -r requirements.txt
```

Upgrade one package to its newest release:

```console
$ python -m pip install --upgrade httpx
```

Upgrade `pip` itself, which fixes many failures to find a wheel for a newer platform:

```console
$ python -m pip install --upgrade pip
```

Show what an install would change without changing anything, to review a dependency update before you apply it:

```console
$ python -m pip install --dry-run httpx
```

Remove a package without a confirmation prompt. Packages that depended on it stay installed and break at import time:

```console
$ python -m pip uninstall -y httpx
```

Install the project in the current folder in editable mode, so code changes take effect without a reinstall. Use it while you develop a package:

```console
$ python -m pip install -e .
```

Install only packages whose files match the hashes in the requirements file. `pip` stops on any package without a hash or with a hash that does not match, which protects an install from a changed or substituted file:

```console
$ python -m pip install --require-hashes -r requirements.txt
```

Install from an internal package index or mirror instead of PyPI for this one command. `pip` reads every option from a `PIP_` environment variable of the same name:

```console
$ PIP_INDEX_URL=https://pypi.example.test/simple python -m pip install httpx
```

Trust a private certificate authority for one install, when a proxy or an internal index signs its traffic with a CA that Python does not know:

```console
$ python -m pip install --cert corp-ca.pem httpx
```

Install without writing to or reading from the `pip` cache. Use it in a Dockerfile `RUN` line, so the cache does not add size to the image layer:

```console
$ python -m pip install --no-cache-dir -r requirements.txt
```

Install or repair `pip` in an interpreter that lacks it, from the copy that ships inside Python, with no network needed:

```console
$ python3 -m ensurepip --upgrade
```

### Inspect What Is Installed

List every installed package and its version:

```console
$ python -m pip list
```

List installed packages that have a newer release on the index, before you plan an upgrade:

```console
$ python -m pip list --outdated
```

List only the packages that nothing else depends on, which are usually the ones you installed on purpose:

```console
$ python -m pip list --not-required
```

List every file a package installed, including the commands it put in `bin`:

```console
$ python -m pip show -f httpx
```

Write the exact versions of everything installed to a requirements file, to record a working environment. The command replaces the file:

```console
$ python -m pip freeze > requirements.txt
```

Check that every installed package has the dependencies it declares, in compatible versions. Run it after a manual install or upgrade:

```console
$ python -m pip check
```

List the versions of a package that the index offers, to choose a pin or confirm a release exists:

```console
$ python -m pip index versions httpx
```

Print the installed version of a package from Python itself, which works even in an environment without `pip`:

```console
$ python3 -c "import importlib.metadata as m; print(m.version('httpx'))"
```

Print the file a module is loaded from, to find out which copy wins when two are installed:

```console
$ python3 -c "import httpx; print(httpx.__file__)"
```

Show the dependency tree of a `uv` project, to see which package pulled in another:

```console
$ uv tree
```

Show only the packages that depend on one package, to find out why it is installed:

```console
$ uv tree --invert --package certifi
```

### Configure `pip` and Its Cache

`pip` reads settings from configuration files and `PIP_` environment variables. When an install uses an index or option you did not pass, look here first.

List the `pip` settings in effect from every configuration file:

```console
$ python -m pip config list
```

Set the default index for your user, so every install uses an internal mirror without an option:

```console
$ python -m pip config set global.index-url https://pypi.example.test/simple
```

Show where the `pip` cache lives and how much space it uses:

```console
$ python -m pip cache info
```

Delete everything in the `pip` cache, to free disk space or to force fresh downloads after a bad file:

```console
$ python -m pip cache purge
```

## Write Idiomatic Python

With an environment in place, you write code. Most fluent Python is a small set of idioms used consistently. Each one below replaces several lines of the obvious step-by-step version, and reviewers expect to see it.

### Test for Empty Values With Truthiness

Every object counts as either true or false in an `if` test; Python calls this truthiness. Empty containers (`""`, `[]`, `{}`, `set()`), zero and `None` are false. Almost everything else is true. So you write `if items:` to mean "if the list is not empty", not `if len(items) > 0:`.

```python
items = [0, "", "x", [], [1], None]
print([bool(i) for i in items])
# [False, False, True, False, True, False]
```

:::caution
`if x:` and `if x is not None:` are different tests. A valid value of `0`, `""` or an empty list is false, so `if x:` treats it as missing. When an argument defaults to `None` and `0` is a legal value, test `if x is not None:`. Otherwise a zero takes the default path without any error.
:::

### Build Lists and Dicts With Comprehensions

A comprehension builds a list, dict or set from another collection in one expression, with an optional filter. Use it to transform and filter a sequence.

```python
pairs = {"a": 1, "b": 2}
inverted = {v: k for k, v in pairs.items()}
evens = [n * n for n in range(10) if n % 2 == 0]
```

The first comprehension swaps keys and values. The same work as a loop takes three lines and an empty dict created first.

Keep a comprehension to one transform and one filter. When it needs a second `for` or an `if ... else` expression, a plain loop is easier to read.

### Unpack Values With the Star

Assignment can split any sequence into several names by position. A name with a star in front takes the remaining items, so you can take the first element and the rest without indexing.

```python
first, *rest = [1, 2, 3, 4]        # first=1, rest=[2, 3, 4]
host, _, port = "db.example.test:5432".partition(":")   # port="5432"
```

The name `_` is the convention for a value you do not use.

In a function definition, `*args` collects extra positional arguments into a tuple, and `**kwargs` collects extra keyword arguments into a dict. In a call, the same stars spread values back into arguments: `f(*row)` passes each item of `row` as a positional argument, and `g(**config)` passes each key of `config` as a keyword argument. This is the Python form of Go's variadic `...`, plus spreading by name.

### Release Resources With Context Managers

A context manager is an object that runs setup when a `with` block starts and cleanup when it ends, even if the block raises an exception. It guarantees that a file, a socket or a lock is released. Open every file through one.

```python
from pathlib import Path

with Path("data.json").open(encoding="utf-8") as f:
    body = f.read()
# f is closed here, even if read() raised
```

You can write your own with the `contextmanager` decorator. The code before `yield` is the setup. When the `with` block raises, the exception is raised again at the `yield`, so code that merely follows the `yield` is skipped. Put cleanup that must always run in a `finally` block around the `yield`:

```python
from contextlib import contextmanager

@contextmanager
def tag(name):
    print(f"<{name}>", end="")
    try:
        yield
    finally:
        print(f"</{name}>", end="")
```

### Stream Large Inputs With Generators

A function that uses `yield` is a generator. It produces values one at a time and pauses between them, keeping its local variables. It lets you process a large input without loading all of it into memory, which matters when the input is a log of several gigabytes.

```python
def squares(n):
    for i in range(n):
        yield i * i

print(list(squares(4)))   # [0, 1, 4, 9]
```

Files work the same way: a `for` loop over a file object reads one line at a time, never the whole file. In Go you would use a channel as a pipeline stage; in Python a generator does the same job without a goroutine.

### Define Data Types With Dataclasses

You rarely write dunder methods by hand for plain data. A dataclass generates `__init__`, `__repr__` and equality from fields with type annotations, much as a Go struct gives you construction and printing. Add `frozen=True` to make instances read-only, and `slots=True` to remove the per-instance `__dict__` and save memory.

```python
from dataclasses import dataclass

@dataclass(frozen=True, slots=True)
class Track:
    id: str
    lat: float
    lon: float

t = Track("T1", 1.02, 2.92)
print(t)            # Track(id='T1', lat=1.02, lon=2.92)
print(t == Track("T1", 1.02, 2.92))   # True
```

Use a dataclass whenever you would otherwise pass around a dict with fixed keys. You get attribute access, readable printing, equality, and a type checker that catches a wrong field name.

## Use the Standard Library

The standard library is the set of modules that ships with every Python install. Most platform tasks need nothing else, so a script runs on any host that has Python, with no packages to install. These are the modules you use most often.

| Module | Use it to |
| --- | --- |
| `pathlib` | Work with filesystem paths as objects: `Path("a") / "b"`, `.exists()`, `.read_text()`, `.glob()` |
| `subprocess` | Run external commands and capture their output and exit code |
| `argparse` | Parse command-line arguments, with `--help` and usage messages generated for you |
| `logging` | Write leveled, timestamped messages to stderr, a file or syslog |
| `json` | Parse and write JSON, the format most APIs and configuration tools use |
| `os`, `sys` | Read the environment, arguments and exit code; use `stdin`, `stdout` and `stderr` |
| `itertools`, `functools` | Iterate lazily and work with functions (`cache`, `partial`, `reduce`) |
| `collections` | `Counter`, `defaultdict`, `deque` and `namedtuple`, data shapes that list and dict do not cover |
| `urllib.request`, `http.client` | Make HTTP requests when you cannot add a third-party package |
| `concurrent.futures` | Run work in a pool of threads or processes, with a `submit` and `result` interface |

### Build Paths With `pathlib`

Use `pathlib` instead of the older `os.path` string functions. Build paths with the `/` operator and ask the path object about itself. The code is shorter than joining strings, and it works the same on every operating system.

```python
from pathlib import Path

root = Path("/var/log/ingest")
for log in sorted(root.glob("*.log")):
    print(log.name, log.stat().st_size)
```

### Run Commands Safely With `subprocess`

Pass the command as a list of arguments, not as one string. With a list, each argument goes to the program exactly as written, and no shell reads it. `check=True` raises an exception when the command exits non-zero, like `set -e` in Bash.

```python
import subprocess

result = subprocess.run(
    ["git", "rev-parse", "HEAD"],
    capture_output=True, text=True, check=True,
)
print(result.stdout.strip())
```

:::caution
`subprocess.run(cmd, shell=True)` with any value from outside your program allows command injection: a shell parses the string, so text in the value can run as a command. A filename of `; rm -rf ~` deletes your home directory when the shell runs the string. Pass a list and leave `shell` at its default of `False`.
:::

### Log With `logging` in Unattended Scripts

Use `print` for a tool that a person watches. A script that runs from cron, a systemd timer or a container should write through `logging`. Then every line has a timestamp and a level, and you can turn on more detail without changing the code. Configure logging once at the start of the program, send it to stderr (the default), and read the level from the environment.

```python
import logging, os

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
log = logging.getLogger("ingest")
log.info("started")
log.warning("queue depth %d", 128)
```

Pass values as arguments, as in `log.warning("queue depth %d", 128)`, not as an f-string. `logging` builds the message only when the level is enabled, so a debug line costs almost nothing when debug output is off.

## Check Types With `mypy`

A type hint is an annotation that says what type a value should have, such as `line: str` for a parameter or `-> float` for a return value. The interpreter ignores type hints at run time. A separate checker, `mypy`, reads them and catches many of the bugs a compiler would catch, before the code runs. Start with a small rule: annotate every function's parameters and return value, and annotate a variable only when the checker cannot work out its type.

```python
def parse(line: str) -> tuple[str, float, float]:
    id_, lat, lon = line.split(",")
    return id_, float(lat), float(lon)
```

Use the built-in generic types (`list[str]`, `dict[str, int]`, `str | None`), not the older `typing.List` forms. When a dict has a fixed set of named keys, declare it as a `TypedDict` (a type from the `typing` module that lists each key and its value type), and `mypy` reports a misspelled key. Run the checker in strict mode, which also rejects functions without annotations:

```console
$ uvx mypy --strict track.py
```

When the file passes, `mypy` prints:

```text
Success: no issues found in 1 source file
```

:::tip
Make `mypy --strict` a required check in CI (continuous integration, the pipeline that tests every change), the way Go teams require `go vet` and a clean build. It does not catch every error Python allows. It does turn the most common refactoring mistakes, such as a renamed field or a changed return type, into a check failure instead of a traceback in production.
:::

## Handle Errors in Unattended Scripts

Types catch some mistakes before the code runs; error handling deals with failures at run time. A person who runs a script can read a traceback and try again. A script that runs unattended cannot. For each failure it must decide whether to skip the input and continue, or to stop. It must also leave a log that explains what happened.

Catch the specific exception, not everything with a bare `except:`. A bare `except:` also catches `KeyboardInterrupt` (raised when you press Ctrl-C) and `SystemExit`, so Ctrl-C stops working and a logic bug is hidden as a handled error.

In this example, `handle` stands for whatever work your script does for one file:

```python
import logging

log = logging.getLogger("ingest")

def process(paths):
    failures = 0
    for p in paths:
        try:
            handle(p)
        except (OSError, ValueError) as exc:
            failures += 1
            log.error("skipping %s: %s", p, exc)
    if failures:
        log.warning("completed with %d failures", failures)
    return failures
```

The loop catches only the exceptions that `handle` is expected to raise, logs the input that failed, and continues. The function returns the number of failures, so the caller can exit with a non-zero code.

Follow three rules in an unattended script:

1. Log to stderr through `logging`, so the supervisor (systemd, cron or the container runtime) captures it.
2. Exit non-zero on failure, for example with `raise SystemExit(1)`, so the supervisor notices.
3. Do not let one bad input stop a batch, unless the batch is useless without it.

Inside an `except` block, `log.exception("...")` logs the message together with the full traceback. The traceback belongs in the log, not on a user's screen.

## Choose Threads or `asyncio` for Concurrency

Concurrency means doing several things at once, such as fetching many URLs. Python offers threads, processes and `asyncio`, and the right choice depends on what the work waits on.

`asyncio` is the standard library's framework for `async` and `await`. A coroutine is a function defined with `async def`; at each `await` it pauses while it waits and gives control back. The event loop is the scheduler that then runs another coroutine. One thread can therefore drive thousands of network connections, as long as each one spends most of its time waiting. Use `asyncio` for a service that holds a thousand idle sockets, or a crawler that fetches ten thousand URLs. Tokio, covered in [the Rust manual](/docs/rust/), and the Node.js event loop use the same model.

`asyncio` does not help with CPU-bound work, which is work limited by processor speed rather than by waiting. A tight loop or a heavy parse never reaches an `await`, so it blocks the event loop and every other coroutine waits. Threads do not help with CPU-bound Python either, because of the global interpreter lock (GIL): a lock that lets only one thread run Python code at a time. For CPU-bound work, use processes through `concurrent.futures.ProcessPoolExecutor`. Each process has its own interpreter and its own GIL, so the work runs on several cores.

:::note
CPython 3.13 added an experimental build without the GIL, and 3.14 made it a supported option. It is still not the default build. Until it is, and your dependencies support it, assume the GIL is present: threads overlap waiting on I/O well and overlap CPU-bound Python poorly.
:::

For a script that makes a handful of network calls at once, a `ThreadPoolExecutor` (used in [Lab 3](#lab-3-fetch-urls-concurrently-with-a-thread-pool)) is simpler than `asyncio` and fast enough, because the threads spend their time waiting on the network. Choose `asyncio` when there are many connections, they stay open a long time, and the whole program is built around them. Do not add `async` to a script that a thread pool handles in three lines.

This runnable example starts three coroutines and waits for all of them. `asyncio.sleep` stands in for a network call:

```python
import asyncio


async def fetch(name: str, delay: float) -> str:
    await asyncio.sleep(delay)  # stands in for a network call
    return name


async def main() -> None:
    async with asyncio.TaskGroup() as tg:
        tasks = [tg.create_task(fetch(f"job{i}", 0.1)) for i in range(3)]
    print([t.result() for t in tasks])


asyncio.run(main())
```

It prints `['job0', 'job1', 'job2']` after about 0.1 seconds, not 0.3, because the three waits overlap. `TaskGroup` runs its tasks concurrently and waits for all of them when the `async with` block ends. If one task raises, the group cancels the others and then raises an `ExceptionGroup` that contains the error. This is called structured concurrency: no task outlives the block that started it. It matches `errgroup` in Go.

## Test With `pytest`

Type checks and careful error handling still leave behavior to prove, and tests do that. `pytest` is the test runner most Python projects use. A test is a plain function whose name starts with `test_`, in a file whose name starts with `test_`, that checks results with the built-in `assert` statement. You do not subclass anything or learn special assertion methods; when an `assert` fails, `pytest` shows the values on both sides. [The Testing manual](/docs/testing/) covers what to test and how to keep a suite fast and reliable.

The tests below check `track.py`, a small module that parses lines of the form `id,lat,lon` into the `Track` dataclass from earlier. It raises `ValueError` for a line with the wrong number of fields, a value that is not a number, or a latitude or longitude out of range:

```python
"""Parse track lines of the form id,lat,lon."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Track:
    id: str
    lat: float
    lon: float


def parse(line: str) -> Track:
    """Parse one line into a Track. Raise ValueError on bad input."""
    parts = line.strip().split(",")
    if len(parts) != 3:
        raise ValueError(f"expected 3 fields, got {len(parts)}: {line!r}")
    id_, lat_text, lon_text = parts
    lat, lon = float(lat_text), float(lon_text)
    if not -90 <= lat <= 90:
        raise ValueError(f"latitude out of range: {lat}")
    if not -180 <= lon <= 180:
        raise ValueError(f"longitude out of range: {lon}")
    return Track(id_, lat, lon)
```

Save the tests as `test_track.py` next to it:

```python
import pytest
from track import Track, parse

def test_parse_good():
    assert parse("T1,1.02,2.92") == Track("T1", 1.02, 2.92)

@pytest.mark.parametrize("bad", ["T1,1.02", "T1,abc,2.92", "T1,95,2.92"])
def test_parse_bad(bad):
    with pytest.raises(ValueError):
        parse(bad)
```

`parametrize` runs the same test body once for each value and reports each case separately, so one function covers three bad inputs. In Go you write this kind of table test by hand. `pytest.raises` passes only if the block raises the named exception.

Run the suite from the project directory. `-q` keeps the output short, and each dot is a passing test:

```console
$ uvx pytest -q
```

The four tests pass:

```text
....                                                                     [100%]
4 passed in 0.01s
```

:::tip
A fixture is a function marked `@pytest.fixture` that builds something a test needs, such as a temporary directory, a fake server or a database handle. A test receives the fixture by naming it as a parameter. The built-in `tmp_path` fixture gives each test its own temporary directory, so you can test code that reads and writes files without touching real files.
:::

### Run Part of a Suite and Find Slow Tests

A full suite is the gate before a merge, but while you fix one failure you want a faster loop. These options narrow and explain a run. Each works the same with `uv run pytest`.

Stop at the first failing test, so its output is the last thing on the screen:

```console
$ uvx pytest -x
```

Run only the tests whose names match an expression, while you work on one behavior:

```console
$ uvx pytest -k parse_bad
```

Run only the tests that failed in the previous run, then the rest once they pass:

```console
$ uvx pytest --lf
```

Show the ten slowest tests and fixtures, to find what makes the suite slow:

```console
$ uvx pytest --durations=10
```

Open the debugger at the point where a test fails, with the test's local variables available:

```console
$ uvx pytest --pdb
```

Show `print` output while the tests run, instead of only for failing tests:

```console
$ uvx pytest -s
```

Write a JUnit XML report that a CI system can display, alongside the normal output:

```console
$ uvx pytest --junit-xml=reports/junit.xml
```

Measure which lines the tests run, with `coverage` added to the project environment for this run only:

```console
$ uv run --with coverage coverage run -m pytest
```

Print the coverage report with the line numbers that no test ran:

```console
$ uv run --with coverage coverage report -m
```

### Run Tests Without Installing Anything

On a host where you cannot install `pytest`, the standard library still runs tests. `unittest` is the built-in test framework, and `doctest` runs the examples written in docstrings.

Find and run every `unittest` test in the `tests` folder, with one line per test:

```console
$ python3 -m unittest discover -s tests -v
```

Run the examples in a module's docstrings and check that each prints what the docstring says:

```console
$ python3 -m doctest -v track.py
```

### Lint and Format With `ruff`

`ruff` is a fast linter and formatter that replaces several older tools. Run it before review so a reviewer sees logic, not style.

Check every Python file under the current folder against the configured rules:

```console
$ uvx ruff check .
```

Apply the fixes `ruff` knows are safe, such as removing unused imports. It edits files, so commit first and review the diff:

```console
$ uvx ruff check --fix .
```

Check formatting without changing anything, and exit non-zero when a file would change, which is the form for a CI job:

```console
$ uvx ruff format --check .
```

Format every file in place:

```console
$ uvx ruff format .
```

## Run Python From the Command Line

Not every task needs a script file. The `python3` command runs short snippets and built-in tools directly from the shell, and two options cover most of this use.

`python3 -c` runs the code you pass as an argument. Use it for a one-off calculation in a pipeline:

```console
$ python3 -c "import sys; print(sum(int(x) for x in sys.argv[1:]))" 3 4 5
12
```

`python3 -m` runs a module as a program, which is how you start the tools that ship in the standard library. `python3 -m http.server` serves the current directory over HTTP, and `python3 -m json.tool` checks and formats JSON from a pipe:

```console
$ echo '{"b":2,"a":1}' | python3 -m json.tool --sort-keys
{
    "a": 1,
    "b": 2
}
```

When a command is something people will run more than once, turn it into a script that uses `argparse`. You get `--help`, a usage message on a bad argument, typed values and subcommands, so the tool documents itself and fails with a clear message. [Lab 2](#lab-2-summarize-a-log-with-argparse) builds one.

### Change How the Interpreter Runs

Options before the script name change how Python runs it, without editing the code. These are the ones you reach for when a script behaves differently on a server than on your laptop.

Run a script and then open the interactive prompt with all its variables still set, to inspect the state a script ended in:

```console
$ python3 -i script.py
```

Run in isolated mode, which ignores every `PYTHON` environment variable and the per-user `site-packages` folder and does not add the script's folder to the import path. Use it for scripts that run as root, so nothing in the caller's environment changes what gets imported:

```console
$ python3 -I script.py
```

Run without writing `__pycache__` folders, for a script on a read-only filesystem or in a folder you want to keep clean:

```console
$ python3 -B script.py
```

Run with `assert` statements removed. Never rely on `assert` to check input, because this option, which some deployments set, skips those checks:

```console
$ python3 -O script.py
```

Turn every warning into an exception, so a deprecation shows up as a failure in CI before the next Python release removes the feature:

```console
$ python3 -W error script.py
```

Run in development mode, which shows hidden warnings such as `DeprecationWarning` and `ResourceWarning` and adds extra checks. Use it when you test, not in production, because it is slower:

```console
$ python3 -X dev script.py
```

### Set Behavior With Environment Variables

Environment variables change the same behavior as the options above, and they reach every Python process a script or container starts, not only the first one. Set them in a Dockerfile, a Kubernetes manifest or a systemd unit.

Run a package from a `src` folder without installing it, by adding the folder to the import path for one command:

```console
$ PYTHONPATH=src python3 -m tracktools
```

Turn off output buffering for every Python process in a container, so log lines reach `docker logs` and `kubectl logs` as they happen:

```console
$ PYTHONUNBUFFERED=1 python3 script.py
```

Stop Python from writing `.pyc` files, which keeps an image layer or a mounted source folder free of `__pycache__` folders:

```console
$ PYTHONDONTWRITEBYTECODE=1 python3 script.py
```

Turn warnings into errors for this process and every Python process it starts, such as the test runner's workers:

```console
$ PYTHONWARNINGS=error python3 script.py
```

Force UTF-8 for files, pipes and the terminal, whatever the host's locale says, which ends most `UnicodeDecodeError` failures on minimal container images:

```console
$ PYTHONUTF8=1 python3 script.py
```

Point Python's `ssl` module at a CA bundle that includes your organization's root certificate, when a script fails with `CERTIFICATE_VERIFY_FAILED` behind an inspecting proxy:

```console
$ SSL_CERT_FILE=corp-ca-bundle.pem python3 script.py
```

### Replace Other Tools With Standard Library Modules

Many standard library modules have a command-line interface. They work on any host that has Python, including minimal images and Windows machines that lack the usual Unix tools.

Serve the current folder over HTTP on the loopback address only. By default `http.server` listens on every interface, which exposes the folder to the whole network:

```console
$ python3 -m http.server 8000 --bind 127.0.0.1
```

Check that a file is valid JSON. The command prints nothing and exits 0 for valid JSON, and prints the position of the first error and exits 1 otherwise:

```console
$ python3 -m json.tool config.json > /dev/null
```

Create a zip archive of a folder, for a host where `zip` is not installed:

```console
$ python3 -m zipfile -c bundle.zip reports/
```

Extract a zip archive into a folder:

```console
$ python3 -m zipfile -e bundle.zip restore/
```

List what a tar archive holds, including a compressed one, without the `tar` command:

```console
$ python3 -m tarfile -l backup.tar.gz
```

Extract a tar archive into a folder. Python 3.14 refuses members that would land outside that folder, such as absolute paths or `../` entries:

```console
$ python3 -m tarfile -e backup.tar.gz restore/
```

Decode a base64 file, for a host or a Windows machine without the `base64` command:

```console
$ python3 -m base64 -d ca.pem.b64
```

Time a short snippet many times and print the best result, to compare two ways of writing the same code. `-s` runs setup code once:

```console
$ python3 -m timeit -s "import json" "json.dumps({'a': 1})"
```

Generate a random UUID, for a request ID or a unique resource name:

```console
$ python3 -m uuid
```

Generate a random token from the operating system's secure random source, for an API key or a bootstrap password. Do not use the `random` module for secrets:

```console
$ python3 -c "import secrets; print(secrets.token_urlsafe(32))"
```

Print a month's calendar, to count days for a maintenance window or a certificate expiry:

```console
$ python3 -m calendar 2026 12
```

Convert a Unix timestamp to an ISO 8601 time in UTC. Unlike `date`, the command is the same on Linux and macOS:

```console
$ python3 -c "import datetime; print(datetime.datetime.fromtimestamp(1700000000, datetime.UTC).isoformat())"
```

Convert a CSV file with a header row into JSON, one object per row, to feed `jq` or an API:

```console
$ python3 -c "import csv, json, sys; print(json.dumps(list(csv.DictReader(sys.stdin)), indent=2))" < hosts.csv
```

Print a file's SHA-256 checksum, for a host that has neither `sha256sum` nor `shasum`:

```console
$ python3 -c "import hashlib, sys; print(hashlib.file_digest(open(sys.argv[1], 'rb'), 'sha256').hexdigest())" image.img
```

Percent-encode a string for use in a URL path or query, such as a password with `@` or `/` in a connection string:

```console
$ python3 -c "import urllib.parse, sys; print(urllib.parse.quote(sys.argv[1], safe=''))" 'p@ss/word'
```

Open an SQLite database at an interactive SQL prompt, for a host where the `sqlite3` program is not installed:

```console
$ python3 -m sqlite3 app.db
```

Read the documentation of a module or function at the terminal, which works offline:

```console
$ python3 -m pydoc subprocess.run
```

### Check the Network Without Extra Tools

Slim container images often have Python but no `curl`, `nc` or `dig`. These one-liners answer the same questions with the standard library. Each exits non-zero with a traceback that names the error when the check fails.

Check that a TCP port accepts connections within three seconds:

```console
$ python3 -c "import socket; socket.create_connection(('db.example.test', 5432), timeout=3)"
```

Request a URL and print the HTTP status, as a health check in an image without `curl`:

```console
$ python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=5).status)"
```

Resolve a host name the way the program's own code does, through the same resolver library, when DNS answers differ between tools:

```console
$ python3 -c "import socket; print(socket.gethostbyname('db.example.test'))"
```

Print the certificate a TLS server presents, to check which certificate a service or a proxy in front of it serves:

```console
$ python3 -c "import ssl; print(ssl.get_server_certificate(('example.test', 443)))"
```

## Debug and Profile a Script

When a script is wrong or slow, measure before you change it. Python ships a debugger, a profiler and several diagnostic switches, so none of these commands needs a package.

Start a script under the debugger, `pdb`, stopped at its first line. Type `n` to run the next line, `s` to step into a call, `p <expression>` to print a value and `c` to continue:

```console
$ python3 -m pdb script.py
```

Run a script at full speed and stop in the debugger only when an uncaught exception happens, at the line that raised it:

```console
$ python3 -m pdb -c continue script.py
```

Attach the debugger to a Python process that is already running, such as a service that hangs. This needs Python 3.14 or later on both sides and the same permissions as tracing the process; on Linux that is usually root:

```console
$ sudo python3 -m pdb -p 4242
```

Run a script with every `breakpoint()` call turned off, when a forgotten one stops an unattended run:

```console
$ PYTHONBREAKPOINT=0 python3 script.py
```

Print the Python traceback of every thread when the process crashes with a signal such as a segmentation fault, which otherwise ends it with no Python output:

```console
$ python3 -X faulthandler script.py
```

Show where an unclosed file or socket was opened. Development mode prints a `ResourceWarning` for it, and `tracemalloc` adds the traceback of the line that created it:

```console
$ python3 -X dev -X tracemalloc=10 script.py
```

Print how long each import takes, to find out why a command-line tool takes seconds to start. The report goes to standard error:

```console
$ python3 -X importtime -c "import httpx"
```

Profile a script and sort the report by cumulative time, which puts the slow call paths at the top:

```console
$ python3 -m cProfile -s cumtime script.py
```

Save a profile to a file, to compare runs or to read it later:

```console
$ python3 -m cProfile -o run.prof script.py
```

Open a saved profile in the statistics browser. Type `sort cumtime`, then `stats 20` to print the 20 slowest entries:

```console
$ python3 -m pstats run.prof
```

List the `asyncio` tasks of a running process and what each one is waiting on, to find a stuck coroutine in a live service. Like the debugger attach above, it needs Python 3.14 or later and permission to trace the process:

```console
$ python3 -m asyncio ps 4242
```

Check a file for syntax errors without running it, a fast first check in CI or before you copy a script to a host:

```console
$ python3 -m py_compile script.py
```

## Map Bash and Go Habits to Python

You now have the parts of Python that platform scripts use. If you come from Bash or Go, this list maps what you already do to the Python form.

- A Bash pipeline of `grep`, `awk` and `cut` becomes a generator over lines with a regular expression and a comprehension. It still streams one line at a time, and you gain real data structures and error handling. [The Regex manual](/docs/regex/) covers the pattern syntax.
- `set -e` and checking `$?` map to `subprocess.run(..., check=True)` for child processes and `raise SystemExit(code)` for your own exit status.
- In Bash every variable is a string. In Python, `argparse` with `type=int` or `type=Path` converts and checks arguments when they arrive, so the rest of the code works with real types.
- Go's `(T, error)` return values map to exceptions that you raise and catch by class. Catch the specific exception, log it, and decide to skip or stop: the same decision you make at each `if err != nil`.
- Go interfaces map to duck typing: if an object has the methods you call, it works. When you want `mypy` to check the shape, declare a `Protocol` type from `typing`.
- Goroutines and channels map to `concurrent.futures` for a pool of blocking work, and to `asyncio` with `TaskGroup` for many network connections. The GIL is the important difference: Python threads overlap I/O, not CPU work.
- Python has nothing like a single static Go binary. The closest options are committing `uv.lock` and running under `uv`, shipping a container image, or carrying wheels to a disconnected host. Plan how the code gets to its host, because a script that runs on your laptop depends on an interpreter and packages that the target may not have.

## Hands-On Labs

The labs put the earlier sections together. You build two small tools that platform engineers write often: a log summarizer that counts lines per level and finds the most frequent messages, and a fetcher that downloads many URLs at once with a thread pool. Then you test the `track` module with `pytest` and type-check all three files with `mypy --strict`. You need Python 3.12 or later and `uv`.

### Lab 1: Set Up the Project

Create the project directory:

```console
$ mkdir tracktools
```

Move into it:

```console
$ cd tracktools
```

Write a `pyproject.toml` with no sample code:

```console
$ uv init --bare
```

Add `pytest` and `mypy` to the `dev` dependency group. This also creates the environment and writes `uv.lock`:

```console
$ uv add --dev pytest mypy
```

### Lab 2: Summarize a Log With `argparse`

Create `summarize.py`. It reads a log, counts lines per level, finds the most frequent messages, and prints either a summary for people or JSON for other tools. The `Report` TypedDict lets `mypy --strict` check the shape of the result.

```python
#!/usr/bin/env python3
"""Summarize a service log: counts per level and the noisiest messages."""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import TypedDict

LINE = re.compile(r"^\S+\s+(?P<level>[A-Z]+)\s+(?P<msg>.*)$")


class Report(TypedDict):
    file: str
    levels: dict[str, int]
    top_messages: list[tuple[str, int]]
    unparsed: int


def summarize(path: Path, top: int) -> Report:
    levels: Counter[str] = Counter()
    messages: Counter[str] = Counter()
    unparsed = 0
    with path.open(encoding="utf-8") as source:
        for line in source:
            if not line.strip():
                continue
            m = LINE.match(line)
            if m is None:
                unparsed += 1
                continue
            levels[m["level"]] += 1
            messages[m["msg"]] += 1
    return Report(
        file=str(path),
        levels=dict(levels.most_common()),
        top_messages=messages.most_common(top),
        unparsed=unparsed,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Summarize a service log.")
    parser.add_argument("logfile", type=Path, help="path to the log file")
    parser.add_argument("--top", type=int, default=3, help="noisiest messages to show")
    parser.add_argument("--json", action="store_true", help="emit JSON")
    args = parser.parse_args(argv)

    try:
        report = summarize(args.logfile, args.top)
    except FileNotFoundError:
        print(f"no such log: {args.logfile}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        total = sum(report["levels"].values())
        print(f"{report['file']}: {total} lines")
        for level, count in report["levels"].items():
            print(f"  {level:<8} {count}")
        print("  top messages:")
        for msg, count in report["top_messages"]:
            print(f"    {count:>4}  {msg}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

The file is read one line at a time, as in [Stream Large Inputs With Generators](#stream-large-inputs-with-generators), so a log of several gigabytes never sits in memory as a whole. Streaming bounds the input, not the totals: the `messages` counter keeps one entry per distinct message, so a log full of unique messages, such as ones that embed request IDs, still grows it. A regular expression with named groups pulls the level and the message out of each line. A line that does not match is counted as unparsed; it does not stop the run. `Counter.most_common()` returns entries from highest count to lowest, so the output is already sorted. A missing file prints a message to stderr and returns exit code 1 instead of a traceback. `raise SystemExit(main())` makes the return value of `main` the process exit code, so the shell and any supervisor see success or failure.

Create a sample log to test against:

```console
$ cat > sample.log <<'LOG'
2026-02-01T08:15:03Z INFO ingest started
2026-02-01T08:15:04Z WARNING queue depth high
2026-02-01T08:15:05Z ERROR upstream timeout
2026-02-01T08:15:06Z INFO track accepted
2026-02-01T08:15:07Z ERROR upstream timeout
2026-02-01T08:15:08Z WARNING queue depth high
2026-02-01T08:15:09Z INFO track accepted
2026-02-01T08:15:10Z ERROR upstream timeout
this line has no level
2026-02-01T08:15:11Z INFO track accepted
LOG
```

Print the summary for people:

```console
$ python3 summarize.py sample.log
```

The output lists the levels and the three most frequent messages:

```text
sample.log: 9 lines
  INFO     4
  ERROR    3
  WARNING  2
  top messages:
       3  upstream timeout
       3  track accepted
       2  queue depth high
```

Print JSON instead, which you can pipe into `jq` ([the jq and yq manual](/docs/jq_yq/)) or another tool:

```console
$ python3 summarize.py sample.log --top 2 --json
```

The JSON output includes the count of unparsed lines:

```text
{
  "file": "sample.log",
  "levels": {
    "INFO": 4,
    "ERROR": 3,
    "WARNING": 2
  },
  "top_messages": [
    [
      "upstream timeout",
      3
    ],
    [
      "track accepted",
      3
    ]
  ],
  "unparsed": 1
}
```

The line without a level is counted, not fatal. The exit code is 1 only when the log file is missing.

### Lab 3: Fetch URLs Concurrently With a Thread Pool

Create `fetch.py`. It fetches many URLs at once with a thread pool, using only the standard library, and prints one line per URL when all fetches are done. It exits with code 1 if any fetch failed.

```python
#!/usr/bin/env python3
"""Fetch many URLs concurrently and report status, size, and elapsed time."""
from __future__ import annotations

import argparse
import concurrent.futures
import http.client
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass


@dataclass
class Result:
    url: str
    status: int | None
    nbytes: int
    error: str | None = None


def fetch(url: str, timeout: float) -> Result:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            body = resp.read()
            return Result(url, resp.status, len(body))
    except urllib.error.URLError as exc:
        return Result(url, None, 0, error=str(exc.reason))
    except OSError as exc:
        return Result(url, None, 0, error=str(exc))
    except http.client.HTTPException as exc:
        return Result(url, None, 0, error=f"bad HTTP response: {exc!r}")


def http_url(value: str) -> str:
    parts = urllib.parse.urlsplit(value)
    if parts.scheme not in ("http", "https") or not parts.netloc:
        raise argparse.ArgumentTypeError(f"not an http or https URL: {value!r}")
    return value


def positive_int(value: str) -> int:
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError(f"must be 1 or more: {value}")
    return number


def positive_float(value: str) -> float:
    number = float(value)
    if number <= 0:
        raise argparse.ArgumentTypeError(f"must be greater than 0: {value}")
    return number


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Concurrent URL fetcher.")
    parser.add_argument("urls", nargs="+", type=http_url, help="http or https URLs to fetch")
    parser.add_argument("--workers", type=positive_int, default=8)
    parser.add_argument("--timeout", type=positive_float, default=5.0)
    args = parser.parse_args(argv)

    start = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(fetch, u, args.timeout): u for u in args.urls}
        results = [f.result() for f in concurrent.futures.as_completed(futures)]
    elapsed = time.perf_counter() - start

    for r in sorted(results, key=lambda r: r.url):
        if r.error:
            print(f"ERR   {r.url}  {r.error}")
        else:
            print(f"{r.status}   {r.url}  {r.nbytes}B")
    print(f"{len(results)} urls in {elapsed:.3f}s")
    return 1 if any(r.error for r in results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
```

`urllib.error.URLError` covers a refused connection and an HTTP error status such as 404, because `HTTPError` is a subclass of it. The second `except` catches `OSError` for failures that `urlopen` does not wrap in `URLError`, such as a server that accepts the connection and then never answers, which raises `TimeoutError`. The third catches `http.client.HTTPException`, raised when a server sends a response that is not valid HTTP. Those expected network and protocol failures become a `Result` with an error message. Bad input is stopped earlier: the `http_url`, `positive_int` and `positive_float` functions check each argument as `argparse` reads it, so a malformed URL or a zero worker count ends the run with a usage message before any fetch starts. Anything else, such as a bug in the code, still raises, because hiding it in a `Result` would hide the bug. `submit` schedules each fetch and returns a future, an object that holds the result when the work finishes. The dict maps each future back to its URL, and `as_completed` returns futures in the order they finish, not the order they were submitted. Because that order changes from run to run, the results are sorted by URL before printing.

To make the run repeatable, serve three local files and request them plus one that does not exist. Create a directory to serve:

```console
$ mkdir www
```

Write the first file:

```console
$ printf 'alpha body\n' > www/a.txt
```

Write the second file:

```console
$ printf 'bravo body longer\n' > www/b.txt
```

Write the third file:

```console
$ printf '{"ok": true}\n' > www/c.json
```

Start a web server on port 18080 that serves the directory, and leave it running in this terminal. If the port is already in use, pick another and change the URLs below to match:

```console
$ python3 -m http.server 18080 --directory www
```

In a second terminal, in the same project directory, run the fetcher:

```console
$ python3 fetch.py \
    http://127.0.0.1:18080/a.txt \
    http://127.0.0.1:18080/b.txt \
    http://127.0.0.1:18080/c.json \
    http://127.0.0.1:18080/missing.txt
```

Three fetches succeed and one returns the server's 404 message:

```text
200   http://127.0.0.1:18080/a.txt  11B
200   http://127.0.0.1:18080/b.txt  18B
200   http://127.0.0.1:18080/c.json  13B
ERR   http://127.0.0.1:18080/missing.txt  File not found
4 urls in 0.012s
```

The four result lines are the same on every run. The time on the last line depends on your machine and the server. The fetches overlap, so the total is close to the time of the slowest fetch, not the sum of all four. Fetch the same URLs one at a time in a plain loop and the total is close to the sum. Because one URL failed, the exit code is 1; check it with `echo $?`.

Now pass an argument that is not a URL:

```console
$ python3 fetch.py http://127.0.0.1:18080/a.txt not-a-url
```

`argparse` rejects it before fetching anything and exits with code 2:

```text
usage: fetch.py [-h] [--workers WORKERS] [--timeout TIMEOUT] urls [urls ...]
fetch.py: error: argument urls: not an http or https URL: 'not-a-url'
```

Press Ctrl-C in the first terminal to stop the server.

:::note
The thread pool helps here because the threads spend their time waiting on the network, and a waiting thread releases the GIL. For CPU-bound Python, replace `ThreadPoolExecutor` with `ProcessPoolExecutor`, which runs the work in separate processes on separate cores.
:::

### Lab 4: Test and Type-Check

Copy `track.py` and `test_track.py` from [Test With `pytest`](#test-with-pytest) into the project directory.

Run the test suite with the `pytest` that Lab 1 recorded in `uv.lock`:

```console
$ uv run pytest -q
```

The four tests pass:

```text
....                                                                     [100%]
4 passed in 0.01s
```

Type-check the three modules in strict mode, with the locked `mypy`:

```console
$ uv run mypy --strict track.py summarize.py fetch.py
```

The checker finds no issues:

```text
Success: no issues found in 3 source files
```

`uv run` uses the versions in `uv.lock`, so every machine that runs the lab gets the same tools. `uvx pytest` and `uvx mypy` would instead run each tool in its own environment, separate from the lock: the first time, the newest release, and after that, whatever version is already cached, until you ask for another with `uvx mypy@latest` or a pinned version such as `uvx mypy@<version>`.

Passing tests and a clean strict type check are what a reviewer expects before this code merges.

## Package a Project for Distribution

A tool that other teams install, or that you carry to hosts as a file, needs a package: a wheel that `pip` installs, or a single zip application that Python runs directly. These commands build, check and ship one. They assume a `pyproject.toml` with a `[build-system]` table, which `uv init --package` writes.

Build a wheel and a source distribution into the `dist` folder with `uv`'s build backend:

```console
$ uv build
```

List the files a wheel contains, to confirm that your modules and data files made it in and that no test data or secrets did:

```console
$ python3 -m zipfile -l dist/tracktools-0.1.0-py3-none-any.whl
```

Check the package metadata before you upload, so the index does not reject it or show a broken project page:

```console
$ uvx twine check dist/*
```

Bundle a package into one `.pyz` file that any host with Python runs, with no install step. `-m` names the function to call and `-p` writes the interpreter line:

```console
$ python3 -m zipapp src -m 'tracktools:main' -p '/usr/bin/env python3' -o tracktools.pyz
```

Run the bundled application:

```console
$ python3 tracktools.pyz
```

Compile every module under a folder to bytecode ahead of time, so the first run on a read-only filesystem does not try to write `__pycache__`:

```console
$ python3 -m compileall -q src/
```

## Deploy a Python Service

After you can build and test a tool, the next step is to run a Python service somewhere other than your laptop. The standard library includes an HTTP server, so this example service has no third-party dependencies, and both [Docker](/docs/docker/) Compose and plain [Kubernetes](/docs/kubernetes/) manifests apply directly. This section does not use Helm. Helm packages a Kubernetes application for repeated installs with different settings, and this single health service has nothing to configure. When you have a real service with its own settings, [the Helm manual](/docs/helm/) covers packaging it.

### Write a Minimal Python Service

`http.server.ThreadingHTTPServer` is the standard library's HTTP server, and it needs nothing installed. This service answers a liveness check and a readiness check, the two probes Kubernetes uses: liveness decides whether to restart the container, and readiness decides whether to send it traffic. Save it as `trackhealth.py`:

```python
#!/usr/bin/env python3
"""Serve liveness and readiness checks over HTTP using only the standard library."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path == "/healthz":
            body = b"ok"
        elif self.path == "/readyz":
            body = b"ready"
        else:
            self.send_response(404)
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        pass


def main() -> None:
    server = ThreadingHTTPServer(("0.0.0.0", 8080), Handler)
    print("listening on :8080", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
```

`ThreadingHTTPServer` handles each request on its own thread, which is enough for a health endpoint. The `log_message` method is overridden to turn off the per-request access log. To keep that log, remove the override or send it through [`logging`](#log-with-logging-in-unattended-scripts). `flush=True` writes the startup line at once; without it, Python holds output in a buffer when it is not writing to a terminal, and the line can be missing from the container logs (see [Output Is Missing or Late](#output-is-missing-or-late-when-piped-or-in-a-container)).

### Build the Container Image

A real project uses a builder stage that installs dependencies with `uv` into a virtual environment, and then copies only that environment into the runtime stage. This service has no dependencies, but the two-stage layout still keeps the build stage separate from what ships, and you extend it when you add a dependency. Save this as `Dockerfile` next to `trackhealth.py`:

```dockerfile
FROM python:3.14.11-slim-trixie AS builder
WORKDIR /build
COPY trackhealth.py .

FROM python:3.14.11-slim-trixie
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --no-create-home --uid 10001 --user-group trackhealth
COPY --from=builder /build/trackhealth.py /app/trackhealth.py
USER 10001
WORKDIR /app
EXPOSE 8080
ENTRYPOINT ["python3", "trackhealth.py"]
```

Use the same `python` image tag in both stages, so the interpreter that built the code also runs it. `trixie` is the Debian release the image is built on. The image installs `curl` only so the Compose health check below has a command to run, and it runs as an unprivileged user with UID 10001.

Build the image on its own to check the Dockerfile:

```console
$ docker build -t trackhealth:0.1.0 .
```

### Run It With Docker Compose

Compose builds the image and runs it with a health check. Save this as `compose.yaml` in the same directory:

```yaml
services:
  trackhealth:
    build: .
    image: trackhealth:0.1.0
    ports:
      - "8080:8080"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://127.0.0.1:8080/healthz"]
      interval: 10s
      timeout: 3s
      retries: 3
    restart: unless-stopped
```

The service stores no data, so it needs no named volume. Build and start it:

```console
$ docker compose up -d
```

Check that the container reports `healthy` in the status column:

```console
$ docker compose ps
```

Confirm that it answers. A working service returns `ok`:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### Run It on Kubernetes With Manifests

On Kubernetes, the service needs a Namespace to keep it separate, a Deployment with resource requests so the scheduler can place it, a readiness probe that controls traffic, a liveness probe that restarts a stuck process, a security context that runs it as a non-root user, and a Service that gives it a stable address. Save this as `manifests.yaml`:

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: trackhealth
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: trackhealth
  namespace: trackhealth
spec:
  replicas: 2
  selector:
    matchLabels:
      app: trackhealth
  template:
    metadata:
      labels:
        app: trackhealth
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
      containers:
        - name: trackhealth
          image: registry.example.test/trackhealth:0.1.0
          ports:
            - containerPort: 8080
          resources:
            requests:
              cpu: "100m"
              memory: "64Mi"
          readinessProbe:
            httpGet:
              path: /readyz
              port: 8080
            initialDelaySeconds: 2
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 5
            periodSeconds: 10
---
apiVersion: v1
kind: Service
metadata:
  name: trackhealth
  namespace: trackhealth
spec:
  selector:
    app: trackhealth
  ports:
    - port: 8080
      targetPort: 8080
```

The memory request is higher than a compiled program would need, because the interpreter uses memory before your code starts. Measure your own service and set the request from that, rather than copying this number.

The Deployment pulls `registry.example.test/trackhealth:0.1.0`, so the image must be in a registry that the cluster can reach. Give the local image that name:

```console
$ docker tag trackhealth:0.1.0 registry.example.test/trackhealth:0.1.0
```

Push it to the registry:

```console
$ docker push registry.example.test/trackhealth:0.1.0
```

Apply the manifests:

```console
$ kubectl apply -f manifests.yaml
```

Check that both replicas reach `Running` with `1/1` ready:

```console
$ kubectl get pods -n trackhealth
```

Check that the Deployment shows `2/2` in the `READY` column:

```console
$ kubectl get deployment -n trackhealth
```

These steps are a lab starting point. In production, serve TLS instead of plain HTTP, keep secrets out of the image and the manifest, and run a real application server once the service does more than answer health checks. Python web frameworks use one of two standard interfaces to talk to that server: WSGI (Web Server Gateway Interface) for synchronous code, served by a server such as Gunicorn, and ASGI (Asynchronous Server Gateway Interface) for `async` code, served by a server such as Uvicorn. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover TLS and secrets.

## Install Packages on a Disconnected Host

A host with no route to the package index (PyPI, the Python Package Index, at pypi.org) cannot run `pip install` or `uv sync` the normal way. Instead, you download wheels on a connected machine and carry them across. A wheel is a pre-built package file with a `.whl` extension that installs without a build step. Some wheels contain compiled code for one operating system, CPU architecture and Python version, so download on a machine that matches the target host, or use a container of the same image.

On the connected machine, export the locked runtime dependencies from `uv.lock` to a requirements file, leaving out the `dev` group:

```console
$ uv export --format requirements.txt --no-dev -o requirements.txt
```

Download a wheel for every package the file lists into a `wheels` directory. Run this in an environment that matches the target. `--only-binary=:all:` refuses source distributions, which would need a compiler and build dependencies on the disconnected host:

```console
$ python3 -m pip download --only-binary=:all: -d wheels -r requirements.txt
```

When the connected machine does not match the target, name the target's platform and Python version, and `pip` downloads wheels built for it. This example fetches Linux x86-64 wheels for Python 3.14 from a Mac:

```console
$ python3 -m pip download --only-binary=:all: --platform manylinux2014_x86_64 --python-version 3.14 -d wheels -r requirements.txt
```

If a package has no compatible wheel, the command fails and names it. Build that wheel on the connected build host, test it, and record its hash in the requirements file you approve, since it is not the artifact the lock describes:

```console
$ python3 -m pip wheel --no-deps -w wheels <package>==<version>
```

Print the hash line for a wheel, in the `--hash=sha256:` form a requirements file uses:

```console
$ python -m pip hash wheels/<file>.whl
```

Rehearse the install on a machine with networking turned off before you carry the bundle in. Copy `requirements.txt` and the `wheels` directory to the disconnected host with whatever transfer your site approves. On that host, create and activate a virtual environment as in [Use a Virtual Environment, Not the System Python](#use-a-virtual-environment-not-the-system-python), then install from the directory only, without contacting any index:

```console
$ python -m pip install --no-index --find-links wheels -r requirements.txt
```

The exported file pins each package to the hashes the lock accepted, so `pip` refuses a wheel that does not match one of them. A hash proves the file is one the lock allows, not that you tested it; test the bundle itself. [The Moving Data manual](/docs/moving_data/) covers getting files onto a disconnected network.

## Failure Modes and Fixes

Each entry below is named by what you see. It gives the likely causes, the command that tells them apart, and the fix.

### `pip install` Fails With `externally-managed-environment` or `Permission denied`

Symptom: `pip install` stops with `error: externally-managed-environment`, or with a permission error on a path under `/usr`.

Cause: you are installing into the system Python. Recent Debian and Ubuntu releases and Homebrew mark the system Python as managed by the operating system, and `pip` refuses to change it. Check whether you are in a virtual environment; `True` means you are not:

```console
$ python3 -c "import sys; print(sys.prefix == sys.base_prefix)"
```

Fix: create a virtual environment and install there, or use `uv`. Never use `sudo pip` on the host interpreter, and do not override the check with `--break-system-packages`.

### `python3 -m venv` Fails Because `ensurepip` Is Not Available

Symptom: creating a virtual environment fails with a message that `ensurepip` is not available.

Cause: on Debian and Ubuntu, the `venv` module ships in a separate package that is not installed by default. Fix: install it, then create the environment again:

```console
$ sudo apt install python3-venv
```

If you cannot install system packages, `uv venv` creates a virtual environment without `ensurepip`.

### Import Fails With `ModuleNotFoundError`

Symptom: `ModuleNotFoundError: No module named '<package>'` for a package you know you installed.

Causes, most likely first: the program runs under a different interpreter than the one you installed into, such as the system `python3` instead of the project's `.venv/bin/python`; or a systemd unit, cron job or container uses its own interpreter. Print the interpreter that is running:

```console
$ python3 -c "import sys; print(sys.executable)"
```

Then ask that interpreter whether it has the package. If the failing program runs from a systemd unit, cron job or container, run both checks with the interpreter path that the program uses, not the `python3` in your shell:

```console
$ python3 -m pip show <package>
```

Fix: run the program with `.venv/bin/python` or `uv run`, so the project environment is used. In a unit file or crontab, write the full path to `.venv/bin/python`.

### `SSL: CERTIFICATE_VERIFY_FAILED` When Fetching or Installing

Symptom: `pip`, `uv` or your own code fails with `CERTIFICATE_VERIFY_FAILED` or `unable to get local issuer certificate`.

Causes, most likely first: your network uses a proxy that inspects TLS and signs traffic with its own certificate authority (CA), which Python does not trust; or Python cannot find a CA bundle, which happens with the python.org installer on macOS until you install certificates. Show where Python looks for CA certificates:

```console
$ python3 -c "import ssl; print(ssl.get_default_verify_paths())"
```

Fix: on macOS with the python.org installer, run `Install Certificates.command` from the `/Applications/Python 3.x` folder. Behind an inspecting proxy, get the proxy's CA certificate in PEM format, add it to a bundle with the public roots, and point `SSL_CERT_FILE` at that bundle; Python's `ssl` module and `uv` both read it. For `pip`, pass the bundle with `--cert <path>`. Do not turn off verification. [The TLS Certificates manual](/docs/tls_certificates/) explains CA bundles.

### `UnicodeDecodeError` Reading a File

Symptom: `UnicodeDecodeError` when reading a file that looks fine in an editor.

Causes: the code did not name an encoding, so Python used the platform's default encoding, which differs between hosts; or the file is not UTF-8 at all. Show the encoding Python uses by default on this host:

```console
$ python3 -c "import locale; print(locale.getpreferredencoding(False))"
```

Fix: pass `encoding="utf-8"` to `open` or `read_text`. Python 3.15 makes UTF-8 the default (PEP 686), but naming the encoding keeps the code correct on 3.14 and older. If the file really uses another encoding, name that one instead.

### A Default Argument Keeps Old Data Between Calls

Symptom: a function's default list or dict argument keeps growing across unrelated calls.

Cause: a mutable default such as `def f(x=[])` is created once, when the function is defined. Every call that does not pass its own value shares that one object. The function's `__defaults__` attribute shows the shared value; after two calls to a function that appends `1`, it shows `([1, 1],)`.

Fix: default to `None` and create the list or dict inside the function body.

### Ctrl-C Does Nothing, or Errors Disappear

Symptom: Ctrl-C does not stop the script, or errors happen with no trace in the output.

Cause: a bare `except:` catches `KeyboardInterrupt` along with the error you meant to catch, and often a `pass` hides it. Find bare `except` clauses with `ruff`:

```console
$ uvx ruff check --select E722 .
```

Fix: catch the specific exception class, log it, and never use a bare `except`.

### A Command Built From Input Runs Something Unexpected

Symptom: a command built from user input or file names runs something you did not intend.

Cause: `subprocess` was called with `shell=True` on a string that includes outside data, so the shell parsed that data as commands. Find every call that uses a shell:

```console
$ uvx ruff check --select S602 .
```

Fix: pass a list of arguments and leave `shell` at its default of `False`.

### Threads Do Not Speed Up a CPU-Bound Loop

Symptom: adding threads to a CPU-bound loop does not make it faster, and the process uses about one CPU core.

Cause: the GIL lets only one thread run Python code at a time. Check whether the GIL is on; `True` means it is, which is the default build:

```console
$ python3 -c "import sys; print(sys._is_gil_enabled())"
```

Fix: use `ProcessPoolExecutor` for CPU-bound work. Keep threads for work that waits on I/O, where a waiting thread releases the GIL.

### `mypy` Passes but the Program Still Crashes

Symptom: `mypy --strict` reports no issues, but the program raises a type-related error at run time.

Causes: type hints are not enforced at run time; values from JSON, environment variables or untyped libraries arrive as `Any`, which `mypy` does not check; or a `# type: ignore` comment or `cast` hides a real mismatch. Find the places where checks were turned off:

```console
$ grep -rnE "type: ignore|cast\(" --include='*.py' .
```

Fix: check outside data at the boundary (parse it into a dataclass, as `parse` does in `track.py`), remove the ignores you can, and keep tests for run-time behavior. `mypy` is one check among several.

### Output Is Missing or Late When Piped or in a Container

Symptom: output that appears at once in a terminal is late or missing when the script is piped, redirected, or run in a container, so `docker logs` shows nothing.

Cause: when standard output is not a terminal, Python collects output in a buffer and writes it in blocks. Run the script with `-u` to turn off buffering; if the output now appears, buffering was the cause:

```console
$ python3 -u script.py | cat
```

Fix: pass `flush=True` to `print` for lines that must appear at once, set `PYTHONUNBUFFERED=1` in the container environment, or write through `logging` to stderr, which is not block-buffered.

## Quick Reference

| Command or idiom | What it does |
| --- | --- |
| `python3 -m venv .venv`, `source .venv/bin/activate` | Create and activate a project environment |
| `uv sync`, `uv run <cmd>` | Install from `pyproject.toml` and `uv.lock`, run a command in the environment |
| `uv add <pkg>`, `uv add --dev <tool>` | Add a runtime or dev dependency and update `uv.lock` |
| `pipx install <tool>`, `uvx <tool>` | Install a command-line tool in its own environment, or run one on demand |
| `uv export --format requirements.txt --no-dev -o requirements.txt` | Export locked runtime dependencies for an offline install |
| `python3 -m pip download --only-binary=:all: -d wheels -r requirements.txt` | Download wheels only, no source distributions, on a connected machine |
| `python -m pip install --no-index --find-links wheels -r requirements.txt` | Install from local wheels only, inside the venv |
| `python3 -m http.server`, `python3 -m json.tool` | Serve the current directory, format JSON |
| `python3 -c "<code>"` | Run code passed as an argument |
| `if items:`, `if x is not None:` | Test for an empty value; test for `None` only, so `0` and `""` still count |
| `[f(x) for x in xs if cond]` | List comprehension: transform and filter in one expression |
| `first, *rest = xs`, `f(*args, **kwargs)` | Unpack with a star, spread values into a call |
| `with Path(p).open(encoding="utf-8") as f:` | Context manager: the file is closed when the block ends |
| `def g(): yield v` | Generator: produce values one at a time with little memory |
| `@dataclass(frozen=True, slots=True)` | Data type with generated init, printing and equality |
| `Counter`, `defaultdict`, `deque` | Standard library data shapes beyond list and dict |
| `subprocess.run([...], check=True, text=True)` | Run a command without a shell, raise on failure |
| `logging.basicConfig(...)`, `log.info("%s", v)` | Leveled, timestamped output for unattended runs |
| `list[str]`, `str \| None`, `TypedDict` | Type hints that `mypy --strict` checks |
| `uv run mypy --strict <files>` | Type-check in strict mode with the locked `mypy` |
| `uv run pytest -q`, `@pytest.mark.parametrize`, `tmp_path` | Run tests with the locked `pytest`, write table tests, get a temporary directory |
| `ThreadPoolExecutor` (I/O), `ProcessPoolExecutor` (CPU) | Pick threads for waiting, processes for CPU work |
| `asyncio.run(main())`, `async with asyncio.TaskGroup()` | Start the event loop, run tasks with structured concurrency |
| `python3 -u`, `PYTHONUNBUFFERED=1` | Turn off output buffering |
| `docker build -t <image> .`, `docker compose up -d` | Build the image, start the service |
| `docker tag`, `docker push` | Name the image for a registry and upload it |
| `python -m pip install -r requirements.txt`, `python -m pip freeze` | Install from a pinned list, record what is installed |
| `python -m pip list --outdated`, `python -m pip check` | Find upgrades, find broken dependencies |
| `uv sync --locked`, `uv lock --upgrade-package <pkg>` | Install exactly the lock, upgrade one locked package |
| `python3 -I`, `python3 -X dev`, `python3 -W error` | Isolated run, development checks, warnings as errors |
| `python3 -m pdb -c continue <script>` | Stop in the debugger at an uncaught exception |
| `python3 -m cProfile -s cumtime <script>` | Profile and sort by cumulative time |
| `python3 -X importtime -c "import <mod>"` | Show how long each import takes |
| `uv build`, `python3 -m zipapp` | Build a wheel, bundle a tool as one `.pyz` file |
| `kubectl apply -f manifests.yaml` | Apply the Namespace, Deployment and Service |

## Sources

- [The Python language and standard library reference](https://docs.python.org/3/): current series documentation.
- [The data model](https://docs.python.org/3/reference/datamodel.html): objects, dunder methods, and the hooks behind the syntax.
- [What's New in Python 3.15](https://docs.python.org/3.15/whatsnew/3.15.html): the 3.15 changes, including UTF-8 as the default encoding (PEP 686).
- [Python releases](https://www.python.org/downloads/): current release series and patch dates.
- [pathlib](https://docs.python.org/3/library/pathlib.html): filesystem paths as objects.
- [subprocess](https://docs.python.org/3/library/subprocess.html): running external commands, and the security notes on `shell`.
- [logging](https://docs.python.org/3/library/logging.html): leveled logging and configuration.
- [concurrent.futures](https://docs.python.org/3/library/concurrent.futures.html): thread and process pools.
- [asyncio](https://docs.python.org/3/library/asyncio.html): the event loop, coroutines, and `TaskGroup`.
- [uv](https://docs.astral.sh/uv/): environments, projects, lock files, `uv export` and tool running; [uv on PyPI](https://pypi.org/project/uv/) for the current release.
- [uv environment variables](https://docs.astral.sh/uv/reference/environment/): `SSL_CERT_FILE` and the other variables `uv` reads.
- [Python Packaging User Guide](https://packaging.python.org/): `pyproject.toml`, wheels, and externally managed environments.
- [pip download](https://pip.pypa.io/en/stable/cli/pip_download/) and [pip install](https://pip.pypa.io/en/stable/cli/pip_install/): downloading wheels and installing with `--no-index` and `--find-links`.
- [mypy](https://mypy.readthedocs.io/): static type checking and strict mode; [mypy on PyPI](https://pypi.org/project/mypy/) for the current release.
- [pytest](https://docs.pytest.org/): the pytest test runner, fixtures, and parametrization; [pytest on PyPI](https://pypi.org/project/pytest/) for the current release.
- [Ruff rules](https://docs.astral.sh/ruff/rules/): the `E722` (bare `except`) and `S602` (`shell=True`) checks used in Failure Modes and Fixes.
- [PEP 8](https://peps.python.org/pep-0008/): the style conventions the ecosystem enforces.
- [Official Python Docker image](https://hub.docker.com/_/python): base image variants and tags, including the Debian codename used in the deploy section.
- [PEP 3333](https://peps.python.org/pep-3333/) and [the ASGI specification](https://asgi.readthedocs.io/en/latest/): the WSGI and ASGI server interfaces named in the deploy section.
- [Python command line and environment](https://docs.python.org/3/using/cmdline.html): `-I`, `-B`, `-O`, `-W`, `-X dev`, `-X importtime`, `-X faulthandler`, `PYTHONPATH`, `PYTHONUNBUFFERED`, `PYTHONUTF8` and the other variables.
- [venv](https://docs.python.org/3/library/venv.html): `--clear`, `--upgrade-deps` and `--prompt`.
- [pip user guide and command reference](https://pip.pypa.io/en/stable/cli/): `list`, `show`, `freeze`, `check`, `index`, `config`, `cache`, `hash`, `wheel`, constraints, `--require-hashes` and `--dry-run`.
- [pdb](https://docs.python.org/3/library/pdb.html), [The Python Profilers](https://docs.python.org/3/library/profile.html), [tracemalloc](https://docs.python.org/3/library/tracemalloc.html) and [asyncio introspection](https://docs.python.org/3/library/asyncio-graph.html): debugging, attaching with `-p`, profiling and `python -m asyncio ps`.
- [Modules command-line interface](https://docs.python.org/3/library/cmdline.html): the standard library modules that run with `python -m`, including `zipfile`, `tarfile`, `uuid`, `sqlite3` and `zipapp`.
- [pipx](https://pipx.pypa.io/) and [uv tools](https://docs.astral.sh/uv/guides/tools/): installing and upgrading command-line tools.
- [Ruff](https://docs.astral.sh/ruff/), [coverage.py](https://coverage.readthedocs.io/) and [twine](https://twine.readthedocs.io/): linting and formatting, coverage measurement, and `twine check`.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.

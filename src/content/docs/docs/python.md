---
title: "Python Field Manual"
description: "The data model, idioms, type hints, async done honestly, and testing with pytest, through two hands-on tools, to writing Python a reviewer approves and deploying it."
sidebar:
  label: "Python"
  order: 90
---

Download the [Python PDF](/field-manuals/python.pdf) for offline use, the [EPUB](/field-manuals/epub/python.epub) for an e-reader, or read every manual in one volume in [The Complete Field Manual](/docs/complete/#python-field-manual).

## About This Manual

This manual covers Python as the glue language of a platform estate: the mental model, the toolchain built around `uv`, the idioms that separate fluent Python from code that merely runs, the parts of the standard library you reach for constantly, typing with `mypy`, logging and error handling for unattended scripts, async done honestly, testing with `pytest`, and a command-line angle. It moves into two hands-on labs you run on one laptop, a deployment walkthrough, a troubleshooting table, a bridge from bash and Go, and a one-page cheat sheet. This manual is for an engineer who already ships code in another language and uses Python for tooling, automation, and small services; it is not a first programming course. [The Shell and Coreutils manual](/docs/shell_coreutils/) covers the shell pipelines this manual compares against, and [the Docker Field Manual](/docs/docker/) and [the Kubernetes Field Manual](/docs/kubernetes/) cover the tools the deploy section builds on.

Every version here was checked against the official Python, uv, mypy, and pytest documentation and release pages on 2026-12-12. **CPython 3.14** is the current stable series, with the latest patch **3.14.11** released 2026-12-08; **uv 0.13.15**, released 2026-12-12, is the toolchain this manual uses for environments and tools; **mypy 2.4.1** is the current type checker; and **pytest 9.2.0** is the current test runner. The labs were run with CPython 3.14.7 and uv 0.10.11 on macOS arm64, with `pytest` and `mypy` fetched on demand through `uvx` at their current versions.

## What It Is

Come to Python from a compiled language and the first adjustment is that almost nothing is checked before the line runs. There is no compiler standing between you and a typo in an attribute name; you find it when execution reaches that line. The discipline that a Go compiler or a Rust borrow checker gives you for free, Python asks you to supply yourself, through type hints, a linter, and tests. Four ideas carry most of the language.

First, everything is an object, including functions, classes, and modules. A function is a value you can pass, store in a dict, and return. A class is an object that makes other objects. That is why callbacks, decorators, and plugin registries are so natural: you are moving ordinary values around.

Second, names are bound to objects, not to storage. Assignment never copies; it points another name at the same object. Two names for one list both see a mutation through either. This is the single most common surprise for someone arriving from a value-semantics language, and it is the root of the mutable-default-argument trap covered later in this manual.

Third, the data model is a set of named hooks. The language defines behavior through dunder methods (double-underscore methods such as `__len__`, `__iter__`, and `__enter__`). `len(x)` calls `x.__len__()`; a `for` loop calls `__iter__`; `with` calls `__enter__` and `__exit__`. Learn the hooks and the built-in syntax stops being magic.

Fourth, readability is the contract. Python has one strongly preferred way to write most things, and the community enforces it with formatters and linters rather than argument. Code that fights the idioms is the code that breaks under maintenance.

If you think in Go, the trade is this: Python gives up compile-time guarantees and raw throughput, and buys back a large standard library, a REPL you can explore in, and far less code to express the same glue. You put the guarantees back yourself with `mypy`, `ruff`, and `pytest`.

## The Toolchain

### The Interpreter, and Why Not the System One

`python3` is the interpreter. The one on the machine by default, the system Python, belongs to the operating system and its package manager. Treat it as off limits. Installing packages into it with `sudo pip` can replace a version some system tool depends on and break the host, and on a locked-down edge box you may not have write access anyway. Every project gets its own environment instead.

A virtual environment, or venv, is a directory holding a private copy of the interpreter's links and an isolated `site-packages` folder. Activating it puts that environment's `python` and `pip` first on your `PATH`, so installs land in the project, not the host.

```console
$ python3 -m venv .venv
$ source .venv/bin/activate
$ python -m pip install httpx
```

:::note
Activation is a convenience that edits `PATH` for the current shell. You never need it: `.venv/bin/python script.py` runs the same interpreter without activating anything, which is what you want in a systemd unit or a cron job where no shell sources the activate script.
:::

### uv, pip, and pyproject.toml

`pip` is the package installer built into the ecosystem. `uv` is a much faster drop-in that also manages the environment, the Python version, and a lock file, and this manual uses it for new work. Both read the same project file.

A project's metadata and dependencies live in `pyproject.toml`, the standard manifest, the way `go.mod` holds a Go module. A minimal one declares the project and its runtime dependencies:

```toml
[project]
name = "tracktools"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = ["httpx>=0.28"]

[dependency-groups]
dev = ["pytest>=8", "mypy>=1.13"]
```

With `uv`, one command creates the environment, resolves the graph, and writes a `uv.lock` you commit for reproducible installs:

```console
$ uv sync
$ uv run pytest
```

`uv run` executes a command inside the project environment without an activate step, resolving and installing first if the environment is stale. Commit `uv.lock` so a rebuild on another machine, or offline on an edge board, resolves to the same versions.

### pipx and uvx for Tools

A command-line tool written in Python, such as a linter or a formatter, is not a dependency of your project; it is a program you run. Installing it into your project environment mixes the two and invites version conflicts. pipx installs each such tool into its own isolated environment and puts only its entry point on your `PATH`. `uvx` (an alias for `uv tool run`) does the same on demand, fetching and caching the tool for a one-off run.

```console
$ pipx install ruff
$ uvx mypy --strict script.py
```

:::tip
On a connected workstation, reach for `uvx <tool>` when you want a tool once and `pipx install <tool>` when you want it on your `PATH` for good. On an airgapped box, pre-seed the uv cache or vendor wheels, because neither can fetch from an index you cannot reach.
:::

## The Data Model and Idioms

Fluent Python is mostly a handful of idioms used consistently. Each one below replaces several lines of the obvious imperative version, and a reviewer expects to see it.

### Truthiness

Every object is either truthy or falsy. Empty containers (`""`, `[]`, `{}`, `set()`), zero, and `None` are falsy; almost everything else is truthy. So you write `if items:` to mean "if the list is non-empty," not `if len(items) > 0:`.

```python
items = [0, "", "x", [], [1], None]
print([bool(i) for i in items])
# [False, False, True, False, True, False]
```

:::caution
`if x:` and `if x is not None:` are different tests. A valid value of `0`, `""`, or an empty list is falsy, so `if x:` treats it as missing. When a function argument defaults to `None` and `0` is a legal value, test `if x is not None:` or the zero silently takes the default path.
:::

### Comprehensions

A comprehension builds a list, dict, or set from an iterable in one expression, with an optional filter. It is the idiom for "transform and filter a sequence," and it reads as the map-and-filter it is.

```python
pairs = {"a": 1, "b": 2}
inverted = {v: k for k, v in pairs.items()}
evens = [n * n for n in range(10) if n % 2 == 0]
```

The dict comprehension above swaps keys and values; the equivalent in a loop is three lines and a pre-created dict.

Keep a comprehension to one transform and one filter. When it grows a second `for` or a conditional expression, a plain loop reads better, and the reviewer will say so.

### Unpacking and the Star

Assignment unpacks any iterable positionally. A starred name absorbs the rest, which is how you take a first element and a tail without indexing.

```python
first, *rest = [1, 2, 3, 4]        # first=1, rest=[2, 3, 4]
host, _, port = "h.example.test:_:9000".split(":")
```

In a function signature, `*args` collects extra positional arguments into a tuple and `**kwargs` collects extra keyword arguments into a dict. At a call site, the same stars spread an iterable or a mapping back into arguments: `f(*row)` and `g(**config)`. This is the Python equivalent of Go's variadic `...` plus structured spreading.

### Context Managers

A context manager is an object that runs setup on the way into a `with` block and cleanup on the way out, even if the block raises. It is how you guarantee a file, a socket, or a lock is released. You open every file through one.

```python
from pathlib import Path

with Path("data.json").open(encoding="utf-8") as f:
    body = f.read()
# f is closed here, even if read() raised
```

Write your own with the `contextmanager` decorator: the code before `yield` is the setup, the code after is the teardown.

```python
from contextlib import contextmanager

@contextmanager
def tag(name):
    print(f"<{name}>", end="")
    yield
    print(f"</{name}>", end="")
```

### Generators

A function that uses `yield` is a generator: it produces values one at a time and suspends between them, holding its local state. It lets you stream a large input without loading it all into memory, which matters when the input is a multi-gigabyte log.

```python
def squares(n):
    for i in range(n):
        yield i * i

print(list(squares(4)))   # [0, 1, 4, 9]
```

The same shape handles files: iterate a file object line by line and you read one line at a time, never the whole file. This is Python's answer to a Go channel used as a pipeline stage, without the goroutine.

### Dunder Methods and Dataclasses

You rarely write dunder methods by hand for data. A dataclass generates `__init__`, `__repr__`, and equality from annotated fields, the way a Go struct with field tags gives you construction and printing. Add `frozen=True` for immutability and `slots=True` to drop the per-instance dict and save memory.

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

Reach for a dataclass whenever you would otherwise pass a dict of fixed keys around. The dataclass gives you attribute access, a readable repr, equality, and a place for type checkers to catch a wrong field name.

## The Standard Library You Reach For

Python's standard library is the reason it wins the glue job: most of what a platform task needs is already installed, no dependency required. These are the modules you use week in and week out.

| Module | What you reach for it to do |
| --- | --- |
| `pathlib` | Filesystem paths as objects: `Path("a") / "b"`, `.exists()`, `.read_text()`, `.glob()` |
| `subprocess` | Run external commands and capture their output and exit code |
| `argparse` | Parse command-line arguments into a typed namespace, with help and usage for free |
| `logging` | Structured, leveled, timestamped output to stderr, a file, or syslog |
| `json` | Parse and emit JSON, the lingua franca of every API and config you touch |
| `os`, `sys` | Environment, process, exit code, `stdin`/`stdout`/`stderr`, argv |
| `itertools`, `functools` | Lazy iteration helpers and function tools (`cache`, `partial`, `reduce`) |
| `collections` | `Counter`, `defaultdict`, `deque`, `namedtuple` for the data shapes the core types lack |
| `urllib.request`, `http.client` | HTTP without a third-party dependency, when you cannot add one |
| `concurrent.futures` | A thread or process pool with a clean `submit`/`result` API |

### pathlib Over os.path

Build paths with the `/` operator and ask the path object its own questions. It is shorter than string joins and it does the right thing on every platform.

```python
from pathlib import Path

root = Path("/var/log/ingest")
for log in sorted(root.glob("*.log")):
    print(log.name, log.stat().st_size)
```

### subprocess the Safe Way

Pass the command as a list, not a string, and never set `shell=True` on untrusted input, because a shell reparses the string and a crafted value becomes a command injection. `run(..., check=True)` raises on a non-zero exit, the equivalent of `set -e`.

```python
import subprocess

result = subprocess.run(
    ["git", "rev-parse", "HEAD"],
    capture_output=True, text=True, check=True,
)
print(result.stdout.strip())
```

:::caution
`subprocess.run(cmd, shell=True)` with any value that came from outside your program is a command injection. A filename of `; rm -rf ~` runs when the shell parses the string. Pass a list and leave `shell` at its default of `False`.
:::

### logging for Anything Unattended

`print` is for a tool a human watches. A script that runs from cron, a systemd timer, or a container logs through `logging`, so every line carries a timestamp and a level and you can turn detail up without a rebuild. Configure it once at the top of `main`, send it to stderr, and let the environment choose the level.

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

Pass the value as an argument, not an f-string. `logging` formats the message only if the level is enabled, so a debug line costs nothing when debug is off.

## Type Hints and mypy

Python runs whether or not you annotate types; the interpreter ignores hints at run time. Their value is a separate checker, `mypy`, that reads the annotations and catches a whole class of bugs a compiler would, before the code runs. The subset worth enforcing from the start pays for itself: annotate every function's parameters and return, and annotate a variable only when the checker cannot infer it.

```python
def parse(line: str) -> tuple[str, float, float]:
    id_, lat, lon = line.split(",")
    return id_, float(lat), float(lon)
```

Use the modern built-in generics (`list[str]`, `dict[str, int]`, `str | None`) rather than the old `typing.List` forms. For a fixed set of named fields in a dict, a TypedDict gives the checker the key names and value types so it flags a typo in a key. Run the checker in strict mode, which refuses an unannotated function:

```console
$ uvx mypy --strict track.py
Success: no issues found in 1 source file
```

:::tip
Treat `mypy --strict` the way you treat `go vet` and the compiler together: a required gate in CI, not an optional nicety. It will not catch everything Python can do wrong, but it turns the most common refactoring mistakes, a renamed field or a changed return type, into an error at check time instead of a traceback in the field.
:::

## Errors and Logging for Unattended Scripts

A script a person runs can afford to crash with a traceback; the person reads it and retries. A script that runs unattended cannot. It must decide, for each failure, whether to skip and continue or to stop, and it must leave a log that explains what happened after the fact.

Catch the specific exception, not a bare `except:`. A bare catch swallows `KeyboardInterrupt` and `SystemExit` along with the error you meant to handle, so Ctrl-C stops working and a logic bug hides as a caught exception.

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

The loop above catches the exact exceptions it can produce, logs the offending input, and keeps going. The function reports how many failed so the caller can set a non-zero exit code.

The three rules for an unattended script: log to stderr through `logging` so a supervisor captures it; exit non-zero on failure (`raise SystemExit(1)`) so the supervisor notices; and never let one bad input kill a batch unless the whole batch is meaningless without it. `logging.exception("...")` inside an `except` block logs the message with the full traceback, which is what you want in the log and not on a user's screen.

## Async in One Honest Section

Python has `async`/`await` and an event loop in `asyncio`. Here is the honest account of when it earns its place and when it does not.

Async helps when a program spends its time waiting on the network and must do so for many connections at once: a service holding a thousand idle sockets, a crawler fetching ten thousand URLs. One thread drives all of them because each coroutine yields at an `await` while it waits, and the event loop runs another. That is where `asyncio` shines, and it is the same cooperative model as Tokio in [the Rust Field Manual](/docs/rust/) or an event loop in Node.

Async does not help CPU-bound work. A tight loop or a heavy parse never yields, so it blocks the whole event loop and every other coroutine stalls, exactly as a blocking call does. For CPU work you want processes, through `concurrent.futures.ProcessPoolExecutor`, because the global interpreter lock (GIL), the lock that lets only one thread run Python bytecode at a time, stops threads from using more than one core for pure Python.

:::note
CPython 3.13 added an experimental build that removes the GIL, and 3.14 makes it a supported option that is still not the default. Until it is the default and your dependencies support it, assume the GIL is present: threads overlap I/O well and CPU-bound Python poorly.
:::

The practical guidance for a platform engineer: for a handful of concurrent network calls in a script, a `ThreadPoolExecutor` (the next lab) is simpler than `asyncio` and fast enough, because the threads block on the network, not on Python. Reach for `asyncio` when the concurrency is high, long-lived, and the whole program is built around it. Do not sprinkle `async` on a script that would be three lines with a thread pool.

```python
import asyncio

async def main():
    async with asyncio.TaskGroup() as tg:
        for url in urls:
            tg.create_task(fetch(url))

asyncio.run(main())
```

`TaskGroup` runs tasks concurrently and waits for all of them, cancelling the rest if one raises. It is the structured-concurrency primitive, the counterpart of a Go `errgroup`.

## Testing With pytest

`pytest` is the test runner the ecosystem standardized on. A test is a plain function whose name starts with `test_`, in a file named `test_*.py`, that asserts with the built-in `assert`. There is no class to subclass and no special assertion methods; `pytest` rewrites `assert` to show you both sides when it fails.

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

`parametrize` runs the same test body once per case, so one function covers three bad inputs and reports each separately. It is the table test you write by hand in Go, generated for you.

Run the suite from the project root. `-q` keeps the output short; a dot is a pass.

```console
$ uvx pytest -q
....                                                                     [100%]
4 passed in 0.01s
```

:::tip
A fixture is a function marked `@pytest.fixture` that builds a dependency (a temp directory, a fake server, a database handle) and hands it to any test that names it as an argument. The built-in `tmp_path` fixture gives each test its own temporary directory, which is how you test code that reads and writes files without touching the real filesystem.
:::

## The Command Line and One-Liners

Python is a capable command-line tool in its own right. Three flags carry most of the ad hoc use.

`python -c` runs a snippet straight from the argument, for a one-off computation in a pipeline:

```console
$ python3 -c "import sys; print(sum(int(x) for x in sys.argv[1:]))" 3 4 5
12
```

`python -m` runs a module as a program, which is how you invoke the tools the standard library ships. `python3 -m http.server` serves the current directory; `python3 -m json.tool` pretty-prints and validates JSON from a pipe:

```console
$ echo '{"b":2,"a":1}' | python3 -m json.tool --sort-keys
{
    "a": 1,
    "b": 2
}
```

For anything a human will run twice, graduate from a `-c` snippet to a real tool with `argparse`. It gives you `--help`, usage on a bad argument, typed values, and subcommands, so the tool documents itself and fails clearly. The first lab builds one.

## Hands-On Labs

You build two small tools a platform engineer actually writes: a log summarizer that reads a service log and reports counts and the noisiest messages, and a concurrent fetcher that pulls many URLs at once with a thread pool. Then you test one with `pytest` and type-check both with `mypy --strict`. The labs were run with CPython 3.14.7, uv 0.10.11, and the current `pytest` and `mypy` fetched through `uvx` at the time, which resolved to pytest 9.2.0 and mypy 2.4.1.

### Lab 1: Set Up the Project

```console
$ mkdir tracktools && cd tracktools
$ uv init --bare
$ uv add --dev pytest mypy
```

`uv init --bare` writes a `pyproject.toml` with no sample code, and `uv add --dev` records the two tools in the dev dependency group and writes `uv.lock`.

### Lab 2: A Log Summarizer With argparse

Create `summarize.py`. It reads a log, counts lines per level, finds the noisiest messages, and prints either a human summary or JSON. The `Report` TypedDict is what lets `mypy --strict` check the shape you return.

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
    for line in path.read_text(encoding="utf-8").splitlines():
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

A named-group regex pulls the level and the message out of each line; a line that does not match is counted as unparsed rather than crashing the run. `Counter.most_common()` returns the entries ordered high to low, so the level counts and the top messages come out sorted for free. A missing file is a clean exit code 1 with a message on stderr, not a traceback. `raise SystemExit(main())` makes the function's return value the process exit code, so the shell and any supervisor see success or failure.

Create a sample log to run against:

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

Run it two ways. The human summary:

```console
$ python3 summarize.py sample.log
```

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

And JSON, which pipes into [jq](/docs/jq_yq/) or another tool:

```console
$ python3 summarize.py sample.log --top 2 --json
```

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

The unmatched line is counted, not fatal, and the exit code is 1 only when the file is missing.

### Lab 3: A Concurrent Fetcher With a Thread Pool

Create `fetch.py`. It fetches many URLs at once with a thread pool, using only the standard library, and reports each result once every fetch is done.

```python
#!/usr/bin/env python3
"""Fetch many URLs concurrently and report status, size, and elapsed time."""
from __future__ import annotations

import argparse
import concurrent.futures
import time
import urllib.error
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Concurrent URL fetcher.")
    parser.add_argument("urls", nargs="+", help="URLs to fetch")
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--timeout", type=float, default=5.0)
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
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

`urllib.error.URLError` is the base for both a connection failure and an HTTP error status, so one `except` turns every failure into a `Result` with an error field instead of a crash. `submit` schedules each fetch and returns a future; the dict maps each future back to its URL, and `as_completed` yields futures in finish order, not submit order. Because the futures finish in an unpredictable order, the results are sorted by URL before printing so the output is stable.

Serve three local files so the run is reproducible, then fetch them plus one that does not exist. Start the server in one terminal:

```console
$ mkdir www && printf 'alpha body\n' > www/a.txt
$ printf 'bravo body longer\n' > www/b.txt
$ printf '{"ok": true}\n' > www/c.json
$ python3 -m http.server 18080 --directory www
```

In another terminal, run the fetcher:

```console
$ python3 fetch.py \
    http://127.0.0.1:18080/a.txt \
    http://127.0.0.1:18080/b.txt \
    http://127.0.0.1:18080/c.json \
    http://127.0.0.1:18080/missing.txt
```

```text
200   http://127.0.0.1:18080/a.txt  11B
200   http://127.0.0.1:18080/b.txt  18B
200   http://127.0.0.1:18080/c.json  13B
ERR   http://127.0.0.1:18080/missing.txt  File not found
4 urls in 0.012s
```

The three status lines and the one error line are deterministic. The wall-clock figure on the last line depends on your machine and the server; the point is that the four fetches overlap into roughly the time of the slowest one instead of adding up. Run the same URLs one at a time in a plain loop and the total is close to the sum, which is the demonstration that the thread pool earned its place.

:::note
This works because the threads spend their time blocked on the network, where the GIL is released, not running Python. For pure-Python CPU work, swap `ThreadPoolExecutor` for `ProcessPoolExecutor`, which uses separate processes and separate cores.
:::

### Lab 4: Test and Type-Check

Put the `Track` dataclass and a `parse` function in `track.py`, then write `test_track.py`:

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

Run the suite and the type checker:

```console
$ uvx pytest -q
$ uvx mypy --strict track.py summarize.py fetch.py
```

```text
....                                                                     [100%]
4 passed in 0.01s
Success: no issues found in 3 source files
```

Four passing tests and a clean strict type check is the bar a reviewer expects before this lands.

## Deploy a Python Service

The standard library runs a real HTTP server with no third-party dependency, so both [Docker](/docs/docker/) Compose and plain [Kubernetes](/docs/kubernetes/) manifests apply directly. Helm does not apply here, because Helm packages a Kubernetes application for repeated, parameterized installs, and a programming language is not an application; once you have a real service with its own chart-worthy configuration, [the Helm Field Manual](/docs/helm/) covers packaging it.

### A Minimal Python Service

`http.server.ThreadingHTTPServer` is the standard library's own HTTP server, and it needs nothing installed. This one answers a liveness check and a readiness check, the two probes Kubernetes uses to decide whether a pod is alive and whether it should receive traffic:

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
    print("listening on :8080")
    server.serve_forever()


if __name__ == "__main__":
    main()
```

`ThreadingHTTPServer` handles each request on its own thread, which is enough concurrency for a health endpoint. `log_message` is overridden to drop the per-request access log; keep it if you want that log through [the logging section](#logging-for-anything-unattended) instead of stdout.

### Containerize It

A real project would use a builder stage to resolve dependencies with `uv` into a virtual environment and copy only that environment into the runtime stage. This service has none, but the shape still separates the build context from what ships, and it is the pattern to extend once you add a dependency:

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

Pin the same `python` image tag in both stages so the interpreter that ran the build is the one that runs the service. The `curl` package is there only so the container's own health check has something to call.

### With Docker Compose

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

The service holds no state, so no named volume is needed. Build and start it:

```console
$ docker compose up -d
```

Confirm the container is healthy:

```console
$ docker compose ps
```

Prove it answers:

```console
$ curl -f http://127.0.0.1:8080/healthz
```

### On Kubernetes With Manifests

A Python service needs nothing beyond a Deployment and a Service: a Namespace to isolate it, resource requests so the scheduler can place it, a readiness probe that gates traffic, a liveness probe that restarts a stuck process, and a non-root security context.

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

The memory request is higher than a compiled language's would be, because the interpreter itself has a base footprint before your code runs; measure your own service rather than copying this number unchanged.

Apply it:

```console
$ kubectl apply -f manifests.yaml
```

Confirm both replicas come up:

```console
$ kubectl get pods -n trackhealth
```

Confirm the Deployment reports every replica available:

```console
$ kubectl get deployment -n trackhealth
```

These steps are a lab starting point. Production needs real TLS instead of a bare HTTP port, secrets kept out of the image and the manifest, and a real WSGI or ASGI server once the service does more than answer health checks. [The TLS Certificates manual](/docs/tls_certificates/) and [the Secrets manual](/docs/secrets/) cover those.

## When It Breaks

### `ModuleNotFoundError` for an Installed Package

Symptom: `ModuleNotFoundError` for a package you are sure you installed. Cause: you are running the system `python`, not the project's venv interpreter, so the install landed somewhere else on disk. Fix: run `.venv/bin/python`, or `uv run`, so the project environment is on the path.

### `pip install` Fails With Permission Denied

Symptom: `pip install` fails with a permission error. Cause: you are installing into the system Python. Fix: create a venv, or use `uv`; never `sudo pip` into the host interpreter.

### A Default Argument Keeps Old Data Between Calls

Symptom: a function's default list or dict argument keeps growing across unrelated calls. Cause: a mutable default (`def f(x=[])`) is evaluated once, at definition time, and every call that does not pass its own value shares that same object. Fix: default to `None` and build the list or dict inside the function body.

### `UnicodeDecodeError` Reading a File

Symptom: `UnicodeDecodeError` when reading a file that looked fine in an editor. Cause: the code relied on the platform's default encoding instead of naming one. Fix: pass `encoding="utf-8"` to `open` or `read_text` explicitly.

### Ctrl-C Does Nothing, Errors Vanish Silently

Symptom: Ctrl-C does nothing, or errors seem to disappear without a trace. Cause: a bare `except:` is swallowing `KeyboardInterrupt` along with whatever error you meant to catch. Fix: catch the specific exception class, never a bare `except`.

### Threads Do Not Speed Up a CPU-Bound Loop

Symptom: adding threads to a CPU-bound loop does not make it faster. Cause: the global interpreter lock serializes pure-Python bytecode across threads. Fix: use `ProcessPoolExecutor` for CPU-bound work; threads are for I/O, where the GIL is released while waiting.

### A Command With User Input Runs Something Unexpected

Symptom: a command built from user input runs something the caller did not intend. Cause: `subprocess` was called with `shell=True` on an untrusted string. Fix: pass a list of arguments and leave `shell` at its default of `False`.

### `mypy` Passes but the Program Still Crashes

Symptom: `mypy --strict` reports no issues, but the program still crashes at run time. Cause: type hints are not enforced at run time; `mypy` only checks what it can see statically. Fix: treat `mypy` as one gate among several, and keep real tests for run-time behavior.

### Output Is Buffered and Missing When Piped

Symptom: output that prints fine in a terminal is missing or delayed when the script is piped or redirected. Cause: stdout switches to block buffering when it is not a terminal. Fix: flush explicitly, run with `python -u`, or send the output through `logging` to stderr instead.

## Bridge From Your Experience

- A bash pipeline of `grep`, `awk`, and `cut` becomes a generator over lines with a regex and a comprehension. You keep the streaming, one line at a time, and gain real data structures and error handling.
- `set -e` and checking `$?` map to `subprocess.run(..., check=True)` for child processes and `raise SystemExit(code)` for your own exit status.
- Bash variables that are all strings become typed values: `argparse` with `type=int` and `type=Path` converts and validates at the boundary, so the body works with the real type.
- Go's `(T, error)` and explicit error returns map to exceptions you raise and catch by class. Catch the specific exception, log it, and decide to skip or stop, the same decision you make at each `if err != nil`.
- Go interfaces map to duck typing (if an object has the methods you call, it works) with `Protocol` types in `typing` when you want `mypy` to check the shape statically.
- Goroutines and channels map to `concurrent.futures` for a pool of blocking work and `asyncio` with `TaskGroup` for high-concurrency network I/O. The GIL is the difference that bites: Python threads overlap I/O, not CPU.
- A single static Go binary has no direct Python equivalent. The closest is committing `uv.lock` and running under `uv`, or shipping a container, or vendoring wheels for an airgapped install. Plan the delivery, because "it runs on my laptop" hides the interpreter and the dependencies.

## Quick Reference

| Command or idiom | What it does |
| --- | --- |
| `python3 -m venv .venv`, `source .venv/bin/activate` | Create and enter a project environment |
| `uv sync`, `uv run <cmd>` | Resolve and install from `pyproject.toml`, run inside the environment |
| `uv add <pkg>`, `uv add --dev <tool>` | Add a runtime or dev dependency and update `uv.lock` |
| `pipx install <tool>`, `uvx <tool>` | Install a CLI tool isolated, or run one on demand |
| `python3 -m http.server`, `python3 -m json.tool` | Serve the current directory, pretty-print JSON |
| `python3 -c "<code>"` | Run a snippet straight from the argument |
| `if items:`, `x is not None` | Truthiness test versus explicit None test |
| `[f(x) for x in xs if cond]` | List comprehension: map and filter in one expression |
| `first, *rest = xs`, `f(*args, **kwargs)` | Unpack with a star, spread into a call |
| `with open(p) as f:` | Context manager: guaranteed cleanup |
| `def g(): yield v` | Generator: stream values, hold state, low memory |
| `@dataclass(frozen=True, slots=True)` | Struct-like type with init, repr, equality |
| `Counter`, `defaultdict`, `deque` | The data shapes stdlib adds to list and dict |
| `subprocess.run([...], check=True, text=True)` | Run a command safely, raise on failure |
| `logging.basicConfig(...)`, `log.info("%s", v)` | Leveled, timestamped output for unattended runs |
| `list[str]`, `str \| None`, `TypedDict` | Modern type hints `mypy --strict` checks |
| `pytest`, `@pytest.mark.parametrize`, `tmp_path` | Test runner, table tests, temp-dir fixture |
| `ThreadPoolExecutor` (I/O), `ProcessPoolExecutor` (CPU) | Concurrency that respects the GIL |
| `asyncio.run(main())`, `async with TaskGroup()` | Event loop and structured concurrency |
| `docker build -t <image> .`, `docker compose up -d` | Build the image, start the service |
| `kubectl apply -f manifests.yaml` | Apply the Deployment and Service |

## Sources

- [The Python language and standard library reference](https://docs.python.org/3/): current series documentation.
- [The data model](https://docs.python.org/3/reference/datamodel.html): objects, dunder methods, and the hooks behind the syntax.
- [pathlib](https://docs.python.org/3/library/pathlib.html): filesystem paths as objects.
- [subprocess](https://docs.python.org/3/library/subprocess.html): running external commands, and the security notes on `shell`.
- [logging](https://docs.python.org/3/library/logging.html): leveled logging and configuration.
- [concurrent.futures](https://docs.python.org/3/library/concurrent.futures.html): thread and process pools.
- [asyncio](https://docs.python.org/3/library/asyncio.html): the event loop, coroutines, and `TaskGroup`.
- [uv](https://docs.astral.sh/uv/): environments, projects, lock files, and tool running; [uv on PyPI](https://pypi.org/project/uv/) for the current release.
- [Python Packaging User Guide](https://packaging.python.org/): `pyproject.toml`, wheels, and distribution.
- [mypy](https://mypy.readthedocs.io/): static type checking and strict mode; [mypy on PyPI](https://pypi.org/project/mypy/) for the current release.
- [pytest](https://docs.pytest.org/): the pytest test runner, fixtures, and parametrization; [pytest on PyPI](https://pypi.org/project/pytest/) for the current release.
- [PEP 8](https://peps.python.org/pep-0008/): the style conventions the ecosystem enforces.
- [Official Python Docker image](https://hub.docker.com/_/python): base image variants and tags, including the Debian codename used in the deploy section.
- [Kubernetes liveness, readiness, and startup probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): probe semantics and configuration fields.

#!/usr/bin/env python3
"""Collect the license of every library built into pfm, for `pfm licenses`.

Writes cli/internal/library/data/licenses.txt, which git ignores. `make -C cli
build` runs this. It fails if a library has no license file.
"""
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "cli"
OUT = CLI / "internal/library/data/licenses.txt"


def go(*args, **env):
    return subprocess.run(["go", *args], cwd=CLI, env={**os.environ, **env}, check=True, capture_output=True, text=True).stdout


def go_standard_library():
    root = Path(go("env", "GOROOT").strip())
    # Homebrew puts Go in libexec and moves LICENSE up to the formula root.
    if root.name == "libexec" and not (root / "LICENSE").is_file() and (root.parent / ".brew").is_dir():
        return root.parent
    return root


def main():
    modules = {}
    for system in ("darwin", "linux", "windows"):
        for line in go("list", "-deps", "-f", "{{with .Module}}{{if not .Main}}{{.Path}}\t{{.Version}}\t{{.Dir}}{{end}}{{end}}", ".", GOOS=system, CGO_ENABLED="0").splitlines():
            if line:
                path, version, directory = line.split("\t")
                modules[path] = (version, Path(directory))
    parts = [(ROOT / "NOTICE").read_text(encoding="utf-8")]
    found = [("The Go standard library", go_standard_library())]
    found += [(f"{path} {version}", directory) for path, (version, directory) in sorted(modules.items())]
    for name, directory in found:
        files = sorted(f for f in directory.iterdir() if f.is_file() and f.name.upper().startswith(("LICENSE", "LICENCE", "COPYING", "NOTICE")))
        if not files:
            sys.exit(f"build_cli_licenses: {name} has no license file in {directory}")
        parts.append(f"{'=' * 72}\n{name}\n{'=' * 72}\n\n" + "\n".join(f.read_text(encoding="utf-8") for f in files))
    OUT.write_text("\n".join(parts), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {len(modules)} libraries")


if __name__ == "__main__":
    main()

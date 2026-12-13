#!/usr/bin/env python3
"""Render figure specs to public/diagrams/<slug>[-<name>]-light.svg and -dark.svg.

Usage:
    python3 scripts/diagrams/render.py kubernetes        # one spec
    python3 scripts/diagrams/render.py --all              # every spec
    python3 scripts/diagrams/render.py --png kubernetes   # also write PNG previews to $TMPDIR

A spec is scripts/diagrams/specs/<slug>.py. It defines either
    def build(): return <Scene or Flow>
or
    FIGURES = {"<name>": <function returning a Scene or Flow>, ...}
"""
from __future__ import annotations

import importlib.util
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
REPO = HERE.parents[1]
OUT = REPO / "public" / "diagrams"
SPECS = HERE / "specs"
sys.path.insert(0, str(HERE.parent))
from chrome_path import find_chrome  # noqa: E402
CHROME = find_chrome()


def load(slug: str) -> dict:
    path = SPECS / f"{slug}.py"
    spec = importlib.util.spec_from_file_location(f"spec_{slug}", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if hasattr(mod, "FIGURES"):
        return {name: fn for name, fn in mod.FIGURES.items()}
    return {"": mod.build}


def render(slug: str, png: bool = False) -> list[Path]:
    OUT.mkdir(parents=True, exist_ok=True)
    written = []
    for name, fn in load(slug).items():
        fig = fn()
        for w in (fig.check() if hasattr(fig, 'check') else []):
            print(f"WARNING {slug}{'-' + name if name else ''}: {w}")
        stem = f"{slug}-{name}" if name else slug
        for theme in ("light", "dark"):
            path = OUT / f"{stem}-{theme}.svg"
            path.write_text(fig.render(theme), encoding="utf-8")
            written.append(path)
            if png and Path(CHROME).exists():
                prev = Path(os.environ.get("TMPDIR", tempfile.gettempdir())) / f"{stem}-{theme}.png"
                subprocess.run([CHROME, "--headless=new", "--hide-scrollbars", f"--window-size={fig.width},{fig.height}",
                                f"--screenshot={prev}", path.as_uri()], capture_output=True)
                print(f"preview {prev}")
        print(f"{stem}: {fig.width}x{fig.height}, alt: {fig.alt[:70]}")
    return written


def main() -> int:
    args = sys.argv[1:]
    png = "--png" in args
    args = [a for a in args if a != "--png"]
    slugs = sorted(p.stem for p in SPECS.glob("*.py")) if args == ["--all"] else args
    if not slugs:
        print(__doc__)
        return 2
    for s in slugs:
        render(s, png)
    return 0


if __name__ == "__main__":
    sys.exit(main())

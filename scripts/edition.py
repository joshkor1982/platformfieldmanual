"""The library's edition: the version in package.json and the date it was built.

The site, the PDFs and the EPUBs all read the edition from here, so a reader
holding a downloaded copy can compare it with the edition on the site.
Versions follow semantic versioning: MAJOR for changes that break links or
remove manuals, MINOR for new manuals or sections, PATCH for corrections.
"""
from __future__ import annotations

import json
import subprocess
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def version() -> str:
    return json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]


def built_on() -> str:
    """The date of the commit being built, or today outside a git checkout."""
    try:
        out = subprocess.run(["git", "log", "-1", "--format=%cs"], cwd=ROOT, capture_output=True, text=True, check=True)
        return out.stdout.strip() or date.today().isoformat()
    except (OSError, subprocess.CalledProcessError):
        return date.today().isoformat()


def label() -> str:
    """The line printed under a book's title, for example
    'Edition 1.0.0, 2026-12-13. License: CC BY 4.0'."""
    return f"Edition {version()}, {built_on()}. License: CC BY 4.0"

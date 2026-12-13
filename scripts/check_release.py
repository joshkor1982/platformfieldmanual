#!/usr/bin/env python3
"""Check that the edition in package.json is ready to release.

    python3 scripts/check_release.py                 # package.json version has a CHANGELOG.md entry
    python3 scripts/check_release.py --tag v1.2.0    # and the git tag matches it
    python3 scripts/check_release.py --notes         # print that edition's notes, for the release

Standard library only.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import edition  # noqa: E402

HEADING = re.compile(r"^## \[(\d+\.\d+\.\d+)\] - (\d{4}-\d{2}-\d{2})\s*$", re.MULTILINE)


def notes(version: str) -> str | None:
    text = (edition.ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    heads = list(HEADING.finditer(text))
    for i, m in enumerate(heads):
        if m.group(1) == version:
            end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
            return text[m.end():end].strip()
    return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--tag", help="the git tag being released, such as v1.2.0")
    ap.add_argument("--notes", action="store_true", help="print the edition's changelog notes")
    args = ap.parse_args()
    version = edition.version()
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        print(f"package.json version {version!r} is not MAJOR.MINOR.PATCH")
        return 1
    body = notes(version)
    if body is None:
        print(f"CHANGELOG.md has no '## [{version}] - YYYY-MM-DD' entry for package.json version {version}")
        return 1
    if args.tag and args.tag != f"v{version}":
        print(f"tag {args.tag} does not match package.json version {version}")
        return 1
    if args.notes:
        print(body)
    else:
        print(f"edition {version} is documented in CHANGELOG.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())

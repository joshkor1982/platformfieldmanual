#!/usr/bin/env python3
"""Print every one-pager to PDF with headless Chrome and report any that do
not fit on one Letter page. The local site must be running.

    python3 scripts/print_onepagers.py                       # every one-pager
    python3 scripts/print_onepagers.py istio helm            # named ones
    BASE=http://127.0.0.1:4350 python3 scripts/print_onepagers.py
    python3 scripts/print_onepagers.py --save                # also keep the PDFs

With --save, each one-page PDF is written to onepagers-pdf/,
and the release workflow attaches each one to the edition.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHEETS = ROOT / "src" / "data" / "onepagers"
BASE = os.environ.get("BASE", "http://127.0.0.1:4321")
OUT = ROOT / "onepagers-pdf"
SAVE = "--save" in sys.argv
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")


def pages(slug: str) -> int:
    with tempfile.TemporaryDirectory() as folder:
        pdf = Path(folder) / "sheet.pdf"
        subprocess.run(
            [CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--user-data-dir={folder}/profile",
             f"--print-to-pdf={pdf}", f"{BASE}/onepagers/{slug}/"],
            check=False, capture_output=True, timeout=120,
        )
        if not pdf.exists():
            return 0
        count = len(re.findall(rb"/Type\s*/Page[^s]", pdf.read_bytes()))
        if SAVE and count == 1:
            (OUT / f"{slug}.pdf").write_bytes(pdf.read_bytes())
        return count


def main() -> int:
    names = [a for a in sys.argv[1:] if a != "--save"]
    slugs = names or sorted(p.stem for p in SHEETS.glob("*.json"))
    if SAVE:
        OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        counts = dict(zip(slugs, pool.map(pages, slugs)))
    bad = {slug: count for slug, count in counts.items() if count != 1}
    for slug, count in bad.items():
        print(f"{slug}: {count} pages" if count else f"{slug}: did not print")
    print(f"{len(slugs) - len(bad)} of {len(slugs)} one-pagers print on one page")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

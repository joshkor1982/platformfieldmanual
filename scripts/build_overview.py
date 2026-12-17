#!/usr/bin/env python3
"""Regenerate src/content/docs/docs/index.md (the Docs overview page).

Reads src/lib/categories.mjs for category order and membership, and each
manual's own frontmatter (title, description) for the row content. A PDF
or EPUB column link is included only when that file actually exists under
public/field-manuals/, so a manual that has not been built into a PDF or
EPUB yet simply shows fewer columns worth of links rather than a dead one.

Run from the site root:
    python3 scripts/build_overview.py
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = REPO_ROOT / "src" / "content" / "docs" / "docs"
CATEGORIES_PATH = REPO_ROOT / "src" / "lib" / "categories.mjs"
PDF_DIR = REPO_ROOT / "public" / "field-manuals"
EPUB_DIR = PDF_DIR / "epub"
OUT_PATH = DOCS_DIR / "index.md"

SHIP_TERMS = ["Hull", "One Ship", "starship", "voyage", "aboard", "vessel"]


def parse_categories(text: str) -> list[tuple[str, str, list[str]]]:
    pattern = re.compile(
        r"key:\s*'([^']+)',\s*\n"
        r"\s*title:\s*'([^']+)',\s*\n"
        r"\s*blurb:\s*'[^']*',\s*\n"
        r"\s*slugs:\s*\[([^\]]+)\]"
    )
    cats = []
    for key, title, slugs_blob in pattern.findall(text):
        slugs = re.findall(r"'([^']+)'", slugs_blob)
        cats.append((key, title, slugs))
    return cats


def load_frontmatter(md_text: str) -> dict:
    if not md_text.startswith("---\n"):
        raise ValueError("expected YAML frontmatter at the top of the file")
    end = md_text.index("\n---", 4)
    fm_text = md_text[4:end]
    meta: dict = {}
    for line in fm_text.splitlines():
        m = re.match(r'^title:\s*"(.*)"\s*$', line)
        if m:
            meta["title"] = m.group(1)
            continue
        m = re.match(r'^description:\s*"(.*)"\s*$', line)
        if m:
            meta["description"] = m.group(1)
            continue
        m = re.match(r'^\s*label:\s*"(.*)"\s*$', line)
        if m:
            meta["label"] = m.group(1)
    return meta


def table_cell_escape(text: str) -> str:
    return text.replace("|", "\\|")


def main() -> int:
    if not CATEGORIES_PATH.exists():
        sys.exit(f"missing {CATEGORIES_PATH}")
    categories = parse_categories(CATEGORIES_PATH.read_text(encoding="utf-8"))
    if not categories:
        sys.exit("parsed zero categories out of categories.mjs; check the regex against the file")

    total = sum(len(slugs) for _, _, slugs in categories)

    manuals: dict[str, dict] = {}
    for _, _, slugs in categories:
        for slug in slugs:
            md_path = DOCS_DIR / f"{slug}.md"
            if not md_path.exists():
                sys.exit(f"missing manual source: {md_path}")
            meta = load_frontmatter(md_path.read_text(encoding="utf-8"))
            title = meta.get("title") or slug
            # Manual titles end in " Field Manual"; the overview table wants
            # the short tool name, which is what the sidebar label carries.
            short = meta.get("label") or title
            description = (meta.get("description") or "").strip()
            if description.endswith("."):
                description = description[:-1]
            manuals[slug] = {"title": title, "short": short, "description": description}

    sections = []
    for _, cat_title, slugs in categories:
        rows = ["| Manual | Covers | Online | PDF | EPUB |", "| --- | --- | --- | --- | --- |"]
        for slug in slugs:
            m = manuals[slug]
            online = f"[Read](/docs/{slug}/)"
            pdf_path = PDF_DIR / f"{slug}.pdf"
            pdf = f"[Download](/field-manuals/{slug}.pdf)" if pdf_path.exists() else ""
            epub_path = EPUB_DIR / f"{slug}.epub"
            epub = f"[Download](/field-manuals/epub/{slug}.epub)" if epub_path.exists() else ""
            cells = [table_cell_escape(m["short"]), table_cell_escape(m["description"]), online, pdf, epub]
            rows.append("| " + " | ".join(cells) + " |")
        sections.append(f"## {cat_title}\n\n" + "\n".join(rows))

    fm = (
        "---\n"
        'title: "Docs"\n'
        f'description: "The online edition of all {total} field manuals, one page per tool."\n'
        "sidebar:\n"
        '  label: "Overview"\n'
        "  order: 0\n"
        "---"
    )

    lead = (
        f"This is the online edition of all {total} field manuals. Each page here covers one tool: "
        "commands first, with the failure modes called out. Read online when you have a connection; "
        "carry the PDF or EPUB when you will not.\n\n"
        "Want everything in one place? [The Complete Field Manual](/docs/complete/) lists all "
        f"{total} manuals in reading order, with a [PDF](/field-manuals/complete-field-manual.pdf) and an "
        "[EPUB](/field-manuals/epub/complete.epub) edition of the same set."
    )

    doc = fm + "\n\n" + lead + "\n\n" + "\n\n".join(sections) + "\n"

    for term in SHIP_TERMS:
        if re.search(re.escape(term), doc, re.IGNORECASE):
            sys.exit(f"ship-era term '{term}' found in generated index.md; aborting write")

    OUT_PATH.write_text(doc, encoding="utf-8")
    print(f"wrote {OUT_PATH.relative_to(REPO_ROOT)}: {total} manuals across {len(categories)} categories")
    return 0


if __name__ == "__main__":
    sys.exit(main())

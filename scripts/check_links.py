#!/usr/bin/env python3
"""Check internal links and in-page anchors across the field manuals.

Every link to /docs/<slug>/ must name a manual that exists, and every #anchor must
match a heading on the target page. Exit status 1 when any link is broken.
"""
import re
import sys
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "src" / "content" / "docs" / "docs"


def slugify(heading: str) -> str:
    h = re.sub(r"`([^`]*)`", r"\1", heading).strip().lower()
    h = re.sub(r"[^\w\- ]", "", h)
    return h.replace(" ", "-")


def anchors(text: str) -> set[str]:
    body = re.sub(r"```.*?```", "", text, flags=re.S)
    seen: dict[str, int] = {}
    out = set()
    for h in re.findall(r"^#{1,6} (.+)$", body, re.M):
        s = slugify(h)
        n = seen.get(s, 0)
        out.add(s if n == 0 else f"{s}-{n}")
        seen[s] = n + 1
    return out


pages = {p.stem: p.read_text() for p in DOCS.glob("*.md")}
index = {k: anchors(v) for k, v in pages.items()}
# /docs/complete/ is src/pages/docs/complete.astro: one anchor per manual, from its title.
index["complete"] = {slugify(m.group(1)) for v in pages.values() if (m := re.search(r'^title: "(.*)"$', v, re.M))}
bad = []
for stem, text in pages.items():
    body = re.sub(r"```.*?```", "", text, flags=re.S)
    for target in re.findall(r"\]\(((?:/docs/[^)\s]*)|(?:#[^)\s]+))\)", body):
        if target.startswith("#"):
            slug, anchor = stem, target[1:]
        else:
            m = re.match(r"/docs/([^/#]+)/?(?:#(.+))?$", target)
            if not m:
                bad.append((stem, target, "unparsed"))
                continue
            slug, anchor = m.group(1), m.group(2)
        if slug not in index:
            bad.append((stem, target, "no such manual"))
        elif anchor and anchor not in index[slug]:
            bad.append((stem, target, "no such heading"))
for b in bad:
    print(f"{b[0]}: {b[1]} ({b[2]})")
print(f"{len(bad)} broken" if bad else "all internal links resolve")
sys.exit(1 if bad else 0)

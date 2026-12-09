#!/usr/bin/env python3
"""Generate the dark site edition of every cover into covers-dark/ folders."""
import json, re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from dark_cover import render

SITE = Path(__file__).resolve().parent.parent
fm_out = SITE / "public/field-manuals/covers-dark"; fm_out.mkdir(exist_ok=True)
bk_out = SITE / "public/books/covers-dark"; bk_out.mkdir(exist_ok=True)

def fm(path):
    t = path.read_text()
    m = re.search(r'^title:\s*"(.*?)"', t, re.M); title = m.group(1)
    m = re.search(r'^description:\s*"(.*?)"', t, re.M); dek = m.group(1) if m else ""
    short = re.sub(r"\s*Field Manual$", "", title)
    return short, dek

docs = sorted((SITE / "src/content/docs/docs").glob("*.md"))
n = 0
for p in docs:
    slug = p.stem
    if slug in ("overview",): continue
    short, dek = fm(p)
    out = fm_out / (("complete-field-manual" if slug == "complete" else slug) + ".png")
    sub = "The Complete Edition" if slug == "complete" else "Field Manual"
    render(out, short, sub, dek, "PLATFORMFIELDMANUAL.COM", "FIELD EDITION")
    n += 1
print("manual covers:", n)

books = json.load(open(SITE / "src/data/books.json"))
for b in books:
    sub = b["title"].split(": ", 1)[1] if ": " in b["title"] else ""
    render(bk_out / f"{b['slug']}.png", b["short"], sub, b["dek"], "PLATFORMFIELDMANUAL.COM", "FIRST EDITION")
print("book covers:", len(books))

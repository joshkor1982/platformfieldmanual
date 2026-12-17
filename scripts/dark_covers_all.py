#!/usr/bin/env python3
"""Generate every PFM cover, dark and light, into covers-dark/ and covers-light/."""
import re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from dark_cover import render

SITE = Path(__file__).resolve().parent.parent
DOCS = SITE / "src/content/docs/docs"

def field(text, key):
    m = re.search(rf'^{key}:\s*"(.*)"\s*$', text, re.M) or re.search(rf"^{key}:\s*(.*?)\s*$", text, re.M)
    return m.group(1) if m else ""

def render_all(themes=("dark", "light")):
    jobs = []
    for theme in themes:
        out_dir = SITE / "public/field-manuals" / f"covers-{theme}"
        out_dir.mkdir(parents=True, exist_ok=True)
        for p in [*sorted(DOCS.glob("*.md")), SITE / "src/editions/complete.md"]:
            slug = p.stem
            if slug in ("overview", "index"):
                continue
            t = p.read_text(encoding="utf-8")
            short = re.sub(r"\s*Field Manual$", "", field(t, "title")) or slug
            dek = field(t, "description")
            name = "complete-field-manual" if slug == "complete" else slug
            sub = "The Complete Edition" if slug == "complete" else "Field Manual"
            jobs.append((out_dir / f"{name}.png", short, sub, dek, "PLATFORMFIELDMANUAL.COM", "FIELD EDITION", theme))
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda job: render(*job), jobs))
    print("covers rendered:", len(jobs))

if __name__ == "__main__":
    render_all()

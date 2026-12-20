#!/usr/bin/env python3
"""Pack the library into cli/internal/library/data/library.json.gz for the pfm CLI.

The CLI embeds this file, so one binary carries every manual and works offline.
It is a build product: git ignores it, and `make -C cli build` regenerates it
from the same Markdown and Command Bible data the site is built from.

Run from anywhere:
    python3 scripts/build_cli_data.py
"""

from __future__ import annotations

import gzip
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_command_bible as bible  # noqa: E402

ROOT = bible.ROOT
OUT = ROOT / "cli" / "internal" / "library" / "data" / "library.json.gz"
# The CLI's command view is the Command Bible, so it skips the page and its volumes.
SKIP = {"command_bible"} | {bible.volume_slug(n) for n in range(1, len(bible.VOLUMES) + 1)}
FIGURE = re.compile(r"<figure class=\"pfm-fig\">.*?</figure>\n?", re.S)
LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")


def shelves():
    src = bible.CATEGORIES.read_text()
    pat = re.compile(
        r"key: '(\w+)',\s*title: '([^']+)',\s*blurb: (['\"])(.*?)\3,\s*slugs: \[([^\]]*)\]", re.S)
    out = [{"key": m[1], "title": m[2], "blurb": m[4], "slugs": re.findall(r"'(\w+)'", m[5])}
           for m in pat.finditer(src)]
    if len(out) != src.count("slugs: ["):
        sys.exit("build_cli_data: could not read every shelf in categories.mjs")
    return out


def front(text, key):
    m = re.search(rf"^\s*{key}: (.+)$", text.split("\n---\n", 1)[0], re.M)
    if not m:
        return ""
    v = m[1].strip()
    return json.loads(v) if v.startswith('"') else v


def figure(m):
    """A terminal cannot show the drawing, so keep its description."""
    alt = re.search(r'class="fig-l".*?\salt="([^"]*)"', m[0], re.S)
    return f":::figure\n{alt[1]}\n:::\n" if alt else ""


def body(text):
    text = text.split("\n---\n", 1)[1]
    text = re.sub(r"\A\s*Download the \[.*?\n\n", "", text, flags=re.S)
    return FIGURE.sub(figure, text).strip() + "\n"


def plain(s):
    s = LINK.sub(r"\1", s)
    s = re.sub(r"\*\*(.+?)\*\*", r"\1", s).replace("`", "").replace("\\", "")
    return re.sub(r"\s+", " ", s).strip()


def label_from(paragraph, heading):
    """The sentence that introduces a command block, which is the last one."""
    text = plain(paragraph)
    if not text or text.startswith(("|", ":::")):
        return heading
    last = re.split(r"(?<=[.!?:])\s+(?=[A-Z`])", text)[-1].rstrip(":. ")
    last = re.sub(r"^(?:- |\d+\. )", "", last)
    return last if 0 < len(last) <= 160 else heading


def commands(md):
    """Each `$ ` command in the manual, with its section and what introduces it.

    A caution callout travels with the next command in its section, so a search
    result never shows a destructive command without its warning.
    """
    out, section, para, cur, fence = [], "", [], None, None
    callout, warn = None, ""
    for raw in md.splitlines():
        line = raw.strip() if fence is None else raw
        if raw.strip().startswith("```"):
            if fence is None:
                fence = raw.strip()[3:].split()[0] if raw.strip()[3:].strip() else "text"
            else:
                fence, cur = None, None
            continue
        if fence is not None:
            if fence != "console":
                continue
            text = line.strip() if cur is None else line.rstrip()
            if text.lstrip().startswith("$ "):
                cur = {"label": label_from(" ".join(para), section), "cmd": text.lstrip()[2:], "section": section}
                if warn:
                    cur["warn"], warn = warn, ""
                out.append(cur)
            elif cur is not None and (cur["cmd"].endswith("\\") or cur.get("heredoc")):
                cur["cmd"] += "\n" + text
                if cur.get("heredoc") == text.strip():
                    cur, _ = None, cur.pop("heredoc")
                    continue
            else:
                cur = None
            if cur is not None and not cur.get("heredoc"):
                h = re.search(r"<<-?\s*['\"]?(\w+)['\"]?", cur["cmd"])
                if h:
                    cur["heredoc"] = h[1]
            continue
        if line.startswith(":::"):
            if callout is not None:
                warn, callout = plain(" ".join(callout)) or warn, None
            elif line.startswith((":::caution", ":::danger")):
                callout = []
            continue
        if callout is not None:
            callout.append(line)
            continue
        h = re.match(r"(#{2,4}) (.+)", line)
        if h:
            section, para, warn = h[2].replace("`", "").strip(), [], ""
        elif not line:
            para = para if para and para[-1] == "" else para + [""]
        else:
            para = [line] if para and para[-1] == "" else para + [line]
    for c in out:
        c.pop("heredoc", None)
    warn_about_scripts(out)
    return out


# Match the script launchers in the manuals and tool recipes, including
# environment assignments before sh, absolute shell paths and PowerShell.
DOWNLOADED_SCRIPT = re.compile(
    r"\|\s*(?:(?:sudo|env|-\S+|\w+=\S+)\s+)*(?:/(?:usr/)?bin/)?(?:(?:ba|z)?sh|iex|invoke-expression)\b"
    r"|\b(?:ba|z)?sh\s+(?:-c\s+\"?\$|<)\(?\((?:curl|wget)\b", re.I
)


def warn_about_scripts(entries):
    for entry in entries:
        if not entry.get("warn") and DOWNLOADED_SCRIPT.search(entry["cmd"]):
            entry["warn"] = "This runs a downloaded script. Check its source and contents before running it."


def tools():
    """The Cool Resources a terminal can use: each becomes a short page, read like a manual."""
    out, names = [], set()
    for pick in json.loads((ROOT / "src/data/resources.json").read_text()):
        if pick["name"] in names or not any(s["cmd"].strip() for s in pick["install"] + pick["quickstart"]):
            continue
        names.add(pick["name"])
        md, every = f"## Purpose and Scope\n\n{pick['what']}\n\n{pick['why']}\n", []
        for section, steps in (("Install", pick["install"]), ("First Commands", pick["quickstart"])):
            if steps:
                md += f"\n## {section}\n"
            for step in steps:
                label, cmd = step["label"].strip().rstrip(":."), step["cmd"].strip()
                if not cmd:
                    keys = f": press `{step['keys']}`" if step.get("keys") else ""
                    md += f"\n{label}{keys}.\n"
                elif "\n" in cmd:  # a piece of a settings file
                    md += f"\n{label}:\n\n```text\n{cmd}\n```\n"
                else:
                    md += f"\n{label}:\n\n```console\n$ {cmd}\n```\n"
                    every.append({"label": label, "cmd": cmd, "section": section})
                    if section == "Install" and re.match(r"(?:helm|kubectl (?:apply|create))\b", cmd):
                        every[-1]["warn"] = "This installs into the cluster that kubectl points at now."
        md += f"\n## Details\n\n- Website: {pick['url']}\n"
        if pick["docs"] and pick["docs"] != pick["url"]:
            md += f"- Docs: {pick['docs']}\n"
        md += f"- License: {pick['license']}\n- Cost: {pick['cost']}\n"
        warn_about_scripts(every)
        out.append({"slug": re.sub(r"[^a-z0-9]+", "-", pick["name"].lower()).strip("-"), "title": pick["name"], "label": pick["name"],
                    "shelf": pick["area"], "about": pick["what"], "body": md, "more": every})
    return out


def main():
    data = json.loads(bible.DATA.read_text())
    lib = {"shelves": [], "manuals": []}
    for shelf in shelves():
        slugs = [s for s in shelf["slugs"] if s not in SKIP]
        if not slugs:  # a shelf of pages pfm leaves out: it has the commands themselves
            continue
        lib["shelves"].append({"key": shelf["key"], "title": shelf["title"], "blurb": shelf["blurb"]})
        for slug in slugs:
            text = (bible.DOCS / f"{slug}.md").read_text()
            md = body(text)
            every = commands(md)
            curated = []
            for topic in data.get(slug, []):
                for c in topic["commands"]:
                    src = next((e for e in every if bible.found_in(c["cmd"], e["cmd"].splitlines())), None)
                    if src and src.get("warn") and not c.get("warn"):
                        c = {**c, "warn": src["warn"]}  # the manual's caution holds here too
                    curated.append({**c, "topic": topic["topic"], "section": src["section"] if src else "", "from": src["cmd"] if src else ""})
            warn_about_scripts(curated)
            lib["manuals"].append({
                "slug": slug, "shelf": shelf["key"], "title": front(text, "title"),
                "label": front(text, "label") or slug, "about": front(text, "description"),
                "body": md, "commands": curated, "more": every,
            })
    lib["tools"] = tools()
    sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True)
    lib["edition"] = json.loads((ROOT / "package.json").read_text())["version"]
    lib["commit"] = sha.stdout.strip()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(lib, ensure_ascii=False, separators=(",", ":")).encode()
    OUT.write_bytes(gzip.compress(raw, 9, mtime=0))
    print(f"wrote {OUT.relative_to(ROOT)}: {len(lib['manuals'])} manuals, "
          f"{sum(len(m['commands']) for m in lib['manuals']):,} everyday commands, "
          f"{sum(len(m['more']) for m in lib['manuals']):,} in the manuals, {len(lib['tools'])} tools, {OUT.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Check every one-pager in src/data/onepagers/ against the rules.

    python3 scripts/check_onepagers.py               # every one-pager
    python3 scripts/check_onepagers.py istio helm    # named ones

A one-pager must fit one printed page, so every field has a word budget:

    title        the subject's name
    one_line     one sentence, 12 to 32 words: what the thing is
    problem      30 to 70 words: the problem it solves and why that matters
    how_it_works 60 to 110 words: the mechanism, start to finish
    key_terms    5 or 6 of {term, meaning}; term up to 4 words, meaning 6 to 24
    essentials   4 to 6 of {text, code?}; text 5 to 20 words, code up to 72 characters
    pitfalls     3 or 4 of {text}; 10 to 30 words each
    use_when     8 to 32 words
    skip_when    8 to 32 words
    remember     one sentence, 8 to 26 words

and the whole sheet holds at most 540 words. It must also name a manual or book
that exists, use no filler word, and use no em or en dash.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHEETS = ROOT / "src" / "data" / "onepagers"
MANUALS = ROOT / "src" / "content" / "docs" / "docs"
FILLER = re.compile(r"\b(actually|genuinely|entirely|simply|really|basically|quite|very|completely|explicitly|ultimately|properly|truly|essentially|seamlessly|robust|leverage|crucial)\b", re.I)
QUESTION_OPENERS = {"What", "Why", "How", "When", "Where", "Who", "Which", "Will", "Do", "Does", "Is", "Are", "Can", "Should"}
FIELDS = ("title", "one_line", "problem", "how_it_works", "key_terms", "essentials", "pitfalls", "use_when", "skip_when", "remember")


def words(text: str) -> int:
    return len(text.split())


def sentences(text: str) -> int:
    return len(re.findall(r"[.!?](?:\s|$)", text.strip()))


def strings(value) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [s for item in value for s in strings(item)]
    if isinstance(value, dict):
        return [s for item in value.values() for s in strings(item)]
    return []


def span(problems: list[str], label: str, text: str, low: int, high: int) -> None:
    if not isinstance(text, str) or not text.strip():
        problems.append(f"{label}: missing")
    elif not low <= words(text) <= high:
        problems.append(f"{label}: {words(text)} words (want {low} to {high})")


VISUAL = ("title", "one_line", "panels", "commands", "commands_title", "core", "nuggets", "remember")


def check_visual(sheet: dict) -> list[str]:
    """The panel layout: numbered panels with a small diagram and bullets."""
    problems: list[str] = []
    for field in sheet:
        if field not in VISUAL:
            problems.append(f"unknown field {field!r}")
    for field in ("title", "one_line", "panels", "nuggets", "remember"):
        if not sheet.get(field):
            problems.append(f"no {field}")
    if problems:
        return problems
    span(problems, "one_line", sheet["one_line"], 12, 32)
    span(problems, "remember", sheet["remember"], 4, 16)
    for field in ("one_line", "remember"):
        if sentences(sheet[field]) != 1:
            problems.append(f"{field}: want exactly one sentence")
    panels = sheet["panels"]
    if not isinstance(panels, list) or len(panels) not in (6, 8):
        return problems + ["panels: want 6 or 8"]
    titles = []
    for index, panel in enumerate(panels, 1):
        label = f"panel {index}"
        if set(panel) - {"title", "diagram", "bullets"}:
            problems.append(f"{label}: unknown field")
        title = panel.get("title", "")
        titles.append(title.lower())
        if not 1 <= words(title) <= 4 or len(title) > 30 or title.endswith("?"):
            problems.append(f"{label}: title wants 1 to 4 words, 30 characters, not a question")
        if title.split(" ")[0] in QUESTION_OPENERS:
            problems.append(f"{label}: title opens with a question word; name the subject as a statement")
        diagram = panel.get("diagram") or {}
        if set(diagram) - {"kind", "nodes", "container", "note"} or diagram.get("kind") not in ("flow", "stack", "set"):
            problems.append(f"{label}: diagram wants kind flow, stack or set, nodes, and optional container and note")
            continue
        nodes = diagram.get("nodes") or []
        low, high = (2, 4) if diagram["kind"] == "flow" else (2, 6)
        if not low <= len(nodes) <= high:
            problems.append(f"{label}: {diagram['kind']} wants {low} to {high} nodes")
        for node in nodes:
            if not node or len(node) > 20:
                problems.append(f"{label}: node {node!r} is over 20 characters")
        if sum(len(n) for n in nodes) > (52 if diagram["kind"] == "flow" else 80):
            problems.append(f"{label}: nodes are too long to fit one row")
        if len(diagram.get("container", "")) > 22:
            problems.append(f"{label}: container label over 22 characters")
        if diagram.get("note"):
            if diagram["kind"] != "stack":
                problems.append(f"{label}: only a stack diagram takes a note")
            span(problems, f"{label} note", diagram["note"], 4, 16)
        bullets = panel.get("bullets") or []
        if not 2 <= len(bullets) <= 3:
            problems.append(f"{label}: want 2 or 3 bullets")
        for bullet in bullets:
            span(problems, f"{label} bullet", bullet, 4, 13)
    if len(set(titles)) != len(titles):
        problems.append("panels: duplicate title")
    commands, core = sheet.get("commands"), sheet.get("core")
    if commands and core:
        problems.append("want commands or core, not both")
    if "commands_title" in sheet and (not commands or words(sheet["commands_title"]) > 4):
        problems.append("commands_title: 1 to 4 words, only with commands")
    if commands is not None:
        if not isinstance(commands, list) or len(commands) not in (6, 8, 10):
            problems.append("commands: want 6, 8 or 10")
        else:
            for item in commands:
                if set(item) != {"code", "does"}:
                    problems.append("command: want code and does")
                    continue
                if len(item["code"]) > 46:
                    problems.append(f"command {item['code'][:30]!r}: {len(item['code'])} characters (want 46 or fewer)")
                if not 1 <= words(item["does"]) <= 5 or len(item["does"]) > 30:
                    problems.append(f"command {item['code'][:30]!r}: does wants 1 to 5 words, 30 characters")
    if core is not None:
        if set(core) - {"title", "items", "note"} or not core.get("title") or words(core["title"]) > 5:
            problems.append("core: want title (1 to 5 words), items and an optional note")
        items = core.get("items") or []
        if not 4 <= len(items) <= 10:
            problems.append("core: want 4 to 10 items")
        for index, item in enumerate(items, 1):
            span(problems, f"core item {index}", item, 3, 14)
        if core.get("note"):
            span(problems, "core note", core["note"], 4, 20)
    nuggets = sheet["nuggets"]
    if not isinstance(nuggets, list) or len(nuggets) not in (6, 8):
        problems.append("nuggets: want 6 or 8")
    else:
        for index, nugget in enumerate(nuggets, 1):
            span(problems, f"nugget {index}", nugget, 4, 11)
    if len(panels) == 8 and (commands and len(commands) > 8 or core and len(core.get("items", [])) > 8) and len(nuggets) == 8:
        problems.append("too much for one page: with 8 panels and a full strip, use 6 nuggets")
    code = {c.get("code", "") for c in commands or []}
    for text in strings(sheet):
        if "\u2014" in text or "\u2013" in text:
            problems.append(f"em or en dash in: {text[:50]!r}")
        if text not in code:
            for match in FILLER.finditer(text):
                problems.append(f"filler word {match.group(0)!r} in: {text[:50]!r}")
    return problems


def check(path: Path) -> list[str]:
    problems: list[str] = []
    slug = path.stem
    if not (MANUALS / f"{slug}.md").exists() and not (MANUALS / slug / "index.md").exists():
        problems.append("no manual or book with this name")
    try:
        sheet = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        return [f"not valid JSON: {error}"]
    if "panels" in sheet:
        return problems + check_visual(sheet)
    core = sheet.get("core")
    for field in FIELDS:
        if not sheet.get(field) and not (field == "key_terms" and core):
            problems.append(f"no {field}")
    for field in sheet:
        if field not in FIELDS and field != "core":
            problems.append(f"unknown field {field!r}")
    if problems:
        return problems
    span(problems, "one_line", sheet["one_line"], 12, 32)
    span(problems, "problem", sheet["problem"], 30, 70)
    span(problems, "how_it_works", sheet["how_it_works"], 60, 110)
    span(problems, "use_when", sheet["use_when"], 8, 32)
    span(problems, "skip_when", sheet["skip_when"], 8, 32)
    span(problems, "remember", sheet["remember"], 8, 26)
    for field in ("one_line", "remember"):
        if sentences(sheet[field]) != 1:
            problems.append(f"{field}: want exactly one sentence")
    sheet.setdefault("key_terms", [])
    if core:
        # The core block puts the manual's own list (its questions, steps or
        # rules) on the page, so the sheet never points at a list it leaves out.
        if set(core) - {"title", "items", "note"} or not core.get("title") or words(core["title"]) > 5:
            problems.append("core: want title (1 to 5 words), items and an optional note")
        if not isinstance(core.get("items"), list) or not 3 <= len(core["items"]) <= 10:
            problems.append("core: want 3 to 10 items")
            return problems
        for index, item in enumerate(core["items"], 1):
            span(problems, f"core item {index}", item, 3, 18)
        if core.get("note"):
            span(problems, "core note", core["note"], 4, 20)
    for field, low, high in (("key_terms", 5, 6), ("essentials", 4, 6), ("pitfalls", 3, 4)):
        if field == "key_terms" and core and len(sheet[field]) <= 6:
            continue
        if not isinstance(sheet[field], list) or not low <= len(sheet[field]) <= high:
            problems.append(f"{field}: want {low} to {high} items")
            return problems
    for item in sheet["key_terms"]:
        term = item.get("term", "")
        if not term or words(term) > 4:
            problems.append(f"key term {term!r}: want 1 to 4 words")
        span(problems, f"key term {term!r} meaning", item.get("meaning", ""), 6, 24)
        if set(item) - {"term", "meaning"}:
            problems.append(f"key term {term!r}: unknown field")
    terms = [item.get("term", "").lower() for item in sheet["key_terms"]]
    if len(set(terms)) != len(terms):
        problems.append("key_terms: duplicate term")
    for index, item in enumerate(sheet["essentials"], 1):
        span(problems, f"essential {index}", item.get("text", ""), 5, 20)
        if len(item.get("code", "")) > 72:
            problems.append(f"essential {index}: code is {len(item['code'])} characters (want 72 or fewer)")
        if set(item) - {"text", "code"}:
            problems.append(f"essential {index}: unknown field")
    for index, item in enumerate(sheet["pitfalls"], 1):
        span(problems, f"pitfall {index}", item.get("text", ""), 10, 30)
    prose = [s for field in FIELDS + ("core",) for s in strings(sheet.get(field, []))]
    code = {item.get("code", "") for item in sheet["essentials"]}
    total = sum(words(s) for s in prose if s not in code)
    if total > 540:
        problems.append(f"{total} words in all (want 540 or fewer)")
    for text in prose:
        if "\u2014" in text or "\u2013" in text:
            problems.append(f"em or en dash in: {text[:50]!r}")
        if text not in code:
            for match in FILLER.finditer(text):
                problems.append(f"filler word {match.group(0)!r} in: {text[:50]!r}")
    return problems


def main() -> int:
    names = sys.argv[1:]
    paths = [SHEETS / f"{n}.json" for n in names] if names else sorted(SHEETS.glob("*.json"))
    failed = 0
    for path in paths:
        if not path.exists():
            print(f"{path.stem}: no such one-pager")
            failed += 1
            continue
        problems = check(path)
        if problems:
            failed += 1
            print(f"{path.stem}:")
            for problem in problems:
                print(f"  {problem}")
    print(f"{len(paths) - failed} of {len(paths)} one-pagers pass")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

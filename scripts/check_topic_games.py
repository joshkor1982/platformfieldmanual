#!/usr/bin/env python3
"""Check the per-manual practice games in src/data/topic_games/ against the rules.

    python3 scripts/check_topic_games.py             # every file
    python3 scripts/check_topic_games.py istio helm  # named ones

A file is named after a manual and holds an object keyed by game kind. Each
kind is optional. A file may hold no kinds at all: the topic then has flash
cards only.

    order    3 to 6 of { title, steps, why }; 4 to 7 unique steps in the right order
    triage   2 to 4 of { title, stages }; 2 to 4 stages of { evidence, ask, options };
             3 or 4 options of [label, isBest, feedback], exactly one best per stage
    fault    3 to 6 of { title, context, lines, bad, why, fix }; 6 to 18 lines; bad
             is the index of the one wrong line; fix is that line corrected
    builder  5 to 10 of { prompt, base, flags, extras, why }; base is the words in
             order and starts with the command; every flag starts with a dash;
             2 to 4 extras that are not part of the command

Every string is plain text: no em or en dash and no filler word.

Level. The games are written for a junior engineer who has read the topic's
one-pager. An item is basic unless it carries "level": "advanced". Basic items
come first in each kind, and a kind holds at least 3 of them (triage 2,
builder 4). A default round plays only the basic items.

Triage give-aways. Across a file the best option may be the single longest
label in at most 4 stages in 10; no label opens with "Assume" and none says
"right away", because those words marked the wrong answers.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GAMES = ROOT / "src" / "data" / "topic_games"
MANUALS = ROOT / "src" / "content" / "docs" / "docs"
FILLER = re.compile(r"\b(actually|genuinely|entirely|simply|really|basically|quite|very|completely|explicitly|ultimately|properly|truly|essentially)\b", re.I)
KINDS = {"order": (3, 6), "triage": (2, 4), "fault": (3, 6), "builder": (5, 10)}
MIN_BASIC = {"order": 3, "triage": 2, "fault": 3, "builder": 4}


QUESTION_OPENERS = {"What", "Why", "How", "When", "Where", "Who", "Which", "Will", "Do", "Does", "Is", "Are", "Can", "Should"}

def strings(value) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [s for item in value for s in strings(item)]
    if isinstance(value, dict):
        return [s for item in value.values() for s in strings(item)]
    return []


def need(problems: list[str], where: str, item: dict, fields: tuple[str, ...]) -> bool:
    ok = True
    for field in fields:
        if field not in item or item[field] in ("", [], None):
            problems.append(f"{where}: no {field}")
            ok = False
    for field in item:
        if field not in fields and field != "level":
            problems.append(f"{where}: unknown field {field!r}")
    return ok


def check(path: Path) -> list[str]:
    problems: list[str] = []
    if not (MANUALS / f"{path.stem}.md").exists():
        problems.append("no manual with this name")
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        return [f"not valid JSON: {error}"]
    for kind in data:
        if kind not in KINDS:
            problems.append(f"unknown game kind {kind!r}")
    for kind, (low, high) in KINDS.items():
        items = data.get(kind)
        if items is None:
            continue
        if not isinstance(items, list) or not low <= len(items) <= high:
            problems.append(f"{kind}: want {low} to {high} items")
            continue
        levels = [item.get("level", "basic") if isinstance(item, dict) else "basic" for item in items]
        if any(level not in ("basic", "advanced") for level in levels):
            problems.append(f'{kind}: level must be "advanced" or left out')
        if levels.count("basic") < MIN_BASIC[kind]:
            problems.append(f"{kind}: {levels.count('basic')} basic items (want {MIN_BASIC[kind]} or more)")
        if "advanced" in levels and "basic" in levels[levels.index("advanced"):]:
            problems.append(f"{kind}: a basic item sits after an advanced one")
        for n, item in enumerate(items, 1):
            where = f"{kind} {n}"
            if not isinstance(item, dict):
                problems.append(f"{where}: not an object")
                continue
            if kind == "order" and need(problems, where, item, ("title", "steps", "why")):
                steps = item["steps"]
                if not 4 <= len(steps) <= 7 or len(set(steps)) != len(steps):
                    problems.append(f"{where}: want 4 to 7 unique steps")
            if kind == "triage" and need(problems, where, item, ("title", "stages")):
                if not 2 <= len(item["stages"]) <= 4:
                    problems.append(f"{where}: want 2 to 4 stages")
                for s, stage in enumerate(item["stages"], 1):
                    if not need(problems, f"{where} stage {s}", stage, ("evidence", "ask", "options")):
                        continue
                    options = stage["options"]
                    shaped = all(isinstance(o, list) and len(o) == 3 and isinstance(o[0], str) and isinstance(o[1], bool) and isinstance(o[2], str) and o[0] and o[2] for o in options)
                    if not 3 <= len(options) <= 4 or not shaped:
                        problems.append(f"{where} stage {s}: want 3 or 4 options of [label, true or false, feedback]")
                    elif sum(1 for o in options if o[1]) != 1:
                        problems.append(f"{where} stage {s}: want exactly one best option")
            if kind == "fault" and need(problems, where, item, ("title", "context", "lines", "bad", "why", "fix")):
                lines = item["lines"]
                if not 6 <= len(lines) <= 18:
                    problems.append(f"{where}: want 6 to 18 lines")
                if not isinstance(item["bad"], int) or not 0 <= item["bad"] < len(lines):
                    problems.append(f"{where}: bad is not an index into lines")
                elif item["fix"].strip() == lines[item["bad"]].strip():
                    problems.append(f"{where}: fix is the same as the wrong line")
                if any(len(line) > 78 for line in lines):
                    problems.append(f"{where}: a line is over 78 characters")
            if kind == "builder" and "tiles" in item:
                # One exact order, for commands whose flags must sit in a set place.
                if need(problems, where, item, ("prompt", "tiles", "extras", "why")):
                    tiles, extras = item["tiles"], item["extras"]
                    if any(k in item for k in ("base", "flags")):
                        problems.append(f"{where}: use tiles or base and flags, not both")
                    if not 2 <= len(tiles) <= 9:
                        problems.append(f"{where}: want 2 to 9 tiles in the command")
                    if not 2 <= len(extras) <= 4:
                        problems.append(f"{where}: want 2 to 4 extras")
                    if len(set(tiles + extras)) != len(tiles + extras):
                        problems.append(f"{where}: a tile appears twice")
            elif kind == "builder":
                item.setdefault("flags", [])
                if "flags" in item and item["flags"] == []:
                    fields_ok = need(problems, where, {k: v for k, v in item.items() if k != "flags"}, ("prompt", "base", "extras", "why"))
                else:
                    fields_ok = need(problems, where, item, ("prompt", "base", "flags", "extras", "why"))
                if fields_ok:
                    base, flags, extras = item["base"], item["flags"], item["extras"]
                    if any(w.startswith("-") for w in base):
                        problems.append(f"{where}: a base word starts with a dash; move it to flags")
                    if any(not f.startswith("-") for f in flags):
                        problems.append(f"{where}: a flag does not start with a dash")
                    if not 2 <= len(extras) <= 4:
                        problems.append(f"{where}: want 2 to 4 extras")
                    used = base + flags
                    if len(set(used + extras)) != len(used + extras):
                        problems.append(f"{where}: a tile appears twice")
                    if not 2 <= len(used) <= 9:
                        problems.append(f"{where}: want 2 to 9 tiles in the command")
    stages = [st for item in data.get("triage") or [] if isinstance(item, dict) for st in item.get("stages", []) if isinstance(st, dict)]
    longest = 0
    for st in stages:
        options = [o for o in st.get("options", []) if isinstance(o, list) and len(o) == 3 and isinstance(o[0], str)]
        best = [o for o in options if o[1] is True]
        if len(best) == 1 and all(len(best[0][0]) > len(o[0]) for o in options if o is not best[0]):
            longest += 1
        for o in options:
            if o[0].startswith("Assume") or "right away" in o[0].lower():
                problems.append(f"triage give-away wording in option: {o[0][:50]!r}")
    if stages and longest / len(stages) > 0.4:
        problems.append(f"triage: the best option is the longest label in {longest} of {len(stages)} stages (want 4 in 10 at most)")
    for text in strings(data):
        if "\u2014" in text or "\u2013" in text:
            problems.append(f"em or en dash in: {text[:50]!r}")
    for kind in ("order", "triage", "fault", "builder"):
        for item in data.get(kind) or []:
            if not isinstance(item, dict):
                continue
            prose = [item.get(k, "") for k in ("title", "why", "context", "prompt")]
            head = item.get("title", "")
            if head.endswith("?") or head.split(" ")[0] in QUESTION_OPENERS:
                problems.append(f"{kind} {head!r}: title opens with a question word or ends in a question mark; name the subject as a statement")
            for stage in item.get("stages", []) if kind == "triage" else []:
                prose += [stage.get("ask", "")] + [o[2] for o in stage.get("options", []) if isinstance(o, list) and len(o) == 3]
            for text in prose:
                for match in FILLER.finditer(text or ""):
                    problems.append(f"filler word {match.group(0)!r} in: {text[:50]!r}")
    return problems


def main() -> int:
    names = sys.argv[1:]
    paths = [GAMES / f"{n}.json" for n in names] if names else sorted(GAMES.glob("*.json"))
    failed = 0
    for path in paths:
        if not path.exists():
            print(f"{path.stem}: no such file")
            failed += 1
            continue
        problems = check(path)
        if problems:
            failed += 1
            print(f"{path.stem}:")
            for problem in problems:
                print(f"  {problem}")
    print(f"{len(paths) - failed} of {len(paths)} game files pass")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

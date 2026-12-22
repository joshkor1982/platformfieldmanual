#!/usr/bin/env python3
"""Check every flash card deck in src/data/flashcards/ against the rules.

    python3 scripts/check_flashcards.py            # every deck
    python3 scripts/check_flashcards.py istio helm # named decks

A deck must: name a manual that exists; hold 12 to 40 cards; give every card a
name, group, answer and note; keep names and answers unique; keep every group
at four cards or more, so wrong answers come from the same topic; keep an
answer from naming its own card; hold each answer to 5 to 18 words and each
note to two sentences of 16 to 50 words together; use no filler word and no
parenthesis in a card name; and use no em or en dash.

Level. A deck is written for a junior engineer who has read the topic's
one-pager. A card is basic unless it carries "level": "advanced". Basic cards
come first, and a deck holds at least 14 of them (18 for a programming
language or a file format, which should be fairly easy). A default round
plays only the basic cards.
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DECKS = ROOT / "src" / "data" / "flashcards"
MANUALS = ROOT / "src" / "content" / "docs" / "docs"
# Words that pad a sentence without adding a fact.
# Languages and formats: decks a beginner should find fairly easy.
EASY = {"yaml", "bash", "python", "go", "rust", "perl", "regex", "jq_yq", "git", "shell_coreutils"}
FILLER = re.compile(r"\b(actually|genuinely|entirely|simply|really|basically|quite|very|completely|explicitly|ultimately|properly|truly)\b", re.I)


def check(path: Path) -> list[str]:
    problems: list[str] = []
    slug = path.stem
    if not (MANUALS / f"{slug}.md").exists():
        problems.append("no manual with this name")
    try:
        deck = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        return [f"not valid JSON: {error}"]
    cards = deck.get("cards", [])
    if not deck.get("title"):
        problems.append("no title")
    if not 12 <= len(cards) <= 40:
        problems.append(f"{len(cards)} cards (want 12 to 40)")
    for field in ("name", "answer"):
        for value, count in Counter(c.get(field, "") for c in cards).items():
            if count > 1:
                problems.append(f"duplicate {field}: {value!r}")
    for group, count in Counter(c.get("group", "") for c in cards).items():
        if count < 4:
            problems.append(f"group {group!r} has {count} cards (want 4 or more)")
    levels = [c.get("level", "basic") for c in cards]
    want = 18 if slug in EASY else 14
    if any(level not in ("basic", "advanced") for level in levels):
        problems.append('level must be "advanced" or left out')
    if levels.count("basic") < want:
        problems.append(f"{levels.count('basic')} basic cards (want {want} or more)")
    if "advanced" in levels and "basic" in levels[levels.index("advanced"):]:
        problems.append("a basic card sits after an advanced one")
    for group, count in Counter(c.get("group", "") for c in cards if c.get("level", "basic") == "basic").items():
        if count < 4:
            problems.append(f"group {group!r} has {count} basic cards (want 4 or more, so a basic round's wrong answers are basic too)")
    for card in cards:
        name = card.get("name", "?")
        for field in ("name", "group", "answer", "note"):
            if not card.get(field):
                problems.append(f"{name}: no {field}")
        answer, note = card.get("answer", ""), card.get("note", "")
        if len(name) >= 4 and name.lower() in answer.lower():
            problems.append(f"{name}: the answer names the card")
        if not 5 <= len(answer.split()) <= 18:
            problems.append(f"{name}: answer has {len(answer.split())} words (want 5 to 18)")
        if not 16 <= len(note.split()) <= 50:
            problems.append(f"{name}: note has {len(note.split())} words (want 16 to 50)")
        filler = FILLER.findall(answer + " " + note)
        if filler:
            problems.append(f"{name}: filler word(s): {', '.join(sorted(set(w.lower() for w in filler)))}")
        if "(" in name:
            problems.append(f"{name}: parenthesis in the card name")
        if len(re.findall(r"[.!?](?:\s|$)", note)) != 2:
            problems.append(f"{name}: note is not two sentences")
        if re.search("[\u2013\u2014]", name + answer + note):
            problems.append(f"{name}: em or en dash")
    return problems


def main() -> int:
    wanted = sys.argv[1:]
    paths = [DECKS / f"{w}.json" for w in wanted] if wanted else sorted(DECKS.glob("*.json"))
    failed = 0
    for path in paths:
        problems = check(path) if path.exists() else ["no such deck file"]
        if problems:
            failed += 1
            print(f"{path.stem}: {len(problems)} problem(s)")
            for problem in problems:
                print(f"  {problem}")
    print(f"{len(paths) - failed} of {len(paths)} decks pass")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())

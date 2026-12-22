"""The content checkers must pass good content and name what is wrong with bad content.

Each test copies a real data file, breaks one rule in the copy, and expects the
checker to report that rule. Run from the repository root:

    python3 -m unittest discover -s tests/python
"""
from __future__ import annotations

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))

import check_flashcards  # noqa: E402
import check_onepagers  # noqa: E402
import check_topic_games  # noqa: E402

SLUG = "helm"


class Case(unittest.TestCase):
    folder = ""
    checker = None

    def setUp(self):
        self.good = json.loads((ROOT / "src" / "data" / self.folder / f"{SLUG}.json").read_text(encoding="utf-8"))
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def problems(self, data) -> list[str]:
        path = Path(self.tmp.name) / f"{SLUG}.json"
        path.write_text(json.dumps(data), encoding="utf-8")
        return self.checker.check(path)

    def broken(self, change, expect: str):
        data = copy.deepcopy(self.good)
        change(data)
        found = self.problems(data)
        self.assertTrue(found, "the checker passed broken content")
        self.assertTrue(any(expect in p for p in found), f"wanted {expect!r} in {found}")


class Games(Case):
    folder = "topic_games"
    checker = check_topic_games

    def test_good_file_passes(self):
        self.assertEqual(self.problems(self.good), [])

    def test_every_real_file_passes(self):
        for path in sorted((ROOT / "src" / "data" / "topic_games").glob("*.json")):
            self.assertEqual(check_topic_games.check(path), [], path.name)

    def test_em_dash(self):
        self.broken(lambda d: d["order"][0].__setitem__("why", "First \u2014 then second."), "dash")

    def test_question_title(self):
        self.broken(lambda d: d["order"][0].__setitem__("title", "How a Release Rolls Back"), "question word")

    def test_title_ending_in_question_mark(self):
        self.broken(lambda d: d["fault"][0].__setitem__("title", "A Chart That Fails?"), "question")

    def test_advanced_before_basic(self):
        def change(d):
            for item in d["fault"]:
                item.pop("level", None)
            d["fault"][0]["level"] = "advanced"
        self.broken(change, "advanced")

    def test_unknown_level(self):
        self.broken(lambda d: d["fault"][-1].__setitem__("level", "expert"), "level")

    def test_fault_index_out_of_range(self):
        self.broken(lambda d: d["fault"][0].__setitem__("bad", 999), "bad")

    def test_missing_field(self):
        self.broken(lambda d: d["fault"][0].pop("why"), "why")

    def test_triage_needs_one_best_option(self):
        def change(d):
            for option in d["triage"][0]["stages"][0]["options"]:
                option[1] = False
        self.broken(change, "best")


class Decks(Case):
    folder = "flashcards"
    checker = check_flashcards

    def test_good_file_passes(self):
        self.assertEqual(self.problems(self.good), [])

    def test_every_real_file_passes(self):
        for path in sorted((ROOT / "src" / "data" / "flashcards").glob("*.json")):
            self.assertEqual(check_flashcards.check(path), [], path.name)

    def test_duplicate_answer(self):
        self.broken(lambda d: d["cards"][1].__setitem__("answer", d["cards"][0]["answer"]), "answer")

    def test_too_few_cards(self):
        self.broken(lambda d: d.__setitem__("cards", d["cards"][:5]), "cards")

    def test_advanced_before_basic(self):
        def change(d):
            for card in d["cards"]:
                card.pop("level", None)
            d["cards"][0]["level"] = "advanced"
        self.broken(change, "advanced")

    def test_note_needs_two_sentences(self):
        self.broken(lambda d: d["cards"][0].__setitem__("note", "One sentence only."), "note")

    def test_em_dash(self):
        self.broken(lambda d: d["cards"][0].__setitem__("note", "First \u2014 part. Second part."), "dash")


class OnePagers(Case):
    folder = "onepagers"
    checker = check_onepagers

    def test_good_file_passes(self):
        self.assertEqual(self.problems(self.good), [])

    def test_every_real_file_passes(self):
        for path in sorted((ROOT / "src" / "data" / "onepagers").glob("*.json")):
            self.assertEqual(check_onepagers.check(path), [], path.name)

    def test_question_panel_title(self):
        self.broken(lambda d: d["panels"][0].__setitem__("title", "What Helm Is"), "question word")

    def test_long_panel_title(self):
        self.broken(lambda d: d["panels"][0].__setitem__("title", "A Panel Title That Runs On Far Too Long"), "title")

    def test_duplicate_panel_title(self):
        self.broken(lambda d: d["panels"][1].__setitem__("title", d["panels"][0]["title"]), "duplicate")

    def test_too_few_panels(self):
        self.broken(lambda d: d.__setitem__("panels", d["panels"][:1]), "panel")

    def test_em_dash(self):
        self.broken(lambda d: d.__setitem__("one_line", d["one_line"].rstrip(".") + " \u2014 always."), "dash")


del Case  # the base class holds no tests of its own

if __name__ == "__main__":
    unittest.main()

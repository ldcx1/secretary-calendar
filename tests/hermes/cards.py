"""The board of Hermes itself: does board.py read it, and do its tools do what the calendar needs? It runs inside an
image of Hermes, on boards of its own in a temporary folder: `run.sh check` starts it."""

import importlib
import importlib.util
import os
import pathlib
import sys
import tempfile
import time
import types
import unittest
from unittest import mock

HOME = pathlib.Path(tempfile.mkdtemp())
os.environ.update(HERMES_HOME=str(HOME), HOME=str(HOME), TZ="UTC")
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, "/opt/hermes")
(HOME / "config.yaml").write_text("toolsets: [kanban]\n")

import tools.kanban_tools  # noqa: E402,F401  the tools of the board
from hermes_cli import kanban_db as kb  # noqa: E402
from hermes_cli import kanban_db_dispatch as dispatch  # noqa: E402
from hermes_cli.kanban_db_connect import connect  # noqa: E402
from tools.registry import registry  # noqa: E402

spec = importlib.util.spec_from_file_location(
    "calendar_plugin", ROOT / "__init__.py", submodule_search_locations=[str(ROOT)]
)
plugin = importlib.util.module_from_spec(spec)
sys.modules["calendar_plugin"] = plugin
spec.loader.exec_module(plugin)
board = plugin.board
cards = importlib.import_module("calendar_plugin.core.cards")

LATER = "2036-12-25T02:00:00+02:00"
STILL_LATER = "2036-12-25T03:30:00+02:00"


def utc(seconds):
    return time.strftime("%Y-%m-%dT%H:%M", time.gmtime(seconds))


class NoBoard(unittest.TestCase):
    def test_a_look_makes_no_file(self):
        self.assertEqual(board.boards(), [])
        self.assertFalse((HOME / "kanban.db").exists())


class Cards(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        kb.create_board("shop", name="The shop")
        cls.host = plugin.Host(types.SimpleNamespace(dispatch_tool=registry.dispatch)).board
        cls.db = connect(board="shop")

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def new(self, title, wait=False):
        return self.host.card_new("default", "shop", title, "Text", wait)[0]

    def see(self, key):
        return board.card("shop", key)

    def begin(self, key):
        return kb.claim_task(self.db, key).current_run_id

    def begun(self, title):
        key = self.new(title)
        return key, self.begin(key)

    def ask(self, key, run, question):
        kb.block_task(self.db, key, reason=question, kind="needs_input", expected_run_id=run)

    def expect(self, key, **want):
        card = self.see(key)
        self.assertEqual({name: card[name] for name in want}, want)

    def expect_stopped(self, key):
        self.host.card_stop("shop", self.see(key), cards.STOPPED)
        self.expect(key, status="blocked")
        self.assertEqual(cards.state(self.see(key)), "stopped")

    def test_the_board_and_what_it_can(self):
        self.assertIn({"slug": "shop", "name": "The shop"}, board.boards())
        self.assertTrue(self.host.works())
        self.assertTrue(self.host.later())

    def test_a_card_from_its_start_to_its_result(self):
        key = self.new("Count the boxes")
        self.expect(key, status="ready", runs=[], asks=None)

        run = self.begin(key)
        self.expect(key, status="running")
        (seen,) = self.see(key)["runs"]
        self.assertEqual((seen["agent"], seen["end"], seen["state"]), ("default", None, "running"))

        kb.complete_task(self.db, key, summary="There are 12 boxes.", expected_run_id=run)
        self.expect(key, status="done", result="There are 12 boxes.")
        (seen,) = self.see(key)["runs"]
        self.assertEqual((seen["state"], seen["said"]), ("completed", "There are 12 boxes."))
        self.assertIsNotNone(seen["end"])

    def test_what_ended_long_ago_is_not_read(self):
        key, run = self.begun("Sweep the floor")
        kb.complete_task(self.db, key, summary="Clean.", expected_run_id=run)
        self.assertIn(key, [card["id"] for card in board.cards("shop", time.time() - 60)])
        self.assertNotIn(key, [card["id"] for card in board.cards("shop", time.time() + 60)])

    def test_a_question_waits_for_a_person(self):
        key, run = self.begun("Order the paper")
        self.ask(key, run, "Which size?")
        self.expect(key, asks="question", why="Which size?")
        self.assertAlmostEqual(self.see(key)["since"], time.time(), delta=60)

    def test_a_card_that_was_given_up(self):
        key, _ = self.begun("Clean the store")
        for _ in range(2):
            dispatch._record_task_failure(self.db, key, "no key", outcome="crashed", release_claim=True, end_run=True)
            if self.see(key)["status"] == "ready":
                self.begin(key)
        self.expect(key, status="blocked", asks="gave_up", why="no key")

    def test_a_review_waits_for_a_person_only_without_an_agent_for_it(self):
        key, run = self.begun("Write the letter")
        kb.request_review(self.db, key, summary="Look at the second page", expected_run_id=run)
        self.expect(key, status="review", asks=None)
        with mock.patch.object(dispatch, "review_dispatch_enabled", lambda: False):
            self.expect(key, asks="review", why="Look at the second page")

    def test_a_planned_start(self):
        key = self.new("Compare the prices", wait=True)
        self.expect(key, status="blocked")
        self.host.card_at("shop", key, LATER, False)
        self.expect(key, status="scheduled")
        self.assertEqual(utc(self.see(key)["until"]), "2036-12-25T00:00")
        self.host.card_at("shop", key, STILL_LATER, True)
        self.assertEqual(utc(self.see(key)["until"]), "2036-12-25T01:30")

    def test_after_a_time_that_the_board_cannot_read_no_agent_starts_the_card(self):
        key = self.new("Call the printer", wait=True)
        self.host.card_at("shop", key, LATER, False)
        with self.assertRaisesRegex(plugin.Wrong, "the board says"):
            self.host.card_at("shop", key, "soon", True)
        self.expect(key, status="blocked")

    def test_begin_now(self):
        key = self.new("Look for a printer", wait=True)
        self.host.card_at("shop", key, LATER, False)
        self.host.card_go("shop", key)
        self.expect(key, status="ready")

    def test_stop_a_card(self):
        ready = self.new("Stop ready")
        running, _ = self.begun("Stop running")
        scheduled = self.new("Stop scheduled")
        kb.schedule_task(self.db, scheduled, until=LATER)
        for key in (ready, running, scheduled):
            with self.subTest(self.see(key)["status"]):
                self.expect_stopped(key)

    def test_a_stop_never_sends_a_card_to_triage_where_agents_start_again(self):
        key, run = self.begun("Asks, goes on, is stopped")
        self.ask(key, run, "Which one?")
        kb.unblock_task(self.db, key)
        self.begin(key)
        self.expect_stopped(key)

    def test_a_stopped_card_behind_another_one_is_parked(self):
        first, second = self.new("First"), self.new("Waits for the first")
        kb.link_tasks(self.db, first, second)
        self.expect(second, status="todo")
        self.host.card_stop("shop", self.see(second), cards.STOPPED)
        self.expect(second, status="scheduled", until=None)

    def test_a_card_that_is_gone(self):
        key = self.new("Water the plants")
        kb.delete_task(self.db, key)
        self.assertIsNone(self.see(key))


class ABoardThatIsGone(unittest.TestCase):
    def test_nothing_makes_it_again(self):
        kb.create_board("old", name="The old shop")
        kb.remove_board("old")
        self.assertNotIn("old", [seen["slug"] for seen in board.boards()])
        self.assertIsNone(board.card("old", "any"))
        self.assertFalse((HOME / "kanban/boards/old/kanban.db").exists())


def load_tests(loader, tests, pattern):
    """ "No board" must be first: the others make one."""
    order = (NoBoard, Cards, ABoardThatIsGone)
    return unittest.TestSuite(loader.loadTestsFromTestCase(case) for case in order)


if __name__ == "__main__":
    unittest.main(verbosity=2)

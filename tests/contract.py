"""What each program around the calendar must do: docs/host.md. One set of tests for all: Hermes, the example, and no
host (tests/test_host.py, tests/hermes/contract.py). For a host of your own:

  python3 -m tests.contract my_host.MyHost

A part that your host does not have must stay away without an error. So the tests also pass when all parts are
missing."""

import importlib
import json
import sys
import time
import unittest

from core import host_calls, propose, talk
from core.clock import Wrong, timedelta
from core.host import check
from tests.base import Case

LONGEST_WORK = 60  # seconds
TODAY = {"start": "2026-12-23T15:00", "end": "2026-12-23T15:30"}
NO_ANSWER_YET = "it still works after a minute"


class Contract(Case):
    def new_host(self):
        raise unittest.SkipTest("only for a host")

    def setUp(self):
        super().setUp()
        self.host = self.new_host()
        check(self.host)

    def ask(self, name, **data):
        return host_calls.call(self.cal, self.host, name, data, "you")

    def talk(self, do, **data):
        return host_calls.talk_call(self.cal, self.host, {"do": do, **data})

    def agent(self):
        agents = self.ask("can")["agents"]
        return agents[0]["name"] if agents else "assistant"

    def give(self, key, **more):
        """Give a task to an agent, as "Do it" does."""
        return self.ask("assign", agent=self.agent(), what="do", scope={"ids": [key]}, **more)

    def wait(self, look):
        """Look until something is there."""
        for _ in range(LONGEST_WORK * 10):
            found = look()
            if found:
                return found
            time.sleep(0.1)
        self.fail(NO_ANSWER_YET)

    def needs(self, part):
        if not self.ask("can")[part]:
            self.skipTest(f"this host has no {part}")

    def test_it_says_what_it_has(self):
        can = self.ask("can")
        json.dumps(can)
        self.assertRegex(can["name"], r"\S")
        for part in ("model", "board", "later", "talk"):
            self.assertIsInstance(can[part], bool, part)
        self.assertTrue(can["board"] or not can["later"])
        if can["agents"] is not None:
            defaults = [agent["name"] for agent in can["agents"] if agent["is_default"]]
            self.assertEqual(len(defaults), 1, "exactly one agent is the default one")
            for agent in can["agents"]:
                self.assertRegex(agent["name"], r"^\S{1,64}$")
                self.assertIn(
                    agent.get("off", False), (False, not agent["is_default"]), "the default agent is never off"
                )

    def test_what_is_missing_says_so_in_words(self):
        key = self.add("Call the plumber")
        has = self.ask("can")
        if not has["model"]:
            with self.assertRaisesRegex(Wrong, "no model"):
                self.ask("assign", what="enhance", scope={"ids": [key]})
        if self.host.board is None:
            for call in (lambda: self.give(key), lambda: self.ask("cards"), lambda: self.ask("halt", id=key)):
                with self.assertRaisesRegex(Wrong, "no board"):
                    call()
        if not has["talk"]:
            with self.assertRaisesRegex(Wrong, "no agent"):
                self.talk("create", agent=self.agent(), title="A talk")
        with self.assertRaises(LookupError):
            self.ask("no such call")
        self.assertEqual(propose.open_ones(self.cal), [])

    def test_the_model_proposes_and_changes_nothing(self):
        self.needs("model")
        key = self.add("call the plumber")
        self.ask("assign", agent=self.agent(), what="enhance", scope={"ids": [key]})
        order = self.wait(lambda: [order for order in propose.open_ones(self.cal) if order["state"] != "working"])[0]
        self.assertEqual((order["state"], order["error"]), ("open", None))
        self.assertEqual([line["owner"] for line in order["lines"]], [f"item:{key}"])
        self.assertEqual(self.cal.item(key)["title"], "call the plumber")

    def test_a_card_goes_to_the_board_and_stops(self):
        self.needs("board")
        key = self.add("Compare three printers", **TODAY)
        [card] = self.give(key)["cards"]
        seen = self.ask("cards", **{"from": "2026-12-21", "to": "2026-12-28"})
        self.assertIsNone(seen["problem"])
        [work] = seen["work"]
        self.assertEqual((work["id"], work["card"]), (key, card))
        found = self.host.board.card(work["board"], card)
        self.assertEqual((found["id"], found["title"]), (card, "Compare three printers"))
        self.assertIn(card, [one["id"] for one in self.host.board.cards(work["board"], 0)])
        with self.assertRaisesRegex(Wrong, "works on it already"):
            self.give(key)
        self.ask("halt", id=key)
        self.assertNotIn(self.host.board.card(work["board"], card)["status"], ("ready", "running"))
        self.assertEqual(self.cal.item(key)["work"]["state"], "stopped")

    def test_a_start_at_a_time(self):
        self.needs("board")
        key = self.add("Copy the photos")
        self.at(time.strftime("%Y-%m-%dT%H:%M"))  # the board has its own clock
        start = (self.cal.now() + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
        if not self.ask("can")["later"]:
            with self.assertRaisesRegex(Wrong, "cannot start a card at a time"):
                self.give(key, at=start)
            self.assertIsNone(self.cal.item(key).get("work"))
            return
        [card] = self.give(key, at=start)["cards"]
        slug = self.cal.item(key)["work"]["board"]
        self.assertEqual(self.host.board.card(slug, card)["status"], "scheduled")
        self.ask("later", board=slug, card=card, at=start)
        self.assertEqual(self.host.board.card(slug, card)["status"], "scheduled")
        self.ask("later", board=slug, card=card)
        self.assertNotIn(self.host.board.card(slug, card)["status"], ("scheduled", "blocked"))

    def test_a_card_that_is_not_there(self):
        self.needs("board")
        for board in self.host.board.boards():
            self.assertIsNone(self.host.board.card(board["slug"], "no-such-card"))
        self.assertIsNone(self.host.board.card("no-such-board", "no-such-card"))

    def test_a_talk(self):
        self.needs("talk")
        agent = self.agent()
        key = self.add("Call the plumber", **TODAY)
        with self.assertRaisesRegex(Wrong, "no talk of the calendar"):
            self.talk("send", agent=agent, session="not-ours", text="Hello")
        session = self.talk("create", agent=agent, title="Call the plumber")["session"]
        talk.put(self.cal, {"about": f"item:{key}", "agent": agent, "session": session})
        self.assertFalse(self.talk("read", agent=agent, session=session)["running"])
        self.talk("send", agent=agent, session=session, text="What is today?")
        self.wait(lambda: not self.talk("read", agent=agent, session=session)["running"])
        said = self.talk("read", agent=agent, session=session)["messages"]
        self.assertEqual([message["role"] for message in said], ["user", "assistant"])
        self.assertEqual(said[0]["content"], "What is today?")
        self.talk("stop", agent=agent, session=session)
        self.talk("drop", agent=agent, session=session)
        with self.assertRaises(LookupError):
            self.talk("read", agent=agent, session=session)

    def test_an_order_beside_the_request(self):
        done = []
        self.host.background(lambda: done.append(True))
        self.wait(lambda: done)


def main():
    if len(sys.argv) != 2 or "." not in sys.argv[1]:
        raise SystemExit("python3 -m tests.contract my_host.MyHost")
    module, _, name = sys.argv[1].rpartition(".")
    host = getattr(importlib.import_module(module), name)
    try:
        check(host())
    except Wrong as mistake:
        raise SystemExit(f"{sys.argv[1]}: {mistake}") from None
    mine = type(name, (Contract,), {"new_host": lambda self: host()})
    found = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(mine))
    raise SystemExit(not found.wasSuccessful())


if __name__ == "__main__":
    main()

"""Give a task to an agent: a card on a board, with or without a time, and an order for a model in the background."""

from core import cards, numbers, propose, work
from core.clock import Wrong, to_day
from tests.base import Case
from tests.board import Board, Host

TONIGHT = "2026-12-25T02:00"
TOMORROW_MORNING = "2026-12-25T04:15"


class Orders(Case):
    def setUp(self):
        super().setUp()
        self.board = Board(self.zone)
        self.board.make("main")
        self.board.make("shop")
        self.host = Host(self.board)
        self.key = self.add("Report")

    def give(self, **more):
        order = {"what": "do", "agent": "builder", "scope": {"ids": [self.key]}, **more}
        return work.assign(self.cal, self.host, order, "you")

    def enhance(self):
        return work.assign(self.cal, self.host, {"what": "enhance", "scope": {"ids": [self.key]}}, "you")

    def only_card(self, slug):
        (card,) = self.board.all[slug].values()
        return card

    def test_a_card_and_back(self):
        self.cal.set_settings({"boards": {"builder": "shop"}}, "you")
        self.give(wish="Under 300 euro")
        card = self.only_card("shop")
        self.assertEqual((card["agent"], self.board.all["main"]), ("builder", {}))
        self.assertIn("Under 300 euro", card["body"])
        with self.assertRaises(Wrong):
            self.give()
        card.update(status="done", result="Printer B is the best.")
        states, _ = cards.sync(self.cal, self.board)
        self.assertEqual(states[0]["state"], "done")
        task = self.cal.item(self.key)
        self.assertEqual((task["work"]["result"], task["state"]), ("Printer B is the best.", "open"))

    def test_stop(self):
        self.give()
        work.halt(self.cal, self.board, self.key, "you")
        self.assertEqual(self.only_card("main")["status"], "blocked")
        self.assertEqual(self.cal.item(self.key)["work"]["state"], "stopped")

    def test_an_answer_after_the_stop_is_thrown_away(self):
        self.host.answers = [{"title": "Better", "why": "Clear"}]
        waiting = []
        self.host.background = waiting.append
        order = self.enhance()
        work.stop(self.cal, order["proposal"], "you")
        waiting[0]()
        self.assertEqual(propose.open_ones(self.cal), [])
        self.assertEqual(self.cal.store.get("proposal", order["proposal"])["state"], "closed")

    def test_three_orders_at_one_time(self):
        self.host.background = lambda function: None
        for _ in range(3):
            self.enhance()
        with self.assertRaises(Wrong):
            self.enhance()

    def test_a_restart_ends_the_old_orders(self):
        propose.store(self.cal, "plan", "agent:assistant", "A plan", [], state="working")
        work.give_up(self.cal)
        self.assertEqual(propose.open_ones(self.cal)[0]["state"], "failed")


class CardOfATask(Case):
    """One board, "shop", and a task that is a card on it."""

    def setUp(self):
        super().setUp()
        self.at("2026-12-24T10:20")
        self.board = Board(self.zone)
        self.board.make("shop")
        self.host = Host(self.board)

    def give(self, title="Report", **more):
        """Give a new task to an agent. It gives (the id of the task, the link to the card)."""
        key = self.add(title)
        work.assign(self.cal, self.host, {"what": "do", "agent": "writer", "scope": {"ids": [key]}, **more}, "you")
        return key, self.link(key)

    def link(self, key):
        return self.cal.item(key)["work"]

    def status(self, link):
        return self.board.card("shop", link["card"])["status"]

    def view(self):
        return cards.view(self.cal, self.board, to_day("2026-12-21"), to_day("2026-12-28"))

    def planned_starts(self):
        return [start["start"] for start in self.view()["starts"]]


class WithATime(CardOfATask):
    def later(self, link, **more):
        work.later(self.cal, self.board, {"board": "shop", "card": link["card"], **more})

    def test_give_it_for_tonight(self):
        _, link = self.give(at="2026-12-25T02:07")
        self.assertEqual((link["state"], link["until"]), ("scheduled", "2026-12-25T02:07"))
        self.assertEqual(self.planned_starts(), ["2026-12-25T02:07"])

    def test_the_time_must_come(self):
        for at in ("2026-12-24T10:20", "2026-12-24T09:00", "2030-01-01T00:00", "tonight"):
            with self.assertRaises(Wrong):
                self.give(at=at)
        self.assertEqual(self.board.all["shop"], {}, "no card before the time is good")

    def test_the_board_takes_no_time(self):
        def refuse(*args, **more):
            raise Wrong("the board says: no")

        self.board.card_at = refuse
        key = self.add("Report")
        order = {"what": "do", "agent": "writer", "at": TONIGHT, "scope": {"ids": [key]}}
        with self.assertRaises(Wrong) as wrong:
            work.assign(self.cal, self.host, order, "you")
        self.assertIn("has no start", str(wrong.exception))
        states = [card["status"] for card in self.board.all["shop"].values()]
        self.assertEqual(states, ["blocked"], "no agent starts it now")
        self.assertEqual(self.link(key)["state"], "blocked")

    def test_another_start_and_now(self):
        key, link = self.give(at=TONIGHT)
        self.later(link, at=TOMORROW_MORNING)
        cards.sync(self.cal, self.board)
        self.assertEqual(self.link(key)["until"], TOMORROW_MORNING)
        self.assertEqual(self.planned_starts(), [TOMORROW_MORNING])
        self.later(link)
        self.assertEqual(self.status(link), "ready")
        with self.assertRaises(Wrong):
            self.later(link, at=TOMORROW_MORNING)


class Linked(CardOfATask):
    def minutes(self, kind):
        """{title: minutes} of your planned or real time."""
        return {thing["title"]: minutes for *_, minutes, thing in numbers.Facts(self.cal).spans()[kind]}

    def test_a_tick_and_a_delete_do_not_touch_the_card(self):
        key, link = self.give()
        self.cal.set_state(key, "done", "you")
        self.cal.remove(key, "you")
        self.assertEqual(self.status(link), "ready")

    def test_the_time_of_an_agent_is_not_your_time(self):
        key, _ = self.give()
        self.cal.change(key, {"start": "2026-12-24T11:00", "minutes": 60}, "you")
        self.add("Mine", "2026-12-24T11:30", 60)
        self.assertEqual(self.minutes("planned"), {"Mine": 60})
        self.assertEqual(numbers.page(self.cal)["day"]["next"]["title"], "Mine")
        self.at("2026-12-24T14:00")
        self.cal.set_state(key, "done", "you")
        self.assertEqual(self.minutes("real"), {})
        self.cal.focus_add({"owner": f"item:{key}", "start": "2026-12-24T13:00", "end": "2026-12-24T13:20"}, "you")
        self.assertEqual(self.minutes("real"), {"Report": 20}, "you looked at the result, and measured it")
        work.halt(self.cal, self.board, key, "you")
        self.assertEqual(self.minutes("planned"), {"Report": 30, "Mine": 60}, "it is yours again")

    def test_a_task_of_an_agent_does_not_wait_for_you(self):
        self.give()
        self.add("Mine")
        self.assertEqual([task["title"] for task in numbers.Facts(self.cal).waiting()], ["Mine"])

    def test_stop_shows_no_question(self):
        key, link = self.give()
        work.halt(self.cal, self.board, key, "you")
        cards.sync(self.cal, self.board)
        self.assertEqual((self.link(key)["state"], self.status(link)), ("stopped", "blocked"))
        self.assertEqual(self.view()["waits"], [])
        self.board.card_go("shop", link["card"])
        cards.sync(self.cal, self.board)
        self.assertEqual(self.link(key)["state"], "ready", "you go on with it on the board")

    def test_stop_what_cannot_be_stopped(self):
        key, link = self.give()
        card = self.board.card("shop", link["card"])
        card["status"] = "review"
        with self.assertRaises(Wrong):
            work.halt(self.cal, self.board, key, "you")
        card["status"] = "done"
        work.halt(self.cal, self.board, key, "you")
        self.assertEqual(self.link(key)["state"], "done")

    def test_a_card_or_a_board_that_is_gone(self):
        first, link = self.give()
        self.board.forget("shop", link["card"])
        cards.sync(self.cal, self.board)
        self.assertEqual(self.link(first)["state"], "gone")
        second, _ = self.give("Second")
        self.board.forget("shop")
        cards.sync(self.cal, self.board)
        self.assertEqual((self.link(second)["state"], self.view()["runs"]), ("gone", []))

    def test_a_board_that_does_not_answer_keeps_the_state(self):
        key, _ = self.give()
        self.board.card = lambda *args: 1 / 0
        with self.assertLogs("core.cards", "WARNING"):
            _, changed = cards.sync(self.cal, self.board)
        self.assertEqual(changed, False)
        self.assertEqual(self.link(key)["state"], "ready")

    def test_links_for_the_board(self):
        key, link = self.give()
        self.cal.change(key, {"start": "2026-12-24T14:00", "end": "2026-12-24T14:30", "all_day": False}, "you")
        self.assertEqual(
            [(row["card"], row["start"], row["title"]) for row in cards.links(self.cal)],
            [(link["card"], "2026-12-24T14:00", "Report")],
        )

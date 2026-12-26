"""The tools of an agent: it proposes, and a person decides."""

import json
import threading

from core import propose, tools
from core.clock import Wrong
from tests.base import Case


class Agents(Case):
    def tool(self, name, who="agent:helper", **args):
        return json.loads(tools.call(self.cal, name, args, who))

    def change(self, *changes, title="x", **more):
        return self.tool("calendar_change", title=title, changes=list(changes), **more)

    def move(self, item_id, start, **more):
        return {"do": "place", "owner": f"item:{item_id}", "start": start, **more}

    def open_list(self):
        """A list where agents may write."""
        row = self.cal.put_simple("list", {"name": "Shopping", "color": "teal", "agent": "write"}, "you")
        return row["id"]

    def test_a_change_waits_for_a_yes(self):
        key = self.add("Dentist", "2026-12-24T15:00", 45)
        answer = self.change(self.move(key, "2026-12-24T16:00", why="The train"), title="Move it")
        self.assertIn("proposal", answer)
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T15:00"])
        done = propose.answer(self.cal, answer["proposal"], "all", [], "you")
        self.assertEqual(done["used"], 1)
        self.assertEqual(self.blocks("2026-12-24")[0][1:3], ("2026-12-24T16:00", "2026-12-24T16:45"))
        self.assertEqual(self.cal.item(key)["updated_by"], "agent:helper")
        self.cal.store.undo(done["change"], "you")
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T15:00"])

    def test_the_same_proposal_again_is_the_first_one(self):
        """A program that lost the answer sends its proposal again."""
        lamp = self.add("Lamp", None, 30)
        paint = {"do": "add", "item": {"title": "Buy paint", "start": "2026-12-23T11:00", "minutes": 15}}
        changes = [self.move(lamp, "2026-12-24T10:00"), paint, {"do": "remove"}]
        first = self.change(*changes, title="Paint")
        self.at("2026-12-23T12:00")  # the hour of one change is over, so nobody could propose it now
        again = self.change(*changes, title="Paint")
        self.assertEqual([again[name] for name in ("proposal", "refused")], [first["proposal"], first["refused"]])
        self.assertIn("you sent the same before", again["state"])
        self.assertEqual(len(propose.open_ones(self.cal)), 1)
        for other in ({"title": "More paint"}, {"who": "agent:other"}):
            self.assertNotEqual(self.change(*changes, **{"title": "Paint", **other})["proposal"], first["proposal"])

    def test_the_same_proposal_after_one_answer_and_after_the_last_one(self):
        milk, bread = ({"do": "add", "item": {"title": title}} for title in ("Milk", "Bread"))
        first = self.change(milk, bread)["proposal"]
        yes, no = self.cal.store.get("proposal", first)["lines"]
        propose.answer(self.cal, first, [yes["id"]], [], "you")
        again = self.change(milk, bread)
        self.assertEqual((again["proposal"], [line["title"] for line in again["lines"]]), (first, ["Bread"]))
        propose.answer(self.cal, first, [], [no["id"]], "you")
        self.assertNotEqual(self.change(milk, bread)["proposal"], first)

    def test_the_same_proposal_two_times_at_one_moment(self):
        found = []
        at_once = threading.Barrier(4)

        def send():
            at_once.wait()
            found.append(self.change({"do": "add", "item": {"title": "Milk"}})["proposal"])

        programs = [threading.Thread(target=send) for _ in range(4)]
        for program in programs:
            program.start()
        for program in programs:
            program.join()
        self.assertEqual((len(found), len(set(found))), (4, 1))

    def test_the_same_plan_again_is_the_first_one(self):
        self.add("Lamp", "2026-12-24", 30)
        first = self.tool("calendar_plan", **{"from": "2026-12-24"})
        again = self.tool("calendar_plan", **{"from": "2026-12-24"})
        self.assertEqual(again, first)
        self.add("Dentist", first["lines"][0]["start"], 45)
        self.assertNotEqual(self.tool("calendar_plan", **{"from": "2026-12-24"})["proposal"], first["proposal"])

    def test_one_line_yes_one_line_no(self):
        first, second = self.add("A", None, 30), self.add("B", None, 30)
        changes = [self.move(first, "2026-12-24T10:00"), self.move(second, "2026-12-24T11:00")]
        found = self.change(*changes, title="Two")
        yes, no = self.cal.store.get("proposal", found["proposal"])["lines"]
        propose.answer(self.cal, found["proposal"], [yes["id"]], [no["id"]], "you")
        self.assertEqual([block[0] for block in self.blocks("2026-12-24")], ["A"])
        self.assertEqual(propose.open_ones(self.cal), [])

    def test_one_yes_is_used_one_time(self):
        """A double click, or two windows: all of them ask at the same moment."""
        found = self.change({"do": "add", "item": {"title": "Milk"}})
        answers = []
        at_once = threading.Barrier(4)

        def say_yes():
            at_once.wait()
            try:
                answers.append(propose.answer(self.cal, found["proposal"], "all", [], "you")["used"])
            except Wrong:
                answers.append("closed")

        windows = [threading.Thread(target=say_yes) for _ in range(4)]
        for window in windows:
            window.start()
        for window in windows:
            window.join()
        self.assertEqual(sorted(answers, key=str), [1, "closed", "closed", "closed"])
        self.assertEqual(len(self.cal.tasks()), 1)

    def test_a_line_is_lost_when_the_task_changed_since(self):
        key = self.add("A", "2026-12-24T09:00", 30)
        found = self.change(self.move(key, "2026-12-24T12:00"), title="Later")
        self.cal.change(key, {"start": "2026-12-24T08:00"}, "you")
        done = propose.answer(self.cal, found["proposal"], "all", [], "you")
        self.assertEqual((done["used"], len(done["failed"])), (0, 1))
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T08:00"])

    def test_there_is_no_delete(self):
        names = [schema["name"] for schema in tools.SCHEMAS]
        self.assertFalse([name for name in names if "delete" in name or "remove" in name])
        key = self.add("A")
        for bad in (
            {"do": "remove", "owner": f"item:{key}"},
            {"do": "edit", "owner": f"item:{key}", "set": {"deleted_at": "2026"}},
            {"do": "edit", "owner": f"item:{key}", "set": {"list_id": "x"}},
            {"do": "place", "owner": "list:inbox", "start": "2026-12-24T10:00"},
            {"do": "place", "owner": f"item:{key}", "start": "2026-12-22T10:00"},
            "text",
            None,
            {"do": "add", "item": {"title": "x", "created_by": "you"}},
            {"do": "order", "ids": [key, key]},
        ):
            self.assertIn("error", self.change(bad), str(bad))
        self.assertEqual(len(self.cal.tasks()), 1)

    def test_an_open_list_can_be_written_and_undone_by_the_same_agent(self):
        shopping = self.open_list()
        answer = self.change({"do": "add", "item": {"title": "Milk", "list": "shopping"}}, title="Milk")
        self.assertEqual(answer["done"], 1)
        self.assertEqual([task["title"] for task in self.cal.tasks({"lists": [shopping]})], ["Milk"])
        self.assertIn("error", self.tool("calendar_undo", who="agent:other"))
        self.assertIn("undone", self.tool("calendar_undo"))
        self.assertEqual(self.cal.tasks(), [])

    def test_an_open_list_does_not_open_the_others(self):
        milk = self.add("Milk", list_id=self.open_list())
        dentist = self.add("Dentist", "2026-12-24T15:00", 45)
        edits = [{"do": "edit", "owner": f"item:{key}", "set": {"title": "Z"}} for key in (milk, dentist)]
        self.assertIn("proposal", self.change(*edits))
        self.assertEqual(self.cal.item(milk)["title"], "Milk")

    def test_an_open_list_does_not_open_what_hangs_on_it(self):
        """A subtask can be in another list than its task. A tick at the task closes it too."""
        shopping = self.open_list()
        private = self.add("Gifts")
        answer = self.change({"do": "add", "item": {"title": "Call Mira", "list": "shopping", "parent_id": private}})
        self.assertIn("proposal", answer)
        self.assertEqual(self.cal.below(private), [])

        task = self.add("Groceries", list_id=shopping)
        step = self.add("In the shop", list_id=shopping, parent_id=task)
        hidden = self.add("Ask the doctor", parent_id=step)
        self.assertIn("proposal", self.change({"do": "done", "owner": f"item:{task}"}))
        self.assertEqual(self.cal.item(hidden)["state"], "open")
        self.assertIn(
            "done", self.change({"do": "add", "item": {"title": "Milk", "list": "shopping", "parent_id": task}})
        )

    def test_events_and_repeats_of_an_open_list_wait_for_a_yes(self):
        shopping = self.open_list()
        event = self.add("Market", "2026-12-24T09:00", 60, kind="event", list_id=shopping)
        weekly = self.add("Bread", "2026-12-24T12:00", 30, rrule="FREQ=WEEKLY", list_id=shopping)
        self.assertIn("proposal", self.change(self.move(event, "2026-12-24T15:00")))
        self.assertIn("proposal", self.change(self.move(weekly, "2026-12-24T15:00", key="2026-12-24")))
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T09:00", "2026-12-24T12:00"])

    def test_an_agent_does_not_sort_a_list(self):
        ids = [self.add(title) for title in "AB"]
        self.assertIn("only a person", self.change({"do": "order", "ids": ids})["error"])

    def test_the_agent_cannot_undo_a_person(self):
        self.add("Mine")
        self.assertIn("error", self.tool("calendar_undo"))
        self.assertEqual(len(self.cal.tasks()), 1)

    def test_twenty_proposals_are_enough(self):
        for number in range(20):
            title = f"n{number}"
            self.assertIn("proposal", self.change({"do": "add", "item": {"title": title}}, title=title))
        self.assertIn("error", self.change({"do": "add", "item": {"title": "x"}}, title="one more"))

    def test_show_and_plan(self):
        self.habit("Read", minutes=30)
        self.add("Meeting", "2026-12-23T10:00", 60, kind="event")
        shown = self.tool("calendar_show", **{"from": "2026-12-23"})
        self.assertEqual(shown["days"]["2026-12-23"]["free"], ["11:00-22:00"])
        self.assertEqual(shown["need_a_time"][0]["title"], "Read")
        self.assertIn("never orders", shown["about"])
        planned = self.tool("calendar_plan", **{"from": "2026-12-23"})
        self.assertEqual(planned["lines"][0]["start"], "2026-12-23T11:00")
        self.assertEqual(self.starts("2026-12-23", title="Read"), [])

    def test_wrong_input_is_an_answer(self):
        for name, args in (
            ("calendar_show", {"from": "x"}),
            ("calendar_show", {"from": "2026-01-01", "to": "2026-12-31"}),
            ("calendar_task", {"id": "zz"}),
            ("calendar_nothing", {}),
            ("calendar_change", {"title": "x", "changes": "all"}),
            ("calendar_tasks", {"list": "nope"}),
            ("calendar_tasks", {"search": "x"}),
            ("calendar_tasks", {"kind": "habit"}),
            ("calendar_plan", {"tasks": ["Call the plumber"]}),
        ):
            self.assertIn("error", self.tool(name, **args), name)

    def test_without_a_day_it_is_today(self):
        """An AI program does not always know what day it is."""
        for args in ({}, None, {"from": None}):
            shown = json.loads(tools.call(self.cal, "calendar_show", args, "agent:x"))
            self.assertEqual((shown["now"], list(shown["days"])), ("2026-12-23T10:00", ["2026-12-23"]))

    def test_a_new_task_has_all_that_the_agent_said(self):
        house = self.cal.put_simple("list", {"name": "House", "color": "teal"}, "you")["id"]
        for steps in ({"steps": ["Cake", "Candles"]}, {"checklist": ["Cake", {"text": "Candles"}]}):
            found = self.change({"do": "add", "item": {"title": "Party", "list": "house", **steps}})
            propose.answer(self.cal, found["proposal"], "all", [], "you")
            party = self.cal.item(self.cal.tasks({"lists": [house]})[-1]["id"])
            self.assertEqual([step["text"] for step in party["checklist"]], ["Cake", "Candles"])

    def test_what_a_new_task_cannot_have_is_named(self):
        for item, why in (
            ({"title": "x", "steps": [{"title": "Cake"}]}, "a step must be a text"),
            ({"title": "x", "list": "Garden"}, "no list with the name Garden. The lists: Inbox"),
            ({"title": "x", "location": "Rome"}, "item cannot have location. It can have: title, .*list, .*steps"),
        ):
            self.assertRegex(self.change({"do": "add", "item": item})["error"], why)

    def test_only_the_changes_of_the_tool_are_named(self):
        self.assertIn("do must be one of: add, place, edit, done", self.change({"do": "remove"})["error"])

    def test_a_block_gets_the_length_that_the_agent_said(self):
        key = self.add("Fix the lamp", None, 30)
        line = self.change(self.move(key, "2026-12-24T14:00", minutes=90))["lines"][0]
        self.assertEqual((line["start"], line["end"]), ("2026-12-24T14:00", "2026-12-24T15:30"))
        self.assertIn("a day and an hour are needed", self.change(self.move(key, "2026-12-24"))["error"])
        self.assertIn('owner must be "item:<id>"', self.change({"do": "done", "owner": key})["error"])

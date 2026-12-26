"""The steps and the subtasks of a task."""

from datetime import timedelta

from core import api, ics, numbers, remind, talk, tools
from core.clock import Wrong, to_day
from tests.base import Case
from tests.plans import DAY, NEXT_DAY, counted_minutes, planned


class Subtasks(Case):
    def task(self, title="Poster", start=None, minutes=None, **more):
        return self.add(title, start, minutes, **more)

    def block(self, title, day=DAY):
        blocks = self.cal.range(day, str(to_day(day) + timedelta(days=1)))["blocks"]
        return next(block for block in blocks if block["title"] == title)

    def next_steps(self, title, day=DAY):
        return [step["text"] for step in self.block(title, day)["todo"]]

    def plan(self, start=DAY, end=NEXT_DAY, **more):
        return planned(self.cal, start, end, **more)

    def test_a_block_knows_its_next_steps(self):
        key = self.task(
            start=f"{DAY}T10:00",
            minutes=120,
            checklist=[{"text": "Sketch", "done": True}, {"text": "Paper"}, {"text": "Print"}],
        )
        self.add("Call the printer", parent_id=key)
        self.add("Fetch it", "2026-12-28T10:00", parent_id=key)  # it has its own day, and stands there
        poster = self.block("Poster")
        self.assertEqual(self.next_steps("Poster"), ["Paper", "Print", "Call the printer"])
        self.assertEqual(poster["steps"], [1, 5])
        self.assertEqual([step.get("task", False) for step in poster["todo"]], [False, False, True])

    def test_undo_makes_no_circle(self):
        """Each of these steps is right alone. Together they would put two tasks below each other."""
        first, second = self.add("First"), self.add("Second")
        self.cal.change(first, {"parent_id": second}, "you")
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        the_undo = self.cal.store.changes(1)[0]["id"]
        self.cal.change(second, {"parent_id": first}, "you")
        with self.assertRaisesRegex(Wrong, "below itself"):
            self.cal.store.undo(the_undo, "you")
        self.assertIsNone(self.cal.item(first)["parent"])

    def test_a_tick_and_undo(self):
        key = self.task(start=f"{DAY}T10:00", minutes=120, checklist=[{"text": "Paper"}, {"text": "Print"}])
        step = self.block("Poster")["todo"][0]["id"]
        change = api.call(self.cal, "POST", f"/item/{key}/step", None, {"step": step, "done": True})["change"]
        self.assertEqual(self.next_steps("Poster"), ["Print"])
        answer = api.call(self.cal, "POST", "/undo", None, {"id": change})
        self.assertEqual(answer["undone"], "Done: Paper")
        self.assertEqual(len(self.block("Poster")["todo"]), 2)
        with self.assertRaises(Wrong):
            api.call(self.cal, "POST", f"/item/{key}/step", None, {"step": "nothing", "done": True})

    def test_a_tick_of_a_repeated_task_is_for_this_day(self):
        key = self.task(
            start=f"{DAY}T10:00", minutes=60, rrule="FREQ=DAILY", checklist=[{"text": "Paper"}, {"text": "Print"}]
        )
        step = self.block("Poster")["todo"][0]["id"]
        api.call(self.cal, "POST", f"/item/{key}/step", None, {"step": step, "done": True, "key": DAY})
        self.assertEqual(self.next_steps("Poster", DAY), ["Print"])
        self.assertEqual(self.next_steps("Poster", NEXT_DAY), ["Paper", "Print"])

    def test_inside_the_time_of_its_task_it_does_not_overlap(self):
        key = self.task(start=f"{DAY}T10:00", minutes=120)
        child = self.add("Paper", f"{DAY}T10:30", 30, parent_id=key)
        self.assertFalse(self.block("Poster")["conflict"] or self.block("Paper")["conflict"])
        for start in ("11:45", "09:45"):  # a part of it is outside
            self.cal.change(child, {"start": f"{DAY}T{start}"}, "you")
            self.assertTrue(self.block("Poster")["conflict"] and self.block("Paper")["conflict"], start)
        self.add("Meeting", f"{DAY}T10:00", 30, kind="event")
        self.assertTrue(self.block("Meeting")["conflict"])

    def test_it_names_only_the_task_right_above_it(self):
        top = self.task()
        middle = self.add("Paper", f"{DAY}T09:00", 30, parent_id=top)
        low = self.add("Choose the colour", f"{DAY}T15:00", 30, parent_id=middle)
        self.assertEqual(self.block("Paper")["parent"], "Poster")
        self.assertEqual(self.block("Choose the colour")["parent"], "Paper")
        self.assertEqual(
            {task["title"]: task["parent"] for task in self.cal.tasks()},
            {"Poster": None, "Paper": "Poster", "Choose the colour": "Paper"},
        )
        self.assertEqual(self.cal.item(low)["parent"], "Paper")
        self.assertEqual(self.block("Paper")["todo"], [])

    def test_the_order_of_the_subtasks(self):
        key = self.task()
        for title in ("One", "Two", "Three"):
            self.add(title, parent_id=key)
        self.cal.change(self.cal.item(key)["children"][0]["id"], {"note": "x"}, "you")
        self.assertEqual([child["title"] for child in self.cal.item(key)["children"]], ["One", "Two", "Three"])

    def test_done_says_how_many_went_with_it(self):
        key = self.task()
        for number in range(3):
            self.add(f"Part {number}", parent_id=key)
        self.cal.set_state(self.cal.item(key)["children"][0]["id"], "done", "you")
        found = api.call(self.cal, "POST", f"/item/{key}/state", None, {"state": "done"})
        self.assertEqual(found["below"], 2)
        undone = self.cal.store.undo(found["change"], "you")
        self.assertEqual(undone, "Done: Poster, and 2 subtasks")
        self.assertEqual([child["state"] for child in self.cal.item(key)["children"]], ["done", "open", "open"])

    def test_plan_places_the_subtasks_and_not_the_task_too(self):
        key = self.task(start=DAY, minutes=180)
        for title, minutes, priority in (("Sketch", 60, 0), ("Paper", None, 0), ("Print", 30, 5)):
            self.add(title, None, minutes, parent_id=key, priority=priority)
        self.add("Meeting", f"{DAY}T08:30", 60, kind="event")  # the short one would fit before it, but the order stays
        self.assertEqual(self.plan()[0], [("Sketch", "12-24T09:30", "10:30"), ("Print", "12-24T10:30", "11:00")])

    def test_plan_places_the_task_when_no_subtask_has_a_length(self):
        key = self.task(start=DAY, minutes=90)
        self.add("Paper", parent_id=key)
        self.assertEqual(self.plan()[0], [("Poster", "12-24T08:00", "09:30")])

    def test_plan_after_the_subtasks_have_their_time_or_are_done(self):
        key = self.task(start=DAY, minutes=90)
        first = self.add("Sketch", f"{DAY}T15:00", 30, parent_id=key)
        self.add("Paper", None, 30, parent_id=key)
        self.assertEqual(self.plan()[0], [("Paper", "12-24T15:30", "16:00")])  # after the one before it
        self.cal.set_state(first, "done", "you")
        self.assertEqual(self.plan()[0], [("Paper", "12-24T08:00", "08:30")])
        self.cal.set_state(self.cal.item(key)["children"][1]["id"], "done", "you")
        self.assertEqual(self.plan(), ([], []))

    def test_a_subtask_goes_into_the_time_of_its_task(self):
        key = self.task(start=f"{DAY}T14:00", minutes=120)
        for title in ("Sketch", "Paper", "Print"):
            self.add(title, None, 45, parent_id=key)
        ids = [child["id"] for child in self.cal.item(key)["children"]]
        self.assertEqual(
            self.plan(ids=ids)[0],
            [("Sketch", "12-24T14:00", "14:45"), ("Paper", "12-24T14:45", "15:30"), ("Print", "12-24T16:00", "16:45")],
        )
        self.assertEqual(self.plan(ids=[key])[0], self.plan(ids=ids)[0])  # the task stays where it is

    def test_a_subtask_takes_the_list_the_place_and_the_frame_of_its_task(self):
        work = self.cal.put_simple("list", {"name": "Work"}, "you")["id"]
        office = self.place("Office")
        home = self.place("Home")
        self.cal.set_places([DAY], [["00:00", home], ["12:00", office]], "you")
        self.habit("Job", minutes=480, time="09:00", frame=True, inside=[work], goal={"kind": "days", "days": [3]})
        key = self.task(start=DAY, list_id=work, place_id=office)
        self.add("Sketch", None, 60, parent_id=key)
        self.add("Paper", None, 60, parent_id=key, place_id=home)
        # The paper finds no hour at home after the sketch.
        self.assertEqual(self.plan(), ([("Sketch", "12-24T12:00", "13:00")], ["Paper"]))
        self.cal.change(self.cal.item(key)["children"][1]["id"], {"place_id": None}, "you")
        self.assertEqual(self.plan()[0], [("Sketch", "12-24T12:00", "13:00"), ("Paper", "12-24T13:00", "14:00")])

    def test_numbers_give_its_time_to_the_subtask_and_one_tick_is_one_task(self):
        key = self.task(start=f"{DAY}T10:00", minutes=120)
        part = self.add("Sketch", f"{DAY}T10:00", 30, parent_id=key)
        self.add("Print", f"{DAY}T11:00", 30, parent_id=key)
        for kind in ("planned", "real"):
            self.assertEqual(counted_minutes(self.cal, kind), {"Poster": 60, "Sketch": 30, "Print": 30})
            self.at(f"{DAY}T20:00")
            self.cal.set_state(key, "done", "you")
        page = numbers.page(self.cal)
        self.assertEqual((page["day"]["done"], page["day"]["all"], page["usual"]["tasks"]["now"]), (3, 3, 1))
        self.cal.set_state(part, "open", "you")
        self.at(f"{DAY}T20:05")
        self.cal.set_state(part, "done", "you")
        self.assertEqual(numbers.page(self.cal)["usual"]["tasks"]["now"], 2)  # its own tick

    def test_numbers_a_subtask_waits_with_its_task(self):
        key = self.task()
        self.add("Sketch", parent_id=key)
        self.assertEqual([task["title"] for task in numbers.Facts(self.cal).waiting()], ["Poster"])

    def test_two_levels(self):
        top = self.task(start=DAY)
        middle = self.add("Paper", None, 60, parent_id=top)
        self.add("Look", None, 20, parent_id=middle)
        self.add("Choose", None, 25, parent_id=middle)
        self.assertEqual(self.plan()[0], [("Look", "12-24T08:00", "08:20"), ("Choose", "12-24T08:30", "08:55")])

    def test_outside_it_has_the_title_of_its_task_and_no_steps(self):
        key = self.task(checklist=[{"text": "A secret step"}], note="")
        self.add("Paper", f"{DAY}T15:00", 30, parent_id=key, checklist=[{"text": "Another step"}])
        said = ics.feed(self.cal, notes=True).decode()
        self.assertIn("SUMMARY:Poster: Paper", said)
        self.assertNotIn("step", said)
        self.at(f"{DAY}T14:59")
        self.cal.change(self.cal.item(key)["children"][0]["id"], {"remind": [0]}, "you")
        self.at(f"{DAY}T15:00")
        self.assertEqual([reminder["title"] for reminder in remind.due(self.cal)], ["Poster: Paper"])

    def test_the_agent_knows_what_it_is_a_part_of(self):
        key = self.task()
        child = self.add("Paper", f"{DAY}T15:00", 30, parent_id=key)
        self.assertEqual(tools.show(self.cal, {"from": DAY})["days"][DAY]["blocks"][0]["part_of"], "Poster")
        talk.put(self.cal, {"about": f"item:{key}", "agent": "default", "session": "s1"})
        said = talk.facts(self.cal, "s1")
        self.assertIn(f"item:{child}", said)
        self.assertIn("Poster: Paper 15:00-15:30", said)

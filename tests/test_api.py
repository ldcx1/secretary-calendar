"""The interface of the page: an answer to a proposal, many tasks in one step, and what does not exist."""

import json

from core import api, propose, tools
from core.clock import Wrong
from tests.base import Case


class Api(Case):
    def post(self, path, body):
        return api.call(self.cal, "POST", path, None, body)


class Proposals(Api):
    def plan(self):
        return self.post("/plan", {"from": "2026-12-23", "to": "2026-12-25"})["proposal"]

    def test_accept_with_a_moved_time_and_undo(self):
        self.habit("Read", minutes=30)
        plan = self.plan()
        first, second = plan["lines"]
        moved = {first["id"]: {"start": "2026-12-23T19:00", "end": "2026-12-23T20:00"}}
        answer = {"yes": [first["id"]], "no": [second["id"]], "moved": moved}
        done = self.post(f"/proposals/{plan['id']}", answer)
        self.assertEqual(done["used"], 1)
        self.assertEqual(
            self.blocks("2026-12-23", "2026-12-25", "Read"),
            [("Read", "2026-12-23T19:00", "2026-12-23T20:00", "open")],
        )
        self.post("/undo", {"id": done["change"]})
        self.assertEqual(self.blocks("2026-12-23", "2026-12-25", "Read"), [])

    def test_accept_what_an_agent_says_is_done(self):
        read = f"habit:{self.habit('Read', time='12:00')}"
        call = f"item:{self.add('Call')}"
        changes = [{"do": "done", "owner": call}, {"do": "done", "owner": read, "key": "2026-12-23"}]
        answer = json.loads(tools.call(self.cal, "calendar_change", {"title": "x", "changes": changes}, "agent:x"))
        proposal = self.cal.store.get("proposal", answer["proposal"])
        self.post(f"/proposals/{proposal['id']}", {"yes": [line["id"] for line in proposal["lines"]]})
        self.assertEqual(self.cal.item(call.removeprefix("item:"))["state"], "done")
        self.assertEqual([block[3] for block in self.blocks("2026-12-23", title="Read")], ["done"])

    def test_a_new_entry_of_a_proposal_goes_where_you_pulled_it(self):
        change = {"do": "add", "item": {"title": "Walk", "start": "2026-12-24T10:00", "minutes": 30}}
        answer = json.loads(tools.call(self.cal, "calendar_change", {"title": "x", "changes": [change]}, "agent:x"))
        (line,) = self.cal.store.get("proposal", answer["proposal"])["lines"]
        moved = {line["id"]: {"start": "2026-12-24T15:00", "end": "2026-12-24T16:00"}}
        self.post(f"/proposals/{answer['proposal']}", {"yes": [line["id"]], "moved": moved})
        self.assertEqual(self.blocks("2026-12-24"), [("Walk", "2026-12-24T15:00", "2026-12-24T16:00", "open")])

    def test_a_line_of_a_habit_needs_its_day(self):
        read = {"owner": f"habit:{self.habit('Read', minutes=30)}"}
        time = {"start": "2026-12-25T10:00", "end": "2026-12-25T10:30"}
        for line in ({"do": "done", **read}, {"do": "place", **read, **time}):
            with self.assertRaisesRegex(Wrong, "this habit repeats: name the day"):
                propose.check(self.cal, line)

    def test_a_new_plan_replaces_the_old_one(self):
        self.habit("Read", minutes=30)
        for _ in range(3):
            self.plan()
        self.assertEqual(len(propose.open_ones(self.cal)), 1)

    def warnings_about(self, *changes):
        args = {"title": "x", "changes": list(changes)}
        self.assertIn("proposal", json.loads(tools.call(self.cal, "calendar_change", args, "agent:x")))
        proposals = api.call(self.cal, "GET", "/proposals")["proposals"]
        return [line["warn"] for line in proposals[0]["lines"]]

    def test_warnings(self):
        self.add("Meeting", "2026-12-24T10:00", 60, kind="event")
        key = self.add("Night work", None, 60)
        warnings = self.warnings_about(
            {"do": "place", "owner": f"item:{key}", "start": "2026-12-24T10:30"},
            {"do": "add", "item": {"title": "Late", "start": "2026-12-24T23:00", "minutes": 30}},
            {"do": "add", "item": {"title": "Right after it", "start": "2026-12-24T11:30", "minutes": 30}},
        )
        self.assertEqual(warnings, ["Overlaps with Meeting.", "Outside your hours.", ""])

    def test_a_warning_for_the_wrong_place(self):
        home, office = self.place("Home"), self.place("Office", "blue")
        self.cal.set_places(["2026-12-24"], [["00:00", office]], "you")
        key = self.add("Water the plants", None, 30, place_id=home)
        warnings = self.warnings_about({"do": "place", "owner": f"item:{key}", "start": "2026-12-24T10:30"})
        self.assertEqual(warnings[0], "You are at another place then.")


class Many(Api):
    def move_to(self, day, *keys):
        self.post("/many", {"items": [{"id": key} for key in keys], "do": "day", "value": day})

    def test_many(self):
        self.move_to("2026-12-26", *[self.add(title, "2026-12-24T09:00", 30) for title in "012"])
        self.assertEqual(self.starts("2026-12-26"), ["2026-12-26T09:00"] * 3)
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")
        self.assertEqual(len(self.starts("2026-12-24")), 3)

    def test_many_keep_the_number_of_days(self):
        fair = self.add("Fair", "2026-12-28", kind="event", end="2026-12-31")
        task = self.add("Some day")
        self.move_to("2027-01-04", fair, task)
        days = [(self.cal.item(key)["start"], self.cal.item(key)["end"]) for key in (fair, task)]
        self.assertEqual(days, [("2027-01-04", "2027-01-07"), ("2027-01-04", "2027-01-05")])

    def test_many_get_a_list_a_priority_and_a_tick(self):
        garden = self.cal.put_simple("list", {"name": "Garden"}, "you")["id"]
        keys = [self.add(title) for title in "01"]
        for do, value in (("list", garden), ("priority", 5), ("done", None)):
            self.post("/many", {"items": [{"id": key} for key in keys], "do": do, "value": value})
        found = [self.cal.item(key) for key in keys]
        self.assertEqual([(one["list_id"], one["priority"], one["state"]) for one in found], [(garden, 5, "done")] * 2)

    def test_many_take_away_only_the_day_of_a_repeat(self):
        key = self.add("Bins", "2026-12-23T08:00", 30, rrule="FREQ=DAILY;COUNT=3")
        self.post("/many", {"items": [{"id": key, "key": "2026-12-24"}, {"id": self.add("Rake")}], "do": "remove"})
        self.assertEqual(self.starts("2026-12-23", "2026-12-27"), ["2026-12-23T08:00", "2026-12-25T08:00"])
        self.assertEqual([item["title"] for item in self.cal.bin()], ["Rake"])


class ALostAnswer(Api):
    """The server saved, but the page did not get the answer: it sends the same thing again."""

    KEY = "0123456789ab"

    def put_twice(self, path, body):
        for _ in range(2):
            api.call(self.cal, "PUT", path, None, {**body, "new_id": self.KEY})

    def test_one_task_with_the_words_of_the_second_try(self):
        for title in ("Buy bread", "Buy bread and milk"):
            answer = self.post("/item", {"title": title, "start": "2026-12-24T10:00", "new_id": self.KEY})
        self.assertEqual(answer["item"]["id"], self.KEY)
        self.assertEqual([task["title"] for task in self.cal.tasks({})], ["Buy bread and milk"])

    def test_one_list_and_one_habit(self):
        self.put_twice("/simple/list", {"name": "Garden"})
        self.put_twice("/habit", {"name": "Stretch"})
        self.assertEqual([one["name"] for one in self.cal.store.all("list")], ["Desk", "Garden"])
        self.assertEqual([one["name"] for one in self.cal.store.all("habit")], ["Stretch"])

    def test_the_page_names_only_new_rows(self):
        for key in ("inbox", "' OR 1", 7):
            with self.assertRaisesRegex(Wrong, "no id"):
                self.post("/item", {"title": "x", "new_id": key})


class TheChange(Api):
    """What the page offers to undo."""

    def test_nothing_changed_so_there_is_nothing_to_undo(self):
        home = self.place("Home")
        day = {"days": ["2026-12-24"], "parts": [["00:00", home]]}
        self.assertTrue(api.call(self.cal, "PUT", "/places", None, day)["change"])
        key = self.add("Dentist", "2026-12-24T10:00", 30)
        self.assertIsNone(api.call(self.cal, "PUT", "/places", None, day)["change"])
        self.assertIsNone(api.call(self.cal, "PATCH", f"/item/{key}", None, {"set": {"title": "Dentist"}})["change"])


class Days(Api):
    def test_the_first_and_the_last_day_must_be_there(self):
        for query in ({}, {"from": "2026-12-24"}, {"to": "2026-12-24"}, {"start": "2026-12-24", "end": "2026-12-25"}):
            with self.assertRaisesRegex(Wrong, r"two days are needed, .*\?from="):
                api.call(self.cal, "GET", "/range", query)
        with self.assertRaisesRegex(Wrong, "The last day itself is not in it"):
            api.call(self.cal, "GET", "/range", {"from": "2026-12-24", "to": "2026-12-24"})

    def test_a_year_can_begin_at_each_month(self):
        self.add("Poster", "2027-03-01T10:00", 60)
        found = api.call(self.cal, "GET", "/year", {"year": "2026", "month": "12"})
        self.assertEqual((found["first"], found["count"]), ("2026-12-01", {"2027-03-01": 1}))
        self.assertEqual(api.call(self.cal, "GET", "/year", {"year": "2027"})["first"], "2027-01-01")
        api.call(self.cal, "GET", "/year", {"year": "2199", "month": "12"})
        for month in ("0", "13", "x"):
            with self.assertRaisesRegex(Wrong, "this month is not possible"):
                api.call(self.cal, "GET", "/year", {"year": "2026", "month": month})

    def test_the_blocks_come_in_the_order_of_the_day(self):
        self.habit("Read", time="07:30", minutes=30)
        self.add("Bins out", "2026-12-24T20:00", 10)
        self.add("Call Ana", "2026-12-24T09:00", 10)
        self.add("Mira", "2026-12-24")
        found = api.call(self.cal, "GET", "/range", {"from": "2026-12-24", "to": "2026-12-25"})["blocks"]
        self.assertEqual([block["title"] for block in found], ["Mira", "Read", "Call Ana", "Bins out"])


class Unknown(Api):
    def test_unknown_path(self):
        for method, path in (
            ("GET", "/nothing"),
            ("DELETE", "/item/x"),
            ("POST", "/simple/setting/remove"),
            ("PUT", "/simple/item"),
        ):
            with self.assertRaises(LookupError):
                api.call(self.cal, method, path, {}, {})

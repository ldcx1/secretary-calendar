"""Repeated tasks: their three ways to change, their days in a list, and summer time."""

from core import clock
from core.clock import Wrong
from tests.base import Case


class Repeats(Case):
    def setUp(self):
        super().setUp()
        self.key = self.add("Stand-up", "2026-12-21T09:30", 15, rrule="FREQ=WEEKLY;BYDAY=MO,WE,FR")

    def test_one_day(self):
        self.cal.change(
            self.key,
            {"start": "2026-12-23T11:00", "end": "2026-12-23T11:30", "title": "Long stand-up"},
            "you",
            "2026-12-23",
            "one",
        )
        self.assertEqual(
            self.blocks("2026-12-21", "2026-12-26"),
            [
                ("Stand-up", "2026-12-21T09:30", "2026-12-21T09:45", "open"),
                ("Long stand-up", "2026-12-23T11:00", "2026-12-23T11:30", "open"),
                ("Stand-up", "2026-12-25T09:30", "2026-12-25T09:45", "open"),
            ],
        )

    def test_the_answer_shows_the_day_that_changed(self):
        self.add("Read the notes", parent_id=self.key)
        changed = self.cal.change(self.key, {"title": "Long stand-up"}, "you", "2026-12-23", "one")
        self.assertEqual((changed["title"], len(changed["children"])), ("Long stand-up", 1))
        self.assertEqual(self.cal.item(self.key)["title"], "Stand-up")

    def test_one_day_goes_to_another_week(self):
        self.cal.change(self.key, {"start": "2027-01-05T09:30"}, "you", "2026-12-23", "one")
        self.assertEqual(self.starts("2026-12-23"), [])
        self.assertEqual(self.starts("2027-01-05"), ["2027-01-05T09:30"])

    def test_following(self):
        self.cal.change(self.key, {"start": "2026-12-25T14:00"}, "you", "2026-12-25", "following")
        self.assertEqual(
            self.starts("2026-12-21", "2026-12-31"),
            ["2026-12-21T09:30", "2026-12-23T09:30", "2026-12-25T14:00", "2026-12-28T14:00", "2026-12-30T14:00"],
        )

    def test_all_one_day_later(self):
        self.cal.set_state(self.key, "done", "you", "2026-12-21")
        self.cal.change(self.key, {"start": "2026-12-24T10:00"}, "you", "2026-12-23", "all")
        self.assertEqual(
            [(b[1], b[3]) for b in self.blocks("2026-12-20", "2026-12-30")],
            [
                ("2026-12-22T10:00", "done"),
                ("2026-12-24T10:00", "open"),
                ("2026-12-26T10:00", "open"),
                ("2026-12-29T10:00", "open"),
            ],
        )

    def test_days_that_are_done_stay_done_when_all_move_by_one_day(self):
        key = self.add("Pills", "2026-12-21T09:00", 5, rrule="FREQ=DAILY")
        for day in ("2026-12-22", "2026-12-21"):
            self.cal.set_state(key, "done", "you", day)

        def done():
            blocks = self.blocks("2026-12-18", "2026-12-28", "Pills")
            return [start[:10] for _, start, _, state in blocks if state == "done"]

        self.cal.change(key, {"start": "2026-12-22T09:00"}, "you", "2026-12-21", "all")
        self.assertEqual(done(), ["2026-12-22", "2026-12-23"])
        self.cal.change(key, {"start": "2026-12-22T09:00"}, "you", "2026-12-23", "all")
        self.assertEqual(done(), ["2026-12-21", "2026-12-22"])

    def test_remove_one_following_all(self):
        self.cal.remove(self.key, "you", "2026-12-23", "one")
        self.assertEqual(self.starts("2026-12-21", "2026-12-26"), ["2026-12-21T09:30", "2026-12-25T09:30"])
        self.cal.remove(self.key, "you", "2026-12-28", "following")
        self.assertEqual(self.starts("2026-12-26", "2027-02-01"), [])
        self.cal.remove(self.key, "you")
        self.assertEqual(self.starts("2026-12-21", "2027-02-01"), [])

    def test_a_wrong_day_is_refused(self):
        with self.assertRaises(Wrong):
            self.cal.change(self.key, {"title": "x"}, "you", "2026-12-24", "one")

    def test_done_one_day(self):
        self.cal.set_state(self.key, "done", "you", "2026-12-21")
        self.assertEqual([b[3] for b in self.blocks("2026-12-21", "2026-12-26")], ["done", "open", "open"])
        self.assertEqual(self.cal.tasks()[0]["key"], "2026-12-23")

    def test_the_finished_days_of_a_repeat_are_one_line_for_each_week(self):
        key = self.add("Water the plants", "2026-12-07T09:00", 10, rrule="FREQ=DAILY")
        for day in ("07", "14", "15", "17", "21", "22"):
            self.cal.set_state(key, "done", "you", f"2026-12-{day}")
        self.cal.set_state(key, "wont", "you", "2026-12-16")
        self.cal.change(key, {"start": "2026-12-17T11:37", "end": "2026-12-17T11:47"}, "you", "2026-12-17", "one")
        self.add("Post the letter")

        def lines(query):
            return [
                (task["title"], task["key"], task["state"], [day["key"][8:] for day in task.get("days", [])])
                for task in self.cal.tasks(query)
            ]

        self.assertEqual(
            sorted(lines({"state": "done"})),
            [
                ("Water the plants", "2026-12-07", "done", []),
                ("Water the plants", "2026-12-17", "done", ["17", "15", "14"]),
                ("Water the plants", "2026-12-22", "done", ["22", "21"]),
            ],
        )
        self.assertEqual(lines({"state": "wont"}), [("Water the plants", "2026-12-16", "wont", [])])
        found = next(t for t in self.cal.tasks({"state": "done"}) if t["key"] == "2026-12-17")
        self.assertEqual(
            (found["week"], found["days"][0]["start"], found["days"][1]["start"]),
            ("2026-12-14", "2026-12-17T11:37", "2026-12-15T09:00"),
        )
        self.assertEqual([x[2] for x in lines({"text": "plants"})], ["open"], "the search for open tasks has one line")
        self.assertEqual(len(lines({"text": "plants", "state": "all"})), 5)
        # The week starts on Sunday: 7 to 12 December, 13 to 19, 20 to 26.
        self.cal.set_settings({"first_day": 6}, "you")
        self.assertEqual({t.get("week") for t in self.cal.tasks({"state": "done"})}, {None, "2026-12-13", "2026-12-20"})
        self.cal.set_state(key, "open", "you", "2026-12-21")
        self.assertEqual(lines({"state": "done"})[0][3], [])

    def test_a_search_finds_a_repeat_that_is_over(self):
        self.add("Take the tablets", "2026-09-01T08:00", 5, rrule="FREQ=DAILY;COUNT=5")
        self.assertEqual(self.cal.tasks({"text": "tablets"}), [])
        self.assertEqual(
            [(t["key"], t["state"]) for t in self.cal.tasks({"text": "tablets", "state": "all"})],
            [("2026-09-05", "open")],
        )
        self.assertNotIn("Take the tablets", [t["title"] for t in self.cal.tasks({})])

    def test_after_it_is_done(self):
        key = self.add("Cut the hedge", "2026-12-20", rrule="FREQ=WEEKLY;INTERVAL=3", after_done=True)
        self.cal.set_state(key, "done", "you")
        self.assertEqual(self.cal.item(key)["start"], "2027-01-13")
        self.assertEqual([t["title"] for t in self.cal.tasks({"state": "done"})], ["Cut the hedge"])

    def test_two_quick_clicks_finish_one_round(self):
        key = self.add("Water the fern", "2026-12-23T16:00", 30, rrule="FREQ=DAILY;INTERVAL=3", after_done=True)
        for _ in range(2):
            self.cal.set_state(key, "done", "you", "2026-12-23")
        self.assertEqual(self.cal.item(key)["start"], "2026-12-26T16:00")
        self.assertEqual(len(self.cal.tasks({"state": "done"})), 1)
        self.cal.set_state(key, "done", "you", "2026-12-26")
        self.assertEqual(len(self.cal.tasks({"state": "done"})), 2)

    def test_summer_time(self):
        """In Athens the clock goes from 3:00 to 4:00 on 28 March 2027. A repeat at 9:30 stays at 9:30."""
        key = self.add("Walk", "2027-03-27T09:30", 30, rrule="FREQ=DAILY")
        self.assertEqual(
            self.starts("2027-03-27", "2027-03-30", "Walk"),
            ["2027-03-27T09:30", "2027-03-28T09:30", "2027-03-29T09:30"],
        )
        moments = [
            clock.move(clock.to_wall(s), self.zone, "UTC").hour for s in self.starts("2027-03-27", "2027-03-30", "Walk")
        ]
        self.assertEqual(moments, [7, 6, 6])
        self.assertEqual(self.cal.item(key)["tz"], self.zone)

    def test_a_list_has_the_same_hours_as_the_day(self):
        """The hour from 3:00 to 4:00 does not exist in Athens on 28 March 2027. A task in it keeps its length."""
        self.cal.set_settings({"zone": "Europe/Lisbon"}, "you")
        self.add("Call", "2027-03-28T03:30", 45, tz="Europe/Athens")
        task = self.cal.tasks({"text": "call"})[0]
        self.assertEqual((task["start"], task["end"]), ("2027-03-28T02:30", "2027-03-28T03:15"))
        self.assertEqual(self.blocks("2027-03-28", title="Call"), [("Call", task["start"], task["end"], "open")])
        self.cal.set_settings({"zone": self.zone}, "you")
        self.add("Nap", "2027-03-28T03:30", 45)
        task = self.cal.tasks({"text": "nap"})[0]
        self.assertEqual((task["start"], task["end"]), ("2027-03-28T04:30", "2027-03-28T05:15"))
        self.assertEqual(self.blocks("2027-03-28", title="Nap"), [("Nap", task["start"], task["end"], "open")])

    def test_an_hour_that_does_not_exist_moves_later(self):
        self.assertEqual(
            clock.wall(clock.move(clock.to_wall("2027-03-28T03:30"), self.zone, self.zone)), "2027-03-28T04:30"
        )

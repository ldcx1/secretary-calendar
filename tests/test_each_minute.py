"""A time is never rounded: 14:37 and 23 minutes stay as they are, on each way through the calendar."""

import json
import pathlib
from datetime import date

from core import ics, importer, planner, propose, tools
from tests.base import Case


class EachMinute(Case):
    def test_saved_moved_and_repeated(self):
        key = self.add("Call", "2026-12-23T14:37", 23)
        self.assertEqual(self.blocks("2026-12-23"), [("Call", "2026-12-23T14:37", "2026-12-23T15:00", "open")])
        self.cal.change(key, {"start": "2026-12-28T14:37", "end": "2026-12-28T15:00", "rrule": "FREQ=WEEKLY"}, "you")
        self.assertEqual(self.starts("2026-12-28", "2027-01-06"), ["2026-12-28T14:37", "2027-01-04T14:37"])
        self.cal.change(
            key, {"start": "2027-01-05T14:37", "end": "2027-01-05T15:00"}, "you", day="2027-01-04", scope="one"
        )
        self.assertEqual(self.starts("2026-12-28", "2027-01-06"), ["2026-12-28T14:37", "2027-01-05T14:37"])

    def test_one_minute_is_the_shortest(self):
        self.add("Blink", "2026-12-23T14:37", 1)
        self.assertEqual(self.blocks("2026-12-23")[0][1:3], ("2026-12-23T14:37", "2026-12-23T14:38"))
        self.habit("Breathe", minutes=1, time="07:03")
        self.assertEqual(self.blocks("2026-12-24"), [("Breathe", "2026-12-24T07:03", "2026-12-24T07:04", "open")])
        self.cal.set_settings({"length": 7, "day_start": "07:41", "day_end": "22:13"}, "you")
        self.assertEqual([self.cal.settings()[k] for k in ("length", "day_start", "day_end")], [7, "07:41", "22:13"])

    def test_a_length_has_no_part_of_a_minute(self):
        found = self.cal.set_settings({"length": 45.5, "gap": 2.5}, "you")
        self.assertEqual((found["length"], found["gap"]), (45, 2))

    def test_a_place_changes_at_any_minute(self):
        home, work = self.place("Home"), self.place("Work", "blue")
        self.cal.set_places(["2026-12-23"], [["00:00", home], ["14:37", work]], "you")
        self.assertEqual(
            self.cal.range("2026-12-23", "2026-12-24")["places"]["2026-12-23"]["parts"],
            [["00:00", home], ["14:37", work]],
        )

    def test_feed_and_import(self):
        self.add("Call", "2026-12-23T14:37", 23)
        found, _ = ics.events(ics.feed(self.cal).decode(), date(2026, 12, 23), date(2026, 12, 24), self.zone)
        self.assertEqual([(e["start"], e["end"]) for e in found], [("2026-12-23T14:37", "2026-12-23T15:00")])
        text = (
            (pathlib.Path(__file__).parent / "data/sample-backup.csv")
            .read_text()
            .replace("2026-12-24T12:00:00+0000", "2026-12-24T12:37:00+0000")
            .replace("2026-12-24T14:00:00+0000", "2026-12-24T13:01:00+0000")
        )
        importer.run(self.cal, text.encode(), "you")
        self.assertEqual(
            [b[1:3] for b in self.blocks("2026-12-24", title="Design the poster")],
            [("2026-12-24T14:37", "2026-12-24T15:01")],
        )

    def test_the_plan_of_an_agent(self):
        key = self.add("Call")
        answer = json.loads(
            tools.call(
                self.cal,
                "calendar_change",
                {
                    "title": "Plan",
                    "changes": [
                        {"do": "place", "owner": f"item:{key}", "start": "2026-12-23T14:37", "end": "2026-12-23T15:00"}
                    ],
                },
                "agent:helper",
            )
        )
        propose.answer(self.cal, answer["proposal"], "all", [], "you")
        self.assertEqual(self.blocks("2026-12-23"), [("Call", "2026-12-23T14:37", "2026-12-23T15:00", "open")])

    def test_the_planner_goes_around_it(self):
        self.add("Call", "2026-12-23T10:07", 23)
        self.habit("Read", minutes=47)
        lines = planner.plan(self.cal, "2026-12-23", "2026-12-24")["lines"]
        self.assertEqual([(x["start"], x["end"]) for x in lines], [("2026-12-23T10:30", "2026-12-23T11:17")])

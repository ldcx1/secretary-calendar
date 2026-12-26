"""Habits: their days, goals and streaks."""

from core import clock
from tests.base import Case


class Habits(Case):
    def test_one_day_moves_and_the_others_stay(self):
        key = self.habit(minutes=60, time="07:00", goal={"kind": "days", "days": [0, 1, 2, 3, 4]})
        self.cal.set_occurrence(key, "2026-12-24", {"start": "2026-12-24T18:00", "end": "2026-12-24T18:30"}, "you")
        self.assertEqual(
            [b[1:3] for b in self.blocks("2026-12-23", "2026-12-26")],
            [
                ("2026-12-23T07:00", "2026-12-23T08:00"),
                ("2026-12-24T18:00", "2026-12-24T18:30"),
                ("2026-12-25T07:00", "2026-12-25T08:00"),
            ],
        )

    def test_the_whole_habit_changes_from_today(self):
        key = self.habit(minutes=60, time="07:00")
        self.cal.set_occurrence(key, "2026-12-22", {"state": "done"}, "you")
        self.cal.set_occurrence(key, "2026-12-24", {"start": "2026-12-24T18:00", "end": "2026-12-24T18:30"}, "you")
        self.cal.put_habit({"id": key, "time": "08:00", "minutes": 90}, "you")
        self.assertEqual(
            [b[1:3] for b in self.blocks("2026-12-22", "2026-12-26")],
            [
                ("2026-12-22T07:00", "2026-12-22T08:00"),
                ("2026-12-23T08:00", "2026-12-23T09:30"),
                ("2026-12-24T18:00", "2026-12-24T18:30"),
                ("2026-12-25T08:00", "2026-12-25T09:30"),
            ],
        )

    def test_summer_time(self):
        """The night of 28 March 2027 has 23 hours. The habit stays at 7:00 and keeps its length."""
        self.habit(minutes=60, time="07:00")
        self.assertEqual(
            [b[1:3] for b in self.blocks("2027-03-27", "2027-03-29")],
            [("2027-03-27T07:00", "2027-03-27T08:00"), ("2027-03-28T07:00", "2027-03-28T08:00")],
        )

    def test_times_a_week(self):
        key = self.habit(minutes=45, goal={"kind": "times", "n": 3})
        made = self.cal.set_occurrence(key, "new", {"start": "2026-12-23T18:00"}, "you")
        self.assertRegex(made, r"^2026-12-23~")
        self.cal.set_occurrence(key, "new", {"start": "2026-12-22T18:00"}, "you")  # it is over, and nobody did it
        self.assertEqual(self.cal.to_place(clock.to_day("2026-12-23"), clock.to_day("2026-12-24"))[0]["left"], 2)

    def test_hours_a_week(self):
        key = self.habit(minutes=90, goal={"kind": "hours", "n": 4})
        made = self.cal.set_occurrence(key, "new", {"start": "2026-12-22T18:00"}, "you")
        self.cal.set_occurrence(key, made, {"state": "done"}, "you")
        self.assertEqual(
            self.cal.habit_week(self.cal.store.get("habit", key), clock.to_day("2026-12-23")),
            {"goal": 4, "unit": "hours", "done": 1.5, "planned": 1.5},
        )

    def test_streak(self):
        key = self.habit(time="07:00", since="2026-12-15")
        for day in range(15, 23):
            self.cal.set_occurrence(
                key, f"2026-12-{day}", {"state": {18: "open", 20: "skipped"}.get(day, "done")}, "you"
            )
        card = self.cal.habit_card(self.cal.store.get("habit", key), clock.to_day("2026-12-23"))
        self.assertEqual(
            (card["streak"], card["best"], card["marks"]["2026-12-18"], card["marks"]["2026-12-20"]),
            (3, 3, "missed", "skipped"),
        )

    def test_skip_and_take_away(self):
        key = self.habit(time="07:00")
        self.cal.set_occurrence(key, "2026-12-24", {"state": "skipped"}, "you")
        self.cal.set_occurrence(key, "2026-12-25", {"state": "gone"}, "you")
        self.assertEqual([b[3] for b in self.blocks("2026-12-23", "2026-12-27")], ["open", "skipped", "open"])

    def test_a_pause_takes_only_the_open_days_away(self):
        key = self.habit(time="07:00")
        self.cal.set_occurrence(key, "2026-12-22", {"state": "done"}, "you")
        self.cal.put_habit({"id": key, "archived": True}, "you")
        self.assertEqual(self.starts("2026-12-21", "2026-12-27"), ["2026-12-22T07:00"])
        self.cal.put_habit({"id": key, "archived": False}, "you")
        self.assertEqual(len(self.starts("2026-12-21", "2026-12-27")), 6)

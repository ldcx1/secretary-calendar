"""The planner: free times, overlaps, a full day, places, and what does not fit."""

from itertools import pairwise

from core import planner
from core.clock import Wrong
from tests.base import Case
from tests.plans import planned


class Plan(Case):
    def plan(self, start="2026-12-23", end="2026-12-24", **more):
        return planned(self.cal, start, end, **more)

    def test_a_habit_goes_around_the_tasks(self):
        self.add("Meeting", "2026-12-23T10:00", 90, kind="event")
        self.add("Report", "2026-12-23T12:00", 60)
        self.habit("Read", minutes=45)
        self.assertEqual(self.plan(), ([("Read", "12-23T13:00", "13:45")], []))

    def test_a_short_gap_is_used_only_when_it_is_long_enough(self):
        self.add("Meeting", "2026-12-23T10:30", 60, kind="event")
        self.habit("Read", minutes=30)
        self.habit("Swim", minutes=60)
        self.assertEqual(self.plan()[0], [("Read", "12-23T10:00", "10:30"), ("Swim", "12-23T11:30", "12:30")])

    def test_the_past_of_today_is_not_used(self):
        self.at("2026-12-23T16:50")
        self.habit("Read", minutes=30)
        self.assertEqual(self.plan()[0], [("Read", "12-23T17:00", "17:30")])

    def test_a_full_day(self):
        self.add("Fair", "2026-12-23T08:00", 14 * 60, kind="event")
        self.habit("Read", minutes=30)
        self.assertEqual(self.plan(), ([], ["Read"]))

    def test_no_time_left_today(self):
        self.at("2026-12-23T21:50")
        self.habit("Read", minutes=30)
        self.assertEqual(self.plan(), ([], ["Read"]))

    def test_a_habit_that_overlaps_moves_to_the_nearest_free_time(self):
        self.habit("Read", minutes=30, time="14:00")
        self.add("Meeting", "2026-12-23T13:30", 60, kind="event")
        self.assertEqual(self.plan(), ([("Read", "12-23T14:30", "15:00")], []))
        self.assertEqual(self.starts("2026-12-23", title="Read"), ["2026-12-23T14:00"])  # it only proposes

    def test_things_that_only_touch_do_not_overlap(self):
        self.habit("Read", minutes=30, time="14:00")
        self.add("Meeting", "2026-12-23T13:00", 60, kind="event")
        self.add("Call", "2026-12-23T14:30", 30)
        self.assertEqual(self.plan(), ([], []))

    def test_an_overlap_without_another_time(self):
        self.habit("Read", minutes=30, time="14:00", part="afternoon")
        self.add("Meeting", "2026-12-23T12:00", 6 * 60, kind="event")
        self.assertEqual(self.plan(), ([], ["Read"]))

    def test_the_part_of_the_day(self):
        self.habit("Run", minutes=45, part="evening")
        self.assertEqual(self.plan()[0], [("Run", "12-23T18:00", "18:45")])

    def test_the_place(self):
        home, office = self.place("Home"), self.place("Office")
        self.cal.set_places(["2026-12-23"], [["00:00", office], ["15:00", home]], "you")
        self.habit("Piano", minutes=60, places=[home])
        self.habit("Weights", minutes=60, places=[self.place("Gym")])
        self.assertEqual(self.plan(), ([("Piano", "12-23T15:00", "16:00")], ["Weights"]))

    def test_times_a_week_are_on_different_days_with_much_free_time(self):
        self.add("Fair", "2026-12-24T08:00", 12 * 60, kind="event")
        self.habit("Run", minutes=60, goal={"kind": "times", "n": 3})
        self.assertEqual(
            self.plan(end="2026-12-28"),
            ([("Run", "12-25T08:00", "09:00"), ("Run", "12-27T08:00", "09:00"), ("Run", "12-23T10:00", "11:00")], []),
        )

    def test_times_a_week_look_at_the_week_before_and_at_what_is_done(self):
        self.at("2026-12-26T22:30")
        run = self.habit("Run", minutes=60, goal={"kind": "times", "n": 2})
        for day in ("2026-12-27", "2026-12-30"):  # a Sunday and a Wednesday
            self.cal.set_occurrence(run, "new", {"start": f"{day}T09:00", "end": f"{day}T10:00"}, "you")
        self.assertEqual(self.plan("2026-12-28", "2027-01-04")[0], [("Run", "01-01T08:00", "09:00")])

    def test_a_work_day_that_fits_only_when_the_long_one_goes_first(self):
        """The job needs nearly all hours at work. The thesis stands first in the list, and it can be anywhere."""
        home, work = self.place("Home"), self.place("Work")
        self.cal.set_places(["2026-12-24"], [["00:00", home], ["08:30", work], ["17:30", home]], "you")
        self.habit("Thesis", minutes=120)
        self.habit("Job", minutes=480, places=[work])
        self.assertEqual(
            self.plan("2026-12-24", "2026-12-25"),
            ([("Thesis", "12-24T16:30", "18:30"), ("Job", "12-24T08:30", "16:30")], []),
        )
        self.assertEqual(
            self.plan("2026-12-26", "2026-12-27"), ([("Thesis", "12-26T08:00", "10:00")], ["Job"])
        )  # no day at work: the order of the list stays

    def test_a_day_that_ends_at_midnight(self):
        self.cal.set_settings({"day_start": "20:00", "day_end": "00:00"}, "you")
        self.habit("Read", minutes=240)
        self.assertEqual(self.plan("2026-12-24", "2026-12-25"), ([("Read", "12-24T20:00", "00:00")], []))
        for wrong in ({"day_end": "19:00"}, {"day_end": "20:00"}, {"day_start": "09:00", "day_end": "08:00"}):
            with self.assertRaises(Wrong):
                self.cal.set_settings(wrong, "you")

    def test_the_reasons_are_words(self):
        self.habit("Job", minutes=630)
        self.add("Fair", "2026-12-24T12:00", 60, kind="event")
        self.assertEqual(
            planner.plan(self.cal, "2026-12-24", "2026-12-25")["missed"][0]["why"],
            "No free 10 h 30 min on Thursday 24 December.",
        )

    def test_more_times_than_days(self):
        self.habit("Run", minutes=60, goal={"kind": "times", "n": 7})
        lines, missed = self.plan(end="2026-12-28")
        self.assertEqual((len(lines), missed), (5, ["Run (2 more)"]))

    def test_hours_a_week_can_use_a_day_two_times(self):
        self.habit("Study", minutes=120, goal={"kind": "hours", "n": 14})
        lines, missed = self.plan(end="2026-12-28")
        self.assertEqual((len(lines), missed), (7, []))

    def test_tasks_by_day_and_priority(self):
        self.add("Low", "2026-12-23", 60, priority=1)
        self.add("High", "2026-12-23", 60, priority=5)
        some = self.add("Some day", None, 30)
        self.assertEqual(
            self.plan(ids=[some])[0],
            [("High", "12-23T10:00", "11:00"), ("Low", "12-23T11:00", "12:00"), ("Some day", "12-23T12:00", "12:30")],
        )
        self.assertEqual(len(self.plan()[0]), 2)

    def test_a_break_between_the_blocks(self):
        self.cal.set_settings({"gap": 15}, "you")
        self.add("Meeting", "2026-12-23T10:30", 60, kind="event")
        self.habit("Read", minutes=30)
        self.assertEqual(self.plan()[0], [("Read", "12-23T11:45", "12:15")])

    def test_the_gap_also_counts_before_your_hours(self):
        self.cal.set_settings({"gap": 30}, "you")
        self.add("Early call", "2026-12-24T07:00", 60, kind="event")
        self.habit("Read", minutes=30)
        self.assertEqual(self.plan("2026-12-24", "2026-12-25")[0], [("Read", "12-24T08:30", "09:00")])

    def test_nothing_overlaps(self):
        """Many things on some days: no two blocks at the same time, all inside the hours."""
        for n in range(6):
            self.add(f"Event {n}", f"2026-12-{23 + n % 4}T{9 + n * 2:02d}:20", 50, kind="event")
            self.habit(f"Habit {n}", minutes=30 + 10 * n, part=("any", "morning", "evening")[n % 3])
            self.add(f"Task {n}", f"2026-12-{23 + n % 4}", 25 + 5 * n)
        lines = planner.plan(self.cal, "2026-12-23", "2026-12-28")["lines"]
        self.assertGreater(len(lines), 25)
        spans = [(line["start"], line["end"]) for line in lines]
        for start, end in spans:
            self.assertGreaterEqual(start[11:], "08:00")
            self.assertLessEqual(end[11:], "22:00")
        blocks = self.blocks("2026-12-23", "2026-12-28")
        spans += [(start, end) for title, start, end, _ in blocks if "Event" in title]
        for (_, end), (next_start, _) in pairwise(sorted(spans)):
            self.assertLessEqual(end, next_start)

    def test_the_night_of_summer_time(self):
        self.at("2027-03-27T12:00")
        self.cal.set_settings({"day_start": "02:00"}, "you")
        self.habit("Watch", minutes=60, part="morning")
        self.assertEqual(self.plan("2027-03-28", "2027-03-29")[0], [("Watch", "03-28T02:00", "03:00")])

    def test_days_that_are_over(self):
        with self.assertRaises(Wrong):
            planner.plan(self.cal, "2026-12-01", "2026-12-02")

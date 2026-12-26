"""The time on the page "Numbers": no minute counts two times, also at midnight and when the clock changes."""

import random
import time
import unittest
from datetime import date
from itertools import pairwise

from core import clock, numbers
from core.numbers.behind import rows_behind
from core.numbers.facts import Facts
from core.numbers.minutes import FOCUS, HABIT, TASK, Span, without_overlap

from .weeks import Weeks, dice_weeks


class Overlap(unittest.TestCase):
    def test_no_minute_counts_two_times(self):
        habit, task, focus = Span(0, 100, HABIT, "habit"), Span(20, 60, TASK, "task"), Span(30, 40, FOCUS, "focus")
        self.assertEqual(
            without_overlap([habit, task, focus]),
            [(0, 20, "habit"), (20, 30, "task"), (30, 40, "focus"), (40, 60, "task"), (60, 100, "habit")],
        )
        self.assertEqual(without_overlap([]), [])

    def test_spans_made_by_dice(self):
        dice = random.Random(3)
        for _ in range(200):
            spans = [self.dice_span(dice) for _ in range(dice.randrange(12))]
            pieces = without_overlap(spans)
            covered = {minute for span in spans for minute in range(span.start, span.end)}
            self.assertEqual(sum(piece.end - piece.start for piece in pieces), len(covered))
            self.assertTrue(all(piece.end <= following.start for piece, following in pairwise(pieces)))

    def dice_span(self, dice):
        start = dice.randrange(200)
        return Span(start, start + dice.randrange(60), dice.randrange(4), object())


class Clock(Weeks):
    def test_a_focus_in_a_task_in_a_habit(self):
        self.at("2026-12-22T20:00")
        job = self.habit("Job", since="2026-12-01", time="09:00", minutes=480)
        self.cal.set_occurrence(job, "2026-12-22", {"state": "done"}, "you")
        self.task("2026-12-22", "10:00", plan=60, real=40, where=self.add_list())
        self.save()
        sums = numbers.page(self.cal)["where"]["sums"]
        real_of_this_week = {group: weeks[-1][1] for group, weeks in sums.items()}
        at_places = [real for group, real in real_of_this_week.items() if group.startswith("place:")]
        in_lists = [real for group, real in real_of_this_week.items() if not group.startswith("place:")]
        self.assertEqual(sum(in_lists), 480)  # eight hours of the job, and not 8 h 40 min
        self.assertEqual(sorted(in_lists), [40, 440])
        self.assertEqual(sum(at_places), 480)

    def test_the_night_when_the_clock_goes_back(self):
        self.focus_of_a_night("2026-10-25", "2026-10-26", 210)

    def test_the_night_when_the_clock_goes_forward(self):
        self.focus_of_a_night("2026-03-29", "2026-03-30", 90)

    def focus_of_a_night(self, day, next_day, minutes):
        """A focus from 02:30 to 05:00: the clock changes between."""
        self.at(f"{day}T12:00")
        self.cal.focus_add({"title": "Night", "start": f"{day}T02:30", "end": f"{day}T05:00"}, "you")
        page = numbers.page(self.cal)
        self.assertEqual(page["day"]["focus"], minutes)
        self.assertEqual(sum(focus for _weekday, _hour, _group, focus, *_ in page["hours"]), minutes)
        behind = rows_behind(Facts(self.cal), {"measure": "focus", "from": day, "to": next_day})
        self.assertEqual((behind["total"], behind["count"]), (minutes, 1))

    def test_the_days_around_the_change_are_whole(self):
        self.at("2026-11-02T10:00")
        for day in clock.days(date(2026, 10, 19), date(2026, 11, 2)):
            self.task(day, "10:00", real=30)
        self.save()
        page = numbers.page(self.cal)
        self.assertEqual([focus for _day, _tasks, focus, *_ in page["year"]], [30] * 14)
        self.assertEqual({(hour, focus) for _weekday, hour, _group, focus, *_ in page["hours"]}, {(10, 60)})

    def test_midnight(self):
        self.focus("2026-12-22", "23:30", 60)
        self.save()
        hours = numbers.page(self.cal)["hours"]
        self.assertEqual(
            sorted((weekday, hour, focus) for weekday, hour, _group, focus, *_ in hours), [(1, 23, 30), (2, 0, 30)]
        )

    def test_after_midnight_the_time_belongs_to_the_place_of_the_next_day(self):
        studio, home = self.place("Studio"), self.place("Home")
        self.at_place("2026-12-21", ["00:00", home], ["12:00", studio])
        self.at_place("2026-12-22", ["00:00", home], ["12:00", studio])
        self.task("2026-12-21", "23:00", plan=150)
        self.save()
        sums = numbers.page(self.cal)["where"]["sums"]
        at_places = {group: weeks[-1] for group, weeks in sums.items() if group.startswith("place:")}
        self.assertEqual(at_places, {f"place:{studio}": [60, 60], f"place:{home}": [90, 90]})

    def test_three_years_are_quick(self):
        dice_weeks(self, random.Random(5), 156)
        self.save()
        numbers.page(self.cal)
        self.assertLess(min(self.seconds_of_a_page() for _ in range(3)), 0.5)

    def seconds_of_a_page(self):
        begin = time.perf_counter()
        numbers.page(self.cal)
        return time.perf_counter() - begin


if __name__ == "__main__":
    unittest.main()

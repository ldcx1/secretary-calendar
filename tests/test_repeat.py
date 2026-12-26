"""Repeats: known examples, and a comparison with python-dateutil if it is there."""

import random
import unittest
from datetime import date, datetime, timedelta

from core import repeat
from core.clock import Wrong

try:
    from dateutil.rrule import rrulestr
except ImportError:
    rrulestr = None


class Known(unittest.TestCase):
    def days(self, rule, first, start, end):
        found = repeat.dates(rule, date.fromisoformat(first), date.fromisoformat(start), date.fromisoformat(end))
        return [str(day) for day in found]

    def test_weekly(self):
        self.assertEqual(
            self.days("FREQ=WEEKLY;BYDAY=MO,WE", "2026-12-21", "2026-12-21", "2027-01-01"),
            ["2026-12-21", "2026-12-23", "2026-12-28", "2026-12-30"],
        )

    def test_every_second_week_from_far_away(self):
        self.assertEqual(
            self.days("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU", "2020-01-07", "2026-12-20", "2027-01-20"),
            ["2026-12-29", "2027-01-12"],
        )

    def test_last_friday(self):
        self.assertEqual(
            self.days("FREQ=MONTHLY;BYDAY=-1FR", "2026-11-27", "2026-11-01", "2027-02-01"),
            ["2026-11-27", "2026-12-25", "2027-01-29"],
        )

    def test_day_31_skips_short_months(self):
        self.assertEqual(
            self.days("FREQ=MONTHLY", "2027-01-31", "2027-01-01", "2027-06-01"),
            ["2027-01-31", "2027-03-31", "2027-05-31"],
        )

    def test_leap_day(self):
        self.assertEqual(
            self.days("FREQ=YEARLY", "2024-02-29", "2024-01-01", "2033-01-01"),
            ["2024-02-29", "2028-02-29", "2032-02-29"],
        )

    def test_first_day_counts_when_the_rule_does_not_name_it(self):
        self.assertEqual(
            self.days("FREQ=WEEKLY;BYDAY=MO;COUNT=3", "2026-12-23", "2026-12-01", "2027-02-01"),
            ["2026-12-23", "2026-12-28", "2027-01-04"],
        )

    def test_until_is_a_day_of_the_repeat(self):
        self.assertEqual(
            self.days("FREQ=DAILY;UNTIL=20261225", "2026-12-23", "2026-12-01", "2027-02-01"),
            ["2026-12-23", "2026-12-24", "2026-12-25"],
        )

    def test_a_day_that_never_comes_ends(self):
        self.assertEqual(self.days("FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30", "2026-03-01", "2027-01-01", "2028-01-01"), [])

    def test_refused(self):
        for bad in (
            "",
            "FREQ=HOURLY",
            "FREQ=DAILY;INTERVAL=0",
            "FREQ=WEEKLY;BYDAY=2MO",
            "FREQ=DAILY;BYHOUR=3",
            "nonsense",
            "FREQ=DAILY;COUNT=x",
            "FREQ=MONTHLY;BYMONTHDAY=40",
        ):
            with self.assertRaises(Wrong, msg=bad):
                repeat.read(bad)

    def test_split_keeps_the_number(self):
        before, after = repeat.split("FREQ=DAILY;COUNT=10", date(2026, 12, 1), date(2026, 12, 4))
        self.assertEqual((before, after), ("FREQ=DAILY;UNTIL=20261203", "FREQ=DAILY;COUNT=7"))

    def test_shift(self):
        self.assertEqual(repeat.shift("FREQ=WEEKLY;BYDAY=MO,SU", 1), "FREQ=WEEKLY;BYDAY=MO,TU")
        self.assertIsNone(repeat.shift("FREQ=MONTHLY;BYDAY=2MO", 1))


def random_rule(dice):
    freq = dice.choice(repeat.FREQ)
    has_months = freq in ("MONTHLY", "YEARLY")
    rule = [f"FREQ={freq}"]
    if dice.random() < 0.5:
        rule.append(f"INTERVAL={dice.randint(1, 5)}")
    if has_months and dice.random() < 0.4:
        months = sorted(dice.sample(range(1, 13), dice.randint(1, 3)))
        rule.append("BYMONTH=" + ",".join(map(str, months)))
    kind_of_days = dice.random()
    if kind_of_days < 0.4:
        position = dice.choice(("", "1", "2", "-1")) if has_months else ""
        weekdays = dice.sample(repeat.DAYS, dice.randint(1, 4))
        rule.append("BYDAY=" + ",".join(position + weekday for weekday in weekdays))
        has_bysetpos = freq == "MONTHLY" and len(rule) > 2 and dice.random() < 0.3
        if has_bysetpos:
            rule.append("BYSETPOS=" + dice.choice(("1", "-1", "2")))
    elif kind_of_days < 0.7 and has_months:
        rule.append("BYMONTHDAY=" + ",".join(map(str, dice.sample([1, 5, 15, 28, 31, -1], 2))))
    if dice.random() < 0.3:
        rule.append(f"COUNT={dice.randint(1, 30)}")
    elif dice.random() < 0.3:
        rule.append("UNTIL=20271015")
    return ";".join(rule)


@unittest.skipUnless(rrulestr, "python-dateutil is not there")
class Compared(unittest.TestCase):
    def test_a_thousand_rules(self):
        dice = random.Random(7)
        for _ in range(1000):
            text = random_rule(dice)
            first = date(2025, 1, 1) + timedelta(days=dice.randint(0, 700))
            theirs = rrulestr("RRULE:" + text, dtstart=datetime(first.year, first.month, first.day))
            moments = theirs.between(datetime(2024, 1, 1), datetime(2031, 1, 1), inc=True)
            all_days = [moment.date() for moment in moments]
            # They leave out a first day that the rule does not name. RFC 5545 counts it, and so does the calendar.
            rule_names_first_day = all_days[:1] == [first]
            if not rule_names_first_day:
                continue
            start = first + timedelta(days=dice.choice((0, 40, 400)))
            end = start + timedelta(days=dice.choice((10, 90, 500)))
            want = [day for day in all_days if start <= day < end]
            self.assertEqual(
                repeat.dates(text, first, start, end), want, f"{text} from {first}, asked {start} to {end}"
            )

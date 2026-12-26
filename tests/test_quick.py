"""One line of plain words. "Now" is Thursday 24 December 2026, 10:20."""

import unittest
from datetime import datetime

from core import quick

NOW = datetime(2026, 12, 24, 10, 20)
LINES = (
    # the words, the title, the day in December, the time, the length
    ("call Ana tomorrow 14:37 for 20 min", "call Ana", 25, "14:37", 20),
    ("call Thursday 14:00", "call", 24, "14:00", None),
    ("call Thursday 9:00", "call", 31, "09:00", None),  # 9:00 is over on this Thursday
    ("call at 9", "call", 25, "09:00", None),
    ("dinner tonight at 8", "dinner", 24, "20:00", None),
    ("film tonight 7:30", "film", 24, "19:30", None),
    ("film tonight 20:15", "film", 24, "20:15", None),
    ("medicine tonight at 8am", "medicine", 24, "08:00", None),
    ("thesis for 1:30 tomorrow", "thesis", 25, None, 90),
    ("table tomorrow for 19:30", "table for", 25, "19:30", None),
    ("work from 2 to 4pm", "work", 24, "14:00", 120),
    ("wash the car this weekend", "wash the car", 26, None, None),
    ("dentist tomorrow at 1437", "dentist", 25, "14:37", None),
    ("stretch for 3 min", "stretch", None, None, 3),
    ("buy 2 m of cable", "buy 2 m of cable", None, None, None),
    ("dentist 15.30", "dentist", 24, "15:30", None),  # a dot can be a time or a number
    ("dentist at 9.47", "dentist", 25, "09:47", None),
    ("tomorrow 9.30 dentist", "dentist", 25, "09:30", None),
    ("work 13.00-14.30", "work", 24, "13:00", 90),
    ("try version 3.14", "try version 3.14", None, None, None),
    ("install Python 3.14 tomorrow", "install Python 3.14", 25, None, None),
    ("read chapter 12.30", "read chapter 12.30", None, None, None),
    ("pay 12.50 for the frame", "pay 12.50 for the frame", None, None, None),
    ("lunch at noon", "lunch", 24, "12:00", None),
    ("call in 20 minutes", "call", 24, "10:40", None),
    ("call in 14 hours", "call", 25, "00:20", None),
    ("post in 2 days", "post", 26, None, None),
    ("plan next week", "plan", 28, None, None),  # its Monday
    ("backup every 0 days", "backup every 0 days", None, None, None),
)
OTHER_DAYS = (
    ("post in 2 weeks", "2027-01-07"),
    ("post in 2 months", "2027-02-24"),
    ("trip on 3.1.", "2027-01-03"),
    ("trip 28/12", "2026-12-28"),
    ("dentist on Dec 28", "2026-12-28"),
    ("party 29 February", "2028-02-29"),
)
REPEATS = (
    # the words, the first day, the rule
    ("swim every Monday and Thursday 19:00", "2026-12-24", "FREQ=WEEKLY;BYDAY=MO,TH"),
    ("swim every Mon, Wed 9:00", "2026-12-28", "FREQ=WEEKLY;BYDAY=MO,WE"),
    ("lunch every other Friday", "2026-12-25", "FREQ=WEEKLY;INTERVAL=2;BYDAY=FR"),
    ("stand-up every weekday 9:00", "2026-12-25", "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"),
    ("water the plants every 3 days", "2026-12-24", "FREQ=DAILY;INTERVAL=3"),
    ("review daily", "2026-12-24", "FREQ=DAILY"),
    ("pay taxes yearly on 5 May", "2027-05-05", "FREQ=YEARLY"),
)


class Quick(unittest.TestCase):
    def test_lines(self):
        for text, title, day, time, minutes in LINES:
            with self.subTest(text):
                found = quick.read(text, NOW)
                date = day and f"2026-12-{day}"
                self.assertEqual(
                    (found["title"], found["day"], found["time"], found["minutes"]), (title, date, time, minutes)
                )

    def test_days_in_other_months(self):
        for text, day in OTHER_DAYS:
            with self.subTest(text):
                self.assertEqual(quick.read(text, NOW)["day"], day)

    def test_repeats(self):
        for text, day, rule in REPEATS:
            with self.subTest(text):
                found = quick.read(text, NOW)
                self.assertEqual((found["day"], found["rrule"]), (day, rule))

    def test_a_piece_that_you_switch_off_is_text(self):
        found = quick.read("dinner tonight at 8", NOW, off=["tonight"])
        self.assertEqual((found["title"], found["day"], found["time"]), ("dinner tonight", "2026-12-25", "08:00"))

    def test_the_event_mark_after_a_length(self):
        for text in ("party 45m !event", "party 1h 30 !event"):
            with self.subTest(text):
                found = quick.read(text, NOW)
                self.assertEqual((found["title"], found["kind"]), ("party", "event"))

    def test_a_day_of_the_month(self):
        for text, title, day, rule in (
            ("pay rent every month on the 1st", "pay rent", "2027-01-01", "FREQ=MONTHLY"),
            ("count the till every month on the 31st 18:00", "count the till", "2026-12-31", "FREQ=MONTHLY"),
            ("read the meter every 2 months on the 5th", "read the meter", "2027-01-05", "FREQ=MONTHLY;INTERVAL=2"),
            ("backup monthly on the 24th 9:00", "backup", "2027-01-24", "FREQ=MONTHLY"),
            ("clean every week on the 2nd floor", "clean on the 2nd floor", "2026-12-24", "FREQ=WEEKLY"),
            ("nap every month on the 32nd", "nap every month on the 32nd", None, None),
        ):
            with self.subTest(text):
                found = quick.read(text, NOW)
                self.assertEqual((found["title"], found["day"], found["rrule"]), (title, day, rule))

    def test_a_letter_that_only_looks_like_one_of_ours(self):
        for text in ("call frı", "call every ſunday", "call 5 ſept", "call !hıgh"):
            with self.subTest(text):
                self.assertEqual(quick.read(text, NOW)["title"], text)


if __name__ == "__main__":
    unittest.main()

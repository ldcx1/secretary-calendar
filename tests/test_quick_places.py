"""Where you will be, in plain words. It is Thursday, 24 December 2026."""

import unittest
from datetime import datetime

from core import quick_places

NOW = datetime(2026, 12, 24, 10, 20)
PLACES = [{"id": "home", "name": "Home"}, {"id": "studio", "name": "Studio"}, {"id": "lake", "name": "Lake house"}]
WORKDAYS = [0, 1, 2, 3, 4]


def read(text):
    return quick_places.read(text, NOW, PLACES)


class Words(unittest.TestCase):
    def test_the_days(self):
        cases = {
            "home 3 to 17 January": ("home", "2027-01-03", "2027-01-17"),
            "I am at home from 3 to 17 january": ("home", "2027-01-03", "2027-01-17"),
            "home jan 3 to 17": ("home", "2027-01-03", "2027-01-17"),
            "Lake house 14 jan to 2 feb": ("lake", "2027-01-14", "2027-02-02"),
            "at the lake house from 14.1. to 28.1.": ("lake", "2027-01-14", "2027-01-28"),
            "studio 2027-02-01 to 2027-02-05": ("studio", "2027-02-01", "2027-02-05"),
            "lake house 28 december to 3 january": ("lake", "2026-12-28", "2027-01-03"),
            "studio in august": ("studio", "2027-08-01", "2027-08-31"),
            "home for 3 weeks from 1 august": ("home", "2027-08-01", "2027-08-21"),
            "home from tomorrow to sunday": ("home", "2026-12-25", "2026-12-27"),
            "home next week": ("home", "2026-12-28", "2027-01-03"),
            "home until 3 january": ("home", "2026-12-24", "2027-01-03"),
            "studio this weekend": ("studio", "2026-12-26", "2026-12-27"),
            "home friday": ("home", "2026-12-25", "2026-12-25"),
            "home": ("home", None, None),
            "3 to 17 january": (None, "2027-01-03", "2027-01-17"),
        }
        for text, wanted in cases.items():
            with self.subTest(text=text):
                found = read(text)
                self.assertEqual((found["place"], found["first"], found["last"]), wanted)
                self.assertEqual((found["hours"], found["weekdays"], found["unknown"]), (None, None, None))

    def test_the_hours_and_the_days_of_the_week(self):
        cases = {
            "studio 11 to 19 mon to fri from 4 january for 3 weeks": ("2027-01-22", ["11:00", "19:00"], WORKDAYS),
            "home thursday until 14:00": ("2026-12-24", ["00:00", "14:00"], None),
            "home tomorrow from 15:00": ("2026-12-25", ["15:00", "24:00"], None),
            "studio every tuesday 9 to 17 for 4 weeks": ("2027-01-19", ["09:00", "17:00"], [1]),
            "studio mondays and wednesdays 9 to 5pm until 31 january": ("2027-01-27", ["09:00", "17:00"], [0, 2]),
            "studio 9am to 5pm tomorrow": ("2026-12-25", ["09:00", "17:00"], None),
            "home on weekdays until 14:00 for 2 weeks": ("2027-01-06", ["00:00", "14:00"], WORKDAYS),
        }
        for text, wanted in cases.items():
            with self.subTest(text=text):
                found = read(text)
                self.assertEqual((found["last"], found["hours"], found["weekdays"]), wanted)

    def test_no_place_and_a_place_that_is_not_there(self):
        self.assertTrue(read("away 3 to 17 august")["is_no_place"])
        self.assertEqual(read("Porto 5-9 january")["new_place"], "Porto")
        self.assertFalse(read("Porto 5-9 january")["is_no_place"])

    def test_words_that_mean_nothing_do_not_stop_it(self):
        for text in ("", "   ", "0 to 0 january", "home 31 february", "for 0 weeks", "99 to 12", "a" * 5000):
            with self.subTest(text=text[:20]):
                self.assertIsNone(read(text)["last"])

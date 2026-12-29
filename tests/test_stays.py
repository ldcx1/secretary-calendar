"""Places that differ for some time: stays, one day on top of them, and how the layers lie on each other."""

import sqlite3

from core import api, clock, day_parts, propose, tools
from core.calendar import Calendar
from core.clock import Wrong
from tests.base import Case

ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
WORKDAYS = [0, 1, 2, 3, 4]
USUAL = "H/09 O/17 H"


class StaysCase(Case):
    """The normal week: from Monday to Friday in the office from 9 to 17, and for the rest at home."""

    def setUp(self):
        super().setUp()
        self.home, self.office, self.lake = self.place("Home"), self.place("Office", "blue"), self.place("Lake", "cyan")
        workday = [["00:00", self.home], ["09:00", self.office], ["17:00", self.home]]
        self.cal.set_week([workday] * 5 + [[["00:00", self.home]]] * 2, "2026-01-05", "you")

    def words(self, start, end=None):
        """{day: "H/09 O/17 H"} for the days from start to end."""
        letters = {self.home: "H", self.office: "O", self.lake: "L", None: "-"}
        first, last = clock.to_day(start), clock.to_day(end or start)
        found = {}
        for day, entry in self.cal.places(first, last + clock.timedelta(days=1)).items():
            parts = [(begin.removesuffix(":00"), letters[place]) for begin, place in entry["parts"]]
            found[day.removeprefix("2026-").removeprefix("2027-")] = "".join(
                f"/{begin} {place}" for begin, place in parts
            ).removeprefix("/00 ")
        return found

    def on(self, day):
        return next(iter(self.words(day).values()))

    def stay(self, place, first, last, **more):
        return self.cal.put_stay({"place": place, "first": first, "last": last, **more}, "you")["id"]

    def undo(self):
        self.cal.undo(self.cal.store.changes(1)[0]["id"], "you")

    def office_later(self, first, last):
        """From Monday to Friday in the office from 11 to 19."""
        return self.stay(self.office, first, last, hours=["11:00", "19:00"], weekdays=WORKDAYS)

    def titles(self):
        return [change["title"] for change in self.cal.store.changes(3)]


class Layers(StaysCase):
    def test_a_trip_over_new_year(self):
        self.stay(self.lake, "2026-12-30", "2027-01-02")
        self.assertEqual(
            self.words("2026-12-29", "2027-01-04"),
            {
                "12-29": "H/09 O/17 H",
                "12-30": "L",
                "12-31": "L",
                "01-01": "L",
                "01-02": "L",
                "01-03": "H",
                "01-04": "H/09 O/17 H",
            },
        )

    def test_a_day_without_a_place_on_purpose_has_a_word(self):
        self.stay(None, "2026-12-28", "2026-12-29", name="Summer holiday")
        self.stay(None, "2026-12-30", "2026-12-31")
        self.cal.set_places(["2027-01-01"], [], "you")
        self.stay(None, "2027-01-02", "2027-01-03", hours=["10:00", "12:00"])
        days = self.cal.places(clock.to_day("2026-12-27"), clock.to_day("2027-01-03"))
        words = ["Summer holiday", "Summer holiday", "Away", "Away", "Away", None]
        self.assertEqual([day.get("away") for day in days.values()], [None, *words])

    def test_some_weeks_with_other_hours(self):
        self.stay(self.office, "2027-01-04", "2027-01-22", hours=["11:00", "19:00"], weekdays=WORKDAYS)
        self.assertEqual(self.on("2027-01-01"), "H/09 O/17 H")
        self.assertEqual(self.on("2027-01-04"), "H/11 O/19 H")
        self.assertEqual(self.on("2027-01-09"), "H")
        self.assertEqual(self.on("2027-01-22"), "H/11 O/19 H")
        self.assertEqual(self.on("2027-01-25"), "H/09 O/17 H")

    def test_a_week_with_other_hours_gets_longer(self):
        """More days in the same week have the same hours. From the second week on, the first one repeats."""
        key = self.stay(self.office, "2027-01-04", "2027-01-05", hours=["11:00", "19:00"])
        self.assertEqual(self.on("2027-01-06"), "H/09 O/17 H")
        self.cal.put_stay({"id": key, "last": "2027-01-06"}, "you")
        self.assertEqual(self.on("2027-01-06"), "H/11 O/19 H")
        self.cal.put_stay({"id": key, "last": "2027-01-20"}, "you")
        self.assertEqual(
            [self.on(f"2027-01-{day}") for day in (13, 14, 16, 20)],
            [
                "H/11 O/19 H",
                "H/09 O/17 H",
                "H",
                "H/11 O/19 H",
            ],
        )

    def test_the_shorter_one_is_on_top_in_each_order(self):
        for is_short_first in (True, False):
            with self.subTest(is_short_first=is_short_first):
                times = [("2027-01-04", "2027-01-31", self.office), ("2027-01-09", "2027-01-12", self.lake)]
                ids = [self.stay(place, first, last) for first, last, place in sorted(times, reverse=is_short_first)]
                self.assertEqual([self.on(f"2027-01-{day}") for day in ("08", "09", "12", "13")], ["O", "L", "L", "O"])
                for key in ids:
                    self.cal.drop_stay(key, "you")

    def test_two_of_the_same_length_overlap(self):
        self.stay(self.office, "2027-01-09", "2027-01-12")
        self.stay(self.lake, "2027-01-11", "2027-01-14")
        self.assertEqual([self.on(f"2027-01-{day}") for day in (10, 11, 12, 14)], ["O", "L", "L", "L"])

    def test_a_day_of_its_own_stays_on_top(self):
        self.cal.set_places(["2027-01-10"], [["00:00", self.home], ["12:00", self.office]], "you")
        key = self.stay(self.lake, "2027-01-08", "2027-01-12")
        self.assertEqual(self.on("2027-01-10"), "H/12 O")
        self.assertEqual([day["day"] for day in self.cal.stay(key)["days"]], ["2027-01-10"])
        self.cal.put_stay({"id": key, "clear": ["2027-01-10"]}, "you")
        self.assertEqual(self.on("2027-01-10"), "L")
        self.undo()
        self.assertEqual(self.on("2027-01-10"), "H/12 O")

    def test_what_is_below_comes_back(self):
        other = self.stay(self.office, "2027-01-04", "2027-01-31", hours=["11:00", "19:00"], weekdays=WORKDAYS)
        key = self.stay(self.lake, "2027-01-11", "2027-01-15")
        self.cal.put_stay({"id": key, "first": "2027-01-13", "last": "2027-01-14"}, "you")
        self.assertEqual(
            self.words("2027-01-12", "2027-01-15"),
            {
                "01-12": "H/11 O/19 H",
                "01-13": "L",
                "01-14": "L",
                "01-15": "H/11 O/19 H",
            },
        )
        self.cal.drop_stay(key, "you")
        self.cal.drop_stay(other, "you")
        self.assertEqual(self.on("2027-01-13"), "H/09 O/17 H")

    def test_the_hour_of_the_way(self):
        self.stay(self.lake, "2027-01-08", "2027-01-10", begin="16:00", end="20:00")
        self.assertEqual(
            self.words("2027-01-08", "2027-01-10"), {"01-08": "H/09 O/16 L", "01-09": "L", "01-10": "L/20 H"}
        )

    def test_the_hours_lie_on_what_is_below_now(self):
        """A short trip lies on the first week when the hours are planned. Later weeks do not have it, and neither has
        the first week when the trip is gone."""
        trip = self.stay(self.lake, "2027-01-04", "2027-01-06")
        self.office_later("2027-01-04", "2027-01-22")
        self.assertEqual([self.on(f"2027-01-{day}") for day in ("05", "07", "11")], ["L", *["H/11 O/19 H"] * 2])
        self.cal.drop_stay(trip, "you")
        self.assertEqual(self.on("2027-01-05"), "H/11 O/19 H")
        self.stay(self.lake, "2027-01-01", "2027-01-31")
        self.assertEqual(self.on("2027-01-11"), "L/11 O/19 L")

    def test_the_hours_lie_on_a_new_normal_week(self):
        self.office_later("2027-01-04", "2027-01-22")
        self.cal.set_week([[["00:00", self.lake]]] * 7, "2027-01-11", "you")
        self.assertEqual((self.on("2027-01-08"), self.on("2027-01-11")), ("H/11 O/19 H", "L/11 O/19 L"))

    def test_the_newest_of_two_stays_the_newest(self):
        old = self.stay(self.office, "2027-01-04", "2027-01-08")
        self.cal.drop_stay(old, "you")
        removed = self.cal.store.changes(1)[0]["id"]
        new = self.stay(self.lake, "2027-01-04", "2027-01-08")
        self.cal.undo(removed, "you")
        self.assertEqual(self.on("2027-01-05"), "L")
        self.cal.put_stay({"id": new, "name": "Holiday"}, "you")
        self.assertEqual(self.on("2027-01-05"), "L")

    def test_no_place_on_purpose(self):
        self.stay(None, "2027-01-04", "2027-01-05")
        self.assertEqual(self.words("2027-01-04", "2027-01-06"), {"01-04": "-", "01-05": "-", "01-06": "H/09 O/17 H"})

    def test_days_when_the_clock_changes(self):
        """In Athens the clock leaves out 03:00 on 28 March 2027, and has it two times on 31 October."""
        self.habit("Swim", time="03:30", minutes=60, places=[self.lake], goal={"kind": "days", "days": ALL_DAYS})
        for first, day, last in (
            ("2027-03-27", "2027-03-28", "2027-03-29"),
            ("2027-10-30", "2027-10-31", "2027-11-01"),
        ):
            self.stay(self.lake, first, last)
            blocks = self.cal.range(day, last)["blocks"]
            self.assertEqual((self.on(day), [block["wrong_place"] for block in blocks]), ("L", [False]))

    def test_more_than_a_year(self):
        self.stay(self.lake, "2027-01-01", "2028-02-04")
        self.assertEqual(len([word for word in self.words("2027-01-01", "2028-02-05").values() if word == "L"]), 400)


class OneDay(StaysCase):
    def test_be_at_a_place_until_an_hour(self):
        self.cal.be_at({"place": self.home, "first": "2026-12-24", "hours": ["00:00", "14:00"]}, "you")
        self.assertEqual(self.on("2026-12-24"), "H/14 O/17 H")
        self.assertEqual(self.on("2026-12-25"), "H/09 O/17 H")

    def test_it_lies_on_what_you_see(self):
        self.stay(self.lake, "2026-12-23", "2026-12-27")
        self.cal.be_at({"place": self.office, "first": "2026-12-24", "hours": ["10:00", "12:00"]}, "you")
        self.assertEqual(self.on("2026-12-24"), "L/10 O/12 L")

    def test_the_hours_of_a_place_move(self):
        cases = (
            ("H/9 O/17 H", "O", 11, 19, "H/11 O/19 H"),
            ("O", "O", 11, 19, "H/11 O/19 H"),
            ("O/17 H", "O", 11, 19, "H/11 O/19 H"),
            ("H/9 O/17 H", "H", 0, 14, "H/14 O/17 H"),
            ("H", "L", 10, 12, "H/10 L/12 H"),
            ("H/9 O/17 H", None, 12, 13, "H/9 O/12 -/13 O/17 H"),
            ("-", "O", 9, 17, "-/9 O/17 -"),
        )
        for before, place, begin, end, after in cases:
            with self.subTest(before=before, place=place, begin=begin):
                new = day_parts.at_place(_parts(before), place, begin * 60, end * 60, home="H")
                self.assertEqual(new, _parts(after))


def _parts(words):
    """ "H/9 O/17 H": Home from midnight, the office from 9, and home from 17."""
    found = []
    for number, piece in enumerate(words.split("/")):
        hour, place = piece.split() if number else ("0", piece)
        found.append([f"{int(hour):02}:00", None if place == "-" else place])
    return found


class Changes(StaysCase):
    def test_a_name_changes_only_the_name(self):
        key = self.stay(self.office, "2027-01-04", "2027-01-08", hours=["11:00", "19:00"], weekdays=[0, 2])
        self.cal.set_places(["2027-01-06"], [["00:00", self.lake]], "you")
        self.cal.put_stay({"id": key, "name": "Late days"}, "you")
        self.cal.put_stay({"id": key, "clear": ["2027-01-06"]}, "you")
        self.assertEqual([self.on(f"2027-01-0{day}") for day in (4, 5, 6)], ["H/11 O/19 H", USUAL, "H/11 O/19 H"])

    def test_what_a_change_does_not_say_stays(self):
        cases = (
            ({"hours": ["12:00", "20:00"]}, "H/12 O/20 H", "H"),
            ({"weekdays": [1, 5]}, "H/11 O/19 H", "H/11 O/19 H"),
            ({"place": self.lake}, "H/09 O/11 L/19 H", "H"),
            ({"hours": None}, "O", "H"),
        )
        for change, tuesday, saturday in cases:
            with self.subTest(change=change):
                key = self.office_later("2027-01-04", "2027-01-22")
                self.cal.put_stay({"id": key, **change}, "you")
                self.assertEqual((self.on("2027-01-05"), self.on("2027-01-09")), (tuesday, saturday))
                self.cal.drop_stay(key, "you")

    def test_only_the_days_that_you_chose_get_hours(self):
        """Two days at the lake, then "only some hours": it is for these two days of the week, also when it goes on."""
        key = self.stay(self.lake, "2027-01-05", "2027-01-06")
        self.cal.put_stay({"id": key, "hours": ["09:00", "17:00"]}, "you")
        self.cal.put_stay({"id": key, "last": "2027-01-13"}, "you")
        self.assertEqual(
            [self.on(f"2027-01-{day}") for day in ("06", "07", "13")], ["H/09 L/17 H", USUAL, "H/09 L/17 H"]
        )

    def test_a_stay_that_moves_takes_its_days_of_the_week_with_it(self):
        key = self.stay(self.lake, "2027-01-08", "2027-01-22", weekdays=[4])
        self.cal.put_stay({"id": key, "first": "2027-01-09", "last": "2027-01-23"}, "you")
        self.assertEqual([self.on(f"2027-01-{day}") for day in ("08", "09", "15", "23")], [USUAL, "L", USUAL, "L"])

    def test_a_weekend_gets_longer(self):
        key = self.stay(self.lake, "2027-01-09", "2027-01-10", weekdays=[5, 6])
        self.cal.put_stay({"id": key, "last": "2027-01-11"}, "you")
        self.assertEqual((self.on("2027-01-11"), self.on("2027-01-12")), ("L", USUAL))
        self.cal.put_stay({"id": key, "first": "2027-01-08"}, "you")
        self.assertEqual((self.on("2027-01-07"), self.on("2027-01-08")), (USUAL, "L"))

    def test_the_hours_of_two_days_go_when_it_is_one(self):
        key = self.stay(self.lake, "2027-01-08", "2027-01-10", begin="16:00", end="10:00")
        self.cal.put_stay({"id": key, "last": "2027-01-08"}, "you")
        self.assertEqual(self.on("2027-01-08"), "L")

    def test_each_change_has_a_name_and_an_undo(self):
        key = self.stay(self.lake, "2027-01-14", "2027-01-28")
        self.cal.put_stay({"id": key, "last": "2027-02-02"}, "you")
        self.cal.drop_stay(key, "you")
        self.assertEqual(
            self.titles(),
            [
                "Remove places: Lake, 14 January to 2 February 2027",
                "Places: Lake, 14 January to 2 February 2027",
                "Places: Lake, 14 to 28 January 2027",
            ],
        )
        self.undo()
        self.assertEqual((self.on("2027-02-02"), self.on("2027-02-03")), ("L", "H/09 O/17 H"))

    def test_the_year_stands_in_the_words_when_it_is_another_one(self):
        cases = (
            ("2026-12-27", "2026-12-30", "27 to 30 December"),
            ("2026-12-30", "2027-01-02", "30 December to 2 January 2027"),
            ("2027-01-01", "2028-02-05", "1 January 2027 to 5 February 2028"),
        )
        for first, last, words in cases:
            with self.subTest(first=first):
                self.stay(self.lake, first, last)
                self.assertEqual(self.titles()[0], f"Places: Lake, {words}")

    def test_a_place_that_is_removed_takes_its_stays_with_it(self):
        self.stay(self.lake, "2027-01-04", "2027-01-05")
        self.stay(self.lake, "2027-01-18", "2027-01-19", hours=["11:00", "19:00"])
        self.office_later("2027-01-11", "2027-01-15")
        self.cal.drop_simple("place", self.lake, "you")
        self.assertEqual((self.on("2027-01-04"), self.on("2027-01-18")), (USUAL, USUAL))
        self.assertEqual(len(self.cal.planned_places()["stays"]), 1)
        self.undo()
        self.assertEqual((self.on("2027-01-04"), self.on("2027-01-18")), ("L", "H/09 O/11 L/19 H"))

    def test_a_trip_does_not_come_back_without_its_place(self):
        self.cal.drop_stay(self.stay(self.lake, "2027-01-04", "2027-01-05"), "you")
        removed = self.cal.store.changes(1)[0]["id"]
        self.cal.drop_simple("place", self.lake, "you")
        with self.assertRaisesRegex(Wrong, "a place is missing"):
            self.cal.undo(removed, "you")
        self.assertEqual(self.on("2027-01-04"), USUAL)
        self.undo()
        self.cal.undo(removed, "you")
        self.assertEqual(self.on("2027-01-04"), "L")

    def test_a_place_that_is_in_use_does_not_go_with_an_undo(self):
        pier = self.place("Pier")
        made = self.cal.store.changes(1)[0]["id"]
        self.stay(pier, "2027-01-04", "2027-01-05")
        with self.assertRaisesRegex(Wrong, "a place is missing"):
            self.cal.undo(made, "you")

    def test_a_row_without_its_days_stops_nothing(self):
        with self.cal.store.change("you", "Broken") as change:
            change.put("stay", {"id": "a" * 12, "name": "Half"})
        self.stay(self.lake, "2027-01-04", "2027-01-05")
        self.assertEqual(len(self.cal.planned_places()["stays"]), 1)
        self.cal.drop_simple("place", self.lake, "you")
        self.assertEqual(self.cal.planned_places()["stays"], [])
        with self.assertRaisesRegex(Wrong, "not there any more"):
            self.cal.put_stay({"id": "a" * 12, "name": "Whole"}, "you")

    def test_what_is_not_possible(self):
        cases = (
            ({"first": "2027-01-05", "last": "2027-01-04"}, "before the first"),
            ({"first": "2027-01-05"}, "day"),
            ({"first": "2027-01-04", "last": "2027-01-05", "weekdays": [6]}, "none of these days"),
            ({"first": "2027-01-04", "last": "2027-01-05", "hours": ["12:00", "12:00"]}, "last hour"),
            ({"first": "2027-01-04", "last": "2027-01-04", "begin": "12:00", "end": "09:00"}, "last hour"),
            ({"first": "2027-01-04", "last": "2027-01-05", "place": "nowhere"}, "does not exist"),
            ({"first": "2027-01-04", "last": "2027-01-05", "week": [[]]}, "seven days"),
            ({"first": "2027-01-04", "last": "2027-01-05", "week": [5] * 7}, "a day of the week"),
            ({"first": "2027-01-04", "last": "2027-01-05", "week": [[5]] * 7}, "the parts of a day"),
            ({"first": "2027-01-04", "last": "2027-01-05", "hours": ["11:00"]}, "two times"),
            ({"first": "2027-01-04", "last": "2027-01-05", "weekdays": 3}, "must be a list"),
            ({"first": "2027-01-04", "last": "2027-01-05", "weekdays": [9]}, "a number from 0 to 6"),
            ({"first": "2027-01-04", "last": "2027-01-05", "clear": 5}, "must be a list"),
            ({"first": "2027-01-04", "last": "2027-01-05", "place": ["Lake"]}, "does not exist"),
            ({"id": "gone", "first": "2027-01-04"}, "not there any more"),
            ({"first": "2027-01-01", "last": "2090-01-01"}, "longer than"),
        )
        for data, reason in cases:
            with self.subTest(data=data), self.assertRaisesRegex(Wrong, reason):
                self.cal.put_stay({"place": self.lake, **data}, "you")


class Always(StaysCase):
    def weeks(self):
        return [row["since"] for row in self.cal.store.all("place_week", order="since")]

    def test_a_stay_becomes_the_normal_week(self):
        key = self.office_later("2027-01-06", "2027-01-15")
        answer = api.call(self.cal, "POST", f"/stay/{key}/always")
        self.assertEqual(answer["instead_of"], [])
        self.assertEqual(self.cal.planned_places()["stays"], [])
        self.assertEqual((self.on("2027-03-01"), self.on("2027-03-06")), ("H/11 O/19 H", "H"))
        self.assertEqual(
            (self.on("2027-01-05"), self.on("2027-01-06")), (USUAL, "H/11 O/19 H"), "it began on Wednesday"
        )
        self.undo()
        self.assertEqual((self.on("2027-01-06"), self.on("2027-03-01")), ("H/11 O/19 H", USUAL))

    def test_only_its_days_of_the_week_change(self):
        key = self.stay(self.lake, "2027-01-05", "2027-01-06")
        self.cal.put_stay({"id": key, "hours": ["09:00", "17:00"]}, "you")
        self.cal.make_always(key, "you")
        self.assertEqual(
            [self.on(f"2027-02-0{day}") for day in (1, 2, 3, 4, 6)], [USUAL, *["H/09 L/17 H"] * 2, USUAL, "H"]
        )

    def test_a_trip_of_two_days_gives_only_these_two(self):
        self.cal.make_always(self.stay(self.lake, "2027-03-02", "2027-03-03"), "you")
        self.assertEqual(self.titles()[0], "Each Tue and Wed from 2 March 2027: Lake")
        self.assertEqual([self.on(f"2027-03-{day}") for day in ("08", "09", "10", "11")], [USUAL, "L", "L", USUAL])

    def test_a_later_week_keeps_its_other_days_and_the_answer_names_it(self):
        monday_at_home = [[["00:00", self.home]], *[None] * 6]
        self.assertEqual(self.cal.set_week(monday_at_home, "2027-03-01", "you"), [])
        friday = self.stay(self.lake, "2027-01-08", "2027-01-15", weekdays=[4])
        self.assertEqual(self.cal.make_always(friday, "you"), [])
        self.assertEqual([self.on(f"2027-03-0{day}") for day in (1, 2, 5)], ["H", USUAL, "L"])
        self.assertEqual(self.cal.make_always(self.office_later("2027-01-11", "2027-01-15"), "you"), ["2027-03-01"])
        self.assertEqual(self.on("2027-03-01"), "H/11 O/19 H")
        self.assertEqual(self.weeks(), ["2026-01-05", "2027-01-08", "2027-01-11"], "the one of March says nothing more")

    def test_a_place_is_there_always_in_one_step(self):
        monday = {"place": self.home, "first": "2027-01-04", "weekdays": [0], "always": True}
        answer = api.call(self.cal, "PUT", "/places", {}, monday)
        self.assertEqual((self.on("2027-01-04"), self.on("2027-01-05"), self.on("2027-06-07")), ("H", USUAL, "H"))
        self.assertEqual((answer["instead_of"], self.titles()[0]), ([], "Each Mon from 4 January 2027: Home"))
        later = {"place": self.office, "first": "2027-02-01", "weekdays": WORKDAYS, "hours": ["11:00", "19:00"]}
        api.call(self.cal, "PUT", "/places", {}, {**later, "always": True})
        self.assertEqual((self.on("2027-01-25"), self.on("2027-02-01")), ("H", "H/11 O/19 H"))
        self.assertEqual(self.titles()[0], "Mon to Fri from 1 February 2027: Office 11:00 to 19:00")
        api.call(self.cal, "PUT", "/places", {}, {"place": self.lake, "first": "2027-03-03", "always": True})
        self.assertEqual([self.on(f"2027-03-{day}") for day in ("02", "03", "07", "09")], ["H/11 O/19 H", *["L"] * 3])

    def test_one_day_of_the_normal_week(self):
        """A change of Tuesday leaves Monday alone, also the Monday of a later week."""
        self.cal.set_week([[["00:00", self.home]], *[None] * 6], "2027-01-04", "you")
        self.cal.set_week([None, [["00:00", self.lake]], *[None] * 5], "2026-12-23", "you")
        days = ("2026-12-21", "2026-12-22", "2027-01-04", "2027-01-05")
        self.assertEqual([self.on(day) for day in days], [USUAL, "L", "H", "L"])
        found = api.call(self.cal, "GET", "/week", {"day": "2026-12-23"})
        self.assertEqual([week["since"] for week in found["later"]], ["2027-01-04"])


class AtTheSameMoment(StaysCase):
    """Another program changes the stay between a call and the begin of its change."""

    def before_the_next_change(self, run):
        change = self.cal.store.change

        def change_later(who, title):
            self.cal.store.change = change
            run()
            return change(who, title)

        self.cal.store.change = change_later

    def test_a_name_and_a_new_last_day(self):
        key = self.stay(self.lake, "2027-01-04", "2027-01-05")
        self.before_the_next_change(lambda: self.cal.put_stay({"id": key, "last": "2027-01-06"}, "agent:planner"))
        self.cal.put_stay({"id": key, "name": "Holiday"}, "you")
        stay = self.cal.stored_stay(key)
        self.assertEqual((stay["name"], stay["last"]), ("Holiday", "2027-01-06"))

    def test_what_is_removed_stays_removed(self):
        habit = self.habit("Piano", time="18:00", places=[self.home])
        for late in (
            lambda key: self.cal.put_stay({"id": key, "name": "Holiday"}, "you"),
            lambda key: self.cal.drop_stay(key, "you"),
            lambda key: self.cal.make_always(key, "you"),
            lambda key: self.cal.skip_in_stay(key, habit, "you"),
        ):
            key = self.stay(self.lake, "2027-01-04", "2027-01-05")
            self.before_the_next_change(lambda key=key: self.cal.drop_stay(key, "agent:planner"))
            with self.assertRaisesRegex(Wrong, "not there any more"):
                late(key)
            self.assertEqual(self.cal.store.all("stay"), [])
            self.assertEqual(self.cal.store.all("occ"), [])


class Elsewhere(StaysCase):
    def setUp(self):
        super().setUp()
        goal = {"kind": "days", "days": ALL_DAYS}
        self.piano = self.habit("Piano", time="18:00", minutes=60, places=[self.home], goal=goal)

    def states(self, first, last):
        return [state for _, _, _, state in self.blocks(first, last, "Piano")]

    def skipped_days(self):
        """The days on which it is skipped."""
        blocks = self.cal.range("2026-12-28", "2027-08-01")["blocks"]
        return [block["start"][5:10] for block in blocks if block["state"] == "skipped"]

    def test_it_names_what_needs_another_place(self):
        self.add("Fix the lamp", "2027-01-05T10:00", 30, place_id=self.home)
        self.add("Call the bakery", "2027-01-05T11:00", 30)
        key = self.stay(self.lake, "2027-01-05", "2027-01-06")
        found = {entry["title"]: len(entry["starts"]) for entry in self.cal.stay(key)["elsewhere"]}
        self.assertEqual(found, {"Fix the lamp": 1, "Piano": 2})

    def test_a_day_with_nothing_else_does_not_break_the_card(self):
        """The evening before the trip, and a Saturday without a normal week, are in no list of places."""
        with self.cal.store.change("you", "No normal week") as change:
            change.drop("place_week", "2026-01-05")
        self.add("Night train", "2027-01-03T22:00", 240, kind="event", place_id=self.home)
        self.add("Fix the lamp", "2027-01-09T10:00", 30, place_id=self.home)
        key = self.stay(self.office, "2027-01-04", "2027-01-22", weekdays=WORKDAYS)
        self.assertEqual([len(entry["starts"]) for entry in self.cal.stay(key)["elsewhere"]], [15])
        self.assertEqual(self.cal.skip_in_stay(key, self.piano, "you"), 15)

    def test_the_card_names_only_what_the_stay_touches(self):
        key = self.stay(self.home, "2027-01-04", "2027-01-25", weekdays=[0])
        self.cal.set_places(["2027-01-06", "2027-01-11"], [["00:00", self.lake]], "you")
        self.stay(self.lake, "2027-01-12", "2027-01-14")
        monday = self.stay(self.lake, "2027-01-17", "2027-01-18")
        card = self.cal.stay(key)
        self.assertEqual([day["day"] for day in card["days"]], ["2027-01-11"])
        self.assertEqual([stay["id"] for stay in card["on_top"]], [monday])

    def test_a_long_trip_skips_each_day(self):
        key = self.stay(self.lake, "2026-12-28", "2028-06-30")
        self.assertEqual(self.cal.skip_in_stay(key, self.piano, "you"), 551)
        self.assertEqual(self.cal.stay(key)["elsewhere"], [])

    def test_a_skipped_habit_is_there_again_where_it_fits(self):
        all_days = ["01-08", "01-09", "01-10", "01-11"]
        changes = {
            "another place": (lambda key: self.cal.put_stay({"id": key, "place": self.home}, "you"), []),
            "fewer days of the week": (
                lambda key: self.cal.put_stay({"id": key, "weekdays": [0, 4]}, "you"),
                ["01-08", "01-11"],
            ),
            "one day at home": (
                lambda _: self.cal.be_at({"place": self.home, "first": "2027-01-09"}, "you"),
                ["01-08", "01-10", "01-11"],
            ),
            "only some hours": (lambda key: self.cal.put_stay({"id": key, "hours": ["09:00", "12:00"]}, "you"), []),
            "a shorter time at home": (
                lambda _: self.stay(self.home, "2027-01-10", "2027-01-11"),
                ["01-08", "01-09"],
            ),
            "always": (lambda key: self.cal.make_always(key, "you"), all_days),
            "always, and then home": (
                lambda key: (
                    self.cal.make_always(key, "you"),
                    self.cal.set_week([[["00:00", self.home]]] * 7, "2027-01-04", "you"),
                ),
                [],
            ),
            "removed": (lambda key: self.cal.drop_stay(key, "you"), []),
        }
        before = self.cal.store.all("place_week")
        for name, (change, skipped) in changes.items():
            with self.subTest(change=name):
                key = self.stay(self.lake, "2027-01-08", "2027-01-11")
                self.cal.skip_in_stay(key, self.piano, "you")
                self.assertEqual(self.skipped_days(), all_days)
                change(key)
                self.assertEqual(self.skipped_days(), skipped)
                self.assertEqual(len(self.cal.store.all("occ")), len(skipped), "no empty row stays")
                self._begin_again(before)

    def _begin_again(self, weeks):
        with self.cal.store.change("you", "Begin again") as change:
            for table, column in (("stay", "id"), ("place_day", "day"), ("occ", "id"), ("place_week", "since")):
                for row in change.all(table):
                    change.drop(table, row[column])
            for week in weeks:
                change.put("place_week", week)

    def test_an_undo_of_the_trip_brings_the_habit_back(self):
        key = self.stay(self.lake, "2027-01-05", "2027-01-07")
        planned = self.cal.store.changes(1)[0]["id"]
        self.cal.skip_in_stay(key, self.piano, "you")
        self.cal.undo(planned, "you")
        self.assertEqual(self.skipped_days(), [])

    def test_a_day_that_you_skip_yourself_stays_skipped(self):
        key = self.stay(self.lake, "2027-01-05", "2027-01-07")
        self.cal.skip_in_stay(key, self.piano, "you")
        self.cal.set_occurrence(self.piano, "2027-01-06", {"state": "open"}, "you")
        self.cal.set_occurrence(self.piano, "2027-01-06", {"state": "skipped"}, "you")
        self.cal.drop_stay(key, "you")
        self.assertEqual(self.skipped_days(), ["01-06"])

    def test_a_habit_is_skipped_and_comes_back(self):
        key = self.stay(self.lake, "2027-01-05", "2027-01-07")
        self.assertEqual(self.cal.skip_in_stay(key, self.piano, "you"), 3)
        self.assertEqual(self.states("2027-01-04", "2027-01-09"), ["open", *["skipped"] * 3, "open"])
        self.cal.put_stay({"id": key, "first": "2027-01-06"}, "you")
        self.assertEqual(self.states("2027-01-04", "2027-01-09"), ["open", "open", *["skipped"] * 2, "open"])
        self.cal.drop_stay(key, "you")
        self.assertEqual(self.states("2027-01-04", "2027-01-09"), ["open"] * 5)
        self.undo()
        self.assertEqual(self.states("2027-01-04", "2027-01-09"), ["open", "open", *["skipped"] * 2, "open"])

    def test_a_day_that_you_did_stays_done(self):
        key = self.stay(self.lake, "2027-01-05", "2027-01-06")
        self.cal.skip_in_stay(key, self.piano, "you")
        self.cal.set_occurrence(self.piano, "2027-01-05", {"state": "done"}, "you")
        self.cal.drop_stay(key, "you")
        self.assertEqual(self.states("2027-01-05", "2027-01-07"), ["done", "open"])


class FromOutside(StaysCase):
    def change(self, *lines):
        return tools.run(self.cal, "calendar_change", {"title": "Trip", "changes": list(lines)}, "agent:planner")

    def accept(self):
        proposal = propose.open_ones(self.cal)[0]
        return proposal, propose.answer(self.cal, proposal["id"], "all", [], "you")

    def test_an_agent_proposes_a_trip(self):
        self.cal.set_places(["2027-01-05"], [["00:00", self.home]], "you")
        self.change({"do": "stay", "place": "lake", "first": "2027-01-04", "last": "2027-01-08"})
        self.assertEqual(self.on("2027-01-04"), "H/09 O/17 H")
        proposal, answer = self.accept()
        line = proposal["lines"][0]
        self.assertEqual((line["title"], line["start"], line["end"]), ("Lake", "2027-01-04", "2027-01-09"))
        self.assertEqual((line["warn"], answer["used"]), ("1 day in it keeps its own places.", 1))
        self.assertEqual(self.on("2027-01-04"), "L")

    def test_an_agent_changes_and_removes_what_it_sees(self):
        self.stay(self.lake, "2027-01-04", "2027-01-08")
        shown = tools.run(self.cal, "calendar_show", {"from": "2027-01-05"}, "agent:planner")["stays"]
        self.assertEqual([stay["what"] for stay in shown], ["Lake"])
        key = shown[0]["id"]
        self.change({"do": "stay", "id": key, "last": "2027-01-06"})
        self.accept()
        self.assertEqual((self.on("2027-01-06"), self.on("2027-01-07")), ("L", "H/09 O/17 H"))
        self.change({"do": "stay", "id": key, "remove": True})
        self.accept()
        self.assertEqual(self.on("2027-01-04"), "H/09 O/17 H")

    def test_an_agent_changes_one_thing(self):
        """The rest of the stay is as before, and the person sees what the yes does."""
        cases = (
            ({"hours": ["12:00", "20:00"]}, "Office 12:00 to 20:00", ["H/12 O/20 H", "H/12 O/20 H", "H"]),
            ({"weekdays": [0]}, "Office 11:00 to 19:00", ["H/11 O/19 H", USUAL, "H"]),
            ({"place": "lake"}, "Lake 11:00 to 19:00", [*["H/09 O/11 L/19 H"] * 2, "H"]),
            ({"name": "Late"}, "Late", [*["H/11 O/19 H"] * 2, "H"]),
        )
        for change, title, days in cases:
            with self.subTest(change=change):
                key = self.office_later("2027-01-04", "2027-01-22")
                self.change({"do": "stay", "id": key, **change})
                self.assertEqual(self.accept()[0]["lines"][0]["title"], title)
                self.assertEqual([self.on(f"2027-01-{day}") for day in ("04", "05", "09")], days)
                self.cal.drop_stay(key, "you")

    def warning(self):
        return propose.open_ones(self.cal)[0]["lines"][0]["warn"]

    def test_the_warning_is_the_one_of_today(self):
        self.change({"do": "stay", "place": "lake", "first": "2027-01-04", "last": "2027-01-08"})
        self.assertEqual(self.warning(), "")
        self.cal.set_places(["2027-01-05", "2027-01-06"], [["00:00", self.home]], "you")
        self.assertEqual(self.warning(), "2 days in it keep their own places.")
        self.at("2027-02-01T10:00")
        self.assertEqual(self.warning(), "These days are over.")

    def test_one_day_with_places_of_its_own_has_a_warning(self):
        self.cal.set_places(["2027-01-05"], [["00:00", self.home]], "you")
        self.change({"do": "stay", "place": "lake", "first": "2027-01-05"})
        self.assertEqual(self.warning(), "This day has places of its own. They change.")

    def test_a_wrong_form_loses_only_itself(self):
        good = {"do": "stay", "place": "lake", "first": "2027-01-04", "last": "2027-01-05"}
        wrong = ({"hours": ["11:00"]}, {"weekdays": 3}, {"weekdays": "0"}, {"hours": 11}, {"weekdays": ["mon"]})
        answer = self.change(good, *({**good, **more} for more in wrong))
        self.assertEqual((len(answer["lines"]), len(answer["refused"])), (1, len(wrong)))

    def test_two_places_with_one_name(self):
        with self.cal.store.change("you", "As in older data") as change:
            change.put("place", {"id": "b" * 12, "name": "Lake", "color": "red", "ord": 9})
        with self.assertRaisesRegex(Wrong, f"2 places have the name lake. Give the id: .*{'b' * 12}"):
            self.change({"do": "stay", "place": "lake", "first": "2027-01-04"})
        self.change({"do": "stay", "place": "b" * 12, "first": "2027-01-04"})

    def test_a_new_place_that_is_there_is_this_place(self):
        self.change({"do": "stay", "new_place": "lake", "first": "2027-01-04", "last": "2027-01-05"})
        self.assertEqual(self.accept()[0]["lines"][0]["title"], "Lake")
        self.assertEqual(len(self.cal.store.all("place")), 3)

    def test_a_stay_that_changed_since_is_not_used(self):
        key = self.stay(self.lake, "2027-01-04", "2027-01-08")
        self.change({"do": "stay", "id": key, "last": "2027-01-06"})
        self.cal.put_stay({"id": key, "last": "2027-01-10"}, "you")
        self.assertEqual(self.accept()[1]["failed"], ["Lake: it was changed since"])

    def test_two_trips_to_a_new_place_make_one_place(self):
        trip = {"do": "stay", "new_place": "Porto"}
        self.change(
            {**trip, "first": "2027-01-04", "last": "2027-01-05"},
            {**trip, "first": "2027-02-01", "last": "2027-02-01", "hours": ["10:00", "14:00"]},
        )
        self.accept()
        porto = [place["id"] for place in self.cal.store.all("place") if place["name"] == "Porto"]
        self.assertEqual(len(porto), 1)
        day = self.cal.places(clock.to_day("2027-02-01"), clock.to_day("2027-02-02"))["2027-02-01"]["parts"]
        self.assertIn(["10:00", porto[0]], day)

    def test_what_an_agent_cannot_say(self):
        cases = (
            ({"place": "Paris", "first": "2027-01-04"}, "The places: Home, Office, Lake"),
            ({"place": "lake", "first": "2026-01-04"}, "in the past"),
            ({"remove": True}, "needs the id"),
            ({"first": "2027-01-04", "last": "2027-01-05"}, "a place is missing"),
        )
        for line, reason in cases:
            with self.subTest(line=line), self.assertRaisesRegex(Wrong, reason):
                self.change({"do": "stay", **line})

    def test_the_addresses(self):
        new = {"place": self.lake, "first": "2027-01-04", "last": "2027-01-05"}
        stay = api.call(self.cal, "PUT", "/places", {}, new)["stay"]
        self.assertIsNone(api.call(self.cal, "PUT", "/places", {}, {"place": self.lake, "first": "2027-01-09"})["stay"])
        planned = api.call(self.cal, "GET", "/places")
        self.assertEqual((len(planned["stays"]), [day["day"] for day in planned["days"]]), (1, ["2027-01-09"]))
        self.assertEqual(api.call(self.cal, "GET", f"/stay/{stay['id']}")["stay"]["place"], self.lake)
        self.assertEqual(api.call(self.cal, "GET", "/year", {"year": "2027"})["stays"][0]["id"], stay["id"])
        api.call(self.cal, "POST", f"/stay/{stay['id']}/remove")
        self.assertEqual(api.call(self.cal, "GET", "/places")["stays"], [])
        words = api.call(self.cal, "GET", "/places/words", {"text": "lake 4 to 5 january"})
        self.assertEqual((words["place"], words["first"], words["last"]), (self.lake, "2027-01-04", "2027-01-05"))


class OlderData(StaysCase):
    def test_data_of_form_2_opens_and_keeps_all_of_it(self):
        self.cal.set_places(["2026-12-24"], [["00:00", self.lake]], "you")
        with sqlite3.connect(self.folder / "data.db") as db:
            db.execute("DROP TABLE stay")
            db.execute("PRAGMA user_version = 2")
        again = Calendar(self.folder / "data.db", zone=self.zone)
        self.cal = again
        self.assertEqual((self.on("2026-12-24"), self.on("2026-12-25")), ("L", "H/09 O/17 H"))
        self.stay(self.lake, "2027-01-04", "2027-01-05")
        self.assertEqual(self.on("2027-01-04"), "L")

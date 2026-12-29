"""Places that differ for some time: stays, one day on top of them, and how the layers lie on each other."""

import sqlite3

from core import api, clock, day_parts, propose, tools
from core.calendar import Calendar
from core.clock import Wrong
from tests.base import Case

ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
WORKDAYS = [0, 1, 2, 3, 4]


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
        self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")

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
    def test_each_change_has_a_name_and_an_undo(self):
        key = self.stay(self.lake, "2027-01-14", "2027-01-28")
        self.cal.put_stay({"id": key, "last": "2027-02-02"}, "you")
        self.cal.drop_stay(key, "you")
        self.assertEqual(
            self.titles(),
            [
                "Remove places: Lake, 14 January to 2 February",
                "Places: Lake, 14 January to 2 February",
                "Places: Lake, 14 to 28 January",
            ],
        )
        self.undo()
        self.assertEqual((self.on("2027-02-02"), self.on("2027-02-03")), ("L", "H/09 O/17 H"))

    def test_a_place_that_is_removed_takes_its_stays_with_it(self):
        self.stay(self.lake, "2027-01-04", "2027-01-05")
        self.stay(self.office, "2027-01-11", "2027-01-15", hours=["11:00", "19:00"])
        self.cal.drop_simple("place", self.lake, "you")
        self.assertEqual(self.on("2027-01-04"), "H/09 O/17 H")
        self.assertEqual(len(self.cal.planned_places()["stays"]), 1)
        self.undo()
        self.assertEqual(self.on("2027-01-04"), "L")

    def test_a_stay_becomes_the_normal_week(self):
        key = self.stay(self.office, "2027-01-04", "2027-01-15", hours=["11:00", "19:00"], weekdays=WORKDAYS)
        week = [self.cal.places(day, day + clock.timedelta(days=1))[str(day)]["parts"] for day in _first_week()]
        api.call(self.cal, "PUT", "/week", {}, {"days": week, "since": "2027-01-04", "stay": key})
        self.assertEqual((self.on("2027-03-01"), self.on("2027-03-06")), ("H/11 O/19 H", "H"))
        self.assertEqual(self.cal.planned_places()["stays"], [])

    def test_what_is_not_possible(self):
        cases = (
            ({"first": "2027-01-05", "last": "2027-01-04"}, "before the first"),
            ({"first": "2027-01-05"}, "day"),
            ({"first": "2027-01-04", "last": "2027-01-05", "weekdays": [6]}, "none of these days"),
            ({"first": "2027-01-04", "last": "2027-01-05", "hours": ["12:00", "12:00"]}, "last hour"),
            ({"first": "2027-01-04", "last": "2027-01-04", "begin": "12:00", "end": "09:00"}, "last hour"),
            ({"first": "2027-01-04", "last": "2027-01-05", "place": "nowhere"}, "does not exist"),
            ({"first": "2027-01-04", "last": "2027-01-05", "week": [[]]}, "seven days"),
            ({"id": "gone", "first": "2027-01-04"}, "not there any more"),
            ({"first": "2027-01-01", "last": "2090-01-01"}, "longer than"),
        )
        for data, reason in cases:
            with self.subTest(data=data), self.assertRaisesRegex(Wrong, reason):
                self.cal.put_stay({"place": self.lake, **data}, "you")


def _first_week():
    first = clock.to_day("2027-01-04")
    return list(clock.days(first, first + clock.timedelta(days=7)))


class Elsewhere(StaysCase):
    def setUp(self):
        super().setUp()
        goal = {"kind": "days", "days": ALL_DAYS}
        self.piano = self.habit("Piano", time="18:00", minutes=60, places=[self.home], goal=goal)

    def states(self, first, last):
        return [state for _, _, _, state in self.blocks(first, last, "Piano")]

    def test_it_names_what_needs_another_place(self):
        self.add("Fix the lamp", "2027-01-05T10:00", 30, place_id=self.home)
        self.add("Call the bakery", "2027-01-05T11:00", 30)
        key = self.stay(self.lake, "2027-01-05", "2027-01-06")
        found = {entry["title"]: len(entry["starts"]) for entry in self.cal.stay(key)["elsewhere"]}
        self.assertEqual(found, {"Fix the lamp": 1, "Piano": 2})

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

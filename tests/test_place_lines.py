"""Your places as lines in another calendar: the feed, and the copy in Google."""

import os
import re
from datetime import date
from unittest import mock

from core import api, ics, importer, place_lines
from core.calendar import Calendar

from .base import Case

START, END = date(2026, 12, 21), date(2027, 3, 1)


class Lines(Case):
    def setUp(self):
        super().setUp()
        self.home, self.office, self.lake = (self.place(name) for name in ("Home", "Office", "Lake house"))
        work, free = [["00:00", self.office], ["17:00", self.home]], [["00:00", self.home]]
        self.cal.set_week([work] * 5 + [free] * 2, "2026-12-21", "you")

    def lines(self, **which):
        found = place_lines.lines(self.cal, START, END, **which)
        return [(line["title"], line["start"], line["end"]) for line in found]

    def changes(self):
        return self.lines(every_day=False)

    def feed_of(self, day):
        """{UID: the text of the event} of the places, when this is today."""
        self.at(f"{day}T10:00")
        events = ics.feed(self.cal).decode().split("END:VEVENT")
        places = [re.sub(r"DTSTAMP:\S+\r\n", "", event) for event in events if "CATEGORIES:PLACE" in event]
        return {re.search(r"UID:(\S+)", event)[1]: event for event in places}

    def test_a_trip_is_one_line(self):
        self.cal.put_stay({"place": self.lake, "first": "2027-01-04", "last": "2027-01-17"}, "you")
        self.assertEqual(self.changes(), [("Lake house", "2027-01-04", "2027-01-18")])

    def test_a_trip_with_hours_of_the_way_and_a_name_is_one_line_too(self):
        trip = {"place": self.lake, "first": "2027-01-04", "last": "2027-01-17", "begin": "14:00", "end": "10:00"}
        key = self.cal.put_stay(trip, "you")["id"]
        self.assertEqual(self.changes(), [("Lake house", "2027-01-04", "2027-01-18")])
        self.cal.put_stay({"id": key, "name": "Winter break"}, "you")
        self.assertEqual(self.changes(), [("Winter break", "2027-01-04", "2027-01-18")])

    def test_a_day_of_its_own_stands_between_the_two_parts_of_a_trip(self):
        self.cal.put_stay({"place": self.lake, "first": "2027-01-04", "last": "2027-01-08"}, "you")
        self.cal.set_places(["2027-01-06"], [["00:00", self.office], ["14:00", self.home]], "you")
        expected = [
            ("Lake house", "2027-01-04", "2027-01-06"),
            ("Office, from 14:00 Home", "2027-01-06", "2027-01-07"),
            ("Lake house", "2027-01-07", "2027-01-09"),
        ]
        self.assertEqual(self.changes(), expected)

    def test_later_hours_are_a_line_for_each_week(self):
        later = {"place": self.office, "hours": ["11:00", "19:00"], "weekdays": [0, 1, 2, 3, 4]}
        self.cal.put_stay({**later, "first": "2027-01-18", "last": "2027-01-29"}, "you")
        expected = [
            ("Office 11:00 to 19:00", "2027-01-18", "2027-01-23"),
            ("Office 11:00 to 19:00", "2027-01-25", "2027-01-30"),
        ]
        self.assertEqual(self.changes(), expected)

    def test_the_normal_week_joins_its_days(self):
        first_week = self.lines()[:3]
        expected = [
            ("Office, from 17:00 Home", "2026-12-21", "2026-12-26"),
            ("Home", "2026-12-26", "2026-12-28"),
            ("Office, from 17:00 Home", "2026-12-28", "2027-01-02"),
        ]
        self.assertEqual(first_week, expected)

    def test_no_place_on_purpose_is_away(self):
        self.cal.set_places(["2027-01-06"], [], "you")
        self.cal.put_stay({"place": None, "first": "2027-01-11", "last": "2027-01-12"}, "you")
        self.cal.put_stay({"place": None, "first": "2027-01-18", "last": "2027-01-19", "name": "Holiday"}, "you")
        expected = [
            ("Away", "2027-01-06", "2027-01-07"),
            ("Away", "2027-01-11", "2027-01-13"),
            ("Holiday", "2027-01-18", "2027-01-20"),
        ]
        self.assertEqual(self.changes(), expected)

    def test_a_normal_day_without_a_place_has_no_line(self):
        self.cal.set_week([*[None] * 6, []], "2026-12-21", "you")
        self.assertNotIn("2026-12-27", [start for _, start, _ in self.lines()])

    def test_the_uid_stays_when_the_days_go_on(self):
        self.cal.set_settings({"feed_places": "all"}, "you")
        trip = self.cal.put_stay({"place": self.lake, "first": "2026-12-20", "last": "2027-03-10"}, "you")["id"]
        before = self.feed_of("2027-02-20")  # the feed begins 60 days before: inside the trip
        self.assertIn(f"s-{trip}@secretary-calendar", before)
        for day in ("2027-02-21", "2027-02-24", "2027-03-01"):
            after = self.feed_of(day)
            self.assertEqual({key: after.get(key) for key in before}, before, day)

    def test_the_uid_stays_when_a_trip_begins_on_another_day(self):
        trip = self.cal.put_stay({"place": self.lake, "first": "2027-01-04", "last": "2027-01-17"}, "you")["id"]
        self.cal.set_places(["2027-01-06"], [["00:00", self.home]], "you")
        before = self.feed_of("2026-12-24")
        self.cal.put_stay({"id": trip, "first": "2027-01-05"}, "you")
        after = self.feed_of("2026-12-24")
        self.assertEqual(after.keys(), before.keys())
        self.assertEqual(len(after), 3)

    def test_the_feed_says_it_as_a_day_that_is_free(self):
        trip = self.cal.put_stay({"place": self.lake, "first": "2027-01-04", "last": "2027-01-17"}, "you")["id"]
        [event] = self.feed_of("2026-12-24").values()
        for row in (
            f"UID:s-{trip}@secretary-calendar",
            "DTSTART;VALUE=DATE:20270104",
            "DTEND;VALUE=DATE:20270118",
            "TRANSP:TRANSPARENT",
            "SUMMARY:Lake house",
            "LOCATION:Lake house",
        ):
            self.assertIn(row, event.split("\r\n"))

    def test_the_setting_decides(self):
        self.assertEqual(self.feed_of("2026-12-24"), {}, "a normal week has nothing to say")
        self.cal.set_settings({"feed_places": "all"}, "you")
        self.assertGreater(len(self.feed_of("2026-12-24")), 90)
        self.cal.set_settings({"feed_places": "none"}, "you")
        self.cal.put_stay({"place": self.lake, "first": "2027-01-04", "last": "2027-01-17"}, "you")
        self.assertEqual(self.feed_of("2026-12-24"), {})

    def plan_a_trip_and_a_day(self, cal, lake):
        cal.put_stay({"place": lake, "first": "2027-01-04", "last": "2027-01-17"}, "you")
        cal.set_places(["2027-01-06"], [["00:00", lake], ["12:00", None]], "you")

    def test_the_import_of_our_own_feed_leaves_the_places_out(self):
        self.plan_a_trip_and_a_day(self.cal, self.lake)
        found = importer.look(self.cal, ics.feed(self.cal).decode())
        self.assertEqual([entry["present"] for entry in found["rows"]], [True] * 3)

    def test_the_places_in_the_feed_of_another_person_come_in(self):
        other = Calendar(self.folder / "other.db", zone=self.zone)
        self.plan_a_trip_and_a_day(
            other, other.put_simple("place", {"name": "Lake house", "color": "cyan"}, "you")["id"]
        )
        self.plan_a_trip_and_a_day(self.cal, self.lake)
        found = importer.look(self.cal, ics.feed(other).decode())
        self.assertEqual([entry["present"] for entry in found["rows"]], [False] * 3)


class AddressOfTheFeed(Case):
    def ask(self, address=None):
        environment = {} if address is None else {"CALENDAR_FEED_ADDRESS": address}
        with mock.patch.dict(os.environ, environment):
            answer = api.call(self.cal, "GET", "/feed")
        return answer["address"], answer["problem"]

    def test_without_it_nothing_is_known(self):
        self.assertEqual(self.ask(), ("", ""))
        self.assertEqual(self.ask(""), ("", ""))

    def test_an_address_goes_to_the_page(self):
        self.assertEqual(self.ask("https://calendar.example.org/"), ("https://calendar.example.org", ""))
        self.assertEqual(self.ask("http://127.0.0.1:9100"), ("http://127.0.0.1:9100", ""))

    def test_what_is_no_address_of_a_server_is_a_problem_in_words(self):
        for bad in (
            "calendar.example.org",
            "javascript:alert(1)",
            "https://name:word@example.org",
            "https://example.org/?key=1",
            "https://example.org/#part",
            "https://exa mple.org",
        ):
            address, problem = self.ask(bad)
            self.assertEqual(address, "", bad)
            self.assertTrue(problem, bad)

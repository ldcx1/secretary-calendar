"""Time zones: their names, and the ones in the files of others."""

from datetime import date
from unittest import mock
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from core import clock, ics, importer
from core.zone_names import OTHER_NAMES
from tests.base import Case
from tests.test_import import ics_file


def only_usual_names(name):
    if name in OTHER_NAMES:
        raise ZoneInfoNotFoundError(name)
    return ZoneInfo(name)


class Zones(Case):
    def test_a_browser_can_give_the_old_name_of_a_zone(self):
        with mock.patch.object(clock, "ZoneInfo", only_usual_names):
            for old, new in OTHER_NAMES.items():
                self.assertEqual(str(clock.zone(old)), new)
            self.cal.set_settings({"zone": "Asia/Calcutta"}, "you")
        self.assertEqual(self.cal.settings()["zone"], "Asia/Kolkata")

    def test_a_name_behind_a_host(self):
        for host in ("/freeassociation.sourceforge.net", "/mozilla.org/20050126_1", "/citadel.org/20210210_1"):
            self.assertEqual(str(clock.zone(f"{host}/America/Argentina/Salta")), "America/Argentina/Salta")
        for name in ("/etc/passwd", "/a/B/C", "/a/1/", "/../Europe", "//"):
            with self.assertRaises(clock.Wrong):
                clock.zone(name)

    def test_a_file_of_outlook(self):
        meeting = ('DTSTART;TZID="Eastern Standard Time":20261224T100000', "DURATION:PT1H", "SUMMARY:Meeting")
        text = ics_file(("UID:1", *meeting), ("UID:2", *meeting, "RRULE:FREQ=WEEKLY;COUNT=2"))
        found, _ = ics.events(text, date(2026, 12, 24), date(2026, 12, 25), self.zone)
        self.assertEqual([event["start"] for event in found], ["2026-12-24T17:00"] * 2)
        self.assertEqual(importer.run(self.cal, text, "you")["problems"], [])
        self.assertEqual(self.starts("2026-12-24"), ["2026-12-24T17:00"] * 2)

    def test_a_repeat_in_utc_does_not_follow_the_summer_time_here(self):
        text = ics_file(("UID:1", "SUMMARY:Call", "DTSTART:20270322T080000Z", "RRULE:FREQ=WEEKLY;COUNT=2"))
        importer.run(self.cal, text, "you")
        self.assertEqual(self.starts("2027-03-22", "2027-03-30"), ["2027-03-22T10:00", "2027-03-29T11:00"])

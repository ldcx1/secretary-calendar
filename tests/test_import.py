"""The import: the backup file of a task app and iCalendar files, also odd ones. And the iCalendar feed."""

import pathlib
from datetime import date
from unittest import mock

from core import api, ics, import_csv, importer
from core.calendar import Calendar
from core.clock import Wrong
from tests.base import Case

SAMPLE_BACKUP = (pathlib.Path(__file__).parent / "data" / "sample-backup.csv").read_bytes()
START = "DTSTART;TZID=Europe/Athens:20261228T100000"
END = "DTEND;TZID=Europe/Athens:20261228T110000"


def ics_file(*events):
    """An iCalendar file. An event is its lines."""
    blocks = ["BEGIN:VEVENT\r\n" + "\r\n".join(lines) + "\r\nEND:VEVENT\r\n" for lines in events]
    return "BEGIN:VCALENDAR\r\n" + "".join(blocks) + "END:VCALENDAR\r\n"


def backup(*tasks):
    """A backup file. A task is its number, the number of the task above it, and its title."""
    return "\n".join(["taskId,parentId,Title,List Name", *(f"{task},House" for task in tasks)])


class Import(Case):
    def row(self, title):
        return next(row for row in self.cal.store.all("item") if row["title"] == title)

    def test_look_changes_nothing(self):
        found = importer.look(self.cal, SAMPLE_BACKUP)
        self.assertEqual(
            found["count"], {"total": 9, "new": 9, "present": 0, "done": 1, "notes": 1, "repeats": 1, "special": 0}
        )
        self.assertEqual(found["lists"], {"Atelier": 2, "House": 4, "Travel": 3})
        self.assertEqual(self.cal.store.all("item"), [])

    def test_all_fields(self):
        importer.run(self.cal, SAMPLE_BACKUP, "you")
        poster, paper = self.row("Design the poster"), self.row("Choose the paper")
        self.assertEqual(
            (poster["start"], poster["end"], poster["priority"], poster["tags"], poster["remind"]),
            ("2026-12-24T14:00", "2026-12-24T16:00", 5, ["design", "print"], [15]),
        )
        self.assertEqual(
            [(step["text"], step["done"]) for step in poster["checklist"]],
            [("Sketch", False), ("Collect ideas", True)],
        )
        self.assertEqual(paper["parent_id"], poster["id"])
        plants = self.row("Water the plants")
        self.assertEqual(
            (plants["start"], plants["all_day"], plants["rrule"], plants["remind"]),
            ("2026-12-23", 1, "FREQ=WEEKLY;BYDAY=WE,SA", [-540]),
        )
        self.assertEqual((self.row("Holiday")["start"], self.row("Holiday")["end"]), ("2026-12-28", "2026-12-31"))
        train = self.row("Night train")
        self.assertEqual(
            (train["start"], train["tz"], train["remind"]), ("2026-12-30T21:00", "Europe/Lisbon", [0, 1440])
        )
        self.assertEqual(self.starts("2026-12-30", title="Night train"), ["2026-12-30T23:00"])
        fence = self.row("Paint the fence")
        self.assertEqual((fence["state"], fence["done_at"]), ("done", "2026-10-02T18:00"))
        self.assertEqual(
            (self.row("Packing list")["kind"], self.row("Packing list")["note"]),
            ("note", 'Charger, "notebook"\nrain jacket'),
        )
        self.assertEqual([folder["name"] for folder in self.cal.store.all("folder")], ["Work"])

    def test_what_is_not_known_is_said_and_kept(self):
        problems = " | ".join(importer.run(self.cal, SAMPLE_BACKUP, "you")["problems"])
        for word in (
            "Moon garden: this calendar does not repeat lunar",
            "Moon garden: unknown time zone Mars/Base",
            "Broken day: not a time: soon",
        ):
            self.assertIn(word, problems)
        self.assertIn("FREQ=LUNAR", self.row("Moon garden")["note"])

    def test_two_times(self):
        importer.run(self.cal, SAMPLE_BACKUP, "you")
        key = self.row("Design the poster")["id"]
        self.cal.change(key, {"title": "Design two posters"}, "you")
        again = importer.run(self.cal, SAMPLE_BACKUP, "you")
        self.assertEqual((again["added"], again["present"], len(self.cal.store.all("item"))), (0, 9, 9))
        self.assertEqual(self.cal.item(key)["title"], "Design two posters")

    def test_one_undo(self):
        done = importer.run(self.cal, SAMPLE_BACKUP, "you")
        self.cal.store.undo(done["change"], "you")
        self.assertEqual((self.cal.store.all("item"), len(self.cal.store.all("list"))), ([], 1))

    def test_a_number_that_is_there_two_times(self):
        text = SAMPLE_BACKUP.decode("utf-8-sig").rstrip()
        row = next(line for line in text.splitlines() if "Choose the paper" in line)
        found = importer.look(self.cal, f"{text}\n{row}\n".encode())
        self.assertEqual((found["count"]["new"], sum("two times" in text for text in found["problems"])), (9, 1))

    def test_tasks_that_are_below_each_other(self):
        """A circle would never end for all that goes from a task to the one above it."""
        file = backup("a,,A", "b,c,B", "c,b,C", "d,d,D", "e,a,E", "f,e,F", "g,f,G", "h,g,H", "i,h,I")
        found = importer.run(self.cal, file, "you")
        above = {row["title"]: self.cal.item(row["id"])["parent"] for row in self.cal.store.all("item")}
        self.assertEqual(
            above, {"A": None, "B": None, "C": None, "D": None, "E": "A", "F": "E", "G": "F", "H": "G", "I": None}
        )
        self.assertEqual([problem.partition(":")[0] for problem in found["problems"]], ["B", "C", "D", "I"])

    def test_an_order_that_is_no_number(self):
        for order in ("inf", "1e999", "nan", "first"):
            with self.subTest(order):
                found = importer.look(self.cal, f"List Name,Title,Order\nHouse,Lamp,{order}")
                self.assertEqual(found["count"]["new"], 1)

    def test_a_small_file_with_too_much_in_it(self):
        days = ",".join(["20261224"] * 200)
        repeated = ("UID:1", "DTSTART;VALUE=DATE:20261201", "RRULE:FREQ=DAILY", *[f"EXDATE;VALUE=DATE:{days}"] * 200)
        slow = ("DTSTART;VALUE=DATE:19300101", "RRULE:FREQ=DAILY;COUNT=10000")
        many_lists = "List Name,Title\n" + "".join(f"List {number},T\n" for number in range(400))
        for file, problem in (
            ("List Name,Title\n" + "W,T\n" * 50_001, "more than 50000 entries"),
            (ics_file(repeated), "more than 20000 days"),
            (ics_file(*[(f"UID:{number}", *slow) for number in range(2000)]), "too long to count"),
            (many_lists, "more than 300 lists"),
        ):
            short_time = mock.patch.object(importer, "SECONDS_FOR_REPEATS", 0.2)
            with self.subTest(problem), short_time, self.assertRaisesRegex(Wrong, problem):
                importer.run(self.cal, file, "you")
        self.assertEqual(self.cal.store.all("item"), [])

    def test_reminders(self):
        for text, want in (
            ("TRIGGER:PT0S", [0]),
            ("-PT30M, TRIGGER:-P1D", [30, 1440]),
            ("TRIGGER:P0DT9H0M0S", [-540]),
            ("-P900D", []),
            ("soon", []),
        ):
            self.assertEqual(import_csv.reminders(text), want, text)

    def test_another_file(self):
        for bad in (b"", b"a,b\n1,2\n", b"\x00\xff\x00", b'"List Name","Titel"\n"x","y"\n'):
            with self.assertRaises(Wrong, msg=str(bad)):
                importer.look(self.cal, bad)


class Ics(Case):
    def test_feed(self):
        self.add("Call; Ana, now", "2026-12-24T09:00", 30, note="private")
        self.add("Holiday", "2026-12-28", end="2026-12-31", all_day=True)
        self.add("Walk", "2027-03-27T09:30", 30, rrule="FREQ=DAILY;COUNT=2")
        text = ics.feed(self.cal)
        for want in (
            b"SUMMARY:Call\\; Ana\\, now",
            b"DTSTART:20261224T070000Z",
            b"DTSTART;VALUE=DATE:20261228",
            b"DTEND;VALUE=DATE:20261231",
            b"DTSTART:20270327T073000Z",
            b"DTSTART:20270328T063000Z",
        ):
            self.assertIn(want, text)
        self.assertNotIn(b"private", text)
        self.assertLessEqual(max(map(len, text.split(b"\r\n"))), 75)

    def test_what_is_skipped_is_not_in_the_feed(self):
        habit = self.habit("Swim", minutes=30, time="18:00")
        self.cal.set_occurrence(habit, "2026-12-24", {"state": "skipped"}, "you")
        text = ics.feed(self.cal)
        self.assertIn(b"20261225T160000Z", text)
        self.assertNotIn(b"20261224T160000Z", text)

    def test_the_notes_only_when_they_are_wanted(self):
        self.add("Call", "2026-12-24T09:00", 30, note="Ask for the price")
        self.add("Ana", "2026-12-28", kind="special", special={"type": "birthday"}, note="Likes tea")
        self.assertNotIn(b"DESCRIPTION", ics.feed(self.cal))
        with_notes = ics.feed(self.cal, notes=True)
        self.assertIn(b"DESCRIPTION:Ask for the price", with_notes)
        self.assertNotIn(b"tea", with_notes)

    def test_our_own_reader_reads_the_feed(self):
        self.add("Ü" * 90, "2026-12-24T09:00", 30)
        feed = ics.feed(self.cal)
        self.assertLessEqual(max(map(len, feed.split(b"\r\n"))), 75)
        found, _ = ics.events(feed.decode(), date(2026, 12, 24), date(2026, 12, 25), self.zone)
        self.assertEqual([(event["title"], event["start"]) for event in found], [("Ü" * 90, "2026-12-24T09:00")])

    def test_the_address(self):
        self.assertIsNone(api.feed(self.cal, ""))
        old = api.call(self.cal, "PUT", "/feed", None, {"on": True})["secret"]
        self.assertTrue(api.feed(self.cal, old))
        new = api.call(self.cal, "PUT", "/feed", None, {"on": True})["secret"]
        self.assertIsNone(api.feed(self.cal, old))
        self.assertTrue(api.feed(self.cal, new))
        api.call(self.cal, "PUT", "/feed", None, {"on": False})
        self.assertIsNone(api.feed(self.cal, new))

    def test_events_of_others(self):
        daily = (
            "DTSTART;TZID=Europe/Lisbon:20261224T090000",
            "DURATION:PT1H",
            "RRULE:FREQ=DAILY;COUNT=3",
            "EXDATE;TZID=Europe/Lisbon:20261225T090000",
            "SUMMARY:Sync\\, daily",
        )
        broken = ("DTSTART:broken", "SUMMARY:Bad")
        free_day = ("DTSTART;VALUE=DATE:20261226", "SUMMARY:Free day")
        text = ics_file(daily, broken, free_day).replace("\r\n", "\n")
        found, _ = ics.events(text, date(2026, 12, 20), date(2027, 1, 1), self.zone)
        self.assertEqual(
            [(event["title"], event["start"], event["end"]) for event in found],
            [
                ("Sync, daily", "2026-12-24T11:00", "2026-12-24T12:00"),
                ("Sync, daily", "2026-12-26T11:00", "2026-12-26T12:00"),
                ("Free day", "2026-12-26", "2026-12-27"),
            ],
        )

    def test_a_night_in_spring(self):
        """03:00 to 04:00 does not exist on this day. A block in it keeps its length, here and in the feed."""
        self.add("Nap", "2027-03-28T03:30", 60)
        self.add("Watch", "2027-03-28T03:30", 45)
        self.assertEqual(
            [(start, end) for _, start, end, _ in self.blocks("2027-03-28")],
            [("2027-03-28T04:30", "2027-03-28T05:30"), ("2027-03-28T04:30", "2027-03-28T05:15")],
        )
        self.assertIn("DTSTART:20270328T013000Z\r\nDTEND:20270328T023000Z", ics.feed(self.cal).decode())


WEEKLY = ("UID:1", "SUMMARY:Meeting", START, END, "RRULE:FREQ=WEEKLY;COUNT=3")
MOVED = (
    "UID:1",
    "SUMMARY:Meeting",
    "RECURRENCE-ID;TZID=Europe/Athens:20270104T100000",
    "DTSTART;TZID=Europe/Athens:20270105T120000",
    "DTEND;TZID=Europe/Athens:20270105T130000",
)
CANCELLED = (
    "UID:1",
    "STATUS:CANCELLED",
    "SUMMARY:Meeting",
    "RECURRENCE-ID;TZID=Europe/Athens:20270111T100000",
    "DTSTART;TZID=Europe/Athens:20270111T100000",
)
ALARM = (
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "DESCRIPTION:This is an event reminder",
    "TRIGGER:-PT10M",
    "DURATION:PT5M",
    "END:VALARM",
)


class OddFiles(Case):
    """Files of other calendars. Each one stands for a program that writes it in this way."""

    def read(self, *events):
        """The start and the end of each event, without the year."""
        found, _ = ics.events(ics_file(*events), date(2026, 12, 20), date(2027, 1, 20), self.zone)
        return [(event["start"][5:], event["end"][5:]) for event in found]

    def taken(self, *events):
        importer.run(self.cal, ics_file(*events), "you")
        return [(start[5:], end[5:]) for _, start, end, _ in self.blocks("2026-12-20", "2027-01-20")]

    def test_the_length(self):
        for more, want in (
            (("DURATION:P1W",), "01-04T10:00"),
            (("DURATION:P1DT2H",), "12-29T12:00"),
            (("DURATION:soon",), "12-28T10:30"),
            ((), "12-28T10:30"),
            ((START.replace("DTSTART", "DTEND"),), "12-28T10:30"),
            (("DTEND;TZID=Europe/Athens:20261228T090000",), "12-28T10:30"),
            (("DTEND;VALUE=DATE:20261229",), "12-28T10:30"),
        ):
            self.assertEqual(self.read(("UID:1", START, *more)), [("12-28T10:00", want)], more)
        for more, want in (
            (("DURATION:P3D",), "12-31"),
            (("DURATION:P1W",), "01-04"),
            (("DTEND;VALUE=DATE:20261228",), "12-29"),
            ((), "12-29"),
        ):
            self.assertEqual(self.read(("UID:1", "DTSTART;VALUE=DATE:20261228", *more)), [("12-28", want)], more)

    def test_one_day_that_moved_or_is_cancelled(self):
        want = [("12-28T10:00", "12-28T11:00"), ("01-05T12:00", "01-05T13:00")]
        self.assertEqual(self.read(WEEKLY, MOVED, CANCELLED), want)
        self.assertEqual(self.taken(WEEKLY, MOVED, CANCELLED), want)

    def test_one_day_of_a_repeat_that_is_not_in_the_file(self):
        self.assertEqual(self.taken(MOVED), [("01-05T12:00", "01-05T13:00")])
        self.assertEqual(importer.look(self.cal, ics_file(MOVED))["count"]["new"], 0)

    def test_a_repeat_with_a_day_that_nobody_can_read_is_there_one_time(self):
        found = importer.look(self.cal, ics_file((*WEEKLY, "EXDATE:soon")))
        self.assertIn("It is there one time, and the rule is in its note", found["problems"][0])
        self.assertIsNone(found["sample"][0]["rrule"])
        self.assertIn("FREQ=WEEKLY;COUNT=3", found["rows"][0]["note"])

    def test_more_single_days_of_an_event(self):
        found = importer.look(self.cal, ics_file((*WEEKLY, "RDATE;TZID=Europe/Athens:20261230T100000")))
        self.assertEqual((found["count"]["new"], len(found["problems"])), (1, 1))
        self.assertIn("more single days", found["problems"][0])

    def test_a_file_of_tasks_says_why_nothing_comes(self):
        task = "BEGIN:VTODO\r\nUID:1\r\nSUMMARY:Water the plants\r\nEND:VTODO\r\n"
        found = importer.look(self.cal, ics_file().replace("END:VCALENDAR", f"{task * 2}END:VCALENDAR"))
        self.assertEqual(
            (found["count"]["total"], found["problems"]),
            (0, ["From a calendar file this import takes only events. Tasks that are left out: 2"]),
        )

    def test_a_time_or_a_zone_that_nobody_knows(self):
        no_time = ("UID:1", "SUMMARY:Party", "DTSTART:soon")
        far_away = ("UID:2", "SUMMARY:Call", "DTSTART;TZID=Mars/Base:20261228T100000", "DURATION:PT1H")
        found = importer.look(self.cal, ics_file(no_time, far_away))
        self.assertEqual(
            [(entry["title"], entry["start"]) for entry in found["sample"]], [("Call", "2026-12-28T10:00")]
        )
        self.assertEqual(
            found["problems"],
            [
                "Party: its time cannot be read. It is left out",
                "Call: unknown time zone Mars/Base, so it uses Europe/Athens",
            ],
        )

    def test_a_colon_inside_quotes(self):
        zone = "(UTC-05:00) Eastern Time (US & Canada)"
        found = importer.look(
            self.cal,
            ics_file(
                (
                    f'DTSTART;TZID="{zone}":20261228T100000',
                    'SUMMARY;LANGUAGE="broken:Call "Ana"',
                    'DESCRIPTION;ALTREP="data:text/html,%3Cb%3E":Bring: the plan',
                )
            ),
        )
        self.assertEqual(
            [(row["start"], row["title"], row["note"]) for row in found["rows"]],
            [("2026-12-28T10:00", 'Call "Ana"', "Bring: the plan")],
        )
        self.assertEqual(found["problems"], [f'Call "Ana": unknown time zone {zone}, so it uses Europe/Athens'])

    def test_a_rule_counts_its_days_in_its_own_zone(self):
        event = (
            "UID:1",
            "SUMMARY:Call",
            "DTSTART;TZID=America/New_York:20261221T200000",
            "DTEND;TZID=America/New_York:20261221T210000",
            "RRULE:FREQ=WEEKLY;BYDAY=MO",
            "EXDATE;TZID=America/New_York:20261228T200000",
        )
        self.assertEqual(
            self.read(event),
            [
                ("12-22T03:00", "12-22T04:00"),
                ("01-05T03:00", "01-05T04:00"),
                ("01-12T03:00", "01-12T04:00"),
                ("01-19T03:00", "01-19T04:00"),
            ],
        )

    def test_an_end_in_utc_is_the_last_day_in_the_zone_of_the_repeat(self):
        for zone, hour, end, last in (
            ("America/New_York", "09", "20270101T045959Z", "20261231"),  # the last second of 31 December there
            ("America/New_York", "09", "20261231T140000Z", "20261231"),
            ("America/New_York", "09", "20261231T135959Z", "20261230"),
            ("Asia/Tokyo", "07", "20261230T220000Z", "20261231"),
            ("Asia/Tokyo", "07", "20261231T145959Z", "20261231"),
            ("Asia/Tokyo", "07", "99991231T235959Z", None),
        ):
            with self.subTest(zone=zone, end=end):
                event = (
                    "UID:1",
                    "SUMMARY:Class",
                    f"DTSTART;TZID={zone}:20261228T{hour}0000",
                    "DURATION:PT1H",
                    f"RRULE:FREQ=DAILY;UNTIL={end}",
                )
                view = date(2026, 12, 20), date(2027, 1, 10)
                here = [found["start"] for found in ics.events(ics_file(event), *view, zone)[0]]
                self.assertEqual(here[-1][:10].replace("-", ""), last or "20270109")
                row = importer.look(self.cal, ics_file(event))["rows"][0]
                self.assertEqual(row["rrule"], f"FREQ=DAILY;UNTIL={last or '22000101'}")

    def test_an_alarm_is_not_the_event(self):
        alarm_last = ("UID:1", "SUMMARY:Call", START, "DURATION:PT2H", *ALARM)
        alarm_first = ("UID:1", "SUMMARY:Call", *ALARM, START, "DURATION:PT2H")
        for event in (alarm_last, alarm_first):
            self.assertEqual(self.read(event), [("12-28T10:00", "12-28T12:00")])
        self.taken(alarm_first)
        self.assertEqual(self.cal.store.all("item")[0]["note"], "")

    def test_a_letter_that_only_python_reads_as_a_new_line(self):
        found = importer.look(self.cal, ics_file(("UID:1", START, "SUMMARY:Talk\u2028DTSTART:20270101T100000")))
        self.assertEqual([entry["title"] for entry in found["sample"]], ["Talk DTSTART:20270101T100000"])

    def test_our_own_feed_comes_back_without_doubles(self):
        self.add("Clean", "2026-12-24T18:00", 30, rrule="FREQ=DAILY;COUNT=4")
        self.habit(minutes=30, time="07:00", goal={"kind": "days", "days": [0, 1, 2]})
        feed = ics.feed(self.cal).decode()
        self.assertGreater(feed.count("BEGIN:VEVENT"), 20)
        self.assertEqual(importer.look(self.cal, feed)["count"]["new"], 0)
        other = Calendar(self.folder / "other.db", zone=self.zone)
        self.assertEqual(importer.look(other, feed)["count"]["present"], 0, "in an empty calendar all of it is new")

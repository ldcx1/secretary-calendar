"""How much fits. No way into the calendar takes an entry that is too much, the good ones beside it stay, and an entry
that is in the data all the same never stops a view."""

import json
import random
import time

from core import api, ics, importer, limits, remind, tools
from core.clock import Wrong
from core.days import _mark_overlaps, apart
from core.google.event import wanted_entries
from tests.base import Case
from tests.test_import import ics_file

DAY = "2026-12-24"
GOOD = ("UID:good", "SUMMARY:Good", "DTSTART:20261224T100000")
MOST_SECONDS = 2  # SECURITY.md. Seconds of the processor: a wait for the other tests is no fault

FAR = {
    "before the first year": {"start": "0001-01-01T00:00"},
    "before the first year, in the east": {"start": "0001-01-01T00:00", "tz": "Asia/Tokyo"},
    "after the last year": {"start": "9999-12-31T23:00"},
    "a day after the last year": {"start": "9999-12-31"},
    "years with hours": {"start": f"{DAY}T10:00", "end": "2028-12-24T10:00"},
    "many years": {"start": DAY, "end": "2036-12-24"},
    "on itself each day": {"start": f"{DAY}T10:00", "end": "2027-02-10T10:00", "rrule": "FREQ=DAILY"},
}
VIEWS = {
    "week": lambda cal: api.call(cal, "GET", "/range", {"from": "2026-12-21", "to": "2026-12-28"}),
    "year": lambda cal: api.call(cal, "GET", "/year", {"year": "2026"}),
    "special": lambda cal: api.call(cal, "GET", "/special"),
    "tasks": lambda cal: cal.tasks({"state": "all", "kinds": ["task", "event", "special"]}),
    "numbers": lambda cal: api.call(cal, "GET", "/numbers/page"),
    "plan": lambda cal: api.call(cal, "POST", "/plan", body={"from": DAY, "to": "2026-12-31"}),
    "feed": lambda cal: ics.feed(cal, notes=True),
    "reminders": remind.due,
    "agent": lambda cal: tools.call(cal, "calendar_show", {}, "agent:x"),
    "Google": lambda cal: wanted_entries(cal, cal.settings()["google"]),
}


class Limits(Case):
    def views_work(self):
        for name, view in VIEWS.items():
            with self.subTest(view=name):
                began = time.process_time()
                view(self.cal)
                self.assertLess(time.process_time() - began, MOST_SECONDS)


class TheForm(Limits):
    def test_an_entry_that_is_too_much_is_refused(self):
        for name, times in FAR.items():
            with self.subTest(name), self.assertRaises(Wrong):
                self.cal.add({"title": "Odd", **times}, "you")

    def test_a_change_cannot_make_it_too_much(self):
        key = self.add("Trip", DAY, end="2027-02-20")
        for change in ({"rrule": "FREQ=DAILY"}, {"end": "2036-12-24"}, {"start": "1500-01-01"}):
            with self.subTest(change), self.assertRaises(Wrong):
                self.cal.change(key, change, "you")
        self.cal.change(key, {"rrule": "FREQ=MONTHLY"}, "you")
        self.views_work()

    def test_the_first_and_the_last_day(self):
        for day in ("1601-01-01", "2199-12-31"):
            key = self.add("Odd", day, rrule="FREQ=DAILY")
            self.assertEqual(self.cal.item(key)["start"], day)
            self.cal.change(key, {"start": f"{day}T23:30", "end": None, "tz": "Pacific/Kiritimati"}, "you")
        self.views_work()

    def test_one_day_of_a_repeat(self):
        key = self.add("Run", f"{DAY}T10:00", rrule="FREQ=DAILY")
        with self.assertRaises(Wrong):
            self.cal.change(key, {"start": "9999-12-31T10:00"}, "you", "2026-12-25")


class AFile(Limits):
    def good_and(self, *events):
        """The titles that the calendar has after a file with one good entry and one that is too much."""
        found = importer.run(self.cal, ics_file(GOOD, *events), "you")
        self.views_work()
        titles = [row["title"] for row in self.cal.store.all("item")]
        self.assertIn("Good", titles)
        return len(titles) - 1, found["problems"]

    def test_an_entry_that_is_too_much_is_left_out_with_a_word(self):
        for more in (
            ("DTSTART:00010102T000000", "DTEND:99991231T230000"),
            ("DTSTART:99991231T230000",),
            ("DTSTART;VALUE=DATE:99991231", "CATEGORIES:COUNTDOWN"),
            ("DTSTART:20200102T000000", "DTEND:20300101T000000", "RRULE:FREQ=DAILY"),
            ("DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20270224", "RRULE:FREQ=DAILY"),
        ):
            with self.subTest(more):
                added, problems = self.good_and(("UID:odd", "SUMMARY:Odd", *more))
                self.assertEqual((added, len(problems)), (0, 1))
                self.assertRegex(problems[0], "^Odd: .*It is left out$")

    def test_a_day_that_moved_too_far_stays_on_its_day(self):
        repeat = ("UID:run", "SUMMARY:Run", "DTSTART:20261221T080000", "RRULE:FREQ=DAILY")
        far = ("UID:run", "SUMMARY:Run", "RECURRENCE-ID:20261225T080000", "DTSTART:99991231T230000")
        near = ("UID:run", "SUMMARY:Run", "RECURRENCE-ID:20261226T080000", "DTSTART:20261226T200000")
        _, problems = self.good_and(repeat, far, near)
        self.assertRegex(problems[0], "^Run: its new time for 2026-12-25 cannot be used")
        want = [f"{DAY}T08:00", "2026-12-25T08:00", "2026-12-26T20:00"]
        self.assertEqual(self.starts(DAY, "2026-12-27", "Run"), want)

    def test_a_repeat_until_the_year_9999_has_no_end(self):
        for last in ("99991231", "99991231T235959Z"):
            _, problems = self.good_and(
                (f"UID:{last}", "SUMMARY:Run", "DTSTART:20261224T080000", f"RRULE:FREQ=DAILY;UNTIL={last}")
            )
            self.assertEqual(problems, [])
        self.assertEqual(len(self.starts("2199-12-31", title="Run")), 2)

    def test_a_task_of_a_backup_keeps_its_words(self):
        text = "\n".join(
            [
                "taskId,Title,List Name,Start Date,Timezone,Reminder",
                "1,Old,House,0001-01-01T00:00:00+0000,America/New_York,",
                "2,Late,House,9999-12-31T23:00:00+0000,Asia/Tokyo,",
                f"3,Bell,House,,,-P{'9' * 5000}D",
                f"4,Good,House,{DAY}T08:00:00+0000,UTC,",
            ]
        )
        found = importer.run(self.cal, text, "you")
        self.assertEqual((found["added"], len(found["problems"])), (4, 2))
        self.assertRegex(found["problems"][0], "^Old: .*It has no day now$")
        self.views_work()

    def test_a_week_with_too_many_entries(self):
        def each_day(number):
            return (f"UID:{number}", "SUMMARY:Bell", "DTSTART:20261224T080000", "RRULE:FREQ=DAILY")

        def one_day(number):
            return (f"UID:{number}", "SUMMARY:Bell", "DTSTART:20261224T080000")

        for event, count in ((each_day, 5000), (one_day, 20_000)):
            text = ics_file(*map(event, range(count)))
            began = time.process_time()
            with self.subTest(event), self.assertRaisesRegex(Wrong, "a week of the calendar has more than 5000"):
                importer.look(self.cal, text)
            self.assertLess(time.process_time() - began, MOST_SECONDS)

        importer.run(self.cal, ics_file(*map(each_day, range(400))), "you")
        self.views_work()
        with self.assertRaises(Wrong):  # the ones that are there count too
            importer.look(self.cal, ics_file(*map(each_day, range(1000, 1400))))

    def test_years_of_meetings_that_are_over_are_not_too_many(self):
        """Twenty years of a full calendar: each repeat has its end, and one takes the place of the other."""
        events = [
            (f"UID:{number}", "SUMMARY:Call", f"DTSTART:{2000 + number % 20}0{number % 9 + 1}03T080000", rule)
            for number in range(3000)
            for rule in (f"RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;UNTIL={2000 + number % 20}1231",)
        ]
        self.assertEqual(importer.look(self.cal, ics_file(*events))["count"]["new"], 3000)


class ALayer(Limits):
    def layer(self, name, text):
        folder = self.folder / "layers"
        folder.mkdir(exist_ok=True)
        (folder / name).write_text(text)
        found = VIEWS["week"](self.cal)
        self.views_work()
        return [block["title"] for block in found["blocks"]], found["layer_problems"]

    def test_one_event_that_is_years_long(self):
        odd = ("UID:odd", "SUMMARY:Odd", "DTSTART:19000102T000000", "DTEND:21000101T000000", "RRULE:FREQ=DAILY")
        titles, problems = self.layer("town.ics", ics_file(GOOD, odd))
        self.assertEqual(titles, ["Good"])
        self.assertRegex(problems[0], "^town: 1 of its dates .* left out$")

    def test_more_dates_than_a_page_can_draw(self):
        events = [(f"UID:{number}", "SUMMARY:Bell", "DTSTART:20261224T080000") for number in range(6000)]
        titles, problems = self.layer("town.ics", ics_file(*events))
        self.assertEqual(len(titles), 5000)
        self.assertRegex(problems[0], "only 5000 dates are shown")

    def test_a_list_with_odd_dates(self):
        good = {"date": DAY, "title": "Good"}
        odd = [
            {"start": "2026-12-00", "end": "2026-12-26"},
            {"start": f"{DAY}T10:00", "end": "9999-12-31T10:00"},
            {"start": "0001-01-01", "end": "9999-12-31"},
            {"date": ["x"]},
        ]
        titles, problems = self.layer("town.json", json.dumps({"dates": [*odd, good]}))
        self.assertEqual(titles, ["Good"])
        self.assertRegex(problems[0], "^town: 4 of its dates")

    def test_a_file_of_brackets(self):
        titles, problems = self.layer("deep.json", "[" * 200_000)
        self.assertEqual((titles, problems), ([], ["deep.json: RecursionError"]))


class InTheData(Limits):
    """A row that no way in would take, for example from an older version."""

    def put(self, table, **row):
        with self.cal.store.change("you", "Odd") as change:
            change.put(table, row)

    def test_a_view_shows_the_others(self):
        good = self.add("Good", f"{DAY}T10:00")
        run = self.add("Run", f"{DAY}T08:00", rrule="FREQ=DAILY")
        times = [
            {"start": "0001-01-01T00:00", "end": "0001-01-01T01:00", "tz": "Asia/Tokyo"},
            {"start": "9999-12-31T23:00", "end": "9999-12-31T23:30"},
            {"start": "0001-01-02T00:00", "end": "9999-12-31T23:00", "rrule": "FREQ=DAILY"},
            {"start": "2020-01-02T00:00", "end": "2030-01-01T00:00", "rrule": "FREQ=DAILY"},
            {"start": "9999-12-31", "end": "9999-12-31", "special": {"type": "countdown", "after": True}},
        ]
        for time_of_row in times:
            key = self.add("Odd", f"{DAY}T10:00")
            kind = "special" if "special" in time_of_row else "event"
            self.put("item", id=key, kind=kind, all_day=int(len(time_of_row["start"]) == 10), **time_of_row)
        far = {"start": "9999-12-31T23:00", "end": "9999-12-31T23:30"}
        self.put("occ", id=f"{run}|2026-12-25", owner=f"item:{run}", key="2026-12-25", state="open", patch={}, **far)

        self.views_work()
        self.assertEqual(self.starts(DAY, title="Good"), [f"{DAY}T10:00"])
        self.assertEqual(self.starts("2026-12-25", title="Run"), ["2026-12-25T08:00"])
        found = {task["title"]: task["start"] for task in self.cal.tasks({"text": "odd"})}
        self.assertEqual(found, {"Odd": None}, "a search finds it, so the person can repair it")
        self.assertEqual(self.cal.item(good)["title"], "Good")

    def test_a_view_has_an_end(self):
        key = self.add("Bell", f"{DAY}T10:00", rrule="FREQ=DAILY")
        row = self.cal.store.get("item", key)
        with self.cal.store.change("you", "Many") as change:
            for number in range(limits.MOST_IN_A_VIEW + 1000):
                change.put("item", {**row, "id": f"{number:012x}", "rrule": None})
        began = time.process_time()
        found = VIEWS["week"](self.cal)
        self.assertLess(time.process_time() - began, MOST_SECONDS)
        self.assertEqual(len(found["blocks"]), limits.MOST_IN_A_VIEW)
        self.assertTrue(found["is_cut"])


class Overlaps(Case):
    def test_the_same_marks_as_a_look_at_each_pair(self):
        chance = random.Random(7)
        for _ in range(300):
            blocks = [self.block(chance, number) for number in range(chance.randrange(2, 14))]
            _mark_overlaps(blocks)
            for block in blocks:
                others = [other for other in blocks if other is not block]
                want = any(self.is_beside(block, other) and not apart(block, other) for other in others)
                self.assertEqual(block["conflict"], want, blocks)

    def block(self, chance, number):
        start = chance.randrange(10, 40)
        end = start + chance.randrange(1, 15)
        return {
            "owner": f"item:{number}",
            "parent_id": chance.choice([None, "0", "1"]),
            "frame": chance.random() < 0.2,
            "start": f"{DAY}T{start}",
            "end": f"{DAY}T{end}",
            "all_day": False,
            "state": "open",
        }

    def is_beside(self, a, b):
        return a["start"] < b["end"] and b["start"] < a["end"]

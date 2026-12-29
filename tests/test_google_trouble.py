"""The copy in Google when something is wrong: many deletes, faults, lost answers, two programs, an old backup."""

import contextlib
import itertools
import json
import os
import random
import shutil
import sqlite3
from unittest import mock

from core import api, google, ics, remind
from core.calendar import Calendar
from core.clock import Wrong
from core.google import door
from core.google.event import read
from tests.google_server import span
from tests.test_google import Copying


class Trouble(Copying):
    def add_tasks(self, count):
        """Task 00, Task 01 and so on, on five days."""
        return [self.add(f"Task {i:02d}", f"2026-12-{24 + i % 5}T{8 + i % 9:02d}:00", 30) for i in range(count)]

    def test_many_deletes_at_one_time_are_not_believed(self):
        keys = self.add_tasks(20)
        self.go()
        for i in range(5):
            self.google.delete(f"Task {i:02d}")
        self.cal.change(keys[9], {"title": "Task 09 new"}, "you")
        for _ in range(2):
            self.go()
            self.assertEqual(self.count_deleted(keys), 0)
            self.assertEqual(len(self.google.shown()), 15, "nothing is sent again before the answer")
        state = google.state(self.cal)
        self.assertEqual((state["paused"]["why"], state["paused"]["count"], state["paused"]["of"]), ("deleted", 5, 20))
        self.assertIn("Task 09 new", self.titles(), "the way to Google goes on")
        self.assertIn("waits for your answer", google.notice(self.cal)[1])
        with self.assertRaises(Wrong):
            google.answer(self.cal, "new")
        api.call(self.cal, "POST", "/google", {}, {"answer": "again"})
        self.go()
        self.assertEqual((len(self.google.shown()), google.state(self.cal)["paused"], self.writes()), (20, None, []))

    def test_yes_they_were_deleted(self):
        keys = self.add_tasks(20)
        self.go()
        for i in range(12):
            self.google.delete(f"Task {i:02d}")
        self.go()
        google.answer(self.cal, "deleted")
        self.go()
        self.assertEqual(self.count_deleted(keys), 12)
        last = self.cal.store.changes(1)[0]
        self.assertEqual(last["title"], "Removed in Google: 12 entries")
        self.cal.store.undo(last["id"], "you")
        self.go()
        self.assertEqual((len(self.google.shown()), self.writes()), (20, []))

    def test_deletes_in_small_steps_add_up(self):
        keys = self.add_tasks(20)
        self.go()
        for i in range(8):
            self.google.delete(f"Task {i:02d}")
            self.go()
        self.assertLess(self.count_deleted(keys), 6)
        self.assertEqual(google.state(self.cal)["paused"]["why"], "deleted")

    def test_the_whole_calendar_is_gone(self):
        keys = self.add_tasks(4)
        self.go()
        self.google.calendars.clear()
        for _ in range(2):
            with self.assertRaisesRegex(google.Problem, "not there any more"):
                self.go()
        self.assertEqual(
            (
                google.state(self.cal)["paused"]["why"],
                self.count_deleted(keys),
                self.google.calendars,
            ),
            ("gone", 0, {}),
        )
        google.answer(self.cal, "new")
        self.go()
        self.assertEqual((len(self.google.shown()), google.state(self.cal)["paused"], self.writes()), (4, None, []))

    def test_after_410_missing_is_not_deleted(self):
        keys = self.add_tasks(9)
        self.go()
        self.google.delete("Task 01")
        self.google.edit("Task 02", summary="Task 02 phone")
        self.google.oldest_mark = 10**6
        self.go()
        self.assertEqual(self.count_deleted(keys), 0)
        self.assertEqual(self.item(keys[2])["title"], "Task 02 phone")
        self.google.oldest_mark = 0
        self.assertEqual(self.writes(), [])
        self.assertEqual(len(self.google.shown()), 9)

    def test_down_for_days(self):
        """The first round takes what the phone changed, then sends what changed here."""
        ana, ben, cleo = (self.add(title, "2026-12-24T14:00", 30) for title in ("Ana", "Ben", "Cleo"))
        self.go()
        self.at("2026-12-28T09:00")
        self.google.edit("Ana", **span("2026-12-29T09:00:00Z", "2026-12-29T09:30:00Z"))
        self.google.delete("Ben")
        self.google.add("From the phone", "2026-12-28T12:00:00Z", "2026-12-28T13:00:00Z")
        self.cal.change(cleo, {"start": "2026-12-30T10:00"}, "you")
        self.google.log.clear()
        self.go()
        methods = [method for method, path, _ in self.google.log if path != "/token"]
        self.assertLess(methods.index("GET"), methods.index("PUT"))
        self.assertEqual(
            (self.item(ana)["start"], bool(self.item(ben)["deleted_at"]), self.titles()),
            ("2026-12-29T11:00", True, ["Ana", "Cleo", "From the phone"]),
        )
        self.assertEqual(self.google.shown()["Cleo"]["start"]["dateTime"], "2026-12-30T08:00:00Z")
        self.assertEqual(self.writes(), [])

    def test_wait_longer_each_time(self):
        self.add("Ana", "2026-12-24T14:00", 30)
        self.google.faults = [
            None,
            (429, "rateLimitExceeded"),
            (403, "userRateLimitExceeded"),
            (503, "backendError"),
            (401, "authError"),
        ]
        self.go()
        self.assertEqual([int(seconds) for seconds in self.waits if seconds >= 1], [1, 2, 4])
        self.assertEqual(self.titles(), ["Ana"])
        self.google.faults = [(403, "forbidden")]
        with self.assertRaisesRegex(google.Problem, "403 forbidden"):
            self.go()
        self.assertEqual(google.state(self.cal)["error"]["text"], "Google says: 403 forbidden")
        self.go()
        self.assertIsNone(google.state(self.cal)["error"])

    def test_no_network(self):
        self.add("Ana", "2026-12-24T14:00", 30)
        with (
            mock.patch.object(door, "API", "http://127.0.0.1:1"),
            self.assertRaisesRegex(google.Problem, "no connection"),
        ):
            self.go()
        self.go()
        self.assertEqual(self.titles(), ["Ana"])

    def test_an_entry_that_google_refuses_stops_no_other(self):
        self.go()
        self.add("Refused", "2026-12-24T10:00", 30)
        self.add("Taken", "2026-12-25T10:00", 30)
        self.google.faults = [None, (400, "invalid")]  # the look, then the first event
        self.go()
        self.assertEqual((self.titles(), google.state(self.cal)["refused"]), (["Taken"], 1))
        self.go()
        self.assertEqual((self.titles(), google.state(self.cal)["refused"]), (["Refused", "Taken"], None))

    def test_an_event_of_another_organizer_stops_no_other(self):
        """Google lets only the organizer write it. The version here waits, and the settings count it."""
        key = self.add("Clinic", "2026-12-24T10:00", 30)
        self.go()
        self.cal.change(key, {"title": "Clinic, moved"}, "you")
        self.add("Later", "2026-12-28T10:00", 30)
        refused = (403, "forbiddenForNonOrganizer")
        self.google.faults = [None, None, refused]  # the look, the event, the write
        self.go()
        self.assertEqual((self.titles(), google.state(self.cal)["refused"]), (["Clinic", "Later"], 1))
        self.cal.remove(key, "you")
        self.google.faults = [None, refused]
        self.go()
        self.assertEqual((self.titles(), google.state(self.cal)["refused"]), (["Clinic", "Later"], 1))
        self.go()
        self.assertEqual((self.titles(), google.state(self.cal)["refused"]), (["Later"], None))

    def test_changed_here_and_deleted_there_in_the_same_moment(self):
        key = self.add("Call Ana", "2026-12-24T10:00", 30)
        self.go()
        self.cal.change(key, {"start": "2026-12-24T17:00"}, "you")
        send = door.http_ask

        def ask(method, url, headers, data=None):
            if method == "PUT":
                self.google.delete("Call Ana")
            return send(method, url, headers, data)

        with mock.patch.object(door, "http_ask", ask):
            self.go()
        self.assertEqual(self.google.shown()["Call Ana"]["start"]["dateTime"], "2026-12-24T15:00:00Z")
        self.assertIsNone(self.item(key)["deleted_at"])

    def test_a_round_that_broke_makes_no_doubles(self):
        self.add_tasks(9)
        self.google.faults = [None] * 5 + [(403, "forbidden")]
        with self.assertRaises(google.Problem):
            self.go()
        with self.cal.store.open() as db:  # the events are in Google, but this side did not write it down
            db.execute("DELETE FROM google_event")
        self.go()
        self.assertEqual((len(self.google.shown()), len(self.cal.store.all("item"))), (9, 9))

    def test_an_older_backup(self):
        self.add("Ana", "2026-12-24T14:00", 30)
        self.go()
        old = self.folder / "old.db"
        with (
            contextlib.closing(sqlite3.connect(self.cal.store.path)) as source,
            contextlib.closing(sqlite3.connect(old)) as copy,
        ):
            source.backup(copy)
        self.add("Newer", "2026-12-25T14:00", 30)
        self.go()
        self.cal = Calendar(old)
        self.go()
        self.assertEqual(
            sorted(item["title"] for item in self.cal.store.all("item")),
            ["Ana", "Newer"],
            "what was only in Google comes back",
        )
        self.assertEqual((self.titles(), self.writes()), (["Ana", "Newer"], []))

    def test_a_time_that_the_calendar_cannot_have(self):
        """It goes back to the time from here, and the changes after it still come."""
        for number, (start, end) in enumerate(
            (
                ("9999-12-31T21:30:00Z", "9999-12-31T22:30:00Z"),
                ("9999-12-31T22:30:00Z", "9999-12-31T23:30:00Z"),
                ("9999-12-30", "9999-12-31"),
                ("2500-01-01T10:00:00Z", "2500-01-01T11:00:00Z"),
                ("0001-01-01T00:30:00Z", "0001-01-01T01:30:00Z"),
                ("0001-01-01T00:30:00+05:00", "0001-01-01T01:30:00+05:00"),
            )
        ):
            with self.subTest(start):
                title, later = f"Bread {number}", f"Later {number}"
                key = self.add(title, "2026-12-24T14:00", 30)
                self.go()
                self.google.edit(title, **span(start, end))
                self.go()
                self.google.add(later, "2026-12-26T10:00:00Z", "2026-12-26T11:00:00Z")
                self.go()
                self.assertIn(later, [item["title"] for item in self.cal.store.all("item")])
                self.assertEqual(self.item(key)["start"], "2026-12-24T14:00")
                self.assertEqual(self.google.shown()[title]["start"]["dateTime"], "2026-12-24T12:00:00Z")
                self.assertEqual(self.writes(), [])
                said = [change["title"] for change in self.cal.store.changes(5, "google")]
                self.assertIn(f"Not taken from Google: {title}", " ".join(said))

    def test_two_programs(self):
        self.add("Ana", "2026-12-24T14:00", 30)
        with google.Copy(self.cal, self.door()).alone(), self.assertRaises(google.Busy):
            self.go()
        self.go()
        self.assertEqual(self.titles(), ["Ana"])

    def test_the_key_and_the_titles_stay_out_of_the_errors_and_the_data(self):
        self.add("Very secret", "2026-12-24T14:00", 30)
        self.google.faults = [(418, "teapot")]
        with self.assertRaises(google.Problem) as fault:
            self.go()
        self.go()
        self.google.refresh = "another"
        self.google.access = "another"
        with self.assertRaisesRegex(google.Problem, "Sign in again") as over:
            self.go()
        for text in (
            str(fault.exception),
            str(over.exception),
            json.dumps(google.state(self.cal)),
            json.dumps(self.cal.start()),
            ics.feed(self.cal).decode(),
        ):
            for word in ("refresh-secret", "secret-1", "access-"):
                self.assertNotIn(word, text)
        self.assertNotIn("Very secret", str(fault.exception) + json.dumps(google.state(self.cal)))
        for name in self.folder.glob("data.db*"):
            for word in (b"refresh-secret", b"secret-1", b"access-"):
                self.assertNotIn(word, name.read_bytes())

    def test_a_redirect_does_not_take_the_key_along(self):
        self.google.answer = lambda *a: (302, {})
        with self.assertRaisesRegex(google.Problem, "302"):
            self.go()

    def test_a_reminder_when_it_waits(self):
        self.add_tasks(9)
        self.go()
        for i in range(5):
            self.google.delete(f"Task {i:02d}")
        self.go()
        self.cal.set_settings(
            {"ntfy": {"url": "https://ntfy.example.org", "topic": "x"}, "remind": {"task": []}}, "you"
        )
        sent = []
        with mock.patch.dict(remind.SEND, ntfy=lambda cal, to, text, key: sent.append(text)):
            remind.once(self.cal)
            remind.once(self.cal)
        self.assertEqual(sent, ["The copy in Google waits for your answer. Look in the settings"])

    def test_off(self):
        self.set(on=False)
        self.assertFalse(self.go())
        self.assertEqual(self.google.log, [])


class PowerCut(Exception):
    pass


class Wild(Copying):
    """Many changes on both sides, with faults and lost answers in between. In the end both sides are the same, and
    nothing is there two times. More seeds: SEEDS=50."""

    def test_a_wild_week(self):
        for seed in range(int(os.environ.get("SEEDS", 3))):
            with self.subTest(seed=seed):
                self.start_again()
                self.random = random.Random(seed)
                self.new_titles = (f"T{number}" for number in itertools.count())
                self.wild_week()

    def start_again(self):
        self.google.calendars.clear()
        self.addCleanup(shutil.rmtree, self.folder, ignore_errors=True)
        self.folder = self.folder / "next"
        self.folder.mkdir()
        self.cal = Calendar(self.folder / "data.db", zone=self.zone)
        self.set(on=True)

    def wild_week(self):
        for _ in range(6):
            self.add(next(self.new_titles), self.any_time(), 30)
        self.add("Mail", "2026-12-21T09:00", 15, rrule="FREQ=DAILY;COUNT=8")
        self.habit("Run", time="18:00", goal={"kind": "days", "days": [2, 3]})
        self.most_items = 8
        self.go()
        for _ in range(14):
            for _ in range(self.random.randint(0, 3)):
                self.change_here()
            for _ in range(self.random.randint(0, 2)):
                self.change_on_the_phone()
            self.round_with_faults()
            self.answer_the_question(self.random.choice(("again", "deleted")))
        for _ in range(3):
            self.go()
            self.answer_the_question("again")
        self.check_that_both_sides_are_the_same()

    def any_time(self):
        day, hour, minute = self.random.randint(20, 31), self.random.randint(7, 20), self.random.randint(0, 59)
        return f"2026-12-{day}T{hour:02d}:{minute:02d}"

    def change_here(self):
        rows = self.cal.store.all("item", "deleted_at IS NULL AND rrule IS NULL")
        what = self.random.random()
        if what < 0.3 or not rows:
            self.add(next(self.new_titles), self.any_time(), self.random.randint(1, 90))
            self.most_items += 1
            return
        key = self.random.choice(rows)["id"]
        if what < 0.6:
            change = self.random.choice(({"start": self.any_time()}, {"title": next(self.new_titles)}))
            self.cal.change(key, change, "you")
        elif what < 0.75:
            self.cal.remove(key, "you")
        elif what < 0.9:
            self.cal.set_state(key, self.random.choice(("done", "open")), "you")
        else:
            with contextlib.suppress(Wrong):
                self.cal.store.undo(self.cal.store.changes(1)[0]["id"], "you")

    def change_on_the_phone(self):
        event = self.random.choice(self.google.events())
        what = self.random.random()
        hour = self.random.randint(0, 22)
        if what < 0.35:
            self.google.change(event, **span(f"2026-12-26T{hour:02d}:10:00Z", f"2026-12-26T{hour + 1:02d}:03:00Z"))
        elif what < 0.55:
            self.google.change(event, summary=next(self.new_titles))
        elif what < 0.7:
            self.google.change(event, status="cancelled")
        elif what < 0.8:
            self.google.change(event, colorId="3")
        else:
            start, end = f"2026-12-27T{hour:02d}:00:00Z", f"2026-12-27T{hour + 1:02d}:00:00Z"
            self.google.add(next(self.new_titles), start, end)
            self.most_items += 1

    def round_with_faults(self):
        if self.random.random() < 0.15:
            self.google.oldest_mark = len(self.google.only["log"]) + 1
        if self.random.random() < 0.3:
            good_answers = [None] * self.random.randint(0, 6)
            self.google.faults = [*good_answers, self.random.choice(((403, "forbidden"), (503, "backendError")))]
        send = door.http_ask
        if self.random.random() < 0.3:
            send = self.power_cut_after(self.random.randint(1, 12))
        with mock.patch.object(door, "http_ask", send), contextlib.suppress(google.Problem, PowerCut):
            self.go()
        self.google.oldest_mark = 0
        self.google.faults = []

    @staticmethod
    def power_cut_after(requests):
        """Google does the last request, but the program ends before it knows."""
        send = door.http_ask
        numbers = itertools.count(1)

        def ask(method, url, headers, data=None):
            answer = send(method, url, headers, data)
            if next(numbers) == requests:
                raise PowerCut
            return answer

        return ask

    def answer_the_question(self, answer):
        if google.state(self.cal)["paused"]:
            google.answer(self.cal, answer)

    def check_that_both_sides_are_the_same(self):
        wanted = google.Copy(self.cal, None).wanted().values()
        here = sorted((entry["title"], entry["start"], entry["end"]) for entry in wanted)
        times = [(event["summary"], read(event)) for event in self.google.events()]
        there = sorted((title, time["start"], time["end"]) for title, time in times)
        self.assertEqual(here, there)
        self.assertEqual(self.writes(), [])
        self.assertLessEqual(len(self.cal.store.all("item")), self.most_items)

"""What the calendar may cost, with three years of data (years.py). The limits: docs/development.md, "What it needs".

A busy computer changes the time of a request, but not its work. So these tests count the work: files that are opened,
questions to SQLite, steps in SQLite, calls in Python, bytes of memory. Only one test looks at the time."""

import http.client
import json
import os
import pathlib
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import tracemalloc
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest import mock

from core import api, clock, remind
from core.calendar import Calendar
from tests import years
from tests.base import WED, Case
from tests.test_import import ics_file

ROOT = pathlib.Path(__file__).resolve().parent.parent
MONDAY = clock.to_day("2026-12-21")
STEPS_AT_A_TIME = 100
MB = 1_000_000

START = ("GET", "/start")
PROPOSALS = ("GET", "/proposals")
YEAR = ("GET", "/year", {"year": "2026"})
OPEN_TASKS = ("POST", "/tasks", {}, {"query": {}})
WITHOUT_A_DAY = ("POST", "/tasks", {}, {"query": {"when": "none", "kinds": ["task"]}})
DONE_TASKS = ("POST", "/tasks", {}, {"query": {"state": "done"}})
SEARCH = ("POST", "/tasks", {}, {"query": {"state": "all", "text": "map"}})
NUMBERS = ("GET", "/numbers/page")
HABITS = ("GET", "/habits")


data_of_years = pathlib.Path(tempfile.mkdtemp())


def setUpModule():
    with mock.patch.dict(os.environ, CAL_NOW=WED):
        years.fill(Calendar(data_of_years / "data.db", zone=Case.zone))


def tearDownModule():
    shutil.rmtree(data_of_years)


def days(weeks, first=MONDAY):
    return "GET", "/range", {"from": str(first), "to": str(first + timedelta(weeks=weeks))}


class Work:
    """What happens inside of `with Work() as work`."""

    def __init__(self):
        self.opened = 0
        self.questions = 0
        self.steps = 0
        self.calls = 0

    def _connect(self, *args, **options):
        self.opened += 1
        db = self._real_connect(*args, **options)
        db.set_trace_callback(self._count_question)
        db.set_progress_handler(self._count_steps, STEPS_AT_A_TIME)
        return db

    def _count_question(self, _):
        self.questions += 1

    def _count_steps(self):
        self.steps += STEPS_AT_A_TIME

    def _count_call(self, _, event, __):
        if event in ("call", "c_call"):
            self.calls += 1

    def __enter__(self):
        self._real_connect = sqlite3.connect
        sqlite3.connect = self._connect
        sys.setprofile(self._count_call)
        return self

    def __exit__(self, *_):
        sys.setprofile(None)
        sqlite3.connect = self._real_connect


class WithThreeYears(Case):
    def setUp(self):
        super().setUp()
        shutil.copy(data_of_years / "data.db", self.folder / "data.db")


class Budget(WithThreeYears):
    def open_calendar(self):
        return Calendar(self.folder / "data.db")

    def switch_reminders_on(self):
        self.open_calendar().set_settings({"ntfy": {"url": "https://ntfy.example.org", "topic": "calendar"}}, "you")

    def ask(self, request):
        return api.call(self.open_calendar(), *request)

    def assert_work(self, run, *, questions, steps, calls):
        run()  # the first time fills what Python remembers
        with Work() as work:
            run()
        self.assertLessEqual(work.opened, 4)
        self.assertLessEqual(work.questions, questions)
        self.assertLessEqual(work.steps, steps)
        self.assertLessEqual(work.calls, calls)

    def test_work_of_a_page_that_is_only_open(self):
        self.assert_work(lambda: self.ask(START), questions=25, steps=230_000, calls=5_000)

    def test_work_of_the_days(self):
        self.assert_work(lambda: self.ask(days(1)), questions=60, steps=420_000, calls=45_000)
        self.assert_work(lambda: self.ask(days(6)), questions=100, steps=500_000, calls=120_000)
        self.assert_work(lambda: self.ask(YEAR), questions=25, steps=600_000, calls=750_000)

    def test_work_of_the_lists(self):
        self.assert_work(lambda: self.ask(OPEN_TASKS), questions=20, steps=500_000, calls=150_000)
        self.assert_work(lambda: self.ask(WITHOUT_A_DAY), questions=20, steps=500_000, calls=150_000)
        self.assert_work(lambda: self.ask(HABITS), questions=200, steps=120_000, calls=70_000)

    def test_work_of_a_large_calendar_of_somebody_else(self):
        event = "DTSTART:20200106T100000Z", "DTEND:20200106T110000Z", "SUMMARY:Meeting"
        (self.folder / "layers").mkdir()
        (self.folder / "layers" / "work.ics").write_text(ics_file(*[event] * 2000))
        self.assert_work(lambda: self.ask(days(1)), questions=60, steps=420_000, calls=200_000)

    def test_work_of_the_reminders(self):
        self.switch_reminders_on()
        self.assert_work(lambda: remind.once(self.open_calendar()), questions=25, steps=430_000, calls=40_000)

    def test_time_in_the_middle(self):
        """Ten times the limits of docs/development.md: this fails for a fault, and not for a busy computer."""
        for request, milliseconds in ((days(1), 30), (days(6), 60), (YEAR, 250)):
            times = []
            for _ in range(3):
                start = time.process_time()
                self.ask(request)
                times.append(1000 * (time.process_time() - start))
            self.assertLess(sorted(times)[1], 10 * milliseconds)

    def test_no_request_needs_much_memory(self):
        """All of them read the rows one after the other, or only the ones that they need."""
        for request in (START, days(1), days(6), YEAR, OPEN_TASKS, DONE_TASKS, SEARCH, NUMBERS, HABITS):
            with self.subTest(request[1]):
                self.ask(request)
                tracemalloc.start()
                self.ask(request)
                _, most = tracemalloc.get_traced_memory()
                tracemalloc.stop()
                self.assertLess(most, 20 * MB)

    def test_a_day_of_reminders_leaves_nothing_in_the_memory(self):
        self.switch_reminders_on()
        sent = []
        with mock.patch.dict("core.messengers.SEND", ntfy=lambda *message: sent.append(None)):
            self._send_the_reminders_of(MONDAY)
            tracemalloc.start()
            self._send_the_reminders_of(MONDAY + timedelta(days=1))
            left, _ = tracemalloc.get_traced_memory()
            tracemalloc.stop()
        self.assertGreater(len(sent), 10)
        self.assertLess(left, 0.5 * MB)

    def _send_the_reminders_of(self, day):
        for minutes in range(0, clock.MINUTES_OF_A_DAY, 15):
            self.at(clock.wall(clock.at(day, minutes)))
            remind.once(self.open_calendar())


only_linux = unittest.skipUnless(
    pathlib.Path("/proc/self/status").exists(), "only Linux says how much memory a program has"
)


@only_linux
class InHermes(WithThreeYears):
    def test_memory_that_the_plugin_adds(self):
        environment = {**os.environ, "CALENDAR_DATA": str(self.folder)}
        command = [sys.executable, "-m", "tests.memory_in_hermes"]
        answer = subprocess.run(command, cwd=ROOT, env=environment, capture_output=True, text=True, check=True)
        self.assertLess(float(answer.stdout), 40)


@only_linux
class Server(WithThreeYears):
    """The program that really runs, asked as the page asks."""

    def setUp(self):
        super().setUp()
        command = [sys.executable, "-m", "core.serve", "--data", str(self.folder), "--port", "0", "--no-login"]
        self.process = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.PIPE, text=True)
        self.addCleanup(self._stop)
        self.port = int(self.process.stdout.readline().rpartition(":")[2])

    def _stop(self):
        self.process.kill()
        self.process.wait()
        self.process.stdout.close()

    def ask(self, request, base="/api"):
        method, path, query, body = (*request, None, None)[:4]
        fields = "&".join(f"{name}={value}" for name, value in (query or {}).items())
        headers = {"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{self.port}"}
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        connection.request(method, f"{base}{path}?{fields}", body and json.dumps(body), headers)
        answer = connection.getresponse()
        answer.read()
        connection.close()
        self.assertEqual(answer.status, 200)

    def memory(self, which="VmRSS:"):
        """MB now, or the most so far ("VmHWM:")."""
        status = pathlib.Path(f"/proc/{self.process.pid}/status").read_text()
        return int(status.partition(which)[2].split()[0]) / 1024

    def add_a_task_and_look(self, week):
        """What the page asks for after a change."""
        new = {"title": "Buy glue", "start": f"{week}T15:00"}
        for request in (("POST", "/item", {}, new), START, PROPOSALS, days(1, week), WITHOUT_A_DAY):
            self.ask(request)

    def test_memory_after_many_requests(self):
        for number in range(50):
            self.add_a_task_and_look(MONDAY - timedelta(weeks=number))
            if number % 20 == 0:
                for request in (days(6), YEAR, NUMBERS, DONE_TASKS, OPEN_TASKS):
                    self.ask(request)
        self.assertLess(self.memory(), 60)

    def at_one_time(self, times, *request):
        with ThreadPoolExecutor(times) as askers:
            for answer in [askers.submit(self.ask, *request) for _ in range(times)]:
                answer.result()

    def test_memory_when_six_devices_ask_for_the_feed(self):
        secret = api.call(Calendar(self.folder / "data.db"), "PUT", "/feed", None, {"on": True})["secret"]
        self.at_one_time(6, ("GET", f"/feed/{secret}.ics"), "")
        self.assertLess(self.memory("VmHWM:"), 80)

    def test_memory_when_many_pages_ask_at_one_time(self):
        for request in (days(6), YEAR, OPEN_TASKS):
            self.at_one_time(20, request)
        self.assertLess(self.memory("VmHWM:"), 80)


if __name__ == "__main__":
    unittest.main()

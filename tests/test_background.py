"""The reminders, the copy in Google and the end of lost orders run in one program only, also when several have the same
data open."""

import contextlib
import sqlite3
import subprocess
import sys
import threading
import unittest
from unittest import mock

from core import background, google, propose, remind, work
from tests.base import Case

SECONDS = 20
ANOTHER_PROGRAM = """
import sys, time
from core import background
from core.calendar import Calendar

def do(stop, open_calendar):
    print("begun", flush=True)
    stop.wait()

background.start(sys.argv[2], do, lambda: Calendar(sys.argv[1]))
time.sleep(600)
"""


class OneProgram(Case):
    def setUp(self):
        super().setUp()
        self.begun = threading.Event()
        self.threads = []
        self.enterContext(mock.patch.object(background, "SECONDS_TO_LOOK_AGAIN", 0.05))

    def tearDown(self):
        for thread in self.threads:
            thread.stop.set()
            thread.join(SECONDS)
        super().tearDown()

    def another_program(self, name):
        """It does this work when the function comes back."""
        command = [sys.executable, "-c", ANOTHER_PROGRAM, str(self.folder / "data.db"), name]
        program = subprocess.Popen(command, stdout=subprocess.PIPE, text=True)
        self.addCleanup(program.wait)
        self.addCleanup(program.stdout.close)
        self.addCleanup(program.kill)
        self.assertEqual(program.stdout.readline(), "begun\n")
        return program

    def work(self, stop, open_calendar):
        self.begun.set()
        stop.wait()

    def start(self, start, *args):
        thread = start(*args)
        self.threads.append(thread)
        return thread

    def test_the_second_program_waits_and_takes_over(self):
        first = self.another_program("reminders")
        self.start(background.start, "reminders", self.work, lambda: self.cal)
        self.assertFalse(self.begun.wait(0.5))
        first.kill()
        self.assertTrue(self.begun.wait(SECONDS))

    def test_each_work_has_its_own_place(self):
        """One program can send the reminders, and another one makes the copy in Google."""
        self.another_program("reminders")
        self.start(background.start, "google", self.work, lambda: self.cal)
        self.assertTrue(self.begun.wait(SECONDS))

    def test_a_second_start_replaces_the_first(self):
        """Hermes loads the plugin again after an update."""
        first = self.start(background.start, "reminders", self.work, lambda: self.cal)
        self.assertTrue(self.begun.wait(SECONDS))
        self.begun.clear()
        self.start(background.start, "reminders", self.work, lambda: self.cal)
        self.assertTrue(self.begun.wait(SECONDS))
        self.assertFalse(first.is_alive())

    def test_a_fault_at_the_start_is_in_the_log_and_not_the_end(self):
        answers = [RuntimeError("the disk is away"), self.cal]

        def open_calendar():
            answer = answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer

        with self.assertLogs("core.background", "WARNING") as log:
            self.start(background.start, "reminders", self.work, open_calendar)
            self.assertTrue(self.begun.wait(SECONDS))
        self.assertIn("the disk is away", log.output[0])

    def test_a_link_in_the_place_of_the_lock(self):
        """It would lock the data of another program, and change how that one writes."""
        other = self.folder / "another-program.db"
        with contextlib.closing(sqlite3.connect(other)) as db:
            db.execute("PRAGMA journal_mode = WAL")
        before = other.read_bytes()
        link = self.folder / "reminders.lock"
        link.symlink_to(other)
        with self.assertLogs("core.background", "WARNING") as log:
            self.start(background.start, "reminders", self.work, lambda: self.cal)
            self.assertFalse(self.begun.wait(0.5))
        self.assertIn("reminders.lock is a link", log.output[0])
        self.assertEqual(other.read_bytes(), before)
        link.unlink()
        self.assertTrue(self.begun.wait(SECONDS))

    def test_the_orders_of_a_program_that_runs_stay(self):
        """Hermes loads the plugin in one more program beside a chat with another agent."""
        propose.store(self.cal, "plan", "agent:assistant", "A plan", [], state="working")
        first = self.another_program("orders")
        thread = self.start(work.start, lambda: self.cal)
        thread.join(0.5)
        self.assertEqual([order["state"] for order in propose.open_ones(self.cal)], ["working"])
        first.kill()
        for _ in range(SECONDS * 20):
            if propose.open_ones(self.cal)[0]["state"] == "failed":
                return
            thread.join(0.05)
        self.fail("nobody gives up the orders of a program that ended")

    def test_the_reminders_and_google_wait_too(self):
        self.cal.set_settings({"google": {"on": True}}, "you")
        for name, module, round_of_it in (("reminders", remind, "once"), ("google", google, "_key_path_of")):
            with self.subTest(name):
                first = self.another_program(name)
                with (
                    mock.patch.object(module, "SECONDS_BETWEEN_ROUNDS", 0.01),
                    mock.patch.object(module, round_of_it, side_effect=lambda *args, **more: self.begun.set()),
                ):
                    self.begun.clear()
                    self.start(module.start, lambda: self.cal)
                    self.assertFalse(self.begun.wait(0.5))
                    first.kill()
                    self.assertTrue(self.begun.wait(SECONDS))


if __name__ == "__main__":
    unittest.main()

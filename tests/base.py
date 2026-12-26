"""What the tests share: an empty calendar in a temporary folder, and a fixed time."""

import os
import pathlib
import shutil
import tempfile
import unittest

from core.calendar import Calendar
from core.clock import timedelta, to_day

WED = "2026-12-23T10:00"


class Case(unittest.TestCase):
    zone = "Europe/Athens"

    def setUp(self):
        self.at(WED)
        self.folder = pathlib.Path(tempfile.mkdtemp())
        self.cal = Calendar(self.folder / "data.db", zone=self.zone)

    def tearDown(self):
        os.environ.pop("CAL_NOW", None)
        shutil.rmtree(self.folder)

    def at(self, moment):
        os.environ["CAL_NOW"] = moment

    def add(self, title, start=None, minutes=None, **more):
        fields = {"title": title, "start": start, "minutes": minutes}
        given = {name: value for name, value in fields.items() if value}
        return self.cal.add({**given, **more}, "you")["id"]

    def habit(self, name="Run", **more):
        return self.cal.put_habit({"name": name, "since": "2026-12-01", **more}, "you")["id"]

    def place(self, name, color="green"):
        return self.cal.put_simple("place", {"name": name, "color": color}, "you")["id"]

    def blocks(self, start, end=None, title=None):
        """[(title, start, end, state)] from start to the day before end."""
        end = end or str(to_day(start) + timedelta(days=1))
        found = [block for block in self.cal.range(start, end)["blocks"] if title in (None, block["title"])]
        found.sort(key=lambda block: block["start"])
        return [(block["title"], block["start"], block["end"], block["state"]) for block in found]

    def starts(self, start, end=None, title=None):
        return [block_start for _, block_start, _, _ in self.blocks(start, end, title)]

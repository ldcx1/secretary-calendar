"""The focus timer."""

from core import api
from core.clock import Wrong
from tests.base import Case


class Focus(Case):
    def test_real_time(self):
        key = self.add("Write", "2026-12-23T10:00", 60)
        self.cal.focus_start({"owner": f"item:{key}", "kind": "pomodoro"}, "you")
        with self.assertRaises(Wrong):
            self.cal.focus_start({"title": "Two at a time"}, "you")
        self.at("2026-12-23T10:25")
        ended = self.cal.focus_stop("you", "good")
        self.assertEqual((ended["state"], ended["end"], ended["note"]), ("done", "2026-12-23T10:25", "good"))
        self.assertEqual(
            [(f["title"], f["start"], f["end"]) for f in self.cal.range("2026-12-23", "2026-12-24")["focus"]],
            [("Write", "2026-12-23T10:00", "2026-12-23T10:25")],
        )

    def test_under_a_minute_is_not_kept(self):
        self.cal.focus_start({"title": "By mistake"}, "you")
        self.cal.focus_stop("you")
        self.assertIsNone(self.cal.focus_now())
        self.assertEqual(self.cal.range("2026-12-23", "2026-12-24")["focus"], [])

    def test_two_pages_end_the_same_round(self):
        first = self.cal.focus_start({"kind": "pomodoro"}, "you")
        self.at("2026-12-23T10:25")
        for _ in range(2):
            api.call(self.cal, "POST", "/focus/stop", None, {"id": first["id"], "minutes": 25})
        self.at("2026-12-23T10:30")
        second = self.cal.focus_start({"kind": "pomodoro"}, "you")
        self.assertEqual(self.cal.focus_stop("you", minutes=25, only=first["id"])["end"], "2026-12-23T10:25")
        self.assertEqual(self.cal.focus_now()["id"], second["id"], "the late page does not stop the next round")

    def test_a_time_that_you_write_yourself(self):
        key = self.add("Write")
        time = {"start": "2026-12-22T09:00", "end": "2026-12-22T10:10"}
        made = api.call(self.cal, "POST", "/focus/add", None, {"owner": f"item:{key}", **time})
        found = self.cal.range("2026-12-22", "2026-12-23")["focus"]
        self.assertEqual([(one["title"], one["start"], one["end"]) for one in found], [("Write", *time.values())])
        api.call(self.cal, "POST", f"/focus/{made['id']}/remove")
        self.assertEqual(self.cal.range("2026-12-22", "2026-12-23")["focus"], [])
        with self.assertRaisesRegex(Wrong, "the end is before the start"):
            self.cal.focus_add({"start": time["end"], "end": time["start"]}, "you")

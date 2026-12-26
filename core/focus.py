"""Focus: the time that you really used."""

from datetime import timedelta

from . import clock
from .clock import MINUTES_OF_A_DAY, Wrong
from .fields import body, id_of_new, line, number, one_of
from .store import new_id

LONGEST_NOTE = 2000


class FocusPart:
    def focus_now(self):
        running = self.store.all("focus", "state = 'running'", order="start DESC")
        return running[0] if running else None

    def focus_start(self, data, who):
        if self.focus_now():
            raise Wrong("a focus runs already")
        row = {
            "id": new_id(),
            "round": data.get("round") or new_id(),
            "owner": data.get("owner") or None,
            "key": data.get("key"),
            "title": self._focus_title(data),
            "start": clock.wall(self.now()),
            "end": None,
            "kind": one_of(data.get("kind", "stopwatch"), ("pomodoro", "stopwatch"), "kind"),
            "note": "",
            "state": "running",
        }
        self._save_focus(row, who)
        return row

    def focus_stop(self, who, note=None, minutes=None, only=None):
        """Stop the clock. A pause is the end of one part, and the next part has the same `round`.
        `only` names one focus: when another page stopped it before, nothing happens."""
        row = self.focus_now()
        if only and (not row or row["id"] != only):
            return self.store.get("focus", str(only)) or {}
        if not row:
            raise Wrong("no focus runs")
        begin = clock.to_wall(row["start"])
        end = self.now()
        if minutes:
            end = min(end, begin + timedelta(minutes=number(minutes, 1, MINUTES_OF_A_DAY, "minutes")))
        is_too_short = end - begin < timedelta(minutes=1)
        ended = {**row, "end": clock.wall(end), "state": "done", "note": body(note, LONGEST_NOTE)}
        with self.store.change(who, f"Focus ends: {row['title']}") as change:
            if is_too_short:
                change.drop("focus", row["id"])
            else:
                change.put("focus", ended)
        return ended

    def focus_add(self, data, who):
        begin = clock.to_wall(data.get("start"))
        end = clock.to_wall(data.get("end"))
        if not begin < end <= begin + timedelta(days=1):
            raise Wrong("the end is before the start")
        row = {
            "id": id_of_new(data),
            "round": new_id(),
            "owner": data.get("owner"),
            "key": data.get("key"),
            "title": self._focus_title(data),
            "start": clock.wall(begin),
            "end": clock.wall(end),
            "kind": "stopwatch",
            "note": body(data.get("note"), LONGEST_NOTE),
            "state": "done",
        }
        self._save_focus(row, who)
        return row

    def focus_drop(self, key, who):
        with self.store.change(who, "Remove a focus") as change:
            change.drop("focus", key)

    def focus_blocks(self, start, end):
        """The measured times between two days. One that still runs goes until now."""
        now = clock.wall(self.now())
        rows = self.store.all("focus", "start < ? AND (end >= ? OR end IS NULL)", (str(end), str(start)), "start")
        habit_colors = {f"habit:{habit['id']}": habit["color"] for habit in self.store.all("habit")}
        list_colors = {one["id"]: one["color"] for one in self.store.all("list")}
        blocks = []
        for row in rows:
            color = habit_colors.get(row["owner"])
            if row["owner"] and not color:
                item = self.store.get("item", row["owner"].removeprefix("item:"))
                color = item and (item["color"] or list_colors.get(item["list_id"]))
            blocks.append({**row, "end": row["end"] or now, "color": color or "gray"})
        return blocks

    def _save_focus(self, row, who):
        with self.store.change(who, f"Focus: {row['title']}") as change:
            change.put("focus", row)

    def _focus_title(self, data):
        """The title of its task or habit ("item:3f2a", "habit:9c1b"), or the words that you gave."""
        if not data.get("owner"):
            return line(data.get("title"), 200) or "Focus"
        kind, _, key = str(data["owner"]).partition(":")
        owner = self.store.get(kind, key) if kind in ("item", "habit") else None
        if not owner:
            raise Wrong("this task or habit does not exist")
        return owner["name"] if kind == "habit" else owner["title"]

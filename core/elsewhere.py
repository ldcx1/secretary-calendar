"""What needs another place than the one where you are during a stay: tasks, events and habits.

A habit can be skipped on these days. The mark `away` in its row says so, and after each change of your places the
habit is there again on each day where it fits."""

from contextlib import contextmanager
from datetime import timedelta

from . import clock
from .clock import Wrong
from .days import MOST_DAYS, wanted_places
from .stays import A_DAY

DAYS_AT_ONCE = timedelta(days=MOST_DAYS)


def _in_steps(first, end):
    """A stay can be longer than the days that one view shows."""
    while first < end:
        yield first, min(first + DAYS_AT_ONCE, end)
        first += DAYS_AT_ONCE


class ElsewherePart:
    def what_is_elsewhere(self, stay):
        """The open tasks, events and habits that need another place while this stay lasts, from today on."""
        found = {}
        first = max(clock.to_day(stay["first"]), self.now().date())
        for begin, end in _in_steps(first, clock.to_day(stay["last"]) + A_DAY):
            data = self.range(begin, end)
            for block in data["blocks"]:
                day = block["start"][:10]
                is_here = day >= str(begin) and data["places"].get(day, {}).get("stay") == stay["id"]
                if is_here and block["wrong_place"]:
                    about = {name: block[name] for name in ("owner", "kind", "title")}
                    new = {**about, "places": wanted_places(block), "starts": [], "keys": []}
                    entry = found.setdefault(block["owner"], new)
                    entry["starts"].append(block["start"])
                    entry["keys"].append(block["key"])
        return list(found.values())

    def skip_in_stay(self, key, habit_id, who):
        """Skip a habit on the days of this stay where it is at another place."""
        words = "Skip"
        with self.store.change(who, lambda: words):
            stay = self.stored_stay(key)
            found = {entry["owner"]: entry for entry in self.what_is_elsewhere(stay)}
            entry = found.get(f"habit:{habit_id}")
            if not entry:
                raise Wrong("nothing of this habit is at another place")
            for day in entry["keys"]:
                self.set_occurrence(habit_id, day, {"state": "skipped", "away": True}, who)
            words = f"Skip {entry['title']}: {self.words_of_stay(stay)}"
        return len(entry["keys"])

    @contextmanager
    def change_of_places(self, who, title):
        """Each change that can put you at another place goes through here."""
        with self.store.change(who, title) as change:
            yield change
            self._bring_habits_back(change)

    def _bring_habits_back(self, change):
        skipped = {row["id"]: row for row in change.all("occ", "away = 1")}
        if not skipped:
            return
        days = [clock.to_day((row["start"] or row["key"])[:10]) for row in skipped.values()]
        habits = change.all("habit", "deleted_at IS NULL")
        for begin, end in _in_steps(min(days), max(days) + A_DAY):
            places = self.places(begin, end)
            for block in self.habit_blocks(begin, end, habits):
                row = skipped.get(f"{block['owner'].removeprefix('habit:')}|{block['key']}")
                if row and self._fits(block, places):
                    _open_again(change, row)

    def _fits(self, block, places):
        if not block["start"] or not block["places"]:
            return True
        return self.at_place(places, block["start"], block["end"], block["places"])


def _open_again(change, row):
    """The day is as in the plan of the habit again. A row that says nothing more goes away."""
    is_another_time = row["start"] or row["patch"] or row["amount"] is not None or "~" in row["key"]
    if is_another_time:
        change.put("occ", {"id": row["id"], "state": "open", "away": None})
    else:
        change.drop("occ", row["id"])

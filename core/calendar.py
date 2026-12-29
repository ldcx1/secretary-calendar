"""The calendar: what is on a day, and each change of it.

An occurrence is one day of a repeated item or habit. Its key is the day ("2026-12-28"). A habit that you do
"three times a week" has no fixed days, so its blocks have keys with a tail ("2026-12-28~a1"). The table `occ`
holds only what differs from the plan: another time, done, skipped, gone.

The methods of a subject are in the file of this subject. `Calendar` is all of them together."""

import json
import pathlib

from . import VERSION, clock, special
from .bin import BinPart
from .days import DaysPart
from .elsewhere import ElsewherePart
from .fields import COLORS
from .focus import FocusPart
from .habit_days import HabitDaysPart
from .habit_goals import HabitGoalsPart
from .habits import HabitsPart
from .item_blocks import ItemBlocksPart
from .item_fields import ItemFieldsPart
from .item_states import ItemStatesPart
from .items import ItemsPart
from .lists import ListsPart
from .places import PlacesPart
from .repeated_items import RepeatedItemsPart
from .settings import SETTINGS, SettingsPart
from .special_days import SpecialDaysPart
from .stays import StaysPart
from .store import Store
from .tables import NAME_OF_THE_DEFAULT_LIST
from .task_list import TaskListPart


class Calendar(
    SettingsPart,
    PlacesPart,
    StaysPart,
    ElsewherePart,
    ListsPart,
    ItemFieldsPart,
    ItemsPart,
    RepeatedItemsPart,
    ItemStatesPart,
    BinPart,
    SpecialDaysPart,
    ItemBlocksPart,
    HabitsPart,
    HabitDaysPart,
    HabitGoalsPart,
    DaysPart,
    TaskListPart,
    FocusPart,
):
    def __init__(self, path, zone=None):
        self.store = Store(path)
        if self.store.get("list", "inbox"):
            return
        with self.store.change("setup", "Start") as change:
            desk = {"id": "inbox", "name": NAME_OF_THE_DEFAULT_LIST, "color": "blue", "ord": 0, "agent": "propose"}
            change.put("list", desk)
            if zone:
                change.put("setting", {"key": "zone", "value": str(clock.zone(zone))})

    @property
    def zone(self):
        return self.store.setting("zone", SETTINGS["zone"])

    def now(self):
        return clock.now(self.zone)

    def start(self):
        """What the page needs before it shows a day."""
        store = self.store
        open_tasks = self._open_tasks_by_list()
        return {
            "now": clock.wall(self.now()),
            "mark": self._mark(),
            "first": store.get("setting", "zone") is None,
            "version": VERSION,
            "folder": str(pathlib.Path(store.path).parent),
            "settings": self.settings(),
            "has_feed": bool(store.setting("feed_secret")),
            "folders": store.all("folder", order="ord"),
            "colors": COLORS,
            "lists": [{**one, "open": open_tasks.get(one["id"], 0)} for one in store.all("list", order="ord")],
            "sections": store.all("section", order="ord"),
            "places": store.all("place", order="ord"),
            "filters": store.all("filter", order="ord"),
            "habits": [
                {
                    "id": habit["id"],
                    "name": habit["name"],
                    "color": habit["color"],
                    "archived": habit["archived"],
                    "plan": habit["plans"][-1],
                }
                for habit in store.all("habit", "deleted_at IS NULL", order="ord")
            ],
            "tags": self._used_tags(),
            "focus": self.focus_now(),
            "special": {
                kind: {"icon": icon, "color": color, "remind": special.REMIND[kind]}
                for kind, (icon, color) in special.TYPES.items()
            },
        }

    def _mark(self):
        """Another one after each change. An open page looks at this, and asks for its days only when it is new."""
        with self.store.open() as db:
            last_change = db.execute("SELECT max(id) FROM change").fetchone()[0]
            waiting = db.execute("SELECT id, state FROM proposal WHERE state IN ('open', 'working', 'failed')")
            return " ".join([str(last_change), *(f"{proposal['id']}:{proposal['state']}" for proposal in waiting)])

    def _open_tasks_by_list(self):
        with self.store.open() as db:
            # With the index of the lists, SQLite jumps to each row alone, and that takes four times as long.
            rows = db.execute(
                "SELECT list_id, count(*) FROM item NOT INDEXED WHERE deleted_at IS NULL AND state = 'open' "
                "AND kind NOT IN ('event', 'special') GROUP BY 1"
            )
            return dict(rows)

    def _used_tags(self):
        tags = set()
        with self.store.open() as db:
            for row in db.execute(
                "SELECT DISTINCT tags FROM item WHERE deleted_at IS NULL AND tags != '[]' AND tags IS NOT NULL"
            ):
                tags.update(json.loads(row["tags"]))
        return sorted(tags)

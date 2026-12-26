"""The fields of an item: what each one may be, and the times that follow from a start, an end or a length."""

from datetime import timedelta

from . import clock, limits, repeat, special
from .clock import MINUTES_OF_A_DAY, Wrong
from .fields import COLORS, body, checklist, line, number, one_of, tags
from .settings import SETTINGS
from .store import new_id

PRIORITIES = (0, 1, 3, 5)
KINDS = ("task", "event", "note", "special")
MOST_LEVELS = 5
MOST_REMINDERS = 10
EARLIEST_REMINDER = 60 * MINUTES_OF_A_DAY  # minutes before the start
LATEST_REMINDER = -MINUTES_OF_A_DAY
WITHOUT_LENGTH = timedelta(minutes=5)  # for an item that ends when it starts


def _title(value):
    title = line(value)
    if not title:
        raise Wrong("a title is missing")
    return title


def _reminders(value):
    if value is None:
        return None
    return sorted({number(one, LATEST_REMINDER, EARLIEST_REMINDER, "remind") for one in value[:MOST_REMINDERS]})


def _yes_or_no(value):
    return int(bool(value))


CHECKS = {
    "title": _title,
    "note": body,
    "kind": lambda value: one_of(value, KINDS, "kind"),
    "color": lambda value: one_of(value, COLORS, "color") if value else None,
    "priority": lambda value: one_of(value or 0, PRIORITIES, "priority"),
    "tags": tags,
    "checklist": checklist,
    "minutes": lambda value: number(value, 1, MINUTES_OF_A_DAY, "minutes") if value else None,
    "pinned": _yes_or_no,
    "after_done": _yes_or_no,
    "ord": lambda value: number(value, -(10**9), 10**9, "ord"),
    "remind": _reminders,
    "rrule": lambda value: repeat.write(repeat.read(value)) if value else None,
    "tz": lambda value: str(clock.zone(value)) if value else None,
}
TABLE_OF = {"list_id": "list", "section_id": "section", "place_id": "place", "parent_id": "item"}
TIMES = {"start", "end", "all_day"}
CHECKED_LATER = {*TIMES, "special"}
NOT_TAKEN = {"source"}  # only the importer writes it


def length(row):
    """The minutes of a timed row, or its guess, or None."""
    if row.get("start") and row.get("end") and not row.get("all_day"):
        return int((clock.to_wall(row["end"]) - clock.to_wall(row["start"])).total_seconds() // 60)
    return row.get("minutes")


def _whole_days(start, end):
    """`end` is the day after the last one."""
    first = clock.to_day(str(start)[:10])
    after = clock.to_day(str(end)[:10]) if end else first + timedelta(days=1)
    return {"start": str(first), "end": str(after), "all_day": 1}


class ItemFieldsPart:
    length = staticmethod(length)

    def usual(self, list_id=None):
        """The minutes of a task that has no length of its own: the ones of its list, or of the settings."""
        of_the_lists = self.store.setting("lengths", {})
        return of_the_lists.get(list_id or "inbox") or self.store.setting("length", SETTINGS["length"])

    def clean_item(self, data, old=None):
        """The fields of an item to write. `old` is the item before the change.
        An unknown field stops the change: a wrong name is not lost in silence."""
        old = old or {}
        clean = {}
        for name, value in data.items():
            if name not in CHECKED_LATER | NOT_TAKEN:
                clean[name] = self._clean_field(name, value)
        if clean.get("parent_id"):
            self._check_levels(clean["parent_id"], old.get("id"))
        if clean.get("kind", old.get("kind")) == "special":
            return {**clean, **self.special_fields(data, old)}
        was_special = old.get("kind") == "special"
        if was_special and "kind" in clean:
            # It goes to its next day, not to the year of birth.
            next_day = special.coming(old, self.now().date()) or old["start"][:10]
            data = {"start": str(next_day), **data}
            clean["special"] = None
        if TIMES & data.keys():
            clean.update(self.item_times(data, old, {**old, **clean}))
        return clean

    def _clean_field(self, name, value):
        if name in CHECKS:
            return CHECKS[name](value)
        if name not in TABLE_OF:
            raise Wrong(f"no field with this name: {line(name, 40)}")
        if not value:
            return "inbox" if name == "list_id" else None
        table = TABLE_OF[name]
        row = self.store.get(table, str(value))
        if not row or row.get("deleted_at"):
            raise Wrong(
                "the task above it is not there any more" if table == "item" else f"this {table} does not exist"
            )
        return value

    def _check_levels(self, parent_id, own_id):
        levels = 1
        parent = self.store.get("item", parent_id)
        while parent:
            if parent["id"] == own_id:
                raise Wrong("a task cannot be below itself")
            levels += 1
            parent = parent["parent_id"] and self.store.get("item", parent["parent_id"])
        if levels > MOST_LEVELS:
            raise Wrong("only five levels of tasks are possible")

    def item_times(self, data, old, row):
        """start, end and all_day. A new start without an end keeps the length of `row`, the item after the change."""
        start = data.get("start", old.get("start"))
        if not start:
            return {"start": None, "end": None, "all_day": 0}
        old_end = None if "start" in data else old.get("end")
        end = data.get("end", old_end)
        is_whole = data.get("all_day", clock.is_day(start))
        times = _whole_days(start, end) if is_whole else self._hours(start, end, row)
        limits.check(times)
        return times

    def _hours(self, start, end, row):
        begin = clock.to_wall(start)
        if end:
            finish = clock.to_wall(end)
        else:
            finish = begin + timedelta(minutes=row.get("minutes") or self.usual(row.get("list_id")))
        if finish == begin:
            finish += WITHOUT_LENGTH
        return {"start": clock.wall(begin), "end": clock.wall(finish), "all_day": 0}

    def new_row(self, data, who):
        """A complete item that is not saved."""
        row = {
            "kind": "task",
            "list_id": "inbox",
            "priority": 0,
            "tags": [],
            "state": "open",
            "note": "",
            "all_day": 0,
            "ord": 0,
            "created_by": who,
            "created_at": clock.stamp(),
            "updated_by": who,
            "updated_at": clock.stamp(),
            "id": new_id(),
            "tz": self.zone,
            **self.clean_item(data),
        }
        if "title" not in row:
            raise Wrong("a title is missing")
        if row.get("rrule") and not row.get("start"):
            raise Wrong("a repeat needs a day")
        limits.check(row)
        if row["kind"] in ("event", "special") and not row.get("start"):
            raise Wrong("it needs a day")
        if row.get("parent_id") and "ord" not in data:
            others = [subtask["ord"] or 0 for subtask in self.below(row["parent_id"])]
            row["ord"] = max(others, default=0) + 1
        return row

    def in_zone_of(self, key, data):
        """The page sends hours in the zone of the calendar. An item can have another zone: give its hours."""
        row = self.store.get("item", key)
        has_other_zone = row and row["tz"] and row["tz"] != self.zone
        if not has_other_zone or row["kind"] == "special" or "tz" in data:
            return data
        moved = {}
        for name in ("start", "end"):
            has_hour = len(str(data.get(name) or "")) > len("YYYY-MM-DD")
            if has_hour:
                moved[name] = clock.wall(clock.move(clock.to_wall(data[name]), self.zone, row["tz"]))
        return {**data, **moved}

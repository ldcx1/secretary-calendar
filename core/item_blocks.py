"""The blocks of the items: one for each item on each of its days."""

import json
from datetime import timedelta
from itertools import islice

from . import clock, limits, repeat, special
from .fields import COLORS
from .items import title_outside
from .repeated_items import on_day
from .special_days import special_block
from .store import IN_THESE

ONE_DAY = timedelta(days=1)
PRIORITY_COLORS = {5: "red", 3: "amber", 1: "blue"}
MOST_STEPS_IN_A_BLOCK = 12


def _color(row, lists, color_by):
    if row["color"]:
        return row["color"]
    if color_by == "priority":
        return PRIORITY_COLORS.get(row["priority"], "gray")
    if color_by == "tag":
        return _tag_color(row["tags"][0]) if row["tags"] else "gray"
    item_list = lists.get(row["list_id"]) or {}
    return item_list.get("color") or "gray"


def _tag_color(tag):
    """Always the same colour for a tag, and never the last one: gray says that there is no tag."""
    colors = COLORS[:-1]
    return colors[sum(tag.encode()) % len(colors)]


def in_zone(item, zone):
    """The item with its hours on the wall of a zone. A day without an hour is the same day everywhere."""
    if not item["start"] or clock.is_day(item["start"]):
        return item
    begin, finish = clock.both(item["start"], item["end"], item["tz"] or zone, zone)
    return {**item, "start": begin, "end": finish}


def _span(row):
    return clock.to_day(row["end"][:10]) - clock.to_day(row["start"][:10])


def _keys_of(row, occurrences, start, end):
    """The days of a repeat: the rule names them, or one was moved to there."""
    first = clock.to_day(row["start"][:10])
    keys = [str(day) for day in repeat.dates(row["rrule"], first, start - _span(row), end)]
    for key, occurrence in occurrences.items():
        is_moved_here = occurrence["start"] and str(start) <= occurrence["start"][:10] <= str(end)
        if is_moved_here and key not in keys:
            keys.append(key)
    return keys


def _days_of(row, occurrences, start, end):
    """[(key, item)]: the item as it is on each of its days. One without a repeat has one day, and no key."""
    if not row["rrule"]:
        return [(None, row)]
    days = []
    for key in _keys_of(row, occurrences, start, end):
        occurrence = occurrences.get(key) or {"state": "open", "start": None}
        if occurrence["state"] != "gone":
            state = "wont" if occurrence["state"] == "skipped" else occurrence["state"]
            is_moved = bool(occurrence["start"])
            days.append((key, {**on_day(row, key, occurrence), "state": state, "moved": is_moved}))
    return days


def _other_zone(item, zone):
    has_other_zone = item["tz"] and item["tz"] != zone and not item["all_day"]
    return item["tz"] if has_other_zone else None


def _is_between(item, start, end):
    """The end of a whole day is the day after it."""
    if item["start"][:10] >= str(end):
        return False
    if item["all_day"]:
        return item["end"] > str(start)
    return item["end"][:10] >= str(start)


def _steps(item, subtasks):
    """How much of a task is done, and what is left of it: its steps and its subtasks count together."""
    checklist = item["checklist"] or []
    done = [step for step in checklist if step["done"]] + [one for one in subtasks if one["state"] == "done"]
    steps_left = [{"id": step["id"], "text": step["text"]} for step in checklist if not step["done"]]
    subtasks_left = [
        {"id": one["id"], "text": one["title"], "task": True}
        for one in subtasks
        if one["state"] == "open" and not one["start"]  # one with a day stands on its day
    ]
    return {
        "steps": [len(done), len(checklist) + len(subtasks)],
        "todo": (steps_left + subtasks_left)[:MOST_STEPS_IN_A_BLOCK],
    }


def _parent(item, parent):
    return {
        "parent_id": item["parent_id"] if parent else None,
        "parent": parent["title"] if parent else None,
        "outside": (title_outside(item), title_outside(parent) if parent else None),
    }


def _block(item, key):
    return {
        "id": f"i:{item['id']}:{key or ''}",
        "owner": f"item:{item['id']}",
        "key": key,
        "kind": item["kind"],
        "title": item["title"],
        "start": item["start"],
        "end": item["end"],
        "all_day": bool(item["all_day"]),
        "state": item["state"],
        "list_id": item["list_id"],
        "priority": item["priority"],
        "tags": item["tags"],
        "repeat": bool(item["rrule"]),
        "moved": bool(item.get("moved")),
        "note": bool(item["note"]),
        "place_id": item["place_id"],
        "work": item["work"],
        "by": item["created_by"],
    }


class ItemBlocksPart:
    def item_blocks(self, start, end, where=""):
        """The items from start to the day before end, in the zone of the calendar. A repeated item gives one block for
        each day. `where`: more SQL, to have only some of the items."""
        return list(self.each_item_block(start, end, where))

    def each_item_block(self, start, end, where=""):
        """At most as many as a view can hold: with more, nobody could open the calendar to repair it."""
        return islice(self._each_item_block(start, end, where), limits.MOST_IN_A_VIEW)

    def _each_item_block(self, start, end, where):
        # The zone of an item can move a block over midnight, so look at one day more at each side.
        earliest = start - ONE_DAY
        latest = end + ONE_DAY
        rows = [row for row in self._items_between(earliest, latest, where) if limits.fits(row)]
        occurrences = self._occurrences_between(rows, earliest, latest)
        lists = {one["id"]: one for one in self.store.all("list")}
        color_by = self.store.setting("color_by", "list")
        parents = self.parents_of(rows)
        subtasks = self._subtasks_of(rows)
        zone = self.zone
        for row in rows:
            if row["kind"] == "special":
                yield from (special_block(row, day) for day in special.days(row, start, end))
                continue
            for key, item in _days_of(row, occurrences.get(row["id"], {}), earliest, latest):
                item = in_zone(item, zone)
                if _is_between(item, start, end):
                    yield {
                        **_block(item, key),
                        **_steps(item, subtasks.get(item["id"], [])),
                        **_parent(item, parents.get(item["parent_id"])),
                        "color": _color(item, lists, color_by),
                        "tz": _other_zone(item, zone),
                    }

    def _items_between(self, start, end, where):
        return self.store.all(
            "item",
            "deleted_at IS NULL AND kind != 'note' AND start IS NOT NULL AND start < ? "
            f"AND (rrule IS NOT NULL OR kind = 'special' OR end >= ?) {where}",
            (str(end), str(start)),
        )

    def _occurrences_between(self, rows, start, end):
        """The ones that a block between these days needs: its day is there, or it was moved to there."""
        spans = [_span(row) for row in rows if row["rrule"]]
        if not spans:
            return {}
        return self._occurrences(
            "key >= :first AND key < :end OR start >= :start AND start < :after",
            {"first": str(start - max(spans)), "start": str(start), "end": str(end), "after": str(end + ONE_DAY)},
        )

    def item_occurrences(self, since=""):
        """From this day on, or all of them."""
        return self._occurrences("key >= :since", {"since": str(since)})

    def _occurrences(self, where, args):
        """{item id: {day: what differs from the plan on this day}}"""
        found = {}
        for occurrence in self.store.all("occ", f"owner LIKE 'item:%' AND ({where})", args):
            if not limits.fits(occurrence):
                occurrence.update(start=None, end=None)  # it stands on the day of the plan
            item_id = occurrence["owner"].removeprefix("item:")
            found.setdefault(item_id, {})[occurrence["key"]] = occurrence
        return found

    def parents_of(self, rows):
        """{id: task}"""
        ids = json.dumps(list({row["parent_id"] for row in rows if row["parent_id"]}))
        return {row["id"]: row for row in self.store.all("item", f"deleted_at IS NULL AND id {IN_THESE}", (ids,))}

    def _subtasks_of(self, rows):
        """{id of the task: its subtasks}"""
        ids = json.dumps([row["id"] for row in rows])
        found = {}
        for row in self.store.all("item", f"deleted_at IS NULL AND parent_id {IN_THESE}", (ids,), "ord, created_at"):
            found.setdefault(row["parent_id"], []).append(row)
        return found

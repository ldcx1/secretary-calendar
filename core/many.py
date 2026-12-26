"""One change for some tasks at once."""

from datetime import timedelta

from . import clock
from .clock import Wrong

MOST = 500


def change_many(cal, items, do, value, who):
    """`items`: [{"id", "key"}]. The key is the day of a repeated task."""
    items = items[:MOST]
    if not items:
        raise Wrong("nothing is chosen")
    with cal.store.change(who, f"{len(items)} tasks: {do}"):
        for item in items:
            _change_one(cal, item.get("id"), item.get("key"), do, value, who)
    return len(items)


def _change_one(cal, key, day, do, value, who):
    match do:
        case "done" | "open" | "wont":
            cal.set_state(key, do, who, day)
        case "remove":
            cal.remove(key, who, day, "one" if day else "all")
        case "day":
            _move_to_day(cal, key, day, value, who)
        case "priority":
            cal.change(key, {"priority": value}, who)
        case "list":
            cal.change(key, {"list_id": value, "section_id": None}, who)
        case _:
            raise Wrong("this is not possible for some tasks at once")


def _move_to_day(cal, key, day, new_day, who):
    """A task keeps its hours, and an event of three days its three days."""
    task = cal.store.get("item", key)
    if not task:
        return
    if new_day is None:
        if not task["rrule"]:
            cal.change(key, {"start": None}, who)
        return
    first = clock.to_day(new_day)
    if task["start"]:
        time = clock.move_days(task, task["start"][:10], str(first))
    else:
        time = {"start": str(first), "end": str(first + timedelta(days=1))}
    cal.change(key, time, who, day)

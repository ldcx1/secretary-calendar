"""What a language model sees of a task and of a day. A day has a short name for the model: "d0", "d1", ..."""

from . import clock
from .agent_view import names_of, places_of_day
from .clock import Wrong
from .fields import line
from .tables import NAME_OF_THE_DEFAULT_LIST

PRIORITY = {0: "none", 1: "low", 3: "medium", 5: "high"}


def get_task(cal, key):
    task = cal.store.get("item", key)
    if not task or task["deleted_at"]:
        raise Wrong("a task is not there any more")
    return task


def view_task(cal, task):
    return {
        "title": task["title"],
        "list": names_of(cal, "list").get(task["list_id"], NAME_OF_THE_DEFAULT_LIST),
        "minutes": cal.length(task),
        "tags": task["tags"] or [],
        "priority": PRIORITY[task["priority"] or 0],
        "steps": [step["text"] for step in task["checklist"] or []],
    }


def view_task_with_note(cal, task):
    return {**view_task(cal, task), "note": (task["note"] or "")[:4000]}


def view_wish(wish):
    return line(wish, 500)


def name_days(start, end):
    """{"d0": "2026-12-24", ...} from start to the day before end."""
    return {f"d{number}": str(day) for number, day in enumerate(clock.days(start, end))}


def view_day(room, day, frames=()):
    """The day in words, the places and the free time. `frames`: the time in a frame for these lists is free too."""
    return {
        "day": clock.to_day(day).strftime("%A %d %B"),
        "places": places_of_day(room, day),
        "free_minutes": {part: room.amount(day, part, seek=frames) for part in ("morning", "afternoon", "evening")},
    }


def round_minutes(minutes, least):
    """A model does not keep to steps of five minutes."""
    return max(least, round(minutes / 5) * 5)

"""Cut tasks into blocks of work with a language model. The model says how many, how long and on which day. The planner
finds the hours, in this order."""

import itertools

from . import propose
from .ask_model import PART, TITLE, WHY, ask, list_schema, object_schema
from .assist_view import get_task, name_days, round_minutes, view_day, view_task_with_note, view_wish
from .room import Room
from .subtasks import SubtasksWithLength, place_and_list

MOST_TASKS = 5
QUESTION = (
    "Cut this task into blocks of work of 25 to 120 minutes, in the order to do them. One block is right for a small "
    "task. title: what is done in this block. day: a name from days, with enough free minutes. Do not put all blocks "
    "on one day. part: morning, afternoon, evening or any. why: one short reason. Do not write hours."
)


def plan(cal, model, ids, start, end, wish=""):
    """It gives (lines, missed)."""
    days = name_days(start, end)
    room = Room(cal, start, end)
    subtasks = SubtasksWithLength(cal)
    lines, missed = [], []
    for key in ids[:MOST_TASKS]:
        task = get_task(cal, key)
        place, list_id = place_and_list(task, subtasks.above(task))
        frames = [f"list:{list_id}"]
        data = {
            "task": view_task_with_note(cal, task),
            "days": _view_days(cal, start, end, frames),
            "wish_of_the_owner": view_wish(wish),
        }
        answer = ask(model, QUESTION, data, _blocks_schema(days))
        blocks = [{**block, "minutes": round_minutes(block["minutes"], least=10)} for block in answer["blocks"]]
        is_whole_task = len(blocks) == 1 and not task["rrule"]
        times = _find_times(room, blocks, days, [place] if place else [], frames)
        for block, time in zip(blocks, times, strict=True):
            if not time:
                why = f"No free {block['minutes']} minutes in these days."
                missed.append({"title": block["title"], "minutes": block["minutes"], "why": why})
                continue
            why = block.get("why") or answer.get("why", "")
            change = _place(task, time) if is_whole_task else _subtask(task, block, time)
            lines.append(propose.check(cal, {**change, "why": why}))
    return lines, missed


def _view_days(cal, start, end, frames):
    room = Room(cal, start, end)
    return {name: view_day(room, day, frames) for name, day in name_days(start, end).items()}


def _blocks_schema(days):
    block = object_schema(
        ["title", "minutes"],
        title=TITLE,
        why=WHY,
        part=PART,
        minutes={"type": "integer", "minimum": 10, "maximum": 240},
        day={"type": "string", "enum": list(days)},
    )
    return object_schema(["blocks"], why=WHY, blocks=list_schema(block, most=12))


def _find_times(room, blocks, days, places, frames):
    """(start, end) or None for each block. A block comes after the one before it."""
    times = []
    last_end = None
    for block in blocks:
        time = None
        for part, day in _parts_and_days_to_try(block, days):
            where = {"part": part, "places": places, "after": last_end}
            in_a_frame = room.fit(day, block["minutes"], **where, seek=frames, windows=room.inside(day, frames))
            time = in_a_frame or room.fit(day, block["minutes"], **where)
            if time:
                room.take(*time)
                last_end = time[1]
                break
        times.append(time)
    return times


def _parts_and_days_to_try(block, days):
    """The day that the model chose and the days after it: first in the part that it chose, then in any part."""
    chosen = days.get(block.get("day"))
    possible = [day for day in days.values() if not chosen or day >= chosen]
    parts = dict.fromkeys([block.get("part", "any"), "any"])
    return itertools.product(parts, possible)


def _place(task, time):
    return {"do": "place", "owner": f"item:{task['id']}", "start": time[0], "end": time[1]}


def _subtask(task, block, time):
    item = {
        "title": block["title"],
        "parent_id": task["id"],
        "list_id": task["list_id"],
        "start": time[0],
        "end": time[1],
        "tags": task["tags"] or [],
    }
    return {"do": "add", "item": item}

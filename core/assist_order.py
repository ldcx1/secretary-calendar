"""A better order from a language model: the tasks of some days, or the tasks of a list."""

from datetime import timedelta

from . import clock, planner, propose
from .agent_view import names_of
from .ask_model import PART, WHY, ask, list_schema, object_schema
from .assist_view import get_task, name_days, view_day, view_task, view_wish
from .clock import Wrong
from .room import Room, describe_frame

MOST_TASKS = 40
ORDER_OF_DAYS = (
    "Put these tasks into a better order for these days: urgent and hard work early, small tasks together, not too "
    "much on one day, at the right place. order: all tasks, the first one first. day: a name from days. part: "
    "morning, afternoon, evening or any. why: one short reason for this task. Do not write hours."
)
ORDER_OF_LIST = (
    "Sort these tasks: what matters most and what comes first in time stands first. order: the names of all tasks. "
    "why: one short reason."
)


def rearrange(cal, model, start, end, wish="", ids=()):
    """Events and habits stay. Only tasks move, and each move has a reason. It gives (lines, missed)."""
    blocks = _tasks_that_can_move(cal, start, end)
    if ids:
        blocks = [block for block in blocks if _item_id(block) in ids]
    if not blocks:
        raise Wrong("there is no open task to move in these days")
    tasks = {f"t{number}": block for number, block in enumerate(blocks[:MOST_TASKS])}
    days = name_days(start, end)
    room = Room(cal, start, end)
    data = {
        "days": {name: _view_day_with_frames(cal, room, day) for name, day in days.items()},
        "wish_of_the_owner": view_wish(wish),
        "tasks": _view_blocks(cal, tasks, days),
    }
    answer = ask(model, ORDER_OF_DAYS, data, _order_schema(tasks, days))
    wishes = {}
    for entry in answer["order"]:
        key = _item_id(tasks[entry["id"]])
        if key not in wishes:
            wishes[key] = {
                "day": days[entry["day"]],
                "part": entry.get("part", "any"),
                "why": entry.get("why", ""),
            }
    order = list(wishes)
    found = planner.plan(cal, str(start), str(end), habits=False, dated=False, ids=order, order=order, wishes=wishes)
    return [propose.check(cal, line) for line in found["lines"]], found["missed"]


def _tasks_that_can_move(cal, start, end):
    now = clock.wall(cal.now())
    blocks = [block for block in cal.item_blocks(start, end) if block["kind"] == "task" and block["state"] == "open"]
    return [block for block in blocks if not block["repeat"] and (block["all_day"] or block["start"] >= now)]


def _item_id(block):
    return block["owner"].removeprefix("item:")


def _view_day_with_frames(cal, room, day):
    """The tasks have different lists. So the model gets what is free in each frame, and for which lists."""
    first = clock.to_day(day)
    frames = [
        {"title": habit["title"], **describe_frame(cal, room, habit, [])}
        for habit in cal.habit_blocks(first, first + timedelta(days=1))
        if habit["frame"] and habit["start"] and habit["state"] == "open"
    ]
    view = view_day(room, day)
    if frames:
        view["frames"] = [
            {"title": frame["title"], "for_the_lists": frame["for_the_lists"], "free": frame["free_in_it"]}
            for frame in frames
            if frame["for_the_lists"]
        ]
    return view


def _view_blocks(cal, tasks, days):
    name_of_day = {day: name for name, day in days.items()}
    places = names_of(cal, "place")
    return {
        name: {
            **view_task(cal, get_task(cal, _item_id(block))),
            "now_on": name_of_day.get(block["start"][:10]),
            "at": None if block["all_day"] else block["start"][11:],
            "place": places.get(block["place_id"]),
        }
        for name, block in tasks.items()
    }


def _order_schema(tasks, days):
    entry = object_schema(
        ["id", "day"],
        id={"type": "string", "enum": list(tasks)},
        why=WHY,
        part=PART,
        day={"type": "string", "enum": list(days)},
    )
    return object_schema(["order"], order=list_schema(entry, most=MOST_TASKS), why=WHY)


def rearrange_list(cal, model, list_id, wish=""):
    rows = [row for row in cal.tasks({"lists": [list_id]}) if row["kind"] == "task" and not row["parent_id"]]
    if len(rows) < 2:
        raise Wrong("this list has less than two open tasks")
    tasks = {f"t{number}": row for number, row in enumerate(rows[:MOST_TASKS])}
    data = {
        "tasks": {
            name: {**view_task(cal, get_task(cal, row["id"])), "day": row["start"] and row["start"][:10]}
            for name, row in tasks.items()
        },
        "wish_of_the_owner": view_wish(wish),
    }
    names = {"type": "string", "enum": list(tasks)}
    schema = object_schema(["order"], why=WHY, order=list_schema(names, most=MOST_TASKS))
    answer = ask(model, ORDER_OF_LIST, data, schema)
    # A task that the model forgot stays behind the others.
    ids = [tasks[name]["id"] for name in dict.fromkeys([*answer["order"], *tasks])]
    if ids == [row["id"] for row in tasks.values()]:
        raise Wrong("the list has a good order already")
    return [propose.check(cal, {"do": "order", "ids": ids, "why": answer.get("why", "")})]

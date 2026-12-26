"""Enhance, plan, rearrange and prepare with a language model: the orders of the menu "Assign".

The model chooses and explains. It never calculates: it gets names for days ("d2") and tasks ("t1"), and answers with
these names. The planner (planner.py) then finds the hours with its fixed rules. The result is only a proposal."""

from datetime import timedelta

from . import clock
from .assist_order import rearrange, rearrange_list
from .assist_plan import plan
from .assist_task import enhance, prepare
from .assist_view import get_task
from .clock import Wrong

MOST_TASKS = 40
MOST_DAYS = 21


def run(cal, model, what, scope, wish=""):
    """One order. It gives (title, lines, missed)."""
    ids = [str(key) for key in scope.get("ids") or []][:MOST_TASKS]
    start, end = _days_of(cal, scope)
    match what:
        case "enhance":
            ids = ids or _open_tasks_between(cal, start, end)
            _need(ids, "choose a task")
            lines, missed = enhance(cal, model, list(dict.fromkeys(ids)), wish)
            title = "Clearer tasks" if len(ids) > 1 else f"Clearer: {_title(cal, ids[0])}"
        case "plan":
            _need(ids, "choose a task")
            lines, missed = plan(cal, model, ids, start, end, wish)
            title = f"Plan: {_title(cal, ids[0])}"
        case "prepare":
            _need(ids, "choose a special day")
            lines, missed = prepare(cal, model, ids[0], wish), []
            title = f"Ideas: {_title(cal, ids[0])}"
        case "rearrange" if scope.get("list_id"):
            lines, missed = rearrange_list(cal, model, scope["list_id"], wish), []
            title = "A new order for the list"
        case "rearrange":
            lines, missed = rearrange(cal, model, start, end, wish, ids)
            title = "A new order for the days"
        case _:
            raise Wrong("choose enhance, plan, rearrange or prepare")
    return title, lines, missed


def _days_of(cal, scope):
    today = cal.now().date()
    start = max(clock.to_day(scope["start"]), today) if scope.get("start") else today
    end = clock.to_day(scope["end"]) if scope.get("end") else start + timedelta(days=7)
    if end <= start:
        raise Wrong("these days are over")
    return start, min(end, start + timedelta(days=MOST_DAYS))


def _open_tasks_between(cal, start, end):
    """The ids of the tasks. A task that repeats is there for each of its days."""
    blocks = cal.item_blocks(start, end)
    return [
        block["owner"].removeprefix("item:") for block in blocks if block["kind"] == "task" and block["state"] == "open"
    ]


def _need(ids, what_to_do):
    if not ids:
        raise Wrong(what_to_do)


def _title(cal, key):
    return get_task(cal, key)["title"]

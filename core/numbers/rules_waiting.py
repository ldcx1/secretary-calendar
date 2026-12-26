"""What stands out in your open tasks: whether a day helps, which one goes to a later day again and again, and the
oldest one.

The last two are facts and no patterns: they say only what is there, so they need no proof."""

from collections import defaultdict
from statistics import median

from .. import clock
from .minutes import is_by_agent
from .proof import Case, is_clear, is_more, values_of
from .words import count

MANY_MOVES = 3
OLD_DAYS = 28
BARS = 3


def tasks_with_a_day(facts):
    """A task with a day is done sooner than one without a day."""
    with_day, without_day = _days_until_done(facts)
    if not is_clear(with_day, without_day) or is_more(with_day, without_day, median):
        return []
    return [_tasks_with_a_day_finding(facts, with_day, without_day)]


def _tasks_with_a_day_finding(facts, with_day, without_day):
    days, days_without = median(values_of(with_day)), median(values_of(without_day))
    oldest = [item["id"] for item in facts.waiting()[:3]]
    give_a_day = {"text": "Give the oldest ones a day", "do": "use"}
    see_them = {"text": "See these tasks", "do": "behind"}
    return {
        "id": "wait",
        "topic": "wait",
        "title": f"A task with a day is done {_after(days)}. One without a day, {_after(days_without)}.",
        "from": count(len(with_day) + len(without_day), "task"),
        "color": None,
        "act": give_a_day if oldest else see_them,
        "use": {"ids": oldest, "why": "It waits for the longest time."} if oldest else None,
        "chart": {
            "kind": "bars",
            "rows": [
                {"name": "With a day", "value": days, "say": count(_rounded(days), "day"), "on": True},
                {"name": "Without", "value": days_without, "say": count(_rounded(days_without), "day")},
            ],
        },
        "rows": [_waited_row(facts, case) for case in sorted(without_day, key=lambda case: -case.value)],
    }


def _waited_row(facts, case):
    task = case.thing
    return facts.row(task["owner"], task["title"], case.day, f"after {count(case.value, 'day')}", state="done")


def _days_until_done(facts):
    """The days from writing a task down to the tick: of the tasks with a day, and of the ones without."""
    with_day, without_day = [], []
    for task in facts.done:
        if task["kind"] != "task" or not facts.is_recent(task["at"]):
            continue
        item = facts.item_of(task["owner"])
        if item["rrule"] or item["source"] or item["parent_id"] or is_by_agent(item["work"]) or not item["created_at"]:
            continue
        day = task["at"][:10]
        days = (clock.to_day(day) - facts.day_of_stamp(item["created_at"])).days
        side = with_day if item["start"] else without_day
        side.append(Case(day, max(0, days), thing=task))
    return with_day, without_day


def _rounded(days):
    return int(days + 0.5)


def _after(days):
    return "on the same day" if days < 1 else f"after {count(_rounded(days), 'day')}"


def pushed_task(facts):
    """An open task went to a later day three times or more. The one with the most moves is on the card."""
    moves_of = defaultdict(list)
    for move in facts.moves:
        item = facts.item_of(move["owner"])
        if item and item["kind"] == "task" and item["state"] == "open" and item["start"] and not item["deleted_at"]:
            moves_of[move["owner"]].append(move)
    pushed = [owner for owner, moves in moves_of.items() if len(moves) >= MANY_MOVES]
    if not pushed:
        return []

    pushed.sort(key=lambda owner: (-len(moves_of[owner]), moves_of[owner][0]["from"]))
    rows = [_pushed_row(facts, owner, len(moves_of[owner])) for owner in pushed]
    return [_pushed_finding(facts, pushed[0], moves_of[pushed[0]], rows)]


def _pushed_finding(facts, owner, moves, rows):
    item = facts.item_of(owner)
    return {
        "id": f"pushed:{owner}",
        "topic": "wait",
        "title": f"“{item['title']}” went to a later day {len(moves)} times.",
        "from": f"{count(len(rows), 'open task')} that moved {MANY_MOVES} times or more",
        "color": facts.color_of(owner),
        "about": owner,
        "act": {
            "text": "Find a free hour for it",
            "do": "use",
            "or": "assign",
            "item": {"id": item["id"], "title": item["title"]},
        },
        "use": {"ids": [item["id"]], "why": f"It moved {len(moves)} times. This hour is free."},
        "chart": {
            "kind": "jumps",
            "days": [moves[0]["from"], *(move["to"] for move in moves)],
            "today": str(facts.today),
        },
        "rows": rows,
    }


def _pushed_row(facts, owner, times):
    item = facts.item_of(owner)
    return facts.row(owner, item["title"], item["start"], f"moved {times} times")


def oldest_task(facts):
    """An open task without a day waits for more than four weeks."""
    waiting = [(item, (facts.today - facts.day_of_stamp(item["created_at"])).days) for item in facts.waiting()]
    old = [(item, days) for item, days in waiting if days >= OLD_DAYS]
    return [_oldest_finding(facts, old[0], waiting)] if old else []


def _oldest_finding(facts, oldest, waiting):
    item, days = oldest
    owner = f"item:{item['id']}"
    return {
        "id": f"oldest:{owner}",
        "topic": "wait",
        "title": f"“{item['title']}” waits for {days} days.",
        "from": count(len(waiting), "open task") + " without a day",
        "color": facts.color_of(owner),
        "about": owner,
        "act": {"text": "Find a free hour for it", "do": "use"},
        "use": {"ids": [item["id"]], "why": f"It waits for {days} days. This hour is free."},
        "chart": {
            "kind": "bars",
            "rows": [_waiting_bar(facts, other, days, on=other is item) for other, days in waiting[:BARS]],
        },
        "rows": [_waiting_row(facts, other, days) for other, days in waiting],
    }


def _waiting_bar(facts, item, days, on):
    color = facts.color_of(f"item:{item['id']}")
    return {"name": item["title"], "value": days, "say": count(days, "day"), "on": on, "color": color}


def _waiting_row(facts, item, days):
    return facts.row(f"item:{item['id']}", item["title"], facts.day_of_stamp(item["created_at"]), count(days, "day"))

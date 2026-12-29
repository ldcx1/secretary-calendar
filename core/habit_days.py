"""The days of a habit: a block for each one, and what differs from the plan on a single day.

A habit that you do "three times a week" has no fixed days, so its blocks have keys with a tail ("2026-12-28~a1")."""

import json
from datetime import timedelta

from . import clock
from .clock import Wrong
from .fields import one_of
from .habits import plan_on
from .store import IN_THESE, new_id

STATES = ("open", "done", "skipped", "gone")
IN_WORDS = {"done": "Done", "skipped": "Skip", "gone": "Take away"}
ONE_DAY = timedelta(days=1)


def _is_planned(plan, day):
    return bool(plan) and plan["goal"]["kind"] == "days" and day.weekday() in plan["goal"]["days"]


def _plan_of_each_block(habit, occurrences, start, end):
    """{key: plan} for the planned days and for each day that has a row of its own."""
    plans = {}
    if not habit["archived"]:
        for day in clock.days(start, end):
            plan = plan_on(habit, day)
            if _is_planned(plan, day):
                plans[str(day)] = plan
    for key in occurrences:
        if key not in plans:
            plans[key] = plan_on(habit, key[:10]) or habit["plans"][0]
    return plans


def _hours(key, plan, occurrence):
    """The start and the end of a block. Both are None as long as nobody gave it a time."""
    if occurrence.get("start"):
        return occurrence["start"], occurrence["end"]
    if not plan["time"]:
        return None, None
    start = f"{key[:10]}T{plan['time']}"
    return start, clock.wall(clock.to_wall(start) + timedelta(minutes=plan["minutes"]))


def _block(habit, key, plan, occurrence):
    start, end = _hours(key, plan, occurrence)
    state = occurrence.get("state", "open")
    return {
        "id": f"h:{habit['id']}:{key}",
        "owner": f"habit:{habit['id']}",
        "key": key,
        "kind": "habit",
        "title": habit["name"],
        "color": habit["color"],
        "start": start,
        "end": end,
        "all_day": False,
        "state": state,
        "minutes": plan["minutes"],
        "part": plan["part"],
        "places": plan["places"],
        "moved": bool(occurrence.get("start")) and state == "open",
        "frame": bool(plan.get("frame")),
        "inside": plan.get("inside") or [],
        "note": bool(habit["note"]),
    }


def _is_between(block, start, end):
    first_day = (block["start"] or block["key"])[:10]
    last_day = (block["end"] or block["key"])[:10]
    return first_day < str(end) and last_day >= str(start)


def _new_key(change, habit, data):
    """The day itself, when the plan has it and nothing is stored for it. Else the day with a tail."""
    day = clock.to_day(str(data.get("start") or data.get("day"))[:10])
    is_free = not change.get("occ", f"{habit['id']}|{day}")
    if is_free and _is_planned(plan_on(habit, day), day):
        return str(day)
    return f"{day}~{new_id()[:4]}"


def _new_hours(habit, day, data):
    if not data["start"]:
        return {"start": None, "end": None}
    begin = clock.to_wall(data["start"])
    if data.get("end"):
        finish = clock.to_wall(data["end"])
    else:
        plan = plan_on(habit, day) or habit["plans"][-1]
        finish = begin + timedelta(minutes=plan["minutes"])
    if not begin < finish <= begin + ONE_DAY:
        raise Wrong("the end is before the start")
    return {"start": clock.wall(begin), "end": clock.wall(finish)}


class HabitDaysPart:
    def habit_blocks(self, start, end, habits=None):
        """The blocks of the habits. A block without a time has start None: the planner or a drag gives it one."""
        if habits is None:
            habits = self.store.all("habit", "deleted_at IS NULL", order="ord")
        occurrences = self._habit_occurrences(habits, start, end)
        blocks = []
        for habit in habits:
            own = occurrences.get(habit["id"], {})
            plans = _plan_of_each_block(habit, own, start, end)
            for key in sorted(plans):
                block = _block(habit, key, plans[key], own.get(key, {}))
                if block["state"] != "gone" and _is_between(block, start, end):
                    blocks.append(block)
        return blocks

    def _habit_occurrences(self, habits, start, end):
        """{habit id: {key: what differs from the plan}}, also for a day that was moved to a day in this time."""
        owners = json.dumps([f"habit:{habit['id']}" for habit in habits])
        rows = self.store.all(
            "occ",
            f"owner {IN_THESE} AND (key >= ? AND key < ? OR start >= ? AND start < ?)",
            (owners, str(start), str(end), str(start), str(end)),
        )
        found = {}
        for row in rows:
            found.setdefault(row["owner"].removeprefix("habit:"), {})[row["key"]] = row
        return found

    def set_occurrence(self, habit_id, key, data, who):
        """One day of a habit: another time or length, done, skipped, or gone. The other days do not change.
        `away`: it is skipped because of a stay (elsewhere.py).
        `key` "new": a block on the day of `data`. The answer is the key of the block."""
        habit = self.present_habit(habit_id)
        words = IN_WORDS.get(data.get("state"), "One day")
        with self.store.change(who, f"{words}: {habit['name']}") as change:
            if key == "new":
                key = _new_key(change, habit, data)
            row = self._changed_row(change, habit, key, data)
            is_planned_day = "~" not in key
            if row["state"] == "gone" and not is_planned_day:
                change.drop("occ", row["id"])
            else:
                change.put("occ", row)
        return key

    def _changed_row(self, change, habit, key, data):
        day = clock.to_day(key[:10])
        occurrence_id = f"{habit['id']}|{key}"
        planned = {"id": occurrence_id, "owner": f"habit:{habit['id']}", "key": key, "state": "open"}
        row = change.get("occ", occurrence_id) or planned
        if "start" in data:
            row = {**row, **_new_hours(habit, day, data)}
        if "state" in data:
            state = one_of(data["state"], STATES, "state")
            done_at = clock.wall(self.now()) if state == "done" else None
            row = {**row, "state": state, "done_at": done_at, "away": 1 if data.get("away") else None}
            if state == "done" and not row.get("start"):
                row = {**row, **self._planned_hours(habit, key)}
        return row

    def _planned_hours(self, habit, key):
        """What was done keeps its real hour, also if the plan changes."""
        day = clock.to_day(key[:10])
        for block in self.habit_blocks(day - ONE_DAY, day + ONE_DAY, [habit]):
            if block["key"] == key and block["start"]:
                return {"start": block["start"], "end": block["end"]}
        return {}

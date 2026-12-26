"""What stands out in your days: the place and the day of the week where you finish the most, and the days that are
too full."""

import math
from collections import Counter, defaultdict
from itertools import pairwise
from statistics import mean

from .. import clock
from .facts import day_of, is_weekend
from .proof import CASES, Case, fair, find_leader, is_more, values_of
from .words import WEEKDAYS, count, day_and_month, duration, one_decimal, percent

CASES_OF_A_COLUMN = 3


def best_place(facts):
    """At one place you finish more tasks in a day."""
    cases = [case for case in _finished_tasks_by_day(facts) if case.thing]
    places = list(dict.fromkeys(case.thing for case in cases))
    leader = find_leader(places, cases, name_of=lambda case: case.thing, typical=mean, lead=_difference)
    return [_best_place_finding(facts, places, leader)] if leader else []


def _best_place_finding(facts, places, leader):
    look = facts.look_of(f"place:{leader.name}")
    name = look["name"]
    here, elsewhere = one_decimal(leader.value), one_decimal(leader.other_value)
    return {
        "id": f"place:{leader.name}",
        "topic": "day",
        "title": f"On a day at {name} you finish {here} tasks. On {_days_of(leader.others)}, {elsewhere}.",
        "from": count(len(leader.cases) + len(leader.others), "day"),
        "color": look["color"],
        "act": {"text": f"Plan the next day at {name}", "do": "use"},
        "use": {"at": leader.name, "why": f"At {name} you finish the most."},
        "chart": {"kind": "bars", "rows": _bars_of_places(facts, places, leader)},
        "rows": _rows_of_tasks(facts, leader.cases),
    }


def _bars_of_places(facts, places, leader):
    bars = []
    for place in places:
        tasks = [case.value for case in leader.cases + leader.others if case.thing == place]
        if tasks:
            look, average = facts.look_of(f"place:{place}"), mean(tasks)
            bars.append({**look, "value": average, "say": one_decimal(average), "on": place == leader.name})
    return sorted(bars, key=lambda bar: -bar["value"])


def best_weekday(facts):
    """On one day of the week you finish more tasks."""
    cases = _finished_tasks_by_day(facts)
    facts.want("weekday", "your strong day of the week", len(cases) // 7, CASES, "weeks")
    leader = find_leader(range(7), cases, name_of=_weekday, typical=mean, lead=_difference)
    return [_best_weekday_finding(facts, cases, leader)] if leader else []


def _best_weekday_finding(facts, cases, leader):
    name = WEEKDAYS[leader.name]
    here, elsewhere = one_decimal(leader.value), one_decimal(leader.other_value)
    return {
        "id": f"weekday:{leader.name}",
        "topic": "day",
        "title": f"On a {name} you finish {here} tasks. On {_days_of(leader.others)}, {elsewhere}.",
        "from": count(len(leader.cases) + len(leader.others), "day"),
        "color": None,
        "act": {"text": f"Plan tasks for {name}", "do": "use"},
        "use": {"weekday": leader.name, "why": f"{name} is the day when you finish the most."},
        "chart": {"kind": "columns", "cols": _columns_of_weekdays(facts, cases, leader.name)},
        "rows": _rows_of_tasks(facts, leader.cases),
    }


def _columns_of_weekdays(facts, cases, best):
    columns = []
    for offset in range(7):
        weekday = (facts.settings["first_day"] + offset) % 7
        tasks = [case.value for case in cases if _weekday(case) == weekday]
        average = mean(tasks) if tasks else 0
        name = WEEKDAYS[weekday]
        columns.append(
            {"name": name[:2], "long": name, "value": average, "say": one_decimal(average), "on": weekday == best}
        )
    return columns


def _finished_tasks_by_day(facts):
    """One case for each day: the number of finished tasks, with the place of the day as the thing."""
    tasks = Counter(thing["at"][:10] for thing in facts.done if thing["kind"] == "task")
    return [Case(day, tasks[day], is_weekend(day), facts.main_place(day)) for day in facts.days_with_data()]


def _weekday(case):
    return clock.to_day(case.day).weekday()


def _difference(tasks, other_tasks):
    return tasks - other_tasks


def _days_of(cases):
    """The other days that were compared, in words."""
    kinds = {case.kind for case in cases}
    if len(kinds) > 1:
        return "other days"
    return "other days of the weekend" if True in kinds else "other days from Monday to Friday"


def _rows_of_tasks(facts, cases):
    days = {case.day for case in cases}
    return [facts.done_row(thing) for thing in facts.done if thing["kind"] == "task" and thing["at"][:10] in days]


class Load:
    """What a day has in its plan, and how much of it was done on time."""

    def __init__(self):
        self.minutes = 0
        self.things = 0
        self.done = 0


def full_days(facts):
    """On the third of the days that has the most in the plan, a smaller part of it gets done."""
    loads = _loads_of_days(facts)
    facts.want("full", "how much fits into a day", len(loads), 2 * CASES, "days with a plan")
    if len(loads) < 2 * CASES:
        return []
    limit = _limit_of_a_full_day(loads)
    if limit <= 0:
        return []

    cases = [
        Case(day, load.done / load.things, (is_weekend(day), facts.main_place(day)), load)
        for day, load in sorted(loads.items())
    ]
    full = [case for case in cases if case.thing.minutes > limit]
    light = [case for case in cases if case.thing.minutes <= limit]
    full, light = fair(full, light, mean, shares=True)
    if not full or is_more(full, light, mean):
        return []
    return [_full_days_finding(facts, limit, full, light)]


def _limit_of_a_full_day(loads):
    """One day of three has more minutes in its plan than this, a number of half hours."""
    minutes = sorted(load.minutes for load in loads.values())
    return (minutes[len(minutes) * 2 // 3] - 1) // 30 * 30


def _full_days_finding(facts, limit, full, light):
    done, done_on_light = percent(mean(values_of(full))), percent(mean(values_of(light)))
    return {
        "id": "full",
        "topic": "day",
        "title": f"On days with more than {duration(limit)} planned you finish {done}."
        f" On lighter days, {done_on_light}.",
        "from": count(len(full) + len(light), "day") + " of the same kind",
        "color": None,
        "act": _look_at_next_full_day(facts, limit),
        "chart": {"kind": "columns", "most": 1, "cols": _columns_of_loads(full + light, limit)},
        "rows": [_load_row(facts, case) for case in full],
    }


def _loads_of_days(facts):
    """{day: Load} of the recent days that have a plan of two things or more."""
    loads = defaultdict(Load)
    for time in facts.spans()["planned"]:
        if _is_in_plan(time.thing):
            loads[str(time.day)].minutes += time.minutes
    for block in facts.blocks:
        day = day_of(block)
        is_open_or_done = block["state"] not in ("wont", "skipped")
        if facts.is_recent(day) and block["kind"] != "event" and is_open_or_done and _is_in_plan(block):
            loads[day].things += 1
            loads[day].done += _is_done_on_time(facts, block, day)
    for move in facts.moves:
        day = move["from"]
        if facts.is_recent(day) and move["when"] >= day:  # it still stood there when the day came
            loads[day].things += 1
            loads[day].minutes += _planned_minutes(facts, move["owner"])
    return {day: load for day, load in loads.items() if load.things >= 2 and load.minutes}


def _is_in_plan(block):
    """A frame is room for other things, and not a thing in the plan."""
    return not block.get("frame")


def _is_done_on_time(facts, block, day):
    done_at = facts.done_at.get((block["owner"], block["key"]), day)
    return block["state"] == "done" and done_at[:10] <= day


def _planned_minutes(facts, owner):
    item = facts.item_of(owner)
    if not item:
        return 0
    return item["minutes"] or facts.cal.length(item) or 0


def _look_at_next_full_day(facts, limit):
    minutes = Counter()
    for time in facts.spans()["planned"]:
        if time.day >= facts.today and _is_in_plan(time.thing):
            minutes[time.day] += time.minutes
    day = max(minutes, key=minutes.get, default=None)
    if not day or minutes[day] <= limit:
        return {"text": "See the full days", "do": "behind"}
    return {"text": f"Look at {day:%A}: {duration(minutes[day])} planned", "do": "day", "day": str(day)}


def _columns_of_loads(cases, limit):
    columns = []
    for low, high in pairwise((0, limit // 2, limit, limit * 3 // 2, math.inf)):
        shares = [case.value for case in cases if low < case.thing.minutes <= high]
        if len(shares) < CASES_OF_A_COLUMN:
            continue
        if high == math.inf:
            name = f"over {one_decimal(low / 60)} h"
            long_name = f"More than {duration(low)} planned"
        else:
            name = f"to {one_decimal(high / 60)} h"
            long_name = f"{duration(low)} to {duration(high)} planned"
        share = mean(shares)
        columns.append({"name": name, "long": long_name, "value": share, "say": percent(share), "on": low >= limit})
    return columns


def _load_row(facts, case):
    day = clock.to_day(case.day)
    load = case.thing
    title = f"{WEEKDAYS[day.weekday()]} {day_and_month(day)}"
    return facts.row(None, title, day, f"{load.done} of {load.things}, {duration(load.minutes)} planned")

"""What stands out between your plan and the focus timer: the real length of things, and when you start."""

from collections import Counter, defaultdict
from statistics import median
from typing import NamedTuple

from .facts import day_of
from .proof import CASES, QUARTER, Case, is_large, is_steady, values_of
from .words import count, duration

GAP = 15  # minutes between two blocks, for a person who starts late
LEAST_DELAY = 10  # minutes
SAME_START = 180  # When the focus begins more than 3 hours away from the plan, it is no late start: the thing moved.


class Measured(NamedTuple):
    """One finished task, or one done day of a habit, with its planned and its measured minutes."""

    day: str
    planned: int
    real: int
    thing: dict


def real_length(facts):
    """The tasks of one list, or one habit, take more or less time than planned."""
    measured = _measured_by_group(facts)
    most = max(map(len, measured.values()), default=0)
    facts.want("real", "your plan against the real time", most, CASES, "finished tasks of one list with focus time")

    ready = {group: cases for group, cases in measured.items() if len(cases) >= CASES}
    found = []
    for group, cases in ready.items():
        planned, real = _typical(cases)
        too_long = [Case(case.day, case.real / case.planned - 1) for case in cases]
        if not is_large(planned, real, shares=False) or not is_steady(too_long, QUARTER, tries=len(ready)):
            continue
        new_length = max(5, int(real / 5 + 0.5) * 5)
        if new_length != _length_in_use(facts, group):
            found.append(_real_length_finding(facts, group, cases, new_length))
    return sorted(found, key=lambda finding: -len(finding["rows"]))


def _typical(cases):
    return median(case.planned for case in cases), median(case.real for case in cases)


def _measured_by_group(facts):
    minutes_of, minutes_on_day = Counter(), Counter()
    for stretch in facts.focus:
        minutes = stretch["end_utc"] - stretch["start_utc"]
        minutes_of[stretch["owner"]] += minutes
        minutes_on_day[stretch["owner"], stretch["start"][:10]] += minutes

    by_group = defaultdict(list)
    for measured in _measured_tasks(facts, minutes_of, minutes_on_day) + _measured_habits(facts, minutes_on_day):
        by_group[measured.thing["group"]].append(measured)
    return by_group


def _measured_tasks(facts, minutes_of, minutes_on_day):
    measured = []
    tasks_with_subtasks = {item["parent_id"] for item in facts.items.values() if not item["deleted_at"]}
    for task in facts.done:
        if task["kind"] != "task" or not facts.is_recent(task["at"]):
            continue
        owner = task["owner"]
        item = facts.item_of(owner)
        if item["id"] in tasks_with_subtasks:  # it shares its time with them
            continue
        day = task["at"][:10]
        planned = item["minutes"] or facts.cal.length(item)
        real = minutes_on_day[owner, day] if item["rrule"] else minutes_of[owner]
        if planned and real:
            measured.append(Measured(day, planned, real, task))
    return measured


def _measured_habits(facts, minutes_on_day):
    measured = []
    for block in facts.blocks:
        if block["kind"] != "habit" or block["state"] != "done" or not block["start"] or block["frame"]:
            continue
        day = day_of(block)
        real = minutes_on_day[block["owner"], day]
        if real and facts.is_recent(day):
            measured.append(Measured(day, facts.cal.length(block), real, block))
    return measured


def _length_in_use(facts, group):
    kind, _, id_ = group.partition(":")
    if kind == "habit":
        plan = facts.cal.plan_on(facts.habits[id_], facts.today) or {}
        return plan.get("minutes")
    return facts.settings["lengths"].get(id_)


def _real_length_finding(facts, group, cases, new_length):
    is_habit = group.startswith("habit:")
    look = facts.look_of(group)
    unit = "day" if is_habit else "task"
    planned, real = _typical(cases)
    subject = f"For {look['name']}" if is_habit else f"For a task of {look['name']}"
    return {
        "id": f"real:{group}",
        "topic": "plan",
        "title": f"{subject} you plan {duration(planned)}. The focus timer says {duration(real)}.",
        "from": count(len(cases), unit),
        "color": look["color"],
        "about": group if is_habit else None,
        "act": {"text": f"Use {duration(new_length)} from now on", "do": "use"},
        "use": {"length": new_length, "of": group},
        "chart": {
            "kind": "bars",
            "rows": [
                {"name": "Planned", "value": planned, "say": duration(planned)},
                {"name": "Real", "value": real, "say": duration(real), "on": True},
            ],
            "dots": [case.real for case in cases],
            "of": unit,
        },
        "rows": [_measured_row(facts, case) for case in cases],
    }


def _measured_row(facts, case):
    say = f"{duration(case.real)}, planned {duration(case.planned)}"
    return facts.row(case.thing["owner"], case.thing["title"], case.day, say, key=case.thing["key"], state="done")


def late_start(facts):
    """The focus starts later, or earlier, than the plan."""
    cases = _delays(facts)
    return [_late_start_finding(facts, cases)] if is_steady(cases, LEAST_DELAY) else []


def _late_start_finding(facts, cases):
    delay = median(values_of(cases))
    needs_a_gap = delay > 0 and facts.settings["gap"] < GAP
    leave_a_gap = {"text": f"Leave {GAP} min between the blocks", "do": "use"}
    see_them = {"text": "See these blocks", "do": "behind"}
    start = {"name": "Start", "values": values_of(cases), "typical": delay, "say": _signed(delay), "on": True}
    return {
        "id": "late",
        "topic": "plan",
        "title": f"You start about {duration(abs(delay))} {'after' if delay > 0 else 'before'} the planned time.",
        "from": count(len(cases), "block"),
        "color": None,
        "act": leave_a_gap if needs_a_gap else see_them,
        "use": {"gap": GAP} if needs_a_gap else None,
        "chart": {"kind": "strip", "unit": "min", "zero": "Plan", "rows": [start]},
        "rows": [_delay_row(facts, case) for case in cases],
    }


def _delays(facts):
    """The minutes between the plan and the first focus on a block, with (block, focus) as the thing."""
    first_focus = {}
    for stretch in facts.focus:
        first_focus.setdefault((stretch["owner"], stretch["start"][:10]), stretch)

    delays = []
    for block in facts.blocks:
        focus = first_focus.get((block["owner"], (block["start"] or "")[:10]))
        if not focus or block["all_day"] or block["kind"] == "event" or not facts.is_recent(block["start"]):
            continue
        delay = focus["start_utc"] - facts.utc_minutes(block["start"])
        if abs(delay) <= SAME_START:
            delays.append(Case(block["start"][:10], delay, thing=(block, focus)))
    return delays


def _delay_row(facts, case):
    block, focus = case.thing
    return facts.row(
        block["owner"],
        block["title"],
        case.day,
        _signed(case.value),
        start=focus["start"],
        end=focus["end"],
        key=block["key"],
        state=block["state"],
    )


def _signed(minutes):
    if minutes == 0:
        return duration(0)
    return f"{'+' if minutes > 0 else '−'}{duration(abs(minutes))}"

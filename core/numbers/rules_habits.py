"""What stands out in a habit: the part of the day, the place or the kind of day where it is done more often."""

from collections import defaultdict
from itertools import combinations
from statistics import mean
from typing import NamedTuple

from .facts import day_of, is_weekend, part_of_day
from .proof import CASES, Case, fair
from .words import count


class Group(NamedTuple):
    """Some days of a habit that are alike, for example its mornings."""

    name: str
    cases: list

    @property
    def done(self):
        return sum(case.thing["state"] == "done" for case in self.cases)

    @property
    def share_done(self):
        return self.done / len(self.cases)


class Pair(NamedTuple):
    """way: how the days are cut into groups, by the part of the day, by the place, or into days of work and the
    weekend."""

    way: str
    group: Group
    other: Group


def best_time_of_habits(facts):
    """A habit is done more often in one part of the day, at one place, or on one kind of day. From all these ways, a
    habit shows only the pair of groups with the largest difference."""
    days_of = defaultdict(list)
    for block in facts.blocks:
        if facts.is_recent(day_of(block)):
            days_of[block["owner"]].append(block)

    pairs_of = {}
    most_days = 0
    for id_, habit in facts.habits.items():
        if habit["deleted_at"] or habit["archived"]:
            continue
        days = days_of[f"habit:{id_}"]
        most_days = max(most_days, len(days))
        pairs_of[id_] = _pairs_to_compare(facts, days)
    facts.want("habit", "when a habit works best", most_days, 2 * CASES, "days of one habit")

    tries = sum(len(pairs) for pairs in pairs_of.values())
    found = []
    for id_, pairs in pairs_of.items():
        clear = [pair for pair in (_better_group_first(pair, tries) for pair in pairs) if pair]
        if clear:
            best = max(clear, key=lambda pair: pair.group.share_done - pair.other.share_done)
            found.append(_habit_finding(facts, facts.habits[id_], best))
    return found


def _pairs_to_compare(facts, days):
    """The pairs of groups that have enough days. The kind of a case says what must be alike on both sides: a morning
    of the weekend is compared with an evening of the weekend, and not with one of a day of work."""
    with_hour = [block for block in days if block["start"]]
    ways = {
        "part": _in_groups(with_hour, _part_of_day, _is_on_weekend),
        "place": _in_groups(with_hour, facts.place_of, _is_on_weekend),
        "days": _in_groups(days, _kind_of_day, _part_of_day),
    }
    pairs = []
    for way, groups in ways.items():
        large_groups = [group for group in groups if len(group.cases) >= CASES]
        pairs += [Pair(way, group, other) for group, other in combinations(large_groups, 2)]
    return pairs


def _in_groups(blocks, name_of, kind_of):
    cases = defaultdict(list)
    for block in blocks:
        name = name_of(block)
        if name:
            is_done = float(block["state"] == "done")
            cases[name].append(Case(day_of(block), is_done, kind_of(block), block))
    return [Group(name, cases_of_name) for name, cases_of_name in cases.items()]


def _part_of_day(block):
    return part_of_day(block["start"]) if block["start"] else None


def _is_on_weekend(block):
    return is_weekend(day_of(block))


def _kind_of_day(block):
    return "weekend" if _is_on_weekend(block) else "work"


def _better_group_first(pair, tries):
    """The pair with only the days that can be compared, or None when its difference is not clear."""
    cases, other_cases = fair(pair.group.cases, pair.other.cases, mean, tries, shares=True)
    if not cases:
        return None
    groups = Group(pair.group.name, cases), Group(pair.other.name, other_cases)
    return Pair(pair.way, *sorted(groups, key=lambda group: -group.share_done))


def _habit_finding(facts, habit, pair):
    owner = f"habit:{habit['id']}"
    result = f"{_result(facts, pair.way, pair.group)}, {_result(facts, pair.way, pair.other)}."
    cases = pair.group.cases + pair.other.cases
    return {
        "id": f"{owner}:{pair.way}",
        "topic": owner,
        "title": f"{habit['name']}: {result}",
        "from": count(len(cases), "day"),
        "color": habit["color"],
        "about": owner,
        "act": _button(facts, habit, pair),
        "use": {
            "habit": habit["id"],
            "part": pair.group.name if pair.way == "part" else None,
            "place": pair.group.name if pair.way == "place" else None,
            "why": result,
        },
        "chart": {
            "kind": "dots",
            "rows": [{**_dots(facts, pair.way, pair.group), "on": True}, _dots(facts, pair.way, pair.other)],
        },
        "rows": [_habit_row(facts, case) for case in sorted(cases, key=_by_day)],
    }


def _by_day(case):
    return case.day


def _result(facts, way, group):
    """ "11 of 12 in the morning"."""
    if way == "part":
        when = f"in the {group.name}"
    elif way == "place":
        when = f"at {facts.place_rows[group.name]['name']}"
    else:
        when = "on the weekend" if group.name == "weekend" else "from Monday to Friday"
    return f"{group.done} of {len(group.cases)} {when}"


def _button(facts, habit, pair):
    if _stands_there(facts, habit, pair):
        return {"text": "See these days", "do": "behind"}
    if pair.way == "part":
        return {"text": f"Move it to the {pair.group.name}", "do": "use"}
    if pair.way == "place":
        return {"text": f"Plan it at {facts.place_rows[pair.group.name]['name']}", "do": "use"}
    return {"text": "Change its days", "do": "habit", "id": habit["id"]}


def _stands_there(facts, habit, pair):
    """Is the habit planned already in the part of the day, or at the place, where it works?"""
    plan = facts.cal.plan_on(habit, facts.today) or habit["plans"][-1]
    if pair.way == "part":
        part = part_of_day(f"T{plan['time']}") if plan["time"] else plan["part"]
        return part == pair.group.name
    return pair.way == "place" and plan["places"] == [pair.group.name]


def _dots(facts, way, group):
    if way == "place":
        name = facts.place_rows[group.name]["name"]
    else:
        name = "Mo to Fr" if group.name == "work" else group.name.capitalize()
    dots = [int(case.thing["state"] == "done") for case in sorted(group.cases, key=_by_day)]
    return {"name": name, "dots": dots, "say": f"{group.done} of {len(group.cases)}"}


def _habit_row(facts, case):
    block = case.thing
    return facts.row(
        block["owner"],
        block["title"],
        case.day,
        {"done": "Done", "skipped": "Skipped"}.get(block["state"], "Not done"),
        start=block["start"],
        end=block["end"],
        key=block["key"],
        state=block["state"],
    )

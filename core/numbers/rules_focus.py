"""What stands out in your focus: the best hours, the part of the day with the longest rounds, and the last four
weeks."""

import math
from collections import Counter
from datetime import timedelta
from statistics import mean, median

from .. import clock
from .facts import PATTERN_WEEKS, part_of_day
from .minutes import by_hour
from .proof import (
    CASES,
    CHANCE,
    QUARTER,
    Case,
    chance_of_hits,
    find_leader,
    in_halves,
    is_clear,
    middle_day,
    values_of,
)
from .words import count, day_and_month, duration

WINDOW = 3  # hours: the length of "your best hours"
WEEKS_TO_COMPARE = 8


def best_hours(facts):
    """Three hours of the day hold much more of your focus than an even day has."""
    rounds = facts.rounds
    facts.want("hours", "your best hours", len(rounds), 2 * CASES, "focus rounds")
    first_hour, last_hour = _hours_of_your_day(facts)
    if len(rounds) < 2 * CASES or last_hour - first_hour <= 2 * WINDOW:
        return []

    older, newer = _minutes_by_hour(facts)
    minutes = older + newer
    windows = range(first_hour, last_hour - WINDOW + 1)
    best = max(windows, key=lambda hour: _share_of_window(minutes, hour))
    inside = [round_ for round_ in rounds if best <= int(round_["start"][11:13]) < best + WINDOW]

    even_share = WINDOW / (last_hour - first_hour)
    has_enough_cases = min(len(inside), len(rounds) - len(inside)) >= CASES
    is_large = _share_of_window(minutes, best) >= even_share + QUARTER
    is_in_both_halves = all(_share_of_window(half, best) >= even_share + QUARTER / 2 for half in (older, newer))
    if not (has_enough_cases and is_large and is_in_both_halves):
        return []
    # A day counts one time: some rounds after each other are one decision.
    days = {round_["start"][:10] for round_ in rounds}
    days_inside = {round_["start"][:10] for round_ in inside}
    if chance_of_hits(len(days_inside), len(days), even_share) > CHANCE / len(windows):
        return []
    return [_best_hours_finding(facts, best, minutes, inside)]


def _hours_of_your_day(facts):
    return facts.day_start // 60, math.ceil(facts.day_end / 60)


def _minutes_by_hour(facts):
    """The focus minutes in each hour of the day: {hour: minutes} of the older and of the newer half of the rounds."""
    older, newer = Counter(), Counter()
    middle = middle_day([round_["start"][:10] for round_ in facts.rounds])
    for piece in facts.focus_pieces:
        start = piece.thing["start"]
        if not facts.is_recent(start):
            continue
        half = older if start[:10] < middle else newer
        for _, hour, minutes in by_hour(piece):
            half[hour] += minutes
    return older, newer


def _share_of_window(minutes, first_hour):
    in_window = sum(minutes[hour] for hour in range(first_hour, first_hour + WINDOW))
    return in_window / (minutes.total() or 1)


def _best_hours_finding(facts, best, minutes, inside):
    begin, end = facts.shown_hour(best), facts.shown_hour(best + WINDOW)
    if _share_of_window(minutes, best) > 0.5:
        title = f"Most of your focus is between {begin} and {end}."
    else:
        title = f"Between {begin} and {end} you focus the most."
    return {
        "id": "hours",
        "topic": "focus",
        "title": title,
        "from": count(len(facts.rounds), "focus round"),
        "color": None,
        "act": {"text": "Keep these hours free", "do": "use"},
        "chart": {"kind": "columns", "of": "focus", "cols": _columns_of_hours(facts, best, minutes)},
        "rows": [facts.focus_row(round_, round_["minutes"]) for round_ in inside],
        "use": {"hours": [best * 60, (best + WINDOW) * 60], "top": _main_owner(inside)},
    }


def _columns_of_hours(facts, best, minutes):
    """Your day, and also the hours outside of it that have focus."""
    first_hour, last_hour = _hours_of_your_day(facts)
    shown_hours = range(min(first_hour, *minutes), max(last_hour, *(hour + 1 for hour in minutes)))
    return [
        {
            "name": str(hour),
            "long": f"{facts.shown_hour(hour)} to {facts.shown_hour(hour + 1)}",
            "value": minutes[hour],
            "say": duration(minutes[hour]),
            "on": best <= hour < best + WINDOW,
        }
        for hour in shown_hours
    ]


def _main_owner(rounds):
    """The task or the habit with the most minutes in these rounds."""
    minutes = Counter()
    for round_ in rounds:
        if round_["owner"]:
            minutes[round_["owner"]] += round_["minutes"]
    return max(minutes, key=minutes.get, default=None)


def longest_rounds(facts):
    """A focus round takes longer in one part of the day. It is compared with the rounds of the same list or habit at
    other times."""
    cases = [Case(round_["start"][:10], round_["minutes"], round_["group"], round_) for round_ in facts.rounds]
    leader = find_leader(
        ("morning", "afternoon", "evening"),
        cases,
        name_of=lambda case: part_of_day(case.thing["start"]),
        typical=median,
        lead=lambda minutes, other_minutes: minutes / max(other_minutes, 1),
    )
    return [_longest_rounds_finding(facts, leader)] if leader else []


def _longest_rounds_finding(facts, leader):
    part = leader.name
    here, elsewhere = duration(leader.value), duration(leader.other_value)
    values, other_values = values_of(leader.cases), values_of(leader.others)
    return {
        "id": f"long:{part}",
        "topic": "focus",
        "title": f"In the {part} you stay with one thing for {here}. At other times, for {elsewhere}.",
        "from": count(len(values) + len(other_values), "focus round"),
        "color": None,
        "act": {"text": f"Put a large task into the {part}", "do": "use"},
        "use": {"part": part, "why": f"Your rounds in the {part} are the longest ones."},
        "chart": {
            "kind": "strip",
            "unit": "min",
            "rows": [
                {"name": part.capitalize(), "values": values, "typical": leader.value, "say": here, "on": True},
                {"name": "Other times", "values": other_values, "typical": leader.other_value, "say": elsewhere},
            ],
        },
        "rows": [facts.focus_row(case.thing, case.value) for case in leader.cases],
    }


def focus_lately(facts):
    """The last four weeks have more or less focus than the weeks before."""
    minutes = _minutes_by_day(facts)
    weeks = len(minutes) // 7
    facts.want("lately", "what is different from the weeks before", weeks, WEEKS_TO_COMPARE, "weeks")
    if weeks < WEEKS_TO_COMPARE:
        return []

    four_weeks_ago = str(facts.today - timedelta(weeks=4))
    two_weeks_ago = str(facts.today - timedelta(weeks=2))
    cases = [Case(day, value) for day, value in minutes.items()]
    before, lately = in_halves(cases, four_weeks_ago)
    # The two sides are times already. So each of the two last fortnights must point the same way.
    fortnight, last_fortnight = in_halves(lately, two_weeks_ago)
    if not is_clear(lately, before, mean, periods=[(fortnight, before), (last_fortnight, before)]):
        return []

    a_week, a_week_before = 7 * mean(values_of(lately)), 7 * mean(values_of(before))
    more = "More" if a_week > a_week_before else "Less"
    rounds = [round_ for round_ in facts.rounds if round_["start"][:10] >= four_weeks_ago]
    return [
        {
            "id": "lately",
            "topic": "focus",
            "title": f"{more} focus in the last four weeks: {duration(a_week)} a week."
            f" Before, {duration(a_week_before)}.",
            "from": count(len(minutes), "day"),
            "color": None,
            "act": {"text": "See where the time went", "do": "where"},
            "chart": {"kind": "columns", "cols": _columns_of_weeks(facts, minutes, four_weeks_ago)},
            "rows": [facts.focus_row(round_, round_["minutes"]) for round_ in rounds],
        }
    ]


def _minutes_by_day(facts):
    minutes = dict.fromkeys(facts.days_with_data(), 0)
    for piece in facts.focus_pieces:
        day = piece.thing["start"][:10]
        if day in minutes:
            minutes[day] += piece.end - piece.start
    return minutes


def _columns_of_weeks(facts, minutes, marked_from):
    """One column for 7 days, up to yesterday. The weeks before the first data have none."""
    columns = []
    for weeks_ago in range(PATTERN_WEEKS, 0, -1):
        begin = facts.today - timedelta(weeks=weeks_ago)
        end = begin + timedelta(days=7)
        if end <= facts.patterns_since:
            continue
        total = sum(minutes.get(str(day), 0) for day in clock.days(begin, end))
        columns.append(
            {
                "name": f"{begin.day}/{begin.month}",
                "long": f"7 days from {day_and_month(begin)}",
                "value": total,
                "say": duration(total),
                "on": str(begin) >= marked_from,
            }
        )
    return columns

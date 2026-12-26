"""This week beside your usual week. The usual week is no goal: below its range and above it look the same."""

from datetime import timedelta

from .. import clock

USUAL_WEEKS = 8
LEAST_WEEKS = 4


def usual_range(amounts):
    """The usual amount of a week goes from `low` to `high`. The lowest week and the highest week do not count."""
    if len(amounts) < LEAST_WEEKS:
        return {"low": None, "high": None}
    in_order = sorted(amounts)
    return {"low": in_order[1], "high": in_order[-2]}


def this_week_and_usual(facts):
    """This week up to now, beside the same part of the weeks before it."""
    periods = _same_part_of_weeks(facts)
    amounts = {
        "focus": [_focus_minutes(facts, begin, end) for begin, end in periods],
        "tasks": [_number_done(facts, "task", begin, end) for begin, end in periods],
        "habits": [_number_done(facts, "habit", begin, end) for begin, end in periods],
    }
    return {
        name: {"now": this_week, "weeks": before, **usual_range(before)}
        for name, (*before, this_week) in amounts.items()
    }


def _same_part_of_weeks(facts):
    """[(begin, end), ...] of the weeks with data, this week last. A week before it ends on the same weekday and hour
    as now."""
    this_week = (str(facts.week), str(facts.week_end))
    if not facts.first_day:
        return [this_week]
    first_week = clock.monday(clock.to_day(facts.first_day), facts.settings["first_day"])
    periods = []
    for back in range(USUAL_WEEKS, 0, -1):
        week = facts.week - timedelta(weeks=back)
        if week >= first_week:
            periods.append((str(week), clock.wall(facts.now - timedelta(weeks=back))))
    return [*periods, this_week]


def _focus_minutes(facts, begin, end):
    return sum(piece.end - piece.start for piece in facts.focus_pieces if begin <= piece.thing["start"] < end)


def _number_done(facts, kind, begin, end):
    return sum(thing["kind"] == kind and begin <= thing["at"] < end for thing in facts.done)

"""The whole page "Numbers", put together from its parts."""

from datetime import timedelta

from .. import clock
from .behind import MOST_ROWS
from .cards import CARDS, cards_of_today, read_state
from .facts import Facts
from .findings import findings
from .maps import done_by_day, done_by_hour, time_of_weeks
from .moves import moves_since
from .this_week import this_week_and_usual
from .today import one_day

# The rows of these rules begin with the largest number, the rows of the others with the newest day.
MOST_FIRST = ("pushed", "oldest", "wait")


def page(cal):
    facts = Facts(cal)
    found = findings(facts)
    where = time_of_weeks(facts)
    year = done_by_day(facts)
    hours = done_by_hour(facts)
    groups = {*where["sums"], *(group for _, group, *_ in year), *(group for _, _, group, *_ in hours)}
    return {
        "day": one_day(facts),
        "usual": this_week_and_usual(facts),
        "week": str(facts.week),
        "cards": [_card(finding) for finding in cards_of_today(cal, facts.today, found)],
        "found": len(found),
        "later": sorted(facts.wants, key=lambda want: want["have"] / want["need"], reverse=True)[:CARDS],
        "where": where,
        "year": year,
        "year_from": str(facts.year_start),
        "hours": hours,
        "hours_from": str(facts.weeks[0]),
        "groups": {group: facts.look_of(group) for group in groups},
        "since": facts.first_day,
        "moves_since": moves_since(facts),
        "look_back": _next_look_back(facts, read_state(cal).get("seen")),
    }


def _card(finding):
    rows = finding["rows"] if finding["rule"] in MOST_FIRST else finding["rows"][::-1]
    shown = {field: value for field, value in finding.items() if field not in ("use", "topic")}
    return {**shown, "rows": rows[:MOST_ROWS], "count": len(rows)}


def _next_look_back(facts, seen_week):
    """The last week that is ready. On its last day, and on the day after it, it is new until you saw it."""
    is_last_day = facts.today == facts.week_end - timedelta(days=1)
    week = facts.week if is_last_day else facts.week - timedelta(days=7)
    days = {str(day) for day in clock.days(week, week + timedelta(days=7))}
    is_time = is_last_day or facts.today == facts.week
    has_data = any(thing["at"][:10] in days for thing in facts.done)
    return {"week": str(week), "new": is_time and has_data and seen_week != str(week)}

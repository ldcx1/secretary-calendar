"""The rows behind a number of the page "Numbers"."""

from collections import Counter
from typing import NamedTuple

from .. import clock
from ..clock import Wrong
from .minutes import by_hour, by_place, has_hour
from .words import duration

MOST_ROWS = 60


class Wanted(NamedTuple):
    """What a number counts: some days, and perhaps only one weekday, one hour or one group."""

    first_day: str
    end_day: str
    weekday: int | None
    hour: int | None
    group: str | None

    def has_day(self, day):
        return self.first_day <= day < self.end_day

    def has(self, day, hour, group):
        return (
            self.has_day(day)
            and (self.weekday is None or self.weekday == clock.to_day(day).weekday())
            and (self.hour is None or self.hour == hour)
            and (self.group is None or self.group == group)
        )


def rows_behind(facts, query):
    """query: measure (focus, tasks, habits, planned, real), from, to, and if wanted weekday, hour, of."""
    wanted = Wanted(
        str(clock.to_day(query.get("from"))),
        str(clock.to_day(query.get("to"))),
        _number_or_none(query.get("weekday")),
        _number_or_none(query.get("hour")),
        query.get("of") or None,
    )
    match query.get("measure"):
        case "focus":
            rows, total = _focus_rows(facts, wanted)
        case "tasks":
            rows, total = _done_rows(facts, wanted, "task")
        case "habits":
            rows, total = _done_rows(facts, wanted, "habit")
        case "planned" | "real" as measure:
            rows, total = _time_rows(facts, wanted, measure)
        case _:
            raise Wrong("this number does not exist")
    rows.sort(key=lambda row: (row["day"], row["start"] or ""), reverse=True)
    return {"rows": rows[:MOST_ROWS], "count": len(rows), "total": total}


def _number_or_none(value):
    return None if value in (None, "") else int(value)


def _focus_rows(facts, wanted):
    rows, total = [], 0
    for piece in facts.focus_pieces:
        stretch = piece.thing
        minutes = sum(minutes for day, hour, minutes in by_hour(piece) if wanted.has(str(day), hour, stretch["group"]))
        if minutes:
            total += minutes
            rows.append(facts.focus_row(stretch, minutes))
    return rows, total


def _done_rows(facts, wanted, kind):
    rows = []
    for thing in facts.done:
        at = thing["at"]
        hour = int(at[11:13]) if has_hour(at) else None
        if thing["kind"] == kind and wanted.has(at[:10], hour, thing["group"]):
            rows.append(facts.done_row(thing, facts.shown_time(at) if has_hour(at) else ""))
    return rows, len(rows)


def _time_rows(facts, wanted, measure):
    """One row for each thing on each day."""
    if wanted.first_day < str(facts.read_from):
        raise Wrong("this is too long ago")
    minutes_of = Counter()
    for time in facts.spans()[measure]:
        minutes = _minutes_in_group(facts, time, wanted.group)
        if minutes and wanted.has_day(str(time.day)):
            thing = time.thing
            minutes_of[thing.get("owner"), thing.get("key"), thing["title"], str(time.day)] += minutes
    rows = [
        facts.row(owner, title, day, duration(minutes), key=key)
        for (owner, key, title, day), minutes in minutes_of.items()
    ]
    return rows, minutes_of.total()


def _minutes_in_group(facts, time, group):
    """A place is a group too: "place:77aa", or "place:none"."""
    if (group or "").startswith("place:"):
        return sum(minutes for place, minutes in by_place(facts, time) if f"place:{place or 'none'}" == group)
    if group is None or group == time.thing["group"]:
        return time.minutes
    return 0

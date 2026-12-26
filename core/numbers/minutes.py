"""The time that the page "Numbers" counts. No minute counts two times.

When things lie over each other, the minute goes to the focus that you measured, then to a subtask, a task or an
event, a habit, and last to a habit that is only a frame for other things."""

from collections import deque
from datetime import date, timedelta
from itertools import pairwise
from typing import NamedTuple

from .. import clock
from ..clock import MINUTES_OF_A_DAY

FOCUS, SUBTASK, TASK, HABIT, FRAME = range(5)


class Span(NamedTuple):
    """The time of one thing, in minutes. When two things want the same minute, the lower level gets it."""

    start: int
    end: int
    level: int
    thing: object


class Piece(NamedTuple):
    start: int
    end: int
    thing: object


class DayTime(NamedTuple):
    """Some minutes of one thing on one day. `minute`: the minute of the day when they begin."""

    week: date
    day: date
    minute: int
    minutes: int
    thing: dict


def without_overlap(spans):
    """Give each minute to one thing, in the order of the time. On the same level, the thing that started last gets
    it."""
    waiting = deque(sorted((span for span in spans if span.end > span.start), key=lambda span: span.start))
    edges = sorted({span.start for span in waiting} | {span.end for span in waiting})
    pieces, running = [], []
    for start, end in pairwise(edges):
        while waiting and waiting[0].start <= start:
            running.append(waiting.popleft())
        running = [span for span in running if span.end > start]
        if not running:
            continue
        thing = min(running, key=lambda span: (span.level, -span.start)).thing
        if pieces and pieces[-1].end == start and pieces[-1].thing is thing:
            pieces[-1] = Piece(pieces[-1].start, end, thing)
        else:
            pieces.append(Piece(start, end, thing))
    return pieces


def has_hour(moment):
    """ "2026-12-28T15:00", and not only "2026-12-28"."""
    return len(moment) > len("2026-12-28")


def is_by_agent(work):
    """Does an agent work on this task, or did it? Such a task takes none of your time, only the focus that you
    measured on it. A look at a card is yours, and so is a task when its card was stopped or is gone."""
    return bool(work) and not work.get("look") and work.get("state") not in ("stopped", "gone")


def planned_and_real(facts):
    """The planned time and the real time of the last 12 weeks: {"planned": [DayTime, ...], "real": [...]}.

    Real is what you measured. A thing that you did not measure counts with its planned length when it is done, and an
    event when it is over."""

    def span(start, end, level, thing):
        return Span(facts.utc_minutes(start), facts.utc_minutes(end), level, (thing, start))

    now = clock.wall(facts.now)
    measured = {(stretch["owner"], stretch["start"][:10]) for stretch in facts.focus}
    planned, real = [], []
    for block in facts.blocks:
        if not _takes_time(block):
            continue
        level = _level(block)
        planned.append(span(block["start"], block["end"], level, block))
        if block["kind"] == "event":
            if block["end"] <= now:
                real.append(span(block["start"], block["end"], level, block))
        elif block["state"] == "done":
            start, end = _time_when_done(facts, block)
            if (block["owner"], start[:10]) not in measured:
                real.append(span(start, end, level, block))
    for stretch in facts.focus:
        if stretch["start"][:10] >= str(facts.read_from):
            real.append(span(stretch["start"], stretch["end"], FOCUS, stretch))
    return {"planned": _day_times(facts, planned), "real": _day_times(facts, real)}


def _takes_time(block):
    is_timed = block["start"] and not block["all_day"]
    return is_timed and block["state"] not in ("wont", "skipped") and not is_by_agent(block.get("work"))


def _level(block):
    if block["kind"] == "habit":
        return FRAME if block.get("frame") else HABIT
    return SUBTASK if block.get("parent_id") else TASK


def _time_when_done(facts, block):
    """What was done on another day than planned counts on that day: its time ends with the tick."""
    start, end = block["start"], block["end"]
    ticked = facts.done_at.get((block["owner"], block["key"]))
    if not ticked or not has_hour(ticked) or ticked[:10] == start[:10]:
        return start, end
    length = clock.to_wall(end) - clock.to_wall(start)
    return clock.wall(clock.to_wall(ticked) - length), ticked


def _day_times(facts, spans):
    times = []
    for piece in without_overlap(spans):
        thing, start = piece.thing
        begin = clock.to_wall(start) + timedelta(minutes=piece.start - facts.utc_minutes(start))
        week = clock.monday(begin.date(), facts.settings["first_day"])
        minute = begin.hour * 60 + begin.minute
        times.append(DayTime(week, begin.date(), minute, piece.end - piece.start, thing))
    return times


def by_hour(piece):
    """Cut a piece of a focus round at each full hour: [(day, hour, minutes), ...] on the wall."""
    stretch = piece.thing
    moment = clock.to_wall(stretch["start"]) + timedelta(minutes=piece.start - stretch["start_utc"])
    minutes_left = piece.end - piece.start
    cut = []
    while minutes_left:
        minutes = min(minutes_left, 60 - moment.minute)
        cut.append((moment.date(), moment.hour, minutes))
        moment += timedelta(minutes=minutes)
        minutes_left -= minutes
    return cut


def by_place(facts, time):
    """Cut some time where the place changes, and at midnight: [(place, minutes), ...]."""
    cut = []
    day, start, minutes_left = time.day, time.minute, time.minutes
    while minutes_left:
        end = min(start + minutes_left, MINUTES_OF_A_DAY)
        changes = [clock.minutes_of(begin) for begin, _ in facts.place_parts(str(day))]
        edges = [start, *(minute for minute in changes if start < minute < end), end]
        cut += [(facts.place_at(str(day), low), high - low) for low, high in pairwise(edges)]
        minutes_left -= end - start
        day, start = day + timedelta(days=1), 0
    return cut

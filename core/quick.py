"""Read one line of plain words: "tomorrow 15:00-16:30 dentist #health !high ~Private every week".

Fixed patterns, no model. Each found piece comes back with its place in the text, so the page can show it and you
can switch it off."""

import re
from datetime import timedelta

from . import repeat
from .quick_days import take_day, take_repeat, take_weekday
from .quick_line import WORD_ENDS, Line
from .quick_times import take_length, take_length_as_clock, take_time

TAG = re.compile(r"(?<!\S)#([\w-]{1,40})")
PRIORITY = re.compile(r"(?<!\S)!(?a:(high|medium|med|low|1|2|3))" + WORD_ENDS, re.IGNORECASE)
PRIORITIES = {"high": 5, "1": 5, "medium": 3, "med": 3, "2": 3, "low": 1, "3": 1}
EVENT = re.compile(r"(?<!\S)!event(?!\S)", re.IGNORECASE)


def read(text, now, lists=(), off=()):
    """Returns {title, day, time, minutes, rrule, list_id, tags, priority, kind, pieces: [{kind, text, at}]}.
    `off`: pieces (their text) that you switched off, so they stay words of the title.

    The order of the steps counts. "Every Monday" is a repeat before Monday is a day, and "for 1:30" is a length before
    1:30 is a time."""
    line = Line(text, off)
    today = now.date()
    tags = _take_tags(line)
    priority = line.take("priority", PRIORITY, lambda found: PRIORITIES[found[1].lower()]) or 0
    list_id = _take_list(line, lists)
    rule, repeat_day = take_repeat(line, today)
    day, minute = take_day(line, now)
    weekday = None if day else take_weekday(line, today)
    length = None
    if minute is None:
        length_as_clock = take_length_as_clock(line)
        minute, length = take_time(line)
        if length is None:
            length = length_as_clock
    length = length or take_length(line)
    kind = line.take("kind", EVENT, lambda found: "event") or "task"
    first_day = day or _day_without_date(weekday, rule, repeat_day, minute, now)
    return {
        "title": line.rest(),
        "day": str(first_day) if first_day else None,
        "time": None if minute is None else f"{minute // 60:02d}:{minute % 60:02d}",
        "minutes": length,
        "rrule": rule,
        "list_id": list_id,
        "tags": tags,
        "priority": priority,
        "kind": kind,
        "pieces": sorted(line.pieces, key=lambda piece: piece["at"]),
    }


def _day_without_date(weekday, rule, repeat_day, minute, now):
    """The next day that fits: at 10:00 on a Thursday, "9:00" is tomorrow and "Thursday 9:00" is in a week."""
    today = now.date()
    is_over = minute is not None and minute <= now.hour * 60 + now.minute
    if weekday:
        return today + timedelta(days=7) if is_over and weekday == today else weekday
    if repeat_day:
        return repeat.next_after(rule, today, today) if is_over and repeat_day == today else repeat_day
    if minute is not None:
        return today + timedelta(days=1) if is_over else today
    return today if rule else None


def _take_tags(line):
    tags = []
    while tag := line.take("tag", TAG, lambda found: found[1].lower()):
        tags.append(tag)
    return tags


def _take_list(line, lists):
    if not lists:
        return None
    ids = {row["name"].lower(): row["id"] for row in lists}
    # The longest name first: "~Home work" is not the list "Home".
    names = sorted((row["name"] for row in lists), key=len, reverse=True)
    pattern = re.compile(rf"(?<!\S)~({'|'.join(map(re.escape, names))})(?!\w)", re.IGNORECASE)
    return line.take("list", pattern, lambda found: ids[found[1].lower()])

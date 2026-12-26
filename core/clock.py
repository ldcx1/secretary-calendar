"""Times. The calendar works with the time on the wall ("2026-12-28T15:00") and the name of a time zone.

A repeated item stays at its hour when summer time starts or ends, because the hour is what is stored.
A time that does not exist (the hour that is skipped in spring) moves later. A time that exists two times
(in autumn) is the first one."""

import os
import re
from datetime import UTC, date, datetime, time, timedelta
from functools import lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from .zone_names import OTHER_NAMES

LENGTH_OF_WALL = len("2026-12-28T15:00")
DAY = re.compile(r"\d{4}-\d{2}-\d{2}")
TIME = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
MINUTES_OF_A_DAY = 1440
# What can be read. An entry has less room (limits.py), so its end and its hour in another zone are in these years too.
YEARS = range(1600, 2202)
# Evolution writes "/freeassociation.sourceforge.net/Europe/Berlin", and others put a number of the version between
ZONE_BEHIND_A_HOST = re.compile(r"/[^/]+/(?:\d[^/]*/)?([A-Z].*)")


class Wrong(ValueError):
    """The input is wrong. The text is for the person or the agent who sent it."""


def zone(name):
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, OSError, TypeError):
        behind_a_host = ZONE_BEHIND_A_HOST.fullmatch(str(name))
        usual_name = behind_a_host[1] if behind_a_host else OTHER_NAMES.get(str(name))
        if usual_name:
            return zone(usual_name)
        raise Wrong(f"unknown time zone: {name}") from None


def to_day(text):
    try:
        if not DAY.fullmatch(str(text)):
            raise ValueError
        day = date.fromisoformat(text)
    except ValueError:
        raise Wrong(f"not a day (YYYY-MM-DD): {str(text)[:40]}") from None
    return _in_our_years(day)


def to_wall(text):
    """Read "2026-12-28T15:00". Seconds are cut. A text with an offset is refused: the zone is a field of its own."""
    try:
        moment = datetime.fromisoformat(str(text))
        if moment.tzinfo:
            raise ValueError
    except ValueError:
        raise Wrong(f"not a time (YYYY-MM-DDTHH:MM): {str(text)[:40]}") from None
    return _in_our_years(moment).replace(second=0, microsecond=0)


def _in_our_years(day):
    if day.year not in YEARS:
        raise Wrong(f"the calendar does not know the year {day.year}")
    return day


def wall(moment):
    return moment.isoformat(timespec="minutes")[:LENGTH_OF_WALL]  # behind it can stand the distance to UTC


def is_day(text):
    """A day without an hour ("2026-12-28"), and not a moment."""
    return len(str(text)) == len("YYYY-MM-DD")


def minutes_of(text):
    """The minute of the day: 930 for "15:30". "24:00" is the end of the day."""
    if text == "24:00":
        return MINUTES_OF_A_DAY
    if not TIME.fullmatch(str(text)):
        raise Wrong(f"not a time (HH:MM): {str(text)[:20]}")
    return int(text[:2]) * 60 + int(text[3:])


def at(day, minutes):
    return datetime(day.year, day.month, day.day) + timedelta(minutes=minutes)


def move(moment, source, target):
    """The same moment on the wall of another zone. With two equal zones it repairs a time that does not exist."""
    in_utc = moment.replace(tzinfo=zone(source)).astimezone(UTC)
    return in_utc.astimezone(zone(target)).replace(tzinfo=None)


@lru_cache(maxsize=2000)  # a view of a year asks for each day many times
def _has_all_hours(day, name):
    """False on a day when the clock changes."""
    midnight = datetime.combine(to_day(day), time(), zone(name))
    return midnight.utcoffset() == (midnight + timedelta(days=1)).utcoffset()


def both(start, end, source, target):
    """The start and the end of a block on the wall of another zone."""
    if source == target and _has_all_hours(start[:10], source) and _has_all_hours(end[:10], source):
        return start, end
    old_start = to_wall(start)
    old_end = to_wall(end)
    new_start = move(old_start, source, target)
    new_end = move(old_end, source, target)
    if new_end <= new_start:  # the block touches the hour that is skipped in spring
        new_end = new_start + (old_end - old_start)
    return wall(new_start), wall(new_end)


def move_days(row, old_day, new_day):
    """The start and the end of a row, as many days later as `new_day` is after `old_day`. The hours stay."""
    distance = to_day(new_day) - to_day(old_day)
    return {name: _later(row[name], distance) for name in ("start", "end") if row.get(name)}


def _later(text, distance):
    if is_day(text):
        return str(to_day(text) + distance)
    return wall(to_wall(text) + distance)


def now(name):
    """The time on the wall now. CAL_NOW holds a fixed time for tests and pictures."""
    fixed = os.environ.get("CAL_NOW")
    if fixed:
        return to_wall(fixed)
    return datetime.now(zone(name)).replace(tzinfo=None, second=0, microsecond=0)


def stamp():
    """The moment of a change, in UTC."""
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def monday(day, first=0):
    """The first day of the week of `day`. `first`: 0 is Monday, 6 is Sunday."""
    return day - timedelta(days=(day.weekday() - first) % 7)


def month_number(day):
    """The months since the year 0. divmod(number, 12) gives back the year, and the month from 0 to 11."""
    return day.year * 12 + day.month - 1


def days(start, end):
    """Each day from start to the day before end."""
    while start < end:
        yield start
        start += timedelta(days=1)

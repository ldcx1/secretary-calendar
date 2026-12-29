"""The parts of a day: [["00:00", place], ["13:00", place]]. A part goes on until the next one starts.

A span is a part with its two ends in minutes: (0, 780, place)."""

from itertools import groupby

from . import clock
from .clock import MINUTES_OF_A_DAY, Wrong

MIDNIGHT = "00:00"
NO_PLACE = "No place"
AWAY = "Away"  # no place, and the person said so


def spans_of(parts):
    """No parts: a whole day without a place."""
    begins = [clock.minutes_of(begin) for begin, _ in parts] or [0]
    places = [place for _, place in parts] or [None]
    return list(zip(begins, [*begins[1:], MINUTES_OF_A_DAY], places, strict=True))


def hour_of(minute):
    return f"{minute // 60:02}:{minute % 60:02}"


def _parts_of(spans):
    """Two spans of one place that touch are one part."""
    parts = []
    for place, same in groupby(spans, key=lambda span: span[2]):
        parts.append([hour_of(next(same)[0]), place])
    return parts


def _cut(spans, low, high):
    return [(max(begin, low), min(end, high), place) for begin, end, place in spans if begin < high and end > low]


def lay_over(below, above, begin=0, end=MINUTES_OF_A_DAY):
    """The day `below`, and from the minute `begin` to `end` the day `above`."""
    lower, upper = spans_of(below), spans_of(above)
    return _parts_of(_cut(lower, 0, begin) + _cut(upper, begin, end) + _cut(lower, end, MINUTES_OF_A_DAY))


def at_place(parts, place, begin, end, home=None):
    """The same day with other hours of one place. The hours of this place that touch the new ones move: "09:00 to
    17:00" becomes "11:00 to 19:00", and what is around it takes the hours that are free again.

    Many people write only "Office, from 17:00 Home". An office does not begin at midnight, so the hours before it go to
    `home`. Home itself keeps its night, but not on a day that is all home: there the new hours would change nothing."""
    if begin >= end:
        raise Wrong("the last hour is before the first one")
    if place is None:
        return lay_over(parts, [], begin, end)
    spans = spans_of(parts)
    is_all_of_the_day = all(there == place for _, _, there in spans)
    at_night = None if home == place and is_all_of_the_day else home
    around = [at_night, *(there for _, _, there in spans), at_night]
    freed = []
    for number, (low, high, there) in enumerate(spans, 1):
        if there != place or low > end or high < begin:
            freed.append((low, high, there))
            continue
        middle = min(max(begin, low), high)
        freed += [(low, middle, around[number - 1]), (middle, high, around[number + 1])]
    return lay_over(_parts_of(span for span in freed if span[0] < span[1]), [[MIDNIGHT, place]], begin, end)


def with_place(parts, place, hours, home=None):
    """The same day with this place in it: for all of the day, or only for these `hours`."""
    if not hours:
        return [[MIDNIGHT, place]]
    begin, end = (clock.minutes_of(hour) for hour in hours)
    return at_place(parts, place, begin, end, home)


def words(parts, names, nothing=NO_PLACE):
    """ "Office, from 14:00 Home". A day that begins and ends at home says only "Office 11:00 to 19:00".
    `nothing`: the word for a time without a place."""
    named = [(begin, names.get(place)) for begin, place in parts]
    if len(named) == 3 and named[0][1] == named[2][1]:
        return f"{named[1][1] or nothing} {named[1][0]} to {named[2][0]}"
    told = [name or nothing if begin == MIDNIGHT else f"from {begin} {name or nothing}" for begin, name in named]
    return ", ".join(told[1:] if len(told) > 1 and not named[0][1] else told) or nothing


def week_on(weeks, day):
    """The normal week that counts on this day. `weeks` is in the order of the day since when each one counts."""
    return next((week["days"] for week in reversed(weeks) if week["since"] <= str(day)), [[]] * 7)


def home_of(week):
    """The place where a normal week ends: on Sunday night most people are at home."""
    return next((parts[-1][1] for parts in reversed(week) if parts and parts[-1][1]), None)


def clean(value, check_place):
    """The parts that a person or a program sent. `check_place(id)` stops with Wrong when a place does not exist."""
    is_a_list_of_pairs = isinstance(value or [], list) and all(isinstance(p, list) and len(p) == 2 for p in value or [])
    if not is_a_list_of_pairs:
        raise Wrong('the parts of a day must be a list, for example [["00:00", "<id of a place>"]]')
    parts = []
    last_minute = -1
    for begin, place in value or []:
        minute = clock.minutes_of(begin)
        if minute <= last_minute:
            raise Wrong("the parts of a day must be in order")
        parts.append([begin, check_place(place)])
        last_minute = minute
    if parts and parts[0][0] != MIDNIGHT:
        parts.insert(0, [MIDNIGHT, None])
    return parts
